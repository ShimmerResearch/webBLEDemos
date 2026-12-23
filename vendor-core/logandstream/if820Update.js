/** A Shimmer3R's Bluetooth module updated over BLE, run by the shimmer-logandstream library through
 * its C ABI. */
import { check } from "./core.js";
const STEP_OPEN = 1;
const STEP_RECONNECT = 2;
const STEP_DROP = 3;
const STEP_WRITE = 4;
const STEP_PROGRESS = 5;
const STEP_STATUS = 6;
const STEP_FINISHED = 7;
/**
 * One update of a Shimmer3R's Bluetooth module (an IF820) with an image, as the library runs it: fed
 * what the link's update channel reports, it returns the steps the link is to take. No I/O and no
 * timers of its own: the host ticks it at `nextDeadline`. Made by `LogAndStream.if820Update()`;
 * `ShimmerSession.updateModule()` runs one over a link. Close it when done.
 */
export class If820Update {
    core;
    u;
    /** @internal Use `LogAndStream.if820Update()`. */
    constructor(core, image, firstChunk = 0) {
        if (!Number.isInteger(firstChunk) || firstChunk < 0) {
            throw new RangeError(`a chunk size of ${firstChunk} bytes is not a whole positive number`);
        }
        this.core = core;
        this.u = core.if820UpdateNew(image, firstChunk);
    }
    /** Opens the service. An update of an empty image finishes here, saying so. */
    start(monotonicMs) {
        return this.call(this.core.if820UpdateStart(this.handle(), monotonicMs));
    }
    /** The channel is open for this attempt, on this service. */
    opened(attempt, service, monotonicMs) {
        const secure = service === "secure" ? 1 : 0;
        return this.call(this.core.if820UpdateOpened(this.handle(), attempt, secure, monotonicMs));
    }
    /** This attempt could not open the channel: `transient` for the link's trouble, not for a device
     * with no update service. */
    openFailed(attempt, why, transient, monotonicMs) {
        const u = this.handle();
        return this.call(this.core.if820UpdateOpenFailed(u, attempt, why, transient ? 1 : 0, monotonicMs));
    }
    /** The write `id` ended: taken, or failed. */
    written(id, ok, monotonicMs) {
        return this.call(this.core.if820UpdateWritten(this.handle(), id, ok ? 1 : 0, monotonicMs));
    }
    /** A status the control point notified. */
    status(status, monotonicMs) {
        return this.call(this.core.if820UpdateStatus(this.handle(), status, monotonicMs));
    }
    /** The link went, not at the update's asking. */
    linkLost(monotonicMs) {
        return this.call(this.core.if820UpdateLinkLost(this.handle(), monotonicMs));
    }
    /** Stops it before VERIFY (ABORT; the module keeps its firmware); after VERIFY it runs to its end. */
    cancel(monotonicMs) {
        return this.call(this.core.if820UpdateCancel(this.handle(), monotonicMs));
    }
    /** The deadline has come. */
    tick(monotonicMs) {
        return this.call(this.core.if820UpdateTick(this.handle(), monotonicMs));
    }
    /** When to `tick`, on the monotonic clock; null for no deadline. */
    get nextDeadline() {
        const d = this.core.if820UpdateNextDeadline(this.handle());
        return d < 0 ? null : d;
    }
    /** Frees the core's update. Further calls throw; closing again does nothing. */
    close() {
        if (this.u) {
            this.core.if820UpdateFree(this.u);
            this.u = 0;
        }
    }
    handle() {
        if (!this.u)
            throw new Error("this If820Update is closed");
        return this.u;
    }
    call(code) {
        check(code, "If820Update");
        const core = this.core;
        const u = this.u;
        const steps = [];
        for (let kind = core.if820UpdateNextStep(u); kind !== 0; kind = core.if820UpdateNextStep(u)) {
            const values = core.if820UpdateStepValues(u);
            const v = (i) => values[i] ?? NaN;
            if (kind === STEP_OPEN)
                steps.push({ kind: "open", attempt: v(0) });
            else if (kind === STEP_RECONNECT)
                steps.push({ kind: "reconnect", attempt: v(0) });
            else if (kind === STEP_DROP)
                steps.push({ kind: "drop" });
            else if (kind === STEP_WRITE) {
                const bytes = core.if820UpdateStepBytes(u) ?? new Uint8Array(0);
                steps.push({ kind: "write", id: v(0), toData: v(1) === 1, bytes });
            }
            else if (kind === STEP_PROGRESS)
                steps.push({ kind: "progress", sent: v(0), total: v(1) });
            else if (kind === STEP_STATUS)
                steps.push({ kind: "status", text: core.if820UpdateStepText(u) ?? "" });
            else if (kind === STEP_FINISHED) {
                steps.push({
                    kind: "finished",
                    result: {
                        complete: v(0) === 1,
                        cancelled: v(1) === 1,
                        transient: v(2) === 1,
                        status: v(3) < 0 ? null : v(3),
                        message: core.if820UpdateStepText(u) ?? "",
                        bytes: v(4),
                        crc32: v(5),
                        chunk: v(6),
                        service: v(7) < 0 ? null : v(7) === 1 ? "secure" : "plain",
                        durationMs: v(8),
                    },
                });
            }
            else {
                throw new Error(`unknown update step ${kind} from the shimmer-logandstream library`);
            }
        }
        return steps;
    }
}
//# sourceMappingURL=if820Update.js.map