import { DECK_RULES, type CatalogCard, type DeckInput } from '@card-game/protocol';
import { CardSurface, CatalogTile, cardArt } from '@card-game/ui';
import { deckCount, type CatalogFilter } from '../../model';

interface CardCatalogProps {
  cards: readonly CatalogCard[];
  filtered: readonly CatalogCard[];
  draft: DeckInput;
  filter: CatalogFilter;
  ready: boolean;
  error: string;
  entered: boolean;
  locked: boolean;
  onFilter: (filter: CatalogFilter) => void;
  onRetry: () => void;
  onInspect: (card: CatalogCard, rect: DOMRect) => void;
  onAdd: (cardId: string) => void;
}

export default function CardCatalog({
  cards, filtered, draft, filter, ready: catalogReady, error: catalogError,
  entered, locked, onFilter, onRetry, onInspect, onAdd,
}: CardCatalogProps) {
  return <section id="card-catalog" className="catalog" tabIndex={-1} aria-labelledby="catalog-title">
      <h2 id="catalog-title">Card catalog <small role="status">{catalogReady ? filtered.length + ' results' : ''}</small></h2>
      <div className="filters">
        <label>Search <input type="search" placeholder="Name, rules, or card ID" value={filter.search} onChange={event => onFilter({ ...filter, search: event.target.value })} /></label>
        <label>Type <select value={filter.type} onChange={event => onFilter({ ...filter, type: event.target.value })}><option value="">All types</option>{[...new Set(cards.flatMap(card => card.cardTypes))].sort().map(type => <option key={type}>{type}</option>)}</select></label>
        <label>Color <select value={filter.color} onChange={event => onFilter({ ...filter, color: event.target.value })}><option value="">All colors</option><option value="colorless">Colorless</option>{[...new Set(cards.flatMap(card => card.colors))].sort().map(color => <option key={color}>{color}</option>)}</select></label>
        <label className="checkbox"><input type="checkbox" checked={filter.legalOnly} onChange={event => onFilter({ ...filter, legalOnly: event.target.checked })} />Deck-legal only</label>
      </div>
      <div className="catalog-stage page-stage-layer">
        <div className="catalog-skeleton skeleton-grid" data-page-skeleton data-entered={entered} aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => <span key={index} className="skeleton-block" />)}
        </div>
        <div data-page-stage data-entered={entered}>
          {catalogError ? <p role="alert">{catalogError} <button onClick={() => onRetry()}>Retry catalog</button></p> : !catalogReady ? entered && <p role="status">Loading catalog…</p> : !filtered.length ? <p className="catalog-empty">No cards match these filters.</p> : null}
          <div className="catalog-grid">{filtered.map((card, index) => {
            const quantity = draft.cards.find(entry => entry.cardId === card.id)?.quantity ?? 0;
            /* What is still addable: copies left under this card's limit, capped by the
               room left in the deck as a whole. Recomputed on every render, so the number
               follows each add/remove immediately. */
            const remaining = Math.min(
              (card.copyLimit ?? DECK_RULES.maxCards) - quantity,
              DECK_RULES.maxCards - deckCount(draft),
            );
            return <CatalogTile key={card.id} index={index} selected={quantity > 0} description={card.rulesText || 'No rules text.'} onClick={(event) => {
              if ((event.target as Element).closest('button')) return;
              onInspect(card, event.currentTarget.getBoundingClientRect());
            }} action={
              <button className="catalog-add" disabled={locked || !catalogReady || !card.deckLegal || remaining <= 0} onClick={() => onAdd(card.id)} aria-label={`Add ${card.name} (${Math.max(0, remaining)} left)`} title={card.deckLegal ? undefined : 'Not legal in saved decks'}>{remaining <= 0 ? 'Full' : `+ Add (${remaining})`}</button>
            }>
              <div className="catalog-card-face">
                <CardSurface card={card} art={cardArt(card.id)} showRules={false} />
                <button type="button" className="catalog-inspect" aria-label={`Inspect ${card.name}`}
                  onClick={event => onInspect(card, event.currentTarget.getBoundingClientRect())} />
              </div>
            </CatalogTile>;
          })}</div>
        </div>
      </div>
    </section>;
}
