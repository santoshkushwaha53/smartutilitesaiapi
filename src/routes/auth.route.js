const express = require("express");
const { userService } = require("../services/user.service");
const {
  authMiddleware,
  ADMIN_EMAIL,
  generateToken,
} = require("../core/middlewares/auth.middleware");

const router = express.Router();

// There is one admin account and nobody can sign up.
router.post("/register", (_req, res) => res.status(403).json({ error: "Registration is closed" }));

// Stops password guessing: after 10 tries without success, wait 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 10;
let tries = [];

/**
 * POST /api/auth/login
 * Sign in as the admin
 * Body: { email, password }
 */
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        error: "Email and password are required",
      });
    }

    const refused = () => res.status(401).json({ error: "Invalid email or password" });
    if (email !== ADMIN_EMAIL) return refused();

    tries = tries.filter((at) => Date.now() - at < WINDOW_MS);
    if (tries.length >= MAX_TRIES) {
      return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
    }
    tries.push(Date.now()); // counted before the check, so parallel guesses count too

    const result = await userService.validatePassword(email, password);

    if (!result.valid || !result.user) return refused();

    tries = [];
    const token = generateToken(result.user.id, result.user.email);

    return res.status(200).json({
      message: "Login successful",
      token,
      user: result.user,
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /api/auth/me
 * Get current user profile (requires authentication)
 */
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const user = await userService.getUserById(req.userId);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json({
      user,
    });
  } catch (error) {
    console.error("Get user error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /api/auth/logout
 * Logout user (client-side token removal)
 */
router.post("/logout", (req, res) => {
  // Token invalidation typically happens on the client side
  // For production, consider using a token blacklist or redis
  return res.status(200).json({
    message: "Logout successful",
  });
});

module.exports = router;
