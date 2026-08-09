/**
 * src/indeed/update_profile.js
 *
 * Automation script to touch/update your Indeed profile to keep the "Last Updated"
 * timestamp fresh. It toggles the casing of the profile's first and last name to trigger a save.
 *
 * Usage:
 *   node src/indeed/update_profile.js --email="your.email@gmail.com" --headless=false
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first Indeed profile if empty)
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

// 1. Resolve/Detect profile email
let email = args.email || args.username;
if (!email) {
  console.log('🔍 No email specified. Scanning src/auth/ for existing Indeed profiles...');
  try {
    const authDir = path.resolve('src/auth');
    if (fs.existsSync(authDir)) {
      const dirs = fs.readdirSync(authDir).filter(f => {
        return f.startsWith('user_data_indeed_') && f !== 'user_data_indeed_default';
      });
      if (dirs.length > 0) {
        // e.g. user_data_indeed_sachinmehtab_gmail_com -> sachinmehtab_gmail_com
        const profileDirName = dirs[0];
        email = profileDirName.replace('user_data_indeed_', '');
        console.log(`💡 Detected Indeed session profile: "${email}"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning profile directories:', e.message);
  }
}

if (!email) {
  email = 'default';
}

const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const userDataDir = path.resolve('src/auth', `user_data_indeed_${safeEmail}`);

console.log('--------------------------------------------------');
console.log('🚀 Starting Indeed.com Profile Update...');
console.log(`📧 Profile Directory : ${userDataDir}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

if (!fs.existsSync(userDataDir)) {
  console.error(`❌ Error: Persistent session profile not found at: ${userDataDir}`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run indeed:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

(async () => {
  // 1. Resolve session directory / JSON session file
  const sessionDir = path.resolve('src/auth/sessions');
  const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
  const sessionPath = path.join(sessionDir, `indeed_${safeEmail}.json`);
  const useJsonSession = fs.existsSync(sessionPath);
  
  // Resolve proxy from environment variable if set
  const proxyUrl = process.env.PROXY_URL;
  let proxyConfig = undefined;
  if (proxyUrl) {
    try {
      const parsed = new URL(proxyUrl);
      proxyConfig = {
        server: `${parsed.protocol}//${parsed.host}`
      };
      if (parsed.username) {
        proxyConfig.username = decodeURIComponent(parsed.username);
      }
      if (parsed.password) {
        proxyConfig.password = decodeURIComponent(parsed.password);
      }
      console.log(`📡 Using proxy: ${parsed.protocol}//${parsed.host}`);
    } catch (e) {
      console.error('⚠️ Invalid PROXY_URL:', e.message);
    }
  }

  let browser, context;
  if (useJsonSession) {
    console.log(`ℹ️ Loading session from JSON: ${sessionPath}`);
    browser = await chromium.launch({
      headless: headless,
      slowMo: 150,
      proxy: proxyConfig,
      args: ['--disable-blink-features=AutomationControlled', '--start-maximized']
    });
    context = await browser.newContext({
      storageState: sessionPath,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      proxy: proxyConfig
    });
  } else {
    console.log(`ℹ️ Using persistent profile: ${userDataDir}`);
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: headless,
      slowMo: 150,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      proxy: proxyConfig,
      args: ['--disable-blink-features=AutomationControlled', '--start-maximized']
    });
  }

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  // Create screenshots directory if it doesn't exist
  const screenshotDir = path.resolve('screenshots/indeed');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // Navigate straight to Indeed contact edit page
    console.log('🌐 Opening Indeed Contact Edit page...');
    await page.goto('https://profile.indeed.com/edit/contact', { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    console.log('⏳ Waiting for page to load completely...');
    await page.waitForTimeout(6000);

    // Verify session active
    const currentUrl = page.url();
    if (currentUrl.includes('login') || currentUrl.includes('secure.indeed.com/auth')) {
      throw new Error(`Saved session has expired or is invalid. Please log in again using:\n  npm run indeed:setup -- --email="${email}"`);
    }

    // Locate first name and last name input fields
    console.log('🔍 Locating First Name and Last Name fields...');
    const firstNameInput = page.locator('input[name="firstName"]').first();
    const lastNameInput = page.locator('input[name="lastName"]').first();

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

    // Toggle casing (e.g. "SACHiN" & "MAR" <-> "Sachin" & "Mar")
    let newFirstName, newLastName;
    const isAllUpper = currentFirstName === currentFirstName.toUpperCase() && currentLastName === currentLastName.toUpperCase();

    if (isAllUpper) {
      // Convert to Title Case
      newFirstName = currentFirstName.charAt(0).toUpperCase() + currentFirstName.slice(1).toLowerCase();
      newLastName = currentLastName.charAt(0).toUpperCase() + currentLastName.slice(1).toLowerCase();
    } else {
      // Convert to uppercase
      newFirstName = currentFirstName.toUpperCase();
      newLastName = currentLastName.toUpperCase();
    }

    // Fallback: Just in case they are still identical, append/remove a trailing space
    if (newFirstName === currentFirstName) {
      newFirstName = currentFirstName + ' ';
    }

    console.log(`✍️ Updating First Name to: "${newFirstName}"`);
    console.log(`✍️ Updating Last Name to : "${newLastName}"`);

    // Fill new name values
    await firstNameInput.fill('');
    await firstNameInput.fill(newFirstName);
    await page.waitForTimeout(500);

    await lastNameInput.fill('');
    await lastNameInput.fill(newLastName);
    await page.waitForTimeout(500);

    // Locate Save button
    const saveButton = page.locator('button[data-testid="form-submit"], button:has-text("Save")').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save button on the page.');
    }

    console.log('💾 Clicking Save button...');
    await saveButton.click();

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(5000);

    // Take screenshot of updated state
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! Indeed profile updated successfully. Screenshot saved to ${screenshotPath}`);

  } catch (error) {
    console.error('\n❌ Indeed Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
