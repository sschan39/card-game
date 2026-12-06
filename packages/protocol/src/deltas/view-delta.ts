import type { Versioned } from '../version';
import type { ManaColor } from '@card-game/engine/types/card.types';
import { z } from 'zod';
export interface ViewChange { path: string; op: 'add' | 'remove' | 'update'; value?: unknown; oldValue?: unknown }
export interface PublicNotification { eventId: 'ACTION_RESOLVED' | 'CARD_REVEALED'; eventUuid: string; summary: string }
export type ImpactAnchor =
  | { kind: 'permanent'; cardUuid: string; zoneRevision: number }
  | { kind: 'player'; playerId: string }
  | { kind: 'stack'; stackUuid: string };
/** One applied hit, with endpoints restricted to objects visible to this viewer. */
export interface DamageImpactView {
  source?: ImpactAnchor;
  target: ImpactAnchor;
  combat: boolean;
  amount?: number;
  color?: ManaColor;
  /** Impacts in the same committed damage operation land together. */
  beat?: number;
}
/** One confirmed effect. The cue carries only its public destination and presentation color. */
export type MarkVisualView = { color: ManaColor } & (
  | { kind: 'draw' | 'heal'; target: Extract<ImpactAnchor, { kind: 'player' }> }
  | { kind: 'counter' | 'grow' | 'destroy'; target: Extract<ImpactAnchor, { kind: 'permanent' }> }
);
export const DepartureConditionSchema = z.strictObject({
  kind: z.literal('departure'),
  cause: z.enum(['scorch', 'destroy', 'sacrifice', 'exile', 'bounce']),
  destination: z.enum(['graveyard', 'exile', 'hand']),
});
export type DepartureVisualView = z.infer<typeof DepartureConditionSchema> & {
  target: Extract<ImpactAnchor, { kind: 'permanent' }>;
};
export type EffectVisualView = MarkVisualView | DepartureVisualView;

/** A confirmed, viewer-safe match outcome that can outlive the target's board element. */
export type BoardFeedbackView =
  | { kind: 'paid'; target: Extract<ImpactAnchor, { kind: 'player' }>; amount: number }
  | { kind: 'resolved' | 'countered' | 'lost-target'; target: Extract<ImpactAnchor, { kind: 'stack' }> }
  | { kind: 'prevented'; target: Exclude<ImpactAnchor, { kind: 'stack' }>; amount: number }
  | { kind: 'shuffle' | 'reveal' | 'search' | 'reorder'; target: ZoneFeedbackAnchor; amount: number }
  | { kind: 'arrival'; target: ZoneFeedbackAnchor | Extract<ImpactAnchor, { kind: 'permanent' }>; amount: number }
  | { kind: 'hits' | 'mulligan'; target: ZoneFeedbackAnchor | { kind: 'center' }; amount: number }
  | { kind: 'turn' | 'combat-entry'; target: { kind: 'center' } };

export type ZoneFeedbackAnchor = { kind: 'zone'; zone: 'deck' | 'hand' | 'graveyard' | 'exile'; playerId: string };

/** Optional routing for a move with at least one endpoint outside the viewer's card lists. */
export type MoveZone = 'library' | 'hand' | 'battlefield' | 'stack' | 'graveyard' | 'exile';
export type MovePlaceView = { zone: MoveZone; playerId: string };
export type CardMoveView = {
  from: MovePlaceView;
  to: MovePlaceView;
  /** Present only when the viewer's before or after projection already includes this card. */
} & ({ cardUuid: string; count?: never } | { cardUuid?: never; count: number });

export interface ViewDelta extends Versioned {
  viewerId: string; roomId: string; seq: number; timestamp: number; action?: string;
  playerId?: string; commandId?: string; changes: ViewChange[]; notifications?: PublicNotification[];
  impacts?: DamageImpactView[];
  effectVisuals?: EffectVisualView[];
  feedback?: BoardFeedbackView[];
  cardMoves?: CardMoveView[];
}
