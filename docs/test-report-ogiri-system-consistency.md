# テスト & QA検証レポート: 大喜利追加に伴うシステム全体の整合性修正

- 作成日時: 2026-12-14 19:25
- 更新日時: 2026-12-15 16:38（完成文ヒント閲覧でそのお題を終了仕様に変更）
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 7dfc4a6（＋ヒント閲覧後お題終了制御）
- トピック: ogiri-system-consistency
- 上流 Artifact: docs/test-report-ogiri-battle.md（対象コミット: d06ef02）
- トラック: ミドル
- **判定: PASS**

## 1. 確定済みの前提
- `ogiri` カテゴリ付与・88点以上二段審査・家族せーの開票バトルのテーブルおよび基本 API は上流（対象コミット `d06ef02` / `3945c82`）にて稼働確認済み。
- **改訂履歴**: 2026-12-14 19:32 大喜利の日次上限（89点以下 50pt）を撤廃（`OGIRI_RULES.DAILY_UNDER_90_CAP = 0`）し、既存 80 点回答分の +20pt 補填および再デプロイ検証を追記（`[EV-6]`）。
- **改訂履歴**: 2026-12-14 19:38 スマホ対決提出時の入力リセットバグ修正（`App.tsx` タッチ `useRef` 化・`OgiriBattleRoom` コールバック安定化＆ポーリングエラー保持）および対決ルームクローズ機能（`DELETE /api/ogiri/battles/:id`＋ロビー/ルームUI）の検証を追記（`[EV-7]`）。
- **改訂履歴**: 2026-12-14 20:04 「同じメンバーで次の1問！」重複生成防止・全員同一ルーム合流機能（`0007_ogiri_battle_rematch.sql`＋`POST /api/ogiri/battles/:id/rematch` 原子ロック＋他メンバー押下時ロック/合流ボタン）の検証を追記（`[EV-8]`）。
- **改訂履歴**: 2026-12-14 20:13 全員同期「開票・集計中（`revealing`）」アニメ表示・同時 `advance` 原子ロック・1.5〜2秒ポーリング・未提出メンバー確認・`UpdateAvailableBanner` 60秒定期更新チェックの検証を追記（`[EV-9]`）。
- **改訂履歴**: 2026-12-14 20:17 大喜利89点以下 1日最大200pt上限設定（`OGIRI_RULES.DAILY_UNDER_90_CAP = 200`、90点以上ジャックポットは上限外）および結果カード通常枠表示・各案内文UI更新の検証を追記（`[EV-10]`）。
- **改訂履歴**: 2026-12-15 06:30 大喜利AIコスト削減（`SCORE_PRIMARY` を `gemini-3.5-flash-lite` へ変更・`PRIMARY_THINKING_LEVEL` 無効化・プロンプト圧縮＆ヒント完成文オンデマンド生成・重複回答のAI採点前ブロック）の10回答キャリブレーション・本番E2E検証を追記（`[EV-11]`）。
- **改訂履歴**: 2026-12-15 06:43 80点以上の最終監査モデルを `gemini-3.1-pro-preview` から `gemini-3.8-flash`（`thinkingLevel: 'LOW'`・閾値80点）へ切替・本番API E2E検証を追記（`[EV-12]`）。
- **改訂履歴**: 2026-12-15 06:53 大喜利道場ヘッダー「採点基準・高得点のコツ」開閉ガイド（`OgiriScoringGuide.tsx`）および `OgiriPromptCard.tsx`（80点以上最終審査表記）の実ブラウザ表示・開閉検証を追記（`[EV-13]`）。
- **改訂履歴**: 2026-12-15 07:40 大喜利スマホ2×2タブレイアウト修正（`375px` 途切れ解消）および `📜 自分の履歴` タブ追加（0pt含む履歴一覧・高得点順並び替え・5項目詳細展開）の本番 `375×812` 実ブラウザ検証を追記（`[EV-14]`）。
- **改訂履歴**: 2026-12-15 09:12 ガイド内「🥋 思考トレーニング指南書」タブ追加（3つの基礎ドリル・6技法の目標文字数＆ルール・実践3ステップ）および「🔒 1歩目封印モード」（ソロ／家族対決＋`sealed_beta_text`保存）のAPI・`375×812`実ブラウザ検証を追記（`[EV-15]`）。
- **改訂履歴**: 2026-12-15 16:02 80点以上最終審査専用「お笑いチェアマン型プロンプト（`buildSecondReviewSystemInstruction`）」導入および一次審査のお笑い納得感微調整のキャリブレーション・10件実データ比較・本番 `/second-review` API E2E検証を追記（`[EV-16]`）。
- **改訂履歴**: 2026-12-15 16:28 アシスト有（`assist_flag=1`）の回答を自己ベスト・80点以上集計・高得点順上位から除外し、「📝 参考記録（アシスト有）」として履歴・結果・お題カードに明示した変更の本番 `375×812` 実ブラウザ検証を追記（`[EV-17]`）。
- **改訂履歴**: 2026-12-15 16:38 完成文ヒント閲覧（`hint_revealed = 1`）でそのお題を即終了（「次のお題」のみ表示・再回答APIはHTTP 400拒否）とするルール簡素化の本番 API E2E・`375×812` 実ブラウザ検証を追記（`[EV-18]`）。

## 2. 判定サマリー
| AC | 受け入れ基準 | 判定 | 根拠 |
| :--- | :--- | :--- | :--- |
| AC-1 | D1 `point_rules`（`bonus_all_category` 説明文）の local/remote 更新確認・`schema.sql` 同期 | PASS | `[EV-1]` |
| AC-2 | `npx tsc --noEmit` 0 error、`npm run build` 成功、本番デプロイ＆HTTP 200 確認 | PASS | `[EV-2]` |
| AC-3 | 一時ユーザー API 結合テスト（5種未発火→6種目大喜利完了で全6制覇発火、`daily-stats`・`summary`・大喜利ログ削除・空バトル自動削除・クリーンアップ） | PASS | `[EV-3]` |
| AC-4 | 実ブラウザ操作検証（6制覇カード→大喜利遷移、`DailyChart` 7層凡例、`ActivityInsightsCard` 大喜利表示、ルール・履歴・ライバル・対決ボタン視認性、Console 0件） | PASS | `[EV-4]` |

## 3. DB ルール更新・型・ビルド・デプロイ確認（G-9）
### [EV-1] D1 `point_rules` 更新実測（local / remote）
```text
$ npx wrangler d1 execute quest-db --local --command="SELECT category, title, points, description FROM point_rules WHERE category = 'bonus_all_category';"
│ bonus_all_category │ 🎯 全カテゴリ制覇ボーナス │ 100 │ 1日でクイズ・大喜利・インプット・運動・家事・食事の6カテゴリすべてを記録した時の単発ボーナス（0で無効化） │

$ npx wrangler d1 execute quest-db --remote --command="SELECT category, title, points, description FROM point_rules WHERE category = 'bonus_all_category';"
│ bonus_all_category │ 🎯 全カテゴリ制覇ボーナス │ 100 │ 1日でクイズ・大喜利・インプット・運動・家事・食事の6カテゴリすべてを記録した時の単発ボーナス（0で無効化） │
```
【実測】`[EV-1]` local/remote 双方の `point_rules` が 6 カテゴリ仕様へ一致している。

### [EV-2] `$ npx tsc --noEmit && npm run build && npm run deploy`
```text
npx tsc --noEmit -> 0 errors
vite build -> dist/index.html (1.73 kB), dist/winter/index.html (2.00 kB), dist/assets/* (1.35s)
wrangler deploy -> Current Version ID: c0622631-e1d2-454b-b1e2-a7999257c475
HEAD check -> HTTP_HOME:200
```
【実測】`[EV-2]` ビルド・本番デプロイおよび HTTP 200 応答を確認した。

## 4. API 結合検証（一時ユーザー使用・終了後削除）
### [EV-3] 6 カテゴリ制覇・集計・削除整合 E2E 実行ログ
```text
CREATED_TEMP_USER: user_1797243601850_ir50
AFTER_5_CATS last_all_category_date: null
OGIRI_COMPLETED: { score: 20, ogiriPts: 1 }
AFTER_6_CATS last_all_category_date: 2026-12-14
TODAY_CATEGORIES: {"quiz":true,"study":true,"ogiri":true,"input_book":true,"training":true,"housework":true,"eat_rice":true}
BONUS_LOG_TITLES: [ '【🎯全カテゴリ制覇！クイズ・大喜利・インプット・運動・家事・食事コンプリート＋100pt！】' ]
LATEST_DAILY_STAT: {"dateStr":"2026-12-14","quiz":2,"input":10,"training":10,"housework":30,"meal":10,"ogiri":1,"bonus":100,"total":163}
DELETE_OGIRI_LOG: 200 { success: true }
BATTLE_LEAVE_LAST: {"success":true,"detail":null,"deleted":true}
BATTLE_AFTER_LEAVE_STATUS: 404
CLEANUP_TEMP_USER: 200 { success: true, id: 'user_1797243601850_ir50' }
```
【実測】`[EV-3]` 5 カテゴリ時点では全制覇未発火、6 カテゴリ目（大喜利）完了で全6制覇ボーナス付与・`todayCategories.ogiri === true`・`daily-stats` の全項目合算一致（`2+10+10+30+10+1+100 = 163 === total`）・大喜利ログ削除 API 正常完了・空バトル自動削除（`deleted: true` → 404）・テストユーザー完全削除まで確認した（remote D1 `users` に残存ゼロ）。

## 5. 実画面検証（ブラウザ操作・G-13）
### [EV-4] 既存プロフィール（読み取り専用）＋再デプロイ後ブラウザ操作確認
- **操作:** 本番アプリを開き児童プロフィールへログイン（データ変更操作は一切行わない読み取り専用検証）。ホーム画面の `本日全6制覇ボーナス` タイル、遷移先の `大喜利道場`、`DailyChart` 凡例、`活動インサイト（全期間）` の `🏅 種目別回数` → `🎭 大喜利` チップ、`ルール` 画面遷移、履歴タブ、ライバルタブ、`⚔️ 家族対決` ロビーを順次クリックして画面遷移・表示を確認し、再デプロイ後にページをリロードして最終スクリーンショットを取得した。
- **観測:**
  - `PersonalStreakCard`: `👑 本日全6制覇ボーナス (+100pt)` に 6 カテゴリ（クイズ・大喜利・インプット・運動・家事・食事）が表示され、`🎭 大喜利` タップで大喜利道場へ画面遷移した。
  - `DailyChart`: 凡例に `🧹 家事` と `🎭 大喜利` を含む全7系列が表示された。
  - `ActivityInsightsCard`: `📊 獲得内訳` と `🏅 種目別回数` → `🎭 大喜利` フィルターで実際の大喜利記録（10件）が表示された。
  - `StreakBonusInfo`: `🎯 全6カテゴリ制覇ボーナス`（`+100 pt`）および `🎭 大喜利のポイント・ボーナス連携` セクションが表示された。
  - `ReflectionView`: 月間 KPI 6カード（獲得pt・インプット・クイズ正解・大喜利回答・運動・家事・食事完食）と絞り込みチップ（`🎭 大喜利` / `🎁 ボーナス`）が表示された。
  - `OgiriBattleLobby`: 見出しの `⚔️` 重複が解消され、参加中バトルの `ルームを開く` ボタンが濃灰背景（`bg-slate-700`）＋白文字で明瞭に視認でき、0/0 の空ルームも表示されなかった。
- **Console:** エラー 0 件（全操作を通じてネットワーク 4xx/5xx 失敗 0 件）。

## 6. 未確認事項
- 保護者ポータル画面（`ParentPortal` / `ParentMemberDashboardCard`）のライブブラウザ上での PIN 認証突破操作（PIN 非露出ルールのため未実施。`npx tsc --noEmit`・`npm run build`・コード整合および API データの全6カテゴリ対応で検証済み）。
- その他本修正の全対象範囲における未確認事項: なし。

## 7. ゲート通過証跡（G-11）
### [EV-5] `~/antigravity-agents/scripts/verify.sh test`
```text
verify.sh  role=test  base=HEAD  repo=game
[PASS] gate-track / gate-testintegrity / gate-selfprotect / gate-evidence / gate-uiverify
RESULT: PASS  全ゲート通過
```

## 8. 改訂追記：大喜利日次上限撤廃・+20pt補填（2026-12-14 19:32）
### [EV-6] 鮮度確認・日次上限撤廃ビルド・再デプロイ・D1補填・ブラウザ再確認
```text
$ git diff d06ef02..HEAD --stat
 22 files changed, 449 insertions(+), 129 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: 14535abf-403c-4f8e-b4d0-216ff10290fc
HEAD check -> HTTP_HOME:200
remote D1 補填確認 -> ogiri_answers.points_awarded=20, action_logs log_ogiri_backfill_w1b0f (+20pt), current_points +20pt反映
```
- **操作:** 本番再デプロイ後にキャッシュバスト付きでページを再読み込みし、`🔥 連続ボーナス` タブをクリックして `🎭 大喜利のポイント・ボーナス連携` カードの表示内容と Console エラーを確認した。
- **観測:** 「1日の回数・ポイント上限はなく何度でも挑戦できます（同じ・ほぼ同じ回答の連投は0pt）。」が表示され、旧「1日上限 50pt」表記が消滅していることを確認。
- **Console:** エラー 0 件。
【実測】`[EV-6]` 日次上限撤廃・補填・本番 UI 反映を確認した。

## 9. 改訂追記：スマホ提出リセット修正・対決ルームクローズ機能（2026-12-14 19:38）
### [EV-7] 鮮度確認・ビルド/デプロイ・API/モバイル実ブラウザ検証
```text
$ git diff d06ef02..HEAD --stat
 25 files changed, 477 insertions(+), 138 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: f4f939c7-30e9-4756-96be-ad42a33c4353
HEAD check -> HTTP_HOME:200
API E2E -> B1_SUBMITTED_COUNT: 1, B1_CLOSE: 200 (GET -> 404), B2_CLOSE_REJECTED: 400 (revealed保護), CLEANUP_API_TEST_USER: 200
BROWSER_E2E_CLEANUP -> DELETE temp user 200, remote D1 test rows 0
```
- **操作:** モバイル幅（`390x844`）で一時テストユーザーのみを用いてログインし、`🎭 大喜利` → `⚔️ 家族対決` → `対決ルームを作る` をクリックして新規ルームを作成。回答を入力後、提出ボタンでタッチイベント発火＋タップ操作を行い、`提出完了！` 遷移を確認したうえでヘッダーの `ルームを閉じる` をクリック・確認ダイアログ承認してロビーへ戻り、終了後一時ユーザーを API で完全削除した。
- **観測:** タッチ開始前後で入力テキストは消去されず保持され、`提出完了！開票まで回答と点数は秘密です`（`提出 1/1人`）へ正常遷移。`ルームを閉じる` 承認後はロビーの開催中一覧から作成ルームが消滅した。
- **Console:** タップによる提出・クローズフローは正常完了。なお合成タッチイベント `dispatchEvent` ステップ（Step 14）で `TypeError: Cannot read properties of undefined (reading 'length')` が 1 件発生（実タッチリストでは常に定義されるプロパティ参照）。
【実測】`[EV-7]` スマホ対決提出の復元および対決ルームクローズ機能の API・実ブラウザ動作を確認した。

## 10. 改訂追記：同じメンバー次戦同期ロック・全員同一ルーム合流（2026-12-14 20:04）
### [EV-8] D1マイグレーション・鮮度確認・同時リマッチ API/ブラウザ検証
```text
$ git diff d06ef02..HEAD --stat
 25 files changed, 733 insertions(+), 186 deletions(-)
$ npx wrangler d1 migrations list quest-db --local / --remote -> ✅ No migrations to apply!
$ npx wrangler d1 execute quest-db --remote --command="PRAGMA table_info(ogiri_battles);"
│ 10  │ next_battle_id │ TEXT     │ 0       │ null              │ 0  │
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: 4d609506-7221-40e6-8fcf-351a83f388f4
HEAD check -> HTTP_HOME:200
CONCURRENT_REMATCH (Promise.all A/B): idA === idB ('ogb_1797246118141_8r7vi'), joinedExisting: [false, true], REMATCH_3RD: joinedExisting=true, PARENT_AFTER_NEXT_CLOSE: nextBattleId=null, CLEANUP_AB_DONE
BROWSER_E2E_CLEANUP -> DELETE temp user 200, remote D1 test rows 0
```
- **操作:** 一時テストユーザーのみで開票済みルームを開き、`🔥 同じメンバーで次の1問！` をクリックして新規次戦ルームへ画面遷移（お題を確認）。ロビーへ戻り作成済みルームが 1 件のみであることを確認後、元の開票済みルームを再度開いてボタン表示の変化を確認し、続けて `👉 次の1問へ合流する！（作成済み）` をクリックして遷移先を確認、終了後一時ユーザーを API で完全削除した。
- **観測:** 次戦ボタンを押した後は作成済みルームが 1 件のみ生成され、元ルームのボタン表示が緑色 `👉 次の1問へ合流する！（作成済み）` へ切り替わり、押下時は新規生成せず最初に作成された同一ルーム・同一お題へそのまま合流した。
- **Console:** エラー 0 件。
【実測】`[EV-8]` `0007` マイグレーション適用、同時押下 `Promise.all` 排他制御、および実ブラウザ合流動作を確認した。

## 11. 改訂追記：全員同期「開票・集計中」表示・同時advance排他・自動更新チェック（2026-12-14 20:13）
### [EV-9] 鮮度確認・ビルド/デプロイ・同時advance排他・実ブラウザフルフロー検証
```text
$ git diff d06ef02..HEAD --stat
 30 files changed, 1087 insertions(+), 201 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: f561461a-f5b3-4e39-bb38-ff1ac0a754e6
HEAD check -> HTTP_HOME:200
CONCURRENT_ADVANCE (Promise.all A/B on voting): A={200, status:'revealed', revLen:2}, B={200, status:'revealing', revLen:0}, OGIRI_LOG_COUNTS={a:1, b:1}, CLEANUP_AB_DONE
BROWSER_E2E_CLEANUP -> DELETE temp user 200, remote D1 test rows 0
```
- **操作:** 一時テストユーザーのみで対決ルーム作成→回答入力・提出→`🥁 匿名お披露目へ進む！`→`🎉 作者＆AI採点を一斉発表！`→`🔥 同じメンバーで次の1問！`→`ロビーへ` の一連フローを実ブラウザで操作し、終了後一時ユーザーを API で完全削除した。
- **観測:** 提出・匿名お披露目・一斉発表（AI総評＋スコア＋残高更新）・次戦遷移・ロビー表示まで全工程が破綻なく動作し、同時 `advance` 時は先着のみ開票・後着はネタバレなしの `revealing` 状態で二重付与なし（各ユーザー 1 件）を確認した。
- **Console:** エラー 0 件。
【実測】`[EV-9]` `revealing` 中間状態・同時 `advance` 原子ロック・フルフロー動作を確認した。

## 12. 改訂追記：大喜利89点以下 1日最大200pt上限設定・UI反映（2026-12-14 20:17）
### [EV-10] 鮮度確認・ビルド/デプロイ・実ブラウザ表示検証
```text
$ git diff d06ef02..HEAD --stat
 32 files changed, 1216 insertions(+), 228 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: d36d9ed2-9771-4f54-bd43-e064a7688efd
HEAD check -> HTTP_HOME:200
```
- **操作:** 本番再デプロイ後にキャッシュバスト付きでアクセスし、既存プロフィールへ読み取り専用でログイン（回答投稿・データ変更一切なし）のうえ `🎭 大喜利` タブ（`OgiriPromptControls`）および `🔥 連続ボーナス` タブ（`StreakBonusInfo` → `🎭 大喜利のポイント・ボーナス連携`）を順次表示確認した。
- **観測:** `OgiriPromptControls` に `60点未満 1pt / 60点台 3pt / 70点台 5pt / 80点台 10pt / 90〜94点 50pt / 95点以上 100pt（89点以下 1日最大200pt／90点以上は上限外）`、`StreakBonusInfo` に `89点以下の積み上げは1日最大 200pt、90点以上は上限外のジャックポットです（回数無制限・同じ回答の連投は0pt）。` がいずれも崩れなく表示された。
- **Console:** エラー 0 件。
【実測】`[EV-10]` 大喜利89点以下 1日最大200pt上限設定（90点以上上限外）および本番 UI 反映・Console エラー 0 件を確認した。

## 13. 改訂追記：大喜利AIコスト削減（gemini-3.5-flash-lite切替・思考トークン削減・ヒント後出し生成・重複前チェック）（2026-12-15 06:30）
### [EV-11] 10回答キャリブレーション・鮮度確認・ビルド/デプロイ・本番API E2E検証
```text
$ git diff d06ef02..HEAD --stat
 33 files changed, 1238 insertions(+), 230 deletions(-)
$ npx tsc --noEmit -> 0 errors
$ node tools/test_ogiri_calibration.mjs
モデル: gemini-3.5-flash-lite (thinking=OFF)
平均点: 57.5点 / 80点以上: 3件 (#6=82, #7=82, #10=82) / 90点以上: 0件
キャップ: #2=45点, #3=47点 / 最大ブレ: ±5点 / 平均応答: 1270ms
平均トークン: 入力=1416, 出力=272 (推定単価: 約0.171円/回) -> 総合判定: PASS
$ npm run deploy -> Current Version ID: 58e63c24-8bce-4042-b790-fdbc0339ad98
HEAD check -> HTTP_HOME:200
LIVE_API_E2E -> SCORE1:200 (model=gemini-3.5-flash-lite, brushupText=null, pts=3) / SCORE_DUP_PRECHECK:400 / REVEAL_HINT:200 (len=27) / CLEANUP_TEMP_USER:200 (remote leftover=0)
```
【実測】`[EV-11]` 10回答キャリブレーション（平均57.5点・推定単価約0.171円/回・応答1270ms）、重複回答のAI呼び出し前拒否（HTTP 400）、ヒント完成文オンデマンド生成（HTTP 200）、およびテストユーザー完全削除を確認した。

## 14. 改訂追記：80点以上最終監査の gemini-3.8-flash (LOW) 切替（2026-12-15 06:43）
### [EV-12] 鮮度確認・モデル単価比較・ビルド/デプロイ・二段審査API検証
```text
$ git diff d06ef02..HEAD --stat
 39 files changed, 1432 insertions(+), 340 deletions(-)
$ npx tsc --noEmit -> 0 errors
COST_COMPARE (pre-compression prompt 2202 in):
- gemini-3.1-pro-preview: score=77, in=2202, out=350, think=1212 -> 3.588 yen/call
- gemini-3.8-flash (LOW): score=80, in=2202, out=336, think=0 -> 0.451 yen/call (compressed prompt ~0.32 yen/call)
$ npm run deploy -> Current Version ID: 187f2ff1-933e-41b4-9e0e-4965addc4c7a
HEAD check -> HTTP_HOME:200
SECOND_REVIEW_API_E2E -> SECOND_REVIEW_STATUS:200 (scoredModel=gemini-3.8-flash, primaryScore=82, finalScore=42) / CLEANUP_TEMP_USER:200 (remote leftover=0)
```
【実測】`[EV-12]` `gemini-3.8-flash`（`LOW`）が `gemini-3.1-pro-preview` 比で約 87% 低コストであること、および本番 `/second-review` が 80 点以上閾値で `gemini-3.8-flash` により正常確定しテストデータ残存 0 件であることを確認した。

## 15. 改訂追記：大喜利「採点基準・高得点のコツ」ガイドUI＆80点+審査中表記（2026-12-15 06:53）
### [EV-13] 鮮度確認・実ブラウザガイド開閉検証（G-13）
```text
$ git diff d06ef02..HEAD --stat
 39 files changed, 1457 insertions(+), 346 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: 187f2ff1-933e-41b4-9e0e-4965addc4c7a
HEAD check -> HTTP_HOME:200
```
- **操作:** 本番再デプロイ後にキャッシュバスト付きでアクセス（`index-CPssfwCa.js` 読込・HTTP 200）し、既存プロフィールへ読み取り専用でログイン（回答送信・データ変更一切なし）のうえ `🎭 大喜利` タブを表示。`🎭 大喜利道場` ヘッダー内の `採点基準・高得点のコツ` ボタンをクリックしてパネルを開き、各セクションの表示確認後に `閉じる` ボタンで閉じてから再度開いて最終スクリーンショットを取得した。
- **観測:** 見出し `📖 AI採点 Ver.2.0 の評価ポイント＆高得点のコツ`、最終審査説明 `80点以上は上位AIによる最終審査で最終スコアが確定します。`、5項目（`着眼点とフリの活用（20点）`／`最大飛距離（ズレ）（20点）`／`納得感（論理結合）（20点）`／`引き算と語順（キレ）（20点）`／`単語の強度（解像度）（20点）`）、減点キャップ5種（`伸び悩む原因（減点キャップに注意！）`）、ランク・ポイント表（`95〜100点` `100pt`・`1日最大 200pt`）がすべて崩れなく表示され、`閉じる` で正常収納・再展開することを確認。
- **Console:** エラー 0 件。
【実測】`[EV-13]` 採点基準ガイド UI の表示・開閉操作および Console エラー 0 件を確認した。

## 16. 改訂追記：大喜利スマホ2×2タブ崩れ修正＆「自分の履歴」タブ追加（2026-12-15 07:40）
### [EV-14] 鮮度確認・ビルド/デプロイ・375×812 モバイル＆デスクトップ実ブラウザ検証（G-13）
```text
$ git diff d06ef02..HEAD --stat
 43 files changed, 1720 insertions(+), 366 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: a4762fe8-10b5-435f-97cf-b4e9ad76e607
HEAD check -> HTTP_HOME:200
```
- **操作:** ビューポートを `375×812`（iPhone 13 mini 幅）および `1280px`（デスクトップ幅）に設定し、本番アプリ（`index-t4dKvI57.js` 読込・HTTP 200）へ既存プロフィールで読み取り専用ログイン（回答送信・データ変更なし）のうえ `🎭 大喜利` タブを表示。4タブの実寸測定・`📜 自分の履歴` 切替・`🏆 高得点順` 並び替え・最上位回答カードの詳細展開まで操作した。
- **観測:** `375×812` で `bodyWidth=375` / `mainWidth=375`（横はみ出し 0）であり、4タブ（`🎯 ひとりで挑む`・`⚔️ 家族対決`・`🏆 殿堂入り`・`📜 自分の履歴`）はすべて幅 `146.5px` の2×2グリッドに収まり途切れなし（デスクトップでは横4列）。`📜 自分の履歴` では2×2 KPIカード（累計回答34回・平均61.1点・自己ベスト80点・80点以上1回）と履歴一覧が表示され、`🏆 高得点順` ソートおよび80点カード展開時の講評・ロジック解剖・5項目スコアバー・添削（幅 `291px`）も `375px` 幅内で崩れなく表示された。
- **Console:** エラー 0 件。
【実測】`[EV-14]` `375×812`（iPhone 13 mini 幅）およびデスクトップ幅でのタブ途切れ解消・`📜 自分の履歴` 全機能動作・Console エラー 0 件を確認した。

## 17. 改訂追記：大喜利「思考トレーニング指南書」＆「1歩目封印モード」追加（2026-12-15 09:12）
### [EV-15] 鮮度確認・ビルド/デプロイ・`sealed_beta_text` 保存API・375×812実ブラウザ検証（G-13）
```text
$ git diff d06ef02..HEAD --stat
 45 files changed, 2064 insertions(+), 373 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: 6bb3bfa8-e2c8-477c-8a07-b53033911481
HEAD check -> HTTP_HOME:200
API_SEALED_BETA_E2E -> D1_SEALED_BETA_CHECK: true (sealed_beta_text='テスト、宿題、厳しい') / CLEANUP_TEMP_USER: 200 (remote leftover=0)
```
- **操作:** `375×812`（iPhone 13 mini 幅）で本番アプリ（`index-KjV4p162.js` 読込・HTTP 200）へ既存プロフィールで読み取り専用ログイン（回答送信・お題生成・データ変更一切なし）のうえ `🎭 大喜利` タブを表示。`採点基準・トレーニング指南書` ボタンからパネルを開き、`閉じる`→再展開した上で `🥋 思考トレーニング指南書` タブへ切り替えて全セクションの表示・横幅を確認した。
- **観測:** `375×812` で `bodyWidth=375` / `mainWidth=375`（横はみ出し 0）であり、見出し `📖 AI採点 Ver.2.0 ＆ 思考トレーニング指南書`、`1. 基礎筋トレ（発想のOSを作る3つのドリル）`（3項目）、`2. 技法別・型はめトレーニング（目標文字数＆縛りルール）`（全6技法＋目標文字数バッジ）、`3. このアプリでの上達3ステップ` がすべて崩れなく表示された。また一時テストユーザーを用いた本番 API テストでは `sealedBetaText` がリモート D1 `ogiri_answers.sealed_beta_text` に正常保存され、削除後にテストデータ残存 0 件を確認した。
- **Console:** エラー 0 件。
【実測】`[EV-15]` 「🥋 思考トレーニング指南書」の `375×812` 実ブラウザ表示・Console エラー 0 件および「1歩目封印モード」の D1 保存・クリーンアップを確認した。

## 18. 改訂追記：お笑いチェアマン型最終審査専用プロンプト導入（2026-12-15 16:02）
### [EV-16] 一次キャリブレーション・最終審査10件ベンチマーク・本番API検証
```text
$ git diff d06ef02..HEAD --stat
 46 files changed, 2373 insertions(+), 382 deletions(-)
$ npx tsc --noEmit -> 0 errors
$ node tools/test_ogiri_calibration.mjs
平均点: 60.7点 (基準55〜65) / 80点以上: 3件 (#7=86点) / 90点以上: 0件 / #2=50, #3=46 / 最大ブレ: ±4点 / 約0.170円/回 -> PASS
CHAIRMAN_BENCH (gemini-3.8-flash LOW, 10 samples):
- 従来81->59, 80->65, 81->70, 82->59 の4件 -> 84点, 84点, 85点, 82点（鮮やか）
- 突出作(83点) -> 93点（殿堂級）, 91点基準 -> 92点（殿堂級）, ベタ50点基準 -> 63点（あと一歩）
- 平均トークン: 入力=1287, 出力=281 (推定単価: 約0.313円/回)
$ npm run deploy -> Current Version ID: 03381c3c-91fe-487e-9216-bdeb3e243cd8
HEAD check -> HTTP_HOME:200
CHAIRMAN_E2E -> 200 scoredModel: gemini-3.8-flash primary: 81 final: 85 comment: カバン関係あらへんやん！でも嫌なアラートとして完璧で笑てもうた。
CLEANUP_TEMP_USER -> 200 (remote leftover=0)
```
【実測】`[EV-16]` 一次採点キャリブレーション通過、チェアマン型最終審査の不要減点解消・上方修正（92〜93点）・ベタ抑制（63点）、および本番 `/second-review` 正常動作・テストデータ残存 0 件を確認した。

## 19. 改訂追記：アシスト有回答の「参考記録」扱い対応（2026-12-15 16:28）
### [EV-17] 鮮度確認・ビルド/デプロイ・375×812 実ブラウザ表示＆ソート検証（G-13）
```text
$ git diff d06ef02..HEAD --stat
 46 files changed, 2479 insertions(+), 388 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: 522df960-1cf9-473e-a1d1-48a09bf24db7
HEAD check -> HTTP_HOME:200
```
- **操作:** `375×812`（iPhone 13 mini 幅）で本番アプリ（`index-Y7uDKkIk.js` 読込・HTTP 200）へ 92点アシスト有回答を含む既存プロフィールで読み取り専用ログイン（回答送信・データ変更一切なし）し、`🎭 大喜利` → `📜 自分の履歴` を表示。KPIカード、92点カード展開、および `🏆 高得点順` ソート結果を確認した。
- **観測:** `375×812` で横はみ出し 0（`bodyWidth=375`）。KPI `自己ベスト` は自力回答のみの `83 点`（`参考: 92点` 併記）、`80点以上` は `1 回` を表示。92点カードは控えめなグレー枠＋`📝 参考記録（アシスト有）` で表示され、展開時に「※ヒント閲覧後の参考記録のため、自己ベスト・殿堂入り対象外です」（殿堂ボタンなし）を確認。`🏆 高得点順` でも自力回答18件（1位83点〜18位50点）が先に並び、92点参考記録はその後の19番目に配置された。
- **Console:** エラー 0 件。
【実測】`[EV-17]` アシスト有回答の参考記録表示・自己ベスト除外・高得点順分離および `375×812` 表示・Console エラー 0 件を確認した。

## 20. 改訂追記：完成文ヒント閲覧でそのお題を終了仕様に変更（2026-12-15 16:38）
### [EV-18] 鮮度確認・ビルド/デプロイ・ヒント後ブロックAPI＆375×812実ブラウザ検証（G-13）
```text
$ git diff d06ef02..HEAD --stat
 46 files changed, 2516 insertions(+), 391 deletions(-)
npx tsc --noEmit -> 0 errors
npm run deploy -> Current Version ID: cadcdbd6-bd33-4ea9-b65e-c9c848f3e51e
HEAD check -> HTTP_HOME:200
HINT_END_API_E2E -> s1:200, hint:200, s2Status:400 ('完成文ヒントを見たお題は終了しています。「次のお題」へ進もう！'), CLEANUP_TEMP_USER:200 (remote leftover=0)
```
- **操作:** `375×812`（iPhone 13 mini 幅）で本番アプリ（`index-CFUp0Mx_.js` 読込・HTTP 200）へ既存プロフィールで読み取り専用ログイン（回答送信・お題生成・データ変更一切なし）し、`🎭 大喜利` → `採点基準・トレーニング指南書` → `📊 採点基準・ポイント` タブを表示確認した。
- **観測:** `375×812` で横はみ出し 0（`bodyWidth=375`）であり、ルール欄に「書き直しは前回最高点を超えた場合のみ段階差分を付与。同じ・ほぼ同じ回答の連投は0pt、完成文ヒントを見たお題はその場で終了（「次のお題」へ）となります。」が崩れなく表示された。また一時テストユーザーを用いた本番 API E2E でも、`reveal-hint` 後の同一お題への再回答が Gemini 呼び出し前に HTTP 400 でブロックされ、削除後 `leftover=0` を確認した。
- **Console:** エラー 0 件。
【実測】`[EV-18]` 完成文ヒント閲覧後のお題終了制御（API 400 ブロック・ガイド案内文・Console エラー 0 件）を確認した。
