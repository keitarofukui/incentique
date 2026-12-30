// 実行: npx esbuild src/backend/index.ts src/backend/push/challengePush.ts src/shared/challengeSimulation.ts --bundle --format=esm --platform=node --outdir=$OUT && OUT=$OUT node --test tests/challenge-launch.test.mjs
// LP に載せる合計を実際の POST /api/action-logs で確かめる。スロットの期限と、通知も確かめる。
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const load = (path) => import(pathToFileURL(`${process.env.OUT}/${path}`));
const { default: worker } = await load('backend/index.js');
const { runChallengePush, buildChallengePush } = await load('backend/push/challengePush.js');
const { PLANS, TOTALS } = await load('shared/challengeSimulation.js');

let roll = 0; let rollBase = 0.95;
mock.method(Math, 'random', () => rollBase + (roll++ % 1000) * 0.00004);
mock.timers.enable({ apis: ['Date'] });

function setup() {
  const raw = new DatabaseSync(':memory:');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  raw.exec(read('schema.sql'));
  raw.exec(read('migrations/0008_push_notifications.sql'));
  const has = raw.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  for (const col of ['comeback_started_date TEXT', 'comeback_last_date TEXT', 'comeback_days INTEGER DEFAULT 0', 'penalty_base_date TEXT', 'inactivity_penalty_stage INTEGER DEFAULT 0', 'last_500pt_bonus_date TEXT', 'last_1000pt_bonus_date TEXT', 'last_all_category_date TEXT']) {
    if (!has.includes(col.split(' ')[0])) raw.exec(`ALTER TABLE users ADD COLUMN ${col}`);
  }
  raw.exec("DELETE FROM action_logs; DELETE FROM users; INSERT INTO users (id, name, grade_level, current_points) VALUES ('u', 'u', 'other', 0); DELETE FROM point_rules;");
  const cols = raw.prepare('PRAGMA table_info(point_rules)').all();
  for (const [category, points] of [['bonus_300pt', 50], ['bonus_500pt', 300], ['bonus_1000pt', 500], ['bonus_all_category', 100], ['streak_daily_multiplier', 10], ['streak_mid_threshold', 100], ['streak_mid_multiplier', 30], ['streak_god_threshold', 300], ['streak_god_multiplier', 100]]) {
    const known = { id: category, category, points, description: '' };
    const use = cols.filter((c) => c.name in known || (c.notnull && c.dflt_value === null));
    raw.prepare(`INSERT INTO point_rules (${use.map((c) => c.name)}) VALUES (${use.map(() => '?')})`).run(...use.map((c) => known[c.name] ?? category));
  }
  const now = (sql) => sql.replaceAll("'now'", `'${new Date().toISOString().slice(0, 19).replace('T', ' ')}'`);
  const stmt = (sql, args = []) => {
    const run = () => ({ meta: { changes: Number(raw.prepare(now(sql)).run(...args).changes) } });
    return { bind: (...a) => stmt(sql, a), all: async () => ({ results: raw.prepare(now(sql)).all(...args) }), first: async () => raw.prepare(now(sql)).get(...args) ?? null, run: async () => run(), runSync: run };
  };
  const DB = { prepare: (sql) => stmt(sql), batch: async (list) => list.map((s) => s.runSync()) };
  let second = 0;
  const post = async (time, category, titleOrMenu, earnedPoints) => {
    mock.timers.setTime(time + second++ * 1000);
    try {
      const res = await worker.fetch(new Request('http://x/api/action-logs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: 'u', category, titleOrMenu, earnedPoints }) }), { DB });
      const text = await res.text();
      assert.equal(res.status, 200, text);
      return JSON.parse(text);
    } catch (e) {
      console.error('[challenge-launch] 記録に失敗', category, titleOrMenu, e);
      throw e;
    }
  };
  return { raw, DB, post, points: () => raw.prepare('SELECT current_points p FROM users').get().p };
}
const noon = (day) => Date.UTC(2027, 0, day, 3);
const FOUR = [['🧘骨盤強制ヨガ', 50], ['🔥 HIIT 全身トレーニング', 100], ['💪4分間の残酷なほどきつい腹筋', 50], ['💪 腕立て・自重トレーニング', 100]];

test('毎日4種を31日続けると、LP の合計と一致する', async () => {
  const e = setup();
  for (let d = 1; d <= 31; d++) for (const [t, p] of FOUR) await e.post(noon(d), 'training', t, p);
  assert.equal(TOTALS.complete, 31050);
  assert.equal(e.points(), TOTALS.complete);
});

test('さらに毎日200ptと全6カテゴリをやると、LP の最大と一致する', async () => {
  const e = setup();
  for (let d = 1; d <= 31; d++) {
    for (const [t, p] of FOUR) await e.post(noon(d), 'training', t, p);
    // クイズと大喜利は専用の API なので、記録だけを先に置く
    for (const c of ['quiz', 'ogiri']) e.raw.prepare("INSERT INTO action_logs (id, user_id, category, title_or_menu, earned_points, base_points, status, created_at) VALUES (?, 'u', ?, 'x', 0, 0, 'approved', ?)").run(`${c}${d}`, c, new Date(noon(d)).toISOString().slice(0, 19).replace('T', ' '));
    await e.post(noon(d), 'eat_rice', 'ごはん', 20);
    await e.post(noon(d), 'input_manga', '漫画', 30);
    await e.post(noon(d), 'housework', '洗濯物を干す', 150);
  }
  assert.equal(TOTALS.max, 49650);
  assert.equal(e.points(), TOTALS.max);
  assert.equal(PLANS.basic[0].points, 8050);
});

test('スロット2倍は 1/31 の1日（翌朝4時）まで', async () => {
  const e = setup(); rollBase = 0.5; // 2倍期間なら2倍、通常なら等倍になる目
  const at = async (time) => (await e.post(time, 'training', ...FOUR[1])).multiplier;
  assert.equal(await at(Date.UTC(2027, 0, 12, 3)), 2);
  assert.equal(await at(Date.UTC(2027, 0, 31, 18, 58)), 2); // 2/1 3:58
  assert.equal(await at(Date.UTC(2027, 0, 31, 19, 1)), 1); // 2/1 4:01
  rollBase = 0.95;
});

/** done: { 日: 種目 } の記録から progress を作る */
async function pushText(records, day, slot, month = 0) {
  const e = setup();
  for (const [d, items] of Object.entries(records)) for (const i of items) {
    e.raw.prepare("INSERT INTO action_logs (id, user_id, category, title_or_menu, earned_points, base_points, status, created_at) VALUES (?, 'u', 'training', ?, 50, 50, 'approved', ?)").run(`${d}_${i}`, FOUR[i][0], new Date(noon(Number(d))).toISOString().slice(0, 19).replace('T', ' '));
  }
  mock.timers.setTime(Date.UTC(2027, month, day, 3));
  const res = await worker.fetch(new Request('http://x/api/challenge/u'), { DB: e.DB });
  const p = buildChallengePush((await res.json()).progress, slot);
  return p && `${p.title}|${p.body}|${p.url}`;
}
const ALL = [0, 1, 2, 3];

test('朝は連続日数つきの応援、夜は残り種目、済んでいれば送らない', async () => {
  const two = { 1: ALL, 2: ALL };
  assert.equal(await pushText(two, 3, 'morning'), '☀️ 2日連続達成中！今日も頑張ろう|今日は「骨盤ヨガ」。あと5日で+1,000pt！|/?tab=challenge');
  assert.equal(await pushText({ ...two, 3: [0], 4: [0, 1] }, 4, 'evening'), '🔥 3日連続を守ろう！|あと「腹筋・腕立て」で今日も達成。あさ4時までOK！|/?tab=challenge');
  assert.equal(await pushText({ ...two, 3: [0], 4: ALL }, 4, 'evening'), null);
  assert.equal(await pushText({ 0: ALL }, 1, 'evening'), null); // 12/31 に前借り済み
  assert.match(await pushText({ 0: [0, 1] }, 1, 'evening'), /あと「腹筋・腕立て」で今日も達成/);
  assert.match(await pushText({}, 1, 'evening'), /^💪 今日の分、まだ間に合う！\|あと「骨盤ヨガ・HIIT・腹筋・腕立て」/);
});

test('やらずに翌日になったら、取り返しを案内する', async () => {
  const missed = { 4: ALL, 5: ALL, 6: [0, 1] };
  assert.match(await pushText({ 1: ALL, 2: ALL, 3: [0], ...missed }, 7, 'morning'), /^🔁 きのうの分、今日なら取り返せる！\|今日の分とは別に「腹筋・腕立て」をやれば、きのうも達成。5日連続がつながる！/);
  assert.match(await pushText({ 1: ALL, 2: ALL, 3: [0], ...missed }, 7, 'evening'), /^🔥 5日連続を守ろう！.*きのうの分「腹筋・腕立て」も今日まで。/);
  assert.match(await pushText({ 1: ALL, 2: ALL, 3: [0], ...missed, 7: ALL }, 7, 'evening'), /^⏰ きのうの分は、あさ4時まで！/);
  assert.match(await pushText({ 30: ALL }, 1, 'morning', 1), /\|「骨盤ヨガ」をやれば、きのうも達成。1日連続がつながる！/); // 2/1 に 1/31 の分
  assert.equal(await pushText({ 31: [0] }, 1, 'morning', 1), null);
});

async function pushEnv(e) {
  const b64 = (buf) => Buffer.from(buf).toString('base64url');
  const pair = (name) => crypto.subtle.generateKey({ name, namedCurve: 'P-256' }, true, name === 'ECDSA' ? ['sign'] : ['deriveBits']);
  const vapid = await pair('ECDSA'); const client = await pair('ECDH');
  e.raw.prepare("INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES ('s', 'u', 'https://push.example/1', ?, ?)").run(b64(await crypto.subtle.exportKey('raw', client.publicKey)), b64(crypto.getRandomValues(new Uint8Array(16))));
  return { DB: e.DB, VAPID_PUBLIC_KEY: b64(await crypto.subtle.exportKey('raw', vapid.publicKey)), VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', vapid.privateKey)).d };
}

test('同じ枠では1台に1日1回、失敗したら送り直す。期間外は送らない', async () => {
  const e = setup(); const env = await pushEnv(e);
  const statuses = [500]; let calls = 0;
  const f = mock.method(globalThis, 'fetch', async () => new Response(null, { status: statuses[calls++] ?? 201 }));
  const run = async (date, slot) => { const before = calls; await runChallengePush(env, date, slot); return calls - before; };
  assert.equal(await run('2026-12-30', 'evening'), 0);
  assert.equal(await run('2026-12-31', 'morning'), 0);
  assert.equal(await run('2026-12-31', 'evening'), 1); // 500 で失敗
  assert.equal(await run('2026-12-31', 'evening'), 1);
  assert.equal(await run('2026-12-31', 'evening'), 0);
  assert.equal(await run('2027-01-01', 'morning'), 1);
  assert.equal(await run('2027-01-01', 'evening'), 1);
  assert.equal(await run('2027-02-01', 'morning'), 1); // 1/31 の分の取り返し
  assert.equal(await run('2027-02-02', 'morning'), 0);
  const ttl = f.mock.calls.map((c) => Number(new Headers(c.arguments[1].headers).get('ttl')));
  assert.deepEqual(ttl, [28800, 28800, 43200, 28800, 43200]);
  f.mock.restore();
});

test('夜の定期実行：連続記録の警告はチャレンジの通知に含め、届かなかったときだけ別に送る', async () => {
  const e = setup(); const env = await pushEnv(e);
  await e.post(noon(4), 'training', ...FOUR[0]);
  let failNext = false;
  const f = mock.method(globalThis, 'fetch', async () => { const status = failNext ? 500 : 201; failNext = false; return new Response(null, { status }); });
  const cron = async (expression, time) => {
    mock.timers.setTime(time); const tasks = [];
    await worker.scheduled({ cron: expression, scheduledTime: time }, env, { waitUntil: (p) => tasks.push(p) });
    await Promise.all(tasks);
    return e.raw.prepare('SELECT alert_type t FROM push_notification_logs ORDER BY rowid').all().map((r) => r.t);
  };
  assert.deepEqual(await cron('0 2,22 * * *', Date.UTC(2027, 0, 4, 22)), ['challenge_morning']);
  const stringify = mock.method(JSON, 'stringify');
  assert.deepEqual(await cron('0 11 * * *', Date.UTC(2027, 0, 5, 11)), ['challenge_morning', 'challenge_evening']);
  const sent = stringify.mock.calls.map((c) => c.arguments[0]).find((v) => v?.tag === 'quest-challenge');
  stringify.mock.restore();
  assert.match(sent.body, /どれか1つやれば、毎日の記録の1日連続も守れる！$/);
  e.raw.exec('DELETE FROM push_notification_logs'); failNext = true;
  assert.deepEqual(await cron('0 11 * * *', Date.UTC(2027, 0, 5, 11)), ['self_streak']);
  // 失効の予告は止めない
  e.raw.exec("DELETE FROM push_notification_logs; UPDATE users SET current_points = 900, last_action_date = '2027-01-02', penalty_base_date = '2027-01-02', inactivity_penalty_stage = 0");
  assert.deepEqual(await cron('0 11 * * *', Date.UTC(2027, 0, 5, 11)), ['challenge_evening', 'self_decay']);
  // 12/31 の11時は前倒しの案内だけを送り、同じ日の20時の案内を止めない
  e.raw.exec('DELETE FROM push_notification_logs');
  const noonPush = mock.method(JSON, 'stringify');
  assert.deepEqual(await cron('0 2,22 * * *', Date.UTC(2026, 11, 31, 2)), ['challenge_noon']);
  const beforeNoon = f.mock.callCount();
  await cron('0 2,22 * * *', Date.UTC(2027, 0, 5, 2)); // ほかの日の11時は送らない
  assert.equal(f.mock.callCount(), beforeNoon);
  const guide = noonPush.mock.calls.map((c) => c.arguments[0]).find((v) => v?.tag === 'quest-challenge');
  noonPush.mock.restore();
  assert.match(guide.title, /約5万pt/);
  assert.ok(Math.round(TOTALS.max / 10_000) === 5);
  assert.match(guide.body, /前倒し.*翌日に挽回/);
  assert.equal(guide.url, '/challenge/');
  assert.deepEqual(await cron('0 11 * * *', Date.UTC(2026, 11, 31, 11)).then((t) => t.slice(0, 2)), ['challenge_noon', 'challenge_evening']);
  // 開始案内は LP を開き、連続記録の警告は別に送る
  e.raw.exec("DELETE FROM push_notification_logs; UPDATE users SET last_action_date = '2026-12-30', current_streak_days = 3, penalty_base_date = '2026-12-30'");
  const launch = mock.method(JSON, 'stringify');
  assert.deepEqual(await cron('0 11 * * *', Date.UTC(2026, 11, 31, 11)), ['challenge_evening', 'self_streak']);
  assert.equal(launch.mock.calls.map((c) => c.arguments[0]).find((v) => v?.tag === 'quest-challenge').url, '/challenge/');
  launch.mock.restore();
  f.mock.restore();
});
