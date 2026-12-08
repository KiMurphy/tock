const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const fire = (n, e) => (L[n] || []).forEach((f) => f(e));
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const watchers = [];
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), onDidStartTerminalShellExecution: on('ts'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'),
    createFileSystemWatcher: () => { const w = { ch: [], cr: [], onDidChange: (f) => w.ch.push(f), onDidCreate: (f) => w.cr.push(f), dispose() {} }; watchers.push(w); return w; } },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: () => ({ dispose() {} }) }, extensions: { getExtension: () => null },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
const U = (p) => ({ scheme: 'file', fsPath: p, toString: () => 'file://' + p });
const disk = (p) => watchers[0].ch.forEach((f) => f(U(p)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fireR = (n, cmd, code) => (L[n] || []).forEach((f) => f({ execution: { commandLine: { value: cmd } }, exitCode: code }));
const evs = () => sent.filter((m) => m.type === 'event' && /testStart|pass|fail|broke|notMine|install|agent/.test(m.name)).map((m) => m.name + (m.ok !== undefined ? '(' + (m.ok ? 'ok' : 'failed') + ')' : '')).join(', ');
(async () => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-9', robot: 1 });
  // two Playwright runs in two terminals, writing screenshots and traces as they go
  fireR('ts', 'npx playwright test --project=chromium'); fireR('ts', 'npx playwright test --project=firefox');
  for (let i = 0; i < 12; i++) { disk(`/w/test-results/run-${i}/trace.zip`); disk(`/w/tests/__screens__/shot${i}.png`); }
  await wait(5000);
  fireR('t', 'npx playwright test --project=chromium', 0);
  await wait(1700);
  console.log('after one of two runs:', evs());
  fireR('t', 'npx playwright test --project=firefox', 1);
  await wait(1700);
  console.log('two test runs:', evs());
  sent.length = 0;
  // installs: Playwright's browsers, then pip pulling in pytest, which fails
  fireR('ts', 'npx playwright install'); for (let i = 0; i < 6; i++) disk(`/w/.browsers/b${i}.bin`);
  await wait(4600);
  fireR('t', 'npx playwright install', 0);
  fireR('ts', 'pip install pytest'); fireR('t', 'pip install pytest', 1);
  await wait(500);
  console.log('installs:', evs());
  console.log('agent seen:', logs.some((l) => /Agent:/.test(l)) ? 'yes (wrong)' : 'no');
  console.log(logs.filter((l) => /parcels/.test(l)).join('\n'));
  process.exit(0);
})();
