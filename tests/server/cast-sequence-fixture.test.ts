import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { castTestRoomFixture } from '@client/ui-lab/cast-sequence';
import { GameEngine } from '@engine/game-engine';
import { buildScenarioRoom, scenarioRandom } from '@server/scenarios/scenario-setup';

it.each(['resolved', 'countered'] as const)('runs the exported crowded cast setup to the %s outcome', outcome => {
  const fixture = castTestRoomFixture('crowded', outcome);
  const room = buildScenarioRoom('cast-lab-fixture', ['player1', 'player2'], fixture.scenario, {
    uuid: randomUUID, random: scenarioRandom(fixture.scenario.seed),
  });
  const engine = new GameEngine(room);
  try {
    engine.initRoom();
    const spell = engine.roomState.players.player1.hand.find(card => card.blueprint.id === 'broken-fireball')!;
    const land = engine.roomState.battlefield.find(card => card.state.controllerId === 'player1' && card.blueprint.id === 'land-red')!;
    expect(engine.executePlayerAction('player1', 'tapForMana', { cardUuid: land.uuid }).success).toBe(true);
    expect(engine.executePlayerAction('player1', 'cast_spell', {
      cardUuid: spell.uuid, targets: [{ targetType: 'player', playerId: 'player2' }],
    }).success).toBe(true);
    if (outcome === 'countered') {
      const top = engine.roomState.stack.at(-1)!;
      engine.passPriority('player1');
      const lands = engine.roomState.battlefield.filter(card => card.state.controllerId === 'player2' && card.blueprint.id === 'angel-holy-land');
      expect(lands).toHaveLength(2);
      for (const source of lands) {
        expect(engine.executePlayerAction('player2', 'tapForMana', { cardUuid: source.uuid }).success).toBe(true);
      }
      const counter = engine.roomState.players.player2.hand.find(card => card.blueprint.id === 'aralarias-interception')!;
      expect(engine.executePlayerAction('player2', 'cast_spell', {
        cardUuid: counter.uuid, targets: [{ targetType: 'stack', stackUuid: top.uuid }],
      }).success).toBe(true);
    }
    expect(engine.resolveTopOfStack().success).toBe(true);
    const spellIds = engine.roomState.stack.filter(entry => entry.type === 'spell').map(entry => entry.source.blueprint.id);
    expect(spellIds).not.toContain('broken-fireball');
    expect(spellIds).not.toContain('aralarias-interception');
    expect(engine.roomState.players.player2.life).toBe(outcome === 'resolved' ? 17 : 20);
    expect(engine.roomState.players.player1.graveyard.map(card => card.blueprint.id)).toContain('broken-fireball');
    if (outcome === 'countered') {
      expect(engine.roomState.players.player2.graveyard.map(card => card.blueprint.id)).toContain('aralarias-interception');
    }
  } finally { engine.dispose(); }
});
