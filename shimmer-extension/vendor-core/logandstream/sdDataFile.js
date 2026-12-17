/** SD data files, read by the shimmer-logandstream library through its C ABI. */
import { check } from "./core.js";
import { EventType, Format, nameOf } from "./types.js";
/**
 * An SD data file this library does not read: one from unsupported hardware or firmware, one
 * whose header is cut short, or one logged with SD sync, which is not supported (Consensys imports
 * those). The message is the core's. The reader takes nothing more after it.
 */
export class SdDataFileError extends Error {
    /** What the same call produced before the error, in order; usually nothing. */
    eventsBefore;
    constructor(message, eventsBefore) {
        super(message);
        this.name = "SdDataFileError";
        this.eventsBefore = eventsBefore;
    }
}
/**
 * Reads one SD data file a LogAndStream device logged to its SD card (`000`, `001`, ... in a
 * session's folder), as Consensys imports it. Made by `LogAndStream.sdDataFile()`.
 *
 * The host passes the file's bytes to `receive()` in order, in chunks of any size, then calls
 * `finish()` at the end. Each call returns the events it produced: INITIALISED once the header is
 * read, when `channels` is known; a SAMPLE per record, with the same channels as a streamed packet
 * and the SD clocks in place of the Bluetooth-only ones; and DISCARDED for a record the firmware
 * never stamped, or bytes at the end that are not a whole record. A file this library does not
 * read throws `SdDataFileError`.
 *
 * One object reads one file, since each file of a session carries its own header and clocks;
 * close it when done (or `using` it).
 */
export class SdDataFile {
    core;
    f;
    _channels = [];
    /** @internal Use `LogAndStream.sdDataFile()`. */
    constructor(core) {
        this.core = core;
        this.f = core.sdDataFileNew();
    }
    /** The file's next bytes, in order. */
    receive(data) {
        const f = this.handle();
        check(this.core.sdDataFileReceive(f, data), "SdDataFile");
        return this.drain(f);
    }
    /** The end of the file: reports what was left over. */
    finish() {
        const f = this.handle();
        check(this.core.sdDataFileFinish(f), "SdDataFile");
        return this.drain(f);
    }
    /** The sampling rate in Hz, from the header; NaN before. */
    get samplingRate() {
        return this.core.sdDataFileSamplingRate(this.handle());
    }
    /** Records read so far, including those dropped. */
    get records() {
        return this.core.sdDataFileRecords(this.handle());
    }
    /** Records dropped because the firmware never stamped them. */
    get droppedRecords() {
        return this.core.sdDataFileDroppedRecords(this.handle());
    }
    /** The header's byte 225 (C ABI 22): configuration byte 232, the event channel's settings, as
     * the firmware acted on it for this file, raw (0xFF from firmware before the field); null until
     * the header is read. */
    get buttonLogMode() {
        const mode = this.core.sdDataFileButtonLogMode(this.handle());
        return mode < 0 ? null : mode;
    }
    /** A Shimmer3R's header's byte 226 (C ABI 22): configuration byte 233, audio recording's
     * settings, as the firmware acted on it for this file, raw; null until the header is read, and
     * for a Shimmer3. */
    get audioMode() {
        const mode = this.core.sdDataFileAudioMode(this.handle());
        return mode < 0 ? null : mode;
    }
    /** What to tell a person about the calibrations in the file's header (C ABI 30), as
     * `LogAndStreamProtocol.calibrationWarnings` tells of a connected device's: a Shimmer3 file whose
     * low-noise accel calibration is the pre-2025 default record ("stale_ln_accel_default"). The
     * record stays in force, so the samples are unchanged. Empty until the header is read; found
     * afresh each time. */
    get calibrationWarnings() {
        const f = this.handle();
        const out = [];
        for (let i = 0, n = this.core.sdDataFileCalibrationWarningCount(f); i < n; i++) {
            out.push({
                key: this.core.sdDataFileCalibrationWarningKey(f, i) ?? "",
                message: this.core.sdDataFileCalibrationWarning(f, i) ?? "",
            });
        }
        return out;
    }
    /** The columns of every sample, in the order of a SAMPLE's `values`: known from the INITIALISED
     * event on. Empty before. */
    get channels() {
        return this._channels;
    }
    /** Where a channel is in a SAMPLE's `values`; throws if there is none. */
    channelIndex(name, format = Format.CALIBRATED) {
        const i = this._channels.findIndex((c) => c.name === name && c.format === format);
        if (i < 0)
            throw new RangeError(`${name} (${nameOf(Format, format).toLowerCase()}) is not a channel`);
        return i;
    }
    /** Frees the core's reader. Further calls throw; closing again does nothing. */
    close() {
        if (this.f) {
            this.core.sdDataFileFree(this.f);
            this.f = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    handle() {
        if (!this.f)
            throw new Error("this SdDataFile is closed");
        return this.f;
    }
    /** Every event the last call produced; an ERROR is thrown, after the events before it. */
    drain(f) {
        const core = this.core;
        const events = [];
        let error = null;
        for (let kind = core.sdDataFileNextEvent(f); kind !== 0; kind = core.sdDataFileNextEvent(f)) {
            if (kind === EventType.SAMPLE) {
                const values = core.sdDataFileEventValues(f);
                events.push({ type: kind, values, packet: core.sdDataFileEventPacket(f) ?? new Uint8Array(0) });
                continue;
            }
            const text = core.sdDataFileEventText(f) ?? "";
            if (kind === EventType.INITIALISED) {
                this._channels = this.readChannels(f);
                events.push({ type: kind, message: text });
            }
            else if (kind === EventType.DISCARDED) {
                events.push({ type: kind, message: text });
            }
            else if (kind === EventType.ERROR) {
                error = text;
            }
            else {
                throw new Error(`unknown event kind ${kind} from the shimmer-logandstream library`);
            }
        }
        if (error !== null)
            throw new SdDataFileError(error, events);
        return events;
    }
    readChannels(f) {
        const channels = [];
        for (let i = 0, n = this.core.sdDataFileChannelCount(f); i < n; i++) {
            channels.push({
                name: this.core.sdDataFileChannelName(f, i) ?? "",
                format: this.core.sdDataFileChannelFormat(f, i),
                units: this.core.sdDataFileChannelUnits(f, i) ?? "",
            });
        }
        return channels;
    }
}
//# sourceMappingURL=sdDataFile.js.map