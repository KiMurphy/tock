// Which lines of a running app's output count as it falling over
const Module = require('module');
const vscode = { window: { state: { focused: true } }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
const { crashIn } = require(require('path').join(__dirname, '..', '..', 'extension.js'))._test;
const cases = {
  node: "Uncaught TypeError: Cannot read properties of null (reading 'x')",
  plainType: "TypeError: Cannot read properties of undefined (reading 'map')\n    at App (App.tsx:12)",
  promise: 'UnhandledPromiseRejectionWarning: Error: boom',
  java: 'Exception in thread "main" java.lang.NullPointerException',
  python: 'Traceback (most recent call last):\n  File "app.py", line 3',
  rust: "thread 'main' panicked at src/main.rs:4:5",
  go: 'panic: runtime error: invalid memory address or nil pointer dereference',
  vite: '[vite] Internal server error: Failed to resolve import',
  webpack: 'Failed to compile.',
  fine1: 'VITE v5.0.0  ready in 300 ms',
  fine2: 'GET /api/users 200 12ms',
  fine3: 'Compiled successfully!',
  fine4: 'error handling middleware registered',
};
console.log('crash: ' + Object.entries(cases).map(([k, v]) => k + '=' + (crashIn(v) ? 'yes' : 'no')).join(' '));
