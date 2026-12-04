const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const repoCbs = [];
const repo = { rootUri: { fsPath: '/w' }, state: { HEAD: { name: 'feat/ENG-5-x', commit: 'a1', ahead: 0, behind: 0, upstream: undefined }, refs: [], onDidChange: (f) => { repoCbs.push(f); return { dispose() {} }; } } };
const gitApi = { repositories: [repo], onDidOpenRepository: () => ({ dispose() {} }) };
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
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
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  set({ commit: 'a2', ahead: 0 });                                   console.log('commit, no remote yet:', pushes());
  set({ upstream: { remote: 'origin', name: 'feat/ENG-5-x' } });     console.log('first push of branch:', pushes());
  skew += 200000;
  set({ commit: 'a3', ahead: 1 });                                   console.log('another commit:', pushes());
  set({ behind: 2 }); set({ behind: 0, commit: 'b1' });              console.log('pull:', pushes());
  set({ ahead: 1, commit: 'b2' });
  set({ ahead: 0 });                                                 console.log('push from a terminal:', pushes());
  console.log(logs.filter((l) => /push/i.test(l)).join('\n'));
  process.exit(0);
})();
