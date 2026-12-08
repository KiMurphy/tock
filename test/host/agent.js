const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const fire = (n, e) => (L[n] || []).forEach((f) => f(e));
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const watchers = [];
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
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
(async () => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-9', robot: 1 });
  // you type in one file and save it: not an agent
  const doc = { uri: U('/w/src/mine.ts'), isDirty: true };
  fire('edit', { document: doc, contentChanges: [{ text: 'x', range: { start: { line: 1 }, end: { line: 1 } } }] });
  disk('/w/src/mine.ts');
  disk('/w/node_modules/x/index.js'); disk('/w/dist/app.js');
  await wait(7500);
  console.log('after your own save + build output:', logs.filter((l) => /Agent/.test(l)).length ? 'AGENT (wrong)' : 'no agent (right)');
  // an agent writes 13 files
  for (let i = 0; i < 13; i++) disk(`/w/src/feature/file${i}.ts`);
  await wait(7500);
  const ev = sent.filter((m) => m.type === 'event' && m.name === 'agent').map((m) => m.on);
  const act = sent.filter((m) => m.type === 'activity').map((m) => m.level);
  console.log('agent events:', ev.join(','), '| activity levels sent:', act.join(','));
  console.log(logs.filter((l) => /Agent|Activity/.test(l)).join('\n'));
  // an agent writing into the open file doesn't end it; you typing there does
  const open = { uri: U('/w/src/feature/file1.ts'), isDirty: true };
  fire('edit', { document: open, contentChanges: [{ text: 'const a = 1;\nconst b = 2;\n', range: { start: { line: 1 }, end: { line: 1 } } }] });
  vscode.window.activeTextEditor = { document: open };
  fire('edit', { document: open, contentChanges: [{ text: 'const c = 3;\n', range: { start: { line: 4 }, end: { line: 4 } } }] });
  console.log('agent writing in the open file:', logs.some((l) => /typing again/.test(l)) ? 'ended (wrong)' : 'still on');
  fire('edit', { document: open, contentChanges: [{ text: 'x', range: { start: { line: 2 }, end: { line: 2 } } }] });
  fire('edit', { document: open, contentChanges: [{ text: 'y', range: { start: { line: 2 }, end: { line: 2 } } }] });
  console.log('you typing:', logs.some((l) => /typing again/.test(l)) ? 'ended' : 'still on (wrong)');
  // a checkout: files change right after a branch switch -> ignored
  skew += 120000; await wait(5000);
  const before = sent.filter((m) => m.type === 'event' && m.name === 'agent').length;
  disk('/w/.git/index'); disk('/w/.git/HEAD');
  for (let i = 0; i < 20; i++) disk(`/w/src/other/f${i}.ts`);
  await wait(4600);
  console.log('a checkout git reported late:', sent.filter((m) => m.type === 'event' && m.name === 'agent').length > before ? 'agent (wrong)' : 'no agent');
  process.exit(0);
})();
