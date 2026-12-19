import jwt from 'jsonwebtoken';
import { AppError } from './errors.js';
import { userRateLimiter } from './rateLimit.js';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test') {
    return 'test-only-jwt-secret-key-do-not-use-in-prod';
  }
  throw new Error('JWT_SECRET environment variable must be set (at least 16 characters).');
}

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (!payload || typeof payload !== 'object' || !payload.sub) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired session.'));
    }
    req.user = {
      id: payload.sub,
      email: payload.email,
    };
  } catch {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired session.'));
  }
  return userRateLimiter(req, _res, next);
}
