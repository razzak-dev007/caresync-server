const ApiError = require('../utils/apiError');

function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(
        new ApiError(
          400,
          details[0]?.message || 'Invalid request payload.',
          'VALIDATION_ERROR',
          details
        )
      );
    }
    req.body = parsed.data;
    return next();
  };
}

module.exports = { validateBody };
