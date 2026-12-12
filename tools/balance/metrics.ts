import type { AppliedEventBatch } from '@card-game/engine/types/game-event.types';
import type { CardInstance } from '@card-game/engine/types/card.types';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import type { PlayerView } from '@card-game/protocol';
import { players, seats, type CardUsage, type LandTurn, type Seat } from './types';

export function matchMetrics() {
  const cards = new Map<string, CardUsage>();
  const spells = new Map<string, CardUsage>();
  const spellEnd = new Set<string>();
  const fizzled = new Set<string>();
  const successfulEffect = new Set<string>();
  const landTurns: LandTurn[] = [];
  const earlyTurns = [0, 0];
  let main: { globalTurn: number; seat: Seat; couldStillPlay: boolean; played: boolean } | undefined;

  function usage(player: string, card: CardInstance) {
    const seat: Seat = player === players[0] ? 0 : 1;
    const id = card.blueprint.id;
    const key = seat + '/' + id;
    const entry = cards.get(key) ?? {
      seat, id, name: card.blueprint.name, reachedHand: false, usedFromHand: false, casts: 0, landPlays: 0,
      resolved: 0, fizzled: 0, countered: 0,
    };
    cards.set(key, entry);
    return entry;
  }

  function markHand(room: GameRoom) {
    for (const player of players) {
      for (const card of room.players[player].hand) usage(player, card).reachedHand = true;
    }
  }

  function observe(view: PlayerView) {
    if (view.phase !== 'stateMainPhase' || view.activeTurnPlayerId !== view.viewerId) return;
    const seat: Seat = view.viewerId === players[0] ? 0 : 1;
    if (!main || main.globalTurn !== view.turnNumber || main.seat !== seat) {
      main = { globalTurn: view.turnNumber, seat, couldStillPlay: false, played: false };
    }
    if (view.priorityPlayerId === view.viewerId && !view.pendingChoice && view.stack.length === 0) {
      main.couldStillPlay = view.players[view.viewerId].hand.some(card =>
        card.actions.some(action => action.actionId === 'play_land' && !action.disabled && !action.hidden));
    }
  }

  function collect(batches: AppliedEventBatch[]): string[] {
    const highlights: string[] = [];
    for (const batch of batches) {
      const { before, after } = batch;
      const turn = Math.max(1, after.turnNumber ?? 1);
      if (batch.mutations.some(mutation => mutation.type === 'SET_PLAYER_ZONES')) markHand(after);
      if (batch.command?.action === 'play_land' && batch.command.source &&
          batch.mutations.some(mutation => mutation.type === 'RECORD_LAND_PLAY')) {
        const entry = usage(batch.command.playerId, batch.command.source.card);
        entry.landPlays++;
        entry.usedFromHand ||= before.players[batch.command.playerId].hand.some(card => card.uuid === batch.command!.source!.card.uuid);
        entry.firstUse ??= turn;
        if (main && main.seat === entry.seat) main.played = true;
        highlights.push(`Played ${entry.name}`);
      }
      for (const event of batch.events) {
        switch (event.eventId) {
          case 'CARD_MOVED': {
            if (event.payload.to === 'hand') {
              const { after: card } = event.payload;
              const recipient = players.find(player => after.players[player].hand.some(held => held.uuid === card.uuid));
              if (recipient) usage(recipient, card).reachedHand = true;
            }
            break;
          }
          case 'SPELL_CAST': {
            const { card, controllerId, stackObj } = event.payload;
            const entry = usage(controllerId, card);
            entry.casts++;
            entry.usedFromHand ||= before.players[controllerId].hand.some(held => held.uuid === card.uuid);
            entry.firstUse ??= turn;
            spells.set(stackObj.uuid, entry);
            if (stackObj.immediate) {
              entry.resolved++;
              spellEnd.add(stackObj.uuid);
            }
            highlights.push(`Cast ${entry.name}`);
            break;
          }
          case 'STACK_ITEM_RESOLVED': {
            const { stackObj, fizzled: didFizzle, skipped } = event.payload;
            if (didFizzle) fizzled.add(stackObj.uuid);
            else if (!skipped) successfulEffect.add(stackObj.uuid);
            break;
          }
          case 'STACK_COUNTERED':
          case 'STACK_RESOLVED': {
            const { stackObj } = event.payload;
            const entry = spells.get(stackObj.uuid);
            if (!entry || spellEnd.has(stackObj.uuid)) break;
            spellEnd.add(stackObj.uuid);
            if (event.eventId === 'STACK_COUNTERED' || event.payload.countered) {
              entry.countered++;
              highlights.push(`Countered ${entry.name}`);
            } else if (fizzled.has(stackObj.uuid) && !successfulEffect.has(stackObj.uuid)) {
              entry.fizzled++;
              highlights.push(`Fizzled ${entry.name}`);
            } else {
              entry.resolved++;
              highlights.push(`Resolved ${entry.name}`);
            }
            break;
          }
          case 'LIFE_CHANGED': {
            const { playerId, oldLife, newLife } = event.payload;
            highlights.push(`Seat ${playerId.toUpperCase()} life ${oldLife} → ${newLife}`);
            break;
          }
          case 'OPENING_HAND_REDRAWN':
            highlights.push(`Seat ${event.payload.playerId.toUpperCase()} redrew its hand`);
            break;
        }
      }
      if (main && before.phase === 'stateMainPhase' && after.phase !== 'stateMainPhase' && !after.outcome) {
        const turn = ++earlyTurns[main.seat];
        if (turn <= 5 && (main.couldStillPlay || main.played)) {
          landTurns.push({ seat: main.seat, turn, missed: !main.played && main.couldStillPlay });
        }
        main = undefined;
      }
    }
    return highlights;
  }

  return {
    observe, collect, markHand,
    cardUsage: () => [...cards.values()].sort((a, b) => a.seat - b.seat || a.id.localeCompare(b.id)),
    landTurns,
  };
}
