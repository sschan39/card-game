import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './socket'; // Register handlers; App owns the Play/Home connection lifecycle.
import { resolvePublicRoute } from '@card-game/browser-session';
import { getStoredRoomId } from './session';
import { setPageRouteToken, installSmoothScroll } from '@card-game/ui';
import { resolveLabRoute } from './ui-lab/routes';

const LabScreen = React.lazy(() => import('./ui-lab/LabScreen'));

/* The route token is written here, in the module body, so it lands before the
   first paint: the page's own artwork (`html[data-route='…'] body`) is therefore
   requested by the first frame instead of by a post-paint effect. Without this the
   fade-in used to start over a flat colour and the picture appeared halfway
   through — the flicker this change removes. App keeps the token in step when the
   route changes without a document load (a room id arriving via replaceState). */
const { pathname, search } = window.location;
const lab = resolveLabRoute(pathname, search);
const initial = resolvePublicRoute(pathname, search, getStoredRoomId());
if (lab) document.title = 'Card Game Lab';
setPageRouteToken(lab ? 'room' : initial.kind === 'home' ? 'home' : initial.kind === 'room' ? 'room' : 'play');
/* Inertial wheel scrolling for the whole document; internal scroll areas stay native. */
installSmoothScroll();



ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {lab ? <React.Suspense fallback={<main role="status">Loading Lab…</main>}>
      <LabScreen route={lab} />
    </React.Suspense> : <App />}
  </React.StrictMode>,
);
