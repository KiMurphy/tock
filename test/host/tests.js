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
const run = (cmd) => ({ execution: { commandLine: { value: cmd } } });
const evs = () => sent.filter((m) => m.type === 'event' && /testStart|pass|fail|broke|fixed/.test(m.name)).map((m) => m.name + (m.wasFailing !== undefined ? '(wasFailing ' + m.wasFailing + ')' : '')).join(', ');
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-5', robot: 1 });
  fire('ts', run('npm test')); fire('t', Object.assign(run('npm test'), { exitCode: 0 }));
  fire('ts', run('npm test')); fire('t', Object.assign(run('npm test'), { exitCode: 1 }));
  fire('ts', run('npm test')); fire('t', Object.assign(run('npm test'), { exitCode: 1 }));
  fire('ts', run('git status'));
  fire('ts', run('npm test')); fire('t', Object.assign(run('npm test'), { exitCode: 0 }));
  console.log(evs());
  console.log(logs.filter((l) => /npm test|git status/.test(l)).join('\n'));
  process.exit(0);
})();
