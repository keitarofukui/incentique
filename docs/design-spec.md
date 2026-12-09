# 機能設計仕様書: 年末・冬休みスロット確率2倍＆おかえり10日間カムバックキャンペーン

- 作成日時: 2026-12-09 16:18
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 411cc8b
- 上流 Artifact: docs/investigation-report.md（対象コミット: 411cc8b）

## 0. 確定済みの前提（上流から引き継ぎ・再実測しない / §2-5）
| 事実 | 根拠 |
| :--- | :--- |
| remote `users` は 22 カラム構成でカムバック用カラムは無く、`0003` まで適用済み | [EV-3]（upstream: investigation-report.md） |
| 全アクション記録は `updateStreaks` (`src/backend/index.ts:L276`) に集約されている | [EV-1]（upstream: investigation-report.md） |
| `isSummerBonus` は `src/backend/index.ts` 内のみで参照されている | [EV-2]（upstream: investigation-report.md） |

- トラック: ミドル（マイグレーション追加＋既存 API/UI 拡張 / §2-6）
- トラック自己照合: §12 の変更対象パス = `migrations/0004_comeback_campaign.sql`, `src/backend/index.ts`, `src/frontend/types.ts`, `src/frontend/App.tsx`, `src/frontend/components/ComebackCampaignBanner.tsx`, `src/frontend/components/LoginSelectScreen.tsx`, `src/frontend/components/Dashboard.tsx`

## 1. 概要・目的
離脱中の次男（シュンタロウ）を呼び戻し10日間継続してもらう「おかえり10日間カムバック（節目計 `+5,000 pt`、1日300ptペースで既存ボーナス込み約 `13,680 pt`）」と、長男（りょーたろ）含む全ユーザー向けの「年末・冬休みボーナススロット確率2倍（12/9〜1/11、計60%当選）」を実装する。

## 2. 機能要件 / 非機能要件
- **冬休みスロット確率2倍**: JST 日付 `2026-12-09` 〜 `2027-01-11` の間、`rollGachaMultiplier()` の当選確率を2倍（10倍: 3% / 3倍: 17% / 2倍: 40% / 通常: 40%）にし、冬期専用ラベル（`'❄️冬休み確率UP中🎰 超激レア 10倍 JACKPOT！'` / `'❄️冬休み確率UP中⚡ 3倍 SUPER FEVER！'` / `'❄️冬休み確率UP中🔥 2倍 FEVER！'`）と `isWinterBonus: true` を返す（夏期は既存の `isSummerBonus: true` を維持）。
- **おかえり10日間カムバック**:
  - 対象: 最終記録日（`last_action_date`）から8日以上経過（＝7日以上未活動、`getDaysDifference >= 8`）かつ、前回開始から30日以上経過（または未開始）のユーザー。
  - 1日1pt以上記録すると `comeback_days` が +1（最大10）され、節目（Day1:`+1000`, Day3:`+500`, Day5:`+1000`, Day7:`+1000`, Day10:`+1500`、計 `+5,000 pt`）に到達すると `action_logs`（`category='bonus'`, `【🎁おかえりDayNボーナス＋Xpt！】`）と `users.current_points` に即時加算する。
  - 1日でも記録が途切れる（`getDaysDifference(comeback_last_date, logicalToday) > 1`）とミッション終了（`'none'` へ遷移し、獲得済み分は保持）。Day10 完了当日のみ `'completed'` を返し、翌日以降は `'none'`（30日クールダウン後に再発動可）。
- **UI**: ログイン選択画面で対象ユーザーに `🎁 復帰+5,000pt` バッジを表示し、ダッシュボード上部にスマホでも縦幅を取らないコンパクトな告知・進捗バナーを表示する。

## 3. データフロー全経路
### [EV-1] `/api/users` と `/api/users/:id/summary` の呼び出し箇所確認
$ grep -rn "/api/users" src/
src/frontend/App.tsx:143:      const res = await fetch(`/api/users/${userId}/summary`);
src/frontend/App.tsx:175:        fetch('/api/users'),
src/backend/index.ts:517:app.get('/api/users', async (c) => {
src/backend/index.ts:540:app.get('/api/users/:id/summary', async (c) => {

### [EV-2] 復帰対象ユーザーの実測確認
$ npx wrangler d1 execute quest-db --remote --command "SELECT id, name, last_action_date FROM users WHERE id = 'user_1784723445812_y29a';"
│ user_1784723445812_y29a │ シュンタロウ │ 2026-11-20       │

### 変更後経路
1. `migrations/0004_comeback_campaign.sql` により `users` テーブルに `comeback_started_date TEXT`, `comeback_last_date TEXT`, `comeback_days INTEGER DEFAULT 0` を追加。
2. `UserPenaltyRecord` (`src/backend/index.ts:L132-139`) に上記 3 カラムを追加。
3. 共通ヘルパー `computeComebackStatus(user, logicalToday): ComebackStatus`:
   - `MILESTONES = { 1: 1000, 3: 500, 5: 1000, 7: 1000, 10: 1500 }`
   - `calcEarned(days)`: `Object.entries(MILESTONES)` で `Number(d) <= days` の総和。`nextMilestone(days)`: `Number(d) > days` の最小エントリ（無ければ `null`）。
   - `inCooldownWindow = Boolean(user.comeback_started_date && getDaysDifference(user.comeback_started_date, logicalToday) < 30)`
   - ① `inCooldownWindow && user.comeback_last_date && Number(user.comeback_days) >= 1`:
     - `diffLast = getDaysDifference(user.comeback_last_date, logicalToday)`
     - `days = Number(user.comeback_days)`
     - `days === 10 && user.comeback_last_date === logicalToday` ➔ `status: 'completed'`, `currentDays: 10`, `doneToday: true`
     - `days < 10 && diffLast <= 1` ➔ `status: 'active'`, `currentDays: days`, `doneToday: user.comeback_last_date === logicalToday`
     - それ以外（途切れ・10日完走翌日以降）➔ `status: 'none'`
   - ② `!inCooldownWindow && user.last_action_date && getDaysDifference(user.last_action_date, logicalToday) >= 8` ➔ `status: 'eligible'`, `currentDays: 0`, `doneToday: false`
   - ③ その他 ➔ `status: 'none'`, `currentDays: 0`, `doneToday: false`
4. `updateStreaks(db, userId)` (`src/backend/index.ts:L276-510`):
   - `SELECT` 句に `comeback_started_date, comeback_last_date, comeback_days` を追加し、`user.last_action_date` 上書き前に元値で判定。
   - 進行中（`!inCooldownExpired && comeback_last_date && comeback_last_date !== logicalToday && getDaysDifference(comeback_last_date, logicalToday) === 1 && comeback_days >= 1 && comeback_days < 10`）➔ `newComebackDays = comeback_days + 1`, `newComebackLastDate = logicalToday`, `updatesRequired = true`。節目なら `bonusPointsTotal += MILESTONES[newComebackDays]`。
   - 新規開始（上記非該当かつ `user.last_action_date && user.last_action_date !== logicalToday && getDaysDifference(user.last_action_date, logicalToday) >= 8 && (!comeback_started_date || getDaysDifference(comeback_started_date, logicalToday) >= 30)`）➔ `newComebackStartedDate = logicalToday`, `newComebackLastDate = logicalToday`, `newComebackDays = 1`, `updatesRequired = true`, `bonusPointsTotal += 1000`。
   - `UPDATE users` (`L486-491`) に `comeback_started_date = ?, comeback_last_date = ?, comeback_days = ?` を追加し、`bonusMessages` 経由で `action_logs` へ記録。
5. `GET /api/users` (`L517-538`): `SELECT` 句に上記 3 カラム（`pin_code` 除外厳守）を追加し、`comebackEligible: status === 'eligible' || status === 'active'` を返却。
6. `GET /api/users/:id/summary` (`L540-715`): 同 3 カラムを追加し、`summary.winterCampaign = { active: isWinterCampaignPeriod(), endDate: '2027-01-11' }` および `summary.comeback = computeComebackStatus(user, logicalToday)` を返却。
7. `LoginSelectScreen.tsx` / `Dashboard.tsx` + `ComebackCampaignBanner.tsx`: API 返却値に基づきバッジと進捗バナーを描画。

## 4. 🛡️ 機密フィールド台帳と漏洩遮断設計（G-7）
| フィールド | 機密度 | 既存の露出経路（実測） | 遮断策（具体実装） |
| :--- | :--- | :--- | :--- |
| `comeback_started_date`, `comeback_last_date`, `comeback_days` | 低（ゲーム進行状態） | `GET /api/users` (`src/backend/index.ts:L524`) | 既存のカラム列挙 `SELECT` に3カラムのみ追記し、`pin_code` 等の機密カラムは絶対に列挙しない・`SELECT *` 禁止。 |

## 5. 🗄️ DB マイグレーション DDL（全文 / G-4）
ファイル: `migrations/0004_comeback_campaign.sql`
```sql
ALTER TABLE users ADD COLUMN comeback_started_date TEXT;
ALTER TABLE users ADD COLUMN comeback_last_date TEXT;
ALTER TABLE users ADD COLUMN comeback_days INTEGER DEFAULT 0;
```
適用手順（local / remote 両方）:
```bash
yes | npx wrangler d1 migrations apply quest-db --local
yes | npx wrangler d1 migrations apply quest-db --remote
npx wrangler d1 execute quest-db --local --command "PRAGMA table_info(users);"
npx wrangler d1 execute quest-db --remote --command "PRAGMA table_info(users);"
```

## 6. API 契約（パスは既存 `/api/users` と `/api/users/:id/summary` をそのまま利用）
| メソッド & パス | リクエスト | 成功レスポンス (200) | エラーレスポンス |
| :--- | :--- | :--- | :--- |
| `GET /api/users` | なし | `{ success: true, users: User[] }`（`comebackEligible: boolean` を付与） | `500 { success: false, error: string }` |
| `GET /api/users/:id/summary` | パスパラメータ `id` | `{ success: true, summary: UserSummary }`（`winterCampaign`, `comeback` を追加） | `404 { success: false, error: 'User not found' }` / `500 { success: false, error: string }` |

### TypeScript `interface` 全文（`src/frontend/types.ts`）
```ts
export interface ComebackStatus {
  status: 'none' | 'eligible' | 'active' | 'completed';
  currentDays: number;
  doneToday: boolean;
  totalBonusMax: number;
  earnedBonusTotal: number;
  nextMilestoneDay: number | null;
  nextMilestonePoints: number | null;
}

export interface WinterCampaignInfo {
  active: boolean;
  endDate: string;
}
```
- `User` に `comebackEligible?: boolean;` を追加。
- `UserSummary` に `winterCampaign?: WinterCampaignInfo; comeback?: ComebackStatus;` を追加。

## 7. 🙈 エラーハンドリング仕様（G-5・5 状態の表）
| 状態 | `GET /api/users/:id/summary` (`App.tsx:L141-156`) | `GET /api/users` (`App.tsx:L172-216`) |
| :--- | :--- | :--- |
| **成功 (200)** | `winterCampaign` / `comeback` を反映してバナー描画 | `users` へ `comebackEligible` を反映し、0件時のみ登録モーダル表示 |
| **4xx** | `console.error('[USER_SUMMARY] failed', res.status, body)` を記録し既存値を維持（バナー非表示） | `else` 分岐で `console.error('[USERS] failed', uRes.status, await uRes.text())` を記録し、登録モーダルへ誤遷移させず空表示＋エラーメッセージ維持 |
| **5xx** | 同上（誤ったキャンペーン表示を出さない） | 同上 |
| **ネットワーク断 / タイムアウト** | `catch` で `console.error('[USER_SUMMARY] network error', err)` を記録し通常動作を維持 | `catch` で `console.error('[USERS] network error', err)` を記録 |

## 8. 🏛️ アーキテクチャ選定と却下案（G-8）
- **カムバック状態管理**: `users` テーブルへの 3 カラム追加（`0004_comeback_campaign.sql`）＋ `updateStreaks` 内での一括更新を採用。理由: 既存の連続日数と同じトランザクション的流れで確実に更新でき、`action_logs` スキャンよりも D1 `rows_read` が極小（1行読み取り）で済むため。却下案: `action_logs` の毎回全件スキャン（D1 読み取り課金増大のため却下）。
- **冬休みスロット確率判定**: `isWinterCampaignPeriod()` で JST 日付レンジ（`2026-12-09`〜`2027-01-11`）を判定し、既存の `rollGachaMultiplier()` を拡張。

## 9. 🧪 受け入れ基準（検証コマンド付き）
1. `npx wrangler d1 execute quest-db --local --command "PRAGMA table_info(users);"` および `--remote` の両方で `comeback_started_date`, `comeback_last_date`, `comeback_days` が存在すること。
2. `curl -i -s "https://quest-habit-app.keitaro-fukui.workers.dev/api/users"` が 200 を返し、`pin_code` が含まれず、シュンタロウ（`user_1784723445812_y29a` / [EV-2]）で `comebackEligible: true` であること。
3. `curl -i -s "https://quest-habit-app.keitaro-fukui.workers.dev/api/users/user_1784723445812_y29a/summary"` が 200 を返し、`winterCampaign.active: true` および `comeback.status: "eligible"` が返ること。
4. ローカル D1 テストユーザーでアクション実行（`POST /api/action-logs` または `POST /api/quizzes/answer`）し、冬休み期間中ラベル（`❄️冬休み確率UP中` または `通常`）の応答および 7日以上未活動状態でのカムバック Day1 `+1,000pt` 加算（`action_logs` 記録・`comeback_days=1`）が実測できること（テスト後ローカル DB ロールバック可）。
5. `npx tsc --noEmit && npm run build` が 0 error で通り、実画面検証（G-13：`browser` サブエージェント接続可能時は実操作、未接続時はユーザー確認の上デプロイ後手動確認）を実施すること。

## 10. 📋 前提条件・ブロッカー
なし。

## 11. UI / コンポーネント設計
- **重複点検**: `PersonalStreakCard.tsx` は通常の連続記録（1pt+/100pt+/300pt+）と全制覇を表示。カムバック進捗と冬休み確率2倍告知は `ComebackCampaignBanner.tsx` に分離して最上部へ配置。
- **`ComebackCampaignBanner.tsx`（スマホ向けコンパクト設計）**:
  - 冬休みスロット帯: `winterCampaign?.active === true` のときのみ 1行コンパクト表示（`❄️ 年末・冬休み確率2倍中！（1/11まで・60%で2〜10倍）`）
  - おかえり10日間カムバックカード: `comeback && comeback.status !== 'none'` のときのみ表示:
    - ヘッダー: `🎁 おかえり10日間ミッション` ＋ `進行: N/10日目`（or `未開始: 今日1問で+1,000pt` / `完了: コンプリート！`）
    - 5つの節目ステップを **横5列 (`grid-cols-5 gap-1`)** でコンパクト表示（`1日 +1000`, `3日 +500`, `5日 +1000`, `7日 +1000`, `10日 +1500`）
    - 1行補足（中1にもわかる明快表現）: `1日1回記録するだけで計+5,000pt！さらに1日300pt×10日で合計約13,680pt狙える！`
    - `!doneToday && status !== 'completed'` 時は `onNavigate('quiz')` のワンタップボタンを表示。
- **`LoginSelectScreen.tsx`**: `user.comebackEligible` が `true` のカード上部に `🎁 復帰+5,000pt` バッジを表示。
- **`App.tsx`**: `fetchData` の `!uRes.ok` 分岐で `console.error` を記録し、登録モーダルへの誤誘導を防ぐ（G-5）。

## 12. 実装タスクチェックリスト（依存順・1 タスク 1 コミット・完了条件付き）
- [x] T1: `migrations/0004_comeback_campaign.sql` 作成および local/remote 適用 / 完了条件: `PRAGMA table_info(users);` で両環境確認
  → 実装: `migrations/0004_comeback_campaign.sql` を作成し `--local` / `--remote` 双方へ適用。`PRAGMA table_info(users);` で `comeback_started_date` (cid=22), `comeback_last_date` (cid=23), `comeback_days` (cid=24) の実在を確認。
- [x] T2: `src/frontend/types.ts`, `src/backend/index.ts`（冬休み確率2倍＋`bonusLabel`・`UserPenaltyRecord`・`computeComebackStatus`・`updateStreaks` カムバック報酬・`/api/users` & `/summary` 返却）実装 / 完了条件: `npx tsc --noEmit` 0 error
  → 実装: `src/frontend/types.ts:L44-236`, `src/backend/index.ts:L64-865` 実装完了。`tsc 0 error`。
- [x] T3: `src/frontend/App.tsx`（`uRes` エラー処理G-5強化）, `src/frontend/components/ComebackCampaignBanner.tsx`, `LoginSelectScreen.tsx`, `Dashboard.tsx` 実装 / 完了条件: `npx tsc --noEmit && npm run build` 0 error
  → 実装: `App.tsx:L212-217`, `ComebackCampaignBanner.tsx`, `LoginSelectScreen.tsx:L73-86`, `Dashboard.tsx:L137-140` 実装完了。`tsc 0 error` / `npm run build` 成功。

## 13. 未確認事項（E-4）
なし。

## 14. 品質ゲート実行結果（G-11）
$ /Users/fukuikeitaro/antigravity-agents/scripts/verify.sh design
========================================================
 verify.sh  role=design  base=HEAD  repo=game
 HEAD=411cc8b  branch=main
========================================================
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
--------------------------------------------------------
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）

## 15. 改訂履歴（差分改訂 / §2-5）
| 版 | 指摘 # | 変更したセクション | 1 行要約 |
| :--- | :--- | :--- | :--- |
| 1.0 | - | 初版作成 | 初版作成 |
| 1.1 | DR-1〜4 | §2, §3, §7, §9, §11, §12 | `App.tsx` G-5修正、`[EV-2]`追加、冬休み`bonusLabel`・`computeComebackStatus`詳細・`UserPenaltyRecord`・検証手順追記 |
