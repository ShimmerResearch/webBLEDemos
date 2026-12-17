/** A device's configuration under edit, by the shimmer-logandstream library through its C ABI. */
import { ERROR_INTERNAL, ERROR_REFUSED } from "./core.js";
/**
 * A device's configuration bytes under edit, changed as the Java driver changes them: a connected
 * device's (`LogAndStreamProtocol.editConfiguration()`), or bytes read some other way with the
 * device's hardware, firmware and expansion board (`LogAndStream.configuration()`).
 *
 * Each change is edited into the bytes; only the fields it owns change, and nothing reaches the
 * device until the host writes `bytes` with `LogAndStreamProtocol.writeConfiguration`. Settings are
 * numbers or text, by name ("gyro_range", "gsr_range", "device_name", ...): `settings` lists those
 * this device has, with the Java driver's labels, their options and why one is read-only, and
 * `get`, `set`, `getText` and `setText` read and change them. A range change also writes the
 * device's calibration for the new range, as the driver does. Sensors are turned on and off by
 * name ("gyro", "gsr", ...) with the driver's rules: `setSensorEnabled` turns off the sensors a
 * change conflicts with, applies each sensor's defaults and the expansion power, and returns what
 * else it changed. `problems` says what the bytes as they stand break. A change that is refused
 * (no such setting or sensor, a read-only setting, a value it does not take) throws a RangeError
 * with the core's reason, and changes nothing. The settings and their options can change with an
 * edit (a rate's options follow its low-power mode): read them again after one.
 *
 * The event channel's settings (configuration byte 232: "button_mode", "log_triggers",
 * "ttl_input") and audio recording's (byte 233, a Shimmer3R's: "audio_mode", "sound_level") are
 * offered only where the firmware has the byte (C ABI 22): a connected device's where it had said
 * so when the configuration was taken (probe first), and bytes read some other way once the host
 * says so (`setEventChannel`, `setAudio`). Raw audio records speech: ask the user before writing an
 * "audio_mode" that keeps it (`LogAndStream.audioModeRecordsSpeech`). `applyFirmwareRules` makes
 * the checks the connected device's firmware will make on the bytes, before they are written.
 *
 *     const c = p.editConfiguration()!;
 *     c.set("gsr_range", 1);
 *     const notes = c.setSensorEnabled("gsr", true);   // what else the rules changed
 *     p.writeConfiguration(c.bytes);
 *     c.close();
 *
 * Close it when done (or `using` it).
 */
export class Configuration {
    core;
    c;
    /** @internal Use `LogAndStreamProtocol.editConfiguration()` or `LogAndStream.configuration()`. */
    constructor(core, handle) {
        this.core = core;
        this.c = handle;
    }
    /** The bytes as edited so far, to write with `LogAndStreamProtocol.writeConfiguration`; a copy. */
    get bytes() {
        return this.core.configBytes(this.handle()) ?? new Uint8Array(0);
    }
    /** The sampling rate the bytes hold, in Hz. */
    get samplingRate() {
        return this.core.configSamplingRate(this.handle());
    }
    /** Sets the sampling rate as the Java driver does: corrected to one the device's clock divides
     * to, and every sensor's own rate re-derived from it. */
    setSamplingRate(rateHz) {
        this.check(this.core.configSetSamplingRate(this.handle(), rateHz));
    }
    /** The settings this device has, as they stand: read them again after an edit. */
    get settings() {
        const core = this.core;
        const c = this.handle();
        const settings = [];
        for (let i = 0, n = core.configSettingCount(c); i < n; i++) {
            const options = [];
            for (let j = 0, m = core.configSettingOptionCount(c, i); j < m; j++) {
                options.push({
                    value: core.configSettingOptionValue(c, i, j),
                    label: core.configSettingOptionLabel(c, i, j) ?? "",
                });
            }
            settings.push({
                key: core.configSettingKey(c, i) ?? "",
                label: core.configSettingLabel(c, i) ?? "",
                isText: core.configSettingIsText(c, i) === 1,
                readOnly: core.configSettingReadOnly(c, i),
                options,
            });
        }
        return settings;
    }
    /** A number setting's value: an option's value, or the number itself. Throws for a setting this
     * configuration does not have, or a text one. */
    get(key) {
        const [code, value] = this.core.configGet(this.handle(), key);
        this.check(code);
        return value;
    }
    /** Sets a number setting as the Java driver sets it. Throws a RangeError with why for a setting
     * this configuration does not have, one that is read-only, or a value it does not take. */
    set(key, value) {
        this.check(this.core.configSet(this.handle(), key, value));
    }
    /** A text setting's value. Throws for a setting this configuration does not have, or a number
     * one. */
    getText(key) {
        const text = this.core.configGetText(this.handle(), key);
        if (text === null)
            throw new RangeError(`no text setting ${key}`);
        return text;
    }
    /** Sets a text setting as the Java driver sets it. Throws a RangeError with why, as `set`. */
    setText(key, text) {
        this.check(this.core.configSetText(this.handle(), key, text));
    }
    /** The sensors this device can turn on, by name (e.g. "gyro", "gsr"). */
    get sensors() {
        const c = this.handle();
        const sensors = [];
        for (let i = 0, n = this.core.configSensorCount(c); i < n; i++)
            sensors.push(this.core.configSensorKey(c, i) ?? "");
        return sensors;
    }
    /** Whether a sensor is on. Throws for a sensor this device does not have. */
    sensorEnabled(key) {
        const on = this.core.configSensorEnabled(this.handle(), key);
        if (on < 0)
            throw new RangeError(`this device has no sensor ${key}`);
        return on === 1;
    }
    /** Turns a sensor on or off with the Java driver's rules; what else that changed (a conflicting
     * sensor turned off, the expansion power), one note each. Throws a RangeError with why for a
     * sensor this device does not have. */
    setSensorEnabled(key, on) {
        const c = this.handle();
        this.check(this.core.configSetSensorEnabled(c, key, on));
        const notes = [];
        for (let i = 0, n = this.core.configNoteCount(c); i < n; i++)
            notes.push(this.core.configNote(c, i) ?? "");
        return notes;
    }
    /** Why a sensor cannot be turned on (C ABI 34), or null when it can: the board does not carry it
     * (the boards that do, and this one, are named), the hardware has no such part, or this firmware
     * release has no command that writes it. A sensor that conflicts with one that is on can be turned
     * on, which turns the other off, and is not held here. A name the library has no sensor of gets
     * its own reason. */
    sensorUnavailable(key) {
        return this.core.configSensorUnavailable(this.handle(), key);
    }
    /** The ExG modes this device has, in a picker's order (ECG, EMG, test signal, respiration, three
     * unipolar inputs, custom); none for a device without ExG (C ABI 34). */
    get exgModes() {
        const c = this.handle();
        const modes = [];
        for (let i = 0, n = this.core.configExgModeCount(c); i < n; i++) {
            modes.push({ label: this.core.configExgModeLabel(c, i) ?? "", sensor: this.core.configExgModeSensor(c, i) ?? "" });
        }
        return modes;
    }
    /** The index in `exgModes` of the mode the chips are in; -1 for none. */
    get exgMode() {
        return this.core.configExgMode(this.handle());
    }
    /** Puts the ExG chips in mode `i` of `exgModes`, or off for -1: the mode's preset registers and the
     * resolution's enable bits as the Java driver sets them when its sensor is turned on, the other
     * modes off with it, so two are never on together. What else it changed, one note each. Throws a
     * RangeError with why for an index the device does not have. */
    setExgMode(i) {
        if (!Number.isInteger(i) || i < -1 || i > 0x7fffffff) {
            throw new RangeError(`this device has no ExG mode ${i}`);
        }
        const c = this.handle();
        this.check(this.core.configSetExgMode(c, i));
        const notes = [];
        for (let j = 0, n = this.core.configNoteCount(c); j < n; j++)
            notes.push(this.core.configNote(c, j) ?? "");
        return notes;
    }
    /** Each enabled sensor's own rate against the sampling rate (C ABI 34): the gyroscope, the
     * wide-range accelerometer and the magnetometer, in that order; a sensor that is off or powered
     * down has no row. Whether a slower sensor is a fault is `problems`'s. */
    get rateRows() {
        const c = this.handle();
        const rows = [];
        for (let i = 0, n = this.core.configRateRowCount(c); i < n; i++) {
            const [code, sensor, hz, covers] = this.core.configRateRow(c, i);
            this.check(code);
            rows.push({ sensor: sensor ?? "", hz, covers: covers === 1 });
        }
        return rows;
    }
    /** Why a setting is held or hidden on this configuration (C ABI 34), or null when it is free: the
     * event channel's settings until the device has said it has the channel, the audio ones on a
     * Shimmer3 (no microphone) and on a Shimmer3R until the device has said it records audio, and
     * "tcxo", which is no setting here, always: the firmware clears it on every write. */
    settingGate(key) {
        return this.core.configSettingGate(this.handle(), key);
    }
    /** What the bytes as they stand break: sensors on that conflict, a sensor the board lacks, an
     * IMU slower than the sampling rate. Empty if nothing. */
    get problems() {
        const c = this.handle();
        const problems = [];
        for (let i = 0, n = this.core.configProblemCount(c); i < n; i++)
            problems.push(this.core.configProblem(c, i) ?? "");
        return problems;
    }
    /** Says whether the firmware the bytes are for has the event channel, which brings configuration
     * byte 232's settings in or takes them out (C ABI 22): for bytes read some other way than from a
     * connected device, whose own answer its configuration has. Read `settings` again after. */
    setEventChannel(on) {
        this.check(this.core.configSetEventChannel(this.handle(), on));
    }
    /** The same for audio recording and configuration byte 233's settings (C ABI 22); it changes
     * nothing on a Shimmer3, which has no microphone. */
    setAudio(on) {
        this.check(this.core.configSetAudio(this.handle(), on));
    }
    /** Makes on the bytes the checks the connected device's firmware will make when it takes them,
     * so that what is written is what reads back (C ABI 22): the TCXO setting cleared, always; where
     * the device has said it has the event channel (`LogAndStreamProtocol.eventChannel`), byte 232
     * corrected, single touch cleared and Start Logging On Button Press held at the button mode's
     * nearest equivalent; where it has said it records audio (`LogAndStreamProtocol.audio`), byte 233
     * corrected. How many bytes it changed, 0 for none. Call it before `writeConfiguration`. */
    applyFirmwareRules(protocol) {
        const changed = protocol.applyFirmwareRules(this.handle());
        this.check(changed);
        return changed;
    }
    /** Frees the core's configuration. Further calls throw; closing again does nothing. */
    close() {
        if (this.c) {
            this.core.configFree(this.c);
            this.c = 0;
        }
    }
    [Symbol.dispose]() {
        this.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    handle() {
        if (!this.c)
            throw new Error("this Configuration is closed");
        return this.c;
    }
    /** A change's outcome: a refusal throws with the core's reason, read at once. */
    check(code) {
        if (code === ERROR_REFUSED) {
            throw new RangeError(this.core.configMessage(this.handle()) ?? "refused");
        }
        if (code === ERROR_INTERNAL) {
            throw new Error("the shimmer-logandstream library failed internally; this Configuration can no longer be used");
        }
        if (code < 0)
            throw new Error(`the shimmer-logandstream library refused the call (${code})`);
    }
}
//# sourceMappingURL=configuration.js.map