"""Chaos test: load the preview harness headless, wind Tock up, then fire random events at random
moments and check he never breaks. Not shipped; run with `python3 test/chaos.py [runs] [actions]`.
Seed 0 is scripted rather than random: it replays things that have broken him before.

What it checks, all the time:
  - no JavaScript errors on the page
  - he never stays in the same sequence for more than 45 seconds, or one reaction for more than 30
  - a ticket he's taking on always ends up on the bench (no half-taken tickets)
  - he's never left standing away from the bench with nothing to do
And at the end of each run: once things go quiet, a brand new ticket still gets written up.
"""
import os, random, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = 'file://' + os.path.join(HERE, 'harness', 'index.html')
CHROME = os.environ.get('CHROME', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome')
TICK = 10  # scene ticks per second
EVENTS = ['agent', 'forge', 'commit', 'push', 'testStart', 'pass', 'fail', 'notMine', 'broke', 'fixed', 'conflict', 'conflictResolved', 'conflictAborted', 'merged', 'pulled', 'installStart', 'installOk', 'installBad']
MOMENTS = ['cogitate', 'tocktock', 'dancer', 'rule', 'button', 'selfie', 'phone', 'nod', 'affirm', 'mutter', 'kettle', 'backToWork']


def run_once(browser, seed, actions):
    rnd = random.Random(seed)
    pg = browser.new_page(viewport={'width': rnd.choice([420, 700, 900]), 'height': 1400})
    errors, problems = [], []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script('window.__tockTest = { said: [] };')
    pg.goto(PAGE)
    pg.wait_for_timeout(800)
    peek = lambda: pg.evaluate('window.__tockTest.peek()')
    box = pg.locator('#w').bounding_box()
    for _ in range(5):  # wind him up
        if peek()['awake']:
            break
        pg.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.34)
        pg.wait_for_timeout(2000)
    if not peek()['awake']:
        return [f'seed {seed}: never woke up'], errors

    tickets = [0]
    seq_since = react_since = taking_since = loose_since = None
    last_seq = [0]
    done_log = []

    def new_ticket():
        tickets[0] += 1
        name = f'T-{seed}-{tickets[0]}'
        if pg.is_visible('#b-pick'):
            pg.select_option('#b-pick', '__new')
        if not pg.is_visible('#b-id'):  # the bar is showing something else (editing a ticket, say): skip it this time
            return name
        pg.fill('#b-id', name)
        pg.click('#b-new button[type=submit]')
        return name

    def check(label):
        nonlocal seq_since, react_since, taking_since, loose_since
        s = peek()
        t = s['t']
        seq_since = (seq_since if seq_since is not None and s['seq'] == last_seq[0] else t) if s['seq'] else None
        last_seq[0] = s['seq']
        react_since = (react_since if react_since is not None else t) if s['react'] else None
        taking_since = (taking_since if taking_since is not None else t) if s['pendingTake'] and not s['build'] else None
        if (s.get('rival') or s.get('orb')) and not any(x in ('conflict',) for x in done_log):
            problems.append(f'seed {seed}: an incoming robot or merge orb with no merge conflict (after {label}; state {s})')
            return False
        idle_away = s['awake'] and not s['seq'] and not s['react'] and s['ox'] != 0 and s['pose'] not in ('window',)
        loose_since = (loose_since if loose_since is not None else t) if idle_away else None
        for since, what in ((seq_since, 'stuck in one sequence'), (react_since, 'stuck in one reaction'),
                            (taking_since, 'ticket never reached the bench'), (loose_since, 'left standing away from the bench')):
            if since is not None and t - since > (45 if what.startswith('stuck in one seq') else 30) * TICK:
                problems.append(f'seed {seed}: {what} for {(t - since) // TICK}s (after {label}; state {s})')
                return False
        return True

    new_ticket()
    if seed == 0:  # scripted: the things that have broken him before, on purpose
        pg.wait_for_timeout(9000)
        for label, act in [('second ticket', new_ticket), ('agent mid write-up', lambda: pg.click('[data-e="agent"]')),
                           ('push mid write-up', lambda: pg.click('[data-e="push"]'))]:
            act(); done_log.append(label); pg.wait_for_timeout(1200)
        for _ in range(80):  # then watch him for 40 seconds
            pg.wait_for_timeout(500)
            if not check(done_log[-1]):
                break
        actions = 0
    for i in range(actions):
        r = rnd.random()
        if r < 0.55:
            ev = rnd.choice(EVENTS); label = ev
            pg.click(f'[data-e="{ev}"]')
        elif r < 0.65:
            label = 'activity'; pg.click(f'[data-a="{rnd.randint(0, 3)}"]')
        elif r < 0.75:
            label = 'thinking moment'
            pg.select_option('#dd-what', rnd.choice(MOMENTS)); pg.click('#dd-go')
        elif r < 0.83:
            label = 'new ticket'; new_ticket()
        elif r < 0.89 and pg.is_visible('#b-done'):
            label = 'done'; pg.click('#b-done')
        elif r < 0.94:
            done = pg.evaluate("[...document.querySelectorAll('#b-pick optgroup[label=Done] option')].map(o => o.value)")
            if done:
                label = 'recall'
                if rnd.random() < 0.5:
                    pg.click('#goldnext')
                pg.select_option('#b-pick', rnd.choice(done))
            else:
                label = 'push'; pg.click('[data-e="push"]')
        else:
            label = rnd.choice(['voice', 'tsize', 'weather', 'mallow'])
            pg.click('#' + label)
        done_log.append(label)
        # sometimes rapid fire, sometimes let things play out
        wait = rnd.choice([150, 300, 600, 1200, 2500, 4000])
        for _ in range(max(1, wait // 500)):
            pg.wait_for_timeout(min(wait, 500))
            if not check(label):
                break
        if problems or errors:
            break

    if not problems and not errors:
        # let everything settle, then he should still take on a new ticket
        for _ in range(90):
            pg.wait_for_timeout(500)
            s = peek()
            if not s['seq'] and not s['react'] and not s['queued']:
                break
            if not check('settling'):
                break
        if not problems:
            before = pg.evaluate('window.__tockTest.said.length')
            new_ticket()
            ok = False
            for _ in range(60):
                pg.wait_for_timeout(500)
                said = pg.evaluate(f'window.__tockTest.said.slice({before}).map(x => x[2])')
                s = peek()
                if s['build'] and not s['pendingTake'] and any(x.startswith('Right.') for x in said):
                    ok = True
                    break
            if not ok:
                problems.append(f'seed {seed}: a new ticket at the end was never written up and put on the bench (state {peek()})')
    pg.close()
    return problems, [f'seed {seed}: {e}' for e in errors]


def main():
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    actions = int(sys.argv[2]) if len(sys.argv) > 2 else 60
    seeds = [int(x) for x in os.environ.get('SEEDS', '').split(',') if x] or [0] + list(range(1, runs + 1))
    all_problems = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME)
        for seed in seeds:
            problems, errors = run_once(browser, seed, actions)
            status = 'ok' if not problems and not errors else 'FAIL'
            print(f'  chaos seed {seed}: {status}')
            for m in problems + errors:
                print('    ' + m)
            all_problems += problems + errors
        browser.close()
    sys.exit(1 if all_problems else 0)


if __name__ == '__main__':
    main()
