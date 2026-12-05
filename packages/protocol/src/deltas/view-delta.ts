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
}
/** One confirmed effect. The cue carries only its public destination and presentation color. */
export type MarkVisualView = { color: ManaColor } & (
  | { kind: 'draw' | 'heal'; target: Extract<ImpactAnchor, { kind: 'player' }> }
  | { kind: 'counter' | 'grow' | 'destroy'; target: Extract<ImpactAnchor, { kind: 'permanent' }> }
);
export const DepartureConditionSchema = z.strictObject({
  kind: z.literal('departure'),
  cause: z.enum(['scorch']),
  destination: z.enum(['graveyard', 'exile']),
});
export type DepartureVisualView = z.infer<typeof DepartureConditionSchema> & {
  target: Extract<ImpactAnchor, { kind: 'permanent' }>;
};
export type EffectVisualView = MarkVisualView | DepartureVisualView;

export interface ViewDelta extends Versioned {
  viewerId: string; roomId: string; seq: number; timestamp: number; action?: string;
  playerId?: string; commandId?: string; changes: ViewChange[]; notifications?: PublicNotification[];
  impacts?: DamageImpactView[];
  effectVisuals?: EffectVisualView[];
}
