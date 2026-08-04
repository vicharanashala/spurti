import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { startScheduler } from './config/scheduler.js';
import { attachIo, realtimeStats } from './realtime/io.js';

// Bootstrap: DB first (fail fast if it is unreachable), then start accepting traffic.
async function start() {
  try {
    await connectDb();
    console.log('✔ MongoDB connected');
  } catch (err) {
    console.error('✖ MongoDB connection failed:', err.message);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`✔ SPEngine API on http://localhost:${env.PORT}  (${env.NODE_ENV})`);
  });

  attachIo(server);

  if (env.NODE_ENV !== 'test') startScheduler();

  // Graceful shutdown so nodemon/--watch restarts and Ctrl-C don't leak the port or DB pool.
  const shutdown = async (signal) => {
    console.log(`\n${signal} received — shutting down`, realtimeStats());
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
