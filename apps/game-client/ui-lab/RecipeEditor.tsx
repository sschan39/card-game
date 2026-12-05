import { useId, useState } from 'react';
import { animationLibrary, type AnimationPalette, type ImpactRecipe } from '../config/animations';
import { ImpactRecipeSchema } from '../config/animation-schema';
import type { PreviewTarget } from './preview-match';
import PreviewTimeline, { type PreviewTimelineState } from './PreviewTimeline';

const library = animationLibrary;

function preset(name: string): ImpactRecipe {
  const recipe = library.impactRecipes[name];
  const color = Object.entries(library.damageByColor).find(([, assigned]) => assigned === name)?.[0] as AnimationPalette | undefined;
  return { ...recipe, palette: recipe.palette ?? color ?? 'neutral' };
}

function PiecePicker({ label, entries, value, empty, change }: {
  label: string; entries: Readonly<Record<string, { description: string }>>;
  value: string; empty?: string; change: (value: string) => void;
}) {
  const id = useId();
  const detail = entries[value]?.description;
  return <div className="lab-field">
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} aria-describedby={detail ? id + '-detail' : undefined}
      onChange={event => change(event.target.value)}>
      {empty && <option value="">{empty}</option>}
      {Object.keys(entries).map(name => <option key={name} value={name}>{name}</option>)}
    </select>
    {detail && <small id={id + '-detail'}>{detail}</small>}
  </div>;
}

export default function RecipeEditor({ preview, timeline, seek, clearPreview }: {
  preview: (recipe: ImpactRecipe, target: PreviewTarget, inspect: boolean) => string;
  timeline?: PreviewTimelineState;
  seek: (time: number) => void;
  clearPreview: () => void;
}) {
  const initial = library.damageByCard['broken-fireball'] ?? library.damageByColor.red ?? 'standard';
  const [startingRecipe, setStartingRecipe] = useState(initial);
  const [recipe, setRecipe] = useState(() => preset(initial));
  const [target, setTarget] = useState<PreviewTarget>('creature');
  const [name, setName] = useState('my-impact');
  const [status, setStatus] = useState('');
  const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name);
  const canCopy = validName && ImpactRecipeSchema.safeParse(recipe).success;
  const json = JSON.stringify({ [name]: { ...recipe, description: recipe.description.trim() } }, null, 2);

  function updateRecipe(change: Partial<ImpactRecipe>) {
    clearPreview();
    setRecipe(current => ({ ...current, ...change }));
  }

  function updateTiming(part: 'projectileMs' | 'burstMs', input: HTMLInputElement) {
    if (!input.validity.valid) return;
    const timing = { ...recipe.timing };
    if (input.value === '') delete timing[part];
    else timing[part] = input.valueAsNumber;
    updateRecipe({ timing: Object.keys(timing).length ? timing : undefined });
  }

  function start(inspect: boolean) {
    setStatus(preview(recipe, target, inspect));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setStatus('Recipe JSON copied.');
    } catch {
      setStatus('Select and copy the recipe JSON below.');
    }
  }

  return <aside className="lab-editor" aria-label="Animation recipe editor">
    <h2>Animation recipe</h2>
    <PiecePicker label="Starting recipe" entries={Object.fromEntries(Object.entries(library.impactRecipes)
      .filter(([name]) => name !== 'combat'))} value={startingRecipe}
      change={value => { clearPreview(); setStartingRecipe(value); setRecipe(preset(value)); setStatus(''); }} />
    <PiecePicker label="Projectile" entries={library.projectiles} value={recipe.projectile ?? ''} empty="None"
      change={projectile => updateRecipe({ projectile: projectile || undefined })} />
    <PiecePicker label="Burst" entries={library.bursts} value={recipe.burst}
      change={burst => updateRecipe({ burst })} />
    <PiecePicker label="Contact mark" entries={library.marks} value={recipe.mark ?? ''} empty="None"
      change={mark => updateRecipe({ mark: mark || undefined })} />
    <div className="lab-fields">
      <label className="lab-field">Palette
        <select value={recipe.palette} onChange={event => updateRecipe({ palette: event.target.value as AnimationPalette })}>
          {Object.keys(library.palettes).map(color => <option key={color}>{color}</option>)}
        </select>
      </label>
      <label className="lab-field">Target
        <select value={target} onChange={event => { clearPreview(); setTarget(event.target.value as PreviewTarget); }}>
          <option value="creature">Creature</option>
          <option value="player">Player</option>
        </select>
      </label>
    </div>
    <details className="lab-export">
      <summary>Timing</summary>
      <div className="lab-fields">
        {recipe.projectile && <label className="lab-field">Travel (ms)
          <input type="number" min={1} max={5000} value={recipe.timing?.projectileMs ?? ''}
            placeholder={String(library.projectiles[recipe.projectile].durationMs)}
            onChange={event => updateTiming('projectileMs', event.currentTarget)} />
        </label>}
        <label className="lab-field">Impact (ms)
          <input type="number" min={1} max={5000} value={recipe.timing?.burstMs ?? ''}
            placeholder={String(library.bursts[recipe.burst].durationMs)}
            onChange={event => updateTiming('burstMs', event.currentTarget)} />
        </label>
      </div>
    </details>
    <div className="lab-preview-actions">
      <button className="primary-action" type="button" onClick={() => start(false)}>Preview recipe</button>
      <button type="button" aria-expanded={!!timeline} onClick={() => timeline ? clearPreview() : start(true)}>
        {timeline ? 'Close timeline' : 'Inspect timeline'}
      </button>
    </div>
    {timeline && <PreviewTimeline timeline={timeline} seek={seek} />}
    <details className="lab-export">
      <summary>Export recipe</summary>
      <label className="lab-field">Recipe name
        <input value={name} spellCheck={false} pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={event => setName(event.target.value)} />
        {!validName && <small>Use lowercase letters, numbers, and hyphens.</small>}
      </label>
      <label className="lab-field">Description
        <input value={recipe.description} onChange={event => setRecipe(current => ({ ...current, description: event.target.value }))} />
      </label>
      <button type="button" onClick={() => { void copy(); }} disabled={!canCopy}>Copy recipe JSON</button>
      {canCopy && <textarea aria-label="Recipe JSON" value={json} readOnly rows={6} onFocus={event => event.currentTarget.select()} />}
      <small>Copy the entry into the impactRecipes section of animations.json.</small>
    </details>
    {status && <output aria-live="polite">{status}</output>}
  </aside>;
}
