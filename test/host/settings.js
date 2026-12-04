const SETTINGS = {
  ticketTypes: [{ name: 'User Story', robot: 'story' }, { name: 'Task', robot: 'subtask' }, { name: 'Bug', robot: 'bug' }],
  points: ['S=2', 'M=3', 'L=5'],
  ticketPattern: '\\d+',
  branchPrefixes: { feature: 'User Story', bugfix: 'bug', hotfix: 'Bug' },
};
const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const repoCbs = [];
const repo = { rootUri: { fsPath: '/w' }, state: { HEAD: { name: 'develop', commit: 'a1', ahead: 0, behind: 0, upstream: undefined }, refs: [], onDidChange: (f) => { repoCbs.push(f); return { dispose() {} }; } } };
const gitApi = { repositories: [repo], onDidOpenRepository: () => ({ dispose() {} }) };
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => (k in SETTINGS ? SETTINGS[k] : d) }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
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
const st = () => ctx.workspaceState.get('workshop.state');
const lastTS = () => sent.filter((m) => m.type === 'ticketState').pop();
const desc = (id) => { const b = st().builds[id]; return `${id}: kind "${b.kind}", robot ${b.type}, points ${b.points} (${b.pointsLabel})`; };
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  const ts = lastTS();
  console.log('bar gets kinds:', ts.kinds.map((k) => k.name + '->' + k.robot).join(', '), '| points:', ts.points.map((p) => p.label + '=' + p.value).join(', '));
  wv.r({ type: 'startTicket', id: '4521', kind: 1, robot: 5, points: 3 }); console.log('from the bar:', desc('4521'));
  set({ name: 'feature/4610-new-meter', commit: 'c1' }); console.log('branch feature/4610-new-meter ->', desc('4610'));
  set({ name: 'hotfix/4700-tariff', commit: 'c2' }); console.log('branch hotfix/4700-tariff ->', desc('4700'));
  set({ name: 'bugfix/4750-x', commit: 'c3' }); console.log('branch bugfix/4750-x ->', desc('4750'));
  set({ name: 'misc/4800', commit: 'c4' }); console.log('branch misc/4800 ->', desc('4800'));
  wv.r({ type: 'editTicket', id: '4521', kind: 2, robot: 0, points: 5 }); console.log('edited:', desc('4521'));
  wv.r({ type: 'startTicket', id: '4900', kind: 0, robot: 1, points: 8 }); console.log('points not on the scale ignored:', desc('4900'));
  const t2 = lastTS(); console.log('dropdown shows:', t2.tickets.map((t) => t.id + ' · ' + t.type).join(' | '));
  console.log(logs.filter((l) => /New ticket|Edited/.test(l)).join('\n'));
  process.exit(0);
})();
