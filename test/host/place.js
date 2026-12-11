process.env.TZ = 'America/New_York'; // for the time-zone fallback
// First-run town question and "Set your town": answers are scripted, the geocoder is faked.
const S = {}; const Module = require('module'); const L = {}; const msgs = []; let answers = [];
const on = (n) => (fn) => { (L[n] ||= []).push(fn); return { dispose() {} }; };
const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } }; };
const next = (kind, text) => { msgs.push(`${kind}: ${text}`); return Promise.resolve(answers.shift()); };
const vscode = { window: { state: { focused: true }, registerWebviewViewProvider: () => ({ dispose() {} }), createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }), onDidChangeWindowState: on('w'), onDidEndTerminalShellExecution: on('t'),
    showInformationMessage: (t) => next('info', t), showWarningMessage: (t) => next('warn', t), showInputBox: (o) => next('ask', o.title), showQuickPick: (items) => next('pick', items.map((i) => `${i.label} (${i.description})`).join(' | ')).then((a) => items.find((i) => i.label + ' (' + i.description + ')' === a)) },
  workspace: { getConfiguration: (sec) => sec === 'workshop' ? { get: () => undefined } : { get: (k, d) => (k in S ? S[k] : d), inspect: (k) => ({ globalValue: S[k] }), update: async (k, v) => { S[k] = v; } },
    onDidChangeTextDocument: on('edit'), onDidChangeConfiguration: on('c'), createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, dispose() {} }) },
  tasks: { onDidEndTaskProcess: on('task'), onDidStartTaskProcess: on('ts') }, commands: { registerCommand: (id, f) => { L['cmd:' + id] = f; return { dispose() {} }; }, executeCommand() {} }, extensions: { getExtension: () => null },
  languages: { getDiagnostics: () => [] }, DiagnosticSeverity: { Error: 0 }, Uri: { joinPath: () => ({}) }, TextDocumentChangeReason: { Undo: 1, Redo: 2 }, ConfigurationTarget: { Global: 1 } };
const o = Module._load; Module._load = function (r, ...a) { return r === 'vscode' ? vscode : o.call(this, r, ...a); };
let geo = () => ({ results: [] });
global.fetch = async (url) => { if (url.includes('geocoding')) { const r = geo(url); if (r instanceof Error) throw r; return { json: async () => r }; } throw new Error('no weather here'); };
const realTimeout = setTimeout; global.setTimeout = (f, ms) => realTimeout(f, ms === 4000 || ms === 90000 ? 0 : ms); // don't wait for the first-run question (4s, or 90s on a fresh install when the panel's not opened for the welcome)
const ext = require(require('path').join(__dirname, '..', '..', 'extension.js'));
const ctx = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
const wait = (ms) => new Promise((r) => realTimeout(r, ms));
(async () => {
  // 1. first run, Leeds: asks, looks it up, picks from several, saves it, says he'll keep the Scots to himself
  answers = ['Set my location', 'Leeds', 'Leeds (England, United Kingdom)'];
  geo = () => ({ results: [{ name: 'Leeds', admin1: 'England', country: 'United Kingdom', latitude: 53.79648, longitude: -1.54785 }, { name: 'Leeds', admin1: 'Alabama', country: 'United States', latitude: 33.548, longitude: -86.544 }] });
  ext.activate(ctx); await wait(50);
  console.log('first run:', msgs.join(' / '));
  console.log('saved:', S.latitude, S.longitude, '| asked again?', ctx.globalState.get('tock.placeAsked') ? 'no' : 'yes');
  // 2. a second start doesn't ask again
  msgs.length = 0; ext.activate(ctx); await wait(50); console.log('second start asks:', msgs.length ? msgs.join(' / ') : 'nothing');
  // 3. Set your town: Inverness, one match, straight in, speaks Scots
  msgs.length = 0; answers = ['Inverness']; geo = () => ({ results: [{ name: 'Inverness', admin1: 'Scotland', country: 'United Kingdom', latitude: 57.4791, longitude: -4.2240 }] });
  await L['cmd:tock.setPlace'](); console.log('Inverness:', msgs.join(' / '), '|', S.latitude, S.longitude);
  // 4. a town that doesn't exist, then give up
  msgs.length = 0; answers = ['Nowheresville', undefined]; geo = () => ({});
  await L['cmd:tock.setPlace'](); console.log('not found:', msgs.join(' / '), '| unchanged', S.latitude);
  // 4b. not found, then the time-zone city instead
  msgs.length = 0; answers = ['Nowheresville', 'Use New York'];
  geo = (url) => (url.includes('New%20York') ? { results: [{ name: 'New York', admin1: 'New York', country: 'United States', latitude: 40.71427, longitude: -74.00597 }] } : {});
  await L['cmd:tock.setPlace'](); console.log('time-zone fallback:', msgs.join(' / '), '|', S.latitude, S.longitude);
  // 4c. not found, skip: asked how he should talk instead
  msgs.length = 0; answers = ['Nowheresville', 'Skip', 'Plain English']; geo = () => ({});
  await L['cmd:tock.setPlace'](); console.log('skipped:', msgs.join(' / '), '| dialogue', S.dialogue);
  // 5. offline
  msgs.length = 0; answers = ['Paris', undefined]; geo = () => new Error('offline');
  await L['cmd:tock.setPlace'](); console.log('offline:', msgs.join(' / '));
  // 6. someone who already set a latitude by hand is never asked
  for (const k of Object.keys(S)) delete S[k]; S.latitude = 51.5; msgs.length = 0;
  const ctx2 = { subscriptions: [], workspaceState: store(), globalState: store(), extensionUri: {} };
  ext.activate(ctx2); await wait(50); console.log('already set by hand, asks:', msgs.length ? msgs.join(' / ') : 'nothing');
  process.exit(0);
})();
