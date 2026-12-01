import { useEffect, useState } from 'react';
import { DeckListResponseSchema, type CatalogCard, type SavedDeck, type SessionInfo } from '@card-game/protocol';
import { publicSession, verifyRoomResume } from '@card-game/browser-session';
import { deckCoverArt, openAccountMenu, usePageEntrance } from '@card-game/ui';
import { getStoredAuth, getStoredRoomId } from '../../session';
import homeHero from '../../assets/home-hero.webp';

/* The deck endpoint returns at most five rows, so the skeleton reserves exactly
   that many: the list takes the same box whether it ends up with one deck or five
   and the page never reflows when the response lands. */
const DECK_ROWS = 5;

export default function Home({ identity, decksUrl, canRecoverRoom }: { identity: SessionInfo | null; decksUrl?: string; canRecoverRoom?: boolean }) {
  const [reload, setReload] = useState(0);
  const [catalog, setCatalog] = useState<ReadonlyMap<string, CatalogCard>>();
  const [decks, setDecks] = useState<SavedDeck[]>([]), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [resume, setResume] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setDecks([]); setLoaded(false); setError(''); setResume(null);
    if (identity) void publicSession.request('/api/decks?offset=0&limit=5', { signal: controller.signal }).then(value => {
      const parsed = DeckListResponseSchema.parse(value); if (!controller.signal.aborted) setDecks(parsed.decks);
    }).catch(() => { if (!controller.signal.aborted) setError('Unable to load your decks. Open Decks or retry sign-in.'); })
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
  /* The entrance waits for the artwork and the first deck page, then runs once over
     the complete content. The skeleton next to it covers the wait, so the page is
     never blank and the fade never plays over half-filled markup. */
  const entered = usePageEntrance({ ready: loaded, images: [homeHero] });
  const needsDeck = !!(identity && loaded && !error && !decks.length && !resume && !canRecoverRoom && decksUrl);
  return <main className="home-screen">
    <section className="home-hero" data-page-stage data-entered={entered}>
      <div className="lobby-backs" aria-hidden="true">
        <span className="card-back" /><span className="card-back" /><span className="card-back" />
      </div>
      <h1>Card Game</h1>
      <nav aria-label="Home shortcuts">
        {!identity ? <button className="home-cta home-cta-primary" onClick={openAccountMenu}>Sign in</button>
          : resume || canRecoverRoom ? <a className="home-cta home-cta-primary" href={resume ? '/play/rooms/' + encodeURIComponent(resume) : '/play'}>Resume match</a>
          : needsDeck ? <a className="home-cta home-cta-primary" href={decksUrl}>Build a deck</a>
          : <a className="home-cta home-cta-primary" href="/play">Play</a>}
        {decksUrl && !needsDeck && <a className="home-cta" href={decksUrl}>Decks</a>}
      </nav>
    </section>
    {identity && <section className="home-decks">
      <h2>Your decks</h2>{error && <p role="alert">{error}</p>}
      <div className="page-stage-layer">
        <div className="home-decks-skeleton" data-page-skeleton data-entered={entered} aria-hidden="true">
          {Array.from({ length: DECK_ROWS }, (_, index) => <span key={index} className="skeleton-block" />)}
        </div>
        <div data-page-stage data-entered={entered}>
          {!loaded ? <p className="home-loading">Loading decks…</p> : decks.length ? <ul>{decks.map(deck => {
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
          })}</ul> : error ? <button onClick={() => setReload(value => value + 1)}>Retry loading decks</button> : <p className="home-empty">No saved decks yet.</p>}
        </div>
      </div>
    </section>}
  </main>;
}
