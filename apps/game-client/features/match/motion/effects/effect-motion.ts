import type { EffectVisualView, MarkVisualView } from '@card-game/protocol';
import { effectMark, setAnimationPalette, type AnimationMark, type AnimationPalette } from '../../../../config/animations';
import { animateOverlay } from '../animate-overlay';
import { center, impactAnchor, seatAnchor, type Anchor } from '../board-anchors';

export function effectAnchor(effect: EffectVisualView): string {
  return effect.kind === 'draw' ? seatAnchor('deck', effect.target.playerId) : impactAnchor(effect.target);
}

export function playEffectVisual(effect: MarkVisualView, anchor: Anchor, layer: HTMLElement): Animation {
  return playMark(effectMark(effect.kind), effect.color, center(anchor.rect), layer);
}

export function playMark(mark: AnimationMark, palette: AnimationPalette, { x, y }: ReturnType<typeof center>, layer: HTMLElement, delay = 0) {
  const visual = document.createElement('div');
  visual.className = 'board-effect-mark';
  visual.dataset.effect = mark.shape;
  visual.dataset.impact = palette;
  setAnimationPalette(visual, palette);
  const frames = mark.frames.map(({ scale, opacity, at, riseRem = 0, rotationDeg = 0 }) => ({
    transform: `translate3d(${x}px, calc(${y}px + ${riseRem}rem), 0) translate(-50%, -50%) rotate(${rotationDeg}deg) scale(${scale})`,
    opacity, offset: at,
  }));
  return animateOverlay(layer, visual, frames, { duration: mark.durationMs, delay, easing: 'ease-out' });
}
