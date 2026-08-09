/**
 * src/auth/setup_instahyre.js
 *
 * Semi-automated authentication setup helper for Instahyre.com. Opens a headed browser,
 * waits for the user to complete login, and saves the persistent profile directory.
 *
 * Usage:
 *   node src/auth/setup_instahyre.js --email="your.email@gmail.com"
 */

import { chromium } from '@playwright/test';
import readline from 'readline';
import path from 'path';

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
const userDataDir = path.resolve('src/auth', `user_data_instahyre_${safeEmail}`);

(async () => {
  console.log(`🚀 Starting login setup for Instahyre.com account: ${email}`);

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

  console.log('📧 Opening Instahyre.com...');
  await page.goto('https://www.instahyre.com/candidate/login/', {
    waitUntil: 'domcontentloaded'
  });

  console.log('\n🔒 Complete your login in the opened browser window.');
  console.log('👉 Enter your credentials and complete any OTP/verification steps.');
  console.log('👉 Once you are fully logged in and see your dashboard, press ENTER here to save your session.');

  await waitForEnter('\n👉 Press ENTER when logged in to complete setup... ');

  console.log('💾 Saving session profile...');
  await context.close();
  console.log(`✅ Session saved to: ${userDataDir}`);
  console.log('\n🎉 Setup complete! Instahyre automation scripts can now use this session.');
})();
