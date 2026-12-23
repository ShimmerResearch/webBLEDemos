/**
 * One device on one link, through the protocol: the host every platform shares, so that an app
 * handles samples and states rather than bytes and timers.
 *
 *     const lib = await loadWasm(fetch("shimmer_logandstream.wasm"));   // or new LogAndStream(core)
 *     const link = new BleLink(await requestShimmer());   // a browser's: the package's /web
 *     const session = new ShimmerSession(lib, link, { onSample: (values) => ... });
 *     await session.start();             // opens the link, then the handshake; READY
 *     await session.startStreaming();
 *     await session.stopStreaming();
 *     await session.close();
 *
 * `ShimmerSession` takes any `Link` (bindings/HOST.md), so the same host runs over a fake one:
 * `TraceSensor` answers from a recorded session, for an app with no hardware.
 */
import { boardValues } from "./core.js";
import { UpdateChannelError } from "./link.js";
import { EventType, State, monotonicMs, nameOf, } from "./types.js";
const message = (e) => (e instanceof Error ? e.message : String(e));
/** How long a factory test may take: its longest suite's time twice, for a report given up and the
 * rest of it swallowed, and the quiet that ends that. */
const FACTORY_TEST_MS = 250000;
/** How long a step may take before the session gives up waiting for it. */
const HANDSHAKE_MS = 30000;
const STEP_MS = 10000;
/** The free space is given 20 s by the protocol. */
const SD_FREE_SPACE_MS = 30000;
/**
 * One device on one link, through the protocol: the handshake, streaming, configuration, the
 * data-rate test, the factory test, battery, status, the device's clock, the event channel and audio
 * recording, each a promise. It drives the protocol
 * from the link: each chunk goes to `receive()` as it arrives, each call's writes go out one at a
 * time in order, and `tick()` runs when the protocol's next deadline is due.
 */
export class ShimmerSession {
    link;
    protocol;
    /** The handshake's summary, e.g. "Shimmer3R GSR+ (SR48-8-1), LogAndStream v1.01.022, 256 Hz, packet size 9". */
    identity = null;
    /** The latest battery reading, from the handshake, a read, or the protocol's minute poll. */
    battery = null;
    /** The latest status, read or pushed. */
    status = null;
    lib;
    handlers;
    timer;
    /** The Bluetooth module's update under way: it cancels it. */
    updating = null;
    /** The session ended while the update ran: closed once it has ended. */
    closeAfterUpdate = false;
    writing = Promise.resolve();
    waiters = new Set();
    ended = null;
    started = false;
    closed = false;
    /** A session over `link`, which `start()` opens. */
    constructor(lib, link, handlers = {}) {
        this.lib = lib;
        this.link = link;
        this.handlers = handlers;
        this.protocol = lib.protocol();
        if (handlers.autoClock !== undefined)
            this.protocol.setAutoClock(handlers.autoClock);
        if (handlers.handshakeCrcMode !== undefined)
            this.protocol.setHandshakeCrcMode(handlers.handshakeCrcMode);
        if (handlers.sensorClockTime !== undefined)
            this.protocol.setSensorClockTime(handlers.sensorClockTime);
    }
    get state() {
        return this.protocol.state;
    }
    get channels() {
        return this.protocol.channels;
    }
    get samplingRate() {
        return this.protocol.samplingRate;
    }
    /**
     * Opens the link, then runs the handshake: resolves once the device is READY. Rejects if the link
     * does not open (saying why, and the session can then only be closed), if the protocol fails, or
     * if the device is not READY within 30 s of the link opening.
     */
    async start() {
        if (this.ended !== null)
            throw new Error(this.ended);
        if (this.closed)
            throw new Error("the session is closed");
        if (this.started)
            throw new Error("the session is started already");
        this.started = true;
        try {
            await this.link.open((bytes) => {
                if (!this.closed)
                    this.apply(this.protocol.receive(bytes));
            }, (reason) => {
                if (!this.closed)
                    this.apply(this.protocol.linkLost(reason));
            });
        }
        catch (e) {
            this.ended ??= `the link did not open: ${e instanceof Error ? e.message : String(e)}`;
            throw new Error(this.ended, { cause: e });
        }
        return this.step(() => this.waitForState([State.READY], HANDSHAKE_MS, "the handshake"), () => this.protocol.connect());
    }
    /** Resolves once the device is streaming. */
    startStreaming() {
        return this.step(() => this.waitForState([State.STREAMING], STEP_MS, "the stream to start"), () => this.protocol.startStreaming());
    }
    /** Resolves once the device is READY again. */
    stopStreaming() {
        return this.step(() => this.waitForState([State.READY], STEP_MS, "the stream to stop"), () => this.protocol.stopStreaming());
    }
    /** Starts streaming and logging to the SD card together
     * (`LogAndStreamProtocol.startStreamingAndLogging`, START_SDBT); resolves once the device is
     * streaming. The device logs only if it can, so read its status (`readStatus`) to know. Firmware
     * that refuses a start it cannot log for (a NACK) starts nothing, not even the stream, and the
     * session is READY again: that rejects at once, with the LOGGING_RESULT's message. Rejects at once
     * too, with the library's words, when the firmware has no START_SDBT, and nothing is sent. */
    startStreamingAndLogging() {
        let refusal;
        return this.step(() => this.wait(STEP_MS, "the stream and logging to start", (event, resolve, reject) => {
            const refused = event?.type === EventType.DISCARDED && event === refusal;
            if (event?.type === EventType.LOGGING_RESULT || refused) {
                reject(new Error(event.message));
                return true;
            }
            if (event !== null || this.protocol.state !== State.STREAMING)
                return false;
            resolve();
            return true;
        }), () => {
            const out = this.protocol.startStreamingAndLogging();
            if (out.writes.length === 0)
                refusal = out.events.find((e) => e.type === EventType.DISCARDED);
            return out;
        });
    }
    /** Stops streaming and logging together (`LogAndStreamProtocol.stopStreamingAndLogging`,
     * STOP_SDBT), whichever of the two runs. While streaming, resolves once the device is READY
     * again, as `stopStreaming` does. From READY it stops logging alone, and resolves once the device
     * has acknowledged that, or rejects with the LOGGING_RESULT's message if it did not (unanswered,
     * or not sent). Rejects with the library's words when the firmware has no STOP_SDBT, and nothing
     * is sent. */
    stopStreamingAndLogging() {
        const streaming = this.state === State.STREAMING;
        let refusal;
        return this.step(() => this.wait(STEP_MS, "the stream and logging to stop", (event, resolve, reject) => {
            if (event?.type === EventType.DISCARDED && event === refusal) {
                reject(new Error(event.message));
                return true;
            }
            if (!streaming) {
                if (event?.type !== EventType.LOGGING_RESULT)
                    return false;
                if (event.values[0] !== 0)
                    resolve();
                else
                    reject(new Error(event.message));
                return true;
            }
            if (event !== null || this.protocol.state !== State.READY)
                return false;
            resolve();
            return true;
        }), () => {
            const out = this.protocol.stopStreamingAndLogging();
            if (out.writes.length === 0)
                refusal = out.events.find((e) => e.type === EventType.DISCARDED);
            return out;
        });
    }
    /** Sets the sampling rate, as the Java driver does; resolves with what was written. */
    setSamplingRate(rateHz) {
        return this.configurationWrite(() => this.protocol.setSamplingRate(rateHz));
    }
    /** Writes configuration bytes the host built (`LogAndStreamProtocol.writeConfiguration`);
     * resolves with what was written. */
    writeConfiguration(data) {
        return this.configurationWrite(() => this.protocol.writeConfiguration(data));
    }
    /** Sets what the device runs by setting commands, not a configuration write (`LogAndStreamProtocol.writeRunningSettings`,
     * C ABI 35): the sampling rate, the enabled sensors' three bytes, the GSR range and the internal
     * expansion power, each by its own setting command and only if it differs. The channels are then
     * the device's own again; the firmware copies each value into its configuration image, and
     * `configuration` is not changed, so an edit made from it is made against what the device held before
     * (`readConfiguration` takes it afresh). Resolves with the library's result; it is not complete if the device
     * refuses (it logs to its SD card). */
    writeRunningSettings(settings) {
        return this.configurationWrite(() => this.protocol.writeRunningSettings(settings));
    }
    /** Writes the ExG chips' registers (`LogAndStreamProtocol.writeExgRegisters`); resolves with
     * what was written. */
    writeExgRegisters(registers) {
        return this.configurationWrite(() => this.protocol.writeExgRegisters(registers));
    }
    /** Writes one sensor's calibration at one range (`LogAndStreamProtocol.writeCalibration`);
     * resolves with what was written. */
    writeCalibration(sensorId, range, offset, sensitivity, alignment) {
        return this.configurationWrite(() => this.protocol.writeCalibration(sensorId, range, offset, sensitivity, alignment));
    }
    /** Writes a calibration dump the host built, in `calibrationDump`'s form
     * (`LogAndStreamProtocol.writeCalibrationDump`); resolves with what was written, as
     * `writeCalibration` does. */
    writeCalibrationDump(bytes) {
        return this.configurationWrite(() => this.protocol.writeCalibrationDump(bytes));
    }
    /** The configuration bytes the firmware rewrites on a write
     * (`LogAndStreamProtocol.configRewrittenRanges`). */
    get configRewrittenRanges() {
        return this.protocol.configRewrittenRanges;
    }
    /** The configuration bytes the device holds (`LogAndStreamProtocol.configuration`). */
    get configuration() {
        return this.protocol.configuration;
    }
    /** The device's calibration dump as last read (`LogAndStreamProtocol.calibrationDump`); null while
     * none is held. */
    get calibrationDump() {
        return this.protocol.calibrationDump;
    }
    /** The device's hardware, firmware and expansion board (`LogAndStreamProtocol.deviceIdentity`). */
    get deviceIdentity() {
        return this.protocol.deviceIdentity;
    }
    /** The device's Bluetooth MAC address (`LogAndStreamProtocol.macAddress`). */
    get macAddress() {
        return this.protocol.macAddress;
    }
    /** The device's calibrations (`LogAndStreamProtocol.calibrations`). */
    get calibrations() {
        return this.protocol.calibrations;
    }
    /** What to tell a person about the device's calibrations
     * (`LogAndStreamProtocol.calibrationWarnings`): empty until the handshake has read them. */
    get calibrationWarnings() {
        return this.protocol.calibrationWarnings;
    }
    /** How the stream's RealTime values were placed (`LogAndStreamProtocol.timeline`, C ABI 32), with
     * the `sensorClockTime` option on: null until a stream's first sample. */
    get timeline() {
        return this.protocol.timeline;
    }
    /** The configuration the device holds, to edit (`LogAndStreamProtocol.editConfiguration`); write
     * its bytes with `writeConfiguration`, and close it when done. Take it afresh after
     * `probeEventChannel` and `probeAudio`, which decide which of its settings the device has, and
     * make the firmware's checks on it before writing (`Configuration.applyFirmwareRules`, with this
     * session's `protocol`). */
    editConfiguration() {
        return this.protocol.editConfiguration();
    }
    /** Reads the device's clock; resolves with it, in milliseconds since the Unix epoch. */
    readRealTimeClock() {
        return this.step(() => this.waitForEvent(EventType.REAL_TIME_CLOCK, STEP_MS, "the device's clock", (e) => e.realTimeClockMs), () => this.protocol.readRealTimeClock());
    }
    /** Sets the device's clock to now (`LogAndStreamProtocol.setRealTimeClock`), or to `atMs`,
     * milliseconds since the Unix epoch (`LogAndStreamProtocol.setRealTimeClockAt`, C ABI 27);
     * resolves once the command is sent. Its ACK is the protocol's: one that never comes fails it,
     * and ends the session. Rejects, sending nothing, for an `atMs` that is not a whole number from
     * 0. */
    async setRealTimeClock(atMs) {
        await this.step(async () => undefined, () => (atMs === undefined ? this.protocol.setRealTimeClock() : this.protocol.setRealTimeClockAt(atMs)));
        await this.writing;
    }
    /** Asks the device for its channels again (`LogAndStreamProtocol.inquire`, C ABI 27): resolves
     * with the inquiry reply it gave (`LogAndStreamProtocol.inquiryResponse`: its payload after the
     * opcode, without the checksum) once the session is READY again, with `channels` as the reply
     * gives them. Rejects with the result's message if the inquiry did not finish. */
    inquire() {
        return this.readAgain(() => this.protocol.inquire(), 0x01, STEP_MS, "the inquiry", () => this.protocol.inquiryResponse);
    }
    /** Reads the device's calibration dump again (`LogAndStreamProtocol.readCalibrationDump`, C ABI
     * 27): resolves with the dump (`calibrationDump`: its two length bytes, then the rest) once the
     * session is READY again, the calibrations in use taken from it. Rejects with the result's
     * message when no whole dump was read: its length reads more than a dump holds (an erased
     * calibration memory), the firmware has none (a Shimmer3 before LogAndStream v0.6.7, sent
     * nothing), or it did not finish. */
    readCalibrationDump() {
        return this.readAgain(() => this.protocol.readCalibrationDump(), 0x9a, STEP_MS * 2, "the calibration dump read", () => this.protocol.calibrationDump);
    }
    /** Starts logging to the device's SD card (`LogAndStreamProtocol.startLogging`); resolves with
     * its result. The device then logs on its own, and the session stays READY. */
    startLogging() {
        return this.loggingCall(() => this.protocol.startLogging());
    }
    /** Stops logging to the device's SD card (`LogAndStreamProtocol.stopLogging`); resolves with its
     * result. */
    stopLogging() {
        return this.loggingCall(() => this.protocol.stopLogging());
    }
    /** The firmware's factory test (`LogAndStreamProtocol.startFactoryTest`); resolves with its result
     * once the session is READY again: a report given up is swallowed to its end first. The
     * everything and chips suites (0 and 2) write a test file to the device's SD card, and delete
     * it. `onText` gets the report as it comes (C ABI 27); `signal` stops waiting for it, while the
     * device finishes its report (`FactoryTestOptions`, `whenFactoryTestIdle`). */
    factoryTest(suite, { onText, signal } = {}) {
        if (signal?.aborted)
            return Promise.reject(signal.reason);
        let result = null;
        return this.step(() => this.wait(FACTORY_TEST_MS, "the factory test", (event, resolve) => {
            if (event?.type === EventType.FACTORY_TEST_REPORT_TEXT)
                onText?.(event.message);
            if (event?.type === EventType.FACTORY_TEST_RESULT)
                result = event.factoryTest;
            if (result === null || this.protocol.state === State.FACTORY_TESTING)
                return false;
            resolve(result);
            return true;
        }, signal), () => this.protocol.startFactoryTest(suite));
    }
    /** Resolves once no factory test holds the link: at once if the session is not FACTORY_TESTING,
     * otherwise once it is READY again (the report ended, or what was left of it was swallowed), or
     * the session has ended. Never rejects. After a `factoryTest` whose `signal` aborted, await this
     * before a call that needs READY. */
    whenFactoryTestIdle() {
        if (this.ended !== null || this.closed || this.protocol.state !== State.FACTORY_TESTING) {
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            this.waiters.add({
                check: () => {
                    if (this.protocol.state === State.FACTORY_TESTING)
                        return false;
                    resolve();
                    return true;
                },
                fail: () => resolve(),
            });
        });
    }
    /** Reads the Bluetooth module's version (`LogAndStreamProtocol.readBluetoothModuleVersion`);
     * resolves with the module's own text. */
    readBluetoothModuleVersion() {
        return this.step(() => this.waitForEvent(EventType.COMMAND_RESULT, STEP_MS, "the Bluetooth module's version", (e) => e.message), () => this.protocol.readBluetoothModuleVersion());
    }
    /** Flips the red LED (`LogAndStreamProtocol.toggleLed`), also while streaming; resolves with its
     * result. */
    toggleLed() {
        return this.command(() => this.protocol.toggleLed(), "the red LED toggle");
    }
    /** The boards to offer when programming this device's SR number, for its hardware
     * (`LogAndStream.srBoards`); a hardware not yet identified is offered the Shimmer3's. */
    srBoards() {
        return this.lib.srBoards(this.protocol.deviceIdentity?.hardwareVersion ?? 0);
    }
    /** The link's checksum mode in force (`LogAndStreamProtocol.crcMode`): 0 off, or the bytes each
     * frame from the device carries. */
    get crcMode() {
        return this.protocol.crcMode;
    }
    /** Frames the link's checksum has failed since the mode was set (`LogAndStreamProtocol.crcFailures`). */
    get crcFailures() {
        return this.protocol.crcFailures;
    }
    /** Has the device rewrite its SD configuration file (`LogAndStreamProtocol.updateSdLogConfig`);
     * resolves with its result. */
    updateSdLogConfig() {
        return this.command(() => this.protocol.updateSdLogConfig(), "the SD configuration file update");
    }
    /** The SD card's free and total space (`LogAndStreamProtocol.sdFreeSpace`); resolves with the
     * result, whose figures are the free and total KiB. Every SD call resolves with its result,
     * complete or not: its message says why not. */
    sdFreeSpace() {
        return this.sdCall(() => this.protocol.sdFreeSpace(), SD_FREE_SPACE_MS, "the SD free space");
    }
    /** Up to 16 entries of a directory from the `start`th (`LogAndStreamProtocol.sdListDirectory`). */
    sdListDirectory(path, start = 0) {
        return this.sdCall(() => this.protocol.sdListDirectory(path, start), STEP_MS, `the SD listing of ${path}`);
    }
    /** Every entry of a directory, asked for 16 at a time until none follow; rejects with the
     * message of a listing that is not complete. */
    async sdListAll(path) {
        const entries = [];
        for (;;) {
            const r = await this.sdListDirectory(path, entries.length);
            if (!r.complete)
                throw new Error(r.message);
            entries.push(...r.entries);
            if (r.figures[1] !== 1 || r.entries.length === 0)
                return entries;
        }
    }
    /** A file's or directory's size and date (`LogAndStreamProtocol.sdFileInfo`). */
    sdFileInfo(path) {
        return this.sdCall(() => this.protocol.sdFileInfo(path), STEP_MS, `the SD file ${path}`);
    }
    /** Deletes a file or an empty directory inside data/, or events/ and audio/ on firmware that
     * writes them (`LogAndStreamProtocol.sdDelete`). */
    sdDelete(path) {
        return this.sdCall(() => this.protocol.sdDelete(path), STEP_MS, `the SD delete of ${path}`);
    }
    /** Downloads a file from `offset` to its end (`LogAndStreamProtocol.sdDownload`): `onData` gets
     * each verified run of bytes, in order, with its offset in the file; resolves with the result
     * once READY again. The protocol ends every download itself (a stalled window is asked for
     * again, three times in a row at most), so this does not time out. `sdAbort` stops it. */
    sdDownload(path, { offset = 0, onData } = {}) {
        let result = null;
        return this.step(() => this.wait(null, `the SD download of ${path}`, (event, resolve) => {
            if (event?.type === EventType.SD_DATA)
                onData?.(event.offset, event.bytes);
            if (event?.type === EventType.SD_RESULT)
                result = event.sd;
            if (result === null || this.protocol.state === State.TRANSFERRING)
                return false;
            resolve(result);
            return true;
        }), () => this.protocol.sdDownload(path, offset));
    }
    /** Stops the download under way, if one is: its promise resolves with a result that is not
     * complete. */
    sdAbort() {
        if (this.ended === null && !this.closed)
            this.apply(this.protocol.sdAbort());
    }
    /** Reads the device's name record (`LogAndStreamProtocol.readNames`); resolves with its result,
     * the record then `protocol.names`. Each names call resolves with its result, complete or not. */
    readNames() {
        return this.step(() => this.waitForEvent(EventType.NAMES_RESULT, STEP_MS, "the names read", (e) => e.names), () => this.protocol.readNames());
    }
    /** Reads the device's whole configuration memory again and replaces the held copy
     * (`LogAndStreamProtocol.readConfiguration`, C ABI 34): `configuration` is then what the device
     * holds. Resolves with the library's result, whose message says how many bytes differ from what
     * was held; it is not complete if the device refuses (a Shimmer3 before LogAndStream v0.5.4).
     * Nothing is written. */
    readConfiguration() {
        return this.command(() => this.protocol.readConfiguration(), "the configuration read");
    }
    /** Writes the device's names and reads them back (`LogAndStreamProtocol.writeNames`). */
    writeNames(names) {
        return this.step(() => this.waitForEvent(EventType.NAMES_RESULT, STEP_MS, "the names write", (e) => e.names), () => this.protocol.writeNames(names));
    }
    /** Writes this hardware's stock names (`LogAndStreamProtocol.restoreStockNames`). */
    restoreStockNames() {
        return this.step(() => this.waitForEvent(EventType.NAMES_RESULT, STEP_MS, "the names write", (e) => e.names), () => this.protocol.restoreStockNames());
    }
    /** Arms or disarms the reboot on disconnect (`LogAndStreamProtocol.setRebootOnDisconnect`). */
    setRebootOnDisconnect(arm) {
        return this.command(() => this.protocol.setRebootOnDisconnect(arm), "the reboot on disconnect");
    }
    /** Sets the link's checksum mode, 0 off, 1 or 2 bytes (`LogAndStreamProtocol.setCrcMode`);
     * resolves with its result, which is not complete, and nothing sent, for a mode the firmware does
     * not take. */
    setCrcMode(mode) {
        return this.command(() => this.protocol.setCrcMode(mode), "the checksum mode");
    }
    /** Reads `length` bytes of the configuration memory from `address` (0 its first byte;
     * `LogAndStreamProtocol.readConfigurationMemory`); resolves with them. Rejects with the result's
     * message if the read is not complete. */
    readConfigurationMemory(address, length) {
        return this.memoryRead(() => this.protocol.readConfigurationMemory(address, length), "the configuration memory read");
    }
    /** Reads `length` bytes of the expansion board's EEPROM from host `offset` (0 to 2031;
     * `LogAndStreamProtocol.readExpansionBoardMemory`); resolves with them. Rejects with the
     * result's message if the read is not complete. */
    readExpansionBoardMemory(offset, length) {
        return this.memoryRead(() => this.protocol.readExpansionBoardMemory(offset, length), "the expansion board memory read");
    }
    /** Writes `data` to the expansion board's EEPROM at host `offset`
     * (`LogAndStreamProtocol.writeExpansionBoardMemory`); resolves with its result, complete or not.
     * Nothing is read back. */
    writeExpansionBoardMemory(offset, data) {
        return this.command(() => this.protocol.writeExpansionBoardMemory(offset, data), "the expansion board memory write");
    }
    /** Programs the board's identity, its SR number (`LogAndStreamProtocol.writeExpansionBoard`);
     * resolves with its result, complete only if the board read back is the one written. Throws for a
     * value that is not a byte. */
    writeExpansionBoard(boardId, revision, specialRevision) {
        return this.command(() => this.protocol.writeExpansionBoard(boardId, revision, specialRevision), "the SR number write");
    }
    /** The firmware's data-rate test for `durationMs`; resolves with its result. */
    dataRateTest(durationMs) {
        return this.step(() => this.waitForEvent(EventType.DATA_RATE_RESULT, durationMs + STEP_MS, "the data-rate test", (e) => ({
            ...e.dataRate,
            message: e.message,
        })), () => this.protocol.startDataRateTest(durationMs));
    }
    /** Reads the battery now, also while streaming. */
    readBattery() {
        return this.step(() => this.waitForEvent(EventType.BATTERY, STEP_MS, "the battery", (e) => e.battery), () => this.protocol.readBattery());
    }
    /** Reads the device's status now, also while streaming. */
    readStatus() {
        return this.step(() => this.waitForEvent(EventType.STATUS, STEP_MS, "the status", (e) => e.status), () => this.protocol.readStatus());
    }
    /** Whether the firmware has the event channel (`LogAndStreamProtocol.eventChannel`); null until
     * `probeEventChannel` has asked. */
    get eventChannel() {
        return this.protocol.eventChannel;
    }
    /** Whether the firmware records audio (`LogAndStreamProtocol.audio`); null until `probeAudio` has
     * asked. */
    get audio() {
        return this.protocol.audio;
    }
    /** Asks whether the firmware has the event channel, changing nothing
     * (`LogAndStreamProtocol.probeEventChannel`); resolves with its result, and `eventChannel` then
     * answers. */
    probeEventChannel() {
        return this.step(() => this.waitForEvent(EventType.EVENT_STREAM_RESULT, STEP_MS, "the event channel probe", (e) => e.eventStream), () => this.protocol.probeEventChannel());
    }
    /** Opts this link in to the event channel's records, or out
     * (`LogAndStreamProtocol.setEventStream`); resolves with its result. Each record then comes to
     * `onEvent` as an EVENT_RECORD, whatever the device is doing, until the opt-out or the end of the
     * link. */
    setEventStream(enabled) {
        return this.step(() => this.waitForEvent(EventType.EVENT_STREAM_RESULT, STEP_MS, "the event stream", (e) => e.eventStream), () => this.protocol.setEventStream(enabled));
    }
    /** Reads the event channel's status (`LogAndStreamProtocol.readEventChannelStatus`). Rejects,
     * with the library's reason, where the device has not said it has the event channel: nothing is
     * sent. */
    readEventChannelStatus() {
        return this.statusRead(EventType.EVENT_CHANNEL_STATUS, "the event channel's status", () => this.protocol.readEventChannelStatus(), (e) => e.eventChannelStatus);
    }
    /** Asks whether the firmware records audio (`LogAndStreamProtocol.probeAudio`); resolves with
     * what it found, and `audio` then answers. */
    probeAudio() {
        return this.step(() => this.waitForEvent(EventType.AUDIO_SUPPORT, STEP_MS, "the audio probe", (e) => e.audioSupport), () => this.protocol.probeAudio());
    }
    /** Reads the audio recorder's status (`LogAndStreamProtocol.readAudioStatus`). Rejects, with the
     * library's reason, where the device has not said it records audio: nothing is sent. */
    readAudioStatus() {
        return this.statusRead(EventType.AUDIO_STATUS, "the audio recorder's status", () => this.protocol.readAudioStatus(), (e) => e.audioStatus);
    }
    /**
     * Updates the Bluetooth module of a Shimmer3R on LogAndStream v1.01.022 or later with `image` (an
     * IF820 OTA image), over the link's update channel, as bindings/HOST.md describes: resolves with
     * the update's result, complete or not. Refused before anything is sent unless the session is
     * READY with nothing under way and the link has an update channel. While it runs every other
     * command is refused. Once the update has dropped the link (one that stalled on large writes), or
     * the module has taken the image (it restarts, dropping the link), the session is over: open a
     * new one to see the new module.
     */
    updateModule(image, options = {}) {
        if (this.ended !== null)
            return Promise.reject(new Error(this.ended));
        if (this.closed)
            return Promise.reject(new Error("the session is closed"));
        if (this.updating)
            return Promise.reject(new Error("the Bluetooth module's update is running"));
        if (this.protocol.state !== State.READY || this.waiters.size > 0) {
            const state = nameOf(State, this.protocol.state);
            return Promise.reject(new Error(`the update needs the device READY with nothing under way (the protocol is ${state})`));
        }
        const unsupported = this.protocol.if820Unsupported();
        if (unsupported !== null)
            return Promise.reject(new Error(unsupported));
        const channel = this.link.moduleUpdate?.() ?? null;
        if (!channel)
            return Promise.reject(new Error(`this link (${this.link.description}) has no Bluetooth module update channel`));
        let update;
        try {
            update = this.lib.if820Update(new Uint8Array(image), options.firstChunk ?? 0);
        }
        catch (e) {
            return Promise.reject(e);
        }
        // The protocol rests: nothing of its own goes out beside the update's writes.
        clearTimeout(this.timer);
        return new Promise((resolve) => {
            let timer;
            let done = false;
            const now = monotonicMs;
            const finish = (result) => {
                done = true;
                clearTimeout(timer);
                options.signal?.removeEventListener("abort", onAbort);
                void channel.close();
                update.close();
                this.updating = null;
                if (this.closeAfterUpdate)
                    void this.close();
                else
                    this.schedule();
                resolve(result);
            };
            /** The update's next steps, unless it has ended: a channel's late news reaches nothing. */
            const feed = (next) => {
                if (done)
                    return;
                for (const s of next()) {
                    switch (s.kind) {
                        case "open":
                        case "reconnect": {
                            const attempt = s.attempt;
                            const opening = s.kind === "open" ? channel.open(onStatus, onLost) : channel.reconnect();
                            opening.then((service) => feed(() => update.opened(attempt, service, now())), (e) => {
                                const transient = e instanceof UpdateChannelError ? e.transient : true;
                                feed(() => update.openFailed(attempt, message(e), transient, now()));
                            });
                            break;
                        }
                        case "drop":
                            channel.drop();
                            break;
                        case "write": {
                            const id = s.id;
                            channel.write(s.toData, s.bytes).then(() => feed(() => update.written(id, true, now())), () => feed(() => update.written(id, false, now())));
                            break;
                        }
                        case "progress":
                            options.onProgress?.(s.sent, s.total);
                            break;
                        case "status":
                            options.onStatus?.(s.text);
                            break;
                        case "finished":
                            finish(s.result);
                            return;
                    }
                }
                clearTimeout(timer);
                const deadline = update.nextDeadline;
                if (deadline !== null)
                    timer = setTimeout(() => feed(() => update.tick(now())), Math.max(0, deadline - now()));
            };
            const onStatus = (status) => feed(() => update.status(status, now()));
            const onLost = () => feed(() => update.linkLost(now()));
            const onAbort = () => feed(() => update.cancel(now()));
            this.updating = onAbort;
            options.signal?.addEventListener("abort", onAbort, { once: true });
            feed(() => update.start(now()));
            if (options.signal?.aborted)
                onAbort();
        });
    }
    /** Ends the session and the link. Anything still awaited is rejected; a module update under way
     * is cancelled. */
    async close() {
        this.updating?.();
        if (this.closed)
            return;
        this.closed = true;
        clearTimeout(this.timer);
        this.failWaiters(new Error("the session was closed"));
        await this.writing;
        await this.link.close();
        this.protocol.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    /** A configuration write: resolves with its CONFIGURATION_RESULT. */
    configurationWrite(call) {
        return this.step(() => this.waitForEvent(EventType.CONFIGURATION_RESULT, STEP_MS * 2, "the configuration write", (e) => ({
            complete: e.values[0] !== 0,
            samplingRate: e.values[1],
            message: e.message,
        })), call);
    }
    command(call, what) {
        return this.step(() => this.waitForEvent(EventType.COMMAND_RESULT, STEP_MS, what, (e) => ({
            complete: e.values[0] !== 0,
            message: e.message,
        })), call);
    }
    /** An inquiry or calibration dump read again: resolves with what `held` then gives, or rejects with
     * its COMMAND_RESULT's message if that is not complete. */
    readAgain(call, opcode, ms, what, held) {
        return this.step(() => this.wait(ms, what, (event, resolve, reject) => {
            if (event?.type !== EventType.COMMAND_RESULT || event.values[1] !== opcode)
                return false;
            const bytes = held();
            if (event.values[0] === 0 || bytes === null)
                reject(new Error(event.message));
            else
                resolve(bytes);
            return true;
        }), call);
    }
    /** A read by address: resolves with the bytes it read (`LogAndStreamProtocol.memoryRead`, a copy),
     * or rejects with its COMMAND_RESULT's message if that is not complete. */
    memoryRead(call, what) {
        return this.step(() => this.wait(STEP_MS, what, (event, resolve, reject) => {
            if (event?.type !== EventType.COMMAND_RESULT)
                return false;
            const read = this.protocol.memoryRead;
            if (event.values[0] === 0 || read === null)
                reject(new Error(event.message));
            else
                resolve(read.bytes);
            return true;
        }), call);
    }
    sdCall(call, ms, what) {
        return this.step(() => this.waitForEvent(EventType.SD_RESULT, ms, what, (e) => e.sd), call);
    }
    loggingCall(call) {
        return this.step(() => this.waitForEvent(EventType.LOGGING_RESULT, STEP_MS, "SD logging", (e) => ({
            complete: e.values[0] !== 0,
            message: e.message,
        })), call);
    }
    /** A status the library reads only once the device has said it has what is read: where it has
     * not, the call sends nothing and its own DISCARDED says why, which the promise rejects with. */
    statusRead(type, what, call, take) {
        let refusal;
        return this.step(() => this.wait(STEP_MS, what, (event, resolve, reject) => {
            if (event?.type === EventType.DISCARDED && event === refusal) {
                reject(new Error(event.message));
                return true;
            }
            if (event?.type !== type)
                return false;
            resolve(take(event));
            return true;
        }), () => {
            const out = call();
            if (out.writes.length === 0)
                refusal = out.events.find((e) => e.type === EventType.DISCARDED);
            return out;
        });
    }
    /** Waits for a step's result, armed before the call's output is applied, so no reply can be
     * missed. The call is made first, so that one that throws (a value it does not take) leaves
     * nothing waiting to fail later. */
    step(waitFor, call) {
        if (this.ended !== null)
            return Promise.reject(new Error(this.ended));
        if (this.closed)
            return Promise.reject(new Error("the session is closed"));
        if (this.updating)
            return Promise.reject(new Error("the Bluetooth module's update is running"));
        const out = call();
        const result = waitFor();
        this.apply(out);
        return result;
    }
    /** One call's output: its writes queued, its events handled, the next tick scheduled. */
    apply(out) {
        for (const w of out.writes) {
            this.writing = this.writing
                .then(() => this.link.write(w))
                .catch((e) => this.end(`a write failed: ${e instanceof Error ? e.message : String(e)}`));
        }
        for (const e of out.events)
            this.onEvent(e);
        for (const w of [...this.waiters])
            if (w.check(null))
                this.waiters.delete(w);
        if (this.protocol.state === State.FAILED)
            this.end("the protocol failed");
        this.schedule();
    }
    onEvent(e) {
        this.handlers.onEvent?.(e, this);
        switch (e.type) {
            case EventType.SAMPLE:
                this.handlers.onSample?.(e.values, this);
                break;
            case EventType.INITIALISED:
                this.identity = e.message;
                break;
            case EventType.BATTERY:
                this.battery = e.battery;
                break;
            case EventType.STATUS:
                this.status = e.status;
                break;
            case EventType.ERROR:
            case EventType.LINK_LOST:
                this.end(e.message);
                return;
        }
        for (const w of [...this.waiters])
            if (w.check(e))
                this.waiters.delete(w);
    }
    schedule() {
        clearTimeout(this.timer);
        if (this.closed || this.updating)
            return;
        const deadline = this.protocol.nextDeadline;
        if (deadline === null)
            return;
        this.timer = setTimeout(() => {
            if (!this.closed)
                this.apply(this.protocol.tick());
        }, Math.max(0, deadline - monotonicMs()));
    }
    /** The session cannot go on: every wait fails, the link closes, and onEnded hears why. */
    end(reason) {
        if (this.ended !== null || this.closed)
            return;
        this.ended = reason;
        this.failWaiters(new Error(reason));
        this.handlers.onEnded?.(reason, this);
        // An update runs on: it may have dropped the link itself, and reconnects on its own. The link
        // is closed once it has ended.
        if (this.updating)
            this.closeAfterUpdate = true;
        else
            void this.close();
    }
    failWaiters(error) {
        for (const w of this.waiters)
            w.fail(error);
        this.waiters.clear();
    }
    waitForState(states, ms, what) {
        return this.wait(ms, what, (event, resolve) => {
            if (event !== null || !states.includes(this.protocol.state))
                return false;
            resolve();
            return true;
        });
    }
    waitForEvent(type, ms, what, take) {
        return this.wait(ms, what, (event, resolve) => {
            if (event?.type !== type)
                return false;
            resolve(take(event));
            return true;
        });
    }
    /** Waits for `settle` to settle it, failing after `ms`, or never for null; `signal` stops the
     * wait, rejecting with its reason. */
    wait(ms, what, settle, signal) {
        if (this.ended !== null)
            return Promise.reject(new Error(this.ended));
        if (this.closed)
            return Promise.reject(new Error("the session is closed"));
        return new Promise((resolve, reject) => {
            const done = () => {
                clearTimeout(timeout);
                signal?.removeEventListener("abort", onAbort);
            };
            const timeout = ms === null
                ? undefined
                : setTimeout(() => {
                    this.waiters.delete(waiter);
                    done();
                    reject(new Error(`${what} did not finish within ${ms / 1000} s (the protocol is ${nameOf(State, this.protocol.state)})`));
                }, ms);
            const fail = (error) => {
                done();
                reject(error);
            };
            const onAbort = () => {
                this.waiters.delete(waiter);
                fail(signal?.reason);
            };
            const waiter = {
                check: (event) => settle(event, (value) => {
                    done();
                    resolve(value);
                }, fail),
                fail,
            };
            this.waiters.add(waiter);
            signal?.addEventListener("abort", onAbort, { once: true });
        });
    }
}
//# sourceMappingURL=session.js.map