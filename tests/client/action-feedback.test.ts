import AutoPassControl from '@client/features/match/decisions/AutoPassControl';
import RoomControls from '@client/features/match/decisions/RoomControls';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '@client/App';
import LogDrawer from '@client/features/match/history/LogDrawer';
import CardComponent from '@client/features/match/cards/CardComponent';
import CardObservations from '@client/features/match/cards/CardObservations';
import StartScreen from '@client/features/lobby/StartScreen';
import { CardSurface, Toast, cardArt } from '@card-game/ui';
import { useGameStore } from '@client/store/gameStore';
import { useGameActions } from '@client/hooks/useGameActions';
import socket from '@client/socket';
import { createTestRoom } from '../helpers/client-view-fixture';
import { clientLogger } from '@client/logger';
import { clientFlags as gameConfig } from '@client/config';

vi.mock('@client/socket', () => ({ default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } }));
vi.mock('@client/store/gameStore', async importOriginal => {
  const actual = await importOriginal<typeof import('@client/store/gameStore')>();
  return { ...actual, useGameStore: Object.assign((selector: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) => selector(actual.useGameStore.getState()), actual.useGameStore) };
});

describe('action feedback and tracing', () => {
  beforeEach(() => useGameStore.setState({ lastSeq: 0, room: createTestRoom(), roomId: null, myPlayerId: 'player1', error: null, log: [], logOpen: false, targeting: null }));
  afterEach(() => vi.restoreAllMocks());
  it('shows active observations without exposing the archived panel', () => {
    const room = createTestRoom();
    room.observations = { active: [], history: [{ id: 'past', ordered: true, turnNumber: 3, count: 2 }] };
    useGameStore.setState({ room });
    expect(renderToStaticMarkup(createElement(CardObservations))).toBe('');

    const active = { id: 'now', ordered: true, turnNumber: 4, count: 1 };
    useGameStore.setState({ room: { ...room, observations: { ...room.observations, active: [active] } } });
    const html = renderToStaticMarkup(createElement(CardObservations));
    expect(html).toContain('Observed cards');
    expect(html).toContain('Turn 4');
    expect(html).not.toContain('Observation history');
    expect(html).not.toContain('Turn 3');
  });
  it('displays the authorized stored cards under their exact host revision', () => {
    const room = createTestRoom();
    const card = room.players.player1.hand[0];
    const host = { ...card, uuid: 'leon-host', label: 'Leon on the battlefield',
      state: { ...card.state, zone: 'battlefield' as const, zoneRevision: 2 } };
    room.battlefield = [host];
    room.hostedCards = [
      { hostUuid: host.uuid, hostRevision: 2, cards: [{ ...card, name: 'Visible stored card' }] },
      { hostUuid: host.uuid, hostRevision: 0, cards: [{ ...card, name: 'Card under the former host' }] },
    ];
    useGameStore.setState({ room });
    const html = renderToStaticMarkup(createElement(CardObservations));
    expect(html).toContain('Stored cards');
    expect(html).toContain('Leon on the battlefield');
    expect(html).toContain('Visible stored card');
    expect(html).toContain('Departed host');
    expect(html).toContain('Card under the former host');
  });

  it('shows card art without rules text on compact match cards', () => {
    const room = createTestRoom(), card = room.players.player1.hand[0];
    useGameStore.setState({ room });
    const surface = renderToStaticMarkup(createElement(CardSurface, { card, art: cardArt(card.definitionId) }));
    const hand = renderToStaticMarkup(createElement(CardComponent, { card, zone: 'hand' }));
    expect(surface).toContain('class="card-rules"');
    expect(hand).not.toContain('card-rules');
    expect(hand).toContain('aria-keyshortcuts="I"');
    expect(hand).toContain('card-text-art');
    const battle = { ...card, label: 'Effective <label>', state: { ...card.state, zone: 'battlefield' as const, isTapped: true, summoningSickness: true } };
    const html = renderToStaticMarkup(createElement(CardComponent, { card: battle, zone: 'battlefield' }));
    expect(html).toContain('Effective &lt;label&gt;'); expect(html).toContain('tapped'); expect(html).toContain('summoning-sick');
    expect(html).not.toContain('card-rules');
  });
  it('shows separate battlefield stats colored against printed values', () => {
    const source = createTestRoom().players.player1.hand[0];
    const wolf = { ...source, cardTypes: ['Creature'], power: 3, toughness: 2, basePower: 3, baseToughness: 2,
      state: { ...source.state, zone: 'battlefield' as const, damageTaken: 0 } };
    const equipped = { ...wolf, power: 5 };
    const damaged = { ...equipped, state: { ...equipped.state, damageTaken: 1 } };
    const render = (card: typeof wolf, zone: 'battlefield' | 'hand' = 'battlefield') =>
      renderToStaticMarkup(createElement(CardComponent, { card, zone }));
    expect(render(wolf)).toContain('class="card-stat-power">3</span><span class="card-stat-health">2</span>');
    expect(render(equipped)).toContain('class="card-stat-power" data-trend="higher">5</span><span class="card-stat-health">2</span>');
    const battle = render(damaged);
    expect(battle).toContain('class="card-stat-health" data-trend="lower" data-damaged="true">1</span>');
    expect(battle).toMatch(/aria-description="[^"]*1 health remaining"/);
    expect(render(damaged, 'hand')).toContain('class="card-stats">5/2');
    expect(render({ ...damaged, state: { ...damaged.state, damageTaken: 0 } })).toContain('class="card-stat-health">2</span>');
    const weakened = render({ ...damaged, power: 2, toughness: 4 });
    expect(weakened).toContain('class="card-stat-power" data-trend="lower">2</span>');
    expect(weakened).toContain('class="card-stat-health" data-trend="higher" data-damaged="true">3</span>');
  });
  it('keeps a requested deck pending for account sign-in and blocks accidental room creation', () => {
    vi.stubGlobal('window', { location: { search: '?deckId=00000000-0000-4000-8000-000000000001' } });
    try {
      const html = renderToStaticMarkup(createElement(StartScreen));
      expect(html).toContain('Sign in with the account that saved this deck');
      expect(html).toContain('Sign in / Create account');
      expect(html).not.toContain('Create New Room');
      expect(html).not.toContain('Join Room');
    } finally { vi.unstubAllGlobals(); }
  });
  it.each([null, 'room'])('shows a self-dismissing rejection on screen %s without changing room data', roomId => {
    useGameStore.setState({ roomId, error: 'Not your priority!' });
    const before = useGameStore.getState().room;
    let tree!: ReactElement<{ children: ReactElement[] }>;
    const Harness = () => { tree = App() as ReactElement<{ children: ReactElement[] }>; return tree; };
    const html = renderToStaticMarkup(createElement(Harness));
    expect(html).toContain('role="alert"'); expect(html).toContain('Not your priority!');
    /* The toast carries no close button on purpose: it counts itself down and calls
       onDismiss once the fade finished, so nothing has to be clicked mid-turn. */
    expect(html).not.toContain('Dismiss');
    const toast = tree.props.children.find(child => child?.type === Toast)!;
    toast.props.onDismiss(); expect(useGameStore.getState().error).toBeNull(); expect(useGameStore.getState().room).toBe(before);
  });
  it('sends and logs one generated command ID through the existing hook', () => {
    useGameStore.setState({ roomId: 'room' });
    let actions!: ReturnType<typeof useGameActions>;
    const Harness = () => { actions = useGameActions(); return null; };
    renderToStaticMarkup(createElement(Harness));
    const logged = vi.spyOn(clientLogger, 'info');
    actions.playerAction('choose', undefined, undefined, { choiceId: 'q', choices: ['yes'] });
    const packet = vi.mocked(socket.emit).mock.calls.at(-1)![1];
    expect(packet.commandId).toEqual(expect.any(String));
    expect(logged).toHaveBeenCalledWith('action:sent', expect.any(String), expect.objectContaining({ commandId: packet.commandId, action: 'choose', choiceId: 'q' }));
    expect(packet).toMatchObject({ roomId: 'room', actionId: 'choose', choiceId: 'q', choices: ['yes'] });
  });
  it('logs chosen numbers and compact selection/payment totals', () => {
    useGameStore.setState({ roomId: 'room' }); let actions!: ReturnType<typeof useGameActions>;
    renderToStaticMarkup(createElement(() => { actions = useGameActions(); return null; }));
    const logged = vi.spyOn(clientLogger, 'info');
    actions.playerAction('choose', undefined, undefined, { choiceId: 'q', number: 0 });
    expect(logged).toHaveBeenLastCalledWith('action:sent', expect.any(String), expect.objectContaining({ choiceId: 'q', number: 0 }));
    actions.playerAction('choose', undefined, undefined, { choiceId: 'q2', choices: ['a'], allocations: { red: 2, blue: 1, green: 0 } });
    expect(logged).toHaveBeenLastCalledWith('action:sent', expect.any(String), expect.objectContaining({ selected: 1, allocationTotal: 3,
      allocationChoices: [{ id: 'red', amount: 2 }, { id: 'blue', amount: 1 }] }));
  });
  it('passes only the selected saved-deck reference when creating or joining', () => {
    let actions!: ReturnType<typeof useGameActions>;
    renderToStaticMarkup(createElement(() => { actions = useGameActions(); return null; }));
    actions.createRoom('deck-reference'); expect(socket.emit).toHaveBeenLastCalledWith('createRoom', { protocolVersion: 1, deckId: 'deck-reference' });
    actions.joinRoom('room', 'deck-reference'); expect(socket.emit).toHaveBeenLastCalledWith('joinRoom', { protocolVersion: 1, roomId: 'room', deckId: 'deck-reference' });
  });
  it('retains choice diagnostics without exposing command details in match history', () => {
    const choice = { id: 'q1', playerId: 'player1', kind: 'number', prompt: 'Choose X', range: { min: 0, max: 4 },
      cancellable: true };
    useGameStore.getState().applyDelta({ protocolVersion: 1, viewerId: 'player1', roomId: 'room', seq: 1, timestamp: 0, commandId: 'trace-3', action: 'cast_spell', playerId: 'player1',
      changes: [{ op: 'add', path: 'pendingChoice', value: choice }] });
    expect(useGameStore.getState().log[0]).toMatchObject({ commandId: 'trace-3', summary: expect.stringContaining('Choose X') });
    useGameStore.setState({ logOpen: true });
    const html = renderToStaticMarkup(createElement(LogDrawer));
    expect(html).not.toContain('trace-3');
    expect(html).not.toContain('Choose X');
  });
  it('shows life changes in match history without filling it with phase and priority changes', () => {
    useGameStore.getState().applyDelta({ protocolVersion: 1, viewerId: 'player1', roomId: 'room', seq: 1, timestamp: 0, changes: [
      { op: 'update', path: 'phase', value: 'stateDrawPhase' },
      { op: 'update', path: 'priorityPlayerId', value: 'player2' },
      { op: 'update', path: 'players.player2.life', value: 17 },
    ] });
    useGameStore.setState({ logOpen: true });
    const html = renderToStaticMarkup(createElement(LogDrawer));
    expect(html).toContain('Opponent’s life');
    expect(html).toContain('20 → 17');
    expect(html).not.toContain('Draw Step');
    expect(html).not.toContain('Priority');
  });
  it('logs local targeting cancellation without sending a command', () => {
    const info = vi.spyOn(clientLogger, 'info'); const before = vi.mocked(socket.emit).mock.calls.length;
    useGameStore.getState().beginTargeting({ cardUuid: 'c', zone: 'hand', actionId: 'cast_spell', targeting: { type: 'player', required: true }, collected: [] });
    useGameStore.getState().cancelTargeting();
    expect(info).toHaveBeenCalledWith('targeting:cancelled', expect.any(String), expect.objectContaining({ cardUuid: 'c' }));
    expect(vi.mocked(socket.emit).mock.calls).toHaveLength(before);
  });
  it('can silence normal action diagnostics centrally', () => {
    const original = (gameConfig.logging as any).actions; (gameConfig.logging as any).actions = false;
    try {
      const info = vi.spyOn(clientLogger, 'info');
      useGameStore.getState().cancelTargeting();
      useGameStore.getState().applyDelta({ protocolVersion: 1, viewerId: 'player1', roomId: 'room', seq: 1, timestamp: 0, changes: [] });
      expect(info).not.toHaveBeenCalled();
    } finally { (gameConfig.logging as any).actions = original; }
  });
});

describe('room controls', () => {
  it('offers concession during a match and only leaving after it ends', () => {
    useGameStore.setState({ roomId: 'room', room: createTestRoom({ status: 'playing' }) });
    expect(renderToStaticMarkup(createElement(RoomControls))).toContain('Concede &amp; Leave');
    expect(renderToStaticMarkup(createElement(RoomControls))).not.toContain('Priority controls');
    useGameStore.setState({ room: createTestRoom({ status: 'gameOver' }) });
    const ended = renderToStaticMarkup(createElement(RoomControls));
    expect(ended).toContain('Leave room'); expect(ended).not.toContain('Concede');
  });
});

describe('auto-pass controls', () => {
  it('sends only the preference and waits for server acknowledgment', () => {
    useGameStore.setState({ roomId: 'room', autoPass: { enabled: false, passAt: null } });
    let actions!: ReturnType<typeof useGameActions>;
    renderToStaticMarkup(createElement(() => { actions = useGameActions(); return null; }));
    actions.setAutoPass(true);
    expect(socket.emit).toHaveBeenLastCalledWith('setAutoPass', { protocolVersion: 1, roomId: 'room', enabled: true });
    actions.setAutoPass(false, 3);
    expect(socket.emit).toHaveBeenLastCalledWith('setAutoPass', { protocolVersion: 1, roomId: 'room', enabled: false, untilTurn: 3 });
    expect(useGameStore.getState().autoPass.enabled).toBe(false);
  });
  it('shows the active mode and restores it visually when the turn advances', () => {
    useGameStore.setState({ roomId: 'room', room: createTestRoom({ turnNumber: 3 }), roomSync: 'live',
      autoPass: { enabled: true, passAt: null, untilTurn: 3 } });
    expect(renderToStaticMarkup(createElement(AutoPassControl))).toMatch(/aria-pressed="true"[^>]*>Stop passing/);
    useGameStore.setState({ room: createTestRoom({ turnNumber: 4 }) });
    const nextTurn = renderToStaticMarkup(createElement(AutoPassControl));
    expect(nextTurn).toMatch(/aria-pressed="true"[^>]*>Auto/);
    expect(nextTurn).toContain('Pass for this turn');
    useGameStore.setState({ autoPass: { enabled: false, passAt: null } });
  });
});
