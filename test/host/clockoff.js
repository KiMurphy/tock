const Module = require('module'); const sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider;
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('ts') }, commands: { registerCommand: () => ({ dispose() {} }) }, extensions: { getExtension: () => null },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
const init = () => sent.filter((m) => m.type === 'init').pop();
(async () => {
  wv.r({ type: 'ready' }); console.log('first open of the day: awake', init().awake, '| clockedOff', init().clockedOff);
  wv.r({ type: 'wound' }); await new Promise((r) => setTimeout(r, 50));
  wv.r({ type: 'slept' }); await new Promise((r) => setTimeout(r, 50));
  wv.r({ type: 'ready' }); console.log('panel reopened after clocking off: awake', init().awake, '| clockedOff', init().clockedOff, '(so no good morning)');
  await ctx.globalState.update('workshop.sleptDay', '2000-01-01');
  wv.r({ type: 'ready' }); console.log('next day: clockedOff', init().clockedOff, '(good morning again)');
  process.exit(0);
})();
