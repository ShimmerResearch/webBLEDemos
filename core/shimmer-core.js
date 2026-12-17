// Data layer for the demos on shimmer-host-core's TypeScript binding (DEV-1541).
//
// One small module in place of the web SDK's Shimmer3RClient: it loads the library, connects,
// reads channels by the web SDK's names (`frame.get("GYRO_X")`), and turns a list of sensors into
// the one configuration write the core does where the SDK sent opcode 0x08.
//
// The binding is vendored, not published: ../vendor-core/logandstream/ holds its dist/ and
// shimmer_logandstream.wasm (copied from a host-core build, kept out of git on purpose).

import { loadWasm } from "../vendor-core/logandstream/wasm.js";
import { Format, ShimmerSession, TraceSensor } from "../vendor-core/logandstream/index.js";
import { BleLink, requestShimmer } from "../vendor-core/logandstream/web.js";

const WASM_URL = new URL("../vendor-core/logandstream/shimmer_logandstream.wasm", import.meta.url);

/** The library. `source` is for tests (bytes); a page leaves it out and the wasm is fetched. */
export const loadCore = (source) => loadWasm(source ?? fetch(WASM_URL));

// --- Channel names -------------------------------------------------------------------------------
// The web SDK's name -> the binding's, tried in order (the first the device streams wins). The
// binding names come from host-core src/model.rs; the line is given where it is not obvious.
const CHANNELS = {
  TIMESTAMP: ["Timestamp"],
  ...axes("GYRO", "Gyro"),
  ...axes("WR_ACCEL", "Accel_WR"),
  ...axes("LN_ACCEL", "Accel_LN"),
  ...axes("MAG", "Mag"),
  ...axes("HG_ACCEL", "Accel_HighG"), // Shimmer3R's ADXL371 (model.rs:361)
  // Shimmer3R names the Int_Exp_A1 ADC (id 0x12, the web SDK's "PPG") PPG_A1 once the ppg sensor
  // is on (model.rs:2462), Shimmer3 PPG_A13; the plain ADC names are for a device that does not
  // rename its ADCs.
  PPG: ["PPG_A1", "PPG_A13", "Int_Exp_A1", "Int_Exp_A13"],
  // uS, calibrated (model.rs:2242): the web SDK's GSR was microsiemens too.
  GSR: ["GSR_Skin_Conductance"],
  GSR_KOHMS: ["GSR_Skin_Resistance"],
  // EMG mode names the chip-1 channels EMG_* (model.rs:975); custom mode ExG1_* (model.rs:984).
  Exg1_CH1_16Bit: ["EMG_CH1_16BIT", "ExG1_CH1_16BIT"],
  Exg1_CH2_16Bit: ["EMG_CH2_16BIT", "ExG1_CH2_16BIT"],
  Exg1_CH1_24Bit: ["EMG_CH1_24BIT", "ExG1_CH1_24BIT"],
  Exg1_CH2_24Bit: ["EMG_CH2_24BIT", "ExG1_CH2_24BIT"],
  Exg1_Status: ["ECG_EMG_Status1"], // model.rs:2488
};
function axes(sdk, core) {
  return Object.fromEntries(["X", "Y", "Z"].map((a) => [`${sdk}_${a}`, [`${core}_${a}`]]));
}

const FORMAT = { cal: Format.CALIBRATED, raw: Format.RAW };
// The SDK's oc.get(name) with no kind returned the FIRST field of that name, and the SDK adds the
// raw field before the calibrated one: so every demo that wrote oc.get("GYRO_X") was reading RAW
// counts (the thresholds in them are counts). frame.get(name) keeps that; ask for "cal" for units.

// --- Sensors -------------------------------------------------------------------------------------
// The web SDK's SensorBitmapShimmer3 bits -> the binding's sensor keys (host-core
// src/sensor_rules.rs:168-189), for a demo that still thinks in bitmaps.
const SENSOR_BITS = [
  [0x80, "accel_ln"], [0x40, "gyro"], [0x20, "mag"], [0x1000, "accel_wr"], [0x40000, "pressure"],
  [0x2000, "battery"], [0x400000, "alt_accel"], [0x200000, "alt_mag"], [0x04, "gsr"],
  [0x300, "ppg"], // INT_A13 / INT_A12: the PPG's two inputs (sensor_rules.rs:286-300)
  [0x100000, "emg"], // EXG1_16BIT: the EMG presets are the only ExG use in the demos
];
export const sensorKeys = (bitmap) => SENSOR_BITS.filter(([bit]) => bitmap & bit).map(([, key]) => key);

// --- A connected Shimmer -------------------------------------------------------------------------

// ?mock=1 on a page: a recorded Shimmer3R (host-core's shimmer3r_session trace, copied to
// vendor-core/traces/) instead of the chooser, to try a page with no hardware.
const mocked = () => globalThis.location?.search && new URLSearchParams(location.search).get("mock") === "1";
async function recordedLink(lib) {
  const res = await fetch(new URL("../vendor-core/traces/shimmer3r_session.trace", import.meta.url));
  if (!res.ok) throw new Error(`recorded sensor: HTTP ${res.status}`);
  return new TraceSensor(lib, [await res.text()]);
}

/**
 * Connects and resolves once the device is READY (the handshake the SDK's inquiry() did).
 * Must run from a click, for the Bluetooth chooser; tests pass `link` instead (a TraceSensor).
 *   onFrame(frame): per sample, `frame.get("GYRO_X")` = the raw count (as oc.get did), `frame.get(name, "cal")`
 *   onEnded(reason): the link dropped (the SDK's onStatus told the page about it)
 */
export async function connect(lib, { onFrame, onEnded, onEvent, link } = {}) {
  link ??= mocked() ? await recordedLink(lib) : new BleLink(await requestShimmer());
  const cache = { channels: null, index: new Map() };
  const session = new ShimmerSession(lib, link, {
    onEvent,
    onEnded,
    onSample: (values) => {
      const channels = session.channels;
      if (cache.channels !== channels) (cache.channels = channels), cache.index.clear(); // after a config write
      onFrame?.({
        get: (name, format = "raw") => {
          const key = `${name}/${format}`;
          if (!cache.index.has(key)) cache.index.set(key, resolve(channels, name, format));
          const i = cache.index.get(key);
          return i < 0 ? undefined : values[i];
        },
      });
    },
  });
  try {
    await session.start();
  } catch (e) {
    await session.close().catch(() => {}); // the link and the wasm handle go with it
    throw e;
  }
  return {
    session,
    name: link.name,
    get samplingRate() { return session.samplingRate; },
    get channelNames() { return [...new Set(session.channels.map((c) => c.name))]; },
    startStreaming: () => session.startStreaming(),
    stopStreaming: () => session.stopStreaming(),
    configure: (options) => configure(session, options),
    close: () => session.close(),
  };
}

/** Where a web-SDK channel name is in `channels` (session.channels), or -1. Pure, so a test can
 * run it on any device's channel list. */
export function resolve(channels, name, format = "raw") {
  const fmt = FORMAT[format];
  const wanted = CHANNELS[name] ?? [name]; // a binding name works as it is
  const found = wanted
    .map((n) => channels.findIndex((c) => c.name === n && c.format === fmt))
    .find((i) => i >= 0);
  return found ?? -1;
}

/**
 * The SDK's setSamplingRate + setSensors + setInternalExpPower/setGSRRange/enableEMG16Bit as one
 * write: `{ samplingRate, sensors: ["gyro"], settings: { gsr_range: 4 } }`. `sensors` is the whole
 * set that should be on, as the SDK's bitmap was (a list, or a bitmap number); the rest are turned
 * off first so the driver's rules see the final set. The channels change when it resolves.
 *
 * By default this is what the web SDK did: the rate, the sensors, the GSR range and the expansion
 * power go to the running device by their own setting commands (host-core C ABI 35,
 * `writeRunningSettings`), with no configuration write. The firmware copies each value into its
 * configuration image as a configuration write does, so a new connection, Consensys and SD logging
 * see them; whether the unit keeps them across a power cycle was not checked. A setting with no such
 * command (a range, a rate of one sensor) throws unless the sensor already has that value; pass
 * `persist: true` to write the configuration instead (the Java driver's writeConfigBytes: the
 * changed 128-byte chunks, SET_INFOMEM, read back), which some units do not acknowledge over
 * Bluetooth. Either way the device refuses it while logging to its SD card. The ExG chips'
 * registers, which have their own command, go first.
 */
export async function configure(session, options, { persist = false } = {}) {
  const config = session.editConfiguration();
  try {
    const notes = plan(config, options);
    config.applyFirmwareRules(session.protocol);
    const bytes = config.bytes;
    await writeExgFirst(session, bytes);
    let result;
    if (persist) {
      result = await session.writeConfiguration(bytes);
    } else {
      const { settings = {} } = options;
      // A setting with no live command is fine where the sensor already has that value, and an error
      // where it does not.
      const held = session.editConfiguration();
      let unsupported;
      try {
        unsupported = Object.keys(settings).filter(
          (k) => !LIVE_SETTINGS.includes(k) && !k.startsWith("exg_") && held.get(k) !== settings[k],
        );
      } finally {
        held.close();
      }
      if (unsupported.length) throw new Error(`no live command for ${unsupported.join(", ")}: configure with persist: true`);
      result = await session.writeRunningSettings({
        rateHz: config.samplingRate,
        sensors: bytes.slice(3, 6),
        gsrRange: settings.gsr_range,
        internalExpPower: settings.internal_exp_power === undefined ? undefined : Boolean(settings.internal_exp_power),
      });
    }
    if (!result.complete) throw new Error(`the device did not take the configuration: ${result.message}`);
    return { ...result, notes };
  } finally {
    config.close();
  }
}

/** The settings a running device takes by their own command (the rate and the sensors besides); the
 * ExG settings are the sensor bits (the resolution) or the chips' registers, which go first. */
const LIVE_SETTINGS = ["gsr_range", "internal_exp_power"];

/**
 * An ExG board's chips are written by their own command before the configuration, as Capture does
 * (bindings/typescript/src/capture.ts writeChecked): bytes 10..29 of the configuration are the
 * chips' registers, and a configuration rewritten with new ones but no such command is not
 * acknowledged by the firmware (a Shimmer3R ExG unit drops the link). Nothing is sent when they are
 * unchanged.
 */
export async function writeExgFirst(session, bytes) {
  const held = session.configuration;
  if (bytes.length < 30 || held.length < 30 || !bytes.subarray(10, 30).some((b, i) => b !== held[10 + i])) return null;
  const exg = await session.writeExgRegisters(bytes.slice(10, 30));
  if (!exg.complete) throw new Error(`the ExG registers were not taken: ${exg.message}`);
  return exg;
}

/** The edits of configure() on a Configuration, nothing written: what else the driver's rules
 * changed (one note each). Throws if the sensors cannot be on together or the device lacks one. */
export function plan(config, { samplingRate, sensors, settings = {} }) {
  const wanted = typeof sensors === "number" ? sensorKeys(sensors) : sensors;
  const notes = [];
  if (wanted) {
    for (const key of config.sensors) if (!wanted.includes(key) && config.sensorEnabled(key)) config.setSensorEnabled(key, false);
    for (const key of wanted) notes.push(...config.setSensorEnabled(key, true));
  }
  for (const [key, value] of Object.entries(settings)) config.set(key, value);
  // Last, so every enabled sensor's own rate is derived from it (the driver's rule).
  if (samplingRate !== undefined) config.setSamplingRate(samplingRate);
  if (config.problems.length) throw new Error(`the configuration breaks: ${config.problems.join("; ")}`);
  return notes;
}
