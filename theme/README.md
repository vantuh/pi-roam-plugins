# Catppuccin theme

Restyles Pi Roam with pi-durable-agent's look. It maps Elanor's design tokens onto Catppuccin. Pi Roam's own
Appearance choice still switches it: Dark is Mocha, Light is Latte, System follows the OS. Chrome and prose use system
sans, code uses JetBrains Mono when installed, corners are square, and a run's line in the transcript ("Ran a command
· 1 step") is framed as pi-durable-agent frames a turn's activity. The composer's box is pi-durable-agent's too: crust behind a
surface1 frame that turns mauve while you write, Send a filled mauve square, Stop a red tint. While the agent works a band
of mauve light glides along the box's foot (not while you write, nor with reduced motion). The light is Ultimate's. The steps view's marks are
colour-coded as pi-durable-agent's: each icon on a tint of its colour, green when done, yellow for a call that changed a
file (edit, write), pink for a thought, mauve while running, red when failed. Chips (uploads, pastes, quotes, mentions) are square; a skill's mention chip is yellow, as pi-durable-agent's skill
badge.

Sizes and boxes follow pi-durable-agent's `docs/theme.md`: 15px body, prose and composer (prose at 1.625), 12px metadata
at a regular weight. Inline code is 0.88em on a framed surface0 chip; a fenced block is crust in a soft frame, 12px
mono. A person's message spans the column, mantle with a 3px mauve stripe. A run's line puts its chevron first, its
duration in 12px mono, a failed count in a red badge. A session's status is a 10px square: blue unread, red
failed, mauve and breathing while its agent works (in place of Pi's comet). The sessions rail has a rule on its side,
titles in full ink, the open one on surface0. The figures under the composer are mono. The row's pieces hover and stay open on crust, as
pi-durable-agent's status bar. Every framed box in the transcript (a person's message, a run's line, a card) and an
answer's prose start at the composer's edge, the words inside a box a step in; "Start of conversation" is centred on the
whole column. An answer's paragraphs span the column too, as its lists and tables do (Elanor caps a paragraph at 52rem).
A rendered Markdown document or file fills its view the same way. A Markdown table
wears the soft frame, its header row on mantle in semibold, rows ruled in surface0, 6px 12px in every cell. Elanor's data-viz colours (the cache and context popovers' bars and dots) are Catppuccin hues.
Every segmented control (Changes' Uncommitted / Branch and Unified / Split) looks like the sidebar's areas switch: a
grey frame, the picked one filled mauve.

The Changes pane (pi.vcs) wears pi-durable-agent's git-history look (`changes.module.css`): its Pierre diff on the
panel (mantle) in 12px mono, a changed line the panel mixed with green or red as Pierre mixes (80% panel in Mocha, 88%
in Latte), its numbers a step lighter and in the hue, a 4px bar of the hue instead of the +/- sign, changed words the hue
at 20% (15% in Latte), a hunk's line raised (surface0) with muted text. A file's header is git-history's sticky 36px
row, the path in ink, the counts green and red; a file's status is its letter in a hue (modified yellow, added green,
deleted red, renamed blue). The file tree and the commits sit on the panel, the picked one raised with a mauve ring.
A selected line takes blue. The gutter is Pierre's (numbers in 6ch, a 2px panel gap before the code), a split side with
no partner line is hatched as Pierre's buffer, a hunk's line is 32px with its words in sans from the code's column, and
the files are one list on the panel (no card each, a soft rule over each header, the header in 12px). The tree has
git-history's 30px rows and deeper indent, no file count on a folder, its summary in 12px mono.

It has no settings and no agent tools: the web facet only loads `theme.module.css` and `changes.module.css`.
