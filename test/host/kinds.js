// What kind of run each command is, and which commits get a remark
const Module = require('module');
const vscode = { window: { state: { focused: true } }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
const { kindOf, noteFor } = require(require('path').join(__dirname, '..', '..', 'extension.js'))._test;
const cmds = ['npm run build', 'npm: build', 'pnpm build', 'npx tsc', 'tsc --watch', 'vite build', 'vite', 'npm run dev', 'npm start', 'npm test', 'npm ci && npm run build', 'cargo build --release', 'cargo run', 'dotnet build', 'dotnet watch', 'make', 'next build', 'next dev', 'npm install', 'git status', 'npx vsce package', 'docker compose up', 'uvicorn app:app --reload', 'python manage.py runserver', 'npm run dev:test', 'NODE_ENV=test npm start', 'npm run start:mock', 'npm run mock', 'vite --mode test', 'npm run build:test', 'npm run test:e2e', 'npx vitest', 'npx json-server db.json', 'gradle test', 'npm run serial-build', 'pnpm -r build', 'yarn workspace web build', 'npm run bundle', 'npm run build:watch', 'npm rebuild', 'build task Serial', 'cmake --build build', 'bundle install', 'git checkout build-fix'];
console.log('kinds: ' + cmds.map((c) => c + '=' + kindOf(c)).join(' | '));
console.log('notes: ' + [noteFor('tidy', 10, 400), noteFor('tidy', 300, 400), noteFor('x'.repeat(450), 3, 1), noteFor('fix', 3, 1)].join(','));
