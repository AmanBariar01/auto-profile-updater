/**
 * scheduler.js
 *
 * Standalone background scheduler for automatic job portal profile updates.
 * Default Cron schedule: Twice daily at 8:00 AM and 8:00 PM (Asia/Kolkata timezone).
 *
 * Usage:
 *   npm start                         # Runs the cron scheduler in background
 *   node scheduler.js --now           # Runs once immediately and then keeps cron active
 */

import 'dotenv/config';
import cron from 'node-cron';
import { exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CRON_SCHEDULE = process.env.CRON_SCHEDULE || '0 8,20 * * *'; // 8 AM & 8 PM daily
const TIMEZONE = process.env.TZ || 'Asia/Kolkata';

function runUpdateAll() {
  return new Promise((resolve) => {
    const timestamp = new Date().toISOString();
    console.log(`\n==================================================`);
    console.log(`⏰ [${timestamp}] Starting scheduled profile updates...`);
    console.log(`==================================================`);

    const child = exec('node src/run_all.js', { cwd: __dirname }, (error, stdout, stderr) => {
      if (error) {
        console.error(`❌ Profile update batch failed:`, error.message);
        resolve(false);
      } else {
        console.log(`✅ Profile update batch finished successfully.`);
        resolve(true);
      }
    });

    child.stdout.on('data', (data) => process.stdout.write(data));
    child.stderr.on('data', (data) => process.stderr.write(data));
  });
}

// Handle --now flag for immediate trigger
const runNow = process.argv.includes('--now');
if (runNow) {
  console.log('🚀 Triggering immediate initial update run...');
  runUpdateAll();
}

console.log(`🤖 Job Profile Auto-Updater Scheduler Active`);
console.log(`📅 Cron Pattern: "${CRON_SCHEDULE}"`);
console.log(`🌍 Timezone: ${TIMEZONE}`);
console.log(`💡 Press Ctrl+C to stop scheduler.`);
console.log('─'.repeat(50));

cron.schedule(CRON_SCHEDULE, () => {
  runUpdateAll();
}, {
  scheduled: true,
  timezone: TIMEZONE
});
