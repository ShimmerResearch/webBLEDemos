/**
 * The recorded sensor: a Shimmer, a dock, a base or a Verisense that answers from conformance traces
 * (conformance/traces), for trying a host, a page or a test with no hardware on the desk. It is the
 * core's (C ABI 25, `recorded_*`, bindings/HOST.md): what it answers, and how, is the library's, the
 * same in every binding. This file only keeps time and moves bytes.
 *
 *     const sensor = new RecordedSensor(lib, [await (await fetch("traces/shimmer3r_session.trace")).text()]);
 *     const session = new ShimmerSession(lib, sensor.link());
 *     await session.start();          // opens it at once: it has nothing to connect to
 *
 * A `RecordedSensor` is one device, which lasts across the links a host opens to it: what was
 * written to its memory, its clock, its red LED and its test hooks stay; each link (`link()`, a
 * `TraceSensor`) starts its answers afresh, with no link checksum. `new TraceSensor(lib, traces)` is
 * a sensor and its one link, for a host that connects once.
 *
 * It is not a simulation. It answers what was recorded: each write as the first trace that recorded
 * it answered it, in turn, the last answer again after that, else as the first recorded write of its
 * kind, else not at all. The shimmer3r_session trace gives the whole handshake, then about 12 s of
 * stream after a start, from a real Shimmer3R (GSR+, LogAndStream v1.01.016, 51.2 Hz). Pass more
 * traces for more answers. What a replay cannot give, the device keeps: the link's checksum mode,
 * its memory read back as written, its clock, its red LED, and the module's version after an update.
 *
 * Its test hooks (bindings/HOST.md) hold the answers to the writes that match until released, answer
 * the next with a given reply, push bytes unasked, and drop the link, whatever the protocol.
 */
import { check, ERROR_REFUSED, RECORDED_ACTION_CANCEL, RECORDED_ACTION_DROP_AFTER, RECORDED_ACTION_LOST, RECORDED_ACTION_NONE, RECORDED_ACTION_SEND, RECORDED_ACTION_UPDATE_OPENED, RECORDED_ACTION_UPDATE_STATUS, RECORDED_ACTION_UPDATE_WRITTEN, RECORDED_DOCK, RECORDED_MIN_REPLY_MS, RECORDED_SMART_DOCK, RECORDED_UPDATE_BYTE_DELAY_MS, RECORDED_UPDATE_LATE_RESTART, RECORDED_UPDATE_REFUSE_VERIFY, RECORDED_UPDATE_STALL_ABOVE, RECORDED_VERISENSE, } from "./core.js";
import { monotonicMs } from "./types.js";
const bytesOf = (match) => typeof match === "number" ? Uint8Array.of(match) : Uint8Array.from(match);
/** One device answering from recordings, across the links a host opens to it. */
export class RecordedSensor {
    name;
    /** What it answers. */
    protocol;
    /** It answers a Verisense's requests: it was given Verisense session traces. */
    verisense;
    /** Every write any of its links made, in order. */
    writes = [];
    /** @internal */
    core;
    /** @internal */
    handle;
    open = null;
    update = null;
    /** @param traces the text of each trace, the first taking precedence where two record a write */
    constructor(lib, traces, options = {}) {
        this.core = "core" in lib ? lib.core : lib;
        this.handle = this.core.recordedNew();
        if (!this.handle)
            throw new Error("the shimmer-logandstream library could not make a recorded sensor");
        for (const trace of traces) {
            if (this.core.recordedAddTrace(this.handle, trace) < 0) {
                throw new Error(`not a trace the recorded sensor answers from: ${trace.split("\n", 1)[0]}`);
            }
        }
        const answers = this.core.recordedAnswers(this.handle);
        this.protocol =
            answers === RECORDED_VERISENSE
                ? "Verisense"
                : answers === RECORDED_DOCK
                    ? "dock"
                    : answers === RECORDED_SMART_DOCK
                        ? "smartDock"
                        : "LogAndStream";
        this.verisense = this.protocol === "Verisense";
        this.name = options.name ?? (this.verisense ? "Verisense (recorded)" : "Shimmer3R (recorded)");
        if (options.minReplyMs !== undefined) {
            check(this.core.recordedSetOption(this.handle, RECORDED_MIN_REPLY_MS, options.minReplyMs), "recorded sensor");
        }
    }
    /** A link for one connection: answered afresh, the device's state kept. */
    link() {
        return new TraceSensor(this);
    }
    /** Holds the answers to every write matching `match` from now until released, whichever link
     * makes it: the write is taken, and answered only on `release()`, if its link is still open. */
    holdReplies(match) {
        const core = this.core;
        const handle = this.handle;
        const id = core.recordedHold(handle, bytesOf(match));
        return {
            get held() {
                return core.recordedHeld(handle, id);
            },
            release: () => {
                check(core.recordedRelease(handle, id, monotonicMs()), "recorded sensor");
                this.carryOut();
            },
        };
    }
    /** Answers the next write matching `match` with `reply` instead of its recording, which is left
     * for the write after it: a NACK, a reply cut short, another property's. Once. On LogAndStream the
     * reply is a frame given without the link's checksum, which the device adds. */
    failNext(match, reply) {
        check(this.core.recordedFailNext(this.handle, bytesOf(match), Uint8Array.from(reply)), "recorded sensor");
    }
    /** The device sends these bytes now, unasked: a status push, an event record. On LogAndStream they
     * are a frame without the link's checksum, which the device adds. Nothing if no link is open. */
    push(bytes) {
        check(this.core.recordedPush(this.handle, Uint8Array.from(bytes), monotonicMs()), "recorded sensor");
        this.carryOut();
    }
    /** Drops the open link, as a device going out of range would; false if none is open. */
    drop(reason = "the link dropped") {
        if (!this.open)
            return false;
        check(this.core.recordedDrop(this.handle, reason), "recorded sensor");
        this.carryOut();
        return true;
    }
    /** What the Bluetooth module reports after an update has been verified and it has restarted. */
    setVersionAfterUpdate(text) {
        check(this.core.recordedSetVersionAfterUpdate(this.handle, text), "recorded sensor");
    }
    /** How the module update channel behaves. */
    setUpdateOptions(options) {
        const set = (option, value) => {
            if (value !== undefined)
                check(this.core.recordedSetOption(this.handle, option, Number(value)), "recorded sensor");
        };
        set(RECORDED_UPDATE_STALL_ABOVE, options.stallAbove);
        set(RECORDED_UPDATE_BYTE_DELAY_MS, options.byteDelayMs);
        set(RECORDED_UPDATE_LATE_RESTART, options.lateRestart);
        set(RECORDED_UPDATE_REFUSE_VERIFY, options.refuseVerify);
    }
    /** Frees the core's sensor; it answers nothing more. */
    free() {
        if (this.handle)
            this.core.recordedFree(this.handle);
        this.handle = 0;
    }
    /** @internal A link opens. */
    opened(link) {
        if (this.open && this.open !== link)
            this.open.ended();
        this.open = link;
        check(this.core.recordedOpen(this.handle, monotonicMs()), "recorded sensor");
    }
    /** @internal A link writes. */
    written(link, bytes) {
        if (this.open !== link)
            throw new Error("the link is closed");
        this.writes.push(bytes.slice());
        const code = this.core.recordedWrite(this.handle, bytes, monotonicMs());
        if (code === ERROR_REFUSED)
            throw new Error("the link is closed");
        check(code, "recorded sensor");
        this.carryOut();
    }
    /** @internal A link closes. */
    closed(link) {
        if (this.open !== link)
            return;
        this.open = null;
        check(this.core.recordedClose(this.handle), "recorded sensor");
        this.carryOut();
    }
    /** @internal The module update channel opens on this device. */
    updateChannel(channel) {
        this.update = channel;
    }
    /** @internal Carries out what the device does, in order. */
    carryOut() {
        const core = this.core;
        const h = this.handle;
        for (let kind = core.recordedNextAction(h); kind !== RECORDED_ACTION_NONE; kind = core.recordedNextAction(h)) {
            const after = core.recordedActionAfterMs(h);
            switch (kind) {
                case RECORDED_ACTION_SEND: {
                    const id = core.recordedActionId(h);
                    const bytes = core.recordedActionBytes(h) ?? new Uint8Array(0);
                    // Reported sent as it goes, before the host has it: a STOP made in answer then finds the
                    // stream where it got to.
                    this.open?.schedule(after, () => {
                        core.recordedSent(h, id);
                        return bytes;
                    });
                    break;
                }
                case RECORDED_ACTION_CANCEL:
                    this.open?.cancel();
                    break;
                case RECORDED_ACTION_LOST: {
                    const reason = core.recordedActionText(h) || "the link dropped";
                    const link = this.open;
                    this.open = null;
                    link?.lost(reason);
                    break;
                }
                case RECORDED_ACTION_DROP_AFTER: {
                    const reason = core.recordedActionText(h) || "the link dropped";
                    setTimeout(() => this.drop(reason), after);
                    break;
                }
                // Each is the answer to the update channel's call being made now: tied to that call, so
                // that a write the module never takes (a stall) holds up no later one.
                case RECORDED_ACTION_UPDATE_OPENED: {
                    const opened = this.update?.takeCall();
                    setTimeout(() => opened?.(), after);
                    break;
                }
                case RECORDED_ACTION_UPDATE_WRITTEN: {
                    const written = this.update?.takeCall();
                    setTimeout(() => written?.(), after);
                    break;
                }
                case RECORDED_ACTION_UPDATE_STATUS: {
                    const channel = this.update;
                    const status = core.recordedActionStatus(h);
                    setTimeout(() => channel?.status(status), after);
                    break;
                }
            }
        }
    }
}
/**
 * A link to a recorded sensor, for one connection (bindings/HOST.md, the Recorded link). Made by
 * `RecordedSensor.link()`, or as a sensor of its own: `new TraceSensor(lib, traces, options)`.
 */
export class TraceSensor {
    name;
    description = "Recorded";
    /** Every write the host made on this link, in order. */
    writes = [];
    /** The device it is a link to. */
    sensor;
    /** It answers a Verisense's requests. */
    verisense;
    onBytes = null;
    onLost = null;
    timers = new Set();
    isClosed = false;
    constructor(lib, traces, options) {
        this.sensor = lib instanceof RecordedSensor ? lib : new RecordedSensor(lib, traces ?? [], options);
        this.name = this.sensor.name;
        this.verisense = this.sensor.verisense;
    }
    async open(onBytes, onLost) {
        if (this.onBytes)
            throw new Error("a link is opened once");
        if (this.isClosed)
            throw new Error("the link is closed");
        this.onBytes = onBytes;
        this.onLost = onLost;
        this.sensor.opened(this);
    }
    async write(bytes) {
        if (this.isClosed || !this.onBytes)
            throw new Error("the link is closed");
        this.writes.push(bytes.slice());
        this.sensor.written(this, bytes);
    }
    async close() {
        if (this.isClosed)
            return;
        this.isClosed = true;
        this.cancel();
        this.sensor.closed(this);
    }
    /** Holds the answers to the writes matching `match` until released (`RecordedSensor`). */
    holdReplies(match) {
        return this.sensor.holdReplies(match);
    }
    /** Answers the next write matching `match` with `reply` (`RecordedSensor`). */
    failNext(match, reply) {
        this.sensor.failNext(match, reply);
    }
    /** The link drops, as a device going out of range would. */
    drop(reason = "the link dropped") {
        if (!this.isClosed)
            this.sensor.drop(reason);
    }
    /** A Bluetooth module update channel answering as a healthy IF820 would (bindings/CAPTURE.md):
     * any image taken, checked against VERIFY's CRC-32, and after a good VERIFY the module restarts,
     * which drops the link. `RecordedSensor.setUpdateOptions` makes it less healthy. */
    moduleUpdate() {
        return new RecordedUpdateChannel(this.sensor);
    }
    /** @internal Sends what `bytes` gives after `afterMs`, unless cancelled or the link has ended. */
    schedule(afterMs, bytes) {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            if (this.isClosed)
                return;
            this.onBytes?.(bytes());
        }, afterMs);
        this.timers.add(timer);
    }
    /** @internal Cancels every send not yet made. */
    cancel() {
        for (const t of this.timers)
            clearTimeout(t);
        this.timers.clear();
    }
    /** @internal The device dropped the link. */
    lost(reason) {
        if (this.isClosed)
            return;
        this.isClosed = true;
        this.cancel();
        this.onLost?.(reason);
    }
    /** @internal Another link to the device opened: this one is over. */
    ended() {
        this.isClosed = true;
        this.cancel();
    }
}
/** The recorded sensor's update channel: the core's module, on the timers here. */
class RecordedUpdateChannel {
    sensor;
    onStatus = null;
    /** What completes the call being made: an open, a reconnect or a write. */
    call = null;
    isClosed = false;
    constructor(sensor) {
        this.sensor = sensor;
    }
    open(onStatus) {
        this.onStatus = onStatus;
        this.sensor.updateChannel(this);
        return this.opening((core, h) => core.recordedUpdateOpen(h, monotonicMs()));
    }
    reconnect() {
        this.sensor.updateChannel(this);
        return this.opening((core, h) => core.recordedUpdateReconnect(h, monotonicMs()));
    }
    write(toData, bytes) {
        return new Promise((resolve) => {
            this.call = resolve;
            const { core, handle } = this.sensor;
            check(core.recordedUpdateWrite(handle, toData ? 1 : 0, bytes, monotonicMs()), "recorded sensor");
            this.sensor.carryOut();
            this.call = null;
        });
    }
    drop() {
        this.sensor.drop("the link was dropped for the Bluetooth module's update");
    }
    async close() {
        this.isClosed = true;
        this.sensor.core.recordedUpdateClose(this.sensor.handle);
    }
    /** @internal What completes the call being made; once. */
    takeCall() {
        const call = this.call;
        this.call = null;
        return call;
    }
    /** @internal A status from the module; none once the channel is closed. */
    status(status) {
        if (!this.isClosed)
            this.onStatus?.(status);
    }
    opening(call) {
        return new Promise((resolve) => {
            this.call = () => resolve("plain");
            check(call(this.sensor.core, this.sensor.handle), "recorded sensor");
            this.sensor.carryOut();
            this.call = null;
        });
    }
}
//# sourceMappingURL=traceSensor.js.map