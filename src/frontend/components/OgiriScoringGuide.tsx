import React, { useState } from 'react';
import { AlertTriangle, BookOpen, Dumbbell, Sparkles, Trophy, X } from 'lucide-react';

interface OgiriScoringGuideProps {
  onClose: () => void;
}

const SCORE_ITEMS = [
  {
    phase: '① 解剖',
    title: '着眼点とフリの活用（20点）',
    desc: 'お題の暗黙の了解（ベタ）を見抜き、主語・背景・仕組みなど意表を突くパーツをイジれているか。お題の制約から逃げず、複数要素を1フレーズで満たすと高得点。',
  },
  {
    phase: '② 設計',
    title: '最大飛距離（ズレ）（20点）',
    desc: '最初に思いつく「1歩目の連想」を捨てて、2歩目・3歩目の遠い着地へ飛ばせているか（お題と繋がった飛躍が高評価）。',
  },
  {
    phase: '② 設計',
    title: '納得感（論理結合）（20点）',
    desc: '遠くに飛躍していても「お題と確かに繋がっている！」と一瞬で腑に落ちるロジックの強さ。',
  },
  {
    phase: '③ 編集',
    title: '引き算と語順（キレ）（20点）',
    desc: '説明を削ぎ落として読み手の脳内補完に任せ、オチのパワーワードを文末に置けているか。語感・リズムの良さも評価（極短回答でもキレがあれば高評価）。',
  },
  {
    phase: '③ 編集',
    title: '単語の強度（解像度）（20点）',
    desc: '「すごい」「優しい」などの抽象語を避け、映像や手触りが浮かぶ具体語・固有名詞・数字・決定的なセリフを選べているか。',
  },
] as const;

const PENALTY_CAPS = [
  { cause: '誰でも思いつくベタ・1歩目の連想', cap: '最大飛距離は 10点まで' },
  { cause: '「〜だから」「なぜなら」等のくどい説明文', cap: '引き算と語順は 10点まで' },
  { cause: 'お題と無関係な唐突な飛躍', cap: '納得感は 8点まで' },
  { cause: '抽象語・形容詞だけで映像が浮かばない', cap: '単語の強度は 10点まで' },
  { cause: 'お題の制約・フリの前提から逃げている', cap: '着眼点は 8点まで' },
] as const;

const RANK_TIERS = [
  { range: '95〜100点', rank: '殿堂級', pts: '100pt', note: '上限外・殿堂入り可' },
  { range: '90〜94点', rank: '殿堂級', pts: '50pt', note: '上限外・殿堂入り可' },
  { range: '80〜89点', rank: '鮮やか', pts: '10pt', note: '本日初80点+で+10pt' },
  { range: '70〜79点', rank: '良回答', pts: '5pt', note: '' },
  { range: '60〜69点', rank: 'あと一歩', pts: '3pt', note: '' },
  { range: '59点以下', rank: '伸びしろ', pts: '1pt', note: '' },
] as const;

const BASE_DRILLS = [
  {
    title: '① 「1歩目封印」ドリル（連想の深度）',
    aim: '誰でも最初に浮かぶベタ（例：ヒーロー→「強い」「空を飛ぶ」）を強制的に捨て、2歩目・3歩目の連想へ潜る。',
    how: '回答欄の「🔒 1歩目封印モード」をONにして、最初に出た単語を最大3つNGワード登録してから答える。',
  },
  {
    title: '② 「時制・視点スライド」ドリル（切り口）',
    aim: '正面から答えず、時間を前後させたり周囲の小物・他人の目線にズラして独自性を出す。',
    how: '1つのお題で「過去（起きる前の準備）」「未来（終わった後の片付け・反省会）」「小物・背景」「第三者（通行人・家族）」の4枠から探す。',
  },
  {
    title: '③ 「形容詞禁止・1カット変換」ドリル（情景喚起）',
    aim: '「小さい」「弱い」「頼りない」「きつい」などの属性説明を封印し、一発で絵が浮かぶ行動・セリフに変える。',
    how: '例：「頼りない」→「大事な会議中ずっとスマホの占いを見ている」のように具体的な1コマへ変換する。',
  },
] as const;

const TECHNIQUE_DRILLS = [
  { name: '要素の調合・二重掛け', chars: '15〜25字', rule: 'お題の2要素を「1つの慣用句・専門用語」に同時に掛ける' },
  { name: '視点・時制のズラし', chars: '15〜25字', rule: '主語を直接使わず、小物・背景や「終わった後」の視点だけで答える' },
  { name: '語感・リズム・言い換え', chars: '3〜10字', rule: '説明を全カット。体言止めやリズムの良い極短ワードで切る' },
  { name: 'リアリティ・人間観察', chars: '20〜30字', rule: '敬語や日常の会話・細かい生活感のフォーマットでリアルに刺す' },
  { name: '情景喚起・ストーリー圧縮', chars: '20〜25字', rule: '具体的な固有名詞・数字を最低1つ入れ、前後が浮かぶ「1コマ」を描く' },
  { name: '前提の逆転', chars: '15〜25字', rule: 'お題の「当たり前」を1つ言語化し、それを真逆にして答える' },
] as const;

/**
 * 大喜利 AI採点 Ver.2.0 の5項目ルーブリック・減点キャップ・ポイント表を案内する開閉パネル。
 */
export const OgiriScoringGuide: React.FC<OgiriScoringGuideProps> = ({ onClose }) => {
  const [guideTab, setGuideTab] = useState<'rubric' | 'training'>('rubric');

  return (
    <div className="bg-white border border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 animate-fade-in">
      {/* ヘッダー */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>📖 AI採点 Ver.2.0 ＆ 思考トレーニング指南書</span>
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            採点は厳しめ基準です（平均 55〜65点・70点で良回答・80点以上は上位1割・90点以上は殿堂級）。80点以上は上位AIによる最終審査で最終スコアが確定します。
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black flex items-center gap-1 shrink-0 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
          <span>閉じる</span>
        </button>
      </div>

      {/* タブ切替 */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-300">
        <button
          type="button"
          onClick={() => setGuideTab('rubric')}
          className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 ${
            guideTab === 'rubric' ? 'bg-indigo-700 text-white keep-white shadow-sm' : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <span>📊 採点基準・ポイント</span>
        </button>
        <button
          type="button"
          onClick={() => setGuideTab('training')}
          className={`px-2.5 py-2 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 ${
            guideTab === 'training' ? 'bg-fuchsia-700 text-white keep-white shadow-sm' : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <span>🥋 思考トレーニング指南書</span>
        </button>
      </div>

      {guideTab === 'rubric' ? (
        <>

      {/* セクション1: 5つの評価項目 */}
      <div className="space-y-2">
        <div className="text-xs font-black text-indigo-900">
          5つの評価項目（各20点・合計100点）
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SCORE_ITEMS.map((item) => (
            <div
              key={item.title}
              className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 space-y-1"
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-700 text-white keep-white">
                  {item.phase}
                </span>
                <span className="text-xs font-black text-slate-900">{item.title}</span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* セクション2: 減点キャップ */}
      <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 space-y-2">
        <div className="text-xs font-black text-rose-900 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
          <span>伸び悩む原因（減点キャップに注意！）</span>
        </div>
        <ul className="space-y-1 text-[11px] text-slate-800">
          {PENALTY_CAPS.map((item) => (
            <li key={item.cause} className="flex flex-wrap items-baseline gap-1">
              <span>・{item.cause} →</span>
              <strong className="text-rose-800 font-black">{item.cap}</strong>
            </li>
          ))}
        </ul>
      </div>

      {/* セクション3: ランク・獲得ポイント＆ボーナス */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
        <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>ランク・獲得ポイント＆ボーナス</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {RANK_TIERS.map((tier) => (
            <div
              key={tier.range}
              className="p-2 rounded-lg bg-white border border-amber-200 space-y-0.5"
            >
              <div className="text-[11px] font-black text-slate-700">{tier.range}</div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-600">{tier.rank}</span>
                <span className="text-xs font-black font-mono text-amber-800">{tier.pts}</span>
              </div>
              {tier.note && (
                <div className="text-[10px] font-bold text-fuchsia-800">{tier.note}</div>
              )}
            </div>
          ))}
        </div>
        <ul className="text-[11px] text-slate-700 space-y-1 list-disc list-inside leading-relaxed">
          <li>
            型縛りモードで指定の型を決めると <strong className="text-slate-900">+5pt</strong>（1問1回）、その日初の80点以上で <strong className="text-slate-900">+10pt</strong>（1日1回）。
          </li>
          <li>
            89点以下の積み上げは <strong className="text-slate-900">1日最大 200pt</strong>（朝4時区切り）、90点以上は上限外のジャックポットです。
          </li>
          <li>
            書き直しは前回最高点を超えた場合のみ段階差分を付与。同じ・ほぼ同じ回答の連投は0pt、完成文ヒントを見たお題はその場で終了（「次のお題」へ）となります。
          </li>
        </ul>
      </div>
        </>
      ) : (
        <div className="space-y-4">
          {/* 1. 基礎筋トレ */}
          <div className="space-y-2">
            <div className="text-xs font-black text-fuchsia-900 flex items-center gap-1.5">
              <Dumbbell className="w-3.5 h-3.5 text-fuchsia-700 shrink-0" />
              <span>1. 基礎筋トレ（発想のOSを作る3つのドリル）</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {BASE_DRILLS.map((d) => (
                <div key={d.title} className="p-3 rounded-xl bg-fuchsia-50/50 border border-fuchsia-200 space-y-1">
                  <div className="text-xs font-black text-slate-900">{d.title}</div>
                  <p className="text-[11px] text-slate-700 leading-relaxed"><strong>狙い：</strong>{d.aim}</p>
                  <p className="text-[11px] text-fuchsia-950 leading-relaxed"><strong>やり方：</strong>{d.how}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 2. 技法別・目標文字数＆縛りルール */}
          <div className="space-y-2">
            <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
              <span>2. 技法別・型はめトレーニング（目標文字数＆縛りルール）</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {TECHNIQUE_DRILLS.map((t) => (
                <div key={t.name} className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900">{t.name}</span>
                    <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-indigo-700 text-white keep-white shrink-0">
                      {t.chars}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 leading-relaxed">{t.rule}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 3. アプリでの上達ルーティン */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
            <div className="text-xs font-black text-emerald-950">3. このアプリでの上達3ステップ</div>
            <ol className="text-[11px] text-slate-800 space-y-1 list-decimal list-inside leading-relaxed">
              <li><strong>制約を選ぶ：</strong>「発想の型」を1つ指定する（または回答欄の「🔒 1歩目封印モード」をONにする）。</li>
              <li><strong>2歩目を出す：</strong>最初に浮かんだベタ案を頭で捨て、目標文字数を意識して回答を提出する。</li>
              <li><strong>添削で書き直す：</strong>5項目バーと「伸ばしポイント」を見て、「添削を見て書き直す」から記録更新に挑戦！</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
};
