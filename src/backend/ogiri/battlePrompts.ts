import { OGIRI_TECHNIQUES } from '../../shared/ogiriTypes';

const TECHNIQUE_NAME_MAP = new Map(OGIRI_TECHNIQUES.map((t) => [t.id, t.shortName]));

/**
 * 家族対決開票時の「AI司会による対決総評」プロンプトを生成する。
 * 個人情報（ユーザー名・ID・学年等）は一切含めず、「回答A / 回答B...」の仮ラベルのみ送信する。
 */
export function buildBattleSummaryRequest(params: {
  promptText: string;
  entries: Array<{
    label: string;
    answerText: string;
    scoreTotal: number;
    logicTypes: string[];
  }>;
}): { systemInstruction: string; userText: string } {
  const systemInstruction = `あなたは中高生を含む家族みんなで楽しむ大喜利番組の温かい名司会者です。
開票された複数の回答を見比べて、それぞれの発想や切り口の良さを明るくコンパクトに総評してください。

【ルール】
- 回答者どうしの優劣を過度に煽ったり、特定の回答を貶したりしないこと。
- 必ず「回答A」「回答B」などの仮ラベル名を使い、それぞれの良いポイント（発想の角度・情景・キレなど）をバランスよく褒めること。
- 120〜200文字程度の簡潔でテンポの良い日本語にすること。
- 必ず次のJSON形式のみを出力すること: {"summary": "総評テキスト"}`;

  const lines = params.entries.map((e) => {
    const types = e.logicTypes
      .map((t) => TECHNIQUE_NAME_MAP.get(t as (typeof OGIRI_TECHNIQUES)[number]['id']) || t)
      .join('・');
    return `- ${e.label}: 「${e.answerText}」（AI採点 ${e.scoreTotal}点${types ? ` / 型: ${types}` : ''}）`;
  });

  const userText = `お題: ${params.promptText}

開票された回答一覧:
${lines.join('\n')}

上記の回答全体に対する司会者の温かい総評をJSONで返してください。`;

  return { systemInstruction, userText };
}
