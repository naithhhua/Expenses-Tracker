/**
 * MODEL LAYER: ArchivedExpense
 * ----------------------------
 * Defines the MongoDB schema and Mongoose model for historical/archived expenses.
 * Records are moved here from the active `Expense` collection via the archive endpoint.
 * Collection in MongoDB: "archivedexpenses" (auto-pluralized by Mongoose).
 */

const mongoose = require('mongoose');

const archivedExpenseSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
    },
    amount: {
      type: Number,
      required: [true, 'Expense amount is required'],
      min: [0, 'Expense amount cannot be negative'],
    },
    category: {
      type: String,
      required: [true, 'Expense category is required'],
      trim: true,
    },
    date: {
      type: Date,
      required: [true, 'Expense date is required'],
    },
    paymentMethod: {
      type: String,
      required: [true, 'Payment method is required'],
      trim: true,
    },
    archivedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    // Automatically adds `createdAt` and `updatedAt` timestamps
    timestamps: true,
  }
);

module.exports = mongoose.model('ArchivedExpense', archivedExpenseSchema);
