/**
 * MIDDLEWARE LAYER: JWT Authentication Guard (`protect`)
 * ------------------------------------------------------
 * Verifies the `Authorization: Bearer <token>` header on protected routes using
 * `jsonwebtoken`. Attaches the authenticated user record to `req.user` so downstream
 * controllers can scope data to `req.user.id`.
 */

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    // 1. Ensure the Authorization header uses the Bearer scheme
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Missing or malformed Authorization Bearer token.',
      });
    }

    const token = authHeader.split(' ')[1];
    if (!token || !token.trim()) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Bearer token is empty.',
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error('[AuthMiddleware Error]: JWT_SECRET is not configured in .env');
      return res.status(500).json({
        success: false,
        message: 'Server authentication configuration error.',
      });
    }

    // 2. Verify token signature and expiration
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 3. Confirm the user referenced by the token still exists in MongoDB
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: User associated with this token no longer exists.',
      });
    }

    // 4. Attach safe user info to the request object
    req.user = {
      id: user._id.toString(),
      _id: user._id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    };

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Session token has expired. Please sign in again.',
      });
    }

    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Invalid authentication token.',
      });
    }

    console.error('[AuthMiddleware Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during authentication.',
    });
  }
};

module.exports = { protect };
