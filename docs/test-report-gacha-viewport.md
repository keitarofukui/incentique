# テスト & 反映の記録: ガチャ画面を見えている範囲に出す

- 作成日時: 2026-12-31 07:49
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 2184502
- トピック: gacha-viewport
- 上流 Artifact: なし（100行未満の直接修正。独立レビューは行っていない）
- **判定: PASS**（iPhone 実機は未確認。5 を参照）

## 1. 変更
運動の登録後にガチャ画面がその場に見えず、上にスクロールすると出てきたという報告への修正。
画面の拡大中は fixed の中央が見えている範囲から外れるため、visualViewport に合わせて置く枠（VisibleViewportFrame）で包んだ。

## 2. 自動テスト
【実測】既存35件がすべて通過 [EV-1]

### [EV-1] 自動テスト
```text
$ node --test tests/challenge-launch.test.mjs / challenge.test.mjs / streak-rescue.test.mjs / settings-privacy.test.mjs
ℹ pass 7 / 13 / 12 / 3
ℹ fail 0 / 0 / 0 / 0
```

## 3. 実画面検証（G-13）
### [EV-2] 運動メニューからの登録（Chrome・390x844・ローカル、2倍当選の応答に差し替え）
- 操作: 運動メニューを開く → 記録ボタンの位置まで送る → 登録 → 「ポイントを受け取る！」をタップ（等倍・1.3倍・2倍）
- 観測: 3条件ともガチャ画面の100%が見え、回転中の表示が出て、タップで閉じた
- Console: エラーなし

### [EV-3] 修正前の再現（同じ条件、ごはんの記録画面。ガチャ画面の部品は共通）
```text
normal  dialog [275,587] visiblePct 100
zoom1.3 dialog [275,587] visiblePct 100
zoom2   dialog [264,598] visiblePct 47
```

## 4. 本番反映
【実測】本番の配信ファイルがビルド結果と一致し、修正を含む [EV-4]

### [EV-4] デプロイと疎通
```text
$ npm run deploy
Current Version ID: 2d82b363-6d1c-4488-a038-c0d76e35dbab
schedule: 0 11 * * * / 0 22 * * *
$ curl -i https://quest-habit-app.keitaro-fukui.workers.dev/
HTTP/2 200 
$ cmp <本番の /assets/index-jcB8gjsm.js> dist/assets/index-jcB8gjsm.js
（差分なし。visualViewport を含む）
```

## 5. 未確認事項（E-4）
- 報告時の端末が拡大されていたかは不明。動画の全画面表示から戻った後など、iOS 側の表示ずれだった可能性が残る。確認手段: 実機で動画を再生した後に登録し、ガチャ画面の位置を見る。
