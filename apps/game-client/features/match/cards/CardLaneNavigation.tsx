import { useLayoutEffect, useState, type RefObject } from 'react';

const EDGE_TOLERANCE = 1;

export function CardLaneNavigation({ lane, label, items, wholeCards = false }: {
  lane: RefObject<HTMLDivElement | null>;
  label: string;
  items: string;
  wholeCards?: boolean;
}) {
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);

  useLayoutEffect(() => {
    const row = lane.current;
    if (!row) return;

    const refresh = () => {
      const maxScroll = row.scrollWidth - row.clientWidth;
      setAtStart(row.scrollLeft <= EDGE_TOLERANCE);
      setAtEnd(row.scrollLeft >= maxScroll - EDGE_TOLERANCE);

      if (wholeCards) {
        const left = row.getBoundingClientRect().left;
        const right = left + row.clientWidth;
        for (const item of row.querySelectorAll<HTMLElement>(items)) {
          const bounds = item.getBoundingClientRect();
          item.toggleAttribute('data-lane-offscreen', bounds.left < left - EDGE_TOLERANCE || bounds.right > right + EDGE_TOLERANCE);
        }
      }
    };

    const resize = new ResizeObserver(refresh);
    const contents = new MutationObserver(refresh);
    resize.observe(row);
    contents.observe(row, { childList: true, subtree: true });
    row.addEventListener('scroll', refresh, { passive: true });
    refresh();
    return () => {
      resize.disconnect();
      contents.disconnect();
      row.removeEventListener('scroll', refresh);
    };
  }, [items, lane, wholeCards]);

  const move = (direction: -1 | 1) => {
    const row = lane.current;
    if (!row || (direction < 0 ? atStart : atEnd)) return;
    const { left } = row.getBoundingClientRect();
    const width = row.clientWidth;
    const cards = [...row.querySelectorAll(items)].map(item => item.getBoundingClientRect());
    const current = cards.findIndex(card => card.left >= left - EDGE_TOLERANCE);
    const first = cards[current];
    const next = direction > 0
      ? cards.slice(current + 1).find(card => card.right > left + width + EDGE_TOLERANCE)
      : cards.slice(0, current).find(card => first && card.left >= first.right - width);
    const inset = first ? Math.max(0, first.left - left) : 0;
    row.scrollLeft += next ? next.left - left - inset : direction * width;
  };

  if (atStart && atEnd) return null;
  return <div className="card-lane-navigation" role="group" aria-label={`Browse ${label}`}>
    <button type="button" aria-label={`Previous ${label}`} aria-disabled={atStart} onClick={() => move(-1)}>‹</button>
    <button type="button" aria-label={`Next ${label}`} aria-disabled={atEnd} onClick={() => move(1)}>›</button>
  </div>;
}
