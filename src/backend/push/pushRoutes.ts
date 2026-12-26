import { Hono, Context } from 'hono';
import { API_ROUTES } from '../../shared/apiRoutes';
import { PushEnv, PushSubscriptionRow, sendWebPushMessage } from './pushService';

type RateLimitFn = (
  c: Context<{ Bindings: PushEnv }>,
  label: string,
  maxHits?: number
) => Promise<Response | null>;

function isValidEndpoint(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.startsWith('https://') && raw.length <= 2048;
}

export function createPushRoutes(deps: { checkRateLimit: RateLimitFn }): Hono<{ Bindings: PushEnv }> {
  const router = new Hono<{ Bindings: PushEnv }>();

  router.get(API_ROUTES.PUSH_VAPID_KEY, (c) => {
    const configured = Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY);
    return c.json({
      success: true,
      publicKey: configured ? c.env.VAPID_PUBLIC_KEY : null,
      configured,
    });
  });

  router.post(API_ROUTES.PUSH_STATUS, async (c) => {
    try {
      const body = await c.req.json<{ endpoint?: string; userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!isValidEndpoint(body.endpoint) || !userId) {
        return c.json({ success: true, subscribed: false, includeFamilyAlerts: false });
      }
      const row = await c.env.DB.prepare(
        'SELECT user_id, include_family_alerts FROM push_subscriptions WHERE endpoint = ?'
      )
        .bind(body.endpoint)
        .first<{ user_id: string; include_family_alerts: number }>();
      const matched = Boolean(row && row.user_id === userId);
      return c.json({
        success: true,
        subscribed: matched,
        includeFamilyAlerts: matched && Number(row?.include_family_alerts) === 1,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[PUSH_STATUS] error', msg);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  router.post(API_ROUTES.PUSH_SUBSCRIBE, async (c) => {
    try {
      const body = await c.req.json<{
        userId?: string;
        includeFamilyAlerts?: boolean;
        subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      }>();
      const userId = (body.userId || '').trim();
      const sub = body.subscription;
      if (!userId || !isValidEndpoint(sub?.endpoint) || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return c.json({ success: false, error: '購読情報が不正です' }, 400);
      }

      const userRow = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(userId)
        .first<{ id: string }>();
      if (!userRow) return c.json({ success: false, error: 'ユーザーが見つかりません' }, 404);

      const existing = await c.env.DB.prepare(
        'SELECT id, user_id, include_family_alerts FROM push_subscriptions WHERE endpoint = ?'
      )
        .bind(sub.endpoint)
        .first<{ id: string; user_id: string; include_family_alerts: number }>();

      const includeFamily =
        typeof body.includeFamilyAlerts === 'boolean'
          ? body.includeFamilyAlerts ? 1 : 0
          : existing && existing.user_id === userId
          ? Number(existing.include_family_alerts) === 1 ? 1 : 0
          : 0;

      const subId = existing?.id || `psub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const ua = (c.req.header('User-Agent') || '').slice(0, 200);
      await c.env.DB.prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, include_family_alerts, user_agent, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           include_family_alerts = excluded.include_family_alerts,
           user_agent = excluded.user_agent,
           updated_at = datetime('now')`
      )
        .bind(subId, userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, includeFamily, ua)
        .run();

      return c.json({ success: true, subscribed: true, includeFamilyAlerts: includeFamily === 1 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[PUSH_SUBSCRIBE] error', msg);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  router.post(API_ROUTES.PUSH_UNSUBSCRIBE, async (c) => {
    try {
      const body = await c.req.json<{ endpoint?: string }>();
      if (!isValidEndpoint(body.endpoint)) {
        return c.json({ success: false, error: 'endpoint が不正です' }, 400);
      }
      await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(body.endpoint).run();
      return c.json({ success: true, subscribed: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[PUSH_UNSUBSCRIBE] error', msg);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  router.patch(API_ROUTES.PUSH_PREFERENCES, async (c) => {
    try {
      const body = await c.req.json<{ endpoint?: string; userId?: string; includeFamilyAlerts?: boolean }>();
      const userId = (body.userId || '').trim();
      if (!isValidEndpoint(body.endpoint) || !userId || typeof body.includeFamilyAlerts !== 'boolean') {
        return c.json({ success: false, error: '設定値が不正です' }, 400);
      }
      const res = await c.env.DB.prepare(
        "UPDATE push_subscriptions SET include_family_alerts = ?, updated_at = datetime('now') WHERE endpoint = ? AND user_id = ?"
      )
        .bind(body.includeFamilyAlerts ? 1 : 0, body.endpoint, userId)
        .run();
      if ((res.meta?.changes || 0) === 0) {
        return c.json({ success: false, error: 'この端末の通知登録が見つかりません' }, 404);
      }
      return c.json({ success: true, includeFamilyAlerts: body.includeFamilyAlerts });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[PUSH_PREFERENCES] error', msg);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  router.post(API_ROUTES.PUSH_TEST, async (c) => {
    try {
      const limited = await deps.checkRateLimit(c, 'push-test', 5);
      if (limited) return limited;

      const body = await c.req.json<{ endpoint?: string; userId?: string }>();
      const userId = (body.userId || '').trim();
      if (!isValidEndpoint(body.endpoint) || !userId) {
        return c.json({ success: false, error: '通知設定が見つかりません' }, 400);
      }
      const row = await c.env.DB.prepare(
        'SELECT id, user_id, endpoint, p256dh, auth, include_family_alerts FROM push_subscriptions WHERE endpoint = ? AND user_id = ?'
      )
        .bind(body.endpoint, userId)
        .first<PushSubscriptionRow>();
      if (!row) return c.json({ success: false, error: 'この端末の通知登録が見つかりません' }, 404);

      const sent = await sendWebPushMessage(c.env, row, {
        title: '🔔 INCENTI QUEST 通知テスト',
        body: 'プッシュ通知の設定が完了しました！連続ピンチや失効前にここから届きます。',
        url: '/',
        tag: 'quest-test',
      });
      if (!sent.ok) {
        return c.json({ success: false, error: `通知送信に失敗しました (${sent.status}): ${sent.error || ''}` }, 502);
      }
      return c.json({ success: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[PUSH_TEST] error', msg);
      return c.json({ success: false, error: `テスト通知に失敗しました: ${msg}` }, 500);
    }
  });

  return router;
}
