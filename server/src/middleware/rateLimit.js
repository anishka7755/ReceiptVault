import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const MINUTE = 60 * 1000;

function createLimiter({ message, ...options }) {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message, fields: {} } });
    },
    ...options,
  });
}

const TOO_MANY_TRIES = 'Too many attempts. Please wait a few minutes and try again.';

/** Many people can share one address (an office, a mobile network), so this one is generous. */
export const authRateLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  max: 100,
  message: TOO_MANY_TRIES,
});

/** Stops password guessing on one account, wherever the guesses come from. */
export const loginRateLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `login:${email}` : ipKeyGenerator(req.ip);
  },
  message: TOO_MANY_TRIES,
});

const perUser = (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip));
const SLOW_DOWN = 'Too many requests. Please wait a moment and try again.';

/** Requests that call the AI or store files. */
export const intakeRateLimiter = createLimiter({
  windowMs: MINUTE,
  max: 30,
  keyGenerator: perUser,
  message: SLOW_DOWN,
});

/** Everything else a signed-in user does. Far above normal use. */
export const userRateLimiter = createLimiter({
  windowMs: MINUTE,
  max: 300,
  keyGenerator: perUser,
  message: SLOW_DOWN,
});
