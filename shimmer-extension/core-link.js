// The extension's link to a Shimmer, on shimmer-host-core's TypeScript binding (DEV-1541).
//
// A small stand-in for the web SDK's Shimmer3RClient, with the calls the panel makes: connect,
// read the MAC, configure, stream, disconnect. The binding is vendored into vendor-core/ by
// ../sync-core.ps1 (a verbatim copy of ../vendor-core/logandstream/, so the extension folder is
// self-contained for "Load unpacked" and for the store ZIP).

import { loadWasm } from "./vendor-core/logandstream/wasm.js";
import { Format, ShimmerSession } from "./vendor-core/logandstream/index.js";
import { BleLink, requestShimmer } from "./vendor-core/logandstream/web.js";

const WASM_URL = new URL("./vendor-core/logandstream/shimmer_logandstream.wasm", import.meta.url);
let library = null;

// The panel's streams: GSR (microsiemens, calibrated), the PPG on the internal ADC A1 (raw counts)
// and the device's clock (raw 24-bit ticks at 32768 Hz), found by the binding's channel names.
export const GSR = ["GSR_Skin_Conductance"];
export const PPG = ["PPG_A1", "PPG_A13", "Int_Exp_A1", "Int_Exp_A13"]; // Shimmer3R, then Shimmer3
export const TIMESTAMP = ["Timestamp"];

/** Where the first of `names` is in `channels`, or -1. Pure, so a test can run it on any list. */
export function channelIndex(channels, names, format) {
  return names.map((n) => channels.findIndex((c) => c.name === n && c.format === format)).find((i) => i >= 0) ?? -1;
}

export class CoreShimmer {
  /** `onStreamFrame({ gsr, ppg, timestamp })`: one call per sample, a channel the device does not
   * stream undefined. `onDisconnect()`: the link dropped (not called after disconnect()). */
  onStreamFrame = null;
  onDisconnect = null;
  #session = null;
  #closing = false;

  get connected() { return this.#session !== null; }
  get name() { return this.#link?.name ?? null; }
  get macAddress() { return this.#session?.macAddress ?? null; }
  #link = null;

  /** From a click (the Bluetooth chooser). `link` and `wasm` (the library's bytes) are for tests. */
  async connect({ link, wasm } = {}) {
    library ??= await loadWasm(wasm ?? fetch(WASM_URL));
    this.#link = link ?? new BleLink(await requestShimmer());
    this.#closing = false;
    let index = null;
    let channels = null;
    const session = new ShimmerSession(library, this.#link, {
      onEnded: () => {
        const wasClosing = this.#closing;
        this.#session = null;
        if (!wasClosing) this.onDisconnect?.();
      },
      onSample: (values) => {
        if (channels !== session.channels) {
          channels = session.channels; // after a configuration write
          index = {
            gsr: channelIndex(channels, GSR, Format.CALIBRATED),
            ppg: channelIndex(channels, PPG, Format.RAW),
            timestamp: channelIndex(channels, TIMESTAMP, Format.RAW),
          };
        }
        const at = (i) => (i < 0 ? undefined : values[i]);
        this.onStreamFrame?.({ gsr: at(index.gsr), ppg: at(index.ppg), timestamp: at(index.timestamp) });
      },
    });
    try {
      await session.start();
    } catch (e) {
      await session.close().catch(() => {}); // the link and the wasm handle go with it
      this.#link = null;
      throw e;
    }
    this.#session = session;
  }

  /** The panel's set-up: 128 Hz, GSR + the internal-ADC PPG, the expansion power on, GSR
   * auto-range, set on the running device by its setting commands (host-core C ABI 35). The sensor
   * refuses it while logging to its SD card. */
  async configure() {
    const config = this.#session.editConfiguration();
    try {
      for (const key of config.sensors) if (!["gsr", "ppg"].includes(key) && config.sensorEnabled(key)) config.setSensorEnabled(key, false);
      for (const key of ["gsr", "ppg"]) config.setSensorEnabled(key, true);
      config.set("internal_exp_power", 1);
      config.set("gsr_range", 4);
      config.setSamplingRate(128);
      if (config.problems.length) throw new Error(`the configuration breaks: ${config.problems.join("; ")}`);
      config.applyFirmwareRules(this.#session.protocol);
      const bytes = config.bytes;
      // An ExG board's chips are written by their own command first, as Capture does; a rewritten
      // configuration without it is not acknowledged (a Shimmer3R ExG unit drops the link).
      const held = this.#session.configuration;
      if (bytes.length >= 30 && held.length >= 30 && bytes.subarray(10, 30).some((b, i) => b !== held[10 + i])) {
        const exg = await this.#session.writeExgRegisters(bytes.slice(10, 30));
        if (!exg.complete) throw new Error(`the ExG registers were not taken: ${exg.message}`);
      }
      // To the running device by its setting commands, as the web SDK's calls were, with no
      // configuration write.
      const result = await this.#session.writeRunningSettings({
        rateHz: config.samplingRate,
        sensors: bytes.slice(3, 6),
        gsrRange: 4,
        internalExpPower: true,
      });
      if (!result.complete) throw new Error(`the device did not take the configuration: ${result.message}`);
    } finally {
      config.close();
    }
  }

  startStreaming() { return this.#session.startStreaming(); }
  stopStreaming() { return this.#session.stopStreaming(); }

  async disconnect() {
    this.#closing = true;
    const session = this.#session;
    this.#session = null;
    await session?.close();
  }
}
