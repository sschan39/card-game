import { describe, expect, it } from 'vitest';
import { GameEngine } from '@engine/game-engine';
import { instantiateCard } from '@library/card-factory';
import { buildPlayerViews } from '@server/projection/view-builder';
import { decodeChoiceAnswer } from '@server/projection/choice-view';
import type { PlayerView } from '@card-game/protocol';
import type { CardZone } from '@shared/card.types';
import { act, castWithPayment, choose, passPriorityPair, resolveByPassing } from '../helpers/card-test-cases';
import { createEmptyTestRoom } from '../helpers/test-room-factory';

const viewers = ['player1', 'player2'] as const;
const views = (engine: GameEngine) => buildPlayerViews(engine.roomState, viewers);

function card(id: string, zone: CardZone, owner = 'player1') {
  const instance = instantiateCard(id);
  instance.state = { ...instance.state, zone, ownerId: owner, controllerId: owner };
  return instance;
}

function chooseProjectedCard(engine: GameEngine, actorView: PlayerView, definitionId: string) {
  const choice = actorView.pendingChoice;
  if (choice?.kind !== 'search') throw new Error('Expected a search choice');
  const option = choice.options.find(option => option.card?.definitionId === definitionId);
  if (!option) throw new Error(`Expected a choice for ${definitionId}`);
  act(engine, 'choose', decodeChoiceAnswer(engine.roomState, actorView.viewerId, {
    choiceId: choice.id, choices: [option.id],
  }), actorView.viewerId);
}

describe('card-zone journeys through the player view', () => {
  it('reveals only the captured faces to both seats and plays the chosen beast from the library', () => {
    const room = createEmptyTestRoom();
    const command = card('beast-emperor-command', 'hand');
    const deep = card('frozen-snowball', 'library');
    const land = card('land-red', 'library');
    const servant = card('empire-servant', 'library');
    const beast = card('wind-beast-bean', 'library');
    room.players.player1.hand = [command];
    room.players.player1.deck = [deep, land, servant, beast];
    const engine = new GameEngine(room);
    try {
      engine.initRoom();
      castWithPayment(engine, command, { green: 3 });
      passPriorityPair(engine);
      const [actor, opponent] = views(engine);
      expect(actor.observations?.active[0]).toMatchObject({ count: 3, ordered: true });
      expect(actor.observations?.active[0].cards?.map(face => face.definitionId)).toEqual(['wind-beast-bean', 'empire-servant', 'land-red']);
      expect(opponent.observations?.active[0]).toMatchObject({ count: 3, ordered: false });
      expect(opponent.observations?.active[0].cards?.map(face => face.definitionId).sort()).toEqual(['empire-servant', 'land-red', 'wind-beast-bean']);
      expect(JSON.stringify([actor, opponent])).not.toContain(deep.uuid);
      expect(engine.roomState.players.player1.deck).toHaveLength(4);
      choose(engine, ['yes']);
      const [deployment] = views(engine);
      expect(deployment.pendingChoice).toMatchObject({ kind: 'search', options: [{ card: { definitionId: 'wind-beast-bean' } }] });
      chooseProjectedCard(engine, deployment, 'wind-beast-bean');
      expect(views(engine)[0].pendingChoice).toMatchObject({ kind: 'ordering', min: 2, max: 2 });
      choose(engine, [land.uuid, servant.uuid]);
      const [after] = views(engine);
      expect(after.battlefield).toContainEqual(expect.objectContaining({ uuid: beast.uuid }));
      expect(after.players.player1.deckCount).toBe(3);
      expect(after.observations?.active).toEqual([]);
    } finally { engine.dispose(); }
  });

  it('shows a filtered library search only to the chooser and moves the selected card into hand', () => {
    const room = createEmptyTestRoom();
    const spell = card('wind-call', 'hand');
    const envoy = card('swift-spirit-envoy', 'library');
    room.players.player1.hand = [spell];
    room.players.player1.deck = [envoy, card('frozen-snowball', 'library'), card('land-red', 'library')];
    const engine = new GameEngine(room);
    try {
      engine.initRoom();
      castWithPayment(engine, spell, { green: 2 });
      passPriorityPair(engine);
      const [actor, opponent] = views(engine);
      expect(actor.pendingChoice).toMatchObject({ kind: 'search', options: [{ card: { definitionId: 'swift-spirit-envoy' } }] });
      expect(opponent.pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
      expect(JSON.stringify(opponent)).not.toContain('swift-spirit-envoy');
      chooseProjectedCard(engine, actor, 'swift-spirit-envoy');
      const [found] = views(engine);
      expect(found.players.player1.hand.map(face => face.uuid)).toEqual([envoy.uuid]);
      expect(found.players.player1.deckCount).toBe(2);
      castWithPayment(engine, envoy, { green: 2 });
      resolveByPassing(engine);
      const [after] = views(engine);
      expect(after.battlefield).toContainEqual(expect.objectContaining({ uuid: envoy.uuid }));
    } finally { engine.dispose(); }
  });

  it('shows both public graveyards and deploys only the selected land without changing the other pile', () => {
    const room = createEmptyTestRoom();
    const spire = card('demon-sea-spire', 'battlefield');
    const red = card('land-red', 'graveyard');
    const northland = card('aurora-northland', 'graveyard');
    const servant = card('empire-servant', 'graveyard');
    const frost = card('frost-messenger', 'graveyard', 'player2');
    room.battlefield = [spire];
    room.players.player1.graveyard = [red, northland, servant];
    room.players.player2.graveyard = [frost];
    const engine = new GameEngine(room);
    try {
      engine.initRoom();
      act(engine, 'activate_ability', { cardUuid: spire.uuid, abilityId: 'recover-land' });
      passPriorityPair(engine);
      const [actor, opponent] = views(engine);
      expect(actor.pendingChoice).toMatchObject({ kind: 'search', options: [
        { card: { definitionId: 'land-red' } }, { card: { definitionId: 'aurora-northland' } },
      ] });
      expect(opponent.pendingChoice).toEqual({ kind: 'waiting', playerId: 'player1' });
      chooseProjectedCard(engine, actor, 'aurora-northland');
      for (const view of views(engine)) {
        expect(view.battlefield).toContainEqual(expect.objectContaining({ uuid: northland.uuid }));
        expect(view.players.player1.graveyard.map(face => face.uuid)).toEqual([red.uuid, servant.uuid]);
        expect(view.players.player2.graveyard.map(face => face.uuid)).toEqual([frost.uuid]);
      }
    } finally { engine.dispose(); }
  });
});
