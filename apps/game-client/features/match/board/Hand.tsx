import { useLayoutEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore, selectMyHand, selectMyPlayerId } from '../../../store/gameStore';
import CardComponent from '../cards/CardComponent';
import { cardAnchor, seatAnchor } from '../motion/board-anchors';
import { CardLaneNavigation } from '../cards/CardLaneNavigation';

function fanStyle(index: number, count: number) {
  const offset = count > 1 ? (2 * index) / (count - 1) - 1 : 0;
  return {
    '--rot': `${offset * Math.min(count - 1, 8)}deg`,
    '--lift': 1 - Math.abs(offset),
    '--hand-order': index + 1,
  } as React.CSSProperties;
}

export default function Hand() {
  const hand = useGameStore(useShallow(selectMyHand));
  const playerId = useGameStore(selectMyPlayerId);
  const targeting = useGameStore(state => state.targeting);
  const row = useRef<HTMLDivElement>(null);
  const previousHand = useRef(hand);

  useLayoutEffect(() => {
    const before = previousHand.current;
    previousHand.current = hand;
    const tray = row.current;
    if (!tray || tray.scrollWidth <= tray.clientWidth || useGameStore.getState().viewUpdate !== 'delta') return;

    const previous = new Set(before.map(card => cardAnchor('hand', card)));
    for (let index = hand.length - 1; index >= 0; index--) {
      if (previous.has(cardAnchor('hand', hand[index]))) continue;
      const card = tray.children[index]?.getBoundingClientRect();
      if (!card) break;
      const viewport = tray.getBoundingClientRect();
      // Scroll only this row so the active turn controls stay in place.
      if (card.right > viewport.right) tray.scrollLeft += card.right - viewport.right;
      else if (card.left < viewport.left) tray.scrollLeft -= viewport.left - card.left;
      break;
    }
  }, [hand]);

  return (
    <div className="hand" data-board-anchor={playerId ? seatAnchor('hand', playerId) : undefined}>
      <h3 className="hand-label">Your hand <span>{hand.length}</span></h3>
      <div className="hand-cards" ref={row} style={{ '--hand-intervals': Math.max(1, hand.length - 1) } as React.CSSProperties}>
        {hand.map((card, index) => {
          const playable = !targeting && card.actions.some(action => !action.disabled && !action.hidden);
          const source = targeting?.zone === 'hand' && targeting.cardUuid === card.uuid;
          return (
          <div className={'hand-card' + (playable ? ' is-actionable' : '') + (source ? ' is-targeting-source' : '')} key={card.uuid} style={fanStyle(index, hand.length)}
            data-board-anchor={cardAnchor('hand', card)}>
            <CardComponent card={card} zone="hand" />
          </div>
        ); })}
      </div>
      <CardLaneNavigation lane={row} label="hand cards" items=".hand-card" />
    </div>
  );
}
