import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Two environments (.claude/rules/testing.md):
// - node: shared, domain, application, infrastructure/local/sqlite
// - jsdom: ui, plus shared/domain/application again to prove they run in a browser-like environment
export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/shared/**/*.test.ts',
            'src/domain/**/*.test.ts',
            'src/application/**/*.test.ts',
            'src/infrastructure/local/sqlite/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'browser-env',
          environment: 'jsdom',
          include: [
            'src/shared/**/*.test.ts',
            'src/domain/**/*.test.ts',
            'src/application/**/*.test.ts',
            'src/ui/**/*.test.{ts,tsx}',
          ],
          setupFiles: ['src/ui/testing/setup.ts'],
        },
      },
    ],
  },
});
