import type { GameRoom } from '../types/game.room.types';
import type { StackEffect, StackObject } from '../types/effect.types';
import { battlefieldCardLabel } from './card-label';
import type { ResolutionEffectResult } from '../types/game-event.types';

const TRIGGERS: Record<string, string> = {
  ON_ENTER_BATTLEFIELD: 'onEnter', ON_LEAVE_BATTLEFIELD: 'onLeave', ON_DIE: 'onDeath',
  ON_DESTROY: 'onDestroy', ON_REVEAL: 'onReveal',
  ON_ATTACK: 'onAttack', ON_BLOCK: 'onBlock', ON_DRAW: 'onDraw', ON_SPELL_CAST: 'onCast',
  ON_DAMAGE_TAKEN: 'onDamageTaken', ON_DAMAGE_DEALT: 'onDamageDealt', COMBAT_DAMAGE: 'onCombatDamage',
  ON_LIFE_GAIN: 'onLifeGain', ON_LIFE_LOSS: 'onLifeLoss', ON_DISCARD_FROM_HAND: 'onDiscardFromHand', ON_DISCARD_FROM_LIBRARY: 'onDiscardFromLibrary', ON_SHUFFLE: 'onShuffle', ON_COUNTER_CHANGED: 'onCounterChanged',
  BEGIN_DRAW_STEP: 'onDrawStep', ON_TAP: 'onTap', BEGIN_UPKEEP: 'onUpkeep', END_OF_TURN: 'onEndStep',
};
const value = (raw: unknown) => typeof raw === 'number' || typeof raw === 'string' ? String(raw) : 'variable';

function effectDescription(effect: StackEffect): string {
  const amount = effect.params.amount;
  switch (effect.action) {
    case 'DEAL_DAMAGE': return `damage ${value(amount)}`;
    case 'MODIFY_LIFE': return typeof amount === 'number' ? amount >= 0 ? `heal ${amount}`
      : `${effect.tags?.includes('damage') ? 'damage' : 'lose life'} ${-amount}` : `change life ${value(amount)}`;
    case 'RESTRICT_REVEALED_NAME': return 'restrict same-name cards this turn';
    case 'DRAW': return `draw ${value(amount)}` + (effect.params.position === 'bottom' ? ' from the bottom' : '');
    case 'MODIFY_STATS': return effect.params.damage !== undefined ? `damage ${value(effect.params.damage)}` : 'modify stats';
    case 'DISCARD_FROM_HAND': return `discard ${value(amount)} from hand`;
    case 'DISCARD_RANDOM_FROM_HAND': return `discard ${value(amount)} at random from hand`;
    case 'DISCARD_FROM_LIBRARY': return `discard ${value(amount)} from library`;
    case 'REVEAL_TOP': return `reveal ${value(amount)}`;
    case 'CAPTURE_WINDOW': return effect.params.event === 'revealed' ? `reveal ${value(amount)}` : `capture window ${value(amount)}`;
    case 'DISCARD_CAPTURED': return 'discard the remaining captured cards';
    case 'ADD_COUNTER': return `place ${value(amount)} ${value(effect.params.counterType)} ${amount === 1 ? 'counter' : 'counters'}`;
    case 'REMOVE_COUNTER': return `remove ${value(amount)} ${value(effect.params.counterType)} ${amount === 1 ? 'counter' : 'counters'}`;
    case 'ADD_MANA': return `add ${value(amount)} ${value(effect.params.color)} mana`;
    case 'GRANT_STATS': return `buff ${value(effect.params.power ?? 0)}/${value(effect.params.toughness ?? 0)}`;
    default: return effect.action.toLowerCase().replace(/_/g, ' ') + (amount !== undefined ? ' ' + value(amount) : '');
  }
}

/** Announced instructions, with actual completion status when the caller supplies it. */
export function describeStackObject(room: GameRoom, object: StackObject, viewerId?: string | null, results?: ResolutionEffectResult[]): string {
  return formatStackDescription(stackDescription(room, object, viewerId, results));
}

export function formatStackDescription({ sourceName, timing, effects }: ReturnType<typeof stackDescription>): string {
  return `${sourceName} · ${timing}: { ${effects.join('; ') || 'no effects'} }`;
}

export function stackDescription(room: GameRoom, object: StackObject, viewerId?: string | null,
  results?: ResolutionEffectResult[], labelCard = battlefieldCardLabel) {
  const ability = object.type === 'spell' ? undefined : object.ability;
  let label = object.type === 'spell' ? 'onPlay' : object.type === 'activated' ? 'activate'
    : ability?.type === 'triggered' ? TRIGGERS[ability.triggerCondition] ?? ability.triggerCondition
    : object.triggeringEvent?.eventId === 'PERMANENT_ENTERED' ? 'onEnter' : 'trigger';
  if (object.type === 'triggered' && ability?.type === 'triggered' && ability.trigger?.subject === 'another')
    label = label.replace(/^on/, 'onAnother');
  const effectLines = object.effects.map((effect, index) => {
    const targets = effect.targets.map(target => {
      if (target.playerId) return target.playerId === viewerId ? 'You' : 'Opponent';
      const card = room.battlefield.find(card => card.uuid === target.cardUuid &&
        (target.zoneRevision === undefined || (card.state.zoneRevision ?? 0) === target.zoneRevision));
      if (card) return labelCard(room, card);
      const stack = room.stack.find(item => item.uuid === target.stackUuid);
      return stack?.source.blueprint.name ?? (target.cardUuid ? 'selected card' : undefined);
    }).filter(Boolean);
    const result = results?.[index];
    const reasons = { condition_failed: 'condition not met', illegal_targets: 'no legal targets', object_failed: 'object fizzled', countered: 'countered', unresolved_parameter: 'value unavailable' };
    const status = result?.skipped ? ` (skipped: ${reasons[result.skipped]})` : result?.fizzled ? ' (fizzled)' : '';
    return effectDescription(effect) + (targets.length ? ' → ' + [...new Set(targets)].join(', ') : '') + status;
  });
  return { sourceName: labelCard(room, object.sourceInfo?.card ?? object.source), timing: label, effects: effectLines };
}
