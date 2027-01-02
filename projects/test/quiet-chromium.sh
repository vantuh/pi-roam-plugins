#!/bin/bash
# Chromium without sound, for the browser tests' CHROMIUM_BIN: else the tones some of our plugins play come out of the
# speakers of whoever works on this machine. CHROMIUM names one; without it, the newest that Playwright downloaded to a Mac.

# A test may point HOME elsewhere.
home=$(eval echo "~$(id -un)")
newest=$(ls "$home"/Library/Caches/ms-playwright/chromium-*/chrome-mac*/*.app/Contents/MacOS/* | sort -V | tail -1)
exec "${CHROMIUM:-$newest}" --mute-audio "$@"
