# ZapOop

Single-screen tactile toy built as a mobile-first web app.

## Features

- Press-and-hold central orb to start a run
- Session score that rises automatically, with random bonus bursts
- Web Audio generated sound effects with per-sound enable, volume, and weight controls
- Vibration feedback on supported devices
- Lightning-style canvas effect between the orb and the current finger position
- Motion-triggered chaos surge during an active run
- Persistent high score and sound settings via `localStorage`

## Run

Open [index.html](./index.html) in a mobile browser, or serve the folder with any static file server.

For the best effect, use a phone browser that supports:

- Pointer events
- Web Audio
- `navigator.vibrate`
- `devicemotion`
