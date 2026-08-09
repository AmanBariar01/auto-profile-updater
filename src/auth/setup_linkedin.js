/**
 * src/auth/setup_linkedin.js
 *
 * Semi-automated authentication setup helper for LinkedIn. Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete login/2FA,
 * detects success, and automatically saves session state.
 *
 * Usage:
 *   node src/auth/setup_linkedin.js --email="your.email@gmail.com"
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

const email = args.email || args.username || 'default';

const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const userDataDir = path.resolve('src/auth', `user_data_linkedin_${safeEmail}`);
const sessionDir = path.resolve('src/auth/sessions');
const sessionPath = path.join(sessionDir, `linkedin_${safeEmail}.json`);

(async () => {
  console.log(`🚀 Starting automatic login setup for LinkedIn account: ${email}`);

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

  console.log('📧  Opening LinkedIn login page...');
  await page.goto('https://www.linkedin.com/login', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill username/email if possible
  if (email !== 'default') {
    try {
      const loginField = page.locator('input#username, input[name="session_key"], input[type="email"]').first();
      await loginField.waitFor({ state: 'visible', timeout: 10000 });
      await loginField.fill(email);
      console.log(`✉️   Autofilled: ${email}`);
    } catch (e) {
      console.log('⚠️   Could not autofill email/username. Please fill it manually.');
    }
  } else {
    console.log('✉️   No email/username provided. Please log in manually.');
  }

  console.log('\n🔒  Complete your login (including password, 2FA, or security check) in the opened browser window.');
  console.log('⏳  The script will automatically detect when you are logged in and save the session...');

  // Poll for successful login
  let loggedIn = false;
  const timeoutMs = 300000; // 5 minutes timeout
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const url = page.url();
    // Check if we have navigated away from the login pages and are on the LinkedIn feed/home
    if (url.includes('linkedin.com') && (url.includes('/feed') || url.includes('/mynetwork') || url.includes('/jobs') || url.includes('/messaging') || url.includes('/in/')) && !url.includes('/login') && !url.includes('/checkpoint')) {
      await page.waitForTimeout(3000); // Wait for cookies to settle
      loggedIn = true;
      break;
    }
    await page.waitForTimeout(1500);
  }

  if (loggedIn) {
    console.log('💾  Login detected! Saving session cookies...');
    await context.storageState({ path: sessionPath });
    console.log(`✅  Session successfully saved to: ${sessionPath}`);
    console.log('\n🎉  Setup complete! LinkedIn automation scripts can now use this session.');
  } else {
    console.error('❌  Login setup timed out (5 minutes). Session was not saved.');
  }

  await context.close();
})();
