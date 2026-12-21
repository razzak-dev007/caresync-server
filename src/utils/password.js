const bcrypt = require('bcryptjs');

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/;

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 6) {
    return {
      valid: false,
      message: 'Password must be at least 6 characters long.',
    };
  }
  if (!/[A-Z]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one uppercase letter.',
    };
  }
  if (!/[a-z]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one lowercase letter.',
    };
  }
  return { valid: true };
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

async function comparePassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}

module.exports = {
  PASSWORD_REGEX,
  validatePasswordStrength,
  hashPassword,
  comparePassword,
};
