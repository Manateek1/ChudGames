import { bindings, defineConfig, exports } from 'cf/config';

const name = 'chudgames-fortlite';
export default defineConfig({
  worker: {
    name,
    entrypoint: './worker.ts',
    compatibilityDate: '2026-05-01',
    workersDev: true,
    env: { ROOMS: bindings.durableObject({ worker: name, exportName: 'FortLiteRoom' }) },
    exports: { FortLiteRoom: exports.durableObject({ storage: 'sqlite' }) }
  }
});
