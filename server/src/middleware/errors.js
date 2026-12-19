export class AppError extends Error {
  constructor(status, code, message, fields = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found.',
      fields: {},
    },
  });
}

/** Errors from Express and its parsers that are really about the request. */
function fromFramework(err) {
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'FILE_TOO_LARGE', 'That request is too large.');
  }
  if (err.status >= 400 && err.status < 500) {
    return new AppError(400, 'VALIDATION', 'That request could not be read.');
  }
  // A token can outlive its account by a few minutes
  if (err.code === '23503' && /user_id_fkey$/.test(err.constraint ?? '')) {
    return new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
  return null;
}

export function errorHandler(error, req, res, _next) {
  const err = error instanceof AppError ? error : (fromFramework(error) ?? error);
  if (err instanceof AppError) {
    const payload = {
      error: {
        code: err.code,
        message: err.message,
        fields: err.fields ?? {},
      },
    };
    if (err.fields?.duplicateOf) {
      payload.duplicateOf = err.fields.duplicateOf;
    }
    return res.status(err.status).json(payload);
  }

  // Never sent to the user, and never the request body: it holds private data
  console.error(`${req.method} ${req.path} failed:`, err.stack ?? err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'Something went wrong. Please try again.',
      fields: {},
    },
  });
}
