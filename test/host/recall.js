const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider;
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: () => ({ dispose() {} }) }, extensions: { getExtension: () => null },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}), parse: (s) => ({ toString: () => s }) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
for (const id of ['A-1', 'A-2', 'A-3', 'A-4', 'A-5', 'A-6']) { wv.r({ type: 'startTicket', id, robot: 0 }); wv.r({ type: 'ticketDone' }); }
let ts = sent.filter((m) => m.type === 'ticketState').pop();
console.log('done list (newest first, max 5):', ts.done.map((d) => d.id).join(','));
wv.r({ type: 'switchTo', id: 'A-4' });
ts = sent.filter((m) => m.type === 'ticketState').pop();
const ev = sent.filter((m) => m.type === 'event').pop();
console.log('event:', ev.name, 'prog', ev.prog, '| current', ts.current, '| done now', ts.done.map((d) => d.id).join(','));
console.log('outside:', JSON.stringify(ctx.workspaceState.get('workshop.state').outside));
console.log(logs.filter((l) => /reopened/.test(l)).join('\n'));
process.exit(0);
