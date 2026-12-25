# Bash timeout

Adapted from pi-durable-agent's `bash-timeout` extension. Puts two timers on every `bash` call of a session's agents
(its subagents' and its scripts' nested calls too), so a command that hangs can't hold a conversation forever:

- **Longest silence** (`idleSeconds`, default 120): a command that prints nothing on either stream for this long counts
  as stuck and is killed. The model reads one error diagnostic, `bash_idle`: `No output for 120s, so the command was
  killed. Retry with a command that prints progress, or find out why it is silent.`
- **Longest command** (`minutes`, default 10): the call's `timeout` is set to the limit when the model gave none, an
  invalid one or a longer one; a shorter one stays. When the limit is what killed the command, the model is told it was
  the agents' shared limit, not a timeout it asked for, and to split the command up.

## Where the limits come from

The **Bash limits** kind (`vantuh.bash-timeout.limits`), a configuration kind like Coding tools: Pi's own is seeded in
Global, and a place may **Override here** (other limits for a project) or **Disable here** (no limits there and below).
The nearest one the agents hold with Use decides; none: commands run as the model sent them. Its Settings part picks
both limits; a change applies from the next command.

Pi's own takes its values from `pi.json` (pushed when the file changes; a change in Settings stands until then), and
`"lock": true` makes them read only in Settings:

```jsonc
// ~/.config/pi/server/default/pi.json
{ "kinds": { "vantuh.bash-timeout.limits": { "value": { "minutes": 10, "idleSeconds": 120 } } } }
```

`minutes` is a whole number from 1 to 120, `idleSeconds` from 10 to 3600.

## How

- `guard.ts`: one Durable extension. A wrap on `bash` (`wrapTool`) proxies `api.output` to stamp activity and cancels a
  child of the call's context when the silence runs out: the environment kills the command's process group, and Stop
  still reaches it. A `beforeTool` hook sets the timeout and keeps its decision in the call's task memo; `afterTool`
  reads it back to word the timeout. A normal end, a timeout and the caller's abort are passed on untouched.
- `worker.ts`: registers the kind on the worker and installs the extension in every conversation (`HarnessPlugins`); it
  reads the nearest held Bash limits at each call, as code mode reads its own.
- `server.ts`: each thing's limits in a keyed document, the lock checked in every write's commit, `policy.value` for
  `pi.json`.
- `web.tsx`: the Settings part and the make form.

## Limits

- Output is an imperfect measure of progress: a step that is legitimately silent (a buffered compile, a slow pull) is
  killed. The model sees the output so far and is told why.
- A command printing steadily while stuck satisfies the silence timer; only the longest-command limit stops it.
- pi-durable-agent's toast in every browser tab when a timer killed a command is left out.

## Tests

`test/guard.test.ts` runs both timers in a real Durable harness with Durable's coding tools and a real
`NodeExecutionEnv`.
