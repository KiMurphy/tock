const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const repoCbs = [];
const repo = { rootUri: { fsPath: '/w' }, state: { HEAD: { name: 'feat/ENG-5-x', commit: 'a1', ahead: 0, behind: 0, upstream: undefined }, refs: [], onDidChange: (f) => { repoCbs.push(f); return { dispose() {} }; } } };
let openCb = null;
const other = { rootUri: { fsPath: '/other', toString: () => 'file:///other' }, state: { HEAD: { name: 'develop', commit: 'o1', ahead: 0 }, mergeChanges: [], onDidChange: () => ({ dispose() {} }) }, getConfig: async () => '', getCommit: async () => ({ parents: ['a'], authorEmail: '' }) };
const gitApi = { repositories: [repo], onDidOpenRepository: (cb) => { openCb = cb; return { dispose() {} }; }, getRepository: (uri) => (String(uri.fsPath || '').startsWith('/other') ? other : repo) };
const vscode = { window: { state: { focused: true }, activeTextEditor: null, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), onDidStartTerminalShellExecution: on('ts'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => (k === 'mainBranches' ? ['main', 'master', 'develop'] : d) }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: (id, f) => { (global.cmds ||= {})[id] = f; return { dispose() {} }; } }, env: { openExternal: async (u) => { global.opened = String(u); } }, version: '1.99.0',
  extensions: { getExtension: (id) => (id === 'vscode.git' ? { isActive: true, exports: { getAPI: () => gitApi } } : id === 'kimurphy.tock-the-tinkerer' ? { packageJSON: { version: '9.9.9' } } : null) },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}), parse: (s) => s }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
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
const run = (cmd) => ({ execution: { commandLine: { value: cmd } } });
const evs = () => sent.filter((m) => m.type === 'event' && /testStart|pass|fail|broke|fixed/.test(m.name)).map((m) => m.name + (m.wasFailing !== undefined ? '(wasFailing ' + m.wasFailing + ')' : '')).join(', ');
const U = (p) => ({ scheme: 'file', fsPath: p, path: p, toString: () => 'file://' + p });
const doc = { uri: U('/w/src/a.ts'), isDirty: true };
const type = (txt) => fire('edit', { document: doc, contentChanges: [{ text: txt || 'x', range: { start: { line: 3 }, end: { line: 3 } } }] });
const flags = () => sent.filter((m) => m.type === 'event' && m.name === 'branchFlag').map((m) => m.branch === null ? 'back' : m.branch).join(', ');
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' });
  for (let i = 0; i < 200; i++) logs.push('');
  await global.cmds['tock.reportProblem']();
  const u = global.opened || '';
  const body = decodeURIComponent(u.split('body=')[1] || '');
  console.log('opens:', u.startsWith('https://github.com/KiMurphy/tock/issues/new?body=') ? 'a new GitHub issue' : 'something else: ' + u.slice(0, 60));
  console.log('has versions:', /Tock 9\.9\.9/.test(body) && /VS Code 1\.99\.0/.test(body));
  console.log('has the log:', /Git: /.test(body));
  console.log('fits a link:', u.length < 8000);
  process.exit(0);
})();
