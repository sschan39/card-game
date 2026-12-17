import { reducedMotionQuery } from '@card-game/ui';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { BoardFeedbackView, CardMoveView, DamageImpactView, EffectVisualView, PlayerView } from '@card-game/protocol';
import { useGameStore } from '../../../store/gameStore';
import { deriveBoardCues, deriveImpactCues, type BoardCue } from './board-transitions';
import { impactAnchor, measureAnchors, motionAnchor, seatAnchor, STACK_LANE, type Anchor, type Anchors } from './board-anchors';
import { playImpact, type ImpactSound } from './impact-motion';
import { effectAnchor, playEffectVisual } from './effects/effect-motion';
import { playDeparture } from './effects/departure-motion';
import { playConnection, playCue, playTokenCue } from './card-motion';
import { playReflow } from './layout-motion';
import { feedbackAnchor, playFeedback } from './feedback-motion';
import { departureRecipeFor, motionTiming as timing } from '../../../config/animations';
import { routeDepartures, destinationOf } from './departure-cues';
import { appendImpacts, groupArrivals, mergeFeedback, stageImpacts } from './motion-batches';
import { phaseFeedback, playOpeningDeal, playRedraw, redrawCue } from './match-rhythm';

function reducedCue(cue: BoardCue) {
  return cue.kind === 'number' || cue.kind === 'connection' || (cue.kind === 'pulse' && cue.tone !== undefined);
}

export type BoardPlayback = 'standard' | 'fast' | 'reduced';

/** Measure the old board before React commits and play against the new DOM.
 * Several deltas in one render produce one visual diff. State updates never wait for motion.
 */
export function useBoardMotion(board: RefObject<HTMLDivElement | null>, layer: RefObject<HTMLDivElement | null>, room: PlayerView | null,
  impactSound?: (delay: number, sound?: ImpactSound) => void, playback: BoardPlayback = 'standard') {
  const rate = playback === 'fast' ? 2 : 1;
  const seq = useGameStore(state => state.lastSeq);
  const opening = useGameStore(state => state.openingResult);
  const pending = useRef<{
    view: PlayerView; anchors: Anchors; cues: BoardCue[]; impacts: DamageImpactView[];
    effectVisuals: EffectVisualView[]; moves: CardMoveView[]; feedback: BoardFeedbackView[]; reduced: boolean;
  } | null>(null);
  const active = useRef(new Set<Animation>());
  const reflows = useRef<Animation[]>([]);
  const awaitingSnapshotRender = useRef(false);
  const dealt = useRef<typeof opening>(undefined);

  useLayoutEffect(() => {
    const reduced = reducedMotionQuery();
    const reset = () => {
      pending.current = null;
      for (const animation of active.current) animation.cancel();
      active.current.clear();
      reflows.current = [];
    };
    const unsubscribe = useGameStore.subscribe((next, previous) => {
      if (next.roomSync !== 'live' || !next.room) { reset(); return; }
      if (next.viewUpdate === 'snapshot') {
        if (next.room === previous.room && next.lastSeq === previous.lastSeq && previous.viewUpdate === 'snapshot') return;
        awaitingSnapshotRender.current = true;
        reset();
        return;
      }
      if (awaitingSnapshotRender.current || next.lastSeq === previous.lastSeq) return;
      const feedback = [...next.lastFeedback ?? [], ...phaseFeedback(previous.room, next.room)];
      const still = playback === 'reduced' || !!reduced?.matches;
      if (pending.current) {
        pending.current.feedback.push(...feedback);
        if (!still) {
          pending.current.moves = [...pending.current.moves, ...next.lastCardMoves ?? []];
          pending.current.cues = deriveBoardCues(pending.current.view, next.room, pending.current.moves);
          pending.current.effectVisuals = [...pending.current.effectVisuals, ...next.lastEffectVisuals ?? []].slice(0, 12);
        } else pending.current.cues = deriveBoardCues(pending.current.view, next.room).filter(reducedCue);
        pending.current.impacts = appendImpacts(pending.current.impacts, next.lastImpacts ?? []);
        return;
      }
      if (!previous.room || typeof board.current?.animate !== 'function') return;
      const moves = still ? [] : next.lastCardMoves ?? [];
      const changes = deriveBoardCues(previous.room, next.room, moves);
      const cues = still ? changes.filter(reducedCue) : changes;
      const impacts = next.lastImpacts ?? [];
      const effectVisuals = still ? [] : next.lastEffectVisuals ?? [];
      if (cues.length || impacts.length || effectVisuals.length || feedback.length) {
        pending.current = { view: previous.room, anchors: measureAnchors(board.current), cues, impacts,
          effectVisuals, moves, feedback: [...feedback], reduced: still };
      }
    });
    reduced?.addEventListener('change', reset);
    return () => {
      reset();
      unsubscribe();
      reduced?.removeEventListener('change', reset);
    };
  }, [board, playback]);

  useLayoutEffect(() => {
    awaitingSnapshotRender.current = false;
    const frame = pending.current;
    pending.current = null;
    const stage = board.current;
    const effects = layer.current;
    if (!room || !stage || !effects) return;
    const remember = (animations: Animation[]) => {
      for (const animation of animations) {
        if (rate !== 1) animation.playbackRate = rate;
        active.current.add(animation);
        const forget = () => active.current.delete(animation);
        animation.finished.then(forget, forget);
      }
    };
    if (opening && opening !== dealt.current) {
      dealt.current = opening;
      if (playback !== 'reduced' && !reducedMotionQuery()?.matches && typeof stage.animate === 'function') {
        remember(playOpeningDeal(room, measureAnchors(stage), effects));
      }
    }
    if (!frame) return;
    for (const animation of reflows.current) if (active.current.delete(animation)) animation.cancel();
    const after = measureAnchors(stage);
    const redraws = new Set(frame.feedback.flatMap(cue => cue.kind === 'mulligan' && cue.target.kind === 'zone' ? [cue.target.playerId] : []));
    const { cues, summaries } = groupArrivals(frame.cues.filter(cue =>
      ![...redraws].some(playerId => redrawCue(cue, playerId, room))), room, after);
    const animations: Animation[] = [];
    if (!frame.reduced) for (const playerId of redraws) {
      animations.push(...playRedraw(frame.view, room, playerId, frame.anchors, after, effects));
    }
    const contact = new Map<string, number>();
    const departures = new Map<string, { delay: number; holdOrigin: boolean }>();
    const impactPlan = frame.reduced ? [] : stageImpacts(deriveImpactCues(frame.impacts, frame.view, room), frame.anchors, after);
    const detailedTargets = new Set<string>();
    const maxDetails = 6;
    const hitCount = frame.reduced ? new Set(frame.impacts.map(hit => impactAnchor(hit.target))).size : impactPlan.length;
    const groupedHits = hitCount > maxDetails || impactPlan.some(beat => !beat.detailed);
    let firstImpact: { at: number; sound?: ImpactSound } | undefined;
    for (const [index, { cue, delay, contact: contactAt, lunges, detailed }] of impactPlan.entries()) {
      const beat = detailed && index < maxDetails ? playImpact(cue, frame.anchors, after, effects, delay, undefined, lunges) : undefined;
      if (beat) {
        detailedTargets.add(cue.at);
        if (cue.reciprocal && cue.from) detailedTargets.add(cue.from);
        if (!firstImpact || contactAt < firstImpact.at) firstImpact = { at: contactAt, sound: beat.sound };
        animations.push(...beat.animations);
      }
      contact.set(cue.at, Math.max(contactAt, contact.get(cue.at) ?? 0));
      if (cue.reciprocal && cue.from) contact.set(cue.from, Math.max(contactAt, contact.get(cue.from) ?? 0));
      for (const anchor of [cue.from, cue.at]) {
        if (!anchor || !frame.anchors.has(anchor) || after.has(anchor)) continue;
        const previous = departures.get(anchor);
        departures.set(anchor, {
          delay: Math.max(beat?.departureAt ?? contactAt + timing.departureAfterContactMs, previous?.delay ?? 0),
          holdOrigin: !beat?.lunged && previous?.holdOrigin !== false,
        });
      }
    }
    if (firstImpact?.sound) impactSound?.(firstImpact.at / rate, firstImpact.sound);
    else if (frame.impacts.length && !frame.reduced) impactSound?.((firstImpact?.at ?? 0) / rate);
    const manaPaid = new Set<string>();
    const feedbackShown = new Set<string>();
    const enhancedPulses = new Set<string>();
    const quietResolution = !frame.impacts.length && !frame.feedback.some(cue =>
      cue.kind === 'countered' || cue.kind === 'lost-target' || cue.kind === 'prevented');
    const feedback = mergeFeedback(frame.feedback);
    if (groupedHits) feedback.push({ kind: 'hits', target: { kind: 'center' }, amount: hitCount });
    for (const cue of feedback) {
      if (feedbackShown.size >= 6) break;
      const at = feedbackAnchor(cue.target);
      let anchor = motionAnchor(at, frame.anchors, after);
      if (cue.kind === 'paid') {
        const mana = seatAnchor('mana', cue.target.playerId);
        anchor = frame.anchors.get(mana) ?? after.get(mana) ?? anchor;
        manaPaid.add(cue.target.playerId);
      }
      if (cue.kind === 'resolved' && !quietResolution) continue;
      const exact = !!anchor;
      if (cue.target.kind === 'stack') anchor ??= frame.anchors.get(STACK_LANE) ?? after.get(STACK_LANE);
      if (cue.target.kind === 'zone' && cue.target.zone === 'hand') anchor ??= after.get(seatAnchor('life', cue.target.playerId));
      const key = cue.kind + ':' + at;
      if (!anchor || feedbackShown.has(key)) continue;
      feedbackShown.add(key);
      if (cue.kind === 'prevented') enhancedPulses.add(at);
      if (cue.target.kind === 'stack') enhancedPulses.add(STACK_LANE);
      animations.push(...playFeedback(cue, anchor, effects,
        cue.kind === 'hits' ? firstImpact?.at : contact.get(at), frame.reduced, exact));
      if ((cue.kind === 'countered' || cue.kind === 'lost-target') && !after.has(at)) {
        const departure = departures.get(at);
        departures.set(at, { delay: Math.max(departure?.delay ?? 0, timing.stackOutcomeHoldMs), holdOrigin: true });
      }
    }
    const damage = new Map<string, number>();
    for (const hit of frame.impacts) {
      // Life seals show the authoritative life change, which can differ from damage dealt.
      if (!hit.amount || hit.target.kind !== 'permanent') continue;
      const anchor = impactAnchor(hit.target);
      damage.set(anchor, (damage.get(anchor) ?? 0) + hit.amount);
    }
    for (const [at, amount] of damage) {
      if (groupedHits && !detailedTargets.has(at)) continue;
      const animation = playCue({ kind: 'number', at, amount: -amount }, frame.anchors, after, effects, contact.get(at), false, frame.reduced);
      if (animation) animations.push(animation);
    }
    const customDepartures = new Set<string>();
    for (const visual of [...frame.effectVisuals, ...routeDepartures(frame.view, cues)]) {
      if (visual.kind !== 'departure') continue;
      const at = effectAnchor(visual);
      const origin = frame.anchors.get(at);
      const chosen = departureRecipeFor(visual);
      if (!origin || !chosen || after.has(at) || customDepartures.has(at)) continue;
      const move = cues.find(cue => cue.kind === 'move' && cue.from === at && destinationOf(cue) === visual.destination);
      const tokenCeased = cues.some(cue => cue.kind === 'token-cease' && cue.at === at);
      if (!move && !tokenCeased) continue;
      if (tokenCeased && origin.tokenMembers?.some(member => after.has(member))) continue;
      const departure = departures.get(at);
      const played = playDeparture(chosen.recipe, origin, move?.kind === 'move' ? after.get(move.to) : undefined,
        effects, departure?.delay ?? contact.get(at), departure?.holdOrigin);
      if (played.length) {
        customDepartures.add(at);
        animations.push(...played);
      }
    }
    const effectMarks = new Map<Anchor, Set<string>>();
    for (const visual of frame.effectVisuals) {
      const at = effectAnchor(visual);
      if (visual.kind === 'departure' || customDepartures.has(at)) continue;
      const anchor = after.get(at) ?? frame.anchors.get(at);
      if (!anchor) continue;
      if (visual.kind === 'counter' || visual.kind === 'grow') enhancedPulses.add(at);
      if (visual.kind === 'destroy' && !after.has(at) && !departures.has(at)) {
        departures.set(at, { delay: timing.destroyDepartureMs, holdOrigin: true });
      }

      const key = `${visual.kind}:${visual.color}`;
      const rendered = effectMarks.get(anchor) ?? new Set<string>();
      if (rendered.has(key)) continue;
      rendered.add(key);
      effectMarks.set(anchor, rendered);
      animations.push(playEffectVisual(visual, anchor, effects));
    }
    const animatedTokens = { 'token-appear': new Set<Anchor>(), 'token-cease': new Set<Anchor>() };
    const tappedSlots = new Set<Anchor>();
    const connectionEndpoints = new Set<string>();
    const flights = new Set(frame.cues.flatMap(cue => cue.kind === 'move' ? [cue.to] : []));
    reflows.current = frame.reduced ? [] : playReflow(frame.anchors, after, flights);
    animations.push(...reflows.current);
    let played = 0;
    let movesPlayed = 0;
    for (const cue of cues) {
      if (played >= 12) break;
      if (cue.kind === 'number' && damage.has(cue.at)) continue;
      if (cue.kind === 'pulse' && enhancedPulses.has(cue.at)) continue;
      if (cue.kind === 'move') {
        if (customDepartures.has(cue.from)) continue;
        const departure = departures.get(cue.from);
        const copies = Math.min(cue.count ?? 1, 3, 12 - played);
        for (let i = 0; i < copies; i++) {
          const lead = cue.to.startsWith('stack:') && cue.card && manaPaid.has(cue.card.state.controllerId) ? timing.paymentLeadMs : 0;
          const delay = Math.max(departure?.delay ?? 0, lead + Math.min(movesPlayed, 3) * timing.moveStaggerMs);
          const animation = playCue(cue, frame.anchors, after, effects, delay, departure?.holdOrigin ?? (lead > 0), false, rate);
          if (!animation) break;
          animations.push(animation);
          movesPlayed++;
          played++;
        }
        continue;
      }
      const anchor = cue.at;
      if (cue.kind === 'connection') {
        const pieces = playConnection(cue, frame.anchors, after, effects, frame.reduced, !connectionEndpoints.has(anchor));
        animations.push(...pieces);
        if (pieces.length) {
          connectionEndpoints.add(anchor);
          played++;
        }
        continue;
      }
      if (cue.kind === 'token-cease' && customDepartures.has(anchor)) continue;
      if (cue.kind === 'tap') {
        const slot = after.get(anchor);
        if (!slot || tappedSlots.has(slot)) continue;
        tappedSlots.add(slot);
      }
      const departure = departures.get(anchor);
      const delay = cue.kind === 'number' ? contact.get(anchor) ?? 0 : departure?.delay ?? 0;
      let animation: Animation | undefined;
      if (cue.kind === 'token-appear' || cue.kind === 'token-cease') {
        const slot = (cue.kind === 'token-appear' ? after : frame.anchors).get(anchor);
        if (!slot || animatedTokens[cue.kind].has(slot)) continue;
        animatedTokens[cue.kind].add(slot);
        animation = playTokenCue(cue.kind, slot, after, effects, delay, departure?.holdOrigin);
      } else {
        animation = playCue(cue, frame.anchors, after, effects, delay, departure?.holdOrigin, frame.reduced);
      }
      if (animation) {
        animations.push(animation);
        played++;
      }
    }
    const landing = Math.max(0, ...[...departures.values()].map(departure => departure.delay));
    for (const { anchor, cue } of summaries.slice(0, 5)) {
      const target = after.get(anchor);
      if (target) animations.push(...playFeedback(cue, target, effects, cue.target.kind === 'zone' ? landing + timing.cardFlightMs * .65 : 80));
    }
    remember(animations);
  }, [room, seq, board, layer, opening, impactSound, playback, rate]);
}
