// The Selection the page follows, shared with the server, which serves it.

import { finishedPlugin } from "./plugin.ts";
import { sessionsFor } from "./run-ends.ts";

export const Sessions = sessionsFor(finishedPlugin);
