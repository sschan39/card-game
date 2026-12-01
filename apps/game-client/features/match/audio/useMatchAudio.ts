import { reducedMotionQuery } from '@card-game/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../../store/gameStore';

const preference = 'card-game.match-sound';
type Cue = 'card' | 'trigger' | 'impact';
const tones = {
  card: { start: 380, end: 510, duration: .12, volume: .038 },
  trigger: { start: 530, end: 790, duration: .19, volume: .034 },
  impact: { start: 160, end: 57, duration: .18, volume: .07 },
};

function play(context: AudioContext, cue: Cue) {
  const { start, end, duration, volume } = tones[cue];
  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = cue === 'impact' ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(start, now);
  oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
  gain.gain.setValueAtTime(.001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + .02);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}

export function useMatchAudio() {
  const [enabled, setEnabled] = useState(() => {
    try { return typeof window !== 'undefined' && localStorage.getItem(preference) === 'on'; }
    catch { return false; }
  });
  const context = useRef<AudioContext | null>(null);
  const pending = useRef(new Set<number>());
  const impactAt = useCallback((delay: number) => {
    if (!enabled || context.current?.state !== 'running') return;
    if (delay <= 0) {
      play(context.current, 'impact');
      return;
    }
    const timer = window.setTimeout(() => {
      pending.current.delete(timer);
      if (context.current?.state === 'running') play(context.current, 'impact');
    }, delay);
    pending.current.add(timer);
  }, [enabled]);
  const unlock = useCallback(() => {
    if (!window.AudioContext) return;
    try {
      context.current ??= new AudioContext();
      if (context.current.state !== 'running') void context.current.resume().catch(() => undefined);
    } catch { /* Audio is optional, including when the output device is unavailable. */ }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const reduced = reducedMotionQuery();
    const clear = () => {
      for (const timer of pending.current) window.clearTimeout(timer);
      pending.current.clear();
    };
    const unsubscribe = useGameStore.subscribe((next, previous) => {
      if (next.roomSync !== 'live' || next.viewUpdate === 'snapshot') { clear(); return; }
      const audio = context.current;
      if (audio?.state !== 'running' || next.lastSeq === previous.lastSeq || !next.room ||
          next.room.roomId !== previous.room?.roomId) return;
      if (next.lastImpacts?.length) {
        if (reduced?.matches) impactAt(0);
        return;
      }
      const added = next.room.stack.find(item => !previous.room!.stack.some(old => old.uuid === item.uuid));
      const cardMoved = next.room.battlefield.some(card =>
        !previous.room!.battlefield.some(old => old.uuid === card.uuid && old.state.zoneRevision === card.state.zoneRevision));
      const ownHand = next.room.players[next.room.viewerId]?.handCount;
      const drew = ownHand !== undefined && ownHand > (previous.room.players[next.room.viewerId]?.handCount ?? ownHand);
      if (added?.type === 'triggered') play(audio, 'trigger');
      else if (added || cardMoved || drew) play(audio, 'card');
    });
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      unsubscribe();
      clear();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [enabled, impactAt, unlock]);

  useEffect(() => () => {
    if (context.current) void context.current.close().catch(() => undefined);
    context.current = null;
  }, []);

  return { enabled, impactAt, toggle: () => {
    if (!enabled) unlock();
    setEnabled(!enabled);
    try { localStorage.setItem(preference, enabled ? 'off' : 'on'); } catch { /* Storage may be unavailable. */ }
  } };
}
