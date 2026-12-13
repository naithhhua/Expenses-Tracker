/**
 * MODEL LAYER: User
 * -----------------
 * Defines the MongoDB schema and Mongoose model for registered users.
 * Automatically hashes passwords with bcryptjs prior to saving and provides
 * a `comparePassword` helper for credential verification during sign-in.
 * Collection in MongoDB: "users" (auto-pluralized by Mongoose).
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters long'],
      // Exclude password hash from query results by default unless `.select('+password')` is used
      select: false,
    },
  },
  {
    // Automatically adds `createdAt` and `updatedAt` fields
    timestamps: true,
  }
);

/**
 * Mongoose Pre-Save Hook:
 * Automatically hashes the password whenever a new user is created or the
 * password field is modified. Uses async hook style (Mongoose 9 compatible).
 */
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

/**
 * Instance Method: comparePassword
 * Compares a plaintext candidate password against the stored bcrypt hash.
 *
 * @param {string} candidatePassword - Plaintext password supplied at sign-in
 * @returns {Promise<boolean>} True if passwords match, false otherwise
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
