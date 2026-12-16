import { Hono } from 'hono';
import { API_ROUTES, OGIRI_BATTLE_CLIENT_VERSION } from '../../shared/apiRoutes';
import {
  OgiriBattleDetail,
  OgiriBattleParticipant,
  OgiriBattleRevealedEntry,
  OgiriBattleStatus,
  OgiriBattleSummaryItem,
  OgiriBattleVotingEntry,
} from '../../shared/ogiriBattleTypes';
import {
  OgiriGenreId,
  OgiriScoreBreakdown,
  OgiriTechniqueId,
} from '../../shared/ogiriTypes';
import { assignDeterministicLabels } from './battleService';
import { OgiriBindings, safeJsonParse } from './routeHelpers';

const BATTLE_CACHE_IDLE_TTL_MS = 60_000;
const BATTLE_CACHE_ACTIVE_TTL_MS = 5_000;
const BATTLE_RECENT_ACTIVE_WINDOW_MS = 60 * 60_000;
const OUTDATED_CLIENT_ERROR = 'アプリが更新されました。画面を再読み込みしてください。';

let battlesListCache: { battles: OgiriBattleSummaryItem[]; expiresAt: number } | null = null;

export function invalidateBattleListCache(): void {
  battlesListCache = null;
}

function parseUtcTimestampMs(raw: unknown): number {
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function isOutdatedBattleClient(versionParam: string | undefined): boolean {
  return versionParam !== OGIRI_BATTLE_CLIENT_VERSION;
}

export async function loadBattleDetail(
  db: OgiriBindings['DB'],
  battleId: string,
  viewerUserId: string
): Promise<OgiriBattleDetail | null> {
  const bRow = await db.prepare(
    `SELECT b.*, p.prompt_text, u.name AS creator_name, u.avatar AS creator_avatar
     FROM ogiri_battles b
     JOIN ogiri_prompts p ON b.prompt_id = p.id
     JOIN users u ON b.created_by = u.id
     WHERE b.id = ?`
  )
    .bind(battleId)
    .first<Record<string, unknown>>();

  if (!bRow) return null;

  const [partRes, ansRes] = await Promise.all([
    db.prepare(
      `SELECT bp.user_id, u.name, u.avatar
       FROM ogiri_battle_participants bp
       JOIN users u ON bp.user_id = u.id
       WHERE bp.battle_id = ?
       ORDER BY bp.joined_at ASC`
    )
      .bind(battleId)
      .all<{ user_id: string; name: string; avatar: string | null }>(),
    db.prepare(
      `SELECT a.*, u.name AS user_name, u.avatar AS user_avatar,
              (SELECT COUNT(*) FROM ogiri_reactions r WHERE r.answer_id = a.id AND r.reaction_type = 'laugh') AS laugh_count,
              CASE WHEN ? != '' THEN
                EXISTS(SELECT 1 FROM ogiri_reactions r2 WHERE r2.answer_id = a.id AND r2.user_id = ? AND r2.reaction_type = 'laugh')
              ELSE 0 END AS user_reacted
       FROM ogiri_answers a
       JOIN users u ON a.user_id = u.id
       WHERE a.battle_id = ?
       ORDER BY a.created_at ASC`
    )
      .bind(viewerUserId, viewerUserId, battleId)
      .all<Record<string, unknown>>(),
  ]);

  const rawAnswers: Array<Record<string, unknown> & { id: string }> = (ansRes.results || []).map(
    (r) => ({ ...r, id: String(r.id) })
  );
  const submittedUserSet = new Set(rawAnswers.map((r) => String(r.user_id)));

  const participants: OgiriBattleParticipant[] = (partRes.results || []).map((p) => ({
    userId: p.user_id,
    userName: p.name,
    userAvatar: p.avatar || '⚡',
    hasSubmitted: submittedUserSet.has(p.user_id),
  }));

  const status = String(bRow.status || 'open') as OgiriBattleStatus;
  const battle: OgiriBattleSummaryItem = {
    battleId: String(bRow.id),
    promptId: String(bRow.prompt_id),
    promptText: String(bRow.prompt_text),
    modeType: bRow.mode_type ? (String(bRow.mode_type) as OgiriTechniqueId) : null,
    genre: String(bRow.genre || 'random') as OgiriGenreId,
    isBlind: Number(bRow.is_blind) === 1,
    status,
    createdBy: String(bRow.created_by),
    creatorName: String(bRow.creator_name || 'メンバー'),
    creatorAvatar: String(bRow.creator_avatar || '⚡'),
    participants,
    submittedCount: rawAnswers.length,
    participantCount: participants.length,
    createdAt: String(bRow.created_at || ''),
    revealedAt: bRow.revealed_at ? String(bRow.revealed_at) : null,
  };

  const isParticipant = participants.some((p) => p.userId === viewerUserId);
  const myAnswer = rawAnswers.find((r) => String(r.user_id) === viewerUserId);
  const hasSubmitted = Boolean(myAnswer);
  const myAnswerText = myAnswer ? String(myAnswer.answer_text || '') : null;

  let nextBattleId: string | null = null;
  let nextBattlePending = false;
  const rawNext = bRow.next_battle_id ? String(bRow.next_battle_id).trim() : '';
  if (rawNext.startsWith('pending:')) {
    const ts = Number(rawNext.split(':')[2]);
    if (Number.isFinite(ts) && Date.now() - ts <= 20_000) {
      nextBattlePending = true;
    }
  } else if (rawNext) {
    const existsNext = await db.prepare('SELECT id FROM ogiri_battles WHERE id = ?')
      .bind(rawNext)
      .first<{ id: string }>();
    if (existsNext) {
      nextBattleId = rawNext;
    }
  }

  // ネタバレ防止: open・集計中(revealing)は他人の回答・点数を一切返さない
  if (status === 'open' || status === 'revealing') {
    return {
      battle, isParticipant, hasSubmitted, myAnswerText,
      votingEntries: [], revealedEntries: [], aiSummary: '',
      topScoreAnswerIds: [], topLaughAnswerIds: [],
      nextBattleId, nextBattlePending,
    };
  }

  const labeled = assignDeterministicLabels(battleId, rawAnswers);

  // 匿名投票フェーズ: 作者名・点数・AIコメントはAPIレベルで一切返さない
  if (status === 'voting') {
    const votingEntries: OgiriBattleVotingEntry[] = labeled.map((r) => ({
      answerId: r.id,
      label: r.label,
      answerText: String(r.answer_text || ''),
      laughCount: Number(r.laugh_count) || 0,
      userReacted: Number(r.user_reacted) === 1,
      isMine: String(r.user_id) === viewerUserId,
    }));
    return {
      battle, isParticipant, hasSubmitted, myAnswerText,
      votingEntries, revealedEntries: [], aiSummary: '',
      topScoreAnswerIds: [], topLaughAnswerIds: [],
      nextBattleId, nextBattlePending,
    };
  }

  // revealed: 全情報を公開
  const revealedEntries: OgiriBattleRevealedEntry[] = labeled.map((r) => ({
    answerId: r.id,
    label: r.label,
    userId: String(r.user_id),
    userName: String(r.user_name || 'メンバー'),
    userAvatar: String(r.user_avatar || '⚡'),
    answerText: String(r.answer_text || ''),
    scoreTotal: Number(r.score_total) || 0,
    primaryScore: r.primary_score !== null ? Number(r.primary_score) : null,
    scoreBreakdown: safeJsonParse<OgiriScoreBreakdown>(String(r.score_breakdown_json), {
      chakuganten: 0, hikyori: 0, nattokukan: 0, hikizan: 0, tango: 0,
    }),
    rank: String(r.rank || ''),
    oneLineComment: String(r.one_line_comment || ''),
    logicAnalysis: String(r.logic_analysis || ''),
    logicTypes: safeJsonParse<OgiriTechniqueId[]>(String(r.logic_types_json), []),
    feedback: safeJsonParse(String(r.feedback_json), []),
    pointsAwarded: Number(r.points_awarded) || 0,
    assistFlag: Number(r.assist_flag) === 1,
    isHallOfFame: Number(r.is_hall_of_fame) === 1,
    scoredModel: String(r.scored_model || ''),
    laughCount: Number(r.laugh_count) || 0,
    userReacted: Number(r.user_reacted) === 1,
    isMine: String(r.user_id) === viewerUserId,
  }));

  const maxScore = Math.max(...revealedEntries.map((e) => e.scoreTotal), -1);
  const maxLaugh = Math.max(...revealedEntries.map((e) => e.laughCount), 0);
  const topScoreAnswerIds = maxScore >= 0
    ? revealedEntries.filter((e) => e.scoreTotal === maxScore).map((e) => e.answerId)
    : [];
  const topLaughAnswerIds = maxLaugh > 0
    ? revealedEntries.filter((e) => e.laughCount === maxLaugh).map((e) => e.answerId)
    : [];

  return {
    battle, isParticipant, hasSubmitted, myAnswerText,
    votingEntries: [], revealedEntries,
    aiSummary: String(bRow.ai_summary || ''),
    topScoreAnswerIds, topLaughAnswerIds,
    nextBattleId, nextBattlePending,
  };
}

export function registerBattleQueryRoutes(
  router: Hono<{ Bindings: OgiriBindings }>
): void {
  /** 1. 対決ルーム一覧（進行中＋直近10件の開票済み） */
  router.get(API_ROUTES.OGIRI_BATTLES, async (c) => {
    try {
      if (isOutdatedBattleClient(c.req.query('v'))) {
        return c.json({ success: false, error: OUTDATED_CLIENT_ERROR }, 426);
      }
      const forceRefresh = c.req.query('refresh') === '1';
      if (!forceRefresh && battlesListCache && Date.now() < battlesListCache.expiresAt) {
        return c.json({ success: true, battles: battlesListCache.battles });
      }

      const [activeRes, revealedRes] = await Promise.all([
        c.env.DB.prepare(
          `SELECT b.*, p.prompt_text, u.name AS creator_name, u.avatar AS creator_avatar
           FROM ogiri_battles b
           JOIN ogiri_prompts p ON b.prompt_id = p.id
           JOIN users u ON b.created_by = u.id
           WHERE b.status IN ('open', 'voting', 'revealing')
             AND (b.status IN ('voting', 'revealing') OR EXISTS (SELECT 1 FROM ogiri_battle_participants bp WHERE bp.battle_id = b.id))
           ORDER BY b.created_at DESC
           LIMIT 20`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT b.*, p.prompt_text, u.name AS creator_name, u.avatar AS creator_avatar
           FROM ogiri_battles b
           JOIN ogiri_prompts p ON b.prompt_id = p.id
           JOIN users u ON b.created_by = u.id
           WHERE b.status = 'revealed'
           ORDER BY COALESCE(b.revealed_at, b.created_at) DESC
           LIMIT 10`
        ).all<Record<string, unknown>>(),
      ]);

      const rows = [...(activeRes.results || []), ...(revealedRes.results || [])];
      if (rows.length === 0) {
        battlesListCache = { battles: [], expiresAt: Date.now() + BATTLE_CACHE_IDLE_TTL_MS };
        return c.json({ success: true, battles: [] });
      }

      const battleIdList = rows.map((r) => String(r.id));
      const placeholders = battleIdList.map(() => '?').join(',');
      const [partsRes, ansRes] = await Promise.all([
        c.env.DB.prepare(
          `SELECT bp.battle_id, bp.user_id, u.name, u.avatar
           FROM ogiri_battle_participants bp
           JOIN users u ON bp.user_id = u.id
           WHERE bp.battle_id IN (${placeholders})
           ORDER BY bp.joined_at ASC`
        )
          .bind(...battleIdList)
          .all<{ battle_id: string; user_id: string; name: string; avatar: string | null }>(),
        c.env.DB.prepare(
          `SELECT battle_id, user_id FROM ogiri_answers WHERE battle_id IN (${placeholders})`
        )
          .bind(...battleIdList)
          .all<{ battle_id: string; user_id: string }>(),
      ]);

      const submittedByBattle = new Map<string, Set<string>>();
      for (const a of ansRes.results || []) {
        const set = submittedByBattle.get(a.battle_id) || new Set<string>();
        set.add(a.user_id);
        submittedByBattle.set(a.battle_id, set);
      }

      const partsByBattle = new Map<string, OgiriBattleParticipant[]>();
      for (const p of partsRes.results || []) {
        const list = partsByBattle.get(p.battle_id) || [];
        const subSet = submittedByBattle.get(p.battle_id);
        list.push({
          userId: p.user_id,
          userName: p.name,
          userAvatar: p.avatar || '⚡',
          hasSubmitted: Boolean(subSet?.has(p.user_id)),
        });
        partsByBattle.set(p.battle_id, list);
      }

      const battles: OgiriBattleSummaryItem[] = rows.map((r) => {
        const bid = String(r.id);
        const participants = partsByBattle.get(bid) || [];
        const subSet = submittedByBattle.get(bid);
        return {
          battleId: bid,
          promptId: String(r.prompt_id),
          promptText: String(r.prompt_text),
          modeType: r.mode_type ? (String(r.mode_type) as OgiriTechniqueId) : null,
          genre: String(r.genre || 'random') as OgiriGenreId,
          isBlind: Number(r.is_blind) === 1,
          status: String(r.status || 'open') as OgiriBattleStatus,
          createdBy: String(r.created_by),
          creatorName: String(r.creator_name || 'メンバー'),
          creatorAvatar: String(r.creator_avatar || '⚡'),
          participants,
          submittedCount: subSet ? subSet.size : 0,
          participantCount: participants.length,
          createdAt: String(r.created_at || ''),
          revealedAt: r.revealed_at ? String(r.revealed_at) : null,
        };
      });

      const nowMs = Date.now();
      const hasRecentActive = (activeRes.results || []).some((r) => {
        const st = String(r.status || 'open');
        return st === 'voting' || st === 'revealing' || nowMs - parseUtcTimestampMs(r.created_at) <= BATTLE_RECENT_ACTIVE_WINDOW_MS;
      });
      battlesListCache = {
        battles,
        expiresAt: nowMs + (hasRecentActive ? BATTLE_CACHE_ACTIVE_TTL_MS : BATTLE_CACHE_IDLE_TTL_MS),
      };

      return c.json({ success: true, battles });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });

  /** 3. 対決ルーム詳細取得（ポーリング用・ステータスに応じたネタバレ制御） */
  router.get(`${API_ROUTES.OGIRI_BATTLES}/:id`, async (c) => {
    try {
      if (isOutdatedBattleClient(c.req.query('v'))) {
        return c.json({ success: false, error: OUTDATED_CLIENT_ERROR }, 426);
      }
      const battleId = c.req.param('id');
      const userId = (c.req.query('user_id') || '').trim();
      const detail = await loadBattleDetail(c.env.DB, battleId, userId);
      if (!detail) {
        return c.json({ success: false, error: '対決ルームが見つかりません' }, 404);
      }
      return c.json({ success: true, detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ success: false, error: msg }, 500);
    }
  });
}
