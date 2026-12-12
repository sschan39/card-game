import { CardBack, cardArt } from '@card-game/ui';
import type { CardFaceView, PlayerStateView } from '@card-game/protocol';
import { seatAnchor } from '../motion/board-anchors';
import { CardStackDepth } from './CardStackDepth';

type PileProps = { kind: 'deck'; count: number } |
  { kind: 'graveyard'; count: number; top?: CardFaceView };

export type GraveyardSelection = { playerId: string; label: string; opener: HTMLButtonElement };

/** The deck only supplies a count. A public graveyard can also supply its top face. */
function PileGraphic(pile: PileProps) {
  const top = pile.kind === 'graveyard' ? pile.top : undefined;
  const art = top && cardArt(top.definitionId);

  return <span className="seat-pile-graphic" aria-hidden="true">
    <CardStackDepth size={pile.count} />
    {!pile.count ? <span className="seat-pile-empty">{pile.kind === 'deck' ? '◇' : '†'}</span>
      : pile.kind === 'deck' ? <CardBack />
      : <span className="seat-pile-face">
        {art && <img src={art} alt="" draggable={false} />}
        <span>{top?.name}</span>
      </span>}
    <span className="seat-pile-count">{pile.count}</span>
  </span>;
}

export function SeatPiles({ player, graveyardLabel, openGraveyard }: {
  player: Pick<PlayerStateView, 'id' | 'deckCount' | 'graveyard'>;
  graveyardLabel: string;
  openGraveyard?: (selection: GraveyardSelection) => void;
}) {
  const { id, deckCount, graveyard } = player;
  const top = graveyard[graveyard.length - 1];
  const deckSize = `${deckCount} ${deckCount === 1 ? 'card' : 'cards'}`;
  const graveyardDescription = `${graveyardLabel} · ${graveyard.length} ${graveyard.length === 1 ? 'card' : 'cards'}`;

  return <dl className="seat-piles">
    <div>
      <dt className="sr-only">Deck</dt>
      <dd>
        <div className="seat-pile" data-pile="deck" data-board-anchor={seatAnchor('deck', id)} title={`Deck · ${deckSize}`}>
          <PileGraphic kind="deck" count={deckCount} />
          <span className="sr-only">{deckSize}</span>
        </div>
      </dd>
    </div>
    <div>
      <dt className="sr-only">Graveyard</dt>
      <dd>
        <button type="button" className="seat-pile" data-pile="graveyard" data-board-anchor={seatAnchor('graveyard', id)}
          aria-label={graveyardDescription} aria-haspopup="dialog"
          title={top ? `${graveyardDescription} · ${top.name} on top` : graveyardDescription}
          onClick={event => {
            event.stopPropagation();
            openGraveyard?.({ playerId: id, label: graveyardLabel, opener: event.currentTarget });
          }}>
          <PileGraphic kind="graveyard" count={graveyard.length} top={top} />
        </button>
      </dd>
    </div>
  </dl>;
}
