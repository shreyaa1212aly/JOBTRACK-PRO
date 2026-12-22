import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, resolveDbPath } from './connection.js';
import { initDatabase } from './migrate.js';

function main() {
  const targetPath = resolveDbPath(process.env.DB_PATH);
  try {
    initDatabase(targetPath);
    console.log(`Database initialized: ${targetPath}`);
  } finally {
    closeDb();
  }
}

const isCliEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  try {
    main();
  } catch (error) {
    console.error('Database initialization failed:', error);
    process.exitCode = 1;
  }
}
