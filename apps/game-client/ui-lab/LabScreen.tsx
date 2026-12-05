import { lazy, Suspense } from 'react';
import { labPreviewPath, labRoomPath, labRoomsPath, type LabRoute } from './routes';
import './lab.css';

const DesignPreview = lazy(() => import('./DesignPreview'));
const PlaytestScreen = lazy(() => import('../features/playtest/PlaytestScreen'));
const OperatorTestRooms = lazy(() => import('../features/playtest/OperatorTestRooms'));

export default function LabScreen({ route }: { route: LabRoute }) {
  const preview = route.mode === 'preview';
  const room = preview ? route.returnRoomId : route.roomId;
  const designHref = room ? `${labPreviewPath}?room=${encodeURIComponent(room)}` : labPreviewPath;
  const playHref = room ? labRoomPath(room) : labRoomsPath;

  return <>
    <header className="lab-toolbar lab-header">
      <h1>Lab</h1>
      <nav aria-label="Lab modes">
        <a href={designHref} aria-current={preview ? 'page' : undefined}>Design Preview</a>
        <a href={playHref} aria-current={preview ? undefined : 'page'}>Play Both Seats</a>
      </nav>
    </header>
    <Suspense fallback={<main className="lab-toolbar" role="status">Loading Lab…</main>}>
      {route.mode === 'preview' ? <DesignPreview />
        : route.roomId ? <PlaytestScreen roomId={route.roomId} /> : <OperatorTestRooms />}
    </Suspense>
  </>;
}
