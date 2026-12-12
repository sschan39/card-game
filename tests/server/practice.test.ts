import { afterEach, expect, it, vi } from 'vitest';
import { declarationPlayer } from '@rules/turn-utils';
import { createCardState } from '@rules/card-state';
import { instantiateCard } from '@library/card-factory';
import { parseCardDefinition } from '@library/card-parser';
import { RoomRuntime, type RoomDeltaRequest } from '@server/rooms/room-runtime';
import { InMemoryStore } from '@server/rooms/state-store';
import { buildCatalog } from '@server/catalog/catalog';
import { loadStarterDeckTemplates } from '@server/decks/starter-decks';
import { getRuleDefaults } from '@server/config/gameplay';
import { scenarioRandom } from '@server/scenarios/scenario-setup';
import { buildPlayerView } from '@server/projection/view-builder';
import { decodeActionOptions } from '@server/projection/action-input';
import { simplePracticePolicy } from '@server/rooms/practice-policy';

const runtimes: RoomRuntime[] = [];
afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function practice(decks: { player: string[]; bot: string[] }, mulligan = false, seed?: number) {
  vi.useFakeTimers();
  const store = new InMemoryStore();
  const deltas: RoomDeltaRequest[] = [];
  const stalled = vi.fn();
  const runtime = new RoomRuntime(store, {
    isPracticeSeat: (roomId, playerId) => store.auth.seatOwner(roomId, playerId) === 'bot:practice',
    publishDelta: delta => deltas.push(delta),
    roomDestroyed() {},
    practiceStalled: stalled,
  }, 1000, { random: seed === undefined ? () => 0.99999 : scenarioRandom(seed) }, () => ({
    setup: { ...(seed === undefined ? { startingLife: 3, openingHandSize: 2, firstPlayerDrawsOnFirstTurn: false } : getRuleDefaults()),
      openingMulligan: mulligan,
      developmentDeck: [], shuffleDevelopmentDeck: false },
    debugMode: 'off',
  }));
  runtimes.push(runtime);
  const { roomId, room: started } = runtime.createPracticeRoom('human', 'player', decks.player, decks.bot,
    (roomId, botId) => store.auth.saveSeat({ roomId, playerId: botId, owner: 'bot:practice' }));
  const bot = started.player2Id!;
  const room = () => store.getRoom(roomId)!;
  const act = (actionId: string, data = {}, socket = 'human') => {
    const packet = { roomId, actionId, data };
    return runtime.executePlayerAction(socket, packet, (current, actor) => decodeActionOptions(packet, current, actor));
  };
  runtime.refreshAutomation(roomId);
  return { runtime, store, roomId, room, bot, act, deltas, stalled };
}

const starterCards = Object.fromEntries(loadStarterDeckTemplates(buildCatalog()).map(({ id, deck }) => [
  id, deck.cards.flatMap(card => Array<string>(card.quantity).fill(card.cardId)),
]));

it.each(['ember-wolfpack', 'aurora-guardians'].flatMap(starter => [17, 2027, 74011].map(seed => ({ starter, seed }))))(
  'finishes $starter versus Practice Bot with seed $seed', async ({ starter, seed }) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { act, deltas, room, roomId, runtime, stalled } = practice({
      player: starterCards[starter], bot: starterCards['aurora-guardians'],
    }, false, seed);
    let socket = 'human';
    let reconnected = false;
    let lastTurn = 0;
    let skipped = new Set<string>();
    let turnSteps = 0;
    let observedTurn = room().turnNumber;
    for (let step = 0; step < 2500 && !room().outcome; step++) {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
      const current = room();
      if (current.outcome) break;
      const position = `seed ${seed}, turn ${current.turnNumber}, ${current.phase}, choice ${current.pendingChoice?.kind ?? 'none'}`;
      if (current.turnNumber !== observedTurn) {
        observedTurn = current.turnNumber;
        turnSteps = 0;
      }
      if (++turnSteps > 85) {
        const recent = deltas.slice(-12).map(delta => [delta.playerId === 'player' ? 'player' : 'bot', delta.action,
          delta.room.pendingChoice?.kind, delta.room.stack.at(-1)?.source.blueprint.id]);
        throw new Error(`Too many steps in ${position}. Recent actions: ${JSON.stringify(recent)}`);
      }
      expect(stalled, position).not.toHaveBeenCalled();
      const owner = current.pendingChoice?.playerId ?? (!current.stack.length ? declarationPlayer(current) : null) ?? current.priorityPlayerId;
      if (owner !== 'player') continue;
      if (current.pendingChoice && !reconnected) {
        runtime.disconnect(socket, true);
        vi.advanceTimersByTime(500);
        await Promise.resolve();
        socket = 'returning';
        const restored = runtime.connect(socket, 'player', roomId);
        expect(restored.kind === 'rejoined' && restored.room.pendingChoice?.id, position).toBe(current.pendingChoice.id);
        reconnected = true;
      }
      if (lastTurn !== current.turnNumber) {
        skipped = new Set();
        lastTurn = current.turnNumber ?? 0;
      }
      for (const command of simplePracticePolicy(buildPlayerView(current, 'player'))) {
        const card = command.data.cardUuid;
        if (command.actionId === 'cast_spell' && typeof card === 'string' && skipped.has(card)) continue;
        // Only submit actions the normal client can announce at this position.
        const packet = { roomId, ...command };
        const inspection = runtime.inspectPlayerAction(socket, { ...packet, data: decodeActionOptions(packet, current, 'player') });
        if (inspection.kind !== 'ready' && inspection.kind !== 'input') continue;
        if (act(command.actionId, command.data, socket).kind !== 'success' || room() === current) continue;
        const continuation = current.pendingChoice?.continuation;
        if (command.data.cancel && continuation?.type === 'action' && typeof continuation.data.cardUuid === 'string') {
          skipped.add(continuation.data.cardUuid);
        }
        break;
      }
      expect(room(), position).not.toBe(current);
    }
    expect(room().outcome, `seed ${seed}, stopped on turn ${room().turnNumber}, ${room().phase}, choice ${room().pendingChoice?.kind ?? 'none'}`).toBeDefined();
    expect(reconnected).toBe(true);
  }, 240_000,
);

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

it('resolves an Ice Dragon target after two bot Guardians try to redirect it', async () => {
  const { runtime, store, roomId, room, bot, act, deltas, stalled } = practice({
    player: Array(8).fill('land-red'),
    bot: Array(8).fill('land-red'),
  });
  const target = instantiateCard('winter-drake');
  const first = instantiateCard('icewind-guardian');
  const second = instantiateCard('icewind-guardian');
  for (const card of [target, first, second]) card.state = createCardState(card.blueprint, bot, bot, 'battlefield');
  const spell = instantiateCard('fireball');
  spell.state = createCardState(spell.blueprint, 'player', 'player', 'hand');
  const start = room();
  const player = start.players.player;
  store.saveRoom({ ...start, activeTurnPlayerId: 'player', priorityPlayerId: 'player', phase: 'stateMainPhase',
    battlefield: [target, first, second],
    players: { ...start.players, player: { ...player, hand: [spell], mana: { ...player.mana, red: 3 } } } });
  expect(runtime.connect('human', 'player', roomId).kind).toBe('rejoined');
  expect(act('cast_spell', { cardUuid: spell.uuid, modes: ['main-scorch'],
    targets: [{ targetType: 'permanent', cardUuid: target.uuid }] }).kind).toBe('success');
  for (let tick = 0; tick < 24 && room().stack.length; tick++) {
    if (room().priorityPlayerId === 'player') expect(act('pass_priority').kind).toBe('success');
    vi.advanceTimersByTime(350);
    await Promise.resolve();
  }
  expect(room().stack).toHaveLength(0);
  expect(room().players.player.graveyard).toContainEqual(expect.objectContaining({ uuid: spell.uuid }));
  expect(deltas.some(delta => delta.action === 'choose' && delta.playerId === bot)).toBe(true);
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
