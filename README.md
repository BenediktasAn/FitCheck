# FitCheck

**Sedentary Wellness and Posture Companion**
Software Engineering Project, Department of Computer Science and Engineering, Sejong University

FitCheck is a web application for desk workers and heavy computer users. A small USB distance sensor on the monitor detects when you lean too close to the screen, the app tracks how long you really sit and reminds you to take breaks, and you can log your mood, water and standing breaks. Points, streaks and badges reward healthy habits, and a dashboard and weekly reports show your trends over time.

---

## Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Project structure](#project-structure)
4. [Getting started](#getting-started)
5. [Using the sensor](#using-the-sensor)
6. [Running the tests](#running-the-tests)
7. [Hosting with Docker](#hosting-with-docker)
8. [Requirements coverage](#requirements-coverage)
9. [Team and contributions](#team-and-contributions)

---

## Features

| Feature | Description |
|---------|-------------|
| Slouch detection | An Arduino with an HC-SR04 ultrasonic sensor measures your distance from the screen. If you stay closer than your threshold (45 cm by default) for a few seconds, you get an alert within 10 seconds. |
| Work sessions | Sessions start automatically when you sit down (or manually) and track active and idle time. |
| Break reminders | After 50 minutes of continuous sitting (configurable) you get a popup and a browser notification. Stepping away long enough counts as a break automatically. |
| Camera fallback | If a chair confuses the sensor, the webcam can detect whether you are at the desk. It is opt-in, and frames are never stored. |
| Mood check-ins | Rate your mood from 1 to 5 with an optional note, which is stored encrypted. |
| Healthy habits | Log water, standing and breaks to earn points, streaks and badges. |
| Dashboard | 7 and 30 day charts of desk time, slouching, mood, screen distance and habits. |
| Weekly reports | Generated every Monday with highlights and a comparison with the previous week. They can also be sent by email. |
| Privacy | JWT login, encrypted mood notes, data export, account deletion and automatic deletion of logs after 90 days. |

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
                                           • camera presence (OpenCV)
                                           • 90-day data deletion
```

| Layer | Technology | Responsibility |
|-------|------------|----------------|
| Client | React, TypeScript, Vite, Recharts | User interface, sensor reading, slouch and session logic, charts |
| API | Node.js, Express 5, Prisma, zod, JWT | Authentication, validation, storage, dashboards, reports, gamification, WebSocket |
| ML service | Python, FastAPI, Celery, OpenCV | Camera presence detection and scheduled data deletion, run in the background so the API never waits |
| Data | PostgreSQL, Redis | Permanent storage; task queue and event channel |
| Hardware | Arduino Uno, HC-SR04 | Measures distance and prints it over USB |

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

### Camera fallback

When camera use is allowed in Settings and no sensor is connected, the browser captures a small image every 5 seconds and sends it to the API. The API forwards it to the ML service, and a Celery worker checks for a face with OpenCV. The result (present or away) is sent back to the browser over the WebSocket. Images exist only in memory and are discarded immediately; only the true/false result is stored.

### Data and privacy

- Passwords are hashed with bcrypt, and logins use JWT tokens.
- Mood notes are encrypted with AES-256-GCM before they are stored.
- Every request is validated, and users can only reach their own data.
- A nightly job deletes logs older than 90 days.
- Users can download all their data or delete their account in Settings.

---

## Project structure

```
FitCheck/
├── client/          React + TypeScript web app
│   └── src/
│       ├── pages/       Dashboard, Session, Mood, Rewards, Reports, Settings, Login
│       ├── components/  Layout, alerts, charts helpers, gauge, camera preview
│       ├── context/     Auth, realtime, toasts, session tracker
│       └── lib/         API client, Web Serial, camera, notifications
├── api/             Node.js + TypeScript REST/WebSocket API
│   ├── prisma/          Database schema and migrations
│   └── src/modules/     auth, settings, sessions, moods, sensor, presence,
│                        gamification, analytics, reports, account
├── ml/              Python FastAPI service and Celery worker
├── shared/          Types and detection logic shared by client and API
├── firmware/        Arduino sketch for the HC-SR04
├── deploy/          Nginx config, web Dockerfile, certificate script
├── docs/            Architecture, API reference, test plan, deployment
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

These seven values are all that is required. Everything else has a working default and only needs to be added to `.env` to change it:

| Variable | Default | Purpose |
|----------|---------|---------|
| `API_PORT` | `4000` | API port |
| `REDIS_URL` | `redis://127.0.0.1:6379/0` | Redis address |
| `ML_SERVICE_URL` | `http://127.0.0.1:8000` | ML service address |
| `JWT_EXPIRES_IN` | `7d` | How long a login lasts |
| `RETENTION_DAYS` | `90` | Days before logs are deleted |
| `APP_URL` | `http://localhost:5173` | Link used in report emails |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | empty | Set these to email weekly reports |
| `SERVER_NAME` | `localhost` | Host name for Docker hosting and the HTTPS certificate |

### 3. Start PostgreSQL and Redis

Run these once to create the containers (use the same password as in `.env`):

```bash
docker run -d --name fitcheck-postgres -p 127.0.0.1:5432:5432 \
  -e POSTGRES_USER=fitcheck -e POSTGRES_PASSWORD=<your password> -e POSTGRES_DB=fitcheck \
  -v fitcheck-pgdata:/var/lib/postgresql/data postgres:16-alpine
docker run -d --name fitcheck-redis -p 127.0.0.1:6379:6379 redis:7-alpine
npm run build -w shared
npm run db:migrate
```

After a reboot, you only need:

```bash
docker start fitcheck-postgres fitcheck-redis
```

If port 5432 is already in use, a system PostgreSQL is running. Stop it with `sudo systemctl disable --now postgresql`.

### 4. Start the app

Open four terminals in the project folder and run one command in each:

```bash
npm run dev:api       # API on http://127.0.0.1:4000
npm run dev:ml        # ML service on http://127.0.0.1:8000
npm run dev:worker    # Celery worker and scheduler
npm run dev:client    # Website on http://localhost:5173
```

Open **http://localhost:5173** and create an account. All services listen on this computer only.

### 5. Stop

Press `Ctrl + C` in each terminal, then:

```bash
docker stop fitcheck-postgres fitcheck-redis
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
| `api/test` | 25 | Streaks, badges, daily statistics, report highlights, time zones, validation, authentication, encryption |
| `client/test` | 3 | Time formatting |
| `ml/tests` | 6 | Face detection, image validation, internal authentication |

The manual and hardware tests (sensor bench test, disconnect test, camera consent, cross-browser) are described in [docs/test-plan.md](docs/test-plan.md).

---

## Hosting with Docker

The whole system can run as containers behind Nginx with HTTPS:

```bash
./deploy/make-selfsigned-cert.sh localhost
docker compose up -d --build
```

Then open **https://localhost**. By default the site is only reachable from the same computer. See [docs/deployment.md](docs/deployment.md) for hosting on a server, real certificates and backups.

---

## Requirements coverage

| Requirement | Status | Implementation |
|-------------|--------|----------------|
| FR1 Mood check-in | Done | `client/src/pages/MoodPage.tsx`, `api/src/modules/moods` |
| FR2 Session tracking | Done | `shared/src/detection.ts` (`tickClock`), `client/src/context/TrackerContext.tsx`, `api/src/modules/sessions` |
| FR3 Break reminders | Done | `client/src/context/TrackerContext.tsx`, `client/src/components/Alerts.tsx`, `client/src/lib/notify.ts` |
| FR4 Slouch detection | Done | `shared/src/detection.ts` (`PostureDetector`), `client/src/lib/serial.ts`, `firmware/` |
| FR5 Contextual chatbot | Removed from scope | |
| FR6 Hydration, breaks, standing, gamification | Done | `api/src/modules/gamification`, `client/src/pages/RewardsPage.tsx` |
| FR7 Weekly report | Done | `api/src/modules/reports`, `client/src/pages/ReportsPage.tsx` |
| FR8 Secure login (JWT) | Done | `api/src/modules/auth`, `client/src/pages/AuthPage.tsx` |
| FR9 Dashboard | Done | `api/src/modules/analytics`, `client/src/pages/DashboardPage.tsx` |
| NFR1 Alert within 10 s | Done | Detection runs in the browser; alert delay capped at 8 s |
| NFR2 Encryption | Done | `api/src/lib/crypto.ts` (AES-256-GCM), TLS in `deploy/nginx.conf` |
| NFR3/NFR4 Camera privacy and consent | Done | Opt-in setting, in-memory processing in `ml/app/presence.py` |
| NFR5 90-day retention | Done | `ml/app/retention.py`, scheduled in `ml/app/worker.py` |
| NFR6 Sensor disconnect | Done | Watchdog and unplug handling in `client/src/lib/serial.ts` |
| NFR7 No alert overload | Done | Alert cooldown, snooze, one reminder per period |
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

### Benediktas Andriekus: AI, sensor and server

| Area | Files |
|------|-------|
| Repository and workspace setup | `package.json`, `.gitignore`, `shared/package.json`, `shared/tsconfig.json` |
| API scaffold and core structure | `api/src/index.ts`, `api/src/app.ts`, `api/src/config.ts`, `api/src/middleware/`, `api/src/lib/http.ts`, `api/src/lib/dates.ts`, `api/src/lib/ml.ts` |
| Real-time layer | `api/src/realtime/socket.ts`, `api/src/realtime/events.ts` |
| Sensor firmware | `firmware/fitcheck_sensor/fitcheck_sensor.ino`, `firmware/README.md` |
| Slouch detection and presence logic | `shared/src/detection.ts` (`PostureDetector`, `parseSerialLine`), `client/src/lib/serial.ts`, sensor handling in `client/src/context/TrackerContext.tsx` |
| ML microservice | `ml/app/main.py`, `ml/app/worker.py`, `ml/app/config.py`, `ml/app/events.py`, `ml/app/schemas.py` |
| Camera presence fallback | `ml/app/presence.py`, `client/src/lib/camera.ts`, `api/src/modules/presence/` |
| Weekly report and analytics logic | `api/src/modules/reports/`, `api/src/modules/analytics/aggregate.ts`, `api/src/modules/analytics/service.ts` |
| Data retention (90 days) | `ml/app/retention.py` |
| Tests | `shared/test/detection.test.ts`, `ml/tests/` |
| Technical documentation | `docs/architecture.md`, `docs/api.md` |

### Diana Perminaite: project management and backend

| Area | Files |
|------|-------|
| Authentication | `api/src/modules/auth/routes.ts` |
| Session tracking backend | `api/src/modules/sessions/routes.ts`, `api/src/scheduler.ts` |
| Mood check-in backend | `api/src/modules/moods/routes.ts` |
| Slouch alert and sensor event backend | `api/src/modules/sensor/routes.ts` |
| Session clock and break logic | `tickClock` in `shared/src/detection.ts`, break reminder handling in `client/src/context/TrackerContext.tsx` |
| Gamification (points, streaks, badges) | `api/src/modules/gamification/`, `shared/src/constants.ts` |
| Notifications | `client/src/lib/notify.ts` |
| Shared data contracts | `shared/src/types.ts` |
| Test coordination | `api/test/logic.test.ts`, `api/test/http.test.ts`, `docs/test-plan.md` |
| Project documentation | Proposal, SRS, sprint plans and progress reports |

### Zeynep Barın: UI design and frontend

| Area | Files |
|------|-------|
| Frontend project setup | `client/package.json`, `client/vite.config.ts`, `client/tsconfig.json`, `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx` |
| Layout and visual design | `client/src/components/Layout.tsx`, `client/src/styles/global.css`, `client/public/favicon.svg` |
| Login and sign-up screens | `client/src/pages/AuthPage.tsx` |
| Mood check-in UI | `client/src/pages/MoodPage.tsx`, `client/src/components/MoodPicker.tsx` |
| Dashboard and data visualisation | `client/src/pages/DashboardPage.tsx`, `client/src/components/StatCard.tsx`, `client/src/lib/chartTheme.ts` |
| Reports and rewards screens | `client/src/pages/ReportsPage.tsx`, `client/src/pages/RewardsPage.tsx`, `client/src/components/QuickLog.tsx` |
| Work session and sensor alert UI | `client/src/pages/SessionPage.tsx`, `client/src/components/Alerts.tsx`, `client/src/components/DistanceGauge.tsx`, `client/src/components/CameraPreview.tsx` |
| Feedback components | `client/src/context/ToastContext.tsx`, `client/src/components/Spinner.tsx`, `client/src/lib/format.ts` |
| Tests | `client/test/format.test.ts` |
| Documentation | `README.md`, presentation slides and demo script |

### Artyom Lim: database, DevOps and frontend integration

| Area | Files |
|------|-------|
| Database schema and migrations | `api/prisma/schema.prisma`, `api/prisma/migrations/`, `api/src/db.ts` |
| Settings and account management | `api/src/modules/settings/routes.ts`, `api/src/modules/account/routes.ts`, `api/src/lib/users.ts`, `client/src/pages/SettingsPage.tsx` |
| Frontend API integration | `client/src/lib/api.ts`, `client/src/lib/socket.ts`, `client/src/context/AuthContext.tsx`, `client/src/context/RealtimeContext.tsx` |
| Security hardening (encryption at rest) | `api/src/lib/crypto.ts`, `api/test/crypto.test.ts` |
| Containerisation | `api/Dockerfile`, `ml/Dockerfile`, `deploy/Dockerfile.web`, `docker-compose.yml`, `.dockerignore` |
| Deployment, Nginx and TLS | `deploy/nginx.conf`, `deploy/make-selfsigned-cert.sh`, `.env.example` |
| Deployment documentation | `docs/deployment.md` |

### Further documentation

- [docs/architecture.md](docs/architecture.md): system design in detail
- [docs/api.md](docs/api.md): every API endpoint
- [docs/test-plan.md](docs/test-plan.md): automated and manual tests
- [docs/deployment.md](docs/deployment.md): hosting on a server
- [firmware/README.md](firmware/README.md): sensor wiring and protocol
