# Call — fake incoming-call PWA for iPhone

A tiny web app that rings with a realistic-looking incoming call after a delay you choose — a classic personal-safety trick for politely getting out of a meeting, a date, or any situation you'd rather leave.

No servers, no accounts, no data leaves the phone. Everything (including the ringtone, which is synthesized on-device) works offline once installed.

## Install on iPhone

1. Host this folder anywhere that serves HTTPS (GitHub Pages works: repo **Settings → Pages → Deploy from branch**).
2. Open the URL in **Safari** on the iPhone.
3. Tap **Share → Add to Home Screen**.
4. Launch it from the home-screen icon (not Safari). It runs fullscreen with the real iOS status bar on top, so it looks like a native call.

## How to use

1. Open the app, set the caller name, an optional contact photo, and the delay.
2. Tap **Start**. The screen goes **black**, like a phone that's asleep — nothing on screen gives the app away while you wait.
3. When the timer fires, the phone shows a full iOS-style incoming-call screen and plays a marimba-style ringtone.
4. **Accept** goes to a working in-call screen: live call timer, mute/speaker toggles, and a keypad that plays real DTMF tones. **Decline** or **End** drops back to the black screen, like a phone going back to sleep.

### Stealth gestures (on the black waiting screen)

- **Triple-tap** — ring *right now* (no need to wait for the timer).
- **Press and hold 2 seconds** — cancel and go back to setup.

So in front of other people you never have to show a settings screen: arm it in advance, or triple-tap in your pocket.

## Realism details

- Uses the iOS system font, exact iOS call-screen layout, colors, and button behavior.
- `black-translucent` status bar → the **real** clock, signal, and battery indicators are shown during the "call".
- In-call buttons actually respond (mute/speaker highlight, keypad opens and beeps), so it holds up if someone glances at the screen.
- The home-screen icon and name ("Call", green phone glyph) look like a normal phone utility.
- Long-press callouts, text selection, and pinch zoom are disabled so nothing web-like can pop up mid-"call".
- A screen wake lock (iOS 16.4+) keeps the display on while armed.

## iOS limitations to know

- **Keep the app in the foreground while armed.** iOS freezes web-app timers when the app is closed, backgrounded, or the phone is manually locked. The black waiting screen exists exactly for this — it *looks* off while staying awake. (If the app does get backgrounded, it rings as soon as you reopen it past the due time.)
- Web apps can't vibrate on iOS, so there's no fake vibration — leave the ringtone on.
- The ringtone plays through the media channel and follows the silent switch/volume like any web audio.

## Development

Plain static files — no build step. Serve the folder with any static server:

```sh
python3 -m http.server 8000
```

- `index.html` — all four screens (setup, black idle, incoming, in-call)
- `css/style.css` — iOS-styled UI
- `js/app.js` — timers, gestures, WebAudio ringtone + DTMF, wake lock, settings persistence
- `sw.js` / `manifest.webmanifest` / `icons/` — PWA install + offline support
