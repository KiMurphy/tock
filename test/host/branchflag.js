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
const run = (cmd) => ({ execution: { commandLine: { value: cmd } } });
const evs = () => sent.filter((m) => m.type === 'event' && /testStart|pass|fail|broke|fixed/.test(m.name)).map((m) => m.name + (m.wasFailing !== undefined ? '(wasFailing ' + m.wasFailing + ')' : '')).join(', ');
const U = (p) => ({ scheme: 'file', fsPath: p, path: p, toString: () => 'file://' + p });
const doc = { uri: U('/w/src/a.ts'), isDirty: true };
const type = (txt) => fire('edit', { document: doc, contentChanges: [{ text: txt || 'x', range: { start: { line: 3 }, end: { line: 3 } } }] });
const flags = () => sent.filter((m) => m.type === 'event' && m.name === 'branchFlag').map((m) => m.branch === null ? 'back' : m.branch + (m.bang ? '!' : '')).join(', ');
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-5', robot: 1 });
  set({ name: 'develop' }); skew += 10000; console.log('checkout develop:', flags() || 'nothing');
  type(); type(); console.log('edit on develop:', flags());
  set({ name: 'main' }); skew += 10000; type(); console.log('then main:', flags());
  set({ name: 'feat/ENG-5-x' }); console.log('back to the ticket:', flags());
  // a repo where everyone works on main: start a ticket from the bar there and it stays up, edits and all
  set({ name: 'main' }); skew += 10000; type(); type();
  sent.length = 0;
  wv.r({ type: 'startTicket', id: 'ENG-7', robot: 1 });
  skew += 10000; type(); type();
  console.log('ticket from the bar on main, then editing:', flags() || 'nothing');
  sent.length = 0;
  set({ name: 'hotfix/payments-down' }); set({ name: 'main' });
  console.log('hotfix events:', sent.filter((m) => m.type === 'event' && m.name === 'hotfix').map((m) => m.on).join(', '));
  // a second repo opens mid-session on develop (VS Code noticed it when a file in it was touched): editing your own repo doesn't count as editing on develop
  set({ name: 'feat/ENG-5-x' }); skew += 10000;
  sent.length = 0;
  if (openCb) openCb(other);
  skew += 10000; type(); type();
  console.log('second repo on develop, editing yours:', flags() || 'nothing');
  // done, then back editing on the same branch (review changes): it comes back in, but not straight away
  set({ name: 'feat/ENG-9-review' }); skew += 10000;
  wv.r({ type: 'ticketDone' });
  sent.length = 0; skew += 20000; type(); type();
  const ev = () => sent.filter((m) => m.type === 'event' && m.name === 'recall').length;
  console.log('editing just after done:', ev() ? 'reopened (too soon)' : 'stays done');
  skew += 60000; type(); type();
  console.log('editing a while after done:', ev() ? 'reopened' : 'stays done (wrong)');
  process.exit(0);
})();
