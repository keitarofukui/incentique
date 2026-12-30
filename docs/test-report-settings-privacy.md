# テスト & 反映の記録: 設定 API からメールアドレスを外す

- 作成日時: 2026-12-31 04:45
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 77b1302
- トピック: settings-privacy
- 上流 Artifact: なし（100行未満の直接修正。独立レビューは行っていない）
- **判定: PASS**

## 1. 変更
GET /api/settings はログインなしで呼べるため、保存した値を返さず、通知メールの登録の有無だけを返す。保護者設定の画面は「登録済み」とだけ表示し、アドレスは表示しない。

## 2. 自動テスト
【実測】新規3件と既存28件がすべて通過 [EV-1]

### [EV-1] 自動テスト
```text
$ API_BUNDLE=$OUT node --test tests/settings-privacy.test.mjs
ℹ pass 3
ℹ fail 0
$ node --test tests/streak-rescue.test.mjs / challenge.test.mjs / challenge-launch.test.mjs
ℹ pass 12 / 9 / 7
ℹ fail 0 / 0 / 0
```

## 3. 実画面検証（G-13）
### [EV-2] 保護者設定のメール通知（Chrome・幅390px・ローカル）
- 操作: 保護者設定を開く → アドレスを保存 → 開き直す → 通信を遮断して保存・開き直し
- 観測: 保存後と開き直した後は「登録済みです」と出て、入力欄は空。遮断時は保存・読み込みともエラーを表示。横はみ出しなし（390/390）
- Console: 遮断前のエラーなし（PIN 入力欄の autocomplete の案内のみ）。遮断時は [SETTINGS] のエラーを記録

## 4. 本番反映
【実測】本番の応答に値が含まれず、登録済みのアドレスは残っている [EV-3]

### [EV-3] デプロイと疎通
```text
$ npm run deploy
Current Version ID: 6d9e819e-4a4d-44d9-bdbe-e52e52d1a8ff
$ curl -i https://quest-habit-app.keitaro-fukui.workers.dev/api/settings
HTTP/2 200 
{"success":true,"notificationEmailRegistered":true}
$ npx wrangler d1 execute quest-db --remote --command "SELECT key, length(value) AS len FROM app_settings WHERE key='notification_email'"
notification_email 23
```

## 5. 未確認事項（E-4）
- PUT /api/settings と PUT /api/parent/set-pin はログインなしで書き込める（今回の範囲外、コードで確認）。対応にはログインの仕組みの設計が必要。
