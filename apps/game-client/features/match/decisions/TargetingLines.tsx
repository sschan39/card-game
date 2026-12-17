import { useId, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';
import type { PlayerView, TargetPointer } from '@card-game/protocol';
import { useGameStore } from '../../../store/gameStore';
import { cardAnchor, center, measureAnchors, seatAnchor, stackAnchor } from '../motion/board-anchors';
import { motionTiming } from '../../../config/animations';

function targetAnchor(room: PlayerView, pointer: TargetPointer) {
  if (pointer.stackUuid) return stackAnchor(pointer.stackUuid);
  if (pointer.playerId) return seatAnchor('life', pointer.playerId);
  const matches = (card: PlayerView['battlefield'][number]) => card.uuid === pointer.cardUuid &&
    (pointer.zoneRevision === undefined || (card.state.zoneRevision ?? 0) === pointer.zoneRevision);
  const permanent = room.battlefield.find(matches);
  if (permanent) return cardAnchor('battlefield', permanent);
  const handCard = room.players[room.viewerId]?.hand.find(matches);
  return handCard ? cardAnchor('hand', handCard) : undefined;
}

type Link = { from: string; to: string; kind: 'attack' | 'block' | 'skill'; draft?: boolean; order?: number };
type Line = { id: string; link: Link; x: number; y: number; length: number; angle: number; curve?: string };

function skillCurve(x: number, y: number, endX: number, endY: number) {
  const dx = endX - x;
  const dy = endY - y;
  const bend = Math.min(88, Math.hypot(dx, dy) * 0.27);
  const sign = dx > 0 ? 1 : -1;
  if (Math.abs(dx) < 18) return `M ${x} ${y} Q ${x + bend} ${y + dy / 2}, ${endX} ${endY}`;
  return `M ${x} ${y} C ${x + sign * bend} ${y}, ${endX - sign * bend} ${endY}, ${endX} ${endY}`;
}

function stackCreatureCurve(
  source: DOMRect, destination: DOMRect, target: HTMLElement, stage: HTMLDivElement, origin: { x: number; y: number },
) {
  const lane = target.closest('.permanent-front');
  const divider = stage.querySelector('.battlefield-divider')?.getBoundingClientRect();
  const dock = stage.querySelector('.board-stack')?.getBoundingClientRect();
  if (!lane || !divider || !dock || dock.left < divider.right) return undefined;
  const slots = [...lane.querySelectorAll('.permanent-slot')].map(slot => slot.getBoundingClientRect());
  const player = !!lane.closest('.board-half-you');
  const farRow = player
    ? destination.top > Math.min(...slots.map(slot => slot.top)) + 8
    : destination.bottom < Math.max(...slots.map(slot => slot.bottom)) - 8;
  const below = player === farRow;
  const x = source.left - origin.x - 2;
  const y = center(source).y - origin.y;
  const endX = center(destination).x - origin.x;
  const endY = (below ? destination.bottom + 4 : destination.top - 4) - origin.y;
  const approach = endY + (below ? 9 : -9);
  const seam = (player ? divider.bottom + 3 : divider.top - 3) - origin.y;
  const gutter = Math.min(x - 6, dock.left - origin.x - 4);
  let path = `M ${x} ${y} C ${x - 8} ${y}, ${gutter + 6} ${seam}, ${gutter} ${seam}`;
  if (farRow) {
    const edge = Math.max(...slots.map(slot => slot.right)) - origin.x + 7;
    const corridor = Math.min(gutter, edge);
    const turn = Math.sign(approach - seam) * 5;
    path += ` H ${Math.min(gutter, corridor + 5)} Q ${corridor} ${seam} ${corridor} ${seam + turn}
      V ${approach - turn} Q ${corridor} ${approach} ${corridor - 5} ${approach}
      C ${(corridor + endX) / 2} ${approach}, ${endX} ${approach}, ${endX} ${endY}`;
  } else {
    path += ` C ${(gutter + endX) / 2} ${seam}, ${endX} ${approach}, ${endX} ${endY}`;
  }
  return path;
}

/** Draw combat and spell links across the table without taking space from either battlefield. */
export function TargetingLines({ board, room, stackPreview }: {
  board: RefObject<HTMLDivElement | null>; room: PlayerView; stackPreview?: string | null;
}) {
  const targeting = useGameStore(state => state.targeting);
  const selection = useGameStore(state => state.combatSelection);
  const [lines, setLines] = useState<Line[]>([]);
  const marker = useId();

  useLayoutEffect(() => {
    const stage = board.current;
    if (!stage) return;
    const links: Link[] = [];
    const defender = room.activeTurnPlayerId === room.player1Id ? room.player2Id : room.player1Id;
    const permanent = (uuid: string) => {
      const card = room.battlefield.find(value => value.uuid === uuid);
      return card && cardAnchor('battlefield', card);
    };
    const attack = (from: string, draft = false) => {
      if (defender) links.push({ from, to: seatAnchor('life', defender), kind: 'attack', draft });
    };
    for (const uuid of selection.attackers) {
      const from = permanent(uuid);
      if (from) attack(from, true);
    }
    for (const group of room.combat) {
      const from = cardAnchor('battlefield', group.attacker);
      const pending = selection.blockerPairs.filter(pair => pair.attackerUuid === group.uuid);
      for (const blocker of group.blockers) links.push({ from, to: cardAnchor('battlefield', blocker), kind: 'block' });
      for (const pair of pending) {
        const to = permanent(pair.blockerUuid);
        if (to) links.push({ from, to, kind: 'block', draft: true });
      }
      if (!group.blocked && !group.blockers.length && !pending.length) attack(from);
    }
    const effect = room.stack.find(entry => entry.uuid === stackPreview) ?? room.stack[room.stack.length - 1];
    if (!targeting && effect && !effect.countered && !effect.fizzled) for (const [order, pointer] of (effect.targets ?? []).entries()) {
      const to = targetAnchor(room, pointer);
      if (to) links.push({ from: stackAnchor(effect.uuid), to, kind: 'skill', order });
    }

    const source = targeting?.zone === 'hand'
      ? room.players[room.viewerId]?.hand.find(card => card.uuid === targeting.cardUuid)
      : room.battlefield.find(card => card.uuid === targeting?.cardUuid);
    const from = targeting && source ? cardAnchor(targeting.zone, source) : undefined;
    const toAnchors = (pointers: readonly TargetPointer[]) => pointers
      .map(pointer => targetAnchor(room, pointer)).filter((anchor): anchor is string => !!anchor);
    const selected = new Set(toAnchors([...targeting?.completedGroups?.flatMap(group => group.targets) ?? [], ...targeting?.collected ?? []]));
    const candidates = toAnchors(targeting?.groups?.[targeting.groupIndex ?? 0]?.legalTargets ?? []);
    if (from) for (const to of selected) links.push({ from, to, kind: 'skill' });
    if (!links.length && !(from && candidates.length)) { setLines([]); return; }

    let hover: string | undefined;
    let frame = 0;
    let marked = new Map<HTMLElement, 'confirmed' | 'preview'>();
    let sources = new Set<HTMLElement>();
    const moving = new Set<Element>();
    const draw = () => {
      frame = 0;
      const anchors = measureAnchors(stage);
      const bounds = stage.getBoundingClientRect();
      const origin = { x: bounds.left + stage.clientLeft, y: bounds.top + stage.clientTop };
      const preview = hover && candidates.includes(hover) ? hover : candidates.length === 1 ? candidates[0] : undefined;
      const current = from && preview && !selected.has(preview)
        ? [...links, { from, to: preview, kind: 'skill' as const, draft: true }] : links;
      const nextMarked = new Map<HTMLElement, 'confirmed' | 'preview'>();
      const nextSources = new Set<HTMLElement>();
      const rendered = new Set<string>();
      const nextLines = current.flatMap(link => {
        const start = anchors.get(link.from), target = anchors.get(link.to);
        if (link.kind === 'skill') {
          if (start?.element.dataset.boardAnchor === link.from) nextSources.add(start.card ?? start.element);
          if (target?.element.dataset.boardAnchor !== link.to) return [];
          const endpoint = target.card ?? target.element;
          if (!link.draft || !nextMarked.has(endpoint)) nextMarked.set(endpoint, link.draft ? 'preview' : 'confirmed');
          if (start?.element.dataset.boardAnchor !== link.from) return [];
        }
        if (!start || !target || start === target) return [];
        const id = link.kind + ':' + link.from + '>' + link.to;
        if (rendered.has(id)) return [];
        rendered.add(id);
        const startRect = start.faceRect ?? start.rect;
        const targetRect = target.faceRect ?? target.rect;
        const a = center(startRect), b = center(targetRect);
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
        if (!distance) return [];
        const ux = dx / distance, uy = dy / distance;
        const edge = (rect: DOMRect) => Math.min(rect.width / 2 / Math.abs(ux), rect.height / 2 / Math.abs(uy));
        const startInset = edge(startRect), length = distance - startInset - edge(targetRect);
        if (length < 7) return [];
        const x = a.x - origin.x + ux * startInset;
        const y = a.y - origin.y + uy * startInset;
        const stackCurve = link.from.startsWith('stack:') && link.kind === 'skill'
          ? stackCreatureCurve(startRect, targetRect, target.element, stage, origin) : undefined;
        return [{ id, link, length, angle: Math.atan2(dy, dx), x, y,
          curve: link.kind === 'skill'
            ? stackCurve ?? skillCurve(x, y, x + ux * (length - 3), y + uy * (length - 3)) : undefined }];
      });
      for (const element of marked.keys()) if (!nextMarked.has(element)) element.removeAttribute('data-effect-target');
      for (const [element, state] of nextMarked) if (marked.get(element) !== state) element.setAttribute('data-effect-target', state);
      for (const element of sources) if (!nextSources.has(element)) element.removeAttribute('data-effect-source');
      for (const element of nextSources) if (!sources.has(element)) element.setAttribute('data-effect-source', '');
      marked = nextMarked;
      sources = nextSources;
      setLines(nextLines);
      for (const element of moving) if (!element.isConnected) moving.delete(element);
      if (moving.size) schedule();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const pointAt = (event: Event) => {
      const element = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-board-anchor]') : null;
      hover = element?.dataset.boardAnchor;
      schedule();
    };
    const clear = () => { hover = undefined; schedule(); };
    const blur = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node) || !stage.contains(event.relatedTarget)) clear();
    };
    const move = (event: TransitionEvent) => {
      if (event.propertyName !== 'translate' || !(event.target instanceof Element)) return;
      if (event.type === 'transitionrun') moving.add(event.target);
      else moving.delete(event.target);
      schedule();
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    for (const lane of stage.querySelectorAll('.permanent-front, .permanent-resource-lane, .board-stack, .hand-cards')) resize.observe(lane);
    draw();
    stage.addEventListener('pointerover', pointAt);
    stage.addEventListener('focusin', pointAt);
    stage.addEventListener('focusout', blur);
    stage.addEventListener('pointerleave', clear);
    stage.addEventListener('scroll', schedule, true);
    stage.addEventListener('transitionend', schedule);
    stage.addEventListener('transitionrun', move);
    stage.addEventListener('transitionend', move);
    stage.addEventListener('transitioncancel', move);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      for (const element of marked.keys()) element.removeAttribute('data-effect-target');
      for (const element of sources) element.removeAttribute('data-effect-source');
      stage.removeEventListener('pointerover', pointAt);
      stage.removeEventListener('focusin', pointAt);
      stage.removeEventListener('focusout', blur);
      stage.removeEventListener('pointerleave', clear);
      stage.removeEventListener('scroll', schedule, true);
      stage.removeEventListener('transitionend', schedule);
      stage.removeEventListener('transitionrun', move);
      stage.removeEventListener('transitionend', move);
      stage.removeEventListener('transitioncancel', move);
    };
  }, [board, room, targeting, selection, stackPreview]);

  if (!lines.length) return null;
  return <div className="board-targeting" aria-hidden="true">
    <svg className="board-skill-links">
      <defs><marker id={marker} viewBox="0 0 10 8" refX="9" refY="4" markerWidth="10" markerHeight="8"
        orient="auto" markerUnits="userSpaceOnUse"><path d="M 0 0 L 10 4 L 0 8 L 2 4 Z" fill="context-stroke" /></marker></defs>
      {lines.filter(line => line.curve).map(line => <path key={line.id} d={line.curve}
        pathLength={line.link.draft ? undefined : 1} data-secondary={!!line.link.order || undefined}
        className={line.link.draft ? 'is-draft' : undefined}
        style={{ '--line-in': `${motionTiming.targetRevealMs}ms`, '--line-wait': `${Math.min(line.link.order ?? 0, 3) * 38}ms` } as CSSProperties}
        markerEnd={`url(#${marker})`} />)}
    </svg>
    {lines.filter(line => !line.curve).map(line => <span key={line.id} data-kind={line.link.kind} className={line.link.draft ? 'is-draft' : undefined} style={{
      left: line.x, top: line.y, width: line.length, transform: `rotate(${line.angle}rad)`,
    }} />)}
  </div>;
}
