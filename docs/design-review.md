# 設計レビュー結果レポート: 冬休み白ベース・ライトテーマ刷新＆冬休みキャンペーンLP（/winter/）

- 作成日時: 2026-12-09 17:01
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 6fce62b
- トピック: winter-lp-light-theme
- 上流 Artifact: docs/design-spec.md v1.2（対象コミット: 6fce62b）
- トラック: ミドル
- **判定: APPROVED**

## 0. 鮮度検証（§2-2）
- 【実測】`docs/design-spec.md` の対象コミット `6fce62b` と現在の `HEAD`（`6fce62b`）は一致しており、コード乖離はない [EV-1]。

## 1. 無条件差し戻し条件の判定（3周目：変更節のみ再判定 / §2-5）
| # | 条件 | 判定 | 根拠（設計書の該当箇所を引用） |
| :-- | :--- | :--- | :--- |
| 1〜3, 5〜11 | （前回承認項目） | OK / N/A | 前回判定を引き継ぐ（v1.1 レビュー §1 L17-L22）。無条件差し戻し項目は全て確認し、該当なし。 |
| 4 | 受け入れ基準に具体的な検証コマンドがある | **解消 (OK)** | `docs/design-spec.md:L102, L114, L149` で `selection:bg-sky-200 selection:text-slate-950`（15.2:1）および `.bg-cyber-neonCyan.text-slate-950` 等の白文字化（5.93:1）と `AC-4` 検査コマンドを追記済み。 |

## 2. 内容妥当性レビュー（3周目：v1.2 改訂差分）
- 【実測】DR-8（`docs/design-spec.md:L102, L114, L149`）について、`selection:bg-sky-200 selection:text-slate-950` の実測コントラスト比 `15.2:1`、`.bg-cyber-neonCyan.text-slate-950` / `.from-cyber-neonCyan.text-slate-950` / `.from-cyan-500.text-slate-950` / `.to-cyan-400.text-slate-950` 上の `#FFFFFF` on `#0369a1` `5.93:1`、擬似ワイルドカードの明示列挙化、および `AC-4` 検証コマンド追記を確認した [EV-7]。全指摘 DR-1〜8 が解消された。

## 3. 指摘事項 & 改善提案（3周目）
| # | 重大度 | 該当箇所 | 指摘 | 修正案（仕様断片） |
| :--- | :--- | :--- | :--- | :--- |
| 1〜8 | RESOLVED | `§0〜§6` | 初版 DR-1〜7・2周目 DR-8 | v1.1〜v1.2（`docs/design-spec.md:L14-L157`）で全件対応完了。残指摘なし。 |

## 4. 実測による前提検証（読み取り専用）
### [EV-1] リポジトリ状態・diff上限・`public/` アセット・Wrangler 設定
```text
$ date "+%Y-%m-%d %H:%M" && git rev-parse --short HEAD && git branch --show-current && grep -n "GATE_MAX_DIFF_LINES" .gate.config.sh && ls -1 public/
2026-12-09 16:47
6fce62b
main
11:GATE_MAX_DIFF_LINES=400
apple-touch-icon.png
icon-192.png
icon-512.png
icon.svg
manifest.webmanifest

$ grep -rn "html_handling\|auto-trailing-slash" node_modules/wrangler/ 2>/dev/null | head -n 5
node_modules/wrangler/config-schema.json:20:        "html_handling": {
node_modules/wrangler/config-schema.json:23:            "auto-trailing-slash",
```
- 【実測】HEAD は `6fce62b`（`main`）、1コミット差分上限は `400` 行、`public/` に OGP 専用画像はなく `icon-512.png` 等のみ存在、Wrangler の `html_handling` 既定値は `"auto-trailing-slash"` である [EV-1]。

### [EV-2] 連続ボーナス実ロジックと remote D1 `point_rules`
```text
$ nl -ba src/backend/index.ts | sed -n '532,553p'
   532	    let targetMaxStreakBonus = 0;
   533	    let streakMessages: string[] = [];
…(6 行省略)
   536	    if (newLastActionDate === logicalToday && STREAK_MILESTONES.includes(newCurrentStreak) && dailyMultiplier > 0) {
   537	      const b = newCurrentStreak * dailyMultiplier;
   538	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
…(4 行省略)
   542	    if (newLast50ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent50ptStreak) && midMultiplier > 0) {
   543	      const b = newCurrent50ptStreak * midMultiplier;
   544	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
…(4 行省略)
   548	    if (newLast100ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent100ptStreak) && godMultiplier > 0) {
   549	      const b = newCurrent100ptStreak * godMultiplier;
   550	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
```
```text
$ npx wrangler d1 execute quest-db --remote --command "SELECT category, points, description FROM point_rules;"
│ bonus_300pt             │ 50     │ ボーナス・ガチャ倍率を除いた1日の素点が300ptを超えた時の単発ボーナス（0で無効化）                 │
│ bonus_all_category      │ 100    │ 1日でクイズ・インプット・運動・家事・食事の5カテゴリすべてを記録した時の単発ボーナス（0で無効化） │
│ streak_milestones       │ 0      │ 2,3,4,5,6,7,10,14,21,30,50,100,150,200,250,300,365                                                │
│ streak_daily_multiplier │ 10     │ デイリー連続達成時の1日あたり獲得ポイント (日数 × 係数)                                           │
│ streak_mid_threshold    │ 100    │ 中級連続ボーナス判定に必要な1日の素点 (pt)                                                        │
│ streak_mid_multiplier   │ 30     │ 中級連続達成時の1日あたり獲得ポイント (日数 × 係数)                                               │
│ streak_god_threshold    │ 300    │ 神連続ボーナス判定に必要な1日の素点 (pt)                                                          │
│ streak_god_multiplier   │ 100    │ 神連続達成時の1日あたり獲得ポイント (日数 × 係数)                                                 │
…(上位 10 行省略)
```
- 【実測】`updateStreaks` は 3 倍率の合算ではなく `targetMaxStreakBonus` の最大値（`100d` または `30d`）のみをステップアップ支給するため、1日300pt×10日の連続ボーナスは `3,700pt`（計 `12,200pt`）、1日100pt×10日は `1,110pt`（計 `7,110pt`）となる [EV-2]。

### [EV-3] Vite エントリ出力名と `UpdateAvailableBanner.tsx` の正規表現依存
```text
$ grep -n "entryFileNames" node_modules/vite/dist/node/chunks/dep-Dm0c1Wj2.js | head -n 4 && grep -n "index-" src/frontend/components/UpdateAvailableBanner.tsx
46291:        entryFileNames: ssr ? `[name].${jsExt}` : libOptions ? ({ name }) => resolveLibFilename(
46298:        ) : path$b.posix.join(options.assetsDir, `[name]-[hash].${jsExt}`),
49:      const match = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/);
```
- 【実測】Vite 6 の `entryFileNames` は `input` キー名 `[name]` をファイル名に使うため、`input: { main, winter }` は `UpdateAvailableBanner.tsx:L49` の `index-*.js` 一致を壊す [EV-3]。

### [EV-4] 対象ファイルの既存クラス実測（ダーククラス・SVG・`inset-0` 混在）
```text
$ grep -nE "from-slate-9|via-slate-9|bg-black|divide-slate-8|ring-slate-6|text-slate-600|via-white|stroke=\"#1e293b\"|fill=.*#ffffff.*#334155" src/frontend/components/Header.tsx src/frontend/components/PersonalStreakCard.tsx src/frontend/components/TrainingModal.tsx src/frontend/components/DailyChart.tsx src/frontend/components/ActivityInsightsCard.tsx src/frontend/components/WishlistSection.tsx | head -n 16
src/frontend/components/Header.tsx:89:          <span className="font-mono font-black text-xs min-[390px]:text-sm sm:text-xl tracking-tight sm:tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyber-neonCyan via-white to-cyber-neonPurple whitespace-nowrap">
src/frontend/components/Header.tsx:169:                  ? 'bg-slate-800 text-white border border-slate-700 shadow-md font-black ring-2 ring-slate-600'
src/frontend/components/PersonalStreakCard.tsx:175:    <div className="glass-card p-5 sm:p-6 rounded-3xl border-2 border-orange-500/40 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/60 space-y-5 shadow-2xl relative overflow-hidden">
src/frontend/components/PersonalStreakCard.tsx:185:        <div className="grid grid-cols-3 divide-x divide-slate-800/80 bg-slate-950/80 rounded-xl border border-slate-800/90 overflow-hidden">
src/frontend/components/TrainingModal.tsx:366:                <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-slate-700 bg-black shadow-2xl">
src/frontend/components/DailyChart.tsx:458:                stroke="#1e293b"
src/frontend/components/DailyChart.tsx:560:                    fill={isSelected ? '#38bdf8' : pt.data.total > 0 ? '#ffffff' : '#334155'}
src/frontend/components/ActivityInsightsCard.tsx:121:                    <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="14" />
src/frontend/components/WishlistSection.tsx:289:                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent"></div>
…(14 行省略)
```
- 【実測】設計書記載のファイル・行番号は実在するが、`via-white`・`bg-black` 動画枠・`divide-slate-800/80`・`ring-slate-600`・写真上 `inset-0`・44種の濃色グラデーション停止色・199箇所の `text-white` 等、設計書の1行CSSリマップ要約で触れられていない破壊要因が多数存在する [EV-4]。

### [EV-5] WCAG 2.1 コントラスト比実測
```text
$ python3 -c "..." # WCAG relative luminance contrast check
neonCyan(#0284C7) vs #FFFFFF = 4.10:1 | vs #F8FAFC = 3.91:1
neonPurple(#6366F1) vs #FFFFFF = 4.47:1 | vs #0F172A = 4.00:1
gold(#D97706) vs #FFFFFF = 3.19:1 | emerald(#059669) vs #FFFFFF = 3.77:1
border(#CBD5E1) vs #FFFFFF = 1.48:1
white on cyan-500 = 2.43:1 | white on emerald-500 = 2.54:1 | white on amber-500 = 2.15:1
DailyChart/Insights #22d3ee on white = 1.81:1 | Insights #eab308 on white = 1.92:1 | slate-400 on white = 2.56:1
```
- 【実測】設計書の `colors.cyber` 新色、`Header` の `.keep-white` 単色タブ、`ActivityInsightsCard` 円グラフ色、および `text-slate-400` はそのままでは WCAG AA（通常テキスト `4.5:1` / UI境界・図形 `3:1`）を満たさない [EV-5]。

### [EV-6] v1.1 `neonCyan: '#0369A1'` 上の `text-slate-950` / `text-black` コントラスト実測
```text
$ grep -rnE "bg-cyber-neonCyan.*text-slate-950|from-cyber-neonCyan.*text-slate-950|from-cyan-500.*to-blue-600.*text-slate-950|selection:bg-cyber-neonCyan" src/frontend/ index.html
src/frontend/components/PersonalStreakCard.tsx:236: ... from-cyan-500 to-blue-600 ... text-slate-950 ...
src/frontend/components/QuizQuest.tsx:541: ... from-cyber-neonCyan to-cyan-400 text-slate-950 ...
src/frontend/components/LoginSelectScreen.tsx:55: ... from-cyber-neonCyan to-indigo-600 text-slate-950 ...
src/frontend/components/UpdateAvailableBanner.tsx:86: ... bg-cyber-neonCyan ... text-slate-950 ...
index.html:22: ... selection:bg-cyber-neonCyan selection:text-black ...
…(他 12 箇所の bg-cyber-neonCyan text-slate-950 省略)

$ python3 -c "..." # slate-950(#020617) / black(#000) vs #0369A1 / #2563EB / #4F46E5
sky-700 #0369A1: vs slate-950(#020617)=3.40 | vs black(#000)=3.54 | vs white(#FFF)=5.93
blue-600 #2563EB: vs slate-950(#020617)=3.90 | vs white(#FFF)=5.17
indigo-600 #4F46E5: vs slate-950(#020617)=3.21 | vs white(#FFF)=6.29
```
- 【実測】v1.1 の `neonCyan: '#0369A1'` 適用により、既存 16 ボタンと `index.html:L22` が黒紺文字（`3.21:1〜3.90:1`）となり WCAG AA `4.5:1` 未満となる [EV-6]。

### [EV-7] v1.2 DR-8 修正後の WCAG コントラスト実測
```text
$ python3 -c "..." # v1.2 contrast check
slate-950(#020617) on sky-200(#BAE6FD): 15.2
white(#FFFFFF) on #0369a1: 5.93
```
- 【実測】`docs/design-spec.md` v1.2 の `selection:bg-sky-200 selection:text-slate-950`（`15.2:1`）および `#FFFFFF` on `#0369a1`（`5.93:1`）はいずれも WCAG AA（`>=4.5:1`）を満たしている [EV-7]。

## 5. 未確認事項（E-4）
| 未確認項目 | 確認手段 | ブロッカー理由 / 事後対応 |
| :--- | :--- | :--- |
| 変更後ビルド（`dist/winter/index.html` 生成）および `wrangler dev` `/winter` の実 HTTP 応答 | 実装後に `npm run build` および `npx wrangler dev` + `curl -i` / `curl -i -L` を実行 | 現時点は設計レビュー段階（未実装）のため未実行。製造・テスト工程で実測する。 |
| 実ブラウザ描画・フォーカスリング・全30コンポーネントのコントラスト | 実機ブラウザまたは Chrome DevTools MCP による画面確認（G-13） | 未実装かつ本環境で `DevToolsActivePort` 利用不可リスクがあるため、デプロイ後またはテスト工程で確認する。 |

## 6. 品質ゲート実行結果（G-11）
```text
$ /Users/fukuikeitaro/antigravity-agents/scripts/verify.sh design-review
========================================================
 verify.sh  role=design-review  base=HEAD  repo=game
 HEAD=6fce62b  branch=main
========================================================
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
--------------------------------------------------------
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```

## 7. 改訂履歴（差分改訂 / §2-5）
| 版 | 対象 | 変更内容 |
| :--- | :--- | :--- |
| 1.0 | 初版 | `docs/design-spec.md` v1.0 に対し DR-1〜7 を指摘（`REVISION_REQUIRED`） |
| 1.1 | `§1〜§4` | `design-spec.md` v1.1 の DR-1〜7 解消を確認しつつ、新トークン `#0369A1` 起因の `text-slate-950` 16ボタン暗文字回帰（DR-8 / `[EV-6]`）を指摘 |
| 1.2 | `§1〜§4` | `design-spec.md` v1.2 の DR-8 解消を実測確認（`[EV-7]`）し、最終判定を **`APPROVED`** へ更新 |
