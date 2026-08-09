/**
 * src/instahyre/update_profile.js
 *
 * Refreshes the "Last Updated" timestamp on Instahyre.com by toggling
 * the notice_period value in the preferences editor and saving.
 *
 * Usage:
 *   node src/instahyre/update_profile.js --email="your.email@gmail.com" --headless=true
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
  const candidateJson = path.join(sessionDir, `instahyre_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: first check for JSON session files
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('instahyre_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('instahyre_', '').replace('.json', '');
        console.log(`💡 Auto-detected Instahyre JSON session: "${files[0]}"`);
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
        const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_instahyre_'));
        const nonDefault = dirs.find(d => d !== 'user_data_instahyre_default');
        if (nonDefault) {
          email = nonDefault.replace('user_data_instahyre_', '');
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
const userDataDir = path.resolve('src/auth', `user_data_instahyre_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (!useJsonSession && !fs.existsSync(userDataDir)) {
  console.error(`❌ Error: No Instahyre session found (neither JSON nor persistent profile).`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run instahyre:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

const screenshotDir = path.resolve('screenshots', 'instahyre');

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
    console.log('🌐 Navigating to Instahyre profile page...');
    await page.goto('https://www.instahyre.com/candidate/profile/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await page.waitForTimeout(5000);

    // Click the preference_editor Edit link
    console.log('✏️  Opening preference editor...');
    await page.evaluate(() => {
      const links = document.querySelectorAll('a.edit-link');
      for (const link of links) {
        const ngClick = link.getAttribute('ng-click') || '';
        if (ngClick.includes('preference_editor')) {
          link.click();
          return;
        }
      }
    });
    await page.waitForTimeout(2000);

    // Read current notice_period value and toggle it
    const noticePeriodSelect = page.locator('select[name="notice_period"]').first();
    await noticePeriodSelect.waitFor({ state: 'visible', timeout: 8000 });
    const currentValue = await noticePeriodSelect.inputValue();
    console.log(`📋 Current notice_period value: "${currentValue}"`);

    // Get all available options
    const options = await noticePeriodSelect.evaluate(sel => {
      return Array.from(sel.options).map(o => ({ value: o.value, text: o.text }));
    });
    if (!options || options.length === 0) {
      throw new Error('Notice period select dropdown has no available options.');
    }
    console.log('Available options:', JSON.stringify(options));

    // Toggle: pick a different option
    const currentIndex = options.findIndex(o => o.value === currentValue);
    const newIndex = (currentIndex === -1 || currentIndex === options.length - 1) ? 0 : currentIndex + 1;
    const newValue = options[newIndex].value;
    console.log(`✏️  Toggling notice_period: "${options[currentIndex]?.text || currentValue}" → "${options[newIndex]?.text}"`);
    await noticePeriodSelect.selectOption(newValue);
    await page.waitForTimeout(500);

    // Click the Save Changes button (#candidate-jsp-save-btn)
    console.log('💾 Clicking Save Changes...');
    const saveBtn = page.locator('#candidate-jsp-save-btn').first();
    await saveBtn.waitFor({ state: 'visible', timeout: 5000 });
    await saveBtn.click();
    await page.waitForTimeout(3000);

    console.log('✔️  Save clicked');
    console.log('✅ Profile updated successfully!');
    const ssPath = path.join(screenshotDir, `update_${Date.now()}.png`);
    await page.screenshot({ path: ssPath });
    console.log(`📸 Screenshot saved: ${ssPath}`);
  } catch (error) {
    console.error('❌ Error:', error.message);
    const ssPath = path.join(screenshotDir, `error_${Date.now()}.png`);
    try { await page.screenshot({ path: ssPath }); } catch {}
    console.log(`📸 Error screenshot: ${ssPath}`);
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
