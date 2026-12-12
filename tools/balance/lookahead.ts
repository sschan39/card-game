import { CardCharacteristicService, withCharacteristicCache } from '@card-game/engine/engine/card-characteristic-service';
import { GameEngine } from '@card-game/engine/engine/game-engine';
import { executeBoundMatchCommand } from '@card-game/engine/engine/match-transition';
import { createCardState } from '@card-game/engine/shared/card-state';
import { baseCardVisibleTo } from '@card-game/engine/shared/card-visibility';
import { shuffle } from '@card-game/engine/shared/random';
import type { CardInstance } from '@card-game/engine/types/card.types';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import type { PlayerView } from '@card-game/protocol';
import { getPlayableBlueprint } from '../../apps/server/src/catalog/card-factory';
import { decodeActionOptions } from '../../apps/server/src/projection/action-input';
import { simplePracticePolicy, type PracticeCommand } from '../../apps/server/src/rooms/practice-policy';
import { scenarioRandom } from '../../apps/server/src/scenarios/scenario-setup';
import { encodeDecision } from './moves';
import { actingSeat, balanceView, sha256 } from './position';
import { other, players, seats, type Deck, type MoveForecast, type SearchSettings, type Seat, type Seats } from './types';

const uuidPattern = /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/gi;

/** Inspect opaque identities solely to exclude stale pointers into the real hidden zones. */
function referencesHidden(value: unknown, hidden: Set<string>, visited = new WeakSet<object>()): boolean {
  if (typeof value === 'string') return hidden.has(value) || (value.match(uuidPattern)?.some(id => hidden.has(id)) ?? false);
  if (!value || typeof value !== 'object' || visited.has(value)) return false;
  visited.add(value);
  return Object.entries(value).some(([key, item]) => referencesHidden(key, hidden, visited) || referencesHidden(item, hidden, visited));
}

function simulationId(key: string) {
  const hash = sha256(key);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/**
 * Each hypothesis comes from the experiment's fixed, open decklists and public
 * zone counts. The real hidden card definitions and shuffle RNG are never used.
 */
export function sampledWorlds(
  room: GameRoom, view: PlayerView, decks: Seats<Deck>, seat: Seat, decision: number, count: number,
) {
  const viewer = players[seat];
  const opponent = players[other(seat)];
  // A captured window can carry exact library positions and continuation pointers.
  // Circumstances that need those facts are left to the normal pilot.
  if (view.observations?.active.some(observation => observation.cards?.length) ||
      view.pendingChoice?.kind === 'search' || view.pendingChoice?.kind === 'ordering' ||
      view.stack.some(object => !object.source) ||
      room.stack.some(object => object.resolutionResults || object.resolutionReveals)) return;

  const known = [
    ...room.battlefield, ...room.players[viewer].hand,
    ...Object.values(room.players).flatMap(player => [...player.graveyard, ...player.exile ?? [], ...player.hosted ?? []]),
    ...room.stack.flatMap(object => object.type === 'spell' ? [object.source] : []),
  ];
  if (known.some(card => !baseCardVisibleTo(card, viewer))) return;
  const remaining = decks.map(deck => {
    const copies = new Map<string, number>();
    for (const id of deck.cards) copies.set(id, (copies.get(id) ?? 0) + 1);
    return copies;
  });
  const accounted = new Set<string>();
  for (const card of known) {
    if (card.isToken || accounted.has(card.uuid)) continue;
    const owner = card.state.ownerId === players[0] ? 0 : card.state.ownerId === players[1] ? 1 : undefined;
    if (owner === undefined) return;
    const id = card.blueprint.id;
    const available = remaining[owner].get(id) ?? 0;
    if (available === 0) return;
    remaining[owner].set(id, available - 1);
    accounted.add(card.uuid);
  }
  const pools = remaining.map(copies => [...copies].sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([id, quantity]) => Array<string>(quantity).fill(id)));
  for (const id of seats) {
    const player = view.players[players[id]];
    const expected = player.deckCount + (id === seat ? 0 : player.handCount);
    if (pools[id].length !== expected) return;
  }

  const hidden = new Set([
    ...room.players[viewer].deck, ...room.players[opponent].deck, ...room.players[opponent].hand,
  ].map(card => card.uuid));
  const state: GameRoom = {
    ...room, roomId: 'balance-lookahead', cardObservations: undefined,
    players: {
      [viewer]: { ...room.players[viewer], deck: [] },
      [opponent]: { ...room.players[opponent], deck: [], hand: [] },
    },
    // Preserve rule counters and public history while dropping private draw snapshots.
    turnHistory: room.turnHistory && {
      ...room.turnHistory, events: room.turnHistory.events.filter(event => !referencesHidden(event, hidden)),
    },
  };
  if (referencesHidden(state, hidden)) return;

  return Array.from({ length: count }, (_, world) => {
    const key = `balance-lookahead/v1/${seat}/${decision}/${world}`;
    const seed = Number.parseInt(sha256(key).slice(0, 8), 16);
    const sampled = structuredClone(state);
    for (const id of seats) {
      const player = players[id];
      const order = shuffle(pools[id], scenarioRandom(seed ^ (id * 0x9e3779b9)));
      const deckSize = view.players[player].deckCount;
      const cards = order.map((cardId, index): CardInstance => {
        const blueprint = getPlayableBlueprint(cardId);
        return {
          uuid: simulationId(`${key}/${id}/${index}`), blueprint,
          state: createCardState(blueprint, player, player, index < deckSize ? 'library' : 'hand'),
        };
      });
      sampled.players[player].deck = cards.slice(0, deckSize);
      if (id !== seat) sampled.players[player].hand = cards.slice(deckSize);
    }
    return { room: sampled, key, seed };
  });
}

function valuePosition(room: GameRoom, seat: Seat) {
  const you = players[seat];
  const opponent = players[other(seat)];
  if (room.outcome?.type === 'draw') return 0;
  if (room.outcome?.type === 'win') return room.outcome.winnerId === you ? 100 : -100;
  return withCharacteristicCache(room, () => {
    const material = (id: string) => {
      const player = room.players[id];
      const permanents = room.battlefield.reduce((sum, card) => {
        const visible = CardCharacteristicService.resolve(room, card);
        if (visible.controllerId !== id) return sum;
        if (visible.cardTypes.includes('Creature')) return sum + 1.8 + Math.max(0, visible.power) * 0.45
          + Math.max(0, visible.toughness - card.state.damageTaken) * 0.3;
        return sum + (visible.cardTypes.includes('Land') ? 0.75 : 1.3);
      }, 0);
      const stack = room.stack.filter(object => object.controllerId === id && object.type === 'spell').length;
      return player.life * 0.65 + player.hand.length * 0.65 + permanents + stack;
    };
    return Math.max(-90, Math.min(90, material(you) - material(opponent)));
  });
}

function apply(engine: GameEngine, seat: Seat, command: PracticeCommand) {
  const room = engine.roomState;
  const id = players[seat];
  const next = executeBoundMatchCommand(engine, { playerId: id, actionId: command.actionId, data: command.data });
  if (!next.result.success && next.room !== room) throw new Error('A rejected simulation command changed the position.');
  return next.result.success && next.room !== room;
}

function* followUps(engine: GameEngine, seat: Seat, responseAware: boolean) {
  const room = engine.roomState;
  const id = players[seat];
  const view = balanceView(room, id);
  const offered = () => encodeDecision(view, undefined, 16).candidates.map(candidate => candidate.command);
  if (responseAware && !view.openingHand && !view.pendingChoice && !view.legalActions?.combat &&
      (room.stack.length || room.activeTurnPlayerId !== id)) {
    for (const move of offered()) {
      if (move.actionId === 'cast_spell' || move.actionId === 'activate_ability') yield move;
    }
  }
  yield* simplePracticePolicy(view);
  yield* offered();
}

interface Branch {
  value: number;
  outcome?: 'win' | 'loss' | 'draw';
  steps: number;
}

function rollout(
  world: NonNullable<ReturnType<typeof sampledWorlds>>[number], seat: Seat, command: PracticeCommand, depth: number,
  responseAware: boolean,
): Branch | undefined {
  let sequence = 0;
  const engine = new GameEngine(structuredClone(world.room), {
    uuid: () => simulationId(`${world.key}/command/${++sequence}`),
    random: scenarioRandom(world.seed ^ 0x1a333411),
  });
  engine.initRoom();
  try {
    if (!apply(engine, seat, command)) return;
    let steps = 1;
    while (steps < depth && !engine.roomState.outcome) {
      const room = engine.roomState;
      const next = actingSeat(room);
      if (next === undefined) break;
      let attempts = 0;
      let advanced = false;
      for (const candidate of followUps(engine, next, responseAware)) {
        if (++attempts > 32) break;
        const id = players[next];
        const data = decodeActionOptions({ roomId: room.roomId, ...candidate }, room, id);
        const inspection = engine.inspectPlayerAction(id, candidate.actionId, data);
        if (inspection.kind !== 'ready' && inspection.kind !== 'input') continue;
        if (apply(engine, next, { actionId: candidate.actionId, data })) {
          advanced = true;
          break;
        }
      }
      if (!advanced) break;
      steps++;
    }
    const { outcome } = engine.roomState;
    return {
      value: valuePosition(engine.roomState, seat), steps,
      outcome: outcome?.type === 'draw' ? 'draw' : outcome?.type === 'win' ? outcome.winnerId === players[seat] ? 'win' : 'loss' : undefined,
    };
  } finally {
    engine.dispose();
  }
}

export async function forecastMoves(
  room: GameRoom, view: PlayerView, decks: Seats<Deck>, seat: Seat, decision: number,
  commands: PracticeCommand[], settings: SearchSettings, signal: AbortSignal,
) {
  const worlds = sampledWorlds(room, view, decks, seat, decision, settings.worlds);
  if (!worlds) return { forecasts: [] as MoveForecast[], failedBranches: 0, unsupported: true };
  const origins = worlds.map(world => valuePosition(world.room, seat));
  let failedBranches = 0;
  const forecasts = new Map<number, MoveForecast>();
  async function evaluate(id: number, depth: number) {
    const results: Branch[] = [];
    for (let i = 0; i < worlds!.length; i++) {
      if (signal.aborted) return;
      try {
        const run = rollout(worlds![i], seat, commands[id - 1], depth, i % 2 === 0);
        if (run) results.push(run);
        else failedBranches++;
      } catch {
        failedBranches++;
      }
    }
    // Score only complete sample sets; unequal samples can bias the ranking.
    if (results.length === worlds!.length) {
      const score = results.reduce((sum, result, i) => sum + result.value - origins[i], 0) / results.length;
      forecasts.set(id, {
        id, score: Math.round(score * 100) / 100, worlds: results.length, depth: Math.max(...results.map(result => result.steps)),
        wins: results.filter(result => result.outcome === 'win').length,
        losses: results.filter(result => result.outcome === 'loss').length,
        draws: results.filter(result => result.outcome === 'draw').length,
      });
    }
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  const extendsAll = commands.length <= settings.deepMoves;
  for (let id = 1; id <= commands.length && !signal.aborted; id++) await evaluate(id, extendsAll ? settings.depth : 1);
  if (!extendsAll && settings.depth > 1) {
    const ranked = [...forecasts.values()].sort((a, b) => b.score - a.score || a.id - b.id);
    for (const move of ranked.slice(0, settings.deepMoves)) {
      if (signal.aborted) break;
      await evaluate(move.id, settings.depth);
    }
  }
  return { forecasts: [...forecasts.values()], failedBranches, unsupported: false };
}
