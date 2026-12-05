import { center, type Anchor, type Anchors } from './board-anchors';
import type { BoardCue } from './board-transitions';
import { animateOverlay } from './animate-overlay';
import { motionTiming as timing } from '../../../config/animations';

export function playTokenCue(kind: 'token-appear' | 'token-cease', anchor: Anchor, after: Anchors, layer: HTMLElement, delay: number, holdOrigin = true) {
  if (kind === 'token-appear') {
    return anchor.element.animate([
      { opacity: 0.35, scale: '.92', boxShadow: '0 0 16px #f4cb76' },
      { opacity: 1, scale: '1', boxShadow: '0 0 0 transparent' },
    ], { duration: timing.tokenAppearMs, easing: 'ease-out' });
  }

  const remaining = anchor.tokenMembers?.map(member => after.get(member)).find(Boolean);
  if (remaining) {
    return remaining.element.animate([
      { boxShadow: '0 0 12px #b7c0bb99' }, { boxShadow: '0 0 0 transparent' },
    ], { duration: timing.tokenStackPulseMs, delay, easing: 'ease-out' });
  }
  if (!anchor.card) return;
  const visual = document.createElement('div');
  const { x, y } = center(anchor.rect);
  visual.className = 'board-flight board-token-ghost';
  visual.style.width = `${anchor.rect.width}px`;
  visual.style.height = `${anchor.rect.height}px`;
  visual.append(anchor.card.cloneNode(true));
  return animateOverlay(layer, visual, [
    { transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`, opacity: 0.9 },
    { transform: `translate3d(${x}px, ${y - 12}px, 0) translate(-50%, -50%) scale(.88)`, opacity: 0 },
  ], { duration: timing.tokenCeaseMs, delay, easing: 'ease-in', ...(holdOrigin ? { fill: 'backwards' } : {}) });
}

export function playFlight(visual: HTMLElement, origin: Anchor, destination: Anchor, layer: HTMLElement, delay: number,
  { landingFace, holdOrigin = false, toGraveyard = false }: { landingFace?: HTMLElement; holdOrigin?: boolean; toGraveyard?: boolean } = {}) {
  const start = center(origin.rect);
  const end = center(destination.rect);
  const duration = toGraveyard ? timing.graveyardFlightMs : timing.cardFlightMs;
  const position = (x: number, y: number, scale: number) =>
    `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
  const graveyardFit = Math.min(1, destination.rect.width / origin.rect.width, destination.rect.height / origin.rect.height);
  const settled = position(end.x, end.y, graveyardFit);
  let landing: Animation | undefined;
  const frames = toGraveyard ? [
    { transform: position(start.x, start.y, 1), opacity: 1, easing: 'ease-out' },
    // Reach the pile before fading so the destination reads clearly.
    { transform: settled, opacity: 1, offset: .85 },
    { transform: settled, opacity: 0 },
  ] : [
    { transform: position(start.x, start.y, origin.card ? 0.9 : 0.55), opacity: 0.9 },
    { transform: position(start.x + (end.x - start.x) * .82, start.y + (end.y - start.y) * .82 - 14, 1), opacity: 1, offset: .66 },
    { transform: position(end.x, end.y, destination.card ? 1 : .55), opacity: 0 },
  ];
  const animation = animateOverlay(layer, visual, frames, {
    duration, delay, ...(holdOrigin ? { fill: 'backwards' } : {}),
    easing: toGraveyard ? 'linear' : 'cubic-bezier(.2, .65, .3, 1)',
  }, () => landing?.cancel());
  // Keep the confirmed card in the layout and available to the game. Only
  // its face fades in as the copy lands. Shared stack faces stay visible.
  landing = landingFace?.animate([
    { opacity: 0 }, { opacity: 0, offset: .72 }, { opacity: 1 },
  ], { duration, delay, fill: 'backwards', easing: 'linear' });
  landing?.finished.catch(() => undefined);
  return animation;
}

export function playCue(cue: Exclude<BoardCue, { kind: 'token-appear' | 'token-cease' | 'draw-hidden' }>, before: Anchors, after: Anchors, layer: HTMLElement, delay = 0, holdOrigin = false) {
  if (cue.kind === 'pulse') {
    const color = cue.tone === 'scorch' ? '#ff9253' : cue.tone === 'status' ? '#8edbff' : '#e8cb7d';
    return after.get(cue.at)?.element.animate([
      { boxShadow: `inset 0 0 0 1px ${color}, 0 0 1.25rem ${color}77` },
      { boxShadow: 'inset 0 0 0 1px transparent, 0 0 0.15rem transparent' },
    ], { duration: timing.statusPulseMs, easing: 'ease-out' });
  }

  const destination = cue.kind === 'number' ? after.get(cue.at) ?? before.get(cue.at) : after.get(cue.to);
  if (!destination) return;
  const end = center(destination.rect);
  const visual = document.createElement('div');
  if (cue.kind === 'number') {
    visual.className = `board-number ${cue.amount < 0 ? 'is-damage' : 'is-gain'}`;
    visual.textContent = cue.amount > 0 ? `+${cue.amount}` : String(cue.amount);
    visual.style.left = `${end.x}px`;
    visual.style.top = `${end.y - 8}px`;
    return animateOverlay(layer, visual, [
      { transform: 'translate(-50%, -40%) scale(.85)', opacity: 0 },
      { transform: 'translate(-50%, -105%) scale(1.1)', opacity: 1, offset: 0.22 },
      { transform: 'translate(-50%, -190%) scale(1)', opacity: 0 },
    ], { duration: timing.floatingNumberMs, delay, easing: 'ease-out' });
  } else {
    const origin = before.get(cue.from);
    if (!origin) return playCue({ kind: 'pulse', at: cue.to }, before, after, layer);
    const face = destination.card ?? origin.card;
    visual.className = cue.toGraveyard ? 'board-flight board-flight-to-graveyard' : 'board-flight';
    if (face) {
      visual.append(face.cloneNode(true));
      visual.style.width = `${face.offsetWidth || (destination.card ? destination.rect.width : origin.rect.width)}px`;
    } else {
      visual.classList.add('board-flight-label');
      visual.textContent = cue.card.name;
    }
    const landingFace = destination.tokenMembers ? undefined : destination.card ?? undefined;
    return playFlight(visual, origin, destination, layer, delay, { landingFace, holdOrigin, toGraveyard: cue.toGraveyard });
  }
}
