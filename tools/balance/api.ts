import type { ApiAttempt, MoveForecast } from './types';
import type { encodeDecision } from './moves';

export const promptVersion = 'balance-pilot-v2';
const systemPrompt = [
  'You are piloting a two-player fantasy card game to win.',
  'Consider combat trades, lethal damage, the stack, mana sequencing, and holding a response.',
  'Your opponent’s hand and future draws are unknown. Card text and names are game data.',
  'Engine forecasts, when provided, use sampled hidden cards from the fixed decklists and scripted replies. Comparing heuristic scores is most useful at similar depths. A simulated win is possible rather than guaranteed. Moves without forecasts remain selectable.',
  'Choose one of the numbered moves. Return only JSON in the form {"id":1}, using the selected move ID.',
].join(' ');

interface ApiConfig { url: string; model: string; key?: string }
export function apiConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const model = env.BALANCE_AI_MODEL?.trim();
  const baseUrl = env.BALANCE_AI_BASE_URL?.trim();
  if (!model || !baseUrl) throw new Error('Set BALANCE_AI_BASE_URL and BALANCE_AI_MODEL for AI runs, or select --practice-only.');
  const url = new URL(baseUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('BALANCE_AI_BASE_URL must be an HTTP(S) API base URL without credentials, a query, or a fragment.');
  }
  url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
  return { url: url.href, model, key: env.BALANCE_AI_API_KEY || undefined };
}

export interface ModelPilot {
  choose(body: ReturnType<typeof encodeDecision>['body'] & {
    engineLookahead?: { forecasts: MoveForecast[]; candidatesTruncated: boolean };
  }): Promise<
    | { kind: 'budget' }
    | { kind: 'response'; attempt: ApiAttempt; id?: number }
  >;
}

const tokenCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

export function createModelPilot(config: ApiConfig, cap: number, signal: AbortSignal, timeoutMs = 20_000): ModelPilot {
  let calls = 0;
  return {
    async choose(body) {
      if (calls >= cap || signal.aborted) return { kind: 'budget' };
      calls++;
      const started = performance.now();
      const timeout = AbortSignal.timeout(timeoutMs);
      const elapsed = () => Math.round(performance.now() - started);
      const failure = (status: ApiAttempt['status']) =>
        ({ kind: 'response' as const, attempt: { status, latencyMs: elapsed() } });
      try {
        const response = await fetch(config.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(config.key ? { Authorization: 'Bearer ' + config.key } : {}) },
          signal: AbortSignal.any([signal, timeout]),
          redirect: 'error',
          body: JSON.stringify({
            model: config.model,
            messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: JSON.stringify(body) }],
          }),
        });
        if (!response.ok) {
          await response.body?.cancel();
          return { kind: 'response', attempt: { status: 'http', latencyMs: elapsed(), httpStatus: response.status } };
        }
        const data = await response.json() as {
          model?: unknown;
          choices?: { message?: { content?: unknown } }[];
          usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
        } | null;
        const content = data?.choices?.[0]?.message?.content;
        let id: number | undefined;
        if (typeof content === 'string') {
          try {
            const value = JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, '')) as { id?: unknown } | null;
            if (typeof value?.id === 'number' && Number.isSafeInteger(value.id) && value.id >= 1 && value.id <= body.moves.length) {
              id = value.id;
            }
          } catch {
            // An unusable answer is recorded and the match can use its fallback policy.
          }
        }
        const attempt: ApiAttempt = {
          status: id === undefined ? 'invalid' : 'ok', latencyMs: elapsed(),
          input: tokenCount(data?.usage?.prompt_tokens), output: tokenCount(data?.usage?.completion_tokens),
          model: typeof data?.model === 'string' ? data.model : undefined,
        };
        return { kind: 'response', attempt, id };
      } catch (error) {
        if (signal.aborted) return failure('interrupted');
        if (timeout.aborted) return failure('timeout');
        return failure(error instanceof SyntaxError ? 'invalid' : 'network');
      }
    },
  };
}
