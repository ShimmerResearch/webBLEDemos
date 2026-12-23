/** The Shimmer LogAndStream protocol, from the shimmer-logandstream library through its C ABI. */
import { Configuration } from "./configuration.js";
import { DEVICE_ITEMS, SD_COMPANION_NO_EXTENSION, boardValues, check } from "./core.js";
import { EventType, Format, audioStatusFrom, audioSupportFrom, batteryFrom, calibrationValuesFrom, factoryTestFrom, dataRateFrom, deviceStatusFrom, eventChannelStatusFrom, eventRecordFrom, eventStreamResultFrom, monotonicMs, nameOf, sdEntryFrom, sdResultFrom, timelineFrom, wallMs, } from "./types.js";
/**
 * The Shimmer LogAndStream protocol (every LogAndStream release on a Shimmer3 or Shimmer3R) and the
 * device model behind it. Made by `LogAndStream.protocol()`.
 *
 * The host owns the transport and the clocks. It calls `connect()` once the link is open, passes
 * every received chunk to `receive()`, and calls `tick()` when `nextDeadline` is due. Each call
 * returns an `Output`: the bytes to write, then the events. Nothing here waits, starts a timer or
 * calls back into the host.
 *
 * Every call takes the time on two clocks: `monotonicMs`, which the timeouts use, and `wallMs`,
 * which sets the device's clock and stamps each sample. Both default to now.
 *
 * One object serves one link; close it when done (or `using` it).
 */
export class LogAndStreamProtocol {
    core;
    p;
    _channels = [];
    /** @internal Use `LogAndStream.protocol()`. */
    constructor(core) {
        this.core = core;
        this.p = core.protocolNew();
    }
    // --- Calls from the host -------------------------------------------------------------------
    /** Call once the link is open. The handshake starts from `tick()` once it is quiet. */
    connect(...t) {
        return this.call((p, m, w) => this.core.connect(p, m, w), t);
    }
    /** Bytes received from the device, in the order they arrived. */
    receive(data, ...t) {
        return this.call((p, m, w) => this.core.receive(p, data, m, w), t);
    }
    /** Starts the handshake once the link is quiet, and fires a command timeout if one is due. */
    tick(...t) {
        return this.call((p, m, w) => this.core.tick(p, m, w), t);
    }
    startStreaming(...t) {
        return this.call((p, m, w) => this.core.startStreaming(p, m, w), t);
    }
    stopStreaming(...t) {
        return this.call((p, m, w) => this.core.stopStreaming(p, m, w), t);
    }
    /**
     * Runs the firmware's data-rate test for `durationMs`, from READY: the device sends test packets
     * as fast as the link carries them, and the core counts what arrives, to measure the link
     * itself. The state is TESTING meanwhile. DATA_RATE_PROGRESS events come every 250 ms, then
     * exactly one DATA_RATE_RESULT, and the state is READY again. The device refuses the test while
     * it is logging to its SD card: a result that is not complete.
     */
    startDataRateTest(durationMs, ...t) {
        return this.call((p, m, w) => this.core.startDataRateTest(p, durationMs, m, w), t);
    }
    /**
     * Sets the sampling rate, from READY, as the Java driver's writeShimmerAndSensorsSamplingRate
     * does: corrected to a rate the device's clock divides to, with every sensor's own rate
     * re-derived so that each enabled sensor keeps up. The changed configuration is written, read
     * back and taken in, the state CONFIGURING meanwhile; then an INITIALISED (the channels may have
     * changed: see `channels`), exactly one CONFIGURATION_RESULT, and READY again. The device refuses
     * a configuration while it is logging to its SD card: a result that is not complete.
     */
    setSamplingRate(rateHz, ...t) {
        return this.call((p, m, w) => this.core.setSamplingRate(p, rateHz, m, w), t);
    }
    /**
     * Writes configuration bytes the host built, from READY, as the Java driver's writeConfigBytes
     * does: the device's whole configuration (`configuration`) with the host's changes in it. Written,
     * read back and reported as `setSamplingRate`. Bytes of another length than the device's
     * configuration fail the protocol, as a call in the wrong state does.
     */
    writeConfiguration(data, ...t) {
        return this.call((p, m, w) => this.core.writeConfiguration(p, data, m, w), t);
    }
    /**
     * Writes the two ExG chips' registers, from READY, as the Java driver's writeEXGConfiguration
     * does: 20 bytes, chip 1's ten then chip 2's (configuration bytes 10-29, as a `Configuration`
     * edits them). Each chip that differs from the device's is sent, then the configuration is read
     * back and reported as `setSamplingRate`. Another length fails the protocol, as a call in the
     * wrong state does.
     */
    writeExgRegisters(registers, ...t) {
        return this.call((p, m, w) => this.core.writeExgRegisters(p, registers, m, w), t);
    }
    /**
     * Writes one sensor's calibration at one range, from READY, as the Java driver writes one: its
     * sensor ID and range, then the offset (3 values), sensitivity (3) and alignment (9, by rows). The
     * device's whole calibration dump, with that one set, is written, read back and reported as
     * `setSamplingRate`. A calibration the device has no place for, or a value that is not a number,
     * ends with a CONFIGURATION_RESULT that is not complete, and nothing is written. Throws a
     * RangeError if the values are not 3, 3 and 9.
     */
    writeCalibration(sensorId, range, offset, sensitivity, alignment, ...t) {
        if (offset.length !== 3 || sensitivity.length !== 3 || alignment.length !== 9) {
            throw new RangeError(`a calibration is 3 offsets, 3 sensitivities and 9 alignment values, not ${offset.length}, ${sensitivity.length} and ${alignment.length}`);
        }
        return this.call((p, m, w) => this.core.writeCalibration(p, sensorId, range, offset, sensitivity, alignment, m, w), t);
    }
    /** Reads the device's clock, from READY, as the Java driver's readRealTimeClock: a
     * REAL_TIME_CLOCK event when the reply comes. */
    readRealTimeClock(...t) {
        return this.call((p, m, w) => this.core.readRealTimeClock(p, m, w), t);
    }
    /** Sets the device's clock to the wall clock, from READY, as the handshake does (the Java
     * driver's writeRealTimeClock). */
    setRealTimeClock(...t) {
        return this.call((p, m, w) => this.core.setRealTimeClock(p, m, w), t);
    }
    /** Sets the device's clock to `atMs`, milliseconds since the Unix epoch, from READY (C ABI 27), as
     * the Java driver's writeRealWorldClock(long) writes a time it is given: SET_RWC with that time in
     * the device's ticks. It goes as `setRealTimeClock` goes: no event; unanswered, the protocol
     * fails. Throws for a time that is not a whole number from 0, and sends nothing. */
    setRealTimeClockAt(atMs, ...t) {
        if (!Number.isSafeInteger(atMs) || atMs < 0) {
            throw new RangeError(`setRealTimeClockAt(${atMs}): a time is whole milliseconds since the Unix epoch, from 0`);
        }
        return this.call((p, m, w) => this.core.setRealTimeClockAt(p, atMs, m, w), t);
    }
    /** Whether the protocol sets the device's clock on its own (C ABI 27), as the Java driver does: at
     * the handshake (unless the device is logging) and before a logging start from READY. True unless
     * turned off. */
    get autoClock() {
        return this.core.autoClock(this.handle()) === 1;
    }
    /** Turns the protocol's own clock setting off (false) or back on (C ABI 27). Off, the device's
     * clock is set only by `setRealTimeClock` and `setRealTimeClockAt`. It sends nothing, can change
     * at any time, and takes effect at the next handshake or logging start: before `connect`, for the
     * handshake to leave the clock alone. */
    setAutoClock(on) {
        check(this.core.setAutoClock(this.handle(), on), "protocol");
    }
    /** Whether a stream gets the RealTime channel (C ABI 32), each sample's time on the device's clock
     * in milliseconds since the Unix epoch, last of the channels. False unless turned on. */
    get sensorClockTime() {
        return this.core.sensorClockTime(this.handle()) === 1;
    }
    /** Gives a stream the RealTime channel (true) or not (C ABI 32), as log-and-stream-common's
     * docs/SHIMMER3_TIMEKEEPING.md §7.1 places a stream on an absolute timeline. It sends nothing and
     * takes effect when the channels are next listed (the handshake, a configuration write, an
     * inquiry): before `connect`, for the handshake's channels to have it. The last clock read before
     * the stream (`readRealTimeClock`) anchors it: exact on a Shimmer3R, estimated on a Shimmer3; with
     * none since the clock was last set, the first packet's arrival on the host's clock. Samples are
     * spaced by the device's counter, and wraps a long gap hid are added back from the host's clock
     * (Timestamp is left as the Java driver computes it). `timeline` says how it was placed. */
    setSensorClockTime(on) {
        check(this.core.setSensorClockTime(this.handle(), on), "protocol");
    }
    /** How the stream's RealTime values were placed (C ABI 32): where they come from, the first
     * sample's time, its uncertainty, the wraps added back and the exact anchor's wrap margin. Null
     * until a stream's first sample has been placed. */
    get timeline() {
        return timelineFrom(this.core.timelineValues(this.handle()));
    }
    /** Starts logging to the device's SD card, from READY or while streaming, as the Java driver's
     * startSDLogging: from READY, the device's clock set first, unless the device is known to be
     * logging, then START_LOGGING_ONLY; while streaming, START_LOGGING_ONLY alone, its ACK taken from
     * between two packets. The device then logs on its own, and the state stays as it was. It ends
     * with one LOGGING_RESULT; an acknowledged start does not say the device logs (it does only if it
     * can: an SD card in and usable, not docked), so read its status (`readStatus`). A start the
     * device does not acknowledge ends not complete, and the link is kept. */
    startLogging(...t) {
        return this.call((p, m, w) => this.core.startLogging(p, m, w), t);
    }
    /** Stops logging to the device's SD card, from READY or while streaming, as the Java driver's
     * stopSDLogging (STOP_LOGGING_ONLY); it ends as `startLogging` ends. */
    stopLogging(...t) {
        return this.call((p, m, w) => this.core.stopLogging(p, m, w), t);
    }
    /** Starts streaming and logging to the SD card together, from READY, as the Java driver's
     * ShimmerBluetooth.startDataLogAndStreaming (START_SDBT): it goes as `startStreaming` goes
     * (STARTING, then STREAMING), and its ACK is taken for logging too. The device logs only if it
     * can, so read its status (`readStatus`) to know. */
    startStreamingAndLogging(...t) {
        return this.call((p, m, w) => this.core.startStreamingAndLogging(p, m, w), t);
    }
    /** Stops streaming and logging together, as the Java driver's ShimmerBluetooth.stopStreamingAndLogging
     * (STOP_SDBT): while streaming it goes as `stopStreaming` goes; from READY it stops logging
     * alone, and ends as `stopLogging` ends, with one LOGGING_RESULT. */
    stopStreamingAndLogging(...t) {
        return this.call((p, m, w) => this.core.stopStreamingAndLogging(p, m, w), t);
    }
    /** Runs the firmware's factory self-test, from READY: SET_FACTORY_TEST with the suite, 0
     * everything, 1 the LEDs, 2 the chips, 3 the LEDs in the device's operating states. The everything
     * and chips suites test the SD card by creating, writing, reading and deleting a file on it. The
     * device prints its report on the link as plain text, which the protocol collects; the state is
     * FACTORY_TESTING meanwhile, and a call that needs READY fails the protocol. It ends with one
     * FACTORY_TEST_RESULT, then READY. A suite the firmware does not run (above 3, or the LED states
     * on a Shimmer3R before LogAndStream v1.00.031) fails the protocol. The device's status is read
     * first: a device that is sensing (streaming, or logging to its SD card), which would refuse the
     * test, is not sent it, and the test ends refused, a DISCARDED event saying why; a status read
     * unanswered does not stop the test. */
    startFactoryTest(suite, ...t) {
        return this.call((p, m, w) => this.core.startFactoryTest(p, suite, m, w), t);
    }
    /** Reads the Bluetooth module's version, from READY, as the Java driver's readBtFwVersion
     * (GET_BT_VERSION_STR). It ends with one COMMAND_RESULT, whose message, if complete, is the
     * module's own text, whole (an RN4678's ends in CR LF), or empty if the firmware has none.
     * Unanswered, the protocol fails. */
    readBluetoothModuleVersion(...t) {
        return this.call((p, m, w) => this.core.readBluetoothModuleVersion(p, m, w), t);
    }
    /** Flips the red LED, from READY or while streaming, as the Java driver's toggleLed (TOGGLE_LED).
     * It ends with one COMMAND_RESULT. The device's STATUS says whether the LED is on: to set it, read
     * the status and toggle if it differs. Unanswered, the protocol fails from READY; while
     * streaming, the result is not complete after 2 s and the stream carries on. */
    toggleLed(...t) {
        return this.call((p, m, w) => this.core.toggleLed(p, m, w), t);
    }
    /** Has the device rewrite the configuration file on its SD card, from READY (UPD_SDLOG_CFG): it
     * does if its configuration has changed since the file was written, it has an SD card in and it
     * is not docked. It ends with one COMMAND_RESULT, not complete if the device refuses it (it does
     * while logging to its SD card). Unanswered, the protocol fails. */
    updateSdLogConfig(...t) {
        return this.call((p, m, w) => this.core.updateSdLogConfig(p, m, w), t);
    }
    // The last small commands (C ABI 21), each from READY; a call in another state fails the
    // protocol.
    /** Sets the link's checksum mode, as the Java driver's writeBtCommsCrcMode (SET_CRC): 0 off, or 1
     * or 2 bytes of CRC on every frame from the device, framed for from the command on. It ends with
     * one COMMAND_RESULT; a mode the firmware does not take ends with one at once, not complete,
     * saying why, and nothing is sent. */
    setCrcMode(mode, ...t) {
        return this.call((p, m, w) => this.core.setCrcMode(p, mode, m, w), t);
    }
    /** The link's checksum mode in force: 0 off, or the bytes each frame carries, 1 or 2. */
    get crcMode() {
        return this.core.crcMode(this.handle());
    }
    /** The checksum mode the handshake turns on (C ABI 28): 1 unless chosen otherwise. */
    get handshakeCrcMode() {
        return this.core.handshakeCrcMode(this.handle());
    }
    /** Chooses the checksum mode the handshake turns on (C ABI 28), for a host that wants the link in
     * its own mode from the start, without a second SET_CRC (`setCrcMode`) after the handshake: 1 byte
     * by default, as the Java driver; 2; or 0 for none, for which the handshake sends SET_CRC 0, as a
     * device whose last link dropped unseen keeps that link's mode.
     *
     * With none, nothing from the device is checked: a damaged data packet is decoded as a good
     * sample, a 0xFF met while finding the next frame can be taken for an ACK (an SD download's too),
     * and a STOP's ACK cannot be told from the stream.
     *
     * The handshake sends SET_CRC only where the firmware has it, 1 or 2 only where it keeps
     * checksums, and 1 byte where it refuses 2; `crcMode` gives the mode in force. Set it before
     * `connect`: a protocol serves one link, and the setting is read when the firmware version
     * arrives in the handshake. It sends nothing. It throws a `RangeError` for anything but 0, 1 or
     * 2, the setting left as it was. */
    setHandshakeCrcMode(mode) {
        if (mode !== 0 && mode !== 1 && mode !== 2) {
            throw new RangeError(`the handshake's checksum mode is 0, 1 or 2, not ${mode}`);
        }
        check(this.core.setHandshakeCrcMode(this.handle(), mode), "protocol");
    }
    /** How many frames from the device failed their checksum on this link: data packets and
     * in-stream replies, each dropped, and replies to commands, reported but not enforced; a damaged
     * frame once. With checksums off nothing is checked, and it does not move. */
    get crcFailures() {
        return this.core.crcFailures(this.handle());
    }
    /** Has the device apply its calibration dump again (UPD_CALIB_DUMP), then reads the
     * configuration back as a configuration write does: one CONFIGURATION_RESULT saying how many
     * configuration bytes changed. Not complete if the device refuses it (while logging); refused
     * unsent on a Shimmer3 before LogAndStream v0.6.7. */
    updateCalibrationDump(...t) {
        return this.call((p, m, w) => this.core.updateCalibrationDump(p, m, w), t);
    }
    /** Reads the device's whole configuration memory again and replaces the held configuration with
     * it (C ABI 34): one COMMAND_RESULT (0x8E) saying how many bytes differ from what was held.
     * Nothing is written. READY only; refused unsent on a Shimmer3 before LogAndStream v0.5.4. */
    readConfiguration(...t) {
        return this.call((p, m, w) => this.core.readConfiguration(p, m, w), t);
    }
    /** Sets what the device runs by setting commands, not a configuration write (C ABI 35): the sampling rate in Hz, the three
     * bytes of the enabled-sensors bitmap (the configuration's bytes 3 to 5), the GSR range 0 to 7
     * and the internal expansion power, each left as it is if omitted (a rate not above zero too).
     * Each goes by its own setting command, only if it differs from what the device runs, and then
     * the channels are asked for again: one CONFIGURATION_RESULT. The firmware copies each
     * value into its configuration image, as a configuration write does, and `configuration` is not
     * changed (`readConfiguration` takes it afresh). A device
     * that logs to its SD card refuses them. READY only. */
    writeRunningSettings(settings, ...t) {
        const { rateHz = 0, sensors = new Uint8Array(0), gsrRange = -1, internalExpPower } = settings;
        const power = internalExpPower === undefined ? -1 : internalExpPower ? 1 : 0;
        return this.call((p, m, w) => this.core.writeRunningSettings(p, rateHz, sensors, gsrRange, power, m, w), t);
    }
    /** Asks the device for its channels again, from READY (C ABI 27): INQUIRY alone, as a
     * configuration write's read-back ends, taken in as the handshake takes it (`inquiryResponse`).
     * CONFIGURING meanwhile; then READY, INITIALISED (the channels may have changed) and one
     * COMMAND_RESULT (0x01). Unanswered, the protocol fails, the result first, not complete. */
    inquire(...t) {
        return this.call((p, m, w) => this.core.inquire(p, m, w), t);
    }
    /** Reads the calibration dump again, from READY (C ABI 27): GET_CALIB_DUMP's pages alone, taken in
     * as the handshake takes them (`calibrationDump`, null until the read is whole). CONFIGURING
     * meanwhile; then READY and one COMMAND_RESULT (0x9A), complete if a whole dump is now held: not
     * for one whose length reads 0xFFFF (an erased calibration memory). Refused unsent, its result at
     * once and not complete, on a Shimmer3 before LogAndStream v0.6.7. Unanswered, the protocol fails,
     * the result first, not complete. */
    readCalibrationDump(...t) {
        return this.call((p, m, w) => this.core.readCalibrationDump(p, m, w), t);
    }
    /** Writes a calibration dump the host built (C ABI 26), from READY, as the Java driver's
     * writeCalibrationDump: the whole dump, in `calibrationDump`'s form (its two length bytes first),
     * in chunks of 128 from address 0 (SET_CALIB_DUMP). The firmware applies it once it has as many
     * bytes as its first two say, to its configuration too, so the configuration and the dump are
     * read back, as `writeCalibration` does: one CONFIGURATION_RESULT, saying how many bytes the
     * device holds other than written. Not complete if the device refuses it (while logging);
     * refused unsent on a Shimmer3 before LogAndStream v0.6.7. No bytes write nothing. Refused unsent
     * too (a result at once, not complete) unless it is 10 to 1024 bytes and its first two say how
     * many follow them, as the firmware takes a dump whole. */
    writeCalibrationDump(data, ...t) {
        return this.call((p, m, w) => this.core.writeCalibrationDump(p, data, m, w), t);
    }
    /** Reads `length` bytes of the configuration memory from `offset` (0 its first byte), in chunks
     * of 128 (GET_INFOMEM), leaving `configuration` as it is: one COMMAND_RESULT, and the bytes are
     * then `memoryRead`. A range outside the configuration fails the protocol and is not sent. */
    readConfigurationMemory(offset, length, ...t) {
        return this.call((p, m, w) => this.core.readConfigurationMemory(p, offset, length, m, w), t);
    }
    /** Puts `data` into the device's configuration at `offset` and writes it as
     * `writeConfiguration` writes, ending as it ends. */
    writeConfigurationMemory(offset, data, ...t) {
        return this.call((p, m, w) => this.core.writeConfigurationMemory(p, offset, data, m, w), t);
    }
    /** Reads `length` bytes of the expansion board's EEPROM from host `offset` (0 to 2031), in
     * chunks of 128 (GET_DAUGHTER_CARD_MEM): one COMMAND_RESULT, and the bytes are then `memoryRead`.
     * A Shimmer3 before LogAndStream v1.00.003 is not sent it. */
    readExpansionBoardMemory(offset, length, ...t) {
        return this.call((p, m, w) => this.core.readExpansionBoardMemory(p, offset, length, m, w), t);
    }
    /** Writes `data` to the expansion board's EEPROM at host `offset`, in chunks of 128
     * (SET_DAUGHTER_CARD_MEM), each acknowledged before the next: one COMMAND_RESULT, not complete if
     * a chunk was refused. Nothing is read back. */
    writeExpansionBoardMemory(offset, data, ...t) {
        return this.call((p, m, w) => this.core.writeExpansionBoardMemory(p, offset, data, m, w), t);
    }
    /** Programs the board's identity, its SR number (C ABI 24), from READY, as Consensys's factory
     * build does: the whole 16-byte identity page, `[boardId, revision, specialRevision, 0xFF x 13]`
     * (the Java driver's ExpansionBoardDetails.generateExpBrdIdArray), by SET_DAUGHTER_CARD_ID (0x64),
     * then read back and taken into the device. One COMMAND_RESULT (0x64), complete only if the
     * board read back is the one written; an ID of 0 or 255 ends with one at once, not complete, and
     * nothing is sent. The device keeps what it decided from its old board at boot until it
     * restarts. Throws for a value that is not a byte; `LogAndStream.srBoards` lists the boards to
     * offer. */
    writeExpansionBoard(boardId, revision, specialRevision, ...t) {
        return this.call((p, m, w) => this.core.writeExpansionBoard(p, ...boardValues(boardId, revision, specialRevision), m, w), t);
    }
    /** What the last complete read by address read; null before one. */
    get memoryRead() {
        const p = this.handle();
        const bytes = this.core.memoryRead(p);
        if (!bytes)
            return null;
        const v = this.core.memoryReadValues(p);
        return { command: v[0], offset: v[1], bytes };
    }
    /** Writes configuration bytes the host built, on any LogAndStream release. Where the release has
     * configuration memory it is `writeConfiguration`. On a Shimmer3 before LogAndStream v0.5.4 the
     * bytes are the settings `editOlderConfiguration` edits, and each setting that changed goes out
     * by its own command, as the Java driver's configureFromClone sends them, then an INQUIRY reads
     * them back. A refusal (NACK) ends the commands there; bytes that change what no command carries
     * are refused unsent. */
    configure(data, ...t) {
        return this.call((p, m, w) => this.core.configure(p, data, m, w), t);
    }
    /** A Shimmer3 before LogAndStream v0.5.4's settings, as its handshake read them by their own
     * commands, to edit and write with `configure`: only the settings and sensors a command carries
     * are offered. Null before the handshake has read them, and on a release with configuration
     * memory (`editConfiguration` is its). */
    editOlderConfiguration() {
        const c = this.core.configNewFromOlderDevice(this.handle());
        return c ? new Configuration(this.core, c) : null;
    }
    // The event channel and audio recording (C ABI 22), each from READY; a call in another state
    // fails the protocol. No version says whether a firmware has either, so a host asks: both probes
    // once READY, then the configuration taken afresh (`editConfiguration`), since what they find
    // decides which of its settings the device has.
    /** Asks whether the firmware has the event channel, changing nothing (SET_FEATURE with the event
     * stream off, as a link starts): one EVENT_STREAM_RESULT, complete if the device acknowledged it,
     * and `eventChannel` then answers. A NACK says the firmware has none; firmware older than
     * SET_FEATURE (a Shimmer3 before LogAndStream v1.00.017, a Shimmer3R before v1.00.052) is not
     * sent it, and has none. */
    probeEventChannel(...t) {
        return this.call((p, m, w) => this.core.probeEventChannel(p, m, w), t);
    }
    /** Opts this link in to the event channel's records, or out: one EVENT_STREAM_RESULT. Once in,
     * each record comes as an EVENT_RECORD, the inputs' state at the opt-in first, then every button
     * and TTL edge and every loss, whether the device is idle, streaming, logging or sending a file
     * from its card; not during the data-rate test or the factory test, so opt out before either. It
     * lasts for this link only. */
    setEventStream(enabled, ...t) {
        return this.call((p, m, w) => this.core.setEventStream(p, enabled, m, w), t);
    }
    /** Reads the event channel's status (GET_EVENT_CHANNEL_STATUS): an EVENT_CHANNEL_STATUS when the
     * reply comes. It is sent only once the device has said it has the event channel
     * (`probeEventChannel`); otherwise a DISCARDED says so, at once. */
    readEventChannelStatus(...t) {
        return this.call((p, m, w) => this.core.readEventChannelStatus(p, m, w), t);
    }
    /** Asks whether the firmware records audio: one AUDIO_SUPPORT, and `audio` then answers.
     * LogAndStream v1.01.026 is the first release with it and is not asked: its version says yes, as
     * every earlier release's and every Shimmer3's says no. Only v1.01.025, which the builds before
     * that release report, is sent GET_AUDIO_STATUS: a reply within a second says yes, silence no,
     * and does not fail the protocol. */
    probeAudio(...t) {
        return this.call((p, m, w) => this.core.probeAudio(p, m, w), t);
    }
    /** Reads the audio recorder's status (GET_AUDIO_STATUS): an AUDIO_STATUS when the reply comes. It
     * is sent only once the device has said it records audio (`probeAudio`); otherwise a DISCARDED
     * says so, at once. The STATUS event carries the recorder too, in `audioRecording` and
     * `audioFault`, which a device pushes whenever either changes. */
    readAudioStatus(...t) {
        return this.call((p, m, w) => this.core.readAudioStatus(p, m, w), t);
    }
    /** Whether the firmware has the event channel and configuration byte 232, as the device answered
     * `probeEventChannel`; null until it has been asked. */
    get eventChannel() {
        const has = this.core.eventChannel(this.handle());
        return has < 0 ? null : has === 1;
    }
    /** Whether the firmware records audio and has configuration byte 233, as `probeAudio` found;
     * null until the device has been asked. */
    get audio() {
        const has = this.core.audio(this.handle());
        return has < 0 ? null : has === 1;
    }
    /** @internal Use `Configuration.applyFirmwareRules()`. The connected device's firmware's checks
     * made on the core's configuration `config`: how many bytes they changed. */
    applyFirmwareRules(config) {
        return this.core.configApplyFirmwareRules(this.handle(), config);
    }
    // The SD card over Bluetooth: a Shimmer3R on LogAndStream v1.01.011 or later. Each call is from
    // READY and ends with one SD_RESULT; a device or path that cannot take it is refused at once,
    // nothing sent. Paths are 1 to 96 characters of printable ASCII, "/" for the card's root. The
    // device refuses them all while it senses, logs or streams, and while docked or on USB.
    /** The card's free and total space (SD_FREE_SPACE): the result's figures are the free and total
     * KiB. The device mounts and reads the card's filesystem, which can take seconds. Unanswered
     * within 20 s, the protocol fails. */
    sdFreeSpace(...t) {
        return this.call((p, m, w) => this.core.sdFreeSpace(p, m, w), t);
    }
    /** Up to 16 entries of a directory from the `start`th (SD_LIST_DIR): the result's entries, and
     * its figures the start and 1 if more follow (ask again from the start plus the entries given).
     * Unanswered within 5 s, the protocol fails. */
    sdListDirectory(path, start = 0, ...t) {
        return this.call((p, m, w) => this.core.sdListDirectory(p, path, start, m, w), t);
    }
    /** A file's or directory's size and date (SD_FILE_STAT): complete, the result's one entry, named
     * by its path. */
    sdFileInfo(path, ...t) {
        return this.call((p, m, w) => this.core.sdFileInfo(p, path, m, w), t);
    }
    /** Deletes a file or an empty directory inside data/, or events/ and audio/ on firmware
     * that writes them (SD_DELETE); the device refuses anything
     * else. */
    sdDelete(path, ...t) {
        return this.call((p, m, w) => this.core.sdDelete(p, path, m, w), t);
    }
    /** Downloads a file from `offset` (0, or the bytes already held, to resume) to its end, in
     * windows of 128 KiB (SD_FILE_READ): TRANSFERRING, each verified run of bytes an SD_DATA in
     * order, a bad block or a stalled window asked for again (three times in a row at most), then the
     * SD_RESULT, complete at the end of the file, its figures the end (where to resume), the
     * windows, the re-reads and the start; then READY. */
    sdDownload(path, offset = 0, ...t) {
        return this.call((p, m, w) => this.core.sdDownload(p, path, offset, m, w), t);
    }
    /** Stops a download under way (SD_TRANSFER_ABORT): the window's status and the abort's ACK,
     * in either order, or 2 s, end it. */
    sdAbort(...t) {
        return this.call((p, m, w) => this.core.sdAbort(p, m, w), t);
    }
    // The device's names: the brand record in the expansion board's EEPROM. Only a Shimmer3R on
    // LogAndStream v1.01.009 or later, or a Shimmer3 on v1.01.004 or later, has it; on another each
    // call says so at once and sends nothing. From READY.
    /** Reads the name record (GET_DAUGHTER_CARD_MEM): a NAMES_RESULT, and the record is `names`. */
    readNames(...t) {
        return this.call((p, m, w) => this.core.readNames(p, m, w), t);
    }
    /** Writes the names (SET_DAUGHTER_CARD_MEM), then reads them back: a NAMES_RESULT, complete if
     * read back as written. A name the device would not take (`nameProblem`) is refused unsent; the
     * device refuses the write while logging. It takes them at its next Bluetooth start. */
    writeNames(names, ...t) {
        return this.call((p, m, w) => this.core.writeNames(p, names.btClassic, names.ble, names.usbProduct, names.usbManufacturer, m, w), t);
    }
    /** Writes this hardware's stock names, as `writeNames` does. */
    restoreStockNames(...t) {
        return this.call((p, m, w) => this.core.restoreStockNames(p, m, w), t);
    }
    /** Arms (or disarms) the device's reboot when the link drops (SET_FEATURE), so that it takes
     * new names: one-shot, skipped while it is sensing. A COMMAND_RESULT. */
    setRebootOnDisconnect(arm, ...t) {
        return this.call((p, m, w) => this.core.setRebootOnDisconnect(p, arm, m, w), t);
    }
    /** The name record last read, or read back after a write; null before. */
    get names() {
        const p = this.handle();
        const valid = this.core.namesValid(p);
        if (valid < 0)
            return null;
        const field = (f) => this.core.names(p, f) ?? "";
        return { btClassic: field(0), ble: field(1), usbProduct: field(2), usbManufacturer: field(3), valid: valid === 1 };
    }
    /** Why this device's Bluetooth module may not be updated; null if it may (a Shimmer3R on
     * LogAndStream v1.01.022 or later). Not known before the handshake. */
    if820Unsupported() {
        return this.core.if820Unsupported(this.handle());
    }
    /** An IF820's version from its banner (`readBluetoothModuleVersion`'s text), e.g. "1.4.18.18";
     * null for another module. */
    if820ModuleVersion(banner) {
        return this.core.if820ModuleVersion(this.handle(), banner);
    }
    /** The most characters of `field` this device carries (8 for a Shimmer3's BLE prefix). */
    nameLimit(field) {
        return this.core.nameLimit(this.handle(), field);
    }
    /** Why `text` cannot be `field` on this device: empty, too long, not printable ASCII, a comma;
     * null if it can. */
    nameProblem(field, text) {
        return this.core.nameProblem(this.handle(), field, text);
    }
    /** The name `text` makes on this device, e.g. "Acme-2F31-BT" (XXXX before the MAC is known). */
    namePreview(field, text) {
        return this.core.namePreview(this.handle(), field, text) ?? "";
    }
    /** This hardware's stock name. */
    stockName(field) {
        return this.core.stockName(this.handle(), field) ?? "";
    }
    /** Where a file downloaded from `cardPath` goes for Consensys to import it ("Import Data From
     * Backup Directory"): `<importStamp>/<the device's MAC, 12 lower-case hex digits>/<cardPath>`,
     * `importStamp` this host's local time as yyyy-MM-dd_HH.mm.ss. Without a MAC, the session
     * folder's device name, else Unknown_Shimmer. Empty for a card path that would leave the folder a
     * host chose (`..`, an empty name, a `\` or a `:` in one, and the like): write no file for it. */
    sdBackupPath(cardPath, importStamp) {
        return this.core.sdBackupPath(this.handle(), cardPath, importStamp) ?? "";
    }
    /** Where on the card the firmware writes a kind of file beside the data at `dataPath` (C ABI
     * 22): `kind` is an index into `LogAndStream.sdCompanionKinds`, and `extension` an index into
     * that kind's extensions, for a data file's companion file ("data/T_1/S-000/001" has
     * "audio/T_1/S-000/001.WAV"); with no extension, a folder's folder, or the file of a kind whose
     * files have the data file's own name ("events/T_1/S-000/001"). Null when `dataPath` is not under
     * data/, and for a kind or an extension there is not. Pairing by path is a first guess: a copied
     * file is paired by its header (`LogAndStream.parseEventFile`). */
    sdCompanionPath(dataPath, kind, extension = null) {
        return this.core.sdCompanionPath(this.handle(), dataPath, kind, extension ?? SD_COMPANION_NO_EXTENSION);
    }
    /** The data path a companion path belongs with ("audio/T_1/S-000/001.AFP" belongs with
     * "data/T_1/S-000/001"); null when `path` is under no kind's root (C ABI 22). */
    sdDataPathForCompanion(path) {
        return this.core.sdDataPathForCompanion(this.handle(), path);
    }
    /**
     * Reads the battery now, as the Java driver's readBattery: a BATTERY event when the reply comes.
     * While streaming, it comes among the packets; in another state than READY or STREAMING, it is
     * read once the device is READY or streaming again. A read already on its way is not asked for
     * twice.
     */
    readBattery(...t) {
        return this.call((p, m, w) => this.core.readBattery(p, m, w), t);
    }
    /** Reads the device's status now, as the Java driver's readStatusLogAndStream: a STATUS event
     * when the reply comes. As `readBattery`. */
    readStatus(...t) {
        return this.call((p, m, w) => this.core.readStatus(p, m, w), t);
    }
    /** The host lost the link. The protocol then stays DISCONNECTED. */
    linkLost(reason, ...t) {
        return this.call((p, m, w) => this.core.linkLost(p, reason, m, w), t);
    }
    // --- Queries -------------------------------------------------------------------------------
    get state() {
        const code = this.core.state(this.handle());
        check(code, "protocol");
        return code;
    }
    /** When to call `tick()` next, on the monotonic clock; null if nothing is pending. */
    get nextDeadline() {
        const deadline = this.core.nextDeadline(this.handle());
        return deadline < 0 ? null : deadline;
    }
    /** The sampling rate in Hz, from the handshake; NaN before. */
    get samplingRate() {
        return this.core.samplingRate(this.handle());
    }
    /** The columns of every sample, in the order of a SAMPLE's `values`: known from the INITIALISED
     * event on, until the next INITIALISED. Empty before. */
    get channels() {
        return this._channels;
    }
    /** The configuration bytes the device holds, as the handshake or the last write read them back;
     * empty before. See `writeConfiguration`. */
    get configuration() {
        return this.core.configuration(this.handle()) ?? new Uint8Array(0);
    }
    /** The device's calibration dump as the handshake, or the read-back after a configuration or dump
     * write, read it (C ABI 26): its two length bytes, then as many bytes as they say, as the device
     * sent them; a copy. What `writeCalibrationDump` takes. Null while no complete dump is held: on a
     * Shimmer3 before LogAndStream v0.6.7, which has none; before the handshake reads it; from a
     * write's start until its read-back has read it again; and when its length reads 0xFFFF (an
     * erased calibration memory) or more than is read, which leaves the dump unapplied. */
    get calibrationDump() {
        return this.core.calibrationDump(this.handle());
    }
    /** The last inquiry reply, the handshake's or the one after a configuration write (C ABI 26): its
     * payload after the response's opcode (0x02), without the link's checksum; a copy. That is the
     * divider (2 bytes, least significant first), the sensors' configuration bytes (4 on a Shimmer3,
     * 7 on a Shimmer3R), the channel count, the buffer size, then the channel IDs in packet order.
     * Null before an inquiry is answered. */
    get inquiryResponse() {
        return this.core.inquiryResponse(this.handle());
    }
    /** The last inquiry reply's channel IDs, in the order of the data packet, as the core read them
     * (C ABI 26): empty for a device with no sensor on, null before an inquiry is answered. */
    get inquiryChannelIds() {
        const ids = this.core.inquiryChannelIds(this.handle());
        return ids ? Array.from(ids) : null;
    }
    /** The last status the device sent, the reply to a GET_STATUS or one it pushed unasked (C ABI 26):
     * its status bytes as received, without the frame's ACK, 0x8A and 0x71 or the link's checksum (1
     * byte on a Shimmer3, 2 on a Shimmer3R from LogAndStream v1.00.024); a copy. Null before a
     * status. It is the latest status received by the last call that gave the core input, not
     * necessarily the STATUS event being handled: two statuses in one receive (a read's reply and a
     * push in one notification) are two STATUS events, and while the first is handled this, and
     * `statusPushed`, are already the second's. */
    get statusBytes() {
        return this.core.statusBytes(this.handle());
    }
    /** Whether the last status (`statusBytes`) was pushed by the firmware unasked (true), or answered a
     * GET_STATUS the core sent (false): the handshake's, `readStatus`'s, the factory test's or the 5 s
     * keep-alive's. Null before a status. The core tells them by when they come: a status that
     * arrives while a GET_STATUS is awaited is taken as its reply, and one that arrives when none is
     * awaited as pushed, even the late reply to a read the core gave up waiting for. */
    get statusPushed() {
        const pushed = this.core.statusPushed(this.handle());
        return pushed < 0 ? null : pushed === 1;
    }
    /** The configuration bytes the firmware rewrites itself on a write (the Bluetooth MAC address
     * and the SD configuration-file flag's bit), for this device's layout: a read-back that differs
     * from what was written only there is no fault. Empty before the handshake. */
    get configRewrittenRanges() {
        const p = this.handle();
        const ranges = [];
        for (let i = 0; i < this.core.configRewrittenRangeCount(p); i++) {
            ranges.push({
                start: this.core.configRewrittenRangeStart(p, i),
                length: this.core.configRewrittenRangeLength(p, i),
                mask: this.core.configRewrittenRangeMask(p, i),
            });
        }
        return ranges;
    }
    /** The device's Bluetooth MAC address from its configuration, as the Java driver gives it: 12
     * upper-case hex digits, e.g. "E747AA7D2F31". Null before the handshake has read the
     * configuration, and for a unit not provisioned (all 0xFF). */
    get macAddress() {
        return this.core.macAddress(this.handle());
    }
    /** The device's calibrations, as the handshake read them over each sensor's defaults: one for
     * every inertial sensor and range it has, by the calibration dump's sensor ID then range;
     * empty before the handshake. Listed afresh each time: a calibration write is read back. */
    get calibrations() {
        const p = this.handle();
        const out = [];
        const n = this.core.calibrationCount(p);
        for (let i = 0; i < n; i++) {
            const v = this.core.calibrationValues(p, i);
            out.push({
                sensorId: this.core.calibrationSensorId(p, i),
                range: this.core.calibrationRange(p, i),
                sensor: this.core.calibrationSensorKey(p, i) ?? "",
                rangeLabel: this.core.calibrationRangeLabel(p, i) ?? "",
                inForce: calibrationValuesFrom(v, 0),
                defaults: calibrationValuesFrom(v, 15),
                own: v[30] === 1,
                source: v[31],
                calibratedAtMs: v[32],
            });
        }
        return out;
    }
    /** What to tell a person about the device's calibrations (C ABI 30), as the Java driver warns of
     * them: each warning's `key`, stable for a host to tell them apart, and its `message`. Today there
     * is one, "stale_ln_accel_default": a Shimmer3 whose own low-noise accel calibration is the
     * pre-2025 default record (offset 2253 and sensitivity 92 on every axis, with the Kionix
     * alignment), which reads about 17 % high. The record stays in force, so decoded values are
     * unchanged: show the warning once a connection, and let the user recalibrate. Empty before the
     * handshake; found afresh each time. */
    get calibrationWarnings() {
        const p = this.handle();
        const out = [];
        for (let i = 0, n = this.core.calibrationWarningCount(p); i < n; i++) {
            out.push({ key: this.core.calibrationWarningKey(p, i) ?? "", message: this.core.calibrationWarning(p, i) ?? "" });
        }
        return out;
    }
    /** The device's hardware, firmware and expansion board; null before the handshake has read them. */
    get deviceIdentity() {
        const p = this.handle();
        const items = [];
        for (let item = 1; item <= DEVICE_ITEMS; item++)
            items.push(this.core.device(p, item));
        if (items.some((v) => v < 0))
            return null;
        const [hardwareVersion, firmwareIdentifier, firmwareMajor, firmwareMinor, firmwareInternal, ...board] = items;
        return {
            hardwareVersion: hardwareVersion,
            firmwareIdentifier: firmwareIdentifier,
            firmwareMajor: firmwareMajor,
            firmwareMinor: firmwareMinor,
            firmwareInternal: firmwareInternal,
            expansionBoardId: board[0],
            expansionBoardRevision: board[1],
            expansionBoardSpecial: board[2],
        };
    }
    /** The configuration the device holds (`configuration`), to edit as the Java driver changes it;
     * null before the handshake has read it. It does not depend on this protocol afterwards; write its
     * bytes with `writeConfiguration`, and close it when done. It offers the event channel's settings
     * (configuration byte 232) and audio recording's (byte 233) only where the device had said it has
     * them when this was called: probe first (`probeEventChannel`, `probeAudio`), then take it
     * afresh. */
    editConfiguration() {
        const c = this.core.configNewFromDevice(this.handle());
        return c ? new Configuration(this.core, c) : null;
    }
    /** Where a channel is in a SAMPLE's `values`; throws if there is none. */
    channelIndex(name, format = Format.CALIBRATED) {
        const i = this._channels.findIndex((c) => c.name === name && c.format === format);
        if (i < 0)
            throw new RangeError(`${name} (${nameOf(Format, format).toLowerCase()}) is not a channel`);
        return i;
    }
    /** Frees the core's protocol. Further calls throw; closing again does nothing. */
    close() {
        if (this.p) {
            this.core.protocolFree(this.p);
            this.p = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    handle() {
        if (!this.p)
            throw new Error("this LogAndStreamProtocol is closed");
        return this.p;
    }
    call(f, [mono, wall]) {
        const p = this.handle();
        const m = Math.floor(mono ?? monotonicMs());
        const w = Math.floor(wall ?? wallMs());
        check(f(p, m, w), "protocol");
        return this.drain(p);
    }
    /** Everything the last call produced: every write, then every event. */
    drain(p) {
        const writes = [];
        for (let w = this.core.nextWrite(p); w; w = this.core.nextWrite(p))
            writes.push(w);
        const events = [];
        for (let kind = this.core.nextEvent(p); kind !== 0; kind = this.core.nextEvent(p)) {
            events.push(this.event(p, kind));
        }
        return { writes, events };
    }
    values(p) {
        return this.core.eventValues(p);
    }
    message(p) {
        return this.core.eventText(p) ?? "";
    }
    event(p, kind) {
        switch (kind) {
            case EventType.STATE_CHANGED:
                return { type: kind, state: this.core.eventState(p) };
            case EventType.SAMPLE: {
                const values = this.values(p);
                return { type: kind, values, packet: this.core.eventPacket(p) ?? new Uint8Array(0) };
            }
            case EventType.DATA_RATE_PROGRESS: {
                const values = this.values(p);
                return { type: kind, values, dataRate: dataRateFrom(values) };
            }
            case EventType.DATA_RATE_RESULT: {
                const values = this.values(p);
                return { type: kind, values, dataRate: dataRateFrom(values), message: this.message(p) };
            }
            case EventType.CONFIGURATION_RESULT:
                return { type: kind, values: this.values(p), message: this.message(p) };
            case EventType.LOGGING_RESULT:
                return { type: kind, values: this.values(p), message: this.message(p) };
            case EventType.FACTORY_TEST_RESULT: {
                const values = this.values(p);
                const report = this.message(p);
                return { type: kind, values, factoryTest: factoryTestFrom(values, report), message: report };
            }
            case EventType.FACTORY_TEST_REPORT_TEXT:
                return { type: kind, message: this.message(p) };
            case EventType.COMMAND_RESULT:
                return { type: kind, values: this.values(p), message: this.message(p) };
            case EventType.SD_RESULT: {
                const values = this.values(p);
                const message = this.message(p);
                const entries = [];
                for (let i = 0, n = this.core.sdEntryCount(p); i < n; i++) {
                    entries.push(sdEntryFrom(this.core.sdEntryName(p, i) ?? "", this.core.sdEntryValues(p, i)));
                }
                return { type: kind, values, sd: sdResultFrom(values, entries, message), message };
            }
            case EventType.NAMES_RESULT: {
                const values = this.values(p);
                const message = this.message(p);
                const names = { command: values[1], complete: values[0] !== 0, valid: values[2] < 0 ? null : values[2] === 1, message };
                return { type: kind, values, names, message };
            }
            case EventType.SD_DATA: {
                const values = this.values(p);
                return { type: kind, values, offset: values[0], bytes: this.core.eventPacket(p) ?? new Uint8Array(0) };
            }
            case EventType.BATTERY: {
                const values = this.values(p);
                return { type: kind, values, battery: batteryFrom(values), message: this.message(p) };
            }
            case EventType.STATUS: {
                const values = this.values(p);
                return { type: kind, values, status: deviceStatusFrom(values), message: this.message(p) };
            }
            case EventType.REAL_TIME_CLOCK: {
                const values = this.values(p);
                return { type: kind, values, realTimeClockMs: values[0] };
            }
            case EventType.EVENT_STREAM_RESULT: {
                const values = this.values(p);
                const message = this.message(p);
                return { type: kind, values, eventStream: eventStreamResultFrom(values, message), message };
            }
            case EventType.EVENT_RECORD: {
                const values = this.values(p);
                const message = this.message(p);
                return { type: kind, values, record: eventRecordFrom(values, message), message };
            }
            case EventType.EVENT_CHANNEL_STATUS: {
                const values = this.values(p);
                const message = this.message(p);
                return { type: kind, values, eventChannelStatus: eventChannelStatusFrom(values, message), message };
            }
            case EventType.AUDIO_SUPPORT: {
                const values = this.values(p);
                const message = this.message(p);
                return { type: kind, values, audioSupport: audioSupportFrom(values, message), message };
            }
            case EventType.AUDIO_STATUS: {
                const values = this.values(p);
                const message = this.message(p);
                return { type: kind, values, audioStatus: audioStatusFrom(values, message), message };
            }
            case EventType.INITIALISED:
                this._channels = this.readChannels(p);
                return { type: kind, message: this.message(p) };
            case EventType.ERROR:
            case EventType.DISCARDED:
            case EventType.LINK_LOST:
                return { type: kind, message: this.message(p) };
            default:
                throw new Error(`unknown event kind ${kind} from the shimmer-logandstream library`);
        }
    }
    readChannels(p) {
        const channels = [];
        for (let i = 0, n = this.core.channelCount(p); i < n; i++) {
            channels.push({
                name: this.core.channelName(p, i) ?? "",
                format: this.core.channelFormat(p, i),
                units: this.core.channelUnits(p, i) ?? "",
            });
        }
        return channels;
    }
}
//# sourceMappingURL=protocol.js.map