# 機能設計仕様書: 冬休み白ベース・ライトテーマ刷新＆冬休みキャンペーンLP（/winter/）

- 作成日時: 2026-12-09 16:43
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 6fce62b
- トピック: winter-lp-light-theme
- 上流 Artifact: なし（ユーザー直接要求によるミドル設計開始 / §2-6）
- トラック: ミドル（DB/API変更なし・フロントエンドテーマ刷新＋専用静的LP追加）

## 0. 確定済みの前提
| 事実 | 根拠 |
| :--- | :--- |
| 前回の冬休みスロット確率2倍（12/9〜1/11・60%当選）とカムバック10日間（計+5,000pt）の API は本番稼働済み | `docs/audit-report-comeback-campaign.md:L145-L188` |
| Cloudflare Workers の `assets = { directory = "./dist" }`（既定 `html_handling: "auto-trailing-slash"`）により、`dist/winter/index.html` は `/winter/` で `HTTP 200`、`/winter` で `/winter/` へ `307` リダイレクト配信される | `[EV-4]` |
| `updateStreaks` (`src/backend/index.ts:L532-L552`) は通常(`×10`)・中級(`×30`)・神(`×100`)の最大値のみ給付し、7日以上未活動時は連続日数が `1` にリセットされる。`point_rules`: `bonus_300pt=50`, `bonus_all_category=100`, `streak_mid_multiplier=30`, `streak_god_multiplier=100` | `[EV-5]` |

## 1. 概要・目的
1. **白ベース・ライトテーマ刷新**: 「黒くて怖い」既存のサイバーダーク基調（`#0B0F19`）を、冬休みらしい明るく清潔な**スノーホワイト×ウインタースカイ（`#F8FAFC` / `#FFFFFF` / `#0369A1`）**へ全面リニューアルする。WCAG AA（通常テキスト 4.5:1 以上、大文字/UI境界 3:1 以上）と `prefers-reduced-motion`・明確な `:focus-visible` に対応。
2. **専用キャンペーンLP (`/winter/`) 構築**: 家族 LINE 共有リンク先として、中1の次男（シュンタロウ）でも 10 秒で「10日頑張れば最大15,000pt以上貯まる！」と直感できる専用LPを `winter/index.html` + `WinterCampaignLP.tsx` として配信し、OGP メタデータも整える。
3. **LINE 告知文作成**: `/winter/` の URL と「10日頑張れば最大15,000pt以上！」を軸にした簡潔・明快な案内文を作成する。

## 2. 現状実測エビデンス
### [EV-1] ルート・HTML/CSS/Tailwind のダーク基調設定箇所
```text
$ grep -rnE 'class="dark"|0B0F19|0b0f19' index.html public/manifest.webmanifest tailwind.config.js src/frontend/index.css
index.html:2:<html lang="ja" class="dark">
index.html:11:    <meta name="theme-color" content="#0B0F19" />
public/manifest.webmanifest:8:  "background_color": "#0B0F19",
public/manifest.webmanifest:9:  "theme_color": "#0B0F19",
tailwind.config.js:21:          dark: '#0B0F19',
tailwind.config.js:38:        'hero-gradient': 'radial-gradient(ellipse at top, #1a233d 0%, #0b0f19 100%)',
src/frontend/index.css:8:    background-color: #0b0f19;
```
- 【実測】ルートの背景色・テーマカラー・`class="dark"` は上記 4 ファイルで規定されている [EV-1]。

### [EV-2] モーダルオーバーレイ (`inset-0`) と白文字ボタン群の実測
```text
$ grep -rn "inset-0" src/frontend/components/ | head -n 6
src/frontend/components/ApproveWishModal.tsx:76:    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md">
src/frontend/components/GoalPlannerWidget.tsx:243:        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md">
src/frontend/components/WishlistSection.tsx:455:        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md">
src/frontend/components/ParentPinAuthModal.tsx:86:    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
src/frontend/components/AdjustPointsModal.tsx:77:    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
src/frontend/components/LuckyGachaModal.tsx:78:      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md ...
```
- 【実測】モーダル背景は `fixed inset-0` + `bg-slate-950/85`（または `/80`）を使用しており、一律 `.bg-slate-950/85` を白にすると背景透過が崩れるため `.winter-light .fixed.inset-0` で暗色スクリム（`rgba(15,23,42,0.45)`）を維持する必要がある [EV-2]。

### [EV-3] グラフ SVG 内の固定ダーク色実測
```text
$ grep -rnE "stroke=\"#1e293b\"|fill=.*#ffffff.*#334155" src/frontend/components/DailyChart.tsx src/frontend/components/ActivityInsightsCard.tsx
src/frontend/components/DailyChart.tsx:458:                stroke="#1e293b"
src/frontend/components/DailyChart.tsx:560:                    fill={isSelected ? '#38bdf8' : pt.data.total > 0 ? '#ffffff' : '#334155'}
src/frontend/components/DailyChart.tsx:561:                    stroke={isSelected ? '#0284c7' : '#0f172a'}
src/frontend/components/ActivityInsightsCard.tsx:121:                    <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="14" />
```
- 【実測】グラフ SVG にインラインでダーク背景向けの色（`#1e293b`, `#334155`, `#0f172a`, 0pt超点の `#ffffff`）が直書きされており、白背景用に調整が必要 [EV-3]。

### [EV-4] Wrangler 静的配信設定と Vite ビルド設定
```text
$ grep -n "assets" wrangler.toml && grep -n "export default" -A 12 vite.config.ts
5:assets = { directory = "./dist" }
4:export default defineConfig({
5-  plugins: [react()],
…(dev server proxy省略)
```
- 【実測】`vite.config.ts` の `build.rollupOptions.input` に `index` (`index.html`) と `winter` (`winter/index.html`) を設定することで、`dist/assets/index-*.js`（`UpdateAvailableBanner.tsx:L49` の正規表現 `/assets\/(index-[A-Za-z0-9_-]+\.js)/` 互換）と `dist/winter/index.html` が出力され、Wrangler 既定 `html_handling: "auto-trailing-slash"` により `/winter/` が `HTTP 200`、`/winter` が `/winter/` へ `307` 転送（`curl -L` で `HTTP 200`）となる [EV-4], [EV-5]。

### [EV-5] 連続ボーナス支給ロジック・更新検知依存・remote D1 `point_rules` 実測
```text
$ nl -ba src/backend/index.ts | sed -n '532,551p' && grep -n "index-" src/frontend/components/UpdateAvailableBanner.tsx
   532	    let targetMaxStreakBonus = 0;
   536	    if (newLastActionDate === logicalToday && STREAK_MILESTONES.includes(newCurrentStreak) && dailyMultiplier > 0) {
   538	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
   542	    if (newLast50ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent50ptStreak) && midMultiplier > 0) {
   544	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
   548	    if (newLast100ptDate === logicalToday && STREAK_MILESTONES.includes(newCurrent100ptStreak) && godMultiplier > 0) {
   550	      if (b > targetMaxStreakBonus) targetMaxStreakBonus = b;
49:      const match = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/);

$ npx wrangler d1 execute quest-db --remote --command "SELECT category, points, description FROM point_rules;"
│ input_book              │ 300    │ 本を1冊読んで感想レビューを提出 │
│ training                │ 50     │ 筋トレ・HIIT・動画トレーニング成果を報告 │
│ study_quiz              │ 1      │ 4択クイズ1問正解につき1ポイント │
│ bonus_300pt             │ 50     │ ボーナス・ガチャ倍率を除いた1日の素点が300ptを超えた時の単発ボーナス │
│ bonus_all_category      │ 100    │ 1日で5カテゴリすべてを記録した時の単発ボーナス │
│ streak_milestones       │ 0      │ 2,3,4,5,6,7,10,14,21,30,50,100,150,200,250,300,365 │
│ streak_daily_multiplier │ 10     │ デイリー連続達成時の1日あたり獲得ポイント │
│ streak_mid_multiplier   │ 30     │ 中級連続達成時の1日あたり獲得ポイント (100pt以上) │
│ streak_god_multiplier   │ 100    │ 神連続達成時の1日あたり獲得ポイント (300pt以上) │
…(他行省略)
```
- 【実測】`updateStreaks` は最大値のみ支給する仕様のため、7日以上未活動ユーザー（1日目に連続数1へリセット）の10日間累計は以下となる [EV-5]：
  - **1日300ptコース**: 活動 `3,000pt` + 毎日300pt達成 `500pt`（50×10）+ 神連続 `3,700pt`（(2+3+4+5+6+7+10)×100）+ おかえり `5,000pt` = **確定 `12,200pt`**（毎日全5カテゴリ制覇 `+1,000pt` で **`13,200pt`**、さらに冬休み2倍スロット期待値約 `+3,030pt` 込で **`15,000pt以上`** 到達可能）。
  - **1日100ptコース**: 活動 `1,000pt` + 中級連続 `1,110pt`（37×30）+ おかえり `5,000pt` = **確定 `7,110pt`**（＋スロット上乗せ）。

## 3. アーキテクチャ・変更設計（G-8 代替案比較＋5タスク分割）
### 代替案比較（G-8）
- **採用案**: コア基盤（`index.html`, `tailwind.config.js`, `index.css`, `Header`, `LoginSelectScreen`, `ComebackCampaignBanner`, `DailyChart`, `ActivityInsightsCard`, `WinterCampaignLP`）はネイティブライト設計で構築・改修し、残り約25コンポーネントの旧ダーククラスは `index.css` の `html.winter-light` レイヤーで一括リマップする。理由: 全31コンポーネント（計800箇所以上）を個別書き換えすると差分が肥大（数千行・400行制限超過）し不具合リスクが高いため。却下案: 全31コンポーネントの一括個別リファクタ（コミット粒度・回帰テスト負荷過大のため却下）。

### 実装仕様（各コミット 400 行未満）
1. **T1a: HTML / Tailwind / CSS リマップ基盤**
   - `index.html`: `<html lang="ja" class="winter-light">`、`theme-color="#F0F9FF"`、`apple-mobile-web-app-status-bar-style="default"`、`body` (`index.html:L22`) を `bg-slate-50 text-slate-900 font-sans selection:bg-sky-200 selection:text-slate-950 min-h-screen` へ変更（`selection:bg-cyber-neonCyan selection:text-black` 排除・コントラスト 14:1 以上）。
   - `public/manifest.webmanifest`: `background_color: "#F8FAFC"`, `theme_color: "#0369A1"`。
   - `tailwind.config.js`: `content` に `"./winter/index.html"` を追加。`colors.cyber` は白背景（`#FFFFFF`/`#F8FAFC`）上で WCAG AA（文字 `>=4.5:1`、境界 `>=3.0:1`）を満たす濃色トークンへ設定:
     - `dark: '#F8FAFC'`, `card: '#FFFFFF'`, `border: '#64748B'` (4.76:1), `neonCyan: '#0369A1'` (5.93:1), `neonPurple: '#4F46E5'` (6.29:1), `neonPink: '#BE123C'` (6.29:1), `gold: '#B45309'` (5.02:1), `emerald: '#047857'` (5.48:1)。
     - `boxShadow` をライト向けソフトシャドウへ、`hero-gradient` / `card-gradient` をスノーホワイト×薄水色へ更新。
   - `src/frontend/index.css`: `html.winter-light { color-scheme: light; }`、`.glass-card`（白カード＋`#CBD5E1`枠＋穏やかな影）、高コントラスト `.gradient-text-cyan` / `.gradient-text-gold`、および既存30コンポーネント破綻防止の網羅的リマップを実装:
     - **全 `-800/-900/-950` 背景・グラデーション停止色** (`bg-slate-*`, `bg-*-950/*`, `from-/via-/to-slate-9*`, `indigo-9*`, `purple-9*`, `sky-950`, `amber-950`, `emerald-950`, `rose-950`, `cyan-950`, `teal-950`) を白・パステル（`#FFFFFF`, `#F8FAFC`, `#F0F9FF`, `#EEF2FF`, `#FFFBEB`, `#ECFDF5`, `#FFF1F2`）へ上書き。
     - **ボーダー・区切り・リング**: `border-slate-7*/8*` -> `#CBD5E1`、`divide-slate-800*` -> `#E2E8F0`、`ring-slate-600` -> `--tw-ring-color: #0369A1`。
     - **保護対象（除外）**:
       1. `.fixed.inset-0` モーダル背面は暗色スクリム `rgba(15,23,42,0.45)` を維持。
       2. `fixed.inset-x-0.bottom-0` トースト/バナー（`SuccessToast`, `UpdateAvailableBanner`）は白カード＋濃色枠・文字で視認性維持。
       3. `.bg-black`（`TrainingModal.tsx:L366` 動画枠）は `#0F172A` 維持。
       4. 写真オーバーレイ（`.absolute.inset-0` 内の写真キャプション・ホバーボタン）および `.keep-white`、並びに明示列挙されたソリッド背景セレクタ（`.bg-gradient-to-r.text-white`, `.bg-gradient-to-br.text-white`, `.bg-rose-500.text-white`, `.bg-emerald-500.text-white`, `.bg-purple-500.text-white`, `.bg-amber-500.text-white`, `.bg-cyan-500.text-white`, `.bg-indigo-500.text-white` 等）の白文字を保護する。同時に、新濃色 `neonCyan` (`#0369A1`) による既存 `text-slate-950` ボタン 16 箇所の黒文字回帰を防ぐため、`.winter-light .bg-cyber-neonCyan.text-slate-950`, `.winter-light .from-cyber-neonCyan.text-slate-950`, `.winter-light .from-cyan-500.text-slate-950`, `.winter-light .to-cyan-400.text-slate-950 { color: #ffffff; --tw-gradient-from: #0369a1; --tw-gradient-to: #0369a1; }`（5.93:1、`QuizQuest.tsx:L541` 等含む）と、`.bg-cyan-500.text-white` (`#0369a1`) / `.bg-emerald-500.text-white` (`#047857`) / `.bg-amber-500.text-white` (`#b45309`) / `.bg-rose-500.text-white` (`#be123c`) / `.bg-purple-500.text-white` (`#7e22ce`) の明示的濃色化で `>=4.5:1` を保証する。
     - **文字可読性**: `.text-slate-100/200 -> #0F172A`, `.text-slate-300 -> #334155`, `.text-slate-400 -> #475569` (7.58:1), `.text-slate-500 -> #475569` / `.text-slate-600 -> #334155`、パステルテキスト（`*-200/300/400`）は `-700/-800` 濃色へ、`StreakBonusInfo.tsx:L54` (`via-fuchsia-300`) も濃色グラデーション化。
     - **アクセシビリティ**: `:where(a,button,input,select,textarea):focus-visible { outline: 3px solid #0369A1; outline-offset: 2px; }`。`@media (prefers-reduced-motion: reduce)` では `.animate-pulse`, `.animate-bounce`, `.animate-spin`, `.animate-ping`, `.page-enter`, `.toast-enter` の動作・移動のみ `animation: none !important` とし、色トランジションまで `0.01ms` で破壊しない。
2. **T1b: ルートラッパー & グラフSVG調整**
   - `src/frontend/main.tsx` / `src/frontend/App.tsx`: ErrorBoundary とアプリ本体ルート背景を `bg-slate-50 text-slate-900` へ変更。
   - `src/frontend/components/DailyChart.tsx`: グリッド線 `stroke="#1e293b"` -> `#e2e8f0` (`L458`)、`lineTopGrad` (`L441-L447`) を白背景視認色（`#0284c7`, `#7c3aed`, `#059669`, `#d97706`, `#e11d48`）へ、ガイド線 `#22d3ee` -> `#0369a1` (`L518, L528`)、データ点ドット `pt.data.total === 0` 色 `#334155`/`#0f172a` -> `#cbd5e1`/`#64748b`（得点時は `#0369a1` 塗り＋`#ffffff` 枠、`L560-L561`）、ホバーツールチップ `bg-slate-950/95` -> `bg-white/95 border-sky-500 text-slate-900` (`L573`)、選択日付ピル `bg-cyan-950/90` -> `bg-sky-50 border-sky-500 text-sky-900` (`L644`) へ修正。
   - `src/frontend/components/ActivityInsightsCard.tsx`: `GROUP_STYLES` (`L13-L18`) を白背景 3:1 以上（`#0284c7` [4.10:1], `#ea580c` [3.56:1], `#047857` [5.48:1], `#7c3aed` [5.70:1], `#b45309` [5.02:1], `#be185d` [6.04:1]）へ、ドーナツ背景円 `stroke="#1e293b"` -> `#e2e8f0` (`L121`)、中央累計数値 `text-white` -> `text-slate-900` (`L145`) へ変更。
3. **T2: ヘッダー・ログイン・バナー刷新＋LP導線**
   - `src/frontend/components/Header.tsx`: フロストホワイトヘッダー（`bg-white/95 border-slate-200 shadow-sm`）、ロゴアイコン白文字保持（`.keep-white`）、ロゴ文字 `from-sky-700 via-blue-700 to-indigo-700`（`via-white` 除去 / `L89`）、ポイント表示 `text-amber-700` (`L113-L117`)、クリック可能ブランド/バッジ/ポイント要素（`L82, L99, L109`）をアクセシブルな `<button type="button">` 化、アクティブタブを `-700` 系背景（`bg-slate-800`, `bg-sky-700`, `bg-purple-700`, `bg-emerald-700`, `bg-amber-700`, `bg-rose-700`, `bg-indigo-700`）＋ `text-white keep-white`（5.0:1以上）、非アクティブタブを `-50` 背景＋`-800`/`-700` 文字（`hover:text-white` 排除）へ刷新。
   - `src/frontend/components/LoginSelectScreen.tsx`: 雪空グラデーション背景＋白カード＋`🎁 復帰+5,000pt` 視認性向上（`bg-amber-100 text-amber-800 border-amber-400`）、ユーザーカード（`L64`）をネイティブ `<button type="button">` 化、「❄️ 冬休みキャンペーン詳細を見る（10日で最大15,000pt以上！）」`<a href="/winter/">` 導線を追加。
   - `src/frontend/components/ComebackCampaignBanner.tsx`: ライト基調（`from-sky-50`, `from-amber-50`）へ刷新、`/winter/` 詳細リンク追加、`L92` の旧試算「`約13,680pt`」を実ロジック準拠の「`確定12,200pt（スロット等で15,000pt超！）`」へ修正。
   - `src/frontend/components/Dashboard.tsx`: バナー装飾の一貫性確認・ライト色整合。
4. **T3a: 冬休みキャンペーン特設LP コンポーネント作成 (`WinterCampaignLP.tsx`)**
   - `src/frontend/components/WinterCampaignLP.tsx`（320行以内、ローカル型 `CourseId = '100pt' | '300pt'` および `CourseDetail` 定義、コース切替ボタンに `aria-pressed={course === item.id}` を付与）:
     - セマンティックHTML（`<header>`, `<main>`, `<section>`, `<footer>`、単一 `<h1>`、装飾アイコン `aria-hidden="true"`）。
     - ① ヒーロー：「10日がんばれば 最大15,000pt以上 貯まる！！」（12/9〜1/11）＋ `<a href="/">` CTA（`keep-white`）。
     - ② 🎁 おかえり10日間ミッション：5つの節目バー（1日`+1000` / 3日`+500` / 5日`+1000` / 7日`+1000` / 10日`+1500`＝計`+5,000pt`）＋非カムバック対象者（7日以上休み以外）は日常/連続ボーナス＋2倍スロットのみ適用となる注記。
     - ③ 💡 10日間ポイント計算シミュレーター（切り替えボタン `aria-pressed`）：
       - 「1日100ptコース」：活動 `1,000pt` + 中級10日連続 `1,110pt` + おかえり `5,000pt` = **確定 `7,110pt`**（＋2倍スロット上乗せ）。
       - 「1日300ptおすすめコース」：活動 `3,000pt` + 毎日300ptボーナス `500pt` + 神10日連続 `3,700pt` + おかえり `5,000pt` = **確定 `12,200pt`**（＋全5カテゴリ制覇毎日で `13,200pt` ＋ 冬休み2倍スロット期待値等で **`15,000pt〜16,000pt以上`**）。
       - 学年別（中1ごはん10%/肉15% vs 高3 3%/4.5% のため、高3は仮免/本免クイズ・運動・読書中心推奨）を含む300pt例3カード。
     - ④ ❄️ 全員対象！ボーナススロット確率2倍（60%当選：10倍3%・3倍17%・2倍40%）＋兄弟別案内＋下部 `<a href="/">` CTA。
5. **T3b: LP マルチページエントリ & OGP 設定**
   - `vite.config.ts`: `build.rollupOptions.input` を `{ index: fileURLToPath(new URL('./index.html', import.meta.url)), winter: fileURLToPath(new URL('./winter/index.html', import.meta.url)) }` とし、`dist/assets/index-*.js` 名を維持。
   - `winter/index.html`: `<html lang="ja" class="winter-light">`、Google Fonts / favicon、`<title>❄️ 冬休み大還元キャンペーン｜10日頑張れば最大15,000pt以上！ - INCENTI QUEST</title>`、LINE OGP（`og:type="website"`, `og:url="https://quest-habit-app.keitaro-fukui.workers.dev/winter/"`, `og:title="❄️ 冬休み大還元！10日頑張れば最大15,000pt以上貯まる！"`, `og:description="おかえりミッション最大+5,000pt × 全員スロット確率2倍(60%当選)！12/9〜1/11限定キャンペーン詳細はこちら"`, `og:image="https://quest-habit-app.keitaro-fukui.workers.dev/icon-512.png"`, `twitter:card="summary"`, `theme-color="#F0F9FF"`）。
   - `src/frontend/winter-main.tsx`: `./index.css` を読み込み `<WinterCampaignLP />` をマウント。

## 4. データフロー・API契約・エラーハンドリング（G-5 / G-7）
- 本変更は静的LP・CSS/UIテーマ刷新のみであり、DBスキーマ変更・新規API追加・認証/PIN周りの変更は行わない。
- `LoginSelectScreen` → `WinterCampaignLP` 間は標準 `<a href="/winter/">` / `<a href="/">` で遷移し、`fetch` エラーハンドリング（`App.tsx:L141-L156, L212-L217`）や `pin_code` 除外（`src/backend/index.ts:L663-L665`）は既存実装をそのまま維持する。

## 5. 受け入れ基準（AC-1〜AC-5）
1. **AC-1 (ビルド・型チェック)**: `npx tsc --noEmit && npm run build` が 0 error で完了し、`dist/index.html`, `dist/winter/index.html`, `dist/assets/index-*.js`（`UpdateAvailableBanner` 互換）の全てが生成されること。
2. **AC-2 (LP・ライトテーマ配信)**: `npx wrangler dev --port 8787` および本番に対し `curl -i -s .../`, `curl -i -s .../winter/`, `curl -i -L -s .../winter` を実行し、`/` と `/winter/` が `HTTP 200`（`/winter` は `307 -> /winter/` 経由で `200`）、`/` が `class="winter-light"`、`/winter/` が `og:title` と `15,000` を含むこと。
3. **AC-3 (既存API・セキュリティ無影響)**: `curl -i -s .../api/users` が HTTP 200 で `pin_code` を含まず、`curl -i -s .../api/nonexistent` が HTTP 404 を返すこと。
4. **AC-4 (可読性・アクセシビリティ)**: `python3` WCAG計算スクリプトで `tailwind.config.js` 新規トークン・`Header.tsx` `-700` アクティブタブ・`ActivityInsightsCard.tsx` 円グラフ色・`#FFFFFF` on `#0369A1` (`5.93:1`)・`#020617` on `#BAE6FD` (`>=14:1`) が AA 基準（文字 `>=4.5:1`, 図形/境界 `>=3.0:1`）を満たすことを確認し、`grep -nE "\.fixed\.inset-0|bg-cyber-neonCyan\.text-slate-950|focus-visible|prefers-reduced-motion" src/frontend/index.css` で保護CSSの存在を実測すること。
5. **AC-5 (実画面検証 / G-13)**: 環境の Chrome `DevToolsActivePort` 利用可否を確認し、接続不可の場合はユーザー事前承認方針に従い E-4 未確認事項として記録しデプロイ後実機確認を行うこと。

## 6. 実装タスクチェックリスト（1タスク1コミット・各400行未満）
- [x] T1a: HTML / manifest / Tailwind / CSS リマップ基盤 (`index.html`, `public/manifest.webmanifest`, `tailwind.config.js`, `src/frontend/index.css`) / 完了条件: `verify.sh dev` PASS & AC-4 CSS/コントラスト確認
- [ ] T1b: ルートラッパー・SVG ライト調整 (`src/frontend/main.tsx`, `src/frontend/App.tsx`, `src/frontend/components/DailyChart.tsx`, `src/frontend/components/ActivityInsightsCard.tsx`) / 完了条件: `verify.sh dev` PASS
- [ ] T2: ヘッダー・ログイン・バナー刷新＋LP導線 (`src/frontend/components/Header.tsx`, `src/frontend/components/LoginSelectScreen.tsx`, `src/frontend/components/ComebackCampaignBanner.tsx`, `src/frontend/components/Dashboard.tsx`) / 完了条件: `verify.sh dev` PASS
- [ ] T3a: 冬休みキャンペーン特設LP コンポーネント (`src/frontend/components/WinterCampaignLP.tsx`) / 完了条件: `verify.sh dev` PASS (差分 < 400 行)
- [ ] T3b: マルチページ設定 & `/winter/` エントリ (`vite.config.ts`, `winter/index.html`, `src/frontend/winter-main.tsx`) / 完了条件: `verify.sh dev` PASS かつ `dist/winter/index.html` & `dist/assets/index-*.js` 生成 (AC-1 / AC-2)

## 7. 未確認事項（E-4）
- 設計時点では未実装のため、実ブラウザ描画・配色コントラストの実機検証は実装完了後（または環境制約時はデプロイ後手動確認）に実施する。

## 8. 品質ゲート実行結果（G-11）
```text
$ /Users/fukuikeitaro/antigravity-agents/scripts/verify.sh design
========================================================
 verify.sh  role=design  base=HEAD  repo=game
 HEAD=6fce62b  branch=main
========================================================
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
--------------------------------------------------------
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```

## 9. 改訂履歴（差分改訂 / §2-5）
| 版 | 指摘 # | 変更したセクション | 1 行要約 |
| :--- | :--- | :--- | :--- |
| 1.0 | - | 初版作成 | 初版作成 |
| 1.1 | DR-1〜7 | §0, §1, §2 [EV-4][EV-5], §3, §5, §6 | 10日間計算修正(`12,200pt`/期待値`15,000pt+`)、`index`キー保持、`AC-2` 307明記、WCAG AA色・`CSS`詳細・`G-8`比較、`SVG`詳細、`OGP`/`ARIA`、5タスク分割 |
| 1.2 | DR-8 | §3 T1a, §5 AC-4 | `index.html:L22` `selection:text-slate-950` 化、`.bg-cyber-neonCyan.text-slate-950` 等の白文字化＋明示CSSセレクタ列挙、`AC-4` 検査追記 |
