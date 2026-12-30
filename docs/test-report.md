# テスト & QA検証レポート: 1か月チャレンジ（2027年1月）

- 作成日時: 2026-12-30 17:29
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 66f706c（未コミット差分を対象）
- トピック: monthly-challenge-202701
- 上流 Artifact: docs/design-spec.md（対象コミット: 66f706c）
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
