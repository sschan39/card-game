import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { animationLibrary, PlayableSequenceExportSchema } from '../config/animations';
import { prepareCastPlayback } from './cast-playback';
import { castPreview, castTestRoomFixture, compileCastSequence, sceneAt, type CastOutcome, type CastSeat } from './cast-sequence';
import CastSequenceEditor from './CastSequenceEditor';
import PreviewBoard from './PreviewBoard';
import { showPreviewRoom, type Density, type PreviewTarget } from './preview-match';

const starterId = 'cast-and-resolve';
const starterRecipe = animationLibrary.sequenceRecipes[starterId];
const draftKey = 'card-game.lab.cast-sequence.v1';
function readDraft() {
  try {
    const parsed = PlayableSequenceExportSchema.safeParse(JSON.parse(sessionStorage.getItem(draftKey) ?? 'null'));
    if (parsed.success) return { id: parsed.data.id, recipe: parsed.data.recipe };
  } catch { /* Use the starter when browser storage is unavailable. */ }
  return { id: starterId, recipe: starterRecipe };
}

export default function CastSequenceLab({ cuePicker }: { cuePicker: ReactNode }) {
  const [draft, setDraft] = useState(readDraft);
  const { recipe, id } = draft;
  const [density, setDensity] = useState<Density>('crowded');
  const [seat, setSeat] = useState<CastSeat>('caster');
  const [target, setTarget] = useState<PreviewTarget>('player');
  const [outcome, setOutcome] = useState<CastOutcome>('resolved');
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [status, setStatus] = useState('');
  const match = useRef<HTMLDivElement>(null);
  const playback = useRef<ReturnType<typeof prepareCastPlayback>>(undefined);
  const clock = useRef({ frame: 0, time: 0 });
  const preview = useMemo(() => castPreview(density, target, seat, outcome), [density, target, seat, outcome]);
  const testRoomJson = useMemo(() => JSON.stringify(castTestRoomFixture(density, outcome), null, 2), [density, outcome]);
  const packet = useMemo(() => PlayableSequenceExportSchema.safeParse({
    schemaVersion: 1, kind: 'sequence-recipe', id, recipe,
  }), [id, recipe]);
  const sequence = useMemo(() => packet.success ? compileCastSequence(packet.data.recipe, outcome) : undefined, [packet, outcome]);

  const dispose = useCallback(() => {
    cancelAnimationFrame(clock.current.frame);
    clock.current.frame = 0;
    clock.current.time = 0;
    playback.current?.dispose();
    playback.current = undefined;
  }, []);

  const reset = useCallback(() => {
    dispose();
    setPlaying(false);
    setTime(undefined);
    setStatus('');
    showPreviewRoom(preview.view('ready'));
  }, [dispose, preview]);

  useLayoutEffect(() => {
    reset();
    return dispose;
  }, [dispose, reset, editing, recipe]);

  useEffect(() => {
    let width = window.innerWidth, height = window.innerHeight;
    let resizeFrame = 0;
    const reframe = () => {
      if (!playback.current || !sequence) return;
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        if (!playback.current || !match.current) return;
        const elapsed = clock.current.time;
        dispose();
        setPlaying(false);
        const instance = prepareCastPlayback(match.current, preview, recipe, outcome);
        if (!instance) { reset(); return; }
        playback.current = instance;
        clock.current.time = elapsed;
        instance.seek(elapsed);
      });
    };
    const resize = () => {
      if (width === window.innerWidth && height === window.innerHeight) return;
      width = window.innerWidth;
      height = window.innerHeight;
      reframe();
    };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('resize', resize);
    reduced.addEventListener('change', reframe);
    return () => {
      cancelAnimationFrame(resizeFrame);
      window.removeEventListener('resize', resize);
      reduced.removeEventListener('change', reframe);
    };
  }, [dispose, outcome, preview, recipe, reset, sequence]);

  useEffect(() => {
    if (!packet.success || !sequence) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify(packet.data)); }
    catch { /* The editor can still export its validated JSON. */ }
  }, [packet, sequence]);

  function prepare() {
    if (!sequence || !match.current) return;
    playback.current ??= prepareCastPlayback(match.current, preview, recipe, outcome);
    if (!playback.current) setStatus('The board is still loading. Try again when it appears.');
    return playback.current;
  }

  function pause() {
    cancelAnimationFrame(clock.current.frame);
    clock.current.frame = 0;
    setPlaying(false);
  }

  function seek(next: number) {
    pause();
    const instance = prepare();
    if (!instance) return;
    const clamped = Math.max(0, Math.min(instance.sequence.end, next));
    clock.current.time = clamped;
    instance.seek(clamped);
    setTime(clamped);
  }

  function play() {
    if (clock.current.frame) { pause(); return; }
    const instance = prepare();
    if (!instance) return;
    const { end } = instance.sequence;
    const start = clock.current.time >= end ? 0 : clock.current.time;
    let began: number | undefined;
    setPlaying(true);
    const advance = (now: number) => {
      began ??= now;
      const next = Math.min(end, Math.round(start + (now - began) * speed));
      clock.current.time = next;
      instance.seek(next);
      setTime(next);
      if (next < end) clock.current.frame = requestAnimationFrame(advance);
      else pause();
    };
    clock.current.frame = requestAnimationFrame(advance);
  }

  const current = sequence && time !== undefined ? sceneAt(sequence, time) : undefined;
  const outcomeCopy = outcome === 'countered' ? 'Countered · no damage'
    : target === 'player' ? 'Resolved · 3 damage to the opponent' : 'Resolved · 3 damage to the creature';
  const statusText = !sequence ? 'Fix the sequence settings to play.'
    : current?.scene === 'result' ? outcomeCopy : current?.label ?? 'Ready';

  return <div className="ui-lab">
    <section className="lab-toolbar lab-controls" aria-label="Sequence setup">
      {cuePicker}
      <label>Board <select value={density} onChange={event => setDensity(event.target.value as Density)}>
        <option value="crowded">Crowded</option><option value="sparse">Sparse</option>
      </select></label>
      <label>Seat <select value={seat} onChange={event => setSeat(event.target.value as CastSeat)}>
        <option value="caster">Caster</option><option value="opponent">Opponent</option>
      </select></label>
      <label>Target <select value={target} onChange={event => setTarget(event.target.value as PreviewTarget)}>
        <option value="player">Opponent</option><option value="creature">Creature layout sample</option>
      </select></label>
      <label>Outcome <select value={outcome} onChange={event => setOutcome(event.target.value as CastOutcome)}>
        <option value="resolved">Resolved</option><option value="countered">Countered</option>
      </select></label>
      <button type="button" aria-expanded={editing} onClick={() => setEditing(value => !value)}>Sequence editor</button>
    </section>
    <section className="lab-sequence-transport" aria-label="Sequence playback">
      <div className="lab-sequence-controls">
        <button type="button" className="primary-action" disabled={!sequence} onClick={play}>
          {playing ? 'Pause' : sequence && (time ?? 0) >= sequence.end ? 'Replay' : 'Play sequence'}
        </button>
        <button type="button" onClick={reset}>Reset board</button>
        <label>Speed <select value={speed} onChange={event => { pause(); setSpeed(Number(event.target.value)); }}>
          <option value={.5}>½×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select></label>
        <output aria-live="polite" title={status || statusText}>{status || statusText}</output>
      </div>
      {sequence && <div className="lab-sequence-playhead">
        <input aria-label="Sequence timeline" type="range" min={0} max={sequence.end} value={time ?? 0}
          onChange={event => seek(event.target.valueAsNumber)} />
        <label>Time (ms) <input type="number" min={0} max={sequence.end} value={time ?? 0} onChange={event => {
          if (event.currentTarget.validity.valid && Number.isFinite(event.currentTarget.valueAsNumber))
            seek(event.currentTarget.valueAsNumber);
        }} /></label>
        <span>/ {sequence.end} ms</span>
      </div>}
      {sequence && <div className="lab-sequence-beats" aria-label="Sequence beats">
        {sequence.scenes.map(beat => <button key={beat.scene} type="button"
          aria-current={current?.scene === beat.scene ? 'step' : undefined}
          onClick={() => seek(beat.at)}>{beat.label}</button>)}
      </div>}
    </section>
    <div className="lab-workspace" data-editing={editing}>
      {editing && <CastSequenceEditor recipe={recipe} recipeId={id}
        onChange={(next, nextId = id) => setDraft({ recipe: next, id: nextId })}
        reset={() => setDraft({ recipe: starterRecipe, id: starterId })} testRoomJson={testRoomJson} />}
      <PreviewBoard boardRef={match} />
    </div>
  </div>;
}
