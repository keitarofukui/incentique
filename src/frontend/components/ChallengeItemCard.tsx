import React, { useState } from 'react';
import { TrainingMenu } from '../types';
import { getYouTubeEmbedUrl } from '../youtube';

interface ChallengeItemCardProps {
  label: string;
  icon: string;
  menus: TrainingMenu[];
  done: boolean;
  canRecord: boolean;
  /** 今日の分は済んでいて、きのうの分としてもう1回記録できる */
  canRescue: boolean;
  menu: TrainingMenu | undefined;
  onSelect: (menuId: string) => void;
  onRecord: (menu: TrainingMenu) => Promise<void>;
}

/** 種目1つ分：動画を開いて見て、そのまま記録する */
export const ChallengeItemCard: React.FC<ChallengeItemCardProps> = ({ label, icon, menus, done, canRecord, canRescue, menu, onSelect, onRecord }) => {
  const [open, setOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const embedUrl = getYouTubeEmbedUrl(menu?.video_url);

  const record = async () => {
    if (saving || !menu) return;
    setSaving(true);
    await onRecord(menu);
    setSaving(false);
  };

  return (
    <div className={`rounded-xl border ${done ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-300'}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full px-3 py-3 flex items-center justify-between gap-2 text-sm font-black text-slate-900">
        <span>{done ? '✅' : icon} {label}</span>
        <span className="text-xs text-sky-800">{open ? '閉じる ▲' : '▶ 動画'}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          {!menu && <p className="text-xs text-slate-700">この種目のメニューが登録されていません。</p>}
          {menus.length > 1 && (
            <select
              aria-label={`${label}のメニュー`}
              value={menu?.id}
              onChange={(e) => onSelect(e.target.value)}
              className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
            >
              {menus.map((m) => <option key={m.id} value={m.id}>{m.menu_name}（{m.default_points}pt）</option>)}
            </select>
          )}
          {embedUrl && (
            <iframe src={embedUrl} title={menu?.menu_name} className="w-full aspect-video rounded-lg" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          )}
        </div>
      )}
      {menu && (canRescue || (canRecord && !done)) && (
        <div className="px-3 pb-3">
          <button type="button" disabled={saving} onClick={record} className={`w-full py-2.5 rounded-xl disabled:opacity-60 text-white keep-white text-sm font-black ${canRescue ? 'bg-orange-700 hover:bg-orange-800' : 'bg-emerald-700 hover:bg-emerald-800'}`}>
            {saving ? '記録中…' : `${canRescue ? '⏰ きのうの分をやりきった！' : 'やりきった！'} +${menu.default_points}pt`}
          </button>
        </div>
      )}
    </div>
  );
};
