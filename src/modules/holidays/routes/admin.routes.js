const express = require('express');
const prisma  = require('../../../lib/prisma');
const { authMiddleware: auth } = require('../../../core/middlewares/auth.middleware');

const router = express.Router();

// GET /api/admin/stats
router.get('/stats', auth, async (_req, res) => {
  const [states, festivals, holidays, pages] = await Promise.all([
    prisma.state.count(),
    prisma.festival.count(),
    prisma.holiday.count({ where: { year: new Date().getFullYear() } }),
    prisma.seoPage.count(),
  ]);
  res.json({ states, festivals, holidays, pages });
});

// GET /api/admin/dashboard  -> everything the admin home page shows, in one call
router.get('/dashboard', auth, async (_req, res) => {
  try { res.json(await require('../../analytics/dashboard').buildDashboard()); }
  catch (e) { res.status(500).json({ message: 'Could not build dashboard', detail: String(e.message || e).slice(0, 200) }); }
});

module.exports = router;
