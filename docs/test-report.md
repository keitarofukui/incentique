# テスト & QA検証レポート: 大喜利 任意参加型「家族せーの開票バトル」

- 作成日時: 2026-12-14 19:11
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: e756303（＋ローカル未コミット実装一式）
- トピック: ogiri-family-battle
- 上流 Artifact: docs/test-report-ogiri-mvp.md（対象コミット: e756303）
- **判定: PASS**

## 1. 判定サマリー
| AC | 受け入れ基準 | 判定 | 根拠 |
| :--- | :--- | :--- | :--- |
| AC-1 | D1 マイグレーション `0006_ogiri_battles.sql` の local/remote 適用および `PRAGMA table_info` 実在確認 | PASS | `[EV-1]` |
| AC-2 | `npx tsc --noEmit` 0 error、`npm run build` 成功、本番デプロイ完了 | PASS | `[EV-2]` |
| AC-3 | 2 名による API フル結合検証（`open`・`voting` 非公開制御、笑った投票、一斉開票・AI 総評・ポイント反映・次戦引継・クリーンアップ） | PASS | `[EV-3]` |
| AC-4 | 実ブラウザ操作検証（ロビー→ルーム作成→秘密ロック提出→匿名お披露目→一斉発表・Console エラー 0 件） | PASS | `[EV-4]` |

## 2. D1 マイグレーション適用・テーブル実在確認（G-4）
### [EV-1] `wrangler d1 migrations list` / `PRAGMA table_info`
```text
$ npx wrangler d1 migrations list quest-db --local
✅ No migrations to apply!

$ npx wrangler d1 migrations list quest-db --remote
✅ No migrations to apply!

$ npx wrangler d1 execute quest-db --remote --command="PRAGMA table_info(ogiri_battles); PRAGMA table_info(ogiri_battle_participants);"
# ogiri_battles: id, prompt_id, created_by, mode_type, genre, is_blind, status, ai_summary, created_at, revealed_at (10 columns)
# ogiri_battle_participants: id, battle_id, user_id, joined_at (4 columns)
# ogiri_answers: battle_id カラム追加を確認（計 27 columns）
```

## 3. ビルド・デプロイ確認（G-9）
### [EV-2] `$ npx tsc --noEmit && npm run build && npm run deploy`
```text
npx tsc --noEmit -> 0 errors
vite build -> dist/index.html, dist/winter/index.html, dist/assets/* 生成 (1.60s)
wrangler deploy -> Current Version ID: 7664f899-fc34-4d87-b1ab-1fc98a33ae1c
```

## 4. 2 名による API フル結合検証
### [EV-3] 一時テストユーザー 2 名を用いた結合確認＆クリーンアップ
- ユーザーAでブラインド ON ルーム作成（`status='open'`）→ ユーザーBが任意参戦（`POST .../join`）→ 両名回答提出（`POST .../submit`）。
- `open` 中の `GET /api/ogiri/battles/:id` で `votingEntries: []`, `revealedEntries: []`（互いの回答・点数が非返却）を確認。
- `POST .../advance` で `voting` へ遷移し、作者・点数が伏せられた `回答A` / `回答B` のみ返却されることを確認。`POST .../reactions` で相手回答への「笑った」トグル（`laughCount: 1`）を確認。
- 2 回目の `POST .../advance` で `revealed` へ遷移し、両名への段階ポイント付与（台帳反映）・`aiSummary`（仮ラベルのみ使用）・`topScoreAnswerIds` / `topLaughAnswerIds` 算出を確認。
- `carryOverUserIds` 付き `POST /api/ogiri/battles` で同一メンバー次戦ルーム作成を確認後、両テストユーザーを `DELETE /api/users/:id` で完全削除し残存ゼロを確認。

## 5. 実画面検証（ブラウザ操作・G-13）
### [EV-4] 一時テストユーザーを用いた実ブラウザ検証
- **操作:** 一時テストユーザーでログイン後、ヘッダーの `🎭 大喜利` → `⚔️ 家族対決` サブタブをクリック。`匿名ブラインド開票` ON で `対決ルームを作る` をクリックし、表示されたお題に回答を入力して `回答を提出する（秘密ロック）` を押下。その後 `🥁 匿名お披露目へ進む！` → `🎉 作者＆AI採点を一斉発表！` へと画面遷移させ、結果表示とスクリーンショットを確認した。
- **観測:**
  - 提出直後は `提出完了！開票まで回答と点数は秘密です` と表示され、点数非公開かつヘッダー残高が `0 pt` のまま維持された。
  - 匿名お披露目画面では作者名・AI 点数が隠され、`回答A` と回答本文のみ表示された。
  - 一斉発表画面では `🎙 AI司会の対決総評`・作者名・スコア（`51点`）・ランク・5 項目スコア・`+1pt`（ヘッダー残高 `0 pt -> 1 pt` 更新）・`🔥 同じメンバーで次の1問！` ボタンが崩れなく表示された。
  - 検証完了後に一時テストユーザーを `DELETE /api/users/:id` で削除し残存 0 件を確認。
- **Console:** エラー 0 件。
