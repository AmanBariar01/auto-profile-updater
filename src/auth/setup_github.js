/**
 * src/auth/setup_github.js
 *
 * Semi-automated authentication setup helper for GitHub. Opens a headed browser,
 * pre-fills the email/username if provided, waits for the user to complete login/2FA,
 * detects success, and automatically saves session state.
 *
 * Usage:
 *   node src/auth/setup_github.js --email="your.email@gmail.com"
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
const sessionDir = path.resolve('src/auth/sessions');
const sessionPath = path.join(sessionDir, `github_${safeEmail}.json`);

(async () => {
  console.log(`🚀  Starting automatic login setup for GitHub account: ${email}`);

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

  console.log('📧  Opening GitHub login page...');
  await page.goto('https://github.com/login', {
    waitUntil: 'domcontentloaded'
  });

  // Autofill username/email if possible
  if (email !== 'default') {
    try {
      const loginField = page.locator('input[name="login"], input[type="email"], #login_field').first();
      await loginField.waitFor({ state: 'visible', timeout: 10000 });
      await loginField.fill(email);
      console.log(`✉️   Autofilled: ${email}`);
    } catch (e) {
      console.log('⚠️   Could not autofill email/username. Please fill it manually.');
    }
  } else {
    console.log('✉️   No email/username provided. Please log in manually.');
  }

  console.log('\n🔒  Complete your login (including password, passkey, or 2FA) in the opened browser window.');
  console.log('⏳  The script will automatically detect when you are logged in and save the session...');

  // Poll for successful login
  let loggedIn = false;
  const timeoutMs = 300000; // 5 minutes timeout
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const url = page.url();
    // Check if we have navigated away from the login/session pages and are on github.com dashboard/home
    if (url.includes('github.com') && 
        !url.includes('github.com/login') && 
        !url.includes('github.com/session') && 
        !url.includes('github.com/password_reset') &&
        !url.includes('github.com/two-factor-auth')) {
      
      // Let's verify dashboard is actually loaded (e.g. check for header/avatar or user navigation)
      const feedOrAvatar = page.locator('a[aria-label="View profile and more"], [aria-label="User navigation"], .AppHeader-user, .dashboard, #dashboard').first();
      const isFeedVisible = await feedOrAvatar.isVisible().catch(() => false);
      
      // Also check if there's any obvious login buttons still on page
      const signInBtnVisible = await page.locator('a[href="/login"]').first().isVisible().catch(() => false);

      if (isFeedVisible || !signInBtnVisible) {
        await page.waitForTimeout(3000); // Wait for cookies/session storage to settle
        loggedIn = true;
        break;
      }
    }
    await page.waitForTimeout(1500);
  }

  if (loggedIn) {
    console.log('💾  Login detected! Saving session cookies...');
    await context.storageState({ path: sessionPath });
    console.log(`✅  Session successfully saved to: ${sessionPath}`);
    console.log('\n🎉  Setup complete! GitHub automation scripts can now use this session.');
  } else {
    console.error('❌  Login setup timed out (5 minutes). Session was not saved.');
  }

  await browser.close();
})();
