# Bash timeout

An agent runs a command, the command hangs, and the whole session waits with it. This plugin puts two timers on every
command, so nothing hangs forever:

- **Longest silence** (2 minutes): a command that prints nothing for this long is taken as stuck and stopped.
- **Longest command** (10 minutes): no command runs longer, whatever the agent asked for. A shorter limit it set itself
  stays.

The agent is told why its command was stopped, so it can print progress, split the work up or look for the cause. The
timers cover subagents and scripts too.

## Use

It works at once with the times above. To change them, open **Bash limits** in Global's Settings for all of Pi, or
choose **Override here** in a project's. **Disable here** means no limits in that place and below. A change applies from
the next command.

Or set them in `pi.json` (`~/.config/pi/server/default/pi.json` on a Mac). With `"lock": true` they are read only in
Settings:

```jsonc
{ "kinds": { "vantuh.bash-timeout.limits": { "value": { "minutes": 10, "idleSeconds": 120 } } } }
```

`minutes` goes from 1 to 120, `idleSeconds` from 10 to 3600.

## Limits

- Silence doesn't always mean stuck: a quiet build or a slow download is stopped too. Give such a project a longer time.
- A stuck command that keeps printing is stopped only by the second timer.
