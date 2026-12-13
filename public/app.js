/**
 * FRONTEND APPLICATION: Personal Expense Tracker Dashboard
 * --------------------------------------------------------
 * Connects directly to `/api/auth/*` and `/api/expenses/*`, stores the JWT in
 * `localStorage`, and automatically attaches `Authorization: Bearer <token>` on
 * every protected API request.
 */

const TOKEN_KEY = 'expense_tracker_jwt';

const state = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: null,
  expenses: [],
  selectedIds: new Set(),
  page: 1,
  limit: 10,
  totalPages: 0,
  totalRecords: 0,
  filters: {
    category: '',
    startDate: '',
    endDate: '',
    sortBy: 'date',
    order: 'desc',
  },
  editingId: null,
};

// DOM References
const toastEl = document.getElementById('toast');
const authView = document.getElementById('auth-view');
const dashboardView = document.getElementById('dashboard-view');

const tabSignin = document.getElementById('tab-signin');
const tabSignup = document.getElementById('tab-signup');
const signinForm = document.getElementById('signin-form');
const signupForm = document.getElementById('signup-form');

const userNameEl = document.getElementById('user-name');
const userEmailEl = document.getElementById('user-email');
const logoutBtn = document.getElementById('logout-btn');

const statTotalEl = document.getElementById('stat-total');
const statCountEl = document.getElementById('stat-count');
const statAverageEl = document.getElementById('stat-average');
const statTopCategoryEl = document.getElementById('stat-top-category');
const categoryBreakdownEl = document.getElementById('category-breakdown');
const paymentBreakdownEl = document.getElementById('payment-breakdown');

const expenseForm = document.getElementById('expense-form');
const expenseFormTitle = document.getElementById('expense-form-title');
const expenseSubmitBtn = document.getElementById('expense-submit-btn');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const expenseIdInput = document.getElementById('expense-id');
const expenseTitleInput = document.getElementById('expense-title');
const expenseAmountInput = document.getElementById('expense-amount');
const expenseCategoryInput = document.getElementById('expense-category');
const expenseDateInput = document.getElementById('expense-date');
const expensePaymentInput = document.getElementById('expense-payment');

const archiveForm = document.getElementById('archive-form');
const archiveMonthInput = document.getElementById('archive-month');
const toggleArchivedBtn = document.getElementById('toggle-archived-btn');
const closeArchivedBtn = document.getElementById('close-archived-btn');
const archivedSection = document.getElementById('archived-section');
const archivedTbody = document.getElementById('archived-tbody');

const filterForm = document.getElementById('filter-form');
const filterCategoryInput = document.getElementById('filter-category');
const filterStartInput = document.getElementById('filter-start');
const filterEndInput = document.getElementById('filter-end');
const filterSortByInput = document.getElementById('filter-sortBy');
const filterOrderInput = document.getElementById('filter-order');
const resetFiltersBtn = document.getElementById('reset-filters-btn');

const bulkBar = document.getElementById('bulk-bar');
const bulkCountEl = document.getElementById('bulk-count');
const bulkCategoryInput = document.getElementById('bulk-category-input');
const bulkUpdateBtn = document.getElementById('bulk-update-btn');
const selectAllCheckbox = document.getElementById('select-all');
const expensesTbody = document.getElementById('expenses-tbody');

const paginationInfoEl = document.getElementById('pagination-info');
const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');

// ============================================================================
// UTILITY HELPERS
// ============================================================================

let toastTimer = null;
function showToast(message, type = 'success') {
  toastEl.textContent = message;
  toastEl.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3500);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCurrency(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(num);
}

function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toISOString().slice(0, 10);
}

function setDefaultDates() {
  const today = new Date().toISOString().slice(0, 10);
  if (!expenseDateInput.value) {
    expenseDateInput.value = today;
  }
  if (!archiveMonthInput.value) {
    archiveMonthInput.value = today.slice(0, 7);
  }
}

/**
 * Wrapper around `fetch` that automatically includes JSON headers and
 * `Authorization: Bearer <token>` whenever a JWT is present.
 */
async function apiFetch(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));

  if (response.status === 401 && state.token && !url.includes('/api/auth/signin')) {
    clearSession();
    showToast(data.message || 'Session expired. Please sign in again.', 'error');
    throw new Error(data.message || 'Unauthorized');
  }

  if (!response.ok) {
    const detail = Array.isArray(data.errors) && data.errors.length
      ? data.errors.join(', ')
      : data.message || 'Request failed';
    throw new Error(detail);
  }

  return data;
}

// ============================================================================
// SESSION & VIEW MANAGEMENT
// ============================================================================

function saveSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem(TOKEN_KEY, token);
}

function clearSession() {
  state.token = null;
  state.user = null;
  state.expenses = [];
  state.selectedIds.clear();
  localStorage.removeItem(TOKEN_KEY);
  dashboardView.classList.add('hidden');
  authView.classList.remove('hidden');
}

function showDashboard() {
  authView.classList.add('hidden');
  dashboardView.classList.remove('hidden');
  userNameEl.textContent = state.user?.name || 'User';
  userEmailEl.textContent = state.user?.email || '';
  setDefaultDates();
  refreshDashboard();
}

function switchAuthTab(mode) {
  const isSignin = mode === 'signin';
  tabSignin.classList.toggle('active', isSignin);
  tabSignin.setAttribute('aria-selected', String(isSignin));
  tabSignup.classList.toggle('active', !isSignin);
  tabSignup.setAttribute('aria-selected', String(!isSignin));
  signinForm.classList.toggle('hidden', !isSignin);
  signupForm.classList.toggle('hidden', isSignin);
}

// ============================================================================
// DATA FETCHING & RENDERING
// ============================================================================

async function refreshDashboard() {
  await Promise.all([loadExpenses(), loadAnalytics()]);
  if (!archivedSection.classList.contains('hidden')) {
    await loadArchivedExpenses();
  }
}

async function loadExpenses() {
  try {
    const params = new URLSearchParams({
      page: String(state.page),
      limit: String(state.limit),
      sortBy: state.filters.sortBy,
      order: state.filters.order,
    });

    if (state.filters.category) params.set('category', state.filters.category);
    if (state.filters.startDate) params.set('startDate', state.filters.startDate);
    if (state.filters.endDate) params.set('endDate', state.filters.endDate);

    const result = await apiFetch(`/api/expenses?${params.toString()}`);
    state.expenses = result.data || [];
    state.totalRecords = result.totalRecords || 0;
    state.totalPages = result.totalPages || 0;
    state.selectedIds.clear();

    renderExpensesTable();
    renderPagination();
    updateBulkBar();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function loadAnalytics() {
  try {
    const result = await apiFetch('/api/expenses/analytics/summary');
    const { overall, byCategory, byPaymentMethod } = result.data || {};

    statTotalEl.textContent = formatCurrency(overall?.totalSpending || 0);
    statCountEl.textContent = String(overall?.transactionCount || 0);
    statAverageEl.textContent = formatCurrency(overall?.averageAmount || 0);
    statTopCategoryEl.textContent =
      byCategory && byCategory.length > 0
        ? `${byCategory[0].category} (${formatCurrency(byCategory[0].totalSpending)})`
        : 'None';

    categoryBreakdownEl.innerHTML =
      byCategory && byCategory.length > 0
        ? byCategory
            .map(
              (item) => `
                <span class="stat-pill">
                  <span>${escapeHtml(item.category)} (${item.transactionCount})</span>
                  <strong>${formatCurrency(item.totalSpending)}</strong>
                </span>
              `
            )
            .join('')
        : '<span class="muted">No active expenses yet.</span>';

    paymentBreakdownEl.innerHTML =
      byPaymentMethod && byPaymentMethod.length > 0
        ? byPaymentMethod
            .map(
              (item) => `
                <span class="stat-pill">
                  <span>${escapeHtml(item.paymentMethod)} (${item.transactionCount})</span>
                  <strong>${formatCurrency(item.totalSpending)}</strong>
                </span>
              `
            )
            .join('')
        : '<span class="muted">No active expenses yet.</span>';
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function loadArchivedExpenses() {
  try {
    const result = await apiFetch('/api/expenses/archived');
    const items = result.data || [];

    if (items.length === 0) {
      archivedTbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">No archived expenses found.</td></tr>';
      return;
    }

    archivedTbody.innerHTML = items
      .map(
        (exp) => `
          <tr>
            <td>${escapeHtml(exp.title)}</td>
            <td><span class="category-badge">${escapeHtml(exp.category)}</span></td>
            <td>${formatDate(exp.date)}</td>
            <td>${escapeHtml(exp.paymentMethod)}</td>
            <td>${formatDate(exp.archivedAt)}</td>
            <td class="text-right amount-cell">${formatCurrency(exp.amount)}</td>
          </tr>
        `
      )
      .join('');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderExpensesTable() {
  selectAllCheckbox.checked = false;

  if (state.expenses.length === 0) {
    expensesTbody.innerHTML =
      '<tr><td colspan="7" class="empty-cell">No matching active expenses found.</td></tr>';
    return;
  }

  expensesTbody.innerHTML = state.expenses
    .map(
      (exp) => `
        <tr>
          <td class="col-check">
            <input
              type="checkbox"
              class="row-checkbox"
              data-id="${escapeHtml(exp._id)}"
              aria-label="Select ${escapeHtml(exp.title)}"
            />
          </td>
          <td>${escapeHtml(exp.title)}</td>
          <td><span class="category-badge">${escapeHtml(exp.category)}</span></td>
          <td>${formatDate(exp.date)}</td>
          <td>${escapeHtml(exp.paymentMethod)}</td>
          <td class="text-right amount-cell">${formatCurrency(exp.amount)}</td>
          <td class="text-right">
            <div class="row-actions">
              <button
                type="button"
                class="btn btn-ghost btn-sm edit-btn"
                data-id="${escapeHtml(exp._id)}"
              >
                Edit
              </button>
              <button
                type="button"
                class="btn btn-danger-ghost btn-sm delete-btn"
                data-id="${escapeHtml(exp._id)}"
              >
                Delete
              </button>
            </div>
          </td>
        </tr>
      `
    )
    .join('');
}

function renderPagination() {
  if (state.totalRecords === 0) {
    paginationInfoEl.textContent = 'Showing 0 records';
    prevPageBtn.disabled = true;
    nextPageBtn.disabled = true;
    return;
  }

  paginationInfoEl.textContent = `Page ${state.page} of ${state.totalPages} (${state.totalRecords} total record${state.totalRecords === 1 ? '' : 's'})`;
  prevPageBtn.disabled = state.page <= 1;
  nextPageBtn.disabled = state.page >= state.totalPages;
}

function updateBulkBar() {
  const count = state.selectedIds.size;
  bulkCountEl.textContent = `${count} selected`;
  bulkBar.classList.toggle('hidden', count === 0);
}

function resetExpenseForm() {
  state.editingId = null;
  expenseForm.reset();
  expenseIdInput.value = '';
  expenseFormTitle.textContent = 'Log New Expense';
  expenseSubmitBtn.textContent = 'Add Expense';
  cancelEditBtn.classList.add('hidden');
  setDefaultDates();
}

// ============================================================================
// EVENT LISTENERS
// ============================================================================

tabSignin.addEventListener('click', () => switchAuthTab('signin'));
tabSignup.addEventListener('click', () => switchAuthTab('signup'));

// Sign Up
signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const payload = {
      name: document.getElementById('signup-name').value.trim(),
      email: document.getElementById('signup-email').value.trim(),
      password: document.getElementById('signup-password').value,
    };

    const data = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    saveSession(data.token, data.user);
    signupForm.reset();
    showToast(`Welcome, ${data.user.name}!`);
    showDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Sign In
signinForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const payload = {
      email: document.getElementById('signin-email').value.trim(),
      password: document.getElementById('signin-password').value,
    };

    const data = await apiFetch('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    saveSession(data.token, data.user);
    signinForm.reset();
    showToast(`Signed in as ${data.user.name}`);
    showDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Log Out
logoutBtn.addEventListener('click', () => {
  clearSession();
  showToast('Logged out successfully.');
});

// Add or Edit Expense
expenseForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const payload = {
      title: expenseTitleInput.value.trim(),
      amount: Number(expenseAmountInput.value),
      category: expenseCategoryInput.value.trim(),
      date: expenseDateInput.value,
      paymentMethod: expensePaymentInput.value,
    };

    if (state.editingId) {
      await apiFetch(`/api/expenses/${state.editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      showToast('Expense updated successfully.');
    } else {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Expense logged successfully.');
      state.page = 1;
    }

    resetExpenseForm();
    await refreshDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

cancelEditBtn.addEventListener('click', resetExpenseForm);

// Table Row Actions (Checkbox, Edit, Delete)
expensesTbody.addEventListener('click', async (e) => {
  const editBtn = e.target.closest('.edit-btn');
  if (editBtn) {
    const exp = state.expenses.find((item) => item._id === editBtn.dataset.id);
    if (!exp) return;

    state.editingId = exp._id;
    expenseIdInput.value = exp._id;
    expenseTitleInput.value = exp.title;
    expenseAmountInput.value = exp.amount;
    expenseCategoryInput.value = exp.category;
    expenseDateInput.value = formatDate(exp.date);
    expensePaymentInput.value = exp.paymentMethod;
    expenseFormTitle.textContent = 'Edit Expense';
    expenseSubmitBtn.textContent = 'Save Changes';
    cancelEditBtn.classList.remove('hidden');
    expenseTitleInput.focus();
    return;
  }

  const deleteBtn = e.target.closest('.delete-btn');
  if (deleteBtn) {
    const id = deleteBtn.dataset.id;
    if (!window.confirm('Permanently delete this expense?')) return;

    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      showToast('Expense permanently deleted.');
      if (state.editingId === id) resetExpenseForm();
      if (state.expenses.length === 1 && state.page > 1) {
        state.page -= 1;
      }
      await refreshDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }
});

expensesTbody.addEventListener('change', (e) => {
  if (!e.target.classList.contains('row-checkbox')) return;
  const id = e.target.dataset.id;
  if (e.target.checked) {
    state.selectedIds.add(id);
  } else {
    state.selectedIds.delete(id);
  }
  updateBulkBar();
});

selectAllCheckbox.addEventListener('change', () => {
  const checkboxes = expensesTbody.querySelectorAll('.row-checkbox');
  state.selectedIds.clear();
  checkboxes.forEach((cb) => {
    cb.checked = selectAllCheckbox.checked;
    if (cb.checked) state.selectedIds.add(cb.dataset.id);
  });
  updateBulkBar();
});

// Bulk Reclassify Category
bulkUpdateBtn.addEventListener('click', async () => {
  const ids = Array.from(state.selectedIds);
  const category = bulkCategoryInput.value.trim();
  if (!ids.length) return;
  if (!category) {
    showToast('Enter a target category name first.', 'error');
    return;
  }

  try {
    const result = await apiFetch('/api/expenses/bulk-category', {
      method: 'PATCH',
      body: JSON.stringify({ ids, category }),
    });
    bulkCategoryInput.value = '';
    showToast(result.message || 'Categories updated.');
    await refreshDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Filters & Sorting
filterForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  state.filters.category = filterCategoryInput.value.trim();
  state.filters.startDate = filterStartInput.value;
  state.filters.endDate = filterEndInput.value;
  state.filters.sortBy = filterSortByInput.value;
  state.filters.order = filterOrderInput.value;
  state.page = 1;
  await loadExpenses();
});

resetFiltersBtn.addEventListener('click', async () => {
  filterForm.reset();
  state.filters = {
    category: '',
    startDate: '',
    endDate: '',
    sortBy: 'date',
    order: 'desc',
  };
  state.page = 1;
  await loadExpenses();
});

// Pagination
prevPageBtn.addEventListener('click', async () => {
  if (state.page <= 1) return;
  state.page -= 1;
  await loadExpenses();
});

nextPageBtn.addEventListener('click', async () => {
  if (state.page >= state.totalPages) return;
  state.page += 1;
  await loadExpenses();
});

// Archive Prior Months
archiveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const month = archiveMonthInput.value;
  if (!month) return;

  try {
    const result = await apiFetch('/api/expenses/archive-month', {
      method: 'POST',
      body: JSON.stringify({ month }),
    });
    showToast(result.message || `Archived ${result.archivedCount} expense(s).`);
    state.page = 1;
    await refreshDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

toggleArchivedBtn.addEventListener('click', async () => {
  const isHidden = archivedSection.classList.contains('hidden');
  archivedSection.classList.toggle('hidden', !isHidden);
  toggleArchivedBtn.textContent = isHidden ? 'Hide Archived' : 'View Archived';
  if (isHidden) {
    await loadArchivedExpenses();
  }
});

closeArchivedBtn.addEventListener('click', () => {
  archivedSection.classList.add('hidden');
  toggleArchivedBtn.textContent = 'View Archived';
});

// ============================================================================
// INITIALIZE SESSION ON PAGE LOAD
// ============================================================================

async function init() {
  if (!state.token) {
    authView.classList.remove('hidden');
    return;
  }

  try {
    const data = await apiFetch('/api/auth/me');
    state.user = data.user;
    showDashboard();
  } catch {
    clearSession();
  }
}

init();
