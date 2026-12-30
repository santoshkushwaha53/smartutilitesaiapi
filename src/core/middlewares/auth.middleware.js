const jwt = require("jsonwebtoken");

// Never sign with a secret that is in the source code: anyone could make their own admin token.
// Without a real one, use a random secret (sign-ins then end when the server restarts).
const PUBLIC_SECRETS = ["your-secret-key-change-in-production", "your-super-secret-jwt-key-change-in-production"];
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || PUBLIC_SECRETS.includes(JWT_SECRET)) {
  console.warn("JWT_SECRET is missing or a sample value: using a random one until restart");
  JWT_SECRET = require("crypto").randomBytes(48).toString("hex");
}

const generateToken = (userId, email) => {
  return jwt.sign({ userId, email }, JWT_SECRET, {
    expiresIn: "7d",
  });
};

const signedInMiddleware = (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      return res.status(401).json({ error: "No token provided" });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    req.user = { id: decoded.userId, email: decoded.email };

    next();
  } catch (error) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
};

// There is one admin. Anyone can register an account, so being signed in is not enough.
// Compared exactly: sign-up treats "Admin@..." as a different account.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@indiaph.com";

// Admin actions. 403, not 401, so a signed-in user is not logged out.
const authMiddleware = (req, res, next) =>
  signedInMiddleware(req, res, () =>
    req.user.email === ADMIN_EMAIL ? next() : res.status(403).json({ error: "Admin access only" }));

// For public routes that show more to the admin: never rejects the request.
const isAdmin = (req) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    return Boolean(token) && jwt.verify(token, JWT_SECRET).email === ADMIN_EMAIL;
  } catch {
    return false;
  }
};

module.exports = {
  ADMIN_EMAIL,
  isAdmin,
  signedInMiddleware,
  generateToken,
  authMiddleware,
};
