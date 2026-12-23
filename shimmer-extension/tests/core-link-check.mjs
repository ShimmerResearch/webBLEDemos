// The panel's link to the Shimmer on the host-core binding, with no hardware (DEV-1541):
//   node --test tests/core-link-check.mjs
// A recorded Shimmer3R is the device (it streams the gyro, not GSR, so a frame's gsr is undefined);
// the channel lists of GSR+PPG boards come from the demos' fixture of host-core's SD-file recordings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { CoreShimmer, GSR, PPG, TIMESTAMP, channelIndex } from "../core-link.js";
import { Format, TraceSensor } from "../vendor-core/logandstream/index.js";
import { loadWasm } from "../vendor-core/logandstream/wasm.js";

const here = (p) => new URL(p, import.meta.url);
const wasm = await readFile(here("../vendor-core/logandstream/shimmer_logandstream.wasm"));
const lib = await loadWasm(wasm);
const recording = await readFile(here("../../vendor-core/traces/shimmer3r_session.trace"), "utf8");
const sdChannels = JSON.parse(await readFile(here("../../core/test/sd-channels.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("the extension's copy of the binding is the demos' copy, byte for byte", async () => {
  const { readdirSync } = await import("node:fs");
  const names = readdirSync(here("../vendor-core/logandstream/"));
  assert.deepEqual(names, readdirSync(here("../../vendor-core/logandstream/")));
  for (const name of names) {
    const a = await readFile(here(`../vendor-core/logandstream/${name}`));
    const b = await readFile(here(`../../vendor-core/logandstream/${name}`));
    assert.ok(a.equals(b), `${name} differs`);
  }
});

test("channelIndex finds GSR (calibrated), PPG and the clock on both boards", () => {
  for (const board of ["shimmer3r_gsr_ppg", "shimmer3_gsr_ppg"]) {
    const channels = sdChannels[board];
    const names = (i) => channels[i]?.name;
    assert.equal(names(channelIndex(channels, ["GSR_Skin_Conductance"], Format.CALIBRATED)), "GSR_Skin_Conductance", board);
    assert.match(names(channelIndex(channels, PPG, Format.RAW)) ?? "", /A1$|A13$/, board);
    assert.equal(names(channelIndex(channels, TIMESTAMP, Format.RAW)), "Timestamp", board);
  }
  assert.equal(channelIndex(sdChannels.shimmer3r_exg_24bit, GSR, Format.CALIBRATED), -1);
});

test("connect reads the MAC, configure is accepted, frames carry the device clock; disconnect is quiet", async () => {
  const shimmer = new CoreShimmer();
  const frames = [];
  let dropped = 0;
  shimmer.onStreamFrame = (f) => frames.length < 3 && frames.push(f);
  shimmer.onDisconnect = () => dropped++;
  await shimmer.connect({ link: new TraceSensor(lib, [recording]), wasm });
  assert.equal(shimmer.connected, true);
  assert.match(shimmer.macAddress ?? "", /^[0-9A-F]{12}$|^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i);
  await shimmer.configure();
  await shimmer.startStreaming();
  while (frames.length < 3) await sleep(50);
  await shimmer.stopStreaming();
  assert.ok(frames.every((f) => f.timestamp > 0 && f.gsr === undefined && f.ppg === undefined));
  await shimmer.disconnect();
  assert.equal(shimmer.connected, false);
  assert.equal(dropped, 0, "an intentional disconnect is not a lost link");
});
