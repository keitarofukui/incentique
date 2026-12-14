import {
  OgiriFeedbackItem,
  OgiriGenreId,
  OgiriScoreBreakdown,
  OgiriTechniqueId,
} from './ogiriTypes';

export type OgiriBattleStatus = 'open' | 'voting' | 'revealing' | 'revealed';

export interface OgiriBattleParticipant {
  userId: string;
  userName: string;
  userAvatar: string;
  hasSubmitted: boolean;
}

export interface OgiriBattleSummaryItem {
  battleId: string;
  promptId: string;
  promptText: string;
  modeType: OgiriTechniqueId | null;
  genre: OgiriGenreId;
  isBlind: boolean;
  status: OgiriBattleStatus;
  createdBy: string;
  creatorName: string;
  creatorAvatar: string;
  participants: OgiriBattleParticipant[];
  submittedCount: number;
  participantCount: number;
  createdAt: string;
  revealedAt: string | null;
}

export interface OgiriBattleVotingEntry {
  answerId: string;
  label: string;
  answerText: string;
  laughCount: number;
  userReacted: boolean;
  isMine: boolean;
}

export interface OgiriBattleRevealedEntry {
  answerId: string;
  label: string;
  userId: string;
  userName: string;
  userAvatar: string;
  answerText: string;
  scoreTotal: number;
  primaryScore: number | null;
  scoreBreakdown: OgiriScoreBreakdown;
  rank: string;
  oneLineComment: string;
  logicAnalysis: string;
  logicTypes: OgiriTechniqueId[];
  feedback: OgiriFeedbackItem[];
  pointsAwarded: number;
  assistFlag: boolean;
  isHallOfFame: boolean;
  scoredModel: string;
  laughCount: number;
  userReacted: boolean;
  isMine: boolean;
}

export interface OgiriBattleDetail {
  battle: OgiriBattleSummaryItem;
  isParticipant: boolean;
  hasSubmitted: boolean;
  myAnswerText: string | null;
  votingEntries: OgiriBattleVotingEntry[];
  revealedEntries: OgiriBattleRevealedEntry[];
  aiSummary: string;
  topScoreAnswerIds: string[];
  topLaughAnswerIds: string[];
  nextBattleId?: string | null;
  nextBattlePending?: boolean;
}
