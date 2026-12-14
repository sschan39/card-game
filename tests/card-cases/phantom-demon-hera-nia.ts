import { expect } from 'vitest';
import { CardCharacteristicService as stats } from '@engine/card-characteristic-service';
import { companionCard } from '../helpers/companion-card';
import { act, castWithPayment, choose, fixtureCard, passPriorityPair, permanent, resolveByPassing, expectAbilityAmount, type CardCase } from '../helpers/card-test-cases';

const fromHand: CardCase[] = (['return', 'summon'] as const).map(route => ({
  name: `after an effect discards it from hand, choose ${route}`,
  covers: ['ability:hera-nia-recover-hand'],
  prepare(room) {
    const spell = companionCard('wind-spirit-regrowth');
    spell.state = { ...spell.state, zone: 'hand', ownerId: 'player1', controllerId: 'player1' };
    room.players.player1.hand.push(spell);
  },
  run(engine, source) {
    expectAbilityAmount(source, 'hera-nia-recover-hand', 'DRAW', 0);
    const spell = engine.roomState.players.player1.hand.find(card => card.uuid !== source.uuid)!;
    act(engine, 'cast_spell', { cardUuid: spell.uuid, modes: ['replace-hand'] });
    resolveByPassing(engine);
    expect(engine.roomState.players.player1.graveyard.map(card => card.uuid)).toContain(source.uuid);
    expect(engine.roomState.stack.at(-1)?.ability?.id).toBe('hera-nia-recover-hand');
    passPriorityPair(engine);
    const before = engine.roomState.players.player1.mana.black;
    choose(engine, [route]);
    if (route === 'summon') {
      choose(engine, ['yes']);
      expect(permanent(engine, source.uuid).state.summonKind).toBe('effect');
      expect(engine.roomState.players.player1.mana.black).toBe(before - 2);
    } else {
      expect(engine.roomState.players.player1.hand.map(card => card.uuid)).toEqual([source.uuid]);
      expect(engine.roomState.players.player1.mana.black).toBe(before);
    }
    expect(engine.roomState.players.player1.graveyard.some(card => card.uuid === source.uuid)).toBe(false);
  },
}));

const fromLibrary: CardCase[] = (['return', 'summon'] as const).map(route => ({
  name: `after an effect mills it, choose ${route} and apply plunder only on summon`,
  covers: ['ability:hera-nia-recover-library', 'ability:phantom-plunder'],
  prepare(room) {
    const [source] = room.players.player1.hand.splice(0, 1);
    source.state.zone = 'library';
    const ghostfire = companionCard('phantom-ghostfire');
    ghostfire.state = { ...ghostfire.state, zone: 'hand', ownerId: 'player1', controllerId: 'player1' };
    room.players.player1.hand.push(ghostfire);
    const sage = companionCard('phantom-puppet-sage');
    sage.state = { ...sage.state, zone: 'library', ownerId: 'player1', controllerId: 'player1' };
    room.players.player1.deck = [sage, source];
    room.battlefield = [fixtureCard('enemy', 'player2', 'battlefield', { toughness: 8 }), fixtureCard('other', 'player1', 'battlefield')];
  },
  run(engine, source) {
    expectAbilityAmount(source, 'hera-nia-recover-library', 'DRAW', 0);
    const ghostfire = engine.roomState.players.player1.hand.find(card => card.blueprint.id === 'phantom-ghostfire')!;
    castWithPayment(engine, ghostfire, { black: 2, red: 1 });
    resolveByPassing(engine);
    passPriorityPair(engine);
    choose(engine, ['yes']);
    expect(engine.roomState.stack.at(-1)?.ability?.id).toBe('hera-nia-recover-library');
    passPriorityPair(engine);
    choose(engine, [route]);
    if (route === 'return') {
      const player = engine.roomState.players.player1;
      expect(player.hand.map(card => card.uuid)).toEqual([source.uuid]);
      expect(player.mana.black).toBe(3);
      expect(player.deck.map(card => card.blueprint.id)).toEqual(['phantom-puppet-sage']);
      expect(engine.roomState.stack).toEqual([]);
      return;
    }
    choose(engine, ['yes']);
    expect(engine.roomState.players.player1.mana.black).toBe(1);
    expect(permanent(engine, source.uuid).state.summonKind).toBe('effect');
    passPriorityPair(engine);
    const choice = engine.roomState.pendingChoice;
    if (choice?.kind !== 'selection') throw new Error('Expected the opposing creature selection');
    const target = choice.options.find(option => (option.value as { cardUuid: string }).cardUuid === 'enemy');
    expect(choice.options).toHaveLength(1);
    if (!target) throw new Error('Expected the enemy to be eligible');
    choose(engine, [target.id]);
    const toughness = () => stats.resolveToughness(engine.roomState, permanent(engine, 'enemy'));
    expect(engine.roomState.players.player1.graveyard.map(card => card.blueprint.id)).toEqual(['phantom-puppet-sage']);
    expect(toughness()).toBe(5);
    engine.applyMutations([{ type: 'CLEAR_END_OF_TURN_EFFECTS' }]);
    expect(toughness()).toBe(8);
  },
}));

export default [...fromHand, ...fromLibrary, {
  name: 'can be cast normally and mills its top card on entry',
  covers: ['play', 'ability:phantom-plunder'],
  prepare(room) { room.players.player1.deck = [fixtureCard('bottom', 'player1', 'library'), fixtureCard('top', 'player1', 'library')]; },
  run(engine, source) {
    castWithPayment(engine, source, { black: 2, red: 2 });
    resolveByPassing(engine);
    resolveByPassing(engine);
    expect(permanent(engine, source.uuid).state.summonKind).toBe('cast');
    expect(engine.roomState.players.player1.graveyard.map(card => card.uuid)).toEqual(['top']);
    expect(engine.roomState.pendingChoice).toBeFalsy();
  },
}] satisfies CardCase[];
