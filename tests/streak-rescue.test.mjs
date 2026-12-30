// 実行: npx esbuild src/backend/index.ts --bundle --format=esm --outfile=$OUT && API_BUNDLE=$OUT node --test tests/streak-rescue.test.mjs
// 実際の POST /api/action-logs を、時計を進めながら呼んで残高と連続日数を確かめる。
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { default: worker } = await import(pathToFileURL(process.env.API_BUNDLE));

let roll = 0;
mock.method(Math, 'random', () => 0.95 + (roll++ % 1000) * 0.00004); // スロットは通常（等倍）に固定しつつ、記録IDは重ならないようにする
mock.timers.enable({ apis: ['Date'] });

const MENU = { yoga: ['🧘骨盤強制ヨガ', 50], hiit: ['🔥 HIIT 全身トレーニング', 100], abs: ['💪4分間の残酷なほどきつい腹筋', 50], push: ['💪 腕立て・自重トレーニング', 100] };
const ALL = Object.keys(MENU);

function setup() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const columns = raw.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  for (const [name, type] of [['comeback_started_date', 'TEXT'], ['comeback_last_date', 'TEXT'], ['comeback_days', 'INTEGER DEFAULT 0'], ['penalty_base_date', 'TEXT'], ['inactivity_penalty_stage', 'INTEGER DEFAULT 0'], ['last_500pt_bonus_date', 'TEXT'], ['last_1000pt_bonus_date', 'TEXT'], ['last_all_category_date', 'TEXT']]) {
    if (!columns.includes(name)) raw.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
  }
  raw.exec("DELETE FROM action_logs; DELETE FROM users; INSERT INTO users (id, name, grade_level, current_points) VALUES ('u', 'u', 'other', 0);");
  // 本番の point_rules と同じ値
  raw.exec('DELETE FROM point_rules');
  const columnsRule = raw.prepare('PRAGMA table_info(point_rules)').all();
  const rule = (category, points, description = '') => {
    const known = { id: category, category, points, description };
    const use = columnsRule.filter((c) => c.name in known || (c.notnull && c.dflt_value === null));
    raw.prepare(`INSERT INTO point_rules (${use.map((c) => c.name)}) VALUES (${use.map(() => '?')})`).run(...use.map((c) => known[c.name] ?? category));
  };
  [['bonus_300pt', 50], ['bonus_500pt', 300], ['bonus_1000pt', 500], ['bonus_all_category', 100], ['streak_daily_multiplier', 10], ['streak_mid_threshold', 100], ['streak_mid_multiplier', 30], ['streak_god_threshold', 300], ['streak_god_multiplier', 100]].forEach((r) => rule(...r));

  const now = (sql) => sql.replaceAll("'now'", `'${new Date().toISOString().slice(0, 19).replace('T', ' ')}'`);
  const stmt = (sql, args = []) => {
    const run = () => ({ meta: { changes: Number(raw.prepare(now(sql)).run(...args).changes) } });
    return { bind: (...a) => stmt(sql, a), all: async () => ({ results: raw.prepare(now(sql)).all(...args) }), first: async () => raw.prepare(now(sql)).get(...args) ?? null, run: async () => run(), run2: run };
  };
  const DB = { prepare: (sql) => stmt(sql), batch: async (list) => list.map((s) => s.run2()) };
  let minute = 0;
  const post = async (day, body) => {
    mock.timers.setTime(Date.UTC(2027, 0, day, 3, 0) + minute++ * 1000);
    try {
      const res = await worker.fetch(new Request('http://x/api/action-logs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: 'u', ...body }) }), { DB });
      assert.equal(res.status, 200, await res.clone().text());
    } catch (e) {
      console.error('[streak-rescue] 記録に失敗', day, body, e);
      throw e;
    }
  };
  const train = async (day, keys = ALL) => { for (const k of keys) await post(day, { category: 'training', titleOrMenu: MENU[k][0], earnedPoints: MENU[k][1] }); };
  return {
    train, post,
    user: () => raw.prepare('SELECT current_points p, current_streak_days daily, current_50pt_streak_days mid, current_100pt_streak_days god FROM users').get(),
    bonus: (like) => raw.prepare('SELECT COALESCE(SUM(earned_points), 0) s FROM action_logs WHERE title_or_menu LIKE ?').get(like).s,
    streakPaidOn: (date) => raw.prepare("SELECT title_or_menu t FROM action_logs WHERE title_or_menu LIKE '%【ストリークボーナス】%' AND substr(created_at, 1, 10) = ?").all(date).reduce((s, r) => s + Number(r.t.match(/ステップアップ＋(\d+)pt/)[1]), 0),
    logSum: () => raw.prepare('SELECT SUM(earned_points) s FROM action_logs').get().s,
  };
}

test('6日連続→7日目に全休→翌日4種を2回ずつで8日連続になり、7日目のボーナスも1回だけ出る', async () => {
  const e = setup();
  for (let d = 1; d <= 6; d++) await e.train(d);
  assert.equal(e.user().god, 6);
  await e.train(8);
  assert.equal(e.user().god, 1);
  await e.train(8);
  assert.deepEqual([e.user().daily, e.user().mid, e.user().god], [8, 8, 8]);
  assert.equal(e.bonus('%きのうの連続ボーナス%'), 700);
  assert.equal(e.bonus('%500pt突破%'), 0);
  await e.train(8, ['hiit']); // 余分に記録しても増えない
  assert.equal(e.bonus('%きのうの連続ボーナス%'), 700);
  assert.equal(e.user().p, e.logSum());
  await e.train(9); assert.equal(e.user().god, 9);
});
test('順番を混ぜて（同じ種目を2回続けて）やっても同じ結果になる', async () => {
  const e = setup();
  for (let d = 1; d <= 6; d++) await e.train(d);
  await e.train(8, ALL.flatMap((k) => [k, k]));
  assert.equal(e.user().god, 8); assert.equal(e.bonus('%きのうの連続ボーナス%'), 700);
});
test('1種目だけ抜けた日は、その1種目をもう1回で「神」がつながる', async () => {
  const e = setup();
  for (let d = 4; d <= 6; d++) await e.train(d);
  await e.train(7, ['yoga', 'abs', 'push']);
  await e.train(8); assert.deepEqual([e.user().daily, e.user().god], [5, 1]);
  await e.train(8, ['hiit']); assert.equal(e.user().god, 5);
  assert.equal(e.user().p, e.logSum());
});
test('取り返さなければ1日目に戻り、7日続ければまた700pt', async () => {
  const e = setup();
  for (let d = 1; d <= 4; d++) await e.train(d);
  for (let d = 6; d <= 12; d++) await e.train(d);
  assert.equal(e.user().god, 7); assert.equal(e.bonus('%きのうの連続ボーナス%'), 0);
  assert.equal(e.streakPaidOn('2027-01-12'), 700); // 差額ごとに分かれて払われるため1日の合計で見る
});
test('2日続けて休むと、翌日の取り返しでは前の連続に戻らない', async () => {
  const e = setup();
  for (let d = 1; d <= 4; d++) await e.train(d);
  await e.train(7); await e.train(7);
  assert.equal(e.user().god, 2);
});
test('日曜をヨガだけで休んでも、月曜に残り3種をもう1回ずつで「神」がつながる', async () => {
  const e = setup();
  for (let d = 7; d <= 9; d++) await e.train(d);
  await e.train(10, ['yoga']); await e.train(11);
  assert.equal(e.user().god, 1);
  await e.train(11, ['hiit', 'abs', 'push']); assert.equal(e.user().god, 5);
});
test('期間前に休んだ日は対象外・同じ種目を2回やっただけの日は500ptに数える', async () => {
  const e = setup();
  await e.train(-1); await e.train(1); await e.train(1);
  assert.equal(e.user().god, 1); assert.equal(e.bonus('%500pt突破%') > 0, true);
});
test('きのうをつなぐのに使った点は、今日の「神」には数えない', async () => {
  const e = setup();
  for (let d = 4; d <= 5; d++) await e.train(d);
  await e.train(6, ['hiit', 'push']);
  await e.train(7, ['yoga', 'yoga', 'abs', 'abs', 'hiit']); // 300ptのうち100ptは6日の分
  assert.equal(e.user().god, 3); assert.equal(e.bonus('%きのうの連続ボーナス%') > 0, true); // 6日までの3日。7日はまだ数えない
  await e.train(7, ['push']); assert.equal(e.user().god, 4);
  assert.equal(e.user().p, e.logSum());
});
test('2/1は1回ずつで1/31をつなぎ、2/1の「神」には別に300ptが必要', async () => {
  const e = setup();
  for (let d = 28; d <= 30; d++) await e.train(d);
  await e.train(31, ['yoga']); await e.train(32, ['hiit', 'abs', 'push']);
  assert.equal(e.bonus('%きのうの連続ボーナス%') > 0, true); assert.equal(e.user().god, 4);
  await e.train(32); assert.equal(e.user().god, 5);
  assert.equal(e.user().p, e.logSum());
});
test('最後の記録が同時に届いても、取り返しのボーナスは払いすぎない', async () => {
  const e = setup();
  for (let d = 1; d <= 6; d++) await e.train(d);
  await e.train(8); await e.train(8, ['yoga']);
  await Promise.all(['hiit', 'abs', 'push'].map((k) => e.train(8, [k])));
  assert.equal(e.bonus('%きのうの連続ボーナス%'), 700);
});
test('今日が先に300ptへ届いた後で取り返しが成立しても、両方の日に数えない', async () => {
  for (const order of [['yoga', 'abs', 'push', 'yoga', 'abs', 'push'], ['push', 'push', 'yoga', 'yoga', 'abs', 'abs']]) {
    const e = setup();
    for (let d = 1; d <= 5; d++) await e.train(d);
    await e.train(6, ['hiit']);
    await e.train(7, order); // 400ptのうち200ptは6日の分
    assert.equal(e.user().god, 6);
    await e.train(7, ['hiit']); assert.equal(e.user().god, 7);
    assert.equal(e.user().p, e.logSum());
  }
});
test('抜けを毎回翌日に取り返していれば、2日続いても「神」は切れない', async () => {
  const e = setup();
  for (let d = 1; d <= 4; d++) await e.train(d);
  await e.train(5, ['yoga', 'abs', 'push']);
  await e.train(6, ['yoga', 'abs', 'hiit', 'hiit']);
  assert.equal(e.user().god, 5);
  await e.train(7, ['yoga', 'abs', 'hiit', 'push', 'push']);
  assert.deepEqual([e.user().daily, e.user().mid, e.user().god], [7, 7, 7]);
  assert.equal(e.user().p, e.logSum());
  await e.train(8); assert.equal(e.user().god, 8);
});
