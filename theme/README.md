# Catppuccin theme

Pi in [Catppuccin](https://catppuccin.com): calm colours, square corners, thin frames, one accent. The page steps back
and the work stands out.

![A session in the theme](../docs/session.png)

Pi's own Appearance setting still switches it: Dark is Mocha, Light is Latte, System follows your device. There is
nothing else to set up. Turned off, Pi's own look is back.

## Colour means something

| Colour | Says |
| --- | --- |
| mauve | what is active: the field you write in, Send, the picked tab, a working agent |
| green | done: as a square an answer you haven't read, at a step that it went well; or an added line |
| amber | a question that waits for you |
| yellow | a step that changed a file |
| pink | a thought |
| red | failed, or a removed line |

A session's status is a small square. While its agent works it is four smaller ones in mauve instead, and the light goes
round from one to the next. A band of light glides under the composer meanwhile, but not while you write. If your device
asks for less motion, there is no band, and the four squares stand still, one of them lit.

## The rest

- **Text.** Your system's font, 15px for reading and 12px for details. Code is in JetBrains Mono if you have it
  installed.
- **The chat.** Everything starts at one edge and uses the full width. Your messages have a mauve stripe, a run's steps
  one quiet framed line.
- **The sidebar's top.** **Search** and **New** share one row: New is the **+** at its end, and the **⋯** with all else you
  can make shows beside it as you point at the row, on a touch screen always.
- **A question from an agent** is one thin frame with its title set into the top line: amber while it waits for you,
  green with what was answered, grey if it was declined or expired. Its buttons are big enough for a thumb, the main one
  filled, and you can press a choice anywhere in its row. The Inbox has the same buttons.
- **Changes** has a denser look: coloured lines with a bar in place of plus and minus, one list of files.
- **Tabs** start at the very top of the page in a browser, without Pi's thin gap above them.
- **Scrollbars** are thin, a quiet grey without a track; most get stronger under a mouse. Those inside a widget stay
  as they are: a theme can't reach into its frame.
- **On a touch screen** scrollbars are the system's and fields are 16px, so an iPhone doesn't zoom in as you tap one.

## Limits

- It restyles Pi's own page, so a Pi update can leave a part in Pi's look until the theme follows.

The gliding light is [Ultimate](https://github.com/HazAT/ultimate)'s.
