// DEV-1541: the demos' data layers on the core binding, with no hardware.
//   node --test core/test/
// A recorded Shimmer3R (host-core's shimmer3r_session trace, copied to vendor-core/traces/) is the
// stream; channel lists of other boards come from host-core's SD-file recordings (sd-channels.json,
// names only) because there is no recorded BLE stream with ExG, high-g or PPG on.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { configure, connect, loadCore, plan, resolve, sensorKeys } from "../shimmer-core.js";
import { TraceSensor } from "../../vendor-core/logandstream/index.js";
import { steer } from "../../break-gyro/steer.js";
import { gyroXYZ } from "../../spell-gyro/feed.js";
import { createEmgProcessor, readEmg } from "../../break-emg/emg-processor.js";
import { createPunchDetector, hgAccelZ } from "../../punch-highG/detector.js";
import { readPpgGsr } from "../../video-ppg/feed.js";
import { ShimmerGyroController } from "../../brick/controller-core.js";

const here = (p) => new URL(p, import.meta.url);
const lib = await loadCore(await readFile(here("../../vendor-core/logandstream/shimmer_logandstream.wasm")));
const recording = await readFile(here("../../vendor-core/traces/shimmer3r_session.trace"), "utf8");
const sdChannels = JSON.parse(await readFile(here("sd-channels.json"), "utf8"));
const sensor = () => new TraceSensor(lib, [recording]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A frame as the shim hands it over, for a channel list and one row of values. */
const frameOf = (channels, valueOf) => ({
  get: (name, format = "raw") => {
    const i = resolve(channels, name, format);
    return i < 0 ? undefined : valueOf(channels[i]);
  },
});
const names = (channels) => new Set(channels.map((c) => c.name));

/** The recorded stream, framed: resolves with the first `n` frames. */
async function frames(n) {
  const got = [];
  const shimmer = await connect(lib, { link: sensor(), onFrame: (f) => got.length < n && got.push(f) });
  await shimmer.startStreaming();
  while (got.length < n) await sleep(50);
  await shimmer.stopStreaming();
  await shimmer.close();
  return got;
}

test("gyro: the shim's raw read is the wire's int16, calibrated is deg/s", async () => {
  const [f] = await frames(1);
  const raw = [f.get("GYRO_X"), f.get("GYRO_Y"), f.get("GYRO_Z")];
  assert.deepEqual(raw, [-8, 24, 1]); // first sample of the recording
  // the same three int16 little-endian, side by side in the recorded bytes
  const hex = recording.split("\n").filter((l) => l.startsWith("call\treceive")).map((l) => l.split("\t").pop()).join("");
  const le = raw.map((v) => (v & 0xffff).toString(16).padStart(4, "0").replace(/(..)(..)/, "$2$1")).join("");
  assert.ok(hex.includes(le), `bytes ${le} are in the recorded stream`);
  assert.ok(Math.abs(f.get("GYRO_X", "cal") - 0.0702) < 1e-3, "calibrated gyro X is in deg/s");
  assert.ok(f.get("TIMESTAMP") > 0 && f.get("TIMESTAMP", "cal") > 0);
  assert.equal(f.get("NOT_A_CHANNEL"), undefined);
});

test("break-gyro: steer() reads gyro Z from the recorded stream and applies the 1000-count rule", async () => {
  const all = await frames(40);
  const steered = all.map(steer);
  assert.ok(steered.every((s) => s && [s.gx, s.gy, s.gz].every(Number.isFinite)));
  assert.ok(steered.every((s) => s.left === false && s.right === false), "a gyro at rest steers nowhere");
  const at = (gz) => steer({ get: (n) => (n === "GYRO_Z" ? gz : 0) });
  assert.deepEqual([at(1500).left, at(1500).right], [false, true]);
  assert.deepEqual([at(-1500).left, at(-1500).right], [true, false]);
  assert.deepEqual([at(1000).left, at(1000).right], [false, false]);
  assert.equal(steer({ get: () => undefined }), null);
});

test("spell-gyro: gyroXYZ() hands the three raw axes on", async () => {
  const [f] = await frames(1);
  assert.deepEqual(gyroXYZ(f), [-8, 24, 1]);
  assert.equal(gyroXYZ({ get: (n) => (n === "GYRO_X" ? 1 : undefined) }), null);
});

test("brick: two controllers, two sessions, each reads gyro and drives its own role", async () => {
  const log = [];
  const make = (role) =>
    new ShimmerGyroController({ lib: Promise.resolve(lib), link: sensor(), role, onLog: (m) => log.push(m) });
  const mover = make("move");
  const rotator = make("rotate");
  const moves = [];
  const turns = [];
  mover.onMoveRight = () => moves.push("right");
  mover.onMoveLeft = () => moves.push("left");
  rotator.onRotateCW = () => turns.push("cw");
  rotator.onRotateCCW = () => turns.push("ccw");
  for (const c of [mover, rotator]) {
    assert.equal((await c.scan()).name, "Shimmer3R (recorded)");
    await c.configure();
    await c.startStreaming();
  }
  assert.notEqual(mover.shimmer.session, rotator.shimmer.session);
  await sleep(1500);
  for (const c of [mover, rotator]) {
    assert.ok(Number.isFinite(c.latest?.gx) && Number.isFinite(c.latest?.gz), `${c.role} read gyro`);
    assert.equal(c._zWindow.length, 5);
  }
  assert.deepEqual([moves, turns], [[], []], "a gyro at rest moves and turns nothing");
  // push the detectors past their thresholds (move 1100 counts, rotate 1500)
  for (let i = 0; i < 5; i++) mover._processGyro(0, 0, 2000);
  assert.equal(moves[0], "right");
  mover._stopMoveRepeat();
  for (let i = 0; i < 5; i++) rotator._processGyro(0, 0, -2000);
  assert.equal(turns[0], "ccw");
  for (const c of [mover, rotator]) await c.disconnect();
  assert.equal(mover.shimmer, null);
  assert.ok(log.some((m) => m.includes("[move] Connected")) && log.some((m) => m.includes("[rotate] Streaming")));
});

test("channel names: every web-SDK name the demos read resolves on the right board", () => {
  const idx = (ch, n, f) => ch[resolve(ch, n, f)]?.name;
  const exg = sdChannels.shimmer3r_exg_24bit;
  assert.equal(idx(exg, "Exg1_Status"), "ECG_EMG_Status1"); // a real SD recording
  const hg = sdChannels.shimmer3r_high_g;
  assert.equal(idx(hg, "HG_ACCEL_Z", "raw"), "Accel_HighG_Z");
  assert.equal(idx(sdChannels.shimmer3r_gsr_ppg, "PPG", "raw"), "PPG_A1"); // Shimmer3R
  assert.equal(idx(sdChannels.shimmer3_gsr_ppg, "PPG", "raw"), "PPG_A13"); // Shimmer3
  for (const g of [sdChannels.shimmer3r_gsr_ppg, sdChannels.shimmer3_gsr_ppg]) {
    assert.equal(idx(g, "GSR", "cal"), "GSR_Skin_Conductance");
    assert.equal(g[resolve(g, "GSR", "cal")].format, 0);
  }
  // EMG mode, 16-bit: no recording has it; the names are host-core's (src/model.rs:975)
  const emg16 = ["EMG_CH1_16BIT", "EMG_CH2_16BIT", "ECG_EMG_Status1"].flatMap((name) => [0, 1].map((format) => ({ name, format })));
  assert.equal(idx(emg16, "Exg1_CH1_16Bit", "raw"), "EMG_CH1_16BIT");
  assert.equal(idx(emg16, "Exg1_CH2_16Bit", "raw"), "EMG_CH2_16BIT");
  assert.ok(names(hg).has("Accel_HighG_X"));
});

test("break-emg: ExG channels in, hysteresis flags out", () => {
  const ch = ["ECG_EMG_Status1", "EMG_CH1_16BIT", "EMG_CH2_16BIT"].flatMap((name) => [0, 1].map((format) => ({ name, format })));
  let t = 0;
  const emgFrame = (a1, a2) =>
    frameOf(ch, (c) => ({ ECG_EMG_Status1: 0, EMG_CH1_16BIT: a1, EMG_CH2_16BIT: a2 })[c.name]);
  assert.deepEqual(readEmg(emgFrame(5, -7)), { status: 0, ch1: 5, ch2: -7 });
  assert.equal(readEmg(frameOf([], () => 0)), null);
  const p = createEmgProcessor({ getOnThresh: () => 3 });
  // channel 1: a 120 Hz burst of 200 counts at 256 Hz for 1 s (above the 50 Hz high-pass); channel 2: silent
  let r;
  for (t = 0; t < 256; t++) {
    const { ch1, ch2 } = readEmg(emgFrame(200 * Math.sin((2 * Math.PI * 120 * t) / 256), 0));
    r = p.push(ch1, ch2);
  }
  assert.deepEqual([r.emg1Active, r.emg2Active], [true, false]);
  for (t = 0; t < 256; t++) r = p.push(0, 0);
  assert.deepEqual([r.emg1Active, r.emg2Active], [false, false], "back to rest once the burst ends");
  // both active: the larger one wins
  const both = createEmgProcessor({ getOnThresh: () => 3 });
  for (t = 0; t < 256; t++) r = both.push(100 * Math.sin((2 * Math.PI * 120 * t) / 256), 300 * Math.sin((2 * Math.PI * 120 * t) / 256));
  assert.deepEqual([r.emg1Active, r.emg2Active], [false, true]);
});

test("punch-highG: raw high-g Z feeds the detector; a spike gives a punch with its peak", () => {
  const ch = ["Accel_HighG_X", "Accel_HighG_Y", "Accel_HighG_Z"].flatMap((name) => [0, 1].map((format) => ({ name, format })));
  const zFrame = (z) => frameOf(ch, (c) => (c.name === "Accel_HighG_Z" ? (c.format === 1 ? z : z * 0.1) : 0));
  assert.equal(hgAccelZ(zFrame(42)), 42, "raw counts, not calibrated");
  const punches = [];
  let buffering = 0;
  const d = createPunchDetector({ onBuffering: () => buffering++, onPunch: (m) => punches.push(m) });
  for (let i = 0; i < 20; i++) d.push(hgAccelZ(zFrame(2)));
  assert.deepEqual([punches.length, buffering], [0, 0]);
  d.push(hgAccelZ(zFrame(-80))); // over the 30-count threshold
  assert.equal(buffering, 1);
  for (let i = 0; i < 101; i++) d.push(hgAccelZ(zFrame(i === 10 ? 55 : 3)));
  assert.deepEqual(punches, [80], "the punch is the largest |count| in the window");
});

test("video-ppg: raw PPG and calibrated GSR (uS) are read per frame", () => {
  const ch = ["PPG_A1", "GSR_Skin_Conductance", "GSR_Skin_Resistance"].flatMap((name) => [0, 1].map((format) => ({ name, format })));
  const f = frameOf(ch, (c) => ({ PPG_A1: [0, 2100][c.format], GSR_Skin_Conductance: [4.5, 1][c.format], GSR_Skin_Resistance: [222, 0][c.format] })[c.name]);
  assert.deepEqual(readPpgGsr(f), { ppg: 2100, gsr: 4.5 });
  assert.deepEqual(readPpgGsr(frameOf([], () => 1)), { ppg: undefined, gsr: undefined });
});

test("configure: the demos' set-ups as one configuration write, on the boards they run on", async () => {
  const shimmer = await connect(lib, { link: sensor() });
  const { session } = shimmer;
  const id = session.deviceIdentity;
  const config = (board) =>
    lib.configuration(session.configuration, { ...id, expansionBoardId: board[0], expansionBoardRevision: board[1], expansionBoardSpecial: board[2] });
  const on = (c) => c.sensors.filter((k) => c.sensorEnabled(k));
  const run = (board, options) => {
    const c = config(board);
    try {
      const notes = plan(c, options);
      const got = Object.fromEntries(c.settings.filter((x) => !x.isText).map((x) => [x.key, c.get(x.key)]));
      return { notes, on: on(c), rate: c.samplingRate, get: (k) => got[k] };
    } finally {
      c.close();
    }
  };
  assert.deepEqual(sensorKeys(64), ["gyro"]);
  assert.deepEqual(sensorKeys(260), ["gsr", "ppg"]); // video-ppg's 0x104
  assert.deepEqual(sensorKeys(4194304), ["alt_accel"]);

  const gyro = run([48, 8, 1], { samplingRate: 51.2, sensors: ["gyro"] }); // break-gyro, spell-gyro
  assert.deepEqual([gyro.on, gyro.rate], [["gyro"], 51.2]);
  assert.deepEqual(run([48, 8, 1], { samplingRate: 128, sensors: ["gyro"] }).on, ["gyro"]); // brick

  const ppg = run([48, 8, 1], { samplingRate: 128, sensors: ["gsr", "ppg"], settings: { internal_exp_power: 1, gsr_range: 4 } });
  assert.deepEqual([ppg.on, ppg.rate, ppg.get("gsr_range"), ppg.get("internal_exp_power")], [["gsr", "ppg"], 128, 4, 1]);

  const emg = run([47, 8, 1], { sensors: ["emg"], settings: { exg_resolution: 0 }, samplingRate: 256 }); // break-emg
  assert.deepEqual([emg.on, emg.rate, emg.get("exg_resolution"), emg.get("internal_exp_power")], [["emg"], 256, 0, 1]);

  const hg = run([31, 11, 0], { samplingRate: 51.2, sensors: ["alt_accel"] }); // punch-highG
  assert.deepEqual([hg.on, hg.rate], [["alt_accel"], 51.2]);

  // and through a session: the write goes out and the recorded device answers it
  const result = await configure(session, { samplingRate: 51.2, sensors: ["gyro"] });
  assert.equal(result.complete, true);
  await assert.rejects(configure(session, { sensors: ["emg"] }), /no sensor emg/); // a GSR+ board has no ExG
  await shimmer.close();
});
