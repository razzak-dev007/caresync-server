const mongoose = require('mongoose');
const ApiError = require('../utils/apiError');

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'An unexpected server error occurred.';
  let code = err.code || 'INTERNAL_ERROR';
  let details = err.details;

  if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid identifier format for field "${err.path}".`;
    code = 'INVALID_ID';
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    const errors = Object.values(err.errors).map((e) => e.message);
    message = errors[0] || 'Validation failed.';
    details = errors;
    code = 'VALIDATION_ERROR';
  } else if (err && err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    if (err.message && err.message.includes('unique_confirmed_doctor_slot')) {
      message = 'This consultation time slot is already confirmed for another patient.';
      code = 'SLOT_COLLISION';
    } else if (fields.includes('email')) {
      message = 'An account with this email address already exists.';
      code = 'DUPLICATE_EMAIL';
    } else {
      message = `A record with the same ${fields.join(', ') || 'value'} already exists.`;
      code = 'DUPLICATE_KEY';
    }
  } else if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    code = err.code || 'API_ERROR';
    details = err.details;
  }

  if (statusCode >= 500) {
    console.error('[Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(details ? { details } : {}),
  });
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}

module.exports = { errorHandler, notFoundHandler };
