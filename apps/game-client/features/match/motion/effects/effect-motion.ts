import type { EffectVisualView } from '@card-game/protocol';
import { clientUi } from '../../../../config';
import { animateOverlay } from '../animate-overlay';
import { center, impactAnchor, seatAnchor, type Anchor } from '../board-anchors';

export function effectAnchor(effect: EffectVisualView): string {
  return effect.kind === 'draw' ? seatAnchor('deck', effect.target.playerId) : impactAnchor(effect.target);
}

type Pose = [scale: number, opacity: number, offset: number, rise?: string, rotation?: number];
const poses: Record<EffectVisualView['kind'], readonly Pose[]> = {
  draw: [[0.4, 0.7, 0], [1, 0.9, 0.35], [1.65, 0, 1]],
  heal: [[0.75, 0, 0, '0.3rem'], [1, 0.9, 0.28], [1.12, 0, 1, '-1.35rem']],
  counter: [[0.45, 0, 0, '-0.65rem'], [1, 0.95, 0.28], [1.15, 0, 1]],
  grow: [[0.5, 0, 0, '0.5rem', -35], [1, 0.9, 0.32, '0rem', 20], [1.4, 0, 1, '-0.9rem', 105]],
  destroy: [[1.24, 0.25, 0], [1, 0.9, 0.25, '0rem', 12], [0.28, 0, 1, '0rem', 45]],
};

export function playEffectVisual(effect: EffectVisualView, anchor: Anchor, layer: HTMLElement): Animation {
  const { x, y } = center(anchor.rect);
  const visual = document.createElement('div');
  visual.className = 'board-effect-mark';
  visual.dataset.effect = effect.kind;
  visual.dataset.impact = effect.color;
  const frames = poses[effect.kind].map(([scale, opacity, offset, rise = '0rem', rotation = 0]) => ({
    transform: `translate3d(${x}px, calc(${y}px + ${rise}), 0) translate(-50%, -50%) rotate(${rotation}deg) scale(${scale})`,
    opacity, offset,
  }));
  return animateOverlay(layer, visual, frames, { duration: clientUi.boardMotion.effectVisualMs, easing: 'ease-out' });
}
