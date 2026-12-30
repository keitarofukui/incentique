# テスト & 反映の記録: 12/31 11時の前倒し案内の通知

- 作成日時: 2026-12-31 08:04
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 844ca50
- トピック: challenge-noon-push
- 上流 Artifact: なし（100行未満の直接修正。独立レビューは行っていない）
- **判定: PASS**（実際の着信は 11時以降に確認。4 を参照）

## 1. 変更
12/31 の11時に1回だけ、前倒しと翌日の挽回を案内する通知を、登録済みの全端末へ送る。タップで LP を開く。
Cloudflare の無料枠（アカウント全体で cron 5本）に達していたため、朝7時の cron を「0 2,22 * * *」にまとめ、UTC の時で11時と7時を分ける。11時は LAUNCHES に載せた日以外は何も送らない。

## 2. 自動テスト
【実測】35件がすべて通過。11時の送信、同じ日の20時の案内が止まらないこと、ほかの日の11時は送らないことを含む [EV-1]

### [EV-1] 自動テスト
```text
$ node --test tests/challenge-launch.test.mjs / challenge.test.mjs / streak-rescue.test.mjs / settings-privacy.test.mjs
ℹ pass 7 / 13 / 12 / 3
ℹ fail 0 / 0 / 0 / 0
```

## 3. 本番反映
【実測】2本の cron が登録された [EV-2]

### [EV-2] デプロイと疎通
```text
$ npm run deploy   （1回目。cron を3本にした b6b28ee）
This account has reached the Workers Free limit of 5 cron triggers per account. [code: 10072]
$ npm run deploy   （2回目。844ca50）
schedule: 0 11 * * *
schedule: 0 2,22 * * *
Current Version ID: 15d87094-0baf-4982-8ba1-eb8f981101da
$ curl https://quest-habit-app.keitaro-fukui.workers.dev/ , /challenge/ , /api/settings
200 / 200 / 200
```

## 4. 未確認事項（E-4）
- 定時の送信と端末への着信。確認手段: 11時以降に push_notification_logs の challenge_noon と端末の表示を見る。
