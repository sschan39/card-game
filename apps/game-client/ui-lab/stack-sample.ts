import type { BoardFeedbackView, CardView, PlayerView, StackView, TargetPointer } from '@card-game/protocol';
import { CREATURE, OPPONENT, SPELL, YOU, piece, previewRoom, type Density } from './preview-match';
import { createSample, type SampleFrame } from './sample-player';

export const stackSamples = {
  resolved: 'Deals damage',
  quiet: 'Ability resolves without damage',
  countered: 'Countered by a response',
  prevented: 'Damage prevented',
  lost: 'Loses its targets',
  retargeted: 'Retarget to an identical creature',
} as const;
export type StackSample = keyof typeof stackSamples;
export type SampleSeat = 'caster' | 'opponent';

function moved(card: CardView, zone: 'stack' | 'graveyard', revision: number): CardView {
  return { ...card, state: { ...card.state, zone, zoneRevision: revision } };
}

function quietResolution(density: Density, viewerId: string) {
  const initial = previewRoom(density, 'creature');
  const ability = initial.stack[0];
  const staff = ability.source!;
  const wolf = initial.battlefield.find(card => card.uuid === YOU + ':red-wolf')!;
  initial.battlefield.push(staff);
  initial.viewerId = viewerId;
  if (viewerId !== YOU) initial.players[YOU].hand = [];
  initial.stack = [];
  ability.targets = [{ targetType: 'permanent', cardUuid: wolf.uuid, zoneRevision: wolf.state.zoneRevision ?? 0 }];
  const storyboard = createSample(initial);
  storyboard.add(0, next => { next.stack = [ability]; });
  storyboard.add(850, next => {
    next.stack = [];
    const target = next.battlefield.find(card => card.uuid === wolf.uuid)!;
    target.toughness = (target.toughness ?? 0) + 1;
    target.effects = [{ kind: 'stats', power: 0, toughness: 1, duration: 'turn', sourceName: staff.name }];
  }, { feedback: [{ kind: 'resolved', target: { kind: 'stack', stackUuid: ability.uuid } }] });
  return storyboard;
}

export function stackSample(density: Density, seat: SampleSeat, sample: StackSample, singleTarget = false) {
  const viewer = seat === 'caster' ? YOU : OPPONENT;
  if (sample === 'quiet') return quietResolution(density, viewer);
  const initial = previewRoom(density, 'creature');
  const fired = initial.stack.pop()!;
  const fireball = fired.source!;
  const wolf = initial.battlefield.find(card => card.uuid === CREATURE)!;
  const copy = { ...wolf, uuid: 'other-wolf', label: wolf.name + ' #2', state: { ...wolf.state } };
  wolf.label += ' #1';
  if (singleTarget && sample === 'prevented') {
    wolf.effects = [{ kind: 'shield', duration: 'turn', amount: 4 }];
    copy.effects = wolf.effects;
  }
  const target = (card: CardView): TargetPointer => ({ targetType: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 });
  const stackTarget = { kind: 'stack', stackUuid: SPELL } as const;
  const reply = piece(['aralarias-interception', 'Aralaria’s Interception', 'yellow'], 'Instant', OPPONENT, 'sample-counter', 'hand');
  const response: StackView = {
    uuid: 'sample-response', type: 'spell', controllerId: OPPONENT, source: moved(reply, 'stack', 1),
    description: reply.name, targets: [{ targetType: 'spell', stackUuid: SPELL }],
  };
  initial.viewerId = viewer;
  initial.battlefield.push(copy);
  initial.players[YOU].hand.push({ ...fireball, state: { ...fireball.state, zone: 'hand' } });
  initial.players[YOU].handCount++;
  initial.players[YOU].mana.red = 1;
  if (sample === 'countered') {
    initial.players[OPPONENT].handCount++;
    initial.players[OPPONENT].hand.push(reply);
    initial.players[OPPONENT].mana.yellow = 2;
  }
  const frames: SampleFrame[] = [];
  const commit = (current: PlayerView, after: number, edit: (next: PlayerView) => void, feedback?: BoardFeedbackView[]) => {
    const view = structuredClone(current);
    edit(view);
    frames.push({ view, after, feedback });
    return view;
  };
  const cast = commit(initial, 0, next => {
    next.stack.push({ ...fired, source: moved(fireball, 'stack', 1), targets: singleTarget ? [target(copy)] : [target(wolf), target(copy)] });
    next.players[YOU].hand.pop();
    next.players[YOU].handCount--;
    next.players[YOU].mana.red = 0;
    next.priorityPlayerId = OPPONENT;
  }, [{ kind: 'paid', target: { kind: 'player', playerId: YOU }, amount: 1 }]);
  if (viewer !== YOU) frames[0].cardMoves = [{
    from: { zone: 'hand', playerId: YOU }, to: { zone: 'stack', playerId: YOU }, cardUuid: fireball.uuid,
  }];

  let last = cast;
  if (sample === 'countered') {
    last = commit(cast, 720, next => {
      next.stack.push(response);
      next.players[OPPONENT].hand.pop();
      next.players[OPPONENT].handCount--;
      next.players[OPPONENT].mana.yellow = 0;
      next.priorityPlayerId = YOU;
    }, [{ kind: 'paid', target: { kind: 'player', playerId: OPPONENT }, amount: 2 }]);
    if (viewer !== OPPONENT) frames[1].cardMoves = [{
      from: { zone: 'hand', playerId: OPPONENT }, to: { zone: 'stack', playerId: OPPONENT }, cardUuid: reply.uuid,
    }];
  } else if (sample === 'retargeted') {
    last = commit(cast, 720, next => {
      const spell = next.stack.find(entry => entry.uuid === SPELL)!;
      spell.targets = [target(copy)];
    });
  } else if (sample === 'lost') {
    last = commit(cast, 720, next => {
      next.battlefield = next.battlefield.filter(card => card.uuid !== wolf.uuid && card.uuid !== copy.uuid);
      next.players[OPPONENT].graveyard.push(moved(wolf, 'graveyard', 1), moved(copy, 'graveyard', 1));
    });
  }

  const hit = (card: CardView) => ({ kind: 'permanent' as const, cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 });
  const resolution: BoardFeedbackView = sample === 'countered' ? { kind: 'countered', target: stackTarget }
    : sample === 'lost' ? { kind: 'lost-target', target: stackTarget } : { kind: 'resolved', target: stackTarget };
  const recipients = singleTarget || sample === 'retargeted' ? [copy] : [wolf, copy];
  commit(last, last === cast ? 870 : 760, next => {
    next.stack = next.stack.filter(item => item.uuid !== SPELL && item.uuid !== response.uuid);
    next.players[YOU].graveyard.push(moved(fireball, 'graveyard', 2));
    if (sample === 'countered') next.players[OPPONENT].graveyard.push(moved(reply, 'graveyard', 2));
    if (sample === 'resolved' || sample === 'retargeted') {
      for (const card of next.battlefield) if (recipients.some(victim => victim.uuid === card.uuid)) card.state.damageTaken = 3;
    }
    if (singleTarget && sample === 'prevented') {
      const shielded = next.battlefield.find(card => card.uuid === copy.uuid)!;
      shielded.effects = [{ kind: 'shield', duration: 'turn', amount: 1 }];
    }
    next.priorityPlayerId = YOU;
  }, [resolution, ...(sample === 'prevented'
    ? recipients.map(card => ({ kind: 'prevented' as const, target: hit(card), amount: 3 })) : [])]);

  if (sample === 'resolved' || sample === 'retargeted') {
    frames[frames.length - 1].impacts = recipients.map(card => ({ source: stackTarget, target: hit(card), amount: 3, combat: false, color: 'red' }));
  }
  for (const view of [initial, ...frames.map(frame => frame.view)]) {
    for (const player of Object.values(view.players)) if (player.id !== viewer) player.hand = [];
  }
  return { initial, frames };
}
