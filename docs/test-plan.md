# Test plan

## Automated tests

Run with `npm test`.

| Suite | Location | Covers |
|-------|----------|--------|
| Detection | `shared/test/detection.test.ts` | Serial parsing, median filter, slouch timing, presence grace period, session clock and break logic |
| API logic | `api/test/logic.test.ts` | Streaks, badge rules, daily aggregation, report highlights, timezone handling, team anonymisation |
| API HTTP | `api/test/http.test.ts` | Authentication guard, input validation, error handling, settings limits |
| Crypto | `api/test/crypto.test.ts` | AES-GCM round trip, random IVs, tamper detection |
| Client | `client/test/format.test.ts` | Duration formatting |
| ML | `ml/tests/` | Assistant tips, crisis handling, language model call and fallback, face detection on empty frames, image validation, internal auth |

## Sensor bench test (FR4)

Status: carried out with the HC-SR04 and the team firmware.

| Real distance | Measured | Difference |
|---------------|----------|------------|
| 30 cm | | |
| 50 cm | | |
| 70 cm | | |


| Step | Expected |
|------|----------|
| Place a flat board at 30, 50 and 70 cm | Readings within ±2 cm |
| Remove all objects | `D:-1` lines; the app shows "Nobody in front of the sensor" after 10 s |
| Sit closer than the threshold for the alert delay | Red banner and toast within 10 s (NFR1) |
| Sit back | Banner disappears; a `SLOUCH` event with its duration is stored |

## Sensor disconnect test (NFR6)

1. Start a session with the sensor connected.
2. Unplug the USB cable.
3. Within 5 s, the "Slouch detection paused" banner and a notification appear.
4. The session timer keeps running, and mood, assistant and logging still work.
5. Plug the sensor back in and press Reconnect. Detection resumes.

## Break reminder test (FR3)

1. Set "Break reminder after" to 15 minutes.
2. Stay in front of the sensor. After 15 minutes, a popup and a browser notification appear (if the tab is in the background).
3. "Remind me in 5 minutes" hides the popup and brings it back after 5 minutes.
4. Leave the desk for the break length. A break is logged automatically.

## Camera consent test (NFR3, NFR4)

1. With camera consent off, the API returns 403 for `/presence/frame`.
2. Turn consent on, then use the camera for presence. Presence updates every 5 s.
3. Check that `presence_events` holds only booleans and that no image data exists in the database or on disk.
4. Turn consent off. The camera stops immediately.

## Retention test (NFR5)

Insert rows with old timestamps, run `celery -A app.worker.celery_app call fitcheck.purge`, and check that rows older than 90 days are gone.

## Cross-browser test (NFR9)

- **Chrome and Edge (desktop):** every feature, including the sensor.
- **Firefox and Safari:** every feature except the sensor. The session page explains that the sensor needs Chrome or Edge.

## Assistant test (FR5)

1. Ask "my neck hurts". A neck-related reply appears.
2. Log a mood of 1 or 2. A supportive tip appears on the Assistant page.
3. Take a break from the reminder popup. A break idea appears.
4. Write a message mentioning self-harm. The fixed safety reply with crisis line information appears.
5. Without `LLM_API_KEY`, all of the above still work with built-in tips.

## Team insights test

1. Create a team and check that insights are hidden while it has fewer than 3 members.
2. Join with two more accounts using the invite code. Daily averages appear.
3. Check that daily mood is hidden on days with fewer than 3 mood check-ins.
4. When the last member leaves, the team is deleted.

## Load test

Run `npm run test:load` with the app running and the API started with `AUTH_RATE_LIMIT=1000`. Pass criteria: no failed requests and a 95th percentile under 500 ms.

| Date | Users | Duration | Requests | Throughput | Errors | Worst p95 | Result |
|------|-------|----------|----------|------------|--------|-----------|--------|
| 2026-11-30 | 20 | 30 s | 21,538 | 714 req/s | 0 | 73 ms | Pass |

Sign-up and account deletion took about 5 s each under this load, because password hashing is deliberately slow (bcrypt cost 12) and all 20 accounts were created at the same moment.

## Backup test

1. Run `npm run db:backup` and check that a file appears in `backups/`.
2. Run `npm run db:restore -- backups/<file>` and check that the data is intact.
