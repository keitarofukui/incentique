import { PointRule } from './types';

const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedRules: PointRule[] | null = null;
let cachedAt = 0;
let inFlightPromise: Promise<PointRule[]> | null = null;

/**
 * `/api/point-rules` のクライアント側共有キャッシュ付きフェッチャー。
 * ダッシュボード等で複数カードが同時マウントされても HTTP リクエストを 1 本にまとめる。
 */
export function fetchPointRules(forceRefresh = false): Promise<PointRule[]> {
  if (!forceRefresh && cachedRules && Date.now() - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedRules);
  }
  if (!forceRefresh && inFlightPromise) {
    return inFlightPromise;
  }

  const request = (async () => {
    try {
      const res = await fetch('/api/point-rules');
      if (!res.ok) {
        const body = await res.text();
        console.error('[POINT_RULES] failed', res.status, body);
        throw new Error(`Failed to load point rules (${res.status}): ${body}`);
      }
      const data = await res.json();
      if (!data.success || !Array.isArray(data.rules)) {
        const msg = data.error || 'Invalid point-rules response';
        console.error('[POINT_RULES] invalid response', msg);
        throw new Error(msg);
      }
      cachedRules = data.rules as PointRule[];
      cachedAt = Date.now();
      return cachedRules;
    } catch (err) {
      console.error('[POINT_RULES] fetch error', err);
      throw err;
    }
  })().finally(() => {
    inFlightPromise = null;
  });

  inFlightPromise = request;
  return request;
}

/** 保護者ポータルでのルール更新後にキャッシュを即時更新または破棄する */
export function invalidatePointRulesCache(updatedRules?: PointRule[]): void {
  if (Array.isArray(updatedRules)) {
    cachedRules = updatedRules;
    cachedAt = Date.now();
  } else {
    cachedRules = null;
    cachedAt = 0;
  }
}
