// Layer dependency rules: .claude/rules/architecture.md §2.
// Every restriction here is enforced by `npm run lint`; a violation fails the lint.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const TAURI = { group: ['@tauri-apps/*'], message: 'Tauri is allowed only under src/infrastructure/local/tauri.' };
const REACT = { group: ['react', 'react-dom', 'react-dom/*', 'react-router-dom'], message: 'React is allowed only in src/ui and src/main.tsx.' };
const SQLITE_DRIVERS = { group: ['node:sqlite', 'better-sqlite3', 'sqlite3'], message: 'SQLite drivers are allowed only in infrastructure/local/sqlite/testing.' };
const NODE_APIS = { group: ['node:*', 'fs', 'path', 'os', 'child_process', 'process'], message: 'Node.js APIs are not allowed in portable layers.' };

const layer = (...names) => names.map((n) => ({ group: [`**/${n}`, `**/${n}/**`], message: `Importing the ${n} layer is not allowed here.` }));

const restrict = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
});

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules', 'src-tauri'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      // `const { extra: _x, ...entity } = summary` drops computed fields from a summary.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['src/shared/**'],
    rules: restrict(TAURI, REACT, SQLITE_DRIVERS, NODE_APIS, ...layer('domain', 'application', 'ports', 'infrastructure', 'ui')),
  },
  {
    files: ['src/domain/**'],
    rules: restrict(TAURI, REACT, SQLITE_DRIVERS, NODE_APIS, ...layer('application', 'ports', 'infrastructure', 'ui')),
  },
  {
    files: ['src/ports/**'],
    rules: restrict(TAURI, REACT, SQLITE_DRIVERS, NODE_APIS, ...layer('application', 'infrastructure', 'ui')),
  },
  {
    files: ['src/application/**'],
    rules: restrict(TAURI, REACT, SQLITE_DRIVERS, NODE_APIS, ...layer('infrastructure', 'ui')),
  },
  {
    files: ['src/infrastructure/local/sqlite/**'],
    ignores: ['src/infrastructure/local/sqlite/testing/**', 'src/infrastructure/local/sqlite/**/*.test.ts'],
    rules: restrict(TAURI, REACT, SQLITE_DRIVERS, ...layer('ui')),
  },
  {
    files: ['src/infrastructure/local/tauri/**'],
    rules: restrict(REACT, SQLITE_DRIVERS, ...layer('ui')),
  },
  {
    files: ['src/ui/**'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...restrict(TAURI, SQLITE_DRIVERS, NODE_APIS, ...layer('infrastructure')),
    },
  },
  {
    // window.__TAURI__ access belongs to the Tauri adapter only.
    files: ['src/**'],
    ignores: ['src/infrastructure/local/tauri/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "MemberExpression[property.name=/^__TAURI/]", message: 'Tauri globals are allowed only under src/infrastructure/local/tauri.' },
      ],
    },
  },
);
