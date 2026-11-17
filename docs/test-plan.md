# Test plan

## Automated tests

Run with `npm test`.

| Suite | Location | Covers |
|-------|----------|--------|
| Detection | `shared/test/detection.test.ts` | Serial parsing, median filter, slouch timing, presence grace period, session clock and break logic |
| API logic | `api/test/logic.test.ts` | Streaks, badge rules, daily aggregation, report highlights, timezone handling |
| API HTTP | `api/test/http.test.ts` | Authentication guard, input validation, error handling, settings limits |
| Crypto | `api/test/crypto.test.ts` | AES-GCM round trip, random IVs, tamper detection |
| Client | `client/test/format.test.ts` | Duration formatting |
| ML | `ml/tests/` | Face detection on empty frames, image validation, internal auth |

## Sensor bench test (FR4)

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
4. The session timer keeps running, and mood and logging still work.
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
