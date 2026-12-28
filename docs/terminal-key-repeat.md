# A held key does not repeat (macOS)

Holding a letter in the terminal (`j` / `k` in nvim) types it once, while the arrows repeat: macOS holds the letter back
for its accent menu (é, è…), and the terminal takes letters from text input. Turn
the menu off for the app, once per Mac, then quit it fully (Cmd+Q) and open it again:

```sh
defaults write com.earendil.pi-roam ApplePressAndHoldEnabled -bool false
```

It holds for the whole app, so letters repeat in the composer too and the accent menu is gone there. For Pi Roam in
Chrome, the same with `com.google.Chrome`. Undo: `defaults delete com.earendil.pi-roam ApplePressAndHoldEnabled`.
