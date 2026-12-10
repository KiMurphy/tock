const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const fire = (n, e) => (L[n] || []).forEach((f) => f(e));
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; const diags = {};
const vscode = { window: { state: { focused: true }, activeTextEditor: undefined, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => ({ breakMinutes: 50, mainBranches: ['develop'], testCommandPattern: 'test', latitude: 55.8, longitude: -4.2 }[k] ?? d) }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: () => ({ dispose() {} }) }, extensions: { getExtension: () => null },
  languages: { getDiagnostics: (u) => diags[u.toString()] || [] }, DiagnosticSeverity: { Error: 0, Warning: 1 },
  Uri: { joinPath: () => ({ path: 'x' }), parse: (s) => ({ toString: () => s }) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
const E = (line, code, source, msg) => ({ severity: 0, code, source, message: msg || 'm' + code, range: { start: { line } } });
const U = 'file:///me.ts', doc = { uri: { scheme: 'file', toString: () => U }, isDirty: true };
const edit = (line, text) => fire('edit', { document: doc, contentChanges: [{ text, range: { start: { line }, end: { line } } }] });
const ev = () => sent.filter((m) => m.type === 'event' && /broke|fixed|wobble|steady/.test(m.name)).map((m) => m.name).join(',');
const tick = () => { skew += 3000; ext.__tick ? ext.__tick() : null; };
(async () => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' }); wv.r({ type: 'startTicket', id: 'ENG-1', robot: 1 });
  diags[U] = [E(50, 2322, 'ts', 'old type error')];           // already there before editing
  edit(10, 'foo(');                                            // you type on line 10
  diags[U].push(E(10, 1005, 'ts', "')' expected."));          // syntax error on your line
  diags[U].push(E(11, 2345, 'ts', 'type error near you'));     // strict type error
  diags[U].push(E(80, 1005, 'ts', 'syntax elsewhere'));        // not your line
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(3200); console.log('right after typing (should be nothing):', ev() || '-');
  skew += 20000; await wait(3200); console.log('paused 15s+:', ev());
  skew += 50000; await wait(3200); console.log('still there 45s later:', ev());
  diags[U] = diags[U].filter((d) => d.code !== 1005 || d.range.start.line !== 10);
  await wait(3200); console.log('syntax error fixed:', ev());
  console.log(logs.filter((l) => /blows|together|wobble|spark|settles/.test(l)).join('\n'));
  process.exit(0);
})();
