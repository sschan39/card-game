import { animationLibrary, setAnimationPalette, type DepartureRecipe } from '../../../../config/animations';
import { animateOverlay } from '../animate-overlay';
import { center, type Anchor } from '../board-anchors';
import { playCanvasEffect, type Point } from './canvas-effect';
import { playFlight } from '../card-motion';

function charCard(origin: Anchor, face: HTMLElement, layer: HTMLElement, palette: DepartureRecipe['palette'],
  delay: number, duration: number, holdOrigin: boolean) {
  const visual = document.createElement('div');
  visual.className = 'board-flight board-char-card';
  const { left, top, width, height } = origin.rect;
  Object.assign(visual.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  setAnimationPalette(visual, palette);
  visual.append(face.cloneNode(true));
  return animateOverlay(layer, visual, [
    { opacity: 1, filter: 'brightness(1)', clipPath: 'polygon(0 0, 100% 0, 100% 100%, 75% 100%, 50% 100%, 25% 100%, 0 100%)', transform: 'translateY(0)' },
    { opacity: 1, filter: 'brightness(.62) saturate(.75)', clipPath: 'polygon(0 0, 100% 0, 100% 95%, 75% 98%, 50% 87%, 25% 95%, 0 92%)', transform: 'translateY(0)', offset: .3 },
    { opacity: .95, filter: 'brightness(.49) saturate(.42)', clipPath: 'polygon(0 0, 100% 0, 100% 44%, 75% 58%, 50% 40%, 25% 57%, 0 38%)', transform: 'translateY(3px)', offset: .67 },
    { opacity: 0, filter: 'brightness(.21) saturate(.15)', clipPath: 'polygon(0 0, 100% 0, 100% 1%, 75% 6%, 50% 2%, 25% 7%, 0 1%)', transform: 'translateY(8px)' },
  ], { duration, delay, ...(holdOrigin ? { fill: 'backwards' } : {}), easing: 'ease-in' });
}

function embers(origin: Anchor, destination: Anchor | undefined, layer: HTMLElement,
  { palette }: DepartureRecipe, count: number, delay: number, duration: number) {
  const start = center(origin.rect);
  const end = destination ? center(destination.rect) : { x: start.x, y: start.y - 38 };
  const colors = animationLibrary.palettes[palette];
  const scale = Math.min(1.25, Math.max(.55, origin.rect.width / 115));
  const particles = Array.from({ length: count }, (_, index) => ({
    x: (((index * .618034) % 1) - .5) * origin.rect.width * .92,
    y: (((index * .414214) % 1) - .5) * origin.rect.height * .78,
    lift: (16 + index % 9 * 4) * scale,
    lag: index % 8 * .031,
    size: (1.1 + index % 5 * .47) * scale,
    ash: !destination || index % 3 === 0,
  }));
  return playCanvasEffect(layer, [start, end], 108 * scale, 'departure-embers', delay, duration, (ctx, time) => {
    ctx.lineCap = 'round';
    for (const particle of particles) {
      const t = (time - particle.lag) / (1 - particle.lag);
      if (t <= 0 || t >= 1) continue;
      const position = (age: number): Point => {
        const travel = particle.ash ? 0 : age ** 1.7;
        const spread = particle.ash ? 1 + age : 1 - travel;
        return {
          x: start.x + particle.x * spread + (end.x - start.x) * travel,
          y: start.y + particle.y * spread + (end.y - start.y) * travel - Math.sin(Math.PI * age * (particle.ash ? .6 : 1)) * particle.lift,
        };
      };
      const point = position(t), tail = position(Math.max(0, t - .055));
      const alpha = Math.min(1, t * 12) * (1 - t) ** .7;
      ctx.globalCompositeOperation = particle.ash ? 'source-over' : 'lighter';
      ctx.globalAlpha = alpha * .62;
      ctx.lineWidth = particle.size;
      ctx.strokeStyle = particle.ash ? '#8e7565' : colors.glow;
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      if (!particle.ash) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t < .55 ? colors.core : colors.glow;
        ctx.fillRect(point.x, point.y, particle.size, particle.size);
      }
    }
  });
}

/** The same three pieces can be retimed, recolored and replayed against any departure anchor. */
export function playDeparture(recipe: DepartureRecipe, origin: Anchor, destination: Anchor | undefined,
  layer: HTMLElement, delay = 0, holdOrigin = true) {
  if (!origin.card) return [];
  const animations: Animation[] = [];
  for (const step of recipe.tracks) {
    const at = delay + step.atMs;
    if (step.piece === 'char-card') {
      animations.push(charCard(origin, origin.card, layer, recipe.palette, at, step.durationMs, holdOrigin));
    } else if (step.piece === 'card-flight' && destination) {
      const visual = document.createElement('div');
      const face = destination.card ?? origin.card;
      visual.className = 'board-flight board-departure-flight';
      visual.style.width = `${face.offsetWidth || origin.rect.width}px`;
      visual.append(face.cloneNode(true));
      setAnimationPalette(visual, recipe.palette);
      animations.push(playFlight(visual, origin, destination, layer, at, {
        holdOrigin, landingFace: destination.tokenMembers ? undefined : destination.card ?? undefined,
        toGraveyard: recipe.when.destination === 'graveyard', duration: step.durationMs, lift: step.lift,
      }));
    } else if (step.piece === 'embers') {
      const animation = embers(origin, destination, layer, recipe, step.count, at, step.durationMs);
      if (animation) animations.push(animation);
    } else if (destination) {
      const { glow } = animationLibrary.palettes[recipe.palette];
      animations.push(destination.element.animate([
        { boxShadow: `0 0 0 1px ${glow}, 0 0 14px ${glow}b0` },
        { boxShadow: '0 0 0 1px transparent, 0 0 18px transparent' },
      ], { duration: step.durationMs, delay: at, easing: 'ease-out' }));
    }
  }
  return animations;
}
