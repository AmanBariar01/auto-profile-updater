/**
 * src/auth/setup_all.js
 *
 * Master interactive session collector for all 12 job portals.
 * Opens each portal one by one in Headed Chrome, detects or waits for user login,
 * saves the session, and advances to the next platform.
 *
 * Usage:
 *   node src/auth/setup_all.js
 *   npm run setup:all
 */

import { chromium } from '@playwright/test';
import readline from 'readline';
import path from 'path';
import fs from 'fs';

function promptUser(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise((resolve) => {
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

const sessionDir = path.resolve('src/auth/sessions');
const authDir = path.resolve('src/auth');

if (!fs.existsSync(sessionDir)) {
  fs.mkdirSync(sessionDir, { recursive: true });
}

const portals = [
  {
    id: 'naukri',
    name: 'Naukri.com',
    url: 'https://www.naukri.com/nlogin/login',
    sessionFile: 'naukri_default.json',
    userDataDir: 'user_data_default',
    detect: (url, cookies) => {
      const hasCookie = cookies.some(c => c.name === 'nauk_at' || c.name === 'UNMS' || c.name === 'MYNAUKRI_USER_ID');
      const onDash = (url.includes('/mnjuser') || url.includes('/HomePage')) && !url.includes('/nlogin');
      return hasCookie || onDash;
    }
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    url: 'https://www.linkedin.com/login',
    sessionFile: 'linkedin_default.json',
    userDataDir: 'user_data_linkedin_default',
    detect: (url) => {
      return url.includes('linkedin.com') && (url.includes('/feed') || url.includes('/mynetwork') || url.includes('/jobs') || url.includes('/in/')) && !url.includes('/login') && !url.includes('/checkpoint');
    }
  },
  {
    id: 'indeed',
    name: 'Indeed',
    url: 'https://secure.indeed.com/auth',
    sessionFile: 'indeed_default.json',
    userDataDir: 'user_data_indeed_default',
    detect: (url, cookies) => {
      const hasCookie = cookies.some(c => c.name === 'SHOE' || c.name === 'SURF' || c.name === 'CTK' || c.name === 'LV');
      return (url.includes('indeed.com') && !url.includes('/auth') && !url.includes('/signin') && !url.includes('/login')) || hasCookie;
    }
  },
  {
    id: 'foundit',
    name: 'Foundit.in (Monster)',
    url: 'https://www.foundit.in/',
    sessionFile: 'foundit_default.json',
    userDataDir: 'user_data_foundit_default',
    detect: (url) => {
      return (url.includes('foundit.in/seeker') || url.includes('foundit.in/dashboard') || url.includes('foundit.in/profile')) && !url.includes('/login');
    }
  },
  {
    id: 'apna',
    name: 'Apna.co',
    url: 'https://apna.co/',
    sessionFile: 'apna_default.json',
    userDataDir: 'user_data_apna_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/candidate')) && !url.includes('/login');
    }
  },
  {
    id: 'instahyre',
    name: 'Instahyre',
    url: 'https://www.instahyre.com/login/',
    sessionFile: 'instahyre_default.json',
    userDataDir: 'user_data_instahyre_default',
    detect: (url) => {
      return (url.includes('/candidate') || url.includes('/profile') || url.includes('/feed') || url.includes('/dashboard')) && !url.includes('/login');
    }
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse Candidate',
    url: 'https://my.greenhouse.io/',
    sessionFile: 'greenhouse_default.json',
    userDataDir: 'user_data_greenhouse_default',
    detect: (url) => {
      return (url.includes('/applications') || url.includes('/profile') || url.includes('/dashboard')) && !url.includes('/login');
    }
  },
  {
    id: 'unstop',
    name: 'Unstop',
    url: 'https://unstop.com/auth/login',
    sessionFile: 'unstop_default.json',
    userDataDir: 'user_data_unstop_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/my-account')) && !url.includes('/auth');
    }
  },
  {
    id: 'iimjobs',
    name: 'IIMJobs',
    url: 'https://www.iimjobs.com/',
    sessionFile: 'iimjobs_default.json',
    userDataDir: 'user_data_iimjobs_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/candidate')) && !url.includes('/login');
    }
  },
  {
    id: 'hirist',
    name: 'Hirist.tech',
    url: 'https://www.hirist.tech/',
    sessionFile: 'hirist_default.json',
    userDataDir: 'user_data_hirist_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/candidate')) && !url.includes('/login');
    }
  },
  {
    id: 'mycareernet',
    name: 'MyCareerNet',
    url: 'https://www.mycareernet.co/',
    sessionFile: 'mycareernet_default.json',
    userDataDir: 'user_data_mycareernet_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/candidate')) && !url.includes('/login');
    }
  },
  {
    id: 'uplers',
    name: 'Uplers',
    url: 'https://www.uplers.com/talent/login/',
    sessionFile: 'uplers_default.json',
    userDataDir: 'user_data_uplers_default',
    detect: (url) => {
      return (url.includes('/dashboard') || url.includes('/profile') || url.includes('/portal')) && !url.includes('/login');
    }
  }
];

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';

async function setupPortal(portal, index, total) {
  const sessionPath = path.join(sessionDir, portal.sessionFile);
  const targetUserDir = path.join(authDir, portal.userDataDir);

  const exists = fs.existsSync(sessionPath) || (fs.existsSync(targetUserDir) && fs.readdirSync(targetUserDir).length > 5);
  
  console.log('\n==================================================');
  console.log(`🚀 [${index + 1}/${total}] Setting up: ${portal.name}`);
  console.log(`🌐 URL: ${portal.url}`);
  if (exists) {
    console.log(`ℹ️  Existing session found: ${portal.sessionFile}`);
    const reauth = await promptUser(`👉 Already saved. Re-login to update session? (y/N or s to skip): `);
    if (reauth.toLowerCase() !== 'y') {
      console.log(`⏩ Skipping ${portal.name}.`);
      return true;
    }
  }
  console.log('==================================================');

  console.log('🖥️ Launching Google Chrome in Headed Mode...');
  let context;
  try {
    context = await chromium.launchPersistentContext(targetUserDir, {
      channel: 'chrome',
      headless: false,
      slowMo: 50,
      viewport: null,
      userAgent: CHROME_UA,
      locale: 'en-IN',
      timezoneId: 'Asia/Kolkata',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--start-maximized'
      ]
    });
  } catch (err) {
    context = await chromium.launchPersistentContext(targetUserDir, {
      headless: false,
      slowMo: 50,
      viewport: null,
      userAgent: CHROME_UA,
      locale: 'en-IN',
      timezoneId: 'Asia/Kolkata',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--start-maximized'
      ]
    });
  }

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  console.log(`📧 Opening ${portal.name} login page...`);
  await page.goto(portal.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});

  console.log(`\n🔒 Complete your login in the opened Chrome window.`);
  console.log(`⏳ Auto-detecting login, OR you can press ENTER here once logged in...`);

  let loggedIn = false;
  const timeoutMs = 400000; // ~6.5 minutes
  const start = Date.now();

  const autoDetect = async () => {
    while (Date.now() - start < timeoutMs && !loggedIn) {
      try {
        if (page.isClosed()) break;
        const currentUrl = page.url();
        const cookies = await context.cookies();
        if (portal.detect && portal.detect(currentUrl, cookies)) {
          await page.waitForTimeout(3000);
          console.log(`\n✨ Login detected automatically for ${portal.name}!`);
          loggedIn = true;
          return;
        }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 1500));
    }
  };

  const manualWait = async () => {
    await promptUser(`👉 (Or Press ENTER when you see dashboard): `);
    loggedIn = true;
  };

  await Promise.race([autoDetect(), manualWait()]);

  if (loggedIn) {
    console.log('💾 Saving session cookies and state...');
    await context.storageState({ path: sessionPath });
    console.log(`✅ Session saved to: ${sessionPath}`);
    await page.waitForTimeout(2000);
    await context.close().catch(() => {});
    console.log(`🎉 ${portal.name} setup completed successfully!\n`);
    return true;
  } else {
    console.log(`⚠️ ${portal.name} setup was skipped or timed out.`);
    await context.close().catch(() => {});
    return false;
  }
}

(async () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║   🎯 AUTO PROFILE UPDATER - MASTER SESSION SETUP         ║
║   Collect all 12 platform sessions in one go!            ║
╚═══════════════════════════════════════════════════════════╝
`);

  const results = [];
  for (let i = 0; i < portals.length; i++) {
    const success = await setupPortal(portals[i], i, portals.length);
    results.push({ name: portals[i].name, success });
  }

  console.log('\n==================================================');
  console.log('📊 MASTER SETUP SUMMARY REPORT');
  console.log('==================================================');
  results.forEach(r => {
    console.log(`${r.success ? '🟢' : '🔴'} ${r.name}: ${r.success ? 'SESSION SAVED' : 'SKIPPED / PENDING'}`);
  });

  const totalSuccess = results.filter(r => r.success).length;
  console.log(`\n🎉 Total Sessions Ready: ${totalSuccess}/${portals.length}`);
  console.log(`👉 All ready portals will now be automatically updated daily at 8:00 AM & 8:00 PM!`);
  process.exit(0);
})();
