/** クイズ関連 API エンドポイント定数（フロント・バック共通） */
export const API_ROUTES = {
  QUIZZES: '/api/quizzes',
  QUIZZES_ANSWER: '/api/quizzes/answer',
  QUIZZES_MOCK: '/api/quizzes/mock',
  QUIZZES_MOCK_SUBMIT: '/api/quizzes/mock-submit',
  OGIRI_PROMPT: '/api/ogiri/prompt',
  OGIRI_SCORE: '/api/ogiri/score',
  OGIRI_ANSWERS: '/api/ogiri/answers',
  OGIRI_HALL_OF_FAME: '/api/ogiri/hall-of-fame',
  OGIRI_HISTORY: '/api/ogiri/history',
  OGIRI_BATTLES: '/api/ogiri/battles',
  PUSH_VAPID_KEY: '/api/push/vapid-public-key',
  PUSH_STATUS: '/api/push/status',
  PUSH_SUBSCRIBE: '/api/push/subscribe',
  PUSH_UNSUBSCRIBE: '/api/push/unsubscribe',
  PUSH_PREFERENCES: '/api/push/preferences',
  PUSH_TEST: '/api/push/test',
  CHALLENGE: '/api/challenge',
} as const;

/** 対決ポーリング API の現行クライアントバージョン（旧タブ強制遮断用） */
export const OGIRI_BATTLE_CLIENT_VERSION = '2';
