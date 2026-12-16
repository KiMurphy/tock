// The test suite. Not shipped: packaging only takes package.json, extension.js, media/, README and LICENSE.
//   node test/run.js           extension checks, then the chaos test (needs Python + Playwright)
//   node test/run.js --quick   extension checks only
//
// Each host/*.js script loads extension.js against a fake VS Code and prints what happened;
// here we check that output for the lines that prove the behaviour is right.
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const expect = {
  branchflag: ['checkout develop: develop\n', 'edit on develop: develop, develop!\n', 'then main: develop, develop!, main, main!\n', 'back to the ticket: develop, develop!, main, main!, back\n', 'ticket from the bar on main, then editing: nothing', 'hotfix events: true, false', 'second repo on develop, editing yours: nothing', 'editing just after done: stays done', 'editing a while after done: reopened'],
  kinds: ['npm run build=build', 'npm: build=build', 'tsc --watch=null', 'vite build=build', 'vite=serve', 'npm start=serve', 'npm test=test', 'npm ci && npm run build=build', 'cargo run=serve', 'npm install=install', 'git status=null', 'python manage.py runserver=serve', 'npm run dev:test=serve', 'npm run serial-build=build', 'pnpm -r build=build', 'yarn workspace web build=build', 'npm run bundle=build', 'npm run build:watch=null', 'npm rebuild=null', 'build task Serial=build', 'cmake --build build=build', 'bundle install=install', 'git checkout build-fix=null', 'NODE_ENV=test npm start=serve', 'npm run start:mock=serve', 'npm run mock=serve', 'vite --mode test=serve', 'npm run build:test=build', 'npm run test:e2e=test', 'npx vitest=test', 'npx json-server db.json=serve', 'gradle test=test', 'notes: cleanup,,essay,'],
  donecheck: ['first Done with tests and build failing: doneCheck(tests+build)', 'Done again: doneCheck(tests+build),ship', 'all clear: ship'],
  tally: ['tally: buildsPassed=1 shipped=1 teas=1 testsPassed=1'],
  holidays: ['2026-12-09=hanukkah6', '2027-01-25=burns', '2027-02-05=lunar(Saturday):Goat', '2027-03-25=easter', '2027-03-30=-', '2027-05-14=eidadha(Sunday)', '2027-10-29=diwali+halloween(Sunday)', '2027-11-05=bonfire', '2027-11-30=standrew', '2027-12-27=hanukkah4', '2027-06-01=-', '2033-01-03=eidfitr', '2033-12-23=hanukkah8+eidfitr', '2036-01-01=hanukkah8', '2035-02-08=lunar:Rabbit', '2034-11-10=diwali', '2032-03-22=eidadha', '2032-11-27=hanukkah1'],
  crash: ['node=yes', 'promise=yes', 'java=yes', 'python=yes', 'rust=yes', 'go=yes', 'vite=yes', 'webpack=yes', 'fine1=no', 'fine2=no', 'fine3=no', 'fine4=no'],
  report: ['opens: a new GitHub issue', 'has versions: true', 'has the log: true', 'fits a link: true'],
  installs: ['after one of two runs: testStart\n', 'two test runs: testStart, fail', 'installs: installStart, installDone(ok), installStart, installDone(failed)', 'agent seen: no', '"npx playwright install" started: parcels arriving'],
  agent: ['agent writing in the open file: still on', 'you typing: ended', 'a checkout git reported late: no agent', 'agent events: true', 'activity levels sent: 1,3', 'Activity: in the zone'],
  clockoff: ['panel reopened after clocking off: awake false | clockedOff true', 'next day: clockedOff false'],
  commit: ['New ticket STORY-1', 'the robot is now about 17% built', 'the robot is now about 31% built'],
  edit: ['dropdown: PGT-5546 · Subtask | PGT-7000 · Bug | current PGT-7000', 'now Bug, a beetle-bot (bug)', 'events: branchFlag,startWork,branchFlag,startWork,restore,restore,retype'],
  errors: ['paused 15s+: wobble', 'still there 45s later: wobble,wobble', 'syntax error fixed: wobble,wobble,steady', 'starts to wobble', 'starts to spark', 'robot settles'],
  files: ['BUG-1 (1 pts): after you edit 1 file 67% built, after an agent edits 13 files 100% built', 'STORY-2 (13 pts): after you edit 1 file 5% built, after an agent edits 13 files 55% built'],
  merge: ['conflicts already there when VS Code opened: nothing', 'your commit: commit', 'clean merge: merged', "pull of a teammate's commit: merged(pull)", 'conflict starts: conflict', 'one file sorted: nothing', 'resolved and committed: conflictResolved', 'another, resolved before committing: conflict,conflictResolved', 'another, then git merge --abort: conflict,conflictAborted', 'your commit again (email in other case): commit'],
  talk: ['first day, normal: chatty', 'after a day, normal: normal', 'set to quiet: quiet', 'set to chatty: chatty', 'first day, set to quiet: quiet'],
  pair: ['dropdown: PGT-5546 · Subtask | PGT-7000 · Story | current PGT-7000'],
  push: ['pull: 1 pushed, 1 nudges', 'push from a terminal: 2 pushed, 2 nudges', 'he asks if the ticket is done'],
  recall: ['done list (newest first, max 5): A-6,A-5,A-4,A-3,A-2', 'event: recall prog 0.8 | current A-4 | done now A-6,A-5,A-3,A-2'],
  settings: ['New ticket 4750: Bug', 'New ticket 4800: User Story', 'Edited 4521: now Bug', 'about 5h of work (L)'],
  tests: ['"npm test" started: nervous waiting', '"npm test" failed (exit 1)', '"npm test" passed'],
  place: ['pick: Leeds (England, United Kingdom) | Leeds (Alabama, United States)', "now in Leeds. He'll keep the Scots to himself.", 'saved: 53.7965 -1.5478', 'second start asks: nothing', "now in Inverness. He'll speak Scots, being local.", 'How should he talk? | unchanged 57.4791', "warn: Couldn't look that up", 'already set by hand, asks: nothing', 'now in New York. He\'ll keep the Scots to himself. | 40.7143 -74.006', 'How should he talk? | dialogue plain'],
  rename: ['Glasgow, old workshop.dialogue plain: plain', 'then tock.dialogue scottish: Scottish'],
  voice: ['Glasgow: Scottish', 'London: plain', 'London, set to scottish: Scottish', 'Glasgow, set to plain: plain'],
  whose: ['which you\'ve been working on): the robot blows up', 'which you haven\'t touched and were already failing: not yours', 'newly failing: tests/test_tariffs.py', "couldn't tell which tests failed"],
};

let failed = 0;
const ok = (name) => console.log(`  ok    ${name}`);
const bad = (name, why) => { failed++; console.log(`  FAIL  ${name}\n        ${why.split('\n').join('\n        ')}`); };

console.log('Syntax');
for (const f of ['extension.js', 'media/scene.js', 'media/bar.js']) {
  const r = spawnSync(process.execPath, ['--check', path.join(root, f)], { encoding: 'utf8' });
  r.status === 0 ? ok(f) : bad(f, r.stderr.trim());
}
try { JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); ok('package.json'); } catch (e) { bad('package.json', e.message); }

console.log('Extension (fake VS Code)');
for (const [name, lines] of Object.entries(expect)) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'host', name + '.js')], { encoding: 'utf8', timeout: 120000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const missing = lines.filter((l) => !out.includes(l));
  if (r.status !== 0) bad(name, `exited ${r.status}\n${out.trim().split('\n').slice(-6).join('\n')}`);
  else if (missing.length) bad(name, 'missing: ' + missing.join(' / '));
  else ok(name);
}

if (!process.argv.includes('--quick')) {
  console.log('Scene (chaos test in a headless browser)');
  const r = spawnSync('python3', [path.join(__dirname, 'chaos.py'), ...(process.env.CHAOS_ARGS || '3 60').split(' ')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30 * 60000 });
  process.stdout.write((r.stdout || '').split('\n').filter((l) => l.trim()).map((l) => l + '\n').join(''));
  if (r.status !== 0) { failed++; if (!r.stdout) console.log(`  FAIL  chaos test did not run: ${(r.stderr || '').trim().split('\n').slice(-3).join(' | ')}`); }
}

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
