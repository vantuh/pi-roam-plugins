# Usage limits

How much of your subscription is left? Without this you find out when it says no. A small ring per provider at the foot
of the sidebar shows it all the time, and the details are one hover away.

## What it needs

At least one of these. With none, nothing shows.

- **Anthropic:** a Claude subscription signed in in Pi. An API key has no limits to show.
- **OpenCode Go:** signed in in Pi.
- **Kiro:** `kiro-cli` signed in on this machine.

Only the Pi's owners see it: the limits are their accounts'.

## Use

- **The ring** shows the provider's tightest limit: amber from 70%, red from 90%. Hover it for every limit and when it
  resets. A limit of a single model, such as `7 days Opus`, is in the card only.
- **Limit resets: N**, when Anthropic gave you some, opens their list. **Use** spends one and asks first, as it can't be
  undone.
- **A meter instead:** in **Your settings → Usage limits → Where they show**, pick **Composer meter**. It stands under
  the composer with the tightest limit of the provider you are talking to, chosen as the ring does. A press opens all of
  them. The [footer](../footer/) plugin gives it its place.

**Updated … ago** in the details says how old the figures are: about six minutes at most while things go well. Your running
sessions read Anthropic's and OpenCode Go's, about every four minutes; Pi asks Kiro while a page of it is open. When a
provider can't be read, its last figures stay, with an error beside them. Opening the details only looks. **Refresh** in
the meter's details asks Kiro at once, not the other two.

## Your tokens

- A token never reaches the page, only percentages and times do.
- **Requests to Anthropic call themselves Claude Code** and carry your subscription's token: Anthropic tells about
  limit resets only then.
- It uses the logins you made in Pi, and `kiro-cli`'s own. It opens no other program's sign-in file.

## Limits

- The addresses it asks are undocumented. When one changes, that provider shows an error until this plugin follows.
- While no session runs, nobody reads Anthropic and OpenCode Go: their last figures stay, growing older. After Pi
  restarts, a browser that hasn't shown them yet has none until a session runs.
- When you sign out of a provider in Pi, its last figures can stay for up to a week.
- A reset needs a running session to be spent. Without one nothing is spent, and the page says so.

The rings are copied, look and all, from Mayhopar's [i-need-to-pi](https://github.com/Mayhopar/i-need-to-pi).
