import { expect, it } from 'vitest';
import { GameEngine } from '@engine/game-engine';
import { captureSourceInformation } from '@engine/source-information';
import { instantiateCard } from '@library/card-factory';
import { SyncService } from '@server/rooms/sync-service';
import type { CardInstance, CardZone, ManaColor } from '@shared/card.types';
import type { GameRoom } from '@shared/game.room.types';
import type { EffectVisualView } from '@card-game/protocol';
import { createEmptyTestRoom, fillTestLibraries } from '../helpers/test-room-factory';

function card(id: string, zone: CardZone): CardInstance {
  const value = instantiateCard(id);
  value.state = { ...value.state, zone, ownerId: 'player1', controllerId: 'player1', summoningSickness: false };
  return value;
}

interface Recipe {
  color: ManaColor;
  spell: string;
  kind: EffectVisualView['kind'] | 'damage';
  residents?: string[];
  modes?: string[];
  target?: 'residents' | 'opponent';
  combat?: boolean;
}

const recipes: Recipe[] = [
  { color: 'red', spell: 'broken-fireball', kind: 'damage', target: 'opponent' },
  { color: 'blue', spell: 'raging-sea-power', kind: 'draw' },
  { color: 'white', spell: 'dragons-blessing', kind: 'counter', residents: ['winter-drake'] },
  { color: 'green', spell: 'wind-spirit-regrowth', kind: 'grow', residents: ['empire-servant'],
    modes: ['combat-boost'], target: 'residents', combat: true },
  { color: 'black', spell: 'death-assembly', kind: 'destroy', residents: Array(3).fill('phantom-puppet'), target: 'residents' },
  { color: 'yellow', spell: 'holy-energy-haste', kind: 'heal', modes: ['heal'] },
];

function cuesFor(engine: GameEngine, before: GameRoom, viewer: string) {
  const sync = new SyncService({} as never);
  const delta = sync.buildDelta(before, [], { action: 'pass_priority', batches: engine.drainEventBatches() });
  return sync.filterForPlayer(delta, viewer, engine.roomState);
}

it.each(recipes)('projects $color $kind from resolving $spell', ({ color, spell, kind, residents = [], modes, target, combat }) => {
  const source = card(spell, 'hand');
  const battlefield = residents.map(id => card(id, 'battlefield'));
  const room = createEmptyTestRoom({ battlefield, ...(combat ? { phase: 'beginCombatStep' } : {}) });
  room.players.player1.life = 12;
  room.players.player1.hand = [source];
  fillTestLibraries(room);
  const hiddenDraw = room.players.player1.deck[0].uuid;
  const engine = new GameEngine(room);
  try {
    engine.initRoom();
    const targets = target === 'opponent' ? [{ targetType: 'player', playerId: 'player2' }]
      : target === 'residents' ? battlefield.map(value => ({ targetType: 'permanent', cardUuid: value.uuid })) : undefined;
    expect(engine.executePlayerAction('player1', 'cast_spell', { cardUuid: source.uuid, modes, targets }).success).toBe(true);
    engine.drainEventBatches();
    const before = engine.roomState;
    expect(engine.resolveTopOfStack().success).toBe(true);
    const view = cuesFor(engine, before, 'player2');
    if (kind === 'damage') {
      expect(view.impacts).toMatchObject([{ color, combat: false, amount: 3, target: { kind: 'player', playerId: 'player2' } }]);
      return;
    }
    const expectedTarget = kind === 'draw' || kind === 'heal'
      ? [{ kind: 'player', playerId: 'player1' }]
      : battlefield.map(value => ({ kind: 'permanent', cardUuid: value.uuid, zoneRevision: 0 }));
    expect(view.effectVisuals?.filter(cue => cue.kind !== 'departure')).toEqual(expectedTarget.map(target => ({ kind, target, color })));
    if (kind === 'destroy') expect(view.effectVisuals?.filter(cue => cue.kind === 'departure')).toEqual(
      expectedTarget.map(target => ({ kind: 'departure', cause: 'destroy', destination: 'graveyard', target })));
    expect(JSON.stringify(view.effectVisuals)).not.toContain(hiddenDraw);
  } finally {
    engine.dispose();
  }
});

it('does not send extra effect marks for ordinary draws, hidden sources, or zero healing', () => {
  const room = createEmptyTestRoom();
  fillTestLibraries(room);
  const source = card('raging-sea-power', 'hand');
  room.players.player1.hand = [source];
  const engine = new GameEngine(room);
  try {
    engine.initRoom();
    const before = engine.roomState;
    const privateCause = {
      id: 'private', rootId: 'private', kind: 'effect' as const,
      source: captureSourceInformation(before, source),
    };
    engine.applyMutations([
      { type: 'DRAW_CARDS', playerId: 'player1', amount: 1 },
      { type: 'DRAW_CARDS', playerId: 'player1', amount: 1, cause: privateCause },
      { type: 'CHANGE_LIFE', playerId: 'player1', amount: 0, cause: privateCause },
    ]);
    expect(cuesFor(engine, before, 'player2').effectVisuals).toBeUndefined();
  } finally {
    engine.dispose();
  }
});

it.each([true, false])('projects the committed Scorch departure only when Scorch actually won (%s)', scorch => {
  const victim = card('winter-drake', 'battlefield');
  victim.state.counters = { scorch: 1 };
  const room = createEmptyTestRoom({ battlefield: [victim] });
  room.setup = { ...room.setup!, scorch: true };
  fillTestLibraries(room);
  const engine = new GameEngine(room);
  try {
    engine.initRoom();
    engine.drainEventBatches();
    const before = engine.roomState;
    engine.applyMutations(scorch
      ? [{ type: 'ADD_COUNTER', cardUuid: victim.uuid, counterType: 'scorch', amount: 99 }]
      : [{ type: 'SET_DAMAGE', cardUuid: victim.uuid, amount: 99, combat: true }]);
    expect(engine.roomState.players.player1.graveyard.some(value => value.uuid === victim.uuid)).toBe(true);
    const projected = cuesFor(engine, before, 'player2');
    expect(projected.effectVisuals?.filter(visual => visual.kind === 'departure') ?? []).toEqual(scorch ? [{
      kind: 'departure', cause: 'scorch', destination: 'graveyard',
      target: { kind: 'permanent', cardUuid: victim.uuid, zoneRevision: 0 },
    }] : []);
  } finally {
    engine.dispose();
  }
});
