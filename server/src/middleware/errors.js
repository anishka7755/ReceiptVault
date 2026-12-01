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

export function errorHandler(err, _req, res, _next) {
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

  return res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'Something went wrong. Please try again.',
      fields: {},
    },
  });
}
