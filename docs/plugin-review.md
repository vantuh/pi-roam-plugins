# Review of our plugins

Written on 2026-12-30, about commit `e0c2716` and Pi Roam 1.12.0. **A working paper: an item is deleted when it is done
or decided, and the file when it is empty.**

Four questions, asked of each of the 26 plugins (about 25,500 lines without tests and docs): does it do one job, could
it be simpler, does Pi do it by now, and does its README tell what it is for? The measure is the [plugin
guide](plugin-guide.md).

- **tried** means that we ran it; **read** means seen in the code alone. A guess says so. Line counts of a fix are
  estimates.
- `kanban` and `team` are being changed right now, so here it is only about their jobs, not their lines.
- Paths that start with `plugins/`, and `docs/sessions.md`, are Pi's, in `node_modules/@earendil-works/pi-roam/`.

[What to do first](#what-to-do-first) · [To decide](#to-decide) · [Overview](#overview) · [More than one
job](#more-than-one-job) · [Ideas for merging](#ideas-for-merging) · [Per plugin](#per-plugin)

## What to do first

By use for you against effort. The first seven need no decision.

1. **The microphone can stay on.** Press the mic twice quickly, or leave the chat right after pressing, and it records
   with no button to stop it. Tried. About 8 lines: [dictation](#dictation).
2. **Take Bing out of the search.** It is asked when DuckDuckGo refuses or is over its budget, and answers most queries
   with nothing or with nonsense, which agents take for the truth. Exa alone would stand behind DuckDuckGo then, and it
   answers well. Tried. 75 lines less: [web-search](#web-search).
3. **One mistake in a small plugin takes the whole app off the screen.** Fourteen plugins stand in Pi's views without
   our own safety net. About 40 lines: [the safety net](#the-safety-net).
4. **A side-by-side edit can open the wrong line.** Tried. About 5 lines: [side-diff](#side-diff).
5. **"Finished" isn't always true.** It also says so of a run you stopped, and the phone then stays silent. About 20
   lines: [finished](#finished).
6. **Interrupt doesn't say that it waits, or that it failed.** About 15 lines: [send-modes](#send-modes).
7. **Naming a session reads the whole chat again after every run,** also when the name was settled long ago. The fix
   takes about 6 lines; two more steps make the plugin 175 lines smaller: [auto-session-name](#auto-session-name).
8. **Pi shows by now what `context` shows,** and more. Up to 740 lines less, after a [decision](#to-decide):
   [context](#context).
9. **`limits` has two looks and two sources of sign-ins.** One of each would do: about 590 lines less, after a
   [decision](#to-decide): [limits](#limits).
10. **Three plugins about the panes of a session are one job,** and share code already. After a [decision](#to-decide):
    [the panes](#the-panes-three-into-one).

Already in work, so not in this list: on the kanban board an agent's edit can be overwritten and a draft can be lost.

## To decide

What only the owner knows. The first option is our pick.

| Question | Options |
| --- | --- |
| 1. Merge the three plugins about a session's panes? | **a)** yes, into `panes-as-tabs`; **b)** no, but share the code they have twice; **c)** leave them |
| 2. Merge the small fixes? | **a)** no, only list them together in the root README; **b)** yes, `unread` and `follow-fix`; **c)** yes, all four |
| 3. `context`: do you look at it, and at what? | **a)** delete it, with a button that opens Pi's pane; **b)** delete it whole; **c)** keep it, and fix its figure |
| 4. `limits`: rings or composer meter? | **a)** rings alone; **b)** meter alone; **c)** both stay. What each gives is under [limits](#limits) |
| 5. `limits`: do you still use `pi` in a terminal, beside Pi Roam? | **a)** no: read Pi's own logins only; **b)** yes: both stay |
| 6. The dashboard of `projects`: do you open it? | **a)** yes: it stays; **b)** no: delete it, about 770 lines |
| 7. `team`: do you use feature branches with merge requests? | **a)** yes: it stays; **b)** no: delete that part, over 156 lines |
| 8. `kanban`: do you attach files to tasks? | **a)** yes: it stays; **b)** no: delete that part, about 620 lines |
| 9. A terminal that ended is closed with its output, also after an error and when an agent opened it | **a)** those two stay open, if the page tells them apart; **b)** always closed, as now |
| 10. When does your phone stay quiet as a run ends? | **a)** while you are at any page of Pi, as the toast tells you there; **b)** only while you look at that session, as now |

For 6 to 8 our pick is only a guess at what you use.

## Overview

"Lines" are without tests and docs.

### Look

| Plugin, lines | Its job | Verdict and why |
| --- | --- | --- |
| [theme](#theme), 1425 | Catppuccin colours and a calmer page | **simplify:** each palette stands there twice |
| [footer](#footer), 139 | Puts the row under the composer in order | **keep:** Pi has no other way to place these pieces |
| [side-diff](#side-diff), 480 | An edit in Steps with old and new side by side | **simplify:** wrong links, copied words that have drifted |
| [no-share](#no-share), 43 | Hides Share and Invite | **keep:** hide two rows properly |

### Finding your way

| Plugin, lines | Its job | Verdict and why |
| --- | --- | --- |
| [projects](#projects), 2181 | Shows the project you are in and takes you to any other | **simplify; delete the dashboard?** Four jobs in one |
| [unread](#unread), 76 | A new session's first answer is unread too | **keep:** Pi leaves it out on purpose |
| [auto-session-name](#auto-session-name), 431 | Names a session by what it was about | **simplify:** 175 lines too many |
| [panes-as-tabs](#panes-as-tabs), 257 | Terminals, Steps and Changes at full width | **merge? takes in the next two** |
| [terminal-keys](#terminal-keys), 217 | A key into the terminal and back | **merge? into panes-as-tabs** |
| [changes-key](#changes-key), 144 | A key into the changes and back | **merge? into panes-as-tabs** |
| [rail-keys](#rail-keys), 257 | Arrow keys through the sidebar's sessions | **keep:** another place, no shared code |

### Working with agents

| Plugin, lines | Its job | Verdict and why |
| --- | --- | --- |
| [kanban](#kanban), 2876 | A board that people and agents share | **keep:** no part of it works alone |
| [team](#team), 6238 | Hands work to other sessions and lands it after your yes | **keep whole:** decided on 2026-12-29, and nothing speaks strongly against it |
| [send-modes](#send-modes), 294 | Steer, queue or interrupt, in sight beside Send | **keep:** Interrupt needs repair |
| [dictation](#dictation), 1264 | Speech into text on your machine | **keep:** fix the microphone |
| [read-aloud](#read-aloud), 1351 | Reads an answer to you | **keep:** only its safety net is missing |
| [branch](#branch), 644 | Shows and switches the git branch | **keep:** Pi can't switch it |
| [web-search](#web-search), 1952 | Lets agents search the web and read pages | **simplify:** without Bing |
| [bash-timeout](#bash-timeout), 552 | Stops an agent's command that hangs | **keep:** Pi has no limit of its own |
| [follow-fix](#follow-fix), 110 | Keeps the chat at its end | **keep for now:** Pi 1.12.0 still needs it, tried |

### Knowing what goes on

| Plugin, lines | Its job | Verdict and why |
| --- | --- | --- |
| [limits](#limits), 2194 | How much of your subscriptions is used | **simplify:** two looks, two sources of sign-ins |
| [context](#context), 779 | What takes up the context window | **delete?** Pi's Session Info shows more |
| [speed](#speed), 89 | Tokens per second of the last answer | **keep:** the smallest there can be |
| [finished](#finished), 335 | A chime and a toast in an open page | **keep:** decide from the run's own outcome |
| [push](#push), 1066 | A notification on your devices | **simplify a little:** and say when sending fails |
| [pwa-sign-in](#pwa-sign-in), 82 | Sign in to Pi on an iPhone's Home Screen | **keep:** Pi's signed-out page has no such field |

## More than one job

A second job is one that you could want, or turn off, alone.

### projects: four jobs

| Job | Where | Lines |
| --- | --- | --- |
| The current project at the top of the sidebar, and the search over all | `current.tsx`, `switcher.tsx`, `search.ts` | about 640 |
| Colour, letters and counts on a project's row | `colors.ts`, `letters.ts`, `project-row.tsx`, `counts.ts` | about 280 |
| The amber number on a session that waits for you | `asking.tsx`, `waiting.ts` | about 160 |
| The dashboard, with its tile on Home | `dashboard.tsx`, `overview.ts`, `still.ts` | about 770 |

- **What ties them:** all four read one list of every project and session, held once for the page (`lists.ts`), and draw
  the same coloured tile. `team` takes six files from here, the amber number among them.
- **To split the dashboard** gains a switch for it and costs a second read of that list. While it is closed it draws
  nothing, so nobody would notice the split. The question is rather **whether you use it**. Only there you see failed
  sessions of every project, and which session is meant; the rest the switcher's list and Pi's Inbox have too.
- **To split the amber number** would make `team` depend on one more plugin. Not worth it.
- **Our advice:** don't split. Keep or delete the dashboard.

### The panes: each has a second job

- `terminal-keys`: the key, and closing a terminal that ended together with its tab (`terminal-exit.ts`, 78 lines).
- `changes-key`: the key, and opening Changes side by side (`split-changes.ts`, 27 lines).
- `panes-as-tabs`: the tabs, Escape out of Steps (`steps-escape.ts`, 38 lines), and code that the other two and `team`
  use (`back-to-chat.ts`, `area.ts`).

Seen together they are one job: *the panes of a session, one at a time at full width, with a way in and back.* See [the
idea to merge them](#the-panes-three-into-one).

### limits: showing, and spending a reset

- **Showing** what is used is the plugin. It has two looks, of which one shows at a time: the rings (about 440 lines)
  and the composer meter (about 440).
- **Spending a limit reset** (`resets.tsx`, `spends.ts` and parts of four other files, about 300 lines) is another
  matter: it changes something at Anthropic, and can't be undone.
- Both live on the same reading and the same sign-ins, so a split would copy more than it frees. **Our advice:** don't
  split; drop one look.

### follow-fix: two fixes

Going to the end at your own send (`web.tsx`), and not letting go of it after a slip of the finger
(`accidental-wheel.ts`). Both keep the chat at its end and both go when Pi does it, each on its own day. The test checks
them apart. Good as it is.

### Looks like more, but is one job

- **team.** One session hands work to others, and it lands after your yes. It holds many parts: the lasting session,
  tasks in worktrees (about 940 lines), the lander with its question (1,170), reviews, roles for helpers, the memory
  (400), the sidebar's tree (980) and merge requests for feature branches (over 156). Two of them could live alone:
  **the memory**, if you wanted it in projects without a team, and **the sidebar's tree**, which leans on Pi's insides
  the most and is only a view. Neither gives you enough today to undo your decision that everything of the team stays in
  one plugin.
- **kanban.** Board, files on tasks, handing a task to a session, and the agents' tools. Without the tools it is a
  private list, and nothing of it works without the board. It meets `team` in two small files (`takers.ts`,
  `takers.web.ts`), and each works with the other off.
- **web-search.** Two tools, each with its own switch already.
- **theme.** It also redraws the Changes pane and the card that asks: still only the look.
- **finished and push.** Two plugins, two jobs: one needs an open page, the other a device and https. But they answer
  the same question, "has this run ended?", in two ways, and contradict each other: see [finished](#finished).

## Ideas for merging

Ideas, to be decided together. The root README says "One plugin, one job. … A second job is a second plugin." So a merge
has to make one job, not a drawer.

**What happens to the old names** is the same for all of them:

- **Your keys keep working** if the new plugin declares its commands under the old ids, such as
  `vantuh.terminal-keys.terminal`. Pi doesn't check whose name a command carries (`docs/plugins.md`, "Names"). It would
  look odd in the code, so the other way is to change those lines in your `keybindings.json` once. An id that no plugin
  has is kept and ignored (`plugins/commands/README.md`, "Rules").
- **Nothing else is lost** with the panes and the small fixes: none of them keeps a setting, a table or a thing under
  its own name (searched in the code). `panes-as-tabs` writes only to Pi's own page slot, which stays. `push` does keep
  something: its keys and devices, and each device's sign-up, so its name should stay.
- **A switch you had turned off** stays with the old name, so the merged plugin starts on.

### The panes: three into one

`panes-as-tabs`, `terminal-keys` and `changes-key` become one plugin. It stays in the folder `panes-as-tabs`, since
`team` imports `area.ts` from there.

**For**

- It is one job, in the sentence above, about the same three panes.
- They belong together already: the two keys take `back-to-chat.ts` from `panes-as-tabs`, and one browser test covers
  all three.
- What they have twice goes: the Escape listener (`steps-escape.ts` and `escape-back.ts` are nearly the same), the hold
  of the terminal's focus (`as-tabs.ts:64-79` and `terminal-focus.ts:38-59`), and three hidden entries whose only use is
  to mount something. About 150 of 618 lines, a guess, and two READMEs, manifests and rows on the Plugins page.
- `terminal-focus.ts` has to work around what `panes-as-tabs` does. In one plugin that is one piece of code.

**Against**

- You can no longer turn off the tabs alone, or the closing of an ended terminal alone. A setting for one of them costs
  about 20 lines, so only add it if you want it.
- A mistake in one part can take the other two along.
- Each needs another plugin of Pi's: `terminal-keys` the terminals, `changes-key` the changes. The merged one has to do
  without either, if you ever turn that off.
- With the old command ids kept, your keys work, but the code and Pi's keyboard settings go on naming two plugins that
  are gone.

**A middle way:** leave three plugins, and give them one shared Escape and one shared focus helper. That saves about 60
lines and settles nothing.

**Our advice: merge.** Question for you: have you ever turned one of the three off, or would you?

### rail-keys stays alone

It is a keyboard plugin too, but it works in the sidebar, on other marks, and shares no code with the three. "Everything
with keys" is a kind of code, not a job. Together with the panes it would save a manifest and a README and nothing else.
**Our advice: leave it.**

### The small fixes

`unread`, `follow-fix`, `no-share` and `pwa-sign-in`: together 311 lines.

**For:** one row in place of four on the Plugins page, three manifests and READMEs less, about 40 lines.

**Against**

- They share no code. One runs on the server's signed-out page, one in the sidebar, one in the chat.
- They end on different days. `follow-fix` goes when Pi scrolls right. `unread` works against a rule Pi states on
  purpose (`docs/sessions.md`, "Read marks"), so it may stay for good. `no-share` is your taste, no fix.
- Turned off for a check after an update, as the README of `follow-fix` asks, the drawer takes the others along.
  Switches inside it would cost more lines than the merge saves.
- `pwa-sign-in` is how the phone gets in. Next to an experiment is a bad place for it.

**A middle way:** one heading "Small fixes" in the root README. A shared folder `fixes/` with a plugin in each subfolder
is possible too (names come from `plugin.json`, not from the folder), but it changes nothing on the Plugins page.

**Our advice: don't merge.** List them together. Question for you: is it the number of rows on the Plugins page that
bothers you, or the number of folders?

### finished and push

**Our advice: two plugins, one answer.** What they share is only when a run has ended and which session is on the
screen: about 25 lines for one small file. A merge would tie the chime, which works at once and for anyone, to https and
an owner.

### theme and footer

Both are looks alone, and `footer` is one stylesheet. Merged, the order of the row would go with the colours, and you
couldn't have one without the other. It saves about 20 lines. **Our advice: leave them.**

## The safety net

Pi puts an error boundary around a whole view, a modal route, a page hold and a preference's row
(`plugins/chrome/view-boundary.tsx`, `hold-boundary.tsx`), and none around what a plugin puts into its composer,
sidebar, session view or answers. If one of ours throws there, the whole app gives way to an error page. We have the
cure: `Guard` in `projects/wrap.tsx`, and `wrapPart` for a component of Pi's that we replace. Read, not tried.

| Where | Plugins | Where it goes in |
| --- | --- | --- |
| The composer | `speed`, `branch`, `context`, `limits`, `dictation`, `send-modes`, `follow-fix` | around the component given to `composerPart` |
| The sidebar | `projects`, `limits` | `projects/web.tsx:22-32`: tile, counts and switcher (the `Guard` around the sidebar falls back to one that draws the same three again); `limits/web.tsx:52`: the rings |
| The session view | `panes-as-tabs`, `terminal-keys`, `changes-key`, `no-share` | around the component given as `commands`; `no-share/web.tsx:11` |
| Under every answer | `read-aloud` | `web.tsx:43`: `wrapPart` in place of `componentOf`, which also gets along with other plugins of ours there |
| An edit's card | `side-diff` | around `EditDetail` in `web.tsx:16` |

A small helper beside `Guard`, which wraps a component and shows nothing when it throws, makes that a line or two in
each plugin.

## Per plugin

Serious things first. Where there is no line about the README, it says what the plugin is for and is true.

### dictation

Pi has a place for a mic, but no speech of its own.

1. `web.tsx:178-208`, **tried in a browser** with a microphone that takes 0.8 s to answer. The mic counts as recording
   only after the browser gave the microphone. Two quick presses start two recorders, and the button stops only the
   second. Leaving the chat in that moment starts one with no button at all. Both times the microphone stayed on. Mark
   "starting", and look after the wait whether the mic is still there. About 8 lines.
2. `web.tsx:154-167`, read: if sending or transcribing fails, the recording is thrown away and you have to say it all
   again. Keep it and offer "Try again". About 20 lines.
3. `server.ts:24`, `:92`, read: a take over 32 MiB, about 17 minutes, is refused at its end and lost. Stop by itself at
   the limit, and say it in the README. About 6 lines.
4. `server.ts:159`, read: the transcriber gets Pi's whole environment, with any key in it. `read-aloud` passes on two
   variables. 2 lines.
5. `server.ts:76`, read: when the chosen model's file is gone, dictation fails until you pick another. Take the first
   one there is. 2 lines.
6. `server.ts:123`, read: the recording lies in the temp folder until the transcriber deletes it; if that one doesn't
   start, it stays. 2 lines.

**Could go:** `programs.ts` (45 lines) is the same file as `limits/programs.ts`; one should import the other.

### web-search

Pi has neither tool. Its MCP plugin could reach Exa's server, which offers both, without any code of ours; then every
query and address goes to Exa alone, and DuckDuckGo, the GitHub overview and the switches per place are gone. Not
advised.

1. `bing.ts`, `search.ts:357-367`, **tried** with nine queries: one good list, five useless, three with nothing.
   "AbortSignal.any memory leak node" gave Windows Help pages once and nothing the other time. An empty list from Bing
   counts as an answer (`:366`), so Exa, which answers well, is never asked. Take Bing out: 75 lines less.
2. `search.ts:158-179`, tried with a made-up clock: a source is meant to be passed over when its turn is over 20 s away,
   but the queue before it isn't counted. Of eight searches at once the last began after 75 s. About 5 lines.
3. `tools.ts:21`, read: the budget of ten searches in ten minutes is kept per session, but DuckDuckGo counts by address.
   With a Main and three coordinators that is four times as much, and a block hits your own browser too. Keep the starts
   in the file that shares the cooldowns. About 15 lines.
4. `github.ts:126`, read: a file is loaded whole before its size is checked. About 5 lines.
5. Known: files of a private GitHub repository can't be read, as the token goes only to the overview.

**Could go:** an old answer format of Exa's (`exa.ts:50-68`, 18 lines). Readability too, with about 50 lines: on 21 of
24 pages tried, Defuddle alone kept 94% or more of the words. It lost most of a front page and half of a GitHub issue,
so first see that the fallback catches those.

### side-diff

Pi has two diffs, one in the Changes pane and one in the edit's own card, but hands out neither
(`plugins/vcs/diff-lines.tsx`, `plugins/tools/diff-lines.tsx`). So the plugin has to draw its own.

1. `side-diff.tsx:126`, `:184`, `:189`, **tried** on a made-up diff: a line number on the left opens the file at the old
   number. If the edit added three lines above, you land three lines too high. Pi corrects this in its own card. About 5
   lines. Until then `README.md:6` promises too much.
2. `side-diff.module.css:33`, read: always two halves, on a phone too, where each is a few words wide. Below a width
   show Pi's own card, or one half under the other. About 15 lines.
3. `web.tsx:20-42`, read: the card's words are a copy that has drifted. Pi now says "no permission" or "is a folder";
   ours shows the raw line. Take Pi's card from the registry and change only what it shows inside, if that works for a
   card (a guess). About 30 lines less.
4. No tests.

### finished

Pi has no sound, no toast and no notification, so both this and `push` are needed.

1. `web.tsx:57`, `working.ts`, read: that a run ended is guessed from a session leaving one list and perhaps standing in
   another. So a run you stop says "Finished" (its README admits it), and perhaps a crashed one, if the lists change at
   different moments (a guess). Each row carries the run's own outcome (`summary.run`: idle, busy, failed, stopped;
   `plugins/sessions/contract.ts:367`). Follow that. About 20 lines changed, none added.
2. Where it contradicts `push`, read:

   | | finished | push |
   | --- | --- | --- |
   | You pressed Stop | chimes, says "Finished" | silent |
   | It waits | 3 s | 5 s |
   | You look at another session on the same computer | chime and toast | a notification as well |
   | The last helper ends after its parent | chimes then | tells nothing |

   Use one wait, and treat a stop alike. The third row is decision 10.
3. `web.tsx:59`, read: if the same session ends twice within 8 s, the first timer takes the second toast away early. 3
   lines.
4. `finished.module.css:26`, read: the toast slides in also for those who asked for less motion. 3 lines.
5. Two open windows both chime. The README should say so.

### push

1. `server.ts:185-189`, read: only 404 and 410 are looked at. Refused or timed out, a push vanishes without a trace: the
   switch says on, and nothing ever comes. Report it. About 5 lines.
2. `web.tsx:142-147`, `:158`, read: if the first question to the server fails, the Notifications page stays empty and
   doesn't say why. About 4 lines. (Known: it is empty for those who aren't owners, too.)
3. `web.tsx:175-181`, read: turning it on takes an old subscription without comparing its key. After the file with the
   keys was lost it says on and stays silent. Rare. About 5 lines.

**Could go:** the question for a contact, about 50 lines. The standard makes it optional ([RFC
8292](https://www.rfc-editor.org/rfc/rfc8292.html#section-2.1)), and the page's own address is filled in already. We
didn't check whether Apple takes a push without it.

**Say why:** the plugin keeps the devices in a file of its own beside Pi's tables. No reason is given.

### send-modes

Pi has Steer on Enter, Queue on Alt+Enter, and both in a menu behind a right-click on Send
(`plugins/transcript/send-menu.tsx`). New here are Interrupt, a Queue that stays picked, and that you can see it.

1. `web.tsx:102-106`, read: Interrupt stops the run and sends once it has stopped, which can take a while. Meanwhile
   nothing shows that it waits. The button is back on Steer, so a second Enter goes to the old run, and what you type
   next is sent half written. Show it as waiting, and send only what stood there. About 10 lines.
2. `web.tsx:105`, read: if the stop fails, the message steers the very run you wanted to end, and nobody says so. About
   5 lines.
3. The README reads as if Pi could only guess. It should name Pi's right-click, and what this adds.
4. Interrupt and the Enter key have no test.

### auto-session-name

Pi names a session by its first 100 characters. Agents have a `rename` tool as well, but see its advice to name the
session only if they look the tool up.

1. `worker.ts:105-109`, read: after **every** run of every session the whole conversation is read, and only then the
   name is compared. For a Main that never ends this grows and grows. Read the first page, compare, stop. About 6 lines.
2. `own.ts`, `server.ts`, read: 95 lines rename as the server. The session's worker may do it itself, as Pi's own tool
   does (`plugins/harness/rename-tool.ts`). No reason is given for the detour. About 85 lines less.
3. `title.ts:6-67`, read: an extract with a head, a tail and a gap between. The first message and the last answer would
   do for a name: about 70 lines less. With the handling of JSON and Japanese quotes, another 20.
4. No tests, though it copies how Pi makes a name (`title.ts:115`). If Pi changes that, naming ends without an error.

**Does it clash with `team`?** (There is a card for that.) No. It renames only while the name is still the beginning of
the session's first message, and checks that twice (`worker.ts:109`, `server.ts:66`). Main and a coordinator have their
names before the first message comes, and it never touches helpers. What can change such a name is Pi's `rename` tool,
which every agent has; `team` works by ids, so only the words in the sidebar would change. One sentence in the prompts
of `team` would settle it.

### context

**Pi has it by now.** Session Info, in a session's **+** menu, lists every part of the prompt and every tool with its
size and full text, and also what the messages take, which ours leaves out (`plugins/debug/README.md`,
`prompt-section.tsx:45-101`, `context-section.tsx`). Our `AGENTS.md` names that pane, but gives no reason for a second
one.

- **What would be lost:** the tools summed up per plugin, the bars, sizes scaled to the model's own count, and that one
  press opens it.
- **What would come back:** the cache figure on a phone, which ours hides, and Pi's own context figure.
- **A button in place of it,** opening Pi's pane at that section, keeps the one press for about 40 lines. The call
  exists (`SessionInfoPane` in `plugins/debug/contract.web.ts`); we didn't try it from the composer.

If it stays:

1. `breakdown.ts:165`, `:177`, tried with made-up messages: after a compaction the figure can go on showing the size
   from before, until the next answer. Pi's own figure looks out for that. About 8 lines.
2. `web.tsx:54-69`, read: at each step of the agent the whole context is measured, also while nobody looks.
3. No tests.

### limits

Pi shows no limits of a provider, so the plugin is needed.

1. **Two sources of sign-ins** (`pi-auth.ts`, `pi-login.ts`, `worker.ts`), read. The older one reads the file in which
   `pi` on this machine keeps its logins, and also renews and rewrites it, under a lock copied from `pi`. The newer one
   asks Pi for its own login, which could also serve OpenCode Go. Keep that one: about 150 lines less, and no other
   program's secrets are touched. Lost: fresh figures while no session runs, and logins that exist only in `pi`.
2. **Two looks.** The composer meter costs about 440 lines, and the only setting is there to choose between the two. It
   also shows only the five-hour limit (`web.tsx:145`), so at 95% of the week it looks calm, while the ring shows the
   tightest. And its "resets in" counts from the last reading, not from now (`web.tsx:146`). What it gives in return: it
   stands in the chat and shows the provider you are talking to, on a phone behind **More**, while the
   rings are in the closed sidebar.
3. `rings.tsx:136-139`, read: moving the mouse over a ring asks the providers and starts `kiro-cli`, at most every 30 s.
   Our guide says that looking starts nothing. 3 lines.
4. `rings.tsx:6`, read: Elanor's popover and not Pi's, so Back doesn't close it, and no reason given. About 5 lines.
5. `web.tsx:54-60`, read: who isn't an owner sees a setting that does nothing.
6. Known: old figures can look fresh, and it calls itself Claude Code at Anthropic, which the README says.
7. `readers.ts` has no test, and it is the part most likely to break, as those addresses are undocumented.

**Could go as well:** Kiro before 3.0 (`readers.ts:265-283`, about 15 lines).

### projects

Pi has no overview of projects: its Home shows apps and things. But **Cmd+K finds a project by name already** and the
sidebar follows. Ours adds the list without typing, the tree, what goes on in each, and the way back to your last
session there. The README should say so.

1. The missing safety net, [above](#the-safety-net).
2. `counts.ts:38-42`, tried: a failed session isn't counted. In a folded project, or one the sidebar doesn't show, a
   failed run leaves no sign outside the dashboard. More so if that goes. About 8 lines.
3. `search.ts:121-132`, tried: a question from a session in no project isn't in the amber number on the closed row. A
   test says it is meant so; ask yourself whether you would miss it.
4. `dashboard.tsx:303-333`, read: Escape is a listener on the whole window, a copy of the one in `panes-as-tabs` and
   `changes-key`. No page of Pi's that we found goes back at Escape. Remove it: 32 lines less.
5. `whole.ts:13-16`, read: when the server refuses the next page of a long list, it is asked again at once, for ever.
   Needs more than 50 projects or sessions, so rare. About 5 lines.
6. `switcher.tsx`, read: while the projects load, the open list says "Nothing found". About 4 lines.

**Could go:** `README.md:39-42`, which helps only with settings of older versions.

### panes-as-tabs

Pi places a pane as its own plugin says, and has no setting for it, so the plugin is needed.

1. `area.ts:23`, known and written down: it reads and writes the place where Pi keeps a session's tabs. If Pi changes
   that shape, sessions stop keeping their tabs until the file follows. Look here first after each update.
2. `steps-escape.ts` is nearly the same as `changes-key/escape-back.ts`, and `as-tabs.ts:64-79` as
   `terminal-keys/terminal-focus.ts:38-59`. See [the panes](#the-panes-three-into-one).
3. Its browser test covers the way back, not that a pane opens as a tab.

### terminal-keys

Pi has **Open terminal** and **New terminal** as commands (`plugins/terminals/commands.ts`), to which you can bind keys.
New here: one key for both ways, a new terminal at once when there is none, and the focus back in the message field. The
README should say so.

1. `terminal-exit.ts:52-77`, known: a terminal that ends is closed with its output, also after an error, and when an
   agent opened it. What it printed last is gone. Decision 9. The page has the exit code only in words
   (`data-terminals-exit`), so try first whether the plugin can tell the two apart.

### changes-key

Pi's Changes pane has no command and starts in Unified each time (`plugins/vcs/changes-pane.tsx:220`), so both parts are
needed.

1. `split-changes.ts:13-25`, known: it looks through the whole page at every change of the page, so at every word of an
   answer. The Split button comes a moment after the pane, once its data is there. So watch only while the pane is shown
   (`data-coding-area` says so) and only inside this session's view, for each new button. About 10 lines. A Changes pane
   that stands beside a focused chat is then missed, unless the watch looks for the pane itself.

### rail-keys

Pi has **Switch session…** in the command menu, but no keys in the sidebar. The README doesn't name it, nor why this is
better: you see each session as you step through.

1. `cursor.ts:100-115`, read: after Enter it waits up to 1.5 s for the message field and then takes the focus, also if
   you clicked elsewhere meanwhile. Stop waiting at a click. About 4 lines.
2. `cursor.ts:155-160`, read: Escape goes back to where you were at the **last command**, also if you came with Tab this
   time. 1 line.
3. It has no test, though it reads seven marks of Pi's page.

### no-share

There is no setting for this in Pi.

1. `no-share.module.css:13-14`, read: in the command menu the two commands leave empty rows with a **⋯**, which is worse
   than the words were. Hide the line around them: `div:has(> [data-command-row="Share…"])`. 2 lines. That they are
   found only in English stays.

### theme

1. `theme.module.css:9-133`, read: each of the two palettes stands there twice, for the setting and for the system.
   `light-dark()` holds both in one list, and `requests.module.css:10` uses it already. About 95 lines less.
2. `changes.module.css`, 338 lines, read: it hangs on 28 class names of Pi's Changes pane. They are all there in 1.12.0,
   but `AGENTS.md` doesn't list them, and no test looks at them. After an update the pane can be half in one look and
   half in the other. A browser test of a few colours would tell.
3. Comments explain the look by `pi-durable-agent`, an older project the reader doesn't have (21 lines in
   `theme.module.css`), and by "Pierre", a diff that Pi 1.12.0 doesn't use. Say what it looks like instead, when the
   file is touched anyway.

### footer

Pi lets a plugin replace this row (`ComposerFooterView`), but without the pieces that other plugins add to it, and with
all figures in one piece (`plugins/transcript/composer.tsx:421`). So a stylesheet is right. `AGENTS.md` should say so in
a line. If `context` or the composer meter goes, their rules here go too.

### kanban

Pi has no board of tasks. Its Canvas is for drawing.

- **Two things called "Board"** can be added in Pi: ours and Canvas (`messages.ts`, and
  `plugins/canvas/messages.ts:10`). "Kanban board" would tell them apart. 2 lines.
- **Who moves a task?** The tools tell every agent to move its task to In progress and Review, while `team` leaves that
  to Main. A coordinator reads the first. A guess that both may do it.
- **Known, from the card about this review,** beside the lost texts that are in work: an upload's error stands under the
  open task; a second drag during a save does nothing; a task added late opens over another; the focus is lost after a
  delete; and each move of a task changes the prompt of all sessions, which can cost a new reading of the whole chat.

### team

Seven small mistakes stand on a card of their own. Beyond them:

- **Say in the README or `AGENTS.md` why the memory isn't Pi's Instructions** (`plugins/prompt`). The reason is half
  told, in `agents/note.ts`: news in the prompt would make the model read the chat anew.
- **A reviewer's findings** go to the team's own store, not beside the code, where Pi's Changes pane shows comments of
  agents too. Worth a thought, no fault.

### branch

Pi shows the branch at the top of the Changes pane, but can't switch it.

1. `web.tsx:67-72`, read: after you switch in a terminal, the old branch stands there until the next message. Ask again
   when the menu opens and when the page comes back to sight. About 5 lines.
2. `server.ts:52`, read: a machine that can't be reached looks like a folder without git: the badge is just gone. About
   8 lines, or a line under "Limits".
3. No tests. Refused names and worktrees are worth one.

### read-aloud

Nothing in Pi does this, and each odd step has its reason in `AGENTS.md`. Only [the safety net](#the-safety-net) is
missing. It shares its download with `dictation` already. The rest of the two is different, so they shouldn't be merged.

### bash-timeout

Pi's own command tool says "no default timeout".

1. `messages.ts:19`, tried: 100 seconds read "1.6666666666666667 minutes". 1 line.
2. The agent learns of the two silent minutes only when it has lost them. A sentence in the tool's description would
   tell it before, if the plugin can change that (a guess).

**Could go:** the values from `pi.json` with their lock (in `server.ts`: `checkLocks`, `changes` and the
`policy` block), about 30 lines, if you set them in Settings only.

### speed

Nothing but [the safety net](#the-safety-net).

### unread

Needed: Pi says on purpose that a session without a read mark is never unread (`docs/sessions.md`, "Read marks").
Nothing to do.

### follow-fix

Needed in Pi Roam 1.12.0. **Tried** on 2026-12-30: without the plugin the chat still loses its end after a slip of one
pixel, and still stays up at a send. Look again after each update of Pi, half by half, as its README says.

### pwa-sign-in

Needed: Pi's signed-out page has no field for a link. It keeps a copy of the theme's colours, since no theme runs there,
and says so. Nothing to do.
