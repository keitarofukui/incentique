# テスト & 反映の記録: 1か月チャレンジの前借り

- 作成日時: 2026-12-31 05:23
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: e95a167（未コミット差分を対象）
- トピック: challenge-advance
- 上流 Artifact: docs/design-spec-challenge-advance.md
- トラック: ライト（独立レビューは行っていない）
- **判定: PASS**

## 1. 自動テスト
【実測】新規4件を含む35件がすべて通過 [EV-1]

### [EV-1] 自動テスト
```text
$ node --test（tests/ の challenge / challenge-launch / streak-rescue / settings-privacy）
ℹ pass 13 / 7 / 12 / 3
ℹ fail 0 / 0 / 0 / 0
```
期間の端のテストは、12/31 の記録が前借りになる仕様に合わせ、対象外の例を 12/30 の記録へ変更した。

【実測】旧ロジックより達成日数が減る例も、付いた💮が後から消える例もない [EV-2]

### [EV-2] 旧ロジックとの比較（乱数の記録 4000人分×4通りを、12/31〜2/1 まで1日ずつ進めて比較）
```text
{ fewer: 0, drop: 0, vanish: 0, oldVanish: 0 }（4通りとも同じ）
```
最終結果の比較では、日曜の振替の付く日が変わる例が 4000人中7件あった。表示した3件はいずれも合計の達成日数が増えていた。

## 2. 実画面検証（G-13）
### [EV-3] 前借りの操作と表示（Chrome・幅390px・ローカル）
- 操作: 12/31 にチャレンジ画面で「明日の分をやりきった！」を4種目分押し、開き直す。1/1・1/2・1/31 は進み具合の応答を差し替えて表示
- 観測: 1/1 が「前借り済み」（⏩）になり達成は0日のまま。1/1 には達成1日。きのうの分が残る日は「きのうの分」だけが出る。土曜はヨガだけ、1/31 は前借りのボタンなし
- Console: 出力なし

## 3. 未確認事項（E-4）
- 本番で 1/1 の朝4時に💮が付くこと。確認手段: 前借りした人のチャレンジ画面を 1/1 に開く。
- ポイントが増えるとホームのヘッダーが横にはみ出す既存の件（幅390pxで最大17px）は未対応。

## 4. 本番反映
【実測】本番の応答に前借りの項目があり、画面も新しい版になっている [EV-4]

### [EV-4] デプロイと疎通（コミット c241120）
```text
$ npm run deploy
Current Version ID: e29a9c78-cf7a-4455-bf97-9ec8525c4a42
  schedule: 0 11 * * * / 0 22 * * *
$ curl -i https://quest-habit-app.keitaro-fukui.workers.dev/
HTTP/2 200 
assets/index-CIaxMWZn.js
$ curl https://quest-habit-app.keitaro-fukui.workers.dev/api/challenge/<user>（要点）
today 2026-12-31 completedDays 0 1/1: {'done': [], 'complete': False, 'advanced': False}
```
