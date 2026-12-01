/**
 * src/client/session.ts
 * Stable per-tab identity + room persistence helpers.
 *
 * The player's identity must survive page refreshes and socket reconnects,
 * but a brand-new tab should be a DIFFERENT player (so two tabs on one machine
 * can play against each other). sessionStorage is per-tab, which matches this
 * exactly — localStorage would make two tabs collide on the same identity.
 */

const PLAYER_ID_KEY = 'cardgame.playerId';
const ROOM_ID_KEY = 'cardgame.roomId';
const AUTH_SESSION_KEY = 'cardgame.authSession';

import { AuthResponseSchema, type AuthResponse } from '@card-game/protocol';
import { clientUi } from './config';

const PRIORITY_MODE_KEY = 'cardgame.priorityMode';
let memoryAuth: AuthResponse | null = null;
let memoryRoom: string | null = null;
let memoryAutoPass: boolean | undefined;

/** Keep the player's normal-match preference local to the browser tab. */
export function getAutoPassPreference(): boolean {
  if (memoryAutoPass !== undefined) return memoryAutoPass;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const mode = sessionStorage.getItem(PRIORITY_MODE_KEY);
      if (mode === 'auto' || mode === 'full') return mode === 'auto';
    }
  } catch { /* Use the configured default if storage is unavailable. */ }
  return clientUi.defaultAutoPass;
}

export function setAutoPassPreference(enabled: boolean): void {
  memoryAutoPass = enabled;
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(PRIORITY_MODE_KEY, enabled ? 'auto' : 'full');
  } catch { /* Keep the preference in memory for the current page. */ }
}

/** The browser ID below is only a placeholder. A session establishes the real seat identity. */
export function getStoredAuth(): AuthResponse | null {
  if (typeof sessionStorage === 'undefined') return memoryAuth;
  try { const raw = sessionStorage.getItem(AUTH_SESSION_KEY); return raw ? AuthResponseSchema.parse(JSON.parse(raw)) : null; } catch { return memoryAuth; }
}
export function setStoredAuth(value: AuthResponse | null): void {
  memoryAuth = value;
  try { if (typeof sessionStorage === 'undefined') return; if (value) sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(value)); else sessionStorage.removeItem(AUTH_SESSION_KEY); } catch { /* This tab can continue in memory; reload cannot recover its credential. */ }
}

/** Generate a UUIDv4 (crypto.randomUUID when available, else Math.random fallback). */
function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for non-secure contexts / older browsers.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Get the stable player id, creating and persisting it on first access. */
export function getOrCreatePlayerId(): string {
  let id = sessionStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = generateUuid();
    sessionStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

/** Get the persisted room id, or null if none. */
export function getStoredRoomId(): string | null {
  try { return typeof sessionStorage === 'undefined' ? memoryRoom : sessionStorage.getItem(ROOM_ID_KEY); } catch { return memoryRoom; }
}

/** Persist the room id. */
export function setStoredRoomId(roomId: string): void {
  memoryRoom = roomId;
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(ROOM_ID_KEY, roomId); } catch { /* Memory fallback. */ }
}

/** Clear the persisted room id (e.g. on room destroy / rejoin failure). */
export function clearStoredRoomId(): void {
  memoryRoom = null;
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(ROOM_ID_KEY); } catch { /* Memory fallback. */ }
}
