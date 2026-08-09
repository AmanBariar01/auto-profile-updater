/**
 * src/linkedin/post.js
 *
 * Standalone automation script to publish a post on LinkedIn using a saved session.
 *
 * Usage:
 *   node src/linkedin/post.js --email="your.email@gmail.com" --file="LinkedIn/post"
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, defaults to "default")
 *   --file: Path to the text file containing the post content (optional, defaults to "LinkedIn/post")
 *   --headless: Run in headless mode "true" or headed "false" (optional, defaults to "false")
 */

import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// Parse arguments
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    const key = parts[0].substring(2);
    args[key] = parts.slice(1).join('=');
  }
});

const postFilePath = args.file || 'LinkedIn/post';
const headless = args.headless === 'true';

// Resolve absolute path for the post file
const absPostPath = path.resolve(postFilePath);
if (!fs.existsSync(absPostPath)) {
  console.error(`❌ Post content file not found at: ${absPostPath}`);
  process.exit(1);
}

const postContent = fs.readFileSync(absPostPath, 'utf8').trim();
if (!postContent) {
  console.error(`❌ Post content file at ${absPostPath} is empty.`);
  process.exit(1);
}

// Resolve dynamic session file — auto-detect if no email given
const sessionDirP = path.resolve('src/auth/sessions');
let resolvedEmailP = args.email;
let sessionPath;

if (resolvedEmailP) {
  const safeP = resolvedEmailP.replace(/[^a-zA-Z0-9]/g, '_');
  sessionPath = path.join(sessionDirP, `linkedin_${safeP}.json`);
} else {
  // Auto-detect: prefer non-default session, fall back to linkedin_default.json
  try {
    if (fs.existsSync(sessionDirP)) {
      const filesP = fs.readdirSync(sessionDirP).filter(f => f.startsWith('linkedin_') && f.endsWith('.json'));
      const nonDefaultP = filesP.find(f => f !== 'linkedin_default.json');
      if (nonDefaultP) {
        sessionPath = path.join(sessionDirP, nonDefaultP);
        resolvedEmailP = nonDefaultP.replace('linkedin_', '').replace('.json', '');
        console.log(`💡 Auto-detected LinkedIn session: "${nonDefaultP}"`);
      } else if (filesP.includes('linkedin_default.json')) {
        sessionPath = path.join(sessionDirP, 'linkedin_default.json');
        resolvedEmailP = 'default';
        console.log(`💡 Using LinkedIn session: "linkedin_default.json"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }
}

const email = resolvedEmailP || 'default';
if (!sessionPath) sessionPath = path.join(sessionDirP, `linkedin_${email.replace(/[^a-zA-Z0-9]/g, '_')}.json`);

if (!fs.existsSync(sessionPath)) {
  console.error(`❌ Session file not found at: ${sessionPath}`);
  console.error(`Please run the manual setup script first to log in:`);
  console.error(`  node src/auth/setup_linkedin.js --email="${email}"`);
  process.exit(1);
}

(async () => {
  console.log('🚀 Starting LinkedIn Post Automation...');
  console.log(`📧 Session  : ${sessionPath}`);
  console.log(`📝 Content  : ${absPostPath}`);
  console.log(`🖥️ Headless : ${headless}`);
  console.log(`\nPost Content Preview:\n----------------------------------------\n${postContent.substring(0, 300)}${postContent.length > 300 ? '...' : ''}\n----------------------------------------\n`);

  const browser = await chromium.launch({
    headless: headless,
    slowMo: 100,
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

  try {
    // 1. Go to LinkedIn feed
    console.log('🌐 Navigating to LinkedIn Feed...');
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded' });

    // Wait and check if we are redirected to login page
    await page.waitForTimeout(5000);
    const currentUrl = page.url();
    if (currentUrl.includes('linkedin.com/login') || currentUrl.includes('linkedin.com/signup')) {
      throw new Error(`Saved login session for ${email} has expired or is invalid. Please run the setup script again: node src/auth/setup_linkedin.js --email="${email}"`);
    }

    console.log('✅ LinkedIn feed loaded.');

    // 2. Click "Start a post" button
    console.log('➕ Locating "Start a post" button...');
    const startPostBtn = page.getByText('Start a post').filter({ visible: true }).first();
    await startPostBtn.waitFor({ state: 'visible', timeout: 15000 });
    await startPostBtn.click();
    console.log('🖱️ Clicked "Start a post" button.');

    // 3. Wait for the composer modal to open
    console.log('⏳ Waiting for composer editor to load...');
    const editor = page.locator('#interop-outlet .ql-editor, #interop-outlet div[contenteditable="true"], #interop-outlet div[role="textbox"]').first();
    await editor.waitFor({ state: 'visible', timeout: 15000 });
    await editor.click();
    await page.waitForTimeout(1000);

    // 4. Focus and paste the content
    console.log('✍️ Inserting post content...');
    await editor.focus();
    // Select all and clear in case of placeholders
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    // Using insertText is faster than type and correctly fires editor events
    await page.keyboard.insertText(postContent);
    await page.waitForTimeout(2000);

    // 5. Click "Post" button
    console.log('🚀 Locating "Post" button...');
    const postBtn = page.locator('#interop-outlet .share-actions__primary-action').first();
    await postBtn.waitFor({ state: 'visible', timeout: 10000 });

    const isDisabled = await postBtn.isDisabled();
    if (isDisabled) {
      console.log('⚠️ Post button is currently disabled. Waiting a moment for state update...');
      await page.waitForTimeout(2000);
    }

    console.log('🖱️ Clicking "Post" button...');
    await postBtn.click();

    // 6. Wait for verification
    console.log('⏳ Waiting for post submission to complete...');
    // Modal should close when successful
    await page.locator('#interop-outlet').waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {
      console.log('⚠️ Composer dialog did not close automatically. Verification might take longer.');
    });

    await page.waitForTimeout(3000);

    // Take screenshot to confirm success
    const screenshotDir = path.resolve('screenshots/linkedin');
    if (!fs.existsSync(screenshotDir)) {
      fs.mkdirSync(screenshotDir, { recursive: true });
    }
    const successScreenshot = path.join(screenshotDir, 'post-success.png');
    await page.screenshot({ path: successScreenshot });
    console.log(`📸 Confirmation screenshot saved to: ${successScreenshot}`);

    console.log('\n🎉 SUCCESS! LinkedIn post uploaded successfully!');
  } catch (err) {
    console.error('\n❌ Error posting to LinkedIn:', err.message);
    const screenshotDir = path.resolve('screenshots/linkedin');
    if (!fs.existsSync(screenshotDir)) {
      fs.mkdirSync(screenshotDir, { recursive: true });
    }
    const failScreenshot = path.join(screenshotDir, 'post-failure.png');
    await page.screenshot({ path: failScreenshot }).catch(() => {});
    console.log(`📸 Failure screenshot saved to: ${failScreenshot}`);
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
