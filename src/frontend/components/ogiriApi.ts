import { API_ROUTES } from '../../shared/apiRoutes';
import {
  OgiriAnswerResult,
  OgiriGenreId,
  OgiriHistoryItem,
  OgiriHistoryStats,
  OgiriPromptRecord,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';

async function postOgiriJson<T extends { success?: boolean; error?: string }>(
  url: string,
  payload: Record<string, unknown>,
  label: string,
  httpErrorMsg: string,
  fallbackErrorMsg: string
): Promise<T> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`[${label}] failed`, res.status, body);
      let serverMsg = '';
      try {
        const parsed = JSON.parse(body) as { error?: string };
        if (parsed?.error) serverMsg = String(parsed.error);
      } catch (e) {
        console.warn(`[${label}] non-JSON error response`, e);
      }
      throw new Error(serverMsg ? `${serverMsg} (${res.status})` : `${httpErrorMsg} (${res.status})`);
    }
    const data = (await res.json()) as T;
    if (!data.success) {
      console.error(`[${label}] api error`, data.error);
      throw new Error(data.error || fallbackErrorMsg);
    }
    return data;
  } catch (err) {
    console.error(`[${label}] request error`, err);
    throw err instanceof Error ? err : new Error(fallbackErrorMsg);
  }
}

export async function requestOgiriPrompt(params: {
  userId: string;
  modeType: OgiriTechniqueId | null;
  genre: OgiriGenreId;
}): Promise<OgiriPromptRecord> {
  const data = await postOgiriJson<{ success?: boolean; error?: string; prompt?: OgiriPromptRecord }>(
    API_ROUTES.OGIRI_PROMPT,
    params,
    'OGIRI_PROMPT',
    'お題の取得に失敗しました。再試行してください',
    'お題の生成に失敗しました。'
  );
  if (!data.prompt) {
    throw new Error('お題の生成に失敗しました。');
  }
  return data.prompt;
}

export async function submitOgiriScore(params: {
  userId: string;
  promptId: string;
  answerText: string;
  parentAnswerId: string | null;
  sealedBetaText?: string;
}): Promise<
  | { pendingSecondReview: true; answerId: string; primaryScore: number }
  | { pendingSecondReview: false; result: OgiriAnswerResult }
> {
  const data = await postOgiriJson<{
    success?: boolean;
    error?: string;
    pendingSecondReview?: boolean;
    answerId?: string;
    primaryScore?: number;
    result?: OgiriAnswerResult;
  }>(
    API_ROUTES.OGIRI_SCORE,
    params,
    'OGIRI_SCORE',
    'AI採点に失敗しました。回答は消えていないので再試行できます',
    'AI採点に失敗しました。再試行してください。'
  );
  if (data.pendingSecondReview && data.answerId) {
    return {
      pendingSecondReview: true,
      answerId: String(data.answerId),
      primaryScore: Number(data.primaryScore) || 88,
    };
  }
  if (!data.result) {
    throw new Error('AI採点結果が空でした。再試行してください。');
  }
  return {
    pendingSecondReview: false,
    result: data.result,
  };
}

export async function submitOgiriSecondReview(answerId: string): Promise<OgiriAnswerResult> {
  const data = await postOgiriJson<{ success?: boolean; error?: string; result?: OgiriAnswerResult }>(
    `${API_ROUTES.OGIRI_ANSWERS}/${answerId}/second-review`,
    {},
    'OGIRI_SECOND_REVIEW',
    '殿堂審査（二段審査）に失敗しました。再審査ボタンでやり直せます',
    '殿堂審査に失敗しました。再審査をお試しください。'
  );
  if (!data.result) {
    throw new Error('殿堂審査の結果が空でした。再審査をお試しください。');
  }
  return data.result;
}

export async function revealOgiriHint(answerId: string, userId: string): Promise<string> {
  const data = await postOgiriJson<{ success?: boolean; error?: string; brushupText?: string }>(
    `${API_ROUTES.OGIRI_ANSWERS}/${answerId}/reveal-hint`,
    { userId },
    'OGIRI_HINT',
    'ヒントの取得に失敗しました',
    'ヒントの取得に失敗しました'
  );
  return String(data.brushupText || '（完成文はありません）');
}

export async function publishOgiriHallOfFame(answerId: string, userId: string): Promise<void> {
  await postOgiriJson<{ success?: boolean; error?: string }>(
    `${API_ROUTES.OGIRI_ANSWERS}/${answerId}/hall-of-fame`,
    { userId },
    'OGIRI_HOF_ADD',
    '殿堂入りへの掲載に失敗しました',
    '殿堂入りへの掲載に失敗しました'
  );
}

export async function fetchOgiriHistory(params: {
  userId: string;
  sort?: 'recent' | 'score';
  limit?: number;
}): Promise<{ items: OgiriHistoryItem[]; stats: OgiriHistoryStats }> {
  const qs = new URLSearchParams({
    user_id: params.userId,
    sort: params.sort || 'recent',
    limit: String(params.limit || 50),
  });
  try {
    const res = await fetch(`${API_ROUTES.OGIRI_HISTORY}?${qs.toString()}`);
    if (!res.ok) {
      const body = await res.text();
      console.error('[OGIRI_HISTORY] failed', res.status, body);
      throw new Error(`回答履歴の取得に失敗しました (${res.status})`);
    }
    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      items?: OgiriHistoryItem[];
      stats?: OgiriHistoryStats;
    };
    if (!data.success) {
      console.error('[OGIRI_HISTORY] api error', data.error);
      throw new Error(data.error || '回答履歴の取得に失敗しました');
    }
    return {
      items: data.items || [],
      stats: data.stats || { totalCount: 0, avgScore: 0, bestScore: 0, count80Plus: 0 },
    };
  } catch (err) {
    console.error('[OGIRI_HISTORY] request error', err);
    throw err instanceof Error ? err : new Error('回答履歴の取得に失敗しました');
  }
}
