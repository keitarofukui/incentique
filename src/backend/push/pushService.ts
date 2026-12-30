import type { D1Database } from '@cloudflare/workers-types';
import { buildPushPayload } from '@block65/webcrypto-web-push';

export interface PushEnv {
  DB: D1Database;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface PushUserRow {
  id: string;
  name: string;
  current_points: number;
  last_action_date: string | null;
  current_streak_days: number | null;
  inactivity_penalty_stage: number | null;
  penalty_base_date: string | null;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  include_family_alerts: number;
}

export interface PushAlertPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface UserPushAlertResult {
  streakRisk: { streakDays: number } | null;
  decayRisk: { stage: 1 | 2 | 3; lossPoints: number; label: string } | null;
}

export function shiftLogicalDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function daysDiffBetween(fromDate: string, toDate: string): number {
  const d1 = new Date(`${fromDate}T00:00:00Z`).getTime();
  const d2 = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.floor(Math.abs(d2 - d1) / 86_400_000);
}

/**
 * 毎日 20:00 JST 時点の通知対象判定（朝4時切替の論理日付で翌朝4時時点の失効を予告）。
 */
export function evaluateUserPushAlerts(
  user: Pick<
    PushUserRow,
    'current_points' | 'last_action_date' | 'current_streak_days' | 'inactivity_penalty_stage' | 'penalty_base_date'
  >,
  logicalToday: string
): UserPushAlertResult {
  const streakDays = Number(user.current_streak_days) || 0;
  const yesterday = shiftLogicalDate(logicalToday, -1);
  const streakRisk = streakDays >= 1 && user.last_action_date === yesterday ? { streakDays } : null;

  const currentPoints = Number(user.current_points) || 0;
  let decayRisk: UserPushAlertResult['decayRisk'] = null;
  if (currentPoints > 0) {
    let baseDate = user.penalty_base_date || '2026-09-18';
    if (user.last_action_date && user.last_action_date > baseDate) baseDate = user.last_action_date;
    if (baseDate < logicalToday) {
      const tomorrow = shiftLogicalDate(logicalToday, 1);
      const inactiveTomorrow = Math.max(0, daysDiffBetween(baseDate, tomorrow) - 1);
      const stage = Number(user.inactivity_penalty_stage) || 0;
      if (inactiveTomorrow >= 10 && stage < 3) {
        decayRisk = { stage: 3, lossPoints: currentPoints, label: '全額' };
      } else if (inactiveTomorrow >= 5 && stage < 2) {
        decayRisk = { stage: 2, lossPoints: Math.round(currentPoints * 0.5), label: '半分' };
      } else if (inactiveTomorrow >= 3 && stage < 1) {
        decayRisk = { stage: 1, lossPoints: Math.round(currentPoints / 3), label: '1/3' };
      }
    }
  }
  return { streakRisk, decayRisk };
}

export async function sendWebPushMessage(
  env: PushEnv,
  sub: Pick<PushSubscriptionRow, 'id' | 'endpoint' | 'p256dh' | 'auth'>,
  payload: PushAlertPayload,
  ttl = 3600
): Promise<{ ok: boolean; expired: boolean; status: number; error?: string }> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return { ok: false, expired: false, status: 500, error: 'VAPID keys are not configured' };
  }
  const built = await buildPushPayload(
    { data: JSON.stringify(payload), options: { ttl, urgency: 'normal' } },
    { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    {
      subject: env.VAPID_SUBJECT || 'mailto:push@incentiquest.app',
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    }
  );
  const res = await fetch(sub.endpoint, built);
  if (res.ok) return { ok: true, expired: false, status: res.status };

  const text = await res.text();
  if (res.status === 404 || res.status === 410) {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id).run();
    return { ok: false, expired: true, status: res.status, error: text };
  }
  console.error('[WEB_PUSH] failed', res.status, text);
  return { ok: false, expired: false, status: res.status, error: text };
}

function buildSelfAlert(alert: UserPushAlertResult): { type: string; payload: PushAlertPayload } | null {
  if (alert.streakRisk && alert.decayRisk) {
    return {
      type: 'self_combined',
      payload: {
        title: '🔥⚠️ 連続記録＆ポイント失効のピンチ！',
        body: `${alert.streakRisk.streakDays}日連続が途切れそう＆翌朝4時に${alert.decayRisk.label}(-${alert.decayRisk.lossPoints.toLocaleString()}pt)失効します。今日1ptでも獲ればセーフ！`,
        url: '/',
        tag: 'quest-self-alert',
      },
    };
  }
  if (alert.decayRisk) {
    return {
      type: 'self_decay',
      payload: {
        title: `⚠️ 翌朝4時にポイント${alert.decayRisk.label}が失効します`,
        body: `このまま0ptだと -${alert.decayRisk.lossPoints.toLocaleString()}pt 失効します。今日1ptでも獲得すれば回避できます！`,
        url: '/',
        tag: 'quest-decay-alert',
      },
    };
  }
  if (alert.streakRisk) {
    return {
      type: 'self_streak',
      payload: {
        title: `🔥 ${alert.streakRisk.streakDays}日連続が途切れそうです！`,
        body: '今日の記録がまだありません。朝4時までにクエストを1つ達成して記録を守ろう！',
        url: '/',
        tag: 'quest-streak-alert',
      },
    };
  }
  return null;
}

/** 戻り値は、その端末へ今回または前回までに送れているか */
export async function sendOnceWithLog(
  env: PushEnv,
  sub: PushSubscriptionRow,
  targetUserId: string,
  logicalToday: string,
  alertType: string,
  payload: PushAlertPayload,
  ttl?: number
): Promise<boolean> {
  const logId = `plog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ins = await env.DB.prepare(
    'INSERT OR IGNORE INTO push_notification_logs (id, subscription_id, target_user_id, logical_date, alert_type) VALUES (?, ?, ?, ?, ?)'
  ).bind(logId, sub.id, targetUserId, logicalToday, alertType).run();
  if ((ins.meta?.changes || 0) === 0) return true;

  try {
    const result = await sendWebPushMessage(env, sub, payload, ttl);
    if (!result.ok && !result.expired) {
      await env.DB.prepare('DELETE FROM push_notification_logs WHERE id = ?').bind(logId).run();
    }
    return result.ok;
  } catch (err) {
    console.error('[WEB_PUSH] send exception', err);
    await env.DB.prepare('DELETE FROM push_notification_logs WHERE id = ?').bind(logId).run();
    return false;
  }
}

export async function runDailyPushReminders(env: PushEnv, logicalToday: string, streakToldSubs: ReadonlySet<string> = new Set()): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.error('[WEB_PUSH] VAPID keys missing; skipping daily cron');
    return;
  }
  const subsRes = await env.DB.prepare(
    'SELECT id, user_id, endpoint, p256dh, auth, include_family_alerts FROM push_subscriptions'
  ).all<PushSubscriptionRow>();
  const subs = subsRes.results || [];
  if (subs.length === 0) return;

  const usersRes = await env.DB.prepare(
    'SELECT id, name, current_points, last_action_date, current_streak_days, inactivity_penalty_stage, penalty_base_date FROM users'
  ).all<PushUserRow>();
  const users = usersRes.results || [];
  const alertByUser = new Map(users.map((u) => [u.id, { user: u, alert: evaluateUserPushAlerts(u, logicalToday) }]));

  for (const sub of subs) {
    const selfEntry = alertByUser.get(sub.user_id);
    if (selfEntry) {
      const selfAlert = buildSelfAlert(selfEntry.alert);
      if (selfAlert && !(selfAlert.type === 'self_streak' && streakToldSubs.has(sub.id))) {
        await sendOnceWithLog(env, sub, sub.user_id, logicalToday, selfAlert.type, selfAlert.payload);
      }
    }
    if (Number(sub.include_family_alerts) === 1) {
      const lines: string[] = [];
      for (const [uid, entry] of alertByUser) {
        if (uid === sub.user_id) continue;
        const parts: string[] = [];
        if (entry.alert.streakRisk) parts.push(`${entry.alert.streakRisk.streakDays}日連続ピンチ`);
        if (entry.alert.decayRisk) parts.push(`翌朝4時${entry.alert.decayRisk.label}失効`);
        if (parts.length > 0) lines.push(`${entry.user.name}: ${parts.join(' / ')}`);
      }
      if (lines.length > 0) {
        await sendOnceWithLog(env, sub, 'family', logicalToday, 'family_summary', {
          title: '👨‍👩‍👧‍👦 家族の連続・失効リマインド',
          body: lines.join('\n'),
          url: '/',
          tag: 'quest-family-alert',
        });
      }
    }
  }

  const cutoff = shiftLogicalDate(logicalToday, -30);
  await env.DB.prepare('DELETE FROM push_notification_logs WHERE logical_date < ?').bind(cutoff).run();
}
