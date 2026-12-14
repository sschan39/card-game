import { expect } from 'vitest';
import { parseCardDefinition } from '@library/card-parser';
import { deckEligibility } from '@card-game/protocol';
import type { ManaColor } from '@shared/card.types';
import { act, castWithPayment, resolveByPassing, type CardCase } from './card-test-cases';
import { creature } from './combat-fixture';

export function basicLand(color: ManaColor): CardCase {
  const abilityId = 'produce-' + color;
  return {
    name: `uses the land play and taps for exactly one ${color} energy`,
    covers: ['play', 'ability:' + abilityId],
    run(engine, source) {
      act(engine, 'play_land', { cardUuid: source.uuid, zoneRevision: source.state.zoneRevision ?? 0 });
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.state.zone).toBe('battlefield');
      expect(engine.roomState.turnHistory?.landPlays.player1).toBe(1);
      const before = { ...engine.roomState.players.player1.mana };
      const ability = { cardUuid: source.uuid, abilityId, manaColor: color };
      act(engine, 'tapForMana', ability);
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] + 1 });
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.state.isTapped).toBe(true);
      expect(engine.executePlayerAction('player1', 'tapForMana', ability).success).toBe(false);
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] + 1 });
    },
  };
}

export function dualLand(colors: readonly [ManaColor, ManaColor]): CardCase[] {
  const supported = new Set<ManaColor>(colors);
  const unsupported = (['red', 'black', 'green', 'yellow', 'white', 'blue'] as const).find(color => !supported.has(color))!;
  return colors.map(color => ({
    name: `enters tapped and produces only one ${color} when chosen`,
    covers: ['play', 'ability:entry-tap', 'ability:produce-chosen-color'],
    run(engine, source) {
      act(engine, 'play_land', { cardUuid: source.uuid, zoneRevision: source.state.zoneRevision ?? 0 });
      resolveByPassing(engine);
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.state.isTapped).toBe(true);
      const ability = { cardUuid: source.uuid, abilityId: 'produce-chosen-color', manaColor: color };
      expect(engine.executePlayerAction('player1', 'tapForMana', ability).success).toBe(false);
      engine.applyMutations([{ type: 'UNTAP_CARD', cardUuid: source.uuid }]);
      const before = { ...engine.roomState.players.player1.mana };
      expect(engine.executePlayerAction('player1', 'tapForMana', { ...ability, manaColor: unsupported }).success).toBe(false);
      act(engine, 'tapForMana', ability);
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] + 1 });
    },
  }));
}

export function vanillaCreature(power: number, toughness: number, payment?: ManaColor): CardCase {
  return {
    name: `casts for ${payment ? 'one ' + payment : 'zero'} and enters as a ${power}/${toughness}`,
    covers: ['play'],
    run(engine, source) {
      const before = { ...engine.roomState.players.player1.mana };
      act(engine, 'cast_spell', { cardUuid: source.uuid });
      expect(engine.roomState.players.player1.mana).toEqual(payment ? { ...before, [payment]: before[payment] - 1 } : before);
      resolveByPassing(engine);
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.blueprint).toMatchObject({ power, toughness });
    },
  };
}

export function manaCreature(color: ManaColor, cost = 1): CardCase {
  const abilityId = 'produce-' + color;
  return {
    name: `costs ${cost} ${color}, then taps for one ${color} after summoning sickness`,
    covers: ['play', 'ability:' + abilityId],
    run(engine, source) {
      const before = { ...engine.roomState.players.player1.mana };
      act(engine, 'cast_spell', { cardUuid: source.uuid });
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] - cost });
      resolveByPassing(engine);
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)).toMatchObject({
        blueprint: { power: 1, toughness: 1 }, state: { summoningSickness: true },
      });
      const ability = { cardUuid: source.uuid, abilityId, manaColor: color };
      expect(engine.executePlayerAction('player1', 'tapForMana', ability).success).toBe(false);
      engine.applyMutations([{ type: 'SET_SUMMONING_SICKNESS', cardUuid: source.uuid, value: false }]);
      act(engine, 'tapForMana', ability);
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] - cost + 1 });
    },
  };
}

export function anyColorMana(land: boolean): CardCase[] {
  return (['red', 'black', 'green', 'yellow', 'white', 'blue'] as const).map(color => ({
    name: `plays from hand and produces exactly one chosen ${color}`,
    covers: ['play', 'ability:produce-chosen-color'],
    run(engine, source) {
      if (land) {
        act(engine, 'play_land', { cardUuid: source.uuid, zoneRevision: source.state.zoneRevision ?? 0 });
        expect(engine.roomState.turnHistory?.landPlays.player1).toBe(1);
        expect(deckEligibility.copyLimits[source.blueprint.id]).toBe(1);
      } else {
        castWithPayment(engine, source, { black: 2 });
        resolveByPassing(engine);
        expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.blueprint).toMatchObject({ power: 2, toughness: 2 });
        engine.applyMutations([{ type: 'SET_SUMMONING_SICKNESS', cardUuid: source.uuid, value: false }]);
      }
      const before = { ...engine.roomState.players.player1.mana };
      act(engine, 'tapForMana', { cardUuid: source.uuid, abilityId: 'produce-chosen-color', manaColor: color });
      expect(engine.roomState.players.player1.mana).toEqual({ ...before, [color]: before[color] + 1 });
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)?.state.isTapped).toBe(true);
      expect(engine.roomState.stack).toHaveLength(0);
    },
  }));
}

export function tokenLifecycle(power: number, toughness: number, abilityIds: string[]): CardCase {
  return {
    name: `enters as a ${power}/${toughness} token and disappears after destruction`,
    covers: ['token lifecycle'],
    prepare(room) {
      const spell = creature('fixture-destroy-spell', 'player2');
      spell.state.zone = 'hand';
      spell.blueprint = parseCardDefinition({
        schemaVersion: 1, id: 'fixture-destroy-spell', cardTypes: ['Spell'], name: 'Fixture destroy spell',
        onCastEffects: [{ family: 'cards', operation: 'destroy',
          targeting: { type: 'permanent', controller: 'opponent', cardTypes: ['Creature'], required: true, minTargets: 1, maxTargets: 1 } }],
      });
      room.players.player2.hand.push(spell);
      room.priorityPlayerId = 'player2';
      room.activeTurnPlayerId = 'player2';
    },
    run(engine, source) {
      expect(engine.roomState.battlefield.find(card => card.uuid === source.uuid)).toMatchObject({
        isToken: true, blueprint: { power, toughness }, state: { zone: 'battlefield' },
      });
      expect(source.blueprint.abilities.map(ability => ability.id).sort()).toEqual([...abilityIds].sort());
      act(engine, 'cast_spell', { cardUuid: 'fixture-destroy-spell', targets: [{ targetType: 'permanent', cardUuid: source.uuid }] }, 'player2');
      resolveByPassing(engine);
      expect(engine.roomState.battlefield.some(card => card.uuid === source.uuid)).toBe(false);
      expect(engine.roomState.players.player1.graveyard.some(card => card.uuid === source.uuid)).toBe(false);
    },
  };
}
