import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { DamageImpactView, PlayerView } from '@card-game/protocol';
import { useGameStore } from '../store/gameStore';
import { deriveBoardCues, deriveImpactCues, type BoardCue } from './board-transitions';
import { center, impactAnchor, measureAnchors, type Anchor, type Anchors } from './board-anchors';
import { playImpact } from './impact-motion';
import { clientUi } from '../config';

const timing = clientUi.boardMotion;

function playTokenCue(kind: 'token-appear' | 'token-cease', anchor: Anchor, after: Anchors, layer: HTMLElement, delay: number, holdOrigin = true) {
  if (kind === 'token-appear') {
    return anchor.element.animate([
      { opacity: 0.35, scale: '.92', boxShadow: '0 0 16px #f4cb76' },
      { opacity: 1, scale: '1', boxShadow: '0 0 0 transparent' },
    ], { duration: 320, easing: 'ease-out' });
  }

  const remaining = anchor.tokenMembers?.map(member => after.get(member)).find(Boolean);
  if (remaining) {
    return remaining.element.animate([
      { boxShadow: '0 0 12px #b7c0bb99' }, { boxShadow: '0 0 0 transparent' },
    ], { duration: 260, delay, easing: 'ease-out' });
  }
  if (!anchor.card) return;
  const visual = document.createElement('div');
  const { x, y } = center(anchor.rect);
  visual.className = 'board-flight board-token-ghost';
  visual.style.width = `${anchor.rect.width}px`;
  visual.style.height = `${anchor.rect.height}px`;
  visual.append(anchor.card.cloneNode(true));
  layer.append(visual);
  const animation = visual.animate([
    { transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`, opacity: 0.9 },
    { transform: `translate3d(${x}px, ${y - 12}px, 0) translate(-50%, -50%) scale(.88)`, opacity: 0 },
  ], { duration: 350, delay, easing: 'ease-in', ...(holdOrigin ? { fill: 'backwards' } : {}) });
  animation.onfinish = animation.oncancel = () => visual.remove();
  return animation;
}

function playFlight(visual: HTMLElement, origin: Anchor, destination: Anchor, layer: HTMLElement, delay: number, landingFace?: HTMLElement, holdOrigin = false) {
  const start = center(origin.rect);
  const end = center(destination.rect);
  const duration = 330;
  const position = (x: number, y: number, scale: number) =>
    `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
  layer.append(visual);
  const animation = visual.animate([
    { transform: position(start.x, start.y, origin.card ? 0.9 : 0.55), opacity: 0.9 },
    { transform: position(start.x + (end.x - start.x) * .82, start.y + (end.y - start.y) * .82 - 14, 1), opacity: 1, offset: .66 },
    { transform: position(end.x, end.y, destination.card ? 1 : .55), opacity: 0 },
  ], { duration, delay, ...(holdOrigin ? { fill: 'backwards' } : {}), easing: 'cubic-bezier(.2, .65, .3, 1)' });
  // Keep the confirmed card in the layout and available to the game. Only
  // its face fades in as the copy lands. Shared stack faces stay visible.
  const landing = landingFace?.animate([
    { opacity: 0 }, { opacity: 0, offset: .72 }, { opacity: 1 },
  ], { duration, delay, fill: 'backwards', easing: 'linear' });
  landing?.finished.catch(() => undefined);
  animation.onfinish = animation.oncancel = () => {
    visual.remove();
    landing?.cancel();
  };
  return animation;
}

function playCue(cue: Exclude<BoardCue, { kind: 'token-appear' | 'token-cease' | 'draw-hidden' }>, before: Anchors, after: Anchors, layer: HTMLElement, delay = 0, holdOrigin = false) {
  if (cue.kind === 'pulse') {
    const color = cue.tone === 'scorch' ? '#ff9253' : cue.tone === 'status' ? '#8edbff' : '#e8cb7d';
    return after.get(cue.at)?.element.animate([
      { boxShadow: `inset 0 0 0 1px ${color}, 0 0 1.25rem ${color}77` },
      { boxShadow: 'inset 0 0 0 1px transparent, 0 0 0.15rem transparent' },
    ], { duration: 440, easing: 'ease-out' });
  }

  const destination = cue.kind === 'number' ? after.get(cue.at) ?? before.get(cue.at) : after.get(cue.to);
  if (!destination) return;
  const end = center(destination.rect);
  const visual = document.createElement('div');
  let animation: Animation;
  if (cue.kind === 'number') {
    visual.className = `board-number ${cue.amount < 0 ? 'is-damage' : 'is-gain'}`;
    visual.textContent = cue.amount > 0 ? `+${cue.amount}` : String(cue.amount);
    visual.style.left = `${end.x}px`;
    visual.style.top = `${end.y - 8}px`;
    layer.append(visual);
    animation = visual.animate([
      { transform: 'translate(-50%, -40%) scale(.85)', opacity: 0 },
      { transform: 'translate(-50%, -105%) scale(1.1)', opacity: 1, offset: 0.22 },
      { transform: 'translate(-50%, -190%) scale(1)', opacity: 0 },
    ], { duration: 690, delay, easing: 'ease-out' });
  } else {
    const origin = before.get(cue.from);
    if (!origin) return playCue({ kind: 'pulse', at: cue.to }, before, after, layer);
    const face = destination.card ?? origin.card;
    visual.className = 'board-flight';
    if (face) {
      visual.append(face.cloneNode(true));
      visual.style.width = `${face.offsetWidth || (destination.card ? destination.rect.width : origin.rect.width)}px`;
    } else {
      visual.classList.add('board-flight-label');
      visual.textContent = cue.card.name;
    }
    const landingFace = destination.tokenMembers ? undefined : destination.card ?? undefined;
    return playFlight(visual, origin, destination, layer, delay, landingFace, holdOrigin);
  }
  animation.onfinish = animation.oncancel = () => visual.remove();
  return animation;
}

/** Measure the old board before React commits and play against the new DOM.
 * Several deltas in one render produce one visual diff. State updates never wait for motion.
 */
export function useBoardMotion(board: RefObject<HTMLDivElement | null>, layer: RefObject<HTMLDivElement | null>, room: PlayerView | null, impactSound?: (delay: number) => void) {
  const seq = useGameStore(state => state.lastSeq);
  const pending = useRef<{ view: PlayerView; anchors: Anchors; cues: BoardCue[]; impacts: DamageImpactView[] } | null>(null);
  const active = useRef(new Set<Animation>());
  const awaitingSnapshotRender = useRef(false);

  useLayoutEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reset = () => {
      pending.current = null;
      for (const animation of active.current) animation.cancel();
      active.current.clear();
    };
    const unsubscribe = useGameStore.subscribe((next, previous) => {
      if (next.roomSync !== 'live' || !next.room) { reset(); return; }
      if (next.viewUpdate === 'snapshot') {
        if (next.room === previous.room && next.lastSeq === previous.lastSeq && previous.viewUpdate === 'snapshot') return;
        awaitingSnapshotRender.current = true;
        reset();
        return;
      }
      if (awaitingSnapshotRender.current || next.lastSeq === previous.lastSeq) return;
      if (pending.current) {
        pending.current.cues = deriveBoardCues(pending.current.view, next.room);
        pending.current.impacts = [...pending.current.impacts, ...next.lastImpacts ?? []].slice(0, 12);
        return;
      }
      if (reduced.matches || !previous.room || typeof board.current?.animate !== 'function') return;
      const cues = deriveBoardCues(previous.room, next.room);
      const impacts = next.lastImpacts ?? [];
      if (cues.length || impacts.length) pending.current = { view: previous.room, anchors: measureAnchors(board.current), cues, impacts };
    });
    reduced.addEventListener('change', reset);
    return () => {
      reset();
      unsubscribe();
      reduced.removeEventListener('change', reset);
    };
  }, [board]);

  useLayoutEffect(() => {
    awaitingSnapshotRender.current = false;
    const frame = pending.current;
    pending.current = null;
    const stage = board.current;
    const effects = layer.current;
    if (!frame || !room || !stage || !effects) return;
    const after = measureAnchors(stage);
    const animations: Animation[] = [];
    const contact = new Map<string, number>();
    const departures = new Map<string, { delay: number; holdOrigin: boolean }>();
    let impactsPlayed = 0;
    for (const cue of deriveImpactCues(frame.impacts)) {
      const delay = Math.min(impactsPlayed * timing.impactStaggerMs, timing.maxImpactStaggerMs);
      const beat = playImpact(cue, frame.anchors, after, effects, delay);
      if (!beat) continue;
      impactsPlayed++;
      animations.push(...beat.animations);
      contact.set(cue.at, Math.max(beat.contactAt, contact.get(cue.at) ?? 0));
      if (cue.reciprocal && cue.from) contact.set(cue.from, Math.max(beat.contactAt, contact.get(cue.from) ?? 0));
      for (const anchor of [cue.from, cue.at]) {
        if (!anchor || !frame.anchors.has(anchor) || after.has(anchor)) continue;
        const previous = departures.get(anchor);
        departures.set(anchor, {
          delay: Math.max(beat.departureAt, previous?.delay ?? 0),
          holdOrigin: !beat.lunged && previous?.holdOrigin !== false,
        });
      }
    }
    if (frame.impacts.length) impactSound?.(contact.size ? Math.min(...contact.values()) : 0);
    const damage = new Map<string, number>();
    for (const hit of frame.impacts) {
      // Life seals show the authoritative life change, which can differ from damage dealt.
      if (!hit.amount || hit.target.kind !== 'permanent') continue;
      const anchor = impactAnchor(hit.target);
      damage.set(anchor, (damage.get(anchor) ?? 0) + hit.amount);
    }
    for (const [at, amount] of damage) {
      const animation = playCue({ kind: 'number', at, amount: -amount }, frame.anchors, after, effects, contact.get(at));
      if (animation) animations.push(animation);
    }
    const animatedTokens = { 'token-appear': new Set<Anchor>(), 'token-cease': new Set<Anchor>() };
    let played = 0;
    for (const cue of frame.cues) {
      if (played >= 12) break;
      if (cue.kind === 'number' && damage.has(cue.at)) continue;
      if (cue.kind === 'draw-hidden') {
        const origin = frame.anchors.get(cue.from);
        const destination = after.get(cue.to);
        if (origin && destination) {
          const count = Math.min(cue.count, 3, 12 - played);
          for (let i = 0; i < count; i++) {
            const visual = document.createElement('div');
            visual.className = 'board-flight board-flight-back';
            animations.push(playFlight(visual, origin, destination, effects, i * 55));
            played++;
          }
        }
        continue;
      }
      const anchor = cue.kind === 'move' ? cue.from : cue.at;
      const departure = departures.get(anchor);
      const delay = cue.kind === 'number' ? contact.get(anchor) ?? 0 : departure?.delay ?? 0;
      let animation: Animation | undefined;
      if (cue.kind === 'token-appear' || cue.kind === 'token-cease') {
        const slot = (cue.kind === 'token-appear' ? after : frame.anchors).get(anchor);
        if (!slot || animatedTokens[cue.kind].has(slot)) continue;
        animatedTokens[cue.kind].add(slot);
        animation = playTokenCue(cue.kind, slot, after, effects, delay, departure?.holdOrigin);
      } else {
        animation = playCue(cue, frame.anchors, after, effects, delay, departure?.holdOrigin);
      }
      if (animation) {
        animations.push(animation);
        played++;
      }
    }
    for (const animation of animations) {
      active.current.add(animation);
      const forget = () => active.current.delete(animation);
      animation.finished.then(forget, forget);
    }
  }, [room, seq, board, layer, impactSound]);
}
