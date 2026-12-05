export const labPreviewPath = '/lab';
export const labRoomsPath = '/lab/play';

const roomIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type LabRoute =
  | { mode: 'preview'; returnRoomId?: string }
  | { mode: 'play'; roomId?: string };

export function labRoomPath(roomId: string) {
  return `${labRoomsPath}/${roomId}`;
}

export function resolveLabRoute(pathname: string, search: string): LabRoute | undefined {
  const path = pathname.replace(/\/$/, '');
  if (path === labPreviewPath || path === '/ui-lab') {
    const room = new URLSearchParams(search).get('room');
    return room && roomIdPattern.test(room) ? { mode: 'preview', returnRoomId: room } : { mode: 'preview' };
  }
  if (path === labRoomsPath || path === '/play/test-rooms') return { mode: 'play' };
  const roomId = /^\/(?:lab\/play|play\/test)\/([^/]+)$/.exec(path)?.[1];
  if (roomId && roomIdPattern.test(roomId)) return { mode: 'play', roomId };
}
