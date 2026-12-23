/** SD sessions, a logging session's files read as one recording by the shimmer-logandstream
 * library through its C ABI. */
import { check, ERROR_REFUSED } from "./core.js";
import { EventType, Format, nameOf } from "./types.js";
/**
 * Reads the files of one logging session (`000`, `001`, ...: the firmware opens a new one every
 * hour of sampling) one after another as one recording, as Consensys imports a session. Made by
 * `LogAndStream.sdSession()`; `LogAndStream.chooseSessionFiles()` chooses the files, in the order
 * to read them, from the names in the session's folder.
 *
 * The host starts each file in turn (`startFile()`, with the name it was chosen by), passes its
 * bytes to `receive()` in order, in chunks of any size, ends it (`finishFile()`, or the next
 * start), and ends the session with `finish()`. Each call returns the events it produced, as an
 * `SdDataFile`'s: INITIALISED once, for the first file; a SAMPLE per record; DISCARDED for a
 * record the firmware never stamped. A file whose header is not the first's (its MAC address,
 * sampling rate, enabled sensors or trial ID), or one this library does not read, is refused: an
 * ERROR naming it and saying why, and the rest of it ignored. The ERROR is returned as an event,
 * not thrown, because a refused file does not end the session: the next file is read. `finish()`
 * gives an ERROR if no file held a sample. Which folder to read, and what to do about a file
 * refused, are the host's.
 *
 * Close it when done (or `using` it).
 */
export class SdSession {
    core;
    s;
    _channels = [];
    /** @internal Use `LogAndStream.sdSession()`. */
    constructor(core) {
        this.core = core;
        this.s = core.sdSessionNew();
    }
    /** @internal Use `LogAndStream.chooseSessionFiles()`. The session's files among `names`, in the
     * order to read them; throws with the library's reason for any other name, a number given twice,
     * or no data file. */
    static chooseFiles(core, names) {
        if (names.some((n) => n.includes("\n")))
            throw new RangeError("a file name holds no line feed");
        const s = core.sdSessionNew();
        try {
            const count = core.sdSessionChooseFiles(s, names.join("\n"));
            if (count === ERROR_REFUSED)
                throw new Error(core.sdSessionRefusal(s) ?? "refused");
            check(count, "SdSession");
            return Array.from({ length: count }, (_, i) => core.sdSessionFileName(s, i) ?? "");
        }
        finally {
            core.sdSessionFree(s);
        }
    }
    /** Starts the session's next file, by the name it was chosen by; a file still open is finished
     * first, and its last events returned. */
    startFile(name) {
        const s = this.handle();
        check(this.core.sdSessionStartFile(s, name), "SdSession");
        return this.drain(s);
    }
    /** The open file's next bytes, in order. */
    receive(data) {
        const s = this.handle();
        check(this.core.sdSessionReceive(s, data), "SdSession");
        return this.drain(s);
    }
    /** The end of the open file: reports what was left over. */
    finishFile() {
        const s = this.handle();
        check(this.core.sdSessionFinishFile(s), "SdSession");
        return this.drain(s);
    }
    /** The end of the session: finishes the open file, then an ERROR if no file held a sample. */
    finish() {
        const s = this.handle();
        check(this.core.sdSessionFinish(s), "SdSession");
        return this.drain(s);
    }
    /** The sampling rate in Hz, from the headers; NaN before. */
    get samplingRate() {
        return this.core.sdSessionSamplingRate(this.handle());
    }
    /** Records read in the session's files so far, including those dropped. */
    get records() {
        return this.core.sdSessionRecords(this.handle());
    }
    /** Records dropped because the firmware never stamped them, in all the session's files. */
    get droppedRecords() {
        return this.core.sdSessionDroppedRecords(this.handle());
    }
    /** The header's byte 225 of the session's last file whose header was accepted, as
     * `SdDataFile.buttonLogMode` (C ABI 22); null before one. */
    get buttonLogMode() {
        const mode = this.core.sdSessionButtonLogMode(this.handle());
        return mode < 0 ? null : mode;
    }
    /** A Shimmer3R's header's byte 226 of the session's last file whose header was accepted, as
     * `SdDataFile.audioMode` (C ABI 22); null before one, and for a Shimmer3. */
    get audioMode() {
        const mode = this.core.sdSessionAudioMode(this.handle());
        return mode < 0 ? null : mode;
    }
    /** The columns of every sample, the same in every file: known from the INITIALISED event on.
     * Empty before. */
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
        if (this.s) {
            this.core.sdSessionFree(this.s);
            this.s = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    handle() {
        if (!this.s)
            throw new Error("this SdSession is closed");
        return this.s;
    }
    /** Every event the last call produced, an ERROR among them. */
    drain(s) {
        const core = this.core;
        const events = [];
        for (let kind = core.sdSessionNextEvent(s); kind !== 0; kind = core.sdSessionNextEvent(s)) {
            if (kind === EventType.SAMPLE) {
                const values = core.sdSessionEventValues(s);
                events.push({ type: kind, values, packet: core.sdSessionEventPacket(s) ?? new Uint8Array(0) });
                continue;
            }
            const text = core.sdSessionEventText(s) ?? "";
            if (kind === EventType.INITIALISED) {
                this._channels = this.readChannels(s);
                events.push({ type: kind, message: text });
            }
            else if (kind === EventType.DISCARDED || kind === EventType.ERROR) {
                events.push({ type: kind, message: text });
            }
            else {
                throw new Error(`unknown event kind ${kind} from the shimmer-logandstream library`);
            }
        }
        return events;
    }
    readChannels(s) {
        const channels = [];
        for (let i = 0, n = this.core.sdSessionChannelCount(s); i < n; i++) {
            channels.push({
                name: this.core.sdSessionChannelName(s, i) ?? "",
                format: this.core.sdSessionChannelFormat(s, i),
                units: this.core.sdSessionChannelUnits(s, i) ?? "",
            });
        }
        return channels;
    }
}
//# sourceMappingURL=sdSession.js.map