import type { CardView, ListedChoiceView, OwnedChoiceView, PlayerView } from '@card-game/protocol';
import { ManaPool } from '@card-game/engine/engine/mana-pool';
import { parseManaCost } from '@card-game/engine/rules/parse';
import type { ActionPacket } from './action-packet';

export type PracticeCommand = Pick<ActionPacket, 'actionId' | 'data'>;
export type PracticePolicy = (view: PlayerView) => Iterable<PracticeCommand>;

const maxChoiceAttempts = 64;

function* allocations(choice: ListedChoiceView) {
  const minimum = choice.minimumPerOption ?? 0;
  const total = choice.total ?? 0;
  if (!choice.options.length && total === 0) yield {};
  for (let offset = 0; offset < Math.min(choice.options.length, maxChoiceAttempts); offset++) {
    const options = [...choice.options.slice(offset), ...choice.options.slice(0, offset)];
    if (options.some(option => (option.limit ?? total) < minimum)) return;
    let remaining = total - minimum * options.length;
    if (remaining < 0) return;
    const values: Record<string, number> = {};
    for (const option of options) {
      const amount = Math.min(remaining, (option.limit ?? total) - minimum);
      values[option.id] = minimum + amount;
      remaining -= amount;
    }
    if (remaining === 0) yield values;
  }
}

function* choose(choice: OwnedChoiceView, opponentId: string): Iterable<PracticeCommand> {
  const answer = (data: PracticeCommand['data']): PracticeCommand => ({
    actionId: 'choose', data: { choiceId: choice.id, ...data },
  });
  if (choice.kind === 'number') {
    const last = Math.min(choice.range.max ?? Infinity, choice.range.min + maxChoiceAttempts - 1);
    for (let number = choice.range.min; number <= last; number++) yield answer({ number });
  } else if (choice.kind === 'payment' || choice.kind === 'distribution') {
    for (const values of allocations(choice)) yield answer({ allocations: values });
  } else {
    const options = [...choice.options];
    if (choice.weightGreaterThan !== undefined) options.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
    else if (choice.kind === 'targets') options.sort((a, b) =>
      Number(b.target?.playerId === opponentId) - Number(a.target?.playerId === opponentId));
    const minimum = Math.max(choice.min, 1);
    for (let offset = 0; offset < Math.min(options.length, maxChoiceAttempts); offset++) {
      const groups = new Set<string>();
      const ids: string[] = [];
      let weight = 0;
      for (const option of [...options.slice(offset), ...options.slice(0, offset)]) {
        if (ids.length >= choice.max) break;
        if (option.distinctGroup !== undefined) {
          if (groups.has(option.distinctGroup)) continue;
          groups.add(option.distinctGroup);
        }
        ids.push(option.id);
        weight += option.weight ?? 0;
        if (ids.length >= minimum && weight > (choice.weightGreaterThan ?? -Infinity)) {
          yield answer({ choices: ids });
          break;
        }
      }
    }
    if (choice.min === 0) yield answer({ choices: [] });
  }
  if (choice.cancellable) yield answer({ cancel: true });
}

function* combat(view: PlayerView): Iterable<PracticeCommand> {
  const combat = view.legalActions?.combat;
  if (!combat) return;
  if (combat.actionId === 'declare_attackers') {
    const attackers = combat.attackerUuids.map(cardUuid => ({ cardUuid }));
    yield { actionId: combat.actionId, data: { attackers } };
    for (const attacker of attackers) yield { actionId: combat.actionId, data: { attackers: [attacker] } };
    if (attackers.length) yield { actionId: combat.actionId, data: { attackers: [] } };
    return;
  }

  const remaining = new Set(combat.blockerUuids ?? []);
  const attackers = view.combat.filter(entry => combat.attackerUuids.includes(entry.attacker.uuid))
    .sort((a, b) => b.attackerPower - a.attackerPower);
  const incoming = attackers.reduce((sum, entry) => sum + entry.attackerPower, 0);
  const lethal = incoming >= view.players[view.viewerId].life;
  const assignments: { attackerUuid: string; blockerUuids: string[] }[] = [];
  for (const { attacker, attackerPower } of attackers) {
    const blockers = view.battlefield.filter(card => remaining.has(card.uuid));
    const best = blockers.find(card => (card.toughness ?? 0) - card.state.damageTaken > attackerPower ||
      (card.power ?? 0) >= (attacker.toughness ?? 0) - attacker.state.damageTaken) ?? (lethal ? blockers[0] : undefined);
    if (!best) continue;
    remaining.delete(best.uuid);
    assignments.push({ attackerUuid: attacker.uuid, blockerUuids: [best.uuid] });
  }
  if (assignments.length) yield { actionId: combat.actionId, data: { assignments } };
  for (const assignment of assignments) yield { actionId: combat.actionId, data: { assignments: [assignment] } };
  yield { actionId: combat.actionId, data: { assignments: [] } };
}

function* cardCommands(cards: readonly CardView[], actionId: string): Iterable<PracticeCommand> {
  for (const card of cards) {
    for (const option of card.actions) {
      if (option.actionId !== actionId || option.disabled) continue;
      const data = { cardUuid: card.uuid, zoneRevision: card.state.zoneRevision, ...option.data };
      yield { actionId, data };
    }
  }
}

/** The policy sees the same private view as a player in this seat. The room owns legality. */
export const simplePracticePolicy: PracticePolicy = function* (view) {
  const botId = view.viewerId;
  const opponentId = view.player1Id === botId ? view.player2Id! : view.player1Id;
  if (view.openingHand) {
    if (!view.openingHand.kept) yield { actionId: 'keep_opening', data: {} };
    return;
  }
  if (view.pendingChoice) {
    if (view.pendingChoice.kind !== 'waiting') yield* choose(view.pendingChoice, opponentId);
    return;
  }
  if (view.legalActions?.combat) {
    yield* combat(view);
    return;
  }
  if (view.priorityPlayerId !== botId) return;
  if (view.activeTurnPlayerId === botId && !view.stack.length &&
      (view.phase === 'stateMainPhase' || view.phase === 'postcombatMainPhase')) {
    const { hand, mana } = view.players[botId];
    yield* cardCommands(hand, 'play_land');
    const spells = hand.filter(card => card.actions.some(option => option.actionId === 'cast_spell'))
      .sort((a, b) => Number(b.cardTypes.includes('Creature')) - Number(a.cardTypes.includes('Creature')) ||
        a.manaCost.length - b.manaCost.length);
    const neededColors = new Set<string>();
    let needsMana = false;
    for (const spell of spells) {
      const option = spell.actions.find(option => option.actionId === 'cast_spell')!;
      if (option.disabled && !option.disabledReason?.startsWith('Need ')) continue;
      // Some spells ask for a target before validating payment. Budget the
      // visible fixed cost before starting that announcement.
      const fixedSymbols = spell.manaCost.match(/\{(?:[WUBRGY]|\d+)\}/g)?.join('') ?? '';
      const { generic, ...colors } = parseManaCost(fixedSymbols);
      if (!option.disabled && (!option.nextInput || ManaPool.canPay(mana, { ...colors, generic: Number(generic ?? 0) }))) {
        yield* cardCommands([spell], 'cast_spell');
        continue;
      }
      needsMana = true;
      for (const color of Object.keys(mana) as (keyof typeof mana)[]) {
        if (mana[color] < (colors[color] ?? 0)) neededColors.add(color);
      }
    }
    if (needsMana) {
      const sources = [...cardCommands(view.battlefield, 'tapForMana')];
      sources.sort((a, b) => Number(neededColors.has(String(b.data.manaColor))) - Number(neededColors.has(String(a.data.manaColor))));
      yield* sources;
    }
  }
  yield { actionId: 'pass_priority', data: {} };
};
