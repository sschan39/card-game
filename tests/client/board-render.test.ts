import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CardView, PlayerView } from '@card-game/protocol';
import Battlefield from '@client/features/match/board/Battlefield';
import PermanentHalf from '@client/features/match/board/PermanentHalf';
import CardComponent from '@client/features/match/cards/CardComponent';
import StackDisplay from '@client/features/match/history/StackDisplay';
import { useGameStore } from '@client/store/gameStore';
import type { TargetingState } from '@client/store/gameStore';
import { createTestRoom, instantiateCard } from '../helpers/client-view-fixture';

vi.mock('@client/socket', () => ({ default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } }));
vi.mock('@client/store/gameStore', async importOriginal => {
  const actual = await importOriginal<typeof import('@client/store/gameStore')>();
  return {
    ...actual,
    useGameStore: Object.assign(
      (selector: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) =>
        selector(actual.useGameStore.getState()),
      actual.useGameStore,
    ),
  };
});

function permanent(uuid: string, overrides: Partial<CardView> = {}): CardView {
  const card = instantiateCard('land-red');
  const name = overrides.name ?? 'Forest';
  return {
    ...card,
    uuid,
    name,
    label: name,
    cardTypes: overrides.cardTypes ?? ['Land'],
    ...overrides,
    state: { ...card.state, zone: 'battlefield', ...overrides.state },
  } as CardView;
}

function renderBattlefield(cards: CardView[], room: Partial<PlayerView> = {}, targeting: TargetingState | null = null) {
  useGameStore.setState({
    lastSeq: 0,
    room: { ...createTestRoom(), battlefield: cards, ...room },
    roomId: 'room',
    myPlayerId: 'player1',
    contextMenu: null,
    targeting,
    log: [],
  });
  return renderToStaticMarkup(createElement(Battlefield));
}

describe('battlefield board', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses projected colors for cards without mana costs and keeps differently colored copies separate', () => {
    const original = permanent('land-a', { manaCost: '', colors: ['red'] });
    const altered = permanent('land-b', { manaCost: '', colors: ['blue'] });
    const legacy = permanent('land-c', { manaCost: '{G}', colors: undefined });
    const html = renderBattlefield([original, altered, legacy]);
    expect(html.match(/permanent-slot/g)).toHaveLength(3);
    for (const color of ['red', 'blue', 'green']) {
      expect(html).toContain(`data-color="${color}" data-card-layout="table"`);
    }
  });

  it('keeps independent status accents on the card face and clears expired effects', () => {
    const card = permanent('scorched');
    card.state.counters = { scorch: 2, charge: 1 };
    card.effects = [{ kind: 'shield', amount: 4, duration: 'turn' }, { kind: 'restriction', action: 'block', duration: 'turn' }];
    const marked = renderBattlefield([card]);
    expect(marked).toContain('data-scorched="true"');
    expect(marked).toContain('data-has-counters="true"');
    expect(marked).toContain('data-shielded="true"');
    expect(marked).toContain('data-restricted="true"');
    card.state.counters.scorch = 0;
    card.effects = [{ kind: 'shield', amount: 2, duration: 'turn' }];
    const remaining = renderBattlefield([card]);
    expect(remaining).not.toContain('data-scorched');
    expect(remaining).not.toContain('data-restricted');
    expect(remaining).toContain('data-has-counters="true"');
    expect(remaining).toContain('data-shielded="true"');
  });


  it('keeps counters, damage, and granted effects in the inspector instead of tags on the card', () => {
    const card = permanent('effect', {
      effects: [{ kind: 'keyword', keyword: 'Flying', duration: 'combat', sourceName: 'Wind' }],
    });
    card.state.counters = { frost: 1, charge: 2, scorch: 3 };
    card.state.damageTaken = 1;
    const html = renderBattlefield([card]);
    expect(html).not.toContain('card-status');
    expect(html).not.toContain('Scorch 3');
    expect(html).not.toContain('Flying');
    expect(html).not.toContain('1 dmg');
    const Inspect = () => {
      const element = CardComponent({ card, zone: 'battlefield' });
      expect(element.props.detailNotes()).toEqual([
        'Scorch 3', 'charge 2', 'frost 1', '1 marked damage', 'Flying · Until end of combat · Wind',
      ]);
      return element;
    };
    renderToStaticMarkup(createElement(Inspect));
  });

  it('groups an attachment from a legacy snapshot with its original host', () => {
    const host = permanent('original');
    delete host.state.zoneRevision;
    const attached = permanent('attachment', { name: 'Old equipment', cardTypes: ['Artifact'] });
    attached.state.attachedTo = host.uuid;
    const html = renderBattlefield([host, attached]);
    expect(html).toContain('Attached Old equipment');
    expect(html.match(/data-board-anchor="battlefield:attachment:0"/g)).toHaveLength(1);
  });

  it('renders both halves of the felt', () => {
    const html = renderBattlefield([]);
    expect(html).toContain('board-half-opponent');
    expect(html).toContain('board-half-you');
  });

  it('says a half is empty rather than rendering a blank box', () => {
    const html = renderBattlefield([]);
    expect(html).toContain('Permanents');
    expect(html).toContain('empty');
  });

  it('groups permanents into labelled bands', () => {
    const html = renderBattlefield([
      permanent('c1', { cardTypes: ['Creature'], name: 'Bear' }),
      permanent('l1', { cardTypes: ['Land'], name: 'Forest' }),
    ]);
    expect(html).toContain('permanent-band-creature');
    expect(html).toContain('permanent-band-land');
    expect(html).toContain('Creatures');
    expect(html).toContain('Lands');
    expect(html).toMatch(/permanent-resources"><section class="permanent-band permanent-band-land"/);
    expect(html).toMatch(/permanent-front"><section class="permanent-band permanent-band-creature"/);
  });

  it('mirrors support rows around the center with creatures on the inside', () => {
    const cards = ['player1', 'player2'].flatMap(controllerId => ['Creature', 'Artifact'].map(type => {
      const card = permanent(`${controllerId}-${type}`, { cardTypes: [type] });
      card.state.controllerId = controllerId;
      return card;
    }));
    const html = renderBattlefield(cards);
    const anchors = [...html.matchAll(/data-board-anchor="([^"]+)"/g)].map(([, anchor]) => anchor);
    expect(anchors).toEqual([
      'battlefield:player2-Artifact:0', 'battlefield:player2-Creature:0',
      'table-center',
      'battlefield:player1-Creature:0', 'battlefield:player1-Artifact:0',
    ]);
  });

  it('renders one slot per permanent', () => {
    const html = renderBattlefield([
      permanent('c1', { cardTypes: ['Creature'], name: 'Bear' }),
      permanent('c2', { cardTypes: ['Creature'], name: 'Wolf' }),
    ]);
    expect(html.match(/permanent-slot/g)).toHaveLength(2);
  });

  it('keeps a land stack in its lane when tapped copies split and merge', () => {
    const lands = Array.from({ length: 8 }, (_, index) => permanent(`land-${index}`));
    lands.push(permanent('other-land', { name: 'Island' }));
    lands[0].state.summoningSickness = true;
    const stacked = renderBattlefield(lands);
    expect(stacked.match(/permanent-slot/g)).toHaveLength(3);
    expect(stacked).toContain('land-slot-reserve');
    expect(stacked.match(/class="card-stack-layer"/g)).toHaveLength(3);
    expect(stacked.match(/class="card(?: |")/g)).toHaveLength(2);
    expect(stacked).toContain('×8');

    lands[0].state.isTapped = true;
    lands[1].state.isTapped = true;
    const split = renderBattlefield(lands);
    expect(split.match(/permanent-slot/g)).toHaveLength(3);
    expect(split).not.toContain('land-slot-reserve');
    expect(split).toContain('×6');
    expect(split).toContain('×2');
    expect(split).toContain('data-board-token-members="battlefield:land-1:0"');
    expect(split).toContain('class="board-half board-half-you"');
    expect([...split.matchAll(/data-board-anchor="(battlefield:[^"]+)"/g)].map(([, anchor]) => anchor)).toEqual([
      'battlefield:land-2:0', 'battlefield:land-0:0', 'battlefield:other-land:0',
    ]);

    lands[0].state.isTapped = false;
    lands[1].state.isTapped = false;
    expect(renderBattlefield(lands)).toBe(stacked);
  });

  it('stacks printed creatures, artifacts and enchantments in their own bands', () => {
    const types = ['Creature', 'Artifact', 'Enchantment'];
    const html = renderBattlefield(types.flatMap(type => ['a', 'b'].map(copy =>
      permanent(`${type}-${copy}`, { name: type, cardTypes: [type] }))));
    expect(html.match(/2 identical permanents, open stack picker/g)).toHaveLength(3);
  });

  it('keeps Equipment grouped by host and highlights a stack containing a legal target', () => {
    const first = permanent('first-host', { name: 'First host', cardTypes: ['Creature'] });
    const second = permanent('second-host', { name: 'Second host', cardTypes: ['Creature'] });
    const gear = (uuid: string, attachedTo: string, name = 'Matching gear') => permanent(uuid, {
      name, cardTypes: ['Artifact'], state: { attachedTo } as CardView['state'],
    });
    const cards = [first, second, gear('gear-a', first.uuid), gear('gear-b', first.uuid, 'Different gear'), gear('gear-c', second.uuid)];
    const html = renderBattlefield(cards);
    expect(html.match(/2 attachments on First host/g)).toHaveLength(1);
    expect(html.match(/class="permanent-attachment"/g)).toHaveLength(2);
    expect(html).toContain('data-board-token-members="battlefield:gear-b:0"');
    expect(html).toContain('data-board-anchor="battlefield:gear-c:0"');

    const targeting: TargetingState = {
      cardUuid: 'spell', zone: 'hand', actionId: 'cast_spell', collected: [],
      targeting: { type: 'permanent', required: true },
      groups: [{ id: 'targets', targeting: { type: 'permanent', required: true },
        legalTargets: [{ targetType: 'permanent', cardUuid: 'gear-b', zoneRevision: 0 }] }],
    };
    const choosing = renderBattlefield(cards, {}, targeting);
    expect(choosing).toContain('data-board-token-members="battlefield:gear-b:0"');
    expect(choosing).toContain('permanent-attachment is-selectable-stack');
  });

  it('collapses identical tokens into a counted stack', () => {
    const token = (uuid: string) =>
      permanent(uuid, {
        cardTypes: ['Creature'],
        name: 'Soldier',
        isToken: true,
        power: 1,
        toughness: 1,
      });
    const html = renderBattlefield([token('t1'), token('t2'), token('t3')]);
    expect(html.match(/permanent-slot/g)).toHaveLength(1);
    expect(html).toContain('×3');
    expect(html).toContain('permanent-band permanent-band-creature');
    expect(html).toContain('permanent-line');
    expect(html).not.toContain('>Token<');
    expect(html).toContain('data-board-token-members="battlefield:t2:0 battlefield:t3:0"');
    expect(html).toContain('3 identical permanents, open stack picker');
  });

  it('keeps target and combat stacks in place and highlights available choices', () => {
    const tokens = ['t1', 't2', 't3', 't4'].map((uuid, index) =>
      permanent(uuid, { isToken: true, name: index < 2 ? 'Soldier' : 'Wolf', cardTypes: ['Creature'] }));
    const targeting = {
      cardUuid: 'spell', zone: 'hand', actionId: 'cast_spell', collected: [],
      targeting: { type: 'permanent', required: true },
      groups: [{ id: 'targets', targeting: { type: 'permanent', required: true },
        legalTargets: [{ targetType: 'permanent', cardUuid: 't2', zoneRevision: 0 }] }],
    } satisfies TargetingState;
    const choosing = renderBattlefield(tokens, {}, targeting);
    expect(choosing.match(/permanent-slot/g)).toHaveLength(2);
    expect(choosing).toContain('data-board-token-members="battlefield:t2:0"');
    expect(choosing.match(/is-selectable-stack/g)).toHaveLength(1);
    const declaring = renderBattlefield(tokens, { phase: 'declareAttackersStep', legalActions: {
      actions: ['concede'], combat: { actionId: 'declare_attackers', attackerUuids: tokens.map(card => card.uuid) },
    } });
    expect(declaring.match(/permanent-slot/g)).toHaveLength(2);
    expect(declaring.match(/is-selectable-stack/g)).toHaveLength(2);
  });

  it('shows plain names and gives a selected attachment its own endpoint under the host', () => {
    const host = permanent('dragon', { name: 'Aurora Ice Dragon', cardTypes: ['Creature'] });
    const staff = (uuid: string, label: string) => permanent(uuid, {
      name: 'Ice Dragon Staff', label, cardTypes: ['Artifact'],
      state: { attachedTo: host.uuid, attachedToRevision: 0 } as CardView['state'],
    });
    const first = staff('first-staff', 'Ice Dragon Staff #12');
    const second = staff('second-staff', 'Ice Dragon Staff #13');
    const third = staff('third-staff', 'Ice Dragon Staff #14');
    const cards = [host, first, second, third];
    const pointer = { targetType: 'permanent', cardUuid: second.uuid, zoneRevision: 0 } as const;
    expect(renderBattlefield(cards)).toContain('data-board-token-members="battlefield:second-staff:0 battlefield:third-staff:0"');

    const criteria = { type: 'permanent', required: true } as const;
    const choosing = renderBattlefield(cards, {}, {
      cardUuid: 'spell', zone: 'hand', actionId: 'cast_spell', collected: [pointer],
      targeting: criteria, groups: [{ id: 'targets', targeting: criteria, legalTargets: [pointer] }],
    });
    expect(choosing).toContain('data-board-anchor="battlefield:second-staff:0"');
    expect(choosing).toContain('data-board-token-members="battlefield:third-staff:0"');
    expect(choosing).toContain('aria-label="Ice Dragon Staff #13"');
    expect(choosing).not.toContain('>Ice Dragon Staff #13<');
    expect(choosing).toContain('aria-pressed="true"');

    const committed = renderBattlefield(cards, { stack: [{
      uuid: 'effect', type: 'spell', controllerId: 'player2', source: null, description: 'Destroy', targets: [pointer],
    }] });
    expect(committed).toContain('data-board-anchor="battlefield:second-staff:0"');
    expect(committed).not.toContain('data-board-token-members="battlefield:second-staff:0');
  });

  it('keeps an attached token individual and only links the current host revision', () => {
    const token = (uuid: string) => permanent(uuid, {
      isToken: true, name: 'Soldier', cardTypes: ['Creature'],
      state: { zoneRevision: 4 } as CardView['state'],
    });
    const attachment = (uuid: string, name: string, revision: number) => permanent(uuid, {
      name, cardTypes: ['Artifact'], state: { attachedTo: 't2', attachedToRevision: revision } as CardView['state'],
    });
    const html = renderBattlefield([token('t1'), token('t2'),
      attachment('equip', 'Equipment', 4), attachment('stale', 'Stale equipment', 3)]);
    expect(html.match(/permanent-slot/g)).toHaveLength(3);
    expect(html).toContain('Attached Equipment');
    expect(html).not.toContain('Attached Stale equipment');
    expect(html).toContain('data-board-anchor="battlefield:equip:0"');
  });

  it('keeps distinct tokens as separate slots', () => {
    const html = renderBattlefield([
      permanent('t1', { cardTypes: ['Creature'], name: 'Soldier', isToken: true, power: 1, toughness: 1 }),
      permanent('t2', { cardTypes: ['Creature'], name: 'Soldier', isToken: true, power: 2, toughness: 2 }),
    ]);
    expect(html.match(/permanent-slot/g)).toHaveLength(2);
  });

  it('makes every slot keyboard reachable', () => {
    const html = renderBattlefield([permanent('c1', { cardTypes: ['Creature'], name: 'Bear' })]);
    expect(html).toContain('tabindex="0"');
  });

  it('gives distinct permanents their own slots in an adaptive band', () => {
    const html = renderBattlefield(Array.from({ length: 12 }, (_, index) =>
      permanent(`distinct-${index}`, { cardTypes: ['Creature'], name: `Creature ${index}` })));
    expect(html.match(/permanent-line/g)).toHaveLength(1);
    expect(html.match(/permanent-slot/g)).toHaveLength(12);
  });

  it('renders a spell and both ability kinds as stack cards without hiding older effects from inspection', () => {
    const room = createTestRoom();
    const source = instantiateCard('red-wolf');
    room.stack = [
      { uuid: 'oldest', type: 'spell', controllerId: 'player1', description: 'Oldest effect', source: null },
      { uuid: 'activated', type: 'activated', controllerId: 'player1', description: 'Active effect', source },
      { uuid: 'triggered', type: 'triggered', controllerId: 'player1', description: 'Triggered effect', source },
      { uuid: 'next', type: 'spell', controllerId: 'player2', description: 'Next effect', source },
    ];
    const html = renderToStaticMarkup(createElement(StackDisplay, { room, onPreview: () => {} }));
    expect(html.match(/class="stack-effect-card"/g)).toHaveLength(3);
    expect(html).toContain('data-board-anchor="stack:next" data-stack-depth="0"');
    expect(html).toContain('data-effect-kind="triggered"');
    expect(html).toContain('data-effect-kind="activated"');
    expect(html).not.toContain('data-board-anchor="stack:oldest"');
    expect(html).toContain('Oldest effect');
  });
});

describe('permanent half', () => {
  it('renders an empty message when it has no permanents', () => {
    const html = renderToStaticMarkup(
      createElement(PermanentHalf, { cards: [], side: 'you' }),
    );
    expect(html).toContain('Your Permanents');
    expect(html).toContain('empty');
  });

  it('labels the opponent half differently', () => {
    const html = renderToStaticMarkup(
      createElement(PermanentHalf, { cards: [], side: 'opponent' }),
    );
    expect(html).toContain('board-half-opponent');
    expect(html).toContain('empty');
  });
});
