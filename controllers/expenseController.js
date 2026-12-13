/**
 * CONTROLLER LAYER: Expense Controller
 * ------------------------------------
 * Contains all business logic and Mongoose database operations for the
 * Personal Expense Tracker REST API (`/api/expenses`).
 *
 * Every handler uses async/await with try/catch blocks, validates incoming
 * payloads/params, and returns consistent JSON responses with proper HTTP status codes.
 */

const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const ArchivedExpense = require('../models/ArchivedExpense');

// Whitelist of fields permitted for dynamic sorting in GET /api/expenses
const ALLOWED_SORT_FIELDS = ['amount', 'date', 'title', 'category', 'paymentMethod', 'createdAt'];

// Whitelist of fields permitted when creating or updating an expense
const ALLOWED_UPDATE_FIELDS = ['title', 'amount', 'category', 'date', 'paymentMethod'];

/**
 * Escapes special regular expression characters so user-supplied query text
 * can safely be used inside a MongoDB `$regex` filter.
 */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Parses a date string strictly.
 * - For `YYYY-MM-DD`, constructs a UTC date and verifies no calendar rollover occurred
 *   (e.g., rejects invalid dates like "2026-02-30").
 * - When `endOfDay` is true and input is `YYYY-MM-DD`, sets time to 23:59:59.999 UTC
 *   so inclusive `endDate` filters cover the entire day.
 * - Also accepts full ISO-8601 timestamps.
 * Returns a valid `Date` instance or `null` if invalid.
 */
const parseDateStrict = (value, { endOfDay = false } = {}) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const trimmed = value.trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);

  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);

    const parsed = endOfDay
      ? new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
      : new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    // Confirm date components did not overflow (e.g., Feb 30 -> Mar 2)
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Centralized controller error responder for Mongoose validation/cast errors
 * vs. unexpected server errors.
 */
const handleControllerError = (err, res) => {
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors,
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Invalid value for field "${err.path}": ${err.value}`,
    });
  }

  console.error('[ExpenseController Error]:', err);
  return res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: err.message,
  });
};

/**
 * @desc    Log a new personal expense
 * @route   POST /api/expenses
 * @access  Public
 */
const createExpense = async (req, res) => {
  try {
    const { title, amount, category, date, paymentMethod } = req.body || {};

    // Basic presence and type validation before hitting Mongoose
    const validationErrors = [];
    if (typeof title !== 'string' || !title.trim()) {
      validationErrors.push('title is required and must be a non-empty string');
    }
    if (
      amount === undefined ||
      amount === null ||
      amount === '' ||
      typeof amount === 'boolean' ||
      Number.isNaN(Number(amount)) ||
      Number(amount) < 0
    ) {
      validationErrors.push('amount is required and must be a non-negative number');
    }
    if (typeof category !== 'string' || !category.trim()) {
      validationErrors.push('category is required and must be a non-empty string');
    }
    const parsedDate = parseDateStrict(date);
    if (!parsedDate) {
      validationErrors.push('date is required and must be a valid date (e.g., YYYY-MM-DD)');
    }
    if (typeof paymentMethod !== 'string' || !paymentMethod.trim()) {
      validationErrors.push('paymentMethod is required and must be a non-empty string');
    }

    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expense payload',
        errors: validationErrors,
      });
    }

    // Mongoose Query: Insert a new document scoped to the authenticated user
    const newExpense = await Expense.create({
      user: req.user.id,
      title: title.trim(),
      amount: Number(amount),
      category: category.trim(),
      date: parsedDate,
      paymentMethod: paymentMethod.trim(),
    });

    return res.status(201).json({
      success: true,
      message: 'Expense logged successfully',
      data: newExpense,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    List active expenses with optional filtering, dynamic sorting, and pagination
 * @route   GET /api/expenses
 * @query   ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&category=...&sortBy=amount&order=asc|desc&page=1&limit=10
 * @access  Public
 */
const getExpenses = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      category,
      sortBy = 'date',
      order = 'desc',
      page = '1',
      limit = '10',
    } = req.query;

    // 1. Build dynamic MongoDB filter object scoped to the logged-in user
    const filter = { user: req.user.id };

    // Optional date range filter (`startDate` and/or `endDate`)
    if (startDate || endDate) {
      filter.date = {};

      if (startDate) {
        const parsedStart = parseDateStrict(String(startDate));
        if (!parsedStart) {
          return res.status(400).json({
            success: false,
            message: 'Invalid startDate format. Use YYYY-MM-DD.',
          });
        }
        filter.date.$gte = parsedStart;
      }

      if (endDate) {
        const parsedEnd = parseDateStrict(String(endDate), { endOfDay: true });
        if (!parsedEnd) {
          return res.status(400).json({
            success: false,
            message: 'Invalid endDate format. Use YYYY-MM-DD.',
          });
        }
        filter.date.$lte = parsedEnd;
      }

      if (filter.date.$gte && filter.date.$lte && filter.date.$gte > filter.date.$lte) {
        return res.status(400).json({
          success: false,
          message: 'startDate cannot be later than endDate.',
        });
      }
    }

    // Optional case-insensitive category filter
    if (category && String(category).trim()) {
      filter.category = {
        $regex: escapeRegex(String(category).trim()),
        $options: 'i',
      };
    }

    // 2. Validate dynamic sorting parameters (Bonus Feature)
    const sortField = String(sortBy).trim();
    if (!ALLOWED_SORT_FIELDS.includes(sortField)) {
      return res.status(400).json({
        success: false,
        message: `Invalid sortBy field "${sortField}". Allowed fields: ${ALLOWED_SORT_FIELDS.join(', ')}.`,
      });
    }

    const normalizedOrder = String(order).trim().toLowerCase();
    if (normalizedOrder !== 'asc' && normalizedOrder !== 'desc') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order parameter. Use "asc" or "desc".',
      });
    }
    const sortDirection = normalizedOrder === 'asc' ? 1 : -1;

    // 3. Validate pagination parameters (Bonus Feature)
    const currentPage = Number(page);
    const limitNum = Number(limit);

    if (!Number.isInteger(currentPage) || currentPage < 1) {
      return res.status(400).json({
        success: false,
        message: 'Invalid page parameter. Must be a positive integer (>= 1).',
      });
    }

    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
      return res.status(400).json({
        success: false,
        message: 'Invalid limit parameter. Must be an integer between 1 and 100.',
      });
    }

    const skip = (currentPage - 1) * limitNum;

    // 4. Execute total count and paginated query in parallel for better performance
    const [totalRecords, expenses] = await Promise.all([
      Expense.countDocuments(filter),
      Expense.find(filter)
        .sort({ [sortField]: sortDirection, _id: -1 })
        .skip(skip)
        .limit(limitNum),
    ]);

    const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limitNum);

    return res.status(200).json({
      success: true,
      totalRecords,
      currentPage,
      totalPages,
      limit: limitNum,
      data: expenses,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    Fetch a single active expense by MongoDB `_id`
 * @route   GET /api/expenses/:id
 * @access  Public
 */
const getExpenseById = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId format before querying
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: `Invalid expense ID format: "${id}"`,
      });
    }

    // Mongoose Query: Look up a single document by `_id` scoped to the authenticated user
    const expense = await Expense.findOne({ _id: id, user: req.user.id });

    if (!expense) {
      return res.status(404).json({
        success: false,
        message: `Expense not found with ID: "${id}"`,
      });
    }

    return res.status(200).json({
      success: true,
      data: expense,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    Update an existing expense (modify amounts, reclassify category, or edit fields)
 * @route   PUT /api/expenses/:id  |  PATCH /api/expenses/:id
 * @access  Public
 */
const updateExpense = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId format before querying
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: `Invalid expense ID format: "${id}"`,
      });
    }

    const body = req.body || {};
    const updates = {};

    // Extract only recognized schema fields from request body
    for (const field of ALLOWED_UPDATE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        updates[field] = body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: `Provide at least one valid field to update: ${ALLOWED_UPDATE_FIELDS.join(', ')}.`,
      });
    }

    // Validate specific fields when provided
    if (Object.prototype.hasOwnProperty.call(updates, 'amount')) {
      if (
        updates.amount === null ||
        updates.amount === '' ||
        typeof updates.amount === 'boolean' ||
        Number.isNaN(Number(updates.amount)) ||
        Number(updates.amount) < 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'amount must be a non-negative number.',
        });
      }
      updates.amount = Number(updates.amount);
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'date')) {
      const parsedDate = parseDateStrict(updates.date);
      if (!parsedDate) {
        return res.status(400).json({
          success: false,
          message: 'date must be a valid date (e.g., YYYY-MM-DD).',
        });
      }
      updates.date = parsedDate;
    }

    // Mongoose Query: Update and return the modified document scoped to the user while enforcing validators
    const updatedExpense = await Expense.findOneAndUpdate(
      { _id: id, user: req.user.id },
      updates,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!updatedExpense) {
      return res.status(404).json({
        success: false,
        message: `Expense not found with ID: "${id}"`,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Expense updated successfully',
      data: updatedExpense,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    Permanently delete an erroneous expense record
 * @route   DELETE /api/expenses/:id
 * @access  Public
 */
const deleteExpense = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId format before querying
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: `Invalid expense ID format: "${id}"`,
      });
    }

    // Mongoose Query: Find and permanently remove the user's expense document
    const deletedExpense = await Expense.findOneAndDelete({ _id: id, user: req.user.id });

    if (!deletedExpense) {
      return res.status(404).json({
        success: false,
        message: `Expense not found with ID: "${id}"`,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Expense permanently deleted',
      data: deletedExpense,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    Archive all active expenses dated prior to a given month (`YYYY-MM`) or date (`YYYY-MM-DD`)
 * @route   POST /api/expenses/archive-month
 * @body    { "month": "YYYY-MM" } OR { "beforeDate": "YYYY-MM-DD" }
 * @access  Public
 */
const archiveExpensesByMonth = async (req, res) => {
  try {
    const { month, beforeDate } = req.body || {};

    if (!month && !beforeDate) {
      return res.status(400).json({
        success: false,
        message: 'Provide either "month" (YYYY-MM) or "beforeDate" (YYYY-MM-DD) in the request body.',
      });
    }

    let cutoffDate = null;

    if (beforeDate) {
      cutoffDate = parseDateStrict(String(beforeDate));
      if (!cutoffDate) {
        return res.status(400).json({
          success: false,
          message: 'Invalid "beforeDate" format. Expected YYYY-MM-DD.',
        });
      }
    } else if (month) {
      const monthStr = String(month).trim();
      const monthMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthStr);
      if (!monthMatch) {
        return res.status(400).json({
          success: false,
          message: 'Invalid "month" format. Expected YYYY-MM (e.g., "2026-03").',
        });
      }
      // First instant of the specified month in UTC; expenses strictly prior (`$lt`) will be archived
      cutoffDate = new Date(Date.UTC(Number(monthMatch[1]), Number(monthMatch[2]) - 1, 1, 0, 0, 0, 0));
    }

    // Step 1: Find all of this user's active expenses strictly prior to the cutoff date
    const expensesToArchive = await Expense.find({
      user: req.user.id,
      date: { $lt: cutoffDate },
    }).sort({ date: 1 });

    if (expensesToArchive.length === 0) {
      return res.status(200).json({
        success: true,
        message: `No active expenses found prior to ${cutoffDate.toISOString().slice(0, 10)}.`,
        cutoffDate,
        archivedCount: 0,
        data: [],
      });
    }

    // Step 2: Prepare archive payloads with ownership and a shared `archivedAt` timestamp
    const archiveTimestamp = new Date();
    const archivePayloads = expensesToArchive.map((expense) => ({
      user: req.user.id,
      title: expense.title,
      amount: expense.amount,
      category: expense.category,
      date: expense.date,
      paymentMethod: expense.paymentMethod,
      archivedAt: archiveTimestamp,
    }));

    // Step 3: Insert records into the `archivedexpenses` collection
    const movedRecords = await ArchivedExpense.insertMany(archivePayloads);

    // Step 4: Delete only the exact archived IDs belonging to this user
    const archivedIds = expensesToArchive.map((expense) => expense._id);
    await Expense.deleteMany({ _id: { $in: archivedIds }, user: req.user.id });

    return res.status(200).json({
      success: true,
      message: `Successfully archived ${movedRecords.length} expense(s) prior to ${cutoffDate.toISOString().slice(0, 10)}.`,
      cutoffDate,
      archivedCount: movedRecords.length,
      data: movedRecords,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    Bulk-reclassify multiple expenses to a new category in a single database query
 * @route   PATCH /api/expenses/bulk-category
 * @body    { "ids": ["id1", "id2"], "category": "New Category" }
 * @access  Public
 */
const bulkUpdateCategory = async (req, res) => {
  try {
    const { ids, category } = req.body || {};

    // Validate `ids` array
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: '"ids" must be a non-empty array of expense ObjectIds.',
      });
    }

    // Validate `category` value
    if (typeof category !== 'string' || !category.trim()) {
      return res.status(400).json({
        success: false,
        message: '"category" is required and must be a non-empty string.',
      });
    }

    // Check every ID for valid MongoDB ObjectId syntax
    const invalidIds = ids.filter((id) => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'One or more provided IDs are not valid MongoDB ObjectIds.',
        invalidIds,
      });
    }

    const trimmedCategory = category.trim();

    // Mongoose Query: Update all matching expenses owned by this user in a single `updateMany` call
    const updateResult = await Expense.updateMany(
      { _id: { $in: ids }, user: req.user.id },
      { $set: { category: trimmedCategory } },
      { runValidators: true }
    );

    if (updateResult.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'No matching expenses found for the provided IDs.',
      });
    }

    // Retrieve the updated documents to return in the response
    const updatedRecords = await Expense.find({ _id: { $in: ids }, user: req.user.id });

    return res.status(200).json({
      success: true,
      message: `Updated category to "${trimmedCategory}" for ${updateResult.modifiedCount} expense(s).`,
      matchedCount: updateResult.matchedCount,
      modifiedCount: updateResult.modifiedCount,
      data: updatedRecords,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    BONUS FEATURE 1: Analytics Aggregation Summary
 *          Computes overall total spending, transaction count, average expense amount,
 *          plus breakdowns grouped by `category` and by `paymentMethod`.
 * @route   GET /api/expenses/analytics/summary
 * @access  Public
 */
const getAnalyticsSummary = async (req, res) => {
  try {
    // Mongoose Aggregation Pipeline: First `$match` by authenticated user's ObjectId,
    // then use `$facet` to compute overall, category, and payment-method metrics in one pass.
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const [summary] = await Expense.aggregate([
      {
        $match: { user: userObjectId },
      },
      {
        $facet: {
          // 1. Overall totals across all active expenses
          overall: [
            {
              $group: {
                _id: null,
                totalSpending: { $sum: '$amount' },
                transactionCount: { $sum: 1 },
                averageAmount: { $avg: '$amount' },
              },
            },
            {
              $project: {
                _id: 0,
                totalSpending: { $round: ['$totalSpending', 2] },
                transactionCount: 1,
                averageAmount: { $round: ['$averageAmount', 2] },
              },
            },
          ],

          // 2. Spending breakdown grouped by expense category
          byCategory: [
            {
              $group: {
                _id: '$category',
                totalSpending: { $sum: '$amount' },
                transactionCount: { $sum: 1 },
                averageAmount: { $avg: '$amount' },
              },
            },
            {
              $project: {
                _id: 0,
                category: '$_id',
                totalSpending: { $round: ['$totalSpending', 2] },
                transactionCount: 1,
                averageAmount: { $round: ['$averageAmount', 2] },
              },
            },
            { $sort: { totalSpending: -1 } },
          ],

          // 3. Spending breakdown grouped by payment method
          byPaymentMethod: [
            {
              $group: {
                _id: '$paymentMethod',
                totalSpending: { $sum: '$amount' },
                transactionCount: { $sum: 1 },
                averageAmount: { $avg: '$amount' },
              },
            },
            {
              $project: {
                _id: 0,
                paymentMethod: '$_id',
                totalSpending: { $round: ['$totalSpending', 2] },
                transactionCount: 1,
                averageAmount: { $round: ['$averageAmount', 2] },
              },
            },
            { $sort: { totalSpending: -1 } },
          ],
        },
      },
    ]);

    const overall =
      summary && summary.overall && summary.overall.length > 0
        ? summary.overall[0]
        : { totalSpending: 0, transactionCount: 0, averageAmount: 0 };

    return res.status(200).json({
      success: true,
      data: {
        overall,
        byCategory: summary ? summary.byCategory : [],
        byPaymentMethod: summary ? summary.byPaymentMethod : [],
      },
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

/**
 * @desc    BONUS FEATURE 2: Archive Viewer
 *          Returns all historical records stored in the `ArchivedExpense` collection.
 * @route   GET /api/expenses/archived
 * @access  Public
 */
const getArchivedExpenses = async (req, res) => {
  try {
    // Mongoose Query: Fetch all archived records owned by the logged-in user
    const archivedExpenses = await ArchivedExpense.find({ user: req.user.id }).sort({
      archivedAt: -1,
      date: -1,
    });

    return res.status(200).json({
      success: true,
      count: archivedExpenses.length,
      data: archivedExpenses,
    });
  } catch (err) {
    return handleControllerError(err, res);
  }
};

module.exports = {
  createExpense,
  getExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  archiveExpensesByMonth,
  bulkUpdateCategory,
  getAnalyticsSummary,
  getArchivedExpenses,
};
