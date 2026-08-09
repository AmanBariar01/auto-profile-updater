/**
 * src/uplers/update_profile.js
 *
 * Refreshes the "Last Updated" timestamp on Uplers by toggling
 * the expected_ctc value (e.g. 22 ↔ 22.1) and saving.
 *
 * Usage:
 *   node src/uplers/update_profile.js --email="your.email@gmail.com" --headless=true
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
  const candidateJson = path.join(sessionDir, `uplers_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: first check for JSON session files
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('uplers_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('uplers_', '').replace('.json', '');
        console.log(`💡 Auto-detected Uplers JSON session: "${files[0]}"`);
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
        const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_uplers_'));
        const nonDefault = dirs.find(d => d !== 'user_data_uplers_default');
        if (nonDefault) {
          email = nonDefault.replace('user_data_uplers_', '');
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
const userDataDir = path.resolve('src/auth', `user_data_uplers_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (!useJsonSession && !fs.existsSync(userDataDir)) {
  console.error(`❌ Error: No Uplers session found (neither JSON nor persistent profile).`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run uplers:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

const screenshotDir = path.resolve('screenshots', 'uplers');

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
    console.log('🌐 Navigating to Uplers manage preferences page...');
    await page.goto('https://platform.uplers.com/talent/manage-preferences', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await page.waitForTimeout(6000);

    // Wait for the expected_ctc input field
    const expectedCtcInput = page.locator('input#expected_ctc').first();
    await expectedCtcInput.waitFor({ state: 'visible', timeout: 15000 });

    // Read current expected CTC
    const currentValue = (await expectedCtcInput.inputValue()).trim();
    console.log(`📋 Current expected CTC: "${currentValue}"`);

    // Toggle: if "22" → "22.1", else → "22"
    const newValue = currentValue === '22' ? '22.1' : '22';
    console.log(`✏️  Toggling expected CTC: "${currentValue}" → "${newValue}"`);

    // Clear and fill the new value
    await expectedCtcInput.click({ clickCount: 3 });
    await expectedCtcInput.press('Backspace');
    await expectedCtcInput.fill(newValue);
    await page.waitForTimeout(500);

    // Click Save
    console.log('💾 Clicking Save my Preferences...');
    const saveBtn = page.locator('button[type="submit"]:has-text("Save my Preferences")').first();
    await saveBtn.click();
    await page.waitForTimeout(6000);

    console.log('✅ Uplers profile updated successfully!');
    const ssPath = path.join(screenshotDir, `update_${Date.now()}.png`);
    await page.screenshot({ path: ssPath });
    console.log(`📸 Screenshot saved: ${ssPath}`);
  } catch (error) {
    console.error('❌ Error:', error.message);
    const ssPath = path.join(screenshotDir, `error_${Date.now()}.png`);
    try {
      await page.screenshot({ path: ssPath });
      console.log(`📸 Error screenshot saved: ${ssPath}`);
    } catch (e) {
      console.error('Could not capture error screenshot:', e.message);
    }
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
