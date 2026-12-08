const Module = require('module'); const logs = [], sent = []; const L = {};
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
let provider; let head = { name: 'feature/BUG-1', commit: 'a' }; const rl = [];
let conflicts = [];
const commits = { b: { parents: ['a'], authorEmail: 'ki@me.com' }, m1: { parents: ['b', 'x'], authorEmail: 'ki@me.com' }, p1: { parents: ['m1'], authorEmail: 'sam@team.com' }, m2: { parents: ['p1', 'y'], authorEmail: 'ki@me.com' }, c: { parents: ['m2'], authorEmail: 'Ki@Me.com' } };
const repo = { rootUri: { fsPath: require('path').join(require('os').tmpdir(), 'tock-merge-test') }, state: { get HEAD() { return head; }, get mergeChanges() { return conflicts; }, onDidChange: (f) => { rl.push(f); return { dispose() {} }; } },
  getRefs: async () => [{ type: 0, name: 'develop' }], getCommit: async (h) => commits[h], getConfig: async (k) => (k === 'user.email' ? 'ki@me.com' : '') };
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
const fsx = require('fs'), gitDir = require('path').join(repo.rootUri.fsPath, '.git');
fsx.mkdirSync(gitDir, { recursive: true }); try { fsx.unlinkSync(require('path').join(gitDir, 'MERGE_HEAD')); } catch (_) {}
const go = async (commit, c) => { head = { name: head.name, commit }; conflicts = c || []; rl.forEach((f) => f()); await tick(); };
const evs = () => sent.filter((m) => m.type === 'event').map((m) => m.name + (m.pull ? '(pull)' : ''));
setTimeout(async () => {
  wv.r({ type: 'ready' }); wv.r({ type: 'wound' });
  wv.r({ type: 'startTicket', id: 'BUG-1', robot: 0 });
  sent.length = 0; await go('a', [{}]); console.log('conflicts already there when VS Code opened:', evs().join(',') || 'nothing');
  await go('a', []); sent.length = 0;
  sent.length = 0; await go('b'); console.log('your commit:', evs().join(','));
  sent.length = 0; await go('m1'); console.log('clean merge:', evs().join(','));
  sent.length = 0; await go('p1'); console.log('pull of a teammate\'s commit:', evs().join(','));
  sent.length = 0; await go('p1', [{}, {}]); console.log('conflict starts:', evs().join(','));
  sent.length = 0; await go('p1', [{}]); console.log('one file sorted:', evs().join(',') || 'nothing');
  sent.length = 0; await go('m2', []); console.log('resolved and committed:', evs().join(','));
  sent.length = 0; await go('m2', [{}]); fsx.writeFileSync(require('path').join(gitDir, 'MERGE_HEAD'), 'x'); await go('m2', []); console.log('another, resolved before committing:', evs().join(','));
  fsx.unlinkSync(require('path').join(gitDir, 'MERGE_HEAD'));
  sent.length = 0; await go('m2', [{}]); await go('m2', []); console.log('another, then git merge --abort:', evs().join(','));
  sent.length = 0; await go('c'); console.log('your commit again (email in other case):', evs().join(','));
  console.log(logs.filter((l) => /Git:/.test(l)).join('\n'));
  process.exit(0);
}, 50);
