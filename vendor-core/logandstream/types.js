/** The states, events and values of the C ABI (include/shimmer_logandstream.h), as TypeScript types. */
/** A protocol's state: `LogAndStreamProtocol.state`, and STATE_CHANGED's `state`. */
export const State = {
    DISCONNECTED: 0,
    /** The handshake is in progress. */
    CONNECTING: 1,
    /** Configured, not streaming. */
    READY: 2,
    STARTING: 3,
    STREAMING: 4,
    STOPPING: 5,
    FAILED: 6,
    /** The data-rate test is running (`LogAndStreamProtocol.startDataRateTest`). */
    TESTING: 7,
    /** A configuration is being written and read back (`LogAndStreamProtocol.setSamplingRate`). */
    CONFIGURING: 8,
    /** The factory test is running (`LogAndStreamProtocol.startFactoryTest`). */
    FACTORY_TESTING: 9,
    /** An SD file is downloading (`LogAndStreamProtocol.sdDownload`). */
    TRANSFERRING: 10,
};
/** The kinds of event, as the C ABI numbers them. */
export const EventType = {
    /** The state changed; see `state`. */
    STATE_CHANGED: 1,
    /** The handshake finished: the device is configured and ready to stream; or an SD data file's
     * header was read. The channels are known from now on. See `message`. */
    INITIALISED: 2,
    /** One decoded data packet, or SD data file record; see `values` and `packet`. */
    SAMPLE: 3,
    /** The protocol failed, for instance a command timed out; see `message`. */
    ERROR: 4,
    /** Bytes were dropped, or something was ignored, for information; see `message`. */
    DISCARDED: 5,
    /** The host reported that the link to the device was lost; see `message` for why. */
    LINK_LOST: 6,
    /** The data-rate test so far, every 250 ms while it measures; see `dataRate`. */
    DATA_RATE_PROGRESS: 7,
    /** How the data-rate test ended; every test ends with exactly one. See `dataRate`, and `message`
     * for the figures or why it ended early. */
    DATA_RATE_RESULT: 8,
    /** How a configuration write ended; every write ends with exactly one. `values`: complete (1 if
     * every change was written, else 0) and the sampling rate afterwards (Hz); `message`: what was
     * written, or why not. */
    CONFIGURATION_RESULT: 9,
    /** The battery, from every reply to GET_VBATT: the handshake's, one a minute after, and
     * `LogAndStreamProtocol.readBattery`'s. See `battery`, and `message` for a summary. */
    BATTERY: 10,
    /** The device's status, from every reply to GET_STATUS (one whenever a READY link has been quiet
     * for 5 s, and `LogAndStreamProtocol.readStatus`'s), and whenever the device pushes it unasked (a
     * dock, the button). See `status`, and `message` for a summary. */
    STATUS: 11,
    /** The device's clock, from the reply to `LogAndStreamProtocol.readRealTimeClock`; see
     * `realTimeClockMs`. */
    REAL_TIME_CLOCK: 12,
    /** How `LogAndStreamProtocol.startLogging` or `stopLogging` ended; each ends with exactly one.
     * `values`: complete (1 if the device acknowledged the command, else 0) and start (1 for a start,
     * 0 for a stop); `message`: what happened. An acknowledged start does not say the device logs:
     * its STATUS does. */
    LOGGING_RESULT: 13,
    /** How `LogAndStreamProtocol.startFactoryTest` ended, and the device's report; each test ends with
     * exactly one. See `factoryTest`; `values`: its five, as the C ABI gives them; `message`: the
     * report. */
    FACTORY_TEST_RESULT: 14,
    /** The factory test's report as it comes (C ABI 27): `message` is the next part the protocol
     * collected (the TEST START line whole, then the text as it arrives, without bytes that are not
     * text). Joined in order, the parts are FACTORY_TEST_RESULT's report, which follows them. */
    FACTORY_TEST_REPORT_TEXT: 42,
    /** How `LogAndStreamProtocol.readBluetoothModuleVersion`, `toggleLed` or `updateSdLogConfig`
     * ended; each ends with exactly one. `values`: complete (1 if the device answered, else 0) and the
     * command's opcode (0xA1, 0x06 or 0x9C); `message`: the Bluetooth module's version text for a
     * version read that is complete, otherwise what happened, or why not. */
    COMMAND_RESULT: 15,
    /** How an SD card call ended (`LogAndStreamProtocol.sdFreeSpace`, `sdListDirectory`,
     * `sdFileInfo`, `sdDelete` or `sdDownload`); each ends with exactly one. See `sd`, and `message`
     * for what happened, or why not. */
    SD_RESULT: 16,
    /** A download's verified bytes, in order; see `offset` and `bytes`. */
    SD_DATA: 17,
    /** How `LogAndStreamProtocol.readNames`, `writeNames` or `restoreStockNames` ended; each ends
     * with exactly one. See `names`, and `message` for what was read, or why not. */
    NAMES_RESULT: 18,
    /** The bytes `DockProtocol.readExpansionBoardMemory` read, just before its DOCK_RESULT; see
     * `offset` and `bytes`. */
    EXPANSION_BOARD_MEMORY: 19,
    /** How a `DockProtocol` request ended; see `dock`. */
    DOCK_RESULT: 20,
    /** Which of a base's slots hold a Shimmer, from `SmartDockProtocol.connect` and
     * `readOccupancy`, and when the base sends its slots unasked; see `occupancy`. */
    OCCUPANCY: 21,
    /** The slot a base routes to the Shimmer's UART, or none; see `activeSlot`. */
    ACTIVE_SLOT: 22,
    /** The base restarted, and routes no slot. */
    BASE_RESTARTED: 23,
    /** How a `SmartDockProtocol` request ended; see `base`. */
    BASE_RESULT: 24,
    /** How `LogAndStreamProtocol.probeEventChannel` or `setEventStream` ended; each ends with exactly
     * one. See `eventStream`, and `message` for what happened. */
    EVENT_STREAM_RESULT: 30,
    /** One record of the event channel, from a device this link opted in to
     * (`LogAndStreamProtocol.setEventStream`): the inputs' state, a button or TTL edge, or a loss. See
     * `record`, and `message` for what it says. */
    EVENT_RECORD: 31,
    /** The event channel's status, from the reply to `LogAndStreamProtocol.readEventChannelStatus`;
     * see `eventChannelStatus`, and `message` for a summary. */
    EVENT_CHANNEL_STATUS: 32,
    /** Whether the firmware records audio, from `LogAndStreamProtocol.probeAudio`; each probe ends
     * with exactly one. See `audioSupport`, and `message` for what happened. */
    AUDIO_SUPPORT: 33,
    /** The audio recorder's status, from the reply to `LogAndStreamProtocol.readAudioStatus`; see
     * `audioStatus`, and `message` for a summary. */
    AUDIO_STATUS: 34,
};
/** What a `DockProtocol` call asked, by the C ABI's fixed codes (SHIMMER_DOCK_REQUEST_). */
export const DockRequest = {
    READ_BATTERY: 0,
    READ_REAL_TIME_CLOCK: 1,
    SET_REAL_TIME_CLOCK: 2,
    READ_CONFIGURATION: 3,
    WRITE_CONFIGURATION: 4,
    READ_EXPANSION_BOARD_MEMORY: 5,
    WRITE_EXPANSION_BOARD_MEMORY: 6,
    READ_BLUETOOTH_MODULE_VERSION: 7,
    READ_CLOCK_SET_TIME: 8,
    WRITE_EXPANSION_BOARD_ID: 9,
    ENTER_BOOTLOADER: 10,
};
/** How it ended, by the C ABI's fixed codes (SHIMMER_DOCK_). */
export const DockOutcome = {
    COMPLETE: 0,
    /** BAD_CMD: the device does not take that component and property. */
    BAD_COMMAND: 1,
    /** BAD_ARG: it takes that property with another length or argument. */
    BAD_ARGUMENT: 2,
    /** BAD_CRC: it received the request damaged; asking again may work. */
    BAD_CRC: 3,
    /** No reply within 500 ms. */
    UNANSWERED: 4,
    /** The reply's own CRC failed. */
    DAMAGED_REPLY: 5,
    /** The reply does not hold what its property holds. */
    MALFORMED_REPLY: 6,
    /** The link was lost, or the protocol failed, first. */
    UNFINISHED: 7,
};
/** From DOCK_RESULT's two values, in the C ABI's order. */
export function dockResultFrom(v, message) {
    const outcome = v[1];
    return { request: v[0], outcome, complete: outcome === DockOutcome.COMPLETE, message };
}
/** What a `SmartDockProtocol` call asked, by the C ABI's fixed codes (SHIMMER_BASE_REQUEST_). */
export const BaseRequest = {
    READ_OCCUPANCY: 0,
    READ_ACTIVE_SLOT: 1,
    SELECT_SLOT: 2,
    DISCONNECT_ALL_SLOTS: 3,
};
/** How it ended, by the C ABI's fixed codes (SHIMMER_BASE_). */
export const BaseOutcome = {
    COMPLETE: 0,
    /** The base answered E. */
    REFUSED: 1,
    /** No answer within 1000 ms, or 10000 ms for a slot change. */
    UNANSWERED: 2,
    /** The answer does not hold what it holds. */
    MALFORMED_REPLY: 3,
    /** A slot change the base answered with another slot, or none. */
    OTHER_SLOT: 4,
    /** The link was lost, or the protocol failed, first. */
    UNFINISHED: 5,
};
/** How a slot is routed to the Shimmer's UART, by the C ABI's fixed codes (SHIMMER_SLOT_): with its
 * SD card, the host sees the card as a USB drive too. */
export const SlotAccess = {
    WITHOUT_SD_CARD: 0,
    WITH_SD_CARD: 1,
};
/** From BASE_RESULT's two values, in the C ABI's order. */
export function baseResultFrom(v, message) {
    const outcome = v[1];
    return { request: v[0], outcome, complete: outcome === BaseOutcome.COMPLETE, message };
}
/** From ACTIVE_SLOT's two values: null for none (0 and -1). */
export function activeSlotFrom(v) {
    return v[0] ? { slot: v[0], access: v[1] } : null;
}
/** The device's four names, as the C ABI numbers them (SHIMMER_NAME_). */
export const NameField = {
    /** The Bluetooth Classic name's prefix. */
    BT_CLASSIC: 0,
    /** The BLE name's prefix. */
    BLE: 1,
    /** The USB product name's prefix. */
    USB_PRODUCT: 2,
    /** The USB manufacturer, as it is. */
    USB_MANUFACTURER: 3,
};
/** The SD card's commands: an SD result's `command`. */
export const SdCommand = {
    FREE_SPACE: 0xc8,
    LIST_DIRECTORY: 0xcc,
    FILE_INFO: 0xc2,
    DELETE: 0xca,
    DOWNLOAD: 0xc4,
};
/** An entry from its name and the C ABI's four values. */
export function sdEntryFrom(name, v) {
    return { name, directory: v[0] !== 0, nameTruncated: v[1] !== 0, size: v[2], modifiedMs: v[3] };
}
/** A result from SD_RESULT's values, its entries and its message. */
export function sdResultFrom(values, entries, message) {
    const v = Array.from(values);
    return {
        command: v[1],
        complete: v[0] !== 0,
        status: v[2] < 0 ? null : v[2],
        figures: v.slice(3),
        entries,
        message,
    };
}
/** How a factory test ended: FACTORY_TEST_RESULT's second value. */
export const FactoryTestOutcome = {
    /** The report's TEST END line came. */
    COMPLETE: 0,
    /** The device refused the test (a NACK): it does not run it while it is sensing. */
    REFUSED: 1,
    /** No ACK within 2 s: the command did not land. */
    UNANSWERED: 2,
    /** The report did not finish in time, or the protocol failed first. */
    INCOMPLETE: 3,
    LINK_LOST: 4,
};
/** The report's Overall Result line: FACTORY_TEST_RESULT's fourth value. */
export const FactoryTestVerdict = {
    /** No such line: the LED suites print none, nor does a report cut short. */
    NONE: 0,
    PASS: 1,
    FAIL: 2,
};
/** A channel's format: `Channel.format`. */
export const Format = {
    /** Calibrated: the Java driver's CAL. */
    CALIBRATED: 0,
    /** As the device sent it: the Java driver's UNCAL. */
    RAW: 1,
};
/** The name of a value of one of the objects above, e.g. `nameOf(State, 2)` is "READY". */
export function nameOf(values, value) {
    for (const [name, v] of Object.entries(values))
        if (v === value)
            return name;
    throw new RangeError(`${value} is not one of ${Object.keys(values).join(", ")}`);
}
/**
 * What the handshake read of the device: its hardware, firmware and expansion board. A host that
 * builds configuration bytes needs these to read the device's own (the Java driver's
 * configBytesParse depends on them).
 */
/** Where a calibration was read: calibration values' 32nd (`Calibration.source`). */
export const CalibrationSource = {
    /** Not read: the defaults. */
    NONE: 0,
    /** An SD data file's header. */
    SD_HEADER: 1,
    /** The configuration's calibration blocks. */
    CONFIGURATION: 3,
    /** The calibration dump. */
    DUMP: 4,
};
/** Where a stream's RealTime values come from (C ABI 32): `Timeline.source`. log-and-stream-common's
 * docs/SHIMMER3_TIMEKEEPING.md §7.1 places a stream on an absolute timeline this way. */
export const TimelineSource = {
    /** No clock read since the clock was last set, or a status saying it was never set: the first
     * packet's arrival on the host's clock, as the Java driver's System_Timestamp_Plot. */
    HOST: 1,
    /** A Shimmer3: the clock is the counter plus an offset the firmware never sends over Bluetooth,
     * taken from the clock read's midpoint against the arrival of the packet with the least delay
     * in the stream's first 500 ms, its samples held until then. */
    ESTIMATED: 2,
    /** A Shimmer3R: the packet timestamp is the low 24 bits of the clock the read returned. */
    EXACT: 3,
};
/** `timeline_values`' 5 values as a `Timeline`; null when the stream is not placed yet (source 0)
 * or there are no values. */
export function timelineFrom(v) {
    if (v.length < 5 || v[0] === 0)
        return null;
    return {
        source: v[0],
        firstSampleMs: v[1],
        uncertaintyMs: v[2],
        recoveredWraps: v[3],
        wrapMarginMs: v[4],
    };
}
/** A calibration's 15 values, write_calibration's order, as `CalibrationValues`. */
export function calibrationValuesFrom(v, at = 0) {
    const a = (from, n) => Array.from({ length: n }, (_, k) => v[at + from + k]);
    return {
        offset: a(0, 3),
        sensitivity: a(3, 3),
        alignment: a(6, 9),
    };
}
/** Configuration byte 232's button mode (bits 0-2), as the firmware acts on it
 * (SHIMMER_BUTTON_MODE_): what a press does to logging, and whether every press and release is
 * recorded. `LogAndStream.joinButtonMode` makes one from its two parts (C ABI 23). */
export const ButtonMode = {
    /** As before: Start Logging On Button Press (byte 217 bit 5) decides. */
    LEGACY: 0,
    DISABLED: 1,
    /** A press starts and stops logging. */
    SINGLE_PRESS: 2,
    /** A double press starts and stops logging. */
    DOUBLE_PRESS: 3,
    /** A double press, and every press recorded. */
    DOUBLE_RECORDED: 4,
    /** Every press recorded, logging untouched. */
    RECORDED: 5,
};
/** What a press does to logging, the button mode's second part (SHIMMER_BUTTON_LOGGING_, C ABI 23). */
export const ButtonLogging = {
    /** Start Logging On Button Press decides (mode 0). */
    AS_BEFORE: 0,
    /** Nothing (modes 1 and 5). */
    NONE: 1,
    /** A press starts and stops logging (mode 2). */
    SINGLE_PRESS: 2,
    /** A double press does (modes 3 and 4). */
    DOUBLE_PRESS: 3,
};
/** From DATA_RATE_PROGRESS's or DATA_RATE_RESULT's seven values, in the C ABI's order. */
export function dataRateFrom(v) {
    return {
        bytes: v[0],
        elapsedMs: v[1],
        kibPerS: v[2],
        packets: v[3],
        missingPackets: v[4],
        droppedBytes: v[5],
        complete: v[6] !== 0,
    };
}
/** From FACTORY_TEST_RESULT's five values, in the C ABI's order, and its report. */
export function factoryTestFrom(v, report) {
    return {
        complete: v[0] !== 0,
        outcome: v[1],
        suite: v[2],
        verdict: v[3],
        failureMask: v[4],
        report,
    };
}
/** From BATTERY's three values, in the C ABI's order. */
export function batteryFrom(v) {
    return { volts: v[0], percent: v[1], chargerStatus: v[2] };
}
/** From STATUS's eleven values, in the C ABI's order. */
export function deviceStatusFrom(v) {
    return {
        docked: v[0] !== 0,
        sensing: v[1] !== 0,
        rtcSet: v[2] !== 0,
        sdLogging: v[3] !== 0,
        streaming: v[4] !== 0,
        sdPresent: v[5] !== 0,
        sdError: v[6] !== 0,
        redLedOn: v[7] !== 0,
        usbPluggedIn: v[8] < 0 ? null : v[8] !== 0,
        audioRecording: v[9] < 0 ? null : v[9] !== 0,
        audioFault: v[10] < 0 ? null : v[10] !== 0,
    };
}
/** From EVENT_STREAM_RESULT's two values, in the C ABI's order, and its text. */
export function eventStreamResultFrom(v, message) {
    return { complete: v[0] !== 0, enabled: v[1] !== 0, message };
}
/** From EVENT_RECORD's seven values, in the C ABI's order, and its text. */
export function eventRecordFrom(v, message) {
    return { kind: v[0], flags: v[1], seq: v[2], ticks: v[3], channel: v[4], state: v[5], dropped: v[6], message };
}
/** From EVENT_CHANNEL_STATUS's ten values, in the C ABI's order, and its text. */
export function eventChannelStatusFrom(v, message) {
    return {
        inputsEnabled: v[0],
        streaming: v[1] !== 0,
        fileOpen: v[2] !== 0,
        fileError: v[3] !== 0,
        ttlArmed: v[4] !== 0,
        ttlThrottled: v[5] !== 0,
        state: v[6],
        nextSeq: v[7],
        sessionDropped: v[8],
        linkLost: v[9],
        message,
    };
}
/** From AUDIO_SUPPORT's one value and its text. */
export function audioSupportFrom(v, message) {
    return { supported: v[0] < 0 ? null : v[0] !== 0, message };
}
/** From AUDIO_STATUS's twelve values, in the C ABI's order, and its text. */
export function audioStatusFrom(v, message) {
    return {
        version: v[0],
        mode: v[1],
        state: v[2],
        fault: v[3],
        seconds: v[4],
        silenceSamples: v[5],
        escapeDrains: v[6],
        writeErrors: v[7],
        adfErrors: v[8],
        adfSaturation: v[9],
        fingerprintChunks: v[10],
        fingerprintChunksSkipped: v[11],
        message,
    };
}
/** Milliseconds on a clock that never jumps, for the `monotonicMs` arguments. */
export function monotonicMs() {
    return Math.floor(performance.now());
}
/** Milliseconds since the Unix epoch, for the `wallMs` arguments. */
export function wallMs() {
    return Date.now();
}
//# sourceMappingURL=types.js.map