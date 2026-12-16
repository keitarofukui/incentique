import { API_ROUTES, OGIRI_BATTLE_CLIENT_VERSION } from '../../shared/apiRoutes';
import {
  OgiriBattleDetail,
  OgiriBattleSummaryItem,
} from '../../shared/ogiriBattleTypes';
import { OgiriGenreId, OgiriTechniqueId } from '../../shared/ogiriTypes';

async function requestBattleJson<T extends { success?: boolean; error?: string }>(
  url: string,
  options: RequestInit,
  label: string,
  fallbackError: string
): Promise<T> {
  try {
    const res = await fetch(url, options);
    if (!res.ok) {
      const body = await res.text();
      console.error(`[${label}] failed`, res.status, body);
      let parsedMsg = '';
      try {
        const parsed = JSON.parse(body) as { error?: string };
        if (parsed.error) parsedMsg = parsed.error;
      } catch (parseErr) {
        console.error(`[${label}] non-json error body`, parseErr);
      }
      throw new Error(parsedMsg || `${fallbackError} (${res.status})`);
    }
    const data = (await res.json()) as T;
    if (!data.success) {
      console.error(`[${label}] api error`, data.error);
      throw new Error(data.error || fallbackError);
    }
    return data;
  } catch (err) {
    console.error(`[${label}] request error`, err);
    throw err instanceof Error ? err : new Error(fallbackError);
  }
}

export async function fetchOgiriBattles(forceRefresh = false): Promise<OgiriBattleSummaryItem[]> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    battles?: OgiriBattleSummaryItem[];
  }>(
    `${API_ROUTES.OGIRI_BATTLES}?v=${OGIRI_BATTLE_CLIENT_VERSION}${forceRefresh ? '&refresh=1' : ''}`,
    { method: 'GET' },
    'OGIRI_BATTLE_LIST',
    '対決一覧の読み込みに失敗しました'
  );
  return Array.isArray(data.battles) ? data.battles : [];
}

export async function fetchOgiriBattleDetail(
  battleId: string,
  userId: string
): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}?user_id=${encodeURIComponent(userId)}&v=${OGIRI_BATTLE_CLIENT_VERSION}`,
    { method: 'GET' },
    'OGIRI_BATTLE_DETAIL',
    '対決ルームの取得に失敗しました'
  );
  if (!data.detail) throw new Error('対決ルームの取得に失敗しました');
  return data.detail;
}

export async function createOgiriBattle(params: {
  userId: string;
  modeType: OgiriTechniqueId | null;
  genre: OgiriGenreId;
  isBlind: boolean;
  carryOverUserIds?: string[];
}): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    API_ROUTES.OGIRI_BATTLES,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    'OGIRI_BATTLE_CREATE',
    '対決ルームの作成に失敗しました'
  );
  if (!data.detail) throw new Error('対決ルームの作成に失敗しました');
  return data.detail;
}

export async function joinOgiriBattle(
  battleId: string,
  userId: string
): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/join`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    'OGIRI_BATTLE_JOIN',
    '対決への参戦に失敗しました'
  );
  if (!data.detail) throw new Error('対決への参戦に失敗しました');
  return data.detail;
}

export async function leaveOgiriBattle(
  battleId: string,
  userId: string
): Promise<OgiriBattleDetail | null> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail | null;
    deleted?: boolean;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/join`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    'OGIRI_BATTLE_LEAVE',
    '参戦の取り消しに失敗しました'
  );
  if (data.deleted || !data.detail) return null;
  return data.detail;
}

export async function submitOgiriBattleAnswer(
  battleId: string,
  userId: string,
  answerText: string
): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, answerText }),
    },
    'OGIRI_BATTLE_SUBMIT',
    '回答の提出に失敗しました'
  );
  if (!data.detail) throw new Error('回答の提出に失敗しました');
  return data.detail;
}

export async function advanceOgiriBattle(
  battleId: string,
  userId: string
): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/advance`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    'OGIRI_BATTLE_ADVANCE',
    '開票処理に失敗しました'
  );
  if (!data.detail) throw new Error('開票処理に失敗しました');
  return data.detail;
}

export async function toggleOgiriBattleReaction(
  battleId: string,
  userId: string,
  answerId: string
): Promise<{ laughCount: number; userReacted: boolean }> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    laughCount?: number;
    userReacted?: boolean;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/reactions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, answerId }),
    },
    'OGIRI_BATTLE_REACTION',
    'スタンプの更新に失敗しました'
  );
  return {
    laughCount: Number(data.laughCount) || 0,
    userReacted: Boolean(data.userReacted),
  };
}

export async function closeOgiriBattle(
  battleId: string,
  userId: string
): Promise<void> {
  await requestBattleJson<{
    success?: boolean;
    error?: string;
    closed?: boolean;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    'OGIRI_BATTLE_CLOSE',
    'ルームのクローズに失敗しました'
  );
}

export async function rematchOgiriBattle(
  battleId: string,
  userId: string
): Promise<OgiriBattleDetail> {
  const data = await requestBattleJson<{
    success?: boolean;
    error?: string;
    detail?: OgiriBattleDetail;
  }>(
    `${API_ROUTES.OGIRI_BATTLES}/${battleId}/rematch`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    'OGIRI_BATTLE_REMATCH',
    '次の対決ルームへの参加・作成に失敗しました'
  );
  if (!data.detail) throw new Error('次の対決ルームを取得できませんでした');
  return data.detail;
}
