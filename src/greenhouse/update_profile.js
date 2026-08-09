/**
 * src/greenhouse/update_profile.js
 *
 * Automation script to touch/update your Greenhouse candidate profile
 * to refresh your "Last Updated" timestamp. It toggles the casing of the profile's first/last name.
 *
 * Usage:
 *   node src/greenhouse/update_profile.js --email="your.email@gmail.com" --headless=false
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first Greenhouse profile if empty)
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
  userDataDir = path.resolve('src/auth', `user_data_greenhouse_${safeEmail}`);
} else {
  console.log('🔍 No email specified. Scanning src/auth/ for Greenhouse profiles...');
  try {
    const authDir = path.resolve('src/auth');
    if (fs.existsSync(authDir)) {
      const dirs = fs.readdirSync(authDir).filter(f => f.startsWith('user_data_greenhouse_'));
      const nonDefault = dirs.find(d => d !== 'user_data_greenhouse_default');
      if (nonDefault) {
        userDataDir = path.join(authDir, nonDefault);
        email = nonDefault.replace('user_data_greenhouse_', '');
        console.log(`💡 Detected Greenhouse session profile: "${email}"`);
      } else if (dirs.includes('user_data_greenhouse_default')) {
        userDataDir = path.join(authDir, 'user_data_greenhouse_default');
        email = 'default';
        console.log(`💡 Detected Greenhouse session profile: "default"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session directories:', e.message);
  }
}

if (!userDataDir) {
  console.error('❌ Error: No Greenhouse session directories found in src/auth/');
  console.error('Please run the authentication setup script first:');
  console.error('  npm run greenhouse:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

console.log('--------------------------------------------------');
console.log('🚀 Starting Greenhouse Profile Update...');
console.log(`📧 Profile Directory : ${userDataDir}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

if (!fs.existsSync(userDataDir)) {
  console.error(`❌ Error: Profile directory not found at: ${userDataDir}`);
  console.error('Please run the authentication setup script first:');
  console.error('  npm run greenhouse:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

(async () => {
  // 1. Resolve session directory / JSON session file
  const sessionDir = path.resolve('src/auth/sessions');
  const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
  const sessionPath = path.join(sessionDir, `greenhouse_${safeEmail}.json`);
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
  const screenshotDir = path.resolve('screenshots/greenhouse');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // 1. Go to Greenhouse Account page
    console.log('🌐 Opening Greenhouse Account page...');
    await page.goto('https://my.greenhouse.io/account', { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    console.log('⏳ Waiting for page to load completely...');
    await page.waitForTimeout(6000);

    const currentUrl = page.url();
    if (currentUrl.includes('login') || currentUrl.includes('seeker/auth')) {
      throw new Error(`Saved login session is expired or invalid. Please log in again using:\n  npm run greenhouse:setup -- --email="${email}"`);
    }

    // 2. Locate First Name and Last Name fields
    console.log('🔍 Locating First Name and Last Name fields...');
    const firstNameInput = page.locator('input#first-name').first();
    const lastNameInput = page.locator('input#last-name').first();

    if (await firstNameInput.count() === 0 || await lastNameInput.count() === 0) {
      throw new Error('Could not find First Name or Last Name inputs. The page structure might have changed.');
    }

    // Retrieve current values
    const currentFirstName = (await firstNameInput.inputValue()).trim();
    const currentLastName = (await lastNameInput.inputValue()).trim();

    if (!currentFirstName) {
      throw new Error('First Name field is empty or could not be read.');
    }
    console.log(`👤 Current First Name: "${currentFirstName}"`);
    console.log(`👤 Current Last Name : "${currentLastName}"`);

    // Toggle casing (e.g. "sachin" & "kumar" <-> "Sachin" & "Kumar")
    let newFirstName, newLastName;
    const isLower = currentFirstName === currentFirstName.toLowerCase() && currentLastName === currentLastName.toLowerCase();

    if (isLower) {
      // Convert to Title Case
      newFirstName = currentFirstName.charAt(0).toUpperCase() + currentFirstName.slice(1).toLowerCase();
      newLastName = currentLastName.charAt(0).toUpperCase() + currentLastName.slice(1).toLowerCase();
    } else {
      // Convert to lowercase
      newFirstName = currentFirstName.toLowerCase();
      newLastName = currentLastName.toLowerCase();
    }

    // Fallback: Just in case they are still identical, append/remove a trailing space
    if (newFirstName === currentFirstName) {
      newFirstName = currentFirstName + ' ';
    }

    console.log(`✍️ Updating First Name to: "${newFirstName}"`);
    console.log(`✍️ Updating Last Name to : "${newLastName}"`);

    // Fill new name values
    await firstNameInput.fill('');
    await page.waitForTimeout(1000); // 1 sec wait
    await firstNameInput.fill(newFirstName);
    await page.waitForTimeout(1000); // 1 sec wait

    await lastNameInput.fill('');
    await page.waitForTimeout(1000); // 1 sec wait
    await lastNameInput.fill(newLastName);
    await page.waitForTimeout(1000); // 1 sec wait

    // Locate Save button
    const saveButton = page.locator('button:has-text("Save changes")').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save changes button.');
    }

    console.log('💾 Clicking Save changes button...');
    await page.waitForTimeout(1000); // 1 sec wait
    await saveButton.click();

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(6000);

    // Take screenshot of updated state
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! Greenhouse profile updated successfully. Screenshot saved to ${screenshotPath}`);

  } catch (error) {
    console.error('\n❌ Greenhouse Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
