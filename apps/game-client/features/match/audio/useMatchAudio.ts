import { reducedMotionQuery } from '@card-game/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../../store/gameStore';
import { matchSounds } from '../../../config/animations';
import type { ImpactSound } from '../motion/impact-motion';

const preference = 'card-game.match-sound';
type Cue = keyof typeof matchSounds;

function play(context: AudioContext, cue: Cue) {
  const { startHz, endHz, durationMs, volume } = matchSounds[cue];
  if (volume === 0) return;
  const duration = durationMs / 1000;
  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = cue === 'impact' ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(startHz, now);
  oscillator.frequency.exponentialRampToValueAtTime(endHz, now + duration);
  gain.gain.setValueAtTime(.001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + .02);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}

const noiseByContext = new WeakMap<AudioContext, AudioBuffer>();

function playInferno(context: AudioContext) {
  const level = matchSounds.impact.volume;
  if (!level) return;
  const start = context.currentTime;
  const duration = 0.52;
  let buffer = noiseByContext.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noiseByContext.set(context, buffer);
  }

  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(5800, start);
  filter.frequency.exponentialRampToValueAtTime(290, start + 0.36);
  const crunch = context.createGain();
  crunch.gain.setValueAtTime(0.001, start);
  crunch.gain.exponentialRampToValueAtTime(level * 1.05, start + 0.012);
  crunch.gain.exponentialRampToValueAtTime(0.001, start + duration);
  noise.connect(filter).connect(crunch).connect(context.destination);
  noise.start(start);
  noise.onended = () => { noise.disconnect(); filter.disconnect(); crunch.disconnect(); };

  const bass = context.createOscillator();
  bass.type = 'triangle';
  bass.frequency.setValueAtTime(132, start);
  bass.frequency.exponentialRampToValueAtTime(44, start + 0.24);
  const rumble = context.createGain();
  rumble.gain.setValueAtTime(0.001, start);
  rumble.gain.exponentialRampToValueAtTime(level, start + 0.018);
  rumble.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
  bass.connect(rumble).connect(context.destination);
  bass.start(start);
  bass.stop(start + 0.34);
  bass.onended = () => { bass.disconnect(); rumble.disconnect(); };
}

export function useMatchAudio(reducedPlayback = false) {
  const [enabled, setEnabled] = useState(() => {
    try { return typeof window !== 'undefined' && localStorage.getItem(preference) === 'on'; }
    catch { return false; }
  });
  const context = useRef<AudioContext | null>(null);
  const pending = useRef(new Set<number>());
  const impactAt = useCallback((delay: number, sound: ImpactSound = 'impact') => {
    if (!enabled || context.current?.state !== 'running') return;
    const playHit = (audio: AudioContext) => sound === 'inferno' ? playInferno(audio) : play(audio, sound);
    if (delay <= 0) {
      playHit(context.current);
      return;
    }
    const timer = window.setTimeout(() => {
      pending.current.delete(timer);
      if (context.current?.state === 'running') playHit(context.current);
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
        if (reducedPlayback || reduced?.matches) impactAt(0);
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
  }, [enabled, impactAt, reducedPlayback, unlock]);

  useEffect(() => () => {
    if (context.current) void context.current.close().catch(() => undefined);
    context.current = null;
  }, []);

  const playResult = useCallback((cue: 'victory' | 'defeat' | 'draw') => {
    if (enabled && context.current?.state === 'running') play(context.current, cue);
  }, [enabled]);

  return { enabled, impactAt, playResult, toggle: () => {
    if (!enabled) unlock();
    setEnabled(!enabled);
    try { localStorage.setItem(preference, enabled ? 'off' : 'on'); } catch { /* Storage may be unavailable. */ }
  } };
}
