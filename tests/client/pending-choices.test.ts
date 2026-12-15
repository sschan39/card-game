import { describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ChoicePanel, { ChoiceForm } from '@client/features/match/decisions/ChoicePanel';
import CardComponent from '@client/features/match/cards/CardComponent';
import { useGameStore, selectHasPriority } from '@client/store/gameStore';
import { createTestRoom } from '../helpers/client-view-fixture';
import type { OwnedChoiceView as PendingChoice } from '@card-game/protocol';
import ContextMenu from '@client/features/match/decisions/ContextMenu';
import TargetSelector from '@client/features/match/decisions/TargetSelector';
import socket from '@client/socket';

vi.mock('@client/socket', () => {
  const emitWithAck = vi.fn().mockResolvedValue({ accepted: true });
  return { default: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), timeout: vi.fn(() => ({ emitWithAck })) } };
});
vi.mock('@client/store/gameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@client/store/gameStore')>();
  return { ...actual, useGameStore: Object.assign((selector: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) => selector(actual.useGameStore.getState()), actual.useGameStore) };
});
const choice: PendingChoice = { id: 'request', playerId: 'player1', kind: 'optional', prompt: 'Gain life?', min: 1, max: 1,
  options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }],
  cancellable: true };

describe('pending choice controls', () => {
  it('submits the forced damage amount without asking the player to type it', () => {
    const options = [{ id: 'life', label: 'Opponent', limit: 3 }];
    const distribution = { ...choice, kind: 'distribution' as const, total: 3, options };
    const onAnswer = vi.fn();
    const props = { choice: distribution, selected: [], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer };
    const html = renderToStaticMarkup(createElement(ChoiceForm, props));
    expect(html).toContain('Assign 3 to Opponent');
    expect(html).not.toContain('type="number"');
    const element = ChoiceForm(props) as ReactElement<{ children: ReactElement[] }>;
    const confirm = element.props.children.find(child => child?.props?.['data-action'] === 'confirm') as ReactElement<{ onClick: () => void }>;
    confirm.props.onClick();
    expect(onAnswer).toHaveBeenCalledWith({ choiceId: 'request', allocations: { life: 3 } });
    const split = { ...distribution, options: [...options, { id: 'blocker', label: 'Blocker', limit: 3 }] };
    expect(renderToStaticMarkup(createElement(ChoiceForm, { ...props, choice: split }))).toContain('type="number"');
  });
  it('shows the declared range without needing to inspect input attributes', () => {
    const numeric = { id: 'range', playerId: 'player1', kind: 'number' as const, prompt: 'Choose X', range: { min: 0, max: 4 },
      cancellable: true };
    expect(renderToStaticMarkup(createElement(ChoiceForm, { choice: numeric, selected: [], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer: vi.fn() }))).toContain('0–4');
  });
  it('carries explicit payment from the existing spell option into local targeting', () => {
    const room = createTestRoom(); const card = room.players.player1.hand[0];
    card.targetGroups.cast_spell = [{ id: 'effect-0', targeting: { type: 'player', required: true }, legalTargets: [{ targetType: 'player', playerId: 'player2' }] }];
    useGameStore.setState({ room, roomId: 'room', myPlayerId: 'player1', targeting: null, contextMenu: { x: 0, y: 0, cardUuid: card.uuid, zone: 'hand', options: [{ actionId: 'cast_spell', label: 'Cast spell', nextInput: 'targets' }] } });
    let tree!: ReactElement<any>;
    renderToStaticMarkup(createElement(() => { tree = ContextMenu()!; return null; }));
    const menu = tree.props.children;
    const input = menu.props.children.flat?.().find((child: ReactElement) => child?.type === 'label')?.props.children.find((child: ReactElement) => child?.type === 'input');
    expect(input).toBeDefined(); input.props.onChange({ target: { checked: true } });
    renderToStaticMarkup(createElement(() => { tree = ContextMenu()!; return null; }));
    const button = tree.props.children.props.children.flat().find((child: ReactElement) => child?.type === 'button');
    button.props.onClick(); expect(useGameStore.getState().targeting?.data?.choosePayment).toBe(true);
    useGameStore.getState().toggleTarget({ targetType: 'player', playerId: 'player2' });
    renderToStaticMarkup(createElement(() => { tree = TargetSelector()!; return null; }));
    const actions = tree.props.children.find((child: ReactElement) => child?.props?.className === 'targeting-banner-actions');
    actions.props.children.find((child: ReactElement) => child?.type === 'button' && child.props.children === 'Confirm').props.onClick();
    expect(socket.timeout(5000).emitWithAck).toHaveBeenCalledWith('playerAction', expect.objectContaining({ choosePayment: true }));
  });
  it('restores a target continuation and submits the board selection as an opaque choice', () => {
    const room = createTestRoom();
    const source = room.players.player1.hand[0];
    const target = { targetType: 'player' as const, playerId: 'player2' };
    room.pendingChoice = { ...choice, kind: 'targets', prompt: 'Choose targets',
      boardSource: { cardUuid: source.uuid, zone: 'hand' }, options: [{ id: 'opaque-answer', label: 'Opponent', target }] };
    useGameStore.setState({ roomId: room.roomId, myPlayerId: room.viewerId });
    useGameStore.getState().setRoom(room);
    expect(renderToStaticMarkup(createElement(TargetSelector))).toContain('disabled');
    useGameStore.getState().toggleTarget({ targetType: 'player', playerId: 'player1' });
    expect(useGameStore.getState().targeting?.collected).toEqual([]);
    useGameStore.getState().toggleTarget(target);
    let tree!: ReactElement<any>;
    renderToStaticMarkup(createElement(() => { tree = TargetSelector()!; return null; }));
    const actions = tree.props.children.find((child: ReactElement) => child?.props?.className === 'targeting-banner-actions');
    actions.props.children.find((child: ReactElement) => child?.props?.children === 'Confirm').props.onClick();
    expect(socket.timeout(5000).emitWithAck).toHaveBeenCalledWith('playerAction',
      expect.objectContaining({ actionId: 'choose', choiceId: choice.id, choices: ['opaque-answer'] }));
    expect(useGameStore.getState().targeting?.collected).toEqual([target]);
  });
  it('submits the named payment route from its option button', () => {
    const routes = { ...choice, kind: 'options' as const, prompt: 'Choose how to pay', options: [
      { id: 'base', label: 'Pay base cost', value: { kind: 'base' } },
      { id: 'alternative:life', label: 'Pay two life', value: { kind: 'alternative', id: 'life' } },
    ], cancellable: true };
    const onAnswer = vi.fn(); const props = { choice: routes, selected: [], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer };
    const html = renderToStaticMarkup(createElement(ChoiceForm, props)); expect(html).toContain('Pay two life'); expect(html).toContain('Pay base cost');
    const element = ChoiceForm(props) as ReactElement<{ children: ReactElement[] }>;
    const actions = element.props.children.find(child => child?.props?.className === 'choice-options choice-options-direct')!;
    const payLife = (actions.props as { children: ReactElement<{ onClick: () => void }>[] }).children[1];
    payLife.props.onClick(); expect(onAnswer).toHaveBeenCalledWith({ choiceId: 'request', choices: ['alternative:life'] });
  });
  it('labels authored generic mana without displaying an expression object', () => {
    const room = createTestRoom(); const card = room.players.player1.hand[0];
    card.manaCost = '{X}';
    useGameStore.setState({ room, myPlayerId: 'player1' });
    const html = renderToStaticMarkup(createElement(CardComponent, { card, zone: 'hand' }));
    /* `X` is not a colour rune, so it prints as a generic icon rather than raw braces. */
    expect(html).toContain('<span class="mana-icon" data-color="generic">X</span>');
    expect(html).not.toContain('[object Object]');
  });
  it('renders an announced number, keeps blank distinct from zero and submits a scalar', () => {
    const numeric = { id: 'number-request', playerId: 'player1', kind: 'number' as const, prompt: 'Choose X', range: { min: 0, max: 5 },
      cancellable: true };
    const onAnswer = vi.fn();
    const props = { choice: numeric, selected: [], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer, numberText: '' };
    expect(renderToStaticMarkup(createElement(ChoiceForm, props))).toContain('disabled');
    const zero = { ...props, numberText: '0' };
    const html = renderToStaticMarkup(createElement(ChoiceForm, zero));
    expect(html).toContain('type="number"'); expect(html).not.toContain('disabled');
    const element = ChoiceForm(zero) as ReactElement<{ children: ReactElement[] }>;
    const confirm = element.props.children.find(child => child?.props?.['data-action'] === 'confirm') as ReactElement<{ onClick: () => void }>;
    confirm.props.onClick(); expect(onAnswer).toHaveBeenCalledWith({ choiceId: 'number-request', number: 0 });
    for (const numberText of ['1.5', '6', '-1']) expect(renderToStaticMarkup(createElement(ChoiceForm, { ...props, numberText }))).toContain('disabled');
  });
  it('disables a second choice from the same printed-name group', () => {
    const search = { ...choice, kind: 'search' as const, min: 0, max: 2, options: [
      { id: 'a', label: 'First copy', distinctGroup: 'same' },
      { id: 'b', label: 'Second copy', distinctGroup: 'same' },
      { id: 'c', label: 'Other name', distinctGroup: 'other' },
    ] };
    const markup = (selected: string[]) => renderToStaticMarkup(createElement(ChoiceForm, {
      choice: search, selected, allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer: vi.fn(),
    }));
    expect(markup(['a'])).toMatch(/<button[^>]*disabled[^>]*>Second copy<\/button>/);
    expect(markup(['a', 'b'])).toContain('data-action="confirm" disabled');
    expect(markup(['a', 'c'])).not.toContain('data-action="confirm" disabled');
  });

  it('presents visible search results as cards while retaining text for hidden options', () => {
    const card = createTestRoom().players.player1.hand[0];
    const search = { ...choice, kind: 'search' as const, options: [
      { id: 'visible', label: card.name, card },
      { id: 'hidden', label: 'Hidden card' },
    ] };
    const html = renderToStaticMarkup(createElement(ChoiceForm, {
      choice: search, selected: ['visible'], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer: vi.fn(),
    }));
    expect(html).toContain('class="card-tray-scroll"');
    expect(html).toContain('class="card-top"');
    expect(html).not.toContain('card-rules');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('>Hidden card</button>');
  });

  it('numbers an ordered subset and submits its top-to-bottom sequence', () => {
    const ordered = { ...choice, kind: 'ordering' as const, prompt: 'Choose 2 cards in top-to-bottom order', min: 2, max: 2,
      options: ['a', 'b', 'c'].map(id => ({ id, label: `Card ${id}`, value: { targetType: 'card', cardUuid: id, zone: 'library', zoneRevision: 0 } })) };
    const onAnswer = vi.fn();
    const props = { choice: ordered, selected: ['c', 'a'], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer };
    const html = renderToStaticMarkup(createElement(ChoiceForm, props));
    expect(html).toContain(ordered.prompt); expect(html).toContain('Select items in the desired order');
    expect(html).toContain('2. Card a'); expect(html).toContain('1. Card c'); expect(html).not.toContain('disabled');
    const element = ChoiceForm(props) as ReactElement<{ children: ReactElement[] }>;
    const confirm = element.props.children.find(child => child?.props?.['data-action'] === 'confirm') as ReactElement<{ onClick: () => void }>;
    confirm.props.onClick(); expect(onAnswer).toHaveBeenCalledWith({ choiceId: 'request', choices: ['c', 'a'] });
  });
  it('restores the owner prompt from a snapshot and shows only waiting status to the opponent', () => {
    const room = JSON.parse(JSON.stringify({ ...createTestRoom(), pendingChoice: choice }));
    useGameStore.setState({ room, roomId: 'room', myPlayerId: 'player1' });
    const html = renderToStaticMarkup(createElement(ChoicePanel));
    expect(html).toContain('Gain life?'); expect(html).toContain('Yes'); expect(html).toContain('Cancel');
    expect(selectHasPriority(useGameStore.getState())).toBe(false);
    useGameStore.setState({ myPlayerId: 'player2' });
    const opponent = renderToStaticMarkup(createElement(ChoicePanel));
    expect(opponent).toContain('Waiting for'); expect(opponent).not.toContain('Gain life?'); expect(opponent).not.toContain('button');
  });
  it.each(['optional', 'modes'] as const)('submits an exact single %s choice without a confirm button', kind => {
    const onAnswer = vi.fn();
    const props = { choice: { ...choice, kind }, selected: [], allocations: {}, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer };
    const markup = renderToStaticMarkup(createElement(ChoiceForm, props));
    expect(markup).not.toContain('data-action="confirm"');
    expect(markup).not.toContain('aria-pressed');
    const element = ChoiceForm(props) as ReactElement<{ children: ReactElement[] }>;
    const options = element.props.children.find(child => child?.props?.className === 'choice-options choice-options-direct') as ReactElement<{ children: ReactElement<{ onClick: () => void }>[] }>;
    options.props.children[1].props.onClick();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ choiceId: 'request', choices: ['no'] });
    expect(renderToStaticMarkup(createElement(ChoiceForm, { ...props, busy: true }))).toContain('disabled');
    const multiMode = { ...props, choice: { ...props.choice, kind: 'modes' as const, max: 2 } };
    expect(renderToStaticMarkup(createElement(ChoiceForm, multiMode))).toContain('data-action="confirm" disabled');
  });
  it('submits exact allocations and disables incorrect totals', () => {
    const distribution = { ...choice, kind: 'distribution' as const, total: 3, min: 0, max: 2 };
    const onAnswer = vi.fn();
    const props = { choice: distribution, selected: [], allocations: { yes: 1, no: 2 }, onSelection: vi.fn(), onAllocation: vi.fn(), onAnswer };
    const element = ChoiceForm(props) as ReactElement<{ children: ReactElement[] }>;
    const confirm = element.props.children.find(child => child?.props?.['data-action'] === 'confirm') as ReactElement<{ onClick: () => void; disabled: boolean }>;
    expect(confirm.props.disabled).toBe(false); confirm.props.onClick();
    expect(onAnswer).toHaveBeenCalledWith({ choiceId: 'request', allocations: { yes: 1, no: 2 } });
    expect(renderToStaticMarkup(createElement(ChoiceForm, { ...props, allocations: { yes: 1, no: 1 } }))).toContain('disabled');
  });
});
