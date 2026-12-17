import { setAnimationPalette, type AnimationPalette } from '../../../config/animations';
import type { EmphasisShape } from '../../../config/animation-schema';
import { animateOverlay } from './animate-overlay';
import type { Anchor } from './board-anchors';

export function playEmphasis(anchor: Anchor, layer: HTMLElement, {
  palette, duration, shape = 'edge', delay = 0, reduced = false,
}: { palette: AnimationPalette; duration: number; shape?: EmphasisShape; delay?: number; reduced?: boolean }) {
  const visual = document.createElement('div');
  visual.className = 'board-emphasis';
  visual.dataset.emphasis = shape;
  const { left, top, width, height } = anchor.faceRect ?? anchor.rect;
  Object.assign(visual.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  setAnimationPalette(visual, palette);
  return animateOverlay(layer, visual, reduced ? [{ opacity: .8 }, { opacity: .8 }] : [
    { opacity: 0 },
    { opacity: .95, offset: .2 },
    { opacity: .7, offset: .56 },
    { opacity: 0 },
  ], { duration, delay: reduced ? 0 : delay, easing: 'ease-out' });
}
