/**
 * src/apna/update_profile.js
 *
 * Automation script to touch/update your Apna.co candidate profile
 * to refresh your "Last Updated" timestamp. It toggles the casing of the profile name.
 *
 * Usage:
 *   node src/apna/update_profile.js --email="your.email@gmail.com" --headless=false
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
  const candidateJson = path.join(sessionDir, `apna_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: first check for JSON session files
  console.log('🔍 No email specified. Scanning src/auth/sessions/ for Apna session files...');
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('apna_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('apna_', '').replace('.json', '');
        console.log(`💡 Auto-detected Apna JSON session: "${files[0]}"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }

  // Fall back to scanning persistent profile directories
  if (!email) {
    console.log('🔍 No JSON session found. Scanning src/auth/ for persistent profiles...');
    try {
      const authDir = path.resolve('src/auth');
      if (fs.existsSync(authDir)) {
        const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_apna_'));
        const nonDefault = dirs.find(d => d !== 'user_data_apna_default');
        if (nonDefault) {
          email = nonDefault.replace('user_data_apna_', '');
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
const userDataDir = path.resolve('src/auth', `user_data_apna_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (!useJsonSession && !fs.existsSync(userDataDir)) {
  console.error(`❌ Error: No Apna session found (neither JSON nor persistent profile).`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run apna:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

console.log('--------------------------------------------------');
console.log('🚀 Starting Apna Profile Update...');
console.log(`📧 Session  : ${useJsonSession ? sessionPath : userDataDir}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

(async () => {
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

  // Create screenshots directory
  const screenshotDir = path.resolve('screenshots/apna');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // 1. Go to Apna profile page
    console.log('🌐 Opening Apna profile page...');
    await page.goto('https://apna.co/profile', { waitUntil: 'load', timeout: 60000 });
    
    console.log('⏳ Waiting for profile page to render...');
    const basicCard = page.locator('div.bg-white:has-text("Basic details")').first();
    try {
      await basicCard.waitFor({ state: 'visible', timeout: 30000 });
    } catch (err) {
      // Check if we got redirected to login
      const currentUrl = page.url();
      if (!currentUrl.includes('profile')) {
        throw new Error(`Saved login session is expired or invalid. Please log in again using:\n  npm run apna:setup -- --email="${email}"`);
      }
      throw new Error(`Profile page content failed to render within 30s (still loading).`);
    }

    const currentUrl = page.url();
    if (!currentUrl.includes('profile')) {
      throw new Error(`Saved login session is expired or invalid. Please log in again using:\n  npm run apna:setup -- --email="${email}"`);
    }

    // Locate basic details chevron
    console.log('🔍 Locating "Basic details" section edit chevron...');
    const chevron = basicCard.locator('svg[data-testid="ChevronRightIcon"]').first();

    if (await chevron.count() === 0) {
      throw new Error('Could not find the "Basic details" edit chevron.');
    }

    console.log('🖱️ Clicking edit chevron...');
    await page.waitForTimeout(1000); // 1 sec wait
    await chevron.click();

    console.log('⏳ Waiting for basic details edit modal...');
    await page.waitForTimeout(4000);

    // Locate Name input
    const nameInput = page.locator('input[placeholder="Name"]').first();
    if (await nameInput.count() === 0) {
      throw new Error('Could not find the Name input field in the modal.');
    }

    const currentName = (await nameInput.inputValue()).trim();
    if (!currentName) {
      throw new Error('Name field is empty or could not be read.');
    }

    console.log(`👤 Current Name: "${currentName}"`);

    // Toggle casing (e.g. "Sachin Kumar" <-> "sachin kumar")
    let newName;
    const isLower = currentName === currentName.toLowerCase();

    if (isLower) {
      // Convert to Title Case
      newName = currentName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    } else {
      // Convert to lowercase
      newName = currentName.toLowerCase();
    }

    // Fallback: If still identical
    if (newName === currentName) {
      newName = currentName + ' ';
    }

    console.log(`✍️ Updating Name to: "${newName}"`);

    // Edit name
    await nameInput.fill('');
    await page.waitForTimeout(1000); // 1 sec wait
    await nameInput.fill(newName);
    await page.waitForTimeout(1000); // 1 sec wait

    // Locate Save button
    const saveButton = page.locator('button:has-text("Save")').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save button in the modal.');
    }

    console.log('💾 Clicking Save button...');
    await page.waitForTimeout(1000); // 1 sec wait
    await saveButton.click();

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(6000);

    // Save screenshot
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! Apna profile updated successfully. Screenshot saved to ${screenshotPath}`);

  } catch (error) {
    console.error('\n❌ Apna Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
