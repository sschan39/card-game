import { GameEngine } from '@card-game/engine/engine/game-engine';
import { executeBoundMatchCommand } from '@card-game/engine/engine/match-transition';
import { createRoom, joinRoom } from '../../apps/server/src/rooms/room-factory';
import { resolveOpeningDecks } from '../../apps/server/src/rooms/opening-decks';
import { scenarioRandom } from '../../apps/server/src/scenarios/scenario-setup';
import { decodeActionOptions } from '../../apps/server/src/projection/action-input';
import { simplePracticePolicy, type PracticeCommand } from '../../apps/server/src/rooms/practice-policy';
import type { ModelPilot } from './api';
import { encodeDecision } from './moves';
import { matchMetrics } from './metrics';
import { actingSeat, balanceView, sha256 } from './position';
import { forecastMoves } from './lookahead';
import { players, seats, type CommandTrace, type Deck, type Experiment, type MatchResult, type MatchSpec, type Seat } from './types';

export function schedule(seeds: number[], practiceOnly: boolean): MatchSpec[] {
  const matches: MatchSpec[] = [];
  for (const seed of seeds) {
    const pairs = practiceOnly ? [['practice', 'practice']] as const : [
      ['practice', 'practice'], ['ai', 'ai'], ['ai', 'practice'], ['practice', 'ai'],
    ] as const;
    for (const pair of pairs) {
      for (const first of seats) matches.push({
        seed, first, policies: [...pair], id: `s${seed}-${pair.join('-')}-first-${players[first]}`,
      });
    }
  }
  return matches;
}

function start(spec: MatchSpec, decks: [Deck, Deck], rules: Experiment['rules']) {
  const id = `balance-${spec.seed}`;
  const lobby = createRoom(id, players[0], decks[0].cards, {
    setup: { ...rules, developmentDeck: [], shuffleDevelopmentDeck: false },
    debugMode: 'off',
  });
  joinRoom(lobby, players[1], decks[1].cards);
  let sequence = 0;
  const engine = new GameEngine(lobby.room, {
    random: scenarioRandom(spec.seed),
    uuid: () => {
      const value = sha256(`${id}/${++sequence}`);
      return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-8${value.slice(17, 20)}-${value.slice(20, 32)}`;
    },
  });
  engine.initRoom();
  try {
    engine.startMatch(players[spec.first], resolveOpeningDecks(lobby.room, lobby.setup));
  } catch (error) {
    engine.dispose();
    throw error;
  }
  return engine;
}

export async function playMatch(
  experiment: Experiment,
  spec: MatchSpec,
  signal: AbortSignal,
  pilot?: ModelPilot,
): Promise<MatchResult> {
  const metrics = matchMetrics();
  const result: MatchResult = {
    spec, status: 'stall', turns: 0, commands: [], decisions: [], api: [], cardUsage: [], landTurns: metrics.landTurns,
    searches: [],
  };
  let engine: GameEngine | undefined;
  const note = (seat: Seat, kind: 'fallback' | 'truncated' | 'failed', detail: string) => {
    const room = engine?.roomState;
    result.decisions.push({
      afterCommands: result.commands.length, seat, turn: room?.turnNumber ?? 0,
      phase: room?.phase ?? 'setup', kind, detail,
    });
  };
  try {
    const active = engine = start(spec, experiment.decks, experiment.rules);
    metrics.collect(active.drainEventBatches());
    const skippedCasts = new Set<string>();
    const redirected = new Set<string>();
    for (let i = 0; i < experiment.actionLimit; i++) {
      // Yield even in long local-only matches so cancellation and concurrent API requests can proceed.
      if (i % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
      if (signal.aborted) {
        result.status = 'interrupted';
        break;
      }
      const room = active.roomState;
      if (room.outcome) break;
      const seat = actingSeat(room);
      if (seat === undefined) {
        note(0, 'failed', 'The engine supplied no player to act.');
        break;
      }
      const id = players[seat];
      const view = balanceView(room, id);
      metrics.observe(view);
      const continuation = room.pendingChoice?.continuation;
      const castKey = (card: string) => `${id}/${room.turnNumber}/${room.phase}/${card}`;
      const canTry = (command: PracticeCommand) => command.actionId !== 'cast_spell' ||
        typeof command.data.cardUuid !== 'string' || !skippedCasts.has(castKey(command.data.cardUuid));
      const tryCommand = (command: PracticeCommand, source: CommandTrace['source'], description = command.actionId) => {
        if (!canTry(command)) return false;
        const data = decodeActionOptions({ roomId: room.roomId, ...command }, room, id);
        // Match Practice Bot's loop guard for effects that can repeatedly redirect the same spell.
        const trigger = continuation?.type === 'resolution' && continuation.stackObj.type === 'triggered' ? continuation.stackObj : undefined;
        const targeting = trigger?.triggeringEvent?.eventId === 'PERMANENT_TARGETED' ? trigger.triggeringEvent.payload : undefined;
        const redirectKey = continuation?.type === 'resolution' &&
          trigger?.effects[continuation.effectIndex]?.action === 'REDIRECT_STACK_TARGET' &&
          typeof targeting?.stackUuid === 'string' && command.actionId === 'choose' &&
          Array.isArray(data.choices) && data.choices.includes('yes')
          ? JSON.stringify([trigger.source.uuid, trigger.source.state.zoneRevision, targeting.stackUuid, targeting.groupId]) : undefined;
        if (redirectKey && redirected.has(redirectKey)) return false;
        const inspection = active.inspectPlayerAction(id, command.actionId, data);
        if (inspection.kind !== 'ready' && inspection.kind !== 'input') return false;
        const next = executeBoundMatchCommand(active, { playerId: id, actionId: command.actionId, data });
        if (!next.result.success || next.room === room) {
          if (next.room !== room) throw new Error('An engine-rejected action changed the room.');
          return false;
        }
        if (redirectKey) redirected.add(redirectKey);
        const cancelled = continuation?.type === 'action' && continuation.actionId === 'cast_spell' ? continuation.data.cardUuid : undefined;
        if (data.cancel && typeof cancelled === 'string') skippedCasts.add(castKey(cancelled));
        result.commands.push({
          seat, actionId: command.actionId, data, turn: room.turnNumber ?? 1, phase: room.phase, source,
          description, events: metrics.collect(next.batches),
        });
        return true;
      };

      const practice = (source: 'practice' | 'fallback') => {
        let attempts = 0;
        for (const command of simplePracticePolicy(view)) {
          if (++attempts > 128) break;
          if (tryCommand(command, source)) return true;
        }
        return false;
      };

      if (spec.policies[seat] === 'practice') {
        if (practice('practice')) continue;
      } else {
        const prepared = new Map<PracticeCommand, PracticeCommand>();
        const decision = encodeDecision(view, command => {
          if (!canTry(command)) return false;
          const data = decodeActionOptions({ roomId: room.roomId, ...command }, room, id);
          const inspection = active.inspectPlayerAction(id, command.actionId, data);
          if (inspection.kind !== 'ready' && inspection.kind !== 'input') return false;
          prepared.set(command, { actionId: command.actionId, data });
          return true;
        }, experiment.search?.moveLimit);
        if (decision.truncated) note(seat, 'truncated', 'Move enumeration reached its generation or numeric range limit.');
        const search = {
          seat, turn: room.turnNumber ?? 0, afterCommands: result.commands.length,
          legalMoves: decision.candidates.length, truncated: decision.truncated,
        };
        let reason = 'No playable move was generated.';
        if (decision.candidates.length === 1) {
          result.searches!.push({ ...search, forecasts: [], skipped: 'forced' });
          const [candidate] = decision.candidates;
          if (tryCommand(candidate.command, 'forced', candidate.label)) continue;
          reason = 'The sole generated move was rejected by the engine.';
        } else if (decision.candidates.length > 1) {
          if (!pilot) throw new Error('No model configured for an AI seat.');
          const settings = experiment.search;
          const forecast = settings?.depth ? await forecastMoves(
            room, view, experiment.decks, seat, result.commands.length,
            decision.candidates.map(candidate => prepared.get(candidate.command)!), settings, signal,
          ) : undefined;
          result.searches!.push({
            ...search, forecasts: forecast?.forecasts ?? [], failedBranches: forecast?.failedBranches,
            skipped: forecast ? forecast.unsupported ? 'unsupported-hidden-state' : undefined : 'disabled',
          });
          if (signal.aborted) {
            result.status = 'interrupted';
            break;
          }
          const answer = await pilot.choose({
            ...decision.body,
            engineLookahead: decision.truncated || forecast?.forecasts.length ? {
              forecasts: forecast?.forecasts ?? [], candidatesTruncated: decision.truncated,
            } : undefined,
          });
          if (answer.kind === 'budget') {
            result.status = signal.aborted ? 'interrupted' : 'request_cap';
            break;
          }
          result.api.push({ ...answer.attempt, seat });
          if (signal.aborted) {
            result.status = 'interrupted';
            break;
          }
          const chosen = decision.candidates[(answer.id ?? 0) - 1];
          if (chosen && tryCommand(chosen.command, 'ai', chosen.label)) {
            const trace = result.commands.at(-1)!;
            trace.options = decision.candidates.map(candidate => candidate.label);
            trace.responseOpportunity = !view.pendingChoice && (view.stack.length > 0 || view.activeTurnPlayerId !== id) &&
              decision.candidates.some(candidate => ['cast_spell', 'activate_ability'].includes(candidate.command.actionId));
            continue;
          }
          reason = chosen ? 'The model-selected move was rejected by the engine.' :
            `Model response: ${answer.attempt.status}${answer.attempt.httpStatus ? ' ' + answer.attempt.httpStatus : ''}.`;
        } else {
          result.searches!.push({ ...search, forecasts: [], skipped: 'no-legal-move' });
        }
        note(seat, 'fallback', reason);
        if (practice('fallback')) continue;
        if (decision.candidates.some(candidate => tryCommand(candidate.command, 'fallback', candidate.label))) continue;
      }

      note(seat, 'failed', 'The policy could not advance the game.');
      break;
    }
    if (active.roomState.outcome) {
      result.status = 'completed';
      result.outcome = active.roomState.outcome;
    } else if (result.commands.length >= experiment.actionLimit) {
      result.status = 'action_limit';
    }
  } catch (error) {
    result.status = 'engine_error';
    note(0, 'failed', error instanceof Error ? error.message : 'Unrecognized engine error.');
  } finally {
    if (engine) {
      result.turns = engine.roomState.turnNumber ?? 0;
      result.finalHash = sha256(JSON.stringify(engine.roomState));
      engine.dispose();
    }
    result.cardUsage = metrics.cardUsage();
  }
  return result;
}

export function replayMatch(experiment: Experiment, original: MatchResult) {
  const engine = start(original.spec, experiment.decks, experiment.rules);
  try {
    engine.drainEventBatches();
    for (const command of original.commands) {
      const next = executeBoundMatchCommand(engine, {
        playerId: players[command.seat], actionId: command.actionId, data: command.data,
      });
      if (!next.result.success) throw new Error(`Replay rejected ${command.actionId} on turn ${command.turn}.`);
    }
    const finalHash = sha256(JSON.stringify(engine.roomState));
    if (finalHash !== original.finalHash || JSON.stringify(engine.roomState.outcome) !== JSON.stringify(original.outcome)) {
      throw new Error('Replay did not reproduce the saved state and outcome. Use the original game build and card catalog.');
    }
    return engine.roomState.outcome;
  } finally {
    engine.dispose();
  }
}
