/**
 * src/indeed/apply.js
 *
 * Standalone automation script to apply to jobs on Indeed.com using a persistent browser profile.
 *
 * Usage:
 *   node src/indeed/apply.js --email="your.email@gmail.com" --limit=10
 */

import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import readline from 'readline';

// Parse args
const args = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) {
    args[parts[0].substring(2)] = parts.slice(1).join('=');
  }
});

const email = args.email || 'default';
const location = args.location || 'Bengaluru';
const limit = parseInt(args.limit || '5', 10);
const headless = args.headless === 'true';

const safeEmail = email.replace(/[^a-zA-Z0-9]/g, '_');
const userDataDir = path.resolve('src/auth', `user_data_indeed_${safeEmail}`);

if (!fs.existsSync(userDataDir)) {
  console.log(`⚠️ Warning: Persistent session profile not found at: ${userDataDir}`);
  console.log(`The script will start a new session. Please complete the login if prompted.`);
}

// Persisted "already processed" set so re-running the script (e.g. on a schedule)
// doesn't re-find and re-log the same search results every time.
const seenPath = path.resolve('apply-jobs/.state', `indeed_seen_${safeEmail}.json`);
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

function saveManualReviewLead(companyName, jobTitle, jobUrl, reason) {
  const leadsPath = path.resolve('apply-jobs/indeed_manual_review.txt');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const logLine = `[${today}] Company: ${companyName} | Role: ${jobTitle} | Reason: ${reason} | Link: ${jobUrl}\n`;
  fs.appendFileSync(leadsPath, logLine, 'utf8');
  console.log(`   💾 Saved to indeed_manual_review.txt (reason: ${reason})`);
}

const reqs = parseRequirements();
const keywords = args.keywords || 'iOS Developer, macOS Developer, Swift, SwiftUI';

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
    
    const phoneMatch = content.match(/Phone:\s*(.*)/i);
    const phone = phoneMatch ? phoneMatch[1].trim() : defaults.phone;
    
    const linkedinMatch = content.match(/LinkedIn:\s*(.*)/i);
    const linkedin = linkedinMatch ? linkedinMatch[1].trim() : defaults.linkedin;
    
    const githubMatch = content.match(/GitHub:\s*(.*)/i);
    const github = githubMatch ? githubMatch[1].trim() : defaults.github;

    // Parse CTCs
    const cctcMatch = content.match(/CCTC:\s*(.*)/i);
    const ectcMatch = content.match(/ECTC:\s*(.*)/i);
    const cctc = cctcMatch ? cctcMatch[1].trim() : defaults.cctc;
    const ectc = ectcMatch ? ectcMatch[1].trim() : defaults.ectc;

    return { experience, currentCompany, noticePeriod, location: defaults.location, cctc, ectc, phone, linkedin, github };
  } catch (e) {
    return defaults;
  }
}

function getResumePath() {
  const dir = path.resolve('apply-jobs');
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir);
    const pdf = files.find(f => f.toLowerCase().endsWith('.pdf') && f.toLowerCase().includes('sachin'));
    if (pdf) return path.join(dir, pdf);
  }
  return path.resolve('apply-jobs/sachin_july_2026.pdf');
}

function saveExternalLead(companyName, jobTitle, jobUrl) {
  const leadsPath = path.resolve('apply-jobs/external_leads.txt');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const logLine = `[${today}] Company: ${companyName} | Role: ${jobTitle} | Link: ${jobUrl}\n`;
  fs.appendFileSync(leadsPath, logLine, 'utf8');
  console.log(`   💾 Saved external lead link to: ${leadsPath}`);
}

function updateJobTracker(companyName, jobTitle, salaryText, jobUrl, status = 'Applied') {
  const trackerPath = path.resolve('apply-jobs/job_tracker.md');
  if (!fs.existsSync(trackerPath)) return;
  
  const content = fs.readFileSync(trackerPath, 'utf8');
  const lines = content.split('\n');
  
  // Find where Active Applications table is
  let activeAppsIndex = -1;
  let weeklyStatsIndex = -1;
  
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Active Applications')) {
      activeAppsIndex = i;
    }
    if (lines[i].includes('## Status Summary') || lines[i].includes('## Weekly Stats')) {
      weeklyStatsIndex = i;
      break;
    }
  }
  
  if (activeAppsIndex !== -1) {
    // Look for separator
    let separatorIndex = -1;
    for (let i = activeAppsIndex + 1; i < lines.length; i++) {
      if (lines[i].includes('|---|') || lines[i].startsWith('| --')) {
        separatorIndex = i;
        break;
      }
    }
    
    if (separatorIndex !== -1) {
      // Find current count
      let currentMaxId = 0;
      for (let i = separatorIndex + 1; i < lines.length; i++) {
        if (lines[i].trim().startsWith('|') && !lines[i].includes('##')) {
          const cols = lines[i].split('|').map(c => c.trim());
          const id = parseInt(cols[1], 10);
          if (id > currentMaxId) {
            currentMaxId = id;
          }
        } else {
          break;
        }
      }
      
      const newId = currentMaxId + 1;
      const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const statusIcon = status === 'Applied' ? '📝 Applied' : `📝 ${status}`;
      const newRow = `| ${newId} | ${today} | ${companyName} | ${jobTitle} | Indeed | ${statusIcon} | ${salaryText || ''} | | [Job Description](${jobUrl}) |`;
      
      // Insert row
      lines.splice(separatorIndex + 1 + currentMaxId, 0, newRow);
      console.log(`📝 Appended new row for ${companyName} (${jobTitle}) to job_tracker.md`);
    }
  }
  
  fs.writeFileSync(trackerPath, lines.join('\n'), 'utf8');
}

async function fillIndeedFormStep(page, reqs) {
  try {
    // Contact Info Fields
    const emailInput = page.locator('input[type="email"], input[name*="email"], input[id*="email"]').filter({ visible: true }).first();
    if (await emailInput.count() > 0 && await emailInput.inputValue() === '') {
      await emailInput.fill('sachinmehtab@gmail.com').catch(() => {});
    }

    const phoneInput = page.locator('input[type="tel"], input[name*="phone"], input[id*="phone"]').filter({ visible: true }).first();
    if (await phoneInput.count() > 0 && await phoneInput.inputValue() === '') {
      await phoneInput.fill(reqs.phone).catch(() => {});
    }

    // Resume PDF Upload field
    const fileInput = page.locator('input[type="file"]').first();
    if (await fileInput.count() > 0) {
      const resumePath = getResumePath();
      if (fs.existsSync(resumePath)) {
        await fileInput.setInputFiles(resumePath).catch(() => {});
        console.log('   📤 Uploaded resume PDF.');
      }
    }

    // Numeric inputs like years of experience
    const numberInputs = page.locator('input[type="number"], input[name*="experience"], input[id*="experience"]').filter({ visible: true });
    const numCount = await numberInputs.count();
    for (let i = 0; i < numCount; i++) {
      const el = numberInputs.nth(i);
      const label = await el.evaluate(node => {
        const labelEl = document.querySelector(`label[for="${node.id}"]`);
        return labelEl ? labelEl.innerText : '';
      });
      if (label.toLowerCase().includes('experience') || label.toLowerCase().includes('years')) {
        await el.fill(reqs.experience).catch(() => {});
      }
    }

  } catch (err) {
    // Ignore minor filling errors
  }
}

(async () => {
  console.log('🚀 Starting Indeed.com Job Apply Automation...');
  console.log(`📧 Profile  : ${userDataDir}`);
  console.log(`🔍 Keywords : ${keywords}`);
  console.log(`📍 Location : ${location}`);
  console.log(`🎯 Limit    : Apply up to ${limit} jobs`);
  console.log(`🖥️ Headless : ${headless}`);
  console.log('--------------------------------------------------');

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: headless,
    slowMo: 150,
    viewport: null,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  // Create screenshots output directory
  const screenshotDir = path.resolve('screenshots/indeed');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  try {
    const keywordList = keywords.split(',').map(k => k.trim()).filter(Boolean);
    let appliedCount = 0;

    for (const keyword of keywordList) {
      if (appliedCount >= limit) {
        console.log(`\n🎯 Reached the application limit of ${limit}. Stopping keyword iteration.`);
        break;
      }

      const searchUrl = `https://in.indeed.com/jobs?q=${encodeURIComponent(keyword)}&l=${encodeURIComponent(location)}&fromage=3&sort=date`;
      console.log(`🌐 Navigating to Indeed search page for "${keyword}":\n   ${searchUrl}\n`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForTimeout(5000);

      // Check if Indeed blocks or requires captcha
      if (page.url().includes('challenge') || await page.locator('iframe[src*="captcha"]').count() > 0) {
        console.log('⚠️ Captcha/Security challenge detected! Waiting in case it clears on its own...');
        await page.waitForTimeout(15000);
        if (page.url().includes('challenge') || await page.locator('iframe[src*="captcha"]').count() > 0) {
          console.log(`⚠️ Still blocked by a challenge for "${keyword}" — skipping this keyword rather than guessing at cards on a challenge page.`);
          continue;
        }
      }

      // Check for job cards
      const cardSelector = '.job_seen_beacon';
      let cardsFound = true;
      await page.waitForSelector(cardSelector, { timeout: 10000 }).catch(() => {
        console.log(`⚠️ Could not find job cards for "${keyword}" on Indeed.`);
        cardsFound = false;
      });

      if (!cardsFound) {
        continue;
      }

      const cards = page.locator(cardSelector);
      const cardCount = await cards.count();
      console.log(`📦 Found ${cardCount} jobs on the current results page for "${keyword}".`);

      for (let i = 0; i < cardCount; i++) {
        if (appliedCount >= limit) {
          console.log(`\n🎯 Reached the application limit of ${limit}. Stopping.`);
          break;
        }

        console.log(`\n⏳ Processing Indeed job card ${i + 1}/${cardCount} for "${keyword}"...`);
        const card = cards.nth(i);

        // Extract title link
        const titleLink = card.locator('a.jcs-JobTitle, h2.jobTitle a').first();
        if (await titleLink.count() === 0) {
          console.log('   ⚠️ Could not locate title link in card. Skipping.');
          continue;
        }

        const jobTitle = await titleLink.innerText();
        const relativeUrl = await titleLink.getAttribute('href');
        const jobUrl = relativeUrl.startsWith('http') ? relativeUrl : `https://in.indeed.com${relativeUrl}`;

        // Strictly filter Apple developer roles
        const titleLower = jobTitle.toLowerCase();
        const isTargetRole = titleLower.includes('ios') || 
                             titleLower.includes('macos') || 
                             titleLower.includes('swift') || 
                             titleLower.includes('apple') || 
                             titleLower.includes('iphone') || 
                             titleLower.includes('ipad');
        
        if (!isTargetRole) {
          console.log(`   ⚠️ Job title "${jobTitle}" does not match target platform roles. Skipping.`);
          continue;
        }

        if (seenUrls.has(jobUrl.split('?')[0])) {
          console.log('   Already processed in a previous run. Skipping.');
          continue;
        }

        const companyLocator = card.locator('[data-testid="company-name"], .companyName').first();
        const companyName = (await companyLocator.count() > 0) ? (await companyLocator.innerText()) : 'Unknown Company';

        const salaryLocator = card.locator('.salary-snippet-container, [class*="salary"]').first();
        const salaryText = (await salaryLocator.count() > 0) ? (await salaryLocator.innerText()) : '';

        console.log(`   Job   : ${jobTitle}`);
        console.log(`   Company: ${companyName}`);
        console.log(`   Salary : ${salaryText}`);
        console.log(`   URL    : ${jobUrl}`);

        // Click the job title card to open the split pane details view (using robust click fallback)
        console.log('   🌐 Loading job details panel...');
        try {
          await titleLink.click({ timeout: 5000 });
        } catch (clickErr) {
          console.log('   ⚠️ Standard click failed. Attempting force click...');
          try {
            await titleLink.click({ force: true, timeout: 5000 });
          } catch (forceErr) {
            console.log('   ⚠️ Force click failed. Attempting JavaScript click...');
            await titleLink.evaluate(node => node.click()).catch(() => {});
          }
        }
        await page.waitForTimeout(4000);

        // Find the Apply button in the details view
        // Note: Indeed uses right-hand split panel, so we look for buttons on the page
        const applyButton = page.locator('button:has-text("Apply now"), a:has-text("Apply now"), button:has-text("Apply on company site"), a:has-text("Apply on company site"), [class*="indeed-apply-button"], [id*="indeed-apply-button"]').first();
        if (await applyButton.count() === 0) {
          console.log('   ⚠️ Could not find Apply button in details. Skipping.');
          continue;
        }

        const buttonText = await applyButton.innerText();

        if (buttonText.toLowerCase().includes('company site') || buttonText.toLowerCase().includes('external')) {
          console.log('   🔗 External Application required. Saving link and skipping...');
          // Grab the outbound redirect href if present on the button
          let extUrl = await applyButton.getAttribute('href').catch(() => null) || jobUrl;
          if (extUrl && !extUrl.startsWith('http')) {
            extUrl = `https://in.indeed.com${extUrl}`;
          }
          saveExternalLead(companyName, jobTitle, extUrl);
          updateJobTracker(companyName, jobTitle, salaryText, jobUrl, 'External Apply');
          markSeen(seenUrls, jobUrl);
          continue;
        }

        // Indeed Apply flow (Direct Apply)
        console.log('   🖱️ Initiating "Indeed Apply" direct flow...');
        
        let applyPage = page;
        let newTabOpened = false;

        // Clicking Indeed Apply might open a new tab or trigger a modal
        try {
          const [newPage] = await Promise.all([
            context.waitForEvent('page', { timeout: 8000 }).catch(() => null),
            applyButton.click()
          ]);

          if (newPage) {
            applyPage = newPage;
            newTabOpened = true;
            await applyPage.waitForLoadState('domcontentloaded');
            await applyPage.waitForTimeout(3000);
          }
        } catch (e) {
          // Fallback if no new tab opened, just wait for modal
          await applyButton.click().catch(() => {});
          await page.waitForTimeout(4000);
        }

        // Check if an external redirect page opened immediately
        const postClickUrl = applyPage.url();
        if (!postClickUrl.includes('indeed.com') && postClickUrl !== 'about:blank') {
          console.log(`   🔗 External redirect detected after click: ${postClickUrl}`);
          saveExternalLead(companyName, jobTitle, postClickUrl);
          updateJobTracker(companyName, jobTitle, salaryText, jobUrl, 'External Apply');
          markSeen(seenUrls, jobUrl);
          if (newTabOpened) await applyPage.close().catch(() => {});
          continue;
        }

        // Process Indeed Multi-Step Form pages
        let stepCount = 0;
        let formSubmitted = false;

        console.log('   📋 Processing Indeed application steps...');
        while (stepCount < 10) {
          stepCount++;
          
          // Check if we are on the review page
          const reviewHeader = applyPage.locator('h1:has-text("Review"), h2:has-text("Review"), div:has-text("Review your application")').first();
          const submitBtn = applyPage.locator('button:has-text("Submit Application"), button:has-text("Submit"), [class*="submit"]').filter({ visible: true }).first();
          
          if (await submitBtn.count() > 0 && (await reviewHeader.count() > 0 || await submitBtn.innerText() === 'Submit Application')) {
            // This flow doesn't (yet) verify every prior step only contained fields we
            // could safely and correctly auto-fill — unlike linkedin/apply.js's strict
            // per-step gate. Without that guarantee, clicking Submit ourselves here could
            // send an application with a wrong default on some earlier question. So: never
            // click Submit automatically, and never assume a human clicked it either —
            // just log it for manual review and move on, same as the LinkedIn model does
            // for anything it isn't fully confident about.
            console.log('   🚫 Reached final submission screen — not safe to auto-submit unattended. Logging for manual review.');
            const screenshotName = `${safeEmail}_indeed_review_${companyName.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
            await applyPage.screenshot({ path: path.join(screenshotDir, screenshotName) }).catch(() => {});
            saveManualReviewLead(companyName, jobTitle, jobUrl, 'reached final review screen, needs manual submit');
            break;
          }

          // Fill any text, number, select fields present on current step
          await fillIndeedFormStep(applyPage, reqs);

          // Find "Continue" or "Next" button
          const continueBtn = applyPage.locator('button:has-text("Continue"), button:has-text("Next"), [class*="continue"], [class*="next"]').filter({ visible: true }).first();
          if (await continueBtn.count() > 0) {
            await continueBtn.click();
            await applyPage.waitForTimeout(3000);
          } else {
            // If no continue button is visible, the form might require user input or be stuck
            console.log('   ⚠️ Questionnaire or custom input required. Pausing 10 seconds for you to fill...');
            await applyPage.waitForTimeout(10000);
            
            // Re-check for continue button
            const retryContinue = applyPage.locator('button:has-text("Continue"), button:has-text("Next")').filter({ visible: true }).first();
            if (await retryContinue.count() > 0) {
              await retryContinue.click();
              await applyPage.waitForTimeout(3000);
            } else {
              break;
            }
          }
        }

        if (newTabOpened) {
          await applyPage.close().catch(() => {});
        }

        if (!formSubmitted) {
          console.log('   ⚠️ Could not complete Indeed Apply flow automatically. Skipping.');
        }

        markSeen(seenUrls, jobUrl);

        // Delay between cards
        const delay = Math.floor(Math.random() * 3000) + 2000;
        console.log(`   ⏳ Sleeping for ${delay / 1000}s...`);
        await page.waitForTimeout(delay);
      }
    }

    console.log(`\n🎉 Indeed automation finished! Applied successfully to ${appliedCount} jobs.`);

  } catch (err) {
    console.error('\n❌ Fatal Indeed automation error:', err.message);
    await page.screenshot({ path: path.join(screenshotDir, 'fatal_error.png') }).catch(() => {});
  } finally {
    await context.close();
  }
})();
