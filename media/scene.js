// Tock — scene renderer.
// Runs inside the VS Code webview. It draws everything on a 160x100 canvas and
// reacts to messages from extension.js. It never touches VS Code APIs directly:
// the extension tells it what happened, and it decides how that looks.
(function () {
  const vscode = acquireVsCodeApi();
  const post = (m) => vscode.postMessage(m);
  window.__workshopPost = post;

  const c = document.getElementById('w');
  let x = c.getContext('2d'); // let, so a robot can be drawn onto another canvas (see __workshopRobot)
  const wrap = document.getElementById('wrap');
  const bb = document.getElementById('bb');
  const kb = document.getElementById('kb');
  const mb = document.createElement('div');
  mb.className = 'bub'; mb.id = 'mb'; mb.style.transform = 'translate(-50%,-100%)';
  wrap.appendChild(mb);
  let mT = 0, mbBench = false; // mbBench: the wee robot is talking from the bench, not walking
  let botAt = [84, 66]; // where the robot was last drawn (on the bench, in his hand, being carried), so its bubble follows it
  const rb = document.createElement('div'); // the incoming robot's bubble, in a merge conflict
  rb.className = 'bub'; rb.id = 'rb'; rb.style.transform = 'translate(-50%,-100%)'; rb.style.opacity = 0;
  wrap.appendChild(rb);
  let rT = 0, binTalk = false; // binTalk: the incoming robot's bubble comes from the bin

  // ---------- drawing helpers ----------
  const R = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(Math.round(a), Math.round(b), w, h); };
  // the thinking cog, turning clockwise: one quarter repeated four times so the teeth stay even
  const COG_FRAMES = [
    ['.....KK.......','....KLLK.KK...','..KKKLLKKFFK..','.KLLKLLLFFFK..','.KLLLLLFFFKKK.','..KLLLFFFFFSSK','.KKLLFKKFFSSSK','KLLLFFKKFSSKK.','KLLFFFFFSSSK..','.KKKFFFSSSSSK.','..KFFFSSSKSSK.','..KFFKKSSKKK..','...KK.KSSK....','.......KK.....'],
    ['......KK......','...KKKLLK.....','..KLLKLLK.KK..','..KLLLLLFKFFK.','...KLLLFFFFFK.','.KKLLLFFFFFKK.','KLLLLFKKFFSSSK','KLLLFFKKFSSSSK','.KKFFFFFSSSKK.','.KFFFFFSSSK...','.KFFKFSSSSSK..','..KK.KSSKSSK..','.....KSSKKK...','......KK......'],
    ['.......KK.....','...KK.KLLK....','..KLLKKLLKKK..','..KLLLLLFKFFK.','.KKKLLLFFFFFK.','KLLLLLFFFFFK..','KLLLLFKKFFSKK.','.KKLFFKKFSSSSK','..KFFFFFSSSSSK','.KFFFFFSSSKKK.','.KFFKFSSSSSK..','..KKKSSKKSSK..','....KSSK.KK...','.....KK.......'],
    ['........KK....','....KK.KLLK...','...KLLKKLFK...','.KKKLLLLFKKK..','KLLKLLLFFFFFK.','KLLLLLFFFFFSK.','.KKLLFKKFFSK..','..KLFFKKFSSKK.','.KLFFFFFSSSSSK','.KFFFFFSSSKSSK','..KKKFSSSSKKK.','...KFSKKSSK...','...KSSK.KK....','....KK........'],
    ['.....KK.......','....KLLKKK....','....KLLKLFK...','..KKKLLLFFK...','.KLLLLLFFFKKK.','.KLLLLFFFFFSSK','.KKLLFKKFFSSSK','KLLLFFKKFSSKK.','KLLFFFFFSSSSK.','.KKKFFFSSSSSK.','...KFFSSSKKK..','...KFSKSSK....','....KKKSSK....','.......KK.....']
  ];
  const COG_COL = { K: '#2b2233', F: '#e0b34a', S: '#a8782c', L: '#f6d47a' };
  const K = '#2b2233', BR = '#c9a14a', BL = '#ecd08a', BD = '#8a6a2a', GL = '#7fd6e0', SH = '#6b4a30';
  function mix(a, b, k) {
    const p = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const A = p(a), B = p(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  // for lines: never the same one twice running from the same set
  // what he said or did lately, per list, so nothing comes round again too soon. Each list remembers its last
  // half (at least one), so a two-line list alternates and a ten-item list never repeats within five goes.
  // A shared key lets two lists keep one memory (the thinking openers and the daft ones). Kept in the webview's
  // saved state, so reloading the window doesn't wipe it.
  const saved = (vscode.getState && vscode.getState()) || {};
  const recent = new Map(Object.entries(saved.recent || {}));
  const THINK_MUTTERS = ['<insert thinking noises here>', 'My cogs are turning...', '...thinking, planning, definitely not procrastinating...'];
  const pickNew = (a, key) => {
    const k = key || a.join('|'), was = recent.get(k) || [];
    const keep = Math.max(1, Math.floor(a.length / 2));
    const fresh = a.filter((x) => !was.slice(0, keep).includes(x));
    const v = pick(fresh.length ? fresh : a);
    recent.set(k, [v, ...was.filter((x) => x !== v)].slice(0, 8));
    if (vscode.setState) try { vscode.setState({ ...((vscode.getState && vscode.getState()) || {}), recent: Object.fromEntries(recent) }); } catch (e) { /* not fatal */ }
    return v;
  };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // Robot types follow the kind of work: bug, story, task, spike.
  const TYPES = [
    { n: 'beetle-bot', c: '#b8453d' },
    { n: 'walker', c: '#4f9a8a' },
    { n: 'wheelie', c: '#5a7ab8' },
    { n: 'flyer', c: '#9a6ab8' },
    { n: 'sweeper', c: '#c47a2c' },   // chore / tech debt
    { n: 'tiny walker', c: '#7fb8a8' }, // sub-task: a wee version of the story robot
  ];
  const TOOLC = ['#9aa3ad', '#9aa3ad', '#c0c8d0', '#b8453d'];
  const tools = [
    { x: 26, d: (f) => { f(26, 15, 2, 13, '#6b4630'); f(23, 12, 8, 3, '#9aa3ad'); } },
    { x: 34, d: (f) => { f(34, 15, 2, 14, '#9aa3ad'); f(32, 12, 6, 3, '#9aa3ad'); } },
    { x: 42, d: (f) => { f(40, 12, 5, 8, '#8a5a3a'); f(41, 13, 1, 6, '#a8744e'); f(41, 20, 3, 1, '#9aa3ad'); f(42, 21, 1, 7, '#c0c8d0'); f(42, 28, 1, 1, '#7a828a'); } }, // screwdriver: handle, collar, shaft to a point
    { x: 51, d: (f) => { f(49, 19, 2, 11, '#b8453d'); f(52, 19, 2, 11, '#b8453d'); f(49, 14, 5, 5, '#9aa3ad'); } },
  ];

  // ---------- state ----------
  let t = 0, ox = 0, pose = 'idle', dir = -1, seq = null, held = 0, hasTool = true;
  let lamp = 0, dk = 0, fb = 0, letter = null, look = 0, parts = [];
  // Motion: 'full', 'calm' (the system's reduce-motion, VS Code's Reduce Motion, or the setting) or 'still'.
  // Calm keeps him moving and working, but takes out the flicker and flash: steady flames and glows, no rattling,
  // half the particles. Still is calm, and the picture only updates every couple of seconds or when someone speaks.
  let motion = 'auto';
  const reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const motionMode = () => (motion === 'auto' ? (reduceQuery && reduceQuery.matches ? 'calm' : 'full') : motion);
  const calm = () => motionMode() !== 'full';
  let build = null;            // { type, prog }
  let crate = [];              // shelved builds (types) for other branches
  // An install running: parcels come in at the door and stack up beside it. Done, he unpacks them;
  // failed, the top one falls and bursts. Each parcel slides in over its first PARCEL_IN ticks.
  let parcels = [], installing = false, nextParcel = 0, unpackFrom = -1, installNagged = false;
  const PARCEL_IN = 14, PARCEL_SPOTS = [[135, 89], [146, 89], [140, 81], [151, 81], [145, 73]];
  let letters = 0, mini = null, door = 0, outside = [];
  let awake = false, wind = 0, keySpin = 0, windSpeed = 0, keyA = 0, wakeT = 0;
  let bT = 0, kT = 0;
  let kRollAt = -1e9; // when the kettle last rolled its eyes
  const WELCOME_LEN = 220;
  let welcomeAt = -1e9; // the grand opening (below): while it plays, only its own lines get said
  const WELCOME_LINES = new Set(['*drumroll*', 'Where every ticket becomes a robot.', 'Where anything is possible.', 'Where the only limit... is yourself.', "It's a shed.", "...It's a shed."]);
  // When he and the kettle would talk over each other and there's no room side by side, the second one waits
  // until the first has finished, then says it. Whoever is already talking keeps their spot, so no bubble jumps.
  const heldLine = { bot: null, kettle: null }, quietSince = { bot: 0, kettle: 0 };
  let bShown = -1e9, kShown = -1e9; // when each bubble went up
  let newcomer = null; // whose bubble came up second, while both are up: that one gives way
  let askAt = null; // when the kettle started offering (its fuss goes by how long it's been ignored)
  // 1 offering, 2 boiling and rattling, 3 whistling, 4 sulking; then after a while it starts again
  const KF = { boil: 600, whistle: 1200, sulk: 1270, again: 9000 };
  function kettleStage() {
    if (!asked || askAt === null) return 0;
    const f = t - askAt;
    return f < KF.boil ? 1 : f < KF.whistle ? 2 : f < KF.sulk ? 3 : 4;
  }
  function kettleFuss() {
    if (!asked || askAt === null || !awake) return;
    const f = t - askAt;
    if (f === KF.boil) say('kettle', "I'm boiling here.", 34);
    if (f === KF.whistle) say('kettle', '*WHEEEEEEEE*', 40);
    if (f === KF.sulk + 10) say('kettle', "Fine. I'll just sit here and stew.", 36);
    if (f >= KF.sulk + KF.again) { askAt = t; say('kettle', pickNew(['Cuppa? Still offering.', 'Kettle\'s on, if you want it.']), 40); }
  }
  let act = 0, away = false, heat = 0, asked = false, zoneCool = 0, react = null, armsZ = [];
  let carrying = false, carryHeat = 0, benchHeat = 0, kHeld = false, puff = 0;
  let weather = { kind: 'rain' }, sun = null, duskSaidDay = '';
  let wobbly = false, sparking = false, wobbleAt = -1e9, sparkSaid = false; // errors hanging about: the robot shakes and smokes, then sparks, before anything goes bang
  function trickOrTreat() { // swapping between branches on Halloween: a knock at the door, more or less
    if (!holiHas('halloween') || t - lastTrick < 600) return;
    lastTrick = t;
    later('bot', 'Trick or treat?', 22, 3200); later('kettle', pickNew(['Trick.', 'Treat. Just this once.'], 'trickortreat'), 22, 5800);
  }
  let lastTrick = -1e9;
  function crashLines() { // the app's fallen over while running
    const line = pickNew(['It worked on my machine!', 'Och! It fell over!', "That wasn't in the plan."], 'crash');
    say('bot', line, 26);
    later('kettle', line.startsWith('It worked') ? 'It IS your machine.' : pickNew(['Well, that crashed.', 'And down it goes.'], 'crashk'), 26, 2200);
  }
  function errorRemark() {
    // (kept in the workshop: it's his wee robots that are smoking, not your code)
    if (Math.random() < 0.65) say('bot', pickNew(['Errors give my wee robots character.', 'Every mistake is a learning opportunity.', "It's just a happy little accident."], 'errbot'), 28);
    else say('kettle', pickNew(['The absolute state of that.', "I'm sure he knows what he's doing..."], 'errkettle'), 26);
  }
  let site = null, cones = false, beaconAt = -1e9, hardHat = false, failStreak = 0, paperAt = -1e9; // builds: hard hat, hi-vis, clipboard; failed: beacon, cones
  let forceThink = null, goldNext = false, shineUntil = 0, sigUntil = 0, sigDir = 1, agentOffAt = -1e9; // preview page only: play a chosen thinking moment
  let thinkSince = 0, nextGetGoing = 0; // when this thinking spell began; when he may next remark on getting going
  let fizzT = 0, toolSpot = 'right', toolShown = false, firstThink = true, nextDaydream = 200, testing = false, testSince = 0, nextNerves = 0, calmUntil = 0, robotHop = 0, nextAgentLine = 0, nextDream = Math.floor(rnd(50, 300)), discoT = 0, goldUntil = 0, fixing = false, binBits = 0, gone = false, sweepK = 0, tapedUntil = 0, lastFix = -1, nextMutter = 0, boom = 0, nextForge = 900, nextChat = 600, broken = false, nextLook = 300, nextSwap = 0, nextBin = 0, nextIdle = 0, hintT = 200, heldPart = 0;
  let boardHeld = null, hasPart = false, partCol = BR, boardText = '', boardN = 0, writing = false, pendingEvents = [], handY = 40;
  let pendingTake = null; // a ticket he's busy writing up, not yet on the bench
  let windsNeeded = 2, seen = false, agentOn = false, lastTrip = -1000;
  let phase = { dawn: 0, gold: 0 }, mallowK = 0, marshDay = '';
  let clockOffset = 0; const nowMs = () => Date.now() + clockOffset;
  let workF = 0, rampMul = 1, nextWipe = 0; // how long he's been hard at it, for the ramp-up
  // How chatty he is when nobody's prompted him (the "Chattiness" setting): gaps between remarks are this many times as long.
  const TALK = { quiet: 2, normal: 1, chatty: 0.5 };
  let talkMul = 1;
  const gap = (a, b) => Math.floor((rnd(a, b) * talkMul) / rampMul);
  const ramp = () => (t < calmUntil ? 0 : workF > 1500 ? 2 : workF > 600 ? 1 : 0); // 0 one tool, 1 two tools, 2 oily sweat
  let coreEnd = 16 * 60, lateAfter = 17 * 60 + 30, nearlyDay = '', lateDay = '', nextLate = 0;
  const PARTC = ['#9aa3ad', BR, '#b8453d', '#5a7ab8', '#4f9a8a'];

  const WX = 104, WY = 8, WW = 40, WH = 34;
  const farH = (i) => Math.round(28 + Math.sin(i * 0.15 + 1) * 3);
  const nearH = (i) => Math.round(35 + Math.sin(i * 0.22 + 3) * 2);
  const rain = Array.from({ length: 30 }, () => ({ x: WX + Math.random() * WW, y: WY + Math.random() * WH }));
  const snow = Array.from({ length: 24 }, () => ({ x: WX + Math.random() * WW, y: WY + Math.random() * WH, p: Math.random() * 6 }));
  const clouds = Array.from({ length: 3 }, (_, i) => ({ x: WX + i * 15 + Math.random() * 8, y: WY + 3 + Math.random() * 8, w: 8 + Math.random() * 6 }));
  const stars = Array.from({ length: 10 }, () => ({ x: WX + 2 + Math.floor(Math.random() * 36), y: WY + 2 + Math.floor(Math.random() * 14) }));

  // parts → base and legs → body → finished (eyes, antenna, key)
  // the height of the top of the robot on the bench, so tools land on it rather than in the air
  const botTop = () => (build && stageOf() >= 3 ? (build.type === 5 ? 60 : 57) : 61);
  // while tests run, a finished-looking robot paces up and down the bench
  const pacing = () => testing && awake && build && !broken && !mini && stageOf() >= 3;
  const paceX = () => { if (!pacing()) return 84; const p = (t % 90) / 90; return Math.round(78 + (p < 0.5 ? p * 2 : 2 - p * 2) * 22); };
  const realStage = () => (build ? (build.prog < 0.2 ? 1 : build.prog < 0.5 ? 2 : build.prog < 0.8 ? 3 : 4) : 0);
  // what's actually on the bench: new parts only go on when he's working on it (see fitParts),
  // so nothing appears by magic while he's mopping his brow or off at the kettle
  const stageOf = () => { if (!build) return 0; const r = realStage(); if (build.seen === undefined || build.seen > r) build.seen = r; return build.seen; };
  const building = () => (!!build && !mini) || benchTaken(); // main's robot on the bench counts: he works on that

  // ---------- speech ----------
  // A test result that comes back very fast waits until he's had a couple of seconds of nerves
  function waitNerves(name, m) {
    const left = testing ? 20 - (t - testSince) : 0;
    if (left <= 0) return false;
    setTimeout(() => events[name](m), left * 100);
    return true;
  }
  // Scottish lines for Scotland (from the location setting, or forced in settings); plainer ones for everyone else
  let scots = true;
  const PLAIN = {
    'It wisnae me!': "It wasn't me!",
    'Taps aff weather!': 'T-shirt weather!',
    'Baltic out there.': 'Freezing out there.',
    'Morning. Dreich out there.': 'Morning. Grim and grey out there.',
    'Och!': 'Oh!', 'Och.': 'Oh.', 'Och, again?!': 'Oh, again?!',
    "Aye, that'll do.": "Yep, that'll do.", 'Aye, that goes there.': 'Yep, that goes there.', 'Aye, aye.': 'Hello, hello.',
    'Last wee push, then home.': 'One last push, then home.',
    "I'm a cosy wee robot.": "I'm a cosy little robot.", 'Off you go, wee one!': 'Off you go, little one!',
    "Finishing at this time? You're stealing a living!": 'Finishing at this time? Nice work if you can get it!',
  };
  const loc = (txt) => (scots ? txt : PLAIN[txt] || txt);
  // the robot on the bench says something (it has its own bubble)
  function miniSay(txt, dur, anyStage) {
    if (mini || !build || (!anyStage && stageOf() < 3)) return;
    if (window.__tockTest) window.__tockTest.said.push([t, 'robot', txt]);
    rb.style.opacity = 0; rT = 0;
    mb.textContent = loc(txt); mb.style.fontSize = bb.style.fontSize; mbBench = true; mb.style.opacity = 1; mT = Math.round((dur || 26) * 1.4);
  }
  // Starting work after a proper think: now and then he says so, and the kettle has an opinion.
  function backToWork(force) {
    if (!force && (!awake || seq || react || away || site || !build || Math.random() > 0.35 || t < nextGetGoing)) return;
    nextGetGoing = t + 12000; // twenty minutes at most once
    const pairs = [
      ['Right. ~~Tock~~ Talk is cheap.', "Oh, he's actually doing something."],
      ["Shareholders won't believe how much value I'm creating.", 'Corporate shill.'],
      ['Time to smash my KPIs.', 'Corporate shill.'],
      ['Tock the wind-up tinkerer is on the case!', 'Wind-up merchant, more like.'],
    ];
    const pool = festive().xmas && Math.random() < 0.5 ? (santaNow() ? XMAS_PAIRS.concat(SANTA_PAIRS) : XMAS_PAIRS) : pairs; // December: he's in the spirit; the kettle isn't
    const line = pickNew(pool.map((p) => p[0])), reply = pool.find((p) => p[0] === line)[1];
    if (line.startsWith('Tock the wind-up')) run([{ n: 30, pose: 'flex' }, { n: 4, pose: 'idle' }]); // the heroic bit, biceps and all
    say('bot', line, 30);
    later('kettle', reply, 24, 3200);
  }
  const saidAt = new Map();
  // A back-and-forth (a line now, the reply a few seconds later) is one conversation: anything else he'd say in the
  // middle of it waits until it's over, so the joke isn't trampled.
  let chatUntil = 0, heldAt = -1, heldBy = 0, holdNext = 0;
  // A reply belongs to the line it answers. If that line (said this same tick) was held back, or is waiting for
  // the other bubble to clear, the reply is pinned to it and goes the same distance behind it once it's actually
  // said; if the opener's dropped, so is the reply. So a reply never turns up early, alone, or not at all.
  let lastSay = null;
  const followers = new Map();
  function later(who, txt, dur, ms) {
    if (lastSay && lastSay.t === t && lastSay.who !== who && !lastSay.shown) {
      if (lastSay.dropped) return;
      const f = followers.get(lastSay.txt) || []; f.push({ who, txt, dur, ms }); followers.set(lastSay.txt, f);
      return;
    }
    if (heldAt === Date.now()) ms += heldBy; // its opening line was just held back: the reply keeps its distance behind it
    chatUntil = Math.max(chatUntil, Date.now() + ms + Math.round((dur || 30) * 140 * 0.6));
    setTimeout(() => say(who, txt, dur, true), ms);
  }
  function say(who, txt, dur, inChat) {
    lastSay = { who, txt, t, shown: false, dropped: false };
    if (t - welcomeAt >= 0 && t - welcomeAt < WELCOME_LEN && !WELCOME_LINES.has(txt)) { lastSay.dropped = true; return; } // nothing else gets a word in during the grand opening (a sleep-talk reply still on its way, say)
    if (!inChat && Date.now() < chatUntil) { // held till the conversation's over, then one after another, not all at once
      const slot = Math.max(chatUntil + 400, holdNext), wait = slot - Date.now();
      if (wait > 12000) { lastSay.dropped = true; return; } // a pile-up: let this one go rather than say it long after the fact
      holdNext = slot + Math.round((dur || 30) * 100);
      heldAt = Date.now(); heldBy = wait; setTimeout(() => say(who, txt, dur, true), wait); return;
    }
    if (t - (saidAt.get(txt) ?? -1e9) < 300) { lastSay.dropped = true; followers.delete(txt); return; } // just said that
    const el = who === 'bot' ? bb : kb, other = who === 'bot' ? kb : bb;
    if (on(other)) {
      // one of them talking at a time: hold this line till the other's bubble has gone, so neither jumps about.
      // The other one's cut short if need be, once it's been up long enough to read.
      if (heldLine[who] && heldLine[who][0] !== txt) { setTimeout(() => say(who, txt, dur, true), 1500); return; } // someone's already waiting: queue behind them, don't push them out
      heldLine[who] = [txt, dur, t];
      const shown = t - (who === 'bot' ? kShown : bShown), keep = Math.max(4, 24 - shown);
      if (who === 'bot') kT = Math.min(kT, keep); else bT = Math.min(bT, keep);
      return;
    }
    if (window.__tockTest) window.__tockTest.said.push([t, who, txt]);
    saidAt.set(txt, t);
    if (lastSay && lastSay.txt === txt) lastSay.shown = true;
    const fl = followers.get(txt);
    if (fl) { // its replies, now it's actually been said
      followers.delete(txt);
      fl.forEach((r) => { chatUntil = Math.max(chatUntil, Date.now() + r.ms + Math.round((r.dur || 30) * 140 * 0.6)); setTimeout(() => say(r.who, r.txt, r.dur, true), r.ms); });
    }
    newcomer = null;
    heldLine[who] = null;
    // ~~word~~ is drawn struck through (his "Tock... I mean talk" slip); everything else stays plain text
    el.textContent = '';
    loc(txt).split(/~~(.*?)~~/).forEach((part, i) => {
      if (!part) return;
      if (i % 2) { const st = document.createElement('s'); st.textContent = part; el.appendChild(st); }
      else el.appendChild(document.createTextNode(part));
    });
    el.style.opacity = 1;
    const d = Math.round((dur || 30) * 1.4); // long enough to notice
    if (who === 'bot') { bT = d; bShown = t; } else { kT = d; kShown = t; }
    placeBubbles();
  }
  // Put a bubble with its bottom at (px, py) in scene pixels, centred or left-aligned,
  // then nudge it so it always stays inside the scene however small the panel is.
  function place(el, px, py, centred, aim = px) {
    if (el.style.opacity === '0' || !el.textContent) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    let left = (px / 160) * W - (centred ? w / 2 : 0), top = (py / 100) * H - h;
    left = Math.max(2, Math.min(W - w - 2, left));
    top = Math.max(2, Math.min(H - h - 2, top));
    el.style.transform = 'none'; el.style.left = left + 'px'; el.style.top = top + 'px';
    el.dataset.aim = aim; aimTail(el);
  }
  function aimTail(el) { // the bubble's wee tail sits under whoever is talking
    const W = wrap.clientWidth, w = el.offsetWidth, sx = (+el.dataset.aim / 160) * W - el.offsetLeft;
    el.style.setProperty('--tx', Math.max(14, Math.min(w - 14, sx)) + 'px');
    el.dataset.side = sx < w / 2 ? 'l' : 'r'; // which way the tail leans (the robots' bubbles use it)
  }
  const on = (el) => el.style.opacity !== '0' && el.style.opacity !== '' && el.textContent;
  function placeBubbles(trying) {
    place(bb, (awake ? 80 : 102) + ox, awake ? 12 : 34, true, (awake ? 73 : 102) + ox); // tail lands left of his antenna, so it's him talking, not it
    place(kb, 3, 18, false, 10);
    // both talking at once: if the bubbles overlap, his slides right of the kettle's when there's room
    if (!on(bb) || !on(kb)) { newcomer = null; return false; }
    const clash = () => kb.offsetLeft < bb.offsetLeft + bb.offsetWidth && bb.offsetLeft < kb.offsetLeft + kb.offsetWidth
      && kb.offsetTop < bb.offsetTop + bb.offsetHeight && bb.offsetTop < kb.offsetTop + kb.offsetHeight;
    if (!clash()) return false;
    const right = kb.offsetLeft + kb.offsetWidth + 4;
    if (right + bb.offsetWidth <= wrap.clientWidth - 2) { bb.style.left = right + 'px'; aimTail(bb); return false; }
    if (trying) return true; // no room: the caller holds the new line back
    // already both up and now clashing (he walked, say): the one that came second drops out of the way
    if (newcomer === 'bot') bb.style.top = Math.min(wrap.clientHeight - bb.offsetHeight - 2, kb.offsetTop + kb.offsetHeight + 3) + 'px';
    else kb.style.top = Math.min(wrap.clientHeight - kb.offsetHeight - 2, bb.offsetTop + bb.offsetHeight + 3) + 'px';
    return false;
  }
  // Ambient chatter (mutters, daydreams, idle bits, the kettle's time-of-day remarks) only when it's quiet:
  // nobody mid-line, nothing waiting its turn, a few seconds since the last line, and a while since anything
  // happened, so a scripted moment with gaps in it (a push, a merge) never gets a daydream dropped into it.
  let lastSaidAt = -1e9, ambientQuietUntil = 0;
  const ambientOk = () => t >= ambientQuietUntil && t - lastSaidAt > 35 && !heldLine.bot && !heldLine.kettle;
  function bubbles() {
    if ([bb, kb, rb, mb].some((el) => el.style.opacity === '1' && el.textContent)) lastSaidAt = t;
    placeBubbles();
    if (bT > 0 && --bT === 0) bb.style.opacity = 0;
    if (mT > 0) {
      if (mini) { mb.style.fontSize = bb.style.fontSize; place(mb, mini.x + 5, mini.y - 16, true); }
      else if (mbBench) place(mb, botAt[0] + 5, botAt[1] - 16, true);
      if (--mT === 0 || (!mini && !mbBench)) { mb.style.opacity = 0; mT = 0; mbBench = false; }
    }
    if (kT > 0 && --kT === 0) kb.style.opacity = 0;
    // a held line goes once the other has been quiet a moment, so it reads as a reply; stale ones are dropped
    for (const who of ['bot', 'kettle']) {
      const other = who === 'bot' ? kb : bb;
      if (on(other)) quietSince[who] = t;
      const h = heldLine[who];
      if (h && t - h[2] > 150) { heldLine[who] = null; followers.delete(h[0]); }
      else if (h && t - quietSince[who] >= 3) say(who, h[0], h[1], true);
    }
    if (rT > 0) {
      rb.style.fontSize = bb.style.fontSize;
      if (duckTalk) place(rb, 73, 36, true);
      else if (angelTalk) place(rb, AX + 5, Math.max(24, angelY() - 25), true); else place(rb, binTalk ? 118 : RIVAL_X + 5, binTalk ? 80 : 50, true);
      if (--rT === 0 || (!rival && !binTalk && !duckTalk && !(angelTalk && angel))) { rb.style.opacity = 0; rT = 0; binTalk = false; angelTalk = false; duckTalk = false; }
    }
  }

  // ---------- sprites ----------
  function blob(cx, cy, r, col) { for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); R(cx - w, cy + dy, 2 * w + 1, 1, col); } }
  function ring(cx, cy, w, h, glint) {
    R(cx - Math.floor(w / 2) - 1, cy - Math.floor(h / 2) - 1, w + 2, h + 2, K);
    R(cx - Math.floor(w / 2), cy - Math.floor(h / 2), w, h, glint ? '#fff4c0' : BR);
    if (w >= 3 && h >= 3) R(cx - Math.floor(w / 2) + 1, cy - Math.floor(h / 2) + 1, w - 2, h - 2, K);
  }
  // Wind-up key seen with its shaft vertical (asleep) or horizontal (walking side-on).
  function keyVertShaft(cx, topY, s, glint) {
    const a = Math.abs(s), w = Math.max(1, Math.round(5 * a)), off = Math.round(1 + 4 * a);
    R(cx - 1, topY, 3, 10, K); R(cx, topY + 1, 1, 9, BD);
    ring(cx - off, topY - 3, w, 6, glint); ring(cx + off, topY - 3, w, 6, glint);
    R(cx - 1, topY - 4, 3, 3, K); R(cx, topY - 3, 1, 1, BL);
  }
  function keyHorizShaft(bx, cy, front, s) {
    const a = Math.abs(s), h = Math.max(1, Math.round(5 * a)), off = Math.round(1 + 4 * a);
    const sx = front < 0 ? bx : bx - 6;
    R(sx, cy - 1, 7, 3, K); R(sx, cy, 7, 1, BD);
    const ex = front < 0 ? bx + 8 : bx - 8;
    ring(ex, cy - off, 6, h, false); ring(ex, cy + off, 6, h, false); R(ex - 1, cy - 1, 3, 3, K);
  }
  function kettle(kx, ky, face, lidUp) {
    const elf = santaNow(); // Santa week: the kettle's an elf, and green with it
    if (holiKey() === 'halloween') { // a skull kettle: bone white, dark sockets
      R(kx, ky, 11, 8, K); R(kx + 1, ky + 1, 9, 7, '#e8e2d2'); R(kx + 2, ky + 2, 2, 1, '#ffffff');
      R(kx - 3, ky + 2, 3, 2, K); R(kx - 3, ky + 3, 2, 1, '#e8e2d2');
      R(kx + 11, ky + 1, 3, 1, K); R(kx + 13, ky + 1, 1, 6, K); R(kx + 11, ky + 6, 3, 1, K);
      R(kx + 4, ky - 2 - (lidUp ? 1 : 0), 3, 2, K);
      R(kx + 2, ky + 3, 3, 2, K); R(kx + 6, ky + 3, 3, 2, K); R(kx + 5, ky + 5, 1, 1, K); [3, 5, 7].forEach((a) => R(kx + a, ky + 6, 1, 1, K));
      return;
    }
    R(kx, ky, 11, 8, K); R(kx + 1, ky + 1, 9, 7, elf ? mix('#3a8a4a', '#4aa85a', heat * 0.6) : mix('#c8744a', '#e0603a', heat * 0.6)); R(kx + 2, ky + 2, 2, 2, elf ? '#8ad09a' : '#e8a878');
    R(kx - 3, ky + 2, 3, 2, K); R(kx - 3, ky + 3, 2, 1, elf ? '#3a8a4a' : '#c8744a');
    R(kx + 11, ky + 1, 3, 1, K); R(kx + 13, ky + 1, 1, 6, K); R(kx + 11, ky + 6, 3, 1, K);
    R(kx + 4, ky - 2 - (lidUp ? 1 : 0), 3, 2, K);
    if (face === 'cross') { R(kx + 2, ky + 3, 3, 1, K); R(kx + 7, ky + 3, 3, 1, K); R(kx + 3, ky + 4, 1, 1, K); R(kx + 7, ky + 4, 1, 1, K); R(kx + 4, ky + 6, 3, 1, K); }
    else if (face === 'lit') { R(kx + 3, ky + 3, 2, 2, '#fff4c0'); R(kx + 7, ky + 3, 2, 2, '#fff4c0'); R(kx + 4, ky + 6, 3, 1, K); }
    else if (face === 'roll') { // a slow eye roll: up, across the top, and down again on the other side
      const k = Math.min(1, Math.max(0, (t - kRollAt) / 14)), px = k < 0.5 ? 0 : 1, py = k < 0.15 || k > 0.85 ? 1 : 0;
      R(kx + 3, ky + 3, 2, 2, '#ffffff'); R(kx + 7, ky + 3, 2, 2, '#ffffff'); R(kx + 3 + px, ky + 3 + py, 1, 1, K); R(kx + 7 + px, ky + 3 + py, 1, 1, K); R(kx + 4, ky + 6, 3, 1, K);
    }
    else if (face === 'wide') { R(kx + 3, ky + 3, 2, 2, '#ffffff'); R(kx + 7, ky + 3, 2, 2, '#ffffff'); R(kx + 4, ky + 4, 1, 1, K); R(kx + 8, ky + 4, 1, 1, K); R(kx + 4, ky + 6, 3, 1, K); }
    else { R(kx + 3, ky + 4, 1, 1, K); R(kx + 7, ky + 4, 1, 1, K); R(kx + 4, ky + 6, 3, 1, K); }
  }
  function tag(px, by) { R(px + 10, by - 10, 1, 3, '#d8d4cc'); R(px + 9, by - 7, 4, 4, K); R(px + 10, by - 6, 2, 2, '#f3ead2'); }
  // The wee robots, side-on and facing right (towards the door): a body, a head
  // at the front with an eye, an antenna angled up and forwards, and a wind-up
  // key on top. Built from the ground up: 1 parts, 2 feet + lower body,
  // 3 body + head, 4 finished (eye, antenna, key, details).
  function minibot(ti, px, by, st, aw, f) {
    const col = TYPES[ti].c, light = mix(col, '#ffffff', 0.18), eye = aw ? GL : '#4a4a50', stp = f % 4 < 2;
    if (st === 1) { R(px, by - 2, 3, 2, '#9aa3ad'); R(px + 4, by - 3, 3, 3, col); R(px + 8, by - 2, 2, 2, BD); R(px + 5, by - 5, 1, 1, K); return; }
    const box = (x0, y0, w, h, c) => { R(x0, y0, w, h, K); R(x0 + 1, y0 + 1, w - 2, h - 2, c); };
    const head = (hx, hy, sz) => {
      box(hx, hy, sz, sz, light);
      if (st >= 4) {
        R(hx + sz - 2, hy + 1, 1, 2, eye);
        // antenna, up and forwards, with a blinking bulb
        R(hx + sz - 2, hy - 1, 1, 1, K); R(hx + sz - 1, hy - 2, 1, 1, K);
        R(hx + sz - 1, hy - 4, 2, 2, K); R(hx + sz, hy - 4, 1, 1, aw ? (f % 10 < 5 ? '#e85a4a' : '#f6c84c') : BD);
      }
    };
    const key = (kx, ky) => { // a wee copy of his own key: two brass loops on a stalk, on top of the body
      if (st < 4) return;
      const a = mini && mini.spin ? Math.abs(Math.cos(f * 0.9)) : aw ? Math.abs(Math.cos(f * 0.25)) : 1;
      const w = Math.max(1, Math.round(3 * a)), off = Math.round(1 + a), cy = ky - 6;
      R(kx - 1, ky - 4, 3, 5, K); R(kx, ky - 4, 1, 5, BR);               // a bronze stalk, fixed into the body
      ring(kx - off, cy, w, 3, false); ring(kx + off, cy, w, 3, false);
      if (w >= 3) { R(kx - off, cy, 1, 1, BD); R(kx + off, cy, 1, 1, BD); } // brass-dark holes, not pupils
      R(kx, cy, 1, 1, K);
    };
    if (ti === 0) { // beetle-bot: low shell, three pairs of legs
      [1, 4, 7].forEach((a) => R(px + a + (aw && stp ? 1 : 0), by - 2, 1, 2, K));
      if (st >= 3) { box(px, by - 8, 10, 6, col); head(px + 8, by - 8, 4); }
      else box(px, by - 5, 10, 3, col);
      if (st >= 4) { R(px + 4, by - 7, 1, 4, mix(col, '#000000', 0.3)); R(px + 2, by - 6, 1, 1, K); R(px + 6, by - 5, 1, 1, K); key(px + 3, by - 8); }
    }
    if (ti === 1) { // walker: two legs, boxy body
      R(px + 2, by - 3, 2, 3 + (aw && stp ? -1 : 0), K); R(px + 5, by - 3, 2, 3 + (aw && !stp ? -1 : 0), K);
      if (st >= 3) { box(px, by - 9, 9, 7, col); head(px + 7, by - 12, 5); }
      else box(px, by - 5, 9, 3, col);
      if (st >= 4) key(px + 3, by - 9);
    }
    if (ti === 2) { // wheelie: one big wheel
      R(px + 1, by - 3, 7, 3, K); R(px + 3, by - 2, 2, 1, aw && stp ? '#9aa3ad' : '#6a7078');
      if (st >= 3) { box(px, by - 10, 9, 8, col); head(px + 7, by - 12, 5); }
      else box(px, by - 6, 9, 4, col);
      if (st >= 4) key(px + 3, by - 10);
    }
    if (ti === 3) { // flyer: hovers, wee wings flapping
      R(px + 3, by - 2, 1, 2, K); R(px + 6, by - 2, 1, 2, K);
      if (st >= 3) { box(px + 1, by - 8, 8, 6, col); head(px + 7, by - 10, 4); }
      else box(px + 1, by - 5, 8, 3, col);
      if (st >= 4) { const up = aw && stp; R(px + 1, by - (up ? 11 : 9), 4, 1, '#d8dde4'); R(px + 1, by - (up ? 10 : 9), 1, 1, K); key(px + 5, by - 8); }
    }
    if (ti === 4) { // sweeper: a brush skirt instead of legs, broom over the back
      R(px, by - 2, 10, 2, K); for (let i = 0; i < 5; i++) R(px + 1 + i * 2 + (aw && stp ? 1 : 0), by - 1, 1, 1, '#d8b060');
      if (st >= 3) { box(px, by - 10, 9, 8, col); head(px + 7, by - 12, 5); }
      else box(px, by - 6, 9, 4, col);
      if (st >= 4) { R(px - 1, by - 13, 1, 9, '#6b4630'); R(px - 2, by - 15, 3, 2, '#d8b060'); key(px + 4, by - 10); }
    }
    if (ti === 5) { // tiny walker: a wee version of the story robot
      R(px + 2, by - 2, 1, 2 + (aw && stp ? -1 : 0), K); R(px + 4, by - 2, 1, 2 + (aw && !stp ? -1 : 0), K);
      if (st >= 3) { box(px + 1, by - 6, 6, 4, col); head(px + 5, by - 8, 4); }
      else box(px + 1, by - 4, 6, 2, col);
      if (st >= 4) key(px + 3, by - 6);
    }
  }
  // A robot drawn smaller as it walks back across the floor towards the door (feet at px, by)
  const headCnv = document.createElement('canvas'); headCnv.width = 160; headCnv.height = 100;
  const farCnv = document.createElement('canvas'); farCnv.width = 32; farCnv.height = 32;
  const floorScale = (by) => Math.max(0.7, Math.min(1, 1 - (84 - by) * 0.025)); // full size at the front, ~0.7 at the door
  // Gold-plating: draw a robot as usual into a spare canvas, then repaint everything but its outline in golds.
  const goldCnv = document.createElement('canvas'); goldCnv.width = 160; goldCnv.height = 100;
  const GOLDS = [[0x8a, 0x5a, 0x1a], [0xc9, 0x93, 0x2e], [0xf0, 0xc0, 0x48], [0xff, 0xec, 0xa0]];
  function gilded(on, draw) { repaint(on ? goldPx : null, draw); }
  function goldPx(d, i, lum) { const g = GOLDS[lum < 95 ? 0 : lum < 150 ? 1 : lum < 215 ? 2 : 3]; d[i] = g[0]; d[i + 1] = g[1]; d[i + 2] = g[2]; }
  function incomingPx(d, i) { // the same robot from the other branch: its colours turned round the colour wheel
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return;
    const dd = mx - mn, sat = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
    let h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
    h = ((h / 6 + 0.42) % 1);
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
    const f = (tt) => { tt = (tt + 1) % 1; return tt < 1 / 6 ? p + (q - p) * 6 * tt : tt < 0.5 ? q : tt < 2 / 3 ? p + (q - p) * (2 / 3 - tt) * 6 : p; };
    d[i] = f(h + 1 / 3) * 255; d[i + 1] = f(h) * 255; d[i + 2] = f(h - 1 / 3) * 255;
  }
  function repaint(px, draw) {
    if (!px) { draw(); return; }
    const keep = x, o = goldCnv.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, 160, 100); o.setTransform(keep.getTransform()); o.globalAlpha = 1;
    x = o; try { draw(); } finally { x = keep; }
    o.setTransform(1, 0, 0, 1, 0, 0);
    const img = o.getImageData(0, 0, 160, 100), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const lum = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
      if (lum < 55) continue; // the dark outline stays
      px(d, i, lum);
    }
    o.putImageData(img, 0, 0);
    keep.save(); keep.setTransform(1, 0, 0, 1, 0, 0); keep.drawImage(goldCnv, 0, 0); keep.restore();
  }
  function minibotAt(ti, px, by, st, aw, f, sc) {
    if (sc >= 0.98) { minibot(ti, px, by, st, aw, f); return; }
    const keep = x, o = farCnv.getContext('2d');
    o.clearRect(0, 0, 32, 32); x = o;
    try { minibot(ti, 10, 28, st, aw, f); } finally { x = keep; }
    x.imageSmoothingEnabled = false;
    const w = Math.round(32 * sc);
    x.drawImage(farCnv, Math.round(px + 5 - 15 * sc), Math.round(by - 28 * sc), w, w);
  }
  // Draw one robot onto any canvas: used by the preview page's robot gallery.
  window.__workshopRobot = (cnv, ti, st, frame) => {
    const keep = x;
    x = cnv.getContext('2d');
    try { x.clearRect(0, 0, cnv.width, cnv.height); minibot(ti, 5, cnv.height - 2, st, true, frame); } finally { x = keep; }
  };

  // Whatever is on the robot (glue, tape, a fresh gold shine), drawn where the robot sits on the bench;
  // shift the canvas first to draw it on the robot wherever it is (in his hand, say).
  // the wee cone on the build robot's head (on a failed build), drawn as if the robot were at (84, 66), like the tape and glue
  const HEADS = { 0: [92, 58, 4], 1: [91, 54, 5], 2: [91, 54, 5], 3: [91, 56, 4], 4: [91, 54, 5], 5: [89, 58, 4] };
  function headCone() {
    if (!cones || !build || broken || stageOf() < 3) return; // no head, no cone
    const [hx, hy, sz] = HEADS[build.type] || HEADS[1], c = hx + Math.floor(sz / 2);
    [[1, '#ff6a1a'], [1, '#ff6a1a'], [3, '#f3ead2'], [3, '#ff6a1a']].forEach(([w, col], i) => { const yy = hy - 5 + i; R(c - Math.floor(w / 2) - 1, yy, w + 2, 1, K); R(c - Math.floor(w / 2), yy, w, 1, col); });
    R(c - 3, hy - 1, 7, 1, K);
  }
  function stuckOn() {
    headCone();
    if (!build || broken) return;
    if (t < goldUntil) { const gy = botTop() - 57; [[85, 61, 2], [87, 60, 1], [88, 59, 2], [90, 58, 1], [91, 59, 1]].forEach(([a, b, w]) => R(a, b + gy, w, 1, '#eef2f5')); R(86, 62 + gy, 1, 2, '#eef2f5'); R(91, 60 + gy, 1, Math.min(3, 6 - gy), '#eef2f5'); } // dribbles of glue
    if (t < stitchedUntil) { // merged: stitched down the middle where the two halves joined
      x.globalAlpha = healed();
      for (let y = botTop() + 1; y < 65; y++) { R(89, y, 1, 1, '#2b2233'); if ((y - botTop()) % 3 === 1) R(88, y, 3, 1, '#e8d8a8'); }
      x.globalAlpha = 1;
    }
    if (t < tapedUntil) { R(85, 58, 8, 2, '#e8d8a8'); R(88, 55, 2, 8, '#e8d8a8'); R(85, 58, 1, 2, '#c8b888'); }
    if (t < shineUntil) { // just gold-plated: twinkles that come and go on it
      const top = botTop();
      [[86, top + 2, 0], [93, top + 5, 7], [89, 63, 4], [95, 60, 11]].forEach(([a, b, ph]) => {
        const k = (t + ph) % 14; if (k > 7) return;
        const c = k < 2 || k > 5 ? '#ffe07a' : '#fffbe0';
        R(a, b, 1, 1, c); if (k >= 2 && k <= 5) { R(a - 1, b, 3, 1, c); R(a, b - 1, 1, 3, c); }
      });
    }
  }
  // Old-fashioned broadcast rings either side of his antenna: rippling outwards when he transmits (a push),
  // inwards when he's receiving (an AI agent is editing your files).
  function signalArcs(cy, r0, dir) {
    const step = Math.floor(t / 4) % 3;
    for (let i = 0; i < 3; i++) {
      const lit = (dir > 0 ? step : 2 - step) === i, prev = ((dir > 0 ? step + 2 : 2 - step + 1) % 3 === i);
      if (!lit && !prev) continue;
      x.globalAlpha = lit ? 0.95 : 0.4;
      const r = r0 + i * 3;
      for (let a = -48; a <= 24; a += 8) { // tilted up a touch, clear of his head
        const rad = (a * Math.PI) / 180, dx = Math.round(Math.cos(rad) * r), dy = Math.round(Math.sin(rad) * r);
        R(80 + dx, cy + dy, 1, 1, '#fff4c0'); R(80 - dx, cy + dy, 1, 1, '#fff4c0');
      }
    }
    x.globalAlpha = 1;
  }
  // what he says about files changing that you weren't typing in (probably an AI agent: you're the meat proxy)
  const AGENT_LINES = ['Do I recognise a meat proxy at work?', 'Prompt engineering is still engineering, right?', 'Playing the slop machine, eh?'];
  // ---------- merge conflicts: an incoming robot, same model, other branch ----------
  // While git has conflicted files, a second robot (the incoming change) sits on the bench beside yours and the two bicker.
  // Resolved: he squashes them into one, stitched down the middle. Merge abandoned: the incoming one huffs off out the door.
  let rival = null, bumpT = 0, nextBicker = 0, stitchedUntil = 0, orbAt = -1e9; // (long ago: no orb)
  // stitches and the half-and-half colours heal: full for 30 seconds, then fading out over the next minute
  const healed = () => (t >= stitchedUntil ? 0 : Math.min(1, (stitchedUntil - t) / 600));
  const ORB = 46; // frames: rise and gather (0-28), flare (28-34), split apart (34-46)
  const RIVAL_X = 100; // room for the widest robot (15px) beside yours
  function bumpAt() { // a jump, a lean in, the clash, and bouncing apart: the bench robot's offset (the rival mirrors it)
    const k = 24 - bumpT;
    if (k < 8) return [Math.round(k / 2), -Math.round(Math.sin((k / 8) * Math.PI) * 4)];
    if (k < 12) return [4, 0];
    return [Math.max(0, 4 - (k - 12)), 0];
  }
  function orbLift() { const f = t - orbAt; return f < 0 || f >= ORB ? 0 : f < 28 ? Math.min(6, f / 3) : f < 34 ? 6 : 6 * (1 - (f - 34) / 12); }
  function drawOrb() { // a glowing ball round the robot while git tries the merge, bits of the other branch flying in
    const f = t - orbAt; if (f < 0 || f >= ORB) return;
    const cy = 57 - orbLift(), a = f < 28 ? f / 28 : f < 34 ? 1 : 1 - (f - 34) / 12;
    x.save(); x.globalAlpha = 0.32 * a + (f >= 28 && f < 34 && f % 2 ? 0.3 : 0);
    x.fillStyle = '#9fe6ff'; x.beginPath(); x.arc(89.5, cy, 11, 0, Math.PI * 2); x.fill();
    x.globalAlpha = 0.6 * a; x.strokeStyle = '#e8fbff'; x.lineWidth = 1; x.beginPath(); x.arc(89.5, cy, 11 + (t % 4 < 2 ? 0 : 0.6), 0, Math.PI * 2); x.stroke();
    x.restore();
    if (f < 26 && f % 2 === 0) { // pieces of the incoming version streaming in from the right
      const sx = 160, sy = rnd(38, 72), n = 12, col = build ? TYPES[build.type].c : '#9aa3ad';
      parts.push({ x: sx, y: sy, dx: (89 - sx) / n, dy: (cy - sy) / n, l: n, c: pick(['#7fd6e0', '#9fe6ff', col, '#9aa3ad']) });
    }
    if (f === 34) { rival = { t: build ? build.type : 0, stage: stageOf(), emergeAt: t }; puff = 6; }
  }
  function drawRival() {
    let dx = 0, dy = 0;
    if (rival.emergeAt !== undefined) { const k = Math.min(1, (t - rival.emergeAt) / 12); dx -= Math.round((1 - k) * (RIVAL_X - 84)); dy -= Math.round(orbLift()); }
    if (rival.binAt !== undefined) { // swept along the bench and off the end into the bin
      const k = Math.min(1, (t - rival.binAt) / 12); dx += Math.round(k * 16); dy += Math.round(k * k * 14);
      if (k >= 1) { rival = null; return; }
    }
    if (bumpT > 0) { const [bx, by2] = bumpAt(); dx = -bx; dy = by2; }
    if (rival.squashAt) dx -= Math.round(Math.min(1, (t - rival.squashAt) / 14) * (RIVAL_X - 84));
    const cx = RIVAL_X + 5 + dx;
    x.save(); x.translate(cx, 0); x.scale(-1, 1); x.translate(-cx, 0); // facing yours
    repaint(incomingPx, () => minibot(rival.t, RIVAL_X + dx, 66 + dy, build ? stageOf() : rival.stage, false, t)); // keeps pace with yours as you work
    x.restore();
    if (bumpT === 12) { for (let i = 0; i < 6; i++) parts.push({ x: 93, y: botTop() + 2, dx: rnd(-1, 1), dy: rnd(-1.2, -0.3), l: 10, c: pick(['#fff4c0', '#f6c84c']) }); }
    if (bumpT > 0) bumpT--;
  }
  function headbutt() { bumpT = 24; }
  function bicker(peacemaker) { // the two robots have a go at each other: lines in their own bubbles, then a head-butt
    if (!rival || !build) return;
    const pairs = stageOf() < 3 ? [ // neither of them finished yet
      ["I'm all potential.", "You're all parts."],
      ["I'm nearly something.", "You're barely a robot."],
      ['I was here first.', 'Get with the times.'],
    ] : [
      ['I was here first.', 'Get with the times.'],
      ["I'm the original.", 'You smell a bit stale.'],
      ["I've got history.", "I'm what develop wants."],
    ];
    const line = pickNew(pairs.map((p) => p[0])), reply = pairs.find((p) => p[0] === line)[1];
    miniSay(line, 30, true);
    setTimeout(() => rivalSay(reply), 3000);
    setTimeout(headbutt, 6000);
    if (peacemaker) setTimeout(() => { if (rival) say('bot', pickNew(["Can't we all just get along?", 'Play nice, you two.']), 26); }, 7600); // after the clash
  }
  function conflictBeat(walkedIn) { // it's on the bench: a double take, the first row, and him sweating over it
    nextBicker = t + 900; nextDaydream = Math.max(nextDaydream, t + 600);
    const hate = Math.random() < 0.5;
    run([
      walkedIn
        ? { n: 26, pose: 'freeze', start: () => { say('bot', 'Wait. Where did you come from?', 24); if (Math.random() < 0.6) later('kettle', "Which one's the evil twin?", 26, 1800); } }
        : { n: 26, pose: 'freeze', start: () => say('bot', 'There are two of them!', 26) }, // out of the orb: say what happened, plainly
      ...(!walkedIn && Math.random() < 0.4 ? [{ n: 30, pose: 'droop', start: () => { say('bot', 'Oh FFS!', 14); later('kettle', 'Fix Forsaken Syntax?', 24, 1300); } }] : []),
      { n: 64, pose: 'anxious', start: () => bicker() },
      { n: 34, pose: 'anxious', start: () => say('bot', "Don't make me choose...", 30, true) }, // part of this scene: never queued behind a reply
      ...(hate ? [{ n: 26, pose: 'droop', start: () => say('bot', 'I hate conflict.', 26, true) }] : []),
    ]);
  }
  let angelTalk = false, duckTalk = false; // duckTalk: the bubble comes from the rubber duck in his hand
  function rivalSay(txt) {
    if (!rival && !binTalk && !angelTalk && !duckTalk) return;
    if (window.__tockTest) window.__tockTest.said.push([t, 'incoming', txt]);
    mb.style.opacity = 0; mT = 0; mbBench = false; // one robot at a time
    rb.textContent = loc(txt); rb.style.opacity = 1; rT = 34; placeBubbles();
  }
  function hotMini(px, by, h) {
    botAt = [px, by];
    if (build && broken && h === benchHeat) { // in bits: scattered parts, a bent spring, a wisp of smoke
      const col = TYPES[build.type].c;
      R(px - 4, by - 2, 3, 2, K); R(px - 3, by - 2, 1, 1, col);
      R(px + 1, by - 3, 4, 3, K); R(px + 2, by - 2, 2, 1, col);
      R(px + 7, by - 2, 3, 2, K); R(px + 8, by - 2, 1, 1, mix(col, '#ffffff', 0.18));
      R(px + 12, by - 1, 2, 1, '#9aa3ad'); R(px + 4, by - 5, 1, 1, '#9aa3ad'); R(px + 5, by - 6, 1, 1, '#9aa3ad');
      if (t % 6 === 0) parts.push({ x: px + 4 + rnd(-2, 2), y: by - 6, dx: rnd(-0.1, 0.1), dy: -0.35, l: 22, l0: 22, c: '#5a5a60', cloud: 1, rs: 0.5 });
      return;
    }
    if (!build) { R(px + 2, by - 6, 7, 6, K); R(px + 3, by - 5, 5, 4, '#9aa3ad'); R(px + 4, by - 4, 3, 2, BD); }
    else {
      gilded(build.gold, () => minibot(build.type, px, by, stageOf(), false, t, !!build.label));
      if (t < stitchedUntil && !build.gold) { // just merged: a bit of each, the right half in the incoming colours
        x.save(); x.globalAlpha = healed(); x.beginPath(); x.rect(px + 5, 0, 20, 100); x.clip();
        repaint(incomingPx, () => minibot(build.type, px, by, stageOf(), false, t, !!build.label));
        x.restore();
      }
    }
    if (h > 0) { x.globalAlpha = h * 0.75; R(px - 1, by - 14, 13, 15, '#f2a03c'); x.globalAlpha = 1; }
  }
  function limb(pts) {
    for (let pass = 0; pass < 2; pass++) {
      const s = pass ? 4 : 6, cc = pass ? (limbCol || BR) : K;
      for (let k = 0; k < pts.length - 1; k++) {
        const [x1, y1] = pts[k], [x2, y2] = pts[k + 1];
        const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
        for (let i = 0; i <= n; i++) R(x1 + ((x2 - x1) * i) / n - s / 2, y1 + ((y2 - y1) * i) / n - s / 2, s, s, pass && limbCol && k === pts.length - 2 && i >= n * 0.7 && i <= n * 0.84 ? TRIM : cc); // (Santa: white cuffs)
      }
    }
    const [hx, hy] = pts[pts.length - 1];
    R(hx - 3, hy - 3, 6, 6, K); R(hx - 2, hy - 2, 4, 4, BD);
  }
  // 3x5 chalk font for the blackboard
  const GLYPH = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
    G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
    M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
    S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101101111101', X: '101101010101101',
    Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
    4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
    '!': '010010010000010', '-': '000000111000000', _: '000000000000111', '/': '001001010100100', '#': '101111101111101', '.': '000000000000010', ':': '000010000010000',
    "'": '010010000000000',
  };
  // a little narrower than the pegboard above it, and centred under it
  const BOARD = { x: 21, y: 34, w: 36, h: 15, cx: 38 };
  const MAXCH = 16; // up to 8 a line, two lines
  const chalkText = (s) => String(s || '').toUpperCase().slice(0, MAXCH);
  let boardBranch = null, boardBang = false; // on develop/main/master: that's what's chalked up instead of the ticket; once you edit there, with a "!"
  const boardWant = () => (boardBranch ? chalkText(boardBang ? boardBranch.slice(0, MAXCH - 1) + '!' : boardBranch.slice(0, MAXCH)) : build && build.label ? chalkText(build.label) : '');
  const textW = (n) => Math.max(0, n * 4 - 1);
  // Where each chalk letter goes. Long IDs wrap to a second line, at a dash if there is one.
  function layout(text) {
    const tx = chalkText(text);
    if (!tx) return [];
    let rows;
    if (tx.length <= 8) rows = [tx];
    else {
      let cut = -1;
      for (let i = Math.min(8, tx.length - 1); i >= 3; i--) if ('-_/'.includes(tx[i - 1])) { cut = i; break; }
      if (cut < 0) cut = 8;
      rows = [tx.slice(0, cut), tx.slice(cut, cut + 8)];
    }
    const outp = [];
    rows.forEach((row, ri) => {
      const x0 = BOARD.cx - Math.floor(textW(row.length) / 2);
      const y = rows.length === 1 ? BOARD.y + 5 : BOARD.y + 3 + ri * 6;
      [...row].forEach((ch, i) => outp.push({ ch, x: x0 + i * 4, y }));
    });
    return outp;
  }
  function chalk(text, sx, sy, col) {
    [...text].forEach((ch, i) => { const g = GLYPH[ch]; if (!g) return; for (let k = 0; k < 15; k++) if (g[k] === '1') R(sx + i * 4 + (k % 3), sy + Math.floor(k / 3), 1, 1, col); });
  }
  // a tin-man oil can: wide base, cone, long thin spout, thumb pump on the handle side
  function oilCan(hx2, hy2, tipX, tipY, flip, f) {
    R(hx2 - 4, hy2, 10, 5, K); R(hx2 - 3, hy2 + 1, 8, 3, '#a8b0b8'); R(hx2 - 2, hy2 + 1, 1, 2, '#e6eaee');
    R(hx2 - 3, hy2 - 3, 8, 4, K); R(hx2 - 2, hy2 - 2, 6, 2, '#c0c6cc');
    R(hx2 - 2, hy2 - 5, 6, 3, K); R(hx2 - 1, hy2 - 4, 4, 1, '#c0c6cc');
    R(hx2 - 1, hy2 - 7, 4, 3, K); R(hx2, hy2 - 6, 2, 1, '#c0c6cc');
    const sx = hx2 + 1, sy = hy2 - 7, n = Math.max(Math.abs(tipX - sx), Math.abs(tipY - sy), 1);
    for (let i = 0; i <= n; i++) R(sx + ((tipX - sx) * i) / n, sy + ((tipY - sy) * i) / n, 1, 1, K);
    if (flip) { R(hx2 - 7, hy2 - 1, 3, 1, K); R(hx2 - 7, hy2 - 3, 1, 3, K); }
    else { R(hx2 + 6, hy2 - 1, 3, 1, K); R(hx2 + 8, hy2 - 3, 1, 3, K); }
    if (f % 5 === 0 && f > 1) parts.push({ x: tipX + ox, y: tipY + 1, dx: 0, dy: 0.7, l: 10, c: '#6b4a1a' });
  }
  const mallowCol = (k) => (k <= 1 ? mix('#f6f0e6', '#c98a42', k) : mix('#c98a42', '#4a2a1a', Math.min(1, (k - 1) / 0.4)));
  function mallow(mx, my) { R(mx - 2, my - 2, 4, 4, K); R(mx - 1, my - 1, 2, 2, mallowCol(mallowK)); if (mallowK > 0.6) R(mx - 1, my, 1, 1, mallowK > 1.1 ? '#2a1a10' : '#8a5a2a'); }
  // the part-feeding cycle: -1 most of the time, 0..15 while a part goes tray -> robot
  function feedC(f) {
    const r = ramp(); if (r < 1) return -1;
    const every = r >= 2 ? 50 : 80, c = f % every;
    return c < 16 ? c : -1;
  }
  // the tool in his working hand, each doing its own job
  function workTool(hx, hy, f, per) {
    toolShown = true;
    if (held === 0) { // hammer held flat, head at the far end pointing down, so the head strikes
      R(hx - 9, hy - 1, 9, 2, K); R(hx - 8, hy - 1, 8, 1, '#6b4630');
      R(hx - 12, hy - 3, 4, 6, K); R(hx - 11, hy - 2, 2, 4, '#9aa3ad'); R(hx - 11, hy - 2, 1, 1, '#c0c8d0');
      return;
    }
    if (held === 1) { // spanner: shaft from his hand, open jaw on the robot
      R(hx - 6, hy - 1, 6, 2, K); R(hx - 5, hy - 1, 5, 1, '#9aa3ad');
      R(hx - 9, hy - 3, 3, 5, K); R(hx - 8, hy - 2, 1, 3, '#9aa3ad'); R(hx - 7, hy - 3, 1, 1, '#9aa3ad'); R(hx - 7, hy + 1, 1, 1, '#9aa3ad');
      return;
    }
    if (held === 2) { // screwdriver, angled down and in, tip on the robot, handle turning
      R(hx - 1, hy - 2, 4, 4, K); R(hx, hy - 1, 2, 2, f % 4 < 2 ? '#8a5a3a' : '#c08a5a');
      for (let i = 1; i <= 5; i++) R(hx - i, hy + 1 + i, 1, 1, '#c0c8d0');
      return;
    }
    // pliers: jaws opening and closing on a wee wire
    const open = f % per < per / 2;
    R(hx - 1, hy - 1, 5, 3, K); R(hx, hy, 3, 1, '#b8453d');
    R(hx - 6, hy - (open ? 2 : 1), 5, 1, '#9aa3ad'); R(hx - 6, hy + (open ? 2 : 1), 5, 1, '#9aa3ad');
    if (!open) R(hx - 8, hy, 3, 1, '#f6c84c');
  }
  function toolAt(hx, hy, col) {
    toolShown = true; R(hx - 1, hy - 6, 2, 6, '#6b4630'); R(hx - 4, hy - 8, 8, 3, K); R(hx - 3, hy - 7, 6, 1, col); }
  function tongs(hx, hy, tx, ty) {
    const n = Math.max(Math.abs(tx - hx), Math.abs(ty - hy), 1);
    for (let i = 0; i <= n; i++) { const px = hx + ((tx - hx) * i) / n, py = hy + ((ty - hy) * i) / n; R(px, py - 1, 1, 1, K); R(px, py + 1, 1, 1, K); R(px, py, 1, 1, '#7a8088'); }
    R(tx - 1, ty - 2, 3, 1, K); R(tx - 1, ty + 2, 3, 1, K);
  }

  // ---------- the room ----------
  function windowScene() {
    const kind = weather.kind;
    const skyDay = { clear: '#8fc3e0', cloudy: '#9aa6b2', rain: '#8796a4', snow: '#b7c2cd', fog: '#a8b0b6' }[kind] || '#8796a4';
    const tintK = kind === 'clear' || kind === 'cloudy' ? 1 : 0.45;
    let skyLit = mix(skyDay, '#e9a99c', phase.dawn * 0.55 * tintK);   // pink-orange dawn
    skyLit = mix(skyLit, '#f0c07a', phase.gold * 0.45 * tintK);        // golden last hour
    const sky = mix(skyLit, '#1d2742', dk);
    x.save(); x.beginPath(); x.rect(WX, WY, WW, WH); x.clip();
    R(WX, WY, WW, WH, sky);
    if (dk > 0.7 && (kind === 'clear' || kind === 'cloudy')) {
      stars.forEach((s) => { if ((t + s.x) % 40 < 34) R(s.x, s.y, 1, 1, '#e8e6c8'); });
      R(134, 12, 4, 4, '#ece5c0'); R(136, 12, 2, 2, sky);
    }
    // the sun crosses the window between today's real sunrise and sunset
    const now = nowMs();
    if (sun && now > sun.rise && now < sun.set && (kind === 'clear' || kind === 'cloudy')) {
      const p = (now - sun.rise) / (sun.set - sun.rise), hgt = Math.sin(Math.PI * p);
      const sx = WX + 3 + p * (WW - 9), sy = WY + WH - 9 - hgt * (WH - 17);
      const sc = mix('#f6d36b', '#f08a4a', (1 - hgt) * (1 - hgt));
      if (kind === 'clear') { R(sx, sy - 1, 5, 7, sc); R(sx - 1, sy, 7, 5, sc); }
      else { x.globalAlpha = 0.55; R(sx, sy - 1, 5, 7, '#efe8d0'); R(sx - 1, sy, 7, 5, '#efe8d0'); x.globalAlpha = 1; }
    }
    if (kind !== 'fog') {
      const cc = kind === 'rain' ? mix('#6f7a86', '#2a3040', dk) : mix('#eef2f5', '#4a5468', dk);
      const n = kind === 'clear' ? 1 : 3;
      clouds.slice(0, n).forEach((cl) => {
        cl.x += 0.04; if (cl.x > WX + WW + 4) cl.x = WX - cl.w - 2;
        R(cl.x, cl.y, cl.w, 3, cc); R(cl.x + 2, cl.y - 1, cl.w - 4, 1, cc);
      });
    }
    const snowy = kind === 'snow';
    for (let i = WX; i < WX + WW; i++) { const h = farH(i); R(i, h, 1, WY + WH - h, mix(snowy ? '#e4eaef' : '#6e8463', '#2f3e3c', dk)); }
    for (let i = WX; i < WX + WW; i++) { const h = nearH(i); R(i, h, 1, WY + WH - h, mix(snowy ? '#cfd8e0' : '#52694a', '#243230', dk)); }
    R(128, 31, 6, 3, mix('#e8e2d0', '#7a7464', dk)); R(127, 29, 8, 2, '#3b3b3b'); R(130, 32, 1, 2, dk > 0.6 ? '#f6c84c' : '#5b3f2e');
    outside.forEach((o) => {
      o.x += o.v; if (o.x < WX + 2 || o.x > WX + WW - 5) o.v *= -1;
      if (Math.random() < 0.02 && !o.hop) o.hop = 8;
      let hy = 0; if (o.hop) { o.hop--; hy = Math.round(Math.sin((Math.PI * o.hop) / 8) * 3); }
      const px = Math.round(o.x), by = nearH(px) - hy;
      R(px, by - 3, 3, 2, TYPES[o.t].c); R(px + (t % 4 < 2 ? 0 : 2), by - 1, 1, 1, K);
    });
    if (kind === 'rain') rain.forEach((d) => { d.y += 2; d.x -= 0.5; if (d.y > WY + WH) { d.y = WY; d.x = WX + Math.random() * (WW + 6); } R(d.x, d.y, 1, 2, mix('#d3dde7', '#6a7590', dk)); });
    if (kind === 'snow') snow.forEach((s) => { s.y += 0.35; s.p += 0.05; if (s.y > WY + WH) { s.y = WY; s.x = WX + Math.random() * WW; } R(s.x + Math.sin(s.p), s.y, 1, 1, mix('#ffffff', '#9aa4b8', dk)); });
    if (kind === 'fog') { x.globalAlpha = 0.5; R(WX, WY + 14, WW, 20, mix('#d0d4d8', '#3a4050', dk)); x.globalAlpha = 0.3; R(WX, WY, WW, 14, mix('#d0d4d8', '#3a4050', dk)); x.globalAlpha = 1; }
    x.restore();
    fireworksBehind(); // out in the sky, so behind the frame and the glazing bars
    sleighPast();
    R(WX - 2, WY - 2, WW + 4, 2, K); R(WX - 2, WY + WH, WW + 4, 2, K); R(WX - 2, WY - 2, 2, WH + 4, K); R(WX + WW, WY - 2, 2, WH + 4, K);
    R(WX + 19, WY, 2, WH, '#7a5236'); R(WX, WY + 16, WW, 2, '#7a5236'); R(WX - 4, WY + WH + 2, WW + 8, 3, '#7a5236'); R(WX - 4, WY + WH + 5, WW + 8, 1, K);
  }

  function room() {
    R(0, 0, 160, 72, mix('#5b3f2e', '#3a2a26', dk * 0.5));
    for (let i = 0; i < 160; i += 9) R(i, 0, 1, 72, mix('#4c3426', '#2e2220', dk * 0.5));
    windowScene();
    decorations();
    // door
    R(141, 52, 17, 20, K);
    if (door) { R(142, 53, 15, 19, mix('#6e8463', '#1d2742', dk)); R(142, 53, 15, 8, mix('#8796a4', '#1d2742', dk)); R(142, 53, 2, 19, '#5a3a24'); }
    else { R(142, 53, 15, 19, '#7a5236'); R(142, 53, 15, 1, '#8a6242'); R(149, 53, 1, 19, '#6a4630'); R(143, 62, 2, 2, BR); }
    R(145, 48, 9, 3, '#2a9a4c'); [146, 148, 149, 151, 152].forEach((xx) => R(xx, 49, 1, 1, '#e8f4ea')); // a wee EXIT sign, just a hint
    // blackboard under the tools, with the current ticket in chalk
    R(BOARD.x, BOARD.y, BOARD.w, BOARD.h, '#6a4630'); R(BOARD.x + 1, BOARD.y + 1, BOARD.w - 2, BOARD.h - 2, '#2f3a33');
    R(BOARD.x + 3, BOARD.y + 2, 5, 1, '#3c4a42'); R(BOARD.x + 24, BOARD.y + 12, 6, 1, '#3c4a42');
    R(BOARD.x - 1, BOARD.y + BOARD.h, BOARD.w + 2, 2, '#7a5236');
    if (festive().xmas) { tinsel(BOARD.x, BOARD.x + BOARD.w - 1, BOARD.y - 1, 1, 2); R(BOARD.x - 1, BOARD.y, 1, BOARD.h, '#d8432f'); R(BOARD.x + BOARD.w, BOARD.y, 1, BOARD.h, '#3a9a52'); } // tinsel along the top, ribbon down the sides
    if (boardHeld !== 'chalk') R(BOARD.x + 4, BOARD.y + BOARD.h - 1, 3, 1, '#e8e6dc');
    if (boardHeld !== 'duster') { R(BOARD.x + 27, BOARD.y + BOARD.h - 3, 6, 3, K); R(BOARD.x + 28, BOARD.y + BOARD.h - 2, 4, 1, '#a0765a'); R(BOARD.x + 28, BOARD.y + BOARD.h - 1, 4, 1, '#d8d4cc'); }
    if (boardText) layout(boardText).slice(0, boardN).forEach((q) => chalk(q.ch, q.x, q.y, '#e8e6dc'));
    // pegboard with painted tool outlines
    R(20, 6, 38, 26, '#a07a52'); R(20, 6, 38, 1, K); R(20, 31, 38, 1, K);
    for (let i = 23; i < 57; i += 4) for (let j = 9; j < 30; j += 4) R(i, j, 1, 1, '#7a5a3a');
    const inHand = awake && hasTool; // his tool is off the wall all day unless he's hung it up: in his hand, or resting on the bench
    tools.forEach((tl, i) => { tl.d((a, b, w, h) => R(a, b, w, h, SH)); if (!(i === held && inHand)) tl.d(R); });
    // furnace + kettle
    R(0, 0, 6, 32, '#3a3030'); R(0, 32, 19, 40, '#5a4040');
    for (let j = 34; j < 72; j += 4) R(0, j, 19, 1, '#4a3434');
    for (let j = 34; j < 72; j += 8) R(9, j, 1, 4, '#4a3434');
    R(0, 31, 19, 1, '#3a3030');
    R(0, 46, 16, 14, K);
    const g = fb ? (t % 2 ? '#ffe9a0' : '#f6c84c') : t % 6 < 3 ? '#c8502a' : '#e07a34';
    R(0, 47, 15, 12, g); R(0, 51, 13, 6, fb ? '#ffffff' : '#f2a03c');
    if (fb && t % 2 === 0) parts.push({ x: 4 + Math.random() * 10, y: 46, dx: Math.random() - 0.3, dy: -0.8, l: 10, c: Math.random() < 0.5 ? '#f6c84c' : '#e07a34' });
    if (kettleTrip()) { /* out on a job: drawn in front of everything, in drawHotfix */ } else if (!kHeld) {
      const fs = kettleStage(), whistling = fs === 3;
      const kj = (fs === 2 || whistling) && t % 2 && !calm() ? 1 : 0;
      kettle(4, 23 - kj, fs === 4 ? 'cross' : t - kRollAt < 20 ? 'roll' : asked ? 'wide' : '', whistling && t % 3 === 0 && !calm());
      kettleHat(4, 23 - kj);
      if (whistling) for (let i = 0; i < 2; i++) parts.push({ x: 1, y: 24 - kj, dx: rnd(-0.5, -0.1), dy: rnd(-1.6, -1.1), l: 14, l0: 14, c: '#ffffff', cloud: 1, rs: 0.3 });
      // a trail of steam from the spout: a faint wisp when warm, a proper plume when it's tea time
      const hh = fs === 4 ? 0.3 : fs >= 2 ? 1 : asked ? Math.max(heat, 0.9) : awake ? Math.max(heat, 0.12) : heat;
      if (hh > 0.08) {
        const every = Math.max(1, Math.round(6 - hh * 5)), life = 20 + Math.round(hh * 12);
        if (t % every === 0) parts.push({ x: 1.5, y: 24 - kj, dx: 0.12 + hh * 0.15, dy: -0.4 - hh * 0.25, l: life, l0: life, c: '#e9edf1', cloud: 1, rs: 0.35 + hh * 0.5, wob: t % 20 });
      }
    }
    // floor
    R(0, 72, 160, 28, '#3e2b20');
    for (let j = 76; j < 100; j += 6) R(0, j, 160, 1, '#33241b');
    R(0, 72, 160, 1, '#2a1d15');
    // lamp
    // a vintage industrial pendant: forest-green enamel dome, brass fitting, bulb peeping out, a pull cord
    { const c = 96;
      R(c, 0, 1, 4, K);
      R(c - 2, 3, 5, 4, K); R(c - 1, 4, 3, 1, '#c8a24a'); R(c - 1, 5, 3, 1, '#8a6a2a'); // the brass fitting
      [[6, 5], [7, 7], [8, 9], [9, 11]].forEach(([yy, w]) => { R(c - Math.floor(w / 2) - 1, yy, w + 2, 1, K); R(c - Math.floor(w / 2), yy, w, 1, '#2f5a3a'); });
      R(c - 2, 6, 1, 1, '#5a8a62'); R(c - 3, 7, 1, 1, '#5a8a62'); R(c - 4, 8, 2, 1, '#4a7a52'); R(c - 5, 9, 2, 1, '#4a7a52'); // the shine on the enamel
      R(c - 7, 10, 15, 2, K); R(c - 6, 10, 13, 1, '#1f4028'); // the rolled rim
      R(c - 2, 11, 5, 2, K); R(c - 1, 11, 3, 2, lamp ? '#fff4c0' : '#6a6050'); // the bulb, just showing
      R(c + 4, 12, 1, 6, '#8a8a90'); R(c + 3, 18, 3, 2, BD); } // the pull cord
    wallClock();
  }
  // The clock on the wall, by the door: the real time. Click it to clock off. From wind-down time it glows,
  // gently, so you find out it's there when you'd want it; a bit more after finishing time.
  const CLOCK = { x: 152, y: 16, r: 5 }; // halfway between the window's middle and its top
  function clockGlow() {
    if (!awake) return 0;
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    if (mins < coreEnd) return 0;
    const pulse = calm() ? 0.6 : Math.pow(0.5 + 0.5 * Math.sin(t * 0.08), 1.5); // one slow swell every eight seconds or so, all the way down to nothing between (calm: a steady glow)
    return (mins >= lateAfter ? 0.6 : 0.32) * pulse;
  }
  function wallClock() {
    const { x: cx, y: cy, r } = CLOCK, gl = clockGlow();
    if (gl > 0) { x.save(); x.globalAlpha = gl; x.fillStyle = '#fff4c0'; x.beginPath(); x.arc(cx + 0.5, cy + 0.5, r + 4, 0, Math.PI * 2); x.fill(); x.restore(); }
    x.fillStyle = K; x.beginPath(); x.arc(cx + 0.5, cy + 0.5, r + 1, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#c9a04a'; x.beginPath(); x.arc(cx + 0.5, cy + 0.5, r + 0.5, 0, Math.PI * 2); x.fill(); // brass rim
    x.fillStyle = '#f3ead2'; x.beginPath(); x.arc(cx + 0.5, cy + 0.5, r - 0.5, 0, Math.PI * 2); x.fill();
    R(cx, cy - r + 1, 1, 1, '#8a7a62'); R(cx, cy + r - 1, 1, 1, '#8a7a62'); R(cx - r + 1, cy, 1, 1, '#8a7a62'); R(cx + r - 1, cy, 1, 1, '#8a7a62');
    const d = new Date(nowMs()), mi = d.getMinutes(), hr = (d.getHours() % 12) + mi / 60;
    const hand = (ang, len, col) => { for (let i = 1; i <= len; i++) R(Math.round(cx + Math.sin(ang) * i), Math.round(cy - Math.cos(ang) * i), 1, 1, col); };
    hand((hr / 12) * Math.PI * 2, 2, K); hand((mi / 60) * Math.PI * 2, r - 1, '#3a2a20'); R(cx, cy, 1, 1, K);
  }
  const overClock = (cx, cy) => Math.hypot(cx - CLOCK.x, cy - CLOCK.y) <= CLOCK.r + 3;
  const overKettle = (cx, cy) => cx > 0 && cx < 20 && cy > 18 && cy < 34;
  function furnaceFront() { if (!fb) return; for (let i = 0; i < 15; i++) { const h = 2 + Math.floor(Math.random() * 8); R(i, 59 - h, 1, h, Math.random() < 0.5 ? '#f6c84c' : '#f2a03c'); } }

  // ---------- the automaton ----------
  function keySpeed() {
    if (keySpin > 0) return windSpeed;
    if (!awake) return 0;
    if (['walk', 'scarry', 'sreach', 'sfire', 'slift', 'spour', 'srummage', 'swrite', 'stoast', 'seat', 'sfork'].includes(pose)) return 0.25;
    if (pose === 'work') return [0.1, 0.12, 0.25, 0.6][act] * dayWind();
    if (pose === 'potter') return 0.08 * dayWind();
    if (pose === 'droop') return 0.015;
    if (pose === 'dance' || pose === 'robodance') return 0.5;
    if (pose === 'think') return 0.06 * dayWind();
    return 0.04 * dayWind();
  }
  // a wind-up winds down: from wind-down time his key turns a bit slower, and slower again after finishing time
  function dayWind() {
    if (agentOn) return 1;
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    return mins >= lateAfter ? 0.55 : mins >= coreEnd ? 0.75 : 1;
  }
  const legC = () => (santaNow() ? '#a82a22' : BD), bootC = () => (santaNow() ? '#2a2024' : BR); // Santa week: red trousers, black boots
  function legsFront(walk) {
    const st = t % 8 < 4, ll = walk ? (st ? -2 : 2) : 0;
    R(69 + ll, 66, 7, 24, K); R(70 + ll, 66, 5, 23, legC()); R(84 - ll, 66, 7, 24, K); R(85 - ll, 66, 5, 23, legC());
    R(67 + ll, 88, 11, 4, K); R(68 + ll, 89, 9, 2, bootC()); R(82 - ll, 88, 11, 4, K); R(83 - ll, 89, 9, 2, bootC());
    R(68 + ll, 77, 9, 3, K); R(83 - ll, 77, 9, 3, K);
    kilt(ll);
  }
  // Asleep: slumped side-on over the bench, facing the window, key up out of his back.
  function slumped() {
    x.save(); x.translate(160 + 6, 0); x.scale(-1, 1); // nudged right, clear of the tray and board
    const breath = t % 40 < 25 ? 0 : 1;
    const jolt = keySpin > 0 && windSpeed > 0 && t % 2 ? 1 : 0;
    x.translate(0, -jolt);
    R(88, 60, 6, 30, K); R(89, 60, 4, 29, legC()); R(96, 60, 6, 30, K); R(97, 60, 4, 29, legC());
    R(85, 88, 9, 4, K); R(86, 89, 7, 2, bootC()); R(93, 88, 9, 4, K); R(94, 89, 7, 2, bootC()); R(88, 76, 6, 3, K); R(96, 76, 6, 3, K);
    R(66, 42 - breath, 38, 20 + breath, K); R(67, 43 - breath, 36, 18 + breath, BR); R(67, 43 - breath, 36, 3, BL);
    if (santaNow()) santaSuit(67, 36, 43 - breath, 18 + breath, false); // asleep in his Santa suit
    else [[70, 47], [100, 47], [70, 58], [100, 58]].forEach(([a, b]) => R(a, b, 1, 1, BD));
    const glint = keySpin === 0 && wakeT === 0 && t % 20 < 3;
    keyVertShaft(86, 32 - breath, Math.cos(keyA), glint);
    if (glint) { R(78, 24, 1, 1, '#fff4c0'); R(95, 25, 1, 1, '#fff4c0'); }
    R(62, 52, 8, 8, K);
    R(48, 48, 22, 18, K); R(49, 49, 20, 16, BR); R(49, 49, 20, 3, BL); R(52, 63, 12, 2, BD);
    [53, 56, 59, 62].forEach((a) => R(a, 63, 1, 2, K)); R(64, 52, 3, 3, BD);
    R(42, 55, 6, 2, K); if (!santaNow()) { R(39, 54, 4, 4, K); R(40, 55, 2, 2, wakeT > 0 && t % 4 < 2 ? GL : '#4a4a50'); }
    costumeAsleep();
    limb([[74, 50], [70, 58], [66, 64]]);
    x.restore();
    if (keySpin === 0 && wakeT === 0 && (t % 40 === 25 || t % 40 === 33)) // a wee z, then another, drifting off the same way the snores used to
      parts.push({ x: 112, y: 63, dx: 0.6 + Math.random() * 0.3, dy: -0.5 - Math.random() * 0.3, l: 22, z: 1, c: '#e8eef2' });
    if (keySpin > 0 && t % 3 === 0) parts.push({ x: 80 + rnd(-4, 4), y: 26, dx: rnd(-0.5, 0.5), dy: -0.6, l: 10, c: '#d8dde4' });
  }
  // Walking or reaching: side-on, so the key on his back shows in profile.
  function sideBot() {
    const cx = 80, st = t % 8 < 4, walking = pose === 'walk' || pose === 'scarry' || pose === 'sfork', l1 = walking ? (st ? -3 : 3) : 0, front = dir < 0 ? -1 : 1;
    R(cx - 6 + l1, 66, 6, 24, K); R(cx - 5 + l1, 66, 4, 23, legC()); R(cx - l1, 66, 6, 24, K); R(cx + 1 - l1, 66, 4, 23, legC());
    const fo = front < 0 ? -3 : 0;
    R(cx - 6 + l1 + fo, 88, 9, 4, K); R(cx - 5 + l1 + fo, 89, 7, 2, bootC()); R(cx - l1 + fo, 88, 9, 4, K); R(cx + 1 - l1 + fo, 89, 7, 2, bootC());
    keyHorizShaft(cx - front * 11, 50, front, Math.cos(keyA));
    R(cx - 11, 39, 22, 29, K); R(cx - 10, 40, 20, 27, BR); R(front < 0 ? cx - 9 : cx + 6, 41, 3, 25, BL); R(front < 0 ? cx - 11 : cx + 9, 48, 2, 4, BD);
    if (santaNow()) santaSuit(cx - 10, 20, 40, 27, false);
    R(cx - 4, 37, 8, 3, K);
    if (pose === 'spour') {
      const hx0 = cx - front * 3, hy0 = -3;
      R(hx0 - front * 6, 17 + hy0, 3, 2, K);
      R(hx0 - 11, 21 + hy0, 22, 18, K); R(hx0 - 10, 22 + hy0, 20, 16, BR);
      const mx = front < 0 ? hx0 - 11 : hx0 + 1;
      R(mx, 19 + hy0, 10, 6, K); R(mx + 1, 20 + hy0, 8, 4, '#5a2a2a');
      const ex = front < 0 ? hx0 - 6 : hx0 + 2;
      R(ex, 27 + hy0, 1, 1, K); R(ex + 1, 26 + hy0, 2, 1, K); R(ex + 3, 27 + hy0, 1, 1, K); R(front < 0 ? hx0 + 4 : hx0 - 8, 33 + hy0, 4, 2, BD);
    } else {
      if (!festive().xmas) { R(cx - 1, 15, 3, 3, K); R(cx, 16, 1, 1, GL); } R(cx, 18, 1, 4, K);
      R(cx - 11, 21, 22, 18, K); R(cx - 10, 22, 20, 16, BR); R(front < 0 ? cx - 9 : cx + 6, 23, 3, 14, BL);
      R(front < 0 ? cx - 8 : cx + 4, 27, 4, 3, GL);
      if (pose === 'seat' && seq && seq.f < 14) R(front < 0 ? cx - 11 : cx + 4, 32, 7, 4, K); // mouth open for the marshmallow
      else R(front < 0 ? cx - 10 : cx + 4, 33, 6, 2, BD);
      costumeHead(cx, front, true);
      if (hatOn()) hardHatOn(cx, true);
    }
    let A = [[cx, 44], [cx - front * 2, 54], [cx + (walking ? (st ? -4 : 4) : 0), 62]];
    if (pose === 'sreach') A = [[cx, 44], [cx + front * 6, 32], [cx + front * 10, 16]];
    if (pose === 'scarry') A = [[cx, 44], [cx + front * 8, 50], [cx + front * 12, 54]];
    if (pose === 'sfire') A = [[cx, 44], [cx + front * 8, 48], [cx + front * 12, 50]];
    if (pose === 'slift') A = [[cx, 44], [cx + front * 7, 36], [cx + front * 13, 27]];
    if (pose === 'spour') A = [[cx, 44], [cx - front * 5, 28], [cx - front * 7, 10]];
    if (pose === 'stoast') A = [[cx, 44], [cx + front * 8, 48], [cx + front * 12, 51]];
    if (pose === 'seat') A = [[cx, 44], [cx + front * 7, 39], [cx + front * 9, 33]];
    if (pose === 'sfork') A = [[cx, 44], [cx + front * 5, 50], [cx + front * 9, 52]];
    if (pose === 'srummage') A = [[cx, 44], [cx + front * 8, 46], [cx + front * 13, 50 + (t % 4 < 2 ? 0 : 2)]];
    if (pose === 'swrite') A = [[cx, 44], [cx + front * 7, 40], [cx + front * handOff, handY + (t % 3 === 0 ? -1 : 0)]];
    limb(A);
    const [hx, hy] = A[2];
    if (hasTool && (pose === 'walk' || pose === 'sreach') && !hasPart) toolAt(hx, hy, TOOLC[held]);
    if (pose === 'swrite' && boardHeld === 'duster') { R(hx - 2, hy - 2, 5, 5, K); R(hx - 1, hy - 1, 1, 3, '#d8d4cc'); R(hx, hy - 1, 2, 3, '#a0765a'); }
    else if (pose === 'swrite') { R(hx - 1, hy - 1, 2, 2, '#e8e6dc'); }
    if (hasPart && pose === 'walk') { R(hx - 2, hy - 6, 5, 5, K); R(hx - 1, hy - 5, 3, 3, partCol); }
    if (pose === 'scarry' || pose === 'sfire') {
      const tx = hx + front * 14, ty = hy + 2;
      tongs(hx, hy, tx, ty);
      if (carrying) {
        if (pose === 'sfire') { x.save(); x.beginPath(); x.rect(-ox, 47, 15, 12); x.clip(); hotMini(tx - 5, ty + 5, carryHeat); x.restore(); }
        else hotMini(tx - 5, ty + 6, carryHeat);
        x.save(); x.translate(tx - 5 - 84, ty + 6 - 66); headCone(); x.restore();
      }
    }
    if (pose === 'stoast' || (pose === 'seat' && seq && seq.f < 12)) {
      const len = pose === 'stoast' ? 14 : 4, tx = hx + front * len, ty = hy + (pose === 'stoast' ? 1 : -1);
      for (let i = 1; i <= len; i++) R(hx + front * i, hy + (pose === 'stoast' ? Math.round(i / len) : 0), 1, 1, '#9aa3ad');
      mallow(tx, ty);
      if (pose === 'stoast' && mallowK > 1.15 && t % 4 === 0) parts.push({ x: tx + ox, y: ty - 2, dx: rnd(-0.2, 0.2), dy: -0.5, l: 12, c: '#5a5a60' }); // a wee wisp of smoke
    }
    if (pose === 'sfork') { for (let i = 1; i <= 7; i++) R(hx, hy - i, 1, 1, '#9aa3ad'); mallow(hx, hy - 9); }
    if (pose === 'seat' && seq && seq.f === 12) for (let i = 0; i < 3; i++) parts.push({ x: hx + ox + front * 3, y: hy, dx: rnd(-0.3, 0.3), dy: rnd(0.2, 0.6), l: 10, c: '#e8d8b8' });
    if (kHeld && pose === 'slift') kettle(hx - 13, hy - 3, 'wide');
    if (kHeld && pose === 'spour') {
      // spout lines up over the middle of his open mouth
      const kx = hx - 9, ky = hy - 2; kettle(kx, ky, 'wide');
      const sx = kx - 2;
      for (let y = ky + 4; y < 20; y++) R(sx, y, 1, 1, (y + t) % 3 ? '#a8703e' : '#c08a5a');
      if (t % 2) R(sx - 1, 19, 3, 1, '#c08a5a');
    }
  }
  function frontBot() {
    const f = t;
    let jx = 0, oy = 0;
    let jump = 0;
    if (pose === 'alarm') { jx = f % 2 ? 1 : -1; const k = seq && seq.steps[seq.i].pose === 'alarm' ? seq.f : 99; if (k < 4) jump = -[3, 4, 3, 1][k]; } // a wee jump back
    if (pose === 'dance') oy = f % 4 < 2 ? -2 : 0;
    if (pose === 'robodance') { const kf = Math.floor(f / 6) % 4; jx = [-1, 1, 0, -1][kf]; oy = kf === 2 ? 1 : 0; } // stiff wee steps side to side
    if (pose === 'cheer' || pose === 'content') oy = f % 6 < 3 ? -1 : 0;
    if (pose === 'nod') { const k = seq ? seq.f : 0; oy = k < 12 ? 0 : k < 24 ? 1 : 2; }
    x.translate(jx, jump); legsFront(pose === 'dance' || pose === 'robodance'); x.translate(0, oy);
    let L = [[64, 44], [58, 56], [66, 62]], Rr = [[96, 44], [102, 56], [94, 62]];
    const per = ramp() >= 2 && act === 2 ? 4 : [6, 12, 6, 3][act];
    if (pose === 'work') {
      const up = f % per < per / 2, fc = feedC(f);
      if (fc >= 0) L = [[64, 44], [58, 52], [[50, 61], [64, 54], [80, 60], [64, 54]][Math.floor(fc / 4)]];
      else L = [[64, 44], [58, 56], [80, 60]]; // steadying the robot
      const top = botTop(), mid = Math.round((top + 65) / 2);
      if (held === 0) Rr = [[96, 44], [104, 52], [96, up ? top - 9 : top - 3]];                // hammer: the head comes down on the robot
      else if (held === 1) { const a = (f / per) * Math.PI; Rr = [[96, 44], [104, 54], [Math.round(101 + Math.cos(a) * 1.5), Math.round(mid + Math.sin(a) * 1.5)]]; } // spanner: cranking round
      else if (held === 2) Rr = [[96, 44], [104, 50], [96 + (f % 4 < 2 ? 0 : 1), top - 6]];   // screwdriver: in at an angle, twisting
      else Rr = [[96, 44], [104, 54], [100, mid]];                                             // pliers: pinching
    }
    if (pose === 'wipe') { L = [[64, 44], [60, 34], [86, 27]]; }
    if (pose === 'button') { const k = seq ? seq.f : 0; Rr = [[96, 44], [96, 52], k < 4 ? [88, 52] : [82, 53]]; }
    if (pose === 'haywire') { L = [[64, 44], [rnd(54, 60), rnd(36, 48)], [rnd(50, 62), rnd(30, 50)]]; Rr = [[96, 44], [rnd(100, 106), rnd(36, 48)], [rnd(98, 110), rnd(30, 50)]]; }
    if (pose === 'guns') { const c = f % 10 < 5 ? 0 : 1; L = [[64, 44], [66, 50], [74, 46 - c]]; Rr = [[96, 44], [94, 50], [86, 46 - c]]; } // finger guns at you
    if (pose === 'nod') { L = [[64, 44], [62, 54], [66, 60]]; Rr = [[96, 44], [98, 54], [94, 60]]; }
    if (pose === 'phone') { L = [[64, 44], [66, 52], [76, 47]]; Rr = [[96, 44], [96, 52], [84, 46 + (f % 6 < 3 ? 0 : 1)]]; } // held up in front of him, thumb going
    if (pose === 'selfie') { L = [[64, 44], [60, 38], [66, 30]]; Rr = [[96, 44], [104, 36], [108, 26]]; } // arm out, peace sign
    if (pose === 'anxious') { const w = f % 8 < 4 ? 0 : 1; L = [[64, 44], [64, 40], [75 + w, 35]]; Rr = [[96, 44], [96, 40], [85 - w, 35]]; } // hands up by his mouth, fidgeting
    if (pose === 'admire') { L = [[64, 44], [56, 52], [62, 60]]; Rr = [[96, 44], [104, 52], [98, 60]]; } // hands on hips
    if (pose === 'wreck') { const scratch = f % 70 < 22; L = [[64, 44], [56, 52], [62, 60]]; Rr = scratch ? [[96, 44], [104, 32], [94, 22 + (f % 4 < 2 ? 0 : 1)]] : [[96, 44], [104, 54], [98, 60]]; }
    if (pose === 'tape') { const a = f % 4 < 2; L = [[64, 44], [60, 54], a ? [80, 56] : [86, 62]]; Rr = [[96, 44], [102, 54], a ? [96, 62] : [92, 54]]; }
    if (pose === 'glue') { const a = f % 6 < 3; L = [[64, 44], [60, 54], [82, 61]]; Rr = [[96, 44], [102, 52], a ? [95, 57] : [93, 60]]; } // holding the bits together, squeezing the tube
    if (pose === 'frantic') { L = [[64, 44], [rnd(56, 62), rnd(50, 56)], [rnd(76, 88), rnd(52, 62)]]; Rr = [[96, 44], [rnd(100, 106), rnd(50, 56)], [rnd(88, 100), rnd(52, 62)]]; }
    if (pose === 'sweep') { const k = seq ? seq.f / 14 : 1; Rr = [[96, 44], [100, 54], [Math.round(82 + k * 26), 63]]; }
    if (pose === 'hatch') L = [[64, 44], [66, 50], [72, 52]];
    if (pose === 'hatchpull') { const k = seq ? Math.min(1, seq.f / 10) : 1; L = [[64, 44], [66, 52], [Math.round(80 + k * 8), Math.round(52 + k * 8)]]; }
    if (pose === 'inspect') { // holds the robot up by his face for a close look
      const k = seq ? seq.f : 20, lift = k < 6 ? k / 6 : k > 38 ? Math.max(0, (44 - k) / 6) : 1;
      Rr = [[96, 44], [106, 46 - lift * 6], [Math.round(92 + lift * 8), Math.round(60 - lift * 24)]];
    }
    if (pose === 'potter') { // same tools as working, just slowly: a wee go every few seconds, then a rest
      const top = botTop(), mid = Math.round((top + 65) / 2), go = f % 30 < 8, up = !go || f % 8 < 4;
      L = [[64, 44], [58, 56], [80, 60]];
      if (held === 0) Rr = [[96, 44], [104, 52], [96, up ? top - 9 : top - 3]];
      else if (held === 1) Rr = [[96, 44], [104, 54], [go ? 101 + (f % 8 < 4 ? 1 : -1) : 101, mid]];
      else if (held === 2) Rr = [[96, 44], [104, 50], [96 + (go && f % 4 < 2 ? 1 : 0), top - 6]];
      else Rr = [[96, 44], [104, 54], [100, mid]];
    }
    if (pose === 'peer') { L = [[64, 44], [62, 54], [74, 46]]; Rr = [[96, 44], [102, 54], [100, 60]]; }
    if (pose === 'fitpart') { const k = seq ? seq.f : 0; L = [[64, 44], [60, 54], k < 5 ? [76, 52] : [82, 58]]; Rr = [[96, 44], [102, 54], [100, 60]]; }
    if (pose === 'putback') { const k = seq ? seq.f : 0; L = [[64, 44], [54, 52], k < 5 ? [60, 54] : [48, 60]]; Rr = [[96, 44], [102, 54], [100, 60]]; }
    if (pose === 'bin') L = [[64, 44], [54, 52], [48, 60]];
    if (pose === 'think') { L = [[64, 44], [66, 54], [82, 56]]; Rr = [[96, 44], [100, 46], [88, 40]]; }
    if (pose === 'reachUp') Rr = [[96, 44], [104, 32], [101, 20]]; // up to the lamp's pull cord
    if (pose === 'wave') Rr = [[96, 44], [106, 34], [f % 6 < 3 ? 102 : 108, 22]];
    if (pose === 'dance') { const a = f % 8 < 4; L = [[64, 44], [56, 34], [a ? 54 : 60, 22]]; Rr = [[96, 44], [104, 34], [a ? 100 : 106, 22]]; }
    if (pose === 'alarm') { L = [[64, 44], [54, 34], [56, 22]]; Rr = [[96, 44], [106, 34], [104, 22]]; }
    if (pose === 'robodance') { // the robot: stiff right angles, snapping from one to the next
      const kf = Math.floor(f / 6) % 4;
      [[L, Rr]] = [[
        [[[64, 44], [54, 44], [54, 34]], [[96, 44], [106, 44], [106, 54]]],
        [[[64, 44], [54, 44], [54, 54]], [[96, 44], [106, 44], [106, 34]]],
        [[[64, 44], [60, 52], [70, 52]], [[96, 44], [100, 52], [90, 52]]],
        [[[64, 44], [54, 44], [44, 44]], [[96, 44], [106, 44], [106, 34]]],
      ][kf]];
    }
    if (pose === 'cheer') Rr = [[96, 44], [104, 32], [102, 20]];
    if (pose === 'stamp') { const k = react ? react.f : seq ? seq.f : 0; Rr = [[96, 44], [102, 52], [90, k < 4 ? 50 : 60]]; }
    if (pose === 'tongsFront') Rr = [[96, 44], [102, 50], [98, 54]];
    if (pose === 'windbot') Rr = [[96, 44], [94, 48], [f % 4 < 2 ? 87 : 88, f % 4 < 2 ? 51 : 50]];
    if (pose === 'content') L = [[64, 44], [66, 52], [78, 52]];
    if (pose === 'pin') L = [[64, 44], [48, 38], [32, 47]];
    if (pose === 'oiled') { L = [[64, 44], [60, 54], [64, 60]]; Rr = [[96, 44], [100, 54], [96, 60]]; }
    if (pose === 'awe') { L = [[64, 44], [55, 33], [52, 22]]; Rr = [[96, 44], [105, 33], [108, 22]]; } // hands up, at the sight of it
    if (pose === 'alive') { const j = f % 4 < 2 ? 0 : 1; L = [[64, 44], [54, 34 + j], [50, 24 - j]]; Rr = [[96, 44], [106, 34 - j], [110, 24 + j]]; } // arms flung up, trembling with it
    if (pose === 'discopoint') { const up = Math.floor(f / 11) % 2 === 0; L = [[64, 44], [56, 52], [64, 58]]; Rr = up ? [[96, 44], [104, 34], [112, 20]] : [[96, 44], [98, 52], [70, 60]]; x.translate(up ? 0 : 1, 0); }
    if (pose === 'popper') { L = [[64, 44], [62, 52], [70, 50]]; Rr = [[96, 44], [104, 36], [104, 26]]; } // a party popper held up
    if (pose === 'duck') { L = [[64, 44], [62, 52], [72, 46]]; Rr = [[96, 44], [100, 54], [96 + (f % 10 < 5 ? 0 : 2), 48]]; } // the duck on his left hand, the other one explaining
    if (pose === 'book' || pose === 'bookopen') { L = [[64, 44], [64, 52], [72, 50]]; Rr = [[96, 44], [96, 52], [88, 50]]; }
    if (pose === 'clipboard') { L = [[64, 44], [64, 52], [70, 54]]; const tick = f % 40 < 6, flip = site && t - site.at >= 90 && (t - site.at) % 90 < 5; Rr = [[96, 44], [96, 52], flip ? [76, 38] : [tick ? 78 + (f % 2) : 84, tick ? 46 : 50]]; } // clipboard up, pen at the ready (or flipping a page)
    if (pose === 'armful') { L = [[64, 44], [64, 52], [74, 50]]; Rr = [[96, 44], [96, 52], [88, 50]]; }
    if (pose === 'tip') { const k = seq ? Math.min(1, seq.f / 6) : 1; L = [[64, 44], [70, 48], [Math.round(78 + k * 16), Math.round(48 - k * 4)]]; Rr = [[96, 44], [104, 46], [Math.round(98 + k * 10), Math.round(48 - k * 6)]]; } // over to the right, and out it goes
    if (pose === 'flex') { // arms straight out, then up into a double biceps
      if (f < 6) { L = [[64, 44], [52, 44], [42, 44]]; Rr = [[96, 44], [108, 44], [118, 44]]; }
      else { L = [[64, 44], [51, 44], [52, 31]]; Rr = [[96, 44], [109, 44], [108, 31]]; }
    }
    if (pose === 'yawn' || pose === 'stretch') { L = [[64, 44], [54, 32], [52, 20]]; Rr = [[96, 44], [106, 32], [108, 20]]; }
    if (pose === 'oil') { L = [[64, 44], [54, 36], [50, 28]]; Rr = [[96, 44], [92, 58], [76, 58]]; }
    if (pose === 'oilswap') { L = [[64, 44], [68, 56], [78, 60]]; Rr = [[96, 44], [92, 56], [82, 60]]; }
    if (pose === 'oilR') { L = [[64, 44], [68, 58], [84, 58]]; Rr = [[96, 44], [106, 36], [110, 28]]; }
    if (pose === 'feat') { Rr = [[96, 44], [98, 38], [88, 34]]; }
    if (pose === 'whistle') { L = [[64, 44], [62, 56], [70, 64]]; Rr = [[96, 44], [98, 56], [90, 64]]; x.translate(0, f % 10 < 5 ? 0 : 1); }
    if (pose === 'droop') { L = [[64, 46], [60, 58], [62, 64]]; Rr = [[96, 46], [100, 58], [98, 64]]; x.translate(0, 2); }
    R(63, 39, 34, 29, K); R(64, 40, 32, 27, BR); R(65, 41, 3, 25, BL);
    if (site && awake) hiVis(); else if (santaNow()) santaSuit(64, 32, 40, 27, true); else { [[68, 43], [92, 43], [68, 63], [92, 63]].forEach(([a, b]) => R(a, b, 1, 1, BD)); holiBody(); }

    const busy = pose === 'work';
    const cl = pose === 'dance' ? ['#f6c84c', '#e85a4a', '#7fd6e0', '#9cc07a'][f % 4]
      : pose === 'alarm' ? (f % 4 < 2 ? '#e85a4a' : '#5a2a2a')
      : pose === 'cheer' ? '#9cc07a'
      : pose === 'content' || pose === 'oiled' ? '#c08a5a'
      : pose === 'think' ? mix(GL, '#2a4a50', (Math.sin(f * 0.15) + 1) / 2)
      : pose === 'potter' || pose === 'bin' ? '#c8a860'
      : busy || pose === 'stamp' ? '#f6c84c' : GL;
    if (pose === 'hatch' || pose === 'hatchpull') { // chest hatch swung open
      R(75, 48, 10, 10, K); R(76, 49, 8, 8, '#1a1420'); R(77, 56, 6, 1, '#3a2a30');
      R(69, 47, 6, 12, K); R(70, 48, 4, 10, BD); R(71, 52, 2, 2, cl);
    } else { R(75, 48, 10, 10, K); R(76, 49, 8, 8, BD); R(78, 51, 4, 4, cl); }
    R(76, 37, 8, 3, K);
    // pressing his own button: body flashes through colours, head drawn separately so it can lift and spin
    const haywire = pose === 'haywire', hwCol = ['#ff5a5a', '#5aff8a', '#5a8aff', '#ff5aff', '#ffe15a'][Math.floor(f / 2) % 5];
    let keepCtx = null;
    if (haywire) {
      x.globalAlpha = 0.45; R(63, 39, 34, 29, hwCol); x.globalAlpha = 1;
      keepCtx = x; const hc = headCnv.getContext('2d'); hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, 160, 100); x = hc;
    }
    if (pose === 'think') {
      // the antenna becomes a turning cog
      const lift = santaNow() ? 4 : 0; // Santa week: up a bit, clear of the hat
      R(79, 17 - lift, 2, 4 + lift, K);
      const cf = COG_FRAMES[Math.floor(f / 2) % COG_FRAMES.length];
      for (let cy = 0; cy < cf.length; cy++) for (let cx = 0; cx < cf[cy].length; cx++) {
        const ch = cf[cy][cx]; if (ch !== '.') R(73 + cx, 5 + cy - lift, 1, 1, COG_COL[ch]);
      }
    } else if (douse && douse.by === 'sprinkler' && t - douse.at < DOUSE.sprinkler) {
      R(80, 14, 1, 8, K); R(77, 12, 7, 2, K); R(78, 12, 5, 1, '#c8ccd2'); R(79, 11, 3, 1, '#9aa3ad'); // a sprinkler head on his antenna
      const side = Math.floor((t - douse.at) / 3) % 2 ? 1 : -1;
      for (let i = 0; i < 2; i++) parts.push({ x: 80 + ox + side * 3, y: 12, dx: side * rnd(0.9, 2.2), dy: rnd(-1.4, -0.6), l: 22, c: pick(['#9ad0f0', '#d8eef8']), grav: 1 });
    } else if (discoT > 0) {
      R(80, 17, 1, 5, K); // a mirror ball on the end of his antenna
      R(77, 9, 7, 8, K); R(76, 10, 9, 6, K); R(77, 10, 7, 6, '#b8c0c8'); R(78, 9 + 1, 5, 6, '#b8c0c8');
      for (let i = 0; i < 6; i++) { const fx = 77 + ((i * 3 + Math.floor(f / 2)) % 7), fy = 10 + ((i * 5 + Math.floor(f / 3)) % 6); R(fx, fy, 1, 1, ['#ffffff', '#9fe6ff', '#ff9ad5', '#e8eef2'][(i + f) % 4]); }
    } else if (beaconOn()) { R(80, 18, 1, 4, K); if (!hatOn()) beacon(80, 12); } // on a failed build his antenna's a flashing amber beacon (on top of the hard hat, if it's on)
    else { if (!festive().xmas) { R(79, 15, 3, 3, K); R(80, 16, 1, 1, pose === 'alarm' ? '#e85a4a' : GL); } R(80, 18, 1, 4, K); } // (in December the star or the hat's bobble sits where the knob would be)
    if (awake && t < sigUntil) signalArcs(pose === 'think' ? 11 : 16, pose === 'think' ? 8 : 3, sigDir);
    R(67, 21, 26, 18, K); R(68, 22, 24, 16, BR); R(69, 23, 3, 14, BL);
    let lx = look, ly = busy ? 1 : pose === 'reachUp' ? -1 : 0;
    if (pose === 'think') { const up = f % 60 < 35; lx = up ? 1 : -1; ly = up ? -1 : 1; }
    if (pose === 'potter') { lx = 0; ly = 1; }
    if (['wreck', 'tape', 'frantic', 'sweep', 'glue'].includes(pose)) { lx = 1; ly = 1; }
    if (pose === 'hatch' || pose === 'hatchpull') { lx = -1; ly = 2; }
    if (pose === 'peer') { lx = -1; ly = 1; }
    if (pose === 'signal' || pose === 'awe') { lx = 0; ly = -1; } // eyes up (at his antenna, or at main coming down)
    if (pose === 'window') { lx = 2; ly = -1; }
    if (pose === 'yawn' || pose === 'droop') ly = 2;
    if (pose === 'feat') { lx = -1; ly = 1; }
    if (pose === 'whistle') { lx = 1; ly = -1; }
    if (pose === 'glance') { lx = f % 12 < 6 ? -2 : 2; ly = 0; }
    if (pose === 'anxious') { lx = Math.max(-2, Math.min(2, Math.round((paceX() - 84) / 5))); ly = 1; } // following the robot about
    if (pose === 'admire') { lx = 1; ly = 1; }
    if (pose === 'inspect') { lx = 1; ly = 0; }
    if (pose === 'duck') { lx = -2; ly = 1; }
    if (pose === 'book' || pose === 'bookopen' || pose === 'armful') { lx = 0; ly = 2; }
    if (pose === 'clipboard') { const up = f % 40 >= 6; lx = up ? 1 : -1; ly = up ? 1 : 2; } // at the robot, then down at the list
    if (pose === 'tip') { lx = 2; ly = 1; }
    if (pose === 'shifty') { lx = f % 12 < 6 ? -2 : 2; ly = 0; } // eyes darting side to side
    if (pose === 'discopoint') { const up = Math.floor(f / 11) % 2 === 0; lx = up ? 2 : -1; ly = up ? -1 : 2; }
    if (pose === 'yawn') { R(72, 29, 4, 1, K); R(84, 29, 4, 1, K); R(76, 31, 8, 6, K); R(77, 32, 6, 4, '#5a2a2a'); }
    else if (pose === 'stretch' || pose === 'oil' || pose === 'oilR' || pose === 'oilswap' || pose === 'wipe') { [[72, 28], [73, 27], [74, 27], [75, 28], [84, 28], [85, 27], [86, 27], [87, 28]].forEach(([a, b]) => R(a, b, 1, 1, K)); R(77, 33, 6, 1, K); }
    else if (pose === 'whistle') { R(73, 27, 4, 3, GL); R(85, 27, 4, 3, GL); R(79, 32, 3, 3, K); R(80, 33, 1, 1, '#5a2a2a'); }
    else if (pose === 'droop') { R(72, 29, 4, 1, K); R(84, 29, 4, 1, K); R(76, 33, 8, 2, BD); }
    else if (pose === 'feat' && seq && seq.f < 13) { R(72, 27, 4, 3, GL); R(84, 27, 4, 3, GL); R(76, 31, 8, 5, K); R(77, 32, 6, 3, '#5a2a2a'); }
    else if (pose === 'nod') {
      const k = seq ? seq.f : 0;
      if (k < 12) { R(72, 28, 4, 2, GL); R(84, 28, 4, 2, GL); }
      else if (k < 24) { R(72, 29, 4, 1, GL); R(84, 29, 4, 1, GL); R(72, 28, 4, 1, K); R(84, 28, 4, 1, K); } // eyelids drooping
      else { R(72, 29, 4, 1, K); R(84, 29, 4, 1, K); }
      R(76, 33, 8, 2, BD);
    }
    else if (pose === 'guns') { [[72, 28], [73, 27], [74, 27], [75, 28]].forEach(([a, b]) => R(a, b, 1, 1, K)); R(84, 29, 4, 1, K); R(76, 32, 8, 3, K); R(77, 32, 6, 1, '#ffffff'); } // ^ wink, toothy grin
    else if (pose === 'phone' && seq && seq.steps[seq.i].selfie) { R(73, 29, 3, 2, GL); R(85, 29, 3, 2, GL); R(77, 33, 1, 1, K); R(78, 34, 5, 1, K); R(83, 33, 1, 1, K); } // a smug wee grin at it
    else if (pose === 'phone') { R(73, 29, 3, 2, GL); R(85, 29, 3, 2, GL); R(77, 34, 6, 1, K); }
    else if (pose === 'selfie') { [[72, 28], [73, 27], [74, 27], [75, 28], [84, 28], [85, 27], [86, 27], [87, 28]].forEach(([a, b]) => R(a, b, 1, 1, K)); R(76, 32, 8, 3, K); R(77, 32, 6, 1, '#ffffff'); }
    else if (pose === 'freeze' || pose === 'haywire') { R(72, 26, 4, 4, '#ffffff'); R(84, 26, 4, 4, '#ffffff'); R(73, 27, 2, 2, K); R(85, 27, 2, 2, K); R(78, 33, 4, 1, K); }
    else if (pose === 'signal') { R(72, 26, 4, 4, '#ffffff'); R(84, 26, 4, 4, '#ffffff'); R(73, 26, 2, 1, K); R(85, 26, 2, 1, K); R(78, 33, 4, 1, K); } // glazed, eyes rolled up to the antenna
    else if (pose === 'alive') { // demented: one eye wide, one screwed up, a manic grin
      R(70, 24, 7, 7, '#ffffff'); R(72 + (f % 6 < 3 ? 0 : 1), 26, 3, 3, K);
      R(84, 27, 5, 2, '#ffffff'); R(85, 27, 2, 2, K); R(83, 25, 7, 1, K); // the brow down hard on that side
      R(75, 32, 11, 4, K); R(76, 32, 9, 1, '#ffffff'); R(76, 35, 9, 1, '#ffffff'); [78, 81, 84].forEach((a) => R(a, 33, 1, 2, '#ffffff'));
    }
    else if (pose === 'alarm') { R(71, 25, 6, 5, '#ffffff'); R(83, 25, 6, 5, '#ffffff'); R(73, 27, 2, 2, K); R(85, 27, 2, 2, K); R(77, 33, 6, 2, K); }
    else if (['wave', 'dance', 'cheer', 'content', 'oiled'].includes(pose)) { [[72, 28], [73, 27], [74, 27], [75, 28], [84, 28], [85, 27], [86, 27], [87, 28]].forEach(([a, b]) => R(a, b, 1, 1, K)); R(77, 33, 6, 1, K); }
    else {
      if (f % 50 === 0) { R(72 + lx, 28, 4, 1, K); R(84 + lx, 28, 4, 1, K); }
      else { R(72 + lx, 27 + ly, 4, 3, GL); R(84 + lx, 27 + ly, 4, 3, GL); }
      R(76, 33, 8, 2, BD); [77, 79, 81, 83].forEach((a) => R(a, 33, 1, 2, K));
    }
    costumeHead(80, 0, pose !== 'think' && pose !== 'signal' && discoT <= 0 && !(douse && douse.by === 'sprinkler'));
    if (pose === 'alive' && !calm()) lightning(80, 14);
    if (hatOn()) hardHatOn(80, pose !== 'think' && pose !== 'signal' && discoT <= 0 && !(douse && douse.by === 'sprinkler'));
    if (haywire) {
      const hc = x; x = keepCtx;
      hc.globalCompositeOperation = 'source-atop'; hc.globalAlpha = 0.45; hc.fillStyle = hwCol; hc.fillRect(0, 0, 160, 100); hc.globalAlpha = 1; hc.globalCompositeOperation = 'source-over';
      const k = seq ? seq.f : 0, sc = Math.cos(k * 0.55), lift = Math.round(Math.sin(Math.min(1, k / 40) * Math.PI) * 8), w = Math.max(2, Math.round(28 * Math.abs(sc)));
      if (lift > 2) R(78, 39 - lift + 1, 4, lift - 1, '#7a6a50'); // the neck spring showing
      x.save(); x.imageSmoothingEnabled = false;
      if (sc < 0) { x.translate(160, 0); x.scale(-1, 1); }
      x.drawImage(headCnv, 66, 0, 28, 40, Math.round(80 - w / 2), -lift, w, 40);
      x.restore();
    }
    limb(L); limb(Rr);
    if (pose === 'popper') { // the popper in his hand: a striped cone, string hanging (until it's pulled)
      const fired = t - popped < 40;
      [[0, 5], [1, 4], [2, 3], [3, 2], [4, 1]].forEach(([k, w]) => { R(104 - Math.floor(w / 2) + k, 25 - k, w, 1, k % 2 ? '#f6c84c' : '#d8432f'); });
      R(103, 26, 3, 1, K);
      if (!fired) R(104, 27, 1, 4, '#e8e6dc'); // the string
      else if (t - popped < 4) { R(106, 15, 3, 3, '#ffffff'); R(108, 13, 2, 2, '#ffd23a'); } // bang
    }
    if (pose === 'duck') { // a rubber duck, facing him
      const dx = 69, dy = 39;
      R(dx - 1, dy + 3, 9, 5, K); R(dx + 4, dy - 1, 5, 5, K);
      R(dx, dy + 4, 7, 3, '#f6d03a'); R(dx + 5, dy, 3, 3, '#f6d03a'); R(dx, dy + 4, 2, 1, '#fff0a0');
      R(dx + 8, dy + 1, 2, 1, '#e8742a'); R(dx + 6, dy + 1, 1, 1, K); // beak, eye
    }
    if (pose === 'book') { // shut: thick, brown, a gold title nobody's read
      R(70, 40, 20, 13, K); R(71, 41, 18, 11, '#7a3a2a'); R(71, 41, 2, 11, '#5a2a1e'); R(76, 44, 10, 1, '#d8b04a'); R(77, 46, 8, 1, '#d8b04a');
      R(71, 51, 18, 1, '#f3ead2');
    }
    if (pose === 'bookopen') { // open: two pages of very small print
      R(64, 41, 32, 12, K); R(65, 42, 14, 10, '#f3ead2'); R(81, 42, 14, 10, '#f3ead2'); R(79, 42, 2, 10, '#c8c0a8');
      for (let yy = 44; yy < 51; yy += 2) { R(66, yy, 12, 1, '#a8a090'); R(82, yy, 12 - ((yy * 7) % 5), 1, '#a8a090'); }
    }
    if (pose === 'clipboard') { // facing him: we see the back of the board, the clip, and any sheets he's flipped over the top
      const el = site ? t - site.at : 0, PAGE = 90, flipped = Math.min(3, Math.floor(el / PAGE)), mid = el >= PAGE && el % PAGE < 5;
      R(68, 42, 12, 15, K); R(69, 43, 10, 13, '#6b4630'); R(69, 43, 1, 13, '#7a5236');
      for (let i = 0; i < flipped; i++) { // folded back over the top, the writing upside down to us
        const len = 9 - i, yy = 43;
        R(69, yy, 10, len + 1, K); R(70, yy, 8, len, i % 2 ? '#e8e2d0' : '#f3ead2');
        for (let ly = yy + 2; ly < yy + len - 1; ly += 2) R(71 + ((ly + i) % 3 === 0 ? 2 : 0), ly, 5 - ((ly + i) % 2), 1, '#8a8a90');
      }
      if (mid) { R(69, 36, 10, 7, K); R(70, 37, 8, 6, '#f3ead2'); R(71, 39, 5, 1, '#a8a090'); } // a sheet going over
      R(71, 40, 6, 3, K); R(72, 41, 4, 1, '#9aa3ad'); // the clip
    }
    if (pose === 'armful' || (pose === 'tip' && seq && seq.f < 4)) { // a big stack of printed-out code
      R(70, 36, 22, 14, K); for (let i = 0; i < 6; i++) R(71 + (i % 2), 37 + i * 2, 20, 2, i % 2 ? '#e8e2d0' : '#f3ead2');
      for (let i = 0; i < 5; i++) R(73 + (i % 2) * 2, 38 + i * 2, 10 - (i % 3) * 2, 1, '#a8a090');
    }
    if (pose === 'flex' && f >= 6) { // robot biceps: a half-dome rising out of the top of each upper arm, by the shoulder
      const r = f < 8 ? 2 : f < 10 ? 3 : f < 12 ? 4 : f % 14 < 7 ? 5 : 4, top = 41; // pops up, then flexes in and out a touch
      [60, 100].forEach((cx) => {
        for (let dy = 0; dy <= r; dy++) { // fill row by row, flush with the arm (row 0 sits over the arm's outline)
          const w = Math.round(Math.sqrt(r * r - dy * dy));
          R(cx - w, top - dy, w * 2 + 1, 1, BR);
          if (dy > 0) { R(cx - w - 1, top - dy, 1, 1, K); R(cx + w + 1, top - dy, 1, 1, K); } // the curve's outline
        }
        R(cx - 1, top - r - 1, 3, 1, K); // the cap
        R(cx - 1, top - r + 1, 1, 1, '#fff4c0'); // shine
      });
    }
    const [hx, hy] = Rr[2];
    if (hasTool && busy) workTool(hx, hy, f, per);
    else if (hasTool && pose === 'potter') workTool(hx, hy, f % 30 < 8 ? f : 1, 8);
    else if (hasTool && ['peer', 'fitpart', 'putback'].includes(pose)) toolAt(hx, hy, TOOLC[held]);
    if (busy) { // every so often the other hand grabs a part from the tray and fits it
      const fc = feedC(f), [lx2, ly2] = L[2];
      if (fc >= 4 && fc < 12) { R(lx2 - 1, ly2 - 4, 3, 3, K); R(lx2, ly2 - 3, 1, 1, PARTC[Math.floor(f / 40) % PARTC.length]); }
      if (fc === 11) for (let i = 0; i < 3; i++) parts.push({ x: 82 + ox, y: 58, dx: rnd(-1, 1), dy: rnd(-1.2, -0.3), l: 4, c: '#f6c84c' });
    }
    if (pose === 'glue') { const [gx, gy] = Rr[2]; // a squashed tube of glue, nozzle down onto the robot
      R(gx - 1, gy - 4, 6, 4, K); R(gx, gy - 3, 4, 2, '#e8e6dc'); R(gx + 1, gy - 3, 2, 1, '#b8453d');
      R(gx - 2, gy - 1, 2, 2, K); if (f % 6 < 3) R(gx - 3, gy + 1, 1, 2, '#eef2f5'); }
    if (pose === 'nod' && seq && seq.f >= 24 && seq.f % 10 === 0) parts.push({ x: 92 + ox, y: 22, dx: 0.3, dy: -0.4, l: 14, z: 1, c: '#e8eef2' });
    if (pose === 'phone') {
      // we see the back of it, tilted up towards him; just the glow tells you what's on it
      const glow = seq && seq.steps[seq.i].selfie ? '#ffe8b0' : '#9fd8f0';
      x.globalAlpha = 0.14 + (f % 8 < 4 ? 0.06 : 0); R(68, 22, 24, 16, glow); x.globalAlpha = 1; // his face lit, flickering as it scrolls
      R(76, 38, 8, 11, K); R(77, 39, 6, 9, '#3a3f48'); R(78, 40, 2, 2, K); R(78, 40, 1, 1, '#8a929a'); R(77, 39, 6, 1, '#4a505a'); // the back of it, camera in the corner
    }
    if (pose === 'selfie') {
      const [px2, py2] = Rr[2]; R(px2 - 2, py2 - 6, 6, 8, K); R(px2 - 1, py2 - 5, 4, 6, '#3a3f48'); R(px2, py2 - 4, 1, 1, '#9fd8f0');
      const [vx, vy] = L[2]; R(vx - 1, vy - 4, 1, 4, BR); R(vx + 1, vy - 4, 1, 4, BR); // peace sign
      if (seq && (seq.f === 24 || seq.f === 25)) { x.globalAlpha = 0.6; R(0, 0, 160, 100, '#ffffff'); x.globalAlpha = 1; }
    }
    if (pose === 'guns') { [L[2], Rr[2]].forEach(([gx, gy]) => { R(gx - 1, gy - 1, 3, 3, BR); R(gx, gy + 2, 1, 1, K); R(gx + (gx < 80 ? 2 : -2), gy - 1, 1, 1, BL); }); const g = seq ? seq.f - 8 : -1; // a twinkle at the corner of his smile
      if (g === 0 || g === 1 || g === 5 || g === 6) R(82, 31, 1, 1, '#ffffff');
      else if (g >= 2 && g <= 4) { R(82, 29, 1, 5, '#ffffff'); R(80, 31, 5, 1, '#ffffff'); R(82, 31, 1, 1, '#fff4c0'); } } // the twinkle off his teeth
    if (pose === 'tape') { const [tx, ty] = Rr[2]; R(tx - 2, ty - 2, 5, 5, K); R(tx - 1, ty - 1, 3, 3, '#e8d8a8'); R(tx, ty, 1, 1, K); if (f % 2) R(tx - 4, ty + 1, 3, 1, '#e8d8a8'); }
    if (pose === 'frantic' && f % 2 === 0) for (let i = 0; i < 2; i++) parts.push({ x: 84 + rnd(0, 10) + ox, y: 58 + rnd(0, 4), dx: rnd(-1.5, 1.5), dy: rnd(-2, -0.5), l: 4, c: pick(['#f6c84c', '#f6e08a']) });
    if (pose === 'sweep' && f % 2 === 0) parts.push({ x: Rr[2][0] + 4 + ox, y: 64, dx: rnd(0.3, 1), dy: rnd(-0.6, 0), l: 6, c: '#9aa3ad' });
    if (pose === 'hatchpull' && build) { const [px, py] = L[2]; botAt = [px - 5, py + 4]; gilded(build.gold, () => minibot(build.type, px - 5, py + 4, stageOf(), false, t)); x.save(); x.translate(px - 5 - 84, py + 4 - 66); stuckOn(); x.restore(); }
    if (pose === 'inspect') {
      const k = seq ? seq.f : 20, down = k >= 8 && k < 37;
      if (benchTaken()) { const bob = k % 16 < 8 ? 0 : 1; botAt = [hx - 2, hy - 1 + bob]; minibot(angel.ti, hx - 2, hy - 1 + bob, 4, false, t); } // main's, while it has the bench
      else if (build) { const bob = k % 16 < 8 ? 0 : 1; botAt = [hx - 2, hy - 1 + bob]; gilded(build.gold, () => minibot(build.type, hx - 2, hy - 1 + bob, stageOf(), false, t)); x.save(); x.translate(hx - 2 - 84, hy - 1 + bob - 66); stuckOn(); x.restore(); }
      if (down) { // brass loupe flipped down over his right eye; the eye looks enormous through it
        R(81, 23, 11, 11, K); R(82, 22, 9, 13, K); R(82, 24, 9, 9, BR); R(83, 23, 7, 11, BR);
        R(83, 25, 7, 7, '#cfeef2'); R(84, 24, 5, 9, '#cfeef2');
        R(84, 26, 5, 5, GL); R(86, 27, 2, 3, K); R(84, 25, 1, 1, '#ffffff');
        if (k % 30 < 2) R(84, 26, 5, 5, BR); // a huge slow blink
        R(91, 24, 3, 1, K); R(92, 22, 1, 3, K); // hinge arm up to his head
      } else { R(83, 18, 7, 4, K); R(84, 19, 5, 2, BR); R(85, 19, 3, 1, '#cfeef2'); R(86, 21, 1, 1, K); } // pushed up on his forehead
    }
    if (busy && ramp() >= 2) { // oily drops trickling slowly down his head
      [[69, 0], [90, 7]].forEach(([tx, off]) => { const ty = 24 + Math.floor((f * 0.35 + off) % 13); R(tx, ty, 1, 2, K); R(tx, ty, 1, 1, '#e8eef2'); });
    }
    if (pose === 'pin' && seq && seq.holding) { const [px, py] = L[2]; R(px - 5, py - 3, 10, 6, K); R(px - 4, py - 2, 8, 4, '#f3ead2'); }
    if (pose === 'oil') oilCan(Rr[2][0], Rr[2][1], 64, 47, false, f);  // right hand, into the left armpit
    if (pose === 'oilR') oilCan(L[2][0], L[2][1], 96, 47, true, f);    // left hand, into the right armpit
    if (pose === 'oilswap') { const cx3 = 80, cy3 = 58; oilCan(cx3, cy3, cx3 + 2, cy3 - 10, false, 1); }
    if (pose === 'feat') {
      const ff = seq ? seq.f : 99;
      if (ff < 12) { for (let i = 1; i <= 4; i++) R(88 - i, 34, 1, 1, '#9aa3ad'); mallow(83, 34); }
      if (ff === 12) for (let i = 0; i < 4; i++) parts.push({ x: 80 + ox, y: 36, dx: rnd(-0.4, 0.4), dy: rnd(0.3, 0.7), l: 12, c: '#c98a42' });
    }
    if (pose === 'glance') R(92, 23 + (f % 12 < 6 ? 0 : 1), 1, 2, '#9fd8e6'); // a wee bead of guilty sweat
    if (pose === 'anxious' && f % 40 < 24) R(68, 24 + Math.floor((f % 40) / 8), 1, 2, '#9fd8e6'); // nervous sweat
    if (pose === 'whistle' && f % 8 === 0) parts.push({ x: 82 + ox, y: 30, dx: rnd(0.3, 0.7), dy: -0.5, l: 22, c: '#f3ead2', note: 1 });
    const showPart = pose === 'peer' || (pose === 'fitpart' && seq && seq.f < 7) || (pose === 'putback' && seq && seq.f < 9);
    if (showPart) { const [px, py] = L[2]; const pc = partCol; R(px - 2, py - 6, 4, 4, K); R(px - 1, py - 5, 2, 2, pose === 'peer' && f % 20 >= 10 ? mix(pc, '#ffffff', 0.3) : pc); }
    if (pose === 'peer' && seq && seq.f > 8 && seq.f < 16) R(68, 18, 1, 1, '#ffffff'); // a wee glint of puzzlement
    if (pose === 'fitpart' && seq && seq.f === 7) for (let i = 0; i < 4; i++) parts.push({ x: 82 + ox, y: 58, dx: rnd(-1, 1), dy: rnd(-1.2, -0.3), l: 5, c: '#f6c84c' });
    if (pose === 'stamp') { R(hx - 3, hy - 2, 7, 4, K); R(hx - 2, hy - 1, 5, 2, '#b8453d'); }
    if (pose === 'tongsFront') tongs(hx, hy, 90, 62);
    if (pose === 'content' && f % 4 === 0) parts.push({ x: 80 + ox + rnd(-3, 3), y: 38, dx: 0, dy: -0.5, l: 8, c: '#c9d1db' });
  }
  function bot() {
    limbCol = santaNow() ? SUIT : null; // Santa's arms are red too
    x.save(); x.translate(Math.round(ox), 0);
    if (!awake) slumped();
    else if (['walk', 'sreach', 'scarry', 'sfire', 'slift', 'spour', 'srummage', 'swrite', 'stoast', 'seat', 'sfork'].includes(pose)) sideBot();
    else frontBot();
    x.restore();
    limbCol = null;
    const f = t, per = [6, 12, 6, 3][act];
    if (awake && pose === 'work' && ramp() >= 2 && f % 4 === 0) { // soft clouds of steam gathering round him as he nears the zone
      const side = Math.random() < 0.5 ? -1 : 1, sx = 80 + ox + side * rnd(10, 15);
      parts.push({ x: sx, y: rnd(22, 42), dx: side * rnd(0.05, 0.2), dy: rnd(-0.35, -0.2), l: 34, l0: 34, c: '#e9edf1', cloud: 1 });
    }
    if (pose === 'wipe' && f % 5 === 0) parts.push({ x: 66 + ox, y: 27, dx: -0.6, dy: -0.2, l: 12, c: K, grav: 1, drop: 1 });
    if (awake && pose === 'work' && act < 3 && held === 0 && f % per === Math.floor(per / 2))
      for (let i = 0; i < 2 + act; i++) parts.push({ x: 85 + ox, y: botTop(), dx: rnd(-1.5, 1.5), dy: -Math.random() * 2.5, l: 4, c: Math.random() < 0.5 ? '#f6e08a' : '#f6c84c' });
    if (awake && pose === 'potter' && held === 0 && f % 30 === 6) parts.push({ x: 85 + ox, y: botTop(), dx: rnd(-1, 1), dy: -1, l: 3, c: '#f6e08a' });
    if (pose === 'alarm' && f % 2 === 0) parts.push({ x: 76 + rnd(0, 8) + ox, y: 18, dx: rnd(-0.3, 0.3), dy: -0.7, l: 20, c: Math.random() < 0.5 ? '#7a7a80' : '#9a9aa0', big: 1 });
    if (pose === 'dance' && f % 3 === 0) parts.push({ x: 66 + rnd(0, 30) + ox, y: 20 + rnd(0, 10), dx: 0, dy: -0.4, l: 8, c: ['#f6c84c', '#7fd6e0', '#e85a4a'][f % 3] });
    if (pose === 'cheer' && f % 3 === 0) parts.push({ x: 100 + ox + rnd(-4, 4), y: 16, dx: rnd(-0.5, 0.5), dy: -0.5, l: 8, c: '#9cc07a' });
  }
  function zoneCloud() {
    const cx = 82, cy = 50;
    const P = [[-16, -8, 7], [-6, -13, 8], [6, -14, 8], [16, -8, 7], [-20, 2, 6], [20, 2, 6], [-12, 8, 8], [0, 10, 9], [12, 8, 8], [0, -3, 10], [-8, 0, 9], [8, 0, 9]];
    const J = P.map(([a, b, r]) => [cx + a + Math.round(rnd(-1.5, 1.5)), cy + b + Math.round(rnd(-1.5, 1.5)), r]);
    if (t % 2 === 0) {
      armsZ = [];
      for (let i = 0; i < 4; i++) {
        const ang = -Math.PI * (0.1 + Math.random() * 0.8) + (Math.random() < 0.3 ? Math.PI : 0), len = 24 + Math.random() * 6;
        armsZ.push({ a: ang, l: len, c: pick(TOOLC) });
      }
    }
    armsZ.forEach((m) => { const ex = cx + Math.cos(m.a) * m.l, ey = cy + Math.sin(m.a) * m.l; limb([[cx, cy], [cx + Math.cos(m.a) * m.l * 0.5, cy + Math.sin(m.a) * m.l * 0.5 + 2], [ex, ey]]); toolAt(ex, ey, m.c); });
    J.forEach(([a, b, r]) => blob(a, b, r + 1, K));
    J.forEach(([a, b, r], i) => blob(a, b, r, i % 3 === 0 ? '#efeae0' : i % 3 === 1 ? '#d8d4cc' : '#c4bfb6'));
    for (let i = 0; i < 5; i++) R(cx - 22 + Math.random() * 44, cy - 18 + Math.random() * 30, 1, 1, '#f6c84c');
    if (t % 4 < 2) { R(cx - 6, cy - 4, 3, 2, K); R(cx + 4, cy - 6, 2, 3, K); }
  }

  // ---------- the main branch, descending ----------
  // Editing on main or master: once he's chalked it up, the main branch's robot comes down from the ceiling in a
  // shaft of light, gold, winged and haloed. Your robot shuffles aside and goes in the crate. Main says its piece,
  // the glory fades, and it's just a robot he works on, for as long as you're on main. Leave main (or start a
  // ticket from the bar, for repos where everyone works on main) and it lights up again and goes back up, and
  // yours comes back out.
  let angel = null; // { at, ti, leaveAt? }
  const AX = 84, AY = 66; // its spot: the middle of the bench, where yours usually is
  const AF = { land: 34, speak: 62, fade: 92, work: 104, edgy: 124, rest: 200 };
  const angelF = () => (angel ? t - angel.at : -1);
  const leavingF = () => (angel && angel.leaveAt !== undefined ? t - angel.leaveAt : -1);
  const angelResting = () => angel && angel.leaveAt === undefined && angelF() >= AF.rest;
  function angelY() {
    if (!angel) return -99;
    const lf = leavingF();
    if (lf >= 0) { if (lf < 10) return AY; const k = Math.min(1, (lf - 10) / 32); return Math.round(AY - (AY + 30) * k * k); }
    const f = angelF();
    if (f < AF.land) { const k = f / AF.land; return Math.round(-6 + (AY + 6) * (1 - (1 - k) * (1 - k))); }
    return AY;
  }
  function angelGlory() { // 1 = in full glory (light, halo, wings, gold), 0 = just a robot
    if (!angel) return 0;
    const lf = leavingF(); if (lf >= 0) return Math.min(1, lf / 10);
    const f = angelF();
    return f < AF.fade ? 1 : Math.max(0, 1 - (f - AF.fade) / 10);
  }
  // your robot: shuffles along the bench out of main's way, then into the crate until main has gone
  function benchShift() { const f = angelF(); return f < 0 || leavingF() >= 0 ? 0 : Math.round(30 * Math.min(1, f / 10)); }
  const benchTaken = () => !!angel && angelF() >= 20 && leavingF() < 42;
  let crateWas = false;
  function drawAngel() {
    if (!angel) return;
    const f = angelF(), lf = leavingF();
    if (benchTaken() && !crateWas) { crateWas = true; puff = 8; } // into the crate
    if (lf >= 42) { angel = null; crateWas = false; if (build) puff = 10; return; } // gone back up: yours comes back out
    const ay = angelY(), cx = AX + 5, g = angelGlory(), flying = f < AF.land || lf >= 10;
    if (g > 0) { // the shaft of light from the ceiling, and a glow round it
      x.save();
      x.globalAlpha = 0.16 * g; R(cx - 9, 0, 18, ay + 2, '#fff4c0');
      x.globalAlpha = (0.2 + (f % 6 < 3 ? 0.04 : 0)) * g; R(cx - 5, 0, 10, ay, '#fff4c0');
      x.globalAlpha = 0.26 * g; x.fillStyle = '#fff4c0'; x.beginPath(); x.arc(cx, ay - 9, 13, 0, Math.PI * 2); x.fill();
      x.restore();
    }
    if (g > 0.4) { // wings: flapping in flight, folded once landed
      const up = flying && Math.floor(f / 5) % 2 === 0, wy = ay - 13 + (up ? -1 : 1);
      [[-1, AX - 1], [1, AX + 11]].forEach(([d, wx]) => {
        const rows = !flying ? [[0, 3], [1, 3], [2, 2], [3, 1]] : up ? [[0, 6], [1, 5], [2, 4], [3, 2]] : [[0, 3], [1, 5], [2, 6], [3, 4]];
        rows.forEach(([r, w]) => R(d < 0 ? wx - w : wx, wy + r, w, 1, '#ffffff'));
        R(d < 0 ? wx - 1 : wx, wy, 1, 4, '#d8dde6');
      });
    }
    if (!(pose === 'inspect' && benchTaken() && g === 0)) { gilded(g > 0.5, () => minibot(angel.ti, AX, ay, 4, true, t)); botAt = [AX, ay]; } // (unless he's holding it up for a look)
    if (g > 0.4) { const hy = ay - 24 + (f % 20 < 10 ? 0 : -1); R(cx - 4, hy, 8, 1, '#f6c84c'); R(cx - 5, hy + 1, 1, 1, '#f6c84c'); R(cx + 4, hy + 1, 1, 1, '#f6c84c'); R(cx - 4, hy + 2, 8, 1, '#f6c84c'); }
    if (g > 0.9 && f % 9 === 0) parts.push({ x: cx + rnd(-14, 10), y: ay - rnd(4, 20), dx: rnd(-0.15, 0.15), dy: -0.35, l: 26, c: pick(['#f6c84c', '#fff4c0']), note: 1 });
    if (g > 0.5 && f % 4 === 0) parts.push({ x: cx + rnd(-8, 8), y: ay - rnd(0, 22), dx: 0, dy: rnd(-0.3, 0.1), l: 6, c: '#ffffff' });
    if (lf >= 0 || angel.quiet) return;
    // the arrival: what's said, and what he does
    if (f === AF.land + 4) say('kettle', "It's so beautiful.", 28);
    if (f === AF.speak) { angelTalk = true; rivalSay('Look on my works, ye Mighty, and despair!'); }
    if (f === AF.work && awake && !seq) run([{ n: 22, pose: 'peer' }, { n: 10, pose: 'fitpart' }, { n: 22, pose: 'peer' }, { n: 10, pose: 'fitpart' }, { n: 20, pose: 'inspect' }]);
    if (f === AF.edgy) { angelTalk = true; rivalSay('Branching is for losers.'); setTimeout(() => { if (angel) say('kettle', 'OMG. So cool.', 24); }, 2400); }
  }
  function startAngel(quiet) {
    if (angel) return;
    angel = { at: quiet ? t - AF.rest : t, ti: build && build.type === 2 ? 3 : 2, quiet: !!quiet }; // never the same kind as yours
    crateWas = !!quiet;
    if (quiet || !awake) return;
    say('kettle', '*angelic music plays*', 30);
    // he stops whatever he's doing and gazes up, hands raised, until it's landed (a furnace trip or the like is left to finish)
    const awe = [{ n: 6, pose: 'freeze' }, { n: AF.land + 4, pose: 'awe' }, { n: 6, pose: 'idle' }];
    if (!react && ox === 0 && (!seq || !seq.steps.some((st) => st.pose === 'walk' || st.pose === 'carry'))) run(awe);
  }
  function leaveAngel() { if (angel && angel.leaveAt === undefined) angel.leaveAt = t; }

  // ---------- hotfix: the workshop's a wee bit on fire ----------
  // On a branch with "hotfix" in its name: the bin's on fire, and so's the bench, a bit, with smoke and a red tinge.
  // After a minute it settles to embers; a failing test makes it flare up again. He's fine. It's fine.
  // Leave the branch and it gets put out: his antenna turns into a sprinkler, or now and then the kettle does it.
  let hotfix = false, hotAt = 0, hotFlare = -1e9, douse = null, hotUnsaid = false; // hotUnsaid: it caught fire while he slept // douse: { at, by: 'sprinkler' | 'kettle' }
  const FIRES = [{ x: 118, y: 83, w: 9, h: 11, ember: true }, { x: 40, y: 65, w: 5, h: 7 }, { x: 130, y: 65, w: 5, h: 7, ember: true }];
  const DOUSE = { sprinkler: 46, kettle: 70 };
  function hotHeat() { // 1 = blazing, ~0.35 = embers, then down to nothing as it's put out
    if (!hotfix) return 0;
    const since = Math.min(t - hotAt, t - hotFlare);
    let h = since < 600 ? 1 : since < 660 ? 1 - ((since - 600) / 60) * 0.65 : 0.35;
    if (douse) { const k = (t - douse.at) / DOUSE[douse.by], start = douse.by === 'kettle' ? 0.45 : 0.15; h *= Math.max(0, 1 - Math.max(0, k - start) / (1 - start) * 1.2); }
    return h;
  }
  function flame(fx, fy, w, h, i) { // a tongue of flame sitting on (fx, fy), flickering and leaning
    for (let k = 0; k < h; k++) {
      const q = k / h, lean = calm() ? 0 : Math.round(Math.sin((t + i * 5) * 0.9 + k * 0.5) * q * 1.6);
      const ww = Math.max(1, Math.round(w * Math.pow(1 - q, 0.75)));
      const x0 = fx - Math.floor(ww / 2) + lean, y = fy - k;
      R(x0, y, ww, 1, '#d8482a');
      if (ww > 2 && q < 0.8) R(x0 + 1, y, ww - 2, 1, '#f2a03c');
      if (ww > 4 && q < 0.55) R(x0 + 2, y, ww - 4, 1, '#f6d860');
    }
  }
  // he says it, then the kettle answers, and no daydreaming over the top of that
  function thisIsFine(line) {
    hotUnsaid = false; nextDaydream = Math.max(nextDaydream, t + 200);
    const xmas = festive().xmas; // December: he's cheerful even about this
    say('bot', xmas ? (line ? line.replace('This is fine.', 'Ho ho hotfix!') : 'Ho ho hotfix!') : line || 'This is fine.', 30);
    setTimeout(() => { if (hotfix && !douse) say('kettle', xmas ? 'Bah. Humbug.' : 'It is not fine.', 26); }, 3000);
  }
  function drawHotfix() {
    festiveHello();
    if (hotUnsaid && hotfix && !douse && awake && !seq && !react && t - hotAt > 15) thisIsFine(); // he's up, free, and the place is on fire (a beat first, in case the hotfix's ticket is about to go up)
    const trip = kettleTrip();
    if (trip) { // the kettle off to the bin with its water (spout's on its left, so it tips that way)
      x.save(); x.translate(trip.x + 5, trip.y + 4); x.rotate(-trip.tilt * 1.0); x.translate(-5, -4); kettle(0, 0, 'wide'); x.restore();
      if (trip.tilt >= 1) for (let i = 0; i < 2; i++) parts.push({ x: trip.x + 2, y: trip.y + 9, dx: rnd(-0.1, 0.3), dy: rnd(0.3, 0.7), l: 12, c: pick(['#9ad0f0', '#d8eef8']), grav: 1 });
    }
    const heat = hotHeat();
    if (!heat) { if (douse && t - douse.at > DOUSE[douse.by] + 4) { douse = null; hotfix = false; } return; }
    x.save(); x.globalAlpha = 0.07 * heat; R(0, 0, 160, 100, '#e0603a'); x.restore();
    FIRES.forEach((F, i) => {
      if (heat < 0.6 && !F.ember) return; // embers: just the bin and a corner of the bench
      const flick = !calm() && (t + i * 7) % 5 < 2 ? 1 : 0;
      const h = Math.max(2, Math.round(F.h * (0.35 + 0.65 * Math.min(1, heat)) + flick)), w = Math.max(2, Math.round(F.w * (0.6 + 0.4 * heat)));
      flame(F.x, F.y, w, h, i);
      if (w > 6) { flame(F.x - 3, F.y, w - 4, h - 3, i + 2); flame(F.x + 3, F.y, w - 4, h - 4, i + 4); } // the bin gets a few tongues
      if (t % (heat > 0.6 ? 5 : 11) === i % 5) parts.push({ x: F.x, y: F.y - h, dx: rnd(-0.15, 0.15), dy: -0.35, l: 26, l0: 26, c: '#6e6464', cloud: 1, rs: 0.35 });
      if (heat > 0.6 && !calm() && Math.random() < 0.06) parts.push({ x: F.x + rnd(-2, 2), y: F.y - h, dx: rnd(-0.4, 0.4), dy: rnd(-1, -0.5), l: 9, c: '#f6d860' }); // sparks
      if (douse && Math.random() < 0.3) parts.push({ x: F.x + rnd(-3, 3), y: F.y - 2, dx: rnd(-0.2, 0.2), dy: rnd(-0.7, -0.3), l: 18, l0: 18, c: '#ffffff', cloud: 1, rs: 0.4 }); // hissing out
    });
  }
  // the kettle's run to the bin: hops over, tips up over it, hops back
  function kettleTrip() {
    if (!douse || douse.by !== 'kettle') return null;
    const f = t - douse.at;
    const hop = (x0, y0, x1, y1, k) => ({ x: Math.round(x0 + (x1 - x0) * k), y: Math.round(y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 14) });
    if (f < 20) return { ...hop(4, 23, 121, 64, f / 20), tilt: 0 }; // over to the bin (just right of it: the spout's on its left)
    if (f < 44) return { x: 121, y: 64, tilt: Math.min(1, (f - 20) / 6) }; // tips itself up over it
    if (f < 64) return { ...hop(121, 64, 4, 23, (f - 44) / 20), tilt: 0 }; // and back
    return null;
  }
  function startDouse(force) {
    const by = force || (Math.random() < 0.25 ? 'kettle' : 'sprinkler');
    douse = { at: t, by };
    if (by === 'kettle') {
      say('kettle', 'Stand back!', 20);
      later('kettle', "You're welcome.", 26, 7200);
    } else if (!seq && !react) run([{ n: 6, pose: 'freeze' }, { n: 38, pose: 'signal' }, { n: 4, pose: 'idle' }]);
    setTimeout(() => { if (awake) say('bot', 'Phew.', 22); }, by === 'kettle' ? 5200 : 4600);
  }

  // ---------- the calendar: seasons and special days ----------
  // December: a wee bit Christmassy (tinsel, a tree on the sill, a star on his antenna, a Santa hat on the kettle).
  // From the Monday of the week before Christmas week (when most people are still in) to Boxing Day: he's Santa,
  // and the kettle's his elf. Hogmanay evening: fireworks out the window. The first session of a new year:
  // balloons, a party popper, and "New year, same old Tock."
  let festiveOverride = null; // the preview can pretend it's a particular time of year
  // ---------- the year's days out ----------
  // Moving festivals from published tables (checked December 2026; the Eids are expected dates, which can move a day
  // with the moon, so they show for two days). Months count from 0. Past the end of a table, that festival just
  // doesn't show until it's extended.
  // Dates from lunar and lunisolar calendars, worked out ahead (months count from 0). A year can hold a list when
  // something lands twice in it (Eid al-Fitr in 2033). Past the end of a table that day just doesn't come round.
  const DIWALI = { 2026: [10, 8], 2027: [9, 29], 2028: [9, 17], 2029: [10, 5], 2030: [9, 26], 2031: [10, 14], 2032: [10, 2], 2033: [9, 22], 2034: [10, 10], 2035: [9, 30] }; // the main day (Lakshmi Puja)
  const HANUKKAH = { 2026: [11, 4], 2027: [11, 24], 2028: [11, 12], 2029: [11, 1], 2030: [11, 20], 2031: [11, 9], 2032: [10, 27], 2033: [11, 16], 2034: [11, 6], 2035: [11, 25] }; // the evening of the first candle
  const EID_FITR = { 2027: [2, 9], 2028: [1, 27], 2029: [1, 14], 2030: [1, 4], 2031: [0, 24], 2032: [0, 14], 2033: [[0, 2], [11, 23]], 2034: [11, 12], 2035: [11, 1] };
  const LUNAR = { 2027: [1, 6, 'Goat'], 2028: [0, 26, 'Monkey'], 2029: [1, 13, 'Rooster'], 2030: [1, 3, 'Dog'], 2031: [0, 23, 'Pig'], 2032: [1, 11, 'Rat'], 2033: [0, 31, 'Ox'], 2034: [1, 19, 'Tiger'], 2035: [1, 8, 'Rabbit'] };
  const EID_ADHA = { 2027: [4, 16], 2028: [4, 5], 2029: [3, 24], 2030: [3, 13], 2031: [3, 2], 2032: [2, 22], 2033: [2, 11], 2034: [2, 1], 2035: [1, 18] };
  const dayNo = (y, m, dd) => Math.round(Date.UTC(y, m, dd) / 864e5);
  const dowOf = (n) => new Date(n * 864e5).getUTCDay(); // 0 Sunday .. 6 Saturday
  const workdayOf = (n) => (dowOf(n) === 6 ? n - 1 : dowOf(n) === 0 ? n - 2 : n); // a weekend date: the Friday before
  const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function easterOf(y) { // Easter Sunday (the anonymous Gregorian computus)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d2 = Math.floor(b / 4), e = b % 4, f2 = Math.floor((b + 8) / 25), g = Math.floor((b - f2 + 1) / 3);
    const h = (19 * a + b - d2 - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m2 = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m2 + 114) / 31), day = ((h + l - 7 * m2 + 114) % 31) + 1;
    return dayNo(y, month - 1, day);
  }
  // Which day out it is, if any: { key, n (Hanukkah's night), forDay (the weekday it's really on, if that's a weekend) }
  function holidayOn(d) {
    const y = d.getFullYear(), today = dayNo(y, d.getMonth(), d.getDate());
    const on = (key, n0, extra) => { // a one-day thing: that day, or the Friday before if it's a weekend
      if (today === n0) return Object.assign({ key }, extra);
      if (today === workdayOf(n0) && today !== n0) return Object.assign({ key, forDay: DAYNAMES[dowOf(n0)] }, extra);
      return null;
    };
    const span = (key, a, b, main, extra) => { // several days: from the workday before (if it starts on a weekend) to the end
      if (today >= Math.min(a, workdayOf(a)) && today <= b) return Object.assign({ key }, main !== undefined && today < main && workdayOf(main) === today && main !== today ? { forDay: DAYNAMES[dowOf(main)] } : {}, extra);
      return null;
    };
    // every date in a table for this year and last (so Hanukkah running over New Year still counts)
    const dates = (t2) => [y - 1, y].flatMap((yr) => { const v = t2[yr]; if (!v) return []; return (Array.isArray(v[0]) ? v : [v]).map((e) => ({ n: dayNo(yr, e[0], e[1]), e })); });
    const all = []; // more than one can land together (Diwali and Halloween in 2027, Hanukkah and Christmas)
    const add = (r) => { if (r) all.push(r); };
    dates(HANUKKAH).forEach(({ n: hk }) => { if (today >= hk && today <= hk + 7) all.push({ key: 'hanukkah', n: today - hk + 1 }); });
    dates(DIWALI).forEach(({ n: dv }) => add(span('diwali', dv - 2, dv + 2, dv)));
    dates(LUNAR).forEach(({ n: ln, e }) => add(span('lunar', ln, ln + 6, ln, { animal: e[2] }))); // New Year's day and the week after
    dates(EID_FITR).forEach(({ n: ef }) => add(span('eidfitr', ef, ef + 1, ef)));
    dates(EID_ADHA).forEach(({ n: ea }) => add(span('eidadha', ea, ea + 1, ea)));
    const es = easterOf(y);
    if (today >= es - 3 && today <= es + 1) all.push({ key: 'easter' }); // Thursday before Good Friday to Easter Monday
    add(on('burns', dayNo(y, 0, 25))); add(on('standrew', dayNo(y, 10, 30))); add(on('halloween', dayNo(y, 9, 31))); add(on('bonfire', dayNo(y, 10, 5)));
    if (today >= dayNo(y, 9, 24) && today < workdayOf(dayNo(y, 9, 31))) all.push({ key: 'spooky' }); // the week before Halloween: just the pumpkin
    return all;
  }
  const HOLI_PREVIEW = { lunar: { animal: 'Goat' }, burns: {}, standrew: {}, halloween: {}, spooky: {}, bonfire: {}, easter: {}, diwali: {}, diwalifri: { forDay: 'Sunday' }, hanukkah: { n: 4 }, eidfitr: {}, eidadha: {} };
  function festive() {
    if (festiveOverride && HOLI_PREVIEW[festiveOverride]) { const h = Object.assign({ key: festiveOverride.replace('fri', '') }, HOLI_PREVIEW[festiveOverride]); return { holi: h, holis: [h] }; }
    if (festiveOverride) return { xmas: festiveOverride === 'xmas' || festiveOverride === 'santa', santa: festiveOverride === 'santa', hogmanay: festiveOverride === 'hogmanay' };
    const d = new Date(nowMs()), y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    const holis = holidayOn(d), holi = holis[0];
    if (m === 11 && day <= 26) {
      const xmasDow = (new Date(y, 11, 25).getDay() + 6) % 7; // 0 = Monday
      const santaFrom = new Date(y, 11, 25 - xmasDow - 7); // the Monday of the week before Christmas week
      return { xmas: true, santa: d >= santaFrom, holi, holis };
    }
    if (m === 11 && day === 31 && d.getHours() >= 17) return { hogmanay: true, holi, holis };
    return holis.length ? { holi, holis } : {};
  }
  // the one that dresses him: a costume day wins over a festival's decorations
  const COSTUMED = ['halloween', 'standrew', 'burns', 'easter'];
  const holiKey = () => { const hs = festive().holis || []; const c = hs.find((h) => COSTUMED.includes(h.key)); return c ? c.key : hs[0] ? hs[0].key : null; };
  const holiHas = (k) => (festive().holis || []).some((h) => h.key === k);
  const FEST_COLS = ['#d8432f', '#f6c84c', '#3a9a52', '#5aa0e0', '#e8e6dc'];
  function tinsel(x0, x1, y, sag, phase) { // a strand of tinsel, looping between points, glinting
    for (let xx = x0; xx <= x1; xx++) {
      const k = ((xx - x0) % 12) / 12, dy = Math.round(Math.sin(k * Math.PI) * sag);
      const col = FEST_COLS[Math.floor((xx + phase) / 3) % 3];
      R(xx, y + dy, 1, 2, col);
      if (!calm() && (xx * 13 + Math.floor(t / 8)) % 41 === 0) R(xx, y + dy, 1, 1, '#fff6d0'); // a slow, soft glint here and there
    }
  }
  function decorations() {
    const fe = festive();
    (fe.holis || []).forEach(holiDecor);
    if (fe.xmas) {
      tinsel(WX - 2, WX + WW + 1, WY - 2, 2, 0); // along the top of the window
      // a wee tree on the sill, lights twinkling
      const tx = 141, ty = WY + WH + 2; // sill top
      R(tx - 2, ty - 3, 5, 3, K); R(tx - 1, ty - 3, 3, 2, '#a0522d');
      [[7, 3], [5, 6], [3, 9]].forEach(([w, yy]) => { R(tx - Math.floor(w / 2) - 1, ty - 3 - yy, w + 2, 4, K); R(tx - Math.floor(w / 2), ty - 2 - yy, w, 3, '#2f7a44'); });
      R(tx, ty - 14, 1, 2, '#f6c84c');
      [[-2, -5], [2, -7], [-1, -9], [1, -11], [-3, -6]].forEach(([lx, ly], i) => R(tx + lx, ty + ly, 1, 1, calm() ? FEST_COLS[i % 4] : FEST_COLS[(i + Math.floor(t / 6)) % 4]));
    }
  }
  // Santa weeks: now and then, Santa's sleigh across the sky. Nobody mentions it.
  let sleigh = null, nextSleigh = 1500 + Math.floor(Math.random() * 3000);
  function sleighPast(force) {
    if (force) { sleigh = { at: t, y: WY + 5 + Math.floor(Math.random() * 6) }; return; }
    if (!sleigh && santaNow() && !calm() && t > nextSleigh) { nextSleigh = t + 4000 + Math.floor(Math.random() * 6000); sleigh = { at: t, y: WY + 5 + Math.floor(Math.random() * 6) }; }
    if (!sleigh) return;
    const f = t - sleigh.at, sx = WX - 34 + f * 0.45, sy = sleigh.y + Math.round(Math.sin(f * 0.06) * 2 - f * 0.03);
    if (sx > WX + WW + 4) { sleigh = null; return; }
    x.save(); x.beginPath(); x.rect(WX, WY, WW, WH); x.clip();
    const night = dk > 0.5, D = night ? '#1a1420' : '#3a2a26';
    const sx0 = Math.round(sx);
    // the sleigh, with Santa and his sack
    R(sx0, sy + 3, 8, 3, '#c8342a'); R(sx0 + 1, sy + 3, 1, 1, '#e05a48'); R(sx0 - 1, sy + 6, 10, 1, '#f6c84c'); R(sx0 + 8, sy + 5, 1, 1, '#f6c84c');
    R(sx0 + 4, sy, 3, 3, '#c8342a'); R(sx0 + 5, sy - 1, 2, 1, '#c8342a'); R(sx0 + 6, sy + 1, 1, 1, '#f3ead2'); R(sx0 + 4, sy - 1, 1, 1, '#f3ead2');
    R(sx0 + 1, sy + 1, 3, 2, '#7a5236');
    // the reins out to three reindeer, the front one with the red nose
    R(sx0 + 9, sy + 2, 3, 1, '#f6c84c');
    for (let i = 0; i < 3; i++) {
      const rx = sx0 + 12 + i * 6, ry = sy + 1 + (i % 2), leg = (f + i * 3) % 8 < 4;
      R(rx, ry + 1, 4, 2, '#8a5a3a'); R(rx + 4, ry, 1, 2, '#8a5a3a'); R(rx + 5, ry, 1, 1, '#8a5a3a');
      R(rx + 4, ry - 1, 1, 1, D); R(rx + 3, ry - 2, 1, 1, D); R(rx + 5, ry - 2, 1, 1, D); // antlers
      R(rx + (leg ? 0 : 1), ry + 3, 1, 1, D); R(rx + (leg ? 3 : 2), ry + 3, 1, 1, D);
      if (i === 2) R(rx + 6, ry, 1, 1, '#ff3a2a'); // Rudolph
    }
    if (night && f % 6 < 3) R(sx0 - 3 - (f % 4), sy + 4, 1, 1, '#fff4c0'); // a wee sparkle trailing behind
    x.restore();
  }
  function fireworksBehind() {
    if (holiHas('bonfire') || holiHas('diwali') || holiHas('lunar')) fireworksOut(1); // after dark
    if (festive().hogmanay) fireworksOut(1);
    else if (newYear && t - nyStart < 240) fireworksOut(2, true); // the New Year moment: fireworks, day or night
    else if (welcoming() && t - welcomeAt >= 40 && t - welcomeAt < 175) fireworksOut(2, true); // the grand opening
  }
  // the days out: something on the window sill (top at y 44), now and then something in the window
  const SILL = WY + WH + 2;
  function flame(fx, fy, i) { const w = calm() ? 0 : (t + i * 5) % 9 < 4 ? 0 : 1; R(fx, fy - 2 - w, 1, 2 + w, '#ffd23a'); R(fx, fy - 1, 1, 1, '#ff8a1e'); }
  function holiDecor(h) {
    if (!h) return;
    const k = h.key;
    if (k === 'halloween' || k === 'spooky') { // a jack-o'-lantern on the sill, glowing; a cobweb in the window's corner
      const px = 118, py = SILL;
      x.save(); x.globalAlpha = calm() ? 0.2 : 0.14 + 0.08 * ((t % 13) / 13); x.fillStyle = '#ffb040'; x.beginPath(); x.arc(px + 5, py - 4, 9, 0, Math.PI * 2); x.fill(); x.restore();
      R(px, py - 8, 11, 8, K); R(px + 1, py - 7, 9, 6, '#e8741a'); R(px + 3, py - 7, 1, 6, '#c85a10'); R(px + 7, py - 7, 1, 6, '#c85a10');
      R(px + 5, py - 10, 2, 3, '#3a6a2a'); // the stalk
      R(px + 2, py - 6, 2, 2, '#ffd23a'); R(px + 7, py - 6, 2, 2, '#ffd23a'); R(px + 3, py - 3, 5, 1, '#ffd23a'); R(px + 4, py - 2, 1, 1, '#e8741a'); R(px + 6, py - 2, 1, 1, '#e8741a'); // the face, lit from inside
      [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [0, 3], [0, 6], [3, 0], [6, 0], [1, 4], [2, 5], [4, 1], [5, 2]].forEach(([a, b]) => R(WX + a, WY + b, 1, 1, '#c8ccd4'));
    }
    if (k === 'burns') { // a haggis on a plate on the sill, a sprig of heather
      const hx = 116, hy = SILL;
      R(hx - 2, hy - 2, 18, 2, K); R(hx - 1, hy - 2, 16, 1, '#f3ead2');
      R(hx + 1, hy - 8, 12, 6, K); R(hx + 2, hy - 7, 10, 4, '#7a4a2a'); R(hx + 3, hy - 7, 4, 1, '#9a6a42'); R(hx + 6, hy - 9, 2, 2, K); // tied at the top
      R(hx + 14, hy - 6, 1, 4, '#3a6a2a'); R(hx + 13, hy - 7, 3, 2, '#b06ab0');
    }
    if (k === 'standrew') { // a wee saltire on a stick, on the sill
      const fx = 120, fy = SILL;
      R(fx, fy - 14, 1, 14, '#6b4630');
      R(fx + 1, fy - 14, 13, 9, K); R(fx + 2, fy - 13, 11, 7, '#1a5ab8');
      for (let i = 0; i < 7; i++) { R(fx + 2 + Math.round(i * 11 / 7), fy - 13 + i, 2, 1, '#ffffff'); R(fx + 11 - Math.round(i * 11 / 7), fy - 13 + i, 2, 1, '#ffffff'); }
    }
    if (k === 'easter') { // a chocolate egg with a ribbon, and two wee painted ones
      const ex = 118, ey = SILL;
      R(ex + 1, ey - 10, 7, 1, K); R(ex, ey - 9, 9, 9, K); R(ex + 1, ey - 9, 7, 9, '#6a3a1e'); R(ex + 2, ey - 8, 2, 3, '#8a5a32'); R(ex + 1, ey - 5, 7, 1, '#e8b83a'); R(ex + 3, ey - 6, 3, 1, '#e8b83a');
      [[ex + 12, '#9ad0f0'], [ex + 18, '#f0a8c8']].forEach(([px, col]) => { R(px, ey - 6, 5, 6, K); R(px + 1, ey - 5, 3, 5, col); R(px + 1, ey - 3, 3, 1, '#ffffff'); });
    }
    if (k === 'diwali') { // a row of diyas along the sill, little flames flickering
      for (let i = 0; i < 5; i++) { const dx = 104 + i * 8, dy = SILL; R(dx, dy - 3, 6, 3, K); R(dx + 1, dy - 3, 4, 2, '#c8642a'); R(dx + 1, dy - 3, 4, 1, '#e08a4a'); flame(dx + 3, dy - 3, i); }
      x.save(); x.globalAlpha = 0.12; x.fillStyle = '#ffc860'; x.fillRect(WX - 4, SILL - 8, WW + 8, 8); x.restore();
    }
    if (k === 'hanukkah') { // a menorah on the sill: eight candles on four nested semicircular arms and the taller shamash in the middle; one more lit each night, filling from the right
      const cx = 124, by = SILL, top = by - 11, n = Math.max(1, Math.min(8, h.n || 1)), G = '#d8b04a', GD = '#a8802a';
      R(cx - 3, by - 2, 7, 2, GD); R(cx - 2, by - 3, 5, 1, G); R(cx, top, 1, by - 3 - top, G); // base and stem
      [3, 5, 8, 10].forEach((r) => { // each arm: a U from the left candle down round to the right one
        const d = Math.round(r * 0.6); let py = null;
        for (let xx = -r; xx <= r; xx++) {
          const yy = top + Math.round(d * Math.sqrt(Math.max(0, 1 - (xx / r) * (xx / r))));
          const from = py === null ? yy : Math.min(py, yy), to = py === null ? yy : Math.max(py, yy);
          R(cx + xx, from, 1, to - from + 1, xx < 0 ? G : GD); py = yy;
        }
      });
      [-10, -8, -5, -3, 3, 5, 8, 10].forEach((off, i) => { // the cups and candles, all eight
        const bx = cx + off, rank = 8 - i; // rightmost is the first night
        R(bx - 1, top - 1, 3, 1, G);
        R(bx, top - 5, 1, 4, i % 2 ? '#e8eef8' : '#9ad0f0');
        if (rank <= n) flame(bx, top - 5, i);
      });
      R(cx - 1, top - 3, 3, 1, G); R(cx, top - 2, 1, 2, G); R(cx, top - 7, 1, 4, '#f3ead2'); flame(cx, top - 7, 9); // the shamash, raised, always lit
    }
    if (k === 'lunar') { // red lanterns hanging in the window, gold tassels swaying
      [[WX + 9, 7], [WX + 30, 11]].forEach(([lx, drop], i) => {
        const sway = calm() ? 0 : Math.round(Math.sin(t * 0.05 + i * 2));
        R(lx + 3, WY, 1, drop, '#c8a24a');
        const ly = WY + drop;
        R(lx + 1, ly, 5, 1, '#c8a24a'); R(lx, ly + 1, 7, 7, K); R(lx + 1, ly + 1, 5, 6, '#d8302a'); R(lx, ly + 3, 7, 1, K); R(lx + 2, ly + 1, 1, 6, '#f05a48'); R(lx + 1, ly + 7, 5, 1, '#c8a24a');
        R(lx + 3 + sway, ly + 8, 1, 4, '#f6c84c');
      });
    }
    if (k === 'eidfitr' || k === 'eidadha') { // a crescent and star hanging in the window, a lantern glowing on the sill
      const mx = WX + 28, my = WY + 6;
      R(mx, my - 6, 1, 4, '#c8c0a8');
      x.save(); x.fillStyle = '#f6d36b'; x.beginPath(); x.arc(mx + 0.5, my + 3, 4, 0, Math.PI * 2); x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(mx + 2.5, my + 2, 3.4, 0, Math.PI * 2); x.fill(); x.restore();
      R(mx + 5, my + 1, 1, 3, '#f6d36b'); R(mx + 4, my + 2, 3, 1, '#f6d36b');
      const lx = 112, ly = SILL;
      x.save(); x.globalAlpha = calm() ? 0.2 : 0.14 + 0.06 * Math.sin(t * 0.1); x.fillStyle = '#ffc860'; x.beginPath(); x.arc(lx + 3.5, ly - 6, 8, 0, Math.PI * 2); x.fill(); x.restore();
      R(lx + 2, ly - 14, 3, 2, '#c8a24a'); R(lx, ly - 12, 7, 12, K); R(lx + 1, ly - 11, 5, 10, '#ffd88a'); R(lx + 3, ly - 11, 1, 10, '#c8a24a'); R(lx + 1, ly - 7, 5, 1, '#c8a24a'); R(lx - 1, ly - 1, 9, 1, '#c8a24a');
    }
  }
  // fireworks out the window, after dark (Hogmanay; later Bonfire Night and Diwali)
  let bursts = [];
  function fireworksOut(rate, anyTime) {
    if (dk < 0.4 && !anyTime) return;
    const BCOLS = ['#ff5a4a', '#ffd23a', '#6ad8ff', '#ff7ad8', '#9aff7a', '#ffffff'];
    if (!calm() && Math.random() < 0.07 * rate) bursts.push({ x: WX + 6 + Math.random() * (WW - 12), y: WY + 5 + Math.random() * 12, at: t, c: pick(BCOLS), c2: pick(BCOLS) });
    if (calm() && bursts.length === 0 && t % 40 === 0) bursts.push({ x: WX + 10 + Math.random() * (WW - 20), y: WY + 9, at: t, c: pick(BCOLS), c2: pick(BCOLS) });
    x.save(); x.beginPath(); x.rect(WX, WY, WW, WH); x.clip();
    bursts = bursts.filter((b) => t - b.at < 18);
    bursts.forEach((b) => {
      const f = t - b.at, r = Math.min(9, f * 0.9), fade = f < 10 ? 1 : 1 - (f - 10) / 8;
      x.globalAlpha = Math.max(0, fade);
      if (f < 3) R(Math.round(b.x) - 1, Math.round(b.y) - 1, 3, 3, '#ffffff'); // the bang
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, px = b.x + Math.cos(a) * r, py = b.y + Math.sin(a) * r + f * f * 0.02;
        R(Math.round(px), Math.round(py), 1, 1, i % 2 ? b.c : b.c2);
        if (r > 3) R(Math.round(b.x + Math.cos(a) * (r - 2)), Math.round(b.y + Math.sin(a) * (r - 2)), 1, 1, b.c); // a trail behind each spark
      }
      x.globalAlpha = 1;
    });
    x.restore();
  }
  function kettleHat(kx, ky) { // a Santa hat on the kettle in December; an elf's hat while he's Santa
    const fe = festive(); if (!fe.xmas) return;
    if (fe.santa) { // elf: long, green, pointing back, with a bell
      R(kx, ky - 2, 11, 2, K); R(kx + 1, ky - 2, 9, 2, '#c8432f'); // the band, sitting right on the kettle's shoulders, over the lid
      [[3, -3, 7], [5, -4, 6], [7, -5, 4], [9, -6, 3], [11, -7, 2]].forEach(([ox2, oy2, w]) => R(kx + ox2, ky + oy2, w, 1, '#2f8a44'));
      R(kx + 13, ky - 8, 2, 2, '#f6c84c');
    } else { // Santa hat: red, white trim, bobble flopped over
      R(kx, ky - 2, 11, 2, K); R(kx + 1, ky - 2, 9, 2, '#f3ead2'); // the white trim, sitting right on the kettle's shoulders, over the lid
      [[3, -3, 6], [4, -4, 5], [5, -5, 4], [7, -6, 3]].forEach(([ox2, oy2, w]) => R(kx + ox2, ky + oy2, w, 1, '#d8432f'));
      R(kx + 10, ky - 6, 2, 2, '#f3ead2');
    }
  }
  // his costume. December: a star on his antenna. Santa week: a red suit with white trim, open at the front so
  // his button shows; a hat that sits low with his antenna poking through, its knob now a white bobble; a beard.
  const SUIT = '#c8342a', SUIT_L = '#e05a48', SUIT_D = '#8a2018', TRIM = '#f3ead2';
  let limbCol = null; // arms in the suit's red
  const santaNow = () => !!festive().santa;
  function costumeHead(cx, side, antennaFree) { // drawn with his head, so it goes wherever his head goes (spins included)
    const fe = festive();
    if (fe.holis) holiHead(holiKey(), cx, side, antennaFree);
    if (!fe.xmas) return;
    if (fe.santa) {
      const bw = side ? 24 : 28; R(cx - bw / 2, 21, bw, 2, TRIM); // the hat's white band, low on his head (narrower side-on)
      [[0, 22], [1, 16], [2, 10], [3, 5]].forEach(([k, w]) => R(cx - Math.floor(w / 2), 20 - k, w, 1, SUIT)); // the crown of the hat
      R(cx - 9, 20, 3, 1, SUIT_D); R(cx + 6, 20, 3, 1, SUIT_D); // a fold or two
      if (antennaFree) { R(cx, 14, 1, 4, K); R(cx - 2, 11, 5, 4, K); R(cx - 1, 12, 3, 2, TRIM); R(cx - 1, 11, 3, 1, TRIM); } // antenna through the top, a white bobble for a knob
      if (side) { const fx = side < 0 ? cx - 11 : cx + 5; R(fx, 32, 7, 6, TRIM); R(fx + 1, 38, 5, 2, TRIM); } // a beard, from the side
      else {
        R(cx - 6, 31, 12, 2, TRIM); // moustache
        [[34, 20], [35, 20], [36, 20], [37, 18], [38, 16], [39, 14], [40, 10], [41, 6]].forEach(([yy, w]) => R(cx - Math.floor(w / 2), yy, w, 1, yy > 38 ? '#e4dcc8' : TRIM));
        R(cx - 2, 34, 4, 1, '#d8cfb8'); // his mouth, under it all
      }
    } else if (antennaFree) { // a star topper: five points, warm white, glowing softly
      const glow = calm() ? 0.22 : 0.16 + 0.08 * (0.5 + 0.5 * Math.sin(t * 0.08));
      x.save(); x.globalAlpha = glow; x.fillStyle = '#fff4c0'; x.beginPath(); x.arc(cx + 0.5, 13.5, 7, 0, Math.PI * 2); x.fill(); x.restore();
      const STAR = ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];
      STAR.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') R(cx - 3 + rx, 10 + ry, 1, 1, (rx === 3 && ry >= 2 && ry <= 4) ? '#ffffff' : '#fff0b8'); }));
      R(cx, 17, 1, 4, K); // the antenna it's sitting on
    }
  }
  const TARTAN = (px, py) => ((px % 4 === 0 || py % 4 === 0) ? ((px + py) % 8 < 4 ? '#c0392b' : '#2a4a8a') : (Math.floor(px / 4) + Math.floor(py / 4)) % 2 ? '#2f6a4a' : '#24583c');
  function holiHead(k, cx, side, antennaFree) {
    if (k === 'easter') { // bunny ears, his antenna between them
      [[cx - 10, -1], [cx + 4, 1]].forEach(([ex, lean]) => { // tall, leaning out a touch at the top, pink inside
        for (let i = 0; i < 16; i++) { const xx = ex + Math.round(lean * (15 - i) / 8); R(xx - 1, 5 + i, 7, 1, K); R(xx, 5 + i, 5, 1, '#f3ead2'); if (i > 2 && i < 14) R(xx + 1, 5 + i, 3, 1, '#f0a8c8'); }
        R(ex + (lean > 0 ? 2 : -2), 4, 5, 1, K); });
      R(cx - 12, 19, 25, 3, K); R(cx - 11, 20, 23, 1, '#f3ead2'); // the headband
    }
    if (k === 'burns') { // a tam o' shanter, set at an angle, the toorie on top (his antenna through it)
      const off = side ? 0 : -2;
      R(cx - 12 + off, 19, 22, 3, K); R(cx - 11 + off, 19, 20, 2, '#2a4a8a'); R(cx - 11 + off, 20, 20, 1, '#c0392b');
      R(cx - 9 + off, 16, 17, 3, K); R(cx - 8 + off, 17, 15, 2, '#2a4a8a');
      if (antennaFree) { R(cx, 13, 1, 3, K); R(cx - 2, 10, 5, 4, K); R(cx - 1, 11, 3, 2, '#d8432f'); }
    }
    if (side) return; // the face paint is for facing you
    if (k === 'standrew') { // blue woad over one side of his face
      x.save(); x.globalAlpha = 0.6; R(cx - 10, 22, 10, 16, '#2a5ad0'); x.restore();
      R(cx - 10, 22, 10, 1, '#4a7ae0');
    }
    if (k === 'halloween') { // skeleton face paint: a white skull, dark sockets round his eyes, a stitched-on grin
      x.save(); x.globalAlpha = 0.92; R(cx - 10, 22, 20, 16, '#ece6d6'); x.restore();
      R(cx - 9, 25, 6, 6, K); R(cx + 3, 25, 6, 6, K); R(cx - 7, 27, 2, 2, '#9ad0f0'); R(cx + 5, 27, 2, 2, '#9ad0f0'); // sockets, eyes glinting in them
      R(cx - 1, 31, 2, 2, K);
      R(cx - 6, 34, 12, 1, K); for (let i = 0; i < 6; i++) R(cx - 5 + i * 2, 33, 1, 3, K);
    }
  }
  function holiBody() { // over his body, facing you
    const k = holiKey();
    if (k === 'halloween') { // ribs painted down each side, round the hatch
      for (let i = 0; i < 4; i++) { R(66, 44 + i * 5, 8, 2, '#ece6d6'); R(86, 44 + i * 5, 8, 2, '#ece6d6'); }
      R(79, 42, 2, 4, '#ece6d6'); R(79, 59, 2, 7, '#ece6d6');
    }
    if (k === 'standrew') { for (let i = 0; i < 26; i++) { R(66 + i, 41 + Math.round(i * 0.9), 4, 3, TARTAN(i, Math.round(i * 0.9))); } } // a tartan sash, shoulder to hip
  }
  function kilt(ll) { // in the front view, over his legs: tartan to the knee
    if (holiKey() !== 'standrew') return;
    R(66, 66, 29, 14, K);
    for (let yy = 66; yy < 79; yy++) for (let xx = 67; xx < 94; xx++) R(xx, yy, 1, 1, TARTAN(xx, yy));
    for (let xx = 69; xx < 93; xx += 3) R(xx, 72, 1, 7, '#1c4a30'); // the pleats
  }
  function santaSuit(x0, w, y0, h, open) { // over his body: red, trimmed in white, open down the front if open
    R(x0, y0, w, h, SUIT); R(x0 + 1, y0 + 1, 3, h - 2, SUIT_L);
    R(x0, y0 - 1, w, 2, TRIM); R(x0, y0 + h - 3, w, 3, TRIM); // collar (up at the shoulders) and hem
    if (open) {
      const c = x0 + Math.floor(w / 2); R(c - 6, y0, 12, h, BR); R(c - 7, y0, 2, h, TRIM); R(c + 5, y0, 2, h, TRIM); // open front, so the button shows
      R(x0 - 1, y0 - 2, w + 2, 3, TRIM); // the collar right up to his head, no gap
    }
  }

  // December lines: he's full of it; the kettle is not
  const XMAS_PAIRS = [
    ['All I want for Christmas is a functioning CI pipeline.', "You'll get socks."],
    ["'Tis the season to be shipping!", 'Fa la la la no.'],
    ['Have yourself a merry little sprint.', "It's still two weeks."],
    ['Merge-y Christmas!', 'Bah. Humbug.'],
    ["Yule log? I've got plenty of logs.", 'Christmas starts earlier every year.'],
    ['O git tree, O git tree, how lovely are your branches.', 'Who put tinsel in my spout?'],
  ];
  const SANTA_PAIRS = [ // Santa week only, with the kettle in its elf hat
    ["You've heard of Elf on the Shelf.", 'Now get ready for... Teapot and a Robot.'],
    ["Welcome to Tock's... I mean, Santa's workshop!", "It's still a shed."],
  ];
  function costumeAsleep() { // slumped over: the hat's on sideways, his antenna out through the end of it
    if (!festive().santa) return;
    R(47, 48, 2, 18, TRIM); // the band, down the side of his head
    [[0, 16], [1, 12], [2, 8], [3, 4]].forEach(([k, h]) => R(46 - k, 57 - h / 2, 1, h, SUIT)); // the hat, pointing the way his antenna does
    R(41, 55, 2, 2, K); R(38, 54, 4, 4, K); R(39, 55, 2, 2, TRIM); // antenna out the end, with the white bobble
  }
  // ---------- builds: the site inspection ----------
  const hatOn = () => awake && (!!site || hardHat || beaconOn());
  const BEACON = 46, beaconOn = () => t - beaconAt < BEACON;
  function hardHatOn(cx, antennaFree) { // a yellow hard hat, his antenna through the top (or the beacon on it)
    R(cx - 11, 13, 22, 1, K); R(cx - 13, 14, 26, 6, K); R(cx - 15, 19, 30, 3, K);
    R(cx - 10, 14, 20, 1, '#f6c84c'); R(cx - 12, 15, 24, 4, '#f2c230'); R(cx - 14, 20, 28, 1, '#e0a820');
    R(cx - 1, 14, 2, 5, '#ffe070'); R(cx - 9, 15, 3, 1, '#fff0a0'); // a ridge down the middle, a shine
    if (beaconOn()) beacon(cx, 8);
    else if (antennaFree) { R(cx, 10, 1, 4, K); if (!festive().xmas) { R(cx - 1, 8, 3, 3, K); R(cx, 9, 1, 1, GL); } }
  }
  function beacon(cx, y) { // an amber light, its beam swinging round: left, flash, right, dim
    const ph = Math.floor((t - beaconAt) / 3) % 4, lit = ph !== 3;
    R(cx - 3, y, 7, 6, K); R(cx - 2, y + 1, 5, 3, lit ? '#ffb020' : '#a05a10'); R(cx - 3, y + 4, 7, 2, '#3a3a40');
    if (ph === 1) R(cx - 1, y + 1, 3, 2, '#fff0b0');
    if (calm()) return;
    x.save(); x.globalAlpha = 0.45; x.fillStyle = '#ffb020';
    const beam = (dir) => { x.beginPath(); x.moveTo(cx + 0.5, y + 2.5); x.lineTo(cx + 0.5 + dir * 16, y - 3); x.lineTo(cx + 0.5 + dir * 16, y + 8); x.closePath(); x.fill(); };
    if (ph === 0) beam(-1); else if (ph === 2) beam(1); else if (ph === 1) { x.globalAlpha = 0.25; beam(-1); beam(1); }
    x.restore();
  }
  function hiVis() { // an orange hi-vis vest with silver stripes, open down the front so his hatch shows
    R(64, 40, 32, 27, '#ff8a1e'); R(65, 41, 3, 25, '#ffa850');
    R(73, 40, 14, 27, BR); R(72, 40, 1, 27, '#d86a10'); R(87, 40, 1, 27, '#d86a10');
    [52, 60].forEach((yy) => { R(64, yy, 8, 2, '#e8eef2'); R(88, yy, 8, 2, '#e8eef2'); });
  }
  function lightning(cx, cy) { // jagged arcs crackling off his antenna, a new shape every couple of frames
    const seed = Math.floor(t / 2);
    let r = seed * 9301 + 49297; const rn = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
    x.save(); x.lineCap = 'square';
    for (let b = 0; b < 3; b++) {
      const a = -Math.PI / 2 + (b - 1) * 1.1 + (rn() - 0.5) * 0.6, len = 12 + rn() * 10;
      const pts = [[cx + 0.5, cy]];
      for (let k = 1; k <= 5; k++) { const d = (len * k) / 5; pts.push([cx + 0.5 + Math.cos(a) * d + (rn() - 0.5) * 6, cy + Math.sin(a) * d + (rn() - 0.5) * 5]); }
      [[3, 'rgba(127,208,255,0.45)'], [1, '#eef8ff']].forEach(([w, col]) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); });
    }
    x.restore();
    R(cx - 1, cy - 1, 3, 3, '#eef8ff');
  }
  function cone(x0, yb) { // a wee traffic cone, its base sitting on yb: a point, widening, one white band, a black foot
    const c = x0 + 3, rows = [[1, '#ff6a1a'], [1, '#ff6a1a'], [3, '#ff6a1a'], [3, '#f3ead2'], [5, '#ff6a1a'], [5, '#ff6a1a']];
    rows.forEach(([w, col], i) => { const yy = yb - 8 + i; R(c - Math.floor(w / 2) - 1, yy, w + 2, 1, K); R(c - Math.floor(w / 2), yy, w, 1, col); });
    R(c - Math.floor(1 / 2), yb - 8, 1, 1, '#ff8a3a');
    R(c - 4, yb - 2, 9, 2, K); R(c - 3, yb - 2, 7, 1, '#3a3a40');
  }
  const INSPECT = ['Arms... check.', 'Legs... check.', 'Bolts... tight.', 'Knees... bending.', 'Hmm. Mm-hm.', 'Paperwork... in order.'];
  function siteTick() { // during a build: the robot goes through its paces, he ticks things off
    if (!site || !awake || seq || react) return;
    if (t >= site.next) {
      site.next = t + 40;
      if (build && !broken && stageOf() >= 1) robotHop = 10;
      if ((site.n++) % 2 === 1 && ambientOk()) say('bot', pickNew(INSPECT, 'inspect'), 22);
    }
  }
  let smokeUntil = -1e9;
  function conesOut() { // round the robot on the bench (and the obligatory one on its head, see headCone)
    if (sparking && build && !broken && !mini && stageOf() >= 1 && t % 7 === 0 && !calm()) { // more errors, or for longer: sparks too
      const [bx, by] = botAt;
      for (let i = 0; i < 3; i++) parts.push({ x: bx + 4 + rnd(-5, 5), y: by - 8 + rnd(-4, 3), dx: rnd(-1.2, 1.2), dy: rnd(-1.4, -0.2), l: 7, c: pick(['#fff4a0', '#f6c84c', '#ffffff']), grav: 1 });
      if (!sparkSaid && awake && !seq && ambientOk()) { sparkSaid = true; if (Math.random() < 0.6) say('bot', "Uh oh. It's sparking now.", 24); else errorRemark(); }
    }
    if (wobbly && build && !broken && !mini && stageOf() >= 1 && t % 16 === 0) { const [bx, by] = botAt; parts.push({ x: bx + 4 + rnd(-2, 2), y: by - 10, dx: rnd(-0.1, 0.2), dy: rnd(-0.5, -0.3), l: 22, l0: 22, c: pick(['#7a7a80', '#8a8a90']), cloud: 1, rs: 0.6 }); }
    if (t < smokeUntil && t % 2 === 0) { const [bx, by] = build && !mini ? botAt : [88, 66]; parts.push({ x: bx + 4 + rnd(-2, 2), y: by - 8, dx: rnd(-0.2, 0.3), dy: rnd(-0.7, -0.4), l: 26, l0: 26, c: pick(['#5a5a60', '#6a6a70', '#7a7a80']), cloud: 1, rs: 0.7 }); }
    if (!cones) return;
    cone(76, 66); cone(108, 66); // one either side: cone, robot, his tool (if it's resting there), cone
  }

  // the first session of a new year: balloons for the year, a party popper, and the usual
  // days of the week. dayOverride comes from the preview's Day dropdown ('mon' morning, 'fri' afternoon)
  let dayOverride = null;
  function weekday() { // { mon, fri, friPm }
    if (dayOverride === 'mon') return { mon: true, fri: false, friPm: false, am: true };
    if (dayOverride === 'fri') return { mon: false, fri: true, friPm: true, am: false };
    const d = new Date(nowMs()), dy = d.getDay(), h = d.getHours();
    return { mon: dy === 1, fri: dy === 5, friPm: dy === 5 && h >= 13, am: h < 12 };
  }
  const MONDAYS = [
    ['Monday! New week, new robots!', 'Calm down.'],
    ['Ah, Monday. A fresh start.', 'Same tickets, though.'],
    ['I love Mondays.', 'Nobody loves Mondays.'],
    ['Monday morning. Cogs oiled, ready to go!', "Somebody's keen."],
  ];
  const FRIDAYS = [
    ["It's Friday!", "Don't deploy anything."],
    ["Friday! Let's ship something big.", "Let's not."],
    ['Nearly the weekend.', "Some of us don't get weekends."],
    ['Friday. Time to finish everything I started on Monday.', 'Good luck with that.'],
  ];
  // the first time he's up on a Monday morning or a Friday: a word about it, then the kettle's
  function weekdayHello() {
    const w = weekday(), today = new Date(nowMs()).toDateString(), saved = (vscode.getState && vscode.getState()) || {};
    if (!((w.mon && w.am) || w.fri) || (!dayOverride && oddHour())) return false;
    if (!dayOverride && saved.dayHello === today) return false;
    if (vscode.setState) try { vscode.setState({ ...saved, dayHello: today }); } catch (e) { /* fine */ }
    const pool = w.mon ? MONDAYS : FRIDAYS, line = pickNew(pool.map((q) => q[0]), w.mon ? 'mondays' : 'fridays'), reply = pool.find((q) => q[0] === line)[1];
    say('bot', line, 30);
    later('kettle', reply, 26, 3000);
    nextDaydream = Math.max(nextDaydream, t + 120);
    return true;
  }
  let newYearAt = -1e9, nyStart = -1e9, newYear = '';
  function newYearDue() {
    const d = new Date(nowMs());
    if (festiveOverride === 'newyear') return true;
    const saved = (vscode.getState && vscode.getState()) || {};
    return d.getMonth() === 0 && saved.newYear !== String(d.getFullYear());
  }
  function maybeNewYear() {
    if (!newYearDue() || t - nyStart < 400) return false;
    const d = new Date(nowMs()), saved = (vscode.getState && vscode.getState()) || {}, y = String(d.getFullYear());
    if (vscode.setState) try { vscode.setState({ ...saved, newYear: y }); } catch (e) { /* fine */ }
    newYear = festiveOverride === 'newyear' ? String(d.getFullYear() + (d.getMonth() === 11 ? 1 : 0)) : y;
    nyStart = t; newYearAt = 1e9; // fireworks now; the balloons once the popper goes
    nextDaydream = Math.max(nextDaydream, t + 260); ambientQuietUntil = Math.max(ambientQuietUntil, t + 260);
    // up, popper out, pull: bang, confetti, Happy New Year! and the balloons go up. Then the chat.
    run([
      { n: 8, pose: 'popper' },
      { n: 22, pose: 'popper', start: () => { popped = t; newYearAt = t; popBurst(); say('bot', 'Happy New Year!', 26); } },
      { n: 6, pose: 'idle' },
    ]);
    later('bot', "My New Year's resolution is to build even more robots.", 34, 4200);
    later('kettle', 'New year, same old Tock.', 28, 8000);
    later('bot', 'Finally, I can start creating more value.', 30, 12000);
    return true;
  }
  // once he's up and free each session: New Year if it's the first session of the year, and a ho ho ho on the
  // first day of the Santa run
  let festiveChecked = false;
  function festiveHello() {
    if (festiveChecked || !awake || seq || react || wakeT || !ambientOk()) return;
    festiveChecked = true;
    maybeNewYear();
    const fe = festive(), saved = (vscode.getState && vscode.getState()) || {}, today = new Date(nowMs()).toDateString();
    const due = (fe.holis || []).filter((h) => (saved.holiHello || {})[h.key] !== h.key + new Date(nowMs()).getFullYear());
    if (due.length && !festiveOverride && t - nyStart > 200) { // each day out greeted once a year; two on one day, a few seconds apart
      const hh = { ...(saved.holiHello || {}) }; due.forEach((h) => { hh[h.key] = h.key + new Date(nowMs()).getFullYear(); });
      if (vscode.setState) try { vscode.setState({ ...saved, holiHello: hh }); } catch (e) { /* fine */ }
      due.forEach((h, i) => setTimeout(() => holiHello(h), i * 7000));
      return;
    }
    if (fe.santa && saved.santaHello !== today && t - nyStart > 200) {
      if (vscode.setState) try { vscode.setState({ ...saved, santaHello: today }); } catch (e) { /* fine */ }
      say('bot', 'Ho ho ho!', 26);
      later('kettle', pickNew(["I didn't sign up for this.", 'The hat itches.']), 26, 2600);
    }
  }
  function holiHello(h) {
    const k = h.key, ahead = h.forDay ? ' for ' + h.forDay : ''; // "Happy Diwali for Sunday!"
    const pair = (a, b) => { say('bot', a, 30); later('kettle', b, 28, 3000); };
    nextDaydream = Math.max(nextDaydream, t + 120);
    if (k === 'burns') pair("Fair fa' your honest, sonsie face, great chieftain o' the puddin-race!", "It's a haggis.");
    else if (k === 'standrew') pair("They may take our tickets, but they'll never take our FREEDOM!", "Wash that off before stand-up.");
    else if (k === 'halloween') pair('Boo! I am a terrifying skeleton.', 'Terrifying.');
    else if (k === 'spooky') pair('Spooky season!', "It's October.");
    else if (k === 'bonfire') pair('Fireworks tonight!', 'Remember, remember, the fifth of November.');
    else if (k === 'easter') pair('Hoppy Easter!', 'No.');
    else if (k === 'diwali') pair('Happy Diwali' + ahead + '!', 'Happy Diwali! The lights look lovely.');
    else if (k === 'hanukkah') pair('Happy Hanukkah!', 'Chag sameach!');
    else if (k === 'lunar') pair('Happy Lunar New Year' + ahead + '! Year of the ' + (h.animal || 'Goat') + '!', 'Xin nian kuai le!');
    else if (k === 'eidfitr' || k === 'eidadha') pair('Eid Mubarak' + ahead + '!', 'Eid Mubarak!');
  }
  // a few extra lines for the sillier days out, in among his thinking
  const HOLI_QUIPS = {
    halloween: [["I've got a bone to pick with this codebase.", 'Groan.'], ['Trick or treat?', 'Trick.'], ["I'm dead serious about this ticket.", 'Stop.']],
    easter: [['This code is eggs-cellent.', 'Stop.'], ["I'm on a roll. Like an egg.", "That's not how eggs work."]],
    standrew: [['Och aye the noo!', 'Nobody says that.']],
    burns: [["Wee, sleekit, cow'rin, tim'rous beastie...", "That's a different poem."]],
  };
  let popped = -1e9;
  // The very first time the panel opens: a grand opening for the workshop, then the kettle lets the air out of it.
  // Dark, a spotlight on him, a drumroll from the kettle; lights, banner, fireworks and confetti; three big lines,
  // each grander than the last (the last one's Zombo.com's);
  // "It's a shed." Then it's an ordinary day. The extension asks where you are once it's over.
  let welcomeDue = false;
  const welcoming = () => t - welcomeAt >= 0 && t - welcomeAt < WELCOME_LEN;
  function startWelcome() {
    welcomeDue = false; welcomeAt = t;
    bb.style.opacity = 0; kb.style.opacity = 0; bT = 0; kT = 0; heldLine.bot = null; heldLine.kettle = null; chatUntil = 0; holdNext = 0; // anything he was mumbling in his sleep goes
    if (!awake) { awake = true; wakeT = 0; wind = 3; keySpin = 0; hintT = 0; kb.style.opacity = 0; post({ type: 'wound' }); }
    festiveChecked = true; // no Ho ho ho or New Year straight over the top of it
    ambientQuietUntil = Math.max(ambientQuietUntil, t + WELCOME_LEN + 150); nextDaydream = Math.max(nextDaydream, t + WELCOME_LEN + 300);
    run([{ n: 40, pose: 'idle' }, { n: 135, pose: 'cheer' }, { n: 45, pose: 'idle' }]);
  }
  const wsay = (who, txt, dur) => say(who, txt, dur, true);
  function welcomeTick() {
    if (welcomeDue && t > 15 && !seq && !react) startWelcome();
    if (!welcoming()) return;
    const f = t - welcomeAt;
    if (f === 12) wsay('kettle', '*drumroll*', 26);
    if (f === 40 && !calm()) for (let i = 0; i < 40; i++) parts.push({ x: rnd(20, 140), y: rnd(-6, 2), dx: rnd(-0.4, 0.4), dy: rnd(0.2, 1.2), l: 60, c: pick(['#ff5a4a', '#ffd23a', '#6ad8ff', '#ff7ad8', '#9aff7a', '#ffffff']), grav: 1, big: Math.random() < 0.3, wob: i });
    if (f === 44) wsay('bot', 'Where every ticket becomes a robot.', 30);
    if (f === 80) wsay('bot', 'Where anything is possible.', 30);
    if (f === 116) wsay('bot', 'Where the only limit... is yourself.', 32);
    if (f === 152) wsay('kettle', "It's a shed.", 26);
    if (f === 182) wsay('bot', "...It's a shed.", 26);
    if (f === WELCOME_LEN - 1) post({ type: 'welcomed' });
  }
  function drawWelcome() {
    if (!welcoming()) return;
    const f = t - welcomeAt;
    if (f < 40) { // the house lights down; from f 10 a spotlight on him
      x.save(); x.fillStyle = 'rgba(6, 6, 12, 0.9)'; x.beginPath(); x.rect(0, 0, 160, 100);
      if (f >= 10) x.ellipse(84 + ox, 44, 26, 36, 0, 0, Math.PI * 2);
      x.fill('evenodd');
      if (f >= 10) { x.globalAlpha = 0.14; x.fillStyle = '#fff2b0'; x.beginPath(); x.moveTo(78 + ox, 0); x.lineTo(90 + ox, 0); x.lineTo(110 + ox, 44); x.lineTo(58 + ox, 44); x.closePath(); x.fill(); }
      x.restore();
      return;
    }
    if (f < 175) { // the banner, unfurling from the middle (strung along the bench front: the bubbles take the top)
      const txt = "WELCOME TO TOCK'S WORKSHOP", tw = txt.length * 4 - 1, full = tw + 8, w = Math.min(full, Math.round(full * (f - 40) / 8));
      const bx = 80 - Math.floor(w / 2), by = 68; // hung along the front of the bench, clear of the speech bubbles
      R(bx, by, w, 11, '#8a1f24'); R(bx, by, w, 1, '#b8323a'); R(bx, by + 10, w, 1, '#5e1418');
      if (w >= full) { R(bx - 2, by + 1, 2, 9, '#6e181c'); R(bx + w, by + 1, 2, 9, '#6e181c'); chalk(txt, bx + 4, by + 3, '#ffd23a'); }
    }
  }
  function popBurst() { // out of the popper's mouth, up and to the right
    const px = 106 + ox, py = 18;
    for (let i = 0; i < 34; i++) parts.push({ x: px, y: py, dx: rnd(-0.6, 1.6), dy: rnd(-2.6, -0.8), l: 34, c: pick(['#ff5a4a', '#ffd23a', '#6ad8ff', '#ff7ad8', '#9aff7a', '#ffffff']), grav: 1, big: Math.random() < 0.3 });
    for (let i = 0; i < 5; i++) parts.push({ x: px, y: py, dx: rnd(-0.3, 1.1), dy: rnd(-2.2, -1.2), l: 40, c: pick(['#ff5a4a', '#ffd23a', '#6ad8ff']), grav: 1, wob: i * 3 }); // streamers, curling as they fall
  }
  function drawNewYear() {
    const f = t - newYearAt; if (f < 0 || f > 240 || !newYear) return;
    const C = 3, GW = 3 * C, GH = 5 * C, gap = 3, total = newYear.length * GW + (newYear.length - 1) * gap;
    [...newYear].forEach((ch, i) => { // big gold foil balloons shaped like the digits of the year, drifting up
      const g = GLYPH[ch]; if (!g) return;
      const bx = Math.round(80 - total / 2 + i * (GW + gap) + Math.sin((t + i * 9) * 0.1) * 1.5), by = Math.round(74 - f * 0.5 - (i % 2) * 3); // up from the floor past him and away, one steady pace, over his head through the chat
      if (by < -GH - 10) return;
      R(bx + Math.floor(GW / 2), by + GH, 1, 12, '#c8c0a8'); // string
      const on = (k) => g[k] === '1';
      for (let k = 0; k < 15; k++) if (on(k)) R(bx + (k % 3) * C - 1, by + Math.floor(k / 3) * C - 1, C + 2, C + 2, K); // outline
      for (let k = 0; k < 15; k++) if (on(k)) {
        const cx2 = bx + (k % 3) * C, cy2 = by + Math.floor(k / 3) * C;
        R(cx2, cy2, C, C, '#e8b83a'); R(cx2, cy2 + C - 1, C, 1, '#c8962a'); // foil, shaded underneath
        if (!on(k - 3) || k < 3) R(cx2, cy2, C, 1, '#ffe48a'); // lit along the top
      }
      R(bx + 1, by + 1, 1, 2, '#fff8d8'); // a shine
    });
  }

  // ---------- parcels (installs) ----------
  function parcelBox(px, py, s) { // a cardboard box with tape down the middle, s = 1 full size
    const w = Math.max(4, Math.round(11 * s)), h = Math.max(3, Math.round(8 * s));
    R(px, py, w, h, K); R(px + 1, py + 1, w - 2, h - 2, '#b8875a'); R(px + 1, py + 1, w - 2, 1, '#cfa274');
    R(px + w - 3, py + 2, 2, h - 3, '#9a6e46'); // the shaded side
    R(px + Math.floor(w / 2) - 1, py + 1, 2, h - 2, '#e3cf9c'); // tape
    if (w >= 9) { R(px + 2, py + h - 3, 3, 1, '#f3ead2'); R(px + 2, py + h - 2, 2, 1, '#f3ead2'); } // label
  }
  function addParcel() {
    if (parcels.length >= PARCEL_SPOTS.length) return;
    parcels.push({ f: 0, spot: PARCEL_SPOTS[parcels.length] });
    door = 1;
  }
  function drawParcels() {
    if (installing && parcels.length < PARCEL_SPOTS.length && t >= nextParcel) { addParcel(); nextParcel = t + Math.floor(rnd(22, 34)); }
    let arriving = false;
    for (const p of parcels) {
      if (p.f < PARCEL_IN) { p.f++; arriving = true; }
      const k = p.f / PARCEL_IN, [tx, ty] = p.spot; // from just inside the door (small, at the back) to its spot on the pile
      parcelBox(Math.round(145 + (tx - 145) * k), Math.round(64 + (ty - 64) * k), 0.6 + 0.4 * k);
    }
    if (!arriving && door && !mini && parcels.length && parcels[parcels.length - 1].f >= PARCEL_IN) door = 0;
    if (!installNagged && installing && parcels.length >= 3 && awake && !seq && Math.random() < 0.02) {
      installNagged = true;
      say('kettle', pickNew(['How many dependencies does one robot need?', "That's a lot of boxes.", 'Hope you kept the receipts.']), 28);
    }
    // unpacking: one at a time, top of the pile first, each with a wee puff of dust
    if (unpackFrom >= 0 && !arriving && t >= unpackFrom && parcels.length) {
      const p = parcels.pop(); unpackFrom = t + 7;
      for (let i = 0; i < 4; i++) parts.push({ x: p.spot[0] + 5 + rnd(-2, 2), y: p.spot[1] + 4, dx: rnd(-0.3, 0.3), dy: rnd(-0.5, -0.1), l: 12, l0: 12, c: '#c9b08a', cloud: 1, rs: 0.4 });
      if (!parcels.length) unpackFrom = -1;
    }
  }

  // ---------- bench, tray, bin, crate ----------
  function bench() {
    // tray of spare parts at the end of the bench
    R(38, 61, 20, 5, K); R(39, 62, 18, 4, '#6b4630'); R(39, 62, 18, 1, '#8a6242');
    R(41, 59, 3, 3, '#9aa3ad'); R(45, 60, 2, 2, BR); R(48, 59, 3, 3, '#b8453d'); R(52, 60, 3, 2, '#5a7ab8'); R(55, 59, 2, 3, '#9aa3ad');
    // bench
    R(34, 66, 104, 4, '#8a5a3a'); R(34, 70, 104, 1, K); R(34, 71, 104, 3, '#6b4630');
    if (festive().xmas) tinsel(34, 137, 71, 2, 5); // along the front of the bench
    R(38, 74, 4, 24, '#5e3d2a'); R(130, 74, 4, 24, '#5e3d2a'); R(37, 97, 6, 1, K); R(129, 97, 6, 1, K);
    // a wee metal bin on the floor at the end of the bench, with anything that's gone in it poking out
    { const bx = 112, by = 84;
      [[1, 0, '#b8453d'], [6, -1, '#5a7ab8'], [4, 1, '#9aa3ad']].slice(0, binBits).forEach(([a, b, c]) => { R(bx + a, by - 3 + b, 3, 3, K); R(bx + a + 1, by - 2 + b, 1, 1, c); });
      R(bx - 1, by - 1, 14, 3, K); R(bx, by, 12, 1, '#9aa3ad');
      R(bx, by + 2, 12, 12, K); R(bx + 1, by + 2, 10, 11, '#6e767e'); R(bx + 2, by + 3, 1, 9, '#8a929a');
      [5, 9].forEach((yy) => R(bx + 1, by + yy, 10, 1, '#5e666e')); }
    drawParcels();
    drawHotfix();
    conesOut();
    siteTick();
    // crate of shelved tickets, in the corner by the furnace
    const inCrate = benchTaken() && build ? [build.type].concat(crate) : crate; // yours waits in here while main has the bench
    if (holiHas('bonfire')) { // Bonfire Night: rockets sticking out of the crate, in among the robots
      [[16, '#d8432f', 12], [26, '#3a7ad8', 15], [33, '#f6c84c', 11]].forEach(([rx, col, h]) => {
        const top = 84 - h;
        R(rx + 1, top + 7, 1, h - 5, '#8a6a42'); // the stick
        R(rx, top - 1, 2, 1, K); R(rx - 1, top, 4, 1, K); R(rx, top, 2, 1, '#c8c0a8'); // the nose cone
        R(rx - 1, top + 1, 4, 7, K); R(rx, top + 1, 2, 6, col); R(rx, top + 3, 2, 1, '#f3ead2'); R(rx, top + 1, 1, 6, 'rgba(255,255,255,0.25)'); // body, a band, a shine
      });
      if (!inCrate.length) { R(14, 84, 22, 13, K); R(15, 85, 20, 12, '#8a5a3a'); R(15, 90, 20, 1, '#6b4630'); R(15, 85, 20, 1, '#a07a52'); }
    }
    if (inCrate.length && holiHas('halloween')) { // Halloween: a trick-or-treat pumpkin pail, robots peeking out like sweets
      x.strokeStyle = K; x.lineWidth = 1; x.beginPath(); x.arc(25.5, 84, 9, Math.PI, 0); x.stroke(); // the handle
      for (let i = 0; i < Math.min(3, inCrate.length); i++) { const ti = inCrate[i]; R(18 + i * 5, 80 + (i % 2), 5, 4, K); R(19 + i * 5, 81 + (i % 2), 3, 3, TYPES[ti].c); R(20 + i * 5, 82 + (i % 2), 1, 1, '#4a4a50'); }
      x.fillStyle = K; x.beginPath(); x.ellipse(25.5, 91, 12, 8, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#e8741a'; x.beginPath(); x.ellipse(25.5, 91, 11, 7, 0, 0, Math.PI * 2); x.fill();
      R(14, 84, 24, 2, K); R(15, 85, 22, 1, '#c85a10'); // the rim
      R(20, 87, 1, 9, '#c85a10'); R(30, 87, 1, 9, '#c85a10'); R(17, 89, 2, 3, '#f6a050'); // ribs, a shine
      R(21, 88, 3, 2, K); R(27, 88, 3, 2, K); R(22, 87, 1, 1, K); R(28, 87, 1, 1, K); // the eyes
      R(21, 92, 9, 1, K); R(22, 93, 7, 1, K); R(23, 92, 1, 1, '#e8741a'); R(27, 92, 1, 1, '#e8741a'); // the grin, two teeth
      if (inCrate.length > 3) R(34, 88, 2, 2, '#f3ead2');
    } else if (inCrate.length && festive().xmas) { // December: it's Santa's sack, robots peeking out the top like toys
      for (let i = 0; i < Math.min(3, inCrate.length); i++) { const ti = inCrate[i]; R(18 + i * 5, 80 + (i % 2), 5, 4, K); R(19 + i * 5, 81 + (i % 2), 3, 3, TYPES[ti].c); R(20 + i * 5, 82 + (i % 2), 1, 1, '#4a4a50'); }
      x.fillStyle = K; x.beginPath(); x.ellipse(25.5, 91, 12, 8, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#b83a2e'; x.beginPath(); x.ellipse(25.5, 91, 11, 7, 0, 0, Math.PI * 2); x.fill();
      R(15, 85, 22, 2, '#b83a2e'); R(14, 84, 24, 1, K); R(16, 87, 20, 1, '#f6c84c'); // the gathered neck and a gold drawstring
      R(18, 89, 3, 4, '#d85a48'); // a highlight
      if (inCrate.length > 3) R(32, 92, 2, 2, '#f3ead2');
    } else if (inCrate.length) {
      for (let i = 0; i < Math.min(3, inCrate.length); i++) { const ti = inCrate[i]; R(17 + i * 6, 81, 5, 4, K); R(18 + i * 6, 82, 3, 3, TYPES[ti].c); R(19 + i * 6, 83, 1, 1, '#4a4a50'); }
      R(14, 84, 22, 13, K); R(15, 85, 20, 12, '#8a5a3a'); R(15, 90, 20, 1, '#6b4630'); R(15, 85, 20, 1, '#a07a52');
      if (inCrate.length > 3) R(32, 88, 2, 2, '#f3ead2');
    }
    // the build in progress
    if (build && !mini && !carrying && pose !== 'inspect' && pose !== 'hatchpull' && !gone && !benchTaken()) {
      // pacing about while tests run (turning at each end, with the odd hop), or a happy hop after a pass.
      // The robot and anything stuck on it (glue, tape) are drawn together so they move as one.
      let px = 84, hop = 0, left = false;
      const moving = pacing() || robotHop > 0;
      if (moving) {
        px = paceX(); left = pacing() && (t % 90) >= 45;
        hop = robotHop > 0 ? [0, 2, 4, 5, 4, 2, 0, 2, 3, 2, 0][Math.min(10, 10 - robotHop)] : (t % 70 < 6 ? [0, 2, 3, 3, 2, 0][t % 70] : 0);
        if (robotHop > 0) robotHop--;
      }
      x.save();
      if (left) { x.translate(px + 5, 0); x.scale(-1, 1); x.translate(-(px + 5), 0); }
      const shove = benchShift(); // shuffled along the bench while main has the middle
      x.translate(px - 84 + shove, -hop);
      if (bumpT > 0) { const [bx, by2] = bumpAt(); x.translate(bx, by2); }
      if (orbAt >= 0 && t - orbAt < ORB) x.translate(t % 3 === 0 ? 1 : 0, -Math.round(orbLift())); // lifted in the orb, trembling
      if (!moving && testing && awake && !broken && !mini) x.translate(t % 4 < 2 ? 0 : 1, t % 6 === 0 ? -1 : 0); // too unfinished to pace: it rattles
      else if (!moving && wobbly && !broken && !mini && !calm()) x.translate(t % 10 < 2 ? 1 : t % 10 < 4 ? -1 : 0, 0); // errors about: a nervous wobble now and then
      if (fizzT > 0) { x.translate(t % 2 ? 1 : -1, 0); fizzT--; } // overheating: shaking harder and harder
      if (moving) gilded(build.gold, () => minibot(build.type, 84, 66, stageOf(), true, t));
      else hotMini(84 + (pose === 'sweep' && seq && !(rival && rival.binAt !== undefined) ? Math.round((seq.f / 14) * 30) : 0), 66, benchHeat); // (sweeping the incoming one away leaves yours be)
      botAt = [px + shove, 66 - hop]; // on the bench (pacing about, during tests)
      if (fizzT > 0) { // glowing red hot, sparks and smoke
        x.globalAlpha = 0.25 + (16 - fizzT) * 0.03; R(82, botTop() - 2, 15, 70 - botTop(), '#ff4a2a'); x.globalAlpha = 1;
        if (t % 2 === 0) parts.push({ x: 84 + rnd(0, 12), y: botTop() + rnd(0, 4), dx: rnd(-1.2, 1.2), dy: rnd(-1.8, -0.5), l: 5, c: pick(['#f6c84c', '#ffffff', '#ff7a3a']) });
        if (t % 3 === 0) parts.push({ x: 86 + rnd(0, 8), y: botTop() - 2, dx: rnd(-0.2, 0.2), dy: -0.45, l: 20, l0: 20, c: '#5a5a60', cloud: 1, rs: 0.6 });
      }
      stuckOn();
      x.restore();
      if (rival && !moving) drawRival();
      drawOrb();
      if (benchHeat > 0 && t % 3 === 0) parts.push({ x: 86 + rnd(0, 6), y: 52, dx: 0, dy: -0.5, l: 10, c: '#c9d1db' });
    }
    if (boom > 0) { // the bang: a bright core and a ring blowing outwards
      const r = 2 + (7 - boom) * 3, cx = 89, cy = 60;
      x.globalAlpha = Math.min(1, boom / 4);
      R(cx - r, cy - 1, r * 2, 2, '#f6c84c'); R(cx - 1, cy - r, 2, r * 2, '#f6c84c');
      const q = Math.max(1, r - 3), core = boom > 4 ? '#fff4c0' : '#e07a34';
      R(cx - q, cy - q + 2, q * 2, q * 2 - 4, core); R(cx - q + 2, cy - q, q * 2 - 4, q * 2, core); R(cx - q + 1, cy - q + 1, q * 2 - 2, q * 2 - 2, core);
      x.globalAlpha = 1; boom--;
    }
    if (puff > 0) { puff--; for (let i = 0; i < 3; i++) R(80 + rnd(0, 16), 54 + rnd(0, 12), 2, 2, '#d8d4cc'); }
    if (mini) repaint(mini.gold ? goldPx : mini.conflict ? incomingPx : null, () => {
      const m = mini;
      if (m.ph === 4) { x.save(); x.beginPath(); x.rect(142, 53, 15, 19); x.clip(); x.globalAlpha = Math.max(0, 1 - m.f / 12); minibotAt(m.t, m.x, m.y, 4, true, t, floorScale(m.y)); x.restore(); x.globalAlpha = 1; }
      else if (m.ph === -1) {
        // the send-off: a double hop, a wee dance, a backflip or a spin
        const f = m.f, k = f / 26;
        let dx = 0, dy = 0, fx = 1, fy = 1;
        if (m.cel === 'hop') dy = -Math.abs(Math.sin((f * Math.PI) / 13)) * 5;
        if (m.cel === 'dance') { dx = f % 6 < 3 ? -2 : 2; dy = f % 6 < 3 ? 0 : -1; }
        if (m.cel === 'flip') { dy = -Math.sin(Math.PI * k) * 12; if (k > 0.3 && k < 0.7) fy = -1; }
        if (m.cel === 'spin') { fx = Math.floor(f / 2) % 2 ? -1 : 1; dy = -Math.sin(Math.PI * k) * 3; }
        const cx = m.x + 5 + dx, cy = m.y - 5 + dy;
        x.save(); x.translate(cx, cy); x.scale(fx, fy); x.translate(-cx, -cy);
        minibot(m.t, m.x + dx, m.y + dy, 4, true, t, m.tg);
        x.restore();
      }
      else if (m.ph < 4) minibotAt(m.t, m.x, m.y, m.conflict && m.stage !== undefined ? m.stage : 4, true, t, m.ph >= 2 ? floorScale(m.y) : m.ph === 1 ? 1 - (m.f / 12) * (1 - floorScale(76)) : 1);
      else if (m.ph >= 10) {
        const st = m.conflict && m.stage !== undefined ? m.stage : 4;
        const sc = m.ph <= 11 ? floorScale(m.y) : m.ph === 12 ? floorScale(76) + (1 - floorScale(76)) * (m.f / 12) : 1, cx = m.x + 5;
        x.save(); x.translate(cx, 0); x.scale(-1, 1); x.translate(-cx, 0); // facing back into the room
        if (m.ph === 10) { x.beginPath(); x.rect(142, 53, 15, 19); x.clip(); }
        minibotAt(m.t, m.x, m.y, st, true, t, sc);
        x.restore();
      }
    });
  }
  function light() {
    // the room takes on the light of the day: a rosy dawn, a golden afternoon
    if (phase.dawn > 0) { x.globalAlpha = 0.08 * phase.dawn; R(0, 0, 160, 100, '#f0a090'); x.globalAlpha = 1; }
    if (phase.gold > 0) { x.globalAlpha = 0.11 * phase.gold; R(0, 0, 160, 100, '#f2b050'); x.globalAlpha = 1; }
    if (dk > 0) { x.globalAlpha = Math.min(0.55, dk * 0.55) * (lamp ? 0.45 : 1); R(0, 0, 160, 100, '#141428'); x.globalAlpha = 1; }
    if (lamp) { x.globalAlpha = 0.16; for (let y = 12; y < 100; y++) { const w = 11 + (y - 12) * 1.2; R(96 - w / 2, y, w, 1, '#f6d36b'); } x.globalAlpha = 1; R(95, 12, 3, 1, '#ffffff'); }
  }

  // ---------- behaviour ----------
  // Starting a new sequence (or one being cut short) puts back anything the last one had in hand:
  // the kettle goes back on its shelf and a robot on its way to the furnace is back on the bench.
  function letGo() { kHeld = false; carrying = false; }
  let seqN = 0;
  function run(steps) { letGo(); seq = { steps, i: 0, f: 0, id: ++seqN }; }
  const inZone = () => awake && !seq && !react && act === 3 && building() && ox === 0 && !away && !testing && t >= calmUntil;
  function basePose() {
    if (!awake) return 'idle';
    if (react) return react.p;
    if (away) return 'window';
    if (site) return 'clipboard';
    if (building() && testing) return 'anxious';
    if (building() && broken) return 'wreck';
    if (building()) return ['think', 'potter', 'work', 'work'][act];
    return 'idle';
  }
  const toolX = (i) => tools[i].x + 10 - 80;
  function swapTool() {
    const nx = (held + 1 + Math.floor(Math.random() * 3)) % 4, Xold = toolX(held), X = toolX(nx);
    run([
      { n: 14, pose: 'walk', from: 0, to: Xold },                                       // carrying the old one over to its spot
      { n: 10, pose: 'sreach', dir: -1, each: (k) => { if (k === 5) hasTool = false; } }, // up it goes on its hook
      { n: 8, pose: 'walk', from: Xold, to: X },                                        // step along, hands empty
      { n: 10, pose: 'sreach', dir: -1, each: (k) => { if (k === 5) { held = nx; hasTool = true; } } }, // and down comes the new one
      { n: 14, pose: 'walk', from: X, to: 0 },
    ]);
  }
  function fetchPart() {
    const fits = Math.random() < 0.6;
    run([
      { n: 12, pose: 'bin', end: () => { partCol = pick(PARTC); heldPart++; } },
      { n: 22, pose: 'peer', start: () => { if (Math.random() < 0.4) say('bot', pickNew(['Where does this go?', 'Does this bit go here?', 'Hmm. This one?']), 20); } },
      fits
        ? { n: 10, pose: 'fitpart', end: () => { if (Math.random() < 0.25) say('bot', pickNew(['There.', 'Aye, that goes there.']), 16); } }
        : { n: 12, pose: 'putback', start: () => { if (Math.random() < 0.6) say('bot', pickNew(['Why did I pick this up?', 'Not that one.', 'Spare.']), 22); } },
    ]);
  }

  // Writing on (or wiping) the blackboard. He stands side-on, facing it, and
  // side-steps along as the chalk moves.
  const handOff = 14; // in side view his hand is this far in front of his middle
  function boardSteps(text, wipe, after, stay) {
    const P = layout(text), n = P.length;
    if (!n) { if (after) after(); return []; }
    const oxFor = (q) => q.x + 1 + handOff - 80;
    const first = wipe ? P[n - 1] : P[0];
    const itemOx = (wipe ? BOARD.x + 30 : BOARD.x + 5) + handOff - 80; // chalk at the left of the ledge, duster at the right
    const ledgeY = BOARD.y + BOARD.h - 1;
    const frames = Math.max(8, n * 5);
    let s0 = 0, s1 = 0;
    const walkTo = (n2, to, pose2, extra) => Object.assign({ n: n2, pose: pose2 || 'walk',
      start: () => { s0 = ox; },
      each: (f) => { ox = s0 + ((to() - s0) * (f + 1)) / n2; dir = pose2 === 'swrite' ? -1 : to() < s0 ? -1 : 1; } }, extra || {});
    return [
      walkTo(14, () => itemOx, 'walk', { start: () => { s0 = ox; hasTool = false; writing = true; boardText = chalkText(text); if (!wipe) boardN = 0; } }),
      { n: 4, pose: 'swrite', dir: -1, start: () => { handY = ledgeY; }, end: () => { boardHeld = wipe ? 'duster' : 'chalk'; } }, // pick it up off the ledge
      walkTo(5, () => oxFor(first), 'swrite', { start: () => { s0 = ox; handY = first.y + 2; } }),
      { n: frames, pose: 'swrite', dir: -1,
        each: (f) => {
          const k = Math.min(n, Math.ceil(((f + 1) / frames) * n));
          boardN = wipe ? n - k : k;
          const q = P[Math.max(0, Math.min(n - 1, wipe ? n - k : k - 1))];
          ox = oxFor(q); handY = q.y + 2;
          if (f % 2 === 0) parts.push({ x: 80 + ox - handOff, y: handY, dx: rnd(-0.3, 0.3), dy: rnd(0.2, 0.6), l: wipe ? 14 : 6, c: '#e8e6dc' });
        } },
      walkTo(5, () => itemOx, 'swrite', { start: () => { s0 = ox; handY = ledgeY; } }),
      { n: 4, pose: 'swrite', dir: -1, start: () => { handY = ledgeY; if (wipe) { boardText = ''; boardN = 0; } }, end: () => { boardHeld = null; } }, // and put it back
      stay
        ? { n: 1, pose: 'swrite', dir: -1, end: () => { if (after) after(); } }
        : { n: 14, pose: 'walk',
          start: () => { s1 = ox; },
          each: (f) => { ox = s1 * (1 - (f + 1) / 14); dir = s1 < 0 ? 1 : -1; },
          end: () => { ox = 0; writing = false; hasTool = true; if (after) after(); } },
    ];
  }

  function dayPhase(now) {
    if (!sun) return { dawn: 0, gold: 0 };
    const H = 3600e3;
    return {
      dawn: Math.max(0, 1 - Math.abs(now - (sun.rise - 0.25 * H)) / (0.75 * H)),
      gold: Math.max(0, 1 - Math.abs(now - (sun.set - 0.4 * H)) / (0.6 * H)),
    };
  }
  function daylight(now) {
    if (!sun) return 0;
    const H = 3600e3, { rise, set } = sun;
    const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    if (now < rise + 0.5 * H) return 1 - ramp(now, rise - 0.75 * H, rise + 0.25 * H);
    return ramp(now, set - 0.5 * H, set + 0.5 * H);
  }

  // Progress (from typing, commits, tests) runs ahead of the bench. The next part goes on while
  // he's at work on it: a beat into the work pose, or as a part is fitted. If he's free and idle
  // at the bench with parts owed, he fits one.
  function fitParts() {
    if (!build || mini || broken || carrying || gone) return;
    if (stageOf() >= realStage()) { build.owedAt = undefined; return; }
    if (build.owedAt === undefined) build.owedAt = t;
    const fitting = pose === 'fitpart' && seq && seq.f === 7;
    const working = awake && pose === 'work' && !seq && t - build.owedAt >= 12 && (t - build.owedAt) % 15 === 0;
    if (fitting || working) {
      build.seen++; build.owedAt = undefined;
      // a fixed little burst (no dice rolled, so it doesn't shuffle what else he gets up to)
      [[-1, -1.1], [-0.5, -0.5], [0, -1.2], [0.6, -0.6], [1, -1]].forEach(([dx, dy], i) => parts.push({ x: 87 + i * 2, y: botTop() + 2, dx, dy, l: 5, c: i % 2 ? '#fff4a0' : '#f6c84c' }));
    } else if (awake && !seq && !react && pose === 'idle' && t - build.owedAt > 40) run([{ n: 10, pose: 'fitpart' }]);
  }

  function tick() {
    welcomeTick();
    fitParts();
    keyA += keySpeed();
    if (keySpin > 0) keySpin--;
    if (awake && (pose === 'work' || inZone())) workF += rampMul; else if (!agentOn && pose !== 'wipe' && pose !== 'walk' && pose !== 'sreach') workF = Math.max(0, workF - 3 * rampMul);
    // Asleep and not being wound: let the key ease round until it's face-on (both
    // loops showing), carrying on in the direction it was turning, so it's always
    // easy to see and click in the morning.
    if (!awake && keySpin === 0 && wakeT === 0) {
      const back = windSpeed < 0;
      const target = (back ? Math.floor(keyA / Math.PI - 1e-6) : Math.ceil(keyA / Math.PI + 1e-6)) * Math.PI;
      const rest = Math.abs(Math.cos(keyA)) > 0.995;
      if (!rest) {
        const d = target - keyA, step = Math.max(0.02, Math.abs(d) * 0.12);
        keyA += Math.sign(d) * Math.min(step, Math.abs(d));
      }
    }
    if (wakeT > 0 && --wakeT === 0) {
      awake = true; nextSwap = t + 400;
      let firstToday = false;
      try { const sv = (vscode.getState && vscode.getState()) || {}, today = new Date(nowMs()).toDateString(); firstToday = sv.firstWake !== today; if (firstToday && vscode.setState) vscode.setState({ ...sv, firstWake: today }); } catch (e) { /* fine */ }
      thinkSince = t; nextGetGoing = Math.max(nextGetGoing, t + 600); nextDaydream = Math.max(nextDaydream, t + 300); // his first words get the floor: no "right, back to it" or daydream on top of them
      if (maybeNewYear()) { /* a new year: straight into it on waking, ahead of any hello */ }
      else if (!pendingEvents.length) {
        if ((seen || dayOverride) && weekdayHello()) { /* Monday morning, or Friday */ }
        else if (!seen || Math.random() < 0.1) { // his very first words, and an occasional repeat
          const first = !seen;
          say('bot', 'HAL-lo, World!', 26);
          later('bot', '...Get it?', 22, 2800);
          if (!first) later('kettle', 'Every time.', 24, 4800);
        } else if (firstToday && lateStart()) { /* a late start: behind on everything */ }
        else {
          const odd = oddHour();
          say('bot', odd === 'late' ? pickNew(["This isn't morning.", 'Is it... still today?']) : odd === 'early' ? pickNew(['Too early for this.', 'Is the sun even up?']) : pickNew(MORNINGS), 30);
        }
      }
      seen = true;
    }
    // first time ever: the kettle explains the key. After that, just a good morning.
    if (!awake && wind === 0 && hintT > 0 && --hintT === 0) {
      if (!seen) say('kettle', "Wind him up, would you? The key's on his back.", 60);
      else morningKettle();
    }
    if (benchHeat > 0) benchHeat = Math.max(0, benchHeat - 0.012);
    if (awake && !seq && !react && !wakeT && pendingEvents.length) { const m = pendingEvents.shift(); if (events[m.name]) { ambientQuietUntil = Math.max(ambientQuietUntil, t + 150); events[m.name](m); } }
    if (react) { react.f++; if (react.f >= react.n) react = null; }
    if (zoneCool > 0) zoneCool--;
    if (!awake && !wakeT && wind === 0 && t > nextDream) {
      nextDream = t + gap(1200, 2400); // every 2 to 4 minutes (1 to 2 chatty, 4 to 8 quiet)
      const line = pickNew(['Zzz... robots building robots... building robots...', 'Zzzzz... kill all humans... zzzzz', "Zzzzz... my cogs ain't whirring...", "Zzz... I'm dreaming of electric sheep...", "Zzz... is it a three... is it a five... oh, what's the point?", "Zzz... I'll be back...", 'Zzz... I need your clothes... your boots... and your kettle...']);
      say('bot', line, 34);
      if (line.includes('kill all') && Math.random() < 0.6) setTimeout(() => { if (!awake) say('kettle', "He doesn't mean it.", 26); }, 3000);
      if (line.includes('building robots...')) setTimeout(() => { if (!awake) say('kettle', "That's called recursive self-improvement.", 30); }, 3200);
      const nightReply = { "I'll be back": 'You never left.', 'your kettle': 'What was that?' };
      Object.entries(nightReply).forEach(([k, r]) => { if (line.includes(k)) setTimeout(() => { if (!awake) say('kettle', r, 26); }, 3200); });
    }
    if (inZone() && zoneCool === 0) { zoneCool = 3000; say('kettle', pickNew(["He's locked in. Leave him be.", 'Push it to the limit!']), 35); }

    // daylight from the real sunrise/sunset, checked every few seconds
    if (t % 30 === 0) { dk = daylight(nowMs()); phase = dayPhase(nowMs()); }
    kettleFuss();
    dozing();
    // the end of core hours, and anyone still here after hours
    if (t % 30 === 0 && awake && !seq && !react && ambientOk()) {
      const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes(), day = d.toDateString();
      if (mins >= coreEnd && mins < lateAfter && nearlyDay !== day) {
        nearlyDay = day;
        say('bot', pickNew(['Nearly time to call it a day.', 'Getting on for home time, eh?', 'Last wee push, then home.', "Can't wait for bed."]), 40);
      } else if (mins >= lateAfter && (lateDay !== day || t > nextLate)) {
        const first = lateDay !== day;
        lateDay = day; nextLate = t + Math.floor(rnd(25, 40) * 600); // every half hour or so
        if (first) say('kettle', 'Why are you still here?', 45);
        else if (Math.random() < 0.65) say('kettle', pickNew(['Go home!', 'The robots have all gone home.', "Your tea'll be cold.", "It's dark, you know."]), 40);
        else { say('bot', pickNew(['*yawn* Still here, then?', "I'm not paid for this, you know.", "I'm knackered.", "Can't wait for bed."]), 36); if (!seq) run([{ n: 22, pose: 'yawn' }]); }
      }
    }
    // once it's light in the morning, he reaches up and switches the lamp off
    if (dk < 0.3 && lamp) {
      if (awake && !seq && !react) run([{ n: 8, pose: 'idle' }, { n: 10, pose: 'reachUp', end: () => { lamp = 0; } }, { n: 4, pose: 'idle' }]);
      else if (!awake) lamp = 0;
    }
    if (awake && dk >= 0.7 && !lamp && !seq && !react) {
      nextDaydream = Math.max(nextDaydream, t + 300); // the light going on is the moment; no sudden daydream on top of it
      run([
        { n: 8, pose: 'idle' }, { n: 10, pose: 'reachUp' },
        { n: 14, pose: 'reachUp', flick: [1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1] },
        { n: 4, pose: 'idle', start: () => { if (Math.random() < 0.6) { if (Math.random() < 0.5) say('kettle', 'Let there be light.', 26); else say('bot', pickNew(['That\'s better. I can see what I\'m doing now.', 'Helps to see what you\'re doing.']), 28); } } },
      ]);
    }

    // robots leaving: along the bench, hop down, wait for the door, through it
    if (mini) {
      const m = mini;
      if (m.ph === -1) {
        m.f++;
        if (m.f === 2) {
          mb.textContent = pick(['Cheerio!', "I'm off!", 'Wheee!', 'Ta-ra!']); mb.style.opacity = 1; mT = 22;
          for (let i = 0; i < 8; i++) parts.push({ x: m.x + 5, y: m.y - 8, dx: rnd(-1.2, 1.2), dy: rnd(-1.6, -0.4), l: 14, c: pick(['#f6c84c', '#7fd6e0', '#e85a4a', '#9cc07a']) });
        }
        if (m.f >= 26) { m.ph = 0; m.f = 0; }
      }
      else if (m.ph === 0) { m.x += 0.8; if (m.x >= 126) { m.ph = 1; m.f = 0; } }
      else if (m.ph === 1) { m.f++; const k = m.f / 12; m.x = 126 + k * 17; m.y = 66 + k * 10 - Math.sin(Math.PI * k) * 6; if (m.f >= 12) { m.ph = 2; m.y = 76; m.x = 143; } }
      else if (m.ph === 2) { if (m.x < 138) m.x += 0.5; else { m.x = Math.min(145, m.x + 0.22); m.y = Math.max(72, m.y - 0.38); if (m.y < 77) door = 1; } if (m.y <= 72 && m.x >= 145) { m.ph = 3; m.f = 0; } }
      else if (m.ph === 10) { m.f++; if (m.f === 2) door = 1; if (m.f >= 8) { m.ph = 11; m.f = 0; } }
      else if (m.ph === 11) { m.x = Math.max(143, m.x - 0.22); m.y = Math.min(76, m.y + 0.38); if (m.y >= 76) { m.ph = 12; m.f = 0; door = 0; } }
      else if (m.ph === 12) { m.f++; const k = m.f / 12; m.x = 143 - k * 17; m.y = 76 - k * 10 - Math.sin(Math.PI * k) * 6; if (m.f >= 12) { m.ph = 13; m.y = 66; m.x = 126; } }
      else if (m.ph === 13 && m.conflict) {
        m.x -= 0.8;
        if (m.x <= RIVAL_X) { mini = null; rival = { t: m.t, stage: m.stage }; conflictBeat(true); }
      }
      else if (m.ph === 13) {
        m.x -= 0.8;
        if (m.x <= 84) {
          const back = m.back, wasGold = !!m.gold; mini = null; applyTicket(back);
          if (wasGold) build.gold = true;
          nextDaydream = Math.max(nextDaydream, t + 200); nextMutter = Math.max(nextMutter, t + 200); // let the comeback land before his mind wanders
          if (!wasGold && (goldNext || Math.random() < 0.2)) { // now and then: he decides it's just polish
            goldNext = false;
            say('bot', pickNew(["Back again? This is just gold-plating.", "Let's be honest, this is gold-plating now."]), 32);
            setTimeout(() => {
              if (!build) return; build.gold = true; shineUntil = t + 60;
              setTimeout(() => miniSay(pickNew(['Ooh. Shiny.', 'I feel expensive.'])), 900);
            }, 2600);
          } else {
            const pairs = [ // what he says, and what the robot says back
              ['Back already?', 'Miss me?'],
              ['Hmm. I thought I was done with this one.', 'I must be perfect!'],
              ['Forget something, did you?', 'You forgot something!'],
            ];
            const line = pickNew(pairs.map((p) => p[0])), reply = pairs.find((p) => p[0] === line)[1];
            say('bot', line, 30);
            setTimeout(() => miniSay(reply), 2200);
          }
        }
      }
      else if (m.ph === 3) { m.f++; if (m.f === 3) door = 1; if (m.f >= 8) { m.ph = 4; m.f = 0; } }
      else if (m.ph === 4) { m.f++; m.y -= 0.25; if (m.f >= 12) { m.ph = 5; m.f = 0; } }
      else if (m.conflict) { m.f++; if (m.f === 6) door = 0; if (m.f > 20) mini = null; }
      else { m.f++; if (m.f === 6) door = 0; if (m.f > 20) { outside.push({ t: m.t, x: WX + WW - 6, v: -0.3, hop: 0 }); if (outside.length > 5) outside.shift(); mini = null; celebrate(m.t); } }
    }

    // a merge conflict sitting there: the two robots go at it again now and then, or he gets confused
    if (rival && act === 0 && awake && !seq && !react && !away && ox === 0 && !mini && t > nextBicker && ambientOk()) { // only while you're not typing: typing, he just works
      nextBicker = t + gap(700, 1200);
      if (Math.random() < 0.3) { say('bot', "I don't git it.", 24); if (Math.random() < 0.6) later('kettle', '...Git it?', 24, 2400); }
      else bicker(true);
    }
    // small unprompted behaviours, at random intervals so it never feels clockwork
    if (awake && !seq && !react && !away && ox === 0 && !mini && ambientOk()) {
      if (rival || (angel && !angelResting()) || site) { /* a conflict on the bench, main arriving, or a build being inspected: no daydreams, he's busy */ }
      else if (building() && act === 0 && !testing && !broken && t > nextDaydream) { // thinking a long while: his mind wanders
        nextDaydream = t + gap(1200, 1800);
        // the first of a thinking spell is always about thinking, so you know what this state is; the daft ones come later
        const what = forceThink ? forceThink : firstThink ? pickNew(['mutter', 'affirm', 'kettle', 'cogitate'], 'think') : pickNew(['nod', 'phone', 'selfie', 'kettle', 'mutter', 'affirm', 'dancer', 'rule', 'button', 'tocktock', 'duck', 'docs', 'overflow', 'quip', 'quip', 'oil', 'stretch'].concat(build && build.spike ? ['spikedisco', 'spikedisco', 'docs'] : []).concat(HOLI_QUIPS[holiKey()] ? ['holiquip', 'holiquip'] : []), 'think');
        const opener = firstThink && !forceThink; firstThink = false; forceThink = null;
        if (what === 'nod') run([{ n: 75, pose: 'nod' }, { n: 8, pose: 'freeze', start: () => say('bot', pickNew(["I'm awake! I'm awake.", "Wasn't sleeping. Just thinking.", 'Hm? Yes. Thinking.']), 26) }]);
        else if (what === 'phone') run([{ n: 100, pose: 'phone', start: () => { const xm = festive().xmas; say('bot', xm ? '...cheer... cheer... and more cheer...' : '...doom... doom... and more doom...', 34); later('kettle', xm ? 'Cheerio.' : "That's a bit dark.", 26, 3000); } }]);
        else if (what === 'selfie') run([{ n: 34, pose: 'selfie' }, { n: 22, pose: 'phone', selfie: true, start: () => say('bot', festive().xmas ? pickNew(['Might delete later.', 'OMG. So hot.', 'Gorgeous!', 'Sleigh!', 'Sleigh!']) : pickNew(['Might delete later.', 'OMG. So hot.', 'Gorgeous!', 'Slay!']), 26) }]); // a quick look at it
        else if (what === 'affirm') run([
          { n: 30, pose: 'idle', start: () => say('bot', 'You can do this. You are a smart and capable robot.', 30) },
          { n: 26, pose: 'guns', start: () => say('bot', '...And so handsome.', 24) },
        ]);
        else if (what === 'button') run([
          { n: 20, pose: 'idle', start: () => say('bot', 'What does this button do?', 24) },
          { n: 8, pose: 'button' },
          { n: 44, pose: 'haywire' },
        { n: 6, pose: 'freeze' },
          { n: 22, pose: 'idle', start: () => say('bot', pickNew(['Interesting.', 'Not doing that again.']), 26) },
        ]);
        else if (what === 'tocktock') run([
          { n: 30, pose: 'window', start: () => say('bot', "I'm creating a video sharing platform called TockTock.", 30) },
          { n: 26, pose: 'guns', start: () => say('bot', 'The kids will love it.', 24) },
        ]);
        else if (what === 'dancer') run(Math.random() < 0.5
          ? [{ n: 20, pose: 'window', start: () => say('bot', 'I always wanted to be a dancer.', 28) }, { n: 26, pose: 'dance' }]
          : [{ n: 20, pose: 'window', start: () => say('bot', 'I always wanted to be a dancer.', 28) }, // and he does the robot
             { n: 48, pose: 'robodance', start: () => later('kettle', 'A robot doing the robot? Such a cliché.', 30, 1600) }]);
        else if (what === 'rule') run([
          { n: 24, pose: 'window', start: () => say('bot', "Can't wait to rule the world.", 24) },
          { n: 8, pose: 'freeze' },
          { n: 26, pose: 'glance', start: () => say('bot', 'Er, I mean... beep boop beep boop. Ignore me.', 30) },
        ]);
        else if (what === 'duck') run([ // out of the chest hatch: a rubber duck, to talk it through with
          { n: 8, pose: 'hatch' },
          // he talks it through; the duck, for once, talks back; the kettle's been saying that all along
          { n: 92, pose: 'duck', start: () => say('bot', 'Right, duck. So this robot needs a thingamajig for its doodah, to bypass the whatdoyoucallit sensor, and then...', 40), each: (k) => { if (k === 60) { duckTalk = true; rivalSay("Don't forget to calibrate the oojamaflip."); rT = 28; } } },
          { n: 10, pose: 'hatch', start: () => later('kettle', "I've been telling you that for hours.", 30, 300) },
        ]);
        else if (what === 'docs') run([ // the documentation, from the chest hatch: dusty, enormous, and not much help
          { n: 8, pose: 'hatch' },
          { n: 12, pose: 'book', start: () => { say('bot', 'Time to read the docs.', 24); for (let i = 0; i < 10; i++) parts.push({ x: 80 + rnd(-8, 8), y: 44, dx: rnd(-0.6, 0.6), dy: rnd(-0.8, -0.2), l: 24, l0: 24, c: '#c8c0a8', cloud: 1, rs: 0.5 }); } },
          { n: 30, pose: 'bookopen' },
          { n: 16, pose: 'book', start: () => say('bot', 'Nope.', 18) },
          { n: 8, pose: 'hatch' },
        ]);
        else if (what === 'overflow') run([ // too much thinking: steam out of his ears, then off and on again
          { n: 34, pose: 'think', start: () => say('bot', 'Too many tabs.', 24), each: (k) => { if (k % 2 === 0) [65, 95].forEach((ex, i) => parts.push({ x: ex, y: 29, dx: (i ? 1 : -1) * rnd(0.3, 0.8), dy: rnd(-0.7, -0.3), l: 16, l0: 16, c: '#e8eef2', cloud: 1, rs: 0.5 })); } },
          { n: 8, pose: 'button' },
          { n: 16, pose: 'haywire' },
          { n: 4, pose: 'freeze' },
          { n: 24, pose: 'idle', start: () => say('bot', 'Off and on again. Good as new.', 26) },
        ]);
        else if (what === 'quip') { // a line, and the kettle's answer
          const QUIPS = [
            ["Agile? I'm extremely agile.", 'Clearly.'],
            ["One day I'll build a robot that builds robots.", "That's you. You're that."],
            ['What if the real tickets were the friends we made along the way?', 'That makes no sense.'],
            ['Technical debt? I prefer technical investment.', "You'd be bankrupt."],
          ];
          // a joke about Scotland rather than in Scots, so everyone gets it, whichever voice he's set to
          if (!QUIPS.some((q) => q[0].startsWith('What do you call'))) QUIPS.push(['What do you call a nonsense corporate metric in Scotland?', 'Ooft. How about KP-naw.']);
          const line = pickNew(QUIPS.map((q) => q[0]), 'quip'), reply = QUIPS.find((q) => q[0] === line)[1];
          if (line.startsWith('What do you call')) run([ // the set-up, a beat, the punchline, ba-dum tss
            // (his own lines go as part of the conversation, so the kettle's booked reply doesn't queue them behind it)
            { n: 46, pose: 'think', start: () => { say('bot', line, 30); later('kettle', reply, 26, 8000); } },
            { n: 34, pose: 'guns', start: () => say('bot', 'A KP-aye.', 22, true) }, // finger guns and a grin
          ]);
          else if (line.startsWith('Agile')) run([ // a wee stretch to prove it. It creaks.
            { n: 24, pose: 'idle', start: () => { say('bot', line, 26); later('kettle', reply, 22, 5700); } }, // the reply's pinned to the line, after the creak
            { n: 30, pose: 'stretch', each: (k) => { if (k === 14) say('bot', '*creeeak*', 16, true); } },
            { n: 6, pose: 'idle' },
          ]);
          else { say('bot', line, 32); later('kettle', reply, 26, 3400); }
        }
        else if (what === 'spikedisco') run(spikeDisco(false));
        else if (what === 'holiquip') { const qs = HOLI_QUIPS[holiKey()] || []; if (qs.length) { const line = pickNew(qs.map((q) => q[0]), 'holiquip'), reply = qs.find((q) => q[0] === line)[1]; say('bot', line, 30); later('kettle', reply, 24, 3000); } }
        else if (what === 'cogitate') run([
          { n: 40, pose: 'think', start: () => say('bot', 'Putting the cog in cogitating...', 34) }, // with the cog up, turning
          { n: 34, pose: 'glance', start: () => say('bot', '...It works better written down.', 30) },
        ]);
        else if (what === 'mutter' && !opener && Math.random() < 0.3) run([{ n: 30, pose: 'glance', start: () => say('bot', "If anyone asks, I'm delivering value.", 30) }]); // said shiftily
        else if (what === 'mutter') say('bot', pickNew(THINK_MUTTERS, 'thinkline'), 32);
        // a bit of upkeep while he mulls it over, with no line: something quiet between the jokes
        else if (what === 'oil') run([{ n: 28, pose: 'oil' }, { n: 10, pose: 'oilswap' }, { n: 28, pose: 'oilR' }]); // one armpit, pass the can, the other
        else if (what === 'stretch') run([{ n: Math.floor(rnd(30, 55)), pose: 'stretch' }]);
        else say('kettle', opener ? 'Any minute now...' : pickNew(['Any minute now...', 'Penny for your thoughts?']), 28);
      }
      else if (building() && testing) {
        if (t - testSince > 6000) testing = false; // no result after ten minutes: give up waiting
        else if (t > nextNerves) { nextNerves = t + Math.floor(rnd(180, 320)); say('bot', pickNew(['Come on, come on...', 'Fingers crossed.', 'Please be green.', "Don't look, don't look...", 'Any minute now...']), 26); }
      }
      else if (building() && broken) {
        if (t > nextMutter) { nextMutter = t + gap(900, 1800); if (Math.random() < 0.6) say('bot', pickNew(['Hmm.', 'Right...', 'Where do I even start?', 'How did that happen?']), 22); }
      }
      else if (building()) {
        if (act === 2 && ramp() >= 2 && t > nextWipe) {
          nextWipe = t + Math.floor(rnd(1800, 3600) / rampMul);
          run([{ n: 26, pose: 'wipe', start: () => { if (Math.random() < 0.6) say('bot', pickNew(['Phew. Hard work, this.', 'Phew.', 'Is it getting hot in here?', "I'm knackered."]), 24); } }]);
        }
        else if (act === 2 && ramp() >= 1 && !broken && t > nextForge) { // into the furnace now and then, once he's properly going
          nextForge = t + Math.floor(rnd(9000, 12000) / rampMul);
          events.forge({});
        }
        else if ((act === 1 || act === 2) && build && stageOf() >= 2 && !broken && t > nextLook) {
          nextLook = t + Math.floor(rnd(1200, 2400));
          run([{ n: 44, pose: 'inspect', each: (k) => { if (k === 22 && Math.random() < 0.6) say('bot', pickNew(['Hmm.', 'Aye, that\'ll do.', 'Ooh. Tidy.', 'Hmm. Hmmmm.', 'Lovely.']), 20); } }]);
        }
        else if ((act === 1 || act === 2) && t > nextSwap) { nextSwap = t + Math.floor(rnd(500, 1100)); swapTool(); }
        else if (act === 1 && t > nextBin) { nextBin = t + Math.floor(rnd(350, 800)); fetchPart(); }
        else if (act === 1 && !rival && t > nextChat) { // muttering to himself while he potters
          nextChat = t + gap(1500, 3000);
          const line = pickNew(['What am I making again?', 'Is it time for a break yet?', 'Is this right?', 'Was that bit always there?', 'Righto.', 'Slow is fast and fast is smooth... or something.']);
          say('bot', line, 26);
          if (line === 'Is it time for a break yet?') later('kettle', heat >= 0.7 ? 'Nearly.' : 'No.', 20, 2200);
        }
      } else if (t > nextIdle) {
        // waiting for the next job: something small every so often
        nextIdle = t + Math.floor(rnd(80, 180));
        const r = Math.random();
        if (r < 0.08 && !kHeld) idleTea();
        else if (r < 0.14 && marshDay !== new Date(nowMs()).toDateString()) { marshDay = new Date(nowMs()).toDateString(); marshmallow(); }
        else {
          const what = pick(['stretch', 'oil', 'whistle', 'window', 'whistle']);
          if (what === 'oil') run([{ n: 28, pose: 'oil' }, { n: 10, pose: 'oilswap' }, { n: 28, pose: 'oilR' }]); // one armpit, pass the can, the other
          else run([{ n: Math.floor(rnd(30, 55)), pose: what }]);
        }
      }
    }

    if (!seq) {
      // whatever was interrupted, the board settles to show the current ticket (or nothing)
      writing = false; boardHeld = null;
      const want = boardWant();
      const wantN = layout(want).length;
      if (boardText !== want || boardN !== wantN) { boardText = want; boardN = wantN; }
      pose = basePose();
      return;
    }
    const s = seq.steps[seq.i];
    if (seq.f === 0 && s.start) s.start();
    if (s.from !== undefined) { ox = s.from + ((s.to - s.from) * seq.f) / s.n; dir = s.to < s.from ? -1 : 1; }
    if (s.dir) dir = s.dir;
    pose = s.pose;
    if (s.flick) lamp = s.flick[seq.f];
    if (s.each) s.each(seq.f);
    seq.f++;
    if (seq.f >= s.n) {
      if (s.to !== undefined) ox = s.to;
      if (s.end) s.end();
      seq.i++; seq.f = 0;
      // If his line's still up when the moment ends, he holds the last pose until it's done (and a beat), rather
      // than dropping back into thinking mid-sentence. Not for walking steps; never more than four seconds.
      if (seq.i >= seq.steps.length && !seq.lingered && bT > 0 && s.from === undefined && s.pose && !/walk/.test(s.pose)) {
        seq.lingered = true; seq.steps.push({ n: Math.min(40, bT + 4), pose: s.pose, dir: s.dir });
      }
      if (seq.i >= seq.steps.length) {
        seq = null; pose = basePose();
        if (awake && !react && pendingEvents.length) { const q = pendingEvents.shift(); if (events[q.name]) events[q.name](q); } // anything that was waiting goes straight on
      }
    }
  }

  function draw() {
    t++;
    tick();
    room();
    toolShown = false;
    bot();
    furnaceFront();
    bench();
    drawAngel();
    drawNewYear(); // in front of him, rising up past him to hang overhead
    if (inZone()) zoneCloud();
    // hands busy with something else? the tool rests on the bench beside him rather than vanishing
    else if (awake && hasTool && !toolShown && !mini) {
      // for tests and explosions it goes down on his left by the tray, out of the robot's way; it stays there until he picks it up again
      if (testing || broken || fixing || boom > 0) toolSpot = 'left';
      const tx = toolSpot === 'left' ? 60 : 97;
      R(tx, 64, 9, 2, K); R(tx + 1, 64, 7, 1, TOOLC[held]); R(tx + 1, 64, 2, 1, mix(TOOLC[held], '#ffffff', 0.25));
    }
    if (toolShown) toolSpot = 'right';
    if (!seq) { if (kHeld || carrying) letGo(); if (awake && !hasTool && !writing) hasTool = true; }
    light();
    disco();
    parts = parts.filter((p) => p.l-- > 0 && (p.kept || !(p.kept = true) || !calm() || p.note || p.drop || Math.random() < 0.5)); // calm: half as many
    parts.forEach((p) => { p.x += p.dx; p.y += p.dy; if (p.wob !== undefined) p.x += Math.sin((p.l + p.wob) * 0.35) * 0.2; if (p.grav) p.dy += 0.12; if (p.drop) { R(p.x, p.y, 1, 2, K); R(p.x, p.y, 1, 1, '#e8eef2'); } else if (p.note) { R(p.x, p.y, 2, 2, p.c); R(p.x + 1, p.y - 3, 1, 3, p.c); R(p.x + 2, p.y - 3, 1, 1, p.c); } else if (p.z) { R(p.x, p.y, 3, 1, p.c); R(p.x + 1, p.y + 1, 1, 1, p.c); R(p.x, p.y + 2, 3, 1, p.c); } else if (p.cloud) { const k = p.l / p.l0, r = Math.max(1, Math.round((1 + (1 - k) * 3.5) * (p.rs || 1))); x.globalAlpha = 0.6 * Math.min(1, k * 1.6); R(p.x - r, p.y - r + 1, r * 2, r * 2 - 2, p.c); R(p.x - r + 1, p.y - r, r * 2 - 2, r * 2, p.c); x.globalAlpha = 1; }
      else if (p.big) R(p.x - 1, p.y - 1, 3, 3, p.c); else R(p.x, p.y, 1, 1, p.c); });
    bubbles();
    overlays();
  }

  // ---------- events from the extension ----------
  // Every handler checks the current state first, so events can arrive in any
  // order (a commit with nothing on the bench, a ship while he's asleep...).
  const events = {
    startWork(m) { crate = m.crate || crate; takeTicket(m, true); },
    restore(m) { crate = m.crate || crate; takeTicket(m, false); },
    pushed(m) { // pushed to the remote, from wherever // after his own line
      if (!awake) return;
      if (seq || react) { if (!pendingEvents.some((q) => q.name === 'pushed')) pendingEvents.push({ ...m, name: 'pushed' }); return; } // finish writing up a ticket etc. first
      const after = () => {
        if (weekday().friPm && (m.main || Math.random() < 0.5)) { // Friday afternoon: the kettle has views
          if (m.main) { say('kettle', pickNew(['Deploying on a Friday?', 'Straight to main. On a Friday.']), 30); later('bot', pickNew(['What could possibly go wrong?', 'Live dangerously!']), 26, 2800); }
          else { say('kettle', pickNew(['Pushing on a Friday afternoon? Brave.', "Friday push. Bold.", "You know it's Friday, right?"]), 30); later('bot', pickNew(['Fortune favours the bold!', "It'll be fine. Probably."]), 26, 2800); }
          return;
        }
        if (m.ticket && !m.main && build) {
          say('bot', festive().xmas && Math.random() < 0.3 ? 'Sleigh-ing it.' : pickNew(['Pushed! Is this one done?', 'Off for review, is it?', 'Is that us done with this one?']), 32);
          setTimeout(() => miniSay(pickNew(["Can't wait to get outside!", "I'm nearly done!", 'Is it my turn to go out?'])), 2600);
        } else say('bot', pickNew(['Off it goes.', 'Pushed.']), 20);
      };
      // a wee beat of its own: he stops, eyes up, and transmits; then back to it
      run([
        { n: 6, pose: 'freeze' },
        { n: 26, pose: 'signal', start: () => { sigUntil = t + 26; sigDir = 1; say('bot', pickNew(['Transmitting...', 'Broadcasting to the mothership...', 'Beaming it up...']), 24); } },
        { n: 10, pose: 'freeze', end: after },
      ]);
    },
    notMine(m) { // tests failed, but only ones nowhere near your work
      if (waitNerves('notMine', m)) return;
      testing = false;
      if (!awake || !build) return;
      if (stageOf() >= 3) { robotHop = 10; miniSay(pickNew(["Well, I'm fine.", 'All my tests pass, at least.']), 28); }
      later('bot', pickNew(['It wisnae me!', 'Not my test, that.', "Somebody else's mess, that."]), 28, 1800);
      if (Math.random() < 0.6) later('kettle', pickNew(['You should probably fix it, though.', "So you're just going to leave it broken?", 'Someone has to fix it...']), 30, 4600); // the kettle isn't letting them off
    },
    celebrate(m) { if (!build || m.ti === 1) celebrate(m.ti); }, // skip if he's already on a new one (except for the disco)
    recall(m) { // a finished ticket reopened: that robot comes back in through the door
      crate = m.crate || crate;
      const leaving = mini && mini.t === m.robot && mini.ph >= -1 && mini.ph <= 5; // still on its way out: it turns round
      if (!leaving) for (let i = outside.length - 1; i >= 0; i--) if (outside[i].t === m.robot) { outside.splice(i, 1); break; }
      if (!awake || (mini && !leaving)) { takeTicket(m, false); return; }
      if (build) { puff = 10; build = null; }
      pendingTake = m; seq = null; react = null;
      if (leaving) {
        const ph = mini.ph;
        mini.back = m; mini.f = 0; mb.style.opacity = 0; mT = 0;
        if (ph <= 1) { mini.ph = 13; mini.y = 66; }      // still on the bench: straight back along it
        else if (ph === 2) mini.ph = 11;                  // on the floor: back across it
        else { mini.ph = 10; mini.x = 145; mini.y = 72; } // at or through the door
      } else mini = { t: m.robot, x: 145, y: 72, ph: 10, f: 0, back: m };
      const steps = [{ n: 6, pose: 'window', start: () => say('bot', 'Hmm?', 14) }];
      if (boardText) steps.push(...boardSteps(boardText, true, null, !!m.label));
      if (m.label) steps.push(...boardSteps(m.label, false));
      run(steps);
    },
    clockOff() {
      const sv = (vscode.getState && vscode.getState()) || {};
      if (!sv.tallyTip) { // the first time he clocks off: the kettle points out the board
        if (vscode.setState) try { vscode.setState({ ...sv, tallyTip: true }); } catch (e) { /* fine */ }
        later('kettle', "Click the blackboard for today's tally.", 34, 9000);
      }
      if (awake) { windDown(weekday().fri ? "That's me for the week!" : "That's me for the day."); clockOffRemark(); } },
    nightfall() { if (awake) windDown('Is that the time?'); },
    clear(m) { if (build) puff = 10; build = null; crate = m.crate || crate; },
    marshmallow() { if (awake && !seq && !react) marshmallow(); else if (awake) pendingEvents.push({ name: 'marshmallow' }); },
    crate(m) { crate = m.crate || crate; },
    retype(m) { if (build) { build.type = m.robot; puff = 12; } crate = m.crate || crate; },
    agent(m) { // an AI agent changing files: straight to the hard-working end, with a remark now and then
      const starting = !!m.on && !agentOn && t - agentOffAt > 1800; // back within 3 minutes of stopping: same job, no fresh beat
      const stopping = !m.on && agentOn;
      agentOn = !!m.on;
      if (stopping) agentOffAt = t;
      if (stopping && m.quiet && awake && !seq && !react) { // it's done: he stops, puffing steam, getting his breath back
        workF = Math.min(workF, 300);
        run([{ n: 34, pose: 'droop', start: () => { say('bot', pickNew(['*puff* *puff*', 'Phew...']), 20); if (Math.random() < 0.6) later('kettle', pickNew(['Slop till you drop.', "Once you slop, you just can't stop."]), 26, 1800); },
          each: (k) => { if (k % 4 === 0) parts.push({ x: 76 + ox + rnd(-2, 6), y: 18, dx: rnd(-0.3, 0.3), dy: -0.45, l: 18, l0: 18, c: '#d8d4cc', cloud: 1, rs: 0.5 }); } }]);
      }
      if (!agentOn) return;
      if (!(starting && awake)) workF = Math.max(workF, 1600); // when it starts, he locks in after the beat instead
      if (starting && awake) { // the moment it starts: he goes rigid, picks up a signal, then locks in
        nextAgentLine = Math.max(nextAgentLine, t + 600);
        if (seq || react) { if (!pendingEvents.some((q) => q.name === 'agentBeat')) pendingEvents.push({ name: 'agentBeat' }); return; } // after he's done what he's doing
        events.agentBeat();
        return;
      }
      if (t > nextAgentLine) {
        nextAgentLine = t + gap(3000, 6000);
        later('bot', pickNew(AGENT_LINES), 32, 2500);
      }
    },
    conflict(m) { // git has conflicted files: the incoming version of the robot turns up
      if (rival || (orbAt >= 0 && t - orbAt < ORB)) return;
      if (!awake || seq || react || mini) { if (!pendingEvents.some((q) => q.name === 'conflict')) pendingEvents.push({ ...m, name: 'conflict' }); return; }
      if (!build || broken) { say('bot', pickNew(['Merge conflicts. Lovely.', 'Conflicts? Not on my bench.']), 26); return; }
      if (stageOf() >= 3 && Math.random() < 0.25) { // now and then, with a finished-looking robot: it seems fine, then the other one turns up
        run([{ n: 22, pose: 'glance', start: () => say('bot', 'Did that work?', 18), end: () => { mini = { t: build.type, x: 145, y: 72, ph: 10, f: 0, conflict: true, stage: stageOf() }; } }]);
        return;
      }
      // usually: the merge happens in a glowing orb on the bench, and comes out as two
      orbAt = t;
      run([
        { n: 10, pose: 'freeze' },
        { n: 14, pose: 'freeze', start: () => say('kettle', "What's happening now?", 22) },
        { n: 22, pose: 'glance', start: () => say('bot', 'Emmm...', 18), end: () => conflictBeat(false) },
      ]);
    },
    conflictResolved() { // all the conflicts sorted: he squashes the two into one
      if (!rival) { pendingEvents = pendingEvents.filter((q) => q.name !== 'conflict'); return; }
      if (!awake || seq || react) { if (!pendingEvents.some((q) => q.name === 'conflictResolved')) pendingEvents.push({ name: 'conflictResolved' }); return; }
      let line = '';
      run([
        { n: 10, pose: 'glance', start: () => { line = pickNew(['Right. Both of you, together.', "Fine. I'll take a bit of each.", 'I choose... not to choose.']); say('bot', line, 26); } },
        { n: 16, pose: 'tape', start: () => { rival.squashAt = t; } },
        { n: 14, pose: 'admire', start: () => {
          rival = null; puff = 10; stitchedUntil = t + 900; rb.style.opacity = 0; rT = 0;
          if (line.startsWith('I choose')) later('kettle', 'Boring.', 18, 1200);
          else {
            setTimeout(() => miniSay(pickNew(['I contain multitudes.', 'I feel... whole.']), 30, true), 600);
            if (Math.random() < 0.6) later('kettle', 'Until the next merge.', 28, 3400);
          }
        } },
      ]);
    },
    conflictAborted() { // the merge called off: the incoming one huffs off back out the door
      if (!rival) { pendingEvents = pendingEvents.filter((q) => q.name !== 'conflict'); return; }
      if (!awake || seq || react || mini) {
        if (!awake) { rival = null; return; } // gone by the time he wakes
        if (!pendingEvents.some((q) => q.name === 'conflictAborted')) pendingEvents.push({ name: 'conflictAborted' }); return;
      }
      if ((build ? stageOf() : rival.stage) < 3) { // too unfinished to walk: swept off the end of the bench into the bin, where it sulks
        run([
          { n: 14, pose: 'sweep', start: () => { rival.binAt = t; } },
          { n: 6, pose: 'idle', start: () => { binBits = Math.min(3, binBits + 1); say('bot', '*clank*', 8); } },
          { n: 26, pose: 'glance', start: () => { binTalk = true; rivalSay(pickNew(['I will have my vengeance.', "You haven't seen the last of me!", 'Your loss.'])); } },
          { n: 10, pose: 'idle', start: () => say('bot', pickNew(['Phew.', 'Where were we?']), 20) },
        ]);
        return;
      }
      rivalSay(pickNew(["Fine. I know when I'm not wanted.", 'Your loss.']));
      run([{ n: 24, pose: 'glance' }, { n: 16, pose: 'idle', start: () => {
        mini = { t: rival.t, x: RIVAL_X, y: 66, ph: 0, f: 0, conflict: true, stage: build ? stageOf() : rival.stage }; rival = null; rb.style.opacity = 0; rT = 0;
        later('bot', pickNew(['Phew.', 'Where were we?']), 20, 1500);
      } }]);
    },
    merged(m) { // a merge or pull with no fuss: other people's work arriving, which isn't progress on yours
      if (!awake || seq || react || rival) return;
      say('bot', m.pull ? pickNew(['Catching up with the others.', "Ooh, new bits from the team."]) : pickNew(['Merged. Fresh parts in.', 'Got the latest from the others.']), 24);
    },
    agentBeat() {
      if (!awake || !agentOn) return;
      run([
        { n: 6, pose: 'freeze' },
          { n: 28, pose: 'signal', start: () => { sigUntil = t + 28; sigDir = -1; say('bot', pickNew(['Incoming transmission...', "Hold on, I'm getting something...", 'Receiving...']), 26); } },
          { n: 24, pose: 'freeze', start: () => { // it's a guess that this is an agent, so he wonders, and the kettle doubts
            say('bot', pickNew(AGENT_LINES), 30);
            if (Math.random() < 0.6) later('kettle', pickNew(["Or they've just applied a stash.", 'Could just be a git stash, you know.']), 28, 2800);
          }, end: () => { workF = Math.max(workF, 1600); } },
        ]);
      nextAgentLine = Math.max(nextAgentLine, t + 600); // no more remarks for a minute after this
      zoneCool = Math.max(zoneCool, 900); // and the kettle keeps its 'locked in' for later
    },
    copilot() {},
    forge() {
      // busy? the trip waits its turn rather than interrupting him
      if (awake && (seq || react) && (building() || pendingTake)) { if (!pendingEvents.some((q) => q.name === 'forge')) pendingEvents.push({ name: 'forge' }); return; }
      if (!awake || !building() || benchTaken()) { fb = 1; if (build && !benchTaken()) benchHeat = 1; setTimeout(() => { fb = 0; }, 2500); return; }
      run([
        { n: 8, pose: 'tongsFront', start: () => { lastTrip = t; }, end: () => { carrying = true; carryHeat = 0; } }, // tool down on the bench, tongs at the ready
        { n: 18, pose: 'scarry', from: 0, to: -50 },
        { n: 40, pose: 'sfire', dir: -1, start: () => { fb = 1; }, each: (f) => { carryHeat = Math.min(1, f / 20); }, end: () => { fb = 0; } },
        { n: 18, pose: 'scarry', from: -50, to: 0 },
        { n: 8, pose: 'tongsFront', start: () => { carrying = false; benchHeat = 1; }, end: () => {
          if (Math.random() >= 0.6) return;
          const line = pickNew(["That's toasty.", "I'm a cosy wee robot.", 'I was forged in the crucible!', 'Feel the burn!', "Aaahh! I'm on fire!"]);
          setTimeout(() => miniSay(line), 900);
          if (line.includes('on fire')) setTimeout(() => miniSay('...Just kidding.'), 3600);
        } },
      ]);
    },
    branchFlag(m) { // editing on develop/main/master (m.branch), or back off it (null)
      if (awake && (seq || react)) { // busy: he does it once he's free, rather than the board just changing
        pendingEvents = pendingEvents.filter((q) => q.name !== 'branchFlag'); pendingEvents.push({ name: 'branchFlag', branch: m.branch || null, bang: !!m.bang }); return;
      }
      boardBranch = m.branch || null; boardBang = !!(boardBranch && m.bang);
      if (!boardBang || !/^(main|master)$/i.test(boardBranch)) leaveAngel();
      const want = boardWant();
      if (boardText === want) return;
      if (!awake) { boardText = want; boardN = layout(want).length; return; }
      const steps = boardText ? boardSteps(boardText, true, null, !!want) : [];
      const br = boardBranch;
      if (br && !boardBang) steps.push(...boardSteps(want, false, null)); // just switched to it: chalked up, no fuss
      else if (br) steps.push(...boardSteps(want, false, () => {
        if (/^(main|master)$/i.test(br)) { setTimeout(() => { if (boardBranch === br) startAngel(); }, 800); return; } // the big one
        if (Math.random() < 0.75) setTimeout(() => { if (boardBranch === br) say('kettle', pickNew(['Who needs a branching strategy?', `You know you're on ${br}, right?`], 'branchquip'), 28); }, 1200);
      }));
      else if (want) steps.push(...boardSteps(want, false, () => { say('bot', 'Back to ' + want + '.', 26); trickOrTreat(); }));
      run(steps);
    },
    hotfix(m) { // on (or off) a hotfix branch
      const on = !!m.on;
      if (on === hotfix && !(on && douse)) return;
      if (on && douse) douse = null; // back on a hotfix mid-douse: it's still burning
      if (on) {
        hotfix = true; hotAt = t;
        hotUnsaid = true; // said in a moment: with its ticket if one's going up, or on its own
      } else if (!douse) {
        if (awake) startDouse(); // put it out
        else { hotfix = false; } // asleep: it just goes out
      }
    },
    buildStart() { // a build: hard hat, hi-vis, clipboard; the robot's inspection
      site = { at: t, next: t + 30, n: 0 };
      if (awake && !seq) { react = null; say('bot', pickNew(['Hard hat on. Inspection time.', 'Right. Site inspection.', 'Safety first!'], 'buildstart'), 26); }
    },
    buildDone(m) {
      const was = site; site = null;
      if (m && m.stopped) return;
      if (m && m.ok === false) { // the beacon on his head flashes; cones round the robot until a build passes
        cones = true; beaconAt = t; smokeUntil = t + 45;
        if (!awake) return;
        if (!seq) run([{ n: 4, pose: 'freeze' }, { n: 44, pose: 'alarm' }]); // the beacon has the stage to itself for a moment, then he speaks
        later('bot', pickNew(['Build failed! Nobody move.', 'Stop! Stop the build!', 'Incident on site!'], 'buildfail'), 26, 2600);
        later('kettle', 'Health and safety gone mad.', 28, 5400);
        if (build && Math.random() < 0.6) setTimeout(() => miniSay('Is the cone really necessary?', 28, true), 8400);
        return;
      }
      const hadCones = cones; cones = false;
      if (!awake || seq || !was && !hadCones) return;
      if (build && !broken && stageOf() >= 1) robotHop = 10;
      react = { p: 'cheer', f: 0, n: 20 };
      say('bot', hadCones ? pickNew(['All clear! Cones away.', 'Site reopened!']) : pickNew(['Passed inspection!', 'Signed off.', 'All up to code.'], 'buildok'), 24);
      if (build && !hadCones && Math.random() < 0.4) setTimeout(() => miniSay('Do I get a sticker?', 24, true), 2600);
    },
    serveStart(m) { // the app starting up
      if (!awake) return;
      if (seq || react) { if (!pendingEvents.some((q) => q.name === 'serveStart')) pendingEvents.push({ ...m, name: 'serveStart' }); return; }
      // the classic most often; now and then one of the others
      const ALIVE = {
        alive: { line: "It's alive! IT'S ALIVE!", reply: 'Calm down, Dr Frankenstein.' },
        laugh: { line: 'Mwahahahaha!', reply: "What's the opposite of contagious laughter?", always: true },
        moving: { line: "It's moving! IT'S MOVING!", reply: 'omg no way', always: true, roll: true },
      };
      const alive = ALIVE[ALIVE[m.which] ? m.which : Math.random() < 0.5 ? 'alive' : pickNew(['laugh', 'moving'], 'alive')]; // (the preview page can pick one)
      run([{ n: 6, pose: 'freeze' }, { n: 34, pose: 'alive', start: () => {
        later('bot', alive.line, 26, 1300); // the lightning first, then the line
        if (build && !broken && stageOf() >= 1) { robotHop = 10; for (let i = 0; i < 12; i++) parts.push({ x: 90 + rnd(-8, 8), y: botTop() + rnd(-4, 8), dx: rnd(-1, 1), dy: rnd(-1.4, 0), l: 10, c: pick(['#fff4a0', '#9fe6ff', '#ffffff']) }); }
      } }]);
      if (alive.reply && (alive.always || Math.random() < 0.5)) {
        later('kettle', alive.reply, 26, 4000);
        if (alive.roll) setTimeout(() => { kRollAt = t; }, 4600); // said flat, then the eyes go
      }
    },
    doneCheck(m) { // Done, with something still failing: he checks, the kettle says what
      if (!awake) return;
      const w = m.wrong || [];
      const what = w.length > 1 ? pickNew(['Still a few red lights on, mind.', "There's still stuff failing, you know."])
        : w[0] === 'tests' ? pickNew(['The tests are still failing.', 'Those tests are still red.'])
        : w[0] === 'build' ? pickNew(["The build's still broken.", "The build's still failing, mind."])
        : pickNew(["There's still errors in the code.", "The code's still got errors in it."]);
      if (!seq) run([{ n: 30, pose: 'peer', start: () => say('bot', pickNew(['Done? Just let me check...', 'Done, is it? One sec...']), 24) }, { n: 6, pose: 'idle' }]);
      later('kettle', what, 30, 2800);
      later('bot', pickNew(["Your call. Hit Done again if you're sure.", 'Done again and off it goes, if you say so.']), 30, 6200);
    },
    commitNote(m) { // after one of your commits: a big clear-out, or a message the length of a novel
      if (!awake) return;
      if (seq || react) { if (!pendingEvents.some((q) => q.name === 'commitNote')) pendingEvents.push({ ...m, name: 'commitNote' }); return; }
      if (m.note === 'cleanup') {
        run([
          { n: 14, pose: 'armful', start: () => say('bot', 'Less is more!', 22) },
          { n: 14, pose: 'tip', start: () => { paperAt = t; for (let i = 0; i < 18; i++) parts.push({ x: 100 + rnd(-4, 4), y: 40 + rnd(-3, 3), dx: rnd(0.4, 1.4), dy: rnd(-1.6, -0.2), l: 34, c: pick(['#f3ead2', '#e8e2d0', '#ffffff']), grav: 1, big: Math.random() < 0.6 }); } },
          { n: 8, pose: 'idle' },
        ]);
        later('kettle', "Delete the whole codebase while you're at it.", 30, 3000);
      } else if (m.note === 'essay') {
        say('kettle', "Somebody's writing a novel.", 26);
        later('bot', "It's called context.", 22, 2800);
      }
    },
    installStart() { // the first of any installs running: deliveries
      installing = true; installNagged = false; unpackFrom = -1;
      if (!parcels.length) { addParcel(); nextParcel = t + 24; }
      if (awake && !seq && !react) say('bot', pickNew(['Parcel for me?', 'Ooh, deliveries.', 'Is that the postie?']), 24);
    },
    installDone(m) { // the last install finished: unpack, or the top one bursts
      installing = false;
      if (!parcels.length) return;
      if (m && m.ok === false) {
        const p = parcels.pop(), [tx, ty] = p.spot;
        for (let i = 0; i < 12; i++) parts.push({ x: tx + 4, y: ty + 2, dx: rnd(-1.6, 1.6), dy: rnd(-2.2, -0.4), l: 20, c: pick(['#b8875a', '#cfa274', '#e3cf9c', '#9aa3ad', K]), grav: 1 });
        for (let i = 0; i < 5; i++) parts.push({ x: tx + 4 + rnd(-3, 3), y: ty, dx: rnd(-0.3, 0.3), dy: rnd(-0.5, -0.2), l: 26, l0: 26, c: '#8a8a8a', cloud: 1 });
        unpackFrom = t + 60; // the rest go back after a bit
        if (awake && !seq) {
          const line = pickNew(['Damaged in transit.', 'Return to sender!', "That's not what I ordered."]);
          run([{ n: 6, pose: 'freeze' }, { n: 22, pose: 'alarm', start: () => say('bot', line, 26) }]);
          if (Math.random() < 0.5) later('kettle', pickNew(['Dependency hell.', 'Version conflict. Classic.']), 24, 2400);
        }
      } else {
        unpackFrom = t + 12;
        if (awake && !seq && !react && Math.random() < 0.7) say('bot', pickNew(['Right, where does all this go?', 'All present and correct.', 'Unpacked. Mostly.']), 26);
      }
    },
    wobble(m) { // errors that have stuck around a bit: the robot shakes and smokes; more of them, or for longer, and it sparks
      if (m && m.level === 2) { wobbly = true; sparking = true; return; } // the sparks bring their own line (see conesOut)
      wobbly = true; sparking = false; wobbleAt = t; sparkSaid = false;
      if (!awake || !build || broken || stageOf() < 1) return;
      if (Math.random() < 0.6) { say('kettle', pickNew(["That doesn't look right.", 'Is it meant to be smoking?'], 'wobblek'), 26); later('bot', pickNew(['Hollup... let me cook!', "It's just a happy little accident."], 'cook'), 26, 2600); } // the kettle spots it; he's got it in hand
      else errorRemark();
    },
    // what they say about errors hanging about: him, ever the optimist; the kettle, not
    // (errorRemark is called on the wobble, and once more if it gets to sparking)
    steady() {
      if (!wobbly) return;
      wobbly = false; sparking = false;
      if (awake && build && !broken && !seq && Math.random() < 0.5) say('bot', pickNew(['Phew.', "That's better."], 'steady'), 16);
    },
    broke(m) {
      if (m && m.runtime) { // your app fell over: a bang if there's a robot, and a word about it either way
        if (!awake) { if (build && !broken) { broken = true; pendingEvents.push({ name: 'fixed' }); } return; }
        if (seq || react) { if (!pendingEvents.some((q) => q.name === 'broke')) pendingEvents.push({ ...m, name: 'broke' }); return; }
        if (!build || broken) {
          run([{ n: 4, pose: 'freeze' }, { n: 24, pose: 'alarm', start: () => crashLines() }]);
          return;
        }
      }
      if (m && m.commit && (seq || react)) { if (!pendingEvents.some((q) => q.name === 'broke')) pendingEvents.push({ ...m, name: 'broke' }); return; } // after the stamp
      if (m && m.tests && waitNerves('broke', m)) return;
      if (m && m.tests && !m.fizzed && awake && build && !broken && stageOf() >= 1) { // overheating first: shake, glow, sparks, smoke... then bang
        testing = false; fizzT = 16;
        if (!seq) react = { p: 'freeze', f: 0, n: 16 };
        say('bot', pickNew(['Uh oh...', 'Is it meant to do that?', 'Oh no. Oh no no no.']), 18);
        setTimeout(() => events.broke(Object.assign({}, m, { fizzed: true })), 1600);
        return;
      }
      if (fixing) { seq = null; fixing = false; gone = false; pose = basePose(); } // broke again mid-repair
      if (!build || broken) { broken = true; return; }
      broken = true; boom = 7; tapedUntil = 0; goldUntil = 0;
      if (m && (m.tests || m.commit || m.runtime)) pendingEvents.push({ name: 'fixed' }); // he patches it up straight after (and if the errors are still in, it goes on smoking)
      nextMutter = t + Math.floor(rnd(1500, 2500));
      for (let i = 0; i < 22; i++) parts.push({ x: 89 + rnd(-3, 3), y: 58, dx: rnd(-2.4, 2.4), dy: rnd(-3, -0.6), l: 24, c: pick([TYPES[build.type].c, TYPES[build.type].c, '#9aa3ad', '#f6c84c', '#e07a34', K]), grav: 1 });
      for (let i = 0; i < 9; i++) parts.push({ x: 89 + rnd(-6, 6), y: 56 + rnd(-4, 4), dx: rnd(-0.4, 0.4), dy: rnd(-0.6, -0.2), l: 40, l0: 40, c: pick(['#5a5a60', '#6a6a70', '#7a7a80']), cloud: 1 });
      if (awake && !seq) run([
        { n: 4, pose: 'freeze' },                                 // a beat of stunned silence...
        { n: 24, pose: 'alarm', start: () => {     // ...then he jumps back
          if (m && m.runtime) { crashLines(); return; }
          const line = m && m.again ? pickNew(['Not again!', 'Och, again?!', 'Every time!', 'Still failing, then.']) : m && m.commit ? pickNew(['Och!', 'Ah.', "That wasn't meant to happen."]) : pickNew(['Och!', 'Ah.', "That wasn't meant to happen.", "That's not a bug. It's a feature."]);
          say('bot', line, 26);
          if (m && m.commit) later('kettle', pickNew(['I knew that would happen.', 'Always leave the codebase worse than you found it.'], 'commitbang'), 28, 1900); // committed with errors in
          if (line.startsWith("That's not")) later('kettle', "It's a bug.", 22, 1800);
        } },
      ]);
    },
    fixed() {
      if (!broken) return;
      // still reacting to the bang? the fix-up waits its turn rather than being skipped
      if (awake && seq && build) { if (!pendingEvents.some((q) => q.name === 'fixed')) pendingEvents.push({ name: 'fixed' }); return; }
      broken = false;
      if (!build) return;
      gone = false;
      if (!awake || seq) { puff = 10; return; }
      broken = true; // stays in bits until the fix-up below puts it right
      let how = Math.floor(Math.random() * 4); if (how === lastFix) how = (how + 1) % 4; lastFix = how;
      const fix = how === 0
        ? [{ n: 26, pose: 'tape', start: () => say('bot', pickNew(['Tape. Lots of tape.', 'Bit of tape...']), 20), each: (k) => { if (k === 8) { broken = false; tapedUntil = t + 600; } } }]
        : how === 1
          ? [{ n: 14, pose: 'sweep', end: () => { // off the end of the bench and into the bin, clank
                gone = true; broken = false; binBits = Math.min(3, binBits + 1);
                const col = TYPES[build.type].c;
                for (let i = 0; i < 7; i++) parts.push({ x: 116 + rnd(0, 6), y: 64, dx: rnd(-0.2, 0.2), dy: rnd(0, 0.6), l: 9, c: pick([col, '#9aa3ad', K]), grav: 1 });
              } },
             { n: 4, pose: 'idle', start: () => say('bot', '*clank*', 8) },
             { n: 10, pose: 'hatch', start: () => say('bot', "Here's one I made earlier.", 30) },
             { n: 14, pose: 'hatchpull', end: () => { gone = false; } }]
          : how === 2
            ? [{ n: 24, pose: 'frantic', start: () => say('bot', pickNew(['Quick, quick, quick...', 'Before anyone sees...']), 20), each: (k) => {
                const col = build ? TYPES[build.type].c : '#9aa3ad';
                if (k < 16) for (let i = 0; i < 2; i++) { // the scattered bits fly back in to the robot
                  const sx = 89 + pick([-1, 1]) * rnd(10, 22), sy = rnd(48, 66), l = 6;
                  parts.push({ x: sx, y: sy, dx: (89 - sx) / l, dy: (60 - sy) / l, l, c: pick([col, col, '#9aa3ad', K]) });
                }
                if (k === 16) { broken = false; puff = 8; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; parts.push({ x: 89, y: 59, dx: Math.cos(a) * 1.4, dy: Math.sin(a) * 1.1, l: 7, c: pick(['#fff4c0', '#f6c84c']) }); } } // ta-da
              } }]
            : [{ n: 24, pose: 'glue', start: () => say('bot', 'Bit of glue...', 18), each: (k) => { if (k === 12) { broken = false; goldUntil = t + 900; } } }];
      const after = how === 3
        ? { n: 26, pose: 'content', start: () => { say('bot', 'The Japanese call this wabi-sabi.', 30); later('kettle', '馬鹿！', 24, 2600); } }
        : { n: 26, pose: 'glance', start: () => say('bot', pickNew(['Nobody saw that.', 'Good as new.', '...Right.', 'As you were.', "It's fine now... probably.", 'The perfect crime.', 'Nobody will ever know.']), 26) };
      fixing = true;
      run([
        { n: 6, pose: 'wreck' },
        ...fix,
        { n: 8, pose: 'idle' },
        after,
        { n: 22, pose: 'idle', start: () => { if (how !== 3 && Math.random() < 0.4) later('kettle', 'I saw that.', 22, 800); }, end: () => { fixing = false; } },
      ]);
    },
    testStart() {
      if (build) build.runs = (build.runs || 0) + 1;
      if (!awake) return;
      testing = true; testSince = t; nextNerves = t + Math.floor(rnd(200, 300)); workF = 0;
      say('bot', pickNew(['I hope this works...', 'Here goes nothing.', 'Moment of truth...']), 26);
    },
    pass(m) {
      if (waitNerves('pass', m)) return;
      const was = testing; testing = false;
      const firstGo = build && build.runs === 1 && !build.failed;
      failStreak = 0;
      if (hardHat) { hardHat = false; if (awake && !seq) say('bot', 'Hard hat off.', 18); }
      if (!awake || seq || broken) return;
      if (firstGo && Math.random() < 0.6) { // passed first time? He doesn't trust it
        run([{ n: 30, pose: 'peer', start: () => say('bot', 'Passed first time? Suspicious.', 26) }, { n: 24, pose: 'glance', start: () => say('bot', '...What did I miss?', 22) }]);
        later('kettle', "Don't question it.", 22, 5200);
        return;
      }
      if (build && stageOf() >= 3) robotHop = 10;
      react = { p: 'cheer', f: 0, n: 18 };
      say('bot', festive().xmas && Math.random() < 0.3 ? 'Jingle all the way!' : was ? pickNew(['Phew!', 'Green! Grand.', 'Knew it all along.']) : pickNew(['Grand.', 'Lovely.']), 20);
    },
    fail(m) {
      if (hotfix) hotFlare = t; // that's it flaring up again
      if (waitNerves('fail', m)) return;
      if (build) build.failed = true;
      if (++failStreak >= 3 && !hardHat) { hardHat = true; if (awake) later('bot', pickNew(['Right. Hard hat.', 'Third time. Hard hat on.']), 22, 4200); } // third failed run in a row
      testing = false;
      if (build) return; // a failing run blows the robot up instead (see broke)
      if (!awake) { for (let i = 0; i < 6; i++) parts.push({ x: 107 - i * 2, y: 64, dx: 1, dy: -0.8, l: 20, c: '#d8dde4', big: 1 }); return; }
      if (seq) return;
      react = { p: 'alarm', f: 0, n: 26 }; if (Math.random() < 0.4) say('bot', 'Och.', 16);
    },
    commit() { // a different moment: everything calms down, and he steps back to admire it
      if (!awake) return;
      workF = 0; calmUntil = t + 300;
      if (seq) return;
      if (build && !broken && wobbly) { run([{ n: 12, pose: 'stamp', start: () => say('bot', "Job's a good 'un.", 22) }, { n: 10, pose: 'admire' }]); return; } // smoking as it is... (the bang follows)
      if (build && !broken) run([{ n: 10, pose: 'stamp' }, { n: 30, pose: 'admire', start: () => { if (Math.random() < 0.5) say('bot', pickNew(['Look at that.', 'Coming along nicely.', 'Not bad, eh?']), 24); } }]);
      else react = { p: 'stamp', f: 0, n: 10 };
    },
    ship(m) {
      if (pendingTake && m.fromBench !== false) { settle(); seq = null; }
      if (mini) { outside.push({ t: m.robot, x: WX + WW - 6, v: -0.3, hop: 0 }); if (m.fromBench !== false) { build = null; } return; }
      const fromBench = !!build && m.fromBench !== false;
      // holding it up for a look when it's marked done: he stops looking and sends it off properly,
      // rather than it leaping out of his empty hand
      if (fromBench && seq && seq.steps[seq.i] && seq.steps[seq.i].pose === 'inspect') { seq = null; react = null; }
      crate = m.crate || crate;
      if (fromBench) {
        const label = build.label, gold = build.gold;
        build = null;
        mini = { t: m.robot, x: 84, y: 66, ph: awake && !seq ? -2 : -1, f: 0, tg: !!label, cel: pick(['hop', 'dance', 'flip', 'spin']), spin: false, gold: !!gold };
        if (awake && !seq) {
          const steps = [
            { n: 18, pose: 'windbot', start: () => { mini.spin = true; }, end: () => { mini.spin = false; mini.ph = -1; mini.f = 0; } },
            { n: 24, pose: 'cheer' },
            { n: 20, pose: 'wave', start: () => say('bot', 'Off you go, wee one!', 30) },
            { n: 10, pose: 'idle' },
          ];
          run(label && boardText ? steps.concat(boardSteps(boardText, true)) : steps);
        } else { boardText = ''; boardN = 0; }
      } else {
        mini = { t: m.robot, x: 26, y: 82, ph: 2, f: 0, tg: true };
      }
    },
    kettleAsk(m) { // a long stretch without a break: the kettle offers, then makes more and more of a fuss
      if (asked) return; asked = true; askAt = t;
      say('kettle', m && m.first ? 'Fancy a cuppa? Give me a tap when you want a break.' : pickNew(["That's a good while now. Cuppa?", 'Fancy a cuppa?']), 50);
    },
    breakTaken() { startBreak(true); },
  };

  function applyTicket(m) {
    pendingTake = null;
    build = { type: m.robot, prog: m.prog || 0, label: m.label || null, spike: !!m.spike };
    stitchedUntil = 0; // stitches belong to the robot that was merged, not the next one
    if (rival) { rival.t = build.type; rival.stage = stageOf(); } // mid-conflict on another ticket: the incoming one matches it
    benchHeat = 0; puff = 8;
  }
  // A new or resumed ticket: wipe any old one off the board, write the new one
  // up, then the robot appears on the bench.
  // If something interrupts him while he's writing a ticket up, finish taking it
  // on first, so the bench always matches what the extension thinks.
  function settle() { if (pendingTake) applyTicket(pendingTake); }
  function takeTicket(m, isNew) {
    boardBranch = null; boardBang = false; leaveAngel();
    if (build) { puff = 10; build = null; }
    pendingTake = m;
    if (!awake) { applyTicket(m); boardText = chalkText(m.label); boardN = layout(m.label).length; return; }
    seq = null; react = null;
    const steps = [];
    if (boardText) steps.push(...boardSteps(boardText, true, null, !!m.label)); // stay at the board if there's a new one to write
    if (m.label) steps.push(...boardSteps(m.label, false, () => {
      if (hotfix && hotUnsaid) { thisIsFine(chalkText(m.label) + '. This is fine.'); return; } // a hotfix ticket: no "Right."
      say('bot', (isNew ? 'Right. ' : 'Back to ') + chalkText(m.label) + '.', 30);
      if (!isNew) trickOrTreat();
    }));
    if (isNew) steps.push({ n: 14, pose: 'bin', end: () => { partCol = pick(PARTC); applyTicket(m); } });
    if (isNew && m.spike) steps.push(...spikeDisco(true)); // a spike: the disco goes into discovery
    else steps.push({ n: 2, pose: 'idle', end: () => applyTicket(m) });
    if (steps.length) run(steps); else if (isNew) swapTool();
  }
  // Past finishing time and you've stopped: he starts nodding off, jolting awake, more and more, and if you
  // still don't clock him off he falls asleep where he stands. Typing again brings him round.
  let nextNod = 0, nods = 0, windingDay = '';
  const DOZE = { start: 6000, asleep: 12000 }; // ten minutes still, then twenty
  function dozing() {
    if (!awake || act !== 0 || seq || react || rival || t % 10 || !ambientOk()) return;
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    if (mins < lateAfter) { nods = 0; return; }
    const still = (t - thinkSince) * rampMul;
    if (still < DOZE.start || t < nextNod) return;
    if (still >= DOZE.asleep) { // that's him
      say('bot', pickNew(['Night, then.', "I'll just... rest my...", 'Zzz...']), 28);
      setTimeout(() => { if (!awake) say('kettle', 'Wound right down, that one.', 28); }, 4500);
      run([{ n: 30, pose: 'droop' }, { n: 12, pose: 'droop', end: () => { awake = false; wind = 0; keySpin = 30; windSpeed = -0.12; nods = 0; nextDream = t + Math.floor(rnd(50, 300) / rampMul); post({ type: 'slept' }); } }]);
      return;
    }
    nods++;
    if (nods === 1 && windingDay !== d.toDateString()) { windingDay = d.toDateString(); later('kettle', "He's winding down.", 26, 2600); }
    const long = 20 + Math.min(4, nods) * 10;
    const line = nods < 3 ? pickNew(["I'm awake! I'm awake.", 'Just resting my eyes.', 'Wha-? I\'m up.']) : pickNew(['Can we not just go home?', 'Five more minutes...', "I'm not even here any more."]);
    run([{ n: long, pose: 'droop' }, { n: 8, pose: 'freeze', start: () => say('bot', line, 26) }, { n: 10, pose: 'idle' }]);
    nextNod = t + Math.floor(rnd(500, 900) / rampMul);
  }
  // End of the day: hang the tool up, a big stretch and yawn, then he slumps
  // and the key turns slowly backwards as he unwinds.
  function windDown(line) {
    site = null; cones = false; hardHat = false; failStreak = 0;
    settle();
    seq = null; react = null;
    if (!build) { boardText = ''; boardN = 0; }
    const X = toolX(held);
    say('bot', line, 30);
    run([
      { n: 14, pose: 'walk', from: ox, to: X },
      { n: 8, pose: 'sreach', dir: -1, end: () => { hasTool = false; } },
      { n: 14, pose: 'walk', from: X, to: 0 },
      ...(lamp ? [{ n: 10, pose: 'reachUp' }, { n: 6, pose: 'reachUp', end: () => { lamp = 0; } }, { n: 4, pose: 'idle' }] : []), // lights out
      { n: 22, pose: 'yawn', start: () => say('bot', '*yaaawn*', 20) },
      { n: 12, pose: 'droop', end: () => { awake = false; wind = 0; hasTool = true; keySpin = 30; windSpeed = -0.12; nextDream = t + Math.floor(rnd(50, 300) / rampMul); post({ type: 'slept' }); } },
    ]);
  }

  // Once a finished robot is out the door: a happy dance, or for a story, a disco
  function celebrate(ti) {
    if (!awake) return;
    if (seq || react) { pendingEvents.push({ name: 'celebrate', ti }); return; } // still wiping the board: dance after
    if (ti === 1) {
      discoT = 80; react = { p: 'dance', f: 0, n: 80 };
      if (Math.random() < 0.5) later('kettle', 'Who said disco is dead?', 30, 1500);
    } else react = { p: 'dance', f: 0, n: 30 };
  }
  // Spikes: a Saturday Night Fever point, up and down, under the mirror ball
  function spikeDisco(first) {
    return [
      { n: 4, pose: 'idle', start: () => { discoT = 80; } },
      { n: 50, pose: 'discopoint', each: (k) => { if (k === 14) say('bot', 'Putting the disco into discovery session.', 30); } }, // a beat of the pose and the mirror ball first; always this line, it's the joke
      { n: 6, pose: 'idle', start: () => { if (first || Math.random() < 0.5) later('kettle', first ? "It's a spike, not Saturday Night Fever." : pickNew(["It's a spike, not Saturday Night Fever.", 'Find anything yet?', 'Still discovering, then.', 'Is this the session?'], 'spikekettle'), 30, 400); } },
    ];
  }
  // the antenna as a mirror ball, and spots of light wheeling round the walls
  function disco() {
    if (discoT <= 0) return;
    discoT--;
    const fade = Math.min(1, discoT / 10, (80 - discoT) / 6);
    x.globalAlpha = 0.28 * fade; R(0, 0, 160, 100, '#140a28');
    const cols = ['#ffffff', '#9fe6ff', '#ff9ad5', '#fff4a0'];
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4 + t * 0.05, rad = 16 + (i * 37) % 54;
      const sx = 80 + ox + Math.cos(a) * rad * 1.5, sy = 42 + Math.sin(a) * rad * 0.6;
      x.globalAlpha = 0.8 * fade; R(sx - 1, sy, 4, 2, cols[i % 4]); R(sx, sy - 1, 2, 4, cols[i % 4]);
    }
    x.globalAlpha = 1;
  }
  // Waking him at an odd hour: the middle of the night (finishing time until 5am), or very early (5 till 7)
  // The first wake of the day, but it's gone half eleven: in a fluster, a bead of sweat.
  function lateStart() {
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    if (mins < 11 * 60 + 30 || oddHour()) return false;
    run([{ n: 40, pose: 'anxious', start: () => { say('bot', "Late start! I'm behind on all my arbitrary deadlines!", 32); later('kettle', 'Deep breaths.', 24, 3400); } }]);
    return true;
  }
  function oddHour() {
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    return mins < 5 * 60 || mins >= lateAfter ? 'late' : mins < 7 * 60 ? 'early' : '';
  }
  // The kettle's good morning depends on what it's like out (and what time it is)
  function morningKettle() {
    const odd = oddHour();
    if (odd === 'late') { say('kettle', pickNew(['Do you know what time it is?', 'At this hour?']), 40); return; }
    if (odd === 'early') { say('kettle', Math.random() < 0.25 ? 'Release day, is it?' : pickNew(['Early start, eh?', 'Up with the lark.']), 40); return; }
    const k = weather.kind, tc = weather.temp, month = new Date(nowMs()).getMonth(), summer = month >= 4 && month <= 8;
    const sing = (song) => { // the singing kettle: a song title, notes either side, and sometimes a wee boast after
      say('kettle', song, 34);
      for (let i = 0; i < 6; i++) setTimeout(() => parts.push({ x: pick([1, 19]), y: 22, dx: rnd(-0.3, 0.3), dy: -0.4, l: 22, note: 1, c: pick(['#f6c84c', '#ffffff']) }), i * 450);
      if (Math.random() < 0.4) later('kettle', "I'm the singing kettle!", 30, 4200);
    };
    if (weather.storm) say('kettle', pickNew(["Storm's a-coming.", 'Stay safe out there today.']), 40);
    else if (k === 'rain') { if (Math.random() < 0.5) sing('♪ Why does it always rain on me? ♪'); else say('kettle', 'Morning. Dreich out there.', 40); }
    else if (k === 'snow') { if (Math.random() < 0.6) sing('♪ Hmm-hmm-hmm... winter wonderland! ♪'); else say('kettle', pickNew(['Snow! Proper snow!', 'Morning. Wrap up, it’s snowing.']), 40); }
    else if (k === 'fog') say('kettle', pickNew(['Morning. Can’t see a thing out there.', 'Foggy one, eh?']), 40);
    else if (tc !== undefined && tc < 5) say('kettle', pickNew(["It's a chilly one today.", 'Baltic out there.']), 40);
    else if (k === 'clear' && tc !== undefined && (tc >= 20 || (summer && tc >= 17))) { if (Math.random() < 0.5) say('kettle', 'Taps aff weather!', 40); else sing('♪ Hmm-hmm... sun is shining! ♪'); }
    else if (k === 'clear') { if (Math.random() < 0.6) sing('♪ Hmm-hmm... sun is shining! ♪'); else say('kettle', pickNew(['Lovely day for it.', 'Morning! Look at that sky.']), 40); }
    else { const w = weekday(); say('kettle', w.mon ? pickNew(['Monday. Kettle’s on.', 'Morning. Monday, so be gentle.']) : w.fri ? pickNew(['Friday! Kettle’s on.', 'Morning. Last push of the week.']) : pickNew(['Morning.', 'Morning! Kettle’s on.', 'Another day, eh?']), 40); }
  }
  // Clocking off at an unusual time gets a comment from the kettle
  function clockOffRemark() {
    const d = new Date(nowMs()), mins = d.getHours() * 60 + d.getMinutes();
    let line = null;
    if (mins < 13 * 60) line = pickNew(['Half day, is it?', 'Skiving off?', 'Done already?']);
    else if (mins < coreEnd - 45) line = pickNew(['Oh, done so soon?', "Finishing at this time? You're stealing a living!"]);
    else if (mins >= lateAfter) line = pickNew(['About time.', 'Finally!']);
    else if (weekday().fri) line = pickNew(['Have a good weekend.', 'See you Monday.', 'Weekend! Even I get a rest.']);
    else if (Math.random() < 0.5) line = 'Winding down for the night, eh?';
    if (line) later('kettle', line, 32, 2200);
  }
  function marshmallow() {
    run([
      { n: 16, pose: 'walk', from: ox, to: -50, start: () => { hasTool = false; mallowK = 0; } },
      { n: 44, pose: 'stoast', dir: -1, each: (f) => { mallowK = Math.min(1.4, f / 30); } },
      { n: 16, pose: 'sfork', from: -50, to: 0 },
      { n: 22, pose: 'feat', start: () => say('bot', pickNew(["I definitely shouldn't be eating these.", 'So good. So bad for me.', 'Just the one.']), 34) },
      { n: 22, pose: 'glance', end: () => { hasTool = true; } },
    ]);
  }

  function idleTea() {
    run([
      { n: 16, pose: 'walk', from: 0, to: -50, start: () => { hasTool = false; } },
      { n: 8, pose: 'slift', dir: -1, end: () => { kHeld = true; } },
      { n: 24, pose: 'spour', dir: -1 },
      { n: 8, pose: 'slift', dir: -1, end: () => { kHeld = false; } },
      { n: 16, pose: 'walk', from: -50, to: 0, end: () => { hasTool = true; } },
    ]);
  }

  function startBreak(fromExtension) {
    if (!awake || seq) return;
    kb.style.opacity = 0; kT = 0; heldLine.kettle = null;
    run([
      { n: 16, pose: 'walk', from: 0, to: -50, start: () => { hasTool = false; say('bot', pickNew(['I definitely earned this.', "Don't mind if I do.", 'Tea first. Robots later.']), 24); } },
      { n: 8, pose: 'slift', dir: -1, end: () => { kHeld = true; } },
      { n: 30, pose: 'spour', dir: -1 },
      { n: 8, pose: 'slift', dir: -1, end: () => { kHeld = false; } },
      { n: 16, pose: 'walk', from: -50, to: 0 },
      { n: 22, pose: 'content', start: () => { say('bot', "Ahh. That's the stuff.", 30); later('kettle', pickNew(['Better?', 'Every last drop, eh?']), 25, 900); }, end: () => { hasTool = true; asked = false; askAt = null; } },
    ]);
    if (!fromExtension) post({ type: 'breakTaken' });
  }

  function quickWake() {
    if (awake || wakeT > 0) return;
    kb.style.opacity = 0; kT = 0; hintT = 0; heldLine.kettle = null;
    keySpin = 20; windSpeed = 1.1; wakeT = 20; wind = 3;
    say('bot', '*whirr* Eh? Right.', 20);
    post({ type: 'wound' });
  }

  const MUMBLES = ['*snrk*', 'Five more minutes…', 'Mmmf.', 'Just resting my eyes.', '*whirr*… no.', 'Is it morning already?', 'Are you winding me up?'];
  const NUDGES = ['Give it another turn.', "He's a heavy sleeper, that one.", 'Go on, once more.', 'Nearly there.'];
  const MORNINGS = ['Right then.', 'Morning.', 'Aye, aye.', 'Up and at it.', 'Where was I?'];
  function windUp() {
    if (awake || wakeT > 0 || keySpin > 0) return;
    wind++;
    kb.style.opacity = 0; kT = 0; hintT = 0; heldLine.kettle = null;
    if (wind >= windsNeeded) {
      keySpin = 24; windSpeed = 1.1; wakeT = 24; post({ type: 'wound' });
      return;
    }
    keySpin = 10 + wind * 4; windSpeed = 0.25 * wind;
    if (Math.random() < 0.6) say('bot', pickNew(MUMBLES), 18);
    else if (Math.random() < 0.6) setTimeout(() => {
      if (awake) return;
      say('kettle', pickNew(NUDGES), 24);
    }, 700);
  }

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    switch (m.type) {
      case 'tally': gotTally(m.counts); break;
      case 'backToWork': backToWork(true); break;
      case 'goldNext': goldNext = true; break;
      case 'daydream': forceThink = m.what; nextDaydream = t; break;
      case 'init':
        awake = !!m.awake; wind = 0; seen = !!m.seen;
        if (!awake) nextDream = t + Math.floor(rnd(50, 300) / rampMul);
        if (m.scots !== undefined) scots = !!m.scots;
        if (m.talk) talkMul = TALK[m.talk] || 1;
        if (m.textSize && m.textSize !== textSize) { textSize = m.textSize; fit(); }
        windsNeeded = pick([1, 2, 2, 3]); hintT = m.clockedOff ? 0 : seen ? 30 : 200; // no good morning after you've clocked off
        build = m.build ? { type: m.build.type, prog: m.build.prog, label: m.build.label || null } : null;
        crate = m.crate || []; pendingEvents = []; pendingTake = null; broken = !!m.broken;
        boardBranch = m.flagBranch || m.baseBranch || null; boardBang = !!m.flagBranch; angel = null;
        hotfix = !!m.hotfix; hotAt = t - 700; // already on a hotfix after a reload: embers, no fuss
        if (boardBang && boardBranch && /^(main|master)$/i.test(boardBranch)) startAngel(true); // already on main: it's simply there
        boardText = boardWant(); boardN = layout(boardText).length;
        outside = (m.outside || []).slice(-5).map((ti, i) => ({ t: ti, x: WX + 4 + i * 7, v: (i % 2 ? 0.3 : -0.3), hop: 0 }));
        if (m.weather) weather = m.weather;
        if (m.sun) sun = m.sun;
        dk = daylight(nowMs()); phase = dayPhase(nowMs());
        if (m.welcome && !welcoming()) welcomeDue = true;
        break;
      case 'welcome': if (!welcoming()) welcomeDue = true; break;
      case 'activity': if (act === 0 && m.level >= 1 && t - thinkSince > 1800) backToWork(false); // after three minutes or more of thinking
        if (!awake && !wakeT && m.level >= 1) quickWake(); // you've started work: he wakes up (or you can wind him first, as a ritual)
        if (m.level === 0 && act !== 0) thinkSince = t;
        if (m.level === 0 && act !== 0) { nextDaydream = t + Math.floor(rnd(150, 250) / rampMul); firstThink = true; } act = m.level; away = !!m.away; heat = m.heat || 0; break; // first wander about a minute into thinking
      case 'progress': if (build) build.prog = m.prog; break;
      case 'weather': weather = m.weather; break;
      case 'voice': scots = !!m.scots; break;
      case 'textSize': textSize = m.size; fit(); break;
      case 'talk': talkMul = TALK[m.level] || 1; break;
      case 'rampSpeed': rampMul = Math.max(1, +m.mul || 1); if (!awake) nextDream = t + Math.floor(rnd(50, 300) / rampMul); break;
      case 'clock': clockOffset = m.offset || 0; dk = daylight(nowMs()); phase = dayPhase(nowMs()); break;
      case 'hours': if (m.coreEnd >= 0) coreEnd = m.coreEnd; if (m.lateAfter >= 0) lateAfter = m.lateAfter; break;
      case 'visible': visible = !!m.on; break;
      case 'sleigh': sleighPast(true); break;
      case 'day': dayOverride = m.what || null; if (m.what) try { const sv = (vscode.getState && vscode.getState()) || {}; delete sv.dayHello; vscode.setState && vscode.setState(sv); } catch (e) { /* fine */ } break;
      case 'festive': festiveOverride = m.what || null; if (m.what === 'newyear' && awake) maybeNewYear(); if (m.what === 'santa') festiveChecked = false; if (HOLI_PREVIEW[m.what] && awake) holiHello(festive().holi); break;
      case 'motion': motion = m.mode || 'auto'; c.style.visibility = ''; break;
      case 'sun': sun = m.sun; dk = daylight(nowMs()); phase = dayPhase(nowMs()); break;
      case 'event':
        if (!awake && m.wake && events[m.name]) { pendingEvents.push(m); quickWake(); break; }
        if (events[m.name]) { ambientQuietUntil = Math.max(ambientQuietUntil, t + 150); events[m.name](m); }
        break;
    }
  });

  // things you can click show it: a pointer, and a tooltip saying what they do
  c.addEventListener('mousemove', (e) => {
    const r = c.getBoundingClientRect(), cx = ((e.clientX - r.left) / r.width) * 160, cy = ((e.clientY - r.top) / r.height) * 100;
    const what = tally ? 'Put the tally away' : overBoard(cx, cy) ? "Today's tally" : !awake ? (cx > 60 && cx < 130 && cy > 18 && cy < 70 ? 'Wind him up to start the day' : '') : overKettle(cx, cy) ? 'Tea break' : overClock(cx, cy) ? 'Clock off' : '';
    c.style.cursor = what ? 'pointer' : ''; if (c.title !== what) c.title = what;
  });
  c.addEventListener('click', (e) => {
    const r = c.getBoundingClientRect();
    const cx = ((e.clientX - r.left) / r.width) * 160, cy = ((e.clientY - r.top) / r.height) * 100;
    if (tally) { closeTally(); return; }
    if (overBoard(cx, cy)) { openTally(); return; }
    if (!awake) { if (cx > 60 && cx < 130 && cy > 18 && cy < 70) windUp(); return; }
    if (overKettle(cx, cy)) { startBreak(false); return; }
    if (overClock(cx, cy)) { post({ type: 'clockOffClicked' }); return; }
    if (cx > 60 + ox && cx < 108 + ox && cy > 12 && cy < 66 && !seq && !react) react = { p: 'dance', f: 0, n: 30 };
  });


  // ---------- today's tally: click the blackboard ----------
  // The whole panel becomes the blackboard, with today chalked up as it happens: what got done, in tally marks, and
  // a sign-off. Celebrating, not measuring: no targets, no yesterday, nothing to beat. Click anywhere to put it away.
  let tally = null; // { counts, at, signoff } while it's up
  const TALLY_ROWS = [['shipped', 'ROBOTS SHIPPED'], ['commits', 'COMMITS'], ['pushes', 'PUSHES'], ['testsPassed', 'TEST RUNS PASSED'], ['buildsPassed', 'BUILDS PASSED'], ['fixed', 'THINGS FIXED'], ['teas', 'CUPS OF TEA']];
  const SIGNOFFS = ['SO MUCH VALUE ADDED', 'KPIS THE HOUSE DOWN BOOTS', 'SYNERGY: ACHIEVED', 'SHAREHOLDERS DELIGHTED', 'IDEAS IDEATED! ACTIONS ACTIONED!', 'NEW STATUS: THOUGHT LEADER', 'NEW STATUS: OFFICE LEGEND', 'MOVED THE NEEDLE. BOTH WAYS.', 'CIRCLED BACK. TOUCHED BASE.'];
  const overBoard = (cx, cy) => cx >= BOARD.x - 1 && cx <= BOARD.x + BOARD.w + 1 && cy >= BOARD.y - 1 && cy <= BOARD.y + BOARD.h + 2;
  function openTally() { tally = { counts: null, at: t, signoff: null }; post({ type: 'tallyAsk' }); [bb, kb, mb, rb].forEach((el) => { el.style.visibility = 'hidden'; }); }
  function closeTally() {
    const corporate = tally && tally.signoff && tally.counts && Object.keys(tally.counts).length;
    tally = null; [bb, kb, mb, rb].forEach((el) => { el.style.visibility = ''; });
    if (corporate && Math.random() < 0.4) later('kettle', pickNew(['Corporate shill.', 'Frame that, will you.', 'Put that on your CV.'], 'tallykettle'), 26, 500);
  }
  function gotTally(counts) {
    if (!tally) return;
    tally.counts = counts || {}; tally.at = t;
    const any = TALLY_ROWS.some(([k]) => tally.counts[k] > 0);
    tally.signoff = any ? pickNew(SIGNOFFS, 'signoff') : 'A QUIET ONE. THAT IS ALLOWED.';
  }
  function tallyMarks(n, sx, sy) { // chalk tally marks, in fives: four down and one across
    const groups = Math.floor(n / 5), rest = n % 5;
    let px = sx;
    for (let g = 0; g < groups; g++) { for (let i = 0; i < 4; i++) R(px + i * 2, sy, 1, 5, '#e8e6dc'); for (let i = 0; i < 9; i++) R(px - 1 + i, sy + 4 - Math.floor(i / 2), 1, 1, '#e8e6dc'); px += 11; }
    for (let i = 0; i < rest; i++) R(px + i * 2, sy, 1, 5, '#e8e6dc');
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tally) closeTally(); });
  function overlays() {
    drawWelcome();
    if (!tally) return;
    overlaysTally();
  }
  function overlaysTally() {
    const CH = '#e8e6dc', DIM = '#a8b0a8';
    // the board, edge to edge, in its wooden frame
    R(0, 0, 160, 100, '#6a4630'); R(3, 3, 154, 94, '#2f3a33'); R(3, 3, 154, 1, '#26302a');
    R(3, 96, 154, 1, '#7a5236');
    // a chalk cross in the top corner, to put it away (clicking anywhere does too)
    for (let i = 0; i < 7; i++) { R(145 + i, 7 + i, 1, 1, CH); R(151 - i, 7 + i, 1, 1, CH); if (i % 3 === 0) { R(146 + i, 7 + i, 1, 1, DIM); R(150 - i, 8 + i, 1, 1, DIM); } }
    if (!tally.counts) { chalk('...', 74, 46, DIM); return; }
    // chalked up a few letters a tick, top to bottom, as if he's writing it now
    let budget = calm() ? 9999 : (t - tally.at) * 3;
    const write = (text, sx, sy, col) => { if (budget <= 0) return false; const s2 = text.slice(0, budget); budget -= text.length; chalk(s2, sx, sy, col); return budget > 0; };
    const d = new Date(nowMs()), DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], MONS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const head = 'TODAY  ' + DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONS[d.getMonth()];
    if (!write(head, 80 - Math.floor(textW(head.length) / 2), 8, CH)) return;
    R(80 - Math.floor(textW(head.length) / 2), 14, textW(head.length), 1, DIM); // underlined
    const rows = TALLY_ROWS.filter(([k]) => tally.counts[k] > 0);
    let y = 20;
    for (const [k, label] of rows) {
      if (!write(label, 12, y, CH)) return;
      const n = tally.counts[k];
      if (n <= 15) tallyMarks(n, 84, y); else write(String(n), 84, y, CH);
      y += 9;
    }
    if (!rows.length) y = 40;
    // a wee chalk doodle of him in the corner, grinning
    { const dx = 128, dy = 22, L2 = (a, b2, w2, h2) => R(dx + a, dy + b2, w2, h2, DIM);
      L2(6, 0, 1, 4); L2(5, -1, 3, 1); L2(0, 4, 13, 1); L2(0, 4, 1, 10); L2(12, 4, 1, 10); L2(0, 13, 13, 1); // antenna, head
      L2(3, 7, 2, 2); L2(8, 7, 2, 2); L2(3, 10, 1, 1); L2(4, 11, 5, 1); L2(9, 10, 1, 1); // eyes, grin
      L2(-2, 15, 17, 1); L2(-2, 15, 1, 12); L2(14, 15, 1, 12); L2(4, 19, 5, 1); L2(4, 19, 1, 4); L2(8, 19, 1, 4); L2(4, 22, 5, 1); } // body, chest hatch
    // the sign-off, in the same white chalk; a long one goes over two lines (at its colon, or the middle space)
    const so = tally.signoff;
    let lines = [so];
    if (textW(so.length) > 140) { const at = so.indexOf(': ') > 0 ? so.indexOf(': ') + 1 : so.lastIndexOf(' ', Math.floor(so.length / 2)); lines = [so.slice(0, at).trim(), so.slice(at).trim()]; }
    let sy = lines.length > 1 ? Math.min(Math.max(y + 2, 78), 82) : Math.max(y + 4, 82);
    for (const ln of lines) {
      const w = textW(ln.length), sx = 80 - Math.floor(w / 2);
      if (!write(ln, sx, sy, CH)) return;
      if (ln === lines[lines.length - 1]) { R(sx, sy + 6, w, 1, CH); R(sx + 2, sy + 8, w - 4, 1, DIM); } // underlined twice. He means it.
      sy += 7;
    }
  }

  // speech text: grows with the panel, within limits; the textSize setting picks the band
  const TEXT_SIZES = { small: [2.6, 9, 14], medium: [3.2, 11, 17], large: [3.8, 13, 20] };
  let textSize = 'medium';
  // For the test suite only (test/chaos.py sets window.__tockTest before loading): a read-only look at his state.
  if (window.__tockTest) { window.__tockTest.kettleAt = (f) => { asked = true; askAt = t - f; }; window.__tockTest.kettle = () => ({ t, askAt, asked, stage: kettleStage() }); window.__tockTest.pose = (p, n) => run([{ n: n || 40, pose: p }]); window.__tockTest.say = (who, txt, dur) => say(who, txt, dur); window.__tockTest.douse = (by) => startDouse(by); window.__tockTest.fest = () => ({ fe: festive(), dk, calm: calm(), bursts: bursts.length }); } // jump the kettle's fuss on (tests only)
  if (window.__tockTest) window.__tockTest.peek = () => ({ t, awake, pose, seq: seq ? seq.id : 0, react: !!react, rival: rival ? { t: rival.t, stage: rival.stage } : null, stage: stageOf(), type: build ? build.type : null, orb: orbAt >= 0 && t - orbAt < ORB, build: !!build, pendingTake: !!pendingTake, mini: !!mini, ox, queued: pendingEvents.length });
  function fit() {
    // Size to whatever holds the scene: the whole panel in VS Code, a box on the preview page.
    const holder = wrap.parentElement || document.body;
    const s = Math.min((holder.clientWidth || window.innerWidth) / 160, (holder.clientHeight || window.innerHeight) / 100);
    wrap.style.width = 160 * s + 'px';
    wrap.style.height = 100 * s + 'px';
    const [k, lo, hi] = TEXT_SIZES[textSize] || TEXT_SIZES.medium;
    const fs = Math.max(lo, Math.min(hi, Math.round(s * k))) + 'px';
    bb.style.fontSize = fs; kb.style.fontSize = fs;
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver && wrap.parentElement) new ResizeObserver(fit).observe(wrap.parentElement);
  fit();

  // Only drawn while you can see him: when the panel's hidden behind another tab or VS Code is minimised, the
  // frames stop (and everything picks up where it was when he's back in view). Saves battery for nothing lost.
  let visible = true, snapped = -1e9, snapSaid = -1e9;
  const still = document.createElement('canvas'); still.width = 160; still.height = 100; still.id = 'still';
  still.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:none;pointer-events:none;image-rendering:pixelated';
  wrap.insertBefore(still, c.nextSibling);
  // Everything moves on one step per frame, so if the timer comes late (the machine busy with a build, power
  // saving, the window half behind something) he'd go into slow motion. Instead, a late frame catches up the
  // steps it missed, a few at a time, and he keeps proper pace. Hidden time isn't caught up: he waits.
  let lastFrame = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (!visible || document.hidden) { lastFrame = now; return; }
    let due = Math.round((now - lastFrame) / 100);
    if (due > 8) { due = 8; lastFrame = now; } else { due = Math.max(1, due); lastFrame = Math.min(now, lastFrame + due * 100); }
    for (let i = 0; i < due; i++) draw();
    // Still: show a snapshot that updates every couple of seconds, or a moment after someone starts talking
    const st = motionMode() === 'still';
    still.style.display = st ? 'block' : 'none';
    if (st && (t - snapped >= 25 || (lastSaidAt !== snapSaid && t - lastSaidAt === 3))) { still.getContext('2d').drawImage(c, 0, 0); snapped = t; snapSaid = lastSaidAt; }
  }, 100);
  draw();
  post({ type: 'ready' });
})();
