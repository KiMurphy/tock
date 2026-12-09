// Tock — the slim ticket bar under the scene.
// With nothing on the go it shows the new-ticket form. Once there's work in
// progress it shows a "working on" dropdown of your unfinished tickets (pick
// one to switch to it, exactly as you left it), with "New robot…" at the end.
// It shares scene.js's connection to the extension (a webview can only open
// that connection once).
(function () {
  const post = (m) => (window.__workshopPost ? window.__workshopPost(m) : null);
  const bar = document.getElementById('bar');
  if (!bar) return;

  bar.innerHTML = `
    <form id="b-new" class="b-row" novalidate>
      <input id="b-id" type="text" placeholder="Your ticket ID" maxlength="20" aria-label="Your ticket ID" autocomplete="off" spellcheck="false">
      <select id="b-type" aria-label="Kind of job"></select>
      <select id="b-pts" aria-label="Size (optional)" title="Size (optional). Leave as Pts to go by the kind of job."></select>
      <button type="submit" class="b-btn">Start</button>
      <button type="button" class="b-btn b-sec" id="b-cancel" hidden>Cancel</button>
      <span id="b-err" class="b-err" role="alert"></span>
    </form>
    <div id="b-on" class="b-row" hidden>
      <label class="b-label" for="b-pick">Working on</label>
      <select id="b-pick" aria-label="Working on"></select>
      <button type="button" class="b-btn b-sec" id="b-edit">Edit</button>
      <button type="button" class="b-btn" id="b-done">Done</button>
    </div>
    <form id="b-ed" class="b-row" hidden novalidate>
      <span class="b-label">Edit <strong id="b-ed-id"></strong></span>
      <select id="b-ed-type" aria-label="Kind of job"></select>
      <select id="b-ed-pts" aria-label="Size (optional)"></select>
      <button type="submit" class="b-btn">Save</button>
      <button type="button" class="b-btn b-sec" id="b-ed-cancel">Cancel</button>
    </form>
    <div id="b-sleep" class="b-row b-hint" hidden>Asleep. Click the key on his back to start the day.</div>
    <span id="b-tip" class="b-hint b-tip" hidden title="Tip: click the kettle for a tea break, and the clock on the wall to clock off.">Tip: click the kettle for a tea break, the clock to clock off.</span>`;

  const $ = (id) => document.getElementById(id);
  let state = { current: null, tickets: [], done: [], awake: false, tip: false };

  // Kinds of job and the points scale come from settings (these are the defaults until they arrive)
  let config = { kinds: [{ name: 'Story', robot: 1 }, { name: 'Bug', robot: 0 }, { name: 'Subtask', robot: 5 }, { name: 'Spike', robot: 3 }, { name: 'Chore', robot: 4 }],
    points: [1, 2, 3, 5, 8, 13].map((v) => ({ label: String(v), value: v })) };
  let configKey = '';
  function applyConfig() {
    const key = JSON.stringify(config);
    if (key === configKey) return;
    configKey = key;
    const opt = (v, t) => { const el = document.createElement('option'); el.value = v; el.textContent = t; return el; };
    ['b-type', 'b-ed-type'].forEach((id) => { const was = $(id).value; $(id).replaceChildren(...config.kinds.map((k, i) => opt(String(i), k.name))); if (was && +was < config.kinds.length) $(id).value = was; });
    ['b-pts', 'b-ed-pts'].forEach((id) => {
      $(id).replaceChildren(opt('', 'Pts'), ...config.points.map((p) => opt(String(p.value), p.label)));
      $(id).hidden = config.points.length === 0; // no estimating, no box
    });
  }
  applyConfig();
  let newMode = false, editMode = false;

  function render() {
    const asleep = !state.awake;
    const hasWork = state.tickets.length > 0 || state.done.length > 0;
    const showNew = !asleep && (!hasWork || newMode);
    const showEdit = !asleep && !showNew && editMode && !!state.current;
    $('b-sleep').hidden = !asleep;
    $('b-new').hidden = !showNew;
    $('b-ed').hidden = !showEdit;
    $('b-on').hidden = asleep || showNew || showEdit;
    $('b-edit').hidden = !state.current;
    $('b-tip').hidden = asleep || !state.tip; // first day only, until you've used both
    $('b-cancel').hidden = !(newMode && hasWork);
    $('b-done').hidden = !state.current;
    $('b-done').textContent = checkedFor && checkedFor === state.current ? 'Done anyway' : 'Done';

    // the "working on" list: current first, then the rest, then New robot…
    const pick = $('b-pick');
    if (document.activeElement !== pick) {
      const opts = [];
      if (!state.current) editMode = false;
      if (!state.current) opts.push({ v: '', t: 'Pick up a ticket…', disabled: true });
      const sorted = state.tickets.slice().sort((a, b) => (a.id === state.current ? -1 : b.id === state.current ? 1 : 0));
      sorted.forEach((k) => opts.push({ v: k.id, t: `${k.label} · ${k.type}` }));
      const mk = (o) => { const el = document.createElement('option'); el.value = o.v; el.textContent = o.t; if (o.disabled) el.disabled = true; return el; };
      const els = opts.map(mk);
      // recently finished tickets: pick one to reopen it, and the robot comes back in
      if (state.done.length) {
        const g = document.createElement('optgroup'); g.label = 'Done';
        state.done.forEach((k) => g.appendChild(mk({ v: k.id, t: `${k.label} · ${k.type}` })));
        els.push(g);
      }
      els.push(mk({ v: '__new', t: 'New robot…' }));
      pick.replaceChildren(...els);
      pick.value = state.current || '';
    }
  }

  $('b-new').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('b-id').value.trim();
    if (!/^\S{1,20}$/.test(id)) { $('b-err').textContent = id ? 'No spaces, up to 20 characters' : 'Enter your ticket ID'; $('b-id').focus(); return; }
    $('b-err').textContent = '';
    const pts = parseFloat($('b-pts').value), kind = +$('b-type').value;
    post({ type: 'startTicket', id, kind, robot: (config.kinds[kind] || config.kinds[0]).robot, points: pts > 0 ? pts : null });
    $('b-id').value = ''; $('b-pts').value = '';
    newMode = false;
    render();
  });
  $('b-id').addEventListener('input', () => { $('b-err').textContent = ''; });
  $('b-cancel').onclick = () => { newMode = false; $('b-err').textContent = ''; render(); };
  $('b-pick').addEventListener('change', () => {
    const v = $('b-pick').value;
    if (v === '__new') { newMode = true; render(); $('b-id').focus(); return; }
    if (v && v !== state.current) post({ type: 'switchTo', id: v });
    $('b-pick').blur();
  });
  let nudgeT = 0;
  let checkedFor = null; // the ticket he's already checked in about: Done now means done
  $('b-done').onclick = () => { $('b-done').classList.remove('nudge'); post({ type: 'ticketDone' }); };
  // correct a ticket's kind of job or points (e.g. a branch guessed Story, it's really a 1-point bug)
  $('b-edit').onclick = () => {
    const k = state.tickets.find((x) => x.id === state.current);
    if (!k) return;
    $('b-ed-id').textContent = k.label;
    $('b-ed-type').value = String(k.kind !== undefined ? k.kind : Math.max(0, config.kinds.findIndex((x) => x.robot === k.robot)));
    $('b-ed-pts').value = k.points ? String(k.points) : '';
    editMode = true; render(); $('b-ed-type').focus();
  };
  $('b-ed').addEventListener('submit', (e) => {
    e.preventDefault();
    const pts = parseFloat($('b-ed-pts').value), kind = +$('b-ed-type').value;
    post({ type: 'editTicket', id: state.current, kind, robot: (config.kinds[kind] || config.kinds[0]).robot, points: pts > 0 ? pts : null });
    editMode = false; render();
  });
  $('b-ed-cancel').onclick = () => { editMode = false; render(); };

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'nudgeDone') { // just pushed: the Done button pulses for a minute in case it is
      const d = $('b-done'); d.classList.add('nudge'); clearTimeout(nudgeT); nudgeT = setTimeout(() => d.classList.remove('nudge'), 60000);
      return;
    }
    if (m.type === 'doneChecked') { checkedFor = m.id; render(); return; }
    if (m.type !== 'ticketState') return;
    state = { current: m.current || null, tickets: m.tickets || [], done: m.done || [], awake: !!m.awake, tip: !!m.tip };
    if (Array.isArray(m.kinds) && m.kinds.length) { config = { kinds: m.kinds, points: Array.isArray(m.points) ? m.points : config.points }; applyConfig(); }
    if (m.lastKind !== undefined && document.activeElement !== $('b-type') && !newMode) $('b-type').value = String(m.lastKind);
    render();
  });

  render();
})();
