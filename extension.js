// Tock the Tinkerer — extension host side.
//
// Two halves talk to each other:
//   extension.js (this file) runs inside VS Code. It can see your edits, git,
//     the terminal and the network, but it can't draw anything.
//   media/scene.js runs inside a webview (a sandboxed mini web page). It draws
//     the workshop, but it can't see VS Code at all.
// They talk by posting messages. This file works out *what is happening*;
// the scene decides *how that looks*.
//
// Everything it notices is written to Output → Tock, so you can see why
// he did (or didn't) react to something.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const TICK_MS = 3000;          // how often we re-assess activity
const EDIT_WINDOW_MS = 45000;  // activity is measured over this rolling window
// ---------- team settings: ticket IDs, branch names, kinds of job, points ----------
// The five robots. Each kind of job in settings is drawn as one of these.
const ROBOT_KEYS = { bug: 0, story: 1, spike: 3, chore: 4, subtask: 5 };
const DEFAULT_KINDS = [['Story', 'story'], ['Bug', 'bug'], ['Subtask', 'subtask'], ['Spike', 'spike'], ['Chore', 'chore']];
const DEFAULT_PREFIXES = { feat: 'story', feature: 'story', story: 'story', fix: 'bug', bug: 'bug', bugfix: 'bug', hotfix: 'bug', spike: 'spike', research: 'spike', poc: 'spike', explore: 'spike', chore: 'chore', debt: 'chore', refactor: 'chore', cleanup: 'chore', tidy: 'chore', subtask: 'subtask', 'sub-task': 'subtask' };
// Your team's kinds of job, in the order the bar shows them: [{ name, robot }]
function kinds() {
  const raw = cfg().get('ticketTypes');
  const list = (Array.isArray(raw) ? raw : [])
    .map((k) => ({ name: String((k && k.name) || '').trim().slice(0, 24), robot: ROBOT_KEYS[String((k && k.robot) || '').toLowerCase()] }))
    .filter((k) => k.name && k.robot !== undefined);
  return list.length ? list : DEFAULT_KINDS.map(([name, r]) => ({ name, robot: ROBOT_KEYS[r] }));
}
const isSpike = (b) => /spike|discovery|research|investigat/i.test(kindName(b)); // a look-into-it ticket: he puts the disco into discovery
const kindName = (b) => (b && b.kind) || ((kinds().find((k) => k.robot === b.type) || {}).name) || TYPE_LABELS[b.type] || 'Story';
// The points scale: numbers (1, 2, 3, 5...) or labels with a size ("M=3"). Empty means no points.
function pointsScale() {
  const raw = cfg().get('points');
  const arr = Array.isArray(raw) ? raw : [1, 2, 3, 5, 8, 13];
  return arr.map((p) => {
    if (typeof p === 'number') return { label: String(p), value: p };
    const m = /^\s*([^=]+?)\s*=\s*([\d.]+)\s*$/.exec(String(p));
    if (m) return { label: m[1], value: +m[2] };
    const n = Number(p);
    return Number.isFinite(n) ? { label: String(p).trim(), value: n } : null;
  }).filter((p) => p && p.value > 0).slice(0, 12);
}
const pointsFor = (v) => pointsScale().find((p) => p.value === Number(v)) || null;
const ptsText = (b) => (b.points ? ` (${b.pointsLabel || b.points}${/^\d+(\.\d+)?$/.test(String(b.pointsLabel || b.points)) ? ' points' : ''})` : '');
// How ticket IDs look, for spotting them in branch names
function ticketRe() {
  try { return new RegExp(cfg().get('ticketPattern') || '[A-Z][A-Z0-9]+-\\d+'); } catch (_) { return /[A-Z][A-Z0-9]+-\d+/; }
}
const TYPE_NAMES = ['beetle-bot (bug)', 'walker (story)', 'wheelie (task)', 'flyer (spike)', 'sweeper (chore)', 'tiny walker (subtask)'];
const TYPE_KEYS = ['bug', 'story', 'task', 'spike', 'chore', 'subtask'];
const TYPE_LABELS = ['Bug', 'Story', 'Task', 'Spike', 'Chore', 'Subtask'];
const DEFAULT_HOURS = { story: 4, bug: 0.75, subtask: 1.5, spike: 2, chore: 1, task: 2 };
// How many commits each kind of job usually takes: each commit moves the robot
// on by roughly its share, so a one-line bug fix and a commit nearly finishes it.
const EXPECTED_COMMITS = { story: 6, bug: 1.5, subtask: 2, spike: 2, chore: 1.5, task: 3 };
function commitsFor(type, points) {
  if (points > 0) return Math.max(1, points * 1.5);
  return EXPECTED_COMMITS[TYPE_KEYS[type]] || 3;
}

// Roughly how many files each kind of job touches: each new file changed on a
// ticket (by you or an agent) moves the robot on by its share. A one-point bug
// is basically built after a file or two; a story needs a fair few.
const EXPECTED_FILES = { story: 8, bug: 2, subtask: 3, spike: 3, chore: 2, task: 4 };
function filesFor(type, points) {
  if (points > 0) return Math.max(1.5, points * 1.5);
  return EXPECTED_FILES[TYPE_KEYS[type]] || 4;
}
// A file changed for the current ticket: the first time, it counts towards the robot.
// Returns the new progress, or null if it didn't count.
function touchFile(uri) {
  const s = getState(), b = currentBuild(s);
  if (!b) return null;
  b.files = b.files || [];
  if (b.files.includes(uri)) return null;
  b.files.push(uri);
  if (b.files.length > 300) b.files = b.files.slice(-300);
  const share = Math.min(0.6, 0.8 / filesFor(b.type, b.points));
  b.prog = Math.min(0.98, b.prog + (1 - b.prog) * share);
  setState(s);
  send({ type: 'progress', prog: b.prog });
  return b.prog;
}
const builtPct = (p) => Math.round(Math.min(1, p / 0.8) * 100);

// Roughly how many hours of hands-on work a robot takes: story points if you
// gave them, otherwise by the kind of job.
function hoursFor(type, points) {
  if (points > 0) return points * Math.max(0.1, cfg().get('hoursPerPoint', 1));
  const table = Object.assign({}, DEFAULT_HOURS, cfg().get('hoursPerType') || {});
  return Math.max(0.25, Number(table[TYPE_KEYS[type]]) || 4);
}

let ctx;
let view = null;
let out;

// rolling activity data
let edits = [];
let editedUris = new Map(); // files you've changed this session (address -> uri); only their errors count
const baseline = new Map(); // errors each file already had when you first edited it
const touched = new Map();  // the lines you've changed in each file
let lastEditAt = 0, broken = false, testsFailing = false, testsMine = false, buildFailing = false;
let focused = vscode.window.state.focused;
let unfocusedSince = focused ? 0 : Date.now();
let highSince = 0;
let workingSince = 0;
let focusMs = 0;
let asked = false;
let lastBranchChange = 0;
let lastSent = { level: -1, away: null, heat: -1 };
let override = null;
let saveCounter = 0;
let wasAwake = false;

let weather = null;
let sun = null;

// Settings live under "tock". Anything still set under the old "workshop" name (from before the rename) is used
// until the same setting is set under "tock".
const cfg = () => {
  const now = vscode.workspace.getConfiguration('tock'), old = vscode.workspace.getConfiguration('workshop');
  return {
    get(k, d) {
      const i = now.inspect ? now.inspect(k) : null;
      if (i && [i.globalValue, i.workspaceValue, i.workspaceFolderValue].some((v) => v !== undefined)) return now.get(k, d);
      const v = old.get(k);
      return v !== undefined ? v : now.get(k, d);
    },
  };
};
const today = () => new Date().toDateString();
// The working-day times were renamed (Wind-down time, Finishing time); anyone who set the old ones keeps them.
// Motion: Tock's own setting if you've picked one, otherwise VS Code's Reduce Motion (on/off), otherwise the
// system's reduce-motion preference, which the panel reads for itself ('auto').
function motionMode() {
  const own = cfg().get('motion', 'auto');
  if (own && own !== 'auto') return own;
  const vs = vscode.workspace.getConfiguration('workbench').get('reduceMotion', 'auto');
  return vs === 'on' ? 'calm' : vs === 'off' ? 'full' : 'auto';
}
function hourSetting(key, oldKey) {
  const set = (conf, k) => { const i = conf.inspect ? conf.inspect(k) : null; return i && [i.globalValue, i.workspaceValue, i.workspaceFolderValue].find((v) => v !== undefined); };
  const tock = vscode.workspace.getConfiguration('tock'), old = vscode.workspace.getConfiguration('workshop');
  return set(tock, key) || set(tock, oldKey) || set(old, oldKey) || tock.get(key);
}
// The first-day tip in the bar (click the kettle for a tea break, the clock to clock off): gone once you've
// used each, or after the first day.
function tipSeen(which) { const k = 'tock.tipSeen.' + which; if (!ctx.globalState.get(k)) { ctx.globalState.update(k, true).then(() => updateStatus()); } }
function showTip() {
  const first = ctx.globalState.get('tock.firstSeen');
  if (first && Date.now() - first > 24 * 3600e3) return false;
  return !(ctx.globalState.get('tock.tipSeen.kettle') && ctx.globalState.get('tock.tipSeen.clock'));
}

const recentLog = []; // the last lines of the log, for a bug report
function log(msg) {
  const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
  out.appendLine(`[${time}] ${msg}`);
  recentLog.push(`[${time}] ${msg}`); if (recentLog.length > 60) recentLog.shift();
}

// "Tock: Report a problem": a new GitHub issue with the versions and the recent log filled in. Nothing is sent
// anywhere: it opens in your browser and you read it, edit it, and decide whether to post it.
async function reportProblem() {
  const ext = vscode.extensions.getExtension('kimurphy.tock-the-tinkerer');
  const version = ext ? ext.packageJSON.version : '?';
  const os = require('os');
  const facts = [`- Tock ${version}`, `- VS Code ${vscode.version}`, `- ${os.type()} ${os.release()} (${process.arch})`, `- Motion: ${motionMode()}, chattiness: ${chattiness()}, dialogue: ${scottishVoice() ? 'Scottish' : 'plain'}`].join('\n');
  const head = `**What happened?**\n\n\n**What did you expect?**\n\n\n**Versions**\n${facts}\n\n**Recent log** (check it before posting: it can include branch, file and ticket names)\n\n`;
  // GitHub's new-issue links top out at about 8,000 characters: keep as much of the latest log as fits
  const base = 'https://github.com/KiMurphy/tock/issues/new?body=';
  let lines = recentLog.slice(-40), body;
  do { body = head + '```\n' + lines.join('\n') + '\n```\n'; lines = lines.slice(1); } while (encodeURIComponent(body).length + base.length > 7600 && lines.length);
  await vscode.env.openExternal(vscode.Uri.parse(base + encodeURIComponent(body)));
  log('Opened a bug report in your browser (nothing has been posted)');
}

// ---------- persisted state ----------
// Builds are keyed by ticket code (or branch name if there's no code) and
// stored per workspace. Being awake is global: you wind him once a day.
function getState() {
  const s = ctx.workspaceState.get('workshop.state', null) || {};
  return { builds: s.builds || {}, current: s.current || null, outside: s.outside || [], branchMap: s.branchMap || {}, done: s.done || [], flagBranch: s.flagBranch || undefined, quietOn: s.quietOn || undefined };
}
function setState(s) { updateStatus(s); return ctx.workspaceState.update('workshop.state', s); }
const isAwake = () => ctx.globalState.get('workshop.awakeDay') === today();
const crateList = (s) => Object.entries(s.builds).filter(([k]) => k !== s.current).map(([, b]) => b.type);
const isMain = (name) => (cfg().get('mainBranches') || []).includes(name);
// On develop/main/master (and not working a ticket there on purpose): the branch goes up on the board, plain, so
// you can see where you are. The "!" (and the kettle's remark) waits for your first edit there: see flagBranchIfMain.
const baseShown = (s, name) => (name && isMain(name) && s.quietOn !== name ? name : null);
const currentBuild = (s) => (s.current && s.builds[s.current]) || null;

// Tells the ticket bar under the scene what's on the bench.
function updateStatus(s) {
  s = s || getState();
  const b = currentBuild(s);
  const ks = kinds();
  const kindIndex = (t) => { const n = kindName(t); const i = ks.findIndex((k) => k.name === n); return i >= 0 ? i : Math.max(0, ks.findIndex((k) => k.robot === t.type)); };
  const tickets = Object.entries(s.builds).map(([id, t]) => ({
    id, label: t.label || id, type: kindName(t), kind: kindIndex(t), robot: t.type, points: t.points || null,
  }));
  const done = (s.done || []).slice().reverse().map((t) => ({ id: t.id, label: t.label || t.id, type: kindName(t), robot: t.type }));
  send({ type: 'ticketState', label: b ? (b.label || s.current) : null, current: s.current, tickets, done, awake: isAwake(),
    lastKind: Math.min(ks.length - 1, ctx.globalState.get('workshop.lastKind', 0)), kinds: ks, points: pointsScale(), tip: showTip() });
}

// ---------- talking to the scene ----------
function send(msg) { if (view) view.webview.postMessage(msg); }
// Note: extra fields go first so they can never overwrite `type`.
function sendEvent(name, extra) { countFor(name, extra || {}); send(Object.assign({}, extra || {}, { type: 'event', name })); }
// Today's tally, for the blackboard: what got done, counted as it happens, across all your windows. Starts fresh each day.
const TALLY_OF = { ship: 'shipped', commit: 'commits', pushed: 'pushes', pass: 'testsPassed', fixed: 'fixed' };
function countFor(name, extra) {
  const key = name === 'buildDone' ? (extra.ok ? 'buildsPassed' : null) : TALLY_OF[name];
  if (key) bump(key);
}
function tallyToday() { const t = ctx.globalState.get('tock.tally'); return t && t.day === today() ? t : { day: today(), counts: {} }; }
function bump(key) { const t = tallyToday(); t.counts[key] = (t.counts[key] || 0) + 1; ctx.globalState.update('tock.tally', t); }

function buildMsg(b) { return b ? { type: b.type, prog: b.prog, label: b.label || null } : null; }

function sendInit() {
  const s = getState();
  // brand new to him (not just new to this version): the grand opening, once
  const welcome = !ctx.globalState.get('tock.welcomed') && !ctx.globalState.get('tock.firstSeen') && !ctx.globalState.get('workshop.everWound');
  if (welcome) welcomePending = true;
  send({
    type: 'init',
    welcome,
    awake: isAwake(),
    seen: !!ctx.globalState.get('workshop.everWound'),
    scots: scottishVoice(),
    textSize: cfg().get('textSize', 'medium'),
    talk: chattiness(),
    clockedOff: ctx.globalState.get('workshop.sleptDay') === today(), // asleep because you clocked off today, not because it's a new morning
    build: buildMsg(currentBuild(s)),
    crate: crateList(s),
    outside: s.outside,
    flagBranch: s.flagBranch || null,
    baseBranch: s.flagBranch ? null : baseShown(s, currentBranch),
    hotfix: isHotfix(currentBranch),
    broken,
    weather,
    sun,
  });
  lastSent = { level: -1, away: null, heat: -1 };
  const toMins = (v, d) => { const mm = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return mm ? +mm[1] * 60 + +mm[2] : d; };
  send({ type: 'motion', mode: motionMode() });
  send({ type: 'hours', coreEnd: toMins(hourSetting('windDownTime', 'coreHoursEnd'), 960), lateAfter: toMins(hourSetting('finishingTime', 'lateAfter'), 1050) });
}

function onMessage(m) {
  switch (m && m.type) {
    case 'ready': log('Tock panel opened'); sendInit(); updateStatus(); break;
    case 'welcomed': log('First run: the grand opening played'); ctx.globalState.update('tock.welcomed', true); welcomePending = false; if (placeAskWaiting) { placeAskWaiting = false; askPlaceNow(1500); } break;
    case 'startTicket': {
      const id = String(m.id || '').trim();
      if (!/^\S{1,20}$/.test(id)) break;
      const ks = kinds();
      const k = ks[m.kind] || ks.find((x) => x.robot === m.robot) || ks[0];
      ctx.globalState.update('workshop.lastKind', ks.indexOf(k));
      const pt = pointsFor(m.points);
      setCurrent(id, { type: k.robot, kind: k.name, label: id, wake: true, points: pt ? pt.value : null, pointsLabel: pt ? pt.label : null, fromBar: !getState().builds[id] }); // pair only when it's a new ticket
      break;
    }
    case 'switchTo': {
      const s = getState();
      if (m.id && (s.builds[m.id] || (s.done || []).some((d) => d.id === m.id))) setCurrent(m.id, { wake: true }); // switching doesn't re-pair the branch
      break;
    }
    case 'editTicket': {
      const s = getState();
      const b = s.builds[m.id];
      if (!b) break;
      const ks = kinds();
      const k = ks[m.kind] || ks.find((x) => x.robot === m.robot) || { name: kindName(b), robot: b.type };
      const pt = pointsFor(m.points);
      const robot = k.robot, points = pt ? pt.value : null;
      const changedType = robot !== b.type;
      b.type = robot; b.kind = k.name; b.points = points; b.pointsLabel = pt ? pt.label : null;
      b.hours = hoursFor(robot, points); b.commits = commitsFor(robot, points);
      setState(s);
      log(`Edited ${b.label || m.id}: now ${k.name}, a ${TYPE_NAMES[robot]}, about ${Math.round(b.hours * 10) / 10}h of work${ptsText(b)}`);
      if (changedType) sendEvent(m.id === s.current ? 'retype' : 'crate', { robot, crate: crateList(s) });
      break;
    }
    case 'ticketDone': shipCurrent(); break;
    case 'clockOffClicked': tipSeen('clock'); clockOff(); break;
    case 'tallyAsk': send({ type: 'tally', counts: tallyToday().counts }); break;
    case 'teaBreak': bump('teas'); tipSeen('kettle'); focusMs = 0; asked = false; log('Tea break taken'); sendEvent('breakTaken', { wake: true }); break;
    case 'wound': ctx.globalState.update('workshop.everWound', true); wasAwake = true; ctx.globalState.update('workshop.awakeDay', today()).then(() => updateStatus()); log('Wound up for the day'); break;
    case 'slept': wasAwake = false; ctx.globalState.update('workshop.sleptDay', today()); ctx.globalState.update('workshop.awakeDay', null).then(() => updateStatus()); log('He has wound down and gone to sleep'); break;
    case 'breakTaken': bump('teas'); tipSeen('kettle'); focusMs = 0; asked = false; log('Tea break taken'); break;
    case 'menu': showMenu(); break;
  }
}

class WorkshopView {
  resolveWebviewView(webviewView) {
    view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, 'media')],
    };
    webviewView.webview.html = html(webviewView.webview);
    webviewView.webview.onDidReceiveMessage(onMessage);
    webviewView.onDidDispose(() => { view = null; });
    // hidden (another panel tab in front, or VS Code minimised): he stops drawing until you can see him again
    if (webviewView.onDidChangeVisibility) webviewView.onDidChangeVisibility(() => send({ type: 'visible', on: webviewView.visible }));
  }
}

function html(webview) {
  const nonce = [...Array(32)].map(() => Math.random().toString(36)[2]).join('');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, 'media', 'scene.js'));
  const barScript = webview.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, 'media', 'bar.js'));
  return `<!DOCTYPE html>
<html><head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#241913}
body{display:flex;flex-direction:column}
#stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center}
#bar{flex:none;display:flex;flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;align-items:center;gap:8px;padding:6px 8px;background:var(--vscode-panel-background,#1e1e1e);border-top:1px solid var(--vscode-panel-border,#333);font-family:var(--vscode-font-family,system-ui,sans-serif);font-size:var(--vscode-font-size,13px);color:var(--vscode-foreground,#ccc)}
#bar [hidden]{display:none!important}
.b-row{display:flex;flex-wrap:nowrap;align-items:center;gap:6px}
.b-end{margin-left:auto}
.b-tip{margin-left:auto;min-width:0;flex:0 1000 auto;overflow:hidden;text-overflow:ellipsis}
#bar .b-row{flex-shrink:0}
@keyframes b-nudge{0%,100%{box-shadow:0 0 0 0 transparent}50%{box-shadow:0 0 0 3px var(--vscode-focusBorder,#3794ff)}}
#bar #b-done.nudge{animation:b-nudge 1.4s ease-in-out infinite}
.b-hint{opacity:.8}
.b-label strong{font-family:var(--vscode-editor-font-family,monospace)}
#bar input,#bar select{font:inherit;color:var(--vscode-input-foreground,#ccc);background:var(--vscode-input-background,#3c3c3c);border:1px solid var(--vscode-input-border,transparent);border-radius:2px;padding:3px 6px;min-height:24px}
#bar input{width:9em;min-width:5em}
#bar #b-pts{min-width:4.2em}
#bar #b-pick{max-width:22em}
.b-label{opacity:.8}
#bar input:focus,#bar select:focus,.b-btn:focus-visible{outline:1px solid var(--vscode-focusBorder,#007fd4);outline-offset:-1px}
.b-btn{font:inherit;color:var(--vscode-button-foreground,#fff);background:var(--vscode-button-background,#0e639c);border:none;border-radius:2px;padding:4px 10px;min-height:24px;cursor:pointer}
.b-btn:hover{background:var(--vscode-button-hoverBackground,#1177bb)}
.b-sec{color:var(--vscode-button-secondaryForeground,#fff);background:var(--vscode-button-secondaryBackground,#3a3d41)}
.b-sec:hover{background:var(--vscode-button-secondaryHoverBackground,#45494e)}
.b-err{color:var(--vscode-errorForeground,#f48771)}
#wrap{position:relative}
canvas{width:100%;height:100%;display:block;image-rendering:pixelated;cursor:pointer}
.bub{position:absolute;font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;line-height:1.4;background:#f3ead2;color:#2b2233;border:2px solid #2b2233;padding:4px 7px;max-width:58%;pointer-events:none;opacity:0;transition:opacity .25s;transform:translate(-50%,-100%)}
#kb{transform:translate(0,-100%)}
#bb::before,#bb::after,#kb::before,#kb::after{content:'';position:absolute;top:100%;width:0;height:0;border-style:solid;border-color:transparent}#bb::before{left:calc(var(--tx,50%) - 11px);border-width:9px 0 0 11px;border-top-color:#2b2233}#bb::after{left:calc(var(--tx,50%) - 8px);border-width:5px 0 0 6px;border-top-color:#f3ead2}#kb::before{left:var(--tx,14px);border-width:9px 11px 0 0;border-top-color:#2b2233}#kb::after{left:calc(var(--tx,14px) + 2px);border-width:5px 6px 0 0;border-top-color:#f3ead2}
#mb::before,#mb::after,#rb::before,#rb::after{content:'';position:absolute;top:100%;width:0;height:0;border-style:solid;border-color:transparent}#mb[data-side=r]::before,#rb[data-side=r]::before{left:calc(var(--tx,50%) - 11px);border-width:9px 0 0 11px;border-top-color:#2b2233}#mb[data-side=r]::after,#rb[data-side=r]::after{left:calc(var(--tx,50%) - 8px);border-width:5px 0 0 6px;border-top-color:#f3ead2}#mb[data-side=l]::before,#rb[data-side=l]::before{left:var(--tx,50%);border-width:9px 11px 0 0;border-top-color:#2b2233}#mb[data-side=l]::after,#rb[data-side=l]::after{left:calc(var(--tx,50%) + 2px);border-width:5px 6px 0 0;border-top-color:#f3ead2}
</style>
</head><body>
<div id="stage"><div id="wrap"><canvas id="w" width="160" height="100"></canvas><div id="bb" class="bub"></div><div id="kb" class="bub"></div></div></div>
<div id="bar"></div>
<script nonce="${nonce}" src="${script}"></script>
<script nonce="${nonce}" src="${barScript}"></script>
</body></html>`;
}

// ---------- tickets ----------
// The kind of job a branch name suggests, from its prefix (feat/, fix/...). Each prefix maps to a
// robot (story, bug...) or to one of your kinds of job by name. No match: the first kind in the list.
function kindForBranch(name) {
  const ks = kinds();
  const raw = cfg().get('branchPrefixes');
  const map = raw && typeof raw === 'object' && Object.keys(raw).length ? raw : DEFAULT_PREFIXES;
  for (const [prefix, what] of Object.entries(map)) {
    const esc = String(prefix).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    if (!new RegExp(`(^|/)${esc}[/_-]`, 'i').test(name)) continue;
    const w = String(what).toLowerCase();
    const byName = ks.find((k) => k.name.toLowerCase() === w);
    if (byName) return byName;
    if (ROBOT_KEYS[w] !== undefined) return ks.find((k) => k.robot === ROBOT_KEYS[w]) || { name: TYPE_LABELS[ROBOT_KEYS[w]], robot: ROBOT_KEYS[w] };
  }
  return ks[0];
}

// Make `id` the ticket on the bench. Creates it if new, restores it if seen before.
let currentBranch = null;
function setCurrent(id, opts) {
  const s = getState();
  // a ticket started from the bar on develop/main/master: you mean to work on it there (a repo where everyone
  // works on main, say), so the ticket goes up on the board and stays, until you leave that branch
  const unflag = !!(opts.fromBar && (s.flagBranch || baseShown(s, currentBranch)));
  if (unflag) delete s.flagBranch;
  if (opts.fromBar && currentBranch && isMain(currentBranch)) s.quietOn = currentBranch;
  const sameTicket = () => { if (unflag) { setState(s); sendEvent('branchFlag', { branch: null }); } };
  if (opts.fromBar && currentBranch && !isMain(currentBranch) && !ticketRe().test(currentBranch) && s.branchMap[currentBranch] !== id) {
    s.branchMap[currentBranch] = id;
    log(`Paired branch ${currentBranch} with ${id}: checking it out will bring this ticket back`);
    if (s.current === id && s.builds[id]) { setState(s); sameTicket(); return; }
  }
  if (s.current === id && s.builds[id]) { sameTicket(); return; }
  const wasDone = !s.builds[id] && (s.done || []).find((d) => d.id === id);
  if (wasDone) {
    s.done = s.done.filter((d) => d.id !== id);
    const { id: _ignored, ...b } = wasDone;
    b.prog = Math.max(b.prog || 0, 0.8); // it was finished, so it comes back looking finished
    s.builds[id] = b;
    const i = (s.outside || []).lastIndexOf(b.type);
    if (i >= 0) s.outside.splice(i, 1);
    s.current = id;
    setState(s);
    log(`${id} reopened: the ${TYPE_NAMES[b.type]} comes back in through the door`);
    sendEvent('recall', { robot: b.type, prog: b.prog, label: b.label || null, crate: crateList(s), wake: !!opts.wake });
    return;
  }
  if (s.builds[id]) {
    s.current = id;
    setState(s);
    log(`Back to ${id}: ${TYPE_NAMES[s.builds[id].type]} comes out of the crate`);
    sendEvent('restore', { robot: s.builds[id].type, prog: s.builds[id].prog, label: s.builds[id].label || null, spike: isSpike(s.builds[id]), crate: crateList(s), wake: !!opts.wake });
    return;
  }
  const hours = hoursFor(opts.type, opts.points);
  s.builds[id] = { type: opts.type, kind: opts.kind || null, prog: 0, label: opts.label || null, branch: opts.branch || null, started: Date.now(), hours, commits: commitsFor(opts.type, opts.points), points: opts.points || null, pointsLabel: opts.pointsLabel || null };
  s.current = id;
  setState(s);
  log(`New ticket ${id}: ${kindName(s.builds[id])}, starting a ${TYPE_NAMES[opts.type]}, about ${Math.round(hours * 10) / 10}h of work${ptsText(s.builds[id])}`);
  sendEvent('startWork', { robot: opts.type, prog: 0, label: opts.label || null, spike: isSpike(s.builds[id]), crate: crateList(s), wake: !!opts.wake });
}

function ship(id, why, wake) {
  const s = getState();
  const b = s.builds[id];
  if (!b) return false;
  delete s.builds[id];
  let paired = null;
  for (const [br, tid] of Object.entries(s.branchMap)) if (tid === id) { paired = br; delete s.branchMap[br]; }
  const wasCurrent = s.current === id;
  if (wasCurrent) s.current = null;
  s.outside = (s.outside || []).concat(b.type).slice(-5);
  s.done = (s.done || []).filter((d) => d.id !== id).concat(Object.assign({ id }, b, { doneAt: Date.now() }, !b.branch && paired ? { branch: paired } : {})).slice(-5);
  setState(s);
  log(`${id} done (${why}): the ${TYPE_NAMES[b.type]} walks out the door`);
  sendEvent('ship', { robot: b.type, fromBench: wasCurrent, crate: crateList(s), wake: !!wake });
  return true;
}

async function startTicketFlow() {
  const code = await vscode.window.showInputBox({
    title: 'Start a ticket',
    prompt: 'Your ticket ID, as your team writes it',
    placeHolder: 'Your ticket ID',
    validateInput: (v) => (/^\S{1,20}$/.test(v.trim()) ? null : 'Enter your ticket ID: no spaces, up to 20 characters'),
  });
  if (!code) return;
  const kind = await vscode.window.showQuickPick(
    [
      { label: 'Story', description: 'walker', type: 1 },
      { label: 'Bug', description: 'beetle-bot', type: 0 },
      { label: 'Subtask', description: 'tiny walker', type: 5 },
      { label: 'Spike', description: 'flyer', type: 3 },
      { label: 'Chore', description: 'sweeper', type: 4 },
    ],
    { title: `What kind of job is ${code.trim()}?` },
  );
  if (!kind) return;
  const id = code.trim();
  setCurrent(id, { type: kind.type, label: id, wake: true });
}

// What's still wrong, if anything: your tests failing, the last build failed, errors in your code
function stillWrong() {
  const w = [];
  if (testsFailing && testsMine) w.push('tests');
  if (buildFailing) w.push('build');
  if (broken || wobbly) w.push('errors');
  return w;
}
function shipCurrent() {
  const s = getState();
  const b = s.current && s.builds[s.current];
  // the first Done on a ticket while something's still failing: he checks in, the kettle says what. Done again ships it.
  const wrong = stillWrong();
  if (b && wrong.length && !b.doneChecked) {
    b.doneChecked = true; setState(s);
    log(`Done on ${s.current}, but ${wrong.map((k) => ({ tests: 'your tests are failing', build: 'the last build failed', errors: 'there are errors in your code' })[k]).join(' and ')}: he checks in first. Done again sends it off anyway.`);
    sendEvent('doneCheck', { wrong, wake: true });
    send({ type: 'doneChecked', id: s.current, wrong });
    return;
  }
  if (!s.current || !ship(s.current, 'marked done', true)) vscode.window.showInformationMessage('Nothing on the bench to send off.');
}

async function showMenu() {
  const s = getState();
  const b = currentBuild(s);
  const items = [
    { label: '$(add) Start a ticket…', run: startTicketFlow },
  ];
  if (b) items.push({ label: `$(check) ${b.label || s.current} is done`, description: 'send the robot off', run: shipCurrent });
  items.push(
    { label: '$(coffee) Tea break', run: () => { focusMs = 0; asked = false; sendEvent('breakTaken', { wake: true }); } },
    { label: '$(debug-stop) Clock off', description: 'he tidies up and winds down for the night', run: clockOff },
    { label: '$(location) Set your location…', description: 'weather, daylight and how he talks', run: setPlace },
    { label: '$(play) Play a test event…', run: demo },
    { label: '$(output) Show what he has noticed', description: 'Output → Tock', run: () => out.show(true) },
    { label: '$(bug) Report a problem', description: 'Opens a GitHub issue with the details filled in', run: () => reportProblem() },
  );
  const p = await vscode.window.showQuickPick(items, { title: 'Tock' });
  if (p) p.run();
}

function clockOff() {
  if (!isAwake()) { vscode.window.showInformationMessage("He's already asleep."); return; }
  log('Clocking off');
  sendEvent('clockOff');
}

// ---------- activity ----------
// VS Code can't tell us "the user is thinking" or "Copilot is working". It can
// tell us when documents change. Everything below is inference from the rhythm
// of those changes. A wrong guess means he hammers for a few seconds when he
// didn't need to, which is fine for a companion.
const oddSchemes = new Set();
// You typing, as opposed to an agent writing into an open file: small changes in the file you have in front of
// you, a couple of them within a few seconds.
let smallTypedAt = 0;
function looksTyped(e, now) {
  const ed = vscode.window.activeTextEditor;
  if (!ed || ed.document !== e.document || !focused) return false;
  if (!e.contentChanges.every((c) => c.text.length <= 2 && !c.text.includes('\n') && (!c.range || c.range.start.line === c.range.end.line))) return false;
  const two = now - smallTypedAt < 3000; smallTypedAt = now; return two;
}
function onEdit(e) {
  const doc = e.document;
  if (!['file', 'untitled', 'vscode-notebook-cell'].includes(doc.uri.scheme)) {
    // not a normal file: say so once per kind, in case an agent shows up this way
    if (e.contentChanges.length && !['output', 'vscode-scm', 'git', 'debug', 'walkThroughSnippet', 'vscode-userdata', 'comment'].includes(doc.uri.scheme) && !oddSchemes.has(doc.uri.scheme)) {
      oddSchemes.add(doc.uri.scheme);
      log(`Edits in a "${doc.uri.scheme}:" document (not counted). If that's Copilot, tell Claude.`);
    }
    return;
  }
  if (!e.contentChanges.length) return;
  // Files reloaded from disk (e.g. after a branch switch) aren't dirty; real edits are.
  if (!doc.isDirty) return;
  if (Date.now() - lastBranchChange < 4000) return;
  const now = Date.now();
  edits.push(now);
  typedAt.set(doc.uri.toString(), now);
  if (doc.uri.scheme === 'file') {
    const p = touchFile(doc.uri.toString());
    if (p !== null) log(`New file for this ticket (${String(doc.uri.path || doc.uri.toString()).split('/').pop()}): the robot is now about ${builtPct(p)}% built`);
  }

  if (looksTyped(e, now) && agentOn) { agentOn = false; agentBurst = 0; agentUntil = 0; agentFiles.clear(); log("Agent: you're typing again, so that run is over"); sendEvent('agent', { on: false }); }
  flagBranchIfMain(doc);
  reopenIfEditingDone(doc);
  const uri = doc.uri.toString();
  // Errors already in a file before you touched it don't count: note them the first time you edit it
  if (!baseline.has(uri)) baseline.set(uri, new Set(errorsIn(doc.uri).map(errKey)));
  editedUris.set(uri, doc.uri);
  // Keep track of which lines you've changed, nudging them along as lines are added or removed above
  let lines = touched.get(uri) || [];
  for (const ch of e.contentChanges) {
    if (!ch.range) continue;
    const start = ch.range.start.line, end = ch.range.end.line, added = (ch.text.match(/\n/g) || []).length;
    const delta = added - (end - start);
    lines = lines.filter((l) => l < start || l > end).map((l) => (l > end ? l + delta : l));
    for (let l = start; l <= start + added; l++) lines.push(l);
  }
  touched.set(uri, Array.from(new Set(lines)).slice(-400));
  lastEditAt = now;
}

const errKey = (d) => `${typeof d.code === 'object' && d.code ? d.code.value : d.code}|${d.message}`;
function errorsIn(uri) {
  try { return vscode.languages.getDiagnostics(uri).filter((d) => d.severity === vscode.DiagnosticSeverity.Error); } catch (_) { return []; }
}
// Type-checker complaints, as opposed to code that's actually broken. TypeScript
// numbers its syntax errors 1000-1999 and its type errors 2000 and up; Python's
// type checkers tag theirs with "report..." rule names.
function isTypeError(d) {
  const src = String(d.source || '').toLowerCase();
  const code = typeof d.code === 'object' && d.code ? d.code.value : d.code;
  if (['ts', 'typescript', 'js', 'javascript'].includes(src)) return Number(code) >= 2000;
  if (['pylance', 'pyright', 'basedpyright'].includes(src)) return /^report/i.test(String(code || ''));
  if (src === 'mypy') return true;
  return false;
}
// The errors that count: new since you started on the file, on or right next to a line
// you've changed, and (unless you turn it off) not just the type checker being strict.
function errorsThatCount() {
  const skipTypes = cfg().get('ignoreTypeErrors', true);
  let n = 0;
  for (const [u, uri] of editedUris) {
    const base = baseline.get(u) || new Set(), lines = touched.get(u) || [];
    for (const d of errorsIn(uri)) {
      if (base.has(errKey(d))) continue;
      if (skipTypes && isTypeError(d)) continue;
      const l = d.range.start.line;
      if (!lines.some((t) => Math.abs(t - l) <= 1)) continue;
      n++;
    }
  }
  return n;
}

// Errors in the files you've touched: once you've stopped typing for a bit (so half-typed lines don't count) the
// robot on the bench starts to wobble and smoke, so you can see something's up. More of them, or the same ones
// hanging about, and it sparks too. It only goes bang if you commit or push with them still there (he patches it
// up, and it goes on smoking till they're fixed). When they're all gone, it settles.
const SPARK_MS = 45000;
let wobbly = 0, wobbleSince = 0; // 0 steady, 1 smoking, 2 sparking
function bangIfErrors(what) {
  let errs = 0; try { errs = errorsThatCount(); } catch (_) { return; }
  if (errs > 0 && !conflictOpen) { log(`${what} with ${errs} error${errs === 1 ? '' : 's'} still in: bang`); sendEvent('broke', { commit: true }); }
}
function checkBroken() {
  if (conflictOpen) return; // conflict markers aren't your mistakes
  try { checkBrokenNow(); } catch (err) { log('Could not check for errors: ' + err.message); }
}
function checkBrokenNow() {
  const now = Date.now();
  const errs = errorsThatCount();
  const settled = now - lastEditAt > 15000;
  if (errs === 0 && wobbly) { wobbly = 0; log('Errors all gone: the robot settles'); sendEvent('steady'); }
  if (errs > 0 && settled && !wobbly) { wobbly = 1; wobbleSince = now; log(`${errs} error${errs === 1 ? '' : 's'} on lines you've changed: the robot starts to wobble`); sendEvent('wobble', { level: 1 }); }
  if (wobbly === 1 && errs > 0 && settled && (errs >= 3 || now - wobbleSince > SPARK_MS)) { wobbly = 2; log('Errors still there: the robot starts to spark'); sendEvent('wobble', { level: 2 }); }
  const nowBroken = false; // only a commit or push with errors in it goes bang now (bangIfErrors)
  if (nowBroken === broken) return;
  broken = nowBroken;
  if (broken) log(`${errs} error${errs === 1 ? '' : 's'} on lines you've changed: the robot on the bench blows up`);
  else log('All clear again: the robot is quietly put back together');
  sendEvent(broken ? 'broke' : 'fixed');
}

const LEVEL_NAMES = ['thinking', 'pottering', 'working', 'in the zone'];
function tick() {
  const now = Date.now();
  edits = edits.filter((t) => now - t < EDIT_WINDOW_MS);
  const n = edits.length;

  let level = n === 0 ? 0 : n < 15 ? 1 : 2;
  if (n >= 15) { if (!workingSince) workingSince = now; } else workingSince = 0;
  if (n >= 45) { if (!highSince) highSince = now; } else highSince = 0;
  if ((workingSince && now - workingSince > 5 * 60000) || (highSince && now - highSince > 60000)) level = 3;
  try { checkAgent(now); } catch (err) { log('Could not check for agent edits: ' + err.message); }
  if (agentOn) level = Math.max(level, agentBurst >= 8 ? 3 : 2);
  if (override && now < override.until) level = override.level; else override = null;

  const away = !focused && unfocusedSince > 0 && now - unfocusedSince > 5 * 60000;

  const breakMs = Math.max(5, cfg().get('breakMinutes', 50)) * 60000;
  if (focused && (n > 0 || level > 0)) focusMs += TICK_MS;
  if (away) { focusMs = 0; asked = false; }
  if (focusMs > breakMs && !asked) { asked = true; const first = !ctx.globalState.get('tock.kettleTaught'); if (first) ctx.globalState.update('tock.kettleTaught', true); log('Long stretch without a break: the kettle is offering a cuppa'); sendEvent('kettleAsk', { first }); }
  const heat = Math.round(Math.min(1, focusMs / breakMs) * 10) / 10;

  checkBroken();

  // Build speed: "Build hours" is roughly how long of steady work finishes a
  // robot. It approaches done but never quite gets there until you press Done.
  const s = getState();
  const b = currentBuild(s);
  if (b && isAwake() && focused) {
    const hours = b.hours || hoursFor(b.type, null);
    const base = -Math.log(1 - 0.8) / ((hours * 3600e3) / TICK_MS); // looks finished at 80%, after about `hours` of work
    const r = base * [0, 0.5, 1, 1.5][level];
    b.prog = Math.min(0.98, b.prog + r * (1 - b.prog));
    if (++saveCounter % 10 === 0) { ctx.workspaceState.update('workshop.state', s); updateStatus(s); }
    send({ type: 'progress', prog: b.prog });
  }

  if (level !== lastSent.level || away !== lastSent.away || heat !== lastSent.heat) {
    if (level !== lastSent.level) log(`Activity: ${LEVEL_NAMES[level]} (${n} edits in the last 45s${agentOn ? ', agent working' : ''})`);
    if (away !== lastSent.away && away) log('VS Code not focused for 5 minutes: he looks out the window');
    lastSent = { level, away, heat };
    send({ type: 'activity', level, away, heat });
  }
}

// ---------- agents ----------
// A Copilot agent mostly writes files straight to disk (and pressing Keep saves them),
// so it barely shows up as typing. Instead: watch for files changing on disk that you
// haven't been typing in. Several in a minute (or one while you're not typing at all)
// is an agent at work. Git checkouts and pulls, and build/dependency folders, are left out.
const IGNORE_DIRS = /[\\/](node_modules|\.git|dist|build|out|target|bin|obj|\.next|\.nuxt|coverage|__pycache__|\.venv|venv|\.vscode-test|\.turbo|\.cache|test-results|playwright-report|blob-report|\.pytest_cache|\.nyc_output|htmlcov|allure-results|\.gradle|vendor|site-packages)[\\/]/;
const typedAt = new Map();   // file -> when you last typed in it
let diskChanges = [];        // { uri, at } not yet judged
let agentFiles = new Map();  // file -> when an agent last changed it
let agentUntil = 0, agentOn = false, lastGitOp = 0, agentBurst = 0;
// git itself touching its own files: a checkout, pull, stash or reset is under way. Seen directly, because
// VS Code's git view can take a while to catch up (longer when the switch happened outside VS Code).
const GIT_OP = /[\\/]\.git[\\/](HEAD|ORIG_HEAD|FETCH_HEAD|index|refs[\\/]stash)$/;
function onDiskChange(uri) {
  if (uri.scheme === 'file' && GIT_OP.test(uri.fsPath)) { lastGitOp = Date.now(); return; }
  if (runsGoing() || Date.now() < runsQuietUntil) return; // tests and installs write files of their own: that's not an agent
  if (uri.scheme !== 'file' || IGNORE_DIRS.test(uri.fsPath) || /\.(log|lock|tmp|swp)$/i.test(uri.fsPath)) return;
  diskChanges.push({ uri: uri.toString(), at: Date.now() });
  if (diskChanges.length > 500) diskChanges = diskChanges.slice(-500);
}
function checkAgent(now) {
  // judge changes once they're a few seconds old, so a checkout or pull has had time to show up
  const ready = diskChanges.filter((c) => now - c.at > 4000);
  diskChanges = diskChanges.filter((c) => now - c.at <= 4000);
  const fresh = [];
  for (const c of ready) {
    if (Math.abs(c.at - lastGitOp) < 12000 || Math.abs(c.at - lastBranchChange) < 12000) continue; // git did that
    if (now - (typedAt.get(c.uri) || 0) < 120000) continue;                                      // your own file and save
    if (!agentFiles.has(c.uri) || now - agentFiles.get(c.uri) > 60000) fresh.push(c.uri);
    agentFiles.set(c.uri, c.at);
  }
  for (const [u, at] of agentFiles) if (now - at > 60000) agentFiles.delete(u);
  const recentTyping = edits.some((t) => now - t < 60000);
  const looksLikeAgent = agentFiles.size >= 2 || (agentFiles.size === 1 && !recentTyping);
  if (fresh.length && looksLikeAgent) {
    agentUntil = now + 15000; // done 15 seconds after its last change (or as soon as you type): if it carries on, he just picks back up
    agentBurst += fresh.length;
    let p = null;
    for (const u of fresh) { const q = touchFile(u); if (q !== null) p = q; }
    log(`Agent: ${fresh.length} more file${fresh.length === 1 ? '' : 's'} changed on disk that you weren't typing in (${agentFiles.size} in the last minute)${p !== null ? `: the robot is now about ${builtPct(p)}% built` : ''}`);
    if (!agentOn) { agentOn = true; sendEvent('agent', { on: true }); }
  }
  if (agentOn && now > agentUntil) { agentOn = false; agentBurst = 0; log('Agent: gone quiet'); sendEvent('agent', { on: false, quiet: true }); }
}

// ---------- git ----------
// Editing on develop/main/master: he chalks the branch up on the board, with an exclamation mark. Only on the
// first edit there, since checking it out just to pull or branch off is normal. The robot keeps building
// (plenty of people start on develop and branch later). Leaving for any other branch puts the ticket back up.
// The branch of the repository a file is in. A window can hold more than one repo (a nested one, or one VS Code
// opened because a file in it was touched), and only the file's own repo says what branch that edit is on.
let gitApi = null;
function branchOf(uri) {
  if (!gitApi || !gitApi.getRepository || !uri) return currentBranch;
  const r = gitApi.getRepository(uri);
  return r && r.state && r.state.HEAD ? r.state.HEAD.name || null : null;
}
// Marked a ticket done, then you're back editing on its branch (review changes, say): it isn't done after all.
// The robot comes back in through the door and the ticket goes back up. Not in the first minute after marking
// it done (finishing touches), and not if you've started another ticket since.
function reopenIfEditingDone(doc) {
  if (!currentBranch || isMain(currentBranch) || !doc || branchOf(doc.uri) !== currentBranch) return;
  const s = getState();
  if (s.current) return;
  const key = (currentBranch.match(ticketRe()) || [])[0];
  const d = (s.done || []).find((x) => (key ? x.id === key : x.branch === currentBranch));
  if (!d || Date.now() - (d.doneAt || 0) < 60000) return;
  log(`Editing on ${currentBranch} again after ${d.id} was marked done (review changes?): it comes back in`);
  setCurrent(d.id, {});
}
function flagBranchIfMain(doc) {
  const branch = doc ? branchOf(doc.uri) : currentBranch;
  if (!branch || branch !== currentBranch || !isMain(currentBranch)) return; // not on main, or the edit's in another repo
  const s = getState();
  if (s.flagBranch === currentBranch || s.quietOn === currentBranch) return; // already up, or you're working a ticket there on purpose
  s.flagBranch = currentBranch; setState(s);
  log(`Editing on ${currentBranch}: he chalks it up on the board`);
  sendEvent('branchFlag', { branch: currentBranch, bang: true });
}
// A branch with "hotfix" in its name: the workshop is (a wee bit) on fire
let lastBranchName = null;
const isHotfix = (name) => !!name && /hot-?fix/i.test(name);
function onBranch(name) {
  if (isHotfix(name) !== isHotfix(lastBranchName)) { log(isHotfix(name) ? `Hotfix branch: this is fine` : 'Off the hotfix branch: the fire is out'); sendEvent('hotfix', { on: isHotfix(name) }); }
  lastBranchName = name;
  const before = getState(), flagged = before.flagBranch, wasCurrent = before.current;
  if (before.quietOn && before.quietOn !== name) { delete before.quietOn; setState(before); }
  const wasBase = baseShown(before, lastBaseName);
  onBranchInner(name);
  lastBaseName = name;
  const s = getState();
  if (flagged && flagged !== name) { delete s.flagBranch; setState(s); }
  const nowBase = baseShown(s, name);
  if (nowBase && nowBase !== flagged) { log(`On ${name}: up on the board`); sendEvent('branchFlag', { branch: name, bang: false }); return; }
  if ((flagged && flagged !== name) || (wasBase && !nowBase)) {
    if (s.current === wasCurrent) { log(`Off ${flagged || wasBase}: the ticket goes back up on the board`); sendEvent('branchFlag', { branch: null }); }
  }
}
let lastBaseName = null;
function onBranchInner(name) {
  lastBranchChange = Date.now();
  if (!name) { log('Git: detached HEAD, ignoring'); return; }
  currentBranch = name;
  const key = (name.match(ticketRe()) || [])[0];
  if (key) { const k = kindForBranch(name); log(`Git: on branch ${name}, ticket ${key}`); setCurrent(key, { type: k.robot, kind: k.name, label: key, branch: name }); return; }
  if (isMain(name)) { log(`Git: on ${name}, which counts as a main branch. Bench stays as it is.`); return; }
  const paired = getState().branchMap[name];
  if (paired && getState().builds[paired]) { log(`Git: on branch ${name}, paired with ${paired}`); setCurrent(paired, {}); return; }
  log(`Git: on ${name}. No ticket ID in it, so the bench stays as it is (start a ticket from the bar to pair them)`);
}

let lastPush = 0;
function onPush(branch, up) {
  const now = Date.now();
  if (now - lastPush < 120000) return; // one remark per push, however many refreshes it takes
  lastPush = now;
  const b = currentBuild(getState());
  log(`Git: pushed ${branch} to ${up || 'the remote'}${b ? ': he asks if the ticket is done' : ''}`);
  sendEvent('pushed', { ticket: !!b, main: isMain(branch) });
  bangIfErrors('Pushed');
  if (b && !isMain(branch)) send({ type: 'nudgeDone' });
}

function onCommit(branch, wake) {
  if (agentOn) { agentOn = false; agentBurst = 0; agentUntil = 0; log('Agent: committed, so that run is over'); sendEvent('agent', { on: false }); }
  const s = getState();
  const b = currentBuild(s);
  if (b) {
    const share = Math.min(0.9, 0.8 / (b.commits || commitsFor(b.type, null)));
    b.prog = Math.min(0.98, b.prog + (1 - b.prog) * share);
    setState(s); send({ type: 'progress', prog: b.prog });
    log(`Git: new commit on ${branch}: the robot is now about ${Math.round(Math.min(1, b.prog / 0.8) * 100)}% built`);
  } else log(`Git: new commit on ${branch}`);
  sendEvent('commit', { wake: !!wake });
  bangIfErrors('Committed');
}

async function localBranches(repo) {
  try {
    if (typeof repo.getRefs === 'function') {
      const refs = await repo.getRefs({});
      return refs.filter((r) => r.type === 0).map((r) => r.name);
    }
  } catch (_) { /* fall through */ }
  return (repo.state.refs || []).filter((r) => r.type === 0).map((r) => r.name);
}

// A ticket branch deleted locally (usual after merging) means that robot is done.
let deleteCheck = null;
function checkDeleted(repo) {
  clearTimeout(deleteCheck);
  deleteCheck = setTimeout(async () => {
    const names = await localBranches(repo);
    if (!names.length) return;
    const s = getState();
    for (const [id, b] of Object.entries(s.builds)) {
      if (b.branch && id !== s.current && !names.includes(b.branch)) ship(id, `branch ${b.branch} deleted`);
    }
  }, 1500);
}

// ---------- merges and conflicts ----------
// A new commit on the same branch is usually yours, but it might be a merge (two parents) or other people's work
// arriving in a pull (someone else's email on it). Neither of those is progress on your robot.
let conflictOpen = false;
// After one of your commits: a big clear-out (far more lines gone than added), or a very long message, gets a remark
function commitNote(repo, commit) {
  let root; try { root = repo.rootUri.fsPath; } catch (_) { return; }
  if (!root || !commit) return;
  require('child_process').execFile('git', ['show', '--shortstat', '--format=%B%x00', commit], { cwd: root, timeout: 4000, maxBuffer: 1 << 20 }, (err, out) => {
    if (err || !out) return;
    const [msg, stat] = String(out).split('\0');
    const ins = +((/(\d+) insertion/.exec(stat || '') || [])[1] || 0), del = +((/(\d+) deletion/.exec(stat || '') || [])[1] || 0);
    const note = noteFor(msg, ins, del);
    if (note) { log(`Git: that commit ${note === 'cleanup' ? `cleared out ${del} lines` : `had a ${msg.trim().length}-character message`}`); sendEvent('commitNote', { note }); }
  });
}
function noteFor(msg, ins, del) {
  if (del >= 150 && del >= ins * 3) return 'cleanup';
  if (String(msg || '').trim().length >= 400) return 'essay';
  return null;
}
async function whoseCommit(repo, commit) {
  try {
    const c = await repo.getCommit(commit);
    if (c && c.parents && c.parents.length > 1) return 'merge';
    let me = null;
    try { me = await repo.getConfig('user.email'); } catch (_) { /* not set */ }
    if (me && c && c.authorEmail && c.authorEmail.trim().toLowerCase() !== me.trim().toLowerCase()) return 'theirs';
  } catch (_) { /* can't tell: assume it's yours, as before */ }
  return 'mine';
}
// Mid-merge, git keeps MERGE_HEAD in the repo's git folder (in a worktree, .git is a file pointing at it).
function stillMerging(repo) {
  try {
    const root = repo.rootUri.fsPath, dot = path.join(root, '.git');
    let dir = dot;
    if (fs.statSync(dot).isFile()) { const m = /gitdir:\s*(.+)/.exec(fs.readFileSync(dot, 'utf8')); if (m) dir = path.resolve(root, m[1].trim()); }
    return fs.existsSync(path.join(dir, 'MERGE_HEAD'));
  } catch (_) { return false; }
}

async function initGit() {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) { log('Git: the built-in git extension is not available'); return; }
  const exports = ext.isActive ? ext.exports : await ext.activate();
  const api = exports.getAPI(1);
  gitApi = api;
  const watch = (repo, later) => {
    log(`Git: watching ${repo.rootUri ? repo.rootUri.fsPath : 'a repository'}`);
    try { // git's own files, in case the workspace watcher leaves .git out
      const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(repo.rootUri, '.git/{HEAD,ORIG_HEAD,FETCH_HEAD,index}'));
      w.onDidChange(onDiskChange); w.onDidCreate(onDiskChange); ctx.subscriptions.push(w);
    } catch (_) { /* not available: the git view's own updates still count */ }
    let lastBranch = repo.state.HEAD && repo.state.HEAD.name;
    let lastCommit = repo.state.HEAD && repo.state.HEAD.commit;
    const upOf = (h) => (h && h.upstream ? `${h.upstream.remote}/${h.upstream.name}` : null);
    let lastAhead = repo.state.HEAD ? repo.state.HEAD.ahead : undefined;
    let lastUp = upOf(repo.state.HEAD);
    let lastConflicts = (repo.state.mergeChanges || []).length, conflictAt = null, wasConflict = false;
    if (lastConflicts) { conflictOpen = true; conflictAt = lastCommit; }
    // Git fills in the repo's state a moment after VS Code opens it. Whatever it finds then was already there
    // before Tock started (a merge you were in the middle of yesterday, say), so it's the starting point, not news.
    const watchedAt = Date.now();
    let baselined = lastConflicts > 0;
    // A repo that opens partway through (VS Code noticed it when a file in it was touched) doesn't take over: you
    // haven't switched branch. Its own branch switches after that still count.
    if (lastBranch && !(later && currentBranch)) onBranch(lastBranch);
    else if (lastBranch) log(`Git: ${repo.rootUri ? repo.rootUri.fsPath : 'another repository'} opened on ${lastBranch}; staying on ${currentBranch}`);
    ctx.subscriptions.push(repo.state.onDidChange(() => {
      const h = repo.state.HEAD;
      if (!h) return;
      if (h.name !== lastBranch || (h.commit && h.commit !== lastCommit)) lastGitOp = Date.now();
      // A push, from anywhere: same branch and commit, and either it was ahead of the
      // remote and now isn't, or it's just been given a remote for the first time.
      const up = upOf(h);
      if (h.name === lastBranch && h.commit === lastCommit && ((lastAhead > 0 && h.ahead === 0) || (!lastUp && up))) onPush(h.name, up);
      lastAhead = h.ahead; lastUp = up;
      // conflicts: git lists the conflicted files until each one is marked resolved
      const n = (repo.state.mergeChanges || []).length;
      if (!baselined && Date.now() - watchedAt < 15000) {
        baselined = true; lastConflicts = n;
        if (n) { conflictOpen = true; conflictAt = h.commit; log(`Git: ${n} conflicted file${n === 1 ? '' : 's'} already there when VS Code opened: left alone`); }
      }
      if (n > 0 && lastConflicts === 0) {
        conflictOpen = true; conflictAt = h.commit; wasConflict = true;
        log(`Git: merge conflict in ${n} file${n === 1 ? '' : 's'}: the incoming robot walks in`);
        sendEvent('conflict', { files: n });
      } else if (n === 0 && lastConflicts > 0) {
        conflictOpen = false;
        if (stillMerging(repo) || h.commit !== conflictAt) { log('Git: conflicts resolved: he merges the two robots'); sendEvent('conflictResolved'); }
        else { log('Git: merge abandoned: the incoming robot leaves'); sendEvent('conflictAborted'); wasConflict = false; }
      }
      lastConflicts = n;
      if (h.name !== lastBranch) {
        lastBranch = h.name; lastCommit = h.commit;
        onBranch(h.name);
      } else if (h.commit && h.commit !== lastCommit) {
        const prev = lastCommit; lastCommit = h.commit;
        if (prev) {
          const branch = h.name, after = wasConflict; wasConflict = false;
          whoseCommit(repo, h.commit).then((kind) => {
            if (kind === 'mine') { onCommit(branch); commitNote(repo, h.commit); }
            else if (kind === 'merge') { log(`Git: merge commit on ${branch}: not counted as your work`); if (!after) sendEvent('merged', {}); }
            else { log(`Git: pulled other people's commits on ${branch}: not counted as your work`); sendEvent('merged', { pull: true }); }
          });
        }
      }
      checkDeleted(repo);
    }));
  };
  log(`Git: ${api.repositories.length} repositor${api.repositories.length === 1 ? 'y' : 'ies'} open`);
  api.repositories.forEach(watch);
  ctx.subscriptions.push(api.onDidOpenRepository((r) => watch(r, true)));
}

// ---------- tests ----------
function isTestRun(label) {
  const DEFAULT = 'test|jest|vitest|pytest|mocha|playwright|cypress|dotnet test|mvn|gradle|go test|cargo test';
  try { return new RegExp(cfg().get('testCommandPattern') || DEFAULT, 'i').test(label); } catch (_) { return false; }
}
const INSTALL_DEFAULT = '\\b(npm|pnpm|yarn|bun)\\s+(?!run\\b|exec\\b|test\\b|x\\b|dlx\\b)(\\S+\\s+)*?(install|i|ci|add|update|upgrade|up)(?=\\s|$)|^\\s*(yarn|pnpm|bun)\\s*$|\\b(pip3?|pipx|poetry|pipenv|conda|mamba)\\s+(install|add|sync|update)\\b|\\buv\\s+(sync|add|pip\\s+install)\\b|\\bplaywright\\s+install\\b|\\bcargo\\s+(add|install|fetch)\\b|\\bgo\\s+(get|mod\\s+download|mod\\s+tidy)\\b|\\bdotnet\\s+(restore|add\\s+package)\\b|^\\s*bundle(\\s+install)?\\s*$|\\bgem\\s+install\\b|\\bcomposer\\s+(install|require|update)\\b|\\bbrew\\s+(install|upgrade)\\b|\\bapt(-get)?\\s+install\\b';
function isInstall(label) {
  try { return new RegExp(cfg().get('installCommandPattern') || INSTALL_DEFAULT, 'i').test(label); } catch (_) { return false; }
}
const BUILD_DEFAULT = '\\b(npm|pnpm|yarn|bun):?(\\s+\\S+)*?\\s+(run\\s+)?(?!rebuild\\b)(?![\\w:.-]*watch)[\\w:.-]*build[\\w:.-]*(?=\\s|$)|\\b(npm|pnpm|yarn|bun):?\\s+(run\\s+)?(compile|bundle)\\b|"script":"(?![^"]*watch)[^"]*build[^"]*"|^build task\\b|\\bbazel\\s+build\\b|\\bcmake\\s+--build\\b|\\bxcodebuild\\b|\\bflutter\\s+build\\b|\\bpython3?\\s+-m\\s+build\\b|\\b(npm|pnpm|yarn|bun):?\\s+(run\\s+)?build\\b(?![\\w:.-]*watch)|\\b(turbo|nx|lerna)\\s+(run\\s+)?(\\S+:)?build\\b|^\\s*(npx\\s+)?tsc\\b(?!.*(--watch|-w\\b))|\\b(vite|next|nuxt|astro|ng|remix|svelte-kit|parcel)\\s+build\\b|\\b(webpack|rollup)\\b(?!.*(--watch|serve))|\\besbuild\\b(?!.*--(watch|serve))|\\bcargo\\s+build\\b|\\bgo\\s+build\\b|\\bdotnet\\s+(build|publish)\\b|\\b(mvnw?)\\s+(compile|package)\\b|\\bgradlew?\\s+(build|assemble)\\b|^\\s*make\\b|\\bvsce\\s+package\\b|\\bdocker\\s+(compose\\s+)?build\\b';
const SERVE_DEFAULT = '\\b(npm|pnpm|yarn|bun):?\\s+(run\\s+)?(dev|start|serve|preview|mocks?)\\b|(^|\\s)(npx\\s+)?(vite|next\\s+(dev|start)|nuxt\\s+dev|astro\\s+dev|ng\\s+serve|remix\\s+dev)\\b|\\b(json-server|mockoon-cli|wiremock|prism\\s+mock)\\b|\\bnodemon\\b|\\bflask\\s+run\\b|\\bmanage\\.py\\s+runserver\\b|\\buvicorn\\b|\\brails\\s+s(erver)?\\b|\\bdotnet\\s+(run|watch)\\b|\\bcargo\\s+run\\b|\\bgo\\s+run\\b|\\bdocker\\s+compose\\s+up\\b';
const matches = (key, def) => (label) => { try { return new RegExp(cfg().get(key) || def, 'i').test(label); } catch (_) { return false; } };
const isBuild = matches('buildCommandPattern', BUILD_DEFAULT), isServe = matches('runCommandPattern', SERVE_DEFAULT);
// What a command or task is: a test run, an install, a build, an app starting up, or none of those. Each part of a chained command is looked at on
// its own, install first, so `npx playwright install` and `pip install pytest` are installs, and
// `npm ci && npm test` is a test run.
function kindOf(label) {
  const parts = String(label).split(/&&|\|\||;/);
  // a run that only mentions test as its mode or environment (`npm run dev:test`, `NODE_ENV=test npm start`,
  // `npm run build:test`) is your app or a build, not a test run
  if (parts.some((p) => !isInstall(p) && !isServe(p) && !isBuild(p) && isTestRun(p))) return 'test';
  if (parts.some((p) => !isInstall(p) && isBuild(p))) return 'build';
  if (parts.some(isInstall)) return 'install';
  if (parts.some(isServe)) return 'serve';
  return null;
}
// Tests and installs can run in several terminals at once: he reacts when the first starts and once the
// last one ends (failing if any of them failed). While any is going, and briefly after, files they write
// aren't taken for an agent.
const runs = { test: { n: 0, codes: [], outputs: [] }, install: { n: 0, codes: [] }, build: { n: 0, codes: [] } };
let runsQuietUntil = 0, lastServe = 0;
const runsGoing = () => runs.test.n + runs.install.n + runs.build.n > 0;
function runStarted(label, source, execution) {
  const kind = kindOf(label);
  if (kind === 'test') testStarted(label, source, execution);
  else if (kind === 'install') {
    if (runs.install.n++ === 0) { runs.install.codes = []; log(`${source} "${label.slice(0, 60)}" started: parcels arriving`); sendEvent('installStart'); }
    else log(`${source} "${label.slice(0, 60)}" started too (${runs.install.n} installs running)`);
  } else if (kind === 'build') {
    if (runs.build.n++ === 0) { runs.build.codes = []; log(`${source} "${label.slice(0, 60)}" started: hard hat on, the robot's inspection`); sendEvent('buildStart'); }
    else log(`${source} "${label.slice(0, 60)}" started too (${runs.build.n} builds running)`);
  } else if (kind === 'serve') { // an app starting up: it can run all day, so just the moment it starts (once a minute at most)
    runsQuietUntil = Date.now() + 15000;
    watchForCrash(execution, label, source);
    if (Date.now() - lastServe < 60000) return;
    lastServe = Date.now(); log(`${source} "${label.slice(0, 60)}" started: it's alive`); sendEvent('serveStart');
  }
}
// Runtime errors: your app falling over while it runs. Watched three ways: what a running app prints in the
// terminal (an uncaught exception, a stack trace, a panic, a dev server failing to compile), the app's process
// exiting with an error, and the debugger stopping on an exception. Any of those, and the robot goes bang.
const CRASH = /\b(Uncaught|Unhandled)[^\n]*(Error|Exception|Rejection)|(^|\n)\s*(Uncaught )?(TypeError|ReferenceError|RangeError|SyntaxError)(\s\[\w+\])?: |NullPointerException|NullReferenceException|Traceback \(most recent call last\)|\bpanic: |thread '[^']*' panicked|Segmentation fault|Exception in thread "|Unhandled exception\.|FATAL ERROR|Failed to compile|Internal server error|\bERROR in |Module not found: |Cannot find module '/;
function crashIn(text) { const m = CRASH.exec(String(text || '')); return m ? m[0].trim().slice(0, 80) : null; }
let lastCrash = 0;
function crashed(why) {
  if (Date.now() - lastCrash < 60000) { log(`Runtime: ${why} (again; once a minute is plenty)`); return; }
  lastCrash = Date.now(); log(`Runtime: ${why}: bang`); sendEvent('broke', { runtime: true, wake: false });
}
function watchForCrash(execution, label, source) {
  if (!execution || typeof execution.read !== 'function') return;
  (async () => {
    let tail = '';
    try {
      for await (const d of execution.read()) {
        tail = (tail + d).slice(-4000);
        const hit = crashIn(tail);
        if (hit) { crashed(`${source} "${label.slice(0, 40)}" printed "${hit}"`); tail = ''; }
      }
    } catch (_) { /* output not available */ }
  })();
}
function runEnded(label, code, source, execution) {
  const kind = kindOf(label);
  if (kind === 'serve' && typeof code === 'number' && code !== 0 && ![130, 137, 143, 2].includes(code)) { crashed(`${source} "${label.slice(0, 40)}" exited with code ${code}`); return; } // not you stopping it (Ctrl+C and friends)
  if (kind === 'test') return testResult(label, code, source, execution);
  if ((kind !== 'install' && kind !== 'build') || runs[kind].n === 0) return;
  const r = runs[kind];
  r.n--; runsQuietUntil = Date.now() + 10000;
  if (code !== undefined && code !== null) r.codes.push(code);
  log(`${source} "${label.slice(0, 60)}" ${code === 0 ? 'finished' : code === undefined || code === null ? 'ended' : 'failed (exit ' + code + ')'}`);
  if (r.n > 0) return;
  const bad = r.codes.find((c) => c !== 0);
  if (kind === 'build' && !r.codes.length) { sendEvent('buildDone', { stopped: true }); return; } // stopped without a result
  if (kind === 'build') buildFailing = bad !== undefined;
  sendEvent(kind === 'install' ? 'installDone' : 'buildDone', { ok: bad === undefined });
}
// A test run starting: he gets nervous and the robot paces about until the result comes in
let testRunning = false;
const testOutput = new WeakMap(); // terminal run -> promise of its output text
function testStarted(label, source, execution) {
  testRunning = true;
  const first = runs.test.n++ === 0;
  if (first) { runs.test.codes = []; runs.test.outputs = []; }
  if (execution && typeof execution.read === 'function') {
    testOutput.set(execution, (async () => {
      let buf = '';
      try { for await (const d of execution.read()) { if (buf.length < 400000) buf += d; } } catch (_) { /* output not available */ }
      return buf;
    })());
  }
  if (!first) { log(`${source} "${label.slice(0, 60)}" started too (${runs.test.n} test runs going)`); return; }
  log(`${source} "${label.slice(0, 60)}" started: nervous waiting`);
  sendEvent('testStart');
}
// Which test files failed, from the runner's output (Jest, Vitest, pytest, Playwright, Go, Mocha with paths...)
function failingFiles(text) {
  const clean = String(text || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
  const out = new Set();
  const FILE = /([\w@./\\-]+\.(?:test|spec)\.[cm]?[jt]sx?|[\w@./\\-]*test_[\w-]+\.py|[\w@./\\-]+_test\.(?:py|go)|[\w@./\\-]+Tests?\.(?:cs|java|kt))/g;
  for (const line of clean.split(/\r?\n/)) {
    if (!/\bFAIL(?:ED|ING|URE)?\b|✕|✗|×|\bfailed\b/i.test(line)) continue;
    for (const m of line.matchAll(FILE)) out.add(m[1].replace(/\\/g, '/').replace(/^\.\//, ''));
  }
  return [...out];
}
// The bare name of the thing a test is about: src/meter.test.ts -> meter, tests/test_meter.py -> meter
const stemOf = (f) => String(f).split(/[\\/]/).pop().toLowerCase().replace(/\.[^.]+$/, '').replace(/\.(test|spec)$/, '').replace(/^test_/, '').replace(/_test$/, '').replace(/tests?$/, '');
let lastFailing = null; // test files failing on the previous run (null before any run)
function whoseFailure(failing) {
  if (!failing.length) return { mine: true, why: "couldn't tell which tests failed" };
  const yours = new Set();
  const b = currentBuild(getState());
  for (const u of [...editedUris.keys(), ...((b && b.files) || [])]) yours.add(stemOf(u));
  const related = failing.filter((f) => yours.has(stemOf(f)));
  if (related.length) return { mine: true, why: `failing in ${related.slice(0, 3).join(', ')}, which you've been working on` };
  const fresh = lastFailing ? failing.filter((f) => !lastFailing.has(f)) : [];
  if (fresh.length) return { mine: true, why: `newly failing: ${fresh.slice(0, 3).join(', ')}` };
  return { mine: false, why: `only ${failing.slice(0, 3).join(', ')}${failing.length > 3 ? '…' : ''}, which you haven't touched${lastFailing ? ' and were already failing' : ''}` };
}
async function testResult(label, oneCode, source, execution) {
  if (runs.test.n === 0) return; // never saw it start
  runs.test.n--; runsQuietUntil = Date.now() + 10000;
  let oneOutput = '';
  if (execution && testOutput.has(execution)) oneOutput = await Promise.race([testOutput.get(execution), new Promise((r) => setTimeout(() => r(''), 1500))]);
  if (oneCode !== undefined && oneCode !== null) { runs.test.codes.push(oneCode); runs.test.outputs.push(oneOutput); }
  if (runs.test.n > 0) { log(`${source} "${label.slice(0, 60)}" ${oneCode === 0 ? 'passed' : 'failed (exit ' + oneCode + ')'}, still waiting on ${runs.test.n} more`); return; }
  testRunning = false;
  if (!runs.test.codes.length) return; // stopped without a result
  const bad = runs.test.codes.find((c) => c !== 0);
  const code = bad === undefined ? 0 : bad, output = runs.test.outputs.join('\n');
  const wasFailing = testsFailing;
  log(`${source} "${label.slice(0, 60)}" ${code === 0 ? 'passed' : 'failed (exit ' + code + ')'}`);
  if (code === 0) { const s = getState(); const b = currentBuild(s); if (b) { b.prog = Math.min(0.98, b.prog + (1 - b.prog) * 0.05); setState(s); send({ type: 'progress', prog: b.prog }); } }
  testsFailing = code !== 0;
  sendEvent(code === 0 ? 'pass' : 'fail', { wasFailing });
  if (!testsFailing) { lastFailing = new Set(); testsMine = false; return; }
  // failing: if it looks like yours, it blows up (and he patches it up straight after so it can be run again);
  // if it's only someone else's tests, the robot's fine and it wisnae him
  const failing = failingFiles(output);
  const verdict = whoseFailure(failing);
  lastFailing = new Set(failing);
  testsMine = verdict.mine;
  if (verdict.mine) { log(`Tests failing${wasFailing ? ' again' : ''} (${verdict.why}): the robot blows up, then gets patched up for another go`); sendEvent('broke', { tests: true, again: wasFailing }); }
  else { log(`Tests failing, but ${verdict.why}: not yours, so the robot's fine`); sendEvent('notMine'); }
  checkBroken();
}

// ---------- voice ----------
// Scottish lines if you're in Scotland (by the location setting), plainer ones otherwise; or set it outright.
function inScotland(lat, lon) {
  if (!(lat > 54.6 && lat < 61 && lon > -8.7 && lon < -0.7)) return false;
  if (lon < -5.3 && lat < 55.4) return false;                       // Northern Ireland
  if (lon > -3.1) return lat > 54.98 + ((lon + 3.05) / 1.02) * 0.82; // east of the Solway, north of the border line to Berwick
  return true;
}
function scottishVoice() {
  const v = cfg().get('dialogue', 'auto');
  if (v === 'scottish') return true;
  if (v === 'plain') return false;
  return inScotland(Number(cfg().get('latitude')), Number(cfg().get('longitude')));
}

// How chatty he is unprompted. On "normal", someone new to him gets the chatty version for their first day,
// so they see what he does without waiting hours.
function chattiness() {
  const c = cfg().get('chattiness', 'normal');
  if (c !== 'normal') return c;
  const first = ctx.globalState.get('tock.firstSeen');
  if (!first) { ctx.globalState.update('tock.firstSeen', Date.now()); return 'chatty'; }
  return Date.now() - first < 24 * 3600 * 1000 ? 'chatty' : 'normal';
}

// ---------- where he lives ----------
// The weather in his window, when it gets dark, and whether he speaks Scots all come from a place.
// Until you pick one, the workshop is in Glasgow. Asked once, on first run; "Tock: Set your location…" changes it.
function placeIsSet() {
  const now = vscode.workspace.getConfiguration('tock'), old = vscode.workspace.getConfiguration('workshop');
  const i = now.inspect ? now.inspect('latitude') : null;
  return !!(i && [i.globalValue, i.workspaceValue, i.workspaceFolderValue].some((v) => v !== undefined)) || old.get('latitude') !== undefined;
}
async function lookUpPlace(name) { // Open-Meteo's free geocoder: the same people as the weather, no key
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 8000);
  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en&format=json`, { signal: ac.signal });
    const j = await res.json();
    return (j.results || []).filter((r) => typeof r.latitude === 'number' && typeof r.longitude === 'number');
  } finally { clearTimeout(timer); }
}
// The city in this computer's time zone, as a fallback place: "America/New_York" -> "New York".
function tzCity() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const city = z.includes('/') ? z.split('/').pop().replace(/_/g, ' ') : '';
    return /^[A-Za-z .'-]{2,}$/.test(city) ? city : null;
  } catch (_) { return null; }
}
// Without a place, the voice can't follow it: ask outright.
async function askVoice() {
  const a = await vscode.window.showInformationMessage(`No bother, the workshop stays ${placeIsSet() ? 'where it was' : 'in Glasgow'}. How should he talk?`, 'Scots', 'Plain English');
  if (!a) return;
  await vscode.workspace.getConfiguration('tock').update('dialogue', a === 'Scots' ? 'scottish' : 'plain', vscode.ConfigurationTarget ? vscode.ConfigurationTarget.Global : true);
  log(`Voice set: ${a}`);
}
async function setPlace() {
  for (;;) {
    const q = await vscode.window.showInputBox({ title: 'Where are you?', prompt: 'Your town or city: for the weather in his window and when it gets dark', placeHolder: 'e.g. Glasgow, Leeds, Toronto', ignoreFocusOut: true });
    if (!q || !q.trim()) return false;
    let found;
    try { found = await lookUpPlace(q.trim()); } catch (err) {
      log(`Set your location: couldn't reach the place lookup (${err && err.name === 'AbortError' ? 'timed out' : 'blocked or offline'})`);
      const a = await vscode.window.showWarningMessage("Couldn't look that up (offline, or blocked by a proxy). You can type a latitude and longitude into Tock's settings instead.", 'Open settings');
      if (a) vscode.commands.executeCommand('workbench.action.openSettings', 'tock.latitude');
      return false;
    }
    if (!found.length) {
      // Not found: try again, or fall back on the city in this computer's time zone (Europe/London -> London),
      // which gets the daylight and roughly the weather right. Failing that, at least ask how he should talk.
      const zone = tzCity(), a = await vscode.window.showInformationMessage(`Couldn't find "${q.trim()}". Try a bigger place nearby?`, 'Try again', ...(zone ? [`Use ${zone}`] : []), 'Skip');
      if (a === 'Try again') continue;
      if (zone && a === `Use ${zone}`) {
        let z = [];
        try { z = await lookUpPlace(zone); } catch (_) { /* offline */ }
        if (z.length) { found = z.slice(0, 1); }
        else { await askVoice(); return false; }
      } else { await askVoice(); return false; }
    }
    const items = found.map((r) => ({ label: r.name, description: [r.admin1, r.country].filter(Boolean).join(', '), r }));
    const p = items.length === 1 ? items[0] : await vscode.window.showQuickPick(items, { title: 'Which one?', ignoreFocusOut: true });
    if (!p) return false;
    const lat = Math.round(p.r.latitude * 1e4) / 1e4, lon = Math.round(p.r.longitude * 1e4) / 1e4;
    const conf = vscode.workspace.getConfiguration('tock'), target = vscode.ConfigurationTarget ? vscode.ConfigurationTarget.Global : true;
    await conf.update('latitude', lat, target);
    await conf.update('longitude', lon, target);
    await ctx.globalState.update('tock.placeAsked', true);
    log(`Location set: ${p.label}${p.description ? ', ' + p.description : ''} (${lat}, ${lon})`);
    const dialogue = cfg().get('dialogue', 'auto'), scots = dialogue === 'scottish' || (dialogue === 'auto' && inScotland(lat, lon));
    vscode.window.showInformationMessage(`Tock's workshop is now in ${p.label}.` + (dialogue === 'auto' ? (scots ? " He'll speak Scots, being local." : ' He\'ll keep the Scots to himself.') : ''));
    return true;
  }
}
// Asked once. If the grand opening is about to play (or playing), the question waits until it's over, so it
// doesn't pop up over the top of it; if the panel isn't opened, it comes anyway after a minute and a half.
let welcomePending = false, placeAskWaiting = false;
function askPlaceOnce() {
  if (ctx.globalState.get('tock.placeAsked') || placeIsSet()) return;
  const fresh = !ctx.globalState.get('tock.welcomed') && !ctx.globalState.get('tock.firstSeen') && !ctx.globalState.get('workshop.everWound');
  if (!fresh) { askPlaceNow(4000); return; }
  placeAskWaiting = true;
  setTimeout(() => { if (placeAskWaiting && !welcomePending) { placeAskWaiting = false; askPlaceNow(0); } }, 90000);
}
function askPlaceNow(ms) {
  if (ctx.globalState.get('tock.placeAsked') || placeIsSet()) return;
  setTimeout(async () => {
    const a = await vscode.window.showInformationMessage("Tock's workshop is in Glasgow. Where's yours? It sets the weather in his window, when it gets dark, and how he talks.", 'Set my location', 'Keep Glasgow');
    await ctx.globalState.update('tock.placeAsked', true); // once only: any answer, or closing it, counts
    log(`First run: ${a === 'Set my location' ? 'setting a location' : a ? 'kept Glasgow' : 'closed the location question'}`);
    if (a === 'Set my location') setPlace();
  }, ms);
}

// ---------- weather & daylight ----------
function weatherKind(code) {
  if (code <= 1) return 'clear';
  if (code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  return 'cloudy';
}

// Rough sunrise/sunset from latitude and date, for when the weather API is
// unreachable (e.g. blocked by a work proxy). Good to about 15 minutes.
function estimateSun(lat, lon, d) {
  const rad = Math.PI / 180;
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const N = Math.floor((base - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  const decl = 23.44 * Math.sin((rad * 360 * (284 + N)) / 365);
  const cosH = Math.max(-1, Math.min(1, -Math.tan(lat * rad) * Math.tan(decl * rad)));
  const H = Math.acos(cosH) / rad / 15;
  const noon = 12 - lon / 15;
  return { rise: base + (noon - H) * 3600e3, set: base + (noon + H) * 3600e3 };
}

async function refreshWeather() {
  const lat = cfg().get('latitude'), lon = cfg().get('longitude');
  sun = estimateSun(lat, lon, new Date());
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,temperature_2m,wind_gusts_10m&daily=sunrise,sunset&timezone=GMT&forecast_days=1`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8000);
    const res = await fetch(url, { signal: ac.signal });
    clearTimeout(timer);
    const j = await res.json();
    const code = j.current.weather_code, gusts = j.current.wind_gusts_10m;
    weather = { kind: weatherKind(code), temp: typeof j.current.temperature_2m === 'number' ? j.current.temperature_2m : undefined,
      storm: code >= 95 || (typeof gusts === 'number' && gusts >= 60) }; // thunder, or gusts of 60 km/h and up
    const rise = Date.parse(j.daily.sunrise[0] + 'Z'), set = Date.parse(j.daily.sunset[0] + 'Z');
    if (!isNaN(rise) && !isNaN(set)) sun = { rise, set };
    log(`Weather: ${weather.kind}${weather.storm ? ' (stormy)' : ''}${weather.temp !== undefined ? `, ${Math.round(weather.temp)}°C` : ''}, sunset ${new Date(sun.set).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`);
  } catch (err) {
    if (!weather) weather = { kind: 'rain' };
    log(`Weather: couldn't reach open-meteo.com (${err && err.name === 'AbortError' ? 'timed out' : 'blocked or offline'}), assuming ${weather.kind} and estimating sunset`);
  }
  send({ type: 'weather', weather });
  send({ type: 'sun', sun });
}

// ---------- test events ----------
async function demo() {
  const items = [
    { label: 'Start a test ticket', run: () => { const n = Math.floor(Math.random() * 9000 + 1000); setCurrent(`TEST-${n}`, { type: [0, 1, 3, 4, 5][n % 5], label: `TEST-${n}`, wake: true }); } },
    { label: 'Furnace trip', run: () => sendEvent('forge', { wake: true }) },
    { label: "Someone else's test fails", run: () => { log('Test: failing tests that are not yours'); sendEvent('notMine', { wake: true }); } },
    { label: 'Tests start running', run: () => { log('Test: tests running'); sendEvent('testStart', { wake: true }); } },
    { label: 'An install starts (parcels arriving)', run: () => { log('Test: install running'); sendEvent('installStart', { wake: true }); setTimeout(() => sendEvent('installDone', { ok: true }), 15000); } },
    { label: 'A build runs and passes', run: () => { log('Test: build running'); sendEvent('buildStart', { wake: true }); setTimeout(() => sendEvent('buildDone', { ok: true }), 9000); } },
    { label: 'A build fails (cones until the next good build)', run: () => { log('Test: build failing'); sendEvent('buildStart', { wake: true }); setTimeout(() => sendEvent('buildDone', { ok: false }), 7000); } },
    { label: 'The app starts up', run: () => sendEvent('serveStart', { wake: true }) },
    { label: 'The app crashes (runtime error)', run: () => { lastCrash = 0; crashed('test: TypeError: Cannot read properties of null'); } },
    { label: 'A commit that clears out lots of code', run: () => sendEvent('commitNote', { note: 'cleanup' }) },
    { label: 'A commit with an essay for a message', run: () => sendEvent('commitNote', { note: 'essay' }) },
    { label: 'An install fails', run: () => { log('Test: install failing'); sendEvent('installStart', { wake: true }); setTimeout(() => sendEvent('installDone', { ok: false }), 9000); } },
    { label: 'A push', run: () => { lastPush = 0; onPush(currentBranch || 'feature', 'origin'); } },
    { label: 'A Copilot agent edits a load of files', run: () => { agentOn = true; agentUntil = Date.now() + 60000; agentBurst = 13; log('Test: agent working for a minute'); sendEvent('agent', { on: true, wake: true }); } },
    { label: 'Something breaks (errors)', run: () => { broken = true; log('Test: the robot blows up'); sendEvent('broke', { wake: true }); } },
    { label: 'Errors fixed', run: () => { broken = false; testsFailing = false; buildFailing = false; log('Test: all clear'); sendEvent('fixed', { wake: true }); } },
    { label: 'Commit', run: () => onCommit('test', true) },
    { label: 'Tests pass', run: () => sendEvent('pass', { wake: true }) },
    { label: 'Tests fail', run: () => sendEvent('fail', { wake: true }) },
    { label: 'Ticket done', run: () => shipCurrent() },
    { label: 'Kettle asks for a break', run: () => { asked = true; sendEvent('kettleAsk', { wake: true }); } },
    { label: 'Activity: thinking (30s)', run: () => { override = { level: 0, until: Date.now() + 30000 }; } },
    { label: 'Activity: pottering (30s)', run: () => { override = { level: 1, until: Date.now() + 30000 }; } },
    { label: 'Activity: working (30s)', run: () => { override = { level: 2, until: Date.now() + 30000 }; } },
    { label: 'Activity: in the zone (30s)', run: () => { override = { level: 3, until: Date.now() + 30000 }; } },
    { label: 'Marshmallow time', run: () => sendEvent('marshmallow', { wake: true }) },
    { label: 'Pretend it is dusk', run: () => { const now = Date.now(); sun = { rise: now - 8 * 3600e3, set: now - 3600e3 }; send({ type: 'sun', sun }); } },
    { label: 'Weather: cycle clear / cloudy / rain / snow / fog', run: () => { const k = ['clear', 'cloudy', 'rain', 'snow', 'fog']; weather = { kind: k[(k.indexOf(weather && weather.kind) + 1) % k.length] }; send({ type: 'weather', weather }); } },
    { label: 'Put him back to sleep', run: () => { ctx.globalState.update('workshop.awakeDay', null).then(() => { updateStatus(); sendInit(); }); } },
  ];
  const p = await vscode.window.showQuickPick(items, { title: 'Play a workshop event' });
  if (p) { log(`Test event: ${p.label}`); p.run(); }
}

// ---------- activation ----------
function activate(context) {
  ctx = context;
  out = vscode.window.createOutputChannel('Tock');
  log('Tock starting');


  context.subscriptions.push(
    out,
    vscode.window.registerWebviewViewProvider('tock.scene', new WorkshopView(), { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.workspace.onDidChangeTextDocument(onEdit),
    (() => { const w = vscode.workspace.createFileSystemWatcher('**/*', false, false, true); w.onDidChange(onDiskChange); w.onDidCreate(onDiskChange); return w; })(),
    vscode.window.onDidChangeWindowState((st) => { focused = st.focused; unfocusedSince = focused ? 0 : Date.now(); }),
    vscode.tasks.onDidStartTaskProcess((e) => {
      const t = e.execution.task;
      const isTestGroup = t.group && t.group.id === 'test', isBuildGroup = t.group && t.group.id === 'build';
      // a task in VS Code's build group (Run Build Task, Cmd/Ctrl+Shift+B) is a build whatever it's called
      runStarted(isTestGroup ? `test task ${t.name}` : isBuildGroup ? `build task ${t.name}` : [t.name, t.source, JSON.stringify(t.definition || {})].join(' '), 'Task');
    }),
    vscode.tasks.onDidEndTaskProcess((e) => {
      const t = e.execution.task;
      const isTestGroup = t.group && t.group.id === 'test', isBuildGroup = t.group && t.group.id === 'build';
      runEnded(isTestGroup ? `test task ${t.name}` : isBuildGroup ? `build task ${t.name}` : [t.name, t.source, JSON.stringify(t.definition || {})].join(' '), e.exitCode, 'Task');
    }),
    vscode.commands.registerCommand('tock.menu', showMenu),
    vscode.commands.registerCommand('tock.setPlace', setPlace),
    vscode.commands.registerCommand('tock.startTicket', startTicketFlow),
    vscode.commands.registerCommand('tock.ship', shipCurrent),
    vscode.commands.registerCommand('tock.clockOff', clockOff),
    vscode.commands.registerCommand('tock.break', () => { focusMs = 0; asked = false; sendEvent('breakTaken'); }),
    vscode.commands.registerCommand('tock.demo', demo),
    vscode.commands.registerCommand('tock.showLog', () => out.show(true)),
    vscode.commands.registerCommand('tock.reportProblem', () => reportProblem()),
    vscode.commands.registerCommand('tock.removeShelved', async () => {
      const s = getState();
      const items = Object.entries(s.builds).map(([id, b]) => ({ label: b.label || id, description: `${kindName(b)} · ${Math.round(Math.min(1, b.prog / 0.8) * 100)}% built${id === s.current ? ' · on the bench' : ''}`, id }));
      if (!items.length) { vscode.window.showInformationMessage('No unfinished tickets.'); return; }
      const p = await vscode.window.showQuickPick(items, { title: 'Remove a ticket (dropped or handed over). Its robot is scrapped, not shipped.' });
      if (!p) return;
      delete s.builds[p.id];
      for (const [br, tid] of Object.entries(s.branchMap)) if (tid === p.id) delete s.branchMap[br];
      const wasCurrent = s.current === p.id;
      if (wasCurrent) s.current = null;
      await setState(s);
      log(`Removed ${p.label}`);
      sendEvent(wasCurrent ? 'clear' : 'crate', { crate: crateList(s) });
    }),
    vscode.commands.registerCommand('tock.reset', async () => {
      await ctx.workspaceState.update('workshop.state', { builds: {}, current: null, outside: [] });
      await ctx.globalState.update('workshop.awakeDay', null);
      updateStatus();
      log('Tock reset');
      sendInit();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => { const aff = (k) => e.affectsConfiguration('tock.' + k) || e.affectsConfiguration('workshop.' + k); if (aff('latitude') || aff('longitude')) refreshWeather(); if (['coreHoursEnd', 'lateAfter', 'windDownTime', 'finishingTime'].some((k) => aff(k))) sendInit(); if (['ticketTypes', 'points', 'ticketPattern', 'branchPrefixes'].some((k) => aff(k))) { log('Ticket settings changed'); updateStatus(); } if (aff('textSize')) send({ type: 'textSize', size: cfg().get('textSize', 'medium') }); if (aff('motion') || e.affectsConfiguration('workbench.reduceMotion')) send({ type: 'motion', mode: motionMode() }); if (aff('chattiness')) send({ type: 'talk', level: chattiness() }); if (['dialogue', 'latitude', 'longitude'].some((k) => aff(k))) { log(`Voice: ${scottishVoice() ? 'Scottish' : 'plain'}`); sendInit(); } }),
  );

  // The debugger stopping on an exception, or printing a crash
  if (vscode.debug && vscode.debug.registerDebugAdapterTrackerFactory) {
    context.subscriptions.push(vscode.debug.registerDebugAdapterTrackerFactory('*', { createDebugAdapterTracker: () => ({
      onDidSendMessage: (m) => {
        if (!m || m.type !== 'event') return;
        if (m.event === 'stopped' && m.body && m.body.reason === 'exception') crashed(`the debugger stopped on an exception${m.body.text ? ' (' + String(m.body.text).slice(0, 60) + ')' : ''}`);
        else if (m.event === 'output' && m.body && /stderr|console/.test(m.body.category || '')) { const hit = crashIn(m.body.output); if (hit) crashed(`the debug session printed "${hit}"`); }
      },
    }) }));
  }

  // Terminal results need VS Code's shell integration (on by default).
  if (vscode.window.onDidStartTerminalShellExecution) {
    context.subscriptions.push(vscode.window.onDidStartTerminalShellExecution((e) => {
      const cmd = (e.execution && e.execution.commandLine && e.execution.commandLine.value) || '';
      runStarted(cmd, 'Terminal', e.execution);
    }));
  }
  if (vscode.window.onDidEndTerminalShellExecution) {
    context.subscriptions.push(vscode.window.onDidEndTerminalShellExecution((e) => {
      const cmd = (e.execution && e.execution.commandLine && e.execution.commandLine.value) || '';
      runEnded(cmd, e.exitCode, 'Terminal', e.execution);
    }));
  } else {
    log('Terminal: this VS Code version cannot report command results, so terminal tests are not watched');
  }

  const iv = setInterval(tick, TICK_MS);
  const wv = setInterval(refreshWeather, 30 * 60000);
  wasAwake = isAwake();
  const sv = setInterval(() => {
    const a = isAwake();
    if (wasAwake && !a) { log('A new day has started: he winds down until you wind him up again'); sendEvent('nightfall'); }
    wasAwake = a;
    updateStatus();
  }, 60000);
  context.subscriptions.push({ dispose: () => { clearInterval(iv); clearInterval(wv); clearInterval(sv); } });

  refreshWeather();
  askPlaceOnce();
  initGit().catch((err) => log(`Git: failed to start (${err && err.message})`));
}

function deactivate() {}

module.exports = { _test: { kindOf, noteFor, stillWrong, crashIn, setFlags: (f) => { testsFailing = !!f.tests; testsMine = !!f.tests; buildFailing = !!f.build; broken = !!f.errors; } }, activate, deactivate };
