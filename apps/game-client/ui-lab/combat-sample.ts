import type { CardView, DamageImpactView, PlayerView } from '@card-game/protocol';
import { OPPONENT, YOU, previewRoom, type Density } from './preview-match';
import type { SampleFrame } from './sample-player';
import type { SampleSeat } from './stack-sample';

export const combatSamples = {
  unblocked: 'Unblocked attack',
  blocked: 'One blocker',
  mutual: 'Mutual kill',
  multiple: 'Multiple blockers',
  mixed: 'Blocked and unblocked attacks',
} as const;
export type CombatSample = keyof typeof combatSamples;

export function combatSample(density: Density, seat: SampleSeat, sample: CombatSample) {
  const initial = previewRoom(density, 'player');
  initial.stack = [];
  if (seat === 'opponent') {
    initial.viewerId = OPPONENT;
    initial.players[YOU].hand = [];
  }
  const creatures = (id: string) => initial.battlefield.filter(card =>
    card.cardTypes.includes('Creature') && card.state.controllerId === id);
  const [attacker, extra] = creatures(YOU);
  const [first, second, spare] = creatures(OPPONENT);
  if (sample === 'mutual') attacker.toughness = first.toughness = 2;
  const attackers = sample === 'mixed' ? [attacker, extra] : [attacker];
  const blocking = sample === 'unblocked' ? [] : sample === 'multiple' ? [second, spare] : [first];
  const frames: SampleFrame[] = [];
  let current = initial;
  const commit = (after: number, edit: (next: PlayerView) => void, impacts?: DamageImpactView[]) => {
    const view = structuredClone(current);
    edit(view);
    frames.push({ view, after, impacts });
    current = view;
  };
  commit(0, next => {
    next.phase = 'declareBlockersStep';
    next.combatDeclarations = { attackers: true, blockers: false };
    next.combat = attackers.map(card => ({ uuid: card.uuid, attacker: card, attackerPower: card.power ?? 0, blockers: [] }));
    for (const card of next.battlefield) if (attackers.some(attacking => attacking.uuid === card.uuid)) {
      card.state.isTapped = true;
      card.state.attackedThisTurn = true;
    }
  });
  if (blocking.length) commit(520, next => {
    next.combat[0] = { ...next.combat[0], blocked: true, blockers: sample === 'multiple' ? [first] : blocking };
  });
  if (sample === 'multiple') commit(480, next => { next.combat[0].blockers = blocking; });

  const permanent = (card: CardView) => ({ kind: 'permanent' as const, cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 });
  const hit = (source: CardView, target: DamageImpactView['target'], amount: number): DamageImpactView =>
    ({ combat: true, source: permanent(source), target, amount });
  const avatar = { kind: 'player' as const, playerId: OPPONENT };
  const hits = blocking.length ? blocking.flatMap(blocker => [
    hit(attacker, permanent(blocker), blocking.length > 1 ? 1 : 2), hit(blocker, permanent(attacker), 2),
  ]) : [hit(attacker, avatar, attacker.power ?? 0)];
  if (sample === 'mixed') hits.push(hit(extra, avatar, extra.power ?? 0));

  commit(700, next => {
    next.phase = 'combatDamageStep';
    next.combatDeclarations = { attackers: true, blockers: true };
    next.combatDamage = { completed: true };
    for (const { target, amount = 0 } of hits) {
      if (target.kind === 'player') next.players[target.playerId].life -= amount;
      if (target.kind === 'permanent') next.battlefield.find(card => card.uuid === target.cardUuid)!.state.damageTaken += amount;
    }
    next.battlefield = next.battlefield.filter(card => {
      if (card.toughness === undefined || card.state.damageTaken < card.toughness) return true;
      next.players[card.state.ownerId].graveyard.push({ ...card, state: { ...card.state, zone: 'graveyard', zoneRevision: 1 } });
      next.combat = next.combat.filter(group => group.attacker.uuid !== card.uuid)
        .map(group => ({ ...group, blockers: group.blockers.filter(blocker => blocker.uuid !== card.uuid) }));
      return false;
    });
  }, hits);
  commit(850, next => { next.combat = []; next.phase = 'postcombatMainPhase'; });
  return { initial, frames };
}
