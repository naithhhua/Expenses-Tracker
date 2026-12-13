/**
 * ROUTES LAYER: Expense Routes (`/api/expenses`)
 * ----------------------------------------------
 * Maps HTTP verbs and URL paths to their corresponding controller handlers.
 *
 * IMPORTANT: All static routes (`/analytics/summary`, `/archived`, `/archive-month`,
 * `/bulk-category`) are registered BEFORE parameterized `/:id` routes so Express
 * never mistakes a static path segment for an `:id` parameter.
 */

const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  createExpense,
  getExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  archiveExpensesByMonth,
  bulkUpdateCategory,
  getAnalyticsSummary,
  getArchivedExpenses,
} = require('../controllers/expenseController');

const router = express.Router();

// Protect all `/api/expenses` endpoints with JWT authentication
router.use(protect);

// ============================================================================
// 1. STATIC ROUTES (MUST be registered before `/:id` routes)
// ============================================================================

// Bonus Feature 1: Spending analytics summary via MongoDB aggregation pipeline
router.get('/analytics/summary', getAnalyticsSummary);

// Bonus Feature 2: View all archived expenses
router.get('/archived', getArchivedExpenses);

// Archive expenses dated prior to a specified month or cutoff date
router.post('/archive-month', archiveExpensesByMonth);

// Bulk-update category across multiple expenses in a single `updateMany` query
router.patch('/bulk-category', bulkUpdateCategory);

// ============================================================================
// 2. COLLECTION ROOT ROUTES (`/api/expenses`)
// ============================================================================

// Log a new expense & list active expenses (with filtering, sorting, pagination)
router.post('/', createExpense);
router.get('/', getExpenses);

// ============================================================================
// 3. PARAMETERIZED ROUTES (`/api/expenses/:id`)
// ============================================================================

// Fetch, update (PUT/PATCH), or permanently delete a single expense by `_id`
router.get('/:id', getExpenseById);
router.put('/:id', updateExpense);
router.patch('/:id', updateExpense);
router.delete('/:id', deleteExpense);

module.exports = router;
