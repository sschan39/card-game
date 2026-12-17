import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { reducedMotionQuery } from '@card-game/ui';
import { departureRecipeFor, resolveImpactRecipe, type DepartureRecipe, type ImpactRecipe } from '../config/animations';
import { impactAnchor, measureAnchors, seatAnchor, stackAnchor } from '../features/match/motion/board-anchors';
import { playImpact } from '../features/match/motion/impact-motion';
import { playDeparture } from '../features/match/motion/effects/departure-motion';
import { CREATURE, OPPONENT, SCORCH_DEMO, SCORCH_DEMO_OWNER, SPELL, loadPreview, playSample, showPreviewRoom, sampleCues, type Density, type PreviewTarget, type SampleCue } from './preview-match';
import RecipeEditor from './RecipeEditor';
import DepartureRecipeEditor, { departureTrackNames } from './DepartureRecipeEditor';
import type { PreviewTimelineState } from './PreviewTimeline';
import CastSequenceLab from './CastSequenceLab';
import StackPolishLab from './StackPolishLab';
import PreviewBoard from './PreviewBoard';
import { loadRoutineMove, playRoutineMove, routineMoves, type RoutineMove, type RoutineSeat } from './routine-moves';
import type { SampleSeat } from './stack-sample';
import { playSampleFrames } from './sample-player';
import { timedSample } from './timed-samples';

const scorchRecipe = departureRecipeFor(SCORCH_DEMO);

export default function DesignPreview({ initialCue, onCueChange }: {
  initialCue?: string | null;
  onCueChange: (cue: SampleCue) => void;
}) {
  const [density, setDensity] = useState<Density>('sparse');
  const [cue, setCue] = useState<SampleCue>(() =>
    initialCue && Object.prototype.hasOwnProperty.call(sampleCues, initialCue) ? initialCue as SampleCue : 'spell');
  const [spellTarget, setSpellTarget] = useState<PreviewTarget>('player');
  const [move, setMove] = useState<RoutineMove>('draw-two');
  const [seat, setSeat] = useState<RoutineSeat>('you');
  const [sampleChoices, setSampleChoices] = useState<Partial<Record<SampleCue, string>>>({ stack: 'countered', battle: 'mixed' });
  const [sampleSeat, setSampleSeat] = useState<SampleSeat>('caster');
  const [editing, setEditing] = useState(false);
  const [timeline, setTimeline] = useState<PreviewTimelineState>();
  const match = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);
  const stopFrames = useRef<() => void>(undefined);
  const scenario = timedSample(cue);

  useLayoutEffect(() => {
    if (cue !== 'sequence' && cue !== 'polish') reset();
  }, []);

  function stopPreview() {
    stopFrames.current?.();
    stopFrames.current = undefined;
    for (const animation of animations.current) animation.cancel();
    animations.current = [];
  }
  useEffect(() => stopPreview, []);

  function clearPreview() {
    stopPreview();
    setTimeline(undefined);
  }

  function reset(nextDensity = density, target = spellTarget, nextCue = cue) {
    clearPreview();
    setDensity(nextDensity);
    const nextScenario = timedSample(nextCue);
    if (nextCue === 'routine') loadRoutineMove(move, seat, nextDensity);
    else if (nextScenario) showPreviewRoom(nextScenario.build(nextDensity, sampleSeat, sampleChoices[nextCue]).initial);
    else loadPreview(nextDensity, target, nextCue);
  }

  function replay() {
    if (scenario) {
      const sample = scenario.build(density, sampleSeat, sampleChoices[cue]);
      flushSync(() => { clearPreview(); showPreviewRoom(sample.initial); });
      stopFrames.current = playSampleFrames(sample.frames);
      return;
    }
    flushSync(() => reset());
    if (cue === 'routine') playRoutineMove(move, seat, density);
    else playSample(cue);
  }

  function seek(time: number) {
    for (const animation of animations.current) animation.currentTime = time;
  }

  function previewBoard() {
    const board = match.current?.querySelector<HTMLElement>('.board-stage');
    const layer = board?.querySelector<HTMLElement>('.board-effects');
    if (board && layer) return { layer, anchors: measureAnchors(board) };
  }

  function stagePlayback(clip: Animation[], inspect: boolean,
    getTimeline: (end: number) => Omit<PreviewTimelineState, 'end'>) {
    animations.current = clip;
    void Promise.allSettled(clip.map(animation => animation.finished));
    if (!inspect) return;
    const end = Math.max(...clip.map(animation => {
      const endTime = animation.effect?.getComputedTiming().endTime;
      return typeof endTime === 'number' ? Math.round(endTime) : 0;
    }));
    const { initial, ...metadata } = getTimeline(end);
    for (const animation of clip) animation.pause();
    const time = Math.max(0, Math.min(end - 1, initial));
    seek(time);
    setTimeline({ ...metadata, end, initial: time });
  }

  function preview(recipe: ImpactRecipe, target: PreviewTarget, inspect: boolean) {
    if (reducedMotionQuery()?.matches) return 'Reduced motion is on.';
    flushSync(() => reset(density, target));
    const board = previewBoard();
    if (!board) return 'The match preview is still loading.';
    const { anchors, layer } = board;
    const from = stackAnchor(SPELL);
    const at = target === 'player' ? seatAnchor('life', OPPONENT)
      : impactAnchor({ kind: 'permanent', cardUuid: CREATURE, zoneRevision: 0 });
    const parts = resolveImpactRecipe(recipe, 'neutral');
    const beat = playImpact({ from, at, style: parts.palette }, anchors, anchors, layer, 0, parts);
    if (!beat) return 'The target is outside the preview.';
    const contact = beat.contactAt;
    stagePlayback(beat.animations, inspect, end => ({
      contact, initial: contact + 82,
      markers: [
        ...(contact > 0 ? [{ label: 'Charge', time: Math.round(contact * .22) }, { label: 'Flight', time: Math.round(contact * .76) }] : []),
        { label: 'Impact', time: contact + 82 }, { label: 'Aftermath', time: Math.round(contact + (end - contact) * .58) },
      ],
    }));
    return '';
  }

  function previewDeparture(recipe: DepartureRecipe, inspect: boolean) {
    if (reducedMotionQuery()?.matches) return 'Reduced motion is on.';
    flushSync(() => reset());
    const board = previewBoard();
    if (!board) return 'The match preview is still loading.';
    const origin = board.anchors.get(impactAnchor(SCORCH_DEMO.target));
    if (!origin?.card) return 'The creature is outside the preview.';
    const destination = board.anchors.get(seatAnchor(recipe.when.destination, SCORCH_DEMO_OWNER));
    const clip = playDeparture(recipe, origin, destination, board.layer);
    const end = Math.max(...recipe.tracks.map(track => track.atMs + track.durationMs));
    // The match removes the original immediately. Hide it while tuning a staged preview.
    clip.push(origin.element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: end, fill: 'backwards' }));
    stagePlayback(clip, inspect, () => ({
      initial: Math.round(end * .37),
      markers: recipe.tracks.map(track => ({
        label: departureTrackNames[track.piece], time: Math.round(track.atMs + track.durationMs * .34),
      })),
    }));
    return '';
  }

  const cuePicker = <label>Cue <select value={cue} onChange={event => {
    const nextCue = event.target.value as SampleCue;
    setCue(nextCue);
    onCueChange(nextCue);
    if (nextCue === 'sequence' || nextCue === 'polish') clearPreview();
    else reset(density, spellTarget, nextCue);
  }}>
    {Object.entries(sampleCues).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
  if (cue === 'sequence') return <CastSequenceLab cuePicker={cuePicker} />;
  if (cue === 'polish') return <StackPolishLab cuePicker={cuePicker} />;
  const showEditor = cue !== 'routine' && !scenario;

  return <div className="ui-lab">
    <section className="lab-toolbar lab-controls" aria-label="Design preview controls">
      <label>Board <select value={density} onChange={event => reset(event.target.value as Density)}>
        <option value="sparse">Sparse</option><option value="crowded">Crowded</option>
      </select></label>
      {cuePicker}
      {cue === 'spell' && <label>Target <select value={spellTarget} onChange={event => {
        const target = event.target.value as PreviewTarget;
        setSpellTarget(target);
        reset(density, target);
      }}>
        <option value="player">Player</option><option value="creature">Creature</option>
      </select></label>}
      {cue === 'routine' && <>
        <label>Move <select value={move} onChange={event => {
          const next = event.target.value as RoutineMove;
          setMove(next);
          loadRoutineMove(next, seat, density);
        }}>
          {Object.entries(routineMoves).map(([id, entry]) => <option key={id} value={id}>{entry.label}</option>)}
        </select></label>
        <label>Acting seat <select value={seat} onChange={event => {
          const next = event.target.value as RoutineSeat;
          setSeat(next);
          loadRoutineMove(move, next, density);
        }}>
          <option value="you">You</option><option value="opponent">Opponent</option>
        </select></label>
      </>}
      {scenario && <>
        <label>Scenario <select value={sampleChoices[cue] ?? scenario.options[0][0]} onChange={event => {
          const next = event.target.value;
          clearPreview();
          setSampleChoices({ ...sampleChoices, [cue]: next });
          showPreviewRoom(scenario.build(density, sampleSeat, next).initial);
        }}>
          {scenario.options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>View from <select value={sampleSeat} onChange={event => {
          const next = event.target.value as SampleSeat;
          clearPreview();
          setSampleSeat(next);
          showPreviewRoom(scenario.build(density, next, sampleChoices[cue]).initial);
        }}>
          <option value="caster">Seat A</option><option value="opponent">Seat B</option>
        </select></label>
      </>}
      <button type="button" onClick={replay}>Play cue</button>
      <button type="button" onClick={() => reset()}>Reset board</button>
      {showEditor && <button type="button" aria-expanded={editing}
        onClick={() => { clearPreview(); setEditing(value => !value); }}>Recipe editor</button>}
    </section>
    <div className="lab-workspace" data-editing={editing && showEditor}>
      {editing && showEditor && (cue === 'scorch'
        ? scorchRecipe && <DepartureRecipeEditor id={scorchRecipe.id} initial={scorchRecipe.recipe}
          preview={previewDeparture} timeline={timeline} seek={seek} clearPreview={clearPreview} />
        : <RecipeEditor preview={preview} timeline={timeline} seek={seek} clearPreview={clearPreview} />)}
      <PreviewBoard boardRef={match} />
    </div>
  </div>;
}
