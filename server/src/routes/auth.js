import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { parseBody } from '../middleware/validate.js';
import {
  REFRESH_COOKIE_NAME,
  extractRefreshCookie,
  getRefreshCookieOptions,
  getUserById,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
} from '../services/authService.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
  displayName: z.string().trim().max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255),
  password: z.string().min(1, 'Enter your password.').max(200),
});

router.post('/register', authRateLimiter, async (req, res, next) => {
  try {
    const input = parseBody(registerSchema, req.body);
    const { user, accessToken, refreshToken } = await registerUser(input);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(201).json({ user, accessToken });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const input = parseBody(loginSchema, req.body);
    const { user, accessToken, refreshToken } = await loginUser(input);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(200).json({ user, accessToken });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req.headers.cookie);
    const { user, accessToken, refreshToken } = await refreshSession(rawRefresh);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(200).json({ user, accessToken });
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req.headers.cookie);
    await logoutSession(rawRefresh);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await getUserById(req.user.id);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
});

export default router;
