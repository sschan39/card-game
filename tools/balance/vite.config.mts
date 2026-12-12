import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  ssr: { noExternal: ['@card-game/engine', '@card-game/protocol'] },
  build: {
    ssr: 'tools/balance/cli.ts',
    outDir: 'build/balance',
    emptyOutDir: true,
    target: 'node20',
    rolldownOptions: { output: { format: 'cjs', entryFileNames: 'balance.cjs' } },
  },
});
