import { afterEach, expect, it, vi } from 'vitest';
import { declarationPlayer } from '@rules/turn-utils';
import { createCardState } from '@rules/card-state';
import { instantiateCard } from '@library/card-factory';
import { parseCardDefinition } from '@library/card-parser';
import { RoomRuntime, type RoomDeltaRequest } from '@server/rooms/room-runtime';
import { InMemoryStore } from '@server/rooms/state-store';

const runtimes: RoomRuntime[] = [];
afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose();
  vi.useRealTimers();
});

function practice(decks: { player: string[]; bot: string[] }, mulligan = false) {
  vi.useFakeTimers();
  const store = new InMemoryStore();
  const deltas: RoomDeltaRequest[] = [];
  const stalled = vi.fn();
  const runtime = new RoomRuntime(store, {
    isPracticeSeat: (roomId, playerId) => store.auth.seatOwner(roomId, playerId) === 'bot:practice',
    publishDelta: delta => deltas.push(delta),
    roomDestroyed() {},
    practiceStalled: stalled,
  }, 1000, { random: () => 0.99999 }, () => ({
    setup: { startingLife: 3, openingHandSize: 2, openingMulligan: mulligan, firstPlayerDrawsOnFirstTurn: false,
      developmentDeck: [], shuffleDevelopmentDeck: false },
    debugMode: 'off',
  }));
  runtimes.push(runtime);
  const { roomId, room: started } = runtime.createPracticeRoom('human', 'player', decks.player, decks.bot,
    (roomId, botId) => store.auth.saveSeat({ roomId, playerId: botId, owner: 'bot:practice' }));
  const bot = started.player2Id!;
  const room = () => store.getRoom(roomId)!;
  const act = (actionId: string, data = {}, socket = 'human') => runtime.executePlayerAction(socket, { roomId, actionId, data });
  runtime.refreshAutomation(roomId);
  return { runtime, store, roomId, room, bot, act, deltas, stalled };
}

it('keeps an opening hand and wins a complete game by casting a targeted spell', async () => {
  const { room, bot, act, deltas, stalled } = practice({
    player: Array(8).fill('land-red'),
    bot: [...Array(6).fill('land-red'), 'broken-fireball', 'land-red'],
  }, true);
  expect(room().openingHands?.[bot]).toBe('choosing');
  expect(act('keep_opening').kind).toBe('success');
  for (let tick = 0; tick < 40 && !room().outcome; tick++) {
    await vi.advanceTimersByTimeAsync(400);
    const current = room();
    if (current.outcome || current.pendingChoice || current.openingHands) continue;
    if (current.phase === 'declareBlockersStep' && declarationPlayer(current) === 'player' && !current.stack.length)
      expect(act('declare_blockers', { assignments: [] }).kind).toBe('success');
    else if (current.priorityPlayerId === 'player')
      expect(act('pass_priority').kind).toBe('success');
  }
  expect(room().outcome).toMatchObject({ type: 'win', winnerId: bot });
  expect(deltas.filter(delta => delta.playerId === bot).map(delta => delta.action)).toEqual(expect.arrayContaining([
    'keep_opening', 'play_land', 'tapForMana', 'cast_spell', 'choose', 'pass_priority',
  ]));
  expect(deltas.every(delta => !delta.recipients.has(bot))).toBe(true);
  expect(stalled).not.toHaveBeenCalled();
});

it('resumes a mandatory opponent discard once after disconnecting', async () => {
  const { runtime, store, roomId, room, bot, act, deltas, stalled } = practice({
    player: Array(8).fill('land-red'),
    bot: Array(8).fill('land-red'),
  });
  const source = instantiateCard('broken-fireball');
  source.blueprint = parseCardDefinition({ schemaVersion: 1, id: 'practice-discard-fixture', cardTypes: ['Spell'],
    onCastEffects: [{ action: 'DISCARD_FROM_HAND', params: { amount: 1 },
      targeting: { type: 'player', controller: 'opponent', all: true, required: false }, choice: { kind: 'discard' } }],
  });
  source.state = createCardState(source.blueprint, 'player', 'player', 'hand');
  const original = room();
  store.saveRoom({ ...original, activeTurnPlayerId: 'player', priorityPlayerId: 'player', phase: 'stateMainPhase',
    players: { ...original.players, player: { ...original.players.player, hand: [source] } },
  });
  expect(runtime.connect('human', 'player', roomId).kind).toBe('rejoined');
  expect(act('cast_spell', { cardUuid: source.uuid }).kind).toBe('success');
  expect(act('pass_priority').kind).toBe('success');
  await vi.advanceTimersByTimeAsync(150);
  expect(room().pendingChoice).toMatchObject({ kind: 'discard', playerId: bot });
  const handSize = room().players[bot].hand.length;
  runtime.disconnect('human', true);
  await vi.advanceTimersByTimeAsync(600);
  expect(room().players[bot].hand).toHaveLength(handSize);
  expect(runtime.connect('intruder', bot, roomId).kind).toBe('rejoin_failed');
  expect(runtime.connect('returning', 'player', roomId).kind).toBe('rejoined');
  runtime.refreshAutomation(roomId);
  await vi.advanceTimersByTimeAsync(500);
  expect(room().players[bot].hand).toHaveLength(handSize - 1);
  expect(deltas.filter(delta => delta.playerId === bot && delta.action === 'choose')).toHaveLength(1);
  expect(stalled).not.toHaveBeenCalled();
  expect(runtime.leaveRoom('returning', roomId)).toEqual({ playerId: 'player' });
  expect(store.getRoom(roomId)).toBeUndefined();
  expect(store.auth.seatOwner(roomId, bot)).toBeUndefined();
});

it('blocks a lethal attacker through the normal combat declaration', async () => {
  const { runtime, store, roomId, room, bot, act, deltas, stalled } = practice({
    player: Array(8).fill('land-red'),
    bot: Array(8).fill('land-red'),
  });
  const attacker = instantiateCard('musketeer-infantry');
  attacker.state = { ...createCardState(attacker.blueprint, 'player', 'player', 'battlefield'), summoningSickness: false };
  const blocker = instantiateCard('musketeer-infantry');
  blocker.state = createCardState(blocker.blueprint, bot, bot, 'battlefield');
  store.saveRoom({ ...room(), activeTurnPlayerId: 'player', priorityPlayerId: null, phase: 'declareAttackersStep',
    battlefield: [attacker, blocker] });
  expect(runtime.connect('human', 'player', roomId).kind).toBe('rejoined');
  expect(act('declare_attackers', { attackers: [{ cardUuid: attacker.uuid }] }).kind).toBe('success');
  for (let tick = 0; tick < 12 && !room().combatDeclarations?.blockers; tick++) {
    await vi.advanceTimersByTimeAsync(400);
    if (room().priorityPlayerId === 'player' && declarationPlayer(room()) !== 'player') expect(act('pass_priority').kind).toBe('success');
  }
  expect(deltas.find(delta => delta.action === 'declare_blockers' && delta.playerId === bot)?.room.combat[0])
    .toMatchObject({ blockers: [{ uuid: blocker.uuid }] });
  expect(stalled).not.toHaveBeenCalled();
});

it('expires an abandoned Practice room even though its bot seat still exists', async () => {
  const { runtime, store, roomId, bot, deltas } = practice({
    player: Array(8).fill('land-red'),
    bot: Array(8).fill('land-red'),
  });
  runtime.disconnect('human', true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(store.getRoom(roomId)).toBeUndefined();
  expect(store.auth.seatOwner(roomId, bot)).toBeUndefined();
  expect(deltas).toHaveLength(0);
});
