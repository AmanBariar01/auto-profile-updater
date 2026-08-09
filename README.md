# 🚀 Auto Profile Updater (Standalone Project)

A standalone Node.js & Playwright automation project designed to automatically update your job portal profiles (Naukri, Indeed, LinkedIn, Foundit, Apna, Greenhouse, Hirist, Uplers, MyCareerNet, Instahyre, Unstop, IIMJobs).

---

## 📁 Project Structure

```
auto-profile-updater/
├── src/
│   ├── naukri/update_profile.js
│   ├── indeed/update_profile.js
│   ├── linkedin/update_profile.js
│   ├── apna/update_profile.js
│   ├── foundit/update_profile.js
│   ├── greenhouse/update_profile.js
│   ├── hirist/update_profile.js
│   ├── iimjobs/update_profile.js
│   ├── instahyre/update_profile.js
│   ├── mycareernet/update_profile.js
│   ├── unstop/update_profile.js
│   ├── uplers/update_profile.js
│   ├── auth/                      # Saved sessions & setup scripts
│   └── run_all.js                 # Batch execution runner
├── scripts/
│   ├── register_daily_schedule_task.ps1
│   └── daily_profile_update.ps1
├── scheduler.js                   # Node.js background cron runner (8 AM & 8 PM)
├── package.json
└── README.md
```

---

## ⚙️ Quick Start

### 1. Install Dependencies
```bash
npm install
npx playwright install chromium
```

### 2. Environment Configuration (Optional)
Copy `.env.example` to `.env` to configure cron schedules, timezone, or proxy settings:
```bash
cp .env.example .env
```

---

## 🏃 Running Automations

### Run All Platform Profile Updates
```bash
npm run run-all
```
*(Or include LinkedIn explicitly)*:
```bash
node src/run_all.js --include-linkedin
```

### Run Individual Platform Profile Updates
```bash
npm run naukri:update
npm run indeed:update
npm run linkedin:update
npm run foundit:update
npm run apna:update
npm run greenhouse:update
npm run hirist:update
npm run uplers:update
npm run mycareernet:update
npm run instahyre:update
npm run unstop:update
npm run iimjobs:update
```

---

## ⏰ Automated Scheduling Options

### Option A: Node.js Background Scheduler (Built-in Cron)
Runs automatically twice a day at **8:00 AM** and **8:00 PM** (Asia/Kolkata timezone):
```bash
npm start
```
To run immediately once and then keep the schedule active:
```bash
node scheduler.js --now
```

### Option B: Windows Task Scheduler Integration
To register a daily task on Windows that runs at 8:00 AM:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\register_daily_schedule_task.ps1 -Time "08:00"
```

---

## 🔑 Session Setup

If logins expire or session cookies need updating, run the respective setup script:
```bash
npm run naukri:setup
npm run indeed:setup
npm run linkedin:setup
npm run foundit:setup
npm run apna:setup
npm run greenhouse:setup
npm run hirist:setup
npm run uplers:setup
npm run mycareernet:setup
npm run instahyre:setup
npm run unstop:setup
npm run iimjobs:setup
npm run github:setup
npm run auto:setup
npm run discover:setup
```
Saved sessions are automatically stored securely under `src/auth/sessions/` and are ignored by git.
