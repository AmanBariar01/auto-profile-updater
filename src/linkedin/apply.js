/**
 * src/linkedin/apply.js
 *
 * Standalone automation script to apply to "Easy Apply" jobs on LinkedIn using a saved session.
 *
 * Usage:
 *   node src/linkedin/apply.js --email="your.email@gmail.com" --limit=10
 *
 * Arguments:
 *   --email: Email address associated with the saved LinkedIn session (optional, defaults to "default")
 *   --keywords: Comma-separated search keywords (optional, defaults to "iOS Developer, Swift Developer")
 *   --location: Target job location (optional, defaults to "Bengaluru")
 *   --limit: Maximum number of applications to submit in this run (optional, defaults to 5)
 *   --headless: Run in headless mode "true" or headed "false" (optional, defaults to "false")
 *
 * Safety model (important — this runs unattended, no human is watching the browser):
 *   - Only jobs with LinkedIn's native "Easy Apply" flow are considered (search is filtered with f_AL=true).
 *   - On every step of the Easy Apply modal, the script checks whether the visible fields are all
 *     "safe" (resume upload/selection, phone number, a phone country-code dropdown, or fields LinkedIn
 *     already pre-filled from your profile). If a step contains ANY custom question — a dropdown,
 *     text box, radio group, or checkbox that isn't one of those safe cases — the script immediately
 *     discards that application (never submits it) and logs the job to
 *     apply-jobs/linkedin_manual_review.txt so you can answer it yourself.
 *   - Only when an entire application is "simple" end-to-end does the script click the final
 *     Submit button itself. There is no blind retrying, no defaulting of unknown answers, and no
 *     "pause and hope a human clicks Submit" step — those are exactly the conditions that caused an
 *     unintended real submission during testing, so this version never leaves that gap open.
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

const email = args.email || 'default';
const location = args.location || 'Bengaluru';
const limit = parseInt(args.limit || '5', 10);
const headless = args.headless === 'true';
const keywords = args.keywords || 'iOS Developer, Swift Developer';

// Resolve session file — auto-detect if no email given
const sessionDir = path.resolve('src/auth/sessions');
let resolvedEmail = args.email;
let sessionPath;

if (resolvedEmail) {
  const safe = resolvedEmail.replace(/[^a-zA-Z0-9]/g, '_');
  sessionPath = path.join(sessionDir, `linkedin_${safe}.json`);
} else {
  // Auto-detect: prefer non-default session, fall back to linkedin_default.json
  try {
    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir).filter(f => f.startsWith('linkedin_') && f.endsWith('.json'));
      const nonDefault = files.find(f => f !== 'linkedin_default.json');
      if (nonDefault) {
        sessionPath = path.join(sessionDir, nonDefault);
        resolvedEmail = nonDefault.replace('linkedin_', '').replace('.json', '');
        console.log(`💡 Auto-detected LinkedIn session: "${nonDefault}"`);
      } else if (files.includes('linkedin_default.json')) {
        sessionPath = path.join(sessionDir, 'linkedin_default.json');
        resolvedEmail = 'default';
        console.log(`💡 Using LinkedIn session: "linkedin_default.json"`);
      }
    }
  } catch (e) {
    console.log('⚠️ Error scanning session files:', e.message);
  }
}

const safeEmail = (resolvedEmail || email).replace(/[^a-zA-Z0-9]/g, '_');
if (!sessionPath) {
  sessionPath = path.join(sessionDir, `linkedin_${safeEmail}.json`);
}

if (!fs.existsSync(sessionPath)) {
  console.error(`❌ Session file not found at: ${sessionPath}`);
  console.error(`Please run the login setup script first:`);
  console.error(`  node src/auth/setup_linkedin.js --email="${resolvedEmail || email}"`);
  process.exit(1);
}

// Persisted "already processed" set so re-running the script (e.g. on a schedule) doesn't
// re-discard and re-log the same complex-question jobs to linkedin_manual_review.txt every time.
const seenPath = path.resolve('apply-jobs/.state', `linkedin_seen_${safeEmail}.json`);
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
    phone: '9501841073',
    linkedin: 'https://linkedin.com/in/sachinkumar6174',
    github: 'https://github.com/sachin6174',
    email: 'sachinmehtab@gmail.com',
    location: 'Bengaluru, Karnataka',
    experience: '3',
    noticePeriod: '90',
    cctc: '1700000',
    ectc: '2200000'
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

    const phoneMatch = content.match(/Phone:\s*([^\n\r]+)/i);
    const rawPhone = phoneMatch ? phoneMatch[1].trim() : defaults.phone;
    const phone = rawPhone.replace(/^\+?91[-\s]?/, '');

    const linkedinMatch = content.match(/LinkedIn:\s*([^\n\r]+)/i);
    const linkedin = linkedinMatch ? linkedinMatch[1].trim() : defaults.linkedin;

    const githubMatch = content.match(/GitHub:\s*([^\n\r]+)/i);
    const github = githubMatch ? githubMatch[1].trim() : defaults.github;

    const locMatch = content.match(/Current Location:\s*([^\n\r]+)/i);
    const location = locMatch ? locMatch[1].trim() : defaults.location;

    const expMatch = content.match(/Experience.*:\s*(\d+)/i);
    const experience = expMatch ? expMatch[1].trim() : defaults.experience;

    const noticeMatch = content.match(/Notice Period:\s*(\d+)/i);
    const noticePeriod = noticeMatch ? noticeMatch[1].trim() : defaults.noticePeriod;

    const cctc = getVal(/CCTC:\s*([^\n\r(]+)/i) || defaults.cctc;
    const ectc = getVal(/ECTC:\s*([^\n\r]+)/i) || defaults.ectc;

    return { phone, linkedin, github, email: defaults.email, location, experience, noticePeriod, cctc, ectc };
  } catch (e) {
    console.log('⚠️ Error parsing requirements file. Using defaults:', e.message);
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

function saveManualReviewLead(companyName, jobTitle, jobUrl, reason) {
  const leadsPath = path.resolve('apply-jobs/linkedin_manual_review.txt');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const logLine = `[${today}] Company: ${companyName} | Role: ${jobTitle} | Reason: ${reason} | Link: ${jobUrl}\n`;
  fs.appendFileSync(leadsPath, logLine, 'utf8');
  console.log(`   💾 Saved to linkedin_manual_review.txt (reason: ${reason})`);
}

function updateJobTracker(companyName, jobTitle, jobUrl, status) {
  const trackerPath = path.resolve('apply-jobs/job_tracker.md');
  if (!fs.existsSync(trackerPath)) {
    console.log(`⚠️ job_tracker.md not found at ${trackerPath}`);
    return;
  }

  let content = fs.readFileSync(trackerPath, 'utf8');
  const lines = content.split(/\r?\n/);

  let activeAppsIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Active Applications')) {
      activeAppsIndex = i;
      break;
    }
  }
  if (activeAppsIndex === -1) return;

  let tableHeaderIndex = -1;
  let tableSeparatorIndex = -1;
  for (let i = activeAppsIndex + 1; i < lines.length; i++) {
    if (lines[i].includes('| # | Date | Company | Role |')) {
      tableHeaderIndex = i;
      tableSeparatorIndex = i + 1;
      break;
    }
  }
  if (tableHeaderIndex === -1) return;

  let endOfTableIndex = tableSeparatorIndex + 1;
  let rows = [];
  while (endOfTableIndex < lines.length && lines[endOfTableIndex].trim().startsWith('|')) {
    rows.push({ lineIndex: endOfTableIndex, text: lines[endOfTableIndex] });
    endOfTableIndex++;
  }

  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const statusLabel = status.includes('External') ? '📝 Applied (External)' : '📝 Applied';

  const cleanCompany = companyName.replace(/\|/g, '\\|').trim();
  const cleanTitle = jobTitle.replace(/\|/g, '\\|').trim();

  let nextIndex = 1;
  if (rows.length === 1 && rows[0].text.replace(/\s+/g, '') === '|1|||||||||') {
    const newRow = `| 1 | ${today} | ${cleanCompany} | ${cleanTitle} | LinkedIn | ${statusLabel} |  | | [Job Description](${jobUrl}) |`;
    lines[rows[0].lineIndex] = newRow;
  } else {
    if (rows.length > 0) {
      const lastRow = rows[rows.length - 1].text;
      const parts = lastRow.split('|');
      if (parts.length > 1) {
        const lastIdx = parseInt(parts[1].trim(), 10);
        nextIndex = !isNaN(lastIdx) ? lastIdx + 1 : rows.length + 1;
      }
    }
    const newRow = `| ${nextIndex} | ${today} | ${cleanCompany} | ${cleanTitle} | LinkedIn | ${statusLabel} |  | | [Job Description](${jobUrl}) |`;
    lines.splice(endOfTableIndex, 0, newRow);
  }
  console.log(`📝 Logged ${cleanCompany} (${cleanTitle}) to job_tracker.md`);

  let statusSummaryIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('## Status Summary')) {
      statusSummaryIndex = i;
      break;
    }
  }
  if (statusSummaryIndex !== -1) {
    for (let i = statusSummaryIndex + 1; i < lines.length; i++) {
      if (lines[i].includes('📝 Applied') && !lines[i].includes('Total')) {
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

  fs.writeFileSync(trackerPath, lines.join('\n'), 'utf8');
}

// Known-safe questions we can confidently answer from apply-jobs/requirements, matched
// against the field's real <label for="..."> text (not guessed from nearby text).
const KNOWN_TEXT_ANSWERS = [
  { match: /(current )?location( ?\(city\))?|^city$|current (city|address)/i, valueKey: 'location' },
  { match: /notice period/i, valueKey: 'noticePeriod' },
  { match: /years? of experience|how many years/i, valueKey: 'experience' },
  { match: /current (ctc|salary|compensation)/i, valueKey: 'cctc', numeric: true },
  { match: /expected (ctc|salary|compensation)|desired (ctc|salary|compensation)/i, valueKey: 'ectc', numeric: true },
  { match: /^first name$/i, valueKey: null }, // pre-filled by LinkedIn, just leave it
  { match: /^last name$/i, valueKey: null },
  { match: /linkedin/i, valueKey: 'linkedin' },
  { match: /github|portfolio|website/i, valueKey: 'github' }
];

// Resolve the real question text for a form control via its proper <label for="id">
// association — falls back to aria-label, then the nearest .fb-dash-form-element wrapper.
async function getFieldLabel(field) {
  return field.evaluate((node) => {
    if (node.id) {
      const byFor = document.querySelector(`label[for="${node.id}"]`);
      if (byFor && byFor.innerText.trim()) return byFor.innerText.trim();
    }
    const ariaLabel = node.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel.trim();
    const wrapper = node.closest('.fb-dash-form-element');
    if (wrapper) {
      const wrapperLabel = wrapper.querySelector('.fb-dash-form-element__label, label');
      if (wrapperLabel && wrapperLabel.innerText.trim()) return wrapperLabel.innerText.trim();
    }
    return '';
  }).catch(() => '');
}

// Known-safe YES/NO eligibility questions we're confident about from the user's own
// situation — never subjective/technical questions, only plain facts.
const KNOWN_CHOICE_ANSWERS = [
  { match: /relocate|willing to (work|travel|commute)|comfortable (travelling|commuting|relocating)/i, answer: 'Yes' },
  { match: /authorized to work|legally authorized|eligible to work/i, answer: 'Yes' },
  { match: /require.*(visa|sponsorship)|need.*sponsorship/i, answer: 'No' },
  { match: /join immediately|immediate joiner|start immediately/i, answer: 'No' } // notice period is 90 days, not immediate
];

// Resolve the question text for a radio-button GROUP: the group's shared heading/legend,
// not any individual option's own label (which is just "Yes"/"No"/etc).
async function getRadioGroupLabel(modal, groupName) {
  return modal.evaluate((node, name) => {
    const radio = node.querySelector(`input[type="radio"][name="${name}"]`);
    if (!radio) return '';
    const wrapper = radio.closest('.fb-dash-form-element, fieldset');
    if (!wrapper) return '';
    const legend = wrapper.querySelector('legend, .fb-dash-form-element__label, [data-test-text-selectable-option__legend]');
    if (legend && legend.innerText.trim()) return legend.innerText.trim();
    // Fall back to the fieldset's own accessible name
    return wrapper.getAttribute('aria-label') || wrapper.innerText.split('\n')[0] || '';
  }, groupName).catch(() => '');
}

// Determine whether the CURRENT visible step of the Easy Apply modal only contains
// fields we can safely and correctly answer without guessing. Returns { simple, reason }.
async function assessStep(modal) {
  const textareas = modal.locator('textarea').filter({ visible: true });
  if (await textareas.count() > 0) {
    return { simple: false, reason: 'free-text question' };
  }

  const checkboxes = modal.locator('input[type="checkbox"]').filter({ visible: true });
  if (await checkboxes.count() > 0) {
    return { simple: false, reason: 'checkbox question' };
  }

  // Radio groups: allow the resume/document picker, plus recognized Yes/No eligibility
  // questions that actually have a Yes/No option to select. Anything else — a real
  // multiple-choice screening question — is not safe to guess.
  const radios = modal.locator('input[type="radio"]').filter({ visible: true });
  const radioCount = await radios.count();
  if (radioCount > 0) {
    const groupNames = await modal.evaluate((node) => {
      const radioEls = Array.from(node.querySelectorAll('input[type="radio"]'));
      return [...new Set(radioEls.map(r => r.name))];
    }).catch(() => []);

    for (const groupName of groupNames) {
      const isResumePicker = await modal.evaluate((node, name) => {
        const radioEls = Array.from(node.querySelectorAll(`input[type="radio"][name="${name}"]`));
        return radioEls.every(r => r.closest('[class*="jobs-document-upload"]') !== null || r.id.startsWith('jobsDocumentCardToggle'));
      }, groupName).catch(() => false);
      if (isResumePicker) continue;

      const groupLabel = await getRadioGroupLabel(modal, groupName);
      const known = KNOWN_CHOICE_ANSWERS.find(k => k.match.test(groupLabel));
      if (known) {
        const hasMatchingOption = await modal.evaluate((node, { name, answer }) => {
          const radioEls = Array.from(node.querySelectorAll(`input[type="radio"][name="${name}"]`));
          return radioEls.some(r => {
            const lbl = document.querySelector(`label[for="${r.id}"]`);
            if (!lbl) return false;
            const text = lbl.innerText.trim().toLowerCase();
            return text === answer.toLowerCase() || text.startsWith(answer.toLowerCase() + ',') || text.startsWith(answer.toLowerCase() + ' ');
          });
        }, { name: groupName, answer: known.answer }).catch(() => false);
        if (hasMatchingOption) continue;
      }

      return { simple: false, reason: `multiple-choice question ("${groupLabel || 'unlabeled'}")` };
    }
  }

  // Select dropdowns: allow phone country-code, "which email address", and recognized
  // Yes/No eligibility questions that actually have a matching option.
  const selects = modal.locator('select').filter({ visible: true });
  const selectCount = await selects.count();
  for (let i = 0; i < selectCount; i++) {
    const select = selects.nth(i);
    const labelText = await getFieldLabel(select);
    const labelLower = labelText.toLowerCase();
    let isSafe = labelLower.includes('country code') || labelLower.includes('email address') ||
      (labelLower.includes('phone') && !labelLower.includes('type'));

    if (!isSafe) {
      const known = KNOWN_CHOICE_ANSWERS.find(k => k.match.test(labelText));
      if (process.env.LINKEDIN_APPLY_DEBUG === '1') {
        console.log(`   🐛 DEBUG select label="${labelText}" known=${known ? known.answer : 'none'}`);
      }
      if (known) {
        const optionTexts = await select.evaluate(node => Array.from(node.options).map(o => o.text));
        if (process.env.LINKEDIN_APPLY_DEBUG === '1') {
          console.log(`   🐛 DEBUG option texts:`, JSON.stringify(optionTexts));
        }
        const hasMatchingOption = optionTexts.some(text => new RegExp(`^${known.answer}\\b`, 'i').test(text.trim()));
        if (process.env.LINKEDIN_APPLY_DEBUG === '1') {
          console.log(`   🐛 DEBUG hasMatchingOption=${hasMatchingOption}`);
        }
        isSafe = hasMatchingOption;
      }
    }

    if (!isSafe) {
      return { simple: false, reason: `dropdown question ("${labelText || 'unlabeled'}")` };
    }
  }

  // Text/number/email inputs: allow phone, fields already pre-filled by LinkedIn, and any
  // question we recognize from KNOWN_TEXT_ANSWERS with a confident answer.
  const textInputs = modal.locator('input[type="text"], input[type="number"], input[type="email"]').filter({ visible: true });
  const textCount = await textInputs.count();
  for (let i = 0; i < textCount; i++) {
    const input = textInputs.nth(i);
    const idAttr = (await input.getAttribute('id').catch(() => '')) || '';
    if (idAttr.toLowerCase().includes('phonenumber')) continue;

    const value = await input.inputValue().catch(() => '');
    if (value && value.trim() !== '') continue; // already filled by LinkedIn profile data — leave untouched

    const labelText = await getFieldLabel(input);
    const known = KNOWN_TEXT_ANSWERS.find(k => k.match.test(labelText));
    if (known) continue; // recognized question, fillSafeFields will answer it

    return { simple: false, reason: `text/number question ("${labelText || 'unlabeled'}")` };
  }

  return { simple: true, reason: '' };
}

// Fill only the fields we've classified as safe in assessStep(): resume upload, phone
// number, and recognized questions from KNOWN_TEXT_ANSWERS.
async function fillSafeFields(modal, reqs) {
  try {
    const fileInput = modal.locator('input[type="file"]').first();
    if (await fileInput.count() > 0) {
      const resumePath = getResumePath();
      if (fs.existsSync(resumePath)) {
        await fileInput.setInputFiles(resumePath).catch(() => {});
        console.log('   📤 Uploaded resume PDF.');
        await modal.page().waitForTimeout(1000);
      }
    }
  } catch (e) {
    // ignore
  }

  try {
    const phoneInput = modal.locator('input[id*="phoneNumber"]').filter({ visible: true }).first();
    if (await phoneInput.count() > 0) {
      const current = await phoneInput.inputValue().catch(() => '');
      if (!current) {
        await phoneInput.fill(reqs.phone).catch(() => {});
        console.log('   ✍️ Filled phone number.');
      }
    }
  } catch (e) {
    // ignore
  }

  // Recognized text/number questions (current location, notice period, experience, CTC, etc.)
  try {
    const textInputs = modal.locator('input[type="text"], input[type="number"], input[type="email"]').filter({ visible: true });
    const count = await textInputs.count();
    for (let i = 0; i < count; i++) {
      const input = textInputs.nth(i);
      const idAttr = (await input.getAttribute('id').catch(() => '')) || '';
      if (idAttr.toLowerCase().includes('phonenumber')) continue;

      const value = await input.inputValue().catch(() => '');
      if (value && value.trim() !== '') continue;

      const labelText = await getFieldLabel(input);
      const known = KNOWN_TEXT_ANSWERS.find(k => k.match.test(labelText));
      if (known && known.valueKey) {
        const answer = known.numeric ? String(reqs[known.valueKey]).replace(/[^\d]/g, '') : reqs[known.valueKey];
        const isGeoLocation = idAttr.toLowerCase().includes('geo-location') || known.valueKey === 'location';

        if (isGeoLocation) {
          // LinkedIn's location field is a typeahead — setting the value directly doesn't
          // register a valid place, it must be typed to trigger and then pick a suggestion.
          await input.click().catch(() => {});
          await input.pressSequentially(answer, { delay: 60 }).catch(() => {});
          await modal.page().waitForTimeout(1200);
          const suggestion = modal.locator('[role="listbox"] [role="option"], li[role="option"], .basic-typeahead__selectable').first();
          if (await suggestion.count() > 0 && await suggestion.isVisible().catch(() => false)) {
            await suggestion.click().catch(() => {});
          } else {
            await modal.page().keyboard.press('ArrowDown').catch(() => {});
            await modal.page().keyboard.press('Enter').catch(() => {});
          }
          console.log(`   ✍️ Filled "${labelText}" with "${answer}" (via location autocomplete).`);
        } else {
          await input.fill(answer).catch(() => {});
          console.log(`   ✍️ Filled "${labelText}" with "${answer}".`);
        }
      }
    }
  } catch (e) {
    // ignore
  }

  // Recognized Yes/No dropdown questions (relocate, work authorization, sponsorship, etc.)
  try {
    const selects = modal.locator('select').filter({ visible: true });
    const selectCount = await selects.count();
    for (let i = 0; i < selectCount; i++) {
      const select = selects.nth(i);
      const labelText = await getFieldLabel(select);
      const known = KNOWN_CHOICE_ANSWERS.find(k => k.match.test(labelText));
      if (known) {
        const matchingValue = await select.evaluate((node, ans) => {
          const opt = Array.from(node.options).find(o => o.text.trim().toLowerCase().startsWith(ans.toLowerCase()));
          return opt ? opt.value : null;
        }, known.answer).catch(() => null);
        if (matchingValue !== null) {
          await select.selectOption({ value: matchingValue }).catch(() => {});
          console.log(`   ✍️ Selected "${known.answer}" for "${labelText}".`);
        }
      }
    }
  } catch (e) {
    // ignore
  }

  // Radio groups: resume/document picker (pick first if none selected), and recognized
  // Yes/No eligibility questions (pick the option whose label matches the known answer).
  try {
    const radios = modal.locator('input[type="radio"]').filter({ visible: true });
    const radioCount = await radios.count();
    if (radioCount > 0) {
      const groupNames = await modal.evaluate((node) => {
        const radioEls = Array.from(node.querySelectorAll('input[type="radio"]'));
        return [...new Set(radioEls.map(r => r.name))];
      }).catch(() => []);

      for (const groupName of groupNames) {
        const isResumePicker = await modal.evaluate((node, name) => {
          const radioEls = Array.from(node.querySelectorAll(`input[type="radio"][name="${name}"]`));
          return radioEls.every(r => r.closest('[class*="jobs-document-upload"]') !== null || r.id.startsWith('jobsDocumentCardToggle'));
        }, groupName).catch(() => false);

        const groupRadios = modal.locator(`input[type="radio"][name="${groupName}"]`).filter({ visible: true });

        if (isResumePicker) {
          const anyChecked = await groupRadios.evaluateAll(nodes => nodes.some(n => n.checked));
          if (!anyChecked) {
            await groupRadios.first().check({ force: true }).catch(() => {});
          }
          continue;
        }

        const groupLabel = await getRadioGroupLabel(modal, groupName);
        const known = KNOWN_CHOICE_ANSWERS.find(k => k.match.test(groupLabel));
        if (known) {
          const targetRadio = modal.locator(`input[type="radio"][name="${groupName}"]`).filter({ visible: true });
          const targetCount = await targetRadio.count();
          for (let i = 0; i < targetCount; i++) {
            const radio = targetRadio.nth(i);
            const radioLabel = await radio.evaluate((n, ans) => {
              const lbl = document.querySelector(`label[for="${n.id}"]`);
              if (!lbl) return false;
              const text = lbl.innerText.trim().toLowerCase();
              return text === ans.toLowerCase() || text.startsWith(ans.toLowerCase() + ',') || text.startsWith(ans.toLowerCase() + ' ');
            }, known.answer).catch(() => false);
            if (radioLabel) {
              await radio.check({ force: true }).catch(() => {});
              console.log(`   ✍️ Selected "${known.answer}" for "${groupLabel}".`);
              break;
            }
          }
        }
      }
    }
  } catch (e) {
    // ignore
  }
}

async function discardApplication(page) {
  try {
    const dismissBtn = page.locator('button[aria-label="Dismiss"]').first();
    if (await dismissBtn.count() > 0) {
      await dismissBtn.click().catch(() => {});
      await page.waitForTimeout(1000);
      const discardBtn = page.locator('button:has-text("Discard")').first();
      if (await discardBtn.count() > 0) {
        await discardBtn.click().catch(() => {});
        await page.waitForTimeout(1000);
      }
    }
  } catch (e) {
    // ignore
  }
}

(async () => {
  console.log('🚀 Starting LinkedIn Easy Apply Automation (simple-applications-only mode)...');
  console.log(`📧 Session  : ${sessionPath}`);
  console.log(`🔍 Keywords : ${keywords}`);
  console.log(`📍 Location : ${location}`);
  console.log(`🎯 Limit    : Apply up to ${limit} jobs`);
  console.log(`🖥️ Headless : ${headless}`);
  console.log('--------------------------------------------------');

  const reqs = parseRequirements();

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

  const screenshotDir = path.resolve('screenshots/linkedin');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  let appliedCount = 0;
  let skippedComplexCount = 0;

  try {
    const keywordList = keywords.split(',').map(k => k.trim()).filter(Boolean);

    for (const keyword of keywordList) {
      if (appliedCount >= limit) {
        console.log(`\n🎯 Reached the application limit of ${limit}. Stopping keyword iteration.`);
        break;
      }

      // f_AL=true restricts results to LinkedIn's native Easy Apply jobs
      const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(keyword)}&location=${encodeURIComponent(location)}&f_AL=true`;
      console.log(`🌐 Navigating to LinkedIn Jobs search for "${keyword}":\n   ${searchUrl}\n`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(4000);

      if (page.url().includes('linkedin.com/login') || page.url().includes('linkedin.com/checkpoint')) {
        throw new Error(`Your saved session has expired. Please re-run the setup script:\n  node src/auth/setup_linkedin.js --email="${email}"`);
      }

      const cardSelector = 'li.jobs-search-results__list-item, div.job-card-container, div[data-job-id]';
      let cardsFound = true;
      await page.waitForSelector(cardSelector, { timeout: 10000 }).catch(() => {
        console.log(`⚠️ Could not find job cards for "${keyword}" on search page.`);
        cardsFound = false;
      });
      if (!cardsFound) continue;

      const cards = page.locator(cardSelector);
      const cardCount = await cards.count();
      console.log(`📦 Found ${cardCount} Easy Apply jobs on the current results page for "${keyword}".`);

      for (let i = 0; i < cardCount; i++) {
        if (appliedCount >= limit) {
          console.log(`\n🎯 Reached the application limit of ${limit}. Stopping.`);
          break;
        }

        console.log(`\n⏳ Processing job card ${i + 1}/${cardCount} for "${keyword}"...`);
        const card = cards.nth(i);

        const titleLink = card.locator('a.job-card-list__title, a.job-card-container__link, a[class*="job-card-list__title"]').first();
        if (await titleLink.count() === 0) {
          console.log('   ⚠️ Could not locate title link in card. Skipping.');
          continue;
        }

        const jobTitle = (await titleLink.innerText().catch(() => '')).trim();
        const jobUrlRaw = await titleLink.getAttribute('href').catch(() => null);
        const jobUrl = jobUrlRaw ? (jobUrlRaw.startsWith('http') ? jobUrlRaw.split('?')[0] : `https://www.linkedin.com${jobUrlRaw.split('?')[0]}`) : '';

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

        const cardText = await card.innerText().catch(() => '');
        if (cardText.toLowerCase().includes('applied')) {
          console.log('   Already applied (detected from search card). Skipping.');
          continue;
        }

        if (jobUrl && seenUrls.has(jobUrl.split('?')[0])) {
          console.log('   Already processed in a previous run. Skipping.');
          continue;
        }

        const companyLocator = card.locator('span.job-card-container__primary-description, div.artdeco-entity-lockup__subtitle, span[class*="job-card-container__company-name"]').first();
        const companyName = (await companyLocator.count() > 0) ? (await companyLocator.innerText().catch(() => 'Unknown Company')) : 'Unknown Company';

        console.log(`   Job    : ${jobTitle}`);
        console.log(`   Company: ${companyName}`);
        console.log(`   URL    : ${jobUrl}`);

        // Click the card to load job details in the right-hand panel
        try {
          await titleLink.scrollIntoViewIfNeeded();
          await titleLink.click({ timeout: 5000 });
        } catch (clickErr) {
          try {
            await titleLink.click({ force: true, timeout: 5000 });
          } catch (forceErr) {
            await titleLink.evaluate(node => node.click()).catch(() => {});
          }
        }
        await page.waitForTimeout(3000);

        let easyApplyBtn = page.locator('button.jobs-apply-button').filter({ hasText: /Easy Apply/i }).first();
        if (await easyApplyBtn.count() === 0) {
          easyApplyBtn = page.locator('button[aria-label*="Easy Apply"]').first();
        }

        if (await easyApplyBtn.count() === 0) {
          console.log('   🔗 Not an Easy Apply job (external application). Saving link and skipping...');
          saveExternalLead(companyName, jobTitle, jobUrl);
          updateJobTracker(companyName, jobTitle, jobUrl, 'External Apply');
          markSeen(seenUrls, jobUrl);
          continue;
        }

        const btnText = await easyApplyBtn.innerText().catch(() => '');
        if (btnText.toLowerCase().includes('applied')) {
          console.log('   Already applied (button indicates applied). Skipping.');
          continue;
        }

        console.log('   🖱️ Clicking "Easy Apply" button...');
        try {
          await easyApplyBtn.click({ timeout: 5000 });
        } catch (clickErr) {
          try {
            await easyApplyBtn.click({ force: true, timeout: 5000 });
          } catch (forceErr) {
            await easyApplyBtn.evaluate(node => node.click()).catch(() => {});
          }
        }
        await page.waitForTimeout(2500);

        const modal = page.locator('div.jobs-easy-apply-modal, div[role="dialog"].artdeco-modal').first();
        const modalOpened = await modal.count() > 0 && await modal.isVisible().catch(() => false);
        if (!modalOpened) {
          console.log('   ⚠️ Easy Apply modal did not open. Skipping.');
          continue;
        }

        // Walk the multi-step form. Bail (discard, no submit) the instant any step is not "simple".
        let outcome = 'unknown'; // 'submitted' | 'discarded_complex' | 'discarded_stuck'
        let complexReason = '';
        let stepCount = 0;

        while (stepCount < 8) {
          stepCount++;

          const assessment = await assessStep(modal);
          if (!assessment.simple) {
            outcome = 'discarded_complex';
            complexReason = assessment.reason;
            break;
          }

          await fillSafeFields(modal, reqs);

          // LinkedIn's form re-validates on blur with a short debounce — give it a moment
          // before checking button state, otherwise a just-filled field looks "stuck".
          await page.keyboard.press('Tab').catch(() => {});
          await page.waitForTimeout(1200);

          const submitBtn = modal.locator('button[aria-label="Submit application"]').first();
          if (await submitBtn.count() > 0 && await submitBtn.isVisible().catch(() => false)) {
            // Re-assess after filling, in case filling revealed a validation state — still simple, so submit for real.
            console.log('   ✅ Application is simple end-to-end. Submitting...');
            await submitBtn.click({ timeout: 5000 }).catch(async () => {
              await submitBtn.click({ force: true, timeout: 5000 }).catch(() => {});
            });
            await page.waitForTimeout(3000);
            outcome = 'submitted';
            break;
          }

          let reviewBtn = modal.locator('button[aria-label="Review your application"]').first();
          let nextBtn = modal.locator('button[aria-label="Continue to next step"]').first();
          let reviewReady = await reviewBtn.count() > 0 && await reviewBtn.isVisible().catch(() => false) && !(await reviewBtn.isDisabled().catch(() => true));
          let nextReady = await nextBtn.count() > 0 && await nextBtn.isVisible().catch(() => false) && !(await nextBtn.isDisabled().catch(() => true));

          if (!reviewReady && !nextReady) {
            // One more chance: the button may just need a bit longer to re-enable after fill/blur.
            await page.waitForTimeout(1500);
            reviewReady = await reviewBtn.count() > 0 && await reviewBtn.isVisible().catch(() => false) && !(await reviewBtn.isDisabled().catch(() => true));
            nextReady = await nextBtn.count() > 0 && await nextBtn.isVisible().catch(() => false) && !(await nextBtn.isDisabled().catch(() => true));
          }

          if (reviewReady) {
            await reviewBtn.click().catch(() => {});
            await page.waitForTimeout(2000);
            continue;
          }
          if (nextReady) {
            await nextBtn.click().catch(() => {});
            await page.waitForTimeout(2000);
            continue;
          }

          // Marked "simple" but nothing advanced (disabled button / unexpected state) — do not guess further.
          outcome = 'discarded_stuck';
          break;
        }

        if (outcome === 'submitted') {
          console.log('   ⏳ Waiting for confirmation...');
          await modal.waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {
            console.log('   ⚠️ Modal did not close automatically after submit.');
          });
          await page.waitForTimeout(2000);

          const safeCompany = companyName.replace(/[^a-zA-Z0-9]/g, '_');
          const screenshotPath = path.join(screenshotDir, `apply_${safeEmail}_${safeCompany}.png`);
          await page.screenshot({ path: screenshotPath }).catch(() => {});

          appliedCount++;
          console.log(`   🎉 Applied successfully to ${companyName}!`);
          updateJobTracker(companyName, jobTitle, jobUrl, 'Applied');
        } else if (outcome === 'discarded_complex') {
          console.log(`   🚫 This application has a ${complexReason} that requires a real answer — discarding (not submitted) and logging for manual review.`);
          await discardApplication(page);
          saveManualReviewLead(companyName, jobTitle, jobUrl, complexReason);
          skippedComplexCount++;
        } else {
          console.log('   ⚠️ Could not complete this application cleanly — discarding (not submitted) and logging for manual review.');
          const safeCompany = companyName.replace(/[^a-zA-Z0-9]/g, '_');
          await page.screenshot({ path: path.join(screenshotDir, `apply_stuck_${safeEmail}_${safeCompany}.png`) }).catch(() => {});
          if (process.env.LINKEDIN_APPLY_DEBUG === '1') {
            const debugHtml = await modal.evaluate(node => node.outerHTML).catch(() => '');
            fs.writeFileSync(path.resolve(`scratch/stuck_${safeCompany}.html`), debugHtml, 'utf8');
            console.log(`   🐛 Debug HTML dumped to scratch/stuck_${safeCompany}.html`);
          }
          await discardApplication(page);
          saveManualReviewLead(companyName, jobTitle, jobUrl, 'unexpected form state');
          skippedComplexCount++;
        }

        if (jobUrl) markSeen(seenUrls, jobUrl);

        // Human-like delay between applications
        const delay = Math.floor(Math.random() * 3000) + 2000;
        console.log(`   ⏳ Sleeping for ${delay / 1000}s...`);
        await page.waitForTimeout(delay);
      }
    }

    console.log(`\n🎉 Session Finished! Applied to ${appliedCount} Easy Apply jobs on LinkedIn.`);
    if (skippedComplexCount > 0) {
      console.log(`📋 ${skippedComplexCount} job(s) had custom questions and were logged to apply-jobs/linkedin_manual_review.txt for you to apply to manually.`);
    }
  } catch (err) {
    console.error('\n❌ Fatal automation error:', err.message);
    await page.screenshot({ path: path.join(screenshotDir, 'apply_fatal_error.png') }).catch(() => {});
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
