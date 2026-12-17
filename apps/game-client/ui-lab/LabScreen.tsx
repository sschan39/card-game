import { lazy, Suspense, useState } from 'react';
import { labPreviewPath, labRoomPath, labRoomsPath, type LabRoute } from './routes';
import './lab.css';
import './landscape-fit.css';

const DesignPreview = lazy(() => import('./DesignPreview'));
const StackPolishLab = lazy(() => import('./StackPolishLab'));
const PlaytestScreen = lazy(() => import('../features/playtest/PlaytestScreen'));
const OperatorTestRooms = lazy(() => import('../features/playtest/OperatorTestRooms'));

const phoneSizes = {
  portrait: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  fit: { width: 844, height: 390 },
};
type PreviewSize = 'browser' | keyof typeof phoneSizes;

export default function LabScreen({ route }: { route: LabRoute }) {
  const preview = route.mode === 'preview';
  const [size, setSize] = useState<PreviewSize>('browser');
  const [cue, setCue] = useState<string>();
  const params = new URLSearchParams(window.location.search);
  const embedded = preview && params.get('preview-frame') === '1';
  const phoneSize = size === 'browser' ? undefined : phoneSizes[size];
  const room = preview ? route.returnRoomId : route.roomId;
  const designHref = room ? `${labPreviewPath}?room=${encodeURIComponent(room)}` : labPreviewPath;
  const playHref = room ? labRoomPath(room) : labRoomsPath;

  return <>
    {!embedded && <header className="lab-toolbar lab-header">
      <h1>Lab</h1>
      <nav aria-label="Lab modes">
        <a href={designHref} aria-current={preview ? 'page' : undefined}>Design Preview</a>
        <a href={playHref} aria-current={preview ? undefined : 'page'}>Play Both Seats</a>
      </nav>
      {preview && <label className="lab-size-control">Preview size
        <select value={size} onChange={event => setSize(event.target.value as PreviewSize)}>
          <option value="browser">Browser</option>
          <option value="portrait">Phone portrait · 390 × 844</option>
          <option value="landscape">Phone landscape · 844 × 390</option>
          <option value="fit">Landscape fit study · 844 × 390</option>
        </select>
      </label>}
    </header>}
    <Suspense fallback={<main className="lab-toolbar" role="status">Loading Lab…</main>}>
      {route.mode === 'play' ? (route.roomId ? <PlaytestScreen roomId={route.roomId} /> : <OperatorTestRooms />)
        : phoneSize ? <iframe className="lab-phone-preview" title="Phone design preview" {...phoneSize}
          src={`${labPreviewPath}?${new URLSearchParams(size === 'fit'
            ? { 'preview-frame': '1', layout: 'landscape-fit' }
            : { 'preview-frame': '1', cue: cue ?? '' })}`} />
        : embedded && params.get('layout') === 'landscape-fit' ? <StackPolishLab landscapeFit />
        : <DesignPreview initialCue={embedded ? params.get('cue') : cue} onCueChange={setCue} />}
    </Suspense>
  </>;
}
