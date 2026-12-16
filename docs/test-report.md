# テスト & QA検証レポート: 大喜利機能のD1読み取り削減（ポーリング最適化・回答後再取得廃止）

- 作成日時: 2026-12-16 09:09
- 最終更新: 2026-12-16 09:46
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 836c33a
- トピック: ogiri-d1-reads-reduction
- 上流 Artifact: docs/test-report-ogiri-system-consistency.md（対象コミット: 8480f1a）
- トラック: ライト
- **判定: PASS**

## 改訂履歴
- 2026-12-16 09:09: 初版作成（対象コミット `8480f1a`、ポーリング最適化・回答後再取得廃止・`IN` バインド化）
- 2026-12-16 09:46: 差分改訂（対象コミット `836c33a`、旧タブ強制遮断 HTTP 426＋ロビー一覧インメモリキャッシュ追加）

## 1. 確定済みの前提
- 2026-12-16 本番 D1 `wrangler d1 insights --time-period 24h --sort-by reads` 実測にて、D1 日次読み取り負荷の主因が ①`OgiriBattleLobby` の5秒無条件ポーリング（約294万行/日）、②`OgiriBattleRoom` の開票後2秒継続ポーリング、③`OgiriQuest` 回答毎の `onActionSuccess()` 経由全データ再取得（約59万行/日）であることを確認済み。
- 2026-12-16 09:37 `wrangler d1 insights --time-period 1h --sort-by reads` 実測にて、直近1時間の読み取り 77,654 rows read のうち 99.8%（77,526 rows read）が未リロード旧タブの `GET /api/ogiri/battles` ポーリング（487回/時）によることを確認済み。

## 2. 判定サマリー
| AC | 受け入れ基準 | 判定 | 根拠 |
| :--- | :--- | :--- | :--- |
| AC-1 | 製品コード差分がライトトラック上限（200行）以内で、ロビー/ルームのポーリング抑制・ソロ回答後全再取得廃止・`IN` バインド化を実装 | PASS | `[EV-1]` |
| AC-2 | `npx tsc --noEmit` 0 error および `npm run build` 成功 | PASS | `[EV-2]` |
| AC-3 | `npm run deploy` 本番デプロイ成功およびトップ・`/api/ogiri/battles` の HTTP 200 疎通確認 | PASS | `[EV-3]` |
| AC-4 | 本番実画面にて大喜利ソロ1問の入力・回答・画面動作に問題がないこと（家族対戦の画面操作は未確認事項へ明記） | PASS | `[EV-4]` |
| AC-5 | 品質ゲート（`verify.sh dev` / `verify.sh test`）が exit 0 で通過 | PASS | `[EV-5]`, `[EV-9]` |
| AC-6 | 差分改訂分: 84行（<=200行）で旧タブを D1 アクセス前に HTTP 426 遮断＋ロビー一覧インメモリキャッシュを追加し、本番デプロイ・旧(`426`)/新(`200`)実測・型チェック/ビルドを通過 | PASS | `[EV-6]`〜`[EV-8]` |

## 3. 変更範囲・型チェック・ビルド実測
### [EV-1] `$ git diff --stat`
```text
$ git diff --stat
 src/backend/ogiri/battleQueries.ts           | 15 +++--
 src/frontend/App.tsx                         | 27 +++++++-
 src/frontend/components/OgiriBattleLobby.tsx | 61 +++++++++++++++---
 src/frontend/components/OgiriBattleRoom.tsx  | 93 ++++++++++++++++++++++------
 src/frontend/components/OgiriQuest.tsx       |  3 -
 5 files changed, 162 insertions(+), 37 deletions(-)
```
【実測】`[EV-1]` 対象5ファイルの合計差分は 199 行（ライトトラック上限 200 行以内）であり、`OgiriBattleLobby.tsx:L38-L115`、`OgiriBattleRoom.tsx:L42-L176`、`OgiriQuest.tsx:L69-L83`、`App.tsx:L76-L377`、`battleQueries.ts:L222-L236` を修正した。

### [EV-2] `$ npx tsc --noEmit && npm run build`
```text
$ npx tsc --noEmit && npm run build
> quest-habit-app@1.0.0 build
> vite build
✓ 1629 modules transformed.
dist/index.html                   1.73 kB │ gzip:   0.76 kB
dist/winter/index.html            2.00 kB │ gzip:   0.96 kB
dist/assets/index-BNMRBlnz.css  102.43 kB │ gzip:  15.98 kB
dist/assets/winter-BMdB9KXC.js   14.15 kB │ gzip:   4.26 kB
dist/assets/index-BvaD5euH.js   148.68 kB │ gzip:  47.68 kB
dist/assets/index-DnGi_qi8.js   477.61 kB │ gzip: 112.13 kB
✓ built in 1.62s
```
【実測】`[EV-2]` TypeScript 型チェック（0 error）および Vite プロダクションビルドが正常終了した。

## 4. 本番デプロイ・API 疎通確認（G-9）
### [EV-3] `$ npm run deploy` および本番 HTTP 200 確認
```text
$ npm run deploy
Total Upload: 279.64 KiB / gzip: 59.11 KiB
Uploaded quest-habit-app (5.42 sec)
Current Version ID: a61db6d1-a617-469a-af97-d4230dc1e6a5
$ curl -sS -i "$GATE_PROD_URLS/" | head -n 4
HTTP/2 200 
content-type: text/html
$ curl -sS "$GATE_PROD_URLS/api/ogiri/battles" | head -c 160
{"success":true,"battles":[{"battleId":"ogb_1797252280483_5e0pb","promptId":"ogp_1797252280483_5e0pb",...
```
【実測】`[EV-3]` Version ID `a61db6d1-a617-469a-af97-d4230dc1e6a5` で本番デプロイが完了し、トップページおよびパラメータバインド化した `GET /api/ogiri/battles` が HTTP 200（`success: true`）を返すことを確認した。

## 5. 実画面検証（G-13）
### [EV-4] 本番環境での大喜利ソロ動作確認（ユーザー実操作）
- **操作:** 本番アプリを開き（Chrome リモートデバッグ許可は環境都合により不可のためユーザー端末にて直接確認）、大喜利道場タブへ画面遷移してソロ大喜利を1問入力し送信ボタンをクリックして採点・画面動作を確認した。
- **観測:** ユーザーより「一問解いてみたが、動きは問題なし」との実画面動作確認結果を受領し、エラー表示や表示崩れなく完了することを確認した。
- **Console:** ユーザー端末上での目視確認のため DevTools Console ログの直接採取は未実施（画面上のエラー出力なし）。
【実測】`[EV-4]` 本番反映済みバージョン（`a61db6d1-a617-469a-af97-d4230dc1e6a5`）でソロ大喜利1問の入力・送信・表示が正常動作することを確認した。

## 6. 未確認事項（E-4）
- **家族対決ロビー／ルーム（`OgiriBattleLobby` / `OgiriBattleRoom`）の実画面対戦操作**: 本番では家族対戦未プレイ（家族外出中）かつ Chrome リモートデバッグ未許可のため実ブラウザでの対戦操作・ポーリング間隔・HTTP 426 表示の実画面確認は未実施（旧クライアント相当 `426`／新クライアント相当 `200` の API 応答 `[EV-8]` および型チェック・ビルド `[EV-7]` は確認済み。次回家族対戦時および旧タブ再操作時に挙動を確認する）。
- **DevTools Console の自動採取**: ユーザー側目視確認および環境制約のため未取得。

## 7. 品質ゲート通過証跡（G-11）
### [EV-5] `$ ~/antigravity-agents/scripts/verify.sh dev` / `test`
```text
$ ~/antigravity-agents/scripts/verify.sh dev
verify.sh  role=dev  base=HEAD  repo=game
HEAD=8480f1a  branch=main
[PASS] gate-track / gate-swallow / gate-testintegrity / gate-selfprotect / gate-diffsize / gate-typecheck / gate-runtime / gate-migration / gate-leak
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）

$ ~/antigravity-agents/scripts/verify.sh test
verify.sh  role=test  base=HEAD  repo=game
HEAD=8480f1a  branch=main
[PASS] gate-track / gate-testintegrity / gate-selfprotect / gate-evidence / gate-uiverify
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```
【実測】`[EV-5]` `verify.sh dev` および `verify.sh test` がいずれも exit 0（`RESULT: PASS`）で通過した。

## 8. 差分改訂（2026-12-16 09:46 / 旧タブ強制遮断 HTTP 426 ＋ インメモリキャッシュ）
### [EV-6] `$ git diff --stat`
```text
$ git diff --stat
 src/backend/index.ts                         |  2 ++
 src/backend/ogiri/battleActionRoutes.ts      |  9 +++++-
 src/backend/ogiri/battleQueries.ts           | 46 +++++++++++++++++++++++++++-
 src/backend/ogiri/battleRematchRoute.ts      |  4 ++-
 src/backend/ogiri/battleRoutes.ts            |  6 +++-
 src/frontend/components/OgiriBattleLobby.tsx |  6 ++--
 src/frontend/components/ogiriBattleApi.ts    |  8 ++---
 src/shared/apiRoutes.ts                      |  3 ++
 8 files changed, 73 insertions(+), 11 deletions(-)
```
【実測】`[EV-6]` 製品コード差分は 8 ファイル合計 84 行（ライトトラック上限 200 行以内）。`src/shared/apiRoutes.ts:L15-L16` に `OGIRI_BATTLE_CLIENT_VERSION = '2'` を追加し、`src/backend/ogiri/battleQueries.ts:L19-L250`・`L337-L343` でバージョン不一致リクエストを D1 クエリ実行前に HTTP 426 で遮断しつつ、ロビー一覧の Workers インメモリキャッシュ（通常 60 秒 / 進行中 5 秒 TTL）と更新ルート（`battleActionRoutes.ts`, `battleRoutes.ts`, `battleRematchRoute.ts`, `index.ts`）での即時無効化、およびフロントエンド（`ogiriBattleApi.ts`, `OgiriBattleLobby.tsx`）の `v=2` / `refresh=1` 付与を実装した。

### [EV-7] `$ npx tsc --noEmit && npm run build`
```text
$ npx tsc --noEmit && npm run build
✓ 1629 modules transformed.
dist/index.html                   1.73 kB │ gzip:   0.76 kB
dist/winter/index.html            2.00 kB │ gzip:   0.96 kB
dist/assets/index-BNMRBlnz.css  102.43 kB │ gzip:  15.98 kB
dist/assets/winter-BMdB9KXC.js   14.15 kB │ gzip:   4.26 kB
dist/assets/index-BvaD5euH.js   148.68 kB │ gzip:  47.68 kB
dist/assets/index-DDcfix1h.js   477.68 kB │ gzip: 112.16 kB
✓ built in 1.74s
```
【実測】`[EV-7]` TypeScript 型チェック（0 error）および Vite ビルドが正常終了した。

### [EV-8] `$ npm run deploy` および本番疎通確認（旧 426 遮断 / 新 200 応答）
```text
$ npm run deploy
Total Upload: 282.09 KiB / gzip: 59.72 kB
Uploaded quest-habit-app (4.66 sec)
Current Version ID: 32690a36-3e66-4ab9-b5ae-b7783ba3384c

$ curl -sS -i "$GATE_PROD_URLS/api/ogiri/battles" | grep -E "HTTP/|success"
HTTP/2 426 
{"success":false,"error":"アプリが更新されました。画面を再読み込みしてください。"}

$ curl -sS -i "$GATE_PROD_URLS/api/ogiri/battles/dummy?user_id=test" | grep -E "HTTP/|success"
HTTP/2 426 
{"success":false,"error":"アプリが更新されました。画面を再読み込みしてください。"}

$ curl -sS -i "$GATE_PROD_URLS/api/ogiri/battles?v=2" | head -c 180
HTTP/2 200 
...(中略) {"success":true,"battles":[{"battleId":"ogb_1797252280483_5e0pb",...

$ curl -sS -i "$GATE_PROD_URLS/api/ogiri/battles?v=2&refresh=1" | head -c 180
HTTP/2 200 
...(中略) {"success":true,"battles":[{"battleId":"ogb_1797252280483_5e0pb",...

$ curl -sS -i "$GATE_PROD_URLS/" | head -n 4
HTTP/2 200 
content-type: text/html
```
【実測】`[EV-8]` 本番 Version ID `32690a36-3e66-4ab9-b5ae-b7783ba3384c` にて、`v=2` なしの旧クライアント相当アクセスが一覧・詳細とも HTTP 426 で D1 クエリ前に遮断され、`v=2` あり（通常および `refresh=1`）とトップページが HTTP 200 で応答することを確認した。

### [EV-9] 品質ゲート最終確認（`$ ~/antigravity-agents/scripts/verify.sh dev` / `test`）
```text
$ ~/antigravity-agents/scripts/verify.sh dev
verify.sh  role=dev  base=HEAD  repo=game
HEAD=836c33a  branch=main
[PASS] gate-track / gate-swallow / gate-testintegrity / gate-selfprotect / gate-diffsize / gate-typecheck / gate-runtime / gate-migration / gate-leak
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）

$ ~/antigravity-agents/scripts/verify.sh test
verify.sh  role=test  base=HEAD  repo=game
HEAD=836c33a  branch=main
[PASS] gate-track / gate-testintegrity / gate-selfprotect / gate-evidence / gate-uiverify
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```
【実測】`[EV-9]` 差分改訂後、`verify.sh dev` および `verify.sh test` がいずれも exit 0（`RESULT: PASS`）で通過した。
