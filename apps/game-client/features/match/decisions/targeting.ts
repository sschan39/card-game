import { ACTION_IDS, targetKey, type CardView, type ActionId, type PlayerView, type TargetPointer } from '@card-game/protocol';
import type { TargetingState } from '../../../store/gameStore';
/** Candidates are resolved by the server against authoritative rules. */
export function createTargetingState(card: CardView, zone: 'hand' | 'battlefield', actionId: ActionId, data?: Record<string, unknown>, _room?: PlayerView): TargetingState | null {
  const key = actionId === 'activate_ability' ? actionId + ':' + data?.abilityId : actionId;
  const groups = card.targetGroups[key];
  return groups?.length ? { cardUuid: card.uuid, zone, actionId, data, groups, groupIndex: 0, completedGroups: [], targeting: groups[0].targeting, collected: [] } : null;
}
export function legalTarget(state: TargetingState | null, pointer: TargetPointer): TargetPointer | undefined {
  return state?.groups?.[state.groupIndex ?? 0]?.legalTargets.find(candidate => targetKey(candidate) === targetKey(pointer));
}
export function isLegalTarget(state: TargetingState | null, pointer: TargetPointer): boolean { return legalTarget(state, pointer) !== undefined; }
export function battlefieldTarget(state: TargetingState | null, card: CardView): TargetPointer | undefined {
  return state?.groups?.[state.groupIndex ?? 0]?.legalTargets.find(target =>
    target.cardUuid === card.uuid && (target.zone === undefined || target.zone === 'battlefield') &&
    (target.zoneRevision === undefined || target.zoneRevision === (card.state.zoneRevision ?? 0)));
}
export function stackTarget(state: TargetingState | null, uuid: string): TargetPointer | undefined {
  return state?.groups?.[state.groupIndex ?? 0]?.legalTargets.find(target => target.stackUuid === uuid);
}
export function needsTargets(card: CardView) { return card.targetGroups.cast_spell?.[0]?.targeting ?? null; }

/** Rebase an unsent draft onto fresh server candidates without changing card incarnations. */
export function refreshTargeting(state: TargetingState | null, room: PlayerView): TargetingState | null {
  if (room.status !== 'playing') return null;
  const choice = room.pendingChoice;
  if (choice?.kind === 'targets' && choice.playerId === room.viewerId && choice.boardSource) {
    const options = choice.options.flatMap(option => option.target ? [{ id: option.id, target: option.target }] : []);
    if (options.length === 0 || options.length !== choice.options.length) return null;
    const targeting = { type: 'any' as const, minTargets: choice.min, maxTargets: choice.max, required: choice.min > 0 };
    const collected = state?.choice?.id === choice.id ? state.collected.flatMap(previous => {
      const match = options.find(({ target }) => targetKey(target) === targetKey(previous) && target.zoneRevision === previous.zoneRevision);
      return match ? [match.target] : [];
    }) : [];
    return { ...choice.boardSource, actionId: ACTION_IDS.choose, targeting, collected,
      choice: { id: choice.id, cancellable: choice.cancellable, options },
      groups: [{ id: choice.id, targeting, legalTargets: options.map(option => option.target) }] };
  }
  if (!state || state.choice || choice) return null;
  const card = state.zone === 'hand' ? room.players[room.viewerId]?.hand.find(card => card.uuid === state.cardUuid)
    : room.battlefield.find(card => card.uuid === state.cardUuid);
  if (!card) return null;
  const fresh = createTargetingState(card, state.zone, state.actionId, state.data);
  if (!fresh?.groups || !state.groups || fresh.groups.map(group => group.id).join() !== state.groups.map(group => group.id).join()) return null;
  const canonical = (index: number, pointer: TargetPointer) => fresh.groups![index].legalTargets.find(candidate =>
    targetKey(candidate) === targetKey(pointer) && (pointer.zoneRevision === undefined || candidate.zoneRevision === pointer.zoneRevision));
  if (state.completedGroups?.some((group, index) => group.targets.some(pointer => !canonical(index, pointer)))) return fresh;
  const index = state.groupIndex ?? 0;
  return { ...state, groups: fresh.groups, targeting: fresh.groups[index].targeting,
    collected: state.collected.flatMap(pointer => { const next = canonical(index, pointer); return next ? [next] : []; }) };
}
