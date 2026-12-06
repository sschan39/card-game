import { motionTiming as timing } from '../../../config/animations';
import { center, type Anchors } from './board-anchors';

/** Let existing cards glide into nearby slots. Row changes and crossing paths snap into place. */
export function playReflow(before: Anchors, after: Anchors, flights: ReadonlySet<string>): Animation[] {
  const skip = new Set([...flights].map(id => after.get(id)?.element));
  const seen = new Set<HTMLElement>();
  const slots = [...after].flatMap(([key, next]) => {
    const old = before.get(key);
    if (!old || old.element !== next.element || skip.has(next.element) || seen.has(next.element)) return [];
    if (!next.element.matches?.('.permanent-slot, .hand-card') || next.element.dataset.combatRole) return [];
    seen.add(next.element);
    return [{ next, old: center(old.rect), end: center(next.rect), sameSize:
      Math.abs(old.rect.width - next.rect.width) < 3 && Math.abs(old.rect.height - next.rect.height) < 3 }];
  });
  return slots.flatMap(slot => {
    const { next, old, end, sameSize } = slot;
    const dx = old.x - end.x;
    const dy = old.y - end.y;
    const inHand = next.element.matches('.hand-card');
    if (!sameSize || Math.hypot(dx, dy) < 2 || Math.abs(dy) > next.rect.height * .25) return [];
    if (!inHand && slots.some(other => other !== slot &&
      Math.abs(other.old.y - old.y) < next.rect.height / 2 && Math.abs(other.end.y - end.y) < next.rect.height / 2 &&
      (other.old.x - old.x) * (other.end.x - end.x) <= 0)) return [];
    return [next.element.animate([
      { translate: `${dx}px ${dy}px` }, { translate: '0px 0px' },
    ], { duration: timing.reflowMs, easing: 'ease-out' })];
  });
}
