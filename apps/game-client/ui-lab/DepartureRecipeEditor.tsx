import { useState } from 'react';
import { animationLibrary } from '../config/animations';
import { DepartureRecipeExportSchema, type DepartureRecipe } from '../config/animation-schema';
import PreviewTimeline, { type PreviewTimelineState } from './PreviewTimeline';

export const departureTrackNames: Record<DepartureRecipe['tracks'][number]['piece'], string> = {
  'char-card': 'Char card', 'card-flight': 'Card flight', embers: 'Embers', 'pile-pulse': 'Landing pulse',
};

export default function DepartureRecipeEditor({ id, initial, preview, timeline, seek, clearPreview }: {
  id: string;
  initial: DepartureRecipe;
  preview: (recipe: DepartureRecipe, inspect: boolean) => string;
  timeline?: PreviewTimelineState;
  seek: (time: number) => void;
  clearPreview: () => void;
}) {
  const [recipe, setRecipe] = useState(initial);
  const [status, setStatus] = useState('');
  const checked = DepartureRecipeExportSchema.safeParse({ schemaVersion: 1, kind: 'departure-recipe', id, recipe });
  const update = (next: DepartureRecipe) => { clearPreview(); setRecipe(next); setStatus(''); };
  const start = (inspect: boolean) => {
    if (checked.success) setStatus(preview(checked.data.recipe, inspect));
  };

  return <aside className="lab-editor" aria-label="Departure recipe editor">
    <h2>{id}</h2>
    <p className="lab-recipe-condition">Matches {recipe.when.cause} → {recipe.when.destination}</p>
    <label className="lab-field">Palette
      <select value={recipe.palette} onChange={event => update({ ...recipe, palette: event.target.value as DepartureRecipe['palette'] })}>
        {Object.keys(animationLibrary.palettes).map(color => <option key={color}>{color}</option>)}
      </select>
    </label>
    {recipe.tracks.map((step, index) => <fieldset className="lab-fields lab-departure-track" key={step.piece}>
      <legend>{departureTrackNames[step.piece]}</legend>
      <label className="lab-field">Start (ms)
        <input type="number" min={0} max={5000} value={step.atMs} onChange={event => {
          const atMs = event.currentTarget.valueAsNumber;
          update({ ...recipe, tracks: recipe.tracks.map((value, i) => i === index ? { ...value, atMs } : value) });
        }} />
      </label>
      <label className="lab-field">Duration (ms)
        <input type="number" min={1} max={5000} value={step.durationMs} onChange={event => {
          const durationMs = event.currentTarget.valueAsNumber;
          update({ ...recipe, tracks: recipe.tracks.map((value, i) => i === index ? { ...value, durationMs } : value) });
        }} />
      </label>
    </fieldset>)}
    <div className="lab-preview-actions">
      <button className="primary-action" type="button" disabled={!checked.success} onClick={() => start(false)}>Preview recipe</button>
      <button type="button" disabled={!checked.success} aria-expanded={!!timeline} onClick={() => timeline ? clearPreview() : start(true)}>
        {timeline ? 'Close timeline' : 'Inspect timeline'}
      </button>
    </div>
    {timeline && <PreviewTimeline timeline={timeline} seek={seek} />}
    {checked.success && <details className="lab-export">
      <summary>Export recipe</summary>
      <textarea aria-label="Departure recipe JSON" readOnly rows={8}
        value={JSON.stringify(checked.data, null, 2)} onFocus={event => event.currentTarget.select()} />
      <small>Copy the recipe object under its ID in departureRecipes.</small>
    </details>}
    {!checked.success && <output>{checked.error.issues.map(issue => `${issue.path.join('.')} · ${issue.message}`).join(' ')}</output>}
    {status && <output aria-live="polite">{status}</output>}
  </aside>;
}
