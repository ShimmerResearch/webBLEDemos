/** A Verisense on one link, and whether a host tries its connection again, by the
 * shimmer-logandstream library through its C ABI. */
import { ERROR_ARGUMENT, check } from "./core.js";
import { monotonicMs, nameOf } from "./types.js";
/** The retries a host makes after a connection's first attempt, by default. */
export const VERISENSE_CONNECT_RETRIES = 2;
/** A request's end, as `VerisenseSessionEvent` "result" names it (SHIMMER_VERISENSE_SESSION_). */
export const VerisenseSessionRequest = {
    START_STREAMING: 0,
    STOP_STREAMING: 1,
    WRITE_OPERATIONAL_CONFIG: 2,
};
/** Why a session failed, an "error" event's cause (SHIMMER_VERISENSE_CAUSE_), which
 * `VerisenseConnectRetry.failed` weighs. */
export const VerisenseCause = {
    /** A reply did not come in its time. */
    TIMEOUT: 0,
    LINK_LOST: 1,
    /** A reply of another property than the request's. */
    UNEXPECTED_REPLY: 2,
    /** An answer the session cannot go on from, or a call out of place. */
    REFUSED: 3,
};
/** An operation a session runs from READY (C ABI 23), as its "operationResult" event names it
 * (SHIMMER_VERISENSE_OPERATION_). */
export const VerisenseOperation = {
    READ_CALIBRATION: 0,
    WRITE_CALIBRATION: 1,
    START_PPG_LED_TEST: 2,
    STOP_PPG_LED_TEST: 3,
    /** The result's `command` says which. */
    DEBUG_COMMAND: 4,
    FACTORY_TEST_REPORT: 5,
};
/** An operation's name in the library: "read_calibration", "debug_command". */
export function verisenseOperationName(operation) {
    return nameOf(VerisenseOperation, operation).toLowerCase();
}
/** A debug command, its code the firmware's debug mode (SHIMMER_VERISENSE_DEBUG_, C ABI 23):
 * `VerisenseSession.debugCommand`. */
export const VerisenseDebugCommand = {
    /** Refused by the firmware: here for completeness. */
    ERASE_FLASH_LOOKUP_TABLE: 0x02,
    /** Refused by the firmware. */
    ERASE_LONG_TERM_FLASH: 0x04,
    /** Refused by the firmware. */
    ERASE_SHORT_TERM_FLASH_1: 0x05,
    /** Refused by the firmware. */
    ERASE_SHORT_TERM_FLASH_2: 0x06,
    /** Erases the logged data, and only firmware built with the test table runs it; answered with a
     * "debugReply". */
    LOAD_TEST_LOOKUP_TABLE: 0x0c,
    /** Lights a status LED, `arg0` its index (0 to 255), 0xFF all off. */
    LED_TEST: 0x0d,
    /** Answered with a "debugReply", then the banks that fail ("payloadCrcErrors"). */
    CHECK_PAYLOAD_CRC_ERRORS: 0x0f,
    /** Run once the link closes. */
    POWER_PROFILER: 0x11,
    /** Complete on its ACK: the device resets when the link next closes. */
    SYSTEM_RESET: 0x13,
    /** `arg0` the loops and `arg1` the stage interval in ms, 0 to 65535 each. */
    IC_POWER_CONSUMPTION_TEST: 0x14,
    /** Every bonded host must pair again. */
    DELETE_ALL_BONDS: 0x15,
};
/** A debug command's name in the library: "led_test". */
export function verisenseDebugCommandName(command) {
    return nameOf(VerisenseDebugCommand, command).toLowerCase();
}
/** Why the PPG LED test did not pass (SHIMMER_VERISENSE_PPG_LED_TEST_, C ABI 23). The firmware
 * NACKs the test alike when the MAX86xxx does not answer, on a board without one and when it does
 * not know the test, so the board decides which: show an operator this, not "LEDs dead". */
export const VerisensePpgLedTestFailure = {
    /** Refused on a board with a MAX86xxx: a PPG bus fault; its LEDs are not known to be dead. */
    PPG_COMMS: 0,
    /** Refused on a board without one: not a fault of the unit. */
    NOT_SUPPORTED: 1,
    /** No reply in 3 s: no verdict. */
    NO_RESPONSE: 2,
    /** Refused on a board not known, or the link lost. */
    UNKNOWN: 3,
};
/** A PPG LED test failure's name in the library: "ppg-comms". */
export function verisensePpgLedTestFailureName(failure) {
    return nameOf(VerisensePpgLedTestFailure, failure).toLowerCase().replaceAll("_", "-");
}
/** The most bank indexes the payload CRC check's reply holds, the firmware's limit: a full list may
 * leave some out (SHIMMER_VERISENSE_PAYLOAD_CRC_CHECK_MOST). */
export const VERISENSE_PAYLOAD_CRC_CHECK_MOST = 4;
/** The factory test report's quiet period by default, after which it is given up
 * (SHIMMER_VERISENSE_REPORT_QUIET_MS). */
export const VERISENSE_REPORT_QUIET_MS = 120_000;
/** The shortest quiet period it takes (SHIMMER_VERISENSE_REPORT_QUIET_MIN_MS). */
export const VERISENSE_REPORT_QUIET_MIN_MS = 1000;
const EVENT_STATE_CHANGED = 1;
const EVENT_ERROR = 4;
const EVENT_DISCARDED = 5;
const EVENT_READY = 25;
const EVENT_RESULT = 26;
const EVENT_STREAM = 27;
const EVENT_SYNC_DATA = 28;
const EVENT_SYNC_RESULT = 29;
const EVENT_CALIBRATION = 35;
const EVENT_PPG_LED_TEST_FAILED = 36;
const EVENT_DEBUG_REPLY = 37;
const EVENT_PAYLOAD_CRC_ERRORS = 38;
const EVENT_FACTORY_TEST_REPORT_TEXT = 39;
const EVENT_FACTORY_TEST_REPORT = 40;
const EVENT_OPERATION_RESULT = 41;
/**
 * A Verisense on one BLE link (or a USB serial port), as the library runs it: its bootstrap (the
 * production configuration read, then the operational one), streaming, the operational
 * configuration's write (with the firmware's comms interlock and the Bluetooth-off guard), the
 * logged data's transfer, each data response checked by its CRC, and its operations (C ABI 23):
 * the calibration read and written, the PPG LED test, the debug commands and the factory test
 * report, one at a time from READY, each ending with an "operationResult" event, the state left as
 * it was. Made by `LogAndStream.verisenseSession()`.
 *
 * Driven as `LogAndStreamProtocol` is, on the monotonic clock alone: the host calls `connect()` once
 * the link is open, passes every notification to `receive()`, calls `tick()` when `nextDeadline` is
 * due, makes each of `writes` in order (with response where it says so), and calls `linkLost()`
 * when the link goes. A call out of place fails the session. Times default to now.
 *
 * One object serves one link; close it when done (or `using` it).
 */
export class VerisenseSession {
    core;
    s;
    /** @internal Use `LogAndStream.verisenseSession()`. */
    constructor(core) {
        this.core = core;
        this.s = core.verisenseSessionNew();
    }
    /** The link is open: the bootstrap. */
    connect(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionConnect(this.handle(), t));
    }
    /** Bytes from the link, in order, in chunks of any size. */
    receive(data, t = monotonicMs()) {
        return this.call(this.core.verisenseSessionReceive(this.handle(), data, t));
    }
    /** The deadline has come. */
    tick(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionTick(this.handle(), t));
    }
    /** The link went, not at the session's asking: a request under way ends, not complete. */
    linkLost(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionLinkLost(this.handle(), t));
    }
    /** Starts the stream, from READY: its ACK makes it STREAMING. */
    startStreaming(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionStartStreaming(this.handle(), t));
    }
    /** Stops the stream: written with response, and READY at once, its ACK not waited for. */
    stopStreaming(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionStopStreaming(this.handle(), t));
    }
    /** Writes an operational configuration (`VerisenseOperationalConfig.bytes`), from READY: the comms
     * interlock and the Bluetooth-off guard applied to its bytes first, the result's message naming
     * what they changed. */
    writeOperationalConfig(config, t = monotonicMs()) {
        return this.call(this.core.verisenseSessionWriteOperationalConfig(this.handle(), config, t));
    }
    /** Transfers the logged data, from READY: each data response handed over as it passes its CRC. */
    sync(t = monotonicMs()) {
        return this.call(this.core.verisenseSessionSync(this.handle(), t));
    }
    /** Reads the calibration blob (firmware v2.00.004 on; earlier firmware NACKs it), the whole blob
     * waited for 8 s: a "calibration" event, then the result. */
    readCalibration(t = monotonicMs()) {
        return this.operation(this.core.verisenseSessionReadCalibration(this.handle(), t), "readCalibration");
    }
    /** Writes a calibration blob (`VerisenseCalibration.bytes`, or a "calibration" event's) in chunks
     * of 128 bytes, each once the device has ACKed the one before. Refused unsent, the result saying
     * why, before firmware v2.00.006, which is the first that supports it, and
     * for bytes that are not a version 2 blob of at most 1280 bytes. A NACK or a chunk unanswered
     * leaves the device holding a part-written blob until it is written again or restarts. */
    writeCalibration(blob, t = monotonicMs()) {
        return this.operation(this.core.verisenseSessionWriteCalibration(this.handle(), blob, t), "writeCalibration");
    }
    /** Lights the MAX86xxx PPG's LEDs (`start`) or turns them off, complete on the device's ACK;
     * otherwise a "ppgLedTestFailed" first, which says why. */
    max86xxxLedTest(start, t = monotonicMs()) {
        return this.operation(this.core.verisenseSessionMax86xxxLedTest(this.handle(), start, t), "max86xxxLedTest");
    }
    /** Sends a debug command, with its arguments where it takes them (`LED_TEST`'s LED, 0 to 255;
     * `IC_POWER_CONSUMPTION_TEST`'s loops and stage interval, 0 to 65535 each), waited for 3 s:
     * complete on its ACK, or for the two the device answers, on its "debugReply". A NACK ends it,
     * saying why the firmware refuses it. Throws a RangeError for a code that is not a debug command
     * or an argument out of its range. */
    debugCommand(command, arg0 = 0, arg1 = 0, t = monotonicMs()) {
        return this.operation(this.core.verisenseSessionDebugCommand(this.handle(), command, arg0, arg1, t), `debugCommand(${command}, ${arg0}, ${arg1})`);
    }
    /** Runs the factory test report (test mode 0xFE) with the board's hardware version, the device's
     * own as its production configuration reports it (0 to 255, 0 to 255, 0 to 65535), and the suite
     * (0 everything, 1 the LEDs, 2 the chips, 3 the LED states; another, up to 255, is not sent, the
     * result saying why). The report comes as "factoryTestReportText" events, then a
     * "factoryTestReport" with how it ended and the whole text. It is given up once the link has been
     * quiet for `quietMs` (at least VERISENSE_REPORT_QUIET_MIN_MS), counted from the last bytes
     * received, so a long report that keeps printing runs to its end; the device is then told to
     * stop. Throws a RangeError for a number out of its range. */
    runFactoryTestReport(hardwareMajor, hardwareMinor, hardwareInternal, suite, quietMs = VERISENSE_REPORT_QUIET_MS, t = monotonicMs()) {
        return this.operation(this.core.verisenseSessionRunFactoryTestReport(this.handle(), hardwareMajor, hardwareMinor, hardwareInternal, suite, quietMs, t), `runFactoryTestReport(${hardwareMajor}, ${hardwareMinor}, ${hardwareInternal}, ${suite})`);
    }
    get state() {
        const code = this.core.verisenseSessionState(this.handle());
        check(code, "VerisenseSession");
        return code;
    }
    /** When to `tick`, on the monotonic clock; null for no deadline. */
    get nextDeadline() {
        const d = this.core.verisenseSessionNextDeadline(this.handle());
        return d < 0 ? null : d;
    }
    /** The production configuration the device reported, as named fields; null before the bootstrap
     * has read it, or where it is erased. */
    get production() {
        const core = this.core;
        const s = this.handle();
        const n = core.verisenseSessionProductionFieldCount(s);
        if (n === 0)
            return null;
        const fields = {};
        for (let i = 0; i < n; i++) {
            const key = core.verisenseSessionProductionFieldKey(s, i) ?? "";
            fields[key] = core.verisenseSessionProductionFieldText(s, i) ?? core.verisenseSessionProductionFieldNumber(s, i);
        }
        return fields;
    }
    /** The operational configuration as last read or written; null before, or where it is erased. */
    get operational() {
        return this.core.verisenseSessionOperational(this.handle());
    }
    /** Frees the core's session. Further calls throw; closing again does nothing. */
    close() {
        if (this.s) {
            this.core.verisenseSessionFree(this.s);
            this.s = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    handle() {
        if (!this.s)
            throw new Error("this VerisenseSession is closed");
        return this.s;
    }
    /** An operation's output; a RangeError where the library took none of its numbers, nothing done. */
    operation(code, what) {
        if (code === ERROR_ARGUMENT)
            throw new RangeError(`${what}: a number out of its range`);
        return this.call(code);
    }
    call(code) {
        check(code, "VerisenseSession");
        const core = this.core;
        const s = this.s;
        const writes = [];
        for (let w = core.verisenseSessionNextWrite(s); w !== null; w = core.verisenseSessionNextWrite(s)) {
            writes.push({ bytes: w, withResponse: core.verisenseSessionWriteWithResponse(s) === 1 });
        }
        const events = [];
        for (let kind = core.verisenseSessionNextEvent(s); kind !== 0; kind = core.verisenseSessionNextEvent(s)) {
            const values = core.verisenseSessionEventValues(s);
            const v = (i) => values[i] ?? NaN;
            const message = () => core.verisenseSessionEventText(s) ?? "";
            const bytes = () => core.verisenseSessionEventBytes(s) ?? new Uint8Array(0);
            if (kind === EVENT_STATE_CHANGED) {
                events.push({ type: "state", state: core.verisenseSessionEventState(s) });
            }
            else if (kind === EVENT_READY) {
                events.push({ type: "ready", production: this.production, operational: this.operational });
            }
            else if (kind === EVENT_RESULT) {
                events.push({
                    type: "result",
                    request: v(0),
                    complete: v(1) === 1,
                    message: message(),
                });
            }
            else if (kind === EVENT_STREAM)
                events.push({ type: "stream", payload: bytes() });
            else if (kind === EVENT_SYNC_DATA)
                events.push({ type: "syncData", index: v(0), payload: bytes() });
            else if (kind === EVENT_SYNC_RESULT) {
                events.push({ type: "syncResult", complete: v(0) === 1, payloads: v(1), message: message() });
            }
            else if (kind === EVENT_DISCARDED)
                events.push({ type: "discarded", message: message() });
            else if (kind === EVENT_ERROR)
                events.push({ type: "error", cause: v(0), message: message() });
            else if (kind === EVENT_CALIBRATION) {
                events.push({ type: "calibration", blocks: v(0) < 0 ? null : v(0), bytes: bytes() });
            }
            else if (kind === EVENT_PPG_LED_TEST_FAILED) {
                events.push({
                    type: "ppgLedTestFailed",
                    failure: v(0),
                    hasMax86xxx: v(1) < 0 ? null : v(1) === 1,
                });
            }
            else if (kind === EVENT_DEBUG_REPLY) {
                events.push({ type: "debugReply", command: v(0), bytes: bytes() });
            }
            else if (kind === EVENT_PAYLOAD_CRC_ERRORS)
                events.push({ type: "payloadCrcErrors", bankIndexes: Array.from(values) });
            else if (kind === EVENT_FACTORY_TEST_REPORT_TEXT)
                events.push({ type: "factoryTestReportText", text: message() });
            else if (kind === EVENT_FACTORY_TEST_REPORT) {
                events.push({ type: "factoryTestReport", outcome: v(0), report: message() });
            }
            else if (kind === EVENT_OPERATION_RESULT) {
                events.push({
                    type: "operationResult",
                    operation: v(0),
                    command: v(0) === VerisenseOperation.DEBUG_COMMAND ? v(2) : null,
                    complete: v(1) === 1,
                    message: message(),
                });
            }
            else
                throw new Error(`unknown Verisense session event ${kind} from the shimmer-logandstream library`);
        }
        return { writes, events };
    }
}
/**
 * Whether a host tries a Verisense connection again, across the sessions of its attempts: after a
 * timeout, a link lost or an unexpected reply during the bootstrap, as many times as `retries`
 * says; never once the host itself has disconnected while an attempt ran. Made by
 * `LogAndStream.verisenseConnectRetry()`. Close it when done.
 */
export class VerisenseConnectRetry {
    core;
    r;
    /** @internal Use `LogAndStream.verisenseConnectRetry()`. */
    constructor(core, retries = VERISENSE_CONNECT_RETRIES) {
        if (!Number.isInteger(retries) || retries < 0)
            throw new RangeError(`${retries} retries is not a whole number`);
        this.core = core;
        this.r = core.verisenseConnectRetryNew(retries);
    }
    /** A fresh round of attempts: what came before, a cancel among it, is forgotten. */
    begin() {
        check(this.core.verisenseConnectRetryBegin(this.handle()), "VerisenseConnectRetry");
    }
    /** The host disconnected: the attempt under way is the last. */
    cancel() {
        check(this.core.verisenseConnectRetryCancel(this.handle()), "VerisenseConnectRetry");
    }
    /** The attempt failed: the session's "error" cause, or null for any other failure (the link did
     * not open, Bluetooth is off). */
    failed(cause) {
        const r = this.handle();
        const code = this.core.verisenseConnectRetryFailed(r, cause ?? -1);
        check(code, "VerisenseConnectRetry");
        if (code === 1) {
            const reason = this.core.verisenseConnectRetryReason(r) ?? "";
            return { kind: "again", retry: this.core.verisenseConnectRetryAgain(r), reason };
        }
        return code === 2 ? { kind: "cancelled" } : { kind: "giveUp" };
    }
    /** Frees the core's retries. Further calls throw; closing again does nothing. */
    close() {
        if (this.r) {
            this.core.verisenseConnectRetryFree(this.r);
            this.r = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    handle() {
        if (!this.r)
            throw new Error("this VerisenseConnectRetry is closed");
        return this.r;
    }
}
//# sourceMappingURL=verisenseSession.js.map