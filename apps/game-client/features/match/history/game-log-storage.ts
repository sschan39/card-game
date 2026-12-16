import { getStoredAuth } from '../../../session';
import { clientUi } from '../../../config';

const eventKinds = ['turn', 'cast', 'resolve', 'combat', 'life', 'board', 'reveal'] as const;
export interface MatchLogEvent {
  kind: typeof eventKinds[number]; label: string; detail?: string; cardId?: string;
}
export interface GameLogEntry {
  seq: number; action?: string; playerId?: string; commandId?: string; summary?: string; changes: number;
  events?: MatchLogEvent[];
}
const prefix = 'cardgame.gameLog.';
export const GAME_LOG_LIMIT = clientUi.gameLogMaxEntries;
function key(roomId: string, viewerId: string): string | null {
  const session = getStoredAuth();
  return session ? prefix + [session.sessionId, roomId, viewerId].map(encodeURIComponent).join('.') : null;
}
function valid(entry: unknown): entry is GameLogEntry {
  if (!entry || typeof entry !== 'object') return false;
  const row = entry as Record<string, unknown>;
  return Number.isSafeInteger(row.seq) && (row.seq as number) >= 0 && Number.isSafeInteger(row.changes) &&
    (row.changes as number) >= 0 && ['action', 'playerId', 'commandId', 'summary'].every(field =>
      row[field] === undefined || typeof row[field] === 'string' && (row[field] as string).length <= clientUi.gameLogSummaryMaxLength) &&
    (row.events === undefined || Array.isArray(row.events) && row.events.every(event => event &&
      eventKinds.includes(event.kind) && typeof event.label === 'string' &&
      ['label', 'detail', 'cardId'].every(field => event[field] === undefined ||
        typeof event[field] === 'string' && event[field].length <= clientUi.gameLogSummaryMaxLength)));
}
/** Restore only this tab session/viewer's bounded display history, never game authority. */
export function readGameLog(roomId: string, viewerId: string, seq: number): GameLogEntry[] {
  try {
    const name = key(roomId, viewerId);
    if (!name || typeof sessionStorage === 'undefined') return [];
    const raw = sessionStorage.getItem(name);
    if (!raw || raw.length > 1000000) return [];
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || !rows.every(valid)) return [];
    return rows.filter(row => row.seq <= seq).slice(-GAME_LOG_LIMIT);
  } catch { return []; }
}
/** Store summaries only; blocked/full browser storage never interrupts play. */
export function writeGameLog(roomId: string, viewerId: string, rows: GameLogEntry[]): void {
  try {
    const name = key(roomId, viewerId);
    if (!name || typeof sessionStorage === 'undefined') return;
    const limit = clientUi.gameLogSummaryMaxLength;
    sessionStorage.setItem(name, JSON.stringify(rows.slice(-GAME_LOG_LIMIT).map(row => ({
      ...row,
      summary: row.summary?.slice(0, limit),
      events: row.events?.map(event => ({ ...event, label: event.label.slice(0, limit), detail: event.detail?.slice(0, limit) })),
    }))));
  } catch { /* In-memory history remains usable. */ }
}
/** Discard this tab's cached histories on explicit exit or session cleanup. */
export function clearGameLogs(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const names = Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index));
    for (const name of names) if (name?.startsWith(prefix)) sessionStorage.removeItem(name);
  } catch { /* Storage may be unavailable. */ }
}
