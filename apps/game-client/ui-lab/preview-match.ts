import { PROTOCOL_VERSION, type CardView, type DepartureVisualView, type PlayerView, type ViewDelta } from '@card-game/protocol';
import { useGameStore } from '../store/gameStore';

export const YOU = 'preview-you';
const PREVIEW_ROOM = 'ui-lab';
export const OPPONENT = 'preview-opponent';
export const SPELL = 'preview-fireball';
export const CREATURE = OPPONENT + ':red-wolf';
export const SCORCH_DEMO: DepartureVisualView = {
  kind: 'departure', cause: 'scorch', destination: 'graveyard',
  target: { kind: 'permanent', cardUuid: YOU + ':red-wolf', zoneRevision: 0 },
};
export const SCORCH_DEMO_OWNER = YOU;
export type Density = 'sparse' | 'crowded';
export type PreviewTarget = 'creature' | 'player';

type PreviewCard = [definitionId: string, name: string, ...colors: NonNullable<CardView['colors']>];

export function piece([definitionId, name, ...colors]: PreviewCard, type: string, ownerId = YOU,
  uuid = `${ownerId}:${definitionId}`, zone: CardView['state']['zone'] = 'battlefield'): CardView {
  return {
    uuid, definitionId, name, label: name, colors, cardTypes: [type], subTypes: [], keywords: [],
    manaCost: '', rulesText: '', actions: [], targetGroups: {}, canAttack: false, canBlock: false,
    state: { zone, ownerId, controllerId: ownerId, zoneRevision: 0, isTapped: false, damageTaken: 0,
      summoningSickness: false, attackedThisTurn: false, counters: {} },
    ...(type === 'Creature' ? { power: 3, toughness: 4, basePower: 3, baseToughness: 4 } : {}),
  };
}

const creatures: PreviewCard[] = [
  ['red-wolf', 'Red Wolf', 'red'], ['abyss-illusionist', 'Illusionist', 'blue'], ['archangel-ferrani', 'Ferrani', 'yellow'],
  ['phantom-sea-corporal', 'Sea Corporal', 'blue'], ['ignition-wolf', 'Ignition Wolf', 'red'], ['abyss-giant', 'Abyss Giant', 'blue'],
  ['blue-sea-prince', 'Sea Prince', 'blue'], ['chiron', 'Chiron', 'red'], ['wolf-king-keps', 'Wolf King', 'red'],
  ['aurora-ice-dragon', 'Ice Dragon', 'white'], ['andu-gittes', 'Andu', 'red'], ['achilles-minion', 'Ash Minion', 'red'],
  ['coldnest-lord-aleya', 'Aleya', 'white'], ['angel-empress-butterfly', 'Empress', 'yellow'], ['phantom-captain', 'Phantom Captain', 'black'],
];
const lands: PreviewCard[] = [
  ['land-red', 'Bloodflame Peak', 'red'], ['blazing-dragon-habitat', 'Dragon Habitat', 'red'], ['aurora-northland', 'Aurora Northland', 'white'],
  ['ancient-weapon-battlefield', 'Ancient Battlefield', 'white'], ['blazing-wind-river', 'Wind River', 'green', 'red'], ['nether-ancient-land', 'Nether Ruins', 'black'],
];
const artifacts: PreviewCard[] = [
  ['heavenly-lance', 'Heavenly Lance', 'yellow'], ['deep-sea-tomb', 'Sea Tomb', 'blue'], ['eternal-sea', 'Eternal Sea', 'blue'],
  ['far-north-crown', 'North Crown', 'white'], ['heavenly-gate', 'Heavenly Gate', 'yellow'], ['flame-ballista', 'Flame Ballista', 'red'],
];

export function previewRoom(density: Density, target: PreviewTarget, cue?: SampleCue): PlayerView {
  const hand = creatures.slice(-5).map(card => piece(card, 'Creature', YOU, `hand:${card[0]}`, 'hand'));
  const player = (id: string, cards: CardView[]) => ({
    id, life: 20, hand: cards, handCount: 5, deckCount: 30, graveyard: [], exile: [],
    mana: { black: 0, white: 0, blue: 0, red: 0, green: 0, yellow: 0 },
  });
  const crowded = density === 'crowded';
  const battlefield = [YOU, OPPONENT].flatMap(owner => [
    ...creatures.slice(0, crowded ? owner === YOU ? 15 : 7 : 3).map(card => piece(card, 'Creature', owner)),
    ...lands.slice(0, crowded ? 6 : 3).map(card => piece(card, 'Land', owner)),
    ...artifacts.slice(0, crowded ? 6 : 2).map(card => piece(card, 'Artifact', owner)),
  ]);
  battlefield.push(piece(lands[0], 'Land', YOU, 'preview-land-copy'));
  if (cue === 'scorch') {
    const scorched = battlefield.find(card => card.uuid === SCORCH_DEMO.target.cardUuid);
    if (scorched) scorched.state.counters = { scorch: 6 };
  }
  const fireball = piece(['broken-fireball', 'Broken Fireball', 'red'], 'Instant', YOU, 'preview-fireball-card', 'stack');
  return {
    protocolVersion: PROTOCOL_VERSION, roomId: PREVIEW_ROOM, viewerId: YOU, player1Id: YOU, player2Id: OPPONENT,
    players: { [YOU]: player(YOU, hand), [OPPONENT]: player(OPPONENT, []) },
    phase: 'stateMainPhase', status: 'playing', engineState: 'waiting_for_player', debugMode: 'off',
    turnNumber: 4, activeTurnPlayerId: YOU, priorityPlayerId: YOU, lastPassedPlayerId: null,
    legalActions: { actions: [] }, declarationPlayerId: null, landPlayLimit: 1, turnHistory: { landPlays: {} },
    battlefield, combat: [], pendingChoice: null,
    stack: cue === 'scorch' ? [] : [
      { uuid: 'preview-ward', controllerId: YOU, type: 'activated', description: 'Ice Staff',
        source: piece(['ice-dragon-staff', 'Ice Staff', 'white'], 'Artifact'),
        presentation: { sourceName: 'Ice Staff', timing: '', effects: ['Your Red Wolf gets +1 health.'] } },
      { uuid: 'preview-spark', controllerId: OPPONENT, type: 'triggered', description: 'Flameblade',
        source: piece(['worlds-flameblade', 'Flameblade', 'red'], 'Artifact', OPPONENT),
        presentation: { sourceName: 'Flameblade', timing: 'onAttack', effects: ['Deal 1 damage.'] } },
      { uuid: SPELL, controllerId: YOU, type: 'spell', description: fireball.name, source: fireball,
        presentation: { sourceName: fireball.name, timing: '', effects: ['Deal 3 damage.'] },
        targets: [target === 'player' ? { targetType: 'player', playerId: OPPONENT }
          : { targetType: 'permanent', cardUuid: CREATURE, zoneRevision: 0 }] },
    ],
  };
}

export function loadPreview(density: Density, target: PreviewTarget = 'creature', cue?: SampleCue) {
  showPreviewRoom(previewRoom(density, target, cue));
}

export function showPreviewRoom(room: PlayerView) {
  useGameStore.setState({ roomId: room.roomId, myPlayerId: room.viewerId });
  useGameStore.getState().setRoom(room, 0, undefined, undefined, []);
}

export const sampleCues = {
  routine: 'Routine moves',
  stack: 'Stack interaction',
  polish: 'Stack polish comparison',
  battle: 'Combat choreography',
  status: 'Statuses and departures',
  batch: 'Batch effects and library',
  rhythm: 'Match rhythm and signatures',
  sequence: 'Cast sequence',
  spell: 'Broken Fireball',
  combat: 'Combat clash',
  graveyard: 'Move to graveyard',
  scorch: 'Scorch death',
  draw: 'Draw a card',
  token: 'Create a token',
  tap: 'Tap a land',
  heal: 'Heal a player',
};
export type SampleCue = keyof typeof sampleCues;

/** Feed the same accepted-delta path as a real match, using only local fixture data. */
export function playSample(cue: SampleCue) {
  const { room, lastSeq, applyDelta } = useGameStore.getState();
  if (room?.roomId !== PREVIEW_ROOM) return;
  const delta: ViewDelta = { protocolVersion: PROTOCOL_VERSION, roomId: room.roomId, viewerId: room.viewerId,
    seq: lastSeq + 1, timestamp: Date.now(), changes: [] };
  const source = { kind: 'permanent', cardUuid: YOU + ':red-wolf', zoneRevision: 0 } as const;
  const target = { kind: 'permanent', cardUuid: CREATURE, zoneRevision: 0 } as const;
  const enemy = room.battlefield.findIndex(card => card.uuid === CREATURE);
  const own = room.battlefield.findIndex(card => card.uuid === source.cardUuid);
  if (cue === 'spell') {
    const index = room.stack.findIndex(entry => entry.uuid === SPELL);
    const spell = room.stack[index]?.source;
    if (!spell) return;
    const hitsPlayer = room.stack[index].targets?.[0]?.targetType === 'player';
    if (!hitsPlayer && enemy < 0) return;
    delta.changes.push({ op: 'remove', path: `stack[${index}]` },
      hitsPlayer ? { op: 'update', path: `players.${OPPONENT}.life`, value: room.players[OPPONENT].life - 3 }
        : { op: 'update', path: `battlefield[${enemy}].state.damageTaken`, value: 3 },
      { op: 'add', path: `players.${YOU}.graveyard[0]`, value: { ...spell, state: { ...spell.state, zone: 'graveyard', zoneRevision: 1 } } });
    delta.impacts = [{ source: { kind: 'stack', stackUuid: SPELL },
      target: hitsPlayer ? { kind: 'player', playerId: OPPONENT } : target, amount: 3, combat: false, color: 'red' }];
  } else if (cue === 'combat') {
    if (enemy < 0 || own < 0) return;
    delta.changes.push({ op: 'update', path: `battlefield[${enemy}].state.damageTaken`, value: 2 },
      { op: 'update', path: `battlefield[${own}].state.damageTaken`, value: 2 });
    delta.impacts = [{ source, target, amount: 2, combat: true }, { source: target, target: source, amount: 2, combat: true }];
  } else if (cue === 'graveyard' || cue === 'scorch') {
    if (own < 0) return;
    const card = room.battlefield[own];
    delta.changes.push({ op: 'remove', path: `battlefield[${own}]` },
      { op: 'add', path: `players.${YOU}.graveyard[0]`, value: {
        ...card, state: { ...card.state, zone: 'graveyard', zoneRevision: (card.state.zoneRevision ?? 0) + 1 },
      } });
    if (cue === 'scorch') delta.effectVisuals = [SCORCH_DEMO];
  } else if (cue === 'draw') {
    const { handCount, deckCount, hand } = room.players[YOU];
    delta.changes.push({ op: 'add', path: `players.${YOU}.hand[${hand.length}]`, value: piece(lands[0], 'Land', YOU, 'preview-draw', 'hand') },
      { op: 'update', path: `players.${YOU}.handCount`, value: handCount + 1 },
      { op: 'update', path: `players.${YOU}.deckCount`, value: deckCount - 1 });
    delta.effectVisuals = [{ kind: 'draw', color: 'blue', target: { kind: 'player', playerId: YOU } }];
  } else if (cue === 'token') {
    const token = piece(['token-angel-1-1', 'Angel', 'yellow'], 'Creature', YOU, 'preview-token');
    delta.changes.push({ op: 'add', path: `battlefield[${room.battlefield.length}]`, value: { ...token, isToken: true,
      power: 1, toughness: 1, basePower: 1, baseToughness: 1 } });
  } else if (cue === 'tap') {
    const land = room.battlefield.findIndex(card => card.uuid === 'preview-land-copy');
    if (land < 0) return;
    delta.changes.push({ op: 'update', path: `battlefield[${land}].state.isTapped`, value: true });
  } else if (cue === 'heal') {
    delta.changes.push({ op: 'update', path: `players.${YOU}.life`, value: room.players[YOU].life + 3 });
    delta.effectVisuals = [{ kind: 'heal', color: 'yellow', target: { kind: 'player', playerId: YOU } }];
  } else return;
  applyDelta(delta, false);
}
