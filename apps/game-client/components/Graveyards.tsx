import { useEffect, useRef, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { PlayerStateView } from '@card-game/protocol';
import { seatAnchor } from '../presentation/board-anchors';
import { CardTray } from './CardTray';
import { MatchCardFace } from './MatchCardFace';

export type GraveyardSelection = { playerId: string; label: string; opener: HTMLButtonElement };

export function GraveyardButton({ player, label, onOpen }: {
  player: PlayerStateView;
  label: string;
  onOpen?: (selection: GraveyardSelection) => void;
}) {
  function open(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    onOpen?.({ playerId: player.id, label, opener: event.currentTarget });
  }

  return <div className="seat-zone seat-graveyard" data-board-anchor={seatAnchor('graveyard', player.id)}>
    <dt><button type="button" aria-label={label} aria-haspopup="dialog" onClick={open}>Graveyard</button></dt>
    <dd>{player.graveyard.length}</dd>
  </div>;
}

export function GraveyardPanel({ opener, label, cards, onClose }: {
  opener: HTMLButtonElement;
  label: string;
  cards: PlayerStateView['graveyard'];
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    return () => opener.focus({ preventScroll: true });
  }, [opener]);

  return createPortal(
    <section className="card-tray-panel graveyard-panel" role="dialog" aria-label={label}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        event.stopPropagation();
        onClose();
      }}>
      <header><h3>{label} ({cards.length})</h3><button type="button" ref={closeButton} onClick={onClose}>Close</button></header>
      {cards.length ? <CardTray label={label} items={cards.map(card => ({
        id: card.uuid, content: <MatchCardFace card={card} label={card.label} aria-label={card.label} />,
      }))} /> : <p>No cards.</p>}
    </section>, document.body);
}
