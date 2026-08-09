/**
 * src/auth/setup_auto.js
 *
 * Semi-automated authentication setup helper. Opens a headed browser,
 * waits for the user to complete login/2FA, detects success, and automatically saves session.
 *
 * Usage:
 *   node src/auth/setup_auto.js --email="your.email@gmail.com"
 */

import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// Parse args
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    args[parts[0].substring(2)] = parts.slice(1).join('=');
  }
});

const email = args.email;

if (!email) {
  console.error('\n❌  Missing required argument: --email="your.email@gmail.com"');
  process.exit(1);
}

const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const sessionDir = path.resolve('src/auth/sessions');
const sessionPath = path.join(sessionDir, `${safeEmail}.json`);

(async () => {
  console.log(`🚀  Starting automatic login setup for Google account: ${email}`);

  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: false,
    slowMo: 50,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  console.log('📧  Opening Google login page...');
  await page.goto('https://accounts.google.com/signin/v2/identifier?service=mail', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill email
  try {
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    await page.fill('input[type="email"]', email);
    await page.click('#identifierNext button, [jsname="LgbsSe"]');
    console.log(`✉️   Autofilled: ${email}`);
  } catch (e) {
    console.log('⚠️   Could not autofill email. Please fill it manually.');
  }

  console.log('\n🔒  Complete your login (including 2FA) in the opened browser window.');
  console.log('⏳  The script will automatically detect when you are logged in and save the session...');

  // Poll for successful login
  let loggedIn = false;
  const timeoutMs = 300000; // 5 minutes timeout
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const url = page.url();
    // Check if we are on Gmail inbox, Google Account home, or NotebookLM page
    if (url.includes('mail.google.com') || url.includes('myaccount.google.com') || url.includes('notebooklm.google.com')) {
      // Additional check: make sure page has settled
      await page.waitForTimeout(3000);
      loggedIn = true;
      break;
    }
    await page.waitForTimeout(1000);
  }

  if (loggedIn) {
    console.log('💾  Login detected! Saving session cookies...');
    await context.storageState({ path: sessionPath });
    console.log(`✅  Session successfully saved to: ${sessionPath}`);
    console.log('\n🎉  Setup complete! Now the automation scripts can run.');
  } else {
    console.error('❌  Login setup timed out (5 minutes). Session was not saved.');
  }

  await browser.close();
})();
