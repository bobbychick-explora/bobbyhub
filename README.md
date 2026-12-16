# BobbyHub

Workspace for Even Hub plugins for the Even Realities G2 glasses. The starter in `apps/starter` uses Vite, TypeScript, and the official Even Hub SDK. It displays a tap counter on the glasses and opens the system exit confirmation on a double-tap.

## Regression tests

Run `npm test` from the repository root after `npm ci`. The tests use locally installed Google Chrome, temporary loopback Vite servers, a simulated glasses bridge and a synthetic Ultimate Guitar chart. They do not need a connected G2 or a Cloudflare account.

## Codex skills

Open BobbyHub in Codex to use the 15 Even Hub skills in [`.agents/skills`](.agents/skills). For example, ask `$glasses-ui` to lay out a G2 screen, `$handle-input` to wire a swipe, or `$simulator-automation` to verify that Countdown pauses and resumes. For packaging tasks, use the workspace commands below with `$build-and-deploy`.

The skills are copied from [Even Realities’ Everything EvenHub repository](https://github.com/even-realities/everything-evenhub/tree/ff9d3b9a8861cd4a71032c16657a3352f8733cb2/plugins/everything-evenhub/skills) at commit `ff9d3b9` and retain the upstream [MIT license](.agents/skills/LICENSE).

## Countdown

The countdown in `apps/countdown` starts at one minute. On the glasses, tap to start, pause, resume, or restart after time runs out. Swipe up or down to set the duration while ready or finished. While paused, swipes change the remaining time for the current run. Reset and restart still use the configured duration. An isolated swipe changes the time by one second. Rapid swipes in the same direction build up to one minute per swipe. Pause swiping or change direction to return to one-second steps. Double-tap to request the system exit confirmation. The companion page lets you set an exact duration from 1 second to 59 minutes, 59 seconds and reset the timer.

The glasses show large segmented digits that move directly to the upper-left when the timer starts. A dim progress line shows how much time is left, and native gesture hints appear when the timer is stopped. The timer updates individual containers in place to avoid a full redraw. See [Even Hub’s UI/UX Design Guidelines](https://hub.evenrealities.com/docs/build/design-guidelines) and [Display & UI System](https://hub.evenrealities.com/docs/build/display).

Run `npm run dev --workspace @bobbyhub/countdown`, then `npm run simulate --workspace @bobbyhub/countdown` in a second terminal. For QR testing, follow the instructions below using port `5174` and the `@bobbyhub/countdown` workspace for both commands. Package it with `npm run pack --workspace @bobbyhub/countdown` to create `apps/countdown/countdown.ehpk`.

### Countdown Dashboard widget

Open **Even Hub → profile → Developer hub → Widget preview** in the Even Realities app and scan the countdown project’s existing QR code. Check **Card** and **Expanded**, then select **Add to Dashboard**. Use **Reload** to fetch the latest status while testing. Use **Prototype Mode** with the same URL to operate the timer. Widget preview requires Even Realities App 2.5.0 or later and a phone that can reach the dev server. See the [Even Hub widget guide](https://hub.evenrealities.com/docs/build/widgets).

The widget refreshes every minute while the phone app is running. It shows the expected finish time while running, the remaining time while paused, and the completion state after expiry. The Card says **Open for controls** and the idle Expanded view says **Ready**. The dev server handles widget data on the local network.

For an installable widget package, run the status service with `npm run widget:serve --workspace @bobbyhub/countdown` and expose `/widget/status` through your HTTPS host. Set `COUNTDOWN_WIDGET_ENDPOINT` to that full HTTPS URL when running the countdown pack command. With this variable unset, the pack command creates the plugin package and the widget remains available through local QR preview.

## Fretline

Fretline opens the songbook. Choose the practice song, open a saved song, or add your own chart. Put chord names in brackets where they change, such as `[G]Morning light on the [D]windowsill`. Select a chord on the phone to see its fretboard diagram. On the glasses, diagrams follow the current lyrics. Use **Edit chart** to add custom shapes by entering the frets from low E to high e.

Cifra Club imports read the arrangement’s BPM when available. Ultimate Guitar imports use the most common tempo in the chart’s strumming patterns. Check the BPM in the editor before saving. On the phone, select **Tempo** or the displayed BPM, enter a tempo or tap along to the beat, then choose **Apply tempo**. Fretline divides BPM by beats per line (default 8) to estimate scroll speed. Adjust beats per line to match the arrangement. Lines that wrap across G2 screens share the same time.

Songs without a tempo start at 10 lines per minute. Moving the speed slider overrides the calculated rate for that song until you apply a tempo again. On the glasses, tap to start or pause, swipe to move through the chart, and double-tap for the system exit prompt.

To import an Ultimate Guitar chart, open its print page and save it as a PDF with selectable text. In Fretline, choose **Import PDF**, select the file, and review the editable chart before saving. The PDF is read on your device.

**Import Link** accepts public Cifra Club song and arrangement links and Ultimate Guitar Chords and print links. The local prototype fetches the chart through the development server. The Vercel relay works with Ultimate Guitar, but Cifra Club has declined its requests. When a site declines, choose **Open chart in browser** and complete any checks there. Save the loaded chart as HTML where supported, or print it to PDF. Return to the import dialog and select **Choose saved page or PDF**. HTML files containing the original chart data preserve BPM when available. Use PDF for transposition or instrument settings. Both file types are parsed on your device.

Installed builds use the [Fretline Vercel relay](https://fretline-import.vercel.app/api/ultimate-guitar) for link import. The package requests network access to that relay origin. Run `node apps/fretline/server/build-vercel.mjs` from the repository root to bundle just the function. Deploy the linked directory with `vercel deploy --prod --cwd apps/fretline/vercel.local` after confirming the project is `bobbychick1/fretline-import`. The separate Cloudflare Worker remains available to older packages. Set `FRETLINE_IMPORT_RELAY` at pack time to use a different HTTPS relay, or set it to an empty string for a package with PDF import only.

```sh
npm run dev --workspace @bobbyhub/fretline
npm run simulate --workspace @bobbyhub/fretline
npm run pack --workspace @bobbyhub/fretline
```

Open [Fretline in your browser](http://127.0.0.1:5176/) or run the simulator in a second terminal. Packaging produces `apps/fretline/fretline.ehpk`.

## Local setup

Use Node.js 24 with npm. Node.js 22.13 or later in the 22.x series is also supported. If you use nvm, run `nvm install` and `nvm use` from the repository root.

```sh
npm ci
npm run dev
```

With the dev server running, open a second terminal at the repository root and run `npm run simulate`. The simulator loads `http://127.0.0.1:5173/` and displays “BobbyHub is ready.” Click to increment the counter. On the glasses, double-tap to request the system exit confirmation. See the [Even Hub Simulator guide](https://hub.evenrealities.com/docs/test/simulator).

## Test on Even G2

1. Pair the glasses in the Even Realities phone app and update their firmware. Sign in to the Even Hub website with the same account, then restart the phone app to enable developer features. See the [Even Hub quickstart](https://hub.evenrealities.com/docs/get-started/quickstart).
2. Put the computer and phone on the same network. Start `npm run dev -- --host 0.0.0.0` to make the server reachable from your phone.
3. Run `npm run qr -- --url http://192.168.1.100:5173/`, replacing the example IP with your computer’s LAN address. Scan the QR code in the phone app’s Prototype Mode and keep the server running. See [Even Hub local testing](https://hub.evenrealities.com/docs/test/local-testing).

## Build and package

```sh
npm run build
npm run pack
```

`build` type-checks and builds every app. `pack` builds the starter and produces `apps/starter/bobbyhub-starter.ehpk`. Both run locally without an Even Realities login. The CLI derives the minimum phone app version from the pinned SDK release. App registration, private testing and submission are described in the [Even Hub CLI guide](https://hub.evenrealities.com/docs/cli).

## Add a project

Use `apps/starter` as a starting point for another app under `apps/`. Give it a unique npm workspace name and an Even Hub package ID in `app.json`. Keep the SDK version in `package.json`, `min_sdk_version` in `app.json`, and the pack command’s `--sdk-ver` in sync. Run `npm install` from the repository root to update the shared lockfile. Use `npm run dev --workspace <name>` or `npm run pack --workspace <name>` to work on that app.
