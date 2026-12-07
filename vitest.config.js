import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    // Ignore the committed versioned backup folders (Momentum-Planner-v2.8.x …)
    // so stale copies never run alongside the real suite.
    exclude: ['**/node_modules/**', 'Momentum-Planner-v2.8.*/**'],
  },
});
