# FitCheck

**Sedentary Wellness and Posture Companion**
Software Engineering Project, Department of Computer Science and Engineering, Sejong University

FitCheck is a web application for desk workers and heavy computer users. A small USB distance sensor on the monitor detects when you lean too close to the screen, the app tracks how long you really sit and reminds you to take breaks, and you can log your mood, water and standing breaks. A wellness assistant gives tips based on how you are doing, points, streaks and badges reward healthy habits, and a dashboard, weekly reports and anonymous team insights show your trends over time.

---

## Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Project structure](#project-structure)
4. [Getting started](#getting-started)
5. [Using the sensor](#using-the-sensor)
6. [Running the tests](#running-the-tests)
7. [Backups](#backups)
8. [Hosting with Docker](#hosting-with-docker)
9. [Requirements coverage](#requirements-coverage)
10. [Team and contributions](#team-and-contributions)

---

## Features

| Feature | Description |
|---------|-------------|
| Slouch detection | An Arduino with an HC-SR04 ultrasonic sensor measures your distance from the screen. If you stay closer than your threshold (45 cm by default) for a few seconds, you get an alert within 10 seconds. |
| Work sessions | Sessions start automatically when you sit down (or manually) and track active and idle time. |
| Break reminders | After 50 minutes of continuous sitting (configurable) you get a popup and a browser notification. Stepping away long enough counts as a break automatically. |
| Camera fallback | If a chair confuses the sensor, the webcam can detect whether you are at the desk. It is opt-in, and frames are never stored. |
| Mood check-ins | Rate your mood from 1 to 5 with an optional note, which is stored encrypted. |
| Wellness assistant | A chatbot that answers questions and gives tips using your current mood, session length and recent slouching. It also sends a tip automatically after a low mood, a break, or repeated slouching. Uses a language model (Groq) when a key is set, and built-in tips otherwise. |
| Healthy habits | Log water, standing and breaks to earn points, streaks and badges. |
| Dashboard | 7 and 30 day charts of desk time, slouching, mood, screen distance and habits. |
| Weekly reports | Generated every Monday with highlights and a comparison with the previous week. They can also be sent by email. |
| Team insights | Create or join a team with an invite code and see anonymous team averages. Nothing is shown until the team has at least 3 members, and daily mood is hidden unless at least 3 people checked in. |
| Privacy | JWT login, encrypted mood notes and chats, data export, account deletion and automatic deletion of logs after 90 days. |

---

## How it works

### Architecture

```
 Arduino + HC-SR04
        │ USB serial (9600 baud)
        ▼
 Browser (React)  ── Web Serial reads the sensor; slouch logic runs locally
        │ REST + WebSocket
        ▼
 Node.js API (Express + Prisma) ───────────▶ PostgreSQL
        │ HTTP                     ▲
        ▼                          │ Redis pub/sub (results)
 Python ML service (FastAPI) ──▶ Redis ──▶ Celery worker
                                           • assistant replies (Groq or built-in tips)
                                           • camera presence (OpenCV)
                                           • 90-day data deletion
```

| Layer | Technology | Responsibility |
|-------|------------|----------------|
| Client | React, TypeScript, Vite, Recharts | User interface, sensor reading, slouch and session logic, charts |
| API | Node.js, Express 5, Prisma, zod, JWT | Authentication, validation, storage, dashboards, reports, gamification, teams, WebSocket |
| ML service | Python, FastAPI, Celery, OpenCV, httpx | Assistant replies, camera presence detection and scheduled data deletion, run in the background so the API never waits |
| Data | PostgreSQL, Redis | Permanent storage; task queue and event channel |
| Hardware | Arduino Uno, HC-SR04 | Measures distance and prints it over USB |

### Communication

| From → To | How | What |
|-----------|-----|------|
| Arduino → Browser | USB serial through the Web Serial API | One distance line every 200 to 400 ms |
| Browser → API | HTTP REST with JSON and a JWT token | Login, sessions (heartbeat every 30 s), sensor events (batch every 15 s), moods, habits, settings, dashboards, reports, teams, camera frames (every 5 s, camera mode only) |
| API ↔ Browser | WebSocket `/ws` | Chat messages and tip requests from the browser; assistant replies, badge unlocks and camera presence results from the API |
| API → ML service | HTTP with an internal token | Chat requests with the user's wellness context, camera frames |
| ML service → Worker | Celery tasks through Redis (`chat` and `presence` queues) | Slow work is done in the background |
| Worker → API | Redis pub/sub channel `fitcheck:events` | Assistant replies and presence results, which the API stores and forwards to the browser |
| Worker → Groq | HTTPS (OpenAI-compatible API) | Assistant prompts, only when `LLM_API_KEY` is set |

### Slouch detection

1. The Arduino measures the distance several times, takes the median to remove noise, and prints a line such as `54.23 cm` (or `D:54.2`).
2. The browser reads these lines through the Web Serial API and keeps a rolling median of the last five readings.
3. You count as **present** while readings are within the presence range (110 cm by default), and **away** after 10 seconds without a reading in range.
4. You are **slouching** when the filtered distance stays below the threshold for the alert delay. The alert delay is capped at 8 seconds, so the alert always appears within 10 seconds.
5. When you sit back, one slouch event with its duration is saved. A distance reading is also saved every 30 seconds for the dashboard.
6. If the sensor is unplugged or stops sending data, a "slouch detection paused" banner appears and the session keeps running.

### Session tracking and breaks

The browser updates the session clock every second:

- **Present:** the time counts as active and builds up toward the next break reminder.
- **Away for a short time** (under the idle timeout, 60 s by default): the time still counts as active.
- **Away for longer:** the time counts as idle.
- **Away for at least the break length:** a break is logged automatically and the break timer resets.
- **Away for 30 minutes:** the session ends.

The browser sends the totals to the API every 30 seconds.

### Wellness assistant

1. The browser sends a chat message, or a tip request after a break, a low mood or three slouch alerts within 30 minutes, over the WebSocket.
2. The API saves the message (encrypted) and builds a short wellness context: latest mood, session minutes, minutes since the last break, slouch alerts in the last hour and today's habits.
3. The ML service queues the request, and the worker asks the language model for a short reply using that context and the last 10 messages.
4. If no key is set, the model cannot be reached, or the message mentions self-harm, the worker uses built-in replies instead: posture, break, hydration, mood and keyword tips, and a fixed safety message with crisis line information.
5. The reply comes back through Redis, is stored encrypted, and appears on the Assistant page.

### Camera fallback

When camera use is allowed in Settings and no sensor is connected, the browser captures a small image every 5 seconds and sends it to the API. The API forwards it to the ML service, and a Celery worker checks for a face with OpenCV. The result (present or away) is sent back to the browser over the WebSocket. Images exist only in memory and are discarded immediately; only the true/false result is stored.

### Data and privacy

- Passwords are hashed with bcrypt, and logins use JWT tokens.
- Mood notes and assistant chats are encrypted with AES-256-GCM before they are stored.
- Every request is validated, and users can only reach their own data.
- Team insights only show averages for teams of 3 or more, and empty teams are deleted automatically.
- A nightly job deletes logs older than 90 days.
- Users can download all their data or delete their account in Settings.

---

## Project structure

```
FitCheck/
├── client/          React + TypeScript web app
│   └── src/
│       ├── pages/       Dashboard, Session, Mood, Assistant, Rewards, Reports, Team, Settings, Login
│       ├── components/  Layout, alerts, chart helpers, gauge, camera preview
│       ├── context/     Auth, realtime, toasts, session tracker
│       └── lib/         API client, Web Serial, camera, notifications
├── api/             Node.js + TypeScript REST/WebSocket API
│   ├── prisma/          Database schema and migrations
│   └── src/modules/     auth, settings, sessions, moods, sensor, presence, gamification,
│                        analytics, reports, chat, teams, account
├── ml/              Python FastAPI service and Celery worker
├── shared/          Types and detection logic shared by client and API
├── firmware/        Arduino sketch for the HC-SR04
├── deploy/          Nginx config, web Dockerfile, certificate, backup and restore scripts
├── scripts/         Start script and load test
├── docs/            Architecture, API reference, test plan, deployment
├── .github/         CI pipeline
└── docker-compose.yml
```

---

## Getting started

### Requirements

- Node.js 22 or newer
- Python 3.12 or newer
- Docker (used only to run PostgreSQL and Redis)
- Chrome, Edge or Chromium on a desktop computer to use the sensor. Firefox works for everything except the sensor.

### 1. Install dependencies

From the project folder:

```bash
npm install
python -m venv ml/.venv
ml/.venv/bin/pip install -r ml/requirements.txt
```

Everything is installed inside the project; nothing is installed globally.

### 2. Configure

```bash
cp .env.example .env
ln -sf ../.env api/.env
```

Open `.env` and replace each `change-me` value with a random secret:

```bash
openssl rand -hex 16        # POSTGRES_PASSWORD (also put it inside DATABASE_URL)
openssl rand -hex 48        # JWT_SECRET
openssl rand -base64 32     # DATA_ENCRYPTION_KEY
openssl rand -hex 32        # INTERNAL_SERVICE_TOKEN
```

Use the same password in `POSTGRES_PASSWORD` and inside `DATABASE_URL`.

For assistant replies from a language model, create a free key at [console.groq.com](https://console.groq.com) and put it in `LLM_API_KEY`. Without a key, the assistant uses its built-in tips.

These values are all that is required. Everything else has a working default and only needs to be added to `.env` to change it:

| Variable | Default | Purpose |
|----------|---------|---------|
| `LLM_MODEL` | `openai/gpt-oss-120b` | Language model used by the assistant |
| `LLM_REASONING_EFFORT` | `low` | Thinking effort for reasoning models; set it empty for models that do not support it |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Any OpenAI-compatible endpoint |
| `API_PORT` | `4000` | API port |
| `REDIS_URL` | `redis://127.0.0.1:6379/0` | Redis address |
| `ML_SERVICE_URL` | `http://127.0.0.1:8000` | ML service address |
| `JWT_EXPIRES_IN` | `7d` | How long a login lasts |
| `AUTH_RATE_LIMIT` | `30` | Login and sign-up attempts per 15 minutes |
| `RETENTION_DAYS` | `90` | Days before logs are deleted |
| `APP_URL` | `http://localhost:5173` | Link used in report emails |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | empty | Set these to email weekly reports |
| `SERVER_NAME` | `localhost` | Host name for Docker hosting and the HTTPS certificate |

### 3. Start

One command starts everything: PostgreSQL and Redis (created automatically the first time), database migrations, the API, the ML service, the worker and the website.

```bash
npm start
```

Open **http://localhost:5173** and create an account. Only this computer can reach it. Press `Ctrl + C` to stop everything, including the database containers.

To let other devices on the same Wi-Fi use it (for example a phone or a classmate's laptop):

```bash
npm run start:lan
```

It prints an address such as **https://192.168.1.20:5173**. Open it on the other device and accept the certificate warning once (Advanced, then Proceed). HTTPS is needed so the camera, notifications and the USB sensor work on other devices. Only the website is opened to the network; the API, ML service, database and Redis stay on this computer. Some networks (for example university Wi-Fi) block connections between devices, in which case use a phone hotspot.

If port 5432 is already in use, a system PostgreSQL is running. Stop it with `sudo systemctl disable --now postgresql`.

### Starting services separately

For development you can also run each part in its own terminal:

```bash
docker start fitcheck-postgres fitcheck-redis
npm run dev:api       # API on http://127.0.0.1:4000
npm run dev:ml        # ML service on http://127.0.0.1:8000
npm run dev:worker    # Celery worker and scheduler
npm run dev:client    # Website on http://localhost:5173
```

---

## Using the sensor

### Wiring

| HC-SR04 | Arduino Uno |
|---------|-------------|
| VCC     | 5V          |
| Trig    | Pin 3       |
| Echo    | Pin 2       |
| GND     | GND         |

Mount the sensor on top of the monitor, facing you.

### Upload the firmware

Open `firmware/fitcheck_sensor/fitcheck_sensor.ino` in the Arduino IDE, select the board and port, and upload. In the Serial Monitor (9600 baud), you should see distances that change when you move. Close the Serial Monitor afterwards, because only one program can use the port at a time.

Any sketch that prints one distance per line at 9600 baud works. The app accepts `54.23 cm`, `54.23`, `D:54.2`, and `error` or `D:-1` for "no reading". See [firmware/README.md](firmware/README.md).

### Connect in the browser

1. On Linux, give your user access to serial ports once with `sudo usermod -aG uucp $USER` (Arch) or `sudo usermod -aG dialout $USER` (Debian/Ubuntu), then log out and back in.
2. Open FitCheck in Chrome, Edge or Chromium and go to **Work Session → Connect sensor**.
3. Choose the Arduino port (for example `ttyUSB0` or `ttyACM0`).
4. Optional: sit in your normal position and click **Settings → Calibrate from my current position** to set the slouch threshold.

If you use the Flatpak version of Chromium, allow it to see USB serial devices:

```bash
flatpak override --user --device=all --filesystem=/run/udev:ro org.chromium.Chromium
```

---

## Running the tests

```bash
npm test
```

| Suite | Tests | Covers |
|-------|-------|--------|
| `shared/test` | 13 | Serial parsing, median filter, slouch timing, presence, session clock and breaks |
| `api/test` | 27 | Streaks, badges, daily statistics, report highlights, time zones, team anonymisation, validation, authentication, encryption |
| `client/test` | 3 | Time formatting |
| `ml/tests` | 17 | Assistant tips, crisis handling, language model call and fallback, face detection, image validation, internal authentication |

### Continuous integration

Every push and pull request to `main` runs [.github/workflows/ci.yml](.github/workflows/ci.yml) on GitHub Actions. It installs everything, builds the shared package, API and client, applies all database migrations to a fresh PostgreSQL, runs every test suite, and on pushes also builds the three Docker images.

### Load test

With the app running:

```bash
npm run test:load
```

This simulates 20 users for 30 seconds. Each user starts a session and repeatedly sends sensor events and heartbeats, opens the dashboard and rewards, and logs moods and water. The test passes when there are no errors and the 95th percentile response time stays under 500 ms. Change the load with `LOAD_USERS`, `LOAD_DURATION` and `LOAD_P95_LIMIT`. Because the test registers many accounts at once, start the API with a higher login limit, for example `AUTH_RATE_LIMIT=1000 npm run dev:api`. All test accounts are deleted at the end.

Result on a development laptop (20 users, 30 s): 21,538 requests at 714 requests per second, 0 errors, worst 95th percentile 73 ms (dashboard 58 ms, heartbeat 31 ms, sensor events 28 ms).

The manual and hardware tests (sensor bench test, disconnect test, camera consent, cross-browser) are described in [docs/test-plan.md](docs/test-plan.md).

---

## Backups

```bash
npm run db:backup                              # writes backups/backup-<date>.dump
npm run db:restore -- backups/backup-<date>.dump
```

Backups older than 7 days are removed automatically (`BACKUP_KEEP_DAYS`). The `backups/` folder is ignored by git. When hosting with Docker, the `backup` service makes a backup every 24 hours on its own (`BACKUP_INTERVAL_HOURS`).

---

## Hosting with Docker

The whole system can run as containers behind Nginx with HTTPS:

```bash
./deploy/make-selfsigned-cert.sh localhost
docker compose up -d --build
```

Then open **https://localhost**. By default the site is only reachable from the same computer. See [docs/deployment.md](docs/deployment.md) for hosting on a server and real certificates.

---

## Requirements coverage

| Requirement | Status | Implementation |
|-------------|--------|----------------|
| FR1 Mood check-in | Done | `client/src/pages/MoodPage.tsx`, `api/src/modules/moods` |
| FR2 Session tracking | Done | `shared/src/detection.ts` (`tickClock`), `client/src/context/TrackerContext.tsx`, `api/src/modules/sessions` |
| FR3 Break reminders | Done | `client/src/context/TrackerContext.tsx`, `client/src/components/Alerts.tsx`, `client/src/lib/notify.ts` |
| FR4 Slouch detection | Done | `shared/src/detection.ts` (`PostureDetector`), `client/src/lib/serial.ts`, `firmware/` |
| FR5 Contextual chatbot | Done | `ml/app/llm.py`, `ml/app/tips.py`, `api/src/modules/chat`, `client/src/pages/ChatPage.tsx` |
| FR6 Hydration, breaks, standing, gamification | Done | `api/src/modules/gamification`, `client/src/pages/RewardsPage.tsx` |
| FR7 Weekly report | Done | `api/src/modules/reports`, `client/src/pages/ReportsPage.tsx` |
| FR8 Secure login (JWT) | Done | `api/src/modules/auth`, `client/src/pages/AuthPage.tsx` |
| FR9 Dashboard | Done | `api/src/modules/analytics`, `client/src/pages/DashboardPage.tsx` |
| Team analytics (secondary) | Done | `api/src/modules/teams`, `client/src/pages/TeamPage.tsx` |
| NFR1 Alert within 10 s | Done | Detection runs in the browser; alert delay capped at 8 s |
| NFR2 Encryption | Done | `api/src/lib/crypto.ts` (AES-256-GCM), TLS in `deploy/nginx.conf` |
| NFR3/NFR4 Camera privacy and consent | Done | Opt-in setting, in-memory processing in `ml/app/presence.py` |
| NFR5 90-day retention | Done | `ml/app/retention.py`, scheduled in `ml/app/worker.py` |
| NFR6 Sensor disconnect | Done | Watchdog and unplug handling in `client/src/lib/serial.ts` |
| NFR7 No alert overload | Done | Alert cooldown, snooze, one reminder per period, at most one slouch tip per 30 minutes |
| NFR8 Modular backend | Done | Separate API modules and a separate ML service |
| NFR9 Browser compatibility | Done | Sensor in Chrome/Edge/Chromium, everything else in any modern browser |

---

## Team and contributions

| Member | Student ID | Role |
|--------|-----------|------|
| Benediktas Andriekus | 26040189 | Artificial Intelligence and Server Management |
| Diana Perminaite | 26040190 | Project Manager / Backend |
| Zeynep Barın | 26040196 | UI Designer / Frontend / Documentation Lead |
| Artyom Lim | 24013565 | Database Support / DevOps / Frontend |

### Benediktas Andriekus: AI, sensor, detection and API core

| Area | Files |
|------|-------|
| Repository and workspace | `package.json`, `package-lock.json`, `.gitignore`, `shared/package.json`, `shared/tsconfig.json`, `shared/src/index.ts` |
| API scaffold and core | `api/package.json`, `api/tsconfig.json`, `api/vitest.config.ts`, `api/src/index.ts`, `api/src/app.ts`, `api/src/config.ts`, `api/src/types.d.ts`, `api/src/lib/http.ts`, `api/src/lib/ml.ts`, `api/src/middleware/error.ts` |
| Real-time layer | `api/src/realtime/socket.ts`, `api/src/realtime/events.ts` |
| Sensor firmware | `firmware/fitcheck_sensor/fitcheck_sensor.ino`, `firmware/README.md` |
| Slouch detection and presence | `shared/src/detection.ts`, `shared/test/detection.test.ts`, `client/src/lib/serial.ts`, `client/src/context/TrackerContext.tsx` |
| ML microservice | `ml/requirements.txt`, `ml/app/__init__.py`, `ml/app/config.py`, `ml/app/schemas.py`, `ml/app/main.py`, `ml/app/worker.py`, `ml/app/events.py` |
| Wellness assistant (AI) | `ml/app/llm.py`, `ml/app/tips.py`, `api/src/modules/chat/service.ts`, `ml/tests/test_tips.py` |
| Camera presence fallback | `ml/app/presence.py`, `client/src/lib/camera.ts`, `api/src/modules/presence/routes.ts` |
| Weekly reports and analytics | `api/src/modules/reports/`, `api/src/modules/analytics/` |
| Data retention | `ml/app/retention.py` |
| One-command start (local and Wi-Fi) | `scripts/start.sh`, `client/vite.config.ts` (host and HTTPS options) |
| Tests | `ml/tests/__init__.py`, `ml/tests/test_api.py`, `ml/tests/test_presence.py` |
| Documentation | `docs/architecture.md`, `docs/api.md` |

### Diana Perminaite: project management and backend

| Area | Files |
|------|-------|
| Authentication | `api/src/modules/auth/routes.ts`, `api/src/middleware/auth.ts` |
| Sessions | `api/src/modules/sessions/routes.ts`, `api/src/scheduler.ts` |
| Mood check-ins | `api/src/modules/moods/routes.ts` |
| Slouch alert and sensor event backend | `api/src/modules/sensor/routes.ts` |
| Gamification | `api/src/modules/gamification/` |
| Anonymised team analytics | `api/src/modules/teams/routes.ts`, `api/src/modules/teams/insights.ts` |
| Time-zone handling | `api/src/lib/dates.ts` |
| Shared data contracts | `shared/src/types.ts`, `shared/src/constants.ts` |
| Notifications | `client/src/lib/notify.ts` |
| Test coordination | `api/test/logic.test.ts`, `api/test/http.test.ts`, `docs/test-plan.md` |
| Project documents | Proposal, SRS, sprint plans and progress reports |

### Zeynep Barın: UI design and frontend

| Area | Files |
|------|-------|
| Frontend setup | `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/public/favicon.svg`, `client/src/main.tsx`, `client/src/App.tsx` |
| Layout and visual design | `client/src/components/Layout.tsx`, `client/src/styles/global.css` |
| Login and sign-up | `client/src/pages/AuthPage.tsx` |
| Mood check-in UI | `client/src/pages/MoodPage.tsx`, `client/src/components/MoodPicker.tsx` |
| Assistant chat interface | `client/src/pages/ChatPage.tsx` |
| Dashboard and charts | `client/src/pages/DashboardPage.tsx`, `client/src/components/StatCard.tsx`, `client/src/lib/chartTheme.ts` |
| Reports and rewards | `client/src/pages/ReportsPage.tsx`, `client/src/pages/RewardsPage.tsx`, `client/src/components/QuickLog.tsx` |
| Work session and sensor alert UI | `client/src/pages/SessionPage.tsx`, `client/src/components/Alerts.tsx`, `client/src/components/DistanceGauge.tsx`, `client/src/components/CameraPreview.tsx` |
| Feedback components | `client/src/context/ToastContext.tsx`, `client/src/components/Spinner.tsx`, `client/src/lib/format.ts` |
| Tests and documentation | `client/test/format.test.ts`, `README.md` |

### Artyom Lim: database, DevOps and frontend integration

| Area | Files |
|------|-------|
| Database schema and migrations | `api/prisma/schema.prisma`, `api/prisma/migrations/`, `api/src/db.ts` |
| Assistant service endpoint | `api/src/modules/chat/routes.ts` |
| Settings and account | `api/src/modules/settings/routes.ts`, `api/src/modules/account/routes.ts`, `api/src/lib/users.ts`, `client/src/pages/SettingsPage.tsx` |
| Team page | `client/src/pages/TeamPage.tsx` |
| Frontend API integration | `client/src/lib/api.ts`, `client/src/lib/socket.ts`, `client/src/context/AuthContext.tsx`, `client/src/context/RealtimeContext.tsx` |
| Security (encryption at rest) | `api/src/lib/crypto.ts`, `api/test/crypto.test.ts` |
| CI pipeline | `.github/workflows/ci.yml` |
| Containers, Nginx and TLS | `docker-compose.yml`, `.dockerignore`, `api/Dockerfile`, `ml/Dockerfile`, `deploy/Dockerfile.web`, `deploy/nginx.conf`, `deploy/make-selfsigned-cert.sh`, `.env.example` |
| Backups | `deploy/backup.sh`, `deploy/restore.sh`, `backup` service in `docker-compose.yml` |
| Load testing | `scripts/loadtest.mjs` |
| Documentation | `docs/deployment.md` |

Deployment: FitCheck is hosted from an Arch Linux machine for every device on the same Wi-Fi with `npm run start:lan` (HTTPS, only the website exposed). The Docker setup (containers, Nginx with TLS, and the automatic backup service) is written but has not been run yet, and the CI pipeline runs once the code is pushed to GitHub.

### Further documentation

- [docs/architecture.md](docs/architecture.md): system design in detail
- [docs/api.md](docs/api.md): every API endpoint
- [docs/test-plan.md](docs/test-plan.md): automated and manual tests
- [docs/deployment.md](docs/deployment.md): hosting on a server
- [firmware/README.md](firmware/README.md): sensor wiring and protocol
