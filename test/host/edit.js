const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; let head = { name: 'develop', commit: 'a' }; const rl = []; let branches = ['develop', 'meter-fix', 'feat/PGT-7000-x'];
const repo = { state: { get HEAD() { return head; }, onDidChange: (f) => { rl.push(f); return { dispose() {} }; } }, getRefs: async () => branches.map((n) => ({ type: 0, name: n })) };
const vscode = { window: { state: { focused: true }, activeTextEditor: undefined, registerWebviewViewProvider: (i, p) => { provider = p; return { dispose() {} }; }, createOutputChannel: () => ({ appendLine: (l) => logs.push(l), show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'), showInformationMessage() {} },
  workspace: { getConfiguration: () => ({ get: (k, d) => ({ copilotBurstChars: 250, breakMinutes: 50, mainBranches: ['develop', 'main'], testCommandPattern: 'test', latitude: 55.8, longitude: -4.2 }[k] ?? d) }), onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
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
const go = (name) => { head = { name, commit: head.commit }; rl.forEach((f) => f()); };
setTimeout(() => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  go('meter-fix');                                        // no ID: bench left alone
  wv.r({ type: 'startTicket', id: 'PGT-5546', robot: 5 }); // typed on that branch: paired
  go('develop');                                          // main: bench left alone
  go('feat/PGT-7000-x');                                  // ID in name: switches
  go('meter-fix');                                        // paired: back to PGT-5546
  wv.r({ type: 'switchTo', id: 'PGT-7000' });             // from the dropdown
  wv.r({ type: 'editTicket', id: 'PGT-7000', robot: 0, points: 1 }); // branch guessed story; it's a 1-point bug
  setTimeout(() => {
    const all = sent.filter((m) => m.type === 'ticketState');
    all.forEach((m, i) => console.log(i, m.current, m.tickets.map((t) => t.id).join(',')));
    const ts = all.pop();
    console.log('stored:', JSON.stringify(ctx.workspaceState.get('workshop.state')));
    console.log('dropdown:', ts.tickets.map((t) => `${t.label} · ${t.type}`).join(' | '), '| current', ts.current);
    console.log(logs.filter((l) => /Edited|done/.test(l)).join('\n')); console.log('events:', sent.filter((m) => m.type === 'event').map((m) => m.name).join(','));
    process.exit(0);
  }, 50);
}, 50);
