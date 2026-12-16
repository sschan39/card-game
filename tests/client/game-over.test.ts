import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import GameScreen from '@client/features/match/GameScreen';
import { useGameStore } from '@client/store/gameStore';
import { createTestRoom } from '../helpers/client-view-fixture';

vi.mock('@client/socket', () => ({ default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } }));
// SSR normally reads Zustand's initial snapshot. Feed the current test room
// to the real components instead, without requiring a browser dependency.
vi.mock('@client/store/gameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@client/store/gameStore')>();
  return { ...actual, useGameStore: Object.assign(
    (selector: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) => selector(actual.useGameStore.getState()),
    actual.useGameStore,
  ) };
});

describe('game over screen', () => {
  beforeEach(() => {
    useGameStore.setState({ lastSeq: 0, room: createTestRoom(), roomId: 'room', myPlayerId: 'player1', contextMenu: null, targeting: null });
  });

  it.each([['player1', 'You win'], ['player2', 'You lose']])('shows %s their result and preserves the final board', (playerId, message) => {
    const room = createTestRoom({ status: 'gameOver', outcome: {
      type: 'win', winnerId: 'player1', losses: [{ playerId: 'player2', reason: 'life_total' }],
    } });
    useGameStore.setState({ room, myPlayerId: playerId });
    const html = renderToStaticMarkup(createElement(GameScreen));
    expect(html).toContain(message);
    expect(html).toContain('Return to lobby');
    expect(html).toContain('Review board');
    expect(html).toContain('life');
    expect(html).toContain('Your hand');
    expect(html).toContain('Permanents');
    expect(html).not.toContain('End Turn');
    expect(html).not.toContain('Enter Battle');
    expect(html).not.toContain('Pass Priority');
  });

  it('shows a simultaneous-loss draw', () => {
    useGameStore.setState({ lastSeq: 0, room: createTestRoom({ status: 'gameOver', outcome: {
      type: 'draw', losses: [{ playerId: 'player1', reason: 'life_total' }, { playerId: 'player2', reason: 'life_total' }],
    } }) });
    expect(renderToStaticMarkup(createElement(GameScreen))).toContain('Draw');
  });

  it('shows the newest spell in the side rail and priority beside the hand', () => {
    const room = createTestRoom();
    const source = room.players.player1.hand[0];
    room.stack = [
      { uuid: 'older', type: 'spell', source, controllerId: 'player1', description: 'Older spell' },
      { uuid: 'newer', type: 'spell', source, controllerId: 'player1', description: 'Newer spell' },
    ];
    useGameStore.setState({ room, roomSync: 'live' });
    const html = renderToStaticMarkup(createElement(GameScreen));
    const rail = html.slice(html.indexOf('<aside class="board-rail"'), html.indexOf('</aside>'));
    expect(rail).toContain('data-board-anchor="stack:newer"');
    expect(rail.indexOf('stack:newer')).toBeLessThan(rail.indexOf('stack:older'));
    expect(rail).toContain('data-board-anchor="stack:newer" data-stack-depth="0"');
    expect(rail).toContain('data-board-anchor="stack:older" data-stack-depth="1"');
    expect(rail.match(/class="stack-effect-card"/g)).toHaveLength(2);
    expect(rail).not.toContain('class="phase-bar"');
    expect(html).toMatch(/class="board-command" data-phase-dock="true"[^>]*><section class="phase-bar"/);
    expect(html).toContain('aria-label="Current decision"');
    expect(html).toContain('aria-label="Turn phases"');
  });
});
