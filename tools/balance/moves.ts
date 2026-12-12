import type { CardFaceView, CardView, ListedChoiceView, OwnedChoiceView, PlayerView } from '@card-game/protocol';
import type { PracticeCommand } from '../../apps/server/src/rooms/practice-policy';

export interface Candidate {
  command: PracticeCommand;
  label: string;
}

export const defaultMoveLimit = 128;
interface GenerationBudget { remaining: number; truncated: boolean }
function spend(budget: GenerationBudget) {
  if (budget.remaining-- > 0) return true;
  budget.truncated = true;
  return false;
}
const move = (actionId: string, label: string, data: PracticeCommand['data'] = {}): Candidate =>
  ({ command: { actionId, data }, label });

function visibleText(value: string) {
  return value.replace(/\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi, '[object]');
}

function cardFace(card: CardFaceView) {
  return {
    name: card.name,
    text: visibleText(card.rulesText),
    cost: card.manaCost,
    types: card.cardTypes,
    power: card.power,
    toughness: card.toughness,
  };
}

function describeCard(card: CardView, ref: string, viewerId: string) {
  return {
    ref, ...cardFace(card), controller: card.state.controllerId === viewerId ? 'you' : 'opponent',
    tapped: card.state.isTapped, summoningSickness: card.state.summoningSickness,
    damage: card.state.damageTaken, counters: card.state.counters, keywords: card.keywords,
    canAttack: card.canAttack, canBlock: card.canBlock,
  };
}

function choiceOptions(choice: ListedChoiceView) {
  if (choice.kind === 'ordering') return choice.options;
  const key = (option: ListedChoiceView['options'][number]) => JSON.stringify([
    visibleText(option.label), option.card?.definitionId, option.limit, option.weight,
  ]);
  return [...choice.options].sort((a, b) => key(a).localeCompare(key(b)));
}

function* choiceMoves(choice: OwnedChoiceView, budget: GenerationBudget, limit: number): Generator<Candidate> {
  const answer = (label: string, data: PracticeCommand['data']) =>
    move('choose', label, { choiceId: choice.id, ...data });
  if (choice.cancellable) yield answer('Cancel this action', { cancel: true });
  if (choice.kind === 'number') {
    const { min, max } = choice.range;
    const values = new Set([min, ...(max === undefined ? [] : [max])]);
    const last = Math.min(max ?? Number.MAX_SAFE_INTEGER, min + limit);
    if (last < (max ?? Number.MAX_SAFE_INTEGER)) budget.truncated = true;
    for (let number = min; number <= last && Number.isSafeInteger(number); number++) values.add(number);
    for (const number of values) yield answer('Choose number ' + number, { number });
    return;
  }

  const options = choiceOptions(choice);
  const names = new Map(options.map((option, index) => [option.id, `O${index + 1} ${visibleText(option.label)}`]));
  if (choice.kind === 'payment' || choice.kind === 'distribution') {
    const minimum = choice.minimumPerOption ?? 0;
    const total = choice.total ?? 0;
    const limits = options.map(option => option.limit ?? total);
    const remainingCapacity = new Array<number>(options.length + 1).fill(0);
    for (let i = options.length - 1; i >= 0; i--) remainingCapacity[i] = remainingCapacity[i + 1] + limits[i];
    const values: number[] = [];
    function* allocations(index: number, remaining: number): Generator<Candidate> {
      if (!spend(budget)) return;
      if (index === options.length) {
        if (remaining !== 0) return;
        const spent = options.flatMap((option, i) => values[i] ? [[option.id, values[i]] as const] : []);
        yield answer('Allocate ' + spent.map(([id, value]) => `${value} to ${names.get(id)}`).join(', '), {
          allocations: Object.fromEntries(spent),
        });
        return;
      }
      const low = Math.max(minimum, remaining - remainingCapacity[index + 1]);
      const high = Math.min(limits[index], remaining - minimum * (options.length - index - 1));
      for (let amount = high; amount >= low && !budget.truncated; amount--) {
        values[index] = amount;
        yield* allocations(index + 1, remaining - amount);
      }
    }
    yield* allocations(0, total);
    return;
  }

  const ordered = choice.kind === 'ordering';
  const weightGreaterThan = choice.weightGreaterThan;
  type Option = typeof options[number];
  function* select(selected: Option[], count: number): Generator<Candidate> {
    if (!spend(budget)) return;
    if (selected.length === count) {
      if (weightGreaterThan !== undefined &&
          selected.reduce((sum, option) => sum + (option.weight ?? 0), 0) <= weightGreaterThan) return;
      const choices = selected.map(option => option.id);
      yield answer(choices.length ? (ordered ? 'Order ' : 'Choose ') + choices.map(id => names.get(id)).join(', ') : 'Choose none', { choices });
      return;
    }
    for (const option of options) {
      if (budget.truncated) return;
      if (selected.includes(option) || option.distinctGroup !== undefined &&
          selected.some(previous => previous.distinctGroup === option.distinctGroup)) continue;
      yield* select([...selected, option], count);
    }
  }
  for (let count = choice.min; count <= Math.min(choice.max, options.length) && !budget.truncated; count++) {
    yield* select([], count);
  }
}

function* combatMoves(view: PlayerView, describe: (id: string) => string, budget: GenerationBudget): Generator<Candidate> {
  const combat = view.legalActions?.combat;
  if (!combat) return;
  if (combat.actionId === 'declare_attackers') {
    const send = (ids: string[]) => move(combat.actionId, ids.length ? 'Attack with ' + ids.map(describe).join(', ') : 'Do not attack', {
      attackers: ids.map(cardUuid => ({ cardUuid })),
    });
    const ids = combat.attackerUuids;
    yield send([]);
    yield send(ids);
    for (const id of ids) yield send([id]);
    for (const id of ids) yield send(ids.filter(candidate => candidate !== id));
    // Declarations are simultaneous. Enumerate every distinct subset in board order.
    function* subsets(start: number, chosen: string[], size: number): Generator<Candidate> {
      if (!spend(budget)) return;
      if (chosen.length === size) {
        yield send(chosen);
        return;
      }
      for (let i = start; i <= ids.length - (size - chosen.length) && !budget.truncated; i++) {
        yield* subsets(i + 1, [...chosen, ids[i]], size);
      }
    }
    for (let size = 2; size < ids.length - 1 && !budget.truncated; size++) yield* subsets(0, [], size);
    return;
  }

  const attacking = new Map(view.combat.map(entry => [entry.uuid, entry.attacker.uuid]));
  const attackers = [...combat.attackerUuids].sort((a, b) =>
    (view.combat.find(entry => entry.uuid === b)?.attackerPower ?? 0) -
    (view.combat.find(entry => entry.uuid === a)?.attackerPower ?? 0));
  const blockers = combat.blockerUuids;
  type Assignment = { attackerUuid: string; blockerUuids: string[] };
  const send = (assignments: Assignment[]) => move(combat.actionId, assignments.length ?
    assignments.map(({ attackerUuid, blockerUuids }) =>
      blockerUuids.map(describe).join(' and ') + ' block ' + describe(attacking.get(attackerUuid) ?? '')).join('; ') :
    'Do not block', { assignments });
  yield send([]);
  if (attackers.length && blockers.length) {
    yield send(attackers.slice(0, blockers.length).map((attackerUuid, i) => ({ attackerUuid, blockerUuids: [blockers[i]] })));
  }
  for (const attackerUuid of attackers) {
    if (blockers.length > 1) yield send([{ attackerUuid, blockerUuids: blockers }]);
    for (const blocker of blockers) yield send([{ attackerUuid, blockerUuids: [blocker] }]);
    for (let i = 0; i < blockers.length; i++) {
      for (let j = i + 1; j < blockers.length; j++) {
        yield send([{ attackerUuid, blockerUuids: [blockers[i], blockers[j]] }]);
      }
    }
  }
  // Assign each blocker to at most one attacker. Mixed assignments are distinct
  // even when the same blockers would die in both lines.
  const assigned = attackers.map(() => [] as string[]);
  function* combinations(i: number): Generator<Candidate> {
    if (!spend(budget)) return;
    if (i === blockers.length) {
      yield send(attackers.flatMap((attackerUuid, index) =>
        assigned[index].length ? [{ attackerUuid, blockerUuids: [...assigned[index]] }] : []));
      return;
    }
    yield* combinations(i + 1);
    for (let index = 0; index < attackers.length && !budget.truncated; index++) {
      assigned[index].push(blockers[i]);
      yield* combinations(i + 1);
      assigned[index].pop();
    }
  }
  if (attackers.length && blockers.length) yield* combinations(0);
}

function* priorityMoves(view: PlayerView, describe: (id: string) => string): Generator<Candidate> {
  const actions = view.legalActions?.actions;
  if (actions?.includes('pass_priority')) yield move('pass_priority', 'Pass priority');
  else if (actions?.includes('enter_battle')) yield move('enter_battle', 'Enter combat');
  const cards = [...view.players[view.viewerId].hand, ...view.battlefield];
  for (const card of cards) {
    for (const option of card.actions) {
      if (option.disabled || option.hidden) continue;
      yield move(option.actionId, `${visibleText(option.label)} · ${describe(card.uuid)}`, {
        cardUuid: card.uuid, zoneRevision: card.state.zoneRevision, ...option.data,
      });
    }
  }
}

export function encodeDecision(view: PlayerView, include = (_command: PracticeCommand) => true, moveLimit = defaultMoveLimit) {
  const you = view.players[view.viewerId];
  const opponent = Object.values(view.players).find(player => player.id !== you.id)!;
  const cards = [...you.hand, ...view.battlefield, ...you.graveyard, ...opponent.graveyard, ...you.exile, ...opponent.exile];
  const refs = new Map(cards.map((card, index) => [card.uuid, `C${index + 1}`]));
  const names = new Map(cards.map(card => [card.uuid, `${refs.get(card.uuid)} ${card.name}`]));
  const describe = (id: string) => names.get(id) ?? 'Unknown object';
  const ownedChoice = view.pendingChoice?.kind !== 'waiting' ? view.pendingChoice : null;
  const budget: GenerationBudget = { remaining: Math.max(512, moveLimit * 32), truncated: false };
  const raw = view.openingHand && !view.openingHand.kept ? [
    move('keep_opening', 'Keep the opening hand'),
    ...(view.openingHand.canRedraw ? [move('mulligan', 'Redraw the opening hand')] : []),
  ] : ownedChoice ? choiceMoves(ownedChoice, budget, moveLimit) :
    view.legalActions?.combat ? combatMoves(view, describe, budget) : priorityMoves(view, describe);
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    if (!spend(budget)) break;
    const key = JSON.stringify(candidate.command);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!include(candidate.command)) continue;
    if (candidates.length === moveLimit) {
      budget.truncated = true;
      break;
    }
    candidates.push(candidate);
  }
  const body = {
    turn: view.turnNumber,
    phase: view.phase,
    activePlayer: view.activeTurnPlayerId === you.id ? 'you' : 'opponent',
    you: { life: you.life, mana: you.mana, library: you.deckCount, landPlays: view.turnHistory.landPlays[you.id] ?? 0 },
    opponent: { life: opponent.life, mana: opponent.mana, library: opponent.deckCount, handSize: opponent.handCount },
    landPlayLimit: view.landPlayLimit,
    hand: you.hand.map(card => describeCard(card, refs.get(card.uuid)!, you.id)),
    battlefield: view.battlefield.map(card => describeCard(card, refs.get(card.uuid)!, you.id)),
    graveyards: { yours: you.graveyard.map(cardFace), opponent: opponent.graveyard.map(cardFace) },
    exile: { yours: you.exile.map(cardFace), opponent: opponent.exile.map(cardFace) },
    combat: view.combat.map(entry => ({
      attacker: describe(entry.attacker.uuid), power: entry.attackerPower, blocked: entry.blocked,
      blockers: entry.blockers.map(card => describe(card.uuid)),
    })),
    stackBottomToTop: view.stack.map(entry => ({
      source: entry.source ? cardFace(entry.source) : undefined, description: visibleText(entry.description), type: entry.type,
      controller: entry.controllerId === you.id ? 'you' : 'opponent',
      targets: entry.targets?.map(target => target.playerId ? target.playerId === you.id ? 'you' : 'opponent' :
        target.cardUuid ? describe(target.cardUuid) : 'Stack object ' + (view.stack.findIndex(object => object.uuid === target.stackUuid) + 1)),
    })),
    observations: view.observations && {
      active: view.observations.active.map(entry => ({ turn: entry.turnNumber, count: entry.count, ordered: entry.ordered, cards: entry.cards?.map(cardFace) })),
      history: view.observations.history.map(entry => ({ turn: entry.turnNumber, count: entry.count, ordered: entry.ordered, cards: entry.cards?.map(cardFace) })),
    },
    choice: ownedChoice && {
      kind: ownedChoice.kind, prompt: visibleText(ownedChoice.prompt), source: ownedChoice.sourceLabel,
      options: ownedChoice.kind === 'number' ? ownedChoice.range : choiceOptions(ownedChoice).map((option, i) => ({
        ref: `O${i + 1}`, label: visibleText(option.label), card: option.card, weight: option.weight, limit: option.limit,
      })),
    },
    moves: candidates.map((candidate, index) => ({ id: index + 1, action: candidate.label })),
  };
  return { candidates, body, truncated: budget.truncated };
}
