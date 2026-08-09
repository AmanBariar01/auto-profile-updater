/**
 * src/auth/setup_apna.js
 *
 * Semi-automated authentication setup helper for Apna.co. Opens a headed browser,
 * waits for the user to complete mobile OTP login, and saves the persistent profile directory.
 *
 * Usage:
 *   node src/auth/setup_apna.js --email="your.email@gmail.com"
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
const userDataDir = path.resolve('src/auth', `user_data_apna_${safeEmail}`);

(async () => {
  console.log(`🚀 Starting login setup for Apna.co account: ${email}`);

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

  console.log('📧 Opening Apna.co home page...');
  await page.goto('https://apna.co/', {
    waitUntil: 'domcontentloaded'
  });

  console.log('\n🔒 Complete your login (via Mobile Number and OTP) in the opened browser window.');
  console.log('👉 Click "Login" on the website, enter details, and complete the OTP verification.');
  console.log('👉 Once you are fully logged in and see your candidate dashboard/profile, press ENTER in this terminal to save your session.');

  await waitForEnter('\n👉 Press ENTER when loaded to complete setup... ');

  console.log('💾 Saving session profile...');
  const sessionDir = path.resolve('src/auth/sessions');
  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }
  const sessionPath = path.join(sessionDir, `apna_${safeEmail}.json`);
  await context.storageState({ path: sessionPath });
  console.log(`✅ Session JSON file saved to: ${sessionPath}`);

  await context.close();
  console.log(`✅ Session profile successfully saved to: ${userDataDir}`);
  console.log('\n🎉 Setup complete! Apna.co automation scripts can now use this session.');
})();
