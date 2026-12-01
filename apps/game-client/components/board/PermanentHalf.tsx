import { useMemo, useState } from 'react';
import type { CardView } from '@card-game/protocol';
import CardComponent from '../CardComponent';
import { CATEGORY_LABELS, groupPermanents, groupIdenticalPermanents, type PermanentGroupView } from '../../layout/grouping';
import { cardAnchor } from '../../presentation/board-anchors';
import { PermanentStatus } from './PermanentStatus';
import { permanentBadges } from '../../presentation/permanent-statuses';
import { useGameStore } from '../../store/gameStore';
import { ACTION_IDS } from '@card-game/protocol';
import { battlefieldCardLabel } from '../../card-label';
import { battlefieldTarget } from '../../targeting';
import { PermanentStackPicker } from './PermanentStackPicker';

interface Slot {
  cards: CardView[];
  stackKey?: string;
}

interface PermanentHalfProps {
  cards: CardView[];
  side: 'you' | 'opponent';
  attachments?: ReadonlyMap<string, readonly CardView[]>;
  tucked?: ReadonlySet<string>;
  separate?: ReadonlySet<string>;
}

export default function PermanentHalf({ cards, side, attachments, tucked, separate }: PermanentHalfProps) {
  const [activeStack, setActiveStack] = useState<string | null>(null);
  const room = useGameStore(state => state.room);
  const targeting = useGameStore(state => state.targeting);
  const pendingBlocker = useGameStore(state => state.combatSelection.pendingBlocker);
  const declaration = room?.legalActions?.combat;
  const eligible = (card: CardView) => {
    if (targeting) return !!battlefieldTarget(targeting, card);
    if (declaration?.actionId === ACTION_IDS.declareAttackers) return declaration.attackerUuids.includes(card.uuid);
    if (declaration?.actionId === ACTION_IDS.declareBlockers) {
      return declaration.blockerUuids.includes(card.uuid) ||
        (pendingBlocker !== null && declaration.attackerUuids.includes(card.uuid));
    }
    return false;
  };

  const bands = useMemo(() => groupPermanents(cards.filter(card => !tucked?.has(cardAnchor('battlefield', card)))), [cards, tucked]);
  const toggleStack = (key: string) => {
    setActiveStack(previous => previous === key ? null : key);
  };

  const slotsFor = (bandCards: CardView[]): Slot[] =>
    groupIdenticalPermanents(bandCards, attachments, separate).map(group => ({
      cards: group.cards,
      stackKey: group.cards.length > 1 ? cardAnchor('battlefield', group.cards[0]) : undefined,
    }));

  const stackMembers = (slot: Slot) =>
    slot.cards.length > 1 ? slot.cards.slice(1).map(card => cardAnchor('battlefield', card)).join(' ') : undefined;

  const renderStackToggle = (key: string, size: number, label: string) => (
    <button type="button" className="stack-badge" aria-expanded={activeStack === key}
      aria-label={`${size} identical ${label}, ${activeStack === key ? 'close stack picker' : 'open stack picker'}`}
      onClick={event => {
        event.stopPropagation();
        toggleStack(key);
      }}>
      ×{size}
    </button>
  );

  const renderStackPicker = (slot: Slot) => slot.stackKey && slot.stackKey === activeStack && (
    <PermanentStackPicker cards={slot.cards} eligible={eligible} triggerKey={slot.stackKey}
      label={card => room ? battlefieldCardLabel(room, card) : card.name}
      onClose={() => setActiveStack(null)} />
  );

  const renderAttachments = (host: CardView, anchor: string) => {
    const attached = attachments?.get(anchor)?.filter(source => tucked?.has(cardAnchor('battlefield', source)));
    if (!attached?.length) return null;
    return <div className="permanent-attachments" role="group" aria-label={`Attachments on ${host.name}`}>
      {slotsFor(attached).map(slot => {
        const source = slot.cards[0];
        const sourceAnchor = cardAnchor('battlefield', source);
        const { stackKey } = slot;
        const stacked = !!stackKey;
        const label = room ? battlefieldCardLabel(room, source) : source.name;
        return <div className={`permanent-attachment${stacked ? ' is-stack' : ''}${stacked && slot.cards.some(eligible) ? ' is-selectable-stack' : ''}`} key={sourceAnchor}
          data-board-anchor={sourceAnchor}
          data-board-token-members={stackMembers(slot)}
          data-stack-picker-trigger={stackKey}
          data-tapped={source.state.isTapped || undefined}
          aria-label={`Attached ${label}`}>
          <CardComponent card={source} zone="battlefield" onOpenStack={stackKey ? () => toggleStack(stackKey) : undefined} />
          {stackKey && renderStackToggle(stackKey, slot.cards.length, 'attachments')}
          {renderStackPicker(slot)}
        </div>;
      })}
    </div>;
  };

  const renderBand = (band: PermanentGroupView, slots: Slot[]) => {
    return (
      <section className={`permanent-band permanent-band-${band.category}`} key={band.category}>
        <h4 className="permanent-band-caption">
          {CATEGORY_LABELS[band.category]}
          <span className="permanent-band-count">{band.cards.length}</span>
        </h4>
        <div className="permanent-line">
          {slots.map((slot) => {
            const card = slot.cards[0];
            const stacked = slot.cards.length > 1;
            const anchor = cardAnchor('battlefield', card);
            const { stackKey } = slot;
            return (
              <div
                className={`permanent-slot${stacked ? ' is-stack' : ''}${stacked && slot.cards.some(eligible) ? ' is-selectable-stack' : ''}`}
                key={anchor}
                data-board-anchor={anchor}
                data-board-token-members={stackMembers(slot)}
                data-stack-picker-trigger={stackKey}
              >
                <CardComponent card={card} zone="battlefield" onOpenStack={stackKey ? () => toggleStack(stackKey) : undefined} />
                {slot.cards.slice(1, 3).map((copy, index) => (
                  <div className="permanent-stack-layer" aria-hidden="true" key={copy.uuid}
                    data-tapped={copy.state.isTapped || undefined}
                    style={{ '--layer': index + 1 } as React.CSSProperties} />
                ))}
                <PermanentStatus badges={permanentBadges(card)} />
                {renderAttachments(card, anchor)}
                {stackKey && renderStackToggle(stackKey, slot.cards.length, 'permanents')}
                {renderStackPicker(slot)}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const rows = bands.map(band => ({ band, slots: slotsFor(band.cards) }));
  const creatures = rows.find(({ band }) => band.category === 'creature');
  const crowded = (creatures?.slots.length ?? 0) > 6;
  const resources = rows.filter(({ band }) => band.category !== 'creature');
  const resourceCount = resources.reduce((total, { slots }) => total + slots.length, 0);
  const resourceRow = resources.length > 0 && (
    <div className="permanent-lane permanent-resources">
      {resources.map(({ band, slots }) => renderBand(band, slots))}
    </div>
  );

  return (
    <div className={`board-half board-half-${side}${resourceCount > 2 ? ' board-half-many-resources' : ''}`}>
      {side === 'opponent' && resourceRow}
      <div className="permanent-lane permanent-front" data-crowded={crowded || undefined}>
        {bands.length === 0 && (
          <p className="sr-only">
            {side === 'you' ? 'Your Permanents' : "Opponent's Permanents"} — empty
          </p>
        )}
        {creatures && renderBand(creatures.band, creatures.slots)}
      </div>
      {side === 'you' && resourceRow}
    </div>
  );
}
