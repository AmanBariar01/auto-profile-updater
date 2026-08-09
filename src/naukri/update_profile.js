/**
 * src/naukri/update_profile.js
 *
 * Automation script to touch/update your Naukri profile to keep the "Last Updated"
 * timestamp fresh. It toggles the casing of the profile name to trigger a profile save.
 *
 * Usage:
 *   node src/naukri/update_profile.js --email="your.email@gmail.com" --headless=false
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first Naukri session if empty)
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

// headless: 'true' = old headless (detectable), 'false' = headed, 'new' = new headless (stealth)
let headless = args.headless === 'true' ? true : args.headless === 'new' ? 'new' : false;

// 1. Resolve session — prefer JSON session file (storageState), fall back to persistent profile dir
const sessionDir = path.resolve('src/auth/sessions');
let email = args.email || args.username;
let sessionPath;

if (email) {
  const safeEmailArg = email.replace(/[^a-zA-Z0-9]/g, '_');
  const candidateJson = path.join(sessionDir, `naukri_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: first check for JSON session files
  console.log('🔍 No email specified. Scanning src/auth/sessions/ for Naukri session files...');
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('naukri_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('naukri_', '').replace('.json', '');
        console.log(`💡 Auto-detected Naukri JSON session: "${files[0]}"`);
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
        const dirs = fs.readdirSync(authDir).filter(f => {
          const isPlatform = f.includes('_indeed_') || f.includes('_foundit_') || f.includes('_greenhouse_') || f.includes('_apna_') || f.includes('_hirist_') || f.includes('_uplers_') || f.includes('_mycareernet_') || f.includes('_instahyre_') || f.includes('_unstop_') || f.includes('_iimjobs_');
          return f.startsWith('user_data_') && !isPlatform && f !== 'user_data_default';
        });
        if (dirs.length > 0) {
          email = dirs[0].replace('user_data_', '');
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
const userDataDir = path.resolve('src/auth', `user_data_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (!useJsonSession && !fs.existsSync(userDataDir)) {
  console.error(`❌ Error: No Naukri session found (neither JSON nor persistent profile).`);
  console.error('Please run the authentication setup script first:');
  console.error(`  npm run naukri:setup -- --email="your.email@gmail.com"`);
  process.exit(1);
}

console.log('--------------------------------------------------');
console.log('🚀 Starting Naukri.com Profile Update...');
console.log(`📧 Session  : ${useJsonSession ? sessionPath : userDataDir}`);
console.log(`🖥️ Headless Mode      : ${headless}`);
console.log('--------------------------------------------------');

(async () => {
  let browser, context;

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

  // Stealth: Use a current Chrome user agent
  const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';

  // Launch persistent context with real Chrome window
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chrome',
    headless: headless,
    slowMo: 300, // Visible human-like speed
    viewport: null, // Full native window
    userAgent: CHROME_UA,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    proxy: proxyConfig,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  // If storageState JSON exists, load cookies into context
  if (useJsonSession) {
    try {
      const stateData = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
      if (stateData.cookies && stateData.cookies.length > 0) {
        await context.addCookies(stateData.cookies);
      }
    } catch (e) {
      console.log('⚠️ Could not inject storageState cookies:', e.message);
    }
  }

  // Stealth: patch navigator.webdriver and other bot detection vectors
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-IN', 'en-US', 'en'] });
  });

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  // Create screenshots directory if it doesn't exist
  const screenshotDir = path.resolve('screenshots/naukri');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    // Navigate to profile page
    console.log('🌐 Opening Naukri Profile page...');
    await page.goto('https://www.naukri.com/mnjuser/profile', { waitUntil: 'commit', timeout: 60000 });
    
    console.log('⏳ Waiting for page to load completely...');
    // Wait for network idle or 15s, whichever comes first
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(3000);

    // Check for Akamai/CDN WAF "Access Denied" block
    const pageTitle = await page.title();
    const bodyText = await page.evaluate(() => document.body?.innerText?.substring(0, 300) || '');
    if (pageTitle === 'Access Denied' || bodyText.includes('Access Denied') || bodyText.includes('edgesuite.net')) {
      throw new Error('WAF_BLOCKED: Akamai/CDN blocked this request. The proxy IP is flagged.');
    }

    // Verify session active
    const currentUrl = page.url();
    if (currentUrl.includes('naukri.com/nlogin') || currentUrl.includes('naukri.com/login')) {
      throw new Error(`Saved session has expired or is invalid. Please log in again using:\n  npm run naukri:setup -- --email="${email}"`);
    }

    // Locate "Edit Basic Details" icon — try multiple selector strategies
    console.log('🔍 Locating Basic Details Edit button...');
    const editSelectors = [
      'em.icon.edit',
      '.edit.icon',
      'span.edit-icon',
      '[class*="editIcon"]',
      '[class*="edit-icon"]',
      'span[class*="edit"]',
      'em[class*="icon"][class*="edit"]',
      '.widgetHead span[class*="icon"]'
    ];
    let editIcon = null;
    for (const sel of editSelectors) {
      const candidate = page.locator(sel).first();
      if (await candidate.count() > 0) {
        editIcon = candidate;
        console.log(`   ✓ Found edit button with selector: ${sel}`);
        break;
      }
    }
    if (!editIcon) {
      throw new Error('Could not find the Edit button on the profile page. The UI structure may have changed.');
    }

    // Dismiss any active popups, overlays, or chatbots
    try {
      await page.keyboard.press('Escape');
      const closeButtons = page.locator('.crossIcon, .close-icon, [class*="closeIcon"], button:has-text("Later"), button:has-text("Skip"), button:has-text("Remind me later"), .chat-close, .chatbot-close');
      if (await closeButtons.count() > 0) {
        await closeButtons.first().click({ force: true }).catch(() => {});
      }
      // Remove or hide any lingering md__backdrop if present
      await page.evaluate(() => {
        const backdrops = document.querySelectorAll('.md__backdrop, .drawer-backdrop');
        backdrops.forEach(b => b.remove());
      }).catch(() => {});
    } catch (e) {}

    console.log('🖱️ Clicking Edit button...');
    try {
      await editIcon.click({ timeout: 5000 });
    } catch (e) {
      console.log('   ⚠️ Standard click intercepted, attempting force click...');
      await editIcon.evaluate(el => el.click()).catch(() => editIcon.click({ force: true }));
    }
    await page.waitForTimeout(1500);
    
    console.log('⏳ Waiting for edit drawer/modal to open...');
    const nameInput = page.locator('input#name');
    await nameInput.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {
      throw new Error('Timeout waiting for the name input field in the edit drawer.');
    });
    await page.waitForTimeout(1000);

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

    // Fallback: If toggling case yields the same string (e.g. special characters/numbers), append/remove a dot
    if (newName === currentName) {
      if (currentName.endsWith('.')) {
        newName = currentName.slice(0, -1);
      } else {
        newName = currentName + '.';
      }
    }

    console.log(`✍️ Updating name to: "${newName}"`);
    
    // Clear and fill new name
    await nameInput.fill('');
    await page.waitForTimeout(1000);
    await nameInput.fill(newName);
    await page.waitForTimeout(1000);

    // Locate Save button
    const saveButton = page.locator('button#saveBasicDetailsBtn, #saveBasicDetailsBtn').first();
    if (await saveButton.count() === 0) {
      throw new Error('Could not locate the Save button (#saveBasicDetailsBtn) inside the edit drawer.');
    }

    console.log('💾 Clicking Save button...');
    await page.waitForTimeout(1000);
    try {
      await saveButton.click({ timeout: 5000 });
    } catch (e) {
      await saveButton.evaluate(el => el.click()).catch(() => saveButton.click({ force: true }));
    }

    console.log('⏳ Waiting for save completion...');
    await page.waitForTimeout(5000);

    // Take screenshot of updated state
    const screenshotPath = path.join(screenshotDir, `update_profile_success.png`);
    await page.screenshot({ path: screenshotPath }).catch(err => {
      console.log(`⚠️ Screenshot capture skipped: ${err.message}`);
    });

    console.log(`✅ Success! Profile updated successfully. Screenshot saved to ${screenshotPath}`);
    console.log('👀 Keeping window open for 4 seconds for you to view...');
    await page.waitForTimeout(4000);

  } catch (error) {
    console.error('\n❌ Profile Update Failed:', error.message);
    const errScreenshotPath = path.join(screenshotDir, `update_profile_error.png`);
    await page.screenshot({ path: errScreenshotPath }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
