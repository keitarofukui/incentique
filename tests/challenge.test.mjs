// 実行: npx esbuild src/backend/challenge.ts --bundle --format=esm --outfile=$OUT && CHALLENGE_BUNDLE=$OUT node --test tests/challenge.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
const { syncChallenge } = await import(pathToFileURL(process.env.CHALLENGE_BUNDLE));

function setup() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, current_points INTEGER);
    CREATE TABLE action_logs (id TEXT PRIMARY KEY, user_id TEXT, category TEXT, title_or_menu TEXT, review_text TEXT,
      earned_points INTEGER, base_points INTEGER, status TEXT, created_at TEXT);
    INSERT INTO users VALUES ('u', 0), ('other', 0);`);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: raw.prepare(sql).all(...args) }),
    runSync: () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
  });
  const db = { prepare: stmt, batch: async (list) => {
    raw.exec('BEGIN');
    try { const r = list.map((s) => s.runSync()); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
  } };
  let n = 0;
  const log = (utc, title, user = 'u') => raw.prepare("INSERT INTO action_logs VALUES (?,?, 'training', ?, '', 50, 50, 'approved', ?)").run(`l${n++}`, user, title, utc);
  const points = () => raw.prepare("SELECT current_points p FROM users WHERE id='u'").get().p;
  return { db, log, points };
}
const FOUR = ['🧘骨盤強制ヨガ', '【🔥 2倍 FEVER！】🔥 HIIT 全身トレーニング', '💪4分間の残酷なほどきつい腹筋', '初級腕立て伏せ'];
const SUNDAYS = [3, 10, 17, 24, 31];
const at = (d, h = 3) => `2027-01-${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:00:00`;
const fill = (e, d) => (SUNDAYS.includes(d) ? FOUR.slice(0, 1) : FOUR).forEach((t) => e.log(at(d), t));

test('全日達成で合計10,000pt、節目ごとに1回だけ付与', async () => {
  const e = setup(); const seen = {};
  for (let d = 1; d <= 31; d++) {
    fill(e, d);
    const r = await syncChallenge(e.db, 'u', `2027-01-${d}`);
    if (r.newBonus) seen[d] = r.newBonus;
    assert.equal((await syncChallenge(e.db, 'u', 'x')).newBonus, 0);
  }
  assert.deepEqual(seen, { 7: 1000, 14: 2000, 21: 2000, 31: 5000 });
  assert.equal(e.points(), 10000);
});
test('1日休むと31日ボーナスだけ付かない', async () => {
  const e = setup();
  for (let d = 1; d <= 31; d++) if (d !== 5) fill(e, d);
  const r = await syncChallenge(e.db, 'u', 'x');
  assert.equal(r.completedDays, 30); assert.equal(e.points(), 5000);
});
test('平日は3種目では未達成、日曜はヨガのみで達成・ヨガ無しは未達成', async () => {
  const e = setup();
  FOUR.slice(0, 3).forEach((t) => e.log(at(1), t));
  e.log(at(3), FOUR[0]); FOUR.slice(1).forEach((t) => e.log(at(10), t));
  const { days } = await syncChallenge(e.db, 'u', 'x');
  assert.equal(days[0].complete, false); assert.equal(days[2].complete, true); assert.equal(days[9].complete, false);
  assert.deepEqual(days.filter((d) => d.restDay).map((d) => Number(d.date.slice(8))), SUNDAYS);
});
test('朝4時区切りと期間の端', async () => {
  const e = setup();
  FOUR.forEach((t) => e.log('2026-12-30 18:59:59', t)); // 12/31 03:59 JST → 12/30扱いで、前借りにもならない
  assert.equal((await syncChallenge(e.db, 'u', 'x')).completedDays, 0);
  FOUR.forEach((t) => e.log('2026-12-31 19:00:00', t)); // 1/1 04:00 JST
  e.log('2027-01-31 18:59:59', FOUR[0]);                // 2/1 03:59 JST → 1/31扱い
  e.log('2027-01-31 19:00:00', FOUR[1]);                // 2/1 04:00 JST → 対象外
  const { days } = await syncChallenge(e.db, 'u', 'x');
  assert.equal(days[0].complete, true); assert.deepEqual(days[30].done, ['yoga']);
});
test('他の人の記録は数えない・同時実行でも二重付与しない', async () => {
  const e = setup();
  FOUR.forEach((t) => e.log(at(1), t, 'other'));
  assert.equal((await syncChallenge(e.db, 'u', 'x')).completedDays, 0);
  for (let d = 1; d <= 7; d++) fill(e, d);
  await Promise.all([1, 2, 3].map(() => syncChallenge(e.db, 'u', 'x')));
  assert.equal(e.points(), 1000);
});
test('日曜に4種すべてやると、前の休んだ日を1日だけ取り返せる', async () => {
  const e = setup();
  for (let d = 1; d <= 31; d++) if (d !== 5 && d !== 6) fill(e, d);
  FOUR.slice(1).forEach((t) => e.log(at(3), t)); // 休む前の日曜は貯金にならない
  assert.equal((await syncChallenge(e.db, 'u', 'x')).completedDays, 29);
  FOUR.slice(1).forEach((t) => e.log(at(10), t));
  const r = await syncChallenge(e.db, 'u', 'x');
  assert.equal(r.completedDays, 30); assert.equal(r.days[4].madeUp, true); assert.equal(r.days[5].complete, false);
  assert.equal(e.points(), 5000);
  FOUR.slice(1).forEach((t) => e.log(at(31), t)); // 最終日の日曜でも間に合う
  assert.equal((await syncChallenge(e.db, 'u', 'x')).newBonus, 5000);
  assert.equal(e.points(), 10000);
});
test('翌日に足りない種目をもう1回やると取り返せる・1回だけや翌々日は不可', async () => {
  const e = setup();
  FOUR.slice(1).forEach((t) => e.log(at(4), t)); // 1/4 はヨガだけ抜けた
  fill(e, 5);
  let r = await syncChallenge(e.db, 'u', '2027-01-05');
  assert.equal(r.days[3].complete, false); assert.deepEqual(r.rescue, { date: '2027-01-04', needed: true, left: ['yoga'] });
  fill(e, 6); e.log(at(6), FOUR[0]);
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-06')).days[3].complete, false);
  e.log(at(5), FOUR[0]);
  r = await syncChallenge(e.db, 'u', '2027-01-05');
  assert.equal(r.days[3].rescued, true); assert.equal(r.rescue, null); assert.equal(r.completedDays, 3);
});
test('土曜の分に使った日曜の記録は振替に数えない・1/31の分は2/1まで', async () => {
  const e = setup();
  FOUR.slice(1).forEach((t) => e.log(at(9), t === FOUR[1] ? 'x' : t)); fill(e, 8);
  e.log(at(9), FOUR[0]); FOUR.forEach((t) => e.log(at(10), t)); // 9日はHIIT抜け、7日は全休
  let r = await syncChallenge(e.db, 'u', '2027-01-10');
  assert.equal(r.days[8].rescued, true); assert.equal(r.days.some((d) => d.madeUp), false);
  e.log(at(10), FOUR[1]);
  r = await syncChallenge(e.db, 'u', '2027-01-10');
  assert.equal(r.days[8].rescued, true); assert.equal(r.days.filter((d) => d.madeUp).length, 1);
  assert.equal((await syncChallenge(e.db, 'u', '2027-02-01')).rescue.left[0], 'yoga');
  e.log('2027-02-01 03:00:00', FOUR[0]);
  assert.equal((await syncChallenge(e.db, 'u', '2027-02-01')).days[30].rescued, true);
  const before = (await syncChallenge(e.db, 'u', '2027-02-01')).earnedPoints;
  e.log('2027-02-01 04:00:00', FOUR[0]); // 取り返しの後の余分な記録は企画の分に数えない
  assert.equal((await syncChallenge(e.db, 'u', '2027-02-01')).earnedPoints, before);
  assert.equal(before, 13 * 50);
});
test('企画で貯まったポイントは対象4種と達成ボーナスだけを数える', async () => {
  const e = setup();
  for (let d = 1; d <= 7; d++) fill(e, d);
  e.log(at(2), '🧘 体幹プランク');
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-07')).earnedPoints, 25 * 50 + 1000);
});
test('12/31 にやると 1/1 の分になる・💮は 1/1 になってから', async () => {
  const e = setup();
  FOUR.slice(0, 2).forEach((t) => e.log('2026-12-30 19:00:00', t)); // 12/31 04:00 JST
  FOUR.slice(2).forEach((t) => e.log('2026-12-31 18:59:59', t));    // 1/1 03:59 JST
  let r = await syncChallenge(e.db, 'u', '2026-12-31');
  assert.equal(r.completedDays, 0); assert.equal(r.days[0].complete, false); assert.equal(r.days[0].advanced, true);
  assert.equal(r.earnedPoints, 200);
  r = await syncChallenge(e.db, 'u', '2027-01-01');
  assert.equal(r.completedDays, 1); assert.equal(r.days[0].advanced, false); assert.equal(r.rescue, null);
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-02')).rescue, null); // 前借りした日を「残っている」と案内しない
});
test('前借りは翌日の1日分だけ・前借りした日にやった分はさらに翌日へ回る', async () => {
  const e = setup();
  for (let n = 0; n < 4; n++) FOUR.forEach((t) => e.log(at(4), t));
  let r = await syncChallenge(e.db, 'u', '2027-01-07');
  assert.deepEqual(r.days.slice(3, 7).map((d) => d.complete), [true, true, false, false]);
  FOUR.forEach((t) => e.log(at(5), t));
  r = await syncChallenge(e.db, 'u', '2027-01-07');
  assert.deepEqual(r.days.slice(3, 7).map((d) => d.complete), [true, true, true, false]);
});
test('余った1回は、きのうの取り返しと日曜の振替を先に使い、二重に数えない', async () => {
  const e = setup();
  [5, 5].forEach((d) => FOUR.forEach((t) => e.log(at(d), t))); // 4日を休み、5日に2回ずつ
  let r = await syncChallenge(e.db, 'u', '2027-01-05');
  assert.equal(r.days[3].rescued, true); assert.deepEqual(r.days[5].done, []);
  FOUR.forEach((t) => e.log(at(10), t)); // 休んだ日がある日曜は振替に使う
  r = await syncChallenge(e.db, 'u', '2027-01-10');
  assert.equal(r.days.filter((d) => d.madeUp).length, 1); assert.deepEqual(r.days[10].done, []);
  FOUR.slice(1).forEach((t) => e.log(at(10), t));
  assert.deepEqual((await syncChallenge(e.db, 'u', '2027-01-10')).days[10].done, ['hiit', 'abs', 'pushup']);
});
test('前借りだけで7日目が来たら、その日に1回だけボーナスが付く', async () => {
  const e = setup();
  for (let d = 1; d <= 6; d++) fill(e, d);
  FOUR.forEach((t) => e.log(at(6), t));
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-06')).newBonus, 0);
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-07')).newBonus, 1000);
  assert.equal((await syncChallenge(e.db, 'u', '2027-01-07')).newBonus, 0);
});
