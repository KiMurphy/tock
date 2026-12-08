const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; let head = { name: 'develop', commit: 'a' }; const rl = [];
const repo = { state: { get HEAD() { return head; }, onDidChange: (f) => { rl.push(f); return { dispose() {} }; } }, getRefs: async () => [{ type: 0, name: 'develop' }] };
const vscode = { window: { state: { focused: true }, activeTextEditor: undefined, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => ({ copilotBurstChars: 250, breakMinutes: 50, mainBranches: ['develop'], testCommandPattern: 'test', latitude: 55.8, longitude: -4.2 }[k] ?? d) }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('taskS') }, commands: { registerCommand: () => ({ dispose() {} }) },
  extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: [repo], onDidOpenRepository: on('r') }) } }) },
  Uri: { joinPath: () => ({}) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
global.fetch = async () => { throw new Error('x'); };
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
ext.activate(ctx);
const wv = { set html(h) {}, cspSource: '', asWebviewUri: () => '', onDidReceiveMessage: (f) => { wv.r = f; }, postMessage: (m) => { sent.push(m); return Promise.resolve(); } };
provider.resolveWebviewView({ webview: wv, onDidDispose() {} });
const tick = () => new Promise((r) => setTimeout(r, 10)); // commits are checked (whose? a merge?) before they count
setTimeout(async () => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  wv.r({ type: 'startTicket', id: 'BUG-1', robot: 0 });
  for (const c of ['b', 'c']) { head = { name: 'develop', commit: c }; rl.forEach((f) => f()); await tick(); }
  wv.r({ type: 'startTicket', id: 'STORY-1', robot: 1 });
  for (const c of ['d', 'e']) { head = { name: 'develop', commit: c }; rl.forEach((f) => f()); await tick(); }
  console.log(logs.filter((l) => /commit|New ticket/.test(l)).join('\n'));
  process.exit(0);
}, 50);
