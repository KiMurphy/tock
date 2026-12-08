# Changelog

## 0.5.15

- On main or master he works on main's robot, even with no ticket on the go (he used to just potter about). Holding it up for a close look, he picks up main's robot rather than yours from the crate. No furnace trips while main has the bench.
- Dropped "We can't all be main."
- When he switches the lamp on in the evening, the kettle sometimes says "Let there be light." (or he says it helps to see what he's doing), and he doesn't drift straight into a daydream.

## 0.5.14

- Main's robot keeps the bench for as long as you're editing on main or master; your robot waits in the crate and comes back out when you leave. Start a ticket from the bar while there and he takes it that you're working on main on purpose: main goes back up and doesn't come down again until you've left and come back.
- "Branching is for losers." now gets "OMG. So cool." from the kettle.
- Installs are recognised with flags before the command too, like `pnpm --filter web add zod` or `pnpm -r install`.

## 0.5.13

- Main's robot now lands on the bench (yours shuffles along to make room). Once it's said its piece the glory fades, it's just a robot, and he works on it a while before it lights up again and goes back up. The kettle thinks it's beautiful, and then that it's a bit edgy.

## 0.5.12

- Editing on main or master: once he's chalked it up, the main branch descends from the ceiling in a shaft of light (gold, winged, haloed, to angelic music) and says a few words before going back up.
- The chalk M no longer looks like an H.

## 0.5.11

- A branch switch, pull or stash no longer looks like an AI agent when VS Code's git view is slow to notice it (for example, when you switch branch outside VS Code). He watches git's own files for that now.

## 0.5.10

- Editing on develop, main or master: he rubs the ticket off the board and chalks up the branch with a "!", and the kettle may ask who needs a branching strategy. Only once you start editing there, since checking it out to pull or branch off is normal. The robot keeps building, and the ticket goes back up when you switch to another branch.
- An AI agent's run ends as soon as you start typing again, and otherwise 15 seconds after its last change (was 40). Writing into an open file doesn't count as you typing.

## 0.5.9

- Installs get their own moment: parcels arrive at the door and pile up while it runs. He unpacks them when it's done, and the top one bursts if it fails. `npx playwright install` and `pip install pytest` count as installs, not test runs.
- Test runs and installs no longer look like an AI agent. Files they write (Playwright's `test-results/` and `playwright-report/`, coverage, caches) are ignored, and so is anything changing while one is running.
- Several test runs at once (in different terminals) get one lot of nerves and one result, once the last has finished.

## 0.5.8

- When he and the kettle would talk over each other in a narrow panel, the second one now waits until the first has finished, then says it. Speech bubbles no longer jump about mid-sentence. In a wide panel they can still talk at once, side by side.

## 0.5.7

- His thinking mutters share one memory, so the line he opens a thinking spell with doesn't come straight back a minute later.

## 0.5.6

- He doesn't repeat himself so soon. Each set of lines and thinking-time antics remembers what came up lately, so nothing comes round again until about half the others have had a turn. This survives reloading the window.

## 0.5.5

- An AI agent counts as finished 40 seconds after its last change (was 3 minutes); he stops, puffing steam, and gets his breath back. If it starts again soon after, he just carries on.
- Sometimes when he says he always wanted to be a dancer, he does the robot.

## 0.5.4

- The robot's speech bubble follows the robot when he picks it up or carries it.
- If your place can't be found, he offers the city from your computer's time zone instead, or asks how he should talk.

## 0.5.3

- During a merge conflict: no daydreams; the robots only bicker while you're not typing, and while you type he just works.
- The robots' speech bubbles have tails pointing at whichever one is talking.

## 0.5.2

- Fixed a phantom merge conflict: an incoming robot could appear on its own just after the panel opened.
- Conflicts already there when VS Code opens aren't treated as new.
- The incoming robot keeps pace with yours as you work.
- Panel icon is now his wind-up key.

## 0.5.1

- A **Chattiness** setting (quiet, normal, chatty) for how often he talks, daydreams and sleep-talks unprompted. New users get the chatty version for their first day.
- Starting work wakes him up, so winding his key is a morning ritual you can do rather than one you have to.
- Merge conflicts: usually git's merge happens in a glowing orb on the bench and comes out as two robots (now and then, the incoming one just wanders in). They argue and butt heads until you resolve it (squashed into one, half in each colour and stitched down the middle, which heals over a minute or so) or abandon the merge (it walks out, or gets swept into the bin if it's too unfinished to walk). He hates conflict.
- Merges and pulls no longer count as your commits.
- No 'broken' reactions to conflict markers while a merge is in progress.

## 0.5.0

- Asks where you are on first run (or any time with **Tock: Set your location…**), so the weather, daylight and his voice follow your town or city.
- "HAL-lo, World!"
- The cog is up and turning when he puts the cog in cogitating.

## 0.4.8

- Renamed from The Workshop to Tock the Tinkerer, with a new icon. Settings moved to `tock.*`; old `workshop.*` settings still work.
- A brass cog turns on his antenna while he thinks.
- Signal beats: he transmits when you push, and picks up a signal when an AI agent starts editing (the kettle suspects a git stash).
- Speech bubbles have tails, and a **Text size** setting (small, medium, large).
- Scottish or plain dialogue, picked from your location or set outright.
- New lines: getting back to work after a long think, comeback pairs and the occasional gold-plating, furnace quips, cogitating, TockTock, wind-up merchant.
- Glue, tape and gold shine stay on the robot when he picks it up.
- Fixed him freezing at the board when an agent or push arrived mid write-up.

## 0.4.7 and earlier

Private builds as The Workshop.
