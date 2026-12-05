import { reducedMotionQuery } from '@card-game/ui';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { DamageImpactView, EffectVisualView, PlayerView } from '@card-game/protocol';
import { useGameStore } from '../../../store/gameStore';
import { deriveBoardCues, deriveImpactCues, type BoardCue } from './board-transitions';
import { impactAnchor, measureAnchors, type Anchor, type Anchors } from './board-anchors';
import { playImpact, type ImpactSound } from './impact-motion';
import { effectAnchor, playEffectVisual } from './effects/effect-motion';
import { playDeparture } from './effects/departure-motion';
import { playCue, playFlight, playTokenCue } from './card-motion';
import { departureRecipeFor, motionTiming as timing } from '../../../config/animations';

/** Measure the old board before React commits and play against the new DOM.
 * Several deltas in one render produce one visual diff. State updates never wait for motion.
 */
export function useBoardMotion(board: RefObject<HTMLDivElement | null>, layer: RefObject<HTMLDivElement | null>, room: PlayerView | null,
  impactSound?: (delay: number, sound?: ImpactSound) => void) {
  const seq = useGameStore(state => state.lastSeq);
  const pending = useRef<{ view: PlayerView; anchors: Anchors; cues: BoardCue[]; impacts: DamageImpactView[]; effectVisuals: EffectVisualView[] } | null>(null);
  const active = useRef(new Set<Animation>());
  const awaitingSnapshotRender = useRef(false);

  useLayoutEffect(() => {
    const reduced = reducedMotionQuery();
    const reset = () => {
      pending.current = null;
      for (const animation of active.current) animation.cancel();
      active.current.clear();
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
      if (pending.current) {
        pending.current.cues = deriveBoardCues(pending.current.view, next.room);
        pending.current.impacts = [...pending.current.impacts, ...next.lastImpacts ?? []].slice(0, 12);
        pending.current.effectVisuals = [...pending.current.effectVisuals, ...next.lastEffectVisuals ?? []].slice(0, 12);
        return;
      }
      if (reduced?.matches || !previous.room || typeof board.current?.animate !== 'function') return;
      const cues = deriveBoardCues(previous.room, next.room);
      const impacts = next.lastImpacts ?? [];
      const effectVisuals = next.lastEffectVisuals ?? [];
      if (cues.length || impacts.length || effectVisuals.length) {
        pending.current = { view: previous.room, anchors: measureAnchors(board.current), cues, impacts, effectVisuals };
      }
    });
    reduced?.addEventListener('change', reset);
    return () => {
      reset();
      unsubscribe();
      reduced?.removeEventListener('change', reset);
    };
  }, [board]);

  useLayoutEffect(() => {
    awaitingSnapshotRender.current = false;
    const frame = pending.current;
    pending.current = null;
    const stage = board.current;
    const effects = layer.current;
    if (!frame || !room || !stage || !effects) return;
    const after = measureAnchors(stage);
    const animations: Animation[] = [];
    const contact = new Map<string, number>();
    const departures = new Map<string, { delay: number; holdOrigin: boolean }>();
    let impactsPlayed = 0;
    let firstImpact: { at: number; sound?: ImpactSound } | undefined;
    for (const cue of deriveImpactCues(frame.impacts, frame.view, room)) {
      const delay = Math.min(impactsPlayed * timing.impactStaggerMs, timing.maxImpactStaggerMs);
      const beat = playImpact(cue, frame.anchors, after, effects, delay);
      if (!beat) continue;
      impactsPlayed++;
      if (!firstImpact || beat.contactAt < firstImpact.at) firstImpact = { at: beat.contactAt, sound: beat.sound };
      animations.push(...beat.animations);
      contact.set(cue.at, Math.max(beat.contactAt, contact.get(cue.at) ?? 0));
      if (cue.reciprocal && cue.from) contact.set(cue.from, Math.max(beat.contactAt, contact.get(cue.from) ?? 0));
      for (const anchor of [cue.from, cue.at]) {
        if (!anchor || !frame.anchors.has(anchor) || after.has(anchor)) continue;
        const previous = departures.get(anchor);
        departures.set(anchor, {
          delay: Math.max(beat.departureAt, previous?.delay ?? 0),
          holdOrigin: !beat.lunged && previous?.holdOrigin !== false,
        });
      }
    }
    if (firstImpact?.sound) impactSound?.(firstImpact.at, firstImpact.sound);
    else if (frame.impacts.length) impactSound?.(firstImpact?.at ?? 0);
    const damage = new Map<string, number>();
    for (const hit of frame.impacts) {
      // Life seals show the authoritative life change, which can differ from damage dealt.
      if (!hit.amount || hit.target.kind !== 'permanent') continue;
      const anchor = impactAnchor(hit.target);
      damage.set(anchor, (damage.get(anchor) ?? 0) + hit.amount);
    }
    for (const [at, amount] of damage) {
      const animation = playCue({ kind: 'number', at, amount: -amount }, frame.anchors, after, effects, contact.get(at));
      if (animation) animations.push(animation);
    }
    const customDepartures = new Set<string>();
    for (const visual of frame.effectVisuals) {
      if (visual.kind !== 'departure') continue;
      const at = effectAnchor(visual);
      const origin = frame.anchors.get(at);
      const chosen = departureRecipeFor(visual);
      if (!origin || !chosen || after.has(at) || customDepartures.has(at)) continue;
      const move = frame.cues.find(cue => cue.kind === 'move' && cue.from === at && cue.card.state.zone === visual.destination);
      const tokenCeased = frame.cues.some(cue => cue.kind === 'token-cease' && cue.at === at);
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
    const enhancedPulses = new Set<string>();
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
    let played = 0;
    for (const cue of frame.cues) {
      if (played >= 12) break;
      if (cue.kind === 'number' && damage.has(cue.at)) continue;
      if (cue.kind === 'pulse' && enhancedPulses.has(cue.at)) continue;
      if (cue.kind === 'draw-hidden') {
        const origin = frame.anchors.get(cue.from);
        const destination = after.get(cue.to);
        if (origin && destination) {
          const count = Math.min(cue.count, 3, 12 - played);
          for (let i = 0; i < count; i++) {
            const visual = document.createElement('div');
            visual.className = 'board-flight board-flight-back';
            animations.push(playFlight(visual, origin, destination, effects, i * timing.hiddenDrawStaggerMs));
            played++;
          }
        }
        continue;
      }
      const anchor = cue.kind === 'move' ? cue.from : cue.at;
      if ((cue.kind === 'move' || cue.kind === 'token-cease') && customDepartures.has(anchor)) continue;
      const departure = departures.get(anchor);
      const delay = cue.kind === 'number' ? contact.get(anchor) ?? 0 : departure?.delay ?? 0;
      let animation: Animation | undefined;
      if (cue.kind === 'token-appear' || cue.kind === 'token-cease') {
        const slot = (cue.kind === 'token-appear' ? after : frame.anchors).get(anchor);
        if (!slot || animatedTokens[cue.kind].has(slot)) continue;
        animatedTokens[cue.kind].add(slot);
        animation = playTokenCue(cue.kind, slot, after, effects, delay, departure?.holdOrigin);
      } else {
        animation = playCue(cue, frame.anchors, after, effects, delay, departure?.holdOrigin);
      }
      if (animation) {
        animations.push(animation);
        played++;
      }
    }
    for (const animation of animations) {
      active.current.add(animation);
      const forget = () => active.current.delete(animation);
      animation.finished.then(forget, forget);
    }
  }, [room, seq, board, layer, impactSound]);
}
