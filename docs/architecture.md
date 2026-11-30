# Architecture

FitCheck uses a layered client-server architecture with asynchronous background processing.

## Presentation layer: `client/`

A React + TypeScript single-page app built with Vite.

- **TrackerContext** owns the live work session. It reads the sensor, runs `PostureDetector` from `shared/`, keeps the active/idle clock with `tickClock`, shows slouch alerts and break reminders, sends a heartbeat every 30 s and posts batched sensor events every 15 s.
- **Web Serial** (`lib/serial.ts`) reads `D:<cm>` lines from the Arduino. A watchdog marks the sensor as lost if no data arrives for 5 s, and unplug events are handled too. Either way the user sees a "slouch detection paused" banner, and the session keeps running in camera or manual mode.
- **Camera fallback** (`lib/camera.ts`) runs only when the user has given consent. It captures a 320×240 JPEG every 5 s and posts it to the API. Nothing is drawn on screen or stored in the browser.
- **RealtimeSocket** keeps a WebSocket to the API for chat messages, assistant replies, badge unlocks and camera presence results. It reconnects automatically.

## Application layer: `api/`

Node.js + Express 5 + Prisma. Each feature is a module in `src/modules/`:

| Module | Responsibility |
|--------|----------------|
| auth | Registration, login, JWT issuance (bcrypt cost 12, rate limited) |
| settings | Per-user thresholds, consent and timezone |
| sessions | Start, heartbeat, stop; closes stale sessions automatically |
| moods | Mood check-ins; notes encrypted with AES-256-GCM |
| sensor | Batched sensor events (readings sampled every 30 s, slouch episodes, connect/disconnect) |
| presence | Forwards camera frames to the ML service after checking consent |
| gamification | Points, streaks and badges |
| analytics | Daily aggregation used by the dashboard, reports and team view |
| reports | Weekly report generation (cron every Monday) and optional email |
| chat | Builds the wellness context and sends assistant requests to the ML service |
| teams | Invite codes and anonymous team insights (minimum 3 members); empty teams are removed |
| account | Profile, data export, account deletion |

`src/realtime/` hosts the WebSocket server and a Redis subscriber that receives worker results, stores them and pushes them to the user.

## Asynchronous processing layer: `ml/`

FastAPI accepts internal requests, authenticated with `INTERNAL_SERVICE_TOKEN`, and enqueues Celery tasks on Redis:

- `fitcheck.chat`: produces an assistant reply. It calls the language model (Groq, OpenAI-compatible) with a system prompt containing the user's wellness context and the last 10 messages. Without a key, or if the model fails, it uses rule-based tips chosen from mood, session length, slouching and hydration. Messages mentioning self-harm always get a fixed safety reply.
- `fitcheck.presence`: decodes the frame in memory, runs OpenCV face detection and publishes only `present: true/false`.
- `fitcheck.purge`: runs daily at 03:00 UTC and deletes logs older than `RETENTION_DAYS` (90).

Results are published to the Redis channel `fitcheck:events`, so neither service blocks on the other.

## Data layer

PostgreSQL tables: `users`, `teams`, `work_sessions`, `mood_entries`, `sensor_events`, `presence_events`, `activity_logs`, `user_badges`, `chat_messages`, `weekly_reports`. Redis is the Celery broker, the result backend and the pub/sub channel.

## Slouch detection

1. The Arduino prints the median of three echoes every 200 ms.
2. The browser keeps a rolling median of the last five in-range readings to remove spikes.
3. The user counts as present while readings are within `presenceMaxCm`. They become absent after 10 s without an in-range reading.
4. Slouching starts when the filtered distance stays below `slouchThresholdCm` for `slouchDurationSec`, which is capped at 8 s so the alert always appears within the 10 s target in NFR1.
5. When slouching ends, one `SLOUCH` event with its duration and minimum distance is stored.

## Session clock

The clock ticks every second while a session is active:

- **Present:** the time counts as active and builds up toward the break reminder.
- **Away for up to `idleTimeoutSec`:** the time still counts as active, which covers short moments away from the desk.
- **Away for longer:** the time counts as idle.
- **Away for at least `breakMinutes`:** this is logged as a break automatically, and the break timer resets.
- **Away for 30 minutes:** the session ends.

## Security

- Passwords are hashed with bcrypt, and tokens are JWTs that expire after 7 days by default.
- Every request body is validated with zod, and each user can only reach their own data.
- Mood notes and chat messages are encrypted at the application level. TLS is terminated at the reverse proxy.
- Camera frames are never written to disk or the database.
