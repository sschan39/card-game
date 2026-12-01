import { builderConfig } from '../../config';

interface ImportProps {
  text: string;
  ready: boolean;
  catalogError: string;
  locked: boolean;
  error: string;
  result: string;
  onChange: (text: string) => void;
  onRetry: () => void;
  onImport: () => void;
}

export function ImportDeck({ text, ready, catalogError, locked, error, result, onChange, onRetry, onImport }: ImportProps) {
  const canImport = ready && !!text.trim() && !locked;
  return <form className="deck-transfer" onSubmit={event => {
    event.preventDefault();
    if (canImport) onImport();
  }}>
    <p>Paste one entry per line in the form <code>4 empire-servant</code>.</p>
    {!ready && <p>Load the catalog to check card IDs before importing.</p>}
    {catalogError && <button type="button" onClick={onRetry}>Retry catalog</button>}
    <label>Deck text<textarea rows={10} maxLength={builderConfig.maxImportBytes} value={text} onChange={event => onChange(event.target.value)} /></label>
    <button className="library-primary" type="submit" disabled={!canImport}>Import and edit</button>
    {error && <p role="alert">{error} Your current draft is unchanged.</p>}
    {result && <p role="status">{result}</p>}
  </form>;
}

export function ExportDeck({ name, text, onCopy }: { name: string; text: string; onCopy: () => void }) {
  return <section className="deck-transfer" aria-label="Export deck">
    <h2>{name}</h2>
    <label>Deck text<textarea rows={10} readOnly value={text} onFocus={event => event.currentTarget.select()} /></label>
    <button className="library-primary" onClick={onCopy}>Copy deck text</button>
  </section>;
}
