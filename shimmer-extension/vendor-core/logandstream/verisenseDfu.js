/** A Verisense's firmware update, the buttonless entry into its bootloader, and the attempts a host
 * makes, run by the shimmer-logandstream library through its C ABI. */
import { check } from "./core.js";
/** The gap a BLE host leaves between an object's packet writes, by default. */
export const VERISENSE_DFU_BLE_PACKET_GAP_MS = 10;
/** The attempts a host makes, the first included, by default; and how long between them. */
export const VERISENSE_DFU_ATTEMPTS = 3;
export const VERISENSE_DFU_RETRY_DELAY_MS = 2000;
const STEP_WRITE = 1;
const STEP_PROGRESS = 2;
const STEP_STATUS = 3;
const STEP_LOG = 4;
const STEP_FINISHED = 5;
const CHANNELS = ["serial", "controlPoint", "packet", "buttonless"];
/**
 * One attempt at updating a Verisense's firmware (Nordic's Secure DFU against its bootloader), or
 * the buttonless entry into the bootloader over BLE, as the library runs it: fed what the link
 * reports, it returns the steps the link is to take. No I/O and no timers of its own: the host
 * ticks it at `nextDeadline`. Only an application-only package is sent; one carrying a SoftDevice or
 * a bootloader finishes at its start, nothing sent. Made by `LogAndStream.verisenseDfu()` and
 * `LogAndStream.verisenseButtonlessEntry()`. Close it when done.
 */
export class VerisenseDfu {
    core;
    d;
    /** @internal Use `LogAndStream.verisenseDfu()` or `LogAndStream.verisenseButtonlessEntry()`. */
    constructor(core, options) {
        this.core = core;
        if (options === null) {
            this.d = core.verisenseDfuNewButtonless();
            return;
        }
        const t = options.transport;
        const whole = (n, what) => {
            if (!Number.isInteger(n) || n < 0)
                throw new RangeError(`${what} of ${n} is not a whole positive number`);
            return n;
        };
        const ping = whole(options.pingId ?? 0, "a PING id");
        if (ping > 255)
            throw new RangeError(`a PING id of ${ping} is not a byte`);
        this.d = core.verisenseDfuNew(t.kind === "serial" ? 0 : 1, t.kind === "ble" ? whole(t.writeSize, "a write size") : 0, t.kind === "ble" ? whole(t.packetGapMs ?? VERISENSE_DFU_BLE_PACKET_GAP_MS, "a packet gap") : 0, options.init, options.image, ping, whole(options.objectAttempts ?? 0, "object attempts"), whole(options.requestTimeoutMs ?? 0, "a request timeout"));
        if (!this.d)
            throw new Error("the shimmer-logandstream library could not make the update");
    }
    /** The link is open: the attempt starts. */
    start(monotonicMs) {
        return this.call(this.core.verisenseDfuStart(this.handle(), monotonicMs));
    }
    /** Bytes from the link: over USB, the port's in any pieces; over BLE, one notification. */
    received(data, monotonicMs) {
        return this.call(this.core.verisenseDfuReceived(this.handle(), data, monotonicMs));
    }
    /** The write `id` was made, or failed. */
    written(id, ok, monotonicMs) {
        return this.call(this.core.verisenseDfuWritten(this.handle(), id, ok ? 1 : 0, monotonicMs));
    }
    /** The link went, not at the update's asking. */
    linkLost(monotonicMs) {
        return this.call(this.core.verisenseDfuLinkLost(this.handle(), monotonicMs));
    }
    /** Stops the attempt; the bootloader keeps what it has executed. Nothing for a buttonless entry. */
    cancel(monotonicMs) {
        return this.call(this.core.verisenseDfuCancel(this.handle(), monotonicMs));
    }
    /** The deadline has come. */
    tick(monotonicMs) {
        return this.call(this.core.verisenseDfuTick(this.handle(), monotonicMs));
    }
    /** When to `tick`, on the monotonic clock; null for no deadline. */
    get nextDeadline() {
        const d = this.core.verisenseDfuNextDeadline(this.handle());
        return d < 0 ? null : d;
    }
    /** The most bytes in one write of an object's data: over BLE the transport's; over USB, once the
     * bootloader has given its MTU, what a frame of it holds. 0 before, and for a buttonless entry. */
    get writeSize() {
        return this.core.verisenseDfuWriteSize(this.handle());
    }
    /** Frees the core's update. Further calls throw; closing again does nothing. */
    close() {
        if (this.d) {
            this.core.verisenseDfuFree(this.d);
            this.d = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    handle() {
        if (!this.d)
            throw new Error("this VerisenseDfu is closed");
        return this.d;
    }
    call(code) {
        check(code, "VerisenseDfu");
        const core = this.core;
        const d = this.d;
        const steps = [];
        for (let kind = core.verisenseDfuNextStep(d); kind !== 0; kind = core.verisenseDfuNextStep(d)) {
            const values = core.verisenseDfuStepValues(d);
            const v = (i) => values[i] ?? NaN;
            const text = () => core.verisenseDfuStepText(d) ?? "";
            if (kind === STEP_WRITE) {
                const bytes = core.verisenseDfuStepBytes(d) ?? new Uint8Array(0);
                steps.push({ kind: "write", id: v(0), channel: CHANNELS[v(1)], bytes });
            }
            else if (kind === STEP_PROGRESS) {
                steps.push({ kind: "progress", object: v(0) === 0 ? "init" : "firmware", sent: v(1), total: v(2) });
            }
            else if (kind === STEP_STATUS)
                steps.push({ kind: "status", text: text() });
            else if (kind === STEP_LOG)
                steps.push({ kind: "log", text: text() });
            else if (kind === STEP_FINISHED) {
                steps.push({
                    kind: "finished",
                    outcome: {
                        complete: v(0) === 1,
                        cancelled: v(1) === 1,
                        transient: v(2) === 1,
                        result: v(3) < 0 ? null : v(3),
                        extendedError: v(4) < 0 ? null : v(4),
                        firmwareBytes: v(5),
                        message: text(),
                    },
                });
            }
            else {
                throw new Error(`unknown DFU step ${kind} from the shimmer-logandstream library`);
            }
        }
        return steps;
    }
}
/**
 * Whether to make another attempt at entering DFU mode ("enterDfuMode": the host drops the link and
 * connects again first) or at the transfer ("transfer": it connects to the bootloader again, which
 * resumes where it is), after one ends: only when it was worth one, and only `total` times in all,
 * the first included. Made by `LogAndStream.verisenseDfuAttempts()`. Close it when done.
 */
export class VerisenseDfuAttempts {
    core;
    a;
    /** @internal Use `LogAndStream.verisenseDfuAttempts()`. */
    constructor(core, stage, total = VERISENSE_DFU_ATTEMPTS) {
        if (!Number.isInteger(total) || total < 0)
            throw new RangeError(`${total} attempts is not a whole number`);
        this.core = core;
        this.a = core.verisenseDfuAttemptsNew(stage === "enterDfuMode" ? 0 : 1, total);
    }
    /** The attempts in all, the first included (at least 1). */
    get total() {
        return this.core.verisenseDfuAttemptsTotal(this.handle());
    }
    /** The attempt being made: 1 at first. */
    get attempt() {
        return this.core.verisenseDfuAttemptsAttempt(this.handle());
    }
    /** The attempt just made ended so (its "finished" step): another to make, or null. */
    failed(outcome) {
        const a = this.handle();
        const attempt = this.core.verisenseDfuAttemptsFailed(a, +outcome.complete, +outcome.cancelled, +outcome.transient);
        if (attempt === 0)
            return null;
        return { attempt, delayMs: VERISENSE_DFU_RETRY_DELAY_MS, status: this.core.verisenseDfuAttemptsStatus(a) ?? "" };
    }
    /** Frees the core's attempts. Further calls throw; closing again does nothing. */
    close() {
        if (this.a) {
            this.core.verisenseDfuAttemptsFree(this.a);
            this.a = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    handle() {
        if (!this.a)
            throw new Error("these VerisenseDfuAttempts are closed");
        return this.a;
    }
}
//# sourceMappingURL=verisenseDfu.js.map