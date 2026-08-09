/**
 * src/auth/setup.js
 *
 * Manual authentication setup helper.
 *
 * Usage:
 *   node src/auth/setup.js --email="your.email@gmail.com"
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

const email = args.email;

if (!email) {
  console.error('\n❌  Missing required argument: --email="your.email@gmail.com"');
  console.log('Usage: node src/auth/setup.js --email="example@gmail.com"\n');
  process.exit(1);
}

// Prepare safe session filename
const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const sessionDir = path.resolve('src/auth/sessions');
const sessionPath = path.join(sessionDir, `${safeEmail}.json`);

(async () => {
  console.log(`🚀  Starting login setup for Google account: ${email}`);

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
    viewport: null,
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
    console.log('⚠️   Could not autofill email. Please fill it manually in the browser.');
  }

  console.log('\n🔒  Complete your login in the browser window.');
  console.log('👉  Wait until your Gmail Inbox / Google account is fully loaded, then press ENTER in the terminal to save your session.');

  await waitForEnter('\n👉  Press ENTER when loaded to save session... ');

  console.log('💾  Saving session cookies...');
  await context.storageState({ path: sessionPath });
  console.log(`✅  Session successfully saved to: ${sessionPath}`);

  await browser.close();
  console.log('\n🎉  Setup complete! Now you can run the scripts using this session.');
})();
