import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createLlmClient } from './llm/llmClient.js';
import { createAccountRouter } from './routes/account.js';
import analyticsRouter from './routes/analytics.js';
import authRouter from './routes/auth.js';
import budgetsRouter from './routes/budgets.js';
import categoriesRouter from './routes/categories.js';
import { createExpensesRouter } from './routes/expenses.js';
import { habitsRouter, suggestionsRouter } from './routes/habits.js';
import healthRouter from './routes/health.js';
import { createIntakeRouter } from './routes/intake.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { createStorageClient } from './storage/storageClient.js';

export function createApp({
  llmClient = createLlmClient(),
  storageClient = createStorageClient(),
  disableRateLimit = false,
} = {}) {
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
  app.use('/api/intake', createIntakeRouter({ llmClient, storageClient, disableRateLimit }));
  app.use('/api/expenses', createExpensesRouter({ storageClient }));
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/suggestions', suggestionsRouter);
  app.use('/api/habits', habitsRouter);
  app.use('/api', createAccountRouter({ storageClient }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
