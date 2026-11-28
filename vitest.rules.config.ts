import { defineConfig } from 'vitest/config';

// Security-rules tests; run with `npm run test:rules` (starts the Firestore emulator).
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20000, fileParallelism: false },
});
