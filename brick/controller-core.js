// brick's gamepad layer on shimmer-host-core's binding (DEV-1541): the same controller as in
// index.html, one session per Shimmer, with the data layer on core/shimmer-core.js.
import { connect } from "../core/shimmer-core.js";

export class ShimmerGyroController {
  // lib: the library or its promise (loadCore()). link: only for tests, a recorded sensor.
  constructor({ lib, link, role, moveCfg = {}, rotateCfg = {}, onLog = () => {} }) {
    this.role = role;
    this.onLog = onLog;
    this.lib = lib;
    this.link = link;
    this.shimmer = null;

    this.device = null;
    this.latest = null;

    this.deadzone = moveCfg.deadzone ?? 1100;
    this.moveRepeatMs = moveCfg.repeatMs ?? 120;
    this.rotateThreshold = rotateCfg.threshold ?? 1500;
    this.rotateCooldownMs = rotateCfg.cooldownMs ?? 250;

    this._moveTimer = null;
    this._moveDir = 0;
    this._rotateCooldownUntil = 0;
    this._zWindow = [];
    this._windowSize = 5;

    this.onMoveLeft = () => {};
    this.onMoveRight = () => {};
    this.onMoveStop = () => {};
    this.onRotateCW = () => {};
    this.onRotateCCW = () => {};

  }

  // The frame handler: raw gyro counts, as oc.get("GYRO_X") gave in the web SDK.
  _onFrame(frame) {
    const gx = frame.get("GYRO_X");
    const gy = frame.get("GYRO_Y");
    const gz = frame.get("GYRO_Z");
    if (
      typeof gx !== "number" ||
      typeof gy !== "number" ||
      typeof gz !== "number"
    )
      return;
    this.latest = { gx, gy, gz };
    this._processGyro(gx, gy, gz);
  }

  async scan() {
    // The chooser, the link and the handshake (the SDK's connect() + inquiry()).
    await this.shimmer?.close().catch(() => {}); // a second scan does not orphan the first link
    this.shimmer = null;
    this.shimmer = await connect(await this.lib, {
      link: this.link,
      onFrame: (frame) => this._onFrame(frame),
      onEnded: (reason) => {
        this.onLog(`[${this.role}] link ended: ${reason}`);
        this.shimmer = null;
        this.device = null;
        this._stopMoveRepeat();
        this.onEnded?.(reason); // the page puts its buttons and name back
      },
    });
    this.device = { name: this.shimmer.name };
    return this.device;
  }

  async configure() {
    if (!this.shimmer) throw new Error("No device selected");
    // One configuration write, kept on the device: 128 Hz, gyro only.
    await this.shimmer.configure({ samplingRate: 128, sensors: ["gyro"] });
    this.onLog(
      `✅ [${this.role}] Connected to ${this.device?.name || "device"}`,
    );
  }

  async startStreaming() {
    await this.shimmer.startStreaming();
    this.onLog(`📡 [${this.role}] Streaming started`);
  }

  async disconnect() {
    try {
      await this.shimmer?.stopStreaming().catch(() => {});
      await this.shimmer?.close();
      this.shimmer = null;
    } finally {
      this.device = null;
      this.latest = null;
      this._stopMoveRepeat();
      this.onLog(`🔌 [${this.role}] Disconnected`);
    }
  }

  _processGyro(gx, gy, gz) {
    this._zWindow.push(gz);
    if (this._zWindow.length > this._windowSize) this._zWindow.shift();
    const z = Math.round(
      this._zWindow.reduce((a, b) => a + b, 0) / this._zWindow.length,
    );
    const now = performance.now();

    if (this.role === "move") {
      let dir = 0;
      if (z > this.deadzone) dir = +1;
      else if (z < -this.deadzone) dir = -1;

      if (dir !== this._moveDir) {
        this._moveDir = dir;
        this._stopMoveRepeat();
        if (dir === +1) this._startMoveRepeat(() => this.onMoveRight());
        else if (dir === -1)
          this._startMoveRepeat(() => this.onMoveLeft());
        else this.onMoveStop();
      }
    } else if (this.role === "rotate") {
      if (now >= this._rotateCooldownUntil) {
        if (z > this.rotateThreshold) {
          this.onRotateCW();
          this._rotateCooldownUntil = now + this.rotateCooldownMs;
        } else if (z < -this.rotateThreshold) {
          this.onRotateCCW();
          this._rotateCooldownUntil = now + this.rotateCooldownMs;
        }
      }
    }
  }

  _startMoveRepeat(action) {
    action();
    this._moveTimer = setInterval(action, this.moveRepeatMs);
  }

  _stopMoveRepeat() {
    if (this._moveTimer) {
      clearInterval(this._moveTimer);
      this._moveTimer = null;
    }
  }
}
