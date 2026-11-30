# API reference

Base path: `/api`. All endpoints except `auth/register`, `auth/login` and `health` need `Authorization: Bearer <token>`. Errors look like `{ "error": "message", "details": [...] }`.

## Auth

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/auth/register` | `{ email, password, displayName }` | `{ token, user }` |
| POST | `/auth/login` | `{ email, password }` | `{ token, user }` |
| GET | `/auth/me` | | `user` |

## Settings and account

| Method | Path | Notes |
|--------|------|-------|
| GET / PUT | `/settings` | `workMinutes`, `breakMinutes`, `slouchThresholdCm`, `slouchDurationSec`, `presenceMaxCm`, `idleTimeoutSec`, `alertCooldownSec`, `cameraConsent`, `notificationsEnabled`, `weeklyEmail`, `tzOffsetMinutes` |
| PATCH | `/account` | `{ displayName }` |
| GET | `/account/export` | Full JSON export of the user's data |
| DELETE | `/account` | `{ password }` |

## Sessions

| Method | Path | Body |
|--------|------|------|
| GET | `/sessions/active` | |
| GET | `/sessions?days=7` | |
| POST | `/sessions/start` | `{ source: "SENSOR" \| "CAMERA" \| "MANUAL" }` |
| POST | `/sessions/:id/heartbeat` | `{ activeDelta, idleDelta, source? }` (seconds, up to 600 each) |
| POST | `/sessions/:id/stop` | `{ activeDelta?, idleDelta? }` |

## Mood, sensor and presence

| Method | Path | Body |
|--------|------|------|
| POST | `/moods` | `{ score: 1-5, note? }` |
| GET | `/moods?days=30`, `/moods/latest` | |
| POST | `/sensor/events` | `{ events: [{ kind, distanceCm?, durationSec?, occurredAt, sessionId? }] }` (up to 500) |
| GET | `/sensor/recent?minutes=60` | |
| POST | `/presence/frame` | `{ image: "data:image/jpeg;base64,...", sessionId? }`, returns 202. Requires camera consent. |

## Habits and gamification

| Method | Path | Body |
|--------|------|------|
| POST | `/activities` | `{ kind: "HYDRATION" \| "BREAK" \| "STANDING" }`, at most once per minute per kind |
| GET | `/activities` | |
| GET | `/gamification` | Points, streaks, badges, today's counts |

## Analytics and reports

| Method | Path | Notes |
|--------|------|-------|
| GET | `/dashboard?days=7` | Daily stats and totals in the user's timezone |
| GET | `/reports` | Last 13 weekly reports |
| POST | `/reports/generate` | `{ week: "current" \| "previous" }` |

## Assistant

| Method | Path | Notes |
|--------|------|-------|
| GET | `/chat/messages` | Last 50 messages, decrypted |
| DELETE | `/chat/messages` | Clears the history |

Messages are sent over the WebSocket (below), not over REST.

## Teams

| Method | Path | Body |
|--------|------|------|
| GET | `/teams/me` | |
| POST | `/teams` | `{ name }` |
| POST | `/teams/join` | `{ code }` (8 characters) |
| POST | `/teams/leave` | |
| GET | `/teams/me/insights` | Anonymous daily averages for the last 14 days, only when the team has at least 3 members |

## WebSocket: `/ws?token=<jwt>`

Client to server:

```json
{ "type": "chat", "text": "My neck hurts" }
{ "type": "tip", "reason": "break" | "slouch" | "mood" | "manual" }
{ "type": "ping" }
```

Server to client: `chat.pending`, `chat.reply` (`message`), `chat.error` (`error`), `presence` (`present`, `at`), `badge` (`badge`), `pong`.

## Internal ML service

`POST /chat` and `POST /presence` on the ML service need the `x-internal-token` header and return `202 { task_id }`. Results come back through the Redis channel `fitcheck:events`.
