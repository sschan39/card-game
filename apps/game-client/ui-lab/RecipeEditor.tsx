import { useId, useState } from 'react';
import { animationLibrary, type AnimationPalette, type ImpactRecipe } from '../config/animations';
import type { PreviewTarget } from './preview-match';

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

export default function RecipeEditor({ preview }: {
  preview: (recipe: ImpactRecipe, target: PreviewTarget) => string;
}) {
  const initial = library.damageByColor.red ?? 'standard';
  const [startingRecipe, setStartingRecipe] = useState(initial);
  const [recipe, setRecipe] = useState(() => preset(initial));
  const [target, setTarget] = useState<PreviewTarget>('creature');
  const [name, setName] = useState('my-impact');
  const [status, setStatus] = useState('');
  const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name);
  const canCopy = validName && Boolean(recipe.description.trim());
  const json = JSON.stringify({ [name]: { ...recipe, description: recipe.description.trim() } }, null, 2);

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
      change={value => { setStartingRecipe(value); setRecipe(preset(value)); setStatus(''); }} />
    <PiecePicker label="Projectile" entries={library.projectiles} value={recipe.projectile ?? ''} empty="None"
      change={projectile => setRecipe(current => ({ ...current, projectile: projectile || undefined }))} />
    <PiecePicker label="Burst" entries={library.bursts} value={recipe.burst}
      change={burst => setRecipe(current => ({ ...current, burst }))} />
    <PiecePicker label="Contact mark" entries={library.marks} value={recipe.mark ?? ''} empty="None"
      change={mark => setRecipe(current => ({ ...current, mark: mark || undefined }))} />
    <div className="lab-fields">
      <label className="lab-field">Palette
        <select value={recipe.palette} onChange={event => setRecipe(current => ({ ...current, palette: event.target.value as AnimationPalette }))}>
          {Object.keys(library.palettes).map(color => <option key={color}>{color}</option>)}
        </select>
      </label>
      <label className="lab-field">Target
        <select value={target} onChange={event => setTarget(event.target.value as PreviewTarget)}>
          <option value="creature">Creature</option>
          <option value="player">Player</option>
        </select>
      </label>
    </div>
    <button className="primary-action" type="button" onClick={() => setStatus(preview(recipe, target))}>Preview recipe</button>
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
