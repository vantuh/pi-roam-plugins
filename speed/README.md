# Tokens per second

How fast the last answer came, under the composer: `42 tok/s`. It tells a slow model from a slow task without a
stopwatch. Its tooltip has the exact rate.

- Only the newest answer counts. Under 10 tok/s it shows one decimal.
- The wait for the first token is part of the time, so a short answer looks slower than the model is. Thinking counts as
  output.
- An answer that is too short to measure (under 20 tokens or a quarter of a second) shows nothing.

There is nothing to set up. Turn the plugin off on the Plugins page and the figure is gone.
