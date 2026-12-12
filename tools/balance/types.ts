import type { GameOutcome } from '@card-game/engine/types/game.room.types';

export type Seat = 0 | 1;
export type Policy = 'practice' | 'ai';
export type Seats<T> = [T, T];
export const seats = [0, 1] as const;
export const players = ['a', 'b'] as const;
export const other = (seat: Seat): Seat => seat === 0 ? 1 : 0;

export interface Deck {
  id: string;
  name: string;
  cards: string[];
}

export interface Rules {
  startingLife: number;
  openingHandSize: number;
  firstPlayerDrawsOnFirstTurn: boolean;
  landPlaysPerTurn: number;
  openingMulligan?: boolean;
  scorch?: boolean;
}

export interface MatchSpec {
  id: string;
  seed: number;
  first: Seat;
  policies: Seats<Policy>;
}

export interface Experiment {
  version: 1;
  createdAt: string;
  revision: string;
  buildHash: string;
  decks: Seats<Deck>;
  rules: Rules;
  matches: MatchSpec[];
  model?: string;
  promptVersion: string;
  requestCap: number;
  concurrency: number;
  actionLimit: number;
  search?: SearchSettings;
  inputPerMillion?: number;
  outputPerMillion?: number;
}

export interface SearchSettings {
  moveLimit: number;
  depth: number;
  worlds: number;
  deepMoves: number;
}

export interface MoveForecast {
  id: number;
  score: number;
  worlds: number;
  wins: number;
  losses: number;
  draws: number;
  depth: number;
}

export interface SearchTrace {
  seat: Seat;
  turn: number;
  afterCommands: number;
  legalMoves: number;
  truncated: boolean;
  forecasts: MoveForecast[];
  skipped?: 'forced' | 'no-legal-move' | 'disabled' | 'unsupported-hidden-state';
  failedBranches?: number;
}

export interface CardUsage {
  seat: Seat;
  id: string;
  name: string;
  reachedHand: boolean;
  usedFromHand: boolean;
  casts: number;
  landPlays: number;
  firstUse?: number;
  resolved: number;
  fizzled: number;
  countered: number;
}

export interface LandTurn {
  seat: Seat;
  turn: number;
  missed: boolean;
}

export interface ApiAttempt {
  status: 'ok' | 'timeout' | 'http' | 'invalid' | 'network' | 'interrupted';
  latencyMs: number;
  httpStatus?: number;
  input?: number;
  output?: number;
  model?: string;
}

export interface CommandTrace {
  seat: Seat;
  actionId: string;
  data: Record<string, unknown>;
  turn: number;
  phase: string;
  description: string;
  source: 'practice' | 'forced' | 'ai' | 'fallback';
  events: string[];
  options?: string[];
  responseOpportunity?: boolean;
}

export interface DecisionNote {
  afterCommands: number;
  seat: Seat;
  turn: number;
  phase: string;
  kind: 'fallback' | 'truncated' | 'failed';
  detail: string;
}

export interface MatchResult {
  spec: MatchSpec;
  status: 'completed' | 'stall' | 'action_limit' | 'request_cap' | 'interrupted' | 'engine_error';
  outcome?: GameOutcome;
  turns: number;
  cardUsage: CardUsage[];
  landTurns: LandTurn[];
  commands: CommandTrace[];
  decisions: DecisionNote[];
  api: (ApiAttempt & { seat: Seat })[];
  searches?: SearchTrace[];
  finalHash?: string;
}
