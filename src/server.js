const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');

let isConnected = false;

async function start() {
  if (!isConnected) {
    await connectDB();
    isConnected = true;
  }

  // Only bind listener when executed directly (not imported by serverless host)
  if (require.main === module) {
    app.listen(env.port, () => {
      console.log(`[CareSync API] Running on http://localhost:${env.port} (${env.nodeEnv})`);
      console.log(`[CareSync API] Allowed client URL: ${env.clientUrl}`);
    });
  }
}

start().catch((err) => {
  console.error('[CareSync API] Startup error:', err.message);
  if (require.main === module) {
    process.exit(1);
  }
});

// Serverless handler export for Vercel Node runtime
module.exports = async (req, res) => {
  if (!isConnected) {
    await connectDB();
    isConnected = true;
  }
  return app(req, res);
};
