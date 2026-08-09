/**
 * src/auth/setup_greenhouse.js
 *
 * Semi-automated authentication setup helper for Greenhouse. Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete passwordless email authentication,
 * and saves the persistent profile directory.
 *
 * Usage:
 *   node src/auth/setup_greenhouse.js --email="your.email@gmail.com"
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
const userDataDir = path.resolve('src/auth', `user_data_greenhouse_${safeEmail}`);

(async () => {
  console.log(`🚀 Starting login setup for Greenhouse account: ${email}`);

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

  console.log('📧 Opening Greenhouse candidate portal...');
  await page.goto('https://my.greenhouse.io/', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill email/username if possible
  if (email !== 'default') {
    try {
      // Greenhouse email login input field
      const loginField = page.locator('input[type="email"], input[name*="email"], input[id*="email"], input[placeholder*="Email"]').first();
      await loginField.waitFor({ state: 'visible', timeout: 10000 });
      await loginField.fill(email);
      console.log(`✉️   Autofilled: ${email}`);
    } catch (e) {
      console.log('⚠️   Could not autofill email. Please enter it manually.');
    }
  } else {
    console.log('✉️   No email provided. Please enter it manually.');
  }

  console.log('\n🔒 Complete the passwordless email link/OTP login in the opened browser window.');
  console.log('👉 Once you are fully logged in and see your candidate dashboard/applications list, press ENTER in this terminal to save your session.');

  await waitForEnter('\n👉 Press ENTER when loaded to complete setup... ');

  console.log('💾 Saving session profile...');
  await context.close();
  console.log(`✅ Session profile successfully saved to: ${userDataDir}`);
  console.log('\n🎉 Setup complete! Greenhouse automation scripts can now use this session.');
})();
