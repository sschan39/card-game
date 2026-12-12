import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineDiagnostics } from '@card-game/engine/shared/diagnostic-settings';
import { GameEngine } from '@card-game/engine/engine/game-engine';
import { buildPlayerView } from '@server/projection/view-builder';
import { buildScenarioRoom } from '@server/scenarios/scenario-setup';
import { createModelPilot, promptVersion } from '../../tools/balance/api';
import { forecastMoves, sampledWorlds } from '../../tools/balance/lookahead';
import { playMatch, replayMatch, schedule } from '../../tools/balance/match';
import { encodeDecision } from '../../tools/balance/moves';
import { cardCsv, matchCsv, renderReport } from '../../tools/balance/report';
import { startingEdge, type Dataset } from '../../tools/balance/stats';
import type { Experiment, MatchResult } from '../../tools/balance/types';
import { executeBoundMatchCommand } from '@card-game/engine/engine/match-transition';

const makeExperiment = (practice = true): Experiment => ({
  version: 1, createdAt: '2026-12-12', revision: 'test', buildHash: 'test',
  decks: [
    { id: 'red', name: 'Fire & Heat', cards: ['broken-fireball', ...Array<string>(7).fill('land-red')] },
    { id: 'other', name: 'Other', cards: Array<string>(8).fill('land-red') },
  ],
  rules: {
    startingLife: 4, openingHandSize: 5, openingMulligan: !practice,
    firstPlayerDrawsOnFirstTurn: true, landPlaysPerTurn: 1,
  },
  matches: schedule([21], practice), promptVersion, requestCap: 100, concurrency: 1, actionLimit: 400,
});

const arrange = (experiment: Experiment, results: MatchResult[]): Dataset =>
  ({ experiment, results, replayLink: id => 'matches/' + id + '.json' });

describe('standalone balance tool', () => {
  const logging = { ...engineDiagnostics.logging };
  beforeEach(() => {
    engineDiagnostics.logging.actions = false;
    engineDiagnostics.logging.appliedEvents = false;
  });
  afterEach(() => {
    Object.assign(engineDiagnostics.logging, logging);
    vi.unstubAllGlobals();
  });

  it('balances the two starting orders and all policy assignments', () => {
    const specs = schedule([1, 2], false);
    expect(specs).toHaveLength(16);
    for (const first of [0, 1]) {
      const patterns = specs.filter(spec => spec.seed === 1 && spec.first === first).map(spec => spec.policies.join('/'));
      expect(patterns).toEqual(['practice/practice', 'ai/ai', 'ai/practice', 'practice/ai']);
    }
  });

  it('finishes and replays a local match with land and spell statistics', async () => {
    const experiment = makeExperiment();
    const result = await playMatch(experiment, experiment.matches[0], new AbortController().signal);
    expect(result.status).toBe('completed');
    expect(result.api).toHaveLength(0);
    expect(replayMatch(experiment, result)).toEqual(result.outcome);
    expect(result.landTurns.some(turn => !turn.missed)).toBe(true);
    expect(result.cardUsage).toContainEqual(expect.objectContaining({ id: 'land-red', reachedHand: true, usedFromHand: true }));
    expect(result.cardUsage).toContainEqual(expect.objectContaining({ id: 'broken-fireball', casts: 1, resolved: 1 }));
    const data = arrange(experiment, [result]);
    expect(matchCsv(data)).toContain('"not_started"');
    expect(cardCsv(data)).toContain('"broken-fireball"');
    const html = renderReport(data);
    expect(html).toContain('Fire &amp; Heat');
    expect(html).toContain('Unstarted matches</td><td>1');
    expect(html).toContain('API requests</td><td>0');
  });

  it('encodes equivalent decisions when hidden hand and library cards are changed', () => {
    const makeView = (hidden: string) => {
      let sequence = 0;
      const card = (cardId: string) => ({ cardId, quantity: 1 });
      const room = buildScenarioRoom('privacy', ['a', 'b'], {
        firstPlayer: 0, openingHandSize: 0, shuffle: 'fixed', seed: 1,
        players: [
          { life: 20, hand: [card('broken-fireball')], battlefield: [card('land-red')], library: [card(hidden)], graveyard: [] },
          { life: 20, hand: [card(hidden)], battlefield: [], library: [card(hidden)], graveyard: [] },
        ],
      }, { uuid: () => 'private-' + ++sequence, random: () => 0.5 });
      const engine = new GameEngine(room);
      try {
        expect(buildPlayerView(engine.roomState, 'a').players.b.hand).toEqual([]);
        return encodeDecision(buildPlayerView(engine.roomState, 'a')).body;
      } finally {
        engine.dispose();
      }
    };
    const payload = makeView('ice-ridge-lord');
    expect(payload).toEqual(makeView('far-north-dragon-emperor-arthur'));
    expect(JSON.stringify(payload)).not.toContain('private-');
    expect(payload.moves.some(move => move.action === 'Pass priority')).toBe(true);
    expect(payload.moves.length).toBeGreaterThan(1);
  });

  it('records invalid model answers and returns a replayable partial match at the shared request cap', async () => {
    const experiment = makeExperiment(false);
    const spec = experiment.matches.find(match => match.policies.every(policy => policy === 'ai'))!;
    const controller = new AbortController();
    const server = vi.fn(async (_url: string, options: RequestInit) => {
      const payload = JSON.parse(String(options.body));
      expect(payload.model).toBe('test-model');
      const position = JSON.parse(payload.messages[1].content);
      expect(position.moves).toContainEqual(expect.objectContaining({ action: 'Keep the opening hand' }));
      return Response.json({
        model: 'fixture-pinned', choices: [{ message: { content: '{"id":999}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 7 },
      });
    });
    vi.stubGlobal('fetch', server);
    const pilot = createModelPilot({ model: 'test-model', url: 'http://localhost/chat/completions' }, 1, controller.signal);
    const result = await playMatch(experiment, spec, controller.signal, pilot);
    expect(server).toHaveBeenCalledOnce();
    expect(result.status).toBe('request_cap');
    expect(result.outcome).toBeUndefined();
    expect(result.commands[0]).toMatchObject({ actionId: 'keep_opening', source: 'fallback' });
    expect(result.api[0]).toMatchObject({ status: 'invalid', input: 100, output: 7, model: 'fixture-pinned' });
    expect(replayMatch(experiment, result)).toBeUndefined();
    const html = renderReport(arrange(experiment, [result]));
    expect(html).toContain('Incomplete matches</td><td>8');
    expect(html).toContain('API requests</td><td>1');
  });

  it('commits a valid model choice for each seat and preserves the offered options', async () => {
    const experiment = {
      ...makeExperiment(false), actionLimit: 2, search: { moveLimit: 128, depth: 2, worlds: 2, deepMoves: 8 },
    };
    const spec = experiment.matches.find(match => match.policies.every(policy => policy === 'ai'))!;
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      const decision = JSON.parse(body.messages[1].content);
      expect(decision.engineLookahead?.forecasts).toHaveLength(2);
      expect(decision.engineLookahead.forecasts.every((entry: { worlds: number }) => entry.worlds === 2)).toBe(true);
      const move = decision.moves.find((move: { action: string }) => move.action === 'Keep the opening hand');
      return Response.json({ choices: [{ message: { content: JSON.stringify({ id: move.id }) } }] });
    }));
    const pilot = createModelPilot({ model: 'test-model', url: 'http://localhost/chat/completions' }, 2, controller.signal);
    const result = await playMatch(experiment, spec, controller.signal, pilot);
    expect(result.status).toBe('action_limit');
    expect(result.decisions).toEqual([]);
    expect(result.commands).toMatchObject([0, 1].map(seat => ({
      seat, source: 'ai', actionId: 'keep_opening', options: ['Keep the opening hand', 'Redraw the opening hand'],
    })));
    expect(renderReport(arrange(experiment, [result]))).toContain('Legal candidates given a forecast</td><td>100.0% (4/4)');
  });

  it('covers all subsets of five attackers and mixed assignments of three blockers', () => {
    const pile = (quantity: number) => [{ cardId: 'musketeer-infantry', quantity }];
    let sequence = 0;
    const room = buildScenarioRoom('combat-search', ['a', 'b'], {
      firstPlayer: 0, openingHandSize: 0, shuffle: 'fixed', seed: 1,
      players: [
        { life: 20, hand: [], battlefield: pile(5), library: [], graveyard: [] },
        { life: 20, hand: [], battlefield: pile(3), library: [], graveyard: [] },
      ],
    }, { uuid: () => 'fixture-' + ++sequence, random: () => 0.5 });
    const engine = new GameEngine({ ...room, phase: 'declareAttackersStep', priorityPlayerId: null });
    engine.initRoom();
    try {
      const view = buildPlayerView(engine.roomState, 'a');
      const attacks = encodeDecision(view);
      expect(attacks.candidates).toHaveLength(32);
      expect(attacks.truncated).toBe(false);
      expect(encodeDecision(view, undefined, 5)).toMatchObject({ truncated: true });
      const pair = attacks.candidates.find(candidate => (candidate.command.data.attackers as unknown[]).length === 2)!;
      const attack = executeBoundMatchCommand(engine, { playerId: 'a', ...pair.command });
      expect(attack.result.success).toBe(true);
      executeBoundMatchCommand(engine, { playerId: 'a', actionId: 'pass_priority', data: {} });
      executeBoundMatchCommand(engine, { playerId: 'b', actionId: 'pass_priority', data: {} });
      const blocks = encodeDecision(buildPlayerView(engine.roomState, 'b'));
      expect(blocks.candidates).toHaveLength(27);
      expect(blocks.candidates.some(candidate => {
        const assignments = candidate.command.data.assignments as { blockerUuids: string[] }[];
        return assignments.length === 2 && assignments.some(assignment => assignment.blockerUuids.length === 2);
      })).toBe(true);
    } finally {
      engine.dispose();
    }
  });

  it('forecasts lethal in cloned worlds and never reads the live hidden card assignments', async () => {
    const deck: Experiment['decks'] = [
      { id: 'red', name: 'Red', cards: ['broken-fireball', 'land-red'] },
      { id: 'other', name: 'Other', cards: ['aurora-northland', 'winter-drake'] },
    ];
    const card = (cardId: string) => ({ cardId, quantity: 1 });
    const position = (swap: boolean) => {
      let sequence = 0;
      const room = buildScenarioRoom('forecast', ['a', 'b'], {
        firstPlayer: 0, openingHandSize: 0, shuffle: 'fixed', seed: 1,
        players: [
          { life: 20, hand: [card('broken-fireball')], library: [card('land-red')], battlefield: [], graveyard: [] },
          { life: 3, hand: [card(swap ? 'winter-drake' : 'aurora-northland')],
            library: [card(swap ? 'aurora-northland' : 'winter-drake')], battlefield: [], graveyard: [] },
        ],
      }, { uuid: () => 'live-forecast-' + ++sequence, random: () => 0.5 });
      room.players.a.mana.red = 1;
      return room;
    };
    const original = position(false);
    const snapshot = JSON.stringify(original);
    const altered = position(true);
    const view = buildPlayerView(original, 'a');
    const otherView = buildPlayerView(altered, 'a');
    const worlds = sampledWorlds(original, view, deck, 0, 0, 2);
    expect(worlds).toBeDefined();
    expect(worlds).toEqual(sampledWorlds(altered, otherView, deck, 0, 0, 2));
    expect(JSON.stringify(worlds)).not.toContain(original.players.b.hand[0].uuid);
    const commands = encodeDecision(view).candidates.map(candidate => candidate.command);
    const castId = commands.findIndex(command => command.actionId === 'cast_spell') + 1;
    const search = { moveLimit: 128, depth: 6, worlds: 2, deepMoves: 8 };
    const result = await forecastMoves(original, view, deck, 0, 0, commands, search, new AbortController().signal);
    expect(result.failedBranches).toBe(0);
    expect(result.forecasts.find(move => move.id === castId)).toMatchObject({ wins: 2, depth: expect.any(Number) });
    expect(result.forecasts[0].wins).toBe(0);
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('reports that a sampled opponent response can stop apparent lethal', async () => {
    const card = (cardId: string) => ({ cardId, quantity: 1 });
    let counter = 0;
    const room = buildScenarioRoom('response-forecast', ['a', 'b'], {
      firstPlayer: 0, openingHandSize: 0, shuffle: 'fixed', seed: 1,
      players: [
        { life: 20, hand: [card('broken-fireball')], library: [card('land-red')], battlefield: [], graveyard: [] },
        { life: 3, hand: [card('counterspell-fixture')], library: [], battlefield: [], graveyard: [] },
      ],
    }, { uuid: () => 'response-' + ++counter, random: () => 0.5 });
    room.players.a.mana.red = 1;
    room.players.b.mana.blue = 2;
    const decks: Experiment['decks'] = [
      { id: 'red', name: 'Red', cards: ['broken-fireball', 'land-red'] },
      { id: 'blue', name: 'Blue', cards: ['counterspell-fixture'] },
    ];
    const view = buildPlayerView(room, 'a');
    const cast = encodeDecision(view).candidates.find(candidate => candidate.command.actionId === 'cast_spell')!.command;
    const forecast = await forecastMoves(room, view, decks, 0, 0, [cast], {
      moveLimit: 128, depth: 8, worlds: 2, deepMoves: 8,
    }, new AbortController().signal);
    expect(forecast.failedBranches).toBe(0);
    expect(forecast.forecasts).toMatchObject([{ id: 1, worlds: 2, wins: 1 }]);
  });

  it('uses both starting orders per seed and links paired winners in a comparison', () => {
    const experiment = makeExperiment(false);
    const [first, second] = experiment.matches.filter(spec => spec.policies.every(policy => policy === 'ai'));
    const match = (spec: typeof first, winnerId: 'a' | 'b'): MatchResult => ({
      spec, status: 'completed', outcome: { type: 'win', winnerId, losses: [] },
      turns: 12, cardUsage: [], landTurns: [], commands: [], decisions: [], api: [],
    });
    const before = arrange(experiment, [match(first, 'a'), match(second, 'b')]);
    const after = arrange(experiment, [match(first, 'b'), match(second, 'b')]);
    expect(startingEdge(before.results, 0)).toMatchObject({ mean: 1, n: 1, seeds: 1 });
    const html = renderReport(after, { before, change: 'Modified <card>', cards: ['broken-fireball'] });
    expect(html).toContain('Winner changed · 1/2 pairs');
    expect(html).toContain('Modified &lt;card&gt;');
    expect(html).toContain('matches/' + first.id + '.json');
  });
});
