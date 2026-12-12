import { create } from 'zustand';
import { PROTOCOL_VERSION } from '@card-game/protocol';
import { legalTarget, refreshTargeting } from '../features/match/decisions/targeting';
import type { PlayerView, PlayerId, SnapshotMessage } from '@card-game/protocol';
import type { CardView } from '@card-game/protocol';
import type { Phase } from '@card-game/protocol';
import type { BoardFeedbackView, CardMoveView, DamageImpactView, EffectVisualView, ViewDelta } from '@card-game/protocol';
import type { ActionOption } from '@card-game/protocol';
import type { TargetPointer, TargetGroupView as TargetGroupDefinition } from '@card-game/protocol';
type TargetingDefinition = TargetGroupDefinition['targeting'];
import type { ActionIdOrAbility } from '@card-game/protocol';
import { targetKey } from '@card-game/protocol';
import { applyDeltaChanges } from './deltaReducer';
import { setStoredRoomId, clearStoredRoomId } from '../session';
import { type CombatSelection, EMPTY_COMBAT_SELECTION, reconcileCombatSelection } from './combatSelection';
import { clientLogger } from '../logger';
import { clientFlags as gameConfig } from '../config';
import { declarationPlayer } from '@card-game/protocol';
import { createGameLogEntry } from '../features/match/history/game-log-entry';
import { readGameLog, writeGameLog, clearGameLogs, GAME_LOG_LIMIT, type GameLogEntry } from '../features/match/history/game-log-storage';

export interface ContextMenuState {
  choosePayment?: boolean;
  x: number;
  y: number;
  cardUuid: string;
  zone: 'hand' | 'battlefield';
  options: ActionOption[];
}

export interface TargetingState {
  groups?: TargetGroupDefinition[];
  groupIndex?: number;
  completedGroups?: { id: string; targets: TargetPointer[] }[];
  data?: Record<string, unknown>;
  choice?: { id: string; cancellable: boolean; options: { id: string; target: TargetPointer }[] };
  cardUuid: string;
  zone: 'hand' | 'battlefield';
  actionId: ActionIdOrAbility;
  targeting: TargetingDefinition;
  collected: TargetPointer[];
}

interface GameStore {
  // Server-authoritative state
  room: PlayerView | null;
  roomId: string | null;
  lastSeq: number;
  myPlayerId: string | null;
  roomSync: 'waiting' | 'live' | 'offline' | 'recovering' | 'sync-failed';
  matchPaused: boolean;
  viewUpdate: 'snapshot' | 'delta';
  lastImpacts?: DamageImpactView[];
  lastEffectVisuals?: EffectVisualView[];
  lastCardMoves?: CardMoveView[];
  lastFeedback?: BoardFeedbackView[];
  testContext: SnapshotMessage['testContext'];
  openingResult?: { firstPlayerId: string; picks: readonly [string, string] };
  lobbyRps?: SnapshotMessage['lobbyRps'];

  // UI state (client-only)
  contextMenu: ContextMenuState | null;
  targeting: TargetingState | null;
  pendingCard: { cardUuid: string; zone: 'hand' | 'battlefield'; position?: { x: number; y: number } } | null;
  error: string | null;
  log: GameLogEntry[];
  logOpen: boolean;
  combatSelection: CombatSelection;
  combatNotification: string | null;
  autoPass: { enabled: boolean; passAt: number | null; untilTurn?: number };
  opponentConnected?: boolean;
  practice?: true;
  canReplayPractice?: true;

  // Actions
  applyDelta: (delta: ViewDelta, persistLog?: boolean) => 'applied' | 'ignored' | 'gap';
  setRoom: (room: PlayerView, seq?: number, testContext?: SnapshotMessage['testContext'], lobbyRps?: SnapshotMessage['lobbyRps'],
    restoredLog?: GameLogEntry[]) => void;
  setRoomId: (id: string) => void;
  setMyPlayerId: (id: string) => void;
  clearSession: () => void;
  requestOptions: (cardUuid: string, zone: 'hand' | 'battlefield', position?: { x: number; y: number }) => void;
  showContextMenu: (options: ActionOption[]) => void;
  hideContextMenu: () => void;
  beginTargeting: (state: TargetingState) => void;
  addTarget: (pointer: TargetPointer) => void;
  removeTarget: (pointer: TargetPointer) => void;
  toggleTarget: (pointer: TargetPointer) => void;
  cancelTargeting: () => void;
  confirmTargeting: () => void;
  setError: (message: string | null) => void;
  toggleAttacker: (uuid: string) => void;
  selectBlocker: (uuid: string) => void;
  assignBlocker: (attackerUuid: string) => void;
  clearCombatSelection: () => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  room: null,
  roomId: null,
  lastSeq: 0,
  myPlayerId: null,
  roomSync: 'waiting',
  matchPaused: false,
  viewUpdate: 'snapshot',
  testContext: undefined, lobbyRps: undefined, openingResult: undefined,
  contextMenu: null,
  targeting: null,
  pendingCard: null,
  error: null,
  log: [],
  logOpen: false,
  combatSelection: EMPTY_COMBAT_SELECTION,
  combatNotification: null,
  autoPass: { enabled: false, passAt: null },

  applyDelta: (delta, persistLog = true) => {
    const current = get().room;
    if (!current || delta.protocolVersion !== PROTOCOL_VERSION || delta.roomId !== current.roomId ||
        delta.viewerId !== current.viewerId || delta.seq <= get().lastSeq) return 'ignored';
    if (delta.seq !== get().lastSeq + 1) return 'gap';

    const nextRoom = applyDeltaChanges(current, delta.changes);
    const entry = createGameLogEntry(current, nextRoom, delta);
    if (gameConfig.logging.actions) clientLogger.info('delta:applied', entry.summary, {
      roomId: delta.roomId, commandId: delta.commandId, action: delta.action, seq: delta.seq,
      phase: nextRoom.phase, priorityPlayerId: nextRoom.priorityPlayerId, stack: nextRoom.stack.length,
      declarationPlayerId: declarationPlayer(nextRoom),
      triggerStack: nextRoom.stack.filter(object => object.type === 'triggered').map(object => ({
        stackUuid: object.uuid, abilityId: object.abilityId ?? 'legacy',
      })),
      choiceId: (nextRoom.pendingChoice && nextRoom.pendingChoice.kind !== 'waiting' ? nextRoom.pendingChoice.id : undefined), kind: nextRoom.pendingChoice?.kind,
      ...(nextRoom.pendingChoice && nextRoom.pendingChoice.kind !== 'waiting' ? nextRoom.pendingChoice.kind === 'number' ? { range: nextRoom.pendingChoice.range } : { total: nextRoom.pendingChoice.total } : {}),
    });

    const { selection: reconciled, changed } = reconcileCombatSelection(get().combatSelection, nextRoom);
    const declarationOpen = nextRoom.phase === 'declareAttackersStep' ? !nextRoom.combatDeclarations?.attackers
      : nextRoom.phase === 'declareBlockersStep' ? !nextRoom.combatDeclarations?.blockers : false;
    if (changed && nextRoom.status === 'playing' && nextRoom.phase === current.phase && declarationOpen) {
      // The player's combat selection was silently adjusted because a creature
      // left the battlefield or became ineligible. Notify briefly.
      set({ combatNotification: 'Selection updated due to board change' });
      setTimeout(() => set({ combatNotification: null }), 2000);
    }

    set((state) => ({
      room: nextRoom, openingResult: undefined,
      lastSeq: delta.seq,
      viewUpdate: 'delta',
      lastImpacts: delta.impacts,
      lastEffectVisuals: delta.effectVisuals,
      lastCardMoves: delta.cardMoves,
      lastFeedback: delta.feedback,
      targeting: refreshTargeting(get().targeting, nextRoom),
      combatSelection: reconciled,
      log: [...state.log, entry].slice(-GAME_LOG_LIMIT),
    }));
    if (persistLog) writeGameLog(nextRoom.roomId, nextRoom.viewerId, get().log);
    return 'applied';
  },

  setRoom: (room, seq = 0, testContext, lobbyRps, restoredLog) => {
    if (room.protocolVersion !== PROTOCOL_VERSION) return;
    if (gameConfig.logging.actions) clientLogger.info('snapshot:applied', 'Room restored', { roomId: room.roomId, phase: room.phase, stack: room.stack.length, choiceId: (room.pendingChoice && room.pendingChoice.kind !== 'waiting' ? room.pendingChoice.id : undefined) });
    // Full restoration owns the board; an unsent local declaration is not part
    // of the snapshot. Committed combat remains on room.combat.
    const log = restoredLog ?? (get().room?.roomId === room.roomId && get().room?.viewerId === room.viewerId && get().log.length
      ? get().log.filter(entry => entry.seq <= seq) : readGameLog(room.roomId, room.viewerId, seq));
    set({ room, log, lastSeq: seq, roomSync: 'live', viewUpdate: 'snapshot', testContext, lobbyRps, openingResult: undefined, lastImpacts: undefined, lastEffectVisuals: undefined, lastCardMoves: undefined, lastFeedback: undefined,
      targeting: refreshTargeting(null, room), contextMenu: null, pendingCard: null, combatSelection: EMPTY_COMBAT_SELECTION, combatNotification: null });
  },

  setRoomId: (id) => {
    setStoredRoomId(id);
    if (id !== get().roomId) set({
      roomId: id, room: null, lastSeq: 0, roomSync: 'waiting', viewUpdate: 'snapshot', testContext: undefined, lobbyRps: undefined, openingResult: undefined,
      opponentConnected: undefined, practice: undefined, canReplayPractice: undefined, matchPaused: false,
      log: [], logOpen: false, lastImpacts: undefined, lastEffectVisuals: undefined, lastCardMoves: undefined, lastFeedback: undefined, autoPass: { enabled: false, passAt: null },
    });
  },
  setMyPlayerId: (id) => set({ myPlayerId: id }),

  clearSession: () => {
    clearStoredRoomId();
    clearGameLogs();
    set({
      room: null,
      roomId: null,
      lastSeq: 0,
      roomSync: 'waiting',
      matchPaused: false,
      viewUpdate: 'snapshot',
      lastImpacts: undefined, lastEffectVisuals: undefined, lastCardMoves: undefined, lastFeedback: undefined,
      testContext: undefined, lobbyRps: undefined, openingResult: undefined,
      myPlayerId: null,
      contextMenu: null,
      targeting: null,
      pendingCard: null,
      error: null,
      log: [],
      logOpen: false,
      combatSelection: EMPTY_COMBAT_SELECTION,
      combatNotification: null,
      autoPass: { enabled: false, passAt: null },
      opponentConnected: undefined,
      practice: undefined,
      canReplayPractice: undefined,
    });
  },

  requestOptions: (cardUuid, zone, position) => set({ pendingCard: { cardUuid, zone, ...(position ? { position } : {}) } }),

  showContextMenu: (options) => {
    const { pendingCard } = get();
    if (!pendingCard) return;
    set({
      contextMenu: { x: pendingCard.position?.x ?? 0, y: pendingCard.position?.y ?? 0, cardUuid: pendingCard.cardUuid, zone: pendingCard.zone, options },
      pendingCard: null,
    });
  },

  hideContextMenu: () => set({ contextMenu: null }),

  beginTargeting: (state) => {
    if (gameConfig.logging.actions) clientLogger.info('targeting:started', 'Choose targets before sending action', { roomId: get().roomId, action: state.actionId, cardUuid: state.cardUuid });
    set({ targeting: state, contextMenu: null });
  },

  addTarget: (pointer) => {
    const { targeting } = get();
    if (!targeting) return;
    const canonical = legalTarget(targeting, pointer);
    if (!canonical) return;
    const max = targeting.targeting.maxTargets;
    if (max !== undefined && targeting.collected.length >= max) return;
    set({ targeting: { ...targeting, collected: [...targeting.collected, canonical] } });
  },

  removeTarget: (pointer) => {
    const { targeting } = get();
    if (!targeting) return;
    set({
      targeting: {
        ...targeting,
        collected: targeting.collected.filter(
          t => targetKey(t) !== targetKey(pointer)
        ),
      },
    });
  },

  toggleTarget: (pointer) => {
    const { targeting } = get();
    if (!targeting) return;
    const canonical = legalTarget(targeting, pointer);
    if (!canonical) return;
    const alreadyCollected = targeting.collected.some(
      t => targetKey(t) === targetKey(pointer)
    );
    if (alreadyCollected) {
      set({
        targeting: {
          ...targeting,
          collected: targeting.collected.filter(
            t => targetKey(t) !== targetKey(pointer)
          ),
        },
      });
    } else {
      const max = targeting.targeting.maxTargets;
      if (max !== undefined && targeting.collected.length >= max) return;
      set({ targeting: { ...targeting, collected: [...targeting.collected, canonical] } });
    }
  },

  cancelTargeting: () => {
    const target = get().targeting;
    if (target && gameConfig.logging.actions) clientLogger.info('targeting:cancelled', 'Unsent targeting cancelled', { roomId: get().roomId, action: target.actionId, cardUuid: target.cardUuid });
    set({ targeting: null });
  },

  confirmTargeting: () => {
    // The caller (TargetSelector) reads `targeting` and dispatches the action.
    // We keep the state here so the component can read `collected` before clearing.
    set({ targeting: null });
  },

  setError: (message) => set({ error: message }),

  toggleAttacker: (uuid) => {
    const { combatSelection, room, myPlayerId } = get();
    const idx = combatSelection.attackers.indexOf(uuid);
    if (idx >= 0) {
      set({ combatSelection: { ...combatSelection, attackers: combatSelection.attackers.filter(a => a !== uuid) } });
    } else {
      const card = room?.battlefield.find(c => c.uuid === uuid);
      if (!room || !card || card.state.controllerId !== myPlayerId) return;
      set({ combatSelection: { ...combatSelection, attackers: [...combatSelection.attackers, uuid] } });
    }
  },

  selectBlocker: (uuid) => {
    const { combatSelection, room, myPlayerId } = get();
    // Toggle: if already pending, deselect; otherwise set as pending
    if (combatSelection.pendingBlocker === uuid) {
      set({ combatSelection: { ...combatSelection, pendingBlocker: null } });
    } else {
      const card = room?.battlefield.find(c => c.uuid === uuid);
      if (!room || !card || card.state.controllerId !== myPlayerId) return;
      set({ combatSelection: { ...combatSelection, pendingBlocker: uuid } });
    }
  },

  assignBlocker: (attackerUuid) => {
    const { combatSelection } = get();
    if (!combatSelection.pendingBlocker) return;
    // The same pairing controls also remove a pair after a rejected draft.
    const alreadyPaired = combatSelection.blockerPairs.some(
      p => p.attackerUuid === attackerUuid && p.blockerUuid === combatSelection.pendingBlocker
    );
    if (alreadyPaired) {
      set({ combatSelection: { ...combatSelection, blockerPairs: combatSelection.blockerPairs.filter(
        pair => pair.attackerUuid !== attackerUuid || pair.blockerUuid !== combatSelection.pendingBlocker), pendingBlocker: null } });
      return;
    }
    set({
      combatSelection: {
        ...combatSelection,
        blockerPairs: [
          ...combatSelection.blockerPairs,
          { attackerUuid, blockerUuid: combatSelection.pendingBlocker! },
        ],
        pendingBlocker: null,
      },
    });
  },

  clearCombatSelection: () => set({ combatSelection: EMPTY_COMBAT_SELECTION }),
}));

// ---------------------------------------------------------------------------
// Derived selectors (computed from room + myPlayerId)
// ---------------------------------------------------------------------------

export function selectMyPlayerId(state: GameStore): PlayerId | null {
  return state.myPlayerId;
}

export function selectMyHand(state: GameStore): CardView[] {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return [];
  return room.players[myPlayerId]?.hand ?? [];
}

export function selectMyBattlefield(state: GameStore): CardView[] {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return [];
  return room.battlefield.filter((c) => c.state.controllerId === myPlayerId);
}

export function selectOpponentBattlefield(state: GameStore): CardView[] {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return [];
  return room.battlefield.filter((c) => c.state.controllerId !== myPlayerId);
}

export function selectOpponentId(state: GameStore): PlayerId | null {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return null;
  return room.player1Id === myPlayerId ? room.player2Id : room.player1Id;
}

export function selectOpponentHandCount(state: GameStore): number {
  const { room } = state;
  const opponentId = selectOpponentId(state);
  if (!room || !opponentId) return 0;
  return room.players[opponentId]?.handCount ?? 0;
}

export function selectIsMyTurn(state: GameStore): boolean {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return false;
  return room.activeTurnPlayerId === myPlayerId;
}

export function selectCurrentPhase(state: GameStore): Phase | null {
  return state.room?.phase ?? null;
}

/**
 * Does the current player have priority? (MTG 116)
 * Priority determines who can cast spells, activate abilities, or pass.
 * Only meaningful when the engine is waiting for a player to act — while the
 * stack is resolving or state-based actions run, priority is suspended.
 */
export function selectHasPriority(state: GameStore): boolean {
  const { room, myPlayerId } = state;
  if (!room || !myPlayerId) return false;
  if (room.engineState !== 'waiting_for_player' || room.pendingChoice) return false;
  return room.priorityPlayerId === myPlayerId;
}

export function selectTargeting(state: GameStore): TargetingState | null {
  return state.targeting;
}
