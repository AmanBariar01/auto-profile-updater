/**
 * src/mycareernet/update_profile.js
 *
 * Refreshes the "Last Updated" timestamp on MyCareerNet.co by toggling
 * the first name casing (Sachin ↔ sachin) on the edit-profile page and saving.
 *
 * Usage:
 *   node src/mycareernet/update_profile.js --email="your.email@gmail.com" --headless=true
 */

import 'dotenv/config';
import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// Helper: parse command line args
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    const key = parts[0].substring(2);
    args[key] = parts.slice(1).join('=');
  }
});

const headless = args.headless === 'true';

// 1. Resolve session — prefer JSON session file, fall back to persistent profile dir
const sessionDir = path.resolve('src/auth/sessions');
let email = args.email || args.username;
let sessionPath;

if (email) {
  const safeEmailArg = email.replace(/[^a-zA-Z0-9]/g, '_');
  const candidateJson = path.join(sessionDir, `mycareernet_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: first check for JSON session files
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('mycareernet_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('mycareernet_', '').replace('.json', '');
        console.log(`💡 Auto-detected MyCareerNet JSON session: "${files[0]}"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }

  // Fall back to scanning persistent profile directories
  if (!email) {
    try {
      const authDir = path.resolve('src/auth');
      if (fs.existsSync(authDir)) {
        const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_mycareernet_'));
        const nonDefault = dirs.find(d => d !== 'user_data_mycareernet_default');
        if (nonDefault) {
          email = nonDefault.replace('user_data_mycareernet_', '');
          console.log(`💡 Detected persistent session profile: "${email}"`);
        }
      }
    } catch (e) {
      console.log('⚠️ Error scanning profile directories:', e.message);
    }
  }
}

if (!email) email = 'default';
const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const userDataDir = path.resolve('src/auth', `user_data_mycareernet_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (!useJsonSession && !fs.existsSync(userDataDir)) {
  console.error(`❌ Error: No MyCareerNet session found (neither JSON nor persistent profile).`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run mycareernet:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

const screenshotDir = path.resolve('screenshots', 'mycareernet');

(async () => {
  fs.mkdirSync(screenshotDir, { recursive: true });

  let browser, context;
  if (useJsonSession) {
    console.log(`ℹ️ Loading session from JSON: ${sessionPath}`);
    browser = await chromium.launch({
      headless: headless,
      slowMo: 150,
      args: ['--disable-blink-features=AutomationControlled', '--start-maximized']
    });
    context = await browser.newContext({
      storageState: sessionPath,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    });
  } else {
    console.log(`ℹ️ Using persistent profile: ${userDataDir}`);
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: headless,
      slowMo: 150,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      args: ['--disable-blink-features=AutomationControlled', '--start-maximized']
    });
  }

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  try {
    console.log('🌐 Navigating to MyCareerNet edit-profile page...');
    await page.goto('https://mycareernet.co/mycareernet/profile/edit-profile', {
      waitUntil: 'networkidle',
      timeout: 30000
    });
    await page.waitForTimeout(5000);

    // Check if we were redirected away from the edit profile page
    const currentUrl = page.url();
    if (!currentUrl.includes('/profile/edit-profile')) {
      throw new Error('MyCareerNet session has expired or is not logged in. Please login again.');
    }

    // Wait for the firstName input to be visible
    const firstNameInput = page.locator('#firstName').first();
    await firstNameInput.waitFor({ state: 'visible', timeout: 15000 });

    // Read current first name
    const rawName = await firstNameInput.inputValue();
    const currentName = rawName ? rawName.trim() : '';
    if (!currentName) {
      throw new Error('First name input is empty or could not be read.');
    }
    console.log(`📋 Current first name: "${currentName}"`);

    // Toggle casing (if starts with uppercase → lowercase, else → Titlecase)
    const toggledName = currentName[0] === currentName[0].toUpperCase()
      ? currentName.toLowerCase()
      : currentName.charAt(0).toUpperCase() + currentName.slice(1).toLowerCase();
    console.log(`✏️  Toggling first name: "${currentName}" → "${toggledName}"`);

    // Clear and type new value
    await firstNameInput.click({ clickCount: 3 });
    await firstNameInput.fill(toggledName);
    await page.waitForTimeout(500);

    // Click Save & Next
    console.log('💾 Clicking Save & Next...');
    const saveBtn = page.locator('button[type="submit"]:has-text("Save")').first();
    await saveBtn.click();
    await page.waitForTimeout(4000);

    console.log('✅ Profile updated successfully!');
    const ssPath = path.join(screenshotDir, `update_${Date.now()}.png`);
    await page.screenshot({ path: ssPath });
    console.log(`📸 Screenshot saved: ${ssPath}`);
  } catch (error) {
    console.error('❌ Error:', error.message);
    const ssPath = path.join(screenshotDir, `error_${Date.now()}.png`);
    try {
      await page.screenshot({ path: ssPath });
      console.log(`📸 Error screenshot: ${ssPath}`);
    } catch (e) {}
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
