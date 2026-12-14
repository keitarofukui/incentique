# テスト & QA検証レポート: 大喜利機能（AI採点 Ver.2.0 / 二段審査 / 殿堂入り）

- 作成日時: 2026-12-14 18:41
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: bf97c61（＋ローカル未コミット実装一式）
- トピック: ogiri-feature
- 上流 Artifact: なし（ユーザー提供 `ogiri-spec.md` / `ogiri-calibration.md` を正本として実装）
- **判定: PASS**

## 1. 判定サマリー
| AC | 受け入れ基準 | 判定 | 根拠 |
| :--- | :--- | :--- | :--- |
| AC-1 | D1 マイグレーション `0005_ogiri.sql` の local/remote 適用および `PRAGMA table_info` 実在確認 | PASS | `[EV-1]` |
| AC-2 | 付録 10 回答キャリブレーション（平均 55〜65 点 / 80 点以上 1〜2 件 / ブレ ±5 点以内） | PASS | `[EV-2]` |
| AC-3 | `npx tsc --noEmit` 0 error、`npm run build` 成功、Workers デプロイ＆HTTP 200 確認 | PASS | `[EV-3]` |
| AC-4 | 実ブラウザ操作検証（お題生成→採点→同一回答 0pt→履歴連携→殿堂入り表示・Console エラー 0 件） | PASS | `[EV-4]` |
| AC-5 | 90 点以上殿堂入り掲載・笑ったスタンプ・取り下げ API 検証＆テストデータ完全削除 | PASS | `[EV-5]` |

## 2. D1 マイグレーション適用・テーブル実在確認（G-4）
### [EV-1] `wrangler d1 migrations list` / `PRAGMA table_info`
```text
$ npx wrangler d1 migrations list quest-db --local
✅ No migrations to apply!

$ npx wrangler d1 migrations list quest-db --remote
✅ No migrations to apply!

$ npx wrangler d1 execute quest-db --remote --command="PRAGMA table_info(ogiri_prompts); PRAGMA table_info(ogiri_answers); PRAGMA table_info(ogiri_reactions);"
# ogiri_prompts: id, user_id, prompt_text, mode_type, genre, hint_revealed, created_at (7 columns)
# ogiri_answers: id, prompt_id, user_id, parent_answer_id, answer_text, normalized_answer, score_total, score_breakdown_json, rank, logic_analysis, logic_types_json, one_line_comment, feedback_json, brushup_text, beta_example, mode_type_matched, assist_flag, points_awarded, point_breakdown_json, is_hall_of_fame, hall_of_fame_at, scored_model, primary_score, review_status, sealed_beta_text, created_at (26 columns)
# ogiri_reactions: id, answer_id, user_id, reaction_type, created_at (5 columns)
```

## 3. 10 回答キャリブレーションテスト（`gemini-3.8-flash`）
### [EV-2] `$ node scripts/test_ogiri_calibration.mjs` 実測結果
- モデル: `gemini-3.8-flash`（`temperature: 0.25`, `thinkingLevel: MEDIUM`）
- **平均点: 58.5 点**（基準: 55〜65 点）
- **80 点以上件数: 1 件**（#7 = 80 点、基準: 1〜2 件）
- **90 点以上件数: 0 件**（基準: 0 件）
- **キャップ確認**: #2 = 45 点（納得感 7 点）、#3 = 49 点（引き算 8 点）でいずれも 65 点以下
- **同一回答ブレ**: #1 (`43` vs `46`, 差 3 点)、#5 (`73` vs `72`, 差 1 点)、#7 (`80` vs `77`, 差 3 点) — 最大 ±3 点（基準: ±5 点以内）
- **平均応答時間**: 9,712 ms
- **総合判定**: `PASS`

## 4. ビルド・デプロイ・疎通確認（G-9）
### [EV-3] `$ npx tsc --noEmit && npm run build && npm run deploy`
```text
npx tsc --noEmit -> 0 errors
vite build -> dist/index.html, dist/winter/index.html, dist/assets/* 生成 (1.30s)
wrangler deploy -> Current Version ID: 3f23427a-4e5d-4bde-a7cf-f4e6508a1590
GET /api/ogiri/hall-of-fame -> HTTP/2 200 {"success":true,"entries":[],"stats":{"allTimeHighScore":0,"pointsToHallOfFame":90,"userBestScore":0,"totalEntries":0}}
```

## 5. 実画面検証（ブラウザ操作・G-13）
### [EV-4] 一時テストユーザーを用いた実ブラウザ E2E 検証
- **操作:** 一時テストユーザーでログイン後、ヘッダーの `🎭 大喜利` タブをクリックし、`お題を出す` ボタンをクリック。表示されたお題に対して回答を入力し `AIに採点してもらう` をクリックして画面遷移・採点結果を待機。さらに `同じお題でもう一答` をクリックし同一回答を再入力・送信した上で、`📅 履歴` タブと `🏆 殿堂入り` サブタブへ画面遷移してスクリーンショットを確認した。
- **観測:**
  - ライトテーマ上で生成お題（`「この学校、なんかおかしい…」一体どんな学校？`）が高コントラストで視認でき、1 回目採点で `72点（良回答）`・一言講評・ロジック解剖・5 項目スコアバー・添削・`+5 pt` 付与（ヘッダー残高 `0 pt -> 5 pt`）が表示された。ブラッシュアップ完成文はデフォルト非表示（`ヒント（完成文）を見る` ボタンのみ表示）を確認。
  - 同一回答の再送信時は `74点（良回答）` に対し獲得ポイント `+0 pt`（`同一・類似回答のため対象外`）となり、残高が `5 pt` のまま増えないことを確認。
  - `📅 履歴` タブに `🎭 大喜利` カテゴリで記録され、`🏆 殿堂入り` サブタブで `歴代最高記録` と `あと○点で殿堂入り` の表示を確認。
- **Console:** エラー 0 件（失敗ネットワークリクエスト 0 件）。

### [EV-5] 90 点以上殿堂入り API 結合検証＆テストデータ完全削除
- 一時テストユーザー専用の 92 点（アシスト無）データにて、`POST .../hall-of-fame` (`isHallOfFame: true`) → `GET /api/ogiri/hall-of-fame` 掲載確認 → `POST .../reactions` (`laughCount: 1, userReacted: true`) → `DELETE .../hall-of-fame` (`isHallOfFame: false`) の正常動作を確認。
- 検証完了後、`DELETE /api/users/<testUserId>` を実行し、テスト用ユーザー・ログ・大喜利データを完全削除し `entries: []`・`allTimeHighScore: 0` に戻ったことを確認。
