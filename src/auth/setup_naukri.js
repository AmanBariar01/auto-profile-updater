/**
 * src/auth/setup_naukri.js
 *
 * Semi-automated authentication setup helper for Naukri. Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete login/OTP/CAPTCHA,
 * and saves session state (both persistent profile dir AND a JSON session file) upon user
 * pressing ENTER in the terminal.
 *
 * Usage:
 *   node src/auth/setup_naukri.js --email="your.email@gmail.com"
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
const userDataDir = path.resolve('src/auth', `user_data_${safeEmail}`);
const sessionDir = path.resolve('src/auth/sessions');
const sessionJsonPath = path.join(sessionDir, `naukri_${safeEmail}.json`);

(async () => {
  console.log(`🚀 Starting login setup for Naukri account: ${email}`);

  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }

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

  console.log('📧 Opening Naukri login page...');
  await page.goto('https://www.naukri.com/nlogin/login', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill username/email if possible
  if (email !== 'default') {
    try {
      const loginField = page.locator('input#usernameField, input[placeholder*="Email ID / Username"], input[type="email"]').first();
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
      const hasAuthCookie = cookies.some(c => 
        c.name === 'nauk_at' || c.name === 'UNMS' || c.name === 'MYNAUKRI_USER_ID' || c.name === 'nauk_rt'
      );
      const isOnDashboard = (url.includes('/mnjuser') || url.includes('/HomePage') || url.includes('/my-naukri')) && !url.includes('/nlogin');

      if (hasAuthCookie || isOnDashboard) {
        console.log('\n✨ Login detected! Waiting 3s for cookies to settle...');
        await page.waitForTimeout(3000);
        loggedIn = true;
        break;
      }
    } catch (e) {
      // browser might be actively navigating
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  if (loggedIn) {
    console.log('💾 Saving session profile...');
    await context.storageState({ path: sessionJsonPath });
    console.log(`✅ JSON session saved to: ${sessionJsonPath}`);
    await context.close();
    console.log(`✅ Persistent profile saved to: ${userDataDir}`);
    console.log('\n🎉 Setup complete! Naukri automation scripts can now use this session.');
  } else {
    console.error('❌ Login timed out or cancelled.');
    await context.close().catch(() => {});
    process.exit(1);
  }
})();
