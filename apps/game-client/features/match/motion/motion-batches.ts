import type { BoardFeedbackView, DamageImpactView, PlayerView } from '@card-game/protocol';
import { cardAnchor, seatAnchor, type Anchors } from './board-anchors';
import type { BoardCue, ImpactCue } from './board-transitions';
import { feedbackAnchor } from './feedback-motion';
import { impactParts, motionTiming as timing } from '../../../config/animations';

/** Keep separate accepted updates in order if React renders more than one at once. */
export function appendImpacts(previous: readonly DamageImpactView[], added: readonly DamageImpactView[]) {
  if (!previous.length || !added.length) return [...previous, ...added].slice(0, 48);
  const prior = previous.map(hit => ({ ...hit, beat: hit.beat ?? 0 }));
  const offset = Math.max(...prior.map(hit => hit.beat)) + 1;
  return [...prior, ...added.map(hit => ({ ...hit, beat: offset + (hit.beat ?? 0) }))].slice(0, 48);
}

export function mergeFeedback(feedback: readonly BoardFeedbackView[]) {
  const grouped = new Map<string, BoardFeedbackView>();
  for (const cue of feedback) {
    const key = cue.kind + ':' + feedbackAnchor(cue.target);
    const prior = grouped.get(key);
    if (prior && 'amount' in prior && 'amount' in cue) prior.amount += cue.amount;
    else if (!prior) grouped.set(key, { ...cue });
  }
  return [...grouped.values()];
}

/** Measure travel before scheduling it so simultaneous hits share a contact time. */
export function stageImpacts(cues: readonly ImpactCue[], before: Anchors, after: Anchors) {
  const phases = new Map<string, { cue: ImpactCue; travel: number }[]>();
  for (const [index, cue] of cues.entries()) {
    if (!before.has(cue.at) && !after.has(cue.at)) continue;
    const source = cue.from && cue.from !== cue.at ? before.get(cue.from) ?? after.get(cue.from) : undefined;
    const travel = !source ? 0 : cue.style === 'combat' ? source.card ? timing.combatContactMs : 0
      : impactParts(cue.style, cue.sourceCardId).projectile?.durationMs ?? 0;
    const key = cue.beat !== undefined ? `batch-${cue.beat}` : cue.style === 'combat' ? 'combat' : `single-${index}`;
    const group = phases.get(key) ?? [];
    group.push({ cue, travel });
    phases.set(key, group);
  }
  let start = 0;
  const windowMs = Math.max(0, ...[...phases.values()].flatMap(group => group.map(beat => beat.travel))) * 2
    + timing.maxImpactStaggerMs;
  return [...phases.values()].flatMap(group => {
    const longest = Math.max(...group.map(beat => beat.travel));
    const planned = start + longest;
    const contact = Math.min(planned, windowMs);
    const lunges = new Set<string>();
    const staged = group.map(beat => ({
      cue: beat.cue, delay: Math.max(0, contact - beat.travel), contact, lunges, detailed: planned <= windowMs,
    }));
    start = planned + (group.some(beat => beat.cue.style === 'combat') ? timing.combatRecoveryMs : timing.impactStaggerMs);
    return staged;
  });
}

/** Reserve detailed flights for a few cards and show the committed count at the destination. */
export function groupArrivals(cues: readonly BoardCue[], view: PlayerView, after: Anchors) {
  const destinations = new Map(Object.keys(view.players).flatMap(playerId =>
    (['graveyard', 'exile', 'hand'] as const).map(zone =>
      [seatAnchor(zone, playerId), { kind: 'zone' as const, zone, playerId }] as const)));
  for (const card of view.players[view.viewerId]?.hand ?? []) {
    destinations.set(cardAnchor('hand', card), { kind: 'zone', zone: 'hand', playerId: view.viewerId });
  }
  const flights = new Map<string, { target: BoardFeedbackView['target']; count: number; detail: BoardCue[] }>();
  const tokens = new Map<NonNullable<ReturnType<Anchors['get']>>, Extract<BoardCue, { kind: 'token-appear' | 'token-cease' }>[]>();
  for (const cue of cues) {
    if (cue.kind === 'move') {
      const target = destinations.get(cue.to);
      if (!target) continue;
      const key = feedbackAnchor(target);
      const group = flights.get(key) ?? { target, count: 0, detail: [] as BoardCue[] };
      group.count += cue.count ?? 1;
      group.detail.push(cue);
      flights.set(key, group);
    } else if (cue.kind === 'token-appear') {
      const anchor = after.get(cue.at);
      if (!anchor) continue;
      const match = tokens.get(anchor) ?? [];
      match.push(cue);
      tokens.set(anchor, match);
    }
  }

  const omitted = new Set<BoardCue>();
  const summaries: { anchor: string; cue: BoardFeedbackView }[] = [];
  for (const group of flights.values()) {
    if (group.count < 4) continue;
    group.detail.slice(3).forEach(cue => omitted.add(cue));
    const anchor = [feedbackAnchor(group.target), ...group.detail.flatMap(cue => cue.kind === 'move' ? [cue.to] : [])]
      .find(key => after.has(key));
    if (anchor && group.target.kind === 'zone') summaries.push({ anchor, cue: { kind: 'arrival', target: group.target, amount: group.count } });
  }
  for (const group of tokens.values()) {
    if (group.length < 2) continue;
    const anchor = group[0].at;
    const card = view.battlefield.find(card => cardAnchor('battlefield', card) === anchor);
    if (card) summaries.push({ anchor, cue: { kind: 'arrival', amount: group.length,
      target: { kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 } } });
  }
  return { cues: cues.filter(cue => !omitted.has(cue)), summaries };
}
