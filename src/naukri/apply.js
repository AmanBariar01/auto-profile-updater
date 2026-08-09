/**
 * src/naukri/apply.js
 *
 * Standalone automation script to apply to jobs on Naukri using a saved session.
 *
 * Usage:
 *   node src/naukri/apply.js --email="your.email@gmail.com" --limit=10
 *
 * Arguments:
 *   --email: Email address associated with the saved session (optional, auto-detects first Naukri session if empty)
 *   --keywords: Comma-separated search keywords (optional, parsed from search_strategy.md if empty, default to "iOS Developer, macOS Developer")
 *   --location: Target job location (optional, defaults to "Bengaluru")
 *   --experience: Years of experience (optional, parsed from requirements if empty, default to "3")
 *   --limit: Maximum number of applications to submit in this run (optional, defaults to 5)
 *   --headless: Run in headless mode "true" or headed "false" (optional, defaults to "false")
 */

import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// If the saved session has expired, wait (no keypress needed) for the user to complete
// login in the same visible browser window, then persist the refreshed session so future
// runs don't hit this again. Gives up after `timeoutMs` so an unattended run doesn't hang
// forever with nobody there to log in.
async function waitForLogin(page, context, { useJsonSession, sessionPath }, timeoutMs = 180000) {
  console.log(`\n🔒 Naukri session appears to be logged out (expired).`);
  console.log(`   Please log in (including OTP/CAPTCHA if asked) in the browser window.`);
  console.log(`⏳ Waiting up to ${Math.round(timeoutMs / 1000)}s for login to complete...\n`);

  await page.goto('https://www.naukri.com/nlogin/login', { waitUntil: 'domcontentloaded' }).catch(() => {});

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await page.waitForTimeout(3000);
    const currentUrl = page.url();
    const loginFieldCount = await page.locator('input#usernameField, input[placeholder*="Email ID / Username"]').filter({ visible: true }).count().catch(() => 0);
    if (!currentUrl.includes('nlogin') && !currentUrl.includes('/login') && loginFieldCount === 0) {
      console.log('✅ Login detected!');
      if (useJsonSession) {
        await context.storageState({ path: sessionPath }).catch(() => {});
        console.log(`💾 Refreshed saved session: ${sessionPath}`);
      } else {
        console.log('💾 Persistent profile will keep this session for next time.');
      }
      return true;
    }
  }
  console.log('❌ Timed out waiting for login. Skipping this run — please log in and re-run.');
  return false;
}

// Pre-flight check, run once before the search loop: confirms the saved session is
// actually still logged in, and if not, tries to recover via waitForLogin() rather than
// silently searching (and finding nothing) or crashing mid-run.
async function ensureLoggedIn(page, context, sessionInfo, headless) {
  await page.goto('https://www.naukri.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(2000);
  const loginLink = page.locator('a:has-text("Login"), button:has-text("Login")').filter({ visible: true });
  const isLoggedOut = page.url().includes('nlogin') || (await loginLink.count().catch(() => 0)) > 0;
  if (!isLoggedOut) return true;

  if (headless) {
    console.log('\n❌ Session expired and running headless — cannot show a login window here.');
    console.log('   Run this once headed (--headless=false, or via the JobApplyDaily scheduled task) to refresh login.');
    return false;
  }
  return waitForLogin(page, context, sessionInfo);
}

// Helper: parse command line args
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    const key = parts[0].substring(2);
    args[key] = parts.slice(1).join('=');
  }
});

const location = args.location || 'Bengaluru';
const limit = parseInt(args.limit || '5', 10);
const headless = args.headless === 'true';

// 1. Resolve session — prefer JSON session file (sessions/naukri_*.json) via storageState.
// Falls back to persistent profile directory only when no JSON file is found.
const sessionDir = path.resolve('src/auth/sessions');
let email = args.email;
let sessionPath;

if (email) {
  // Explicit email: look for matching JSON session file first
  const safeEmailArg = email.replace(/[^a-zA-Z0-9]/g, '_');
  const candidateJson = path.join(sessionDir, `naukri_${safeEmailArg}.json`);
  if (fs.existsSync(candidateJson)) {
    sessionPath = candidateJson;
  }
} else {
  // Auto-detect: scan sessions/ for any naukri_*.json file
  console.log('🔍 No email specified. Scanning src/auth/sessions/ for Naukri session files...');
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('naukri_') && f.endsWith('.json'));
      if (files.length > 0) {
        sessionPath = path.join(sessionDir, files[0]);
        email = files[0].replace('naukri_', '').replace('.json', '');
        console.log(`💡 Auto-detected Naukri session: "${files[0]}"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }
}

if (!email) email = 'default';
const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');

// Fall back to persistent profile directory if no JSON session found
const userDataDir = path.resolve('src/auth', `user_data_${safeEmail}`);
const useJsonSession = sessionPath && fs.existsSync(sessionPath);

if (useJsonSession) {
  console.log(`📂 Using JSON session file: ${sessionPath}`);
} else if (fs.existsSync(userDataDir)) {
  console.log(`📂 Using persistent profile directory: ${userDataDir}`);
} else {
  console.log(`⚠️ Warning: No session found. Script will start fresh — please complete login if prompted.`);
}

// Persisted "already processed" set — without this, re-running the script (e.g. on a
// schedule) re-finds the same search results every time and re-logs them as new rows,
// since nothing about a skipped/external job changes on Naukri's side to mark it seen.
const seenPath = path.resolve('apply-jobs/.state', `naukri_seen_${safeEmail}.json`);
function loadSeen() {
  try {
    if (fs.existsSync(seenPath)) return new Set(JSON.parse(fs.readFileSync(seenPath, 'utf8')));
  } catch (e) {}
  return new Set();
}
function markSeen(seenSet, url) {
  seenSet.add(url.split('?')[0]);
  fs.mkdirSync(path.dirname(seenPath), { recursive: true });
  fs.writeFileSync(seenPath, JSON.stringify([...seenSet], null, 2), 'utf8');
}
const seenUrls = loadSeen();

function parseRequirements() {
  const reqPath = path.resolve('apply-jobs/requirements');
  const defaults = {
    experience: '3',
    currentCompany: '42Gears Mobility Systems',
    noticePeriod: '90',
    location: 'Bengaluru',
    cctc: '1700000',
    ectc: '2200000',
    phone: '9501841073',
    linkedin: 'https://linkedin.com/in/sachinkumar6174',
    github: 'https://github.com/sachin6174'
  };
  
  if (!fs.existsSync(reqPath)) {
    return defaults;
  }
  
  try {
    const content = fs.readFileSync(reqPath, 'utf8');
    const getVal = (regex) => {
      const match = content.match(regex);
      return match ? match[1].trim() : '';
    };

    const expMatch = content.match(/Experience.*:\s*(\d+)/i);
    const experience = expMatch ? expMatch[1].trim() : defaults.experience;
    
    const companyMatch = content.match(/Current Company:\s*(.*)/i);
    const currentCompany = companyMatch ? companyMatch[1].trim() : defaults.currentCompany;
    
    const noticeMatch = content.match(/Notice Period:\s*(\d+)/i);
    const noticePeriod = noticeMatch ? noticeMatch[1].trim() : defaults.noticePeriod;
    
    const locMatch = content.match(/Current Location:\s*([^,\n\r]+)/i);
    const currentLoc = locMatch ? locMatch[1].trim() : defaults.location;
    
    // CTC extractions
    const cctcVal = getVal(/CCTC:\s*([^\n\r(]+)/i) || defaults.cctc;
    const ectcVal = getVal(/ECTC:\s*([^\n\r]+)/i) || defaults.ectc;

    // Contact/Social extractions
    const phoneMatch = content.match(/Phone:\s*([^\n\r]+)/i);
    const phone = phoneMatch ? phoneMatch[1].trim() : defaults.phone;

    const linkedinMatch = content.match(/LinkedIn:\s*([^\n\r]+)/i);
    const linkedin = linkedinMatch ? linkedinMatch[1].trim() : defaults.linkedin;

    const githubMatch = content.match(/GitHub:\s*([^\n\r]+)/i);
    const github = githubMatch ? githubMatch[1].trim() : defaults.github;

    return {
      experience,
      currentCompany,
      noticePeriod,
      location: currentLoc,
      cctc: cctcVal,
      ectc: ectcVal,
      phone,
      linkedin,
      github
    };
  } catch (e) {
    console.log('⚠️ Error parsing requirements file. Using defaults:', e.message);
    return defaults;
  }
}

function updateJobTracker(companyName, jobTitle, salary, jobUrl, status) {
  const trackerPath = path.resolve('apply-jobs/job_tracker.md');
  if (!fs.existsSync(trackerPath)) {
    console.log(`⚠️ job_tracker.md not found at ${trackerPath}`);
    return;
  }
  
  let content = fs.readFileSync(trackerPath, 'utf8');
  const lines = content.split(/\r?\n/);
  
  // Find "## Active Applications" index
  let activeAppsIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Active Applications')) {
      activeAppsIndex = i;
      break;
    }
  }
  
  if (activeAppsIndex === -1) {
    console.log('⚠️ Could not find "## Active Applications" section in job_tracker.md');
    return;
  }
  
  // Find table header below "## Active Applications"
  let tableHeaderIndex = -1;
  let tableSeparatorIndex = -1;
  for (let i = activeAppsIndex + 1; i < lines.length; i++) {
    if (lines[i].includes('| # | Date | Company | Role |')) {
      tableHeaderIndex = i;
      tableSeparatorIndex = i + 1;
      break;
    }
  }
  
  if (tableHeaderIndex === -1) {
    console.log('⚠️ Could not find Active Applications table in job_tracker.md');
    return;
  }
  
  // Scan existing rows
  let endOfTableIndex = tableSeparatorIndex + 1;
  let rows = [];
  while (endOfTableIndex < lines.length && lines[endOfTableIndex].trim().startsWith('|')) {
    rows.push({
      lineIndex: endOfTableIndex,
      text: lines[endOfTableIndex]
    });
    endOfTableIndex++;
  }
  
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  
  let nextIndex = 1;
  let statusEmoji = status === 'Applied' ? '📝 Applied' : '📞 Contacted'; // fallback / external
  if (status.includes('External')) {
    // Naukri redirected to the company's own site — nothing was actually submitted here,
    // this is a lead saved for you to apply manually. Label it as such so the tracker
    // doesn't read as a completed application when it isn't one.
    statusEmoji = '🔗 Lead Only (apply manually)';
  }

  // Clean company and title for Markdown format
  const cleanCompany = companyName.replace(/\|/g, '\\|').trim();
  const cleanTitle = jobTitle.replace(/\|/g, '\\|').trim();
  const cleanSalary = salary ? salary.replace(/\|/g, '\\|').trim() : '';

  // Check if we have only one row and it's the empty placeholder | 1 | | | | | | | | |
  if (rows.length === 1 && rows[0].text.replace(/\s+/g, '') === '|1|||||||||') {
    const newRow = `| 1 | ${today} | ${cleanCompany} | ${cleanTitle} | Naukri | ${statusEmoji} | ${cleanSalary} | | [Job Description](${jobUrl}) |`;
    lines[rows[0].lineIndex] = newRow;
    console.log('📝 Replaced empty placeholder row in job_tracker.md');
  } else {
    if (rows.length > 0) {
      const lastRow = rows[rows.length - 1].text;
      const parts = lastRow.split('|');
      if (parts.length > 1) {
        const lastIdx = parseInt(parts[1].trim(), 10);
        if (!isNaN(lastIdx)) {
          nextIndex = lastIdx + 1;
        } else {
          nextIndex = rows.length + 1;
        }
      }
    }
    
    const newRow = `| ${nextIndex} | ${today} | ${cleanCompany} | ${cleanTitle} | Naukri | ${statusEmoji} | ${cleanSalary} | | [Job Description](${jobUrl}) |`;
    lines.splice(endOfTableIndex, 0, newRow);
    console.log(`📝 Appended new row for ${cleanCompany} (${cleanTitle}) to job_tracker.md`);
  }
  
  // Update status summary count
  let statusSummaryIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Status Summary')) {
      statusSummaryIndex = i;
      break;
    }
  }
  
  if (statusSummaryIndex !== -1) {
    for (let i = statusSummaryIndex + 1; i < lines.length; i++) {
      if (lines[i].includes('📝 Applied')) {
        const parts = lines[i].split('|');
        if (parts.length > 2) {
          const currentCount = parseInt(parts[2].trim(), 10) || 0;
          parts[2] = ` ${currentCount + 1} `;
          lines[i] = parts.join('|');
        }
      }
      if (lines[i].includes('**Total**')) {
        const parts = lines[i].split('|');
        if (parts.length > 2) {
          const currentCount = parseInt(parts[2].trim().replace(/\*/g, ''), 10) || 0;
          parts[2] = ` **${currentCount + 1}** `;
          lines[i] = parts.join('|');
        }
        break;
      }
    }
  }
  
  // Update Weekly Stats (Week 1 is default)
  let weeklyStatsIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Weekly Stats')) {
      weeklyStatsIndex = i;
      break;
    }
  }
  
  if (weeklyStatsIndex !== -1) {
    for (let i = weeklyStatsIndex + 1; i < lines.length; i++) {
      if (lines[i].includes('Week 1 (Jul 10-16)')) {
        const parts = lines[i].split('|');
        if (parts.length > 2) {
          const currentCount = parseInt(parts[2].trim(), 10) || 0;
          parts[2] = ` ${currentCount + 1} `;
          lines[i] = parts.join('|');
        }
        break;
      }
    }
  }
  
  fs.writeFileSync(trackerPath, lines.join('\n'), 'utf8');
}

function saveExternalLead(companyName, jobTitle, jobUrl) {
  const leadsPath = path.resolve('apply-jobs/external_leads.txt');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const logLine = `[${today}] Company: ${companyName} | Role: ${jobTitle} | Link: ${jobUrl}\n`;
  fs.appendFileSync(leadsPath, logLine, 'utf8');
  console.log(`   💾 Saved external lead link to: ${leadsPath}`);
}

function saveManualReviewLead(companyName, jobTitle, jobUrl, reason) {
  const leadsPath = path.resolve('apply-jobs/naukri_manual_review.txt');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const logLine = `[${today}] Company: ${companyName} | Role: ${jobTitle} | Reason: ${reason} | Link: ${jobUrl}\n`;
  fs.appendFileSync(leadsPath, logLine, 'utf8');
  console.log(`   💾 Saved to naukri_manual_review.txt (reason: ${reason})`);
}

async function fillFormIfPresent(page, reqs) {
  // Common questionnaire selectors and inputs
  try {
    // Notice period dropdown
    const noticeSelects = page.locator('select[name*="notice"], select[id*="notice"], [class*="notice"] select').filter({ visible: true });
    if (await noticeSelects.count() > 0) {
      const select = noticeSelects.first();
      // Try 90 days / 3 months or matching values
      await select.selectOption({ label: '3 Months' }).catch(async () => {
        await select.selectOption({ label: '90 Days' }).catch(async () => {
          await select.selectOption({ index: 1 });
        });
      });
      console.log('   Auto-selected notice period.');
    }
  } catch (e) {
    console.log('   Notice period auto-fill skipped:', e.message);
  }

  try {
    // Expected CTC
    const ectcInputs = page.locator('input[name*="expected"], input[id*="expected"], input[placeholder*="Expected CTC"], input[placeholder*="ECTC"]').filter({ visible: true });
    if (await ectcInputs.count() > 0) {
      // clean number, e.g. 22 LPA -> 2200000 or 22
      const rawEctc = reqs.ectc.replace(/[^\d]/g, '');
      await ectcInputs.first().fill(rawEctc);
      console.log('   Auto-filled Expected CTC.');
    }
  } catch (e) {
    console.log('   Expected CTC auto-fill skipped:', e.message);
  }

  try {
    // Current CTC
    const cctcInputs = page.locator('input[name*="current"], input[id*="current"], input[placeholder*="Current CTC"], input[placeholder*="CCTC"]').filter({ visible: true });
    if (await cctcInputs.count() > 0) {
      const rawCctc = reqs.cctc.replace(/[^\d]/g, '');
      await cctcInputs.first().fill(rawCctc);
      console.log('   Auto-filled Current CTC.');
    }
  } catch (e) {
    console.log('   Current CTC auto-fill skipped:', e.message);
  }

  try {
    // Current Company
    const companyInputs = page.locator('input[name*="company"], input[id*="company"], input[placeholder*="Current Company"]').filter({ visible: true });
    if (await companyInputs.count() > 0) {
      await companyInputs.first().fill(reqs.currentCompany);
      console.log('   Auto-filled Current Company.');
    }
  } catch (e) {
    console.log('   Current Company auto-fill skipped:', e.message);
  }

  // Detect a generic questionnaire modal. This script runs unattended (headless or with
  // nobody watching), so it must never pause and hope a human fills/submits it — that
  // silently produced false "Applied" entries when no one was actually there. Instead,
  // report it back to the caller so the job gets logged for manual review, not marked Applied.
  try {
    const modal = page.locator('.modal, .dialog, [class*="modal"], [class*="dialog"], [id*="modal"], [id*="dialog"]').filter({ visible: true });
    if (await modal.count() > 0) {
      console.log('⚠️  A questionnaire modal is visible — cannot safely answer it unattended.');
      return { hadCustomModal: true };
    }
  } catch (e) {
    // ignore
  }
  return { hadCustomModal: false };
}

(async () => {
  // Resolve keywords and experience after parseRequirements() is defined
  const reqs = parseRequirements();
  const experience = args.experience || reqs.experience || '3';
  const keywords = args.keywords || 'iOS Developer, macOS Developer, Swift, SwiftUI';

  console.log('🚀 Starting Naukri.com Job Apply Automation...');
  console.log(`📧 Session  : ${useJsonSession ? sessionPath : userDataDir}`);
  console.log(`🔍 Keywords : ${keywords}`);
  console.log(`📍 Location : ${location}`);
  console.log(`📅 Exp      : ${experience} Years`);
  console.log(`🎯 Limit    : Apply up to ${limit} jobs`);
  console.log(`🖥️ Headless : ${headless}`);
  console.log('--------------------------------------------------');

  let browser, context;

  if (useJsonSession) {
    // Use storageState (JSON session file) — cleaner, no leftover Chrome profile data
    browser = await chromium.launch({
      headless: headless,
      slowMo: 150,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--start-maximized'
      ]
    });
    context = await browser.newContext({
      storageState: sessionPath,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    });
  } else {
    // Fall back to persistent profile directory
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: headless,
      slowMo: 150,
      viewport: null,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--start-maximized'
      ]
    });
  }

  const page = useJsonSession ? await context.newPage() : (context.pages().length > 0 ? context.pages()[0] : await context.newPage());

  // Create output directories for screenshots
  const screenshotDir = path.resolve('screenshots/naukri');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    const loggedIn = await ensureLoggedIn(page, context, { useJsonSession, sessionPath }, headless);
    if (!loggedIn) {
      return;
    }

    const keywordList = keywords.split(',').map(k => k.trim()).filter(Boolean);
    let appliedCount = 0;

    for (const keyword of keywordList) {
      if (appliedCount >= limit) {
        console.log(`\n🎯 Reached the application limit of ${limit}. Stopping keyword iteration.`);
        break;
      }

      // 1. Construct and navigate search URL for this keyword (using SEO friendly format)
      const cleanKeyword = keyword.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const cleanLocation = location.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const searchUrl = `https://www.naukri.com/${cleanKeyword}-jobs-in-${cleanLocation}?k=${encodeURIComponent(keyword)}&l=${encodeURIComponent(location)}&experience=${experience}`;
      
      console.log(`🌐 Navigating to Naukri search page for "${keyword}":\n   ${searchUrl}\n`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(4000);

      // Check if we got redirected to login page (session expired)
      if (page.url().includes('naukri.com/nlogin') || page.url().includes('naukri.com/login')) {
        throw new Error(`Your saved session has expired. Please re-run the setup script:\n  npm run naukri:setup -- --email="${email}"`);
      }

      // 2. Identify Job Cards
      // Locate wrappers (.cust-job-tuple is the current modern selector on Naukri)
      const cardSelector = '.cust-job-tuple, .srp-jobtuple-wrapper, .jobTuple, [data-job-id]';
      let cardsFound = true;
      await page.waitForSelector(cardSelector, { timeout: 10000 }).catch(() => {
        console.log(`⚠️ Could not find job cards for "${keyword}" on search page.`);
        cardsFound = false;
      });

      if (!cardsFound) {
        continue;
      }

      const cards = page.locator(cardSelector);
      const cardCount = await cards.count();
      console.log(`📦 Found ${cardCount} jobs on the current results page for "${keyword}".`);

      if (cardCount === 0) {
        continue;
      }

      // 3. Process each job card
      for (let i = 0; i < cardCount; i++) {
        if (appliedCount >= limit) {
          console.log(`\n🎯 Reached the application limit of ${limit}. Stopping.`);
          break;
        }

        console.log(`\n⏳ Processing job card ${i + 1}/${cardCount} for "${keyword}"...`);
        const card = cards.nth(i);

      // Extract details
      const titleLink = card.locator('a.title, a[class*="title"], a.comp-name-link').first();
      if (await titleLink.count() === 0) {
        console.log('   ⚠️ Could not locate title link in card. Skipping.');
        continue;
      }

      const jobTitle = await titleLink.innerText();
      const jobUrl = await titleLink.getAttribute('href');

      const titleLower = jobTitle.toLowerCase();
      const isTargetRole = titleLower.includes('ios') || 
                           titleLower.includes('macos') || 
                           titleLower.includes('swift') || 
                           titleLower.includes('apple') || 
                           titleLower.includes('iphone') || 
                           titleLower.includes('ipad');
      
      if (!isTargetRole) {
        console.log(`   ⚠️ Job title "${jobTitle}" does not match target Apple platform developer roles. Skipping.`);
        continue;
      }

      const companyLocator = card.locator('.comp-name, .companyName, a.comp-name, [class*="comp-name"]').first();
      const companyName = (await companyLocator.count() > 0) ? (await companyLocator.innerText()) : 'Unknown Company';

      const salaryLocator = card.locator('.salary, .salary-span, [class*="salary"]').first();
      const salaryText = (await salaryLocator.count() > 0) ? (await salaryLocator.innerText()) : '';

      console.log(`   Job   : ${jobTitle}`);
      console.log(`   Company: ${companyName}`);
      console.log(`   Salary : ${salaryText}`);
      console.log(`   URL    : ${jobUrl}`);

      // Check if already applied from card UI
      const cardText = await card.innerText();
      if (cardText.toLowerCase().includes('applied') || cardText.toLowerCase().includes('already applied')) {
        console.log(`   Already applied (detected from search card). Skipping.`);
        continue;
      }

      if (!jobUrl) {
        console.log(`   ⚠️ Invalid job URL. Skipping.`);
        continue;
      }

      if (seenUrls.has(jobUrl.split('?')[0])) {
        console.log(`   Already processed in a previous run. Skipping.`);
        continue;
      }

      // 4. Open job page in new tab
      console.log('   🌐 Opening job description page...');
      const jobPage = await context.newPage();
      try {
        await jobPage.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await jobPage.waitForTimeout(3000);

        // Check if job page has already applied message
        const pageText = await jobPage.innerText('body');
        if (pageText.toLowerCase().includes('already applied') || pageText.toLowerCase().includes('application sent')) {
          console.log(`   Already applied (detected from job details page). Skipping.`);
          markSeen(seenUrls, jobUrl);
          await jobPage.close();
          continue;
        }

        // Find Apply button (using highly robust class, ID, and case-insensitive text matching)
        let applyButton = jobPage.locator('[class*="apply-button"], [class*="apply-btn"], [id*="apply-button"], [id*="apply-btn"]').filter({ visible: true }).first();
        if (await applyButton.count() === 0) {
          applyButton = jobPage.locator('button, a').filter({ hasText: /Apply/i }).filter({ visible: true }).first();
        }
        if (await applyButton.count() === 0) {
          applyButton = jobPage.locator('button, a, div').filter({ hasText: /Apply/i }).first();
        }
        
        if (await applyButton.count() === 0) {
          console.log('   ⚠️ Could not find Apply button. Skipping.');
          await jobPage.close();
          continue;
        }

        const buttonText = await applyButton.innerText();
        
        if (buttonText.toLowerCase().includes('applied') || buttonText.toLowerCase().includes('already applied')) {
          console.log('   Already applied (button indicates applied). Skipping.');
          markSeen(seenUrls, jobUrl);
          await jobPage.close();
          continue;
        }

        if (buttonText.toLowerCase().includes('company site') || buttonText.toLowerCase().includes('company website') || buttonText.toLowerCase().includes('external') || buttonText.toLowerCase().includes('apply now on company')) {
          console.log('   🔗 External Application required. Saving link and skipping...');
          saveExternalLead(companyName, jobTitle, jobUrl);
          updateJobTracker(companyName, jobTitle, salaryText, jobUrl, 'External Apply');
          markSeen(seenUrls, jobUrl);
          await jobPage.close().catch(() => {});
          continue;
        }

        // Perform click (using robust multi-tier fallback click strategy)
        console.log('   🖱️ Clicking "Apply" button...');
        try {
          await applyButton.click({ timeout: 5000 });
        } catch (clickErr) {
          console.log('   ⚠️ Standard click failed. Attempting force click...');
          try {
            await applyButton.click({ force: true, timeout: 5000 });
          } catch (forceErr) {
            console.log('   ⚠️ Force click failed. Attempting JavaScript-evaluated click...');
            await applyButton.evaluate(node => node.click()).catch(jsErr => {
              console.log('   ❌ All click methods failed:', jsErr.message);
            });
          }
        }
        await jobPage.waitForTimeout(4000);

        // Check if the click redirected us to an external site or opened a new tab (external page)
        const currentUrl = jobPage.url();
        const pages = context.pages();
        let externalUrl = null;
        let externalPageToClose = null;

        if (!currentUrl.includes('naukri.com') && currentUrl !== 'about:blank') {
          externalUrl = currentUrl;
        } else if (pages.length > 2) {
          const newPage = pages[pages.length - 1];
          externalUrl = newPage.url();
          externalPageToClose = newPage;
        }

        if (externalUrl && !externalUrl.includes('nlogin') && !externalUrl.includes('login')) {
          console.log(`   🔗 External redirect detected after click: ${externalUrl}`);
          console.log('   Saving link to leads file and skipping...');
          saveExternalLead(companyName, jobTitle, externalUrl);
          updateJobTracker(companyName, jobTitle, salaryText, jobUrl, 'External Apply');
          markSeen(seenUrls, jobUrl);
          if (externalPageToClose) {
            await externalPageToClose.close().catch(() => {});
          }
          await jobPage.close().catch(() => {});
          continue;
        }

        // Check if the click redirected us to the login page or opened a login modal
        const loginModal = jobPage.locator('input[placeholder*="Username"], input[placeholder*="Email"], #usernameField').filter({ visible: true });
        const isRedirected = jobPage.url().includes('naukri.com/nlogin') || jobPage.url().includes('naukri.com/login');
        
        if (isRedirected || await loginModal.count() > 0) {
          console.log('\n🔒 You are logged out! Please complete the login in the browser window.');
          console.log('⏳ Script is waiting up to 2 minutes for you to log in...');
          
          let authenticated = false;
          const start = Date.now();
          while (Date.now() - start < 120000) {
            await jobPage.waitForTimeout(2000);
            const currentUrl = jobPage.url();
            const loginFieldCount = await jobPage.locator('input[placeholder*="Username"], input[placeholder*="Email"], #usernameField').filter({ visible: true }).count();
            
            if (!currentUrl.includes('nlogin') && !currentUrl.includes('login') && currentUrl.includes('naukri.com') && loginFieldCount === 0) {
              authenticated = true;
              break;
            }
          }
          
          if (authenticated) {
            console.log('✅ Login detected! Persistent profile will keep this session for next time.');
            // Re-navigate to the job URL to try applying again
            await jobPage.goto(jobUrl, { waitUntil: 'domcontentloaded' });
            await jobPage.waitForTimeout(3000);
            
            // Re-locate apply button and click it
            const freshApply = jobPage.locator('[class*="apply-button-container"] button, [class*="apply-button-container"] a, button:has-text("Apply"), button:has-text("Apply Now")').first();
            if (await freshApply.count() > 0) {
              await freshApply.click().catch(() => {});
              await jobPage.waitForTimeout(4000);
            }
          } else {
            console.log('❌ Login timeout. Skipping this application.');
            await jobPage.close();
            continue;
          }
        }

        // Fill form/questionnaire if present. If a custom modal shows up, this is not
        // safe to complete unattended — log it for manual review instead of guessing.
        const fillResult = await fillFormIfPresent(jobPage, reqs);

        // Check if apply succeeded — never assume success by default; only trust an
        // explicit confirmation signal from the page itself.
        const postApplyText = await jobPage.innerText('body');
        const applyButtonCount = await applyButton.count();
        let success = false;

        if (postApplyText.toLowerCase().includes('applied successfully') ||
            postApplyText.toLowerCase().includes('application sent') ||
            postApplyText.toLowerCase().includes('already applied')) {
          success = true;
        } else if (applyButtonCount > 0) {
          // If button text changed to "Applied"
          const finalBtnText = await applyButton.innerText();
          if (finalBtnText.toLowerCase().includes('applied')) {
            success = true;
          }
        }

        if (success) {
          console.log('   ✅ Successfully applied!');
          appliedCount++;
          // Take confirmation screenshot
          const screenshotName = `${safeEmail}_apply_${appliedCount}_${companyName.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
          await jobPage.screenshot({ path: path.join(screenshotDir, screenshotName) }).catch(() => {});

          // Save in job tracker markdown
          updateJobTracker(companyName, jobTitle, salaryText, jobUrl, 'Applied');
        } else {
          const reason = fillResult && fillResult.hadCustomModal ? 'custom questionnaire modal' : 'could not verify submission';
          console.log(`   ⚠️ Could not verify application success (${reason}) — logging for manual review instead of marking Applied.`);
          saveManualReviewLead(companyName, jobTitle, jobUrl, reason);
        }

        markSeen(seenUrls, jobUrl);

      } catch (err) {
        console.log(`   ❌ Error applying to this job: ${err.message}`);
        const errScreenshot = `${safeEmail}_error_${companyName.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
        await jobPage.screenshot({ path: path.join(screenshotDir, errScreenshot) }).catch(() => {});
      } finally {
        await jobPage.close();
      }

      // Human-like delay between job applications
      const delay = Math.floor(Math.random() * 3000) + 2000;
      console.log(`   ⏳ Sleeping for ${delay / 1000}s...`);
      await page.waitForTimeout(delay);
    }
  }

    console.log(`\n🎉 Session Finished! Applied successfully to ${appliedCount} jobs.`);

  } catch (err) {
    console.error('\n❌ Fatal automation error:', err.message);
    await page.screenshot({ path: path.join(screenshotDir, 'fatal_error.png') }).catch(() => {});
    process.exit(1);
  } finally {
    await context.close();
    if (browser) await browser.close().catch(() => {});
  }
})();
