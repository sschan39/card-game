import { cardArt } from '@card-game/ui';
import { isLegalTarget } from '../decisions/targeting';
import { useGameStore, selectMyPlayerId, selectTargeting } from '../../../store/gameStore';
import { seatAnchor } from '../motion/board-anchors';
import { GraveyardButton, type GraveyardSelection } from '../cards/Graveyards';

export default function PlayerInfo({ targetingEnabled = true, openGraveyard }: { targetingEnabled?: boolean; openGraveyard?: (selection: GraveyardSelection) => void } = {}) {
  const myPlayerId = useGameStore(selectMyPlayerId);
  const targeting = useGameStore(selectTargeting);
  const toggleTarget = useGameStore((s) => s.toggleTarget);
  const player = useGameStore((s) => (s.room && myPlayerId ? s.room.players[myPlayerId] : null));
  const room = useGameStore((s) => s.room);

  // Targeting mode: is this player a legal target?
  const isTargetable = targetingEnabled && isLegalTarget(targeting, { targetType: 'player', playerId: myPlayerId ?? undefined });

  const isSelected =
    isTargetable &&
    targeting!.collected.some((t) => t.playerId === myPlayerId);

  const handleClick = () => {
    if (isTargetable && myPlayerId) {
      toggleTarget({ targetType: 'player', playerId: myPlayerId });
    }
  };

  if (!player) return <div className="player-info">You</div>;

  const mana = Object.entries(player.mana).filter(([, v]) => v > 0);

  return (
    <div
      className={`player-info ${isTargetable ? 'targetable' : ''} ${isSelected ? 'selected' : ''}`}
    >
      <div className="seat-head">
        <div className="life-seal" data-board-anchor={seatAnchor('life', player.id)}
          data-shielded={!!player.shield || undefined}
          role={isTargetable ? 'button' : undefined} tabIndex={isTargetable ? 0 : undefined}
          aria-pressed={isTargetable ? isSelected : undefined} aria-label={isTargetable ? 'Target you' : undefined}
          onClick={handleClick} onKeyDown={event => {
            if (isTargetable && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              handleClick();
            }
          }}>
          <img className="seat-portrait" alt="" src={cardArt('wolf-king-keps')} />
          <span className="life-value">{player.life}<span className="sr-only"> life</span></span>
          <h3 className="life-label">You</h3>
          {player.shield && <span className="sr-only">Damage shield{player.shield.amount !== undefined ? ` ${player.shield.amount}` : ''}</span>}
        </div>
      </div>
      <div className="seat-body">
        <dl className="seat-stats">
          <div className="seat-zone" data-board-anchor={seatAnchor('deck', player.id)}>
            <dt>Deck</dt>
            <dd>{player.deckCount}</dd>
          </div>
          <GraveyardButton player={player} label="Your graveyard" onOpen={openGraveyard} />
          {player.exile.length > 0 && <div className="seat-zone" data-board-anchor={seatAnchor('exile', player.id)}>
            <dt>Exile</dt>
            <dd>{player.exile.length}</dd>
          </div>}
          {room?.status === 'playing' && (
            <div>
              <dt>Land plays</dt>
              <dd>{room.turnHistory?.landPlays?.[myPlayerId!] ?? 0}/{room.landPlayLimit}</dd>
            </div>
          )}
        </dl>
      </div>
      <div className="mana-pool" data-board-anchor={seatAnchor('mana', player.id)}>
        {mana.length > 0 ? (
          mana.map(([color, value]) => (
            <span
              key={color}
              className={`mana-pip mana-${color}`}
              title={color === 'white' ? `${value} cold energy (white mana · W)` : `${value} ${color} mana`}
              aria-label={color === 'white' ? `${value} cold energy (white mana)` : `${value} ${color} mana`}
            >
              {value}
            </span>
          ))
        ) : (
          <span className="sr-only">No mana available</span>
        )}
      </div>
    </div>
  );
}
