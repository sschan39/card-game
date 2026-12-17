import type { CardMoveView, CardView, DamageImpactView, ImpactAnchor, ManaColor, MovePlaceView, PermanentEffectView, PlayerView } from '@card-game/protocol';
import type { PulseTone } from '../../../config/animation-schema';
import { cardAnchor, impactAnchor, seatAnchor, stackAnchor, STACK_LANE } from './board-anchors';

type Location = MovePlaceView & { card: CardView; anchor: string };
export type BoardCue =
  | { kind: 'move'; card?: CardView; from: string; to: string; count?: number; toGraveyard?: true }
  | { kind: 'tap'; at: string; tapped: boolean }
  | { kind: 'pulse'; at: string; tone?: PulseTone }
  | { kind: 'connection'; at: string; from: string; release?: true }
  | { kind: 'token-appear'; at: string }
  | { kind: 'token-cease'; at: string }
  | { kind: 'number'; at: string; amount: number };
export type ImpactCue = { at: string; from?: string; style: 'combat' | 'neutral' | ManaColor; reciprocal?: true; sourceCardId?: string; beat?: number };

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
  for (const { source, target, combat, color, beat } of impacts) {
    const at = impactAnchor(target);
    const from = source ? impactAnchor(source) : undefined;
    const pair = combat && source?.kind === 'permanent' && target.kind === 'permanent';
    const key = JSON.stringify([beat, pair ? [from, at].sort() : [from, at, combat, color]]);
    const earlier = seen.get(key);
    if (earlier) {
      if (pair && earlier.from === at && earlier.at === from) earlier.reciprocal = true;
      continue;
    }
    const sourceCardId = combat ? undefined : visibleSourceId(source, views);
    seen.set(key, { at, from, style: combat ? 'combat' : color ?? 'neutral', ...(sourceCardId ? { sourceCardId } : {}),
      ...(beat !== undefined ? { beat } : {}) });
  }
  return [...seen.values()];
}

function visibleCards(view: PlayerView) {
  const locations = new Map<string, Location>();
  const add = (card: CardView, zone: Location['zone'], anchor: string, playerId = card.state.controllerId) =>
    locations.set(card.uuid, { card, zone, anchor, playerId });

  for (const player of Object.values(view.players)) {
    for (const card of player.hand) add(card, 'hand', cardAnchor('hand', card), player.id);
    for (const card of player.graveyard) add(card, 'graveyard', seatAnchor('graveyard', player.id), player.id);
    for (const card of player.exile) add(card, 'exile', seatAnchor('exile', player.id), player.id);
  }
  for (const card of view.battlefield) add(card, 'battlefield', cardAnchor('battlefield', card));
  for (const object of view.stack) {
    // An ability references a card in another zone. Only spells travel to the stack.
    if (object.type === 'spell' && object.source) add(object.source, 'stack', stackAnchor(object.uuid), object.controllerId);
  }
  return locations;
}

const samePlace = (a: MovePlaceView, b: MovePlaceView) => a.zone === b.zone && a.playerId === b.playerId;

function concealedAnchor(place: MovePlaceView, viewerId: string) {
  if (place.zone === 'library') return seatAnchor('deck', place.playerId);
  if (place.zone === 'hand' && place.playerId !== viewerId) return seatAnchor('hand', place.playerId);
}

function hintedMoves(hints: readonly CardMoveView[], previous: Map<string, Location>, current: Map<string, Location>, viewerId: string) {
  const named = new Map<string, CardMoveView>();
  const anonymous = new Map<string, { kind: 'move'; from: string; to: string; count: number }>();
  for (const hint of hints) {
    if (hint.cardUuid !== undefined) {
      const earlier = named.get(hint.cardUuid);
      named.set(hint.cardUuid, earlier ? { ...hint, from: earlier.from } : hint);
    } else {
      const from = concealedAnchor(hint.from, viewerId);
      const to = concealedAnchor(hint.to, viewerId);
      if (!from || !to || from === to) continue;
      const key = JSON.stringify([from, to]);
      const earlier = anonymous.get(key);
      if (earlier) earlier.count += hint.count;
      else anonymous.set(key, { kind: 'move', from, to, count: hint.count });
    }
  }
  const visible = new Map<string, Extract<BoardCue, { kind: 'move' }>>();
  for (const [id, hint] of named) {
    const old = previous.get(id);
    const next = current.get(id);
    if (Boolean(old) === Boolean(next)) continue;
    const from = old?.anchor ?? concealedAnchor(hint.from, viewerId);
    const to = next?.anchor ?? concealedAnchor(hint.to, viewerId);
    if (from && to) visible.set(id, { kind: 'move', from, to, card: next?.card ?? old?.card,
      ...(hint.to.zone === 'graveyard' ? { toGraveyard: true } : {}) });
  }
  return { visible, anonymous: anonymous.values() };
}

function shieldCapacity(effects: readonly PermanentEffectView[]) {
  return effects.reduce((total, effect) => effect.kind === 'shield' ? total + (effect.amount ?? Infinity) : total, 0);
}

function statusChange(before: CardView, after: CardView): PulseTone | undefined {
  const oldCounters = before.state.counters ?? {};
  const counters = after.state.counters ?? {};
  if ((counters.scorch ?? 0) > (oldCounters.scorch ?? 0)) return 'scorch';

  const oldEffects = before.effects ?? [];
  const effects = after.effects ?? [];
  const oldShield = shieldCapacity(oldEffects);
  const shield = shieldCapacity(effects);
  if (shield !== oldShield) return shield ? 'shield' : 'expire';

  const restrictions = (entries: readonly PermanentEffectView[]) =>
    new Set(entries.flatMap(effect => effect.kind === 'restriction' ? [effect.action] : []));
  const oldRestrictions = restrictions(oldEffects);
  const newRestrictions = restrictions(effects);
  if ([...newRestrictions].some(action => !oldRestrictions.has(action))) return 'restriction';
  if ([...oldRestrictions].some(action => !newRestrictions.has(action))) return 'expire';
  if ((after.power ?? 0) < (before.power ?? 0) || (after.toughness ?? 0) < (before.toughness ?? 0)) return 'weakening';
  if (effects.length < oldEffects.length || Object.keys(oldCounters).some(name => oldCounters[name] > 0 && !counters[name])) {
    return 'expire';
  }
  if (before.power !== after.power || before.toughness !== after.toughness ||
      [...Object.keys(oldCounters), ...Object.keys(counters)].some(name => (oldCounters[name] ?? 0) !== (counters[name] ?? 0))) {
    return 'status';
  }
}

/** Compare two accepted views of the same board. No engine state or hidden identities. */
export function deriveBoardCues(before: PlayerView, after: PlayerView, hints: readonly CardMoveView[] = []): BoardCue[] {
  if (before.roomId !== after.roomId || before.viewerId !== after.viewerId) return [];
  const previous = visibleCards(before);
  const current = visibleCards(after);
  const hinted = hintedMoves(hints, previous, current, after.viewerId);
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
    } else if (old && !samePlace(old, location)) {
      cues.push({ kind: 'move', card: location.card, from: old.anchor, to: location.anchor,
        ...(location.zone === 'graveyard' ? { toGraveyard: true } : {}) });
    } else if (hinted.visible.has(id)) {
      cues.push(hinted.visible.get(id)!);
    } else if (drew && newHandIds.has(id)) {
      // The projection supplies a deck count, so the deck origin is inferred.
      cues.push({ kind: 'move', card: location.card, from: seatAnchor('deck', after.viewerId), to: location.anchor });
    } else if (old?.anchor !== location.anchor && (location.zone === 'hand' || location.zone === 'battlefield')) {
      cues.push({ kind: 'pulse', at: location.anchor });
    } else if (old && location.zone === 'battlefield' && old.anchor === location.anchor) {
      if (old.card.state.isTapped !== location.card.state.isTapped) {
        cues.push({ kind: 'tap', at: location.anchor, tapped: location.card.state.isTapped });
      }
      const damage = location.card.state.damageTaken - old.card.state.damageTaken;
      if (damage > 0) cues.push({ kind: 'number', at: location.anchor, amount: -damage });
      const tone = statusChange(old.card, location.card);
      if (tone) cues.push({ kind: 'pulse', at: location.anchor, tone });
    }
  }

  for (const [id, location] of previous) {
    const move = hinted.visible.get(id);
    if (move && !current.has(id)) cues.push(move);
    if (location.zone === 'battlefield' && location.card.isToken && current.get(id)?.anchor !== location.anchor) {
      cues.push({ kind: 'token-cease', at: location.anchor });
    }
  }

  const host = (card: CardView | undefined, endpoints: Map<string, Location>) => {
    if (!card) return;
    if (card.state.attachedToPlayerId) return seatAnchor('life', card.state.attachedToPlayerId);
    const target = card.state.attachedTo && endpoints.get(card.state.attachedTo);
    return target && target.zone === 'battlefield' &&
      (target.card.state.zoneRevision ?? 0) === (card.state.attachedToRevision ?? 0) ? target.anchor : undefined;
  };
  for (const [id, location] of current) {
    if (location.zone !== 'battlefield') continue;
    const old = previous.get(id);
    const source = host(old?.card, previous);
    const attached = host(location.card, current);
    if (source === attached) continue;
    if (attached) cues.push({ kind: 'connection', from: source ?? old?.anchor ?? location.anchor, at: attached });
    else if (source) cues.push({ kind: 'connection', from: source, at: location.anchor, release: true });
  }

  const oldStack = new Set(before.stack.map(object => object.uuid));
  const newStack = new Set(after.stack.map(object => object.uuid));
  const landings = new Set(cues.flatMap(cue => cue.kind === 'move' ? [cue.to] : []));
  for (const object of after.stack) {
    if (oldStack.has(object.uuid)) continue;
    const at = stackAnchor(object.uuid);
    if (!landings.has(at)) cues.push({ kind: 'pulse', at });
    if (object.type === 'spell' || !object.source) continue;
    const anchor = cardAnchor('battlefield', object.source);
    if (current.get(object.source.uuid)?.anchor === anchor) cues.push({ kind: 'pulse', at: anchor });
  }
  if ([...oldStack].some(id => !newStack.has(id))) cues.push({ kind: 'pulse', at: STACK_LANE });

  cues.push(...hinted.anonymous);
  for (const [id, player] of Object.entries(after.players)) {
    const old = before.players[id];
    if (old && id !== after.viewerId) {
      const count = player.handCount - old.handCount;
      const from = seatAnchor('deck', id);
      const to = seatAnchor('hand', id);
      if (count > 0 && old.deckCount - player.deckCount === count &&
          !cues.some(cue => cue.kind === 'move' && (cue.from === from || cue.to === to))) {
        cues.push({ kind: 'move', from, to, count });
      }
    }
    if (old && player.life !== old.life) cues.push({ kind: 'number', at: seatAnchor('life', id), amount: player.life - old.life });
    if (old && Object.entries(player.mana).some(([color, amount]) => amount > (old.mana[color as ManaColor] ?? 0))) {
      cues.push({ kind: 'pulse', tone: 'mana', at: seatAnchor(id === after.viewerId ? 'mana' : 'life', id) });
    }
    if (old && (!!old.shield !== !!player.shield || old.shield?.amount !== player.shield?.amount)) {
      cues.push({ kind: 'pulse', tone: player.shield ? 'shield' : 'expire', at: seatAnchor('life', id) });
    }
  }
  if (hints.length <= 1) return cues;
  const order = new Map(hints.flatMap((hint, index) => hint.cardUuid ? [[hint.cardUuid, index] as const] : []));
  const rank = (cue: BoardCue) => cue.kind === 'move' && cue.card ? order.get(cue.card.uuid) ?? hints.length : hints.length;
  return cues.sort((a, b) => rank(a) - rank(b));
}
