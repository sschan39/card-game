import type { CardView, ImpactAnchor } from '@card-game/protocol';

const permanentAnchor = (uuid: string, revision: number) => `battlefield:${uuid}:${revision}`;
export const cardAnchor = (zone: 'hand' | 'battlefield', card: CardView) =>
  zone === 'battlefield' ? permanentAnchor(card.uuid, card.state.zoneRevision ?? 0)
    : `hand:${card.uuid}:${card.state.zoneRevision ?? 0}`;
export const stackAnchor = (uuid: string) => `stack:${uuid}`;
export const seatAnchor = (zone: 'deck' | 'hand' | 'graveyard' | 'exile' | 'life' | 'mana', id: string) => `${zone}-seat:${id}`;
export const STACK_LANE = 'stack-lane';
export const TABLE_CENTER = 'table-center';

export function impactAnchor(reference: ImpactAnchor): string {
  switch (reference.kind) {
    case 'permanent': return permanentAnchor(reference.cardUuid, reference.zoneRevision);
    case 'player': return seatAnchor('life', reference.playerId);
    case 'stack': return stackAnchor(reference.stackUuid);
  }
}

export type Anchor = { element: HTMLElement; rect: DOMRect; card: HTMLElement | null; faceRect?: DOMRect; tokenMembers?: string[] };
export type Anchors = Map<string, Anchor>;

/** A target that regrouped still receives this outcome in its previous individual slot. */
export function motionAnchor(key: string, before: Anchors, after: Anchors) {
  const previous = before.get(key);
  const current = after.get(key);
  return current?.tokenMembers && previous ? previous : current ?? previous;
}

export function center(rect: DOMRect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** A scrolled-out card has no visible endpoint. */
export function measureAnchors(board: HTMLElement): Anchors {
  const anchors: Anchors = new Map();
  for (const element of board.querySelectorAll<HTMLElement>('[data-board-anchor]')) {
    if (element.dataset.laneOffscreen !== undefined || element.parentElement?.dataset.laneOffscreen !== undefined) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const { x, y } = center(rect);
    const viewport = element.closest('.permanent-lane, .stack-display')?.getBoundingClientRect();
    const row = (element.closest('.permanent-support-lines') ??
      element.closest('.permanent-line, .hand-cards'))?.getBoundingClientRect();
    if ((viewport && (x < viewport.left || x > viewport.right || y < viewport.top || y > viewport.bottom)) ||
        (row && (x < row.left || x > row.right))) continue;
    const key = element.dataset.boardAnchor!;
    const aliases = element.dataset.boardTokenMembers?.split(' ') ?? [];
    const card = element.querySelector<HTMLElement>('.card, .stack-effect-card');
    const anchor: Anchor = { element, rect, card, faceRect: card?.getBoundingClientRect(),
      tokenMembers: aliases.length ? [key, ...aliases] : undefined };
    anchors.set(key, anchor);
    for (const alias of aliases) anchors.set(alias, anchor);
  }
  return anchors;
}
