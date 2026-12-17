import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DamageImpactView, EffectVisualView, MarkVisualView, PlayerView } from '@card-game/protocol';
import { cardAnchor, measureAnchors, seatAnchor, stackAnchor } from '@client/features/match/motion/board-anchors';
import { playImpact } from '@client/features/match/motion/impact-motion';
import { playReflow } from '@client/features/match/motion/layout-motion';
import { stageImpacts } from '@client/features/match/motion/motion-batches';
import type { BoardPlayback } from '@client/features/match/motion/useBoardMotion';
import { effectMark, impactParts, motionTiming as timing } from '@client/config/animations';
import settings from '@client/config/animations.json';

const fire = impactParts('red');
const combat = impactParts('combat');
import { createTestRoom, creature } from '../helpers/client-view-fixture';

type LayoutEffect = () => void | (() => void);
let layout: LayoutEffect[] = [];
let refs: { current: unknown }[] = [];
let refIndex = 0;

vi.mock('@client/config/animations.json', async importOriginal => {
  const { default: config } = await importOriginal<typeof import('@client/config/animations.json')>();
  return { default: {
    ...config,
    impactRecipes: { ...config.impactRecipes, 'test-composition': {
      description: 'Flame flight, frost impact, and crystal mark', projectile: 'fireball', burst: 'frost', mark: 'crystal', palette: 'blue',
    } },
    damageByCard: { ...config.damageByCard, 'test-composition-source': 'test-composition' },
  } };
});

vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useRef: (initial: unknown) => refs[refIndex++] ??= { current: initial },
  useLayoutEffect: (callback: LayoutEffect) => { layout.push(callback); },
}));
// Read from the real Zustand store while driving the layout lifecycle in the Node test.
vi.mock('@client/store/gameStore', async importOriginal => {
  const { useGameStore: store } = await importOriginal<typeof import('@client/store/gameStore')>();
  return {
    useGameStore: Object.assign(
      (select: (state: ReturnType<typeof store.getState>) => unknown) => select(store.getState()),
      store,
    ),
  };
});

const { useBoardMotion } = await import('@client/features/match/motion/useBoardMotion');
const { useGameStore } = await import('@client/store/gameStore');

class Motion {
  playbackRate = 1;
  onfinish?: () => void;
  oncancel?: () => void;
  private resolve!: () => void;
  private reject!: () => void;
  readonly finished = new Promise<void>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });
  constructor(readonly frames: Keyframe[], readonly options: KeyframeAnimationOptions) {}
  finish() { this.onfinish?.(); this.resolve(); }
  cancel() { this.oncancel?.(); this.reject(); }
}

function rect(left = 0, top = 0, width = 40, height = 60) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

class Element {
  readonly dataset: Record<string, string> = {};
  readonly styles: Record<string, string> = {};
  readonly style = {
    setProperty: (name: string, value: string) => { this.styles[name] = value; },
  } as { setProperty: (name: string, value: string) => void } & Record<string, unknown>;
  readonly motions: Motion[] = [];
  readonly children: Element[] = [];
  readonly classList = { add: (name: string) => { this.className += ' ' + name; } };
  parent?: Element;
  anchors: Element[] = [];
  card: Element | null = null;
  viewport?: Element;
  scrollRow?: Element;
  className = '';
  textContent = '';
  offsetWidth = 0;

  constructor(readonly box = rect()) {}
  getBoundingClientRect() { return this.box; }
  querySelector() { return this.card; }
  querySelectorAll() { return this.anchors; }
  matches(selector: string) {
    return selector.split(', ').some(name => hasClass(this, name.slice(1)));
  }
  closest(selector: string) { return selector === '.permanent-line, .hand-cards' ? this.scrollRow : this.viewport; }
  cloneNode() {
    const clone = new Element(this.box);
    clone.textContent = this.textContent;
    return clone;
  }
  append(child: Element) {
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
    const motion = new Motion(frames, options);
    this.motions.push(motion);
    return motion;
  }
}

function dom(element: Element): HTMLDivElement {
  return element as unknown as HTMLDivElement;
}

function anchor(key: string, box = rect(), hasFace = false) {
  const element = new Element(box);
  element.dataset.boardAnchor = key;
  if (hasFace) {
    element.card = new Element();
    element.card.textContent = key;
  }
  return element;
}

function hasClass(element: Element, name: string) {
  return element.className.split(/\s+/).includes(name);
}

let cleanup: (() => void) | void;
let layer: Element;
let board: Element;
const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };

beforeEach(() => {
  cleanup = undefined;
  layout = [];
  refs = [];
  board = new Element();
  layer = new Element();
  media.matches = false;
  media.addEventListener.mockClear();
  media.removeEventListener.mockClear();
  useGameStore.setState(useGameStore.getInitialState(), true);
  vi.stubGlobal('window', { matchMedia: () => media });
  vi.stubGlobal('document', { createElement: () => new Element() });
});

afterEach(() => {
  cleanup?.();
  vi.unstubAllGlobals();
});

function publish(room: PlayerView, seq: number, viewUpdate: 'delta' | 'snapshot' = 'delta', lastImpacts?: DamageImpactView[], lastEffectVisuals?: EffectVisualView[]) {
  useGameStore.setState({ room, roomSync: 'live', lastSeq: seq, viewUpdate, lastImpacts, lastEffectVisuals });
}

function mount(room: PlayerView, playback: BoardPlayback = 'standard') {
  const stageRef = { current: dom(board) as HTMLDivElement | null };
  const layerRef = { current: dom(layer) as HTMLDivElement | null };
  const impactSound = vi.fn();
  const commit = () => {
    refIndex = 0;
    layout = [];
    useBoardMotion(stageRef, layerRef, useGameStore.getState().room, impactSound, playback);
    cleanup ??= layout[0]();
    layout[1]();
  };
  publish(room, 1, 'snapshot');
  commit();
  return { commit, stageRef, layerRef, impactSound };
}

function withLife(room: PlayerView, seat: string, delta: number) {
  const player = room.players[seat];
  return { ...room, players: { ...room.players, [seat]: { ...player, life: player.life + delta } } };
}

it('measures visible anchors and maps grouped tokens to a single visible card', () => {
  const grouped = anchor('first', rect(15, 10), true);
  grouped.dataset.boardTokenMembers = 'second third';
  grouped.viewport = new Element(rect(0, 0, 80, 90));
  grouped.scrollRow = new Element(rect(0, 0, 60, 90));
  const empty = anchor('empty', rect(0, 0, 0, 60));
  const zeroHeight = anchor('zero-height', rect(0, 0, 40, 0));
  const above = anchor('above', rect(15, -80));
  const below = anchor('below', rect(15, 90));
  const left = anchor('left', rect(-40, 10));
  const right = anchor('right', rect(80, 10));
  const scrolledResource = anchor('scrolled-resource', rect(80, 10));
  scrolledResource.scrollRow = new Element(rect(0, 0, 180, 90));
  above.viewport = below.viewport = scrolledResource.viewport = grouped.viewport;
  left.scrollRow = right.scrollRow = grouped.scrollRow;
  board.anchors = [grouped, empty, zeroHeight, above, below, left, right, scrolledResource];
  const measured = measureAnchors(dom(board));
  expect([...measured.keys()]).toEqual(['first', 'second', 'third']);
  expect(measured.get('second')).toBe(measured.get('first'));
  expect(measured.get('third')).toMatchObject({ card: grouped.card, tokenMembers: ['first', 'second', 'third'] });
});

describe('confirmed effect motion', () => {
  const player = { kind: 'player', playerId: 'player1' } as const;
  const permanent = { kind: 'permanent', cardUuid: 'creature', zoneRevision: 0 } as const;
  const effects: { visual: MarkVisualView; key: string }[] = [
    { visual: { color: 'blue', kind: 'draw', target: player }, key: seatAnchor('deck', 'player1') },
    { visual: { color: 'yellow', kind: 'heal', target: player }, key: seatAnchor('life', 'player1') },
    { visual: { color: 'white', kind: 'counter', target: permanent }, key: 'battlefield:creature:0' },
    { visual: { color: 'green', kind: 'grow', target: permanent }, key: 'battlefield:creature:0' },
    { visual: { color: 'black', kind: 'destroy', target: permanent }, key: 'battlefield:creature:0' },
  ];

  it.each(effects)('plays and cleans up $visual.color $visual.kind at its measured destination', ({ visual, key }) => {
    const room = createTestRoom();
    board.anchors = [anchor(key, rect(100, 120))];
    const { commit, impactSound } = mount(room);
    publish(room, 2, 'delta', undefined, [visual, visual]);
    if (visual.kind === 'destroy') board.anchors = [];
    commit();

    expect(layer.children).toHaveLength(1);
    const [mark] = layer.children;
    expect(mark.dataset).toEqual({ effect: effectMark(visual.kind).shape, impact: visual.color });
    expect(mark.motions[0].frames[0].transform).toContain('120px, calc(150px');
    expect(mark.motions[0].options.duration).toBe(effectMark(visual.kind).durationMs);
    expect(impactSound).not.toHaveBeenCalled();
    mark.motions[0].finish();
    expect(layer.children).toEqual([]);
  });
});

describe('board damage motion', () => {
  it('uses the pre-update location of a defeated creature and removes both lunges and the hit after playback', async () => {
    const attacker = anchor('attacker', rect(0, 0), true);
    const defeated = anchor('defeated', rect(100, 100), true);
    board.anchors = [attacker, defeated];
    const before = measureAnchors(dom(board));
    board.anchors = [attacker];
    const after = measureAnchors(dom(board));
    const animations = playImpact({ from: 'attacker', at: 'defeated', style: 'combat' }, before, after, dom(layer))?.animations as unknown as Motion[];
    expect(layer.children).toHaveLength(3 + Number(Boolean(combat.mark)));
    const lunges = layer.children.filter(element => hasClass(element, 'board-lunge'));
    expect(lunges).toHaveLength(2);
    expect(lunges.some(element => element.children.some(face => face.textContent === 'defeated'))).toBe(true);
    const transforms = lunges.map(element => element.motions[0].frames[1].transform);
    expect(transforms[0]).toContain('translate3d(70px, 80px, 0)');
    expect(new Set(transforms).size).toBe(1);
    expect(layer.children.find(element => hasClass(element, 'board-burst'))?.motions[0].options.delay).toBe(timing.combatContactMs);
    for (const animation of animations) animation.finish();
    await Promise.all(animations.map(animation => animation.finished));
    expect(layer.children).toEqual([]);
  });

  it('travels from the new spell anchor to the new target position and skips a fully hidden destination', () => {
    const oldTarget = anchor('target', rect(20, 10));
    const target = anchor('target', rect(100, 10));
    const spell = anchor('spell', rect(0, 10));
    board.anchors = [oldTarget];
    const before = measureAnchors(dom(board));
    board.anchors = [spell, target];
    const after = measureAnchors(dom(board));
    expect(playImpact({ from: 'spell', at: 'hidden', style: 'red' }, before, after, dom(layer))).toBeUndefined();
    expect(playImpact({ from: 'spell', at: 'target', style: 'red' }, before, after, dom(layer))?.animations)
      .toHaveLength(1 + Number(Boolean(fire.projectile)) + Number(Boolean(fire.mark)));
    const projectile = layer.children.find(element => hasClass(element, 'board-projectile'));
    const burst = layer.children.find(element => hasClass(element, 'board-burst'));
    if (fire.projectile) {
      expect(projectile?.dataset.impact).toBe(fire.palette);
      expect(projectile?.dataset.projectile).toBe(fire.projectile.shape);
      expect(projectile?.styles['--impact']).toBe(settings.palettes[fire.palette].glow);
      expect(projectile?.motions[0].frames.at(-1)?.transform).toContain('translate3d(120px, 40px, 0)');
    }
    expect(burst?.dataset.burst).toBe(fire.burst.shape);
    expect(burst?.motions[0].options).toMatchObject({ delay: fire.projectile?.durationMs ?? 0, duration: fire.burst.durationMs });
    const selfHit = playImpact({ from: 'target', at: 'target', style: 'neutral' }, before, after, dom(layer))?.animations as unknown as Motion[];
    expect(selfHit.map(motion => motion.options.delay)).toEqual(impactParts('neutral').mark ? [0, 0] : [0]);
    const combatHit = playImpact({ from: 'spell', at: 'target', style: 'combat' }, before, after, dom(layer))?.animations as unknown as Motion[];
    expect(combatHit.map(motion => motion.options.delay)).toEqual(combat.mark ? [0, 0] : [0]);
  });

  it.each(['standard', 'fast'] as const)('aligns coalesced damage and audio in %s playback', async playback => {
    const initial = createTestRoom();
    const attacker = anchor('battlefield:attacker:0', rect(10, 10), true);
    attacker.card!.offsetWidth = 76;
    board.anchors = [attacker, anchor(seatAnchor('life', 'player1')), anchor(seatAnchor('life', 'player2'))];
    const { commit, impactSound } = mount(initial, playback);
    const hit: DamageImpactView = {
      source: { kind: 'permanent', cardUuid: 'attacker', zoneRevision: 0 },
      target: { kind: 'player', playerId: 'player2' }, combat: true,
    };
    publish(withLife(initial, 'player2', -1), 2);
    const current = withLife(withLife(initial, 'player2', -3), 'player1', 2);
    publish(current, 3, 'delta', [hit]);
    publish(current, 4);
    expect(layer.children).toHaveLength(0);
    commit();
    expect(layer.children).toHaveLength(4 + Number(Boolean(combat.mark)));
    expect(layer.children.map(element => [element.className, element.textContent, element.motions[0].options.delay])).toEqual(expect.arrayContaining([
      ['board-flight board-lunge', '', 0], ['board-burst', '', timing.combatContactMs],
      ['board-number is-gain', '+2', 0], ['board-number is-damage', '-3', timing.combatContactMs],
    ]));
    expect(layer.children.find(element => hasClass(element, 'board-lunge'))?.style.width).toBe('76px');
    const rate = playback === 'fast' ? 2 : 1;
    expect(layer.children.every(element => element.motions[0].playbackRate === rate)).toBe(true);
    expect(impactSound.mock.calls[0][0]).toBe(timing.combatContactMs / rate);
    for (const element of [...layer.children]) element.motions[0].finish();
    await Promise.resolve();
    publish(current, 4);
    commit();
    expect(layer.children).toHaveLength(0);
  });

  it('shows both numbers together when creatures trade damage', () => {
    const first = creature('first', 'player1');
    const second = creature('second', 'player2');
    const initial = { ...createTestRoom(), battlefield: [first, second] };
    board.anchors = [anchor(cardAnchor('battlefield', first), rect(0, 0), true),
      anchor(cardAnchor('battlefield', second), rect(200, 180), true)];
    const { commit } = mount(initial);
    const a = { kind: 'permanent' as const, cardUuid: first.uuid, zoneRevision: first.state.zoneRevision ?? 0 };
    const b = { kind: 'permanent' as const, cardUuid: second.uuid, zoneRevision: second.state.zoneRevision ?? 0 };
    publish({ ...initial, battlefield: [] }, 2, 'delta', [
      { source: a, target: b, amount: 2, combat: true },
      { source: b, target: a, amount: 3, combat: true },
    ]);
    board.anchors = [];
    commit();
    expect(layer.children.filter(element => hasClass(element, 'board-number')).map(element =>
      [element.textContent, element.motions[0].options.delay])).toEqual([
        ['-2', timing.combatContactMs], ['-3', timing.combatContactMs],
      ]);
    expect(layer.children.filter(element => hasClass(element, 'board-burst'))).toHaveLength(1);
  });

  it('plays the configured recipe from the old stack and keeps its pieces and feedback together on contact', () => {
    const base = createTestRoom();
    const source = { ...creature('burn-spell', 'player1'), definitionId: 'test-composition-source' };
    const initial = { ...base, stack: [{ uuid: 'burn', type: 'spell' as const, controllerId: 'player1', source, description: 'Burn' }] };
    const stack = anchor(stackAnchor('burn'), rect(240, 100), true);
    const seat = anchor(seatAnchor('life', 'player2'), rect(20, 40));
    const grave = anchor(seatAnchor('graveyard', 'player1'), rect(50, 320));
    board.anchors = [stack, seat, grave];
    const { commit, impactSound } = mount(initial);

    const current = withLife({ ...initial, stack: [] }, 'player2', -3);
    current.players.player1 = { ...current.players.player1, graveyard: [source] };
    board.anchors = [stack, seat, grave];
    publish(current, 2, 'delta', [{ source: { kind: 'stack', stackUuid: 'burn' },
      target: { kind: 'player', playerId: 'player2' }, combat: false, amount: 5, color: 'red' }]);
    board.anchors = [seat, grave];
    commit();

    const projectile = layer.children.find(element => hasClass(element, 'board-projectile'));
    const burst = layer.children.find(element => hasClass(element, 'board-burst'));
    const mark = layer.children.find(element => hasClass(element, 'board-effect-mark'));
    const number = layer.children.find(element => hasClass(element, 'board-number'));
    const departure = layer.children.find(element => hasClass(element, 'board-flight'));
    const travel = settings.projectiles.fireball.durationMs;
    expect(projectile?.dataset).toMatchObject({ projectile: settings.projectiles.fireball.shape, impact: 'blue' });
    expect(projectile?.motions[0].options.duration).toBe(travel);
    expect(burst?.dataset.burst).toBe(settings.bursts.frost.shape);
    expect(burst?.motions[0].options.delay).toBe(travel);
    expect(mark?.dataset.effect).toBe(settings.marks.crystal.shape);
    expect(mark?.motions[0].options.delay).toBe(travel);
    expect(number?.textContent).toBe('-3');
    expect(number?.motions[0].options.delay).toBe(travel);
    expect(impactSound).toHaveBeenCalledExactlyOnceWith(travel);
    expect(departure?.motions[0].options).toMatchObject({
      delay: travel + timing.departureAfterContactMs, fill: 'backwards',
    });
  });

  it('cancels old motion on a fresh snapshot or offline state and honors reduced motion', () => {
    const original = createTestRoom();
    board.anchors = [anchor(seatAnchor('life', 'player1'))];
    const { commit } = mount(original);
    publish(withLife(original, 'player1', -2), 2);
    commit();
    expect(layer.children).toHaveLength(1);
    publish(original, 3, 'snapshot');
    publish(original, 3, 'snapshot');
    expect(layer.children).toHaveLength(0);
    publish(withLife(original, 'player1', 1), 4);
    commit();
    expect(layer.children).toHaveLength(0);
    publish(withLife(original, 'player1', 3), 5);
    commit();
    expect(layer.children.map(element => element.textContent)).toEqual(['+2']);

    media.matches = true;
    const onPreferenceChange = media.addEventListener.mock.calls[0][1] as () => void;
    onPreferenceChange();
    publish(withLife(original, 'player1', 4), 6);
    commit();
    expect(layer.children.map(element => element.textContent)).toEqual(['+1']);
    expect(layer.children[0].motions[0].frames).toEqual([
      { transform: 'translate(-50%, -105%)', opacity: 1 }, { transform: 'translate(-50%, -105%)', opacity: 1 },
    ]);
    layer.children[0].motions[0].finish();
    media.matches = false;
    publish(withLife(original, 'player1', 5), 7);
    commit();
    expect(layer.children).toHaveLength(1);
    useGameStore.setState({ roomSync: 'offline' });
    expect(layer.children).toHaveLength(0);
  });

  it('shows the new graveyard position immediately when a targeted card leaves under reduced motion', () => {
    media.matches = true;
    const base = createTestRoom();
    const target = creature('target', 'player2');
    const survivor = creature('survivor', 'player2');
    const slot = anchor(cardAnchor('battlefield', target), rect(240, 100), true);
    const nextSlot = anchor(cardAnchor('battlefield', survivor), rect(340, 100), true);
    const grave = anchor(seatAnchor('graveyard', 'player2'), rect(50, 320));
    const initial = { ...base, battlefield: [target, survivor] };
    board.anchors = [slot, nextSlot, grave];
    const { commit } = mount(initial);

    const buried = { ...target, state: { ...target.state, zone: 'graveyard' as const } };
    const player2 = { ...base.players.player2, graveyard: [buried] };
    const resolved = { ...base, battlefield: [survivor], players: { ...base.players, player2 } };
    publish(resolved, 2);
    board.anchors = [nextSlot, grave];
    commit();

    expect(useGameStore.getState().room?.players.player2.graveyard).toEqual([buried]);
    expect(layer.children.some(element => hasClass(element, 'board-flight'))).toBe(false);
    expect(nextSlot.motions).toHaveLength(0);
  });
});

it('animates a grouped token once, pulses the survivor, then removes the final ghost', () => {
  const room = createTestRoom();
  const first = { ...creature('first', 'player1'), isToken: true };
  const second = { ...creature('second', 'player1'), isToken: true };
  const firstKey = cardAnchor('battlefield', first), secondKey = cardAnchor('battlefield', second);
  const { commit } = mount(room);
  publish({ ...room, battlefield: [first, second] }, 2);
  const group = anchor(firstKey, rect(), true);
  group.dataset.boardTokenMembers = secondKey;
  board.anchors = [group];
  commit();
  expect(group.motions.map(motion => motion.options.duration)).toEqual([320]);
  const receipt = layer.children.find(effect => effect.dataset.feedback === 'arrival')!;
  expect(receipt.textContent).toBe('+2 tokens');
  receipt.motions[0].finish();

  publish({ ...room, battlefield: [second] }, 3);
  const survivor = anchor(secondKey, rect(), true);
  board.anchors = [survivor];
  commit();
  expect(survivor.motions.map(motion => motion.options.duration)).toEqual([260]);
  expect(layer.children).toHaveLength(0);

  publish(room, 4);
  board.anchors = [];
  commit();
  const ghost = layer.children.find(element => hasClass(element, 'board-token-ghost'));
  expect(ghost?.children.map(face => face.textContent)).toContain(secondKey);
  ghost!.motions[0].finish();
  expect(layer.children).toHaveLength(0);
});

it('moves a card between visible zones and falls back to a pulse when its origin is clipped', () => {
  const initial = createTestRoom();
  const player = initial.players.player1;
  const card = player.hand[0];
  const hand = cardAnchor('hand', card);
  const graveKey = seatAnchor('graveyard', player.id);
  const grave = anchor(graveKey, rect(150, 30, 20, 30));
  const { commit } = mount(initial);
  const discarded = { ...initial, players: { ...initial.players,
    player1: { ...player, hand: player.hand.slice(1), graveyard: [card] },
  } };
  publish(discarded, 2);
  board.anchors = [grave];
  commit();
  const emphasis = layer.children.find(element => hasClass(element, 'board-emphasis'))!;
  expect(emphasis.style.left).toBe('150px');
  expect(emphasis.motions[0].options.duration).toBe(timing.statusPulseMs);
  emphasis.motions[0].finish();

  publish(initial, 3);
  const handAnchor = anchor(hand, rect(15, 10), true);
  board.anchors = [handAnchor];
  commit();
  const arriving = layer.children.find(element => element.children.some(face => face.textContent === hand));
  expect(arriving?.style.width).toBe(`${handAnchor.getBoundingClientRect().width}px`);
  expect(handAnchor.card?.motions[0].frames).toEqual([
    { opacity: 0 }, { opacity: 0, offset: .72 }, { opacity: 1 },
  ]);
  arriving!.motions[0].finish();
  expect(layer.children).toHaveLength(0);

  publish(discarded, 4);
  board.anchors = [grave];
  commit();
  const departing = layer.children.find(element => element.children.some(face => face.textContent === hand));
  expect(departing).toBeDefined();
  expect(hasClass(departing!, 'board-flight-to-graveyard')).toBe(true);
  expect(departing!.motions[0].options.duration).toBe(timing.graveyardFlightMs);
  expect(departing!.motions[0].frames).toEqual([
    { transform: 'translate3d(35px, 40px, 0) translate(-50%, -50%) scale(1)', opacity: 1, easing: 'ease-out' },
    { transform: 'translate3d(160px, 45px, 0) translate(-50%, -50%) scale(0.5)', opacity: 1, offset: .85 },
    { transform: 'translate3d(160px, 45px, 0) translate(-50%, -50%) scale(0.5)', opacity: 0 },
  ]);
  departing!.motions[0].finish();

  publish(initial, 5);
  board.anchors = [anchor(hand)];
  commit();
  expect(layer.children.find(element => hasClass(element, 'board-flight-label'))?.textContent).toBe(card.name);
});

it('composes a readable prevention cue with the shield change and clears it on a snapshot', () => {
  media.matches = true;
  const wolf = { ...creature('shielded', 'player1'), effects: [{ kind: 'shield', amount: 4, duration: 'turn' }] } as const;
  const room = createTestRoom();
  room.battlefield = [{ ...wolf, effects: [...wolf.effects] }];
  const at = cardAnchor('battlefield', wolf);
  const slot = anchor(at, rect(30, 40, 80, 64), true);
  slot.card = new Element(rect(32, 40, 76, 54));
  board.anchors = [slot];
  const { commit } = mount(room);
  const after = structuredClone(room);
  after.battlefield[0].effects = [{ kind: 'shield', amount: 2, duration: 'turn' }];
  useGameStore.setState({ room: after, lastSeq: 2, viewUpdate: 'delta', lastFeedback: [{
    kind: 'prevented', amount: 2, target: { kind: 'permanent', cardUuid: wolf.uuid, zoneRevision: wolf.state.zoneRevision ?? 0 },
  }] });
  commit();
  expect(layer.children.map(element => element.dataset.emphasis ?? element.textContent)).toEqual(['2 prevented', 'absorb']);
  expect(layer.children[1].style.width).toBe('76px');
  expect(layer.children[1].motions[0].frames).toEqual([{ opacity: .8 }, { opacity: .8 }]);
  publish(after, 3, 'snapshot');
  commit();
  expect(layer.children).toHaveLength(0);
});

it('connects simultaneous attachments to the same host with one landing cue', () => {
  const wolf = creature('host', 'player1');
  const sword = creature('sword', 'player1');
  const staff = creature('staff', 'player1');
  const room = createTestRoom();
  room.battlefield = [wolf, sword, staff];
  const host = anchor(cardAnchor('battlefield', wolf), rect(100, 55, 70, 50));
  board.anchors = [host,
    anchor(cardAnchor('battlefield', sword), rect(0, 125, 70, 50)),
    anchor(cardAnchor('battlefield', staff), rect(180, 125, 70, 50))];
  const { commit } = mount(room);
  const after = structuredClone(room);
  for (const equipment of after.battlefield.slice(1)) {
    equipment.state.attachedTo = wolf.uuid;
    equipment.state.attachedToRevision = wolf.state.zoneRevision ?? 0;
  }
  publish(after, 2);
  board.anchors = [host];
  commit();
  expect(layer.children.filter(element => hasClass(element, 'board-attachment-link'))).toHaveLength(2);
  const landing = layer.children.filter(element => element.dataset.emphasis === 'edge');
  expect(landing).toHaveLength(1);
  expect(landing[0].style.left).toBe('100px');
  expect(landing[0].motions[0].options.delay).toBeGreaterThan(0);
});

it('uses the departure recipe once in place of the ordinary move and destroy mark', () => {
  const base = createTestRoom();
  const victim = creature('scorched', 'player1');
  const before = { ...base, battlefield: [victim] };
  const origin = anchor(cardAnchor('battlefield', victim), rect(10, 10), true);
  const pile = anchor(seatAnchor('graveyard', 'player1'), rect(120, 210));
  board.anchors = [origin, pile];
  const { commit } = mount(before);
  const after = { ...before, battlefield: [], players: { ...before.players,
    player1: { ...before.players.player1, graveyard: [{ ...victim, state: { ...victim.state, zone: 'graveyard' as const } }] },
  } };
  const target = { kind: 'permanent', cardUuid: victim.uuid, zoneRevision: 0 } as const;
  const departure = { kind: 'departure', cause: 'scorch', destination: 'graveyard', target } as const;
  publish(after, 2, 'delta', [], [departure, { kind: 'destroy', target, color: 'red' }, departure]);
  board.anchors = [pile];
  commit();
  const visuals = layer.children.map(element => element.className);
  expect(visuals).toEqual(['board-flight board-char-card']);
  expect(pile.motions[0].options).toMatchObject({ delay: 495, duration: 155 });
  layer.children[0].motions[0].finish();
  expect(layer.children).toHaveLength(0);
});



it('plays anonymous backs for an opposing draw, caps the burst, and cleans up on resync', () => {
  const before = createTestRoom();
  const opponent = before.players.player2;
  const deck = anchor(seatAnchor('deck', opponent.id), rect(5, 10));
  board.anchors = [deck];
  const { commit } = mount(before);

  const after = structuredClone(before);
  after.players.player2.deckCount -= 4;
  after.players.player2.handCount += 4;
  publish(after, 2);
  board.anchors = [deck, anchor(seatAnchor('hand', opponent.id), rect(110, 30))];
  commit();
  expect(layer.children.filter(element => hasClass(element, 'board-flight')).sort((a, b) => Number(a.motions[0].options.delay) - Number(b.motions[0].options.delay))
    .map(element => [element.className, element.children.map(child => child.className), element.textContent, element.motions[0].options.delay]))
    .toEqual([0, 1, 2].map(index => ['board-flight board-flight-back', ['card-back'], '', index * timing.moveStaggerMs]));
  expect(layer.children.find(element => element.dataset.feedback === 'arrival')?.textContent).toBe('+4 cards');

  publish(after, 3, 'snapshot');
  commit();
  expect(layer.children).toEqual([]);
});

it('glides same-row slots and leaves swaps or moves between rows at their final positions', () => {
  const a = anchor('a');
  const b = anchor('b');
  a.className = b.className = 'permanent-slot';
  const positions = (first: ReturnType<typeof rect>, second: ReturnType<typeof rect>) => new Map([
    ['a', { element: dom(a), rect: first as DOMRect, card: null }],
    ['b', { element: dom(b), rect: second as DOMRect, card: null }],
  ]);
  const before = positions(rect(15, 10), rect(65, 10));
  expect(playReflow(before, positions(rect(5, 10), rect(55, 10)), new Set())).toHaveLength(2);
  expect(a.motions[0].frames).toEqual([{ translate: '10px 0px' }, { translate: '0px 0px' }]);
  expect(playReflow(before, positions(rect(65, 10), rect(15, 10)), new Set())).toEqual([]);
  expect(playReflow(before, positions(rect(15, 75), rect(65, 10)), new Set())).toEqual([]);
});

it('aligns simultaneous travel to one contact and gives the next damage operation its own beat', () => {
  const field = new Element();
  field.anchors = [anchor('source', rect(0, 0), true), anchor('first', rect(100, 0), true), anchor('second', rect(150, 0), true)];
  const anchors = measureAnchors(dom(field));
  const sequence = stageImpacts([
    { from: 'source', at: 'first', style: 'red', beat: 0 },
    { at: 'second', style: 'neutral', beat: 0 },
    { from: 'source', at: 'second', style: 'red', beat: 1 },
  ], anchors, anchors);
  const travel = fire.projectile!.durationMs;
  expect(sequence.map(({ delay, contact }) => [delay, contact])).toEqual([
    [0, travel], [travel, travel], [travel + timing.impactStaggerMs, travel * 2 + timing.impactStaggerMs],
  ]);
});

it('does not draw a disappearing token when its anchor has no card face', () => {
  const room = createTestRoom();
  const token = { ...creature('unpainted', 'player1'), isToken: true };
  board.anchors = [anchor(cardAnchor('battlefield', token))];
  const { commit } = mount({ ...room, battlefield: [token] });
  publish(room, 2);
  board.anchors = [];
  commit();
  expect(layer.children).toEqual([]);
});

it('caps a large damage update at twelve visible cues and skips clipped cards', () => {
  const cards = Array.from({ length: 14 }, (_, index) => creature('creature-' + index, 'player1'));
  const room = { ...createTestRoom(), battlefield: cards };
  board.anchors = cards.slice(1).map(card => anchor(cardAnchor('battlefield', card)));
  const { commit } = mount(room);
  publish({ ...room }, 2);
  commit();
  expect(layer.children).toHaveLength(0);

  const damaged = cards.map((card, index) => ({ ...card, state: { ...card.state, damageTaken: index + 1 } }));
  publish({ ...room, battlefield: damaged }, 3);
  commit();
  expect(layer.children.map(visual => visual.textContent).sort())
    .toEqual(Array.from({ length: 12 }, (_, index) => String(-2 - index)).sort());
});
