/**
 * src/run_all.js
 *
 * Sequentially runs the profile update scripts for all 12 supported platforms:
 * 1. Naukri
 * 2. Greenhouse
 * 3. Indeed
 * 4. Foundit
 * 5. Apna.co
 * 6. Hirist
 * 7. Uplers
 * 8. MyCareerNet
 * 9. Instahyre
 * 10. Unstop
 * 11. IIMJobs
 * 12. LinkedIn
 *
 * Usage:
 *   node src/run_all.js
 *   node src/run_all.js --email="your.email@gmail.com"
 *   node src/run_all.js --skip-linkedin
 */

import 'dotenv/config';
import { exec } from 'child_process';
import path from 'path';

// Allow caller to override the email via argument or environment variable
const runArgs = {};
process.argv.slice(2).forEach((val) => {
  const parts = val.split('=');
  if (parts[0].startsWith('--')) runArgs[parts[0].substring(2)] = parts.slice(1).join('=');
});
const EMAIL = runArgs.email || process.env.EMAIL || '';
const skipLinkedin = process.argv.includes('--skip-linkedin') || process.env.SKIP_LINKEDIN === 'true';

const platforms = [
  { name: 'Naukri',      script: 'src/naukri/update_profile.js',      email: EMAIL },
  { name: 'Greenhouse',  script: 'src/greenhouse/update_profile.js',  email: EMAIL },
  { name: 'Indeed',      script: 'src/indeed/update_profile.js',      email: EMAIL },
  { name: 'Foundit',     script: 'src/foundit/update_profile.js',     email: EMAIL },
  { name: 'Apna',        script: 'src/apna/update_profile.js',        email: EMAIL },
  { name: 'Hirist',      script: 'src/hirist/update_profile.js',      email: EMAIL },
  { name: 'Uplers',      script: 'src/uplers/update_profile.js',      email: EMAIL },
  { name: 'MyCareerNet', script: 'src/mycareernet/update_profile.js', email: EMAIL },
  { name: 'Instahyre',   script: 'src/instahyre/update_profile.js',   email: EMAIL },
  { name: 'Unstop',      script: 'src/unstop/update_profile.js',      email: EMAIL },
  { name: 'IIMJobs',     script: 'src/iimjobs/update_profile.js',     email: EMAIL }
];

if (!skipLinkedin) {
  platforms.push({ name: 'LinkedIn', script: 'src/linkedin/update_profile.js', email: EMAIL });
}

function runScript(platform) {
  return new Promise((resolve) => {
    console.log(`\n==================================================`);
    console.log(`🚀 Starting update for ${platform.name}...`);
    console.log(`==================================================`);

    // Pass email explicitly so the script doesn't auto-detect the wrong profile
    const emailArg = platform.email ? ` --email="${platform.email}"` : '';
    const child = exec(`node ${platform.script}${emailArg}`, (error, stdout, stderr) => {
      if (error) {
        console.error(`❌ ${platform.name} update failed with error:`, error.message);
        resolve({ platform: platform.name, success: false, error: error.message });
      } else {
        console.log(`✅ ${platform.name} update completed successfully.`);
        resolve({ platform: platform.name, success: true });
      }
    });

    child.stdout.on('data', (data) => {
      process.stdout.write(`[${platform.name}] ${data}`);
    });

    child.stderr.on('data', (data) => {
      process.stderr.write(`[${platform.name}-ERR] ${data}`);
    });
  });
}

(async () => {
  const start = Date.now();
  console.log('🏁 Starting all profile update automations...');
  
  const results = [];
  for (const platform of platforms) {
    const res = await runScript(platform);
    results.push(res);
  }

  const duration = ((Date.now() - start) / 1000).toFixed(1);
  
  console.log(`\n==================================================`);
  console.log(`📊 FINAL REPORT SUMMARY (Total Time: ${duration}s)`);
  console.log(`==================================================`);
  
  let successCount = 0;
  results.forEach(res => {
    if (res.success) {
      console.log(`🟢 ${res.platform}: SUCCESS`);
      successCount++;
    } else {
      console.log(`🔴 ${res.platform}: FAILED (Error: ${res.error.substring(0, 100)}...)`);
    }
  });

  console.log(`\n🎉 Completed: ${successCount}/${platforms.length} platforms updated successfully.`);
})();
