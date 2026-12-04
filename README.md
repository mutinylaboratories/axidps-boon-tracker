# Boon Tracker (axidps plugin)

Shows your boons big, so you can't miss them: each boon's icon, a countdown until your last
stack runs out, and your stack count. One window holds every boon you pick in a row or a column,
and a boon can say its name when it drops ("Stability down").

## Permissions

- **`combat`** (a deeper permission): the combat feed's `buff` and `buff_end` events are the
  only place a plugin learns which boons you have and for how long. The plugin reads only
  events whose target is you, and keeps nothing once a boon has run out.

## Settings

Open them in the hub at **Options → Plugins → Boon Tracker**. **Pop out** keeps the page open over
the game, so you can watch each change in the boons window as you make it.

### Switches in the hub's list

**Tenths of a second below 10 s** (on): under 10 seconds the countdown shows tenths, like 4.2,
instead of rounding up to 5.

![The countdown at 4.2 with tenths on, and 5 with them off](media/tenths.png)

**Stack count** (on): the number of stacks, in the corner, when there are two or more.

![Stability with a stack count of 3, and without it](media/stacks.png)

**Seconds since it came up** (off): how long the boon has been up, in blue, in the other corner.

![Stability with 12 seconds of uptime shown, and without it](media/uptime.png)

**Darken the icon as time runs out** (on): the icon darkens from the top as its time runs down.

![Stability darkened from the top with 4 of 10 seconds left, and the same without the darkening](media/sweep.png)

**Alert only in a fight** (on): the spoken alert (see Boons to track) stays quiet unless you, or
your pet, hit something or were hit in the last 15 seconds. Turn it off to hear it anywhere.

### On the settings page

**Countdown**: click a picture to put the countdown over the icon, below it, or to its right.
The pictures are drawn with your other settings.

![Stability with its countdown over the icon, below it, and to its right](media/countdown.png)

**When a boon is down**: a boon you don't have can be dimmed, shown in red with a red outline,
or hidden (it leaves the window until you have it again).

![A boon that is down shown dimmed, in red, and hidden](media/down.png)

**Layout and size**: click or drag along a bar; the boons window follows as you drag.

![The six sliders: Columns, Rows, Icon size, Countdown size, Turn red below and Opacity](media/sliders.png)

- **Columns** (4) and **Rows** (as needed): the boons fill the grid left to right, then down.
  If the grid has too little room, or would be bigger than axidps's 1000 × 1000 px window
  limit, the page says so, and the window draws it smaller.
- **Icon size** (128 px): from 24 to 384 px.
- **Countdown size** (1×): from half to three times the normal size.
- **Turn red below** (2 s): the countdown and an outline turn red and pulse when this little time
  is left; 0 never does.

  ![Stability with 6.4 seconds left, and in red with 1.4 seconds left](media/warning.png)

- **Opacity** (100%): how see-through the boons are, down to 10%.

  ![Stability at full opacity and at 50%](media/opacity.png)

**Boons to track**: click a boon to track it or stop tracking it. On a tracked boon:

- the **speaker** says its name when it drops ("Stability down"), or keeps quiet when crossed
  out. Clicking it on says the name once, so you hear it. Only Stability's is on at first.
  Boons that drop together are said one after another. It speaks when the game says the boon's
  last stack is gone, so a boon refreshed in time is never called down, and Stability used up
  on hits is called as soon as it goes.
- the **number** is its place in the window. Move it with the arrows, or drag the boons around in
  the window itself (not in Arrange, where axidps uses the mouse to move windows).

![The boon tiles: Stability, Quickness and Swiftness tracked, Stability's speaker on](media/track.png)

### Tips

- For only the boons over the game, with no window around them: in the hub's **Windows** tab,
  pick the window, turn on **See-through background** and turn off **Show title bar**. Place it
  in Arrange, where it shows a sample countdown.
- The spoken alert plays at axidps's plugin sound volume, set on axidps's own Notifications page.
- Dying or changing maps clears every boon at once, and never sets off the alert.
- The settings page sends its settings to the boons window on the plugin's own channel
  (`darkredbeard.boon-tracker`). Only settings travel on it, never combat data. The window
  keeps the last copy, so it starts with your settings before the page answers.

## Limits

What axidps's combat feed and plugin windows allow:

- **Stack counts are the most there can be.** The feed says when a stack is added and when the
  last one goes, but not when a single stack is used up or stripped. Stability spent on a
  hit keeps counting until it would have run out.
- **Up to about half a second late.** Events come in batches about twice a second.
- **Queued stacks are an estimate.** For boons that stack in duration the feed doesn't say
  which stack is ticking, so stacks are laid end to end in the order they came.
- **The window takes clicks.** A plugin window can't let clicks through to the game. With a
  boon that is down set to Hidden, it drops out of the grid, and with none up the window
  shrinks to axidps's smallest.
- **The boons move together.** A plugin has at most four windows and the settings page is
  one of them, so the boons share one window.
- **Nothing from before the plugin loaded.** A boon you already had shows from when it is next
  applied.
- **The icons come from axidps 1.1.5 or later.** The plugin bundles none: it shows axidps's own.
  With an older axidps each boon is a plain shape in its colour, and the window says to update.

## Developing

- `node --test` runs the tests (`*.test.js`: the buff model, settings, alerts and drawing).
- `node dev/serve.js` serves the window with a stand-in SDK that plays a 20-second scripted
  fight: open `http://127.0.0.1:8712/boon.html?boons=1122,740&size=96` (any setting can go in
  the query string; `edit=1` is Arrange mode, `scenario=none` sends nothing, `sdk=1.1.4` leaves
  out axidps 1.1.5's `buffIcon` and `sdk=broken` gives icon URLs that don't load, to see the
  plain shapes; axidps's boon icons are served from the installed axidps), or
  `settings.html` for the boon picker (what it would send shows in the console). axidps's own
  `axidps plugin preview` won't frame a `combat` plugin that isn't verified, so this is the way
  to look at it without a pass.
- `node dev/package.js` builds the store package, `dist/boon-tracker.zip`: the files the plugin
  runs on, checked with `axidps plugin check`, for a GitHub release (tag `v<version>`, asset
  `boon-tracker.zip`), which the axidps plugin store lists by itself once the first version is in.
- `axidps plugin check .` checks the manifest. `node dev/make-manifest.js axidps-plugin.json`
  writes it (edit the script, not the JSON).
- The README's pictures are in `media/` (not copied to the game). With `node dev/serve.js`
  running, `http://127.0.0.1:8712/dev/readme-art.html` draws the setting pictures with the
  plugin's own drawing code and axidps's Stability icon, and saves them there; `sliders.png`
  and `track.png` are screenshots of `settings.html` at 600 px wide (`bg=%23141821`).
- `node dev/make-voices.js [voice]` records the spoken alerts in `sounds/` ("Stability down" and so on) with
  a Windows text-to-speech voice (Microsoft Zira Desktop unless another is named), trims the
  silence, and checks each is a WAV axidps plays (16-bit PCM, at most 512 KB and 10 s).
- In the game, with a developer pass and developer mode on: `node dev/deploy.js` copies the
  plugin into `../axidps-boon-tracker-live` (or a folder you name), and that folder is the
  one linked into `%APPDATA%\axidps\plugins\` and enabled in the hub's Plugins tab. axidps
  reloads a plugin 0.2 s after its files stop changing, so it never loads this folder while it
  is half edited: the script runs the tests, checks the manifest is current, and then writes
  every changed file at once, so axidps reloads once. When the manifest changed it reloads the
  windows once more 2 s later, since axidps has left the hub's settings page empty after a new
  manifest until they reload again. If a page ever comes up blank,
  `node dev/deploy.js --reload` re-dates the pages so axidps reloads the plugin's windows
  without a game restart; turning the plugin off and on in the hub loads it afresh too.

Files: `model.js` (the buff model and countdown text, no DOM), `config.js` (the settings both
windows read), `draw.js` (the drawing), `boon.html`/`boon.js` (the boons window),
`settings.html`/`settings.js` (the settings page), `axidps-plugin.json`. Each boon's icon is a page
image under the canvas (`draw.js` places them): axidps's browser shows an SVG as an image but
draws nothing from one on a canvas.

## Credits

Boon icons © ArenaNet. The plugin bundles none: it shows the ones axidps ships with its meter
(`axidps.buffIcon`), SVGs that stay sharp at any size. axidps and its plugin SDK are by
darkharasho.
