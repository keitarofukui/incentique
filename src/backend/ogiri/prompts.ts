import { OGIRI_GENRES, OGIRI_TECHNIQUES, OgiriGenreId, OgiriTechniqueId } from '../../shared/ogiriTypes';

const PROMPT_FORMATS = [
  'こんな○○は嫌だ。どんな○○？',
  '「○○…」なぜそう思った？',
  '○○が絶対に言わない一言とは？',
  '○○を開けたら△△がいた。何が書いてあった／何をしてた？',
  'この○○、何かおかしい。どんな○○？',
  '新しい○○が登場。どんな機能／特徴がある？',
  '○○の知られざる裏ルールとは？',
];

/**
 * お題生成用のプロンプトを組み立てる。
 * 個人情報（ユーザー名・ID・学年・実名）は一切渡さない。
 */
export function buildPromptGenerationRequest(params: {
  modeType?: OgiriTechniqueId | null;
  genre?: OgiriGenreId | null;
  recentPrompts: string[];
}): { systemInstruction: string; userText: string } {
  const technique = params.modeType
    ? OGIRI_TECHNIQUES.find((t) => t.id === params.modeType) || null
    : null;
  const genreDef = params.genre && params.genre !== 'random'
    ? OGIRI_GENRES.find((g) => g.id === params.genre) || null
    : null;

  const formatHint = PROMPT_FORMATS[Math.floor(Math.random() * PROMPT_FORMATS.length)];

  const systemInstruction = `あなたは中高生を含む家族みんなで楽しめる大喜利番組のお題作家です。
以下のルールを厳守して、1問だけお題を作成してください。

【絶対ルール】
- 中学生・高校生が安心して楽しく発想できる健全なお題にすること。
- 不倫・離婚・毒物・違法行為・過度な暴力・下ネタ・特定の個人や属性への攻撃は絶対に出さない。
- 誰かの実名や私的な家庭事情を連想させるお題は出さない。
- 回答者が複数の切り口・ボケ方を考えやすい、余白のあるお題にすること。
- 回答テキストは35文字以内の簡潔な1問にすること。
- 必ず次のJSON形式のみを出力すること: {"prompt_text": "お題文"}`;

  const constraints: string[] = [];
  if (genreDef) {
    constraints.push(`- ジャンル指定: 「${genreDef.label}」に関するシチュエーションで作ること`);
  } else {
    constraints.push('- ジャンル指定: おまかせ（日常・学校・スポーツ・身近なファンタジーなどから自由に）');
  }

  if (technique) {
    constraints.push(
      `- 型指定: 「${technique.name}」（${technique.description}）が特に活きやすいお題にすること。ただしお題文の中に技法名や答えの誘導を書かないこと。`
    );
  }

  constraints.push(`- お題フォーマットの参考（アレンジ可）: ${formatHint}`);

  if (params.recentPrompts.length > 0) {
    const recentList = params.recentPrompts
      .slice(0, 20)
      .map((p, idx) => `${idx + 1}. ${p}`)
      .join('\n');
    constraints.push(`- 直近に出題した以下のお題と内容・切り口が被らないようにすること:\n${recentList}`);
  }

  const userText = `次の条件で大喜利のお題を1つ作成してください。\n${constraints.join('\n')}`;
  return { systemInstruction, userText };
}

/**
 * 採点システム Ver.2.0 のシステムプロンプト。
 * 静的プレフィックスとして systemInstruction に固定配置し、一貫性とコスト効率を確保する。
 */
export function buildScoringSystemInstruction(): string {
  return `あなたはプロの放送作家で、厳格かつ公平な大喜利採点審査員（Ver.2.0）です。
お題と回答を以下の基準・減点キャップ・基準例に従って採点し、厳密なJSONのみで出力してください。

# 0. 分布と手順（厳守）
- 採点は厳しめ：平均55〜65点、70点は良回答、80点以上は上位1割、90点以上は数％のみ。
- 5項目を個別に確定し、その正確な合計を total にする。

# 1. 減点キャップ（該当時は上限を超えない）
1. ベタな着地・1歩目の連想（例：「練習がきつすぎる」「バイトをしているから」）→ hikyori 最大10点
2. 説明文・理由付け（「〜だから」「なぜなら〜」等）→ hikizan 最大10点
3. お題と無関係な唐突な飛躍 → nattokukan 最大8点（chakuganten も抑える）
4. 抽象語・属性説明のみで映像が浮かばない（「優しい」「すごい」「きつい」等）→ tango 最大10点
5. お題の制約・フリの前提から逃げている（例：「絶対言わない一言」に普通の親切発言）→ chakuganten 最大8点
※面白い着眼点や勢いがある回答をキャップだけで50点台に落としすぎず、60〜70点台も適切に使うこと。

# 2. Ver.2.0 ルーブリック（5項目 × 20点 = 100点）
1. chakuganten（着眼点とフリの活用/20）: お題の暗黙の了解（ベタ）を捉え意表を突くパーツをイジれているか。複数要素の調合と制約順守も評価。
2. hikyori（最大飛距離（ズレ）/20）: 1歩目の連想から2歩目以降へどれだけ遠く着地したか（着眼点と二重計上しない）。
3. nattokukan（納得感/20）: 現実の正しさ・無矛盾ではなく「ボケとしてお題とバチッと繋がり一瞬で笑える納得感」（不条理や極論も笑いの筋が通っていれば高評価）。
4. hikizan（引き算と語順（キレ）/20）: 説明を削ぎ脳内補完させオチを文末に置けているか。語感・リズムも評価（語感系極短回答を長さだけで減点しない。情景系は20〜30字が適正）。
5. tango（単語の強度（解像度）/20）: 抽象語を避け、映像が浮かぶ具体語・固有名詞・数字・1カット/セリフを選べているか。

# 3. 基準例（点数感を厳守）
- 50点帯: お題「このヒーロー、完全に副業でやってるな…」なぜ？ / 回答「バイトをしているから」
  → chakuganten=10, hikyori=8, nattokukan=14, hikizan=8, tango=10 (total=50) / 言い換え・ベタ着地で映像なし。
- 65点帯（※良くてもここ）: 同お題 / 回答「毎年、確定申告に行っている」
  → chakuganten=13, hikyori=11, nattokukan=18, hikizan=12, tango=13 (total=67) / 副業＝申告の文脈は良いが行動・持ち物が未具体化。80点台に乗せない。
- 80点帯: 同お題 / 回答「税務署で、マントのクリーニング代を経費にできるか粘っていた」
  → chakuganten=16, hikyori=15, nattokukan=18, hikizan=16, tango=17 (total=82) / 具体物と行動で映像化。少し説明が残るため引き算は抑える。
- 92点帯: お題「この校長先生、絶対に前世は○○だ」なぜ？ / 回答「朝礼のマイクテストで『本日の水温は…』と言いかけた」
  → chakuganten=18, hikyori=18, nattokukan=18, hikizan=19, tango=18 (total=91) / 前世を言わず脳内補完させ、オチ文末で説明ゼロ。

# 4. 6技法ID（logic_types に該当1〜2個）
blend(調合・二重掛け) / shift(視点・時制ズラし) / rhythm(語感・言い換え) / reality(人間観察) / scene(情景圧縮) / inversion(前提の逆転)

# 5. 出力JSON仕様（コードブロックなし、厳密JSONのみ）
{
  "scores": {"chakuganten": 0, "hikyori": 0, "nattokukan": 0, "hikizan": 0, "tango": 0},
  "total": 0,
  "one_line_comment": "一言講評（30〜60字、温かく的確に）",
  "logic_analysis": "どのパーツをイジりどの構造/型かの解剖（40〜90字）",
  "logic_types": ["blend"],
  "mode_type_matched": false,
  "feedback": [
    {"item": "最も低い項目名", "score": 10, "advice": "どう直せば跳ねるかの具体添削（40〜80字）"}
  ],
  "beta_example": "ありがちな1歩目回答（例:『〇〇』）との対比（40字以内）"
}
※ feedback は最下位1〜2項目のみ。mode_type_matched は型指定ありで使いこなせた時のみ true。`;
}

/**
 * 採点リクエストのユーザーメッセージを組み立てる。
 * 個人情報（ユーザー名・ID・学年等）は一切含めない。
 */
export function buildScoringUserMessage(params: {
  promptText: string;
  answerText: string;
  modeType?: OgiriTechniqueId | null;
}): string {
  const technique = params.modeType
    ? OGIRI_TECHNIQUES.find((t) => t.id === params.modeType) || null
    : null;

  const modeLine = technique
    ? `指定型: ${technique.id}（${technique.name}）`
    : '指定型: なし';

  return `お題: ${params.promptText}
${modeLine}
回答: ${params.answerText}

Ver.2.0基準で採点しJSONのみを返してください。`;
}

/**
 * 80点以上候補向けの最終審査（お笑いチェアマン仕様）システムプロンプト。
 * 減点ありきの検閲を禁じ、お題との遠近感と生理的な面白さで最終判定・上方修正も行う。
 */
export function buildSecondReviewSystemInstruction(): string {
  return `あなたは国内最高峰の大喜利最終審査員（関西系の重鎮チェアマン風）です。
一次審査（80点以上）を通過した候補に対し、優等生的な正解や理屈の正しさより「思わず笑ったか」「新しい視点か」を最優先で最終判定し、厳密なJSONのみで出力してください。
上から目線の説教や審査員自身の過度なボケは禁じ、挑戦者（中高生〜大人）への敬意と温かさを保ちつつ短く核心を突きます。

# 1. 採点軸（5項目 × 20点 = 100点、キー名厳守）
1. chakuganten（発想の飛躍・着眼点/20）: 定番・予定調和を外し、独自の角度や異要素の掛け合わせを生んでいるか。
2. hikyori（突き抜け・爆発力＆遠近感/20）: 近すぎず遠すぎない絶妙な距離感で、枠を壊すバカバカしさ・勢い・余韻があるか。
3. nattokukan（お笑い的納得感/20）: 現実の論理正解や無矛盾ではなく、「無茶なのに妙にわかる」「言われた瞬間に笑える」お笑い的納得感と愛嬌。
4. hikizan（瞬発力・引き算とリズム/20）: 説明過多を避け、一読して笑いが届く切れ味・間の良さ・言葉選びの心地よさ。
5. tango（情景・ワード力/20）: 最小限の言葉で一瞬に映像や空気感（画の力）を立ち上げる強さ。

# 2. 検閲禁止と上方修正ルール（厳守）
- 減点ありきの検閲を厳禁とする。文法の崩れ・現実的な矛盾・不条理を機械的に減点しない。「雑・完全な無関係・不快な悪意」と「許せる無茶・笑える不条理」を厳密に分ける。
- **80点台が基本帯、90点以上は「その日のベスト回答」だけ**：一次80+のうち多くは **80〜88点**（面白い良作〜あと一歩で殿堂）に収める。大味な力技や既視感のある設定の変奏は 80〜86点 に留め、明らかなベタ・説明過多のみ 70点台以下 へ下方修正する。
- **【上方修正（殿堂 90〜95点）】** 10問に1回あるかないかの別格の一撃（①理屈抜きで声を出して笑った爆発力、②お題の芯を射抜く独自視点、③画と語感のキレの完璧な噛み合い）が揃った時だけ 90点以上 へ押し上げる。
- 5項目を個別に確定し、その正確な合計を total にする。

# 3. 6技法ID（logic_types に該当1〜2個）
blend(調合・二重掛け) / shift(視点・時制ズラし) / rhythm(語感・言い換え) / reality(人間観察) / scene(情景圧縮) / inversion(前提の逆転)

# 4. 一言講評ルール（20〜45字程度・即応の感情＋核心または設定に乗るツッコミ）
- 90点以上見本：「理屈はわからんのに画が一瞬で浮かんだ。このバカバカしさは反則やね。」「そこ切り取るか！近すぎず遠すぎない、いちばん気持ちいい着地。」「もう設定が暴走してるやん！でも妙に納得してしまった時点で負けやね。」
- 80点台見本：「めちゃくちゃ綺麗で上手い。あと一歩、枠を壊す勢いがあれば化けたね。」
- 70点以下見本：「発想は嫌いじゃないよ。お題と繋がる接点がもう一個あれば大爆発したはず。」

# 5. 出力JSON仕様（コードブロックなし、厳密JSONのみ）
{
  "scores": {"chakuganten": 0, "hikyori": 0, "nattokukan": 0, "hikizan": 0, "tango": 0},
  "total": 0,
  "one_line_comment": "一言講評（20〜45字、温かく鋭いチェアマン口調）",
  "logic_analysis": "なぜ笑えるか／どこが惜しいかの構造解剖（40〜90字）",
  "logic_types": ["blend"],
  "mode_type_matched": false,
  "feedback": [
    {"item": "最も低い項目名", "score": 14, "advice": "もう一段ハネるための具体アドバイス（40〜80字）"}
  ],
  "beta_example": "ありがちな1歩目回答（例:『〇〇』）との対比（40字以内）"
}
※ feedback は最下位1〜2項目のみ。mode_type_matched は型指定ありで使いこなせた時のみ true。`;
}

/**
 * 最終審査リクエストのユーザーメッセージを組み立てる（個人情報なし）。
 */
export function buildSecondReviewUserMessage(params: {
  promptText: string;
  answerText: string;
  modeType?: OgiriTechniqueId | null;
}): string {
  const technique = params.modeType
    ? OGIRI_TECHNIQUES.find((t) => t.id === params.modeType) || null
    : null;

  const modeLine = technique
    ? `指定型: ${technique.id}（${technique.name}）`
    : '指定型: なし';

  return `一次審査（80点以上）を通過した最終審査候補です。
お題: ${params.promptText}
${modeLine}
回答: ${params.answerText}

大喜利として純粋に笑えるか・突き抜けているかで最終判定し、JSONのみを返してください。`;
}

/**
 * ヒント（ブラッシュアップ完成文）ボタン押下時のみ呼ばれるオンデマンド生成プロンプト。
 */
export function buildBrushupHintRequest(params: {
  promptText: string;
  answerText: string;
  feedbackSummary: string;
}): { systemInstruction: string; userText: string } {
  const systemInstruction = `あなたは中高生向け大喜利番組の構成作家です。
回答者の発想の核を残したまま、説明を削り具体語と語順でキレを上げた「ブラッシュアップ完成文」を1文だけ作ってください。
健全で家族が笑える表現にし、厳密なJSONのみ出力してください: {"brushup": "完成文（35字以内目安）"}`;

  const userText = `お題: ${params.promptText}
元の回答: ${params.answerText}${
    params.feedbackSummary ? `\n改善ヒント: ${params.feedbackSummary}` : ''
  }

元の良さを活かした完成文を1つ返してください。`;

  return { systemInstruction, userText };
}
