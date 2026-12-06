import { flushSync } from 'react-dom';
import { reducedMotionQuery } from '@card-game/ui';
import { resolveImpactRecipe, type CastSequenceRecipe } from '../config/animations';
import { animateOverlay } from '../features/match/motion/animate-overlay';
import { center, measureAnchors, type Anchor } from '../features/match/motion/board-anchors';
import { playCue, playFlight } from '../features/match/motion/card-motion';
import { playImpact } from '../features/match/motion/impact-motion';
import { castPreview, compileCastSequence, sceneAt, type CastScene } from './cast-sequence';
import { showPreviewRoom } from './preview-match';

function fly(origin: Anchor | undefined, destination: Anchor | undefined, layer: HTMLElement, delay: number,
  duration: number, toGraveyard = false) {
  const face = toGraveyard ? origin?.card : destination?.card;
  if (!origin || !destination || !face) return;
  const visual = document.createElement('div');
  visual.className = toGraveyard ? 'board-flight board-flight-to-graveyard' : 'board-flight';
  visual.style.width = `${(toGraveyard ? origin : destination).rect.width}px`;
  visual.append(face.cloneNode(true));
  return playFlight(visual, origin, destination, layer, delay, { duration, toGraveyard });
}

function highlight(anchor: Anchor | undefined, layer: HTMLElement, delay: number, duration: number) {
  if (!anchor) return;
  const { top, left, width, height } = anchor.rect;
  const visual = document.createElement('div');
  visual.className = 'lab-sequence-highlight';
  Object.assign(visual.style, { top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px` });
  return animateOverlay(layer, visual, [
    { opacity: 0, transform: 'scale(.9)' },
    { opacity: .9, transform: 'scale(1)', offset: .22 },
    { opacity: 0, transform: 'scale(1.08)' },
  ], { duration, delay, easing: 'ease-out' });
}

function manaTrail(origin: Anchor | undefined, destination: Anchor | undefined, layer: HTMLElement,
  palette: CastSequenceRecipe['palette'], duration: number) {
  if (!origin || !destination) return;
  const from = center(origin.rect), to = center(destination.rect);
  const pose = (x: number, y: number, scale: number) => `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
  const visual = document.createElement('span');
  visual.className = 'lab-sequence-mana';
  visual.textContent = 'R';
  visual.dataset.color = palette;
  return animateOverlay(layer, visual, [
    { transform: pose(from.x, from.y, .65), opacity: 0 },
    { transform: pose(from.x, from.y - 9, 1), opacity: 1, offset: .23 },
    { transform: pose(to.x, to.y, .58), opacity: 0 },
  ], { duration, easing: 'ease-out' });
}

/** Snapshot layout once per pose and seek the same match motion primitives against a single clock. */
export function prepareCastPlayback(host: HTMLElement, preview: ReturnType<typeof castPreview>,
  recipe: CastSequenceRecipe, outcome: 'resolved' | 'countered') {
  const element = host.querySelector<HTMLElement>('.board-stage');
  const layer = element?.querySelector<HTMLElement>('.board-effects');
  if (!element || !layer) return;
  const sequence = compileCastSequence(recipe, outcome);
  const { anchors } = preview;
  const animations: Animation[] = [];
  let displayed: CastScene = 'ready';

  function present(scene: CastScene) {
    flushSync(() => showPreviewRoom(preview.view(scene)));
    displayed = scene;
  }
  function measure(scene: CastScene) {
    present(scene);
    return measureAnchors(element!);
  }
  const add = (animation?: Animation) => { if (animation) animations.push(animation); };

  if (!reducedMotionQuery()?.matches) {
    const ready = measure('ready');
    const targeted = measure('target');
    const branch = outcome === 'countered' ? measure('counter') : targeted;
    const result = measure('result');

    add(manaTrail(ready.get(anchors.land), ready.get(anchors.mana), layer, recipe.palette, recipe.paymentMs));
    add(fly(ready.get(anchors.spellHand), targeted.get(anchors.spellStack), layer, sequence.castAt, recipe.castMs));
    add(highlight(targeted.get(anchors.target), layer, sequence.targetAt, Math.min(recipe.targetMs, 350)));

    if (outcome === 'resolved') {
      const hit = playImpact({ from: anchors.spellStack, at: anchors.target, style: sequence.resolvedImpact.palette },
        targeted, targeted, layer, targeted.has(anchors.spellStack) ? sequence.branchAt : sequence.contactAt, sequence.resolvedImpact);
      animations.push(...hit?.animations ?? []);
      add(playCue({ kind: 'number', at: anchors.target, amount: -3 }, targeted, targeted, layer, sequence.contactAt));
    } else {
      add(fly(ready.get(anchors.replyHand), branch.get(anchors.replyStack), layer, sequence.branchAt,
        sequence.counterAt - sequence.branchAt));
      const counter = playImpact({ from: anchors.replyStack, at: anchors.spellStack, style: 'yellow' },
        branch, branch, layer, branch.has(anchors.replyStack) ? sequence.counterAt : sequence.contactAt, resolveImpactRecipe({
          description: 'A brief seal between the response and the interrupted spell.',
          projectile: 'bolt', burst: 'frost', timing: { projectileMs: sequence.contactAt - sequence.counterAt, burstMs: 230 },
        }, 'yellow'));
      animations.push(...counter?.animations ?? []);
      add(fly(branch.get(anchors.replyStack), result.get(anchors.replyGraveyard), layer, sequence.departAt,
        recipe.departureMs, true));
    }
    add(fly(branch.get(anchors.spellStack), result.get(anchors.spellGraveyard), layer, sequence.departAt,
      recipe.departureMs, true));
  }
  present('ready');
  for (const animation of animations) {
    animation.pause();
    void animation.finished.catch(() => {});
  }

  return {
    sequence,
    seek(time: number) {
      const { scene } = sceneAt(sequence, time);
      if (scene !== displayed) present(scene);
      for (const animation of animations) animation.currentTime = time;
    },
    dispose() { for (const animation of animations) animation.cancel(); },
  };
}
