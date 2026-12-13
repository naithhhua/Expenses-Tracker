/**
 * APPLICATION ENTRYPOINT: Personal Expense Tracker REST API
 * ---------------------------------------------------------
 * Initializes Express, configures middleware, connects to MongoDB via Mongoose,
 * mounts the `/api/expenses` routes, and handles 404 + global runtime errors.
 */

const path = require('path');
const dotenv = require('dotenv');
const express = require('express');
const mongoose = require('mongoose');
const authRoutes = require('./routes/authRoutes');
const expenseRoutes = require('./routes/expenseRoutes');

// Load environment variables from `.env`
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5050;

// ============================================================================
// MIDDLEWARE
// ============================================================================

// Parse incoming JSON request payloads into `req.body`
app.use(express.json());

// Serve static frontend files from `public/` (Sign In / Sign Up & Dashboard UI)
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================================
// ROUTES
// ============================================================================

// Mount authentication routes (`/api/auth/signup`, `/signin`, `/me`)
app.use('/api/auth', authRoutes);

// Mount protected Personal Expense Tracker API routes under `/api/expenses`
app.use('/api/expenses', expenseRoutes);

// ============================================================================
// 404 NOT FOUND HANDLER (for any unmatched route)
// ============================================================================

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ============================================================================
// GLOBAL ERROR-HANDLING MIDDLEWARE
// ============================================================================

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Handle malformed JSON request bodies cleanly with 400 Bad Request
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON payload in request body.',
    });
  }

  console.error('[Global Error Handler]:', err);
  const statusCode = err.statusCode || err.status || 500;

  return res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal server error',
  });
});

// ============================================================================
// DATABASE CONNECTION & SERVER STARTUP
// ============================================================================

const startServer = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is not defined in the .env file.');
    }

    // Connect to MongoDB Atlas using Mongoose
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(
      `[MongoDB] Connected successfully -> Host: ${conn.connection.host} | Database: ${conn.connection.name}`
    );

    // Start listening only after MongoDB connection succeeds
    app.listen(PORT, () => {
      console.log(`[Server] Personal Expense Tracker API running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error(`[MongoDB] Connection failed: ${err.message}`);
    process.exit(1);
  }
};

// Start the server when executed directly (`node app.js`)
if (require.main === module) {
  startServer();
}

module.exports = app;
