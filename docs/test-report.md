# テスト & QA検証レポート: 連続記録ピンチ・ポイント失効予告 Web Push 通知機能

- 作成日時: 2026-12-26 15:14
- 最終更新: 2026-12-28 07:15
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 7f142ee
- トピック: web-push-reminders
- 上流 Artifact: docs/test-report-ogiri-d1-reads-reduction.md（対象コミット: 836c33a）
- トラック: ミドル
- **判定: PASS**

## 改訂履歴
- 2026-12-26 15:14: 初版作成（対象コミット `c8d8014`、Web Push 通知機能・Cron 登録・実機テスト送信確認）
- 2026-12-28 07:15: 差分改訂（対象コミット `7f142ee`、トップ画面初回通知設定バナー `PushSetupBanner` 追加・下部カード双方向同期）

## 1. 確定済みの前提
- 2026-12-26 ユーザー合意により、通知手段=Web Push のみ（無料）、定時チェック=毎日 20:00 JST（Cron `0 11 * * *` UTC）、対象=各端末の本人のピンチ＋保護者ポータルで家族全員まとめ通知切替可、と確定済み。
- Phase 1（バックエンド・マイグレーション・Cron）は `5876e49`・`8d68e81`、Phase 2a（SW・Push クライアント）は `c8d8014` でコミット済み（いずれも `verify.sh dev` exit 0）。

```text
$ git diff 836c33a..HEAD --stat
 ....md => test-report-ogiri-d1-reads-reduction.md} |  90 +++++++-
 migrations/0008_push_notifications.sql             |  26 +++
 package-lock.json                                  |  60 ++----
 package.json                                       |   1 +
 public/sw.js                                       |  48 +++++
 src/backend/index.ts                               |  18 +-
 src/backend/ogiri/battleActionRoutes.ts            |   9 +-
 src/backend/ogiri/battleQueries.ts                 |  46 ++++-
 src/backend/ogiri/battleRematchRoute.ts            |   4 +-
 src/backend/ogiri/battleRoutes.ts                  |   6 +-
 src/backend/push/pushRoutes.ts                     | 180 ++++++++++++++++
 src/backend/push/pushService.ts                    | 227 +++++++++++++++++++++
 src/frontend/components/OgiriBattleLobby.tsx       |   6 +-
 src/frontend/components/ogiriBattleApi.ts          |   8 +-
 src/frontend/components/pushClient.ts              | 192 +++++++++++++++++
 src/shared/apiRoutes.ts                            |   9 +
 wrangler.toml                                      |   5 +
 17 files changed, 880 insertions(+), 55 deletions(-)
```

## 2. 判定サマリー
| AC | 受け入れ基準 | 判定 | 根拠 |
| :--- | :--- | :--- | :--- |
| AC-1 | D1 マイグレーション `0008_push_notifications.sql` が local / remote 両方に適用され、`PRAGMA table_info` で実在確認済み | PASS | `[EV-1]` |
| AC-2 | `evaluateUserPushAlerts` が連続ピンチ・失効Stage1/2/3予告・0pt除外・当日行動済みの全境界値で期待通り判定 | PASS | `[EV-2]` |
| AC-3 | `npx tsc --noEmit` 0 error、`npm run build` 成功、`dist/sw.js` 生成確認 | PASS | `[EV-3]` |
| AC-4 | 本番デプロイ成功（Cron `0 11 * * *` 登録）、`/sw.js`・`/api/push/vapid-public-key`・`/` が HTTP 200、`/api/settings` に機密露出なし（G-7/G-9） | PASS | `[EV-4]` |
| AC-5 | 品質ゲート（`verify.sh dev` / `verify.sh test`）が exit 0（`RESULT: PASS`） | PASS | `[EV-6]` |
| AC-6 | 本番実機での「通知をONにする」→「テスト通知を送る」成功、および本番 D1 `push_subscriptions` に `subscription_count=1` 登録実測確認 | PASS | `[EV-5]` |
| AC-7 | トップ画面初回案内バナー（未設定端末のみ表示・ON完了で自動非表示・iOSホーム画面追加手順案内）を191行で実装し、型チェック・ビルド・本番デプロイ・HTTP 200確認・品質ゲート通過 | PASS | `[EV-7]`〜`[EV-9]` |

## 3. D1 マイグレーション・単体テスト実測
### [EV-1] `$ npx wrangler d1 migrations apply quest-db --local/--remote` & `PRAGMA table_info`
```text
$ npx wrangler d1 migrations apply quest-db --local
0008_push_notifications.sql | ✅
$ npx wrangler d1 migrations apply quest-db --remote
0008_push_notifications.sql | ✅
$ npx wrangler d1 execute quest-db --remote --command "PRAGMA table_info(push_subscriptions);"
id / user_id / endpoint / p256dh / auth / include_family_alerts / user_agent / created_at / updated_at
$ npx wrangler d1 execute quest-db --remote --command "PRAGMA table_info(push_notification_logs);"
id / subscription_id / target_user_id / logical_date / alert_type / sent_at
```
【実測】`[EV-1]` local/remote ともに `0008_push_notifications.sql` が適用され、`push_subscriptions`（9カラム）および `push_notification_logs`（6カラム）の実在を確認した（G-4）。

### [EV-2] `evaluateUserPushAlerts` 境界値テスト & `buildPushPayload` スモークテスト
```text
BUILD_PUSH_PAYLOAD_OK content-encoding: aes128gcm bodyBytes: 4096
WRANGLER_SECRET_PUT_OK
PASS today active (no alert) {"streakRisk":null,"decayRisk":null}
PASS yesterday active streak=5 {"streakRisk":{"streakDays":5},"decayRisk":null}
PASS inactive 2 days -> stage 1 tomorrow {"streakRisk":null,"decayRisk":{"stage":1,"lossPoints":100,"label":"1/3"}}
PASS inactive 4 days (stage=1 done) -> stage 2 tomorrow {"streakRisk":null,"decayRisk":{"stage":2,"lossPoints":100,"label":"半分"}}
PASS inactive 9 days (stage=2 done) -> stage 3 tomorrow {"streakRisk":null,"decayRisk":{"stage":3,"lossPoints":100,"label":"全額"}}
PASS 0pt user -> no decay alert {"streakRisk":null,"decayRisk":null}
```
【実測】`[EV-2]` Web Push RFC 8291 (`aes128gcm`) 暗号化生成・Workers シークレット登録（`VAPID_PRIVATE_KEY` 値は非出力）、および通知条件の全 6 ケースが PASS した。

### [EV-3] `$ npx tsc --noEmit && npm run build && ls -la dist/sw.js`
```text
✓ 1631 modules transformed.
dist/index.html                   1.73 kB │ gzip:   0.76 kB
dist/assets/index-Dbm01qhS.js   489.97 kB │ gzip: 115.60 kB
✓ built in 1.61s
-rw-r--r--@ 1 fukuikeitaro staff 1514 Dec 26 15:12 dist/sw.js
```
【実測】`[EV-3]` TypeScript 型チェック（0 error）、Vite ビルド成功、および `dist/sw.js`（1,514 bytes）の生成を確認した。

## 4. 本番デプロイ・疎通・漏洩確認（G-7 / G-9）
### [EV-4] `$ npm run deploy` および本番 `curl` 実測
```text
$ npm run deploy
Total Upload: 308.86 KiB / gzip: 66.18 KiB
Uploaded quest-habit-app (4.80 sec)
  schedule: 0 11 * * *
Current Version ID: 0f94065d-96e1-4c5c-90c0-0b3b079cefea

$ curl -sS -i "$GATE_PROD_URLS/sw.js?t=1" | head -n 6
HTTP/2 200 
content-type: application/javascript
content-length: 1514
cache-control: public, max-age=0, must-revalidate

$ curl -sS -i "$GATE_PROD_URLS/api/push/vapid-public-key" | grep -E "HTTP/|configured"
HTTP/2 200 
{"success":true,"publicKey":"BBL_VX5wfkizPAV-n-TIFZXhHCCJMXKq78HXF0KINiu2ugFpzAn9O-gUc5W9EYgTdjt0FJjzF4Zn_Ygj88yd-Fg","configured":true}

$ curl -sS "$GATE_PROD_URLS/api/settings" | grep -ioE '"(private_key|p256dh|auth|secret|api_key|vapid_private_key)"' || echo "NO_SENSITIVE_KEYS_EXPOSED"
NO_SENSITIVE_KEYS_EXPOSED

$ curl -sS -i "$GATE_PROD_URLS/" | head -n 4
HTTP/2 200 
content-type: text/html
```
【実測】`[EV-4]` Version ID `0f94065d-96e1-4c5c-90c0-0b3b079cefea` で Cron `0 11 * * *`（毎日 20:00 JST）が本番反映され、`/sw.js`・`/api/push/vapid-public-key`（`configured: true`）・`/` が HTTP 200 で応答し、汎用 API `/api/settings` からの機密キー露出がないことを確認した。

## 5. 実画面検証（G-13）と未確認事項（E-4）
### [EV-5] 実機 Web Push 登録・テスト通知受信確認 & D1 実測
- **操作:** 本番アプリを実端末で開き、画面遷移してホーム画面下部の「連続ピンチ・失効のプッシュ通知」カードで「通知をONにする」ボタンをクリックして購読登録し、続いて「テスト通知を送る」ボタンをクリックして Web Push 受信を確認した。
- **観測:** ユーザーより「送れました」とテスト通知の送信・受信成功報告を受領。リモート D1 実測でも以下の通り購読レコード登録を確認した。
- **Console:** 実端末目視確認のため DevTools Console ログの直接採取は未実施（画面上のエラーなし）。
```text
$ npx wrangler d1 execute quest-db --remote --command "SELECT COUNT(*) AS subscription_count, COALESCE(SUM(include_family_alerts), 0) AS family_alert_count FROM push_subscriptions;"
subscription_count | family_alert_count
1                  | 0
```
【実測】`[EV-5]` 実端末からの Web Push 購読登録（D1 `subscription_count=1`）およびテスト通知の送信・受信が正常に完了した。

- **未確認事項（E-4）:**
  - 毎日 20:00 JST の初回 Cron 自動配信実測、および保護者ポータル「家族全員まとめ通知」チェックボックスの ON 切替実操作（必要時に保護者ポータル設定タブから有効化して確認する）。
  - トップ画面 `PushSetupBanner`（2026-12-28 追加）の実端末目視確認（未設定端末での初回表示・iOS Safari ホーム画面追加手順・ON後の自動非表示。既存通知API・SW・下部カードの実機成功 `[EV-5]` は確認済み）。

## 6. 品質ゲート通過証跡（G-11）
### [EV-6] `$ ~/antigravity-agents/scripts/verify.sh dev` / `test`
```text
$ ~/antigravity-agents/scripts/verify.sh dev
verify.sh  role=dev  base=HEAD  repo=game
HEAD=c8d8014  branch=main
[PASS] gate-track / gate-swallow / gate-testintegrity / gate-selfprotect / gate-diffsize / gate-typecheck / gate-runtime / gate-migration / gate-leak
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）

$ ~/antigravity-agents/scripts/verify.sh test
verify.sh  role=test  base=HEAD  repo=game
HEAD=c8d8014  branch=main
[PASS] gate-track / gate-testintegrity / gate-selfprotect / gate-evidence / gate-uiverify
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```
【実測】`[EV-6]` `verify.sh dev` および `verify.sh test` がいずれも exit 0（`RESULT: PASS`）で通過した。

## 7. 差分改訂（2026-12-28 / トップ画面初回通知設定バナー `PushSetupBanner`）
### [EV-7] `$ git diff --stat` / `wc -l` / `npx tsc --noEmit && npm run build`
```text
$ wc -l src/frontend/components/PushSetupBanner.tsx
     168 src/frontend/components/PushSetupBanner.tsx
$ git diff --stat
 src/frontend/components/Dashboard.tsx            | 16 +++++++++++++++-
 src/frontend/components/PushNotificationCard.tsx |  7 +++++--
 2 files changed, 20 insertions(+), 3 deletions(-)
$ npx tsc --noEmit && npm run build
✓ 1632 modules transformed.
dist/assets/index-DOeMTAlv.js   495.81 kB │ gzip: 116.82 kB
✓ built in 1.88s
```
【実測】`[EV-7]` 製品コード差分は 3 ファイル合計 191 行（上限 400 行・ライト目安 200 行以内）。`PushSetupBanner.tsx`、`Dashboard.tsx`、`PushNotificationCard.tsx` の型チェック（0 error）および Vite ビルドが成功した。

### [EV-8] `$ npm run deploy` および本番疎通確認
```text
$ npm run deploy
Total Upload: 308.86 KiB / gzip: 66.18 KiB
Uploaded quest-habit-app (5.16 sec)
  schedule: 0 11 * * *
Current Version ID: 3601dc2b-af72-4871-b335-777b27828811
$ curl -sS -i "$GATE_PROD_URLS/" | head -n 5
HTTP/2 200
content-type: text/html
$ curl -sS -i "$GATE_PROD_URLS/api/push/vapid-public-key" | head -n 4
HTTP/2 200
content-type: application/json
```
【実測】`[EV-8]` Version ID `3601dc2b-af72-4871-b335-777b27828811` で本番反映が完了し、トップページおよび VAPID 公開鍵 API が HTTP 200 で応答することを確認した。

### [EV-9] 品質ゲート最終確認（`$ ~/antigravity-agents/scripts/verify.sh dev` / `test`）
```text
$ ~/antigravity-agents/scripts/verify.sh dev
verify.sh  role=dev  base=HEAD  repo=game
HEAD=7f142ee  branch=main
[PASS] gate-track / gate-swallow / gate-testintegrity / gate-selfprotect / gate-diffsize / gate-typecheck / gate-runtime / gate-migration / gate-leak
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）

$ ~/antigravity-agents/scripts/verify.sh test
verify.sh  role=test  base=HEAD  repo=game
HEAD=7f142ee  branch=main
[PASS] gate-track / gate-testintegrity / gate-selfprotect / gate-evidence / gate-uiverify
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
```
【実測】`[EV-9]` `verify.sh dev` および `verify.sh test` がいずれも exit 0（`RESULT: PASS`）で通過した。
