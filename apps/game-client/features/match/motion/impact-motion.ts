import { animateOverlay } from './animate-overlay';
import { center, motionAnchor, type Anchor, type Anchors } from './board-anchors';
import type { ImpactCue } from './board-transitions';
import { impactParts, motionTiming as timing, setAnimationPalette, type AnimationPalette } from '../../../config/animations';
import { playMark } from './effects/effect-motion';
import { clamp } from './effects/canvas-effect';
import { playSolarComet, playSolarImpact } from './effects/inferno';

type Point = ReturnType<typeof center>;
export type ImpactSound = 'impact' | 'inferno' | 'chime';

function position({ x, y }: Point, scale = 1) {
  return `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
}

function lunge(layer: HTMLElement, anchor: Anchor, landing: Anchor | undefined, contact: Point, delay: number) {
  if (!anchor.card) return [];
  const visual = document.createElement('div');
  visual.className = 'board-flight board-lunge';
  visual.style.width = `${anchor.card.offsetWidth || anchor.rect.width}px`;
  visual.append(anchor.card.cloneNode(true));
  const start = center(anchor.rect);
  const end = landing ? center(landing.rect) : contact;
  const duration = timing.combatContactMs + timing.combatRecoveryMs;
  let revealed: Animation | undefined;
  const flight = animateOverlay(layer, visual, [
    { transform: position(start), opacity: 0.85, easing: 'ease-in' },
    { transform: position(contact, 1.04), opacity: 1, offset: timing.combatContactMs / duration, easing: 'ease-out' },
    { transform: position(end, 0.96), opacity: 0 },
  ], { duration, delay }, () => revealed?.cancel());
  if (landing?.card?.isConnected) {
    const recovery = 1 - timing.combatRecoveryMs / duration * .34;
    revealed = landing.card.animate([
      { opacity: 0 }, { opacity: 0, offset: recovery }, { opacity: 1 },
    ], { duration, delay, easing: 'linear' });
    void revealed.finished.catch(() => undefined);
  }
  return [flight];
}

function projectile(layer: HTMLElement, start: Point, end: Point, shape: string, palette: AnimationPalette, delay: number, duration: number) {
  const visual = document.createElement('div');
  visual.className = 'board-projectile';
  visual.dataset.impact = palette;
  visual.dataset.projectile = shape;
  setAnimationPalette(visual, palette);
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const headOffset = shape === 'flame' ? ' translateX(-32%)' : '';
  const pose = (point: Point) => `${position(point)} rotate(${angle}rad)${headOffset}`;
  const frames = shape === 'flame' ? [
    { transform: pose(start) + ' scale(.45)', opacity: 0.45 },
    { transform: pose(start), opacity: 1, offset: 0.17 },
    { transform: pose(end) + ' scale(1.1)', opacity: 1 },
  ] : [
    { transform: pose(start), opacity: 0.65 },
    { transform: pose(end), opacity: 1 },
  ];
  return animateOverlay(layer, visual, frames, { delay, duration, easing: 'ease-in' });
}

function burst(layer: HTMLElement, point: Point, shape: string, palette: AnimationPalette, delay: number, duration: number) {
  const visual = document.createElement('div');
  visual.className = 'board-burst';
  visual.dataset.impact = palette;
  visual.dataset.burst = shape;
  setAnimationPalette(visual, palette);
  return animateOverlay(layer, visual, [
    { transform: position(point, 0.25), opacity: 0.95 },
    { transform: position(point, 1.15), opacity: 0.8, offset: 0.4 },
    { transform: position(point, 1.85), opacity: 0 },
  ], { delay, duration, easing: 'ease-out' });
}

/** The impact, number, and departing card share the time that the hit actually lands. */
export function playImpact(cue: ImpactCue, before: Anchors, after: Anchors, layer: HTMLElement, delay = 0,
  recipe = impactParts(cue.style, cue.sourceCardId), combatLunges = new Set<string>()) {
  const destination = motionAnchor(cue.at, before, after);
  if (!destination) return;
  const origin = cue.from && cue.from !== cue.at ? before.get(cue.from) ?? after.get(cue.from) : undefined;
  const end = center(destination.rect);
  const animations: Animation[] = [];
  let contactAt = delay;
  let point = end;
  let approach = -Math.PI / 4;
  const cinematic = recipe.projectile?.shape === 'solar-comet' || recipe.burst.shape === 'solar-impact';
  const scale = cinematic ? clamp(Math.min(window.innerWidth / 1180, window.innerHeight / 700), 0.55, 1.22) : 1;
  if (origin) {
    const start = center(origin.rect);
    approach = Math.atan2(end.y - start.y, end.x - start.x);
    if (cue.style !== 'combat' && recipe.projectile) {
      const shot = recipe.projectile;
      const comet = shot.shape === 'solar-comet'
        ? playSolarComet(layer, start, end, scale, recipe.palette, delay, shot.durationMs) : undefined;
      animations.push(comet ?? projectile(layer, start, end, shot.shape === 'solar-comet' ? 'flame' : shot.shape,
        recipe.palette, delay, shot.durationMs));
      contactAt += shot.durationMs;
    } else if (cue.style === 'combat' && origin.card) {
      contactAt += timing.combatContactMs;
      if (destination.card) point = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      for (const [key, anchor] of [[cue.from, origin], [cue.at, destination]] as const) {
        if (!key || combatLunges.has(key) || !anchor.card) continue;
        combatLunges.add(key);
        animations.push(...lunge(layer, before.get(key) ?? anchor, after.get(key), point, delay));
      }
    }
  }
  const lunged = cue.style === 'combat' && !!origin?.card;
  const hit = recipe.burst;
  const eruption = hit.shape === 'solar-impact'
    ? playSolarImpact(layer, point, approach, scale, recipe.palette, contactAt, hit.durationMs) : undefined;
  animations.push(eruption ?? burst(layer, point, hit.shape === 'solar-impact' ? 'embers' : hit.shape, recipe.palette, contactAt, hit.durationMs));
  if (recipe.mark) animations.push(playMark(recipe.mark, recipe.palette, point, layer, contactAt));
  return { animations, contactAt, lunged,
    sound: recipe.sound ?? (eruption ? 'inferno' as const : undefined),
    departureAt: contactAt + (lunged ? timing.combatRecoveryMs : timing.departureAfterContactMs) };
}
