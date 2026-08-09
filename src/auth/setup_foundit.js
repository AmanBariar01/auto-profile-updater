/**
 * src/auth/setup_foundit.js
 *
 * Semi-automated authentication setup helper for Foundit.in (formerly Monster). Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete login/OTP/CAPTCHA,
 * and saves the persistent profile directory.
 *
 * Usage:
 *   node src/auth/setup_foundit.js --email="your.email@gmail.com"
 */

import { chromium } from '@playwright/test';
import readline from 'readline';
import path from 'path';
import fs from 'fs';

// Helper: prompt user to press enter
function waitForEnter(promptText) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise((resolve) => {
    rl.question(promptText, () => {
      rl.close();
      resolve();
    });
  });
}

// Parse args
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    args[parts[0].substring(2)] = parts.slice(1).join('=');
  }
});

const email = args.email || args.username || 'default';
const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const userDataDir = path.resolve('src/auth', `user_data_foundit_${safeEmail}`);

(async () => {
  console.log(`🚀 Starting login setup for Foundit.in account: ${email}`);

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chrome',
    headless: false,
    slowMo: 50,
    viewport: null,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  console.log('📧 Opening Foundit.in home page...');
  await page.goto('https://www.foundit.in/', {
    waitUntil: 'domcontentloaded'
  });

  console.log('✉️  Please click "Login" and log in manually in the browser.');

  console.log('\n🔒 Complete your login (including password, OTP, or CAPTCHA) in the opened browser window.');
  console.log('👉 Once you are fully logged in and see the dashboard or feed, press ENTER in this terminal to save your session.');

  await waitForEnter('\n👉 Press ENTER when loaded to complete setup... ');

  console.log('💾 Saving session profile...');
  await context.close();
  console.log(`✅ Session profile successfully saved to: ${userDataDir}`);
  console.log('\n🎉 Setup complete! Foundit.in automation scripts can now use this session.');
})();
