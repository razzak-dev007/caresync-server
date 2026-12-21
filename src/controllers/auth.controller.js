const { OAuth2Client } = require('google-auth-library');
const env = require('../config/env');
const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { signAccessToken } = require('../utils/jwt');
const { validatePasswordStrength, hashPassword, comparePassword } = require('../utils/password');

const googleClient = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;

function setAuthCookie(res, token) {
  res.cookie('caresync_token', token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

async function buildUserPayload(user) {
  let doctorProfile = null;
  if (user.role === 'Operator') {
    doctorProfile = await DoctorProfile.findOne({ userId: user._id }).lean();
  }
  return {
    id: String(user._id),
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    phone: user.phone,
    bio: user.bio,
    city: user.city,
    medicalProfile: user.medicalProfile,
    wishlist: user.wishlist || [],
    isSuspended: user.isSuspended,
    doctorProfile,
  };
}

const register = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    role = 'User',
    avatar = '',
    department = 'General Medicine',
    clinicName = 'CareSync Partner Clinic',
    city = 'Dhaka',
    registrationNumber = '',
    consultationFee = 1000,
    degrees = 'MBBS',
    experienceYears = 1,
    licenseDocumentUrl = '',
  } = req.body;

  if (!name || !name.trim()) {
    throw new ApiError(400, 'Full name is required.', 'VALIDATION_ERROR');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'A valid email address is required.', 'VALIDATION_ERROR');
  }

  const pwdCheck = validatePasswordStrength(password);
  if (!pwdCheck.valid) {
    throw new ApiError(400, pwdCheck.message, 'WEAK_PASSWORD');
  }

  // Prevent privilege escalation — only User (Patient) or Operator (Doctor) can self-register
  const allowedRole = role === 'Operator' || role === 'Doctor' ? 'Operator' : 'User';

  const normalizedEmail = email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'An account with this email address already exists.', 'DUPLICATE_EMAIL');
  }

  const passwordHash = await hashPassword(password);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    password: passwordHash,
    role: allowedRole,
    avatar: avatar.trim(),
    city: city.trim(),
    authProvider: 'local',
  });

  if (allowedRole === 'Operator') {
    await DoctorProfile.create({
      userId: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      department: department.trim() || 'General Medicine',
      clinicName: clinicName.trim() || 'CareSync Partner Clinic',
      city: city.trim() || 'Dhaka',
      degrees: degrees.trim() || 'MBBS',
      registrationNumber:
        registrationNumber.trim() || `BMDC-P-${Math.floor(10000 + Math.random() * 89999)}`,
      consultationFee: Number(consultationFee) || 1000,
      experienceYears: Number(experienceYears) || 1,
      licenseDocumentUrl: licenseDocumentUrl.trim(),
      isVerified: false,
      verificationStatus: 'Pending',
    });
  }

  const token = signAccessToken(user);
  setAuthCookie(res, token);

  res.status(201).json({
    success: true,
    message:
      allowedRole === 'Operator'
        ? 'Doctor account created! Your specialist profile is pending admin verification.'
        : 'Welcome to CareSync! Your patient account has been created.',
    token,
    user: await buildUserPayload(user),
  });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    throw new ApiError(400, 'Email and password are required.', 'VALIDATION_ERROR');
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
  if (!user || !user.password) {
    throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.isSuspended) {
    throw new ApiError(403, 'Your account has been suspended. Please contact support.', 'AUTH_SUSPENDED');
  }

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const token = signAccessToken(user);
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: `Welcome back, ${user.name}!`,
    token,
    user: await buildUserPayload(user),
  });
});

const googleLogin = asyncHandler(async (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    throw new ApiError(400, 'Google credential token is required.', 'VALIDATION_ERROR');
  }

  if (!googleClient || !env.googleClientId) {
    throw new ApiError(
      503,
      'Google OAuth is not configured on this server yet. Please add GOOGLE_CLIENT_ID to your environment variables or sign in with email and password.',
      'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: env.googleClientId,
    });
    payload = ticket.getPayload();
  } catch (_err) {
    throw new ApiError(401, 'Invalid or expired Google sign-in token.', 'INVALID_GOOGLE_TOKEN');
  }

  if (!payload || !payload.email || !payload.email_verified) {
    throw new ApiError(401, 'Google account email could not be verified.', 'UNVERIFIED_GOOGLE_EMAIL');
  }

  const email = payload.email.toLowerCase();
  let user = await User.findOne({ email });

  if (!user) {
    user = await User.create({
      name: payload.name || email.split('@')[0],
      email,
      avatar: payload.picture || '',
      role: 'User',
      authProvider: 'google',
      googleId: payload.sub,
    });
  } else if (user.isSuspended) {
    throw new ApiError(403, 'Your account has been suspended. Please contact support.', 'AUTH_SUSPENDED');
  } else if (!user.googleId) {
    user.googleId = payload.sub;
    if (!user.avatar && payload.picture) user.avatar = payload.picture;
    await user.save();
  }

  const token = signAccessToken(user);
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: `Signed in with Google as ${user.name}.`,
    token,
    user: await buildUserPayload(user),
  });
});

const logout = asyncHandler(async (_req, res) => {
  res.clearCookie('caresync_token', {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
  });
  res.json({ success: true, message: 'You have been signed out safely.' });
});

const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: await buildUserPayload(req.user),
  });
});

module.exports = { register, login, googleLogin, logout, getMe };
