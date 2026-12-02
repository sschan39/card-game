import { DECK_RULES, validateDeck, type CatalogCard, type DeckInput } from '@card-game/protocol';
import { deckCount, eligibleDeckCount } from '../../model';

export function DeckPreview({ draft, cards }: { draft: DeckInput; cards: readonly CatalogCard[] }) {
  const catalog = new Map(cards.map(card => [card.id, card]));
  const validation = validateDeck({ ...draft, name: draft.name.trim() || 'Draft' }, catalog);
  const count = eligibleDeckCount(draft, catalog);
  const excluded = deckCount(draft) - count;
  const missing = DECK_RULES.minCards - count;
  const issues = !draft.cards.length || validation.valid ? [] :
    validation.issues.filter(issue => issue.code !== 'size' || count >= DECK_RULES.minCards);
  return <section aria-label="Deck validation" className="validation" aria-live="polite">
    <strong>{count} / {DECK_RULES.minCards} minimum cards · maximum {DECK_RULES.maxCards}</strong>
    {missing > 0 && <progress className="deck-progress" aria-label="Minimum deck size"
      value={count} max={DECK_RULES.minCards} />}
    {excluded > 0 && <p>{excluded} {excluded === 1 ? 'card needs' : 'cards need'} correction before counting toward the minimum.</p>}
    {!draft.name.trim() && <p>Give your deck a name before saving.</p>}
    {missing > 0 && <p>Add {missing} more {missing === 1 ? 'card' : 'cards'} to reach the minimum.</p>}
    {validation.valid && draft.name.trim() && <p>Ready to save and play.</p>}
    {!!issues.length && <ul>{issues.map((issue, index) => <li key={index}>{issue.cardId ? (catalog.get(issue.cardId)?.name ?? issue.cardId) + ' — ' : ''}{issue.message}</li>)}</ul>}
  </section>;
}
