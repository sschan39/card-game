import { ScenarioFixtureSchema, type CardView, type PlayerView, type StackView, type TargetPointer } from '@card-game/protocol';
import { animationLibrary, motionTiming, resolveImpactRecipe, type CastSequenceRecipe } from '../config/animations';
import { cardAnchor, seatAnchor, stackAnchor } from '../features/match/motion/board-anchors';
import { CREATURE, OPPONENT, SPELL, YOU, piece, previewRoom, type Density, type PreviewTarget } from './preview-match';

export type CastOutcome = 'resolved' | 'countered';
export type CastSeat = 'caster' | 'opponent';
export type CastScene = 'ready' | 'pay' | 'cast' | 'target' | 'resolve' | 'reply' | 'counter' | 'contact' | 'depart' | 'result';

export function compileCastSequence(recipe: CastSequenceRecipe, outcome: CastOutcome) {
  const impact = animationLibrary.impactRecipes[recipe.impact.recipe];
  const resolvedImpact = resolveImpactRecipe({ ...impact, timing: {
    projectileMs: recipe.impact.projectileMs ?? impact.timing?.projectileMs,
    burstMs: recipe.impact.burstMs ?? impact.timing?.burstMs,
  } }, recipe.palette);
  const castAt = recipe.paymentMs;
  const targetAt = castAt + recipe.castMs;
  const branchAt = targetAt + recipe.targetMs;
  const responseMs = Math.round(recipe.counterMs * .55);
  const counterAt = branchAt + responseMs;
  const contactAt = outcome === 'resolved'
    ? branchAt + (resolvedImpact.projectile?.durationMs ?? 0)
    : branchAt + recipe.counterMs;
  const departAt = contactAt + motionTiming.departureAfterContactMs;
  const resultAt = departAt + recipe.departureMs;
  const feedbackEnd = outcome === 'resolved' ? contactAt + Math.max(
    resolvedImpact.burst.durationMs, resolvedImpact.mark?.durationMs ?? 0, motionTiming.floatingNumberMs,
  ) : contactAt + 230;
  const end = Math.max(resultAt, feedbackEnd) + 180;
  const scenes: { at: number; scene: CastScene; label: string }[] = [
    { at: 0, scene: 'pay', label: 'Mana' },
    { at: castAt, scene: 'cast', label: 'Cast' },
    { at: targetAt, scene: 'target', label: 'Target' },
    ...(outcome === 'resolved'
      ? [{ at: branchAt, scene: 'resolve' as const, label: 'Resolve' }]
      : [{ at: branchAt, scene: 'reply' as const, label: 'Respond' }, { at: counterAt, scene: 'counter' as const, label: 'Counter' }]),
    { at: contactAt, scene: 'contact', label: outcome === 'resolved' ? 'Impact' : 'Countered' },
    { at: departAt, scene: 'depart', label: 'Graveyard' },
    { at: resultAt, scene: 'result', label: 'Result' },
  ];
  return { scenes, end, castAt, targetAt, branchAt, counterAt, contactAt, departAt, resultAt, resolvedImpact };
}

export function sceneAt(sequence: ReturnType<typeof compileCastSequence>, time: number) {
  let current = sequence.scenes[0];
  for (const beat of sequence.scenes) {
    if (beat.at > time) break;
    current = beat;
  }
  return current;
}

const spell = {
  ...piece(['broken-fireball', 'Broken Fireball', 'red'], 'Spell', YOU, 'preview-fireball-card', 'hand'),
  manaCost: '{R}', rulesText: 'Deal 3 damage to your opponent.',
};
const reply = {
  ...piece(['aralarias-interception', 'Aralaria’s Interception', 'yellow'], 'Spell', OPPONENT, 'preview-counter-card', 'hand'),
  manaCost: '{Y}{Y}', rulesText: 'Counter an opposing spell or ability.',
};
const paidLand = piece(['land-red', 'Bloodflame Peak', 'red'], 'Land');
const replyStackId = 'preview-counter-response';
const move = (card: CardView, zone: 'stack' | 'graveyard', zoneRevision: number): CardView =>
  ({ ...card, state: { ...card.state, zone, zoneRevision } });
const onStack = (card: CardView, uuid: string, targets: TargetPointer[], countered = false): StackView => ({
  uuid, type: 'spell', controllerId: card.state.controllerId, source: move(card, 'stack', 1),
  description: card.name, presentation: { sourceName: card.name, timing: '', effects: [card.rulesText] },
  targets, ...(countered ? { countered } : {}),
});

/** Sample views use the same board renderer and expose only the selected seat’s hand. */
export function castPreview(density: Density, target: PreviewTarget, seat: CastSeat, outcome: CastOutcome) {
  const base = previewRoom(density, target);
  const viewerId = seat === 'caster' ? YOU : OPPONENT;
  const targetPointer: TargetPointer = target === 'player'
    ? { targetType: 'player', playerId: OPPONENT }
    : { targetType: 'permanent', cardUuid: CREATURE, zoneRevision: 0 };
  const waiting = density === 'crowded' ? base.stack.filter(entry => entry.uuid !== SPELL) : [];
  const opponentHand = base.players[YOU].hand.map(card => ({
    ...card, uuid: `${OPPONENT}:${card.definitionId}:hand`,
    state: { ...card.state, ownerId: OPPONENT, controllerId: OPPONENT },
  }));
  const startingBoard = outcome === 'countered' ? [
    ...base.battlefield, piece(['angel-holy-land', 'Angelic Holy Land', 'yellow'], 'Land', OPPONENT),
    piece(['angel-holy-land', 'Angelic Holy Land', 'yellow'], 'Land', OPPONENT, 'preview-yellow-copy'),
  ] : base.battlefield;

  const view = (scene: CastScene): PlayerView => {
    const casterHolding = scene === 'ready' || scene === 'pay';
    const replied = ['reply', 'counter', 'contact', 'depart', 'result'].includes(scene);
    const hit = outcome === 'resolved' && ['contact', 'depart', 'result'].includes(scene);
    const hand = [...base.players[YOU].hand, ...(casterHolding ? [spell] : [])];
    const otherHand = [...opponentHand, ...(outcome === 'countered' && !replied ? [reply] : [])];
    const stack = [...waiting];
    if (['target', 'resolve', 'reply', 'counter', 'contact'].includes(scene)) {
      stack.push(onStack(spell, SPELL, scene === 'target' ? [targetPointer] : [], scene === 'contact' && outcome === 'countered'));
    }
    if (outcome === 'countered' && scene === 'counter') {
      stack.push(onStack(reply, replyStackId, [{ targetType: 'spell', stackUuid: SPELL }]));
    } else if (outcome === 'countered' && scene === 'contact') stack.push(onStack(reply, replyStackId, []));

    return {
      ...base, viewerId, stack,
      priorityPlayerId: scene === 'target' ? OPPONENT : YOU,
      players: {
        [YOU]: { ...base.players[YOU], hand: viewerId === YOU ? hand : [], handCount: hand.length,
          mana: { ...base.players[YOU].mana, red: scene === 'pay' ? 1 : 0 },
          graveyard: scene === 'result' ? [move(spell, 'graveyard', 2)] : [] },
        [OPPONENT]: { ...base.players[OPPONENT], hand: viewerId === OPPONENT ? otherHand : [], handCount: otherHand.length,
          life: hit && target === 'player' ? 17 : 20,
          graveyard: scene === 'result' && outcome === 'countered' ? [move(reply, 'graveyard', 2)] : [] },
      },
      battlefield: startingBoard.map(card => {
        if (card.uuid === paidLand.uuid && scene !== 'ready') return { ...card, state: { ...card.state, isTapped: true } };
        if (hit && target === 'creature' && card.uuid === CREATURE) return { ...card, state: { ...card.state, damageTaken: 3 } };
        return card;
      }),
    };
  };

  return {
    view, spell, reply,
    anchors: {
      land: cardAnchor('battlefield', paidLand),
      mana: seatAnchor('life', YOU),
      spellHand: seat === 'caster' ? cardAnchor('hand', spell) : seatAnchor('hand', YOU),
      replyHand: seat === 'opponent' ? cardAnchor('hand', reply) : seatAnchor('hand', OPPONENT),
      spellStack: stackAnchor(SPELL), replyStack: stackAnchor(replyStackId),
      target: target === 'player' ? seatAnchor('life', OPPONENT) : cardAnchor('battlefield', base.battlefield.find(card => card.uuid === CREATURE)!),
      spellGraveyard: seatAnchor('graveyard', YOU), replyGraveyard: seatAnchor('graveyard', OPPONENT),
    },
  };
}

/** Export only the starting position. The live room settles legal actions with its own engine. */
export function castTestRoomFixture(density: Density, outcome: CastOutcome) {
  const counts = (cards: readonly CardView[]) => {
    const totals = new Map<string, number>();
    for (const card of cards) totals.set(card.definitionId, (totals.get(card.definitionId) ?? 0) + 1);
    return Array.from(totals, ([cardId, quantity]) => ({ cardId, quantity }));
  };
  const caster = castPreview(density, 'player', 'caster', outcome).view('ready');
  const opponent = castPreview(density, 'player', 'opponent', outcome).view('ready');
  const player = (view: PlayerView, id: string) => ({
    life: 20,
    library: [{ cardId: 'land-red', quantity: 30 }],
    hand: counts(view.players[id].hand),
    graveyard: [],
    battlefield: counts(view.battlefield.filter(card => card.state.ownerId === id)),
  });
  return ScenarioFixtureSchema.parse({
    format: 'card-game-scenario', version: 1,
    scenario: {
      schemaVersion: 1, name: outcome === 'resolved' ? 'Cast sequence · Resolve' : 'Cast sequence · Counter',
      players: [player(caster, YOU), player(opponent, OPPONENT)],
      rulesProfile: 'standard-v1', openingHandSize: 0, firstPlayer: 0, shuffle: 'fixed', seed: 1,
    },
    provenance: { instanceId: 'design-preview', sourceId: null, revision: 0 },
  });
}
