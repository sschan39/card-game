import { cardArt } from '@card-game/ui';
import type { MatchLogEvent } from './game-log-storage';

const captions: Record<MatchLogEvent['kind'], string> = {
  turn: 'Turn', cast: 'Stack', resolve: 'Outcome', combat: 'Combat',
  life: 'Life', board: 'Cards', reveal: 'Revealed',
};

export default function GameLog({ events, close }: {
  events: (MatchLogEvent & { id: string })[];
  close: () => void;
}) {
  return (
    <section className="game-log" id="match-log" aria-labelledby="match-log-title" onKeyDown={event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    }}>
      <header className="log-heading">
        <h3 id="match-log-title">Match history</h3>
        <button type="button" onClick={close} aria-label="Close match history">×</button>
      </header>
      <div className="log-entries" tabIndex={0} role="region" aria-label="Game events">
        {events.length === 0 ? <p>Game events will appear here as you play.</p> : (
          <ol>
            {events.map(event => {
              const art = event.cardId ? cardArt(event.cardId) : undefined;
              return (
                <li key={event.id} className="log-entry" data-event={event.kind}>
                  {art && <img src={art} alt="" />}
                  <div>
                    <span className="log-category">{captions[event.kind]}</span>
                    <strong>{event.label}</strong>
                    {event.detail && <span className="log-detail">{event.detail}</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
