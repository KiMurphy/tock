# Tock the Tinkerer

![The trailer: Tock winds up ("HAL-lo, World!"); builds robots while you code ("I'm knackered."); celebrates every launch ("It's alive!"); industry-leading quality control ("Job's a good 'un.", then bang); so much value added (the robot walks out the door); 100% hand-crafted ("No AI was used in the making of this." / "Emmmm.....")](https://raw.githubusercontent.com/KiMurphy/tock/main/images/trailer.gif)

**A wind-up tinkerer who works when you do.**

Tock lives in a wee pixel-art workshop in your VS Code panel. Start a ticket and he chalks it up on the board and starts building it a robot. As you code, commit, run tests and merge, he reacts. Finish the ticket and the robot walks out the door to join the others outside.

He doesn't score you, track you or tell you to be more productive. He's company.

## Why have a robot in your panel?

- **Long tickets feel like progress.** The robot comes together piece by piece as you work, so a three-day story has something to show for day one.
- **The small wins get a moment.** A commit gets a stamp and a proud look. Green tests get a cheer.
- **The annoying bits get a laugh.** Failing tests blow the robot up (he patches it together when he thinks nobody's looking). A merge conflict leaves two robots on the bench, arguing.
- **He keeps half an eye on you.** After a long stretch the kettle starts steaming and offers a cuppa. Work late and it has opinions.

## A few of his moments

| | |
|---|---|
| ![Two robots on the bench, one saying "I'm what develop wants."](https://raw.githubusercontent.com/KiMurphy/tock/main/images/conflict.png) | ![The robot in pieces with smoke rising, Tock throwing his hands up: "Och!"](https://raw.githubusercontent.com/KiMurphy/tock/main/images/tests-fail.png) |
| **Merge conflicts:** your robot and the incoming version, arguing until you sort it | **Failing tests:** kaboom. He'll have it back together in no time |
| ![Tock with a brass cog turning on his antenna: "...thinking, planning, definitely not procrastinating..."](https://raw.githubusercontent.com/KiMurphy/tock/main/images/thinking.png) | ![Snow falling outside the workshop window](https://raw.githubusercontent.com/KiMurphy/tock/main/images/snow.png) |
| **Thinking:** the cog turns, and his mind wanders | **Your weather:** the real weather and daylight where you are, in his window |

## Getting started

1. Install Tock: search "Tock" in the Extensions view, or get him from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kimurphy.tock-the-tinkerer). On Cursor, Windsurf, VSCodium or another VS Code fork, he's on [Open VSX](https://open-vsx.org/extension/kimurphy/tock-the-tinkerer).
2. Open the bottom panel (`Ctrl+J`, or `Cmd+J` on a Mac) and click the **Tock** tab. Drag the panel taller if he looks small.
3. Tell him where you are when he asks, for the weather in his window.
4. Start working. Type a ticket ID into the bar under the workshop, or check out a branch with one in its name (like `feat/ABC-123-new-meter`) and he picks it up himself.

He starts each day asleep at the bench. Start working and he wakes up, or wind the key on his back if you like a morning ritual. At the end of the day, click the clock on the wall and he winds down for the night. From your wind-down time it glows, so you'll spot it. Forget, and once it's past your finishing time and you've stopped, he starts nodding off, and eventually falls asleep by himself.

## Fits how you work

- **Tickets from your branch names**, Jira-style by default. Azure DevOps numbers, t-shirt sizes and your own ticket types are a few settings away (see below).
- **Tests from wherever you run them**, in the terminal or as a task. He only blows up over failures in code you've touched; someone else's broken test gets a shrug.
- **Git from anywhere:** commits, pushes, merges and conflicts, whether from VS Code, the terminal or another tool.
- **Installs:** `npm install`, `pip install`, `npx playwright install` and the like bring parcels to the door. He unpacks them when it's done, and one bursts if it fails.
- **Builds and running your app:** `npm run build`, `tsc`, cargo, dotnet, Gradle and friends get a site inspection; starting your app (`npm run dev`, `npm start`, test and mock modes included) gets a reaction of its own.
- **AI agents:** when lots of files change that you weren't typing in, his antenna picks up the signal and he gets to work. (The kettle suspects you just applied a stash.)
- **Quiet or chatty:** if he talks too much, or not enough, there's a setting.

Everything stays on your machine apart from the weather (more under Privacy below).

---

## What he reacts to

| In VS Code | In the workshop |
|---|---|
| Editing | Thinking → pottering (slow tinkering, muttering, picking up parts) → working (tools, feeding parts, the loupe, trips to the furnace, steam and oily sweat) → in the zone after about 5 minutes of steady work, or a minute of very heavy editing |
| An AI agent changing files (several files changing on disk that you weren't typing in, not counting while tests or installs are running, or their output folders) | He stops dead and picks up a signal on his antenna, then goes straight to hard work, or the zone for a big batch, until 15 seconds after the last change or as soon as you start typing again; each file moves the robot on, and he has opinions about it (the kettle suspects you just applied a stash) |
| A commit | A stamp, then a calm moment to admire the robot (a commit also ends an agent burst) |
| A merge conflict (git has conflicted files) | Git's merge happens in a glowing orb on the bench and comes out as two robots: yours and the incoming version. They argue and butt heads while he sweats over it. Resolve it and he squashes them into one, stitched down the middle; abandon the merge and the incoming one leaves (or gets swept into the bin, sulking) |
| A clean merge, or pulling the team's work | A quick word, and no progress on your robot: it isn't your work |
| A push (from anywhere) | He transmits it from his antenna, asks if it's done, the robot says it can't wait to get outside, and the **Done** button pulses for a minute |
| New errors on lines you've changed, still there 15 seconds after you stop typing | The robot blows up and stays in bits until the errors are gone; then he quietly fixes it (tape, glue, a speed rebuild, or one he made earlier) and hopes nobody saw |
| A test run starting (in VS Code's terminal, or a test task) | Nervous waiting while the robot paces the bench |
| Tests passing | The robot hops, he cheers |
| Tests failing in files you've worked on, or newly failing | The robot blows up, then he patches it up straight away for the next run |
| Tests failing, but only ones you haven't touched that were already failing | "It wisnae me!" The robot's fine |
| Several test runs at once (in different terminals) | One lot of nerves, and one result once the last finishes: a fail if any of them failed |
| An install (npm, pnpm, yarn, bun, pip, poetry, uv, `playwright install`, cargo, go, dotnet restore, bundle, composer, brew) | Parcels arrive at the door and pile up while it runs; he unpacks them when it finishes. If it fails, the top one bursts |
| Your app falling over while it runs (an uncaught exception, a stack trace, a panic, the debugger stopping on an exception) | Bang. He patches it up |
| A build | Hard hat, hi-vis and a clipboard while the robot gets inspected. If it fails, health and safety get involved until a build passes |
| Starting your app | You'll see |
| Clicking **Done** while your tests, the last build or your code are still failing | He checks in first, and the kettle says what's up. Click **Done anyway** and off it goes |
| Clicking the blackboard | Today's tally: what got done, chalked up, with a sign-off. Click anywhere to put it away |
| Editing on a ticket's branch again after marking it done (review changes, say) | The robot comes back in through the door and the ticket goes back up |
| Deleting a ticket's branch locally | That robot leaves |
| December | A wee bit Christmassy: tinsel, a tree on the window sill, a star on his antenna, a Santa hat on the kettle. From the Monday of the week before Christmas week he's Santa, and the kettle's his elf |
| Hogmanay evening; your first session of the new year | Fireworks out the window; then a proper New Year moment when you wind him up |
| Days out through the year: Burns Night, Lunar New Year, Easter, the Eids, Halloween, Diwali, Bonfire Night, St Andrew's Day, Hanukkah | Something on the window sill, sometimes a costume, and a word from him and the kettle. If one falls at the weekend, he marks it on the Friday |
| Monday mornings and Fridays | He has thoughts. So does the kettle, especially about Friday deploys |
| A branch with "hotfix" in its name | The workshop is a wee bit on fire. He says this is fine; the kettle disagrees. It settles to embers after a minute, flares up if a test fails, and gets put out when you leave the branch |
| Editing on develop, main or master | He rubs the ticket off the board and chalks up the branch with a "!". The kettle may ask who needs a branching strategy. On main or master, the main branch's own robot descends from the ceiling to say a few words, and takes the bench while your robot waits in the crate. It goes back up when you leave main. If you start a ticket from the bar while on one of these branches, he takes that as working there on purpose (a repo where everyone works on main, say) and leaves the board and bench to your ticket. The robot keeps building, and the ticket goes back up when you switch to another branch |
| A long stretch without a break | The kettle steams more and more, then offers a cuppa. Click the kettle to take it. Ignore it and it boils, rattles, whistles, then sulks for a while before trying again |
| Wind-down time (4pm by default) | He mentions it's nearly time to call it a day, and the clock on the wall starts to glow: click it to clock off |
| Finishing time (5:30pm by default), and you've stopped | He nods off and jolts awake, grumpier each time, and after about 20 minutes falls asleep by himself. Start typing and he comes round |
| A while thinking | His mind wanders: thinking noises, affirmations, nodding off, doomscrolling, selfies, buttons he shouldn't press, and whatever's in his chest hatch. Spikes get their own moment |
| The real weather (Glasgow by default) | Weather in the window |

Errors only count if they're new since you started editing that file and sit on or next to a line you changed, so old problems in a file don't set him off. Type-checker complaints (TypeScript type errors, Pylance/Pyright/mypy type rules) are ignored unless you turn off **Ignore Type Errors** in settings.

Click him for a wee dance.

### Tickets in detail

Use the bar under the scene: type your ticket ID, pick the kind of job (Story, Bug, Subtask, Spike or Chore: each builds a different robot), optionally the story points, and press **Start**. How fast the robot comes together depends on three things, each scaled to the size of the job: time spent working (a bug is quicker than a story), commits (each moves it on by its share), and files changed (each new file you or an agent change on the ticket moves it on by its share, so a one-point bug is nearly built after a file or two). Story points, if you give them, set all three. He walks to the blackboard, picks up the chalk and writes the ID up, then starts building. It stays on the bench whatever branch you're on (on develop, main or master he chalks the branch up instead once you start editing, as a reminder).

Press **Done** when the ticket's finished: he winds the robot's key, it celebrates and heads out the door, and he has a dance (a story gets a disco). The **Working on** dropdown lets you switch between tickets exactly as you left them (the others wait in the crate by the furnace), and **New robot…** starts another. Your last five finished tickets are listed under **Done**: pick one to reopen it, and that robot comes back in through the door. **Edit** corrects the current ticket's kind of job or points.

If a branch name contains an ID in the common letters-dash-numbers shape (for example `feat/ABC-123-meters`), checking it out starts or resumes that ticket automatically: `feat/` makes a story, `fix/` a bug, `chore/` a chore, `spike/` a spike. A branch without an ID leaves the bench alone, unless you started a ticket from the bar while on it: then the two are paired and checking that branch out brings the ticket back.

## Seeing what he noticed

**View → Output**, then pick **Tock** from the dropdown. Every branch change, commit, test result, error, activity change and break is logged there, so if he didn't react to something you can see why.

## Settings

Search "Tock" in Settings: how chatty he is (quiet, normal or chatty; chatty for your first day either way unless you pick quiet), speech bubble text size, how much moves (it follows your system's reduce-motion setting; calm keeps him working without the flicker and flash, still updates the picture every couple of seconds), Scottish or plain dialogue, build hours for each kind of job and per story point, location for weather and daylight, break length, your wind-down and finishing times, which terminal commands count as tests or installs, which branches count as "main", and whether type errors count.

### Setting it up for your team

The defaults suit Jira with `feat/` and `fix/` branches. Four settings change that (easiest in `settings.json`):

- **Ticket Pattern**: how ticket IDs look, as a regular expression. Default `[A-Z][A-Z0-9]+-\\d+` (`ABC-123`). For GitHub issue numbers in branch names like `feature/123-new-meter`, use `\\d+`.
- **Ticket Types**: your kinds of job, in the order the bar shows them (the first is the default), each building one of the five robots: `story`, `bug`, `subtask`, `spike` or `chore`.
- **Branch Prefixes**: which kind of job a branch is from how its name starts. Map each prefix to a robot or to one of your ticket type names.
- **Points**: your estimating scale. Numbers for story points, `"S=2"`-style labels for t-shirt sizes, or empty if you don't estimate.

For example, an Azure DevOps team using t-shirt sizes:

```json
"tock.ticketPattern": "\\d+",
"tock.ticketTypes": [
  { "name": "User Story", "robot": "story" },
  { "name": "Task", "robot": "subtask" },
  { "name": "Bug", "robot": "bug" }
],
"tock.branchPrefixes": { "feature": "User Story", "bugfix": "Bug", "hotfix": "Bug" },
"tock.points": ["S=2", "M=3", "L=5", "XL=8"]
```

## Privacy

Everything stays on your machine. He watches edits, errors, git, the terminal output of test commands and file changes locally, and keeps his state in VS Code's own storage. The only network requests go to open-meteo.com: the weather, with the latitude and longitude from settings, and, when you set your location, the place name you type, to look up where it is.

## Known limits

- Terminal test results need VS Code's shell integration, which is on by default for bash, zsh, PowerShell and fish.
- Weather comes from open-meteo.com. If your network blocks it, he assumes rain and works out sunset from your latitude.
- The type-error filter knows TypeScript/JavaScript and Python's type checkers. In other languages every new error on your lines counts.

## Credits

Made by Ki Murphy. If I've made your day a wee bit better, you can [buy me a coffee](https://ko-fi.com/kimurphy).

Weather data by [Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its free API is for non-commercial use.

Found a bug or got an idea? Run **Tock: Report a problem** (from his menu or the Command Palette) to open an issue with the details filled in, or [open one yourself](https://github.com/KiMurphy/tock/issues).

## How it's built

- `extension.js` runs in VS Code. It watches edits, errors, git, the terminal and the weather, and decides what's happening.
- `media/scene.js` runs in the webview panel. It only draws, and reacts to messages from `extension.js`.
- `media/bar.js` is the ticket bar under the scene.

To work on it: open this folder in VS Code and press F5. A second VS Code window opens with the extension running, and edits take effect when you reload that window.

## Tests (not shipped)

`node test/run.js` runs the whole suite: a syntax check, the extension's logic against a fake VS Code, and a chaos test that throws random events at the scene in a headless browser (needs Python and Playwright). `node test/run.js --quick` skips the browser part.
