# テスト & QA検証レポート: 1か月チャレンジ（2027年1月）

- 作成日時: 2026-12-30 17:29
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 4d54e1f（未コミット差分を対象）
- トピック: monthly-challenge-202701
- 上流 Artifact: docs/design-spec.md（対象コミット: 4d54e1f）
- トラック: ミドル
- テスト対象 URL: http://localhost:8799（期間を2026年12月にずらした隔離コピー・ローカル DB）
- **判定: PASS**

## 1. 自動テスト
【実測】判定と付与の5件がすべて通過 [EV-1]

### [EV-1] 自動テスト
```text
$ node --test tests/challenge.test.mjs
✔ 全日達成で合計10,000pt、節目ごとに1回だけ付与 (13.446ms)
✔ 1日休むと31日ボーナスだけ付かない (0.930667ms)
✔ 平日は3種目では未達成、日曜はヨガのみで達成・ヨガ無しは未達成 (0.300625ms)
✔ 朝4時区切りと期間の端 (0.483625ms)
✔ 他の人の記録は数えない・同時実行でも二重付与しない (0.824042ms)
ℹ pass 5
ℹ fail 0
```

## 2. HTTP API
【実測】存在しないユーザーは 404 とエラー本文を返す [EV-2]

### [EV-2] 異常系
```text
$ curl -si localhost:8799/api/challenge/none
HTTP/1.1 404 Not Found
{"success":false,"error":"ユーザーが見つかりません"}
```

## 3. データ永続化
【実測】7日達成のボーナスが1件記録され、記録の合計と残高が 1,400pt で一致 [EV-3]

### [EV-3] ローカル DB 照会（要点）
```text
$ npx wrangler d1 execute quest-db --local --json --command "SELECT title_or_menu, earned_points ..."
【📅チャレンジ7日達成＋1000pt！】 earned_points 1000 base_points 0
SUM/BAL earned_points 1400 base_points 1400
```

## 4. 実画面検証（G-13）
### [EV-4] チャレンジ画面と記録（Chrome・幅390px）
- 操作: ホームの「カレンダー」を押す → 「トレーニングを記録する」→ HIIT・骨盤・腹筋・腕立てを順に選んで送信 → 再読み込みしてカレンダーを開く
- 観測: 6日達成の状態から4つ目の送信で「📅チャレンジボーナス+1000pt！」を表示。カレンダーは 7 / 31日、当日が ✅、7日の節目が ✅。横はみ出しなし（390/390）
- Console: 出力なし（エラー・警告 0 件）

### [EV-5] 通信断
- 操作: /api/challenge/* を遮断してカレンダーを開く
- 観測: 「通信に失敗しました。開き直してください。」を表示
- Console: [CHALLENGE] network error TypeError: Failed to fetch

## 5. 検出して直した不具合
休んだ日があり31日ボーナスに届かないのに「あと5日で+5,000pt」と表示 → 届かない節目は案内しないよう修正。修正後の表示は [EV-4] の操作で確認。

## 5-2. 第2版（日曜の振替・画面内の動画と記録）
### [EV-6] 自動テスト
```text
$ node --test tests/challenge.test.mjs
✔ 日曜に4種すべてやると、前の休んだ日を1日だけ取り返せる
ℹ pass 6
ℹ fail 0
```

### [EV-7] 実画面（Chrome・幅390px・隔離コピー。当日をオフ日に見立てた版でも実施）
- 操作: 腕立ての動画を開き「初級」を選ぶ → 記録 API を遮断して「やりきった！」→ 解除して4種を続けて記録 → 再読み込み
- 観測: 動画を枠内に表示。遮断時は画面下部に「記録できませんでした」を表示し、成功表示なし。4種の記録後に休んだ日が 🔁 に変わり、記録ボタンは消える。再読み込み後も「初級」を記憶
- Console: 遮断時のみ [CHALLENGE] 記録できませんでした TypeError: Failed to fetch。それ以外は出力なし

### [EV-8] 独立レビューの指摘4件の修正確認
- 操作: 振替を使い終える／画面下部で記録を失敗させる／記録後の再取得だけを遮断する
- 観測: 案内が「日曜の振替で取り返せるよ」に切り替わる／エラーが画面内に見える／記録済みの種目のボタンが消え、二重に記録できない。利用者の切替は key の指定で対応（画面操作では未確認）
- Console: 遮断した通信のエラーのみ

### [EV-9] 連続記録時の通知（幅430px・実際のタップ入力）
- 操作: 4種の「やりきった！」を続けてタップ → 4.5秒待つ → 画面をタップ
- 観測: 4件とも1回ずつ記録され、通知が毎回出る。通知は次に画面をさわるまで残り、消えてもボタンの位置は動かない
- Console: 出力なし

## 5-3. 第3版（翌日の取り返し・連続記録の救済・ポイント状況）
対象コミットは 24bc1b3 に未コミット差分を加えたもの。

### [EV-12] 上流設計書からの鮮度（差分は第2版の実装で、今回の検証対象に含む）
```text
$ git diff 4d54e1f..HEAD --stat
 docs/audit-report.md                          |  18 +++-
 docs/design-spec.md                           |  12 ++-
 docs/test-report.md                           |  28 ++++-
 src/frontend/App.tsx                          |   2 +-
 src/frontend/components/ChallengeItemCard.tsx |  63 ++++++++++++
 src/frontend/components/ChallengeView.tsx     | 141 ++++++++++++++++++--------
 src/frontend/components/TrainingModal.tsx     |  16 +--
 src/frontend/youtube.ts                       |   5 +
 src/shared/challenge.ts                       |  16 ++-
 tests/challenge.test.mjs                      |  13 +++
 10 files changed, 249 insertions(+), 65 deletions(-)
```

### [EV-10] 自動テスト（tests/streak-rescue は実際の POST /api/action-logs を日付を進めて呼ぶ）
```text
$ node --test tests/challenge.test.mjs tests/streak-rescue.test.mjs
✔ 6日連続→7日目に全休→翌日4種を2回ずつで8日連続になり、7日目のボーナスも1回だけ出る
✔ 日曜をヨガだけで休んでも、月曜に残り3種をもう1回ずつで「神」がつながる
…(19 行省略)
ℹ pass 21
ℹ fail 0
```

### [EV-11] 実画面（Chrome・幅390px・期間をずらした隔離コピーとローカル DB）
- 操作: 開始前の画面を開く。別の環境では、きのうの HIIT・腕立てが抜けた7日目の状態で記録 API を遮断して「やりきった！」→ 解除して今日の4種と「⏰ きのうの分」2つを記録 → 再読み込み
- 観測: 開始前は 0pt / 18,050pt と案内を表示し、記録ボタンなし。7日目は 1,350pt → 3,650pt、達成 5日 → 7日、前日が ⏰ から 🔁、7日ボーナス +1,000pt。残高 4,150pt と記録の合計が一致。遮断時は「記録できませんでした」を表示
- 観測: ページ全体の幅は 417px で、ヘッダーのはみ出し（以前からの現象）が残る
- Console: 遮断時のみ [CHALLENGE] 記録できませんでした TypeError: Failed to fetch

### [EV-13] 独立レビューの指摘の修正確認（自動テストで再現 → 修正後に通過）
```text
✔ きのうをつなぐのに使った点は、今日の「神」には数えない
✔ 2/1は1回ずつで1/31をつなぎ、2/1の「神」には別に300ptが必要
✔ 最後の記録が同時に届いても、取り返しのボーナスは払いすぎない
✔ 今日が先に300ptへ届いた後で取り返しが成立しても、両方の日に数えない
✔ 抜けを毎回翌日に取り返していれば、2日続いても「神」は切れない
```

### [EV-14] 冬休みページの表記（Chrome・幅500px）
- 操作: /winter/ を開き「1日300pt達成レシピ」を見る
- 観測: 「自重の腕立て(100pt) / HIITなら1発100pt」、運動 150 pt、合計 330pt を表示
- Console: 出力なし

## 6. 未確認事項（E-4）
- 本番での付与は 2027-01-07 以降に初めて起きる。確認手段: 当日の action_logs を照会。

## 7. 品質ゲート実行結果

```text
$ ./scripts/verify.sh test
[PASS] gate-track         フルトラック宣言。検査対象なし
[PASS] gate-testintegrity テストの skip / 自明 assertion / assertion・テスト数の純減なし
[PASS] gate-selfprotect   ゲート関連ファイルの無断改変・回避手順の埋め込みなし
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
[PASS] gate-uiverify      UI 変更に対する実行時検証の証跡を確認
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
exit 0
```
