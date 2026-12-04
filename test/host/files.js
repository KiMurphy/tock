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
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  const pct = () => { const st = ctx.workspaceState.get('workshop.state'); const b = st.builds[st.current]; return Math.round(Math.min(1, b.prog / 0.8) * 100) + '% built'; };
  let k = 0;
  for (const [id, robot, points] of [['BUG-1', 0, 1], ['STORY-1', 1, null], ['STORY-2', 1, 13]]) {
    wv.r({ type: 'startTicket', id, robot, points });
    const doc = { uri: U(`/w/src/fix${k}.ts`), isDirty: true };
    fire('edit', { document: doc, contentChanges: [{ text: 'x', range: { start: { line: 1 }, end: { line: 1 } } }] });
    const afterOne = pct();
    for (let i = 0; i < 13; i++) disk(`/w/src/t${k}/file${i}.ts`);
    await wait(7500); skew += 200000; await wait(3200); k++;
    console.log(`${id}${points ? ' (' + points + ' pts)' : ''}: after you edit 1 file ${afterOne}, after an agent edits 13 files ${pct()}`);
  }
  process.exit(0);
})();
