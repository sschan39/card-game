/**
 * Behavioural coverage for the playtest board-edit dispatcher
 * (packages/engine/src/engine/playtest-edit.ts).
 *
 * Every edit is applied to a real GameRoom through the same function the
 * playtest HTTP route uses, with the real card catalog as the blueprint source.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  applyPlaytestEdit,
  canSetUpOnBattlefield,
  stageablePlaytestAbilities,
} from '@engine/playtest-edit';
import { getPlayableBlueprint } from '@library/card-factory';
import type { GameRoom } from '@shared/game.room.types';
import { createEmptyTestRoom } from '../helpers/test-room-factory';

const context = { uuid: randomUUID, resolveCard: getPlayableBlueprint };

function edit(room: GameRoom, value: any) {
  return applyPlaytestEdit(room, value, context).room;
}

function addCard(room: GameRoom, cardId: string, zone: string, seat: 0 | 1 = 0, quantity = 1) {
  return edit(room, { kind: 'add', cardId, seat, zone, quantity });
}

function lastHand(room: GameRoom, seat: 0 | 1 = 0) {
  const id = seat === 0 ? room.player1Id : room.player2Id!;
  return room.players[id].hand.at(-1)!;
}

function battlefieldCard(room: GameRoom, cardId: string) {
  return room.battlefield.find(card => card.blueprint.id === cardId)!;
}

describe('setup helpers', () => {
  it('admits permanents that need no attachment target and rejects spells', () => {
    expect(canSetUpOnBattlefield(getPlayableBlueprint('empire-servant'))).toBe(true);
    expect(canSetUpOnBattlefield(getPlayableBlueprint('land-red'))).toBe(true);
    expect(canSetUpOnBattlefield(getPlayableBlueprint('worlds-flameblade'))).toBe(true);
    expect(canSetUpOnBattlefield(getPlayableBlueprint('rise-of-power'))).toBe(false);
  });

  it('offers non-mana activations in their allowed zones', () => {
    let room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'hand');
    const mercenary = lastHand(room);
    expect(stageablePlaytestAbilities(room, mercenary).map(ability => ability.id)).toEqual(['discard-destroy']);

    room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    expect(stageablePlaytestAbilities(room, lastHand(room))).toEqual([]);

    room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'graveyard');
    const graveyard = room.players[room.player1Id].graveyard.at(-1)!;
    expect(stageablePlaytestAbilities(room, graveyard)).toEqual([]);

    room = addCard(createEmptyTestRoom(), 'worlds-flameblade', 'battlefield');
    expect(stageablePlaytestAbilities(room, room.battlefield[0]).map(ability => ability.id)).toEqual(['attach']);
  });
});

describe('edit window guards', () => {
  it('rejects edits outside a playing room or with pending state', () => {
    expect(() => edit({ ...createEmptyTestRoom(), status: 'finished' as any }, {
      kind: 'player', seat: 0, life: 10, mana: {},
    })).toThrow(/Finish the current stack/);

    expect(() => edit({ ...createEmptyTestRoom(), pendingChoice: {} as any }, {
      kind: 'player', seat: 0, life: 10, mana: {},
    })).toThrow(/Finish the current stack/);

    expect(() => edit({ ...createEmptyTestRoom(), triggerQueue: [] as any }, {
      kind: 'player', seat: 0, life: 10, mana: {},
    })).toThrow(/Finish the current stack/);

    expect(() => edit({ ...createEmptyTestRoom(), stack: [{}] as any }, {
      kind: 'turn', seat: 0, priority: 0, turnNumber: 1, phase: 'stateMainPhase',
    })).toThrow(/Finish the current stack/);
  });

  it('allows a stack edit in an open priority window but rejects a closed one', () => {
    const room = createEmptyTestRoom();
    expect(() => edit({ ...room, priorityPlayerId: null }, {
      kind: 'stageSpell', cardId: 'rise-of-power', seat: 0,
    })).toThrow(/open priority window/);
  });
});

describe('player and turn edits', () => {
  it('updates life, mana and land plays', () => {
    const room = edit(createEmptyTestRoom(), {
      kind: 'player', seat: 0, life: 7, landPlaysUsed: 2,
      mana: { red: 1, blue: 2, white: 0, black: 0, green: 0, yellow: 0 },
    });

    const player = room.players[room.player1Id];
    expect(player.life).toBe(7);
    expect(player.mana).toEqual({ red: 1, blue: 2, white: 0, black: 0, green: 0, yellow: 0 });
    expect(room.turnHistory?.landPlays[room.player1Id]).toBe(2);
  });

  it('leaves turn history untouched when land plays are not supplied', () => {
    const room = edit(createEmptyTestRoom(), {
      kind: 'player', seat: 1, life: 12, mana: {},
    });
    expect(room.turnHistory).toBeUndefined();
  });

  it('stages the turn, priority and a fresh history for a new turn', () => {
    const room = edit(createEmptyTestRoom(), {
      kind: 'turn', seat: 1, priority: 1, turnNumber: 3, phase: 'declareAttackersStep',
    });

    expect(room.activeTurnPlayerId).toBe(room.player2Id);
    expect(room.priorityPlayerId).toBeNull();
    expect(room.turnNumber).toBe(3);
    expect(room.turnHistory?.turnNumber).toBe(3);
  });

  it('keeps the same history object when the same turn is restaged', () => {
    const first = edit(createEmptyTestRoom(), {
      kind: 'turn', seat: 0, priority: 0, turnNumber: 2, phase: 'stateMainPhase',
    });
    const second = edit(first, {
      kind: 'turn', seat: 0, priority: 0, turnNumber: 2, phase: 'stateMainPhase',
    });
    expect(second.turnHistory).toBe(first.turnHistory);
  });
});

describe('add and token edits', () => {
  it('adds permanents to the battlefield and cards to hand', () => {
    const room = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield', 0, 2);
    expect(room.battlefield).toHaveLength(2);
    expect(room.battlefield.every(card => card.state.zone === 'battlefield')).toBe(true);

    const withHand = addCard(room, 'fireball', 'hand');
    expect(withHand.players[withHand.player1Id].hand).toHaveLength(1);
  });

  it('orders library top and bottom insertions', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'libraryTop');
    room = addCard(room, 'musketeer-infantry', 'libraryBottom');
    const deck = room.players[room.player1Id].deck;
    expect(deck.map(card => card.blueprint.id)).toEqual(['musketeer-infantry', 'empire-servant']);
  });

  it('rejects cards that cannot be set up and destinations that are full', () => {
    expect(() => addCard(createEmptyTestRoom(), 'rise-of-power', 'battlefield'))
      .toThrow(/needs to be cast or attached/);

    const full = createEmptyTestRoom();
    full.players[full.player1Id].hand = Array.from({ length: 500 }, () => ({}) as any);
    expect(() => addCard(full, 'empire-servant', 'hand')).toThrow(/destination is full/i);
  });

  it('adds tokens and rejects unknown token ids', () => {
    const room = edit(createEmptyTestRoom(), { kind: 'token', cardId: 'token-angel-1-1', seat: 0, quantity: 2 });
    expect(room.battlefield).toHaveLength(2);
    expect(room.battlefield.every(card => card.isToken && card.blueprint.id === 'token-angel-1-1')).toBe(true);

    expect(() => edit(createEmptyTestRoom(), { kind: 'token', cardId: 'not-a-token', seat: 0, quantity: 1 }))
      .toThrow(/Unknown token/);
  });

  it('adds hosted cards only with a current battlefield host', () => {
    const withHost = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const host = battlefieldCard(withHost, 'empire-servant');
    const hosted = edit(withHost, {
      kind: 'add', cardId: 'fireball', seat: 0, zone: 'hosted', quantity: 1,
      host: { cardUuid: host.uuid, zoneRevision: host.state.zoneRevision ?? 0, visibility: 'public' },
    });
    const hostedCards = hosted.players[hosted.player1Id].hosted ?? [];
    const card = hostedCards.find(value => value.blueprint.id === 'fireball');
    expect(card?.state.hostedBy?.host.cardUuid).toBe(host.uuid);
    expect(hosted.battlefield).toHaveLength(1);

    expect(() => edit(withHost, { kind: 'add', cardId: 'fireball', seat: 0, zone: 'hosted', quantity: 1 }))
      .toThrow(/current battlefield card as host/);
  });
});

describe('stack edits', () => {
  it('stages a spell that needs no choices', () => {
    const room = edit(createEmptyTestRoom(), { kind: 'stageSpell', cardId: 'rise-of-power', seat: 0 });
    expect(room.stack).toHaveLength(1);
    expect(room.stack[0]).toMatchObject({ type: 'spell', controllerId: room.player1Id });
    expect(room.priorityPlayerId).toBe(room.player1Id);
    expect(room.lastPassedPlayerId).toBeNull();
  });

  it('rejects lands, spells that need targets and cards that cannot be staged', () => {
    expect(() => edit(createEmptyTestRoom(), { kind: 'stageSpell', cardId: 'land-red', seat: 0 }))
      .toThrow(/Lands go directly/);
    expect(() => edit(createEmptyTestRoom(), { kind: 'stageSpell', cardId: 'broken-fireball', seat: 0 }))
      .toThrow(/needs choices|Target is not legal/);
  });

  it('stages a non-mana hand ability with its required target', () => {
    let room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'hand');
    room = edit(room, { kind: 'token', cardId: 'token-angel-1-1', seat: 1, quantity: 1 });
    const mercenary = lastHand(room);
    const target = room.battlefield[0];
    const announcement = {
      targets: [{ targetType: 'permanent' as const, cardUuid: target.uuid, zoneRevision: target.state.zoneRevision ?? 0 }],
    };

    const staged = edit(room, {
      kind: 'stageAbility', cardUuid: mercenary.uuid,
      zoneRevision: mercenary.state.zoneRevision ?? 0, abilityId: 'discard-destroy', announcement,
    });

    expect(staged.stack).toHaveLength(1);
    expect(staged.stack[0]).toMatchObject({ type: 'activated', controllerId: staged.player1Id });
    expect(staged.stack[0].ability?.id).toBe('discard-destroy');
  });

  it('rejects mana abilities and unknown abilities', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    let card = lastHand(room);
    expect(() => edit(room, {
      kind: 'stageAbility', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, abilityId: 'produce-red',
    })).toThrow(/non-mana activated ability/);

    room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'hand');
    card = lastHand(room);
    expect(() => edit(room, {
      kind: 'stageAbility', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, abilityId: 'missing',
    })).toThrow(/non-mana activated ability/);
  });
});

describe('permanent, attachment and modifier edits', () => {
  it('updates a permanent and manages counters', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const card = battlefieldCard(room, 'empire-servant');
    room = edit(room, {
      kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      tapped: true, summoningSickness: false, damage: 3, counter: { name: 'charge', amount: 2 },
    });
    const updated = battlefieldCard(room, 'empire-servant');
    expect(updated.state).toMatchObject({ isTapped: true, damageTaken: 3, counters: { charge: 2 } });

    const cleared = edit(room, {
      kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      tapped: false, summoningSickness: false, damage: 0, counter: { name: 'charge', amount: 0 },
    });
    expect(battlefieldCard(cleared, 'empire-servant').state.counters).not.toHaveProperty('charge');

    expect(() => edit(room, {
      kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      tapped: false, summoningSickness: false, damage: 0, counter: { name: '__proto__', amount: 1 },
    })).toThrow(/Invalid counter name/);
  });

  it('attaches and detaches Equipment', () => {
    let room = addCard(createEmptyTestRoom(), 'worlds-flameblade', 'battlefield');
    room = addCard(room, 'empire-servant', 'battlefield');
    const equipment = battlefieldCard(room, 'worlds-flameblade');
    const creature = battlefieldCard(room, 'empire-servant');

    const attached = edit(room, {
      kind: 'attach', cardUuid: equipment.uuid, zoneRevision: equipment.state.zoneRevision ?? 0,
      hostUuid: creature.uuid, hostRevision: creature.state.zoneRevision ?? 0,
    });
    expect(battlefieldCard(attached, 'worlds-flameblade').state.attachedTo).toBe(creature.uuid);

    const detached = edit(attached, {
      kind: 'attach', cardUuid: equipment.uuid, zoneRevision: equipment.state.zoneRevision ?? 0,
      hostUuid: null, hostRevision: 0,
    });
    expect(battlefieldCard(detached, 'worlds-flameblade').state.attachedTo).toBeNull();

    expect(() => edit(room, {
      kind: 'attach', cardUuid: creature.uuid, zoneRevision: creature.state.zoneRevision ?? 0,
      hostUuid: null, hostRevision: 0,
    })).toThrow(/Select an Equipment/);
  });

  it('adds a temporary power and toughness modifier', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const card = battlefieldCard(room, 'empire-servant');
    room = edit(room, {
      kind: 'modifier', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      power: 2, toughness: 1, duration: 'END_OF_TURN',
    });
    expect(room.continuousEffectPool).toHaveLength(1);
    expect(room.continuousEffectPool[0].effect).toMatchObject({ type: 'STAT_DELTA', power: 2, toughness: 1 });

    expect(() => edit(room, {
      kind: 'modifier', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      power: 0, toughness: 0, duration: 'END_OF_TURN',
    })).toThrow(/power or toughness/);
  });
});

describe('remove and move edits', () => {
  it('removes a card from the room', () => {
    const room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const card = lastHand(room);
    const removed = edit(room, {
      kind: 'remove', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
    });

    expect(removed.players[removed.player1Id].hand).toHaveLength(0);
    expect(removed.players[removed.player1Id].exile?.some(value => value.uuid === card.uuid)).not.toBe(true);
    expect(removed.battlefield).toHaveLength(0);
  });

  it('refuses to remove an attached permanent or an unknown card', () => {
    let room = addCard(createEmptyTestRoom(), 'worlds-flameblade', 'battlefield');
    room = addCard(room, 'empire-servant', 'battlefield');
    const equipment = battlefieldCard(room, 'worlds-flameblade');
    const creature = battlefieldCard(room, 'empire-servant');
    const attached = edit(room, {
      kind: 'attach', cardUuid: equipment.uuid, zoneRevision: equipment.state.zoneRevision ?? 0,
      hostUuid: creature.uuid, hostRevision: creature.state.zoneRevision ?? 0,
    });

    expect(() => edit(attached, {
      kind: 'remove', cardUuid: creature.uuid, zoneRevision: creature.state.zoneRevision ?? 0,
    })).toThrow(/Detach Equipment/);
    expect(() => edit(room, {
      kind: 'remove', cardUuid: randomUUID(), zoneRevision: 0,
    })).toThrow(/That card has changed/);
  });

  it('moves cards between zones, hands and seats', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const card = lastHand(room);
    const revision = card.state.zoneRevision ?? 0;

    const graveyard = edit(room, { kind: 'move', cardUuid: card.uuid, zoneRevision: revision, seat: 0, zone: 'graveyard' });
    expect(graveyard.players[graveyard.player1Id].graveyard).toHaveLength(1);

    const handoff = edit(room, { kind: 'move', cardUuid: card.uuid, zoneRevision: revision, seat: 1, zone: 'hand' });
    expect(handoff.players[handoff.player2Id!].hand).toHaveLength(1);
    expect(lastHand(handoff, 1).state.handHolderId).toBe(handoff.player2Id);

    const controlled = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const permanent = battlefieldCard(controlled, 'empire-servant');
    const changed = edit(controlled, {
      kind: 'move', cardUuid: permanent.uuid, zoneRevision: permanent.state.zoneRevision ?? 0, seat: 1, zone: 'battlefield',
    });
    expect(battlefieldCard(changed, 'empire-servant').state.controllerId).toBe(changed.player2Id);
  });

  it('rejects moves that need normal play', () => {
    let room = addCard(createEmptyTestRoom(), 'rise-of-power', 'hand');
    const spell = lastHand(room);
    expect(() => edit(room, {
      kind: 'move', cardUuid: spell.uuid, zoneRevision: spell.state.zoneRevision ?? 0, seat: 0, zone: 'battlefield',
    })).toThrow(/needs to be cast or attached/);

    room = edit(createEmptyTestRoom(), { kind: 'token', cardId: 'token-angel-1-1', seat: 0, quantity: 1 });
    const token = room.battlefield[0];
    expect(() => edit(room, {
      kind: 'move', cardUuid: token.uuid, zoneRevision: token.state.zoneRevision ?? 0, seat: 0, zone: 'hand',
    })).toThrow(/Resolve tokens and attachments/);
  });
});


describe('remaining playtest-edit branches', () => {
  it('rejects an ability without the announcement its targets require', () => {
    const room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'hand');
    const card = lastHand(room);
    expect(() => edit(room, {
      kind: 'stageAbility', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, abilityId: 'discard-destroy',
    })).toThrow(/needs an announcement|Target is not legal/);
  });

  it('rejects an announced target that is no longer legal', () => {
    const room = addCard(createEmptyTestRoom(), 'flame-mercenary', 'hand');
    const card = lastHand(room);
    expect(() => edit(room, {
      kind: 'stageAbility', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, abilityId: 'discard-destroy',
      announcement: { targets: [{ targetType: 'permanent', cardUuid: randomUUID(), zoneRevision: 0 }] },
    })).toThrow(/Target is not legal/);
  });

  it('stages an attach ability from the battlefield', () => {
    let room = addCard(createEmptyTestRoom(), 'worlds-flameblade', 'battlefield');
    room = addCard(room, 'empire-servant', 'battlefield');
    const equipment = battlefieldCard(room, 'worlds-flameblade');
    const creature = battlefieldCard(room, 'empire-servant');
    const staged = edit(room, {
      kind: 'stageAbility', cardUuid: equipment.uuid, zoneRevision: equipment.state.zoneRevision ?? 0, abilityId: 'attach',
      announcement: { targets: [{ targetType: 'permanent', cardUuid: creature.uuid, zoneRevision: creature.state.zoneRevision ?? 0 }] },
    });
    expect(staged.stack).toHaveLength(1);
  });

  it('rejects an attachment that cannot be made', () => {
    let room = addCard(createEmptyTestRoom(), 'worlds-flameblade', 'battlefield');
    room = addCard(room, 'empire-servant', 'battlefield');
    const equipment = battlefieldCard(room, 'worlds-flameblade');
    expect(() => edit(room, {
      kind: 'attach', cardUuid: equipment.uuid, zoneRevision: equipment.state.zoneRevision ?? 0,
      hostUuid: randomUUID(), hostRevision: 0,
    })).toThrow(/cannot attach/);
  });

  it('updates a permanent without a counter and rejects a card outside the battlefield', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const card = battlefieldCard(room, 'empire-servant');
    room = edit(room, {
      kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0,
      tapped: false, summoningSickness: false, damage: 0,
    });
    expect(battlefieldCard(room, 'empire-servant').state.counters).toEqual({});

    const handRoom = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const handCard = lastHand(handRoom);
    expect(() => edit(handRoom, {
      kind: 'permanent', cardUuid: handCard.uuid, zoneRevision: handCard.state.zoneRevision ?? 0,
      tapped: false, summoningSickness: false, damage: 0,
    })).toThrow(/Select a battlefield card/);
  });

  it('rejects a modifier on a non-creature and a hand card', () => {
    const landRoom = addCard(createEmptyTestRoom(), 'land-red', 'battlefield');
    const land = battlefieldCard(landRoom, 'land-red');
    expect(() => edit(landRoom, {
      kind: 'modifier', cardUuid: land.uuid, zoneRevision: land.state.zoneRevision ?? 0,
      power: 1, toughness: 1, duration: 'END_OF_TURN',
    })).toThrow(/Select a creature/);

    const handRoom = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const handCard = lastHand(handRoom);
    expect(() => edit(handRoom, {
      kind: 'modifier', cardUuid: handCard.uuid, zoneRevision: handCard.state.zoneRevision ?? 0,
      power: 1, toughness: 1, duration: 'END_OF_TURN',
    })).toThrow(/Select a creature/);
  });

  it('removes a card that is already exiled', () => {
    const room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const card = lastHand(room);
    const exiled = edit(room, {
      kind: 'move', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, seat: 0, zone: 'exile',
    });
    const exiledCard = exiled.players[exiled.player1Id].exile![0];
    const removed = edit(exiled, {
      kind: 'remove', cardUuid: exiledCard.uuid, zoneRevision: exiledCard.state.zoneRevision ?? 0,
    });
    expect(removed.players[removed.player1Id].exile ?? []).toHaveLength(0);
  });

  it('rejects a move that changes owner outside hand and battlefield', () => {
    const room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const card = lastHand(room);
    expect(() => edit(room, {
      kind: 'move', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, seat: 1, zone: 'graveyard',
    })).toThrow(/Choose the card owner/);
  });

  it('reorders a card between library top and bottom', () => {
    const withTop = addCard(createEmptyTestRoom(), 'empire-servant', 'libraryTop');
    const card = withTop.players[withTop.player1Id].deck.at(-1)!;
    const reordered = edit(withTop, {
      kind: 'move', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, seat: 0, zone: 'libraryBottom',
    });
    expect(reordered.players[reordered.player1Id].deck[0].uuid).toBe(card.uuid);
  });

  it('rejects a hand destination that is full and a full graveyard', () => {
    const room = addCard(createEmptyTestRoom(), 'empire-servant', 'hand');
    const card = lastHand(room);
    const fullHand = createEmptyTestRoom();
    fullHand.players[fullHand.player1Id].hand = [card];
    fullHand.players[fullHand.player2Id!].hand = Array.from({ length: 500 }, () => ({}) as any);
    expect(() => edit(fullHand, {
      kind: 'move', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, seat: 1, zone: 'hand',
    })).toThrow(/destination is full/);

    const fullGraveyard = createEmptyTestRoom();
    fullGraveyard.players[fullGraveyard.player1Id].hand = [card];
    fullGraveyard.players[fullGraveyard.player1Id].graveyard = Array.from({ length: 500 }, () => ({}) as any);
    expect(() => edit(fullGraveyard, {
      kind: 'move', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0, seat: 0, zone: 'graveyard',
    })).toThrow(/destination is full/);
  });

  it('moves a hosted card back to hand', () => {
    let room = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield');
    const host = battlefieldCard(room, 'empire-servant');
    room = edit(room, {
      kind: 'add', cardId: 'fireball', seat: 0, zone: 'hosted', quantity: 1,
      host: { cardUuid: host.uuid, zoneRevision: host.state.zoneRevision ?? 0, visibility: 'public' },
    });
    const hostedCard = room.players[room.player1Id].hosted![0];
    const moved = edit(room, {
      kind: 'move', cardUuid: hostedCard.uuid, zoneRevision: hostedCard.state.zoneRevision ?? 0, seat: 0, zone: 'hand',
    });
    expect(moved.players[moved.player1Id].hand.some(value => value.uuid === hostedCard.uuid)).toBe(true);
  });
});

describe('extra edit guards', () => {
  it('rejects a token when the battlefield is full', () => {
    const full = addCard(createEmptyTestRoom(), 'empire-servant', 'battlefield', 0, 100);
    expect(() => edit(full, { kind: 'token', cardId: 'token-angel-1-1', seat: 0, quantity: 1 }))
      .toThrow(/battlefield is full/);
  });

  it('rejects a spell whose choice has not been answered', () => {
    expect(() => edit(createEmptyTestRoom(), { kind: 'stageSpell', cardId: 'choice-practice', seat: 0 }))
      .toThrow(/needs choices|Target is not legal/);
  });

  it('rejects a spell with an invalid cost route announcement', () => {
    expect(() => edit(createEmptyTestRoom(), {
      kind: 'stageSpell', cardId: 'rise-of-power', seat: 0,
      announcement: { costRoute: { kind: 'alternative', id: 'missing-route' } },
    })).toThrow();
  });
});


