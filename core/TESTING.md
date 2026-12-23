# Testing the demos on shimmer-host-core (DEV-1541)

Local branch only. Serve the repository root (`python -m http.server 8230`, or any static server) and open
`http://127.0.0.1:8230/<demo>/index-core.html` in Chrome or Edge. Web Bluetooth needs a click and a secure
origin: `127.0.0.1` and `localhost` count. Add `?mock=1` to run on the recorded Shimmer3R with no hardware
(no chooser opens).

Automated: `node --test core/test/demos.test.mjs` (the demos' data layers on the recorded sensor) and
`node --test shimmer-extension/tests/core-link-check.mjs` (the extension's link).

## Two things to know before testing

1. **Configure goes to the running unit by its setting commands, as the web SDK's did** (host-core C ABI
   30, `writeRunningSettings`): the rate, the sensors, the GSR range and the expansion power, with no
   configuration write. The firmware copies each value into its configuration image, so a new connection,
   Consensys and SD logging see the demo's rate and sensors afterwards, until something sets others.
   Whether the unit keeps them across a power cycle has not been checked. The unit refuses them while it
   logs to its SD card. A setting with no such command (a range, one sensor's own rate) is an error unless
   the unit already has that value.
2. **A configuration write over BLE is not acknowledged by unit 5A9A** (a Shimmer3R on LogAndStream
   v1.01.027): no ACK to SET_INFOMEM within 2 s, then the link drops and the unit returns about 3 s later
   unchanged. The Capture app and the Python binding (a different BLE stack) do the same on it; B220 (a
   Shimmer3R) and 813F (a Shimmer3) take it. That is why the demos moved off the configuration write: the
   setting commands work on 5A9A. `configure(session, options, { persist: true })` is the write, for a
   page that wants it.

## Results so far

Windows 11, Chrome 158, Web Bluetooth, driven through Chrome's own chooser; the page's log and the BLE
notification count are the evidence. 5A9A is a Shimmer3R ECG/EMG/Resp (SR47-8-1) on v1.01.027; 813F is a
Shimmer3 with the GSR board.

| Demo | Unit | Result |
|---|---|---|
| break-gyro | 813F, B220, 5A9A | Configure (51.2 Hz, gyro) taken; streamed 8 s each: 4,314 B, 4,270 B, 4,402 B; raw gyro counts in the log; disconnect clean |
| spell-gyro | 813F, B220, 5A9A | Configure, stream 8 s (about 4.3 kB, 4.4 kB on 5A9A), disconnect: passed |
| video-ppg | 813F | Configure (128 Hz, GSR and PPG, GSR auto-range) taken; streamed 8 s, 8,876 B in 77 notifications: passed (the PPG needs an optical probe, the GSR the electrodes) |
| punch-highG | 813F | Connects, then "Inquiry failed": a Shimmer3 has no high-g accelerometer (the demo is for the Shimmer3R's ADXL371) |
| punch-highG | B220 (Shimmer3R IMU) | Configure (51.2 Hz, high-g) taken; streamed 8 s, 4,314 B in 227 notifications: passed. 5A9A has no high-g sensor |
| break-emg | 5A9A | Configure (256 Hz, EMG 16-bit, ExG registers first) taken; streamed 8 s, 17,052 B in 1,733 notifications, EMG values in the log |
| rythmgame-emggyro | 5A9A | Configure (256 Hz, gyro and EMG) taken; streamed 8 s, 27,016 B in 2,893 notifications |
| brick | 5A9A and 813F; B220 and 813F | Two sessions at once, both configured (128 Hz gyro), both streamed 10 s (13.9 kB and 21.9 kB; 13.7 kB and 27.6 kB), both disconnected clean: passed |
| consensys-export, Set RTC | 813F, 5A9A | Clock set and acknowledged on each: passed |
| Shimmer Companion | 6E24 | Run on 2026-12-17: see the next section. (Before that, not run on hardware.) |

### Run again on host-core main, C ABI 36 (2026-12-17)

The binding was re-vendored from host-core `bee0a43` (main, with the C ABI 35 and 36 changes merged),
then the demos ran on three units through Chrome's chooser. 5A9A is a Shimmer3R ECG/EMG/Resp, B7ED a
Shimmer3 with an ExG board (BLE name S3BLE-B7ED), 6E24 a Shimmer3R with the GSR board and a PPG probe on
two fingers.

| Demo | Unit | Result |
|---|---|---|
| break-emg | 5A9A, B7ED | passed on both |
| rythmgame-emggyro (gyro and EMG, 256 Hz) | 5A9A | passed after a power cycle (see below) |
| spell-gyro | B7ED | passed |
| video-ppg | 6E24 | passed (PPG pulse and GSR) |
| punch-highG | 6E24 | passed |
| Shimmer Companion extension | 6E24 | passed (load unpacked, connect, live GSR and PPG) |

Two things the run showed:

- **A unit still held by an earlier session refuses the setting commands.** The rhythm game on 5A9A,
  opened right after the EMG demo in another tab, stopped with "running settings: sampling rate 256 Hz,
  sensors 400010: refused (NACK)". After closing the other tab and switching the unit off and on, the
  same page passed. Close a demo's tab (or press Disconnect) before opening the next one, and
  power-cycle if a unit refuses.
- **B7ED did not connect at first.** The page said only "Connect failed"; the real error now follows
  it in the log. It connected on a later attempt; what changed (a reload, a power cycle or removing the
  Windows pairing) was not recorded.

- **The settings survive a power cycle (5A9A).** Read over BLE with the Python binding: the unit ran
  512 Hz with sensors bytes `180000`. `write_running_settings` (256 Hz, `400010`: the rhythm game's set-up,
  by the setting commands, no configuration write) was taken, "2 setting command(s) written and read
  back", and a new connection read 256 Hz and `400010`. After switching the unit off and on, a new
  connection still read 256 Hz and `400010`. The firmware keeps what the setting commands set. 5A9A was
  then set back to 512 Hz and `180000`. One unit only; a refused setting was not tried.

## Checklist

Do each on the unit named, side by side with the original page (`index.html`) as the reference. Write what
you saw against each line: the page's own status text, and whether the numbers move.

### All demos, first

- [ ] Open `index-core.html?mock=1`: the page loads with no red error in the console (F12), and the demo's
      steps run on the recorded sensor (the gyro demos show moving numbers; the high-g and EMG demos say
      the recorded sensor has no such channel).
- [ ] Open the original `index.html` of the same demo in another tab, to compare.

### break-gyro and spell-gyro (Shimmer3R or Shimmer3, gyroscope)

- [ ] Scan: the chooser lists the unit (a Shimmer3 as `S3BLE-XXXX`, a Shimmer3R as `Shimmer3R-XXXX-BLE`) and the page says it is selected.
- [ ] Configure: the log gives the rate (51.2 Hz) and the channel count, with no error.
- [ ] Start streaming: numbers appear within 2 s and change when you rotate the unit. Rotate about each axis in turn: each axis responds, with the same sign as on the original page.
- [ ] break-gyro: the paddle follows a twist; a slow twist below the 1000-count threshold is ignored and a quick one moves it, as on the original page. spell-gyro: train Thunder, Inferno and Torrent with 3 casts each; a cast then scores its own spell and not the others.
- [ ] Let it run 5 minutes: no stall and no growing lag between a movement and the response.
- [ ] Disconnect, then Scan the same unit again: it reconnects. (If the chooser lists nothing, close Chrome fully and reopen it: Windows keeps a failed connection until then.)
- [ ] Switch the unit off while streaming: the page says the link ended and its buttons are ready to connect again; no frozen page.

### brick (two Shimmers, or one)

- [ ] Device A (Move): Scan, Configure (128 Hz gyro), Stream; tilting moves the piece left and right.
- [ ] Device B (Rotate): the same on a second unit; a flick rotates the piece. Both streaming at once for 3 minutes with neither dropping.
- [ ] Disconnect one role: the other keeps working.

### video-ppg (a Shimmer with GSR and PPG: a Shimmer3 GSR+, or a Shimmer3R with the GSR+ board)

- [ ] Configure: the log shows 128 Hz and the GSR and PPG channels.
- [ ] Stream with the optical probe on a finger and the electrodes on two others: the PPG chart shows a pulse waveform, and the GSR rises when you press the electrodes harder and falls when you ease off. Compare the BPM figure and the shape with the original page on the same finger.
- [ ] Take the probe off: the waveform flattens, with no exception.

### punch-highG (a Shimmer3R with a high-g accelerometer)

- [ ] Configure, then Stream. Held still, the high-g Z reads about the count for gravity; a punch gives a punch count and a peak score; Reset High Scores clears them.
- [ ] On a unit without the sensor the page must say so rather than hang (today it says "Inquiry failed").

### break-emg and rythmgame-emggyro (a Shimmer3R with an ExG board and electrodes)

- [ ] Configure sets the EMG preset (rate, 16-bit EMG, internal expansion power) with no error.
- [ ] Stream: clenching the muscle raises the signal and the game reacts; relaxing returns it. Compare with the original page on the same muscle.

### consensys-export, Set RTC

- [ ] Click Set RTC and choose a Shimmer3, then a Shimmer3R: "RTC set to (the time) ✓ (device acknowledged)", and the sensor reports that time afterwards (Capture's General tab, Read).
- [ ] Cancel the chooser: "No device selected", and the button works again.
- [ ] Folder packaging (not moved): pick a trial folder and build the ZIP exactly as on the original page.

### Shimmer Companion extension

Load `shimmer-extension/` unpacked (chrome://extensions, Developer mode, Load unpacked), open a page, and
click the toolbar button.

- [ ] Connect: the chooser lists the Shimmer, the panel says Connected and shows the device name, and the extension's console has no error.
- [ ] The live GSR and PPG traces draw from the moment of connecting, before Start Recording.
- [ ] Start Recording, run 2 minutes, Stop: the CSV has rows at the device's own timestamps, about 128 a second, with no gaps; the timeline and screenshots work as before.
- [ ] Switch the unit off: the panel says "Connection lost" and the button says Reconnect.
- [ ] Cloud upload, if you use it, still gets the device MAC from the connected unit.
- [ ] `node tools/package.mjs` writes a ZIP. It now contains the library, so do not upload it.

### Verisense

Not moved. The Verisense page still runs on the web SDK: host-core has no browser link for it yet.
