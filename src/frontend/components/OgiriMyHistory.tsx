import React, { useCallback, useEffect, useState } from 'react';
import {
  OGIRI_TECHNIQUES,
  OgiriHistoryItem,
  OgiriHistoryStats,
  OgiriScoreBreakdown,
} from '../../shared/ogiriTypes';
import { User } from '../types';
import { fetchOgiriHistory, publishOgiriHallOfFame } from './ogiriApi';
import { AlertCircle, ChevronDown, ChevronUp, Crown, RefreshCw, Sparkles } from 'lucide-react';

interface OgiriMyHistoryProps {
  currentUser: User;
  onOpenHallOfFame: () => void;
  onPublishedHallOfFame: () => void;
}

const SCORE_ITEMS: Array<{ key: keyof OgiriScoreBreakdown; label: string }> = [
  { key: 'chakuganten', label: '着眼点とフリの活用' },
  { key: 'hikyori', label: '最大飛距離（ズレ）' },
  { key: 'nattokukan', label: '納得感（論理結合）' },
  { key: 'hikizan', label: '引き算と語順（キレ）' },
  { key: 'tango', label: '単語の強度（解像度）' },
];

const TECHNIQUE_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t]));

function formatJst(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return iso.slice(0, 16);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) + 9, Number(m[5])));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

export const OgiriMyHistory: React.FC<OgiriMyHistoryProps> = ({
  currentUser,
  onOpenHallOfFame,
  onPublishedHallOfFame,
}) => {
  const [items, setItems] = useState<OgiriHistoryItem[]>([]);
  const [stats, setStats] = useState<OgiriHistoryStats>({ totalCount: 0, avgScore: 0, bestScore: 0, count80Plus: 0 });
  const [sort, setSort] = useState<'recent' | 'score'>('recent');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchOgiriHistory({ userId: currentUser.id, sort, limit: 50 });
      setItems(data.items);
      setStats(data.stats);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '回答履歴の取得に失敗しました');
    } finally {
      setLoading(false);
    }
  }, [currentUser.id, sort]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handlePublishHof = async (answerId: string) => {
    if (publishingId) return;
    setPublishingId(answerId);
    setErrorMsg('');
    try {
      await publishOgiriHallOfFame(answerId, currentUser.id);
      setItems((prev) => prev.map((it) => (it.answerId === answerId ? { ...it, isHallOfFame: true } : it)));
      onPublishedHallOfFame();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '殿堂入りへの掲載に失敗しました');
    } finally {
      setPublishingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: '累計回答', val: `${stats.totalCount} 回`, cls: 'text-slate-900', sub: '' },
          { label: '平均スコア', val: `${stats.avgScore} 点`, cls: 'text-indigo-800', sub: '' },
          {
            label: '自己ベスト',
            val: `${stats.bestScore} 点`,
            cls: 'text-fuchsia-800',
            sub: (stats.assistBestScore || 0) > stats.bestScore ? `参考: ${stats.assistBestScore}点` : '',
          },
          { label: '80点以上', val: `${stats.count80Plus} 回`, cls: 'text-amber-800', sub: '' },
        ].map((c) => (
          <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-3 text-center shadow-sm">
            <div className="text-[11px] font-bold text-slate-500">{c.label}</div>
            <div className={`text-lg font-black font-mono ${c.cls}`}>{c.val}</div>
            {c.sub && <div className="text-[10px] font-bold text-amber-800 font-mono">{c.sub}</div>}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-300 gap-1">
          {([
            { id: 'recent', label: '🕒 新着順' },
            { id: 'score', label: '🏆 高得点順' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSort(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                sort === tab.id ? 'bg-fuchsia-700 text-white keep-white shadow-sm' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={loadHistory}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-black text-slate-700 hover:bg-slate-50 flex items-center gap-1 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>更新</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={loadHistory} className="px-2.5 py-1 rounded-lg bg-rose-700 text-white keep-white shrink-0">
            再試行
          </button>
        </div>
      )}

      {!loading && items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-600 font-bold">
          まだ回答履歴がありません。「🎯 ひとりで挑む」や「⚔️ 家族対決」で答えてみよう！
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isOpen = expandedId === item.answerId;
            return (
              <div key={item.answerId} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : item.answerId)}
                  aria-expanded={isOpen}
                  className="w-full p-3.5 sm:p-4 text-left hover:bg-slate-50 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-xs font-black font-mono ${
                          item.assistFlag
                            ? 'bg-slate-100 text-slate-700 border border-slate-300'
                            : 'bg-fuchsia-100 text-fuchsia-900'
                        }`}
                      >
                        {item.scoreTotal}点（{item.rank}）
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[11px] font-black font-mono ${item.pointsAwarded > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'}`}>
                        +{item.pointsAwarded}pt
                      </span>
                      {item.isHallOfFame && <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-black">🏆 殿堂</span>}
                      {item.battleId && <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-black">⚔️ 対決</span>}
                      {item.assistFlag && <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-bold">📝 参考記録（アシスト有）</span>}
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono flex items-center gap-1 shrink-0">
                      {formatJst(item.createdAt)}
                      {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 font-bold">お題：{item.promptText}</div>
                  <div className="text-sm font-black text-slate-900">「{item.answerText}」</div>
                </button>

                {isOpen && (
                  <div className="px-3.5 pb-4 sm:px-4 pt-3 border-t border-slate-200 bg-slate-50/70 space-y-3 text-xs">
                    {item.oneLineComment && (
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-0.5">
                        <div className="font-black text-slate-700">💬 AIの一言講評</div>
                        <p className="text-slate-800 leading-relaxed">{item.oneLineComment}</p>
                      </div>
                    )}
                    {item.logicAnalysis && (
                      <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-black text-indigo-900">🧩 ロジック解剖</span>
                          <div className="flex flex-wrap gap-1">
                            {item.logicTypes.map((tid) => (
                              <span key={tid} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white border border-indigo-200 text-[10px] font-bold text-indigo-800">
                                <Sparkles className="w-2.5 h-2.5" />
                                {TECHNIQUE_MAP.get(tid)?.shortName || tid}
                              </span>
                            ))}
                          </div>
                        </div>
                        <p className="text-slate-800 leading-relaxed">{item.logicAnalysis}</p>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SCORE_ITEMS.map(({ key, label }) => {
                        const val = item.scoreBreakdown[key] || 0;
                        const pct = Math.round((val / 20) * 100);
                        return (
                          <div key={key} className="p-2 rounded-xl bg-white border border-slate-200 space-y-1">
                            <div className="flex justify-between font-bold">
                              <span className="text-slate-700">{label}</span>
                              <span className="font-mono text-slate-900">{val}/20</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {item.feedback.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 space-y-1.5">
                        <div className="font-black text-sky-900">✏️ 伸ばしポイント</div>
                        {item.feedback.map((fb, idx) => (
                          <div key={idx} className="bg-white border border-sky-200 rounded-lg p-2 space-y-0.5">
                            <div className="font-black text-sky-900">{fb.item}（{fb.score}/20点）</div>
                            <p className="text-slate-800">{fb.advice}</p>
                          </div>
                        ))}
                        {item.betaExample && <p className="text-[11px] text-slate-700 font-bold">💡 1歩目対比: {item.betaExample}</p>}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                      <span className="text-[11px] text-slate-500 font-mono">採点モデル: {item.scoredModel}</span>
                      {item.assistFlag ? (
                        <span className="text-[11px] font-bold text-amber-900">
                          ※ヒント閲覧後の参考記録のため、自己ベスト・殿堂入り対象外です
                        </span>
                      ) : item.scoreTotal >= 90 && (
                        item.isHallOfFame ? (
                          <button type="button" onClick={onOpenHallOfFame} className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white keep-white font-black text-xs flex items-center gap-1">
                            <Crown className="w-3.5 h-3.5" /> 殿堂入り済み
                          </button>
                        ) : (
                          <button type="button" onClick={() => handlePublishHof(item.answerId)} disabled={publishingId === item.answerId} className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white keep-white font-black text-xs flex items-center gap-1 disabled:opacity-50">
                            <Crown className="w-3.5 h-3.5" /> {publishingId === item.answerId ? '掲載中...' : '殿堂に飾る'}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
