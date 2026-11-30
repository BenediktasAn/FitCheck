const BASE = process.env.LOAD_BASE_URL ?? "http://127.0.0.1:4000/api";
const USERS = Number(process.env.LOAD_USERS ?? 20);
const DURATION_SEC = Number(process.env.LOAD_DURATION ?? 30);
const P95_LIMIT_MS = Number(process.env.LOAD_P95_LIMIT ?? 500);
const PASSWORD = "LoadTest123";

const stats = new Map();
let failures = 0;

function record(name, ms, ok) {
  const entry = stats.get(name) ?? { times: [], errors: 0 };
  entry.times.push(ms);
  if (!ok) entry.errors += 1;
  stats.set(name, entry);
  if (!ok) failures += 1;
}

async function call(name, method, path, token, body, okStatuses = [200, 201, 204]) {
  const started = performance.now();
  let status = 0;
  let data = null;
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    status = res.status;
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    status = 0;
  }
  record(name, performance.now() - started, okStatuses.includes(status));
  return { status, data };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function simulateUser(index, deadline) {
  const email = `load${Date.now()}x${index}@loadtest.local`;
  const reg = await call("register", "POST", "/auth/register", null, { email, password: PASSWORD, displayName: `Load ${index}` });
  const token = reg.data?.token;
  if (!token) return null;
  const session = await call("session start", "POST", "/sessions/start", token, { source: "SENSOR" });
  const sessionId = session.data?.id;
  let round = 0;
  while (Date.now() < deadline) {
    round += 1;
    const now = Date.now();
    const events = Array.from({ length: 5 }, (_, i) => ({
      kind: "READING",
      distanceCm: 45 + Math.random() * 30,
      occurredAt: new Date(now - i * 1000).toISOString(),
      sessionId
    }));
    if (round % 3 === 0) events.push({ kind: "SLOUCH", durationSec: 8, distanceCm: 38, occurredAt: new Date(now).toISOString(), sessionId });
    await call("sensor events", "POST", "/sensor/events", token, { events });
    if (sessionId) await call("heartbeat", "POST", `/sessions/${sessionId}/heartbeat`, token, { activeDelta: 30, idleDelta: 0, source: "SENSOR" });
    await call("dashboard", "GET", "/dashboard?days=7", token);
    await call("gamification", "GET", "/gamification", token);
    if (round % 4 === 0) await call("mood", "POST", "/moods", token, { score: 1 + (round % 5) });
    if (round % 5 === 0) await call("activity", "POST", "/activities", token, { kind: "HYDRATION" }, [201, 429]);
  }
  if (sessionId) await call("session stop", "POST", `/sessions/${sessionId}/stop`, token, {});
  return token;
}

async function main() {
  const health = await fetch(`${BASE}/health`).then((r) => r.json()).catch(() => null);
  if (health?.database !== "ok") {
    console.error(`API not reachable or database down at ${BASE}`);
    process.exit(1);
  }
  console.log(`Load test: ${USERS} simulated users for ${DURATION_SEC}s against ${BASE}`);
  const started = Date.now();
  const deadline = started + DURATION_SEC * 1000;
  const tokens = await Promise.all(Array.from({ length: USERS }, (_, i) => simulateUser(i, deadline)));
  const elapsed = (Date.now() - started) / 1000;

  await Promise.all(tokens.filter(Boolean).map((t) => call("cleanup", "DELETE", "/account", t, { password: PASSWORD })));

  let total = 0;
  let worstP95 = 0;
  const rows = [];
  for (const [name, entry] of stats) {
    const sorted = [...entry.times].sort((a, b) => a - b);
    total += sorted.length;
    const p95 = percentile(sorted, 95);
    if (!["register", "cleanup"].includes(name)) worstP95 = Math.max(worstP95, p95);
    rows.push({
      endpoint: name,
      requests: sorted.length,
      errors: entry.errors,
      "p50 ms": Math.round(percentile(sorted, 50)),
      "p95 ms": Math.round(p95),
      "p99 ms": Math.round(percentile(sorted, 99)),
      "max ms": Math.round(sorted.at(-1) ?? 0)
    });
  }
  console.table(rows);
  const registered = tokens.filter(Boolean).length;
  console.log(`Users registered: ${registered}/${USERS}`);
  console.log(`Total requests: ${total} in ${elapsed.toFixed(1)}s (${(total / elapsed).toFixed(1)} req/s)`);
  console.log(`Failed requests: ${failures}`);
  console.log(`Worst p95 (excluding register and cleanup): ${Math.round(worstP95)} ms, limit ${P95_LIMIT_MS} ms`);
  const passed = failures === 0 && registered === USERS && worstP95 <= P95_LIMIT_MS;
  console.log(passed ? "RESULT: PASS" : "RESULT: FAIL");
  process.exit(passed ? 0 : 1);
}

main();
