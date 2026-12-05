import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { reducedMotionQuery } from '@card-game/ui';
import { resolveImpactRecipe, type ImpactRecipe } from '../config/animations';
import GameScreen from '../features/match/GameScreen';
import { impactAnchor, measureAnchors, seatAnchor, stackAnchor } from '../features/match/motion/board-anchors';
import { playImpact } from '../features/match/motion/impact-motion';
import { MatchConnectionContext } from '../match-connection';
import socket from '../socket';
import { CREATURE, OPPONENT, SPELL, loadPreview, playSample, sampleCues, type Density, type PreviewTarget, type SampleCue } from './preview-match';
import RecipeEditor from './RecipeEditor';
import '@card-game/ui/style.css';
import '../style.css';
import './lab.css';

const localMatch = { socket, recover: () => {}, playtest: true } as const;

function UiLab() {
  const [density, setDensity] = useState<Density>('sparse');
  const [cue, setCue] = useState<SampleCue>('spell');
  const [editing, setEditing] = useState(false);
  const match = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);

  function stopPreview() {
    for (const animation of animations.current) animation.cancel();
    animations.current = [];
  }
  useEffect(() => stopPreview, []);

  function reset(nextDensity = density, target?: PreviewTarget) {
    stopPreview();
    setDensity(nextDensity);
    loadPreview(nextDensity, target);
  }

  function replay() {
    flushSync(() => reset());
    playSample(cue);
  }

  function preview(recipe: ImpactRecipe, target: PreviewTarget) {
    if (reducedMotionQuery()?.matches) return 'Reduced motion is on.';
    flushSync(() => reset(density, target));
    const board = match.current?.querySelector<HTMLElement>('.board-stage');
    const layer = board?.querySelector<HTMLElement>('.board-effects');
    if (!board || !layer) return 'The match preview is still loading.';
    const anchors = measureAnchors(board);
    const from = stackAnchor(SPELL);
    const at = target === 'player' ? seatAnchor('life', OPPONENT)
      : impactAnchor({ kind: 'permanent', cardUuid: CREATURE, zoneRevision: 0 });
    const parts = resolveImpactRecipe(recipe, 'neutral');
    const beat = playImpact({ from, at, style: parts.palette }, anchors, anchors, layer, 0, parts);
    animations.current = beat?.animations ?? [];
    void Promise.allSettled(animations.current.map(animation => animation.finished));
    return beat ? '' : 'The target is outside the preview.';
  }

  return <div className="ui-lab">
    <header className="lab-toolbar">
      <h1>UI Lab <small>Local preview</small></h1>
      <div className="lab-controls">
        <label>Board <select value={density} onChange={event => reset(event.target.value as Density)}>
          <option value="sparse">Sparse</option><option value="crowded">Crowded</option>
        </select></label>
        <label>Cue <select value={cue} onChange={event => setCue(event.target.value as SampleCue)}>
          {Object.entries(sampleCues).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <button type="button" onClick={replay}>Play cue</button>
        <button type="button" onClick={() => reset()}>Reset board</button>
        <button type="button" aria-expanded={editing} onClick={() => setEditing(value => !value)}>Recipe editor</button>
      </div>
    </header>
    <div className="lab-workspace" data-editing={editing}>
      {editing && <RecipeEditor preview={preview} />}
      <div className="lab-match" ref={match}>
        <MatchConnectionContext.Provider value={localMatch}><GameScreen /></MatchConnectionContext.Provider>
      </div>
    </div>
  </div>;
}

loadPreview('sparse');
createRoot(document.getElementById('root')!).render(<UiLab />);
