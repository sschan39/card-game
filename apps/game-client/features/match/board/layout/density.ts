const READABLE_CARD_WIDTH = 55;
const MAX_CARD_WIDTH = 152;
const LANDSCAPE_RATIO = 1.4;
const MIN_TWO_ROW_HEIGHT = 51;

/** Use one row while distinct stacks fit at a readable size, then fit two within the same lane. */
export function fitBoardLane({
  count, width, height, reserve = count, gap = 6, attachment = 0, readableWidth = READABLE_CARD_WIDTH,
}: {
  count: number; width: number; height: number; reserve?: number; gap?: number; attachment?: number; readableWidth?: number;
}) {
  const slots = Math.max(count, reserve, 1);
  const singleWidth = (width - gap * (slots - 1)) / slots;
  const rows = slots > 1 && singleWidth < readableWidth && height >= MIN_TWO_ROW_HEIGHT ? 2 : 1;
  const columns = Math.ceil(slots / rows);
  const rowHeight = (height - gap * (rows - 1)) / rows;
  // Exceptional counts reduce the gap as well as the face, keeping all distinct stacks visible.
  const space = Math.min(gap, width / Math.max(1, columns * 4));
  const byWidth = (width - space * (columns - 1)) / columns;
  const byHeight = Math.max(1, (rowHeight - attachment) * LANDSCAPE_RATIO);
  const cardWidth = Math.floor(Math.min(byWidth, byHeight, MAX_CARD_WIDTH) * 4) / 4;
  return { cardWidth, columns, gap: space, rows };
}
