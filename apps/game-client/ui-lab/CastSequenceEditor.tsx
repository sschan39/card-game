import { useState } from 'react';
import { animationLibrary, PlayableSequenceExportSchema, type CastSequenceRecipe } from '../config/animations';

const durations = {
  paymentMs: 'Mana',
  castMs: 'Cast',
  targetMs: 'Target hold',
  counterMs: 'Response and counter',
  departureMs: 'Graveyard flight',
} as const;

function durationInput(value: number | undefined, onChange: (value: number | undefined) => void, name: string, placeholder?: number) {
  return <label className="lab-field">{name} (ms)
    <input type="number" min={80} max={3000} placeholder={placeholder === undefined ? undefined : String(placeholder)}
      value={value ?? ''} onChange={event => onChange(event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber)} />
  </label>;
}

export default function CastSequenceEditor({ recipe, recipeId, onChange, reset, testRoomJson }: {
  recipe: CastSequenceRecipe;
  recipeId: string;
  onChange: (recipe: CastSequenceRecipe, id?: string) => void;
  reset: () => void;
  testRoomJson: string;
}) {
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const checked = PlayableSequenceExportSchema.safeParse({ schemaVersion: 1, kind: 'sequence-recipe', id: recipeId, recipe });
  const impact = animationLibrary.impactRecipes[recipe.impact.recipe];

  function load() {
    try {
      const parsed = PlayableSequenceExportSchema.safeParse(JSON.parse(source));
      if (!parsed.success) {
        setStatus(parsed.error.issues.map(issue => `${issue.path.join('.')} · ${issue.message}`).join(' '));
      } else {
        onChange(parsed.data.recipe, parsed.data.id);
        setStatus(`Loaded ${parsed.data.id}.`);
      }
    } catch { setStatus('The sequence file must contain valid JSON.'); }
  }

  async function copy(text: string, confirmation: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(confirmation);
    } catch { setStatus('Select and copy the JSON below.'); }
  }

  return <aside className="lab-editor" aria-label="Sequence editor">
    <h2>Sequence editor</h2>
    <p className="lab-recipe-condition">{recipeId}</p>
    <fieldset className="lab-fields lab-departure-track">
      <legend>Timing</legend>
      {Object.entries(durations).map(([key, name]) => {
        const field = key as keyof typeof durations;
        return <div key={field}>{durationInput(recipe[field], value => onChange({ ...recipe, [field]: value ?? 0 }), name)}</div>;
      })}
    </fieldset>
    <fieldset className="lab-departure-track">
      <legend>Resolved effect</legend>
      <label className="lab-field">Effect recipe
        <select value={recipe.impact.recipe} onChange={event => onChange({ ...recipe, impact: { recipe: event.target.value } })}>
          {Object.keys(animationLibrary.impactRecipes).filter(name => name !== 'combat')
            .map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="lab-field">Mana accent
        <select value={recipe.palette} onChange={event => onChange({ ...recipe, palette: event.target.value as CastSequenceRecipe['palette'] })}>
          {Object.keys(animationLibrary.palettes).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <div className="lab-fields">
        {impact?.projectile && durationInput(recipe.impact.projectileMs,
          value => onChange({ ...recipe, impact: { ...recipe.impact, projectileMs: value } }), 'Travel',
          impact.timing?.projectileMs ?? animationLibrary.projectiles[impact.projectile].durationMs)}
        {impact && durationInput(recipe.impact.burstMs,
          value => onChange({ ...recipe, impact: { ...recipe.impact, burstMs: value } }), 'Impact',
          impact.timing?.burstMs ?? animationLibrary.bursts[impact.burst].durationMs)}
      </div>
    </fieldset>
    {!checked.success && <output role="status">
      {checked.error.issues.map(issue => `${issue.path.join('.')} · ${issue.message}`).join(' ')}
    </output>}
    <details className="lab-export">
      <summary>Import or export sequence</summary>
      <textarea aria-label="Sequence JSON to import" rows={3} value={source} onChange={event => setSource(event.target.value)} />
      <button type="button" disabled={!source.trim()} onClick={load}>Load sequence JSON</button>
      {checked.success && <>
        <button type="button" onClick={() => void copy(JSON.stringify(checked.data, null, 2), 'Sequence JSON copied.')}>Copy sequence JSON</button>
        <textarea aria-label="Sequence JSON" readOnly rows={5} value={JSON.stringify(checked.data, null, 2)}
          onFocus={event => event.currentTarget.select()} />
      </>}
    </details>
    <details className="lab-export">
      <summary>Test Room setup</summary>
      <small>Import this starting position in Scenario Lab and choose Play both seats.</small>
      <button type="button" onClick={() => void copy(testRoomJson, 'Test Room setup copied.')}>Copy Test Room setup</button>
      <textarea aria-label="Test Room setup JSON" readOnly rows={5} value={testRoomJson} onFocus={event => event.currentTarget.select()} />
    </details>
    <button type="button" onClick={() => { reset(); setStatus(''); }}>Reset recipe</button>
    {status && <output aria-live="polite">{status}</output>}
  </aside>;
}
