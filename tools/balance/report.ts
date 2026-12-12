import {
  aiMirror, cardRows, cleanAi, completed, estimate, estimateScore, fallback, pairs, pairLabel,
  quantile, score, startingEdge, type Dataset,
} from './stats';
import { players, seats, type MatchResult, type Seat } from './types';

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const percent = (n: number, d: number) => d ? `${(100 * n / d).toFixed(1)}% (${n}/${d})` : '— (0 eligible)';
const points = (value: number) => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} pp`;
const count = (value: number | undefined) => value ?? '—';
const href = (url: string, label: string) => `<a href="${escape(url)}">${escape(label)}</a>`;

function interval(result: ReturnType<typeof estimate>, unit: 'score' | 'points' | 'turns') {
  if (result.mean === undefined) return '— · 0 observations';
  const format = unit === 'score' ? (value: number) => `${(value * 100).toFixed(1)}%` :
    unit === 'points' ? points : (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)} turns`;
  const range = result.low === undefined || result.high === undefined
    ? 'interval needs at least 2 seeds' : `95% CI ${format(result.low)} to ${format(result.high)}`;
  return `${format(result.mean)} · ${range} · ${result.n} observations, ${result.seeds} seeds`;
}

function table(headers: string[], rows: string[][]) {
  if (!rows.length) return '<p class="muted">No matching data.</p>';
  return `<div class="table-wrap"><table><thead><tr>${headers.map(header => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(row => '<tr>' + row.map(cell => `<td>${cell}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`;
}

function logs(matches: MatchResult[], limit = 4) {
  return matches.slice(0, limit).map(match => href('#' + match.spec.id, match.spec.id)).join(', ');
}

function outcome(match: MatchResult, dataset: Dataset) {
  if (match.outcome?.type === 'draw') return 'Rules draw';
  if (match.outcome?.type !== 'win') return match.status.replaceAll('_', ' ');
  const winner = match.outcome.winnerId === players[0] ? 0 : 1;
  return dataset.experiment.decks[winner].name + ' wins';
}

function statusSet(dataset: Dataset) {
  const done = dataset.results.filter(completed);
  const clean = done.filter(cleanAi);
  const allAi = done.filter(aiMirror);
  const practice = done.filter(match => match.spec.policies.every(policy => policy === 'practice'));
  const plannedAi = dataset.experiment.matches.filter(spec => spec.policies.every(policy => policy === 'ai')).length;
  return { done, clean, allAi, practice, plannedAi, reference: plannedAi ? clean : practice };
}

function findings(dataset: Dataset) {
  const { clean, allAi, practice, plannedAi } = statusSet(dataset);
  const deck = dataset.experiment.decks[0].name;
  const primary = estimateScore(clean, 0);
  const inclusive = estimateScore(allAi, 0);
  const baseline = estimateScore(practice, 0);
  const favored: Seat = (primary.mean ?? 0.5) >= 0.5 ? 0 : 1;
  const examples = [...clean].sort((a, b) => score(b, favored) - score(a, favored) || a.turns - b.turns);
  const baselinePairs = clean.flatMap(match => {
    const control = practice.find(result => result.spec.seed === match.spec.seed && result.spec.first === match.spec.first);
    return control ? [{ seed: match.spec.seed, value: score(match, 0) - score(control, 0) }] : [];
  });
  const pilotGap = estimate(baselinePairs);
  const scoreClass = primary.low !== undefined && primary.high !== undefined && (primary.low > 0.5 || primary.high < 0.5)
    ? 'The interval is on one side of 50%. Check repeatability and the replays before tuning.' :
    'The pilot provides limited evidence about the size or direction of the matchup edge.';
  const sensitivity = primary.mean !== undefined && inclusive.mean !== undefined && primary.mean !== inclusive.mean
    ? ` Including fallback changed the estimate by ${points(inclusive.mean - primary.mean)}.` : '';
  const slices = dataset.experiment.matches.filter(spec => spec.policies.every(policy => policy === 'ai'));
  const byOrder = seats.map(seat => {
    const planned = slices.filter(spec => spec.first === seat).length;
    const complete = allAi.filter(match => match.spec.first === seat);
    return {
      deck: dataset.experiment.decks[seat].name, incomplete: planned - complete.length, planned,
      fallback: complete.filter(fallback).length, complete: complete.length,
    };
  });
  const coverage = byOrder.map(row =>
    `${escape(row.deck)} first · ${row.incomplete}/${row.planned} incomplete, ${row.fallback}/${row.complete} completed with fallback`).join('<br>');
  const fallbackByDeck = seats.map(seat => {
    const attempts = dataset.results.filter(aiMirror).flatMap(match => match.api).filter(call => call.seat === seat);
    const games = allAi.filter(match => match.decisions.some(note => note.seat === seat && note.kind === 'fallback')).length;
    return `${escape(dataset.experiment.decks[seat].name)} pilot · ${games}/${allAi.length} completed with seat fallback, ${attempts.filter(call => call.status !== 'ok').length}/${attempts.length} API failures`;
  }).join('<br>');
  if (!plannedAi) {
    return `<ul class="findings"><li><strong>${escape(deck)} Practice mirror score</strong><br>${escape(interval(baseline, 'score'))}.
    This is the benchmark for the existing policy. ${practice.length ? 'Examples ' + logs(practice, 2) + '.' : ''}</li>
    <li><strong>First-player advantage for ${escape(deck)}</strong><br>${escape(interval(startingEdge(practice, 0), 'points'))}.</li></ul>`;
  }
  return `<ul class="findings">
<li><strong>${escape(deck)} clean AI mirror score</strong><br>${escape(interval(primary, 'score'))}. ${escape(scoreClass)}
${examples.length ? ' Examples ' + logs(examples, 2) + '.' : ''}</li>
<li><strong>Fallback sensitivity</strong><br>${escape(interval(inclusive, 'score'))} with fallback games included · ${plannedAi - allAi.length}/${plannedAi} scheduled AI mirrors incomplete.${escape(sensitivity)}
<br>${coverage}<br>${fallbackByDeck}</li>
<li><strong>Effect of the pilot</strong><br>Practice mirror score ${escape(interval(baseline, 'score'))}. Clean AI minus Practice on matching seeds and starting orders ${escape(interval(pilotGap, 'points'))}.
${pilotGap.mean !== undefined && primary.mean !== undefined && baseline.mean !== undefined &&
  (primary.mean > 0.5) !== (baseline.mean > 0.5) ? ' The favored deck changes with the pilot.' : ''}</li></ul>`;
}

function matchup(dataset: Dataset) {
  const { done, clean, allAi, practice } = statusSet(dataset);
  const groups = [
    { name: 'AI / AI · clean', rows: clean },
    { name: 'AI / AI · all completed', rows: allAi },
    { name: 'Practice / Practice', rows: practice },
    ...(['AI / Practice', 'Practice / AI'] as const).map(name => ({
      name, rows: done.filter(match => pairLabel(match.spec.policies) === name),
    })),
  ];
  const rows = groups.flatMap(group => seats.flatMap(seat => ([undefined, true, false] as const).map(first => {
    const games = group.rows.filter(game => first === undefined || (game.spec.first === seat) === first);
    const wins = games.filter(match => match.outcome?.type === 'win' && match.outcome.winnerId === players[seat]).length;
    const draws = games.filter(match => match.outcome?.type === 'draw').length;
    return [
      group.name, escape(dataset.experiment.decks[seat].name), first === undefined ? 'All' : first ? 'First' : 'Second',
      String(wins), String(games.length - wins - draws), String(draws), String(games.length),
      percent(wins, games.length), escape(interval(estimateScore(games, seat), 'score')),
    ];
  })));
  const edge = groups.slice(0, 3).flatMap(group => seats.map(seat => [
    group.name, escape(dataset.experiment.decks[seat].name), escape(interval(startingEdge(group.rows, seat), 'points')),
  ]));
  const plot = groups.slice(0, 3).flatMap(group => {
    const measure = estimateScore(group.rows, 0);
    if (measure.mean === undefined) return [];
    const dot = measure.mean * 100;
    const band = measure.low === undefined || measure.high === undefined ? '' :
      `<span class="band" style="left:${measure.low * 100}%;width:${(measure.high - measure.low) * 100}%"></span>`;
    return [`<li><span>${group.name}</span><div class="track" aria-hidden="true">${band}<span class="dot" style="left:${dot}%"></span></div>
      <span class="score">${escape(interval(measure, 'score'))}</span></li>`];
  });
  const figure = plot.length ? `<figure><figcaption>${escape(dataset.experiment.decks[0].name)} game score
    <span class="muted">· dotted line at 50%</span></figcaption><ul class="plot">${plot.join('')}</ul></figure>` : '';
  return figure + table(['Policy in deck order', 'Deck', 'Goes', 'Wins', 'Losses', 'Draws', 'Completed', 'Win rate', 'Game score and interval'], rows)
    + '<h3>First-player advantage</h3><p>Score going first minus score going second, using seeds with both starting orders. A win counts as one point and a draw as half a point.</p>'
    + table(['Policy in deck order', 'Deck', 'First-player advantage'], edge);
}

function pacing(dataset: Dataset) {
  const { reference, clean, practice, allAi, plannedAi } = statusSet(dataset);
  const groups = [
    { label: 'AI / AI · clean', games: clean }, { label: 'AI / AI · all completed', games: allAi },
    { label: 'Practice / Practice', games: practice },
  ];
  const timing = groups.map(({ label, games }) => [
    label, String(games.length), String(count(quantile(games.map(match => match.turns), 0.5))),
    String(count(quantile(games.map(match => match.turns), 0.9))),
    percent(games.filter(match => match.turns <= 6).length, games.length),
    percent(games.filter(match => match.turns >= 24).length, games.length),
  ]);
  const land = seats.flatMap(seat => [1, 2, 3, 4, 5].map(turn => {
    const eligible = reference.flatMap(match => match.landTurns).filter(row => row.seat === seat && row.turn === turn);
    return [escape(dataset.experiment.decks[seat].name), String(turn), percent(eligible.filter(row => row.missed).length, eligible.length)];
  }));
  return table(['Policy', 'Completed', 'Median turn', '90th percentile', 'By turn 6', 'Turn 24 or later'], timing)
    + `<h3>Missed land drops · ${plannedAi ? 'clean AI mirrors' : 'Practice mirrors'}</h3>`
    + '<p>A turn qualifies when its first main phase finishes and the player either played a land in that phase or still had a legal land play at the last opportunity. A qualifying turn with no land played is a miss. Turns are counted separately for each player.</p>'
    + table(['Deck', 'Player turn', 'Missed / eligible'], land);
}

function cards(dataset: Dataset) {
  const { reference, plannedAi } = statusSet(dataset);
  const rows = cardRows(dataset, reference).map(row => [
    escape(dataset.experiment.decks[row.seat].name), escape(row.name), percent(row.hand, row.available),
    percent(row.used, row.hand), String(row.casts), String(row.landPlays), String(count(row.medianFirstUse)),
    String(row.resolved), String(row.fizzled), String(row.countered), row.example ? href('#' + row.example, 'Replay') : '—',
  ]);
  return `<p>${plannedAi ? 'Clean AI mirrors' : 'Practice mirrors'}. Hand access includes opening hands. Use rate counts games in which a copy was subsequently played or cast from hand. Spell outcome counts are per cast. Some casts can remain on the stack when a game ends.</p>`
    + table(['Deck', 'Card', 'Games in hand', 'Used from hand', 'Casts', 'Land plays', 'Median first use', 'Resolved', 'Fizzled', 'Countered', 'Example'], rows);
}

function quality(dataset: Dataset) {
  const { done } = statusSet(dataset);
  const experiment = dataset.experiment;
  const attempts = dataset.results.flatMap(match => match.api);
  const statuses = new Map<string, number>();
  for (const match of dataset.results) statuses.set(match.status, (statuses.get(match.status) ?? 0) + 1);
  const input = attempts.reduce((sum, call) => sum + (call.input ?? 0), 0);
  const output = attempts.reduce((sum, call) => sum + (call.output ?? 0), 0);
  const priced = experiment.inputPerMillion !== undefined && experiment.outputPerMillion !== undefined;
  const usage = attempts.filter(call => call.input !== undefined && call.output !== undefined).length;
  const cost = priced && usage ? `$${((input * experiment.inputPerMillion! + output * experiment.outputPerMillion!) / 1e6).toFixed(4)}` : '';
  const model = [...new Set(attempts.flatMap(call => call.model ?? []))].join(', ');
  const failureType = (call: MatchResult['api'][number]) => call.httpStatus ? `HTTP ${call.httpStatus}` : call.status;
  const searches = dataset.results.flatMap(match => match.searches ?? []);
  const choices = searches.filter(search => search.legalMoves > 1);
  const explored = choices.flatMap(search => search.forecasts);
  const availableMoves = choices.reduce((sum, search) => sum + search.legalMoves, 0);
  const search = experiment.search;
  const data = [
    ['Scheduled matches', experiment.matches.length], ['Started matches', dataset.results.length], ['Completed matches', done.length],
    ['Incomplete matches', experiment.matches.length - done.length], ['Unstarted matches', experiment.matches.length - dataset.results.length],
    ...[...statuses].filter(([status]) => status !== 'completed').map(([status, n]) => [status.replaceAll('_', ' '), n]),
    ['Completed games with fallback', percent(done.filter(fallback).length, done.length)],
    ['Decision lists truncated', dataset.results.flatMap(match => match.decisions).filter(note => note.kind === 'truncated').length],
    ...(search ? [
      ['Move lists exhausted within budget', percent(searches.filter(result => !result.truncated).length, searches.length)],
      ['Decisions with engine forecasts', percent(choices.filter(result => result.forecasts.length > 0).length, choices.length)],
      ['Legal candidates given a forecast', percent(explored.length, availableMoves)],
      ['Legal candidates simulated beyond one action', percent(explored.filter(move => move.depth > 1).length, availableMoves)],
      ['Decisions with unsupported hidden state', choices.filter(result => result.skipped === 'unsupported-hidden-state').length],
      ['Unsuccessful simulation branches', choices.reduce((sum, result) => sum + (result.failedBranches ?? 0), 0)],
      ['Search budget', `${search.moveLimit} candidates · ${search.worlds} samples · ${search.depth} actions · ${search.deepMoves} deep candidates`],
    ] : []),
    ['API requests', attempts.length], ['Failed API responses', percent(attempts.filter(call => call.status !== 'ok').length, attempts.length)],
    ['API failure types', [...new Set(attempts.filter(call => call.status !== 'ok').map(failureType))]
      .map(status => `${status} (${attempts.filter(call => failureType(call) === status).length})`).join(', ')],
    ['Median API latency', attempts.length ? `${quantile(attempts.map(call => call.latencyMs), 0.5)} ms` : ''],
    ['Calls with token usage', `${usage}/${attempts.length}`], ['Reported input tokens', input], ['Reported output tokens', output],
    ['Estimated API cost for reported tokens', cost], ['Model requested', experiment.model ?? 'Practice only'],
    ['Model returned by provider', model], ['Prompt version', experiment.promptVersion], ['Revision', experiment.revision],
  ];
  return table(['Metric', 'Value'], data.map(row => row.map(escape))) + (search
    ? '<p>Forecasts use the fixed decklists and sample unknown cards independently of the live shuffle. Scripted replies and a board evaluation estimate the short-term outcome. Replay traces include the depth and terminal results for each forecast.</p>' : '');
}

function replayList(dataset: Dataset) {
  const { done, clean } = statusSet(dataset);
  const ordered = [...done].sort((a, b) => a.turns - b.turns);
  const scoreFirst = estimateScore(clean, 0).mean;
  const unexpected = scoreFirst === undefined ? [] : clean.filter(match =>
    match.outcome?.type === 'win' && match.outcome.winnerId !== players[scoreFirst >= 0.5 ? 0 : 1]);
  const samples: [string, MatchResult[]][] = [
    ['Fast finishes', ordered.slice(0, 3)],
    ['Long finishes', ordered.slice(-3).reverse()],
    ['Wins by the lower-scoring deck', unexpected.slice(0, 3)],
    ['Fallback examples', dataset.results.filter(fallback).slice(0, 3)],
    ['Incomplete examples', dataset.results.filter(match => !completed(match)).slice(0, 3)],
  ];
  const tactical = dataset.results.flatMap(match => match.commands.flatMap(command => {
    if (command.source !== 'ai') return [];
    const kind = command.phase === 'stateTurnStart' && ['keep_opening', 'mulligan'].includes(command.actionId) ? 'Opening hand' :
      command.actionId === 'declare_attackers' ? 'Attack decision' :
      command.responseOpportunity ? 'Response opportunity' : undefined;
    return kind ? [{ kind, match, command }] : [];
  }));
  const choices = seats.flatMap(seat => ['Opening hand', 'Attack decision', 'Response opportunity'].flatMap(kind =>
    tactical.filter(item => item.kind === kind && item.command.seat === seat).slice(0, 3)));
  const summaries = samples.filter(([, matches]) => matches.length).map(([label, matches]) =>
    `<li><strong>${label}</strong> ${logs(matches)}</li>`).join('');
  return '<ul>' + summaries + '</ul><h3>Decisions to review before scaling</h3>'
    + table(['Decision', 'Deck', 'Selected', 'Other offered moves', 'Replay'], choices.map(({ kind, match, command }) => [
      kind, escape(dataset.experiment.decks[command.seat].name), escape(command.description),
      escape(command.options?.filter(option => option !== command.description).join(' · ')), href('#' + match.spec.id, 'View match'),
    ]))
    + dataset.results.map(match => {
      const notable = match.commands.filter(command => command.events.length);
      const sample = notable.length > 10 ? [...notable.slice(0, 5), ...notable.slice(-5)] : notable;
      const forecasts = (match.searches ?? []).filter(search => search.forecasts.length && match.commands[search.afterCommands]?.options)
        .sort((a, b) => Number(b.forecasts.some(move => move.wins > 0 || move.losses > 0)) -
          Number(a.forecasts.some(move => move.wins > 0 || move.losses > 0))).slice(0, 3);
      return `<details id="${escape(match.spec.id)}"><summary>${escape(outcome(match, dataset))} · seed ${match.spec.seed} ·
        ${escape(dataset.experiment.decks[match.spec.first].name)} first · ${escape(pairLabel(match.spec.policies))} · turn ${match.turns}</summary>
        <p>${href(dataset.replayLink(match.spec.id), 'Download command trace')}</p>
        ${sample.length ? '<ol>' + sample.map(command => `<li>Turn ${command.turn} · ${escape(command.events.join(' · '))}</li>`).join('') + '</ol>' : ''}
        ${match.decisions.length ? '<ul>' + match.decisions.slice(0, 8).map(note => `<li>Turn ${note.turn} · ${escape(note.kind)} · ${escape(note.detail)}</li>`).join('') + '</ul>' : ''}
        ${forecasts.map(search => {
          const command = match.commands[search.afterCommands];
          return `<h3>Engine forecast · turn ${search.turn}</h3><p>Selected ${escape(command.description)}. ${search.forecasts.length}/${search.legalMoves} listed moves forecast${search.truncated ? ' · move cap reached' : ''}.</p>` +
            table(['Move', 'Score change', 'Samples', 'Max actions', 'Wins / losses / draws'], search.forecasts.slice(0, 12).map(move => [
              escape(command.options?.[move.id - 1]), String(move.score), String(move.worlds), String(move.depth),
              `${move.wins} / ${move.losses} / ${move.draws}`,
            ]));
        }).join('')}</details>`;
    }).join('');
}

export interface Comparison {
  before: Dataset;
  change: string;
  cards: string[];
}

function comparison(after: Dataset, { before, change, cards: affected }: Comparison) {
  const aligned = pairs(before.results, after.results);
  const clean = aligned.filter(pair => cleanAi(pair.before) && cleanAi(pair.after));
  const inclusive = aligned.filter(pair => aiMirror(pair.before) && completed(pair.before) && completed(pair.after));
  const practice = aligned.filter(pair => pair.before.spec.policies.every(policy => policy === 'practice') && completed(pair.before) && completed(pair.after));
  const groups = [{ label: 'AI / AI · clean on both', matches: clean }, { label: 'AI / AI · all completed', matches: inclusive }, { label: 'Practice / Practice', matches: practice }];
  const scoreRows = groups.flatMap(({ label, matches }) => seats.flatMap(seat => ([undefined, true, false] as const).map(first => {
    const games = matches.filter(pair => first === undefined || (pair.after.spec.first === seat) === first);
    const changeScore = estimate(games.map(pair => ({ seed: pair.after.spec.seed, value: score(pair.after, seat) - score(pair.before, seat) })));
    const beforeScore = estimateScore(games.map(pair => pair.before), seat);
    const afterScore = estimateScore(games.map(pair => pair.after), seat);
    return [
      label, escape(after.experiment.decks[seat].name), first === undefined ? 'All' : first ? 'First' : 'Second',
      beforeScore.mean === undefined ? '—' : percent(beforeScore.mean * beforeScore.n, beforeScore.n),
      afterScore.mean === undefined ? '—' : percent(afterScore.mean * afterScore.n, afterScore.n),
      escape(interval(changeScore, 'points')),
    ];
  })));
  const timing = groups.map(({ label, matches }) => [
    label, String(count(quantile(matches.map(pair => pair.before.turns), 0.5))), String(count(quantile(matches.map(pair => pair.after.turns), 0.5))),
    escape(interval(estimate(matches.map(pair => ({ seed: pair.after.spec.seed, value: pair.after.turns - pair.before.turns }))), 'turns')),
  ]);
  const reference = after.experiment.matches.some(spec => spec.policies.every(policy => policy === 'ai')) ? clean : practice;
  const oldCards = cardRows(before, reference.map(pair => pair.before));
  const usage = cardRows(after, reference.map(pair => pair.after)).filter(row => !affected.length || affected.includes(row.id)).map(row => {
    const prior = oldCards.find(card => card.seat === row.seat && card.id === row.id);
    return [
      escape(after.experiment.decks[row.seat].name), escape(row.name), percent(prior?.hand ?? 0, prior?.available ?? reference.length),
      percent(row.hand, row.available), percent(prior?.used ?? 0, prior?.hand ?? 0), percent(row.used, row.hand),
      prior?.example ? href(before.replayLink(prior.example), 'Before') : '—',
      row.example ? href('#' + row.example, 'After') : '—',
    ];
  });
  const flips = reference.filter(pair => pair.before.outcome?.type === 'win' && pair.after.outcome?.type === 'win' &&
    pair.before.outcome.winnerId !== pair.after.outcome.winnerId);
  const links = (rows: typeof reference) => rows.map(pair => [
    String(pair.before.spec.seed), escape(after.experiment.decks[pair.after.spec.first].name),
    escape(outcome(pair.before, before)), escape(outcome(pair.after, after)),
    href(before.replayLink(pair.before.spec.id), 'Before trace'), href('#' + pair.after.spec.id, 'After replay'),
  ]);
  const headers = ['Seed', 'First player', 'Before', 'After', 'Before trace', 'After replay'];
  const pairedEffect = estimate(reference.map(pair => ({
    seed: pair.after.spec.seed, value: score(pair.after, 0) - score(pair.before, 0),
  })));
  const models = (dataset: Dataset) => [...new Set(dataset.results.flatMap(match => match.api.flatMap(call => call.model ?? [])))].sort().join(', ');
  const oldModels = models(before);
  const newModels = models(after);
  const modelNote = oldModels && newModels && oldModels !== newModels ?
    `<p><strong>Provider model changed.</strong> Before ${escape(oldModels)}. After ${escape(newModels)}.</p>` : '';
  return `<section id="comparison"><h2>Before and after</h2><p><strong>Change</strong> ${escape(change)}</p>
    <p><strong>${escape(after.experiment.decks[0].name)} paired score change</strong> ${escape(interval(pairedEffect, 'points'))}.</p>
    <p>${reference.length}/${after.experiment.matches.length} scheduled games qualify for the primary paired comparison.
    ${before.experiment.matches.length - before.results.filter(completed).length} incomplete before ·
    ${after.experiment.matches.length - after.results.filter(completed).length} incomplete after.
    Each interval resamples whole matching seeds. The baseline and comparison use separate engine and model runs.</p>${modelNote}
    ${table(['Policy', 'Deck', 'Goes', 'Before score', 'After score', 'Paired change'], scoreRows)}
    <h3>Turn length</h3>${table(['Policy', 'Before median', 'After median', 'Paired mean change'], timing)}
    <h3>Card usage on paired games</h3>${table(['Deck', 'Card', 'In hand before', 'In hand after', 'Used before', 'Used after', 'Before example', 'After example'], usage)}
    <h3>Winner changed · ${flips.length}/${reference.length} pairs</h3>${table(headers, links(flips.slice(0, 12)))}
    <details><summary>All primary seed pairs</summary>${table(headers, links(reference))}</details>
    <details><summary>Before run quality and cost</summary>${quality(before)}</details></section>`;
}

const css = `
:root{color-scheme:light;--paper:#f5f4ee;--surface:#fffefa;--ink:#182d2a;--muted:#4b625c;--line:#cfd8ce;--accent:#07594a}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,sans-serif}
main{width:min(1180px,calc(100% - 38px));margin:0 auto 64px}header{padding:46px 0 26px;border-bottom:1px solid var(--line)}
h1,h2,h3{line-height:1.2;margin:0 0 .55em}h1{font:700 clamp(2.3rem,6vw,4.3rem)/1.04 Georgia,serif;letter-spacing:-.04em}
h2{font:700 2rem/1.15 Georgia,serif}h3{margin-top:1.3rem;font-size:1.07rem}p{margin:.5rem 0 1rem}a{color:var(--accent);text-underline-offset:.2em}
nav{display:flex;flex-wrap:wrap;gap:.55rem 1rem;margin-top:1.2rem}section{margin:28px 0;padding:24px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
.table-wrap{overflow:auto;margin-top:.75rem}table{border-collapse:collapse;width:100%;font-size:.875rem;font-variant-numeric:tabular-nums}
th,td{padding:.52rem .65rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}th{background:#e3eee6;color:#183f35}
tr:last-child td{border-bottom:0}.findings{margin:0;padding:0;list-style:none}.findings li{margin:.6rem 0;padding:.8rem 1rem;border-left:3px solid #21816a;background:#eff6ef}
details{border-bottom:1px solid var(--line);padding:.55rem 0}details:target{background:#e1f3e6}summary{cursor:pointer;overflow-wrap:anywhere}
figure{margin:1rem 0 1.3rem;padding:1rem;background:#eff6ef;border-radius:8px}figcaption{font-weight:650}
.plot{list-style:none;padding:0;margin:.7rem 0 0}.plot li{display:grid;grid-template-columns:minmax(155px,1fr) minmax(90px,1.25fr) minmax(130px,1.4fr);align-items:center;gap:.75rem;margin:.5rem 0;font-size:.875rem}
.track{position:relative;height:14px;background:#d9e8df;border-radius:12px;margin:0 7px}
.track:before{content:'';position:absolute;inset:0 auto 0 50%;border-left:2px dotted #416e61}
.band{position:absolute;top:6px;height:2px;background:#07594a}.dot{position:absolute;top:2px;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:#07594a}
.muted,header p{color:var(--muted)}footer{color:var(--muted);font-size:.88rem}
@media(max-width:600px){section{padding:15px}main{width:calc(100% - 20px)}.plot li{grid-template-columns:1fr 1fr}.score{grid-column:1/-1}}
`;

export function renderReport(dataset: Dataset, related?: Comparison) {
  const { decks, createdAt } = dataset.experiment;
  const sections = [
    ['findings', 'Findings', findings(dataset)], ['matchups', 'Matchup balance', matchup(dataset)],
    ['pacing', 'Pacing and mana', pacing(dataset)], ['cards', 'Card usage', cards(dataset)],
    ['replays', 'Replays', replayList(dataset)], ['quality', 'Run quality and cost', quality(dataset)],
  ];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Card game balance report</title><style>${css}</style><main><header><h1>Balance report</h1>
    <p>${escape(decks[0].name)} vs. ${escape(decks[1].name)} · ${escape(createdAt)}</p><nav aria-label="Report sections">
    ${related ? href('#comparison', 'Before and after') : ''}${sections.map(([id, label]) => href('#' + id, label)).join('')}
    ${href('matches.csv', 'Match CSV')}${href('card-usage.csv', 'Card CSV')}${href('manifest.json', 'Run manifest')}</nav></header>
    ${related ? comparison(dataset, related) : ''}
    ${sections.map(([id, label, content]) => `<section id="${id}"><h2>${label}</h2>${content}</section>`).join('')}
    <footer>Intervals summarize sampling variation across shuffle seeds. The selected pilot, supported moves, tested decks, and incomplete games limit what these results say about wider play.</footer></main>
    <script>
    function openReplay() {
      const target = document.getElementById(location.hash.slice(1));
      if (target instanceof HTMLDetailsElement) target.open = true;
    }
    window.addEventListener('hashchange', openReplay);
    openReplay();
    </script></html>`;
}

function csv(rows: (string | number | boolean | undefined)[][]) {
  const quote = (value: string | number | boolean | undefined) => {
    if (value === undefined) return '';
    if (typeof value !== 'string') return String(value);
    const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

export function matchCsv(dataset: Dataset) {
  const found = new Map(dataset.results.map(match => [match.spec.id, match]));
  return csv([
    ['match_id', 'seed', 'first_deck', 'deck_a', 'deck_b', 'policy_a', 'policy_b', 'status', 'winner_deck', 'draw', 'turns', 'fallback', 'truncated_decisions', 'api_calls', 'input_tokens_reported', 'output_tokens_reported', 'search_decisions', 'legal_moves_listed', 'moves_forecast', 'moves_deeper_than_one_action', 'replay'],
    ...dataset.experiment.matches.map(spec => {
      const result = found.get(spec.id);
      const winner = result?.outcome?.type === 'win' ? result.outcome.winnerId === players[0] ? 0 : 1 : undefined;
      return [
        spec.id, spec.seed, dataset.experiment.decks[spec.first].id, ...dataset.experiment.decks.map(deck => deck.id),
        ...spec.policies, result?.status ?? 'not_started', winner === undefined ? undefined : dataset.experiment.decks[winner].id,
        result?.outcome ? result.outcome.type === 'draw' : undefined, result?.turns, result && fallback(result),
        result?.decisions.filter(note => note.kind === 'truncated').length, result?.api.length,
        result?.api.reduce((sum, call) => sum + (call.input ?? 0), 0), result?.api.reduce((sum, call) => sum + (call.output ?? 0), 0),
        result?.searches?.length, result?.searches?.reduce((sum, search) => sum + search.legalMoves, 0),
        result?.searches?.reduce((sum, search) => sum + search.forecasts.length, 0),
        result?.searches?.reduce((sum, search) => sum + search.forecasts.filter(move => move.depth > 1).length, 0),
        result ? dataset.replayLink(spec.id) : undefined,
      ];
    }),
  ]);
}

export function cardCsv(dataset: Dataset) {
  return csv([
    ['match_id', 'deck', 'policy', 'status', 'fallback', 'card_id', 'card_name', 'reached_hand', 'used_from_hand', 'casts', 'land_plays', 'first_use_turn', 'resolved', 'fizzled', 'countered'],
    ...dataset.results.flatMap(match => match.cardUsage.map(card => [
      match.spec.id, dataset.experiment.decks[card.seat].id, match.spec.policies[card.seat], match.status, fallback(match),
      card.id, card.name, card.reachedHand, card.usedFromHand, card.casts, card.landPlays, card.firstUse,
      card.resolved, card.fizzled, card.countered,
    ])),
  ]);
}
