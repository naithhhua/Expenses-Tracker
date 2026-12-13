/**
 * ROUTES LAYER: Authentication Routes (`/api/auth`)
 * -------------------------------------------------
 * Maps public sign-up/sign-in endpoints (including `/register` and `/login` aliases)
 * and the protected `/me` profile endpoint.
 */

const express = require('express');
const { signup, signin, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Public authentication endpoints (supporting both signup/register and signin/login)
router.post('/signup', signup);
router.post('/register', signup);
router.post('/signin', signin);
router.post('/login', signin);

// Protected profile endpoint
router.get('/me', protect, getMe);

module.exports = router;
