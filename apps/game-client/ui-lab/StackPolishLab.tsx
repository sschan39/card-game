import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useGameStore } from '../store/gameStore';
import { cardAnchor } from '../features/match/motion/board-anchors';
import type { BoardPlayback } from '../features/match/motion/useBoardMotion';
import { batchSample } from './batch-sample';
import { stackSample, type SampleSeat } from './stack-sample';
import { showPreviewRoom, SPELL, type Density } from './preview-match';
import { applySampleFrame, playSampleFrames, type SampleFrame } from './sample-player';
import PreviewBoard from './PreviewBoard';

const scenarios = {
  resolved: 'Fireball hits one wolf',
  prevented: 'Shield absorbs Fireball',
  countered: 'Response counters Fireball',
  wipe: 'Board wipe',
} as const;
type Scenario = keyof typeof scenarios;

function readOutcome(first: SampleFrame, last: SampleFrame, scenario: Scenario) {
  const fireball = first.view.stack.find(effect => effect.uuid === SPELL);
  const target = fireball?.targets?.[0];
  const wolf = last.view.battlefield.find(card => card.uuid === target?.cardUuid &&
    (card.state.zoneRevision ?? 0) === target?.zoneRevision);
  const prevented = last.feedback?.find(cue => cue.kind === 'prevented');
  const countered = last.feedback?.some(cue => cue.kind === 'countered');
  const damage = last.impacts?.find(hit => hit.target.kind === 'permanent' && hit.target.cardUuid === wolf?.uuid)?.amount;
  const shield = wolf?.effects?.find(effect => effect.kind === 'shield')?.amount;
  const title = scenario === 'wipe' ? 'Purifying Fire'
    : fireball?.presentation?.sourceName ?? fireball?.description ?? 'Spell';
  const remaining = wolf ? (wolf.toughness ?? 0) - wolf.state.damageTaken : 0;
  const detail = scenario === 'wipe' ? `${last.impacts?.length ?? 0} creatures hit · See both graveyards`
    : countered ? `Countered by Aralaria’s Interception · ${wolf?.name} takes no damage`
      : prevented?.kind === 'prevented' ? `${wolf?.name} absorbed ${prevented.amount} · ${shield} shield remains`
        : `${wolf?.name} took ${damage} damage · ${remaining} health remains`;
  return { title, detail, anchor: wolf && cardAnchor('battlefield', wolf) };
}

export default function StackPolishLab({ cuePicker, landscapeFit = false }: {
  cuePicker?: ReactNode;
  landscapeFit?: boolean;
}) {
  const [scenario, setScenario] = useState<Scenario>('resolved');
  const [density, setDensity] = useState<Density>('crowded');
  const [seat, setSeat] = useState<SampleSeat>('caster');
  const [playback, setPlayback] = useState<BoardPlayback>('standard');
  const [prototype, setPrototype] = useState(true);
  const [inspecting, setInspecting] = useState(false);
  const stop = useRef<() => void>(undefined);
  const room = useGameStore(state => state.room);
  const seq = useGameStore(state => state.lastSeq);
  const sample = useMemo(() => scenario === 'wipe' ? batchSample(density, seat, 'wipe')
    : stackSample(density, seat, scenario, true), [density, seat, scenario]);
  const outcome = readOutcome(sample.frames[0], sample.frames[sample.frames.length - 1], scenario);
  const complete = seq >= sample.frames.length;
  const nextEffect = room?.stack[room.stack.length - 1];
  const nextName = nextEffect?.presentation?.sourceName ?? nextEffect?.source?.name;
  const ownsPriority = room?.priorityPlayerId === room?.viewerId;

  useLayoutEffect(() => {
    showPreviewRoom(sample.initial);
    setInspecting(false);
    return () => stop.current?.();
  }, [sample, playback, prototype]);

  function reset() {
    stop.current?.();
    flushSync(() => {
      setInspecting(false);
      showPreviewRoom(sample.initial);
    });
  }

  function play() {
    reset();
    stop.current = playSampleFrames(sample.frames, playback === 'fast' ? 2 : 1);
  }

  function step() {
    stop.current?.();
    const frame = sample.frames[useGameStore.getState().lastSeq];
    if (frame) applySampleFrame(frame);
  }

  const settings = <>
      {cuePicker}
      <label>Scenario <select value={scenario} onChange={event => setScenario(event.target.value as Scenario)}>
        {Object.entries(scenarios).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Presentation <select value={prototype ? 'prototype' : 'current'} onChange={event => setPrototype(event.target.value === 'prototype')}>
        <option value="current">Current</option><option value="prototype">Prototype</option>
      </select></label>
      <label>Playback <select value={playback} onChange={event => setPlayback(event.target.value as BoardPlayback)}>
        <option value="standard">Standard</option><option value="fast">Fast · 2×</option><option value="reduced">Reduced Motion</option>
      </select></label>
      <label>Board <select value={density} onChange={event => setDensity(event.target.value as Density)}>
        <option value="sparse">Sparse</option><option value="crowded">Crowded</option>
      </select></label>
      <label>View from <select value={seat} onChange={event => setSeat(event.target.value as SampleSeat)}>
        <option value="caster">Seat A</option><option value="opponent">Seat B</option>
      </select></label>
  </>;
  const playbackControls = <>
      <button className="primary-action" type="button" onClick={play}>Play cue</button>
      <button type="button" onClick={step} disabled={complete}>Step</button>
      <button type="button" onClick={reset}>Reset board</button>
  </>;
  const feedback = <div className="lab-stack-feedback">
      {prototype && <>
        {(!landscapeFit || !complete) && <div className="lab-response-window" role="status" data-response={!!nextName && ownsPriority || undefined}>
          {nextName ? <><strong>{ownsPriority ? 'You can respond' : 'Opponent can respond'}</strong>
            <span>Next to resolve · {nextName}</span></> : seq > 0 ? <strong>{ownsPriority ? 'Your priority' : 'Opponent’s priority'}</strong> : null}
        </div>}
        {complete && <div className="lab-last-outcome">
          <div role="status" title={landscapeFit ? outcome.detail : undefined}>
            {!landscapeFit && <strong>{outcome.title}</strong>}<span>{outcome.detail}</span>
          </div>
          {outcome.anchor && <button type="button" aria-pressed={inspecting}
            onClick={() => setInspecting(value => !value)}>Locate target</button>}
        </div>}
      </>}
  </div>;

  return <div className="ui-lab" data-landscape-fit={landscapeFit || undefined}>
    <section className="lab-toolbar lab-controls" aria-label="Stack comparison controls">
      {landscapeFit ? <details className="lab-fit-settings">
        <summary>Scenario settings</summary>
        <div className="lab-fit-settings-panel">{settings}</div>
      </details> : settings}
      {playbackControls}
      {landscapeFit && feedback}
    </section>
    {!landscapeFit && feedback}
    <div className="lab-workspace"><PreviewBoard playback={playback} inspectedTarget={prototype && inspecting ? outcome.anchor : undefined} /></div>
  </div>;
}
