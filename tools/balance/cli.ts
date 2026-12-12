import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { validateDeck, type DeckInput } from '@card-game/protocol';
import { engineDiagnostics } from '@card-game/engine/shared/diagnostic-settings';
import { buildCatalog } from '../../apps/server/src/catalog/catalog';
import { getRuleDefaults } from '../../apps/server/src/config/gameplay';
import { loadStarterDeckTemplates } from '../../apps/server/src/decks/starter-decks';
import { apiConfig, createModelPilot, promptVersion } from './api';
import { playMatch, replayMatch, schedule } from './match';
import { defaultMoveLimit } from './moves';
import { sha256 } from './position';
import { cardCsv, matchCsv, renderReport, type Comparison } from './report';
import type { Dataset } from './stats';
import type { Deck, Experiment, MatchResult, Seats } from './types';

const root = resolve(__dirname, '..', '..');
const help = `Card game balance lab

  npm run balance -- run [--practice-only] [--out DIR]
  npm run balance -- report RUN
  npm run balance -- replay RUN MATCH_ID
  npm run balance -- compare BEFORE AFTER --change "What changed" [--card ID] [--out DIR]

Run options
  --seeds N           Number of seeds starting at 1 (default 8)
  --seed N            Explicit seed, repeatable
  --deck-a PATH       Standard deck JSON for seat A (default Ember Wolfpack)
  --deck-b PATH       Standard deck JSON for seat B (default Aurora Guardians)
  --rules PATH        JSON overrides to the normal rules defaults
  --request-cap N     Maximum model calls (default 2000)
  --concurrency N     Concurrent games (default 2)
  --action-limit N    Maximum committed actions per game (default 2500)
  --timeout-ms N      Model request timeout (default 20000)
  --move-limit N      Maximum legal candidates per decision (default 128)
  --lookahead-depth N Committed actions per rollout, including the candidate (default 6, 0 disables)
  --lookahead-worlds N  Hidden-card samples per candidate (default 2)
  --lookahead-deep-moves N  Candidates extended beyond one action (default 8)
  --input-price N     USD per million input tokens
  --output-price N    USD per million output tokens

AI configuration
  BALANCE_AI_BASE_URL, BALANCE_AI_MODEL, BALANCE_AI_API_KEY
`;

const ruleShape = z.object({
  startingLife: z.number().int().min(1).max(10_000),
  openingHandSize: z.number().int().min(0).max(100),
  firstPlayerDrawsOnFirstTurn: z.boolean(),
  landPlaysPerTurn: z.number().int().min(0).max(100),
  openingMulligan: z.boolean().optional(),
  scorch: z.boolean().optional(),
}).strict();

const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));
const writeJson = (path: string, value: unknown) => writeFile(path, JSON.stringify(value) + '\n', 'utf8');
const validId = (id: string) => /^s\d+-(?:ai|practice)-(?:ai|practice)-first-[ab]$/.test(id);
const tracePath = (id: string) => 'matches/' + id + '.json';
function linkFrom(from: string, to: string) {
  const path = relative(from, to);
  return isAbsolute(path) ? pathToFileURL(to).href : path.split(/[\\/]/).map(encodeURIComponent).join('/');
}
const expand = (id: string, deck: DeckInput): Deck => ({
  id, name: deck.name, cards: deck.cards.flatMap(entry => Array<string>(entry.quantity).fill(entry.cardId)),
});

function integer(raw: string | undefined, fallback: number, name: string, min: number, max: number) {
  const value = raw === undefined ? fallback : /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return value;
}

function price(raw: string | undefined, name: string) {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value) || value < 0) throw new Error(`${name} must be a nonnegative price in USD.`);
  return value;
}

async function readDecks(deckA?: string, deckB?: string): Promise<Seats<Deck>> {
  const catalog = buildCatalog();
  const starters = loadStarterDeckTemplates(catalog);
  async function get(path: string | undefined, id: string, seat: string) {
    if (!path) return expand(id, starters.find(starter => starter.id === id)!.deck);
    const validation = validateDeck(await readJson(path), catalog);
    if (!validation.valid) {
      throw new Error(`Invalid deck for seat ${seat}. ${validation.issues.map(issue => issue.message + (issue.cardId ? ' ' + issue.cardId : '')).join(' ')}`);
    }
    return expand(seat === 'A' ? 'custom-a' : 'custom-b', validation.deck);
  }
  return Promise.all([get(deckA, 'ember-wolfpack', 'A'), get(deckB, 'aurora-guardians', 'B')]);
}

function revision() {
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const tracked = execFileSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return tracked ? head + ' (working tree changes)' : head;
  } catch {
    return 'Git revision unavailable';
  }
}

async function createOutput(requested: string | undefined, prefix: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const output = resolve(requested ?? join(root, 'output', 'balance', prefix + '-' + stamp));
  await mkdir(dirname(output), { recursive: true });
  await mkdir(output);
  return output;
}

async function loadRun(directory: string, reportDirectory = directory): Promise<Dataset> {
  const experiment = await readJson(join(directory, 'manifest.json')) as Experiment;
  if (experiment?.version !== 1 || !Array.isArray(experiment.matches) || experiment.matches.some(spec => !validId(spec.id))) {
    throw new Error('Unsupported balance run manifest.');
  }
  const results: MatchResult[] = [];
  for (const spec of experiment.matches) {
    let result: MatchResult;
    try {
      result = await readJson(join(directory, tracePath(spec.id))) as MatchResult;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    if (JSON.stringify(result?.spec) !== JSON.stringify(spec)) throw new Error(`Trace does not match the manifest for ${spec.id}.`);
    results.push(result);
  }
  return { experiment, results, replayLink: id => linkFrom(reportDirectory, join(directory, tracePath(id))) };
}

async function writeReport(output: string, dataset: Dataset, related?: Comparison) {
  await Promise.all([
    writeFile(join(output, 'report.html'), renderReport(dataset, related), 'utf8'),
    writeFile(join(output, 'matches.csv'), matchCsv(dataset), 'utf8'),
    writeFile(join(output, 'card-usage.csv'), cardCsv(dataset), 'utf8'),
  ]);
  console.log('Report ' + join(output, 'report.html'));
}

async function run(args: string[]) {
  const { values: flags } = parseArgs({ args, options: {
    'practice-only': { type: 'boolean' }, out: { type: 'string' }, seed: { type: 'string', multiple: true },
    seeds: { type: 'string' }, 'deck-a': { type: 'string' }, 'deck-b': { type: 'string' }, rules: { type: 'string' },
    'request-cap': { type: 'string' }, concurrency: { type: 'string' }, 'action-limit': { type: 'string' },
    'timeout-ms': { type: 'string' }, 'input-price': { type: 'string' }, 'output-price': { type: 'string' },
    'move-limit': { type: 'string' }, 'lookahead-depth': { type: 'string' }, 'lookahead-worlds': { type: 'string' },
    'lookahead-deep-moves': { type: 'string' },
  } });
  const configured = flags['practice-only'] ? undefined : apiConfig(process.env);
  if (flags.seed && flags.seeds) throw new Error('Choose either --seed or --seeds.');
  const seeds = flags.seed?.map(seed => integer(seed, 0, '--seed', 0, 0xffffffff)) ??
    Array.from({ length: integer(flags.seeds, 8, '--seeds', 1, 10_000) }, (_, i) => i + 1);
  if (new Set(seeds).size !== seeds.length) throw new Error('Provide distinct seeds.');
  const decks = await readDecks(flags['deck-a'], flags['deck-b']);
  const overrides = flags.rules ? ruleShape.partial().parse(await readJson(flags.rules)) : {};
  const rules = ruleShape.parse({ ...getRuleDefaults(), ...overrides });
  if (decks.some(deck => deck.cards.length < rules.openingHandSize)) throw new Error('The deck must contain at least the starting hand size.');
  const requestCap = integer(flags['request-cap'], 2_000, '--request-cap', 0, 10_000_000);
  const concurrency = integer(flags.concurrency, 2, '--concurrency', 1, 32);
  const actionLimit = integer(flags['action-limit'], 2_500, '--action-limit', 1, 1_000_000);
  const timeout = integer(flags['timeout-ms'], 20_000, '--timeout-ms', 10, 300_000);
  const search = {
    moveLimit: integer(flags['move-limit'], defaultMoveLimit, '--move-limit', 2, 1_024),
    depth: integer(flags['lookahead-depth'], 6, '--lookahead-depth', 0, 24),
    worlds: integer(flags['lookahead-worlds'], 2, '--lookahead-worlds', 1, 16),
    deepMoves: integer(flags['lookahead-deep-moves'], 8, '--lookahead-deep-moves', 1, 128),
  };
  const experiment: Experiment = {
    version: 1, createdAt: new Date().toISOString(), revision: revision(), buildHash: sha256(await readFile(__filename)),
    rules, decks, matches: schedule(seeds, !configured), model: configured?.model,
    promptVersion, requestCap, concurrency, actionLimit,
    search: configured ? search : undefined,
    inputPerMillion: price(flags['input-price'], '--input-price'), outputPerMillion: price(flags['output-price'], '--output-price'),
  };
  const output = await createOutput(flags.out, 'run');
  await mkdir(join(output, 'matches'));
  await writeJson(join(output, 'manifest.json'), experiment);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  const pilot = configured ? createModelPilot(configured, requestCap, controller.signal, timeout) : undefined;
  let next = 0;
  let written = 0;
  let exhausted = false;
  const errors: unknown[] = [];
  console.log(`Running ${experiment.matches.length} scheduled games. Output ${output}`);
  try {
    await Promise.all(Array.from({ length: concurrency }, async () => {
      try {
        while (!controller.signal.aborted && next < experiment.matches.length) {
          const spec = experiment.matches[next++];
          if (exhausted && spec.policies.includes('ai')) continue;
          const result = await playMatch(experiment, spec, controller.signal, pilot);
          const path = join(output, tracePath(spec.id));
          await writeJson(path + '.tmp', result);
          await rename(path + '.tmp', path);
          if (result.status === 'request_cap') exhausted = true;
          if (++written % 8 === 0) console.log(`Saved ${written} matches`);
        }
      } catch (error) {
        errors.push(error);
        controller.abort();
      }
    }));
    await writeReport(output, await loadRun(output));
    if (errors.length) throw errors[0];
    if (controller.signal.aborted) process.exitCode = 130;
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}

function assertComparable(before: Experiment, after: Experiment) {
  const pairing = (experiment: Experiment) => JSON.stringify(experiment.matches.map(spec => spec.id).sort());
  const decklists = (experiment: Experiment) => JSON.stringify(experiment.decks.map(deck => [deck.id, deck.cards]));
  const aiMismatch = before.model !== after.model || (before.model !== undefined && (
    before.promptVersion !== after.promptVersion || JSON.stringify(before.search) !== JSON.stringify(after.search)
  ));
  if (pairing(before) !== pairing(after) || decklists(before) !== decklists(after) ||
      aiMismatch || before.actionLimit !== after.actionLimit) {
    throw new Error('Comparison requires matching decklists, seed schedules, policies, model, prompt, lookahead, and action limit.');
  }
}

interface ComparisonManifest {
  version: 1;
  kind: 'comparison';
  change: string;
  cards: string[];
  beforeRun: string;
  afterRun: string;
}

async function compare(output: string, manifest: ComparisonManifest) {
  const [before, after] = await Promise.all([
    loadRun(resolve(output, manifest.beforeRun), output),
    loadRun(resolve(output, manifest.afterRun), output),
  ]);
  assertComparable(before.experiment, after.experiment);
  await writeReport(output, after, {
    before, change: manifest.change, cards: manifest.cards,
  });
}

async function main(args: string[]) {
  engineDiagnostics.logging.actions = false;
  engineDiagnostics.logging.appliedEvents = false;
  const [command, ...rest] = args;
  if (!command || command === 'help' || command === '--help' || rest.includes('--help')) {
    console.log(help);
    return;
  }
  if (command === 'run') {
    await run(rest);
    return;
  }
  if (command === 'report' && rest.length === 1) {
    const directory = resolve(rest[0]);
    const manifest = await readJson(join(directory, 'manifest.json')) as Partial<ComparisonManifest>;
    if (manifest.kind === 'comparison' && manifest.version === 1 &&
        typeof manifest.beforeRun === 'string' && typeof manifest.afterRun === 'string' &&
        typeof manifest.change === 'string' && Array.isArray(manifest.cards)) {
      await compare(directory, manifest as ComparisonManifest);
    } else {
      await writeReport(directory, await loadRun(directory));
    }
    return;
  }
  if (command === 'replay' && rest.length === 2 && validId(rest[1])) {
    const dataset = await loadRun(resolve(rest[0]));
    const match = dataset.results.find(result => result.spec.id === rest[1]);
    if (!match) throw new Error('The run does not contain this replay.');
    const outcome = replayMatch(dataset.experiment, match);
    console.log(`Verified ${match.commands.length} commands · ${match.status} · ${outcome ? JSON.stringify(outcome) : 'unfinished position'}`);
    return;
  }
  if (command === 'compare') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: {
      out: { type: 'string' }, change: { type: 'string' }, card: { type: 'string', multiple: true },
    } });
    if (positionals.length !== 2 || !values.change?.trim()) throw new Error('Provide BEFORE, AFTER, and a description with --change.');
    const [beforePath, afterPath] = positionals.map(path => resolve(path));
    const [baseline, updated] = await Promise.all([loadRun(beforePath), loadRun(afterPath)]);
    assertComparable(baseline.experiment, updated.experiment);
    const output = await createOutput(values.out, 'comparison');
    const manifest: ComparisonManifest = {
      version: 1, kind: 'comparison', change: values.change, cards: values.card ?? [],
      beforeRun: relative(output, beforePath), afterRun: relative(output, afterPath),
    };
    await writeJson(join(output, 'manifest.json'), manifest);
    await compare(output, manifest);
    return;
  }
  throw new Error('Unknown command or invalid arguments. Run npm run balance -- --help.');
}

void main(process.argv.slice(2)).catch(error => {
  console.error(error instanceof Error ? error.message : 'The balance command failed.');
  process.exitCode = 1;
});
