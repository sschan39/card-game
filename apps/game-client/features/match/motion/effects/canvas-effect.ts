import { animateOverlay } from '../animate-overlay';

export type Point = { x: number; y: number };
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** A bounded canvas uses the same clock and cancellation as the board's DOM effects. */
export function playCanvasEffect(layer: HTMLElement, points: readonly Point[], margin: number,
  kind: string, delay: number, duration: number, draw: (context: CanvasRenderingContext2D, time: number) => void) {
  const viewport = layer.getBoundingClientRect();
  const left = Math.max(viewport.left, Math.floor(Math.min(...points.map(point => point.x)) - margin));
  const top = Math.max(viewport.top, Math.floor(Math.min(...points.map(point => point.y)) - margin));
  const right = Math.min(viewport.right, Math.ceil(Math.max(...points.map(point => point.x)) + margin));
  const bottom = Math.min(viewport.bottom, Math.ceil(Math.max(...points.map(point => point.y)) + margin));
  const width = right - left, height = bottom - top;
  if (width <= 0 || height <= 0) return;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext?.('2d');
  if (!context) return;
  const resolution = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(800_000 / (width * height)));
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  canvas.className = 'board-vfx-canvas';
  canvas.dataset.vfx = kind;
  Object.assign(canvas.style, { left: `${left - viewport.left}px`, top: `${top - viewport.top}px`,
    width: `${width}px`, height: `${height}px` });
  context.setTransform(resolution, 0, 0, resolution, -left * resolution, -top * resolution);

  let frame = 0;
  let previous: number | undefined;
  const animation = animateOverlay(layer, canvas, [], { delay, duration }, () => cancelAnimationFrame(frame));
  const render = () => {
    const time = typeof animation.currentTime === 'number' ? (animation.currentTime - delay) / duration : -1;
    if (time !== previous) {
      context.clearRect(left, top, width, height);
      if (time >= 0 && time < 1) {
        context.save();
        draw(context, time);
        context.restore();
      }
      previous = time;
    }
    frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);
  return animation;
}
