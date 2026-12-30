# 機能設計仕様書: 1か月チャレンジ（2027年1月）

- 作成日時: 2026-12-30 17:29
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 66f706c
- トピック: monthly-challenge-202701
- 上流 Artifact: なし（ユーザー直接要求。調査未実施）
- トラック: ミドル（製品コード差分が200行を超えるため。スキーマ・認証・外部 API の変更なし）

## 1. 目的と要件
- 2027-01-01〜01-31。4種（骨盤ヨガ・HIIT・腹筋・腕立て）の記録で1日達成。日曜は骨盤ヨガのみで達成。
- 達成日数の累計 7/14/21/31 日で 1000/2000/2000/5000pt を各1回付与。31日はすべての日の達成が必要。
- 進み具合をカレンダーで表示。素点は HIIT 全身・腕立て自重を 100pt に変更（本番の training_menus の値の更新）。

## 2. データフロー
運動ログ登録 → action_logs → 既存の updateStreaks → syncChallenge が集計・付与 → 応答の challengeBonus。
画面は GET /api/challenge/:userId で同じ syncChallenge の結果を読む。

【実測】連続記録の集計は category 'bonus' を除外するため、チャレンジボーナスは素点判定に影響しない [EV-1]

### [EV-1] 既存の集計条件
```text
$ grep -n "category NOT IN ('bonus'" src/backend/index.ts
509:      AND category NOT IN ('bonus', 'parent_adjustment')
```

## 3. 機密フィールド台帳（G-7）
新しいカラムなし。API は日付・種目・達成日数・付与済みの節目だけを返す。氏名・感想文・PIN は返さない。

## 4. API 契約
| パス | 成功 | 失敗 |
| :--- | :--- | :--- |
| GET /api/challenge/:userId | 200 { success, progress: { today, days, completedDays, awardedDays, newBonus } } | 404 / 500 { success: false, error } |
| POST /api/action-logs（既存） | 200 に challengeBonus を追加 | 変更なし |

## 5. エラー仕様（G-5）
| 状態 | 挙動 |
| :--- | :--- |
| GET 4xx/5xx | 画面にステータスと原文、console.error |
| GET 通信断 | 画面に「通信に失敗しました」、console.error |
| 記録後の付与失敗 | 記録は成立済みのため 200 のまま、サーバーで console.error。次の記録か画面表示時に付与 |

## 6. 方式と却下案（G-8）
- 採用: ログIDを「チャレンジ×ユーザー×節目」で固定し、加算と記録を D1 batch の1トランザクションで行う。
- 却下: 専用テーブル（ログから導けるため不要）、クライアント側での達成判定（改ざん・不一致の元）。

## 7. 受け入れ基準
- 全日達成で合計 10,000pt、再計算・同時実行でも増えない: tests/challenge.test.mjs
- 朝4時区切り・期間の端・日曜の判定: 同上
- 実画面でカレンダー表示、記録直後の付与、通信断のエラー表示を確認

## 8. 未確認事項（E-4）
- 本番での付与は 2027-01-07 以降に初めて起きる。確認手段: 当日の action_logs の log_challenge_202701_* を照会。

## 9. 品質ゲート実行結果

```text
$ ./scripts/verify.sh design
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
exit 0
```
