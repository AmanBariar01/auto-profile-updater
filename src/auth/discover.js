/**
 * src/auth/discover.js
 *
 * Automatically scans Comet, Arc, Google Chrome, and Playwright profiles
 * for a logged-in session matching a specified Google/Gmail account,
 * then extracts it to the sessions folder.
 *
 * Usage:
 *   node src/auth/discover.js --email="your.email@gmail.com"
 */

import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Parse arguments
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    args[parts[0].substring(2)] = parts.slice(1).join('=');
  }
});

const targetEmail = args.email;

if (!targetEmail) {
  console.error('\n❌  Missing required argument: --email="your.email@gmail.com"');
  console.log('Usage: node src/auth/discover.js --email="example@gmail.com"\n');
  process.exit(1);
}

const safeEmail = targetEmail.replace(/[^a-zA-Z0-9]/g, '_');
const sessionDir = path.resolve('src/auth/sessions');
const sessionPath = path.join(sessionDir, `${safeEmail}.json`);

const TEMP_PROFILE_DIR = path.resolve('./temp-profile');
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const CANDIDATE_PROFILES = [
  {
    name: 'Comet (Default)',
    path: '/Users/sachinkumar/Library/Application Support/Comet/Default'
  },
  {
    name: 'Arc (Default)',
    path: '/Users/sachinkumar/Library/Application Support/Arc/User Data/Default'
  },
  {
    name: 'Google Chrome (Default)',
    path: '/Users/sachinkumar/Library/Application Support/Google/Chrome/Default'
  },
  {
    name: 'Chrome Playwright (Default)',
    path: '/Users/sachinkumar/Library/Application Support/Google/Chrome_Playwright/Default'
  }
];

function prepareTempProfile(srcProfilePath) {
  if (fs.existsSync(TEMP_PROFILE_DIR)) {
    fs.rmSync(TEMP_PROFILE_DIR, { recursive: true, force: true });
  }
  
  const destDefault = path.join(TEMP_PROFILE_DIR, 'Default');
  fs.mkdirSync(destDefault, { recursive: true });

  const filesToCopy = ['Cookies', 'Preferences', 'Login Data'];
  for (const file of filesToCopy) {
    const srcFile = path.join(srcProfilePath, file);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, path.join(destDefault, file));
    }
  }

  const srcLocalStorage = path.join(srcProfilePath, 'Local Storage');
  if (fs.existsSync(srcLocalStorage)) {
    const destLocalStorage = path.join(destDefault, 'Local Storage');
    fs.mkdirSync(destLocalStorage, { recursive: true });
    
    const files = fs.readdirSync(srcLocalStorage);
    for (const f of files) {
      const srcF = path.join(srcLocalStorage, f);
      const destF = path.join(destLocalStorage, f);
      if (fs.lstatSync(srcF).isFile()) {
        fs.copyFileSync(srcF, destF);
      }
    }
  }
}

async function testProfileForEmail(profileName) {
  console.log(`\n🔍  Scanning profile: ${profileName}...`);
  let context;
  try {
    context = await chromium.launchPersistentContext(TEMP_PROFILE_DIR, {
      headless: true,
      userAgent: USER_AGENT,
      viewport: { width: 1280, height: 720 },
    });

    const page = await context.newPage();
    
    // Open Google Account page to verify active email session
    await page.goto('https://myaccount.google.com/email', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);

    const bodyText = await page.innerText('body');
    
    if (bodyText.toLowerCase().includes(targetEmail.toLowerCase())) {
      console.log(`🎉  Match found! Active session for "${targetEmail}" discovered in: ${profileName}`);
      
      // Save state to account-specific session file
      if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
      }
      await context.storageState({ path: sessionPath });
      console.log(`💾  Saved login session to: ${sessionPath}`);
      await context.close();
      return true;
    } else {
      console.log(`❌  Active session for "${targetEmail}" not found in: ${profileName}`);
    }
  } catch (error) {
    console.error(`⚠️   Error scanning ${profileName}:`, error.message);
  } finally {
    if (context) {
      try {
        await context.close();
      } catch (e) {}
    }
  }
  return false;
}

async function run() {
  console.log(`🔍  Searching for active Google session for: ${targetEmail}`);
  let found = false;

  for (const candidate of CANDIDATE_PROFILES) {
    if (!fs.existsSync(candidate.path)) {
      continue;
    }

    try {
      prepareTempProfile(candidate.path);
      const success = await testProfileForEmail(candidate.name);
      if (success) {
        found = true;
        break;
      }
    } catch (err) {
      console.error(`⚠️   Failed checking profile ${candidate.name}:`, err.message);
    }
  }

  // Cleanup temp profile folder
  if (fs.existsSync(TEMP_PROFILE_DIR)) {
    try {
      fs.rmSync(TEMP_PROFILE_DIR, { recursive: true, force: true });
    } catch (e) {}
  }

  if (found) {
    console.log(`\n🌟  Done! Session file created at: ${sessionPath}`);
  } else {
    console.log(`\n❌  Could not find any active session for "${targetEmail}" in local browsers.`);
    console.log(`    Please run the manual setup script to log in:`);
    console.log(`    node src/auth/setup.js --email="${targetEmail}"`);
  }
}

run();
