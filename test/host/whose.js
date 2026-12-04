const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const repoCbs = [];
const repo = { rootUri: { fsPath: '/w' }, state: { HEAD: { name: 'feat/ENG-5-x', commit: 'a1', ahead: 0, behind: 0, upstream: undefined }, refs: [], onDidChange: (f) => { repoCbs.push(f); return { dispose() {} }; } } };
const gitApi = { repositories: [repo], onDidOpenRepository: () => ({ dispose() {} }) };
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), onDidStartTerminalShellExecution: on('ts'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: () => ({ dispose() {} }) },
  extensions: { getExtension: (id) => (id === 'vscode.git' ? { isActive: true, exports: { getAPI: () => gitApi } } : null) },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
const set = (h) => { Object.assign(repo.state.HEAD, h); repoCbs.forEach((f) => f()); };
const pushes = () => sent.filter((m) => m.type === 'event' && m.name === 'pushed').length + ' pushed, ' + sent.filter((m) => m.type === 'nudgeDone').length + ' nudges';
const fire = (n, e) => (L[n] || []).forEach((f) => f(e));
const execOf = (cmd, out) => ({ commandLine: { value: cmd }, read: async function* () { yield out; } });
const runTests = async (out, code) => { const ex = execOf('npm test', out); fire('ts', { execution: ex }); await new Promise((r) => setTimeout(r, 50)); fire('t', { execution: ex, exitCode: code }); await new Promise((r) => setTimeout(r, 200)); };
const last = () => { const e = sent.filter((m) => m.type === 'event' && /broke|notMine/.test(m.name)).pop(); return e ? e.name : '-'; };
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-5', robot: 1 });
  await new Promise((r) => setTimeout(r, 4500));
  const doc = { uri: { scheme: 'file', path: '/w/src/meter.ts', toString: () => 'file:///w/src/meter.ts' }, isDirty: true };
  fire('edit', { document: doc, contentChanges: [{ text: 'x', range: { start: { line: 1 }, end: { line: 1 } } }] });
  const JEST_OTHER = '\x1b[31m FAIL \x1b[39m src/billing/invoice.test.ts\n  ● invoice › totals\nTests: 1 failed, 40 passed';
  const JEST_MINE = ' FAIL  src/meter.test.ts\n FAIL  src/billing/invoice.test.ts\nTests: 2 failed';
  const PYTEST_OTHER = 'FAILED tests/test_tariffs.py::test_peak - AssertionError\n1 failed, 12 passed';
  await runTests(JEST_OTHER, 1);  console.log("someone else's jest test fails:", last());
  await runTests(JEST_MINE, 1);   console.log('your meter.test.ts fails too:   ', last());
  await runTests(JEST_OTHER, 1);  console.log('back to just theirs:            ', last());
  await runTests(PYTEST_OTHER, 1); console.log('a different test newly fails:   ', last());
  await runTests('Error: something odd', 1); console.log("can't tell which failed:        ", last());
  console.log(logs.filter((l) => /Tests failing/.test(l)).join('\n'));
  process.exit(0);
})();
