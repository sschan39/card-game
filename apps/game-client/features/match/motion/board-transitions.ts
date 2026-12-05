import type { CardView, DamageImpactView, ImpactAnchor, ManaColor, PlayerView } from '@card-game/protocol';
import { cardAnchor, impactAnchor, seatAnchor, stackAnchor, STACK_LANE } from './board-anchors';

type Location = { card: CardView; anchor: string; zone: 'hand' | 'battlefield' | 'stack' | 'graveyard' | 'exile' };
export type BoardCue =
  | { kind: 'move'; card: CardView; from: string; to: string; toGraveyard?: true }
  | { kind: 'draw-hidden'; from: string; to: string; count: number }
  | { kind: 'pulse'; at: string; tone?: 'scorch' | 'status' }
  | { kind: 'token-appear'; at: string }
  | { kind: 'token-cease'; at: string }
  | { kind: 'number'; at: string; amount: number };
export type ImpactCue = { at: string; from?: string; style: 'combat' | 'neutral' | ManaColor; reciprocal?: true; sourceCardId?: string };

function visibleSourceId(source: ImpactAnchor | undefined, views: readonly PlayerView[]) {
  for (const view of views) {
    if (source?.kind === 'stack') {
      const card = view.stack.find(entry => entry.uuid === source.stackUuid)?.source;
      if (card) return card.definitionId;
    } else if (source?.kind === 'permanent') {
      const card = view.battlefield.find(card => card.uuid === source.cardUuid && (card.state.zoneRevision ?? 0) === source.zoneRevision);
      if (card) return card.definitionId;
    }
  }
}

/** A mutual combat hit shows one collision. Both damage events still reached the engine. */
export function deriveImpactCues(impacts: readonly DamageImpactView[], ...views: PlayerView[]): ImpactCue[] {
  const seen = new Map<string, ImpactCue>();
  for (const { source, target, combat, color } of impacts) {
    const at = impactAnchor(target);
    const from = source ? impactAnchor(source) : undefined;
    const pair = combat && source?.kind === 'permanent' && target.kind === 'permanent';
    const key = JSON.stringify(pair ? [from, at].sort() : [from, at, combat, color]);
    const earlier = seen.get(key);
    if (earlier) {
      if (pair && earlier.from === at && earlier.at === from) earlier.reciprocal = true;
      continue;
    }
    const sourceCardId = combat ? undefined : visibleSourceId(source, views);
    seen.set(key, { at, from, style: combat ? 'combat' : color ?? 'neutral', ...(sourceCardId ? { sourceCardId } : {}) });
  }
  return [...seen.values()];
}

function visibleCards(view: PlayerView) {
  const locations = new Map<string, Location>();
  const add = (card: CardView, zone: Location['zone'], anchor: string) =>
    locations.set(card.uuid, { card, zone, anchor });

  for (const player of Object.values(view.players)) {
    for (const card of player.hand) add(card, 'hand', cardAnchor('hand', card));
    for (const card of player.graveyard) add(card, 'graveyard', seatAnchor('graveyard', player.id));
    for (const card of player.exile) add(card, 'exile', seatAnchor('exile', player.id));
  }
  for (const card of view.battlefield) add(card, 'battlefield', cardAnchor('battlefield', card));
  for (const object of view.stack) {
    // An ability references a card in another zone. Only spells travel to the stack.
    if (object.type === 'spell' && object.source) add(object.source, 'stack', stackAnchor(object.uuid));
  }
  return locations;
}

/** Compare two accepted views of the same board. No engine state or hidden identities. */
export function deriveBoardCues(before: PlayerView, after: PlayerView): BoardCue[] {
  if (before.roomId !== after.roomId || before.viewerId !== after.viewerId) return [];
  const previous = visibleCards(before);
  const current = visibleCards(after);
  const cues: BoardCue[] = [];

  const oldSeat = before.players[after.viewerId];
  const newSeat = after.players[after.viewerId];
  const newHandIds = new Set(newSeat?.hand.filter(card => !previous.has(card.uuid)).map(card => card.uuid));
  const drew = oldSeat && newSeat && oldSeat.deckCount - newSeat.deckCount === newHandIds.size;
  for (const [id, location] of current) {
    if (location.card.isToken && location.zone !== 'battlefield') continue;
    const old = previous.get(id);
    if (location.card.isToken && location.zone === 'battlefield' && old?.anchor !== location.anchor) {
      cues.push({ kind: 'token-appear', at: location.anchor });
    } else if (old && old.zone !== location.zone) {
      cues.push({ kind: 'move', card: location.card, from: old.anchor, to: location.anchor,
        ...(location.zone === 'graveyard' ? { toGraveyard: true } : {}) });
    } else if (drew && newHandIds.has(id)) {
      // The projection supplies a deck count, so the deck origin is inferred.
      cues.push({ kind: 'move', card: location.card, from: seatAnchor('deck', after.viewerId), to: location.anchor });
    } else if (old?.anchor !== location.anchor && (location.zone === 'hand' || location.zone === 'battlefield')) {
      cues.push({ kind: 'pulse', at: location.anchor });
    } else if (old && location.zone === 'battlefield' && old.anchor === location.anchor) {
      const damage = location.card.state.damageTaken - old.card.state.damageTaken;
      if (damage > 0) cues.push({ kind: 'number', at: location.anchor, amount: -damage });
      const beforeCounters = old.card.state.counters;
      const counters = location.card.state.counters;
      const counterChanged = [...Object.keys(beforeCounters), ...Object.keys(counters)].some(name =>
        (beforeCounters[name] ?? 0) !== (counters[name] ?? 0));
      if (counterChanged || old.card.power !== location.card.power || old.card.toughness !== location.card.toughness) {
        const scorchAdded = (counters.scorch ?? 0) > (beforeCounters.scorch ?? 0);
        cues.push({ kind: 'pulse', at: location.anchor, tone: scorchAdded ? 'scorch' : 'status' });
      }
    }
  }

  for (const [id, location] of previous) {
    if (location.zone === 'battlefield' && location.card.isToken && current.get(id)?.anchor !== location.anchor) {
      cues.push({ kind: 'token-cease', at: location.anchor });
    }
  }

  const oldStack = new Set(before.stack.map(object => object.uuid));
  const newStack = new Set(after.stack.map(object => object.uuid));
  for (const object of after.stack) {
    if (oldStack.has(object.uuid)) continue;
    cues.push({ kind: 'pulse', at: stackAnchor(object.uuid) });
    if (object.type === 'spell' || !object.source) continue;
    const anchor = cardAnchor('battlefield', object.source);
    if (current.get(object.source.uuid)?.anchor === anchor) cues.push({ kind: 'pulse', at: anchor });
  }
  if ([...oldStack].some(id => !newStack.has(id))) cues.push({ kind: 'pulse', at: STACK_LANE });

  for (const [id, player] of Object.entries(after.players)) {
    const old = before.players[id];
    if (old && id !== after.viewerId) {
      const count = player.handCount - old.handCount;
      if (count > 0 && old.deckCount - player.deckCount === count) {
        cues.push({ kind: 'draw-hidden', from: seatAnchor('deck', id), to: seatAnchor('hand', id), count });
      }
    }
    if (old && player.life !== old.life) cues.push({ kind: 'number', at: seatAnchor('life', id), amount: player.life - old.life });
  }
  return cues;
}
