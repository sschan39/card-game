const query = '(prefers-reduced-motion: reduce)';

export function reducedMotionQuery(win: Window | undefined = typeof window === 'undefined' ? undefined : window) {
  return typeof win?.matchMedia === 'function' ? win.matchMedia(query) : undefined;
}

export function prefersReducedMotion(win?: Window): boolean {
  return reducedMotionQuery(win)?.matches ?? false;
}
