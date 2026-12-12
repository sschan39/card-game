import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CardView } from '@card-game/protocol';
import CardComponent from '../cards/CardComponent';
import { CATEGORY_LABELS, groupPermanents, groupIdenticalPermanents, planLandStacks, type PermanentGroupView } from './layout/grouping';
import { cardAnchor } from '../motion/board-anchors';
import { useGameStore } from '../../../store/gameStore';
import { ACTION_IDS } from '@card-game/protocol';
import { battlefieldCardLabel } from '../cards/card-label';
import { battlefieldTarget } from '../decisions/targeting';
import { PermanentStackPicker } from './PermanentStackPicker';
import { CardStackDepth } from '../cards/CardStackDepth';
import { fitBoardLane } from './layout/density';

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
  combatRoles?: ReadonlyMap<string, 'attacker' | 'blocker'>;
}

export default function PermanentHalf({ cards, side, attachments, tucked, separate, combatRoles }: PermanentHalfProps) {
  const [activeStack, setActiveStack] = useState<string | null>(null);
  const creatureLane = useRef<HTMLDivElement>(null);
  const landLane = useRef<HTMLDivElement>(null);
  const supportLane = useRef<HTMLDivElement>(null);
  const [laneDimensions, setLaneDimensions] = useState<number[]>([]);
  useLayoutEffect(() => {
    const lanes = [creatureLane.current!, landLane.current!, supportLane.current!];
    const measure = () => {
      const dimensions = lanes.flatMap(lane => [lane.clientWidth, lane.clientHeight]);
      setLaneDimensions(previous => previous.every((value, index) => value === dimensions[index]) &&
        previous.length === dimensions.length ? previous : dimensions);
    };
    const observer = new ResizeObserver(measure);
    lanes.forEach(lane => observer.observe(lane));
    measure();
    return () => observer.disconnect();
  }, []);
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

  const slotsFor = (bandCards: CardView[], lands = false): (Slot | null)[] => {
    const stacks = lands ? planLandStacks(bandCards, attachments, separate)
      : groupIdenticalPermanents(bandCards, attachments, separate);
    return stacks.map(group => group && ({
      cards: group.cards,
      stackKey: group.cards.length > 1 ? cardAnchor('battlefield', group.cards[0]) : undefined,
    }));
  };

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

  const renderStackPicker = (slot: Slot, title?: string) => slot.stackKey && slot.stackKey === activeStack && (
    <PermanentStackPicker cards={slot.cards} triggerKey={slot.stackKey}
      title={title}
      onClose={() => setActiveStack(null)} />
  );

  const renderAttachments = (host: CardView, anchor: string) => {
    const attached = attachments?.get(anchor)?.filter(source => tucked?.has(cardAnchor('battlefield', source)));
    if (!attached?.length) return null;
    const title = `Attachments on ${host.name}`;
    const grouped = attached.filter(card => !separate?.has(cardAnchor('battlefield', card)));
    const slots: Slot[] = attached.flatMap(card => {
      if (separate?.has(cardAnchor('battlefield', card))) return [{ cards: [card] }];
      if (card === grouped[0]) return [{ cards: grouped, stackKey: grouped.length > 1 ? `attachments:${anchor}` : undefined }];
      return [];
    });
    return <div className="permanent-attachments">
      {slots.map(slot => {
        const source = slot.cards[0];
        const sourceAnchor = cardAnchor('battlefield', source);
        const { stackKey } = slot;
        const label = room ? battlefieldCardLabel(room, source) : source.name;
        return <div key={sourceAnchor}
          className={`permanent-attachment${stackKey && slot.cards.some(eligible) ? ' is-selectable-stack' : ''}`}
          role="group" aria-label={stackKey ? title : `Attached ${label}`}
          data-board-anchor={sourceAnchor}
          data-board-token-members={stackMembers(slot)}
          data-stack-picker-trigger={stackKey}
          data-tapped={source.state.isTapped || undefined}>
          <CardComponent card={source} zone="battlefield" onOpenStack={stackKey ? () => toggleStack(stackKey) : undefined} />
          {stackKey && <button type="button" className="stack-badge" aria-expanded={activeStack === stackKey}
            aria-label={`${slot.cards.length} attachments on ${host.name}`} onClick={() => toggleStack(stackKey)}>×{slot.cards.length}</button>}
          {renderStackPicker(slot, title)}
        </div>;
      })}
    </div>;
  };

  const renderBand = (band: PermanentGroupView, slots: (Slot | null)[]) => {
    return (
      <section className={`permanent-band permanent-band-${band.category}`} key={band.category}>
        <h4 className="permanent-band-caption">
          {CATEGORY_LABELS[band.category]}
          <span className="permanent-band-count">{band.cards.length}</span>
        </h4>
        <div className="permanent-line">
          {slots.map((slot, index) => {
            if (!slot) return <div key={`reserve-${index}`} className="permanent-slot land-slot-reserve" aria-hidden="true" />;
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
                data-combat-role={combatRoles?.get(card.uuid)}
                data-shielded={card.effects?.some(effect => effect.kind === 'shield') || undefined}
                data-stack-picker-trigger={stackKey}
              >
                <CardComponent card={card} zone="battlefield" onOpenStack={stackKey ? () => toggleStack(stackKey) : undefined} />
                <CardStackDepth size={slot.cards.length} />
                {(card.state.counters?.scorch ?? 0) > 0 && <div className="permanent-scorch" aria-hidden="true" />}
                {Object.entries(card.state.counters).some(([key, count]) => key !== 'scorch' && count > 0) &&
                  <span className="permanent-counter-light" aria-hidden="true" />}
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

  const rows = bands.map(band => ({ band, slots: slotsFor(band.cards, band.category === 'land') }));
  const creatures = rows.find(({ band }) => band.category === 'creature');
  const lands = rows.find(({ band }) => band.category === 'land');
  const support = rows.filter(({ band }) => band.category !== 'creature' && band.category !== 'land');
  const laneStyle = (index: number, slots: (Slot | null)[]): CSSProperties | undefined => {
    const width = laneDimensions[index * 2], height = laneDimensions[index * 2 + 1];
    if (!width || !height) return undefined;
    const attachment = slots.some(slot => slot && attachments?.has(cardAnchor('battlefield', slot.cards[0]))) ? 15 : 0;
    const plan = fitBoardLane({
      count: slots.length, width: width - 12, height: height - 10, attachment,
      readableWidth: index === 0 ? undefined : 41,
    });
    return {
      '--lane-card-width': `${plan.cardWidth}px`,
      '--lane-content-width': `${plan.columns * plan.cardWidth + (plan.columns - 1) * plan.gap + 0.25}px`,
      '--lane-gap': `${plan.gap}px`,
      '--lane-attachment': `${attachment}px`,
      '--lane-advance': `${Math.min(24, Math.max(4, (height - plan.rows * (plan.cardWidth / 1.4 + attachment)
        - (plan.rows - 1) * plan.gap) / 2))}px`,
    } as CSSProperties;
  };
  const resourceRow = <div className="permanent-resource-lane">
    <div className="permanent-lane permanent-resources" ref={landLane} style={laneStyle(1, lands?.slots ?? [])}>
      {lands && renderBand(lands.band, lands.slots)}
    </div>
    <div className="permanent-lane permanent-support" ref={supportLane} style={laneStyle(2, support.flatMap(row => row.slots))}>
      <div className="permanent-support-lines">{support.map(({ band, slots }) => renderBand(band, slots))}</div>
    </div>
  </div>;

  return (
    <div className={`board-half board-half-${side}`}>
      {side === 'opponent' && resourceRow}
      <div className="permanent-lane permanent-front" ref={creatureLane} style={laneStyle(0, creatures?.slots ?? [])}>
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
