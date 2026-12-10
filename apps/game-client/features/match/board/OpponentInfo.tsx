import { cardArt } from '@card-game/ui';
import { isLegalTarget } from '../decisions/targeting';
import { useGameStore, selectOpponentId, selectOpponentHandCount, selectTargeting } from '../../../store/gameStore';
import { seatAnchor } from '../motion/board-anchors';
import { GraveyardButton, type GraveyardSelection } from '../cards/Graveyards';

export default function OpponentInfo({ targetingEnabled = true, openGraveyard }: { targetingEnabled?: boolean; openGraveyard?: (selection: GraveyardSelection) => void } = {}) {
  const opponentId = useGameStore(selectOpponentId);
  const handCount = useGameStore(selectOpponentHandCount);
  const targeting = useGameStore(selectTargeting);
  const toggleTarget = useGameStore((s) => s.toggleTarget);
  const opponent = useGameStore((s) => (s.room && opponentId ? s.room.players[opponentId] : null));
  const opponentConnected = useGameStore(s => s.opponentConnected);
  const practice = useGameStore(s => s.practice);
  const matchActive = useGameStore(s => s.room?.status !== 'gameOver');

  // Spell targeting: the opponent is a legal player target unless restricted to self.
  const isTargetable = targetingEnabled && isLegalTarget(targeting, { targetType: 'player', playerId: opponentId ?? undefined });

  const isSelected =
    isTargetable &&
    targeting!.collected.some((t) => t.playerId === opponentId);

  const handleClick = () => {
    if (isTargetable && opponentId) {
      toggleTarget({ targetType: 'player', playerId: opponentId });
    }
  };

  if (!opponent) return <div className="opponent-info">Opponent</div>;

  return (
    <div
      className={`opponent-info ${isTargetable ? 'targetable' : ''} ${isSelected ? 'selected' : ''}`}
    >
      <div className="seat-head">
        <div className="life-seal" data-board-anchor={seatAnchor('life', opponent.id)}
          data-shielded={!!opponent.shield || undefined}
          role={isTargetable ? 'button' : undefined} tabIndex={isTargetable ? 0 : undefined}
          aria-pressed={isTargetable ? isSelected : undefined} aria-label={isTargetable ? 'Target opponent' : undefined}
          onClick={handleClick} onKeyDown={event => {
            if (isTargetable && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              handleClick();
            }
          }}>
          <img className="seat-portrait" alt="" src={cardArt('phantom-queen-hera')} />
          <span className="life-value">{opponent.life}<span className="sr-only"> life</span></span>
          <h3 className="life-label">{practice ? 'Practice Bot' : 'Opponent'}</h3>
          {opponent.shield && <span className="sr-only">Damage shield{opponent.shield.amount !== undefined ? ` ${opponent.shield.amount}` : ''}</span>}
        </div>
        {matchActive && opponentConnected === false && <span className="seat-turn" role="status">Opponent disconnected</span>}
        <div className="opponent-hand" data-board-anchor={seatAnchor('hand', opponent.id)} aria-hidden="true">
          {Array.from({ length: Math.min(handCount, 7) }, (_, index) => <span key={index} />)}
        </div>
      </div>
      <div className="seat-body">
        <dl className="seat-stats">
          <div className="seat-zone">
            <dt>Hand</dt>
            <dd>{handCount} cards</dd>
          </div>
          <div className="seat-zone" data-board-anchor={seatAnchor('deck', opponent.id)}>
            <dt>Deck</dt>
            <dd>{opponent.deckCount}</dd>
          </div>
          <GraveyardButton player={opponent} label="Opponent’s graveyard" onOpen={openGraveyard} />
          {opponent.exile.length > 0 && <div className="seat-zone" data-board-anchor={seatAnchor('exile', opponent.id)}>
            <dt>Exile</dt>
            <dd>{opponent.exile.length}</dd>
          </div>}
        </dl>
      </div>
    </div>
  );
}
