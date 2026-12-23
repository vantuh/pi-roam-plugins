# Paste a sign-in link

Pi Roam keeps a browser's sign-in in `localStorage`. An app added to an iPhone's Home Screen has storage of its own,
not Safari's, and no address bar, so it opens signed out and a sign-in link opened in Safari never reaches it.

This plugin adds a field at the bottom of the signed-out page: paste a sign-in link (Your settings → Sign-ins and
security → Sign in another device) and press **Sign in**. The link's path and token open at the page's own address,
inside the app, which then keeps its own sign-in.

The field wears the Catppuccin theme's composer look (the theme plugin doesn't run on a signed-out page, so the colours
are kept here): square, crust behind a surface1 frame that turns mauve while you write and red for a refused link, the
button a filled mauve square. Mocha for dark, Latte for light, by the theme last seen in this browser, else the device.
