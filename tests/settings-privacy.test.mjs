// 実行: npx esbuild src/backend/index.ts --bundle --format=esm --outfile=$OUT && API_BUNDLE=$OUT node --test tests/settings-privacy.test.mjs
// ログインなしで呼べる GET /api/settings が、保存した値を返さないことを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
const { default: worker } = await import(pathToFileURL(process.env.API_BUNDLE));

function setup() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: raw.prepare(sql).all(...args) }),
    first: async () => raw.prepare(sql).get(...args) ?? null,
    run: async () => raw.prepare(sql).run(...args),
  });
  const call = async (init) => {
    try {
      return await worker.fetch(new Request('http://x/api/settings', init), { DB: { prepare: (sql) => stmt(sql) } });
    } catch (e) {
      console.error('[settings-privacy] 呼び出しに失敗', e);
      throw e;
    }
  };
  const put = (key, value) => call({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) });
  return { raw, call, put };
}

test('登録の有無だけを返し、アドレス・PIN・ほかの設定の値は返さない', async () => {
  const { raw, call, put } = setup();
  assert.deepEqual(await (await call()).json(), { success: true, notificationEmailRegistered: false });
  assert.equal((await put('notification_email', 'parent@example.com')).status, 200);
  await put('parent_pin', '9876');
  await put('future_setting', 'secret-value');
  assert.equal(raw.prepare("SELECT value v FROM app_settings WHERE key = 'notification_email'").get().v, 'parent@example.com');
  assert.deepEqual(await (await call()).json(), { success: true, notificationEmailRegistered: true });
});

test('空白だけの値は未登録として扱う', async () => {
  const { call, put } = setup();
  await put('notification_email', '  ');
  assert.equal((await (await call()).json()).notificationEmailRegistered, false);
});

test('読み込みに失敗したら 500 を返し、内部のエラー文は返さない', async () => {
  const { raw, call } = setup();
  raw.exec('DROP TABLE app_settings');
  const res = await call();
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /app_settings/);
});
