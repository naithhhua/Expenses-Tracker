/**
 * MODEL LAYER: Expense
 * --------------------
 * Defines the MongoDB schema and Mongoose model for active personal expenses.
 * Collection in MongoDB: "expenses" (auto-pluralized by Mongoose).
 */

const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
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
  },
  {
    // Automatically adds `createdAt` and `updatedAt` fields to every document
    timestamps: true,
  }
);

module.exports = mongoose.model('Expense', expenseSchema);
