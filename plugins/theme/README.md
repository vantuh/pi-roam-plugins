# Catppuccin theme

Restyles Pi Roam with pi-durable-agent's look. It maps Elanor's design tokens onto Catppuccin. Pi Roam's own
Appearance choice still switches it: Dark is Mocha, Light is Latte, System follows the OS. Chrome and prose use system
sans, code uses JetBrains Mono when installed, corners are square, and a run's line in the transcript ("Ran a command
· 1 step") is framed as pi-durable-agent frames a turn's activity. The composer's box is pi-durable-agent's too: crust behind a
surface1 frame that turns mauve while you write, Send a filled mauve square, Stop a red tint. The steps view's marks are
colour-coded as pi-durable-agent's: each icon on a tint of its colour, green when done, yellow for a call that changed a
file (edit, write), pink for a thought, mauve while running, red when failed. Chips (uploads, pastes, quotes, mentions) are square; a skill's mention chip is yellow, as pi-durable-agent's skill
badge.

Sizes and boxes follow pi-durable-agent's `docs/theme.md`: 15px body, prose and composer (prose at 1.625), 12px metadata
at a regular weight. Inline code is 0.88em on a framed surface0 chip; a fenced block is crust in a soft frame, 12px
mono. A person's message spans the column, mantle with a 3px mauve stripe. A run's line puts its chevron first, its
duration in 12px mono, a failed count in a red badge. The sessions rail has a rule on its side, titles in full ink, the
open one on surface0. The figures under the composer are mono. The row's pieces hover and stay open on crust, as
pi-durable-agent's status bar. Every framed box in the transcript (a person's message, a run's line, a card) and an
answer's prose start at the composer's edge, the words inside a box a step in; "Start of conversation" is centred on the
whole column. An answer's paragraphs span the column too, as its lists and tables do (Elanor caps a paragraph at 52rem). A Markdown table
wears the soft frame, its header row on mantle in semibold, rows ruled in surface0, 6px 12px in every cell. Elanor's data-viz colours (the cache and context popovers' bars and dots) are Catppuccin hues.

It has no settings and no agent tools: the web facet only loads `theme.module.css`.
