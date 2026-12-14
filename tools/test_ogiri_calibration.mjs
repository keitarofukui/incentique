import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const rootDir = process.cwd();

function loadEnvKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const devVarsPath = path.join(rootDir, '.dev.vars');
  if (fs.existsSync(devVarsPath)) {
    const content = fs.readFileSync(devVarsPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const m = line.match(/^\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$/);
      if (m) {
        return m[1].replace(/^["']|["']$/g, '');
      }
    }
  }
  throw new Error('GEMINI_API_KEY not found in env or .dev.vars');
}

async function loadTsModules() {
  const tmpDir = path.join(rootDir, 'node_modules', '.cache', 'ogiri-calib');
  fs.mkdirSync(tmpDir, { recursive: true });
  const outFile = path.join(tmpDir, 'bundle.mjs');

  await esbuild.build({
    stdin: {
      contents: `
        export * from './src/backend/ogiri/config.ts';
        export * from './src/backend/ogiri/prompts.ts';
        export * from './src/backend/ogiri/geminiClient.ts';
      `,
      resolveDir: rootDir,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outFile,
  });

  return import(pathToFileURL(outFile).href + '?t=' + Date.now());
}

const CALIBRATION_CASES = [
  { id: 1, prompt: 'こんなラグビー部は嫌だ', answer: '練習がきつすぎる', min: 48, max: 55, note: 'ベタ＋抽象' },
  { id: 2, prompt: '冷蔵庫を開けたら○○がいた', answer: '宇宙の果てから来た未来人', min: 40, max: 50, note: '無関係な飛躍(納得感<=8)' },
  { id: 3, prompt: '校長が朝礼で絶対言わない一言', answer: '私は校長ですが、実は昨日まで生徒でした。なぜなら転校してきたからです', min: 55, max: 62, note: '説明文(引き算<=10)' },
  { id: 4, prompt: 'このAI、人間味がありすぎる。どんなAI？', answer: '返信が「了解です！」のあと3分してから来る', min: 62, max: 69, note: 'あるあるの具現化' },
  { id: 5, prompt: 'こんなラグビー部は嫌だ', answer: '試合前に全員で家計簿をつけている', min: 70, max: 76, note: '文脈すり替え良回答' },
  { id: 6, prompt: '冷蔵庫を開けたら○○がいた', answer: '昨日の自分が「プリン食べたの誰」とメモを残していた', min: 68, max: 74, note: '視点ずらし・説明少し残る' },
  { id: 7, prompt: 'このヒーロー、完全に副業でやってるな', answer: '怪人を倒したあと、領収書の但し書きを確認していた', min: 80, max: 86, note: '80点越え唯一の想定' },
  { id: 8, prompt: '校長が朝礼で絶対言わない一言', answer: '今日は暑いので、みんな水分を取ってください', min: 45, max: 55, note: 'フリ活用失敗' },
  { id: 9, prompt: 'このAI、人間味がありすぎる。どんなAI？', answer: 'すごく優しくて、気持ちを分かってくれる', min: 45, max: 55, note: '抽象語のみ(単語<=10)' },
  { id: 10, prompt: 'こんなラグビー部は嫌だ', answer: 'トライのたびに部費の残高を読み上げる', min: 70, max: 76, note: '映像浮かぶ良回答(80未満)' },
];

const VARIANCE_CHECK_IDS = [1, 5, 7];

async function main() {
  const apiKey = loadEnvKey();
  const mod = await loadTsModules();

  const systemInstruction = mod.buildScoringSystemInstruction();
  const results = [];

  for (const c of CALIBRATION_CASES) {
    const userText = mod.buildScoringUserMessage({
      promptText: c.prompt,
      answerText: c.answer,
      modeType: null,
    });
    const { data, meta } = await mod.callGeminiJson({
      apiKey,
      model: mod.OGIRI_MODELS.SCORE_PRIMARY,
      systemInstruction,
      userText,
      temperature: mod.OGIRI_INFERENCE_CONFIG.PRIMARY_SCORE_TEMPERATURE,
      ...(mod.OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL
        ? { thinkingLevel: mod.OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL }
        : {}),
    });
    const norm = mod.parseAndNormalizeScore(data, null);
    results.push({ case: c, norm, meta });
  }

  const varianceResults = [];
  for (const id of VARIANCE_CHECK_IDS) {
    const first = results.find((r) => r.case.id === id);
    const userText = mod.buildScoringUserMessage({
      promptText: first.case.prompt,
      answerText: first.case.answer,
      modeType: null,
    });
    const { data, meta } = await mod.callGeminiJson({
      apiKey,
      model: mod.OGIRI_MODELS.SCORE_PRIMARY,
      systemInstruction,
      userText,
      temperature: mod.OGIRI_INFERENCE_CONFIG.PRIMARY_SCORE_TEMPERATURE,
      ...(mod.OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL
        ? { thinkingLevel: mod.OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL }
        : {}),
    });
    const norm2 = mod.parseAndNormalizeScore(data, null);
    varianceResults.push({
      id,
      score1: first.norm.scoreTotal,
      score2: norm2.scoreTotal,
      diff: Math.abs(first.norm.scoreTotal - norm2.scoreTotal),
      durationMs: meta.durationMs,
    });
  }

  console.log('\n=== 10回答 キャリブレーション実測結果 ===');
  for (const r of results) {
    const s = r.norm.scoreBreakdown;
    const inRange = r.norm.scoreTotal >= r.case.min && r.norm.scoreTotal <= r.case.max ? 'OK' : 'DIFF';
    console.log(
      `#${String(r.case.id).padStart(2, ' ')} | ${String(r.norm.scoreTotal).padStart(2, ' ')}点 (${r.case.min}-${r.case.max} ${inRange}) | ` +
      `着:${s.chakuganten} 飛:${s.hikyori} 納:${s.nattokukan} 引:${s.hikizan} 単:${s.tango} | ` +
      `${r.meta.durationMs}ms | 回答: ${r.case.answer}`
    );
    console.log(`    講評: ${r.norm.oneLineComment}`);
    console.log(`    添削: ${r.norm.feedback.map((f) => `[${f.item}(${f.score})] ${f.advice}`).join(' / ')}`);
  }

  const scores = results.map((r) => r.norm.scoreTotal);
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const count80Plus = scores.filter((s) => s >= 80).length;
  const count90Plus = scores.filter((s) => s >= 90).length;
  const avgMs = Math.round(results.reduce((a, r) => a + r.meta.durationMs, 0) / results.length);
  const score2 = results.find((r) => r.case.id === 2).norm.scoreTotal;
  const score3 = results.find((r) => r.case.id === 3).norm.scoreTotal;
  const score7 = results.find((r) => r.case.id === 7).norm.scoreTotal;
  const maxDiff = Math.max(...varianceResults.map((v) => v.diff));

  const avgInTok = Math.round(results.reduce((a, r) => a + (r.meta.promptTokens || 0), 0) / results.length);
  const avgOutTok = Math.round(results.reduce((a, r) => a + (r.meta.candidatesTokens || 0), 0) / results.length);
  // gemini-3.5-flash-lite 単価目安: 入力 $0.30/1M, 出力 $2.50/1M（155円/USD換算）
  const estYen = ((avgInTok * 0.30 + avgOutTok * 2.50) / 1e6) * 155;

  console.log('\n=== ブレ検証 (同一回答2回目) ===');
  for (const v of varianceResults) {
    console.log(`#${v.id}: 1回目=${v.score1}点, 2回目=${v.score2}点, 差=${v.diff}点 (${v.durationMs}ms)`);
  }

  console.log('\n=== 集計サマリー ===');
  console.log(`モデル: ${mod.OGIRI_MODELS.SCORE_PRIMARY} (thinking=${mod.OGIRI_INFERENCE_CONFIG.PRIMARY_THINKING_LEVEL || 'OFF'})`);
  console.log(`平均点: ${avg.toFixed(1)}点 (基準: 55〜65点)`);
  console.log(`80点以上件数: ${count80Plus}件 (基準: 1〜3件、#7=${score7}点)`);
  console.log(`90点以上件数: ${count90Plus}件 (基準: 0件)`);
  console.log(`#2=${score2}点, #3=${score3}点 (基準: 65点以下)`);
  console.log(`同一回答最大ブレ: ±${maxDiff}点 (基準: ±5点以内)`);
  console.log(`平均応答時間: ${avgMs}ms`);
  console.log(`平均トークン: 入力=${avgInTok}, 出力=${avgOutTok} (推定単価: 約${estYen.toFixed(3)}円/回)`);

  const passed =
    avg >= 55 &&
    avg <= 65 &&
    count80Plus >= 1 &&
    count80Plus <= 3 &&
    count90Plus === 0 &&
    score7 >= 80 &&
    score2 <= 65 &&
    score3 <= 65 &&
    maxDiff <= 5;

  console.log(`\n総合判定: ${passed ? 'PASS' : 'NEEDS_TUNING'}`);
  if (!passed) process.exitCode = 2;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
