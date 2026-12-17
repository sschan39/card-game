import { cardArt } from '@card-game/ui';
import { center, motionAnchor, type Anchor, type Anchors } from './board-anchors';
import type { BoardCue } from './board-transitions';
import { animateOverlay } from './animate-overlay';
import { motionTiming as timing, pulsePalettes, setAnimationPalette } from '../../../config/animations';
import { playEmphasis } from './emphasis-motion';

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
  { landingFace, holdOrigin = false, toGraveyard = false, lift = false, landingRate = 1,
    duration = toGraveyard ? timing.graveyardFlightMs : timing.cardFlightMs }:
    { landingFace?: HTMLElement; holdOrigin?: boolean; toGraveyard?: boolean; duration?: number; lift?: boolean; landingRate?: number } = {}) {
  const start = center(origin.rect);
  const end = center(destination.rect);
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
    ...(lift ? [{ transform: position(start.x, start.y - 14, origin.card ? .96 : .65), opacity: 1, offset: .19 }] : []),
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
  if (landing && landingRate !== 1) landing.playbackRate = landingRate;
  landing?.finished.catch(() => undefined);
  return animation;
}

export function playConnection(cue: Extract<BoardCue, { kind: 'connection' }>, before: Anchors, after: Anchors,
  layer: HTMLElement, reduced: boolean, announce: boolean) {
  const origin = before.get(cue.from) ?? after.get(cue.from);
  const arrival = after.get(cue.at);
  if (!arrival) return [];
  const duration = timing.connectionMs;
  const palette = cue.release ? 'blue' : 'neutral';
  const end = center(arrival.faceRect ?? arrival.rect);
  const start = origin ? center(origin.faceRect ?? origin.rect) : end;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const travel = !reduced && length >= 8;
  const animations = announce ? [
    playEmphasis(arrival, layer, { palette, duration, delay: travel ? duration * .46 : 0, reduced }),
  ] : [];
  if (!travel) return animations;

  const visual = document.createElement('div');
  visual.className = 'board-attachment-link';
  setAnimationPalette(visual, palette);
  Object.assign(visual.style, {
    left: `${start.x}px`, top: `${start.y}px`, width: `${length}px`,
    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
  });
  animations.push(animateOverlay(layer, visual, [
    { scale: '.1 1', opacity: .2 }, { scale: '1 1', opacity: .9, offset: .48 }, { scale: '1 1', opacity: 0 },
  ], { duration, easing: 'ease-out' }));
  return animations;
}

export function playCue(cue: Exclude<BoardCue, { kind: 'token-appear' | 'token-cease' | 'connection' }>, before: Anchors, after: Anchors,
  layer: HTMLElement, delay = 0, holdOrigin = false, still = false, landingRate = 1) {
  if (cue.kind === 'tap') {
    const slot = after.get(cue.at);
    if (!slot?.card) return;
    const joinsStack = slot.tokenMembers?.some(member =>
      member !== cue.at && before.get(member)?.element === slot.element);
    if (joinsStack || !slot.element.matches('.permanent-slot')) {
      return playCue({ kind: 'pulse', at: cue.at }, before, after, layer, delay);
    }
    const tilt = 'var(--battlefield-tapped-tilt)';
    return slot.card.animate([
      { transform: cue.tapped ? 'none' : tilt },
      { transform: cue.tapped ? tilt : 'none' },
    ], { duration: timing.tapMs, easing: 'ease-out' });
  }

  if (cue.kind === 'pulse') {
    const anchor = after.get(cue.at);
    if (anchor) return playEmphasis(anchor, layer, {
      palette: pulsePalettes[cue.tone ?? 'default'], duration: timing.statusPulseMs, delay, reduced: still,
    });
    return;
  }

  const destination = cue.kind === 'number' ? motionAnchor(cue.at, before, after) : after.get(cue.to);
  if (!destination) return;
  const end = center(destination.rect);
  const visual = document.createElement('div');
  if (cue.kind === 'number') {
    visual.className = `board-number ${cue.amount < 0 ? 'is-damage' : 'is-gain'}`;
    visual.textContent = cue.amount > 0 ? `+${cue.amount}` : String(cue.amount);
    visual.style.left = `${end.x}px`;
    visual.style.top = `${end.y - 8}px`;
    if (still) {
      const readable = { transform: 'translate(-50%, -105%)', opacity: 1 };
      return animateOverlay(layer, visual, [readable, readable], { duration: timing.floatingNumberMs });
    }
    return animateOverlay(layer, visual, [
      { transform: 'translate(-50%, -40%) scale(.85)', opacity: 0 },
      { transform: 'translate(-50%, -105%) scale(1.1)', opacity: 1, offset: 0.22 },
      { transform: 'translate(-50%, -190%) scale(1)', opacity: 0 },
    ], { duration: timing.floatingNumberMs, delay, easing: 'ease-out' });
  } else {
    const origin = before.get(cue.from);
    if (!origin) return playCue({ kind: 'pulse', at: cue.to }, before, after, layer, delay);
    const cast = cue.to.startsWith('stack:');
    const face = cast ? origin.card ?? destination.card : destination.card ?? origin.card;
    visual.className = cue.toGraveyard ? 'board-flight board-flight-to-graveyard' : 'board-flight';
    if (cast) visual.dataset.castFlight = '';
    if (!cue.card) {
      visual.classList.add('board-flight-back');
      const back = document.createElement('span');
      back.className = 'card-back';
      visual.append(back);
    } else if (face) {
      visual.append(face.cloneNode(true));
      visual.style.width = `${face.offsetWidth || (face === destination.card ? destination.rect.width : origin.rect.width)}px`;
    } else {
      visual.classList.add('board-flight-label');
      visual.textContent = cue.card.name;
      const art = cardArt(cue.card.definitionId);
      if (art) {
        visual.classList.add('board-flight-thumbnail');
        visual.style.backgroundImage = `linear-gradient(0deg, #0b1512 10%, transparent 68%), url("${art}")`;
      }
    }
    const landingFace = cue.card && !destination.tokenMembers ? destination.card ?? undefined : undefined;
    return playFlight(visual, origin, destination, layer, delay, { landingFace, holdOrigin, toGraveyard: cue.toGraveyard, lift: cast, landingRate });
  }
}
