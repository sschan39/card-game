export function animateOverlay(
  layer: HTMLElement,
  visual: HTMLElement,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  onEnd?: () => void,
): Animation {
  layer.append(visual);
  const animation = visual.animate(frames, options);
  animation.onfinish = animation.oncancel = () => {
    visual.remove();
    onEnd?.();
  };
  return animation;
}
