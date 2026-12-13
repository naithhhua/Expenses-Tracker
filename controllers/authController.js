/**
 * CONTROLLER LAYER: Authentication Controller
 * -------------------------------------------
 * Handles user registration (`signup`), credential verification (`signin`),
 * JWT issuance (`jsonwebtoken`), and authenticated profile retrieval (`getMe`).
 */

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Generates a signed JWT containing the user's MongoDB ID and email.
 */
const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not defined in the .env file.');
  }

  return jwt.sign(
    {
      id: user._id.toString(),
      email: user.email,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    }
  );
};

/**
 * Formats a public user profile object without exposing sensitive fields.
 */
const formatUserPayload = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
});

/**
 * @desc    Register a new user account and issue a JWT
 * @route   POST /api/auth/signup  |  POST /api/auth/register
 * @access  Public
 */
const signup = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    // 1. Validate request payload
    const validationErrors = [];
    if (typeof name !== 'string' || !name.trim()) {
      validationErrors.push('name is required and must be a non-empty string');
    }
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      validationErrors.push('email is required and must be a valid email address');
    }
    if (typeof password !== 'string' || password.length < 6) {
      validationErrors.push('password is required and must be at least 6 characters long');
    }

    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid registration details',
        errors: validationErrors,
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 2. Prevent duplicate accounts on the same email
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }

    // 3. Create user (password is automatically hashed by the User pre-save hook)
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
    });

    // 4. Sign JWT and return 201 Created
    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: formatUserPayload(user),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }

    if (err.name === 'ValidationError') {
      const errors = Object.values(err.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors,
      });
    }

    console.error('[AuthController signup Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during sign up',
    });
  }
};

/**
 * @desc    Authenticate an existing user and issue a JWT
 * @route   POST /api/auth/signin  |  POST /api/auth/login
 * @access  Public
 */
const signin = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    // 1. Validate required credentials
    if (
      typeof email !== 'string' ||
      !email.trim() ||
      typeof password !== 'string' ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 2. Fetch user explicitly selecting the hidden `password` hash
    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // 3. Compare submitted password against stored bcrypt hash
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // 4. Sign JWT and return 200 OK
    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      token,
      user: formatUserPayload(user),
    });
  } catch (err) {
    console.error('[AuthController signin Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during sign in',
    });
  }
};

/**
 * @desc    Return the currently authenticated user's profile
 * @route   GET /api/auth/me
 * @access  Private (Requires Bearer JWT)
 */
const getMe = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        createdAt: req.user.createdAt,
      },
    });
  } catch (err) {
    console.error('[AuthController getMe Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
};

module.exports = {
  signup,
  signin,
  getMe,
};
