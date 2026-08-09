/**
 * src/auth/setup_indeed.js
 *
 * Semi-automated authentication setup helper for Indeed. Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete login/OTP/CAPTCHA,
 * and saves the persistent profile directory.
 *
 * Usage:
 *   node src/auth/setup_indeed.js --email="your.email@gmail.com"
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
const userDataDir = path.resolve('src/auth', `user_data_indeed_${safeEmail}`);

(async () => {
  console.log(`🚀 Starting login setup for Indeed account: ${email}`);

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

  console.log('📧 Opening Indeed login page...');
  // Navigate directly to sign-in page
  await page.goto('https://secure.indeed.com/auth', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill username/email if possible
  if (email !== 'default') {
    try {
      const loginField = page.locator('input[type="email"], input[name*="email"], input[id*="email"], input[placeholder*="Email"]').first();
      await loginField.waitFor({ state: 'visible', timeout: 10000 });
      await loginField.fill(email);
      console.log(`✉️   Autofilled: ${email}`);
    } catch (e) {
      console.log('⚠️   Could not autofill email/username. Please fill it manually.');
    }
  } else {
    console.log('✉️   No email/username provided. Please log in manually.');
  }

  console.log('\n🔒 Complete your login (including password, OTP, or CAPTCHA) in the opened browser window.');
  console.log('⏳ Waiting for you to log in in the browser window...');

  const sessionDir = path.resolve('src/auth/sessions');
  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }
  const sessionPath = path.join(sessionDir, `indeed_${safeEmail}.json`);

  let loggedIn = false;
  const timeoutMs = 600000; // 10 minutes timeout
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    try {
      if (page.isClosed()) {
        console.log('⚠️ Browser window was closed.');
        break;
      }
      const url = page.url();
      const cookies = await context.cookies();
      const hasAuthCookie = cookies.some(c => c.name === 'SHOE' || c.name === 'SURF' || c.name === 'CTK' || c.name === 'LV');
      const isOnDashboard = (url.includes('indeed.com') && !url.includes('/auth') && !url.includes('/signin') && !url.includes('/login'));

      if (hasAuthCookie && isOnDashboard) {
        console.log('\n✨ Login detected! Waiting 3s for cookies to settle...');
        await page.waitForTimeout(3000);
        loggedIn = true;
        break;
      }
    } catch (e) {
      // transient navigation
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  if (loggedIn) {
    console.log('💾 Saving session profile...');
    await context.storageState({ path: sessionPath });
    console.log(`✅ Session JSON saved to: ${sessionPath}`);
    await context.close();
    console.log(`✅ Session profile successfully saved to: ${userDataDir}`);
    console.log('\n🎉 Setup complete! Indeed automation scripts can now use this session.');
  } else {
    console.error('❌ Login timed out or cancelled.');
    await context.close().catch(() => {});
    process.exit(1);
  }
})();
