# Building theme

What it does for people is in `README.md`. The web facet only loads the stylesheets: no settings, no agent tools. Colour
names below are Catppuccin's.

| Stylesheet | What |
| --- | --- |
| `theme.module.css` | the palette, Elanor's design tokens onto it, fonts and sizes |
| `transcript.module.css` | the chat: messages, a run's line and steps, code, tables, chips |
| `composer.module.css` | the message box and the row under it |
| `frame.module.css` | around the chat: sidebar, tabs, scrollbars, segmented controls, a session's status |
| `head.module.css` | the sidebar's head: Search and New |
| `changes.module.css` | the Changes pane |
| `requests.module.css` | the card that asks |

## Colours (`theme.module.css`)

- Each colour holds both schemes, `light-dark(Latte, Mocha)`: Elanor sets `color-scheme` from Pi's Light, Dark or System.
- Who reads such a token from a script gets `light-dark(…)`, no colour. Pi's Home does so with four of the logo's for its
  canvas, so these are registered as colours (`@property`).

## Sizes (`theme.module.css`)

- 15px body, prose and composer (prose at 1.625), 12px metadata at a regular weight. With a coarse pointer the interface
  and every field are 16px, or iOS zooms in; prose stays 15px.
- Inline code is 0.88em on a framed surface0 chip; a fenced block is crust in a soft frame, 12px mono.
- A Markdown table wears the soft frame, its header row on mantle in semibold, rows ruled in surface0, 6px 12px in every
  cell.

## The transcript (`transcript.module.css`)

- A person's message spans the column, mantle with a 3px mauve stripe.
- A run's line ("Ran a command · 1 step") is framed, its chevron first, its duration in 12px mono, a failed count in a
  red badge.
- The steps' marks: each icon on a tint of its colour, green when done, yellow for a call that changed a file (edit,
  write), pink for a thought, mauve while running, red when failed.
- Every framed box and an answer's prose start at the composer's edge, the words inside a box a step in. "Start of
  conversation" is centred on the whole column.
- An answer's paragraphs span the column, as its lists and tables do (Elanor caps a paragraph at 52rem). A rendered
  Markdown document or file fills its view the same way.
- Chips (uploads, pastes, quotes, mentions) are square; a skill's mention is yellow.

## The composer and the frame (`composer.module.css`, `frame.module.css`)

- The composer is crust behind a surface1 frame that turns mauve while you write. Send is a filled mauve square, Stop a
  red tint. While the agent works a band of mauve light glides along the foot (not while writing, nor with reduced
  motion). The light is Ultimate's (`../THIRD_PARTY_NOTICES.md`).
- The figures under it are mono; the row's pieces hover and stay open on crust.
- A session's status is a 10px square, green unread, red failed. While its agent works four 5px squares stand in place of
  Pi's comet, 11px in all: one mauve, the one before it at 50%, two at 30%, turned by a quarter four times a second; still
  with reduced motion. They hang on Pi's `data-session-mark="working"` (gone, Pi's comet shows) and on
  `data-vantuh-working`, which `../projects` puts on a project's count. `test/working.test.ts` looks at both.
- In a browser a session's tabs start at the page's top: Pi's top row is a tab high instead of 4px more. The row gets
  lower, so that a tab keeps Pi's height and whatever is placed by `--title-row-block-size` follows. The sidebar's New and
  Search stay 4px down, which is closer to level with the tabs' words. It hangs on `data-bar="row"` and its `--row-height`
  (gone, the gap is back), on Pi's sum for `--tab-height` (another one, a gap or tabs over the pane's top), and on
  `data-pane-group-menu` in `data-top-band` (gone, ⋯ stands 2px too high). An app's title bar
  (`--titlebar-area-height`) and a phone's keep Pi's sizes. `test/tabs.test.ts` measures it.
- The rail has a rule on its side, titles in full ink, the open one on surface0.
- Every segmented control is a grey frame, the picked one filled mauve.
- Elanor's data-viz colours (the cache and context popovers' bars and dots) are Catppuccin hues.
- A scrollbar is `scrollbar-width: thin` with a surface2 thumb and no track. The width is set in Elanor's own layer, so
  that whatever hides a bar (`none`: Elanor's scroll areas, Pi's tab bar) still wins; the bars Elanor draws take the
  colour. In the text editor's shadow root only the colour arrives, its bar keeps the system's width.
  `test/scrollbars.test.ts` looks at both in a browser.
- `../pwa-sign-in` keeps a copy of the composer's colours: change them together.

## The card that asks (`requests.module.css`)

- A 1px frame, its title (13px semibold) and status (12px) set into the top line on base. Three states: amber waits for the
  reader, green is answered, surface1 is everything else. Amber's text and green's are darker in Latte, for 4.5:1.
- Pi gives the state no hook, so it is read off the card. **When Pi changes one of these, this is what breaks:**
  - the class names `request_card_card`, `_label`, `_icon`, `_reason` and `_words`: the whole look, or in the
    sheet its buttons;
  - the first child holds the title, then the status, and the status is a chip (`data-semantic`) only once settled:
    the label's place, and amber against green;
  - an answer is an Elanor `button[data-hierarchy]` that isn't `data-icon-button`: without one an open card is grey;
  - Elanor's `stack-module_alignEnd` > `stack-module_row` around the buttons (`RequestActions`): how they look;
  - `data-coding-answer`, `data-request-settled`, `data-role-request-beneficiary`: the choices, the line of the answer.
- Of `../team` it reads `data-team-question`, `data-team-keys` and `data-team-given="no"`: a "Not yet" is grey, as a no. Pi drops a settled
  card's form while it reads the request again, so for that moment it is green.
- Pi puts Decline first. `order` shows it last; `reading-flow` lets Tab follow, but not in Safari, where Decline comes first.
- `test/requests.test.ts` reads the frame's three colours in a browser. Run it after each update of Pi Roam
  (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh`).

## The sidebar's head (`head.module.css`)

- Search and New in one row, both still Pi's own components. **When Pi changes one of these, this is what breaks:**
  - `data-command-menu-button` right in `data-coding-rail-actions`: gone, the head is Pi's own, a row each;
  - `data-coding-new` right in a row of its own, a flex box that Pi fills on hover and rings on focus: without the mark
    New is a row below Search;
  - `data-coding-new-label`: the word "New" shows beside the "+";
  - `data-coding-new-more` beside New: the ⋯ stands after the "+", not over Search's end;
  - `--rail-row-end` and Search's own padding: the columns of the icons and the "+".
- The tip is New's own label: a stylesheet can't add a `title`, and the button keeps its name for a screen reader.
- `reading-flow` lets Tab go Search, ⋯, "+". Safari doesn't know it: there New and its ⋯ come first, as in the page.
- The framed project below it is `../projects`' own. `test/head.test.ts` measures the row and its columns with the
  project's title and presses each, on a desktop and a phone.

## Changes (`changes.module.css`)

- The diff sits on the panel (mantle) in 12px mono. A changed line is the panel mixed with green or red (80% panel in
  Mocha, 88% in Latte), its numbers a step lighter and in the hue, a 4px bar of the hue instead of the +/- sign, changed
  words the hue at 20% (15% in Latte). A selected line takes blue.
- A hunk's line is 32px, raised (surface0), its words muted, in sans, from the code's column. A split side with no
  partner line is hatched. Numbers are in 6ch, with a 2px panel gap before the code.
- The files are one list on the panel, no card each. A header is a sticky 36px row with a soft rule over it, in 12px, the
  path in ink, the counts green and red. A file's status is its letter in a hue: modified yellow, added green, deleted
  red, renamed blue.
- The tree and the commits sit on the panel, the picked one raised with a mauve ring. The tree has 30px rows and a deeper
  indent, no file count on a folder, its summary in 12px mono.
- Most of it hangs on the class names of Pi's own `vcs.module.css` (`[class*="_vcs_…"]`), and no test looks at them: after an
  update the pane can be half in one look and half in the other, so look at it then.
