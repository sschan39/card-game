import { vi } from 'vitest';

// Substitute only the authored data. Keep production loading, parsing, factories,
// token validation and match creation under test, including relative imports.
vi.mock('../../apps/server/src/catalog/cards/manifest.generated', async () =>
  ({ default: (await import('../fixtures/catalog/cards.json')).default }));
vi.mock('../../apps/server/src/catalog/tokens/manifest.generated', async () =>
  ({ default: (await import('../fixtures/catalog/tokens.json')).default }));
