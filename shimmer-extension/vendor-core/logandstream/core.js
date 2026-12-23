/**
 * The core's C ABI (include/shimmer_logandstream.h) one to one, with values where it has pointers:
 * what the classes in this package call, and what an engine implements. The WebAssembly engine is
 * `WasmCore`; a React Native app's is a native module (REACT_NATIVE.md). The classes never see an
 * engine's memory.
 */
/** The ABI version this binding is written for: SHIMMER_LOGANDSTREAM_ABI_VERSION. */
export const ABI_VERSION = 36;
/** What `device` returns: SHIMMER_DEVICE_HARDWARE_VERSION to SHIMMER_DEVICE_EXPANSION_BOARD_SPECIAL,
 * 1 to 8 in this order. */
export const DEVICE_ITEMS = 8;
export const OK = 0;
/** A null handle or pointer, or from ABI 23 a number out of its range: nothing was done. */
export const ERROR_ARGUMENT = -1;
/** A bug in the core: the handle can no longer be used. */
export const ERROR_INTERNAL = -2;
/** A configuration change refused: `configMessage` says why. Also a Verisense request or payload
 * (`verisenseRefusal`), operational configuration change (`verisenseConfigRefusal`) or streamed data
 * payload (`verisenseStreamRefusal`). */
export const ERROR_REFUSED = -3;
/** `sdCompanionPath`'s extension for none: a folder, or a kind whose files have none
 * (SHIMMER_SD_COMPANION_NO_EXTENSION). */
export const SD_COMPANION_NO_EXTENSION = -1;
/** What `recordedAnswers` returns: SHIMMER_RECORDED_LOGANDSTREAM to _VERISENSE; 0 before a trace. */
export const RECORDED_LOGANDSTREAM = 1;
export const RECORDED_DOCK = 2;
export const RECORDED_SMART_DOCK = 3;
export const RECORDED_VERISENSE = 4;
/** What `recordedNextAction` returns: SHIMMER_RECORDED_ACTION_. */
export const RECORDED_ACTION_NONE = 0;
export const RECORDED_ACTION_SEND = 1;
export const RECORDED_ACTION_CANCEL = 2;
export const RECORDED_ACTION_LOST = 3;
export const RECORDED_ACTION_DROP_AFTER = 4;
export const RECORDED_ACTION_UPDATE_OPENED = 5;
export const RECORDED_ACTION_UPDATE_WRITTEN = 6;
export const RECORDED_ACTION_UPDATE_STATUS = 7;
/** `recordedSetOption`'s settings: SHIMMER_RECORDED_MIN_REPLY_MS to _UPDATE_REFUSE_VERIFY. */
export const RECORDED_MIN_REPLY_MS = 1;
export const RECORDED_UPDATE_STALL_ABOVE = 2;
export const RECORDED_UPDATE_BYTE_DELAY_MS = 3;
export const RECORDED_UPDATE_LATE_RESTART = 4;
export const RECORDED_UPDATE_REFUSE_VERIFY = 5;
/** What `verisenseNextReceived` returns: SHIMMER_VERISENSE_RECEIVED_. */
export const VERISENSE_RECEIVED_NONE = 0;
export const VERISENSE_RECEIVED_MESSAGE = 1;
export const VERISENSE_RECEIVED_DROPPED = 2;
/** What `reconnectorNextAction` returns (ABI 33): SHIMMER_RECONNECT_ACTION_. */
export const RECONNECT_ACTION_NONE = 0;
export const RECONNECT_ACTION_START_ATTEMPT = 1;
export const RECONNECT_ACTION_ABANDON_ATTEMPT = 2;
export const RECONNECT_ACTION_ATTEMPT_FAILED = 3;
export const RECONNECT_ACTION_CLOSE_LATE_LINK = 4;
export const RECONNECT_ACTION_FINISHED = 5;
/** An abandoned try's reason, its action's second value: SHIMMER_RECONNECT_ABANDONED_. */
export const RECONNECT_ABANDONED_TIMEOUT = 1;
export const RECONNECT_ABANDONED_CANCELLED = 2;
/** How a reconnect ended, FINISHED's second value: SHIMMER_RECONNECT_OUTCOME_. */
export const RECONNECT_OUTCOME_CONNECTED = 1;
export const RECONNECT_OUTCOME_CANCELLED = 2;
export const RECONNECT_OUTCOME_GAVE_UP = 3;
/** What `planStreamResume` returns: SHIMMER_STREAM_RESUME_. */
export const STREAM_RESUME_NONE = 0;
export const STREAM_RESUME_START_STREAMING = 1;
export const STREAM_RESUME_START_STREAMING_AND_LOGGING = 2;
/** A board's three values for the SR number's writes (C ABI 24); a RangeError for one that is not
 * a byte, which the C ABI would refuse as an argument. */
export function boardValues(boardId, revision, specialRevision) {
    const values = [boardId, revision, specialRevision];
    const names = ["ID", "revision", "special revision"];
    values.forEach((v, i) => {
        if (!Number.isInteger(v) || v < 0 || v > 0xff)
            throw new RangeError(`an SR board's ${names[i]} is a byte, not ${v}`);
    });
    return values;
}
/** Throws for a negative return code. */
export function check(code, what) {
    if (code === ERROR_INTERNAL) {
        throw new Error(`the shimmer-logandstream library failed internally; this ${what} can no longer be used`);
    }
    if (code < 0)
        throw new Error(`the shimmer-logandstream library refused the call (${code})`);
}
//# sourceMappingURL=core.js.map