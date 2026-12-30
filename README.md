# pi-roam-plugins

My personal plugins for [Pi Roam](https://pi.dev). I build them for myself, so they follow my taste and change when
it does. Install them, take one apart, or just borrow an idea.

![A session in Pi Roam with these plugins: coloured projects in the sidebar, the Catppuccin theme, the git branch and the context under the composer](docs/session.png)

<sub>Made-up projects and a demo model; everything else is what the plugins look like.</sub>

## How I want Pi to feel

Pi Roam is already good. These plugins don't try to turn it into something else: they move it a few steps towards how I
like to work.

- **One plugin, one job.** Each does a single thing and can be turned off alone. A second job is a second plugin.
- **Go with Pi, not against it.** Use its own components, slots and permissions first, and draw around what is there
  instead of replacing it. If Pi already does it, I don't write it again. Turn a plugin off and Pi's own behaviour is
  back.
- **Quiet by default.** The screen shows what I need now and nothing else. No decoration without a reason: a colour
  tells projects apart or says how something is doing. Amber means only "this waits for you", a green square only
  "finished, to be read".
- **Say it once, where I look.** Which session needs me, how much of a limit is left, which branch I'm on: visible at a
  glance, details one press away.
- **Hands on the keyboard.** The places I go most (sessions, terminal, changes) have a command I can bind to a key, and
  a way straight back to the chat.
- **The phone counts too.** I leave the desk while agents work, so the board fits a phone and a notification tells me
  when they are done.
- **People and agents share the work.** The kanban board is one board for both, not a copy for each.
- **My data stays mine.** Dictation and reading aloud run on my machine, and sign-in tokens never reach the page.
- **Earn your place.** What I don't use gets deleted. Tags and a simpler task list were here once; they are gone.

## Plugins

Every plugin has a README with what it is for, how to use it and where its limits are. How it is built is in its
`AGENTS.md`, for agents and anyone who wants to change it. How I build and review all of them, with a checklist, is in the
[plugin guide](docs/plugin-guide.md).

### Look

| Plugin | What it does |
| --- | --- |
| [theme](theme/) | Catppuccin Mocha and Latte, square corners, calm type |
| [footer](footer/) | Puts the row under the composer in order and hides the cost |
| [side-diff](side-diff/) | Shows an agent's edits side by side |

### Finding your way

| Plugin | What it does |
| --- | --- |
| [projects](projects/) | The project you are in at the top of the sidebar, a search over all of them, a colour for each, a page of all with what goes on in them |
| [auto-session-name](auto-session-name/) | Names a session by what it was about |
| [panes-as-tabs](panes-as-tabs/) | Opens Terminals, Steps and Changes as full-width tabs |
| [rail-keys](rail-keys/) | Steps through the sidebar's sessions with the arrow keys |
| [terminal-keys](terminal-keys/) | One command into the terminal and back |
| [changes-key](changes-key/) | One command into the changes and back |

### Working with agents

| Plugin | What it does |
| --- | --- |
| [kanban](kanban/) | A board per project that you and its agents share |
| [team](team/) | One lasting session per project that hands work to others; reviewed, checked, merged after your yes; off until you turn it on |
| [send-modes](send-modes/) | Steer, queue or interrupt while the agent works |
| [dictation](dictation/) | Speak instead of typing, transcribed on your machine |
| [read-aloud](read-aloud/) | Reads an answer to you in Ukrainian or English, voiced on your machine |
| [branch](branch/) | Shows, switches and creates git branches from the composer |
| [web-search](web-search/) | Gives agents `web_search` and `web_fetch`, no account needed |
| [bash-timeout](bash-timeout/) | Stops an agent's command that hangs |

### Knowing what goes on

| Plugin | What it does |
| --- | --- |
| [limits](limits/) | How much of your Anthropic, OpenCode Go and Kiro limits is used |
| [context](context/) | How full the context window is, and what the system prompt and each tool take |
| [speed](speed/) | Tokens per second of the last answer |
| [finished](finished/) | A chime and a toast when a run ends |
| [push](push/) | A push notification on your phone or computer when a run ends |

### Small fixes

| Plugin | What it does |
| --- | --- |
| [unread](unread/) | Marks a new session's first answer as unread too |
| [follow-fix](follow-fix/) | Takes the chat to its end when you send and keeps it following; temporary, until Pi Roam fixes it |
| [no-share](no-share/) | Hides Share and Invite, for a Pi used alone |
| [pwa-sign-in](pwa-sign-in/) | Sign in to Pi added to an iPhone's Home Screen |

![The kanban board of a project: To do, In progress, Review and Done](docs/board.png)

## Install

You need Pi Roam 1.10 or newer, Node 26.15.1 or newer and npm. I run all this on macOS only. Plugins run on your
machine with access to all of your Pi's data, so read the code first, as with any plugin.

```sh
pi-roam plugin install git:github.com/vantuh/pi-roam-plugins
```

Or in Pi: **Plugins → Add plugin**, and give it `git:github.com/vantuh/pi-roam-plugins`. All of them arrive at once; turn
off the ones you don't want on the same page.

To change them, clone the repository, run `npm install` in it and add its full path instead. After a `git pull`, run
`npm install` again and press **Apply**.

A few need something of their own first: [dictation](dictation/) a speech model, which it offers to download,
[limits](limits/) a login in Pi, or Kiro's, [push](push/) an https address for phones. Their READMEs say what.

## Good to know

- These are my tools, not a product. Things change or disappear without notice.
- Where Pi Roam has no slot for something, a plugin reads marks on its page. A Pi Roam update can break that; mostly you
  just get Pi's own look back until I fix it.

## Thanks

Some of these I brought over from an older project of mine. Other ideas and some code come from
[Ultimate](https://github.com/HazAT/ultimate), [i-need-to-pi](https://github.com/Mayhopar/i-need-to-pi),
[Pi Pocket](https://github.com/TannerMidd/pi-pocket), [Strata](https://github.com/Niko1221/Strata),
[pi-web-access](https://github.com/nicobailon/pi-web-access) and
[pi-roam-voice](https://github.com/badlogic/pi-roam-voice). Much of the plugin guide comes from
[Rui Carmo's plugins](https://github.com/rcarmo/pi-roam-plugins).

## License

[MIT](LICENSE). What comes from the projects above keeps their notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
