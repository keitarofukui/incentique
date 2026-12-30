# テスト & QA検証レポート: 1か月チャレンジの告知 LP と毎日の通知

- 作成日時: 2026-12-30 18:27
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: ecce628（未コミット差分を対象）
- トピック: challenge-launch
- 上流 Artifact: docs/design-spec.md（対象コミット: ecce628）
- トラック: ミドル
- テスト対象 URL: http://localhost:8799（ビルド済みの画面・隔離したローカル DB）
- **判定: PASS**

## 1. 自動テスト
【実測】新規7件と既存21件がすべて通過 [EV-1]

### [EV-1] 自動テスト
```text
$ npx esbuild src/backend/index.ts src/backend/push/challengePush.ts src/shared/challengeSimulation.ts --bundle --format=esm --platform=node --outdir=$OUT && OUT=$OUT node --test tests/challenge-launch.test.mjs
✔ 毎日4種を31日続けると、LP の合計と一致する (336.85775ms)
✔ さらに毎日200ptと全6カテゴリをやると、LP の最大と一致する (178.670917ms)
✔ スロット2倍は 1/31 の1日（翌朝4時）まで (4.505417ms)
✔ 朝は連続日数つきの応援、夜は残り種目、済んでいれば送らない (10.366959ms)
✔ やらずに翌日になったら、取り返しを案内する (15.789ms)
✔ 同じ枠では1台に1日1回、失敗したら送り直す。期間外は送らない (27.71225ms)
✔ 夜の定期実行：連続記録の警告はチャレンジの通知に含め、届かなかったときだけ別に送る (36.400708ms)
ℹ pass 7
ℹ fail 0
$ npx esbuild src/backend/challenge.ts --bundle --format=esm --outfile=$OUT && CHALLENGE_BUNDLE=$OUT node --test tests/challenge.test.mjs
ℹ pass 9
ℹ fail 0
$ npx esbuild src/backend/index.ts --bundle --format=esm --outfile=$OUT && API_BUNDLE=$OUT node --test tests/streak-rescue.test.mjs
ℹ pass 12
ℹ fail 0
```

## 2. 実画面検証（G-13）
### [EV-2] お知らせから LP、チャレンジ画面まで（Chrome・幅390px）
- 操作: 利用者を選ぶ → お知らせの「しくみを見る」→ 内訳を開く →「チャレンジを見る」→ ホームを開き直す → 記憶を消して開き直し「あとで」
- 観測: LP（/challenge/）が開き、横はみ出しなし（390/390）。ボタンでチャレンジ画面が直接開く。開き直してもお知らせは再表示されない。「あとで」で閉じる
- Console: 出力なし

### [EV-4] 利用者をまだ選んでいない端末でボタンから開く（Chrome・幅390px）
- 操作: 保存データを消す → /?tab=challenge を開く → 利用者を選ぶ
- 観測: 選んだ直後にチャレンジ画面が開き、URL は / に戻る。通常の / から選んだ場合は、従来どおりホームが開く
- Console: 出力なし

### [EV-5] 常設の入口から LP（Chrome・幅390px、2026-12-30 18:42 追加）
- 操作: ログイン画面の「1か月チャレンジ」を押す → 戻って利用者を選び、お知らせを「あとで」で閉じる → ホームを開き直す → 上部の「1か月で49,650pt貯めよう」を押す
- 観測: どちらからも /challenge/ が開く。お知らせを閉じた後や開き直した後も、ホームの入口は残る。/winter/ へのリンクは0件
- Console: 出力なし

### [EV-7] LP の iPhone との比較（Chrome・幅390px、2026-12-30 19:07 追加）
- 操作: /challenge/ を開く → 「Pixel 8のレベルは？」まで送る → 「チャレンジを見る」を押す
- 観測: 3機種の価格と「全力」との差（届く・約1.3万円・約3.7万円）が出る。横はみ出しなし（390/390）。チャレンジ画面が開く
- Console: 出力なし

### [EV-3] スロットの期限の表記（Chrome・幅390px）
- 操作: /winter/ を開く
- 観測: 期限の表記が2か所とも 1/31。1/11 の表記なし
- Console: 出力なし

### [EV-6] 鮮度（差分は本トピックの実装と記録そのもの）
```text
$ git diff ecce628..HEAD --stat
 28 files changed, 1135 insertions(+), 365 deletions(-)
```

## 3. 未確認事項（E-4）
- 実際の端末への着信。確認手段: 12/31 20:00 以降に本番の push_notification_logs の challenge_evening と端末の表示を確認。
- 通知のタップで画面が開く動作は、既存の public/sw.js（変更なし）を使うため、今回は操作していない。確認手段: 12/31 の通知をタップする。
