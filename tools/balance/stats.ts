import { scenarioRandom } from '../../apps/server/src/scenarios/scenario-setup';
import { players, seats, type Experiment, type MatchResult, type Seat } from './types';

export interface Dataset {
  experiment: Experiment;
  results: MatchResult[];
  replayLink: (id: string) => string;
}

export const completed = (result: MatchResult) => result.status === 'completed' && result.outcome !== undefined;
export const fallback = (result: MatchResult) => result.decisions.some(note => note.kind === 'fallback');
export const aiMirror = (result: MatchResult) => result.spec.policies.every(policy => policy === 'ai');
export const cleanAi = (result: MatchResult) => completed(result) && aiMirror(result) && !fallback(result);
export const pairLabel = (policies: MatchResult['spec']['policies']) =>
  policies.map(policy => policy === 'ai' ? 'AI' : 'Practice').join(' / ');

export function score(result: MatchResult, seat: Seat) {
  return result.outcome?.type === 'draw' ? 0.5 : result.outcome?.winnerId === players[seat] ? 1 : 0;
}

export function quantile(values: number[], fraction: number) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * fraction;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

export function estimate(rows: { seed: number; value: number }[]) {
  const bySeed = new Map<number, { sum: number; count: number }>();
  let sum = 0;
  for (const row of rows) {
    const group = bySeed.get(row.seed) ?? { sum: 0, count: 0 };
    group.sum += row.value;
    group.count++;
    bySeed.set(row.seed, group);
    sum += row.value;
  }
  const groups = [...bySeed.values()];
  const random = scenarioRandom(73939133);
  const samples: number[] = [];
  if (groups.length >= 2) {
    for (let repeat = 0; repeat < 2_000; repeat++) {
      let total = 0;
      let count = 0;
      for (let i = 0; i < groups.length; i++) {
        const selected = groups[Math.floor(random() * groups.length)];
        total += selected.sum;
        count += selected.count;
      }
      samples.push(total / count);
    }
  }
  return {
    n: rows.length, seeds: groups.length, mean: rows.length ? sum / rows.length : undefined,
    low: quantile(samples, 0.025), high: quantile(samples, 0.975),
  };
}

export const estimateScore = (matches: MatchResult[], seat: Seat) =>
  estimate(matches.map(match => ({ seed: match.spec.seed, value: score(match, seat) })));

export function pairs(before: MatchResult[], after: MatchResult[]) {
  const afterById = new Map(after.map(result => [result.spec.id, result]));
  return before.flatMap(first => {
    const second = afterById.get(first.spec.id);
    return second ? [{ before: first, after: second }] : [];
  });
}

export function startingEdge(matches: MatchResult[], seat: Seat) {
  const asFirst = new Map(matches.filter(match => match.spec.first === seat).map(match => [match.spec.seed, match]));
  return estimate(matches.flatMap(match => {
    const first = asFirst.get(match.spec.seed);
    return first && match.spec.first !== seat ? [{ seed: match.spec.seed, value: score(first, seat) - score(match, seat) }] : [];
  }));
}

export function cardRows(dataset: Dataset, results: MatchResult[]) {
  return seats.flatMap(seat => {
    const cards = new Map([...new Set(dataset.experiment.decks[seat].cards)].map(id => [id, {
      seat, id, name: id, available: results.length, hand: 0, used: 0, casts: 0, landPlays: 0, first: [] as number[],
      resolved: 0, fizzled: 0, countered: 0, example: undefined as string | undefined,
    }]));
    for (const match of results) {
      for (const usage of match.cardUsage.filter(card => card.seat === seat)) {
        const card = cards.get(usage.id) ?? {
          seat, id: usage.id, name: usage.name, available: results.length, hand: 0, used: 0, casts: 0, landPlays: 0,
          first: [], resolved: 0, fizzled: 0, countered: 0, example: undefined,
        };
        cards.set(usage.id, card);
        card.name = usage.name;
        if (usage.reachedHand) {
          card.hand++;
          if (usage.usedFromHand) card.used++;
        }
        if (usage.firstUse !== undefined) {
          card.first.push(usage.firstUse);
          card.example ??= match.spec.id;
        }
        card.casts += usage.casts;
        card.landPlays += usage.landPlays;
        card.resolved += usage.resolved;
        card.fizzled += usage.fizzled;
        card.countered += usage.countered;
      }
    }
    const all = [...cards.values()].sort((a, b) => b.used - a.used || a.id.localeCompare(b.id));
    return all.map(card => ({ ...card, medianFirstUse: quantile(card.first, 0.5) }));
  });
}
