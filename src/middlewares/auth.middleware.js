const User = require('../models/User');
const { verifyAccessToken } = require('../utils/jwt');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.caresync_token) {
    return req.cookies.caresync_token;
  }
  return null;
}

const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new ApiError(401, 'Authentication required. Please sign in to continue.', 'AUTH_MISSING_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    throw new ApiError(401, 'Your session has expired or is invalid. Please sign in again.', 'AUTH_INVALID_TOKEN');
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new ApiError(401, 'Account not found. Please sign in again.', 'AUTH_USER_NOT_FOUND');
  }

  if (user.isSuspended) {
    throw new ApiError(403, 'Your account has been suspended. Please contact CareSync support.', 'AUTH_SUSPENDED');
  }

  req.user = user;
  next();
});

const optionalAuthenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next();

  try {
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.sub);
    if (user && !user.isSuspended) {
      req.user = user;
    }
  } catch (_err) {
    // Ignore invalid optional token
  }
  next();
});

function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.', 'AUTH_MISSING_TOKEN'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          `Access denied. This action requires ${allowedRoles.join(' or ')} privileges.`,
          'AUTH_FORBIDDEN'
        )
      );
    }
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, authorizeRoles };
