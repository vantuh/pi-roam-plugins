# Building bash-timeout

What it does for people is in `README.md`.

- `guard.ts`: one Durable extension. A wrap on `bash` (`wrapTool`) proxies `api.output` to stamp activity and cancels a
  child of the call's context when the silence runs out: the environment kills the command's process group, and Stop
  still reaches it. The model reads one error diagnostic, `bash_idle`. A `beforeTool` hook sets the call's `timeout` to
  the limit when the model gave none, an invalid one or a longer one, and keeps its decision in the call's task memo;
  `afterTool` reads it back to say it was the shared limit. A normal end, a timeout and the caller's abort pass
  untouched.
- `worker.ts`: registers the kind on the worker and installs the extension in every conversation (`HarnessPlugins`); it
  reads the nearest held Bash limits at each call, as code mode reads its own.
- `server.ts`: the kind `vantuh.bash-timeout.limits`, seeded in Global; each thing's limits in a keyed document, the
  lock checked in every write's commit, `policy.value` for `pi.json` (pushed when the file changes; a change in Settings
  stands until then).
- `web.tsx`: the Settings part and the make form.
- `test/guard.test.ts` runs both timers in a real Durable harness with Durable's coding tools and a real
  `NodeExecutionEnv`.
