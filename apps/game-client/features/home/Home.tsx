import { useEffect, useState } from 'react';
import { DeckListResponseSchema, type CatalogCard, type SavedDeck, type SessionInfo } from '@card-game/protocol';
import { publicSession, verifyRoomResume } from '@card-game/browser-session';
import { CardBack, deckCoverArt, openAccountMenu, usePageEntrance } from '@card-game/ui';
import { getStoredAuth, getStoredRoomId } from '../../session';
import homeHero from '../../assets/home-hero.webp';

export default function Home({ identity, decksUrl, canRecoverRoom }: { identity: SessionInfo | null; decksUrl?: string; canRecoverRoom?: boolean }) {
  const [reload, setReload] = useState(0);
  const [catalog, setCatalog] = useState<ReadonlyMap<string, CatalogCard>>();
  const [decks, setDecks] = useState<SavedDeck[]>([]), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [resume, setResume] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setDecks([]); setLoaded(false); setError(''); setResume(null);
    if (identity) void publicSession.request('/api/decks?offset=0&limit=5', { signal: controller.signal }).then(value => {
      const parsed = DeckListResponseSchema.parse(value); if (!controller.signal.aborted) setDecks(parsed.decks);
    }).catch(() => { if (!controller.signal.aborted) setError('Couldn’t load your decks.'); })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    else setLoaded(true);
    const room = getStoredRoomId(), session = getStoredAuth();
    if (room && session) void verifyRoomResume(room, session, controller.signal).then(() => {
      if (!controller.signal.aborted) setResume(room);
    }).catch(() => { /* A stale/unavailable room never becomes a resume link. */ });
    return () => controller.abort();
  }, [identity?.sessionId, reload]);
  useEffect(() => {
    if (!identity) return;
    const controller = new AbortController();
    void publicSession.catalog(100, controller.signal).then(cards => {
      if (!controller.signal.aborted) setCatalog(new Map(cards.map(card => [card.id, card])));
    }).catch(() => { /* The deck cover can fall back to available card art. */ });
    return () => controller.abort();
  }, [identity?.sessionId]);
  const entered = usePageEntrance({ ready: true, images: [homeHero] });
  const needsDeck = !!(identity && loaded && !error && !decks.length && !resume && !canRecoverRoom && decksUrl);
  return <main className="pregame-screen home-screen">
    <section className="home-hero" data-page-stage data-entered={entered}>
      <div className="home-card-mark" aria-hidden="true">
        <CardBack />
      </div>
      <h1>Card Game</h1>
      <nav aria-label="Home shortcuts">
        {!identity ? <button className="pregame-action pregame-primary" onClick={openAccountMenu}>Sign in</button>
          : resume || canRecoverRoom ? <a className="pregame-action pregame-primary" href={resume ? '/play/rooms/' + encodeURIComponent(resume) : '/play'}>Resume match</a>
          : needsDeck ? <a className="pregame-action pregame-primary" href={decksUrl}>Build a deck</a>
          : <a className="pregame-action pregame-primary" href="/play">Play</a>}
        {decksUrl && !needsDeck && <a className="pregame-action" href={decksUrl}>{identity ? 'Decks' : 'Browse decks'}</a>}
      </nav>
    </section>
    {identity && <section className="pregame-panel home-decks" aria-labelledby="home-decks-heading">
      <h2 id="home-decks-heading">Your decks</h2>
      {!loaded ? <div className="home-decks-loading" role="status"><span className="skeleton-block" aria-hidden="true" />Loading decks…</div>
        : error ? <div className="home-decks-error">
          <p role="alert">{error}</p>
          <button onClick={() => setReload(value => value + 1)}>Retry</button>
        </div> : decks.length ? <ul>{decks.map(deck => {
          const art = deckCoverArt(deck.cards, catalog);
          return <li key={deck.id}>
            {art && <img className="home-deck-cover" src={art} decoding="async" alt="" />}
            <div className="home-deck-copy">
              <strong>{deck.name}</strong>
              <span className="home-deck-meta">{deck.cards.reduce((total, entry) => total + entry.quantity, 0)} cards</span>
            </div>
            <a className="home-deck-play" href={'/play?deckId=' + encodeURIComponent(deck.id)}
              aria-label={`Play ${deck.name}`}>Play</a>
          </li>;
        })}</ul> : <p className="home-empty">No saved decks yet.</p>}
    </section>}
  </main>;
}
