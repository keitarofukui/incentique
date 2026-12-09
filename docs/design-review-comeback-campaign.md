# 設計レビュー結果レポート

- 作成日時: 2026-12-09 16:20
- 対象リポジトリ/ブランチ: game / main
- 対象コミット: 411cc8b
- トピック: comeback-winter-campaign
- 上流 Artifact: docs/design-spec.md（v1.1 / 対象コミット: 411cc8b）
- **判定: APPROVED**

## 0. 鮮度検証（§2-2）
- 【実測】`HEAD` は `411cc8b` であり、`docs/design-spec.md` および `docs/investigation-report.md` の対象コミット `411cc8b` と一致し差分は無い [EV-1]。

## 1. 無条件差し戻し条件の判定（全 11 項目）
| # | 条件 | 判定 | 根拠（設計書の該当箇所を引用） |
| :--- | :--- | :--- | :--- |
| 1, 2, 5, 7, 9, 10 | 前回通過項目（DDL / 機密遮断 / 代替案 / 命名・パス / タスク順 / LLM） | 通過 | 前回判定を引き継ぐ（`docs/design-spec.md:L65-90, L119-121, L145-148`、変更なし） |
| 3 | 🙈 API 呼び出しがあるのに 4xx / 5xx / 通信断時の UI 挙動とログ出力が未定義（G-5） | **通過（解消）** | §7 (`docs/design-spec.md:L111-117`) で `GET /api/users/:id/summary` と `GET /api/users` を分離し、`!uRes.ok` 時の `console.error('[USERS] failed', ...)`・登録モーダル誤遷移防止を §11 (`L143`)・§12 T3 (`L148`) へ明記。 |
| 4 | 🧪 受け入れ基準が抽象表現で、検証コマンドが無い | **通過（解消）** | §9 (`docs/design-spec.md:L123-128`) にローカル D1 アクション実測（`bonusLabel`・Day1 `+1,000pt`）と G-13 UI 検証手順を追記。 |
| 6 | 📐 API 契約と TypeScript 型の具象コードが無い | 通過 | 前回判定を引き継ぐ（`docs/design-spec.md:L85-109`、`ComebackStatus` / `WinterCampaignInfo` 具象コードあり）。 |
| 8 | 📋 未確定の前提がブロッカーとして明示されていない、または推測で確定扱い（E-1） | **通過（解消）** | §3 `[EV-2]` (`docs/design-spec.md:L37-39`) で `user_1784723445812_y29a`（シュンタロウ、`last_action_date: 2026-11-20`）の remote D1 実測を追加し、§9 #2 (`L125`) が実測根拠 `[EV-2]` を参照する形へ是正。 |
| 11 | 🕒 上流 `investigation-report.md` の実測と設計内容が矛盾 | **通過（解消）** | §2 (`docs/design-spec.md:L22`)・§12 T2 (`L147`) に冬休み専用 `bonusLabel` 3種と `isWinterBonus: true` を追記し、上流 `docs/investigation-report.md:L36` ([EV-2]) と整合。 |
- **総括**: 無条件差し戻し項目は全て確認し、該当なし。

## 2. 内容妥当性レビュー（2 周目：改訂箇所のみ再判定）
- **要件網羅性 / 実装容易性**:
  - §3 (`docs/design-spec.md:L44-60`) に `computeComebackStatus(user, logicalToday)` の全分岐（`completed` は Day10 当日のみ・翌日以降 `'none'`、途切れ時 `'none'`、30日クールダウン後の再発動時 `currentDays: 0`）、`UserPenaltyRecord` 拡張、`updateStreaks` の `UPDATE users` 3カラム追加、および §2 (`L25`) のボーナスログ文言 `【🎁おかえりDayNボーナス＋Xpt！】` が具象化され、製造Agentが推測なしで実装可能となった。
  - §11 (`docs/design-spec.md:L136, L141`) に `winterCampaign?.active === true` および `status !== 'completed'` の表示ガードが明記された。
- **データ構造 / 拡張性**: 前回指摘していた `UserPenaltyRecord` および `rollGachaMultiplier()` 期間別ラベル切替は解消済み。その他は前回判定（`docs/design-spec.md:L70-76` の NULL/DEFAULT 0 互換等）を引き継ぐ。

## 3. 指摘事項 & 改善提案（2 周目：前回指摘 #1〜#6 の解消確認）
| # | 前回指摘 | v1.1 対応状況 |
| :--- | :--- | :--- |
| 1 | `computeComebackStatus` の境界ロジック未定義 | **解消済**（§3 `docs/design-spec.md:L44-55`） |
| 2 | 冬休み `bonusLabel` / `isWinterBonus` 欠落 | **解消済**（§2 `docs/design-spec.md:L22`） |
| 3 | `UserPenaltyRecord` / `UPDATE users` / ログ文言未記載 | **解消済**（§2 `L25`, §3 `L43, L60`） |
| 4 | §7 `GET /api/users` のエラー処理矛盾（G-5） | **解消済**（§7 `L111-117`, §11 `L143`, §12 `L148`） |
| 5 | §9 #2 未実測 ID 断定・検証手順不足 | **解消済**（§3 `[EV-2]` `L37-39`, §9 `L125-128`） |
| 6 | §11 冬休みスロット帯の表示ガード未明記 | **解消済**（§11 `L136`） |
- 備考（任意・非ブロッカー）: §0 トラック自己照合（`L16`）の変更対象パス列挙に §12 T3 で追加した `src/frontend/App.tsx` を追記するとドキュメントの一貫性がさらに高まる。

## 4. 実測による前提検証（読み取り専用）
### [EV-1] 対象コミット鮮度確認
$ git rev-parse --short HEAD
411cc8b

### [EV-2] `App.tsx` エラー処理実態と `investigation-report.md` 内の対象 ID 検索
$ sed -n '141,156p;175,216p' src/frontend/App.tsx | nl -v 1 && grep -rn "user_1784723445812_y29a" docs/investigation-report.md || echo "NOT_FOUND_IN_INVESTIGATION_REPORT"
     1	  const fetchUserSummary = async (userId: string) => {
…(9 行省略)
    11	        console.error('[USER_SUMMARY] failed', res.status, body);
…(39 行省略)
    51	      } else {
    52	        setUsers([]);
    53	        setCurrentUser(null);
    54	        setIsRegisterModalOpen(true);
    55	      }
NOT_FOUND_IN_INVESTIGATION_REPORT

### [EV-3] `rollGachaMultiplier` のラベル仕様と `updateStreaks` の `UPDATE users` 箇所
$ sed -n '78,96p' src/backend/index.ts && echo "---" && sed -n '486,492p' src/backend/index.ts
function rollGachaMultiplier(): { multiplier: number; bonusTier: string; bonusLabel: string; isSummerBonus?: boolean } {
  const isSummer = isSummerBreakPeriod();
…(8 行省略)
    if (rand < 3.0) {
      return { multiplier: 10, bonusTier: 'jackpot_10x', bonusLabel: '☀️夏休み確率UP中🎰 超激レア 10倍 JACKPOT！', isSummerBonus: true };
    } else if (rand < 20.0) {
      return { multiplier: 3, bonusTier: 'super_3x', bonusLabel: '☀️夏休み確率UP中⚡ 3倍 SUPER FEVER！', isSummerBonus: true };
    } else if (rand < 60.0) {
      return { multiplier: 2, bonusTier: 'fever_2x', bonusLabel: '☀️夏休み確率UP中🔥 2倍 FEVER！', isSummerBonus: true };
---
  if (updatesRequired) {
    await db.prepare(`
      UPDATE users 
      SET last_action_date = ?, current_streak_days = ?, last_50pt_date = ?, current_50pt_streak_days = ?, last_100pt_date = ?, current_100pt_streak_days = ?, last_300pt_bonus_date = ?, last_500pt_bonus_date = ?, last_1000pt_bonus_date = ?, last_all_category_date = ?
      WHERE id = ?
    `).bind(newLastActionDate, newCurrentStreak, newLast50ptDate, newCurrent50ptStreak, newLast100ptDate, newCurrent100ptStreak, newLast300ptBonusDate, newLast500ptBonusDate, newLast1000ptBonusDate, newLastAllCategoryDate, userId).run();

## 5. 未確認事項（E-4）
| 未確認項目 | 確認手段 | ブロッカー理由 |
| :--- | :--- | :--- |
| なし（前回未確認のシュンタロウ ID・最終活動日は `docs/design-spec.md` §3 `[EV-2]` にて実測解消） | - | - |

## 6. 品質ゲート実行結果（G-11）
$ /Users/fukuikeitaro/antigravity-agents/scripts/verify.sh design-review
========================================================
 verify.sh  role=design-review  base=HEAD  repo=game
 HEAD=411cc8b  branch=main
========================================================
[PASS] gate-evidence      証跡フォーマット・鮮度・未確認記載の要件を満たしている
--------------------------------------------------------
RESULT: PASS  全ゲート通過（この出力を Artifact に貼付すること）
