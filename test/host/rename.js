const S = {}, OLD = {}; /* OLD: settings under the old 'workshop' name */ const Module = require('module'); const sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider;
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: (sec) => sec === 'workshop' ? { get: (k, d) => (k in OLD ? OLD[k] : d) } : { get: (k, d) => (k in S ? S[k] : d), inspect: (k) => ({ globalValue: S[k] }) }, onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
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
  const v = () => { wv.r({ type: 'ready' }); return sent.filter((m) => m.type === 'init').pop().scots; };
  Object.assign(S, { latitude: 55.86, longitude: -4.25 }); console.log('Glasgow:', v() ? 'Scottish' : 'plain');
  Object.assign(S, { latitude: 51.5, longitude: -0.12 }); console.log('London:', v() ? 'Scottish' : 'plain');
  Object.assign(S, { dialogue: 'scottish' }); console.log('London, set to scottish:', v() ? 'Scottish' : 'plain');
  Object.assign(S, { latitude: 55.86, longitude: -4.25, dialogue: 'plain' }); console.log('Glasgow, set to plain:', v() ? 'Scottish' : 'plain');
  // the rename: an old workshop.dialogue still counts until tock.dialogue is set
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, { latitude: 55.86, longitude: -4.25 }); Object.assign(OLD, { dialogue: 'plain' });
  console.log('Glasgow, old workshop.dialogue plain:', v() ? 'Scottish' : 'plain');
  Object.assign(S, { dialogue: 'scottish' }); console.log('then tock.dialogue scottish:', v() ? 'Scottish' : 'plain');
  process.exit(0);
})();
