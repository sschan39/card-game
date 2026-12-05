import { describe, expect, it } from 'vitest';
import { createTestRoom, fillTestLibraries } from '../helpers/test-room-factory';
import { instantiateCard } from '@library/card-factory';
import { buildPlayerView } from '@server/projection/view-builder';
import { projectViewDelta } from '@server/projection/delta-projector';
import { decodeChoiceAnswer } from '@server/projection/choice-view';
import { PROTOCOL_VERSION } from '@card-game/protocol/version';
import { gameReducer } from '@engine/game-reducer';
import { GameEngine } from '@engine/game-engine';
import { decodeAbilityId } from '@server/projection/wire-identifiers';
import { creature } from '../helpers/combat-fixture';
import { resolutionChoice } from '@engine/resolution-choices';
import { buildStackEffects } from '@engine/effect-resolver';
import type { StackObject } from '@shared/effect.types';

describe('player projection boundary', () => {
  it('projects the effective color of a visible land with no mana cost', () => {
    const room = createTestRoom();
    const land = instantiateCard('land-red');
    land.state = { ...land.state, zone: 'battlefield', ownerId: 'player1', controllerId: 'player1' };
    room.battlefield = [land];
    expect(buildPlayerView(room, 'player2').battlefield[0]).toMatchObject({ manaCost: '', colors: ['red'] });
    const changed = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: {
      source: 'global', requiredZone: null, duration: 'PERMANENT', layer: 5,
      scope: { cardUuid: land.uuid }, effect: { type: 'COLOR', set: ['blue'] },
    } });
    expect(buildPlayerView(changed, 'player2').battlefield[0]).toMatchObject({ manaCost: '', colors: ['blue'] });
  });

  it('preserves an individual card number through departure, recovery and re-entry', () => {
    const initial = createTestRoom();
    initial.battlefieldSequence = 0;
    const first = creature('first-copy', 'player1');
    const second = creature('second-copy', 'player1');
    initial.players.player1.hand = [first, second].map(card => ({
      ...card, blueprint: { ...card.blueprint, name: 'Replica' }, state: { ...card.state, zone: 'hand' },
    }));
    const enter = (room: typeof initial, uuid: string, from: 'hand' | 'graveyard') => gameReducer(room, {
      type: 'MOVE_CARD', playerId: 'player1', cardUuid: uuid, from, to: 'battlefield',
    });
    const both = enter(enter(initial, first.uuid, 'hand'), second.uuid, 'hand');
    expect(buildPlayerView(both, 'player2').battlefield.map(card => card.label)).toEqual(['Replica #1', 'Replica #2']);
    const after = gameReducer(both, {
      type: 'MOVE_CARD', playerId: 'player1', cardUuid: first.uuid, from: 'battlefield', to: 'graveyard',
    });
    const restored = JSON.parse(JSON.stringify(after)) as typeof initial;
    expect(buildPlayerView(restored, 'player2').battlefield.map(card => card.label)).toEqual(['Replica #2']);
    expect(buildPlayerView(restored, 'player2').players.player1.graveyard[0].label).toBe('Replica #1');
    const returned = enter(restored, first.uuid, 'graveyard');
    expect(returned.battlefieldSequence).toBe(2);
    expect(buildPlayerView(returned, 'player2').battlefield.map(card => card.label)).toEqual(['Replica #2', 'Replica #1']);
  });

  it('shows the actual decision on a visible trigger without exposing a private copy to the opponent', () => {
    const room = createTestRoom();
    const source = creature('private-decision', 'player1');
    source.state.zone = 'hand';
    room.players.player1.hand.push(source);
    room.stack = [{
      uuid: 'decision', type: 'triggered', controllerId: 'player1', source, countered: false,
      effects: [{ action: 'DRAW', params: { amount: 0 }, targets: [], tags: [],
        choice: { kind: 'optional', prompt: 'Reveal the top three cards?' } }],
    }];
    const owner = buildPlayerView(room, 'player1').stack[0];
    expect(owner.presentation?.effects).toEqual(['Reveal the top three cards?']);
    expect(owner.description).toContain('draw 0');
    const publicView = buildPlayerView(room, 'player2').stack[0];
    expect(publicView.source).toBeNull();
    expect(publicView.presentation).toBeUndefined();
    expect(publicView.description).toMatch(/^Hidden source/);
  });
  it('shows both graveyard faces to either seat without revealing the libraries', () => {
    const room = createTestRoom();
    const ids = ['player1', 'player2'] as const;
    for (const id of ids) {
      const card = creature(`discarded-${id}`, id);
      card.state.zone = 'graveyard';
      room.players[id].graveyard.push(card);
      const hidden = creature(`hidden-${id}`, id);
      hidden.state.zone = 'library';
      room.players[id].deck.push(hidden);
    }
    for (const viewer of ids) {
      const view = buildPlayerView(room, viewer);
      for (const id of ids) {
        const discarded = room.players[id].graveyard[0];
        expect(view.players[id].graveyard).toEqual([expect.objectContaining({ uuid: discarded.uuid, name: discarded.blueprint.name })]);
        expect(view.players[id].deckCount).toBe(1);
        expect(JSON.stringify(view)).not.toContain(`hidden-${id}`);
      }
    }
  });

  it('projects stack arrows only to currently visible endpoints', () => {
    const room = createTestRoom();
    const source = creature('source', 'player1'), target = creature('target', 'player2');
    room.battlefield = [source, target];
    const privateCard = instantiateCard('choice-practice');
    privateCard.state = { ...privateCard.state, zone: 'hand', ownerId: 'player2', controllerId: 'player2' };
    room.players.player2.hand = [privateCard];
    room.stack = [{ uuid: 'skill', type: 'triggered', source, controllerId: 'player1', effects: [], countered: false,
      targetGroups: [{ id: 'targets', targeting: { type: 'card', required: true }, targets: [
        { targetType: 'card', cardUuid: privateCard.uuid },
        { targetType: 'permanent', cardUuid: target.uuid, zoneRevision: 0 },
        { targetType: 'permanent', cardUuid: source.uuid, zoneRevision: 99 },
      ] }] }];
    expect(buildPlayerView(room, 'player1').stack[0].targets).toEqual([
      { targetType: 'permanent', cardUuid: target.uuid, zoneRevision: 0 },
    ]);
    expect(buildPlayerView(room, 'player2').stack[0].targets).toHaveLength(2);
  });
  it('keeps filtered private-zone search choices visible only to the authorized chooser', () => {
    const room = createTestRoom(); room.players.player1.hand = [];
    const hidden = instantiateCard('phantom-land-soldier'); hidden.state = { ...hidden.state, ownerId: 'player1', controllerId: 'player1', zone: 'library' };
    room.players.player1.deck = [hidden];
    const source = creature('search-source', 'player1'); room.battlefield = [source];
    const effects = buildStackEffects([{ action: 'MOVE_ZONE', params: { origin: 'library', destination: 'hand' }, targeting: { type: 'self', required: false },
      choice: { kind: 'search', zone: 'library', cardTypes: ['Creature'], colors: ['black'], min: 1, max: 1 } }], 'player1', source);
    const stack: StackObject = { uuid: 'search-effect', type: 'triggered', controllerId: 'player1', source, effects, countered: false };
    room.pendingChoice = { ...resolutionChoice(room, stack, effects[0], 0, []), id: 'private-query' };
    const own = buildPlayerView(room, 'player1'), opponent = buildPlayerView(room, 'player2');
    expect(own.pendingChoice?.kind).toBe('search');
    expect(JSON.stringify(own.pendingChoice)).toContain(hidden.blueprint.name);
    expect(opponent.pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
    expect(JSON.stringify(opponent)).not.toContain(hidden.uuid);
    expect(JSON.stringify(opponent)).not.toContain(hidden.blueprint.name);
    expect(JSON.stringify(own.pendingChoice)).not.toContain(hidden.uuid);
    if (!own.pendingChoice || own.pendingChoice.kind === 'waiting' || own.pendingChoice.kind === 'number') throw new Error('Expected private card choices');
    expect(own.pendingChoice.options[0].card).toMatchObject({
      definitionId: hidden.blueprint.id, name: hidden.blueprint.name, cardTypes: ['Creature'],
    });
    const answer = { choiceId: own.pendingChoice.id, choices: [own.pendingChoice.options[0].id] };
    expect(decodeChoiceAnswer(room, 'player1', answer)).toMatchObject({ choices: [hidden.uuid] });
    expect(decodeChoiceAnswer(room, 'player2', answer)).toEqual(answer);
  });
  it('keeps server-generated ability provenance opaque and decodes advertised actions', () => {
    let room = createTestRoom(); fillTestLibraries(room);
    const hidden = room.players.player2.deck[0], host = creature('host', 'player1'); room.battlefield = [host];
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { id: 'effect:' + hidden.uuid, source: 'global', requiredZone: null, duration: 'PERMANENT', layer: 6,
      scope: { cardUuid: host.uuid }, effect: { type: 'ABILITY', add: [{ id: 'granted', type: 'activated', cost: {}, castSpeed: 'instant',
        effect: { action: 'DRAW', params: { amount: 1 }, targeting: { type: 'player', required: true } } }] } } });
    const view = buildPlayerView(room, 'player1'), option = view.battlefield[0].actions.find(option => option.actionId === 'activate_ability')!;
    expect(option.data?.abilityId).toMatch(/^ability:/);
    expect(JSON.stringify(view)).not.toContain(hidden.uuid);
    const decoded = decodeAbilityId(room, 'player1', { cardUuid: host.uuid, ...option.data });
    expect(decoded.abilityId).toContain(hidden.uuid);
    expect(view.battlefield[0].targetGroups['activate_ability:' + option.data?.abilityId]).toHaveLength(1);
  });

  it('exposes only owned hands, public counts and display fields, never raw blueprints or decks', () => {
    const room = createTestRoom(); fillTestLibraries(room);
    const hidden = instantiateCard('choice-practice'); hidden.state.ownerId = 'player2'; hidden.state.controllerId = 'player2'; hidden.state.zone = 'hand';
    room.players.player2.hand = [hidden];
    const view = buildPlayerView(room, 'player1');
    const wire = JSON.stringify(view);
    expect(view.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(view.players.player1.hand[0].uuid).toBe(room.players.player1.hand[0].uuid);
    expect(view.players.player1.hand[0].name).toBe(room.players.player1.hand[0].blueprint.name);
    expect(view.players.player2.hand).toEqual([]);
    expect(view.players.player2.handCount).toBe(1);
    expect(view.players.player1.deckCount).toBe(8);
    for (const card of [...room.players.player1.deck, ...room.players.player2.deck, hidden]) expect(wire).not.toContain(card.uuid);
    for (const key of ['blueprint', 'continuousEffectPool', 'replacementEffects', 'developmentDeck', 'pendingTriggers']) expect(wire).not.toContain('"' + key + '"');
    expect(view.players.player1).not.toHaveProperty('deck');
    expect(() => buildPlayerView(room, 'outsider')).toThrow();
  });

  it('does not retain object references to authoritative state', () => {
    const room = createTestRoom(); const original = room.players.player1.hand[0].state.isTapped;
    const view = buildPlayerView(room, 'player1'); view.players.player1.hand[0].state.isTapped = !original;
    expect(room.players.player1.hand[0].state.isTapped).toBe(original);
  });

  it('does not copy future nested fields, private attachment references or internal event payloads', () => {
    const room = createTestRoom(); fillTestLibraries(room);
    const secret = room.players.player2.deck[0].uuid, card = room.players.player1.hand[0];
    Object.assign(room, { futureSecret: secret }); Object.assign(card, { futureSecret: secret });
    Object.assign(card.state, { futureSecret: secret, attachedTo: secret, protectorId: secret });
    room.stack = [{ type: 'spell', uuid: 'public-spell', controllerId: 'player1', source: card, effects: [], countered: false }];
    Object.assign(room.stack[0], { triggeringEvent: { payload: { card: room.players.player2.deck[0] } }, futureSecret: secret });
    expect(JSON.stringify(buildPlayerView(room, 'player1'))).not.toContain(secret);
  });

  it('projects effective displays and server-checked target candidates without private zone references', () => {
    let room = createTestRoom(); fillTestLibraries(room);
    const source = room.players.player1.hand[0], own = creature('own', 'player1'), warded = creature('warded', 'player2', 2, 4, ['Hexproof']);
    source.blueprint = { ...source.blueprint, cardTypes: ['Instant'], onCastEffects: [{ action: 'DESTROY', params: {}, targeting: { type: 'permanent', required: true, cardTypes: ['Creature'] } }] };
    room.battlefield = [own, warded];
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { source: 'global', requiredZone: null, duration: 'PERMANENT', layer: 7,
      scope: { cardUuid: own.uuid }, effect: { type: 'STAT_DELTA', power: 3 } } });
    const view = buildPlayerView(room, 'player1'), groups = view.players.player1.hand[0].targetGroups.cast_spell;
    expect(view.battlefield.find(card => card.uuid === own.uuid)).toMatchObject({
      power: 5, basePower: own.blueprint.power, baseToughness: own.blueprint.toughness,
    });
    expect(groups[0].legalTargets.some(target => target.cardUuid === own.uuid)).toBe(true);
    expect(groups[0].legalTargets.some(target => target.cardUuid === warded.uuid)).toBe(false);
    expect(groups[0].legalTargets.every(target => target.zoneRevision === 0)).toBe(true);
    for (const player of Object.values(room.players)) for (const card of player.deck) expect(JSON.stringify(groups)).not.toContain(card.uuid);
  });

  it('uses the pending choice panel for a target in the graveyard', () => {
    const room = createTestRoom();
    const source = room.players.player1.hand[0];
    const target = creature('graveyard-target', 'player1');
    target.state.zone = 'graveyard';
    room.players.player1.graveyard = [target];
    source.blueprint = { ...source.blueprint, cardTypes: ['Spell'], onCastEffects: [{
      action: 'MOVE_ZONE', params: { origin: 'graveyard', destination: 'hand' },
      targeting: { type: 'card', zones: ['graveyard'], controller: 'self', required: true },
    }] };
    const card = buildPlayerView(room, 'player1').players.player1.hand[0];
    expect(card.actions).toContainEqual(expect.objectContaining({ actionId: 'cast_spell', disabled: false, nextInput: 'targets' }));
    expect(card.targetGroups.cast_spell).toBeUndefined();
    const engine = new GameEngine(room);
    engine.initRoom();
    try {
      expect(engine.executePlayerAction('player1', 'cast_spell', { cardUuid: source.uuid }).success).toBe(true);
      const choice = buildPlayerView(engine.roomState, 'player1').pendingChoice;
      if (choice?.kind !== 'targets') throw new Error('Expected the live target choice');
      expect(choice.options).toEqual([expect.objectContaining({ label: target.blueprint.name })]);
      expect(buildPlayerView(engine.roomState, 'player2').pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
    } finally { engine.dispose(); }
  });

  it('projects active modifiers from the engine and clears them in both snapshots and deltas', () => {
    let room = createTestRoom();
    const target = creature('buffed', 'player1'), source = creature('public-banner', 'player1');
    room.battlefield = [target, source];
    const hidden = creature('private-effect-source', 'player2');
    hidden.state.zone = 'library';
    room.players.player2.deck = [hidden];
    const scope = { cardUuid: target.uuid, zoneRevision: 0 };
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { source: source.uuid, requiredZone: null,
      duration: 'END_OF_TURN', layer: 7, scope, effect: { type: 'STAT_DELTA', power: 2, toughness: -1, unique: 'battle-buff' } } });
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { source: source.uuid, requiredZone: null,
      duration: 'END_OF_TURN', layer: 7, scope, effect: { type: 'STAT_DELTA', power: 9, unique: 'battle-buff' } } });
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { source: hidden.uuid, requiredZone: null,
      duration: 'END_OF_TURN', layer: 8, scope, effect: { type: 'PERMISSION', rules: [{ action: 'block', mode: 'prohibit' }] } } });
    room = gameReducer(room, { type: 'ADD_CONTINUOUS_EFFECT', entry: { source: source.uuid, requiredZone: null,
      duration: 'END_OF_TURN', layer: 6, scope, effect: { type: 'ABILITY', addKeywords: ['Flying'] } } });
    const view = buildPlayerView(room, 'player1');
    expect(view.battlefield[0]).toMatchObject({ power: 4, toughness: 3, canBlock: false });
    expect(view.battlefield[0].effects).toEqual([
      { kind: 'keyword', keyword: 'Flying', duration: 'turn', sourceName: source.blueprint.name },
      { kind: 'stats', power: 2, toughness: -1, duration: 'turn', sourceName: source.blueprint.name },
      { kind: 'restriction', action: 'block', duration: 'turn' },
    ]);
    expect(JSON.stringify(view)).not.toContain(hidden.uuid);
    const after = gameReducer(room, { type: 'CLEAR_END_OF_TURN_EFFECTS' });
    const snapshot = buildPlayerView(after, 'player1');
    expect(snapshot.battlefield[0].effects).toBeUndefined();
    const delta = projectViewDelta(room, after, 'player1', { seq: 1, timestamp: 1 });
    expect(delta.changes.find(change => change.path === 'battlefield')).toEqual({
      op: 'update', path: 'battlefield', value: snapshot.battlefield,
    });
  });

  it('drops an equipment modifier when its host changes incarnation', () => {
    const room = createTestRoom();
    const host = creature('equipment-host', 'player1');
    const equipment = instantiateCard('worlds-flameblade');
    equipment.state = { ...equipment.state, zone: 'battlefield', ownerId: 'player1', controllerId: 'player1',
      attachedTo: host.uuid, attachedToRevision: 0 };
    room.battlefield = [host, equipment];
    const attached = buildPlayerView(room, 'player1');
    expect(attached.battlefield[0].effects).toContainEqual(expect.objectContaining({
      kind: 'stats', power: 2, sourceName: equipment.blueprint.name,
    }));
    const returned = { ...host, state: { ...host.state, zoneRevision: 1 } };
    const detached = buildPlayerView({ ...room, battlefield: [returned, equipment] }, 'player1');
    expect(detached.battlefield[0].effects).toBeUndefined();
    expect(detached.battlefield[0].power).toBe(host.blueprint.power);
  });

  it('projects before and after states instead of forwarding hidden old values or raw paths', () => {
    const before = createTestRoom(); fillTestLibraries(before);
    const after = structuredClone(before); after.players.player2.hand.push(after.players.player2.deck.pop()!);
    const delta = projectViewDelta(before, after, 'player1', { seq: 1, timestamp: 1 });
    const wire = JSON.stringify(delta);
    for (const card of before.players.player2.deck) expect(wire).not.toContain(card.uuid);
    expect(delta.changes.some(change => change.path === 'players')).toBe(true);
    expect(delta.protocolVersion).toBe(PROTOCOL_VERSION);
  });

  it('projects board endpoints on a visible target continuation and keeps its answer opaque', () => {
    const room = createTestRoom();
    const source = room.players.player1.hand[0];
    const target = creature('public-victim', 'player2');
    room.battlefield = [target];
    const pointer = { targetType: 'permanent' as const, cardUuid: target.uuid, zoneRevision: 0 };
    room.pendingChoice = { id: 'follow-up-target', playerId: 'player1', kind: 'targets', prompt: 'Choose targets: effect-0', min: 1, max: 1,
      options: [{ id: 'raw-option', label: target.blueprint.name, value: pointer }],
      continuation: { type: 'action', actionId: 'cast_spell', field: 'targetGroups', groupId: 'effect-0', data: { cardUuid: source.uuid } } };
    const own = buildPlayerView(room, 'player1').pendingChoice;
    if (own?.kind !== 'targets') throw Error('Expected target choice');
    expect(own.prompt).toBe('Choose targets');
    expect(own.boardSource).toEqual({ cardUuid: source.uuid, zone: 'hand' });
    expect(own.options[0]).toEqual({ id: expect.any(String), label: target.blueprint.name, target: { ...pointer, zone: 'battlefield' } });
    expect(decodeChoiceAnswer(room, 'player1', { choiceId: own.id, choices: [own.options[0].id] }).choices).toEqual(['raw-option']);
    expect(buildPlayerView(room, 'player2').pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
    room.pendingChoice.options[0].value = { ...pointer, zoneRevision: 7 };
    expect(buildPlayerView(room, 'player1').pendingChoice).not.toHaveProperty('boardSource');
    expect(buildPlayerView(room, 'player1').pendingChoice).not.toHaveProperty('options.0.target');
  });

  it('reveals only the owner choice labels and opaque options, preserving answer decoding', () => {
    const room = createTestRoom(); fillTestLibraries(room);
    const card = room.players.player1.deck[0];
    room.pendingChoice = { id: 'search-choice', playerId: 'player1', kind: 'search', prompt: 'Choose a card', min: 0, max: 1,
      options: [{ id: card.uuid, label: card.uuid, value: { cardUuid: card.uuid, card } }],
      continuation: { type: 'action', actionId: 'cast_spell', field: 'discardUuids', data: { privateSecret: card.uuid } } };
    const own = buildPlayerView(room, 'player1').pendingChoice!;
    expect(own.kind).toBe('search'); if (own.kind === 'waiting' || own.kind === 'number') throw Error('Expected list choice');
    expect(own.options[0].id).not.toBe(card.uuid);
    expect(own.options[0].label).toBe(card.blueprint.name);
    expect(JSON.stringify(own)).not.toContain(card.uuid);
    expect(own).not.toHaveProperty('continuation'); expect(own.options[0]).not.toHaveProperty('value');
    expect(buildPlayerView(room, 'player2').pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
    expect(decodeChoiceAnswer(room, 'player1', { choiceId: own.id, choices: [own.options[0].id] }).choices).toEqual([card.uuid]);
    expect(() => decodeChoiceAnswer(room, 'player1', { choiceId: own.id, choices: [card.uuid] })).toThrow();
  });
});
