/**
 * src/linkedin/update_profile.js
 *
 * Automation script to touch/update your LinkedIn profile to keep the "Last Updated"
 * timestamp fresh. It toggles the casing of the profile's first and last name to trigger a save.
 *
 * Usage:
 *   node src/linkedin/update_profile.js --email="your.email@gmail.com" --headless=false
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first LinkedIn profile if empty)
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

// 1. Resolve dynamic session file
let email = args.email;
let sessionPath;

// Resolve session file — auto-detect if no email given
const sessionDir2 = path.resolve('src/auth/sessions');
let resolvedEmail2 = args.email;
let sessionPath2;

if (resolvedEmail2) {
  const safe2 = resolvedEmail2.replace(/[^a-zA-Z0-9]/g, '_');
  sessionPath2 = path.join(sessionDir2, `linkedin_${safe2}.json`);
} else {
  // Auto-detect: prefer non-default session, fall back to linkedin_default.json
  try {
    if (fs.existsSync(sessionDir2)) {
      const files2 = fs.readdirSync(sessionDir2).filter(f => f.startsWith('linkedin_') && f.endsWith('.json'));
      const nonDefault2 = files2.find(f => f !== 'linkedin_default.json');
      if (nonDefault2) {
        sessionPath2 = path.join(sessionDir2, nonDefault2);
        resolvedEmail2 = nonDefault2.replace('linkedin_', '').replace('.json', '');
        console.log(`💡 Auto-detected LinkedIn session: "${nonDefault2}"`);
      } else if (files2.includes('linkedin_default.json')) {
        sessionPath2 = path.join(sessionDir2, 'linkedin_default.json');
        resolvedEmail2 = 'default';
        console.log(`💡 Using LinkedIn session: "linkedin_default.json"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }
}

if (!sessionPath2) sessionPath2 = path.join(sessionDir2, 'linkedin_default.json');

// Re-assign to the names the rest of the file expects
email = resolvedEmail2 || 'default';
sessionPath = sessionPath2;

if (!sessionPath || !fs.existsSync(sessionPath)) {
  console.error('❌ Error: No LinkedIn session files found in src/auth/sessions/');
  console.error('Please run the authentication setup script first:');
  console.error('  npm run linkedin:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

console.log('--------------------------------------------------');
console.log('🚀 Starting LinkedIn Profile Update...');
console.log(`📧 Session State File: ${sessionPath}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

if (!fs.existsSync(sessionPath)) {
  console.error(`❌ Error: Session state file not found at: ${sessionPath}`);
  console.error('Please run the authentication setup script first:');
  console.error('  npm run linkedin:setup -- --email="your.email@gmail.com"');
  process.exit(1);
}

(async () => {
  const browser = await chromium.launch({
    headless: headless,
    slowMo: 150, // Human-like slowdown
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  const context = await browser.newContext({
    storageState: sessionPath,
    viewport: null,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  // Create screenshots directory if it doesn't exist
  const screenshotDir = path.resolve('screenshots/linkedin');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // 1. Go to LinkedIn feed to resolve the profile URL
    console.log('🌐 Navigating to LinkedIn Feed to resolve profile URL...');
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(5000);

    const currentUrl = page.url();
    if (currentUrl.includes('login') || currentUrl.includes('signup')) {
      throw new Error(`Saved login session is expired or invalid. Please log in again using:\n  npm run linkedin:setup -- --email="${email}"`);
    }

    const profileLinkLocator = page.locator('a[href*="/in/"]').first();
    let profileUrl = '';
    if (await profileLinkLocator.count() > 0) {
      const href = await profileLinkLocator.getAttribute('href');
      if (href) {
        profileUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href}`;
      }
    }

    if (!profileUrl) {
      console.log('⚠️ Could not find profile link on feed page. Trying legacy view URL...');
      await page.goto('https://www.linkedin.com/profile/view', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(5000);
      profileUrl = page.url();
    }

    if (!profileUrl || !profileUrl.includes('/in/')) {
      throw new Error('Could not resolve your LinkedIn profile URL. Make sure your session is active.');
    }

    // 2. Navigate straight to the profile edit intro page
    const cleanProfileUrl = profileUrl.split('?')[0].replace(/\/$/, '');
    const editUrl = `${cleanProfileUrl}/edit/intro/`;
    console.log(`🌐 Navigating directly to: ${editUrl}`);
    await page.goto(editUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    console.log('⏳ Waiting for edit form to load...');
    await page.waitForTimeout(6000);

    // Locate first name and last name input fields
    console.log('🔍 Locating First Name and Last Name fields...');
    const firstNameInput = page.getByLabel('First name', { exact: false }).first();
    const lastNameInput = page.getByLabel('Last name', { exact: false }).first();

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
    await firstNameInput.fill(newFirstName);
    await page.waitForTimeout(500);

    await lastNameInput.fill('');
    await lastNameInput.fill(newLastName);
    await page.waitForTimeout(500);

    // Locate Save button
    const saveButton = page.locator('button:has-text("Save")').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save button on the page.');
    }

    console.log('💾 Clicking Save button...');
    await saveButton.click();

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(6000);

    // Take screenshot of updated state
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! LinkedIn profile updated successfully. Screenshot saved to ${screenshotPath}`);

  } catch (error) {
    console.error('\n❌ LinkedIn Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
