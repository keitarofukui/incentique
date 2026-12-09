# 調査報告レポート: 年末・冬休みスロット確率2倍＆おかえり10日間カムバックキャンペーン

- 作成日時: 2026-12-09 16:17
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 411cc8b
- トラック: ミドル

## 1. 結論サマリー
- 依頼内容: 離脱中の次男を呼び戻し継続させる「おかえりなさい！10日間カムバック（計+5,000pt）」と、長男含む全員向けの「年末・冬休みスロット確率2倍（12/9〜1/11、60%当選）」を実装する。
- 【実測】現状構造（1 行断定）: `rollGachaMultiplier` (`src/backend/index.ts:L78-108`) は2026年7〜8月の夏休みのみ確率2倍であり、`users` テーブルにはカムバック進行状況を保持するカラムが存在しない [EV-1] [EV-3]。
- 【実測】修正すべき箇所: `migrations/0004_comeback_campaign.sql`（新規）、`src/backend/index.ts:L64-108, L276-645`、`src/frontend/types.ts`、`src/frontend/components/LoginSelectScreen.tsx`、`src/frontend/components/Dashboard.tsx`
- トラック: ミドル（マイグレーション追加＋既存ストリーク・ガチャ・UI拡張であり、認証・決済・破壊的変更なし / §2-6）

## 1-1. 確定済みの前提（下流は再実測しない / §2-5）
| 事実 | 根拠 | 重い実測か |
| :--- | :--- | :--- |
| remote `users` テーブルは 22 カラム構成でカムバック用カラムは無い | [EV-3] | はい |
| 既存マイグレーションは `0003` まで適用済み（次の連番は `0004`） | [EV-3] | はい |
| `isSummerBonus` は `src/backend/index.ts` 内でのみ参照されており、フロントは `bonusLabel` をそのまま表示 | [EV-2] | - |

## 2. 実測エビデンス
### [EV-1] `isSummerBreakPeriod` / `updateStreaks` の全数検索
$ grep -rn "isSummerBreakPeriod\|updateStreaks" src/backend/
src/backend/index.ts:64:function isSummerBreakPeriod(): boolean {
src/backend/index.ts:79:  const isSummer = isSummerBreakPeriod();
src/backend/index.ts:276:async function updateStreaks(db: any, userId: string): Promise<void> {
src/backend/index.ts:1397:      await updateStreaks(c.env.DB, body.userId);
src/backend/index.ts:1497:        await updateStreaks(c.env.DB, body.userId);
src/backend/index.ts:1911:    await updateStreaks(c.env.DB, body.userId);
- 【実測】全アクション記録経路が `updateStreaks` に集約されており、ここにカムバック判定を組み込めば漏れなく発動する [EV-1]。

### [EV-2] `isSummerBonus` の参照全数検索
$ grep -rn "isSummerBonus\|isSummer" src/
src/backend/index.ts:64:function isSummerBreakPeriod(): boolean {
…(中略: 計 7 件、すべて `src/backend/index.ts` 内)
- 【実測】冬休み確率UPは `rollGachaMultiplier` の期間判定と `bonusLabel` 拡張で完結する [EV-2]。

### [EV-3] remote D1 `users` スキーマとマイグレーション状況
$ npx wrangler d1 execute quest-db --remote --command "PRAGMA table_info(users);" && npx wrangler d1 migrations list quest-db --remote
│ 19  │ inactivity_penalty_stage  │ INTEGER  │ 0       │ 0                 │ 0  │
│ 20  │ last_penalty_date         │ TEXT     │ 0       │ null              │ 0  │
│ 21  │ penalty_base_date         │ TEXT     │ 0       │ null              │ 0  │
✅ No migrations to apply!
- 【実測】`users` テーブルにはカムバック追跡カラムがなく、`0004` 番のマイグレーション追加が必要 [EV-3]。

### [EV-4] 現行 `point_rules` 実測値
$ npx wrangler d1 execute quest-db --remote --command "SELECT category, title, points FROM point_rules;"
│ bonus_300pt             │ 🎉 1日300pt突破ボーナス       │ 50     │
│ streak_god_threshold    │ 👑 神連続ボーナス素点閾値     │ 300    │
│ streak_god_multiplier   │ 👑 神連続ボーナス係数         │ 100    │
…(中略: 計 16 件)
- 【実測】現行の1日300pt×10日連続で既存8,680pt＋おかえり+5,000pt＝約13,680pt超となる設計が成立する [EV-4]。

### [EV-5] 対象コード引用 (`src/backend/index.ts:L64-76`)
$ sed -n '64,76p' src/backend/index.ts
```ts
function isSummerBreakPeriod(): boolean {
  const now = new Date();
  const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jstNow.getUTCFullYear();
  const month = jstNow.getUTCMonth() + 1;
  if (year === 2026 && (month === 7 || month === 8)) {
    return true;
  }
  return false;
}
```
- 【実測】7〜8月のみ true を返す固定判定である [EV-5]。

## 3. 該当コードの直接引用
`src/backend/index.ts:L320-334`
```ts
  if (user.last_action_date !== logicalToday) {
    updatesRequired = true;
    newLastActionDate = logicalToday;
    ...
```
- 【実測】`user.last_action_date` と `logicalToday` の日数差 `getDaysDifference(user.last_action_date, logicalToday)` で未活動日数を正確に判定できる（`src/backend/index.ts:L320-334`）。

## 4. 根本原因（なぜなぜ）
- Why1: 年末・冬休みの確率UPおよび7日以上未活動ユーザー向けの10日間カムバック報酬が機能しない ← [EV-3] [EV-5]
- Why2: ガチャ期間判定が夏休み固定であり、カムバック進行状態カラム・判定処理・UIバナーが未実装である ← [EV-2] [EV-3]

## 5. 影響範囲（全数）
- 検索コマンド: `grep -rn "isSummerBreakPeriod\|updateStreaks" src/backend/` → ヒット 6 件、および関連 5 ファイル:
| ファイル | 該当箇所 | 影響内容 |
| :--- | :--- | :--- |
| `migrations/0004_comeback_campaign.sql` | 新規 | `users` に `comeback_started_date`, `comeback_last_date`, `comeback_days` 追加 |
| `src/backend/index.ts` | `L64-108, L276-645` | 冬休み確率UP、カムバック判定＆節目報酬付与、`/api/users`・`/api/users/:id/summary` 返却 |
| `src/frontend/types.ts` | `L20-45, L190-215` | `User` / `UserSummary` に `comeback` 状態と `winterCampaignActive` 追加 |
| `src/frontend/components/LoginSelectScreen.tsx` | `L62-90` | 7日以上未活動・進行中アカウントへ `🎁 復帰+5,000pt` バッジ表示 |
| `src/frontend/components/Dashboard.tsx` | `L56-140` | 冬休みスロット確率2倍バナー＋おかえり10日間カムバック進捗バナー表示 |

## 6. 二次被害リスク候補（G-7）
| リスク経路 | 実測ヒット箇所 | 想定被害 |
| :--- | :--- | :--- |
| `GET /api/users` 公開エンドポイント | `src/backend/index.ts:L524` | `pin_code` は絶対に SELECT しない（既存のカラム列挙を維持し、`comeback_*` 3カラムのみ追記）。 |

## 7. 否定された仮説（E-5・必須）
| 立てた仮説 | 検証コマンド | 棄却の根拠 |
| :--- | :--- | :--- |
| `LuckyGachaModal.tsx` に `isSummerBonus` 専用の夏休みハードコード表示がある | `grep -rn "isSummerBonus\|isSummer" src/` [EV-2] | フロントに参照は 0 件であり、バックエンドの `bonusLabel` のみで表示制御されている。 |

## 8. 未確認事項（E-4）
| 未確認項目 | 確認手段 | ブロッカー理由 |
| :--- | :--- | :--- |
| なし | - | - |

## 9. 推奨アクション（方向性のみ・実装しない）
1. `migrations/0004_comeback_campaign.sql` で `users` に `comeback_started_date`, `comeback_last_date`, `comeback_days` を追加する（local/remote 適用）。
2. `rollGachaMultiplier()` で冬休み期間（2026-12-09 〜 2027-01-11）の当選確率を2倍（60%）にし、`updateStreaks()` で7日以上未活動からの10日間カムバック報酬（Day1:+1000, Day3:+500, Day5:+1000, Day7:+1000, Day10:+1500 計+5,000pt）を自動付与する。
3. ログイン画面とダッシュボード上部にコンパクトなキャンペーンバナー・進捗バーを追加する。

## 10. 品質ゲート実行結果（G-11）
$ /Users/fukuikeitaro/antigravity-agents/scripts/verify.sh investigate
========================================================
 verify.sh  role=investigate  base=HEAD  repo=game
 HEAD=411cc8b  branch=main
========================================================
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
[PASS] gate-coverage      実測 5 件 / カテゴリ網羅 3/4
--------------------------------------------------------
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
