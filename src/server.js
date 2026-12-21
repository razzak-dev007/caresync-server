const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');

let isConnected = false;

async function ensureDB() {
  if (!isConnected) {
    await connectDB();
    isConnected = true;
  }
}

async function start() {
  await ensureDB();
  app.listen(env.port, () => {
    console.log(`[CareSync API] Running on http://localhost:${env.port} (${env.nodeEnv})`);
    console.log(`[CareSync API] Allowed client URL: ${env.clientUrl}`);
  });
}

// Only connect eagerly and bind listener when executed directly (local dev / Render)
if (require.main === module) {
  start().catch((err) => {
    console.error('[CareSync API] Startup error:', err.message);
    process.exit(1);
  });
}

// Serverless handler export for Vercel Node runtime
module.exports = async (req, res) => {
  const path = (req.url || '').split('?')[0];
  const isHealth = path === '/' || path === '/api/health';

  if (!isHealth) {
    if (!env.mongodbUri) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: false,
          code: 'MONGODB_NOT_CONFIGURED',
          message:
            'Database connection is not configured yet. Please add MONGODB_URI in Vercel Project Settings and redeploy.',
        })
      );
    }

    try {
      await ensureDB();
    } catch (err) {
      isConnected = false;
      console.error('[CareSync API] Database connection error:', err.message);
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: false,
          code: 'DB_CONNECTION_ERROR',
          message: 'Unable to connect to MongoDB Atlas right now.',
        })
      );
    }
  }

  return app(req, res);
};
