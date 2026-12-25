import { env } from './config/env.js';
import { ensureStorageReady } from './config/storage.js';
import { initDatabase } from './db/migrate.js';
import { closeDb } from './db/connection.js';
import { createApp } from './app.js';
import {
  startReminderScheduler,
  stopReminderScheduler,
} from './services/reminderScheduler.js';

ensureStorageReady({ dbPath: env.dbPath, uploadDir: env.uploadDir });
const db = initDatabase(env.dbPath);
const app = createApp({ db });

const server = app.listen(env.port, env.host, () => {
  console.log(`Job Track Pro API listening on http://${env.host}:${env.port} (${env.nodeEnv})`);
  if (env.reminderSchedulerEnabled) {
    startReminderScheduler(db);
  }
});

let isShuttingDown = false;

function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);

  stopReminderScheduler();

  server.close((err) => {
    try {
      closeDb();
    } catch (dbErr) {
      console.error('Error closing database:', dbErr);
    }

    if (err) {
      console.error('Error closing HTTP server:', err);
      process.exit(1);
    }

    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
