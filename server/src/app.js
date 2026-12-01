import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import authRouter from './routes/auth.js';
import budgetsRouter from './routes/budgets.js';
import categoriesRouter from './routes/categories.js';
import healthRouter from './routes/health.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';

export function createApp() {
  const app = express();
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  app.use(helmet());
  app.use(
    cors({
      origin: clientOrigin.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/budgets', budgetsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
