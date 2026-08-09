/**
 * src/foundit/update_profile.js
 *
 * Automation script to touch/update your Foundit.in (formerly Monster India) profile
 * to refresh your "Last Updated" timestamp. It toggles the casing of the profile's full name.
 *
 * Usage:
 *   node src/foundit/update_profile.js --email="your.email@gmail.com" --headless=false
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first Foundit profile if empty)
 *   --headless: Run in headless mode "true" or headed "false" (optional, defaults to "false")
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

// 1. Resolve dynamic session directory
let email = args.email;
let userDataDir;

if (email) {
  const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
  userDataDir = path.resolve('src/auth', `user_data_foundit_${safeEmail}`);
} else {
  console.log('🔍 No email specified. Scanning src/auth/ for Foundit profiles...');
  try {
    const authDir = path.resolve('src/auth');
    if (fs.existsSync(authDir)) {
      const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_foundit_'));
      const nonDefault = dirs.find(d => d !== 'user_data_foundit_default');
      if (nonDefault) {
        userDataDir = path.join(authDir, nonDefault);
        email = nonDefault.replace('user_data_foundit_', '');
        console.log(`💡 Detected Foundit session profile: "${email}"`);
      } else if (dirs.includes('user_data_foundit_default')) {
        userDataDir = path.join(authDir, 'user_data_foundit_default');
        email = 'default';
        console.log(`💡 Detected Foundit session profile: "default"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session directories:', e.message);
  }
}

if (!userDataDir) {
  console.error('❌ Error: No Foundit session directories found in src/auth/');
  console.error('Please run the authentication setup script first:');
  console.error('  npm run foundit:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

console.log('--------------------------------------------------');
console.log('🚀 Starting Foundit.in Profile Update...');
console.log(`📧 Profile Directory : ${userDataDir}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

if (!fs.existsSync(userDataDir)) {
  console.error(`❌ Error: Profile directory not found at: ${userDataDir}`);
  console.error('Please run the authentication setup script first:');
  console.error('  npm run foundit:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

(async () => {
  // 1. Resolve session directory / JSON session file
  const sessionDir = path.resolve('src/auth/sessions');
  const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
  const sessionPath = path.join(sessionDir, `foundit_${safeEmail}.json`);
  const useJsonSession = fs.existsSync(sessionPath);
  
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

  // Create screenshots directory if it doesn't exist
  const screenshotDir = path.resolve('screenshots/foundit');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // 1. Go to Foundit seeker profile page
    console.log('🌐 Opening Foundit.in Seeker Profile page...');
    await page.goto('https://www.foundit.in/seeker/profile', { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    console.log('⏳ Waiting for page to load completely...');
    await page.waitForTimeout(6000);

    const currentUrl = page.url();
    if (currentUrl.includes('login') || currentUrl.includes('seeker/auth')) {
      throw new Error(`Saved login session is expired or invalid. Please log in again using:\n  npm run foundit:setup -- --email="${email}"`);
    }

    // 2. Locate Basic Details Edit button
    console.log('🔍 Locating Basic Details Edit button...');
    const editBtn = page.locator('button#SECTION_EDIT_BUTTON').first();
    if (await editBtn.count() === 0) {
      throw new Error('Could not find the Edit button (button#SECTION_EDIT_BUTTON) on the profile page.');
    }

    console.log('🖱️ Clicking Edit button...');
    await editBtn.click();
    await page.waitForTimeout(1000); // 1 sec wait

    console.log('⏳ Waiting for edit drawer/modal to open...');
    const nameInput = page.locator('input#fullName');
    await nameInput.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {
      throw new Error('Timeout waiting for the name input field (input#fullName) in the edit drawer.');
    });
    await page.waitForTimeout(1000); // 1 sec wait

    // Retrieve current name
    const currentName = (await nameInput.inputValue()).trim();
    if (!currentName) {
      throw new Error('Name input is empty or could not be read.');
    }
    console.log(`👤 Current Profile Name: "${currentName}"`);

    // Toggle casing (e.g. "sachin kumar" <-> "Sachin Kumar")
    let newName;
    const isLower = currentName === currentName.toLowerCase();
    if (isLower) {
      newName = currentName.replace(/\b\w/g, c => c.toUpperCase());
    } else {
      newName = currentName.toLowerCase();
    }

    // Fallback: If toggling case yields the same string, append/remove a space
    if (newName === currentName) {
      newName = currentName + ' ';
    }

    console.log(`✍️ Updating name to: "${newName}"`);
    
    // Clear and fill new name
    await nameInput.fill('');
    await page.waitForTimeout(1000); // 1 sec wait
    await nameInput.fill(newName);
    await page.waitForTimeout(1000); // 1 sec wait

    // Locate Save button
    const saveButton = page.locator('button:has-text("Save")').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save button on the edit page.');
    }

    console.log('💾 Clicking Save button...');
    await page.waitForTimeout(1000); // 1 sec wait
    await saveButton.click();

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(6000);

    // Take screenshot of updated state
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! Foundit.in profile updated successfully. Screenshot saved to ${screenshotPath}`);

  } catch (error) {
    console.error('\n❌ Foundit.in Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
