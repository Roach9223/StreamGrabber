# StreamGrabber

![A floating video player with a green play button shedding grey ad rectangles on a dark background](docs/marketing/social-preview-1280x640.jpg)

Paste a live-sport aggregator match link, click Convert, click Stream. mpv opens with the raw HLS feed and none of the page around it. No ads, no popunders, no browser tab.

![StreamGrabber after a Convert: the stream URL and referer filled in, a verified badge, and the big Stream button](docs/screenshot.png)

## Download

| Your computer | Download |
| --- | --- |
| Windows 10 or 11 | [StreamGrabber.exe](https://github.com/Roach9223/StreamGrabber/releases/latest/download/StreamGrabber.exe) |
| Mac with Apple Silicon (M1 or later) | [StreamGrabber-mac-apple-silicon.dmg](https://github.com/Roach9223/StreamGrabber/releases/latest/download/StreamGrabber-mac-apple-silicon.dmg) |
| Mac with an Intel chip | [StreamGrabber-mac-intel.dmg](https://github.com/Roach9223/StreamGrabber/releases/latest/download/StreamGrabber-mac-intel.dmg) |

Each link is the newest version. Older ones are on the [releases page](../../releases).

### Windows

Run the exe. It needs two things that are almost certainly already on your machine:

- **mpv.** `winget install mpv` if you don't have it. The app finds it in the usual install spots and on PATH, or you can point it at `mpv.exe` in Settings.
- **Microsoft Edge or Google Chrome.** StreamGrabber drives one of them headlessly to read the match page. Edge ships with Windows, so this is normally nothing to do.

Windows SmartScreen will warn on first run because the exe isn't code-signed. Click "More info", then "Run anyway".

### Mac

Open the disk image and drag StreamGrabber onto Applications. It needs:

- **mpv.** `brew install mpv` with [Homebrew](https://brew.sh), or put an `mpv.app` build in Applications. The app looks in both places, and you can set the path in Settings.
- **Google Chrome, Microsoft Edge or Brave.** StreamGrabber drives one of them to read the match page, and its window is a window of that browser, so it sits under that browser's icon in the Dock. Safari will not do.

The app is not signed with an Apple Developer ID, so macOS stops it the first time:

1. Open StreamGrabber. macOS says it cannot check the app. Click Done.
2. Go to System Settings, Privacy & Security, scroll to the bottom and click Open Anyway beside StreamGrabber.
3. Confirm. From then on it opens like any other app.

On macOS 14 and earlier, right-click the app and choose Open instead. From Terminal, `xattr -dr com.apple.quarantine /Applications/StreamGrabber.app` does the same job.

## Using it

1. Paste the match page link (or an embed page link; both work) and press Enter or Convert. The Paste button reads your clipboard and converts in one click. The log under the box shows what the resolver is doing.
2. The stream URL and the referer land in two editable fields with copy buttons. A badge says whether the manifest verified.
3. Stream. mpv opens. The exact command line that ran is shown under the button and can be copied.

Ctrl+Enter (Cmd+Enter on a Mac) streams from anywhere on the page. Test fetches the manifest with the current referer and tells you what came back, which is the first thing to check when mpv opens and closes again.

Before a game the player site usually has nothing up yet: either its event page is down or the stream slot answers 404. The app says which, and offers **Watch for kickoff**. That retries every minute and starts mpv by itself the moment the stream appears, so you can paste the link early and walk away.

The last stream and the seven before it stay in the Recent list, so a game can be restarted without touching the aggregator page again. That helps when the page is down or the ads are worse than usual. Settings live in `%LOCALAPPDATA%\StreamGrabber\config.json` on Windows and `~/Library/Application Support/StreamGrabber/config.json` on a Mac.

Closing the window quits the app. There is no console; if something goes wrong at startup, `streamgrabber.log` beside the config file has the details. `StreamGrabber.exe --console` keeps a terminal open on Windows, and on a Mac `/Applications/StreamGrabber.app/Contents/MacOS/StreamGrabber --console` in Terminal does the same.

## How it works

Those match pages wrap a player from another site in an iframe, and that player pulls an HLS manifest whose URL is scrambled in an inline script. The manifest host only answers properly when the request says it came from the player site, and from a browser. Some hosts go further and disguise every video segment as a PNG so an image CDN will store it; a browser player skips the fake header, mpv does not. StreamGrabber loads the page in a headless browser, watches the network for the manifest, notes which site requested it, and then plays it through a small relay on localhost that sends the right headers, rewrites the playlist, and strips the PNG wrapper off each segment:

```
& 'C:\Program Files\MPV Player\mpv.exe' --no-ytdl 'http://127.0.0.1:47811/relay/<session>/index.m3u8'
'/opt/homebrew/bin/mpv' --no-ytdl 'http://127.0.0.1:47811/relay/<session>/index.m3u8'
```

The first line is Windows, the second a Mac.

The relay only fetches URLs it has seen in that stream's own playlists, and the app stays running while mpv is pulling from it, even if you close the window.

Nothing is hardcoded to a particular site. The resolver tries, in order:

1. Network capture across every frame: a response with an HLS content type, an `.m3u8` URL, or a body starting with `#EXTM3U`.
2. Poke the player (video element, play buttons, the iframe itself) and keep watching.
3. Decode inline scripts. Each one runs in a sandboxed VM where hls.js, jwplayer, video.js and `<video>.src` are stubs that record whatever URL they are handed. A brute-force pass also tries hex, base64 and single-byte XOR for every key.
4. Verify the manifest with the referer. If it comes back truncated, try the other candidate origins, then no referer, and warn if none work.

Ad hosts are blocked, popunders are closed as they open, and images, fonts and media are skipped so the page loads fast. A convert takes three to six seconds.

## When it fails

- **No player iframe was found**: the link is probably the site home or a listing, not a match page. Paste the match page, or the embed page directly.
- **The player page is down (404)**: the player site takes event pages down outside the game window. Nothing to grab yet. Turn on Watch for kickoff.
- **Not live yet**: the stream slot was found but the host has nothing there. Same answer: Watch for kickoff.
- **Loaded but never fetched a manifest**: the site changed its player, or the stream is gone. Convert again; if it keeps happening, open an issue with the log.
- **Manifest did not verify**: the host wants a different referer. Edit the Referer field and press Test until it reports a complete manifest.
- **mpv not found**: `winget install mpv` on Windows or `brew install mpv` on a Mac, or set the path in Settings.
- **No Chromium-based browser found**: install Edge or Chrome (Brave also works on a Mac), or set `STREAMGRABBER_BROWSER` to the path of any Chromium binary.

## Running from source

```
npm install
npm start
```

Node.js 18 or newer, on Windows or a Mac. `StreamGrabber.cmd` does the same on Windows with a first-run install. From the terminal, `node resolve.js <url>` prints the stream URL and referer as JSON and nothing else.

## Building it

```
npm run build        # Windows: dist/StreamGrabber.exe
npm run build:mac    # Mac: dist/mac-<arch>/StreamGrabber.app and a .dmg
npm run smoke -- dist/StreamGrabber.exe
```

The Windows build bundles Node, the app and playwright-core into `dist/StreamGrabber.exe` with pkg, then stamps the icon and version info. If the app in `dist` is running and its exe is locked, `node tools/build.js --out build/preview` builds into another folder. The Mac build has to run on a Mac: it wraps the same bundle in an app, signs it ad hoc and writes the disk image. `--arch x64` makes the Intel one. `npm run icon` re-renders `icon.ico` and `icon.icns` from the SVG in `tools/make-icon.js`.

`npm run smoke` starts a built copy, converts a match page served from the test itself, and plays the result through the relay. No outside network.

## Releasing

Set the version in `package.json`, then push a tag with the same number:

```
git tag v1.6.0
git push origin v1.6.0
```

GitHub Actions builds the exe and both disk images, runs the tests and the smoke test on each, and attaches them to a draft release. Publish the draft and the download links at the top of this page point at it.

## The Betting section

StreamGrabber does no betting math and ships with no betting data. The Betting item in the rail and the Bet button on NFL game rows only appear when a separate engine answers on this PC at `http://127.0.0.1:47823`. That engine is not part of this repo. Without it the app looks and works the way it always has.

Once a game kicks off, its Bet window turns into a tracker: the picks made before kickoff, each against the box score the engine reads, marked won, lost, ahead or behind. The Betting view lists those games first. Before kickoff each game shows a countdown to its final call, the moment the engine buys fresh lines and locks its picks. The Betting view and each Bet window open with the best single bets, ranked by edge, and chips that narrow the list to props, moneyline, spread or total. A game line card shows the fair price for each side and what DraftKings and FanDuel charge for it.

Two optional keys in `config.json` control it:

```
"bets": { "url": "http://127.0.0.1:47823", "start": "C:\\path\\to\\engine.cmd" }
```

`url` must be a loopback address. `start` is a command the app runs when it opens and the engine is not answering. The app stops it again on quit.

## Layout

- `server.js` local HTTP server, config, mpv launch, the app window
- `resolver.js` the page-to-manifest logic
- `browsers.js` finds Edge, Chrome, Brave or a cached Chromium
- `resolve.js` CLI wrapper
- `bets.js` passes requests to the optional betting engine on this PC
- `public/` the UI, one HTML file plus fonts (Space Grotesk and DM Mono, both SIL OFL)
- `tools/` icon and build scripts, the tests and the smoke test
- `.github/workflows/release.yml` builds and tests a release for Windows and Mac

MIT licensed.
