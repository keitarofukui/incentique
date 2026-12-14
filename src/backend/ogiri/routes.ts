import { Hono } from 'hono';
import { registerBattleRoutes } from './battleRoutes';
import { registerHallOfFameAndHistoryRoutes } from './hallOfFameRoutes';
import { registerPromptAndScoreRoutes } from './promptScoreRoutes';
import { OgiriBindings, OgiriRouteDeps } from './routeHelpers';
import { registerSecondReviewRoutes } from './secondReviewRoutes';

export type { OgiriBindings };

export function createOgiriRoutes(deps: OgiriRouteDeps): Hono<{ Bindings: OgiriBindings }> {
  const router = new Hono<{ Bindings: OgiriBindings }>();
  registerPromptAndScoreRoutes(router, deps);
  registerSecondReviewRoutes(router, deps);
  registerHallOfFameAndHistoryRoutes(router);
  registerBattleRoutes(router, deps);
  return router;
}
