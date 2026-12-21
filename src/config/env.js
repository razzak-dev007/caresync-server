const dotenv = require('dotenv');

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, ''),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || process.env.CLIENT_URL || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),
  serverUrl: (process.env.SERVER_URL || 'http://localhost:5000').replace(/\/$/, ''),
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || (isProd ? '' : 'caresync-dev-jwt-secret-change-in-production-2026'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  sslStoreId: process.env.SSLCOMMERZ_STORE_ID || '',
  sslStorePassword: process.env.SSLCOMMERZ_STORE_PASSWD || '',
  sslIsLive: process.env.SSLCOMMERZ_IS_LIVE === 'true',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  allowDemoPaymentSimulator: process.env.ALLOW_DEMO_PAYMENT_SIMULATOR !== 'false',
};

if (!env.jwtSecret) {
  throw new Error('JWT_SECRET must be set in production environment');
}

module.exports = env;
