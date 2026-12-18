import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getPatterns, getSummary, getTrends } from '../services/analyticsService.js';

const router = Router();
router.use(requireAuth);

router.get('/summary', async (req, res, next) => {
  try {
    const { period, month } = req.query;
    const summary = await getSummary(req.user.id, { period, month });
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

router.get('/trends', async (req, res, next) => {
  try {
    const { month } = req.query;
    const trends = await getTrends(req.user.id, { month });
    res.json(trends);
  } catch (err) {
    next(err);
  }
});

router.get('/patterns', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const patterns = await getPatterns(req.user.id, { from, to });
    res.json(patterns);
  } catch (err) {
    next(err);
  }
});

export default router;
