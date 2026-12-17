/**
 * The core built as WebAssembly: its exports, `WasmCore`, the `Core` over them, and `loadWasm`, the
 * library on it. The package's `/wasm`, apart from what every platform shares, so that an app on an
 * engine without WebAssembly (React Native's Hermes) does not carry it.
 *
 *     const lib = await loadWasm(fetch("shimmer_logandstream.wasm"));   // a browser
 *     const lib = await loadWasm(await readFile(path));                 // Node
 */
import { ABI_VERSION } from "./core.js";
import { LogAndStream } from "./library.js";
/** The library on the core built as WebAssembly: `new LogAndStream(await WasmCore.load(source))`. */
export async function loadWasm(source) {
    return new LogAndStream(await WasmCore.load(source));
}
const decoder = new TextDecoder();
const encoder = new TextEncoder();
/**
 * The core as WebAssembly, `shimmer_logandstream.wasm`: the `Core` a browser, a worker or Node
 * runs. The module needs no imports. Here is all the work with its memory: arguments copied in and
 * freed after, results copied out, strings decoded.
 */
export class WasmCore {
    x;
    /** A uint32_t in the module's memory, for the length out-parameters. */
    scratch;
    constructor(x) {
        this.x = x;
        this.scratch = x.shimmer_logandstream_buffer_alloc(4);
    }
    /** Loads the module, and checks it has the ABI version this binding is written for. */
    static async load(source) {
        const resolved = await source;
        let instance;
        if (resolved instanceof WebAssembly.Module) {
            instance = await WebAssembly.instantiate(resolved, {});
        }
        else if (typeof Response !== "undefined" && resolved instanceof Response) {
            if (!resolved.ok)
                throw new Error(`the module could not be fetched: ${resolved.status} ${resolved.statusText}`);
            instance = (await WebAssembly.instantiate(await resolved.arrayBuffer(), {})).instance;
        }
        else {
            instance = (await WebAssembly.instantiate(resolved, {})).instance;
        }
        const x = instance.exports;
        const abi = x.shimmer_logandstream_abi_version();
        if (abi !== ABI_VERSION) {
            throw new Error(`the module has ABI version ${abi}; this binding needs ${ABI_VERSION}`);
        }
        return new WasmCore(x);
    }
    abiVersion() {
        return this.x.shimmer_logandstream_abi_version();
    }
    version() {
        return this.text(this.x.shimmer_logandstream_version()) ?? "";
    }
    // --- The protocol ----------------------------------------------------------------------------
    protocolNew() {
        return this.x.shimmer_logandstream_new();
    }
    protocolFree(p) {
        this.x.shimmer_logandstream_free(p);
    }
    connect(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_connect(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    receive(p, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_receive(p, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    tick(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_tick(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    startStreaming(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_start_streaming(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    stopStreaming(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_stop_streaming(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    startDataRateTest(p, durationMs, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_start_data_rate_test(p, durationMs, BigInt(monotonicMs), BigInt(wallMs));
    }
    setSamplingRate(p, rateHz, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_sampling_rate(p, rateHz, BigInt(monotonicMs), BigInt(wallMs));
    }
    readBattery(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_battery(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    readStatus(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_status(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    linkLost(p, reason, monotonicMs, wallMs) {
        return this.withText(reason, (ptr) => this.x.shimmer_logandstream_link_lost(p, ptr, BigInt(monotonicMs), BigInt(wallMs)));
    }
    writeConfiguration(p, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_write_configuration(p, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    writeExgRegisters(p, registers, monotonicMs, wallMs) {
        return this.withBytes(registers, (ptr, len) => this.x.shimmer_logandstream_write_exg_registers(p, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    writeCalibration(p, sensorId, range, offset, sensitivity, alignment, monotonicMs, wallMs) {
        const values = [...Array.from(offset), ...Array.from(sensitivity), ...Array.from(alignment)];
        const [s, a] = [8 * offset.length, 8 * (offset.length + sensitivity.length)];
        return this.withDoubles(values, (ptr) => this.x.shimmer_logandstream_write_calibration(p, sensorId, range, ptr, ptr + s, ptr + a, BigInt(monotonicMs), BigInt(wallMs)));
    }
    readRealTimeClock(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_real_time_clock(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    setRealTimeClock(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_real_time_clock(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    setRealTimeClockAt(p, atMs, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_real_time_clock_at(p, BigInt(atMs), BigInt(monotonicMs), BigInt(wallMs));
    }
    setAutoClock(p, on) {
        return this.x.shimmer_logandstream_set_auto_clock(p, on ? 1 : 0);
    }
    autoClock(p) {
        return this.x.shimmer_logandstream_auto_clock(p);
    }
    setSensorClockTime(p, on) {
        return this.x.shimmer_logandstream_set_sensor_clock_time(p, on ? 1 : 0);
    }
    sensorClockTime(p) {
        return this.x.shimmer_logandstream_sensor_clock_time(p);
    }
    timelineValues(p) {
        return this.doublesOut(this.x.shimmer_logandstream_timeline_values(p, this.scratch));
    }
    startLogging(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_start_logging(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    stopLogging(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_stop_logging(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    startStreamingAndLogging(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_start_streaming_and_logging(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    stopStreamingAndLogging(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_stop_streaming_and_logging(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    startFactoryTest(p, suite, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_start_factory_test(p, suite, BigInt(monotonicMs), BigInt(wallMs));
    }
    readBluetoothModuleVersion(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_bluetooth_module_version(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    toggleLed(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_toggle_led(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    updateSdLogConfig(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_update_sd_log_config(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    setCrcMode(p, mode, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_crc_mode(p, mode, BigInt(monotonicMs), BigInt(wallMs));
    }
    crcMode(p) {
        return this.x.shimmer_logandstream_crc_mode(p);
    }
    setHandshakeCrcMode(p, mode) {
        return this.x.shimmer_logandstream_set_handshake_crc_mode(p, mode);
    }
    handshakeCrcMode(p) {
        return this.x.shimmer_logandstream_handshake_crc_mode(p);
    }
    writeExpansionBoard(p, boardId, revision, specialRevision, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_write_expansion_board(p, boardId, revision, specialRevision, BigInt(monotonicMs), BigInt(wallMs));
    }
    crcFailures(p) {
        return Number(this.x.shimmer_logandstream_crc_failures(p));
    }
    updateCalibrationDump(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_update_calibration_dump(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    readConfiguration(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_configuration(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    inquire(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_inquire(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    readCalibrationDump(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_calibration_dump(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    writeRunningSettings(p, rateHz, sensors, gsrRange, internalExpPower, monotonicMs, wallMs) {
        return this.withBytes(sensors, (ptr, len) => this.x.shimmer_logandstream_write_running_settings(p, rateHz, ptr, len, gsrRange, internalExpPower, BigInt(monotonicMs), BigInt(wallMs)));
    }
    writeCalibrationDump(p, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_write_calibration_dump(p, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    readConfigurationMemory(p, offset, length, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_configuration_memory(p, offset, length, BigInt(monotonicMs), BigInt(wallMs));
    }
    writeConfigurationMemory(p, offset, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_write_configuration_memory(p, offset, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    readExpansionBoardMemory(p, offset, length, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_expansion_board_memory(p, offset, length, BigInt(monotonicMs), BigInt(wallMs));
    }
    writeExpansionBoardMemory(p, offset, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_write_expansion_board_memory(p, offset, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    memoryRead(p) {
        return this.bytesOut(this.x.shimmer_logandstream_memory_read(p, this.scratch));
    }
    memoryReadValues(p) {
        return this.doublesOut(this.x.shimmer_logandstream_memory_read_values(p, this.scratch));
    }
    configure(p, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_configure(p, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    probeEventChannel(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_probe_event_channel(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    setEventStream(p, enabled, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_event_stream(p, enabled ? 1 : 0, BigInt(monotonicMs), BigInt(wallMs));
    }
    readEventChannelStatus(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_event_channel_status(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    probeAudio(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_probe_audio(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    readAudioStatus(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_audio_status(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    eventChannel(p) {
        return this.x.shimmer_logandstream_event_channel(p);
    }
    audio(p) {
        return this.x.shimmer_logandstream_audio(p);
    }
    sdFreeSpace(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_sd_free_space(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    sdListDirectory(p, path, start, monotonicMs, wallMs) {
        return this.withText(path, (ptr) => this.x.shimmer_logandstream_sd_list_directory(p, ptr, start, BigInt(monotonicMs), BigInt(wallMs)));
    }
    sdFileInfo(p, path, monotonicMs, wallMs) {
        return this.withText(path, (ptr) => this.x.shimmer_logandstream_sd_file_info(p, ptr, BigInt(monotonicMs), BigInt(wallMs)));
    }
    sdDelete(p, path, monotonicMs, wallMs) {
        return this.withText(path, (ptr) => this.x.shimmer_logandstream_sd_delete(p, ptr, BigInt(monotonicMs), BigInt(wallMs)));
    }
    sdDownload(p, path, offset, monotonicMs, wallMs) {
        return this.withText(path, (ptr) => this.x.shimmer_logandstream_sd_download(p, ptr, BigInt(offset), BigInt(monotonicMs), BigInt(wallMs)));
    }
    sdAbort(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_sd_abort(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    readNames(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_read_names(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    writeNames(p, btClassic, ble, usbProduct, usbManufacturer, monotonicMs, wallMs) {
        return this.withText(btClassic, (c) => this.withText(ble, (b) => this.withText(usbProduct, (u) => this.withText(usbManufacturer, (m) => this.x.shimmer_logandstream_write_names(p, c, b, u, m, BigInt(monotonicMs), BigInt(wallMs))))));
    }
    restoreStockNames(p, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_restore_stock_names(p, BigInt(monotonicMs), BigInt(wallMs));
    }
    setRebootOnDisconnect(p, arm, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_set_reboot_on_disconnect(p, arm ? 1 : 0, BigInt(monotonicMs), BigInt(wallMs));
    }
    state(p) {
        return this.x.shimmer_logandstream_state(p);
    }
    nextDeadline(p) {
        return Number(this.x.shimmer_logandstream_next_deadline(p));
    }
    samplingRate(p) {
        return this.x.shimmer_logandstream_sampling_rate(p);
    }
    channelCount(p) {
        return this.x.shimmer_logandstream_channel_count(p);
    }
    channelName(p, i) {
        return this.text(this.x.shimmer_logandstream_channel_name(p, i));
    }
    channelUnits(p, i) {
        return this.text(this.x.shimmer_logandstream_channel_units(p, i));
    }
    channelFormat(p, i) {
        return this.x.shimmer_logandstream_channel_format(p, i);
    }
    configuration(p) {
        return this.bytesOut(this.x.shimmer_logandstream_configuration(p, this.scratch));
    }
    calibrationDump(p) {
        return this.bytesOut(this.x.shimmer_logandstream_calibration_dump(p, this.scratch));
    }
    inquiryResponse(p) {
        return this.bytesOut(this.x.shimmer_logandstream_inquiry_response(p, this.scratch));
    }
    inquiryChannelIds(p) {
        return this.bytesOut(this.x.shimmer_logandstream_inquiry_channel_ids(p, this.scratch));
    }
    statusBytes(p) {
        return this.bytesOut(this.x.shimmer_logandstream_status_bytes(p, this.scratch));
    }
    statusPushed(p) {
        return this.x.shimmer_logandstream_status_pushed(p);
    }
    configRewrittenRangeCount(p) {
        return this.x.shimmer_logandstream_config_rewritten_range_count(p);
    }
    configRewrittenRangeStart(p, i) {
        return this.x.shimmer_logandstream_config_rewritten_range_start(p, i);
    }
    configRewrittenRangeLength(p, i) {
        return this.x.shimmer_logandstream_config_rewritten_range_length(p, i);
    }
    configRewrittenRangeMask(p, i) {
        return this.x.shimmer_logandstream_config_rewritten_range_mask(p, i);
    }
    device(p, item) {
        return this.x.shimmer_logandstream_device(p, item);
    }
    macAddress(p) {
        return this.text(this.x.shimmer_logandstream_mac_address(p));
    }
    calibrationCount(p) {
        return this.x.shimmer_logandstream_calibration_count(p);
    }
    calibrationSensorId(p, i) {
        return this.x.shimmer_logandstream_calibration_sensor_id(p, i);
    }
    calibrationRange(p, i) {
        return this.x.shimmer_logandstream_calibration_range(p, i);
    }
    calibrationSensorKey(p, i) {
        return this.text(this.x.shimmer_logandstream_calibration_sensor_key(p, i));
    }
    calibrationRangeLabel(p, i) {
        return this.text(this.x.shimmer_logandstream_calibration_range_label(p, i));
    }
    calibrationValues(p, i) {
        return this.doublesOut(this.x.shimmer_logandstream_calibration_values(p, i, this.scratch));
    }
    calibrationWarningCount(p) {
        return this.x.shimmer_logandstream_calibration_warning_count(p);
    }
    calibrationWarningKey(p, i) {
        return this.text(this.x.shimmer_logandstream_calibration_warning_key(p, i));
    }
    calibrationWarning(p, i) {
        return this.text(this.x.shimmer_logandstream_calibration_warning(p, i));
    }
    sdEntryCount(p) {
        return this.x.shimmer_logandstream_sd_entry_count(p);
    }
    sdEntryName(p, i) {
        return this.text(this.x.shimmer_logandstream_sd_entry_name(p, i));
    }
    sdEntryValues(p, i) {
        return this.doublesOut(this.x.shimmer_logandstream_sd_entry_values(p, i, this.scratch));
    }
    names(p, field) {
        return this.text(this.x.shimmer_logandstream_names(p, field));
    }
    namesValid(p) {
        return this.x.shimmer_logandstream_names_valid(p);
    }
    nameLimit(p, field) {
        return this.x.shimmer_logandstream_name_limit(p, field);
    }
    nameProblem(p, field, text) {
        return this.withText(text, (t) => this.text(this.x.shimmer_logandstream_name_problem(p, field, t)));
    }
    namePreview(p, field, text) {
        return this.withText(text, (t) => this.text(this.x.shimmer_logandstream_name_preview(p, field, t)));
    }
    stockName(p, field) {
        return this.text(this.x.shimmer_logandstream_stock_name(p, field));
    }
    sdBackupPath(p, cardPath, importStamp) {
        return this.withText(cardPath, (card) => this.withText(importStamp, (stamp) => this.text(this.x.shimmer_logandstream_sd_backup_path(p, card, stamp))));
    }
    sdCompanionKindCount() {
        return this.x.shimmer_logandstream_sd_companion_kind_count();
    }
    sdCompanionKindName(kind) {
        return this.text(this.x.shimmer_logandstream_sd_companion_kind_name(kind));
    }
    sdCompanionExtensionCount(kind) {
        return this.x.shimmer_logandstream_sd_companion_extension_count(kind);
    }
    sdCompanionExtension(kind, i) {
        return this.text(this.x.shimmer_logandstream_sd_companion_extension(kind, i));
    }
    sdCompanionPath(p, dataPath, kind, extension) {
        return this.withText(dataPath, (data) => this.text(this.x.shimmer_logandstream_sd_companion_path(p, data, kind, extension)));
    }
    sdDataPathForCompanion(p, path) {
        return this.withText(path, (t) => this.text(this.x.shimmer_logandstream_sd_data_path_for_companion(p, t)));
    }
    nextWrite(p) {
        return this.bytesOut(this.x.shimmer_logandstream_next_write(p, this.scratch));
    }
    nextEvent(p) {
        return this.x.shimmer_logandstream_next_event(p);
    }
    eventState(p) {
        return this.x.shimmer_logandstream_event_state(p);
    }
    eventText(p) {
        return this.text(this.x.shimmer_logandstream_event_text(p));
    }
    eventValues(p) {
        return this.doublesOut(this.x.shimmer_logandstream_event_values(p, this.scratch));
    }
    eventPacket(p) {
        return this.bytesOut(this.x.shimmer_logandstream_event_packet(p, this.scratch));
    }
    // --- Configurations --------------------------------------------------------------------------
    configNewFromDevice(p) {
        return this.x.shimmer_logandstream_config_new_from_device(p);
    }
    configNewFromOlderDevice(p) {
        return this.x.shimmer_logandstream_config_new_from_older_device(p);
    }
    configNew(hardware, firmwareMajor, firmwareMinor, firmwareInternal, boardId, boardRevision, boardSpecial, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_config_new(hardware, firmwareMajor, firmwareMinor, firmwareInternal, boardId, boardRevision, boardSpecial, ptr, len));
    }
    configFree(c) {
        this.x.shimmer_logandstream_config_free(c);
    }
    configBytes(c) {
        return this.bytesOut(this.x.shimmer_logandstream_config_bytes(c, this.scratch));
    }
    configSamplingRate(c) {
        return this.x.shimmer_logandstream_config_sampling_rate(c);
    }
    configSetSamplingRate(c, rateHz) {
        return this.x.shimmer_logandstream_config_set_sampling_rate(c, rateHz);
    }
    configSettingCount(c) {
        return this.x.shimmer_logandstream_config_setting_count(c);
    }
    configSettingKey(c, i) {
        return this.text(this.x.shimmer_logandstream_config_setting_key(c, i));
    }
    configSettingLabel(c, i) {
        return this.text(this.x.shimmer_logandstream_config_setting_label(c, i));
    }
    configSettingIsText(c, i) {
        return this.x.shimmer_logandstream_config_setting_is_text(c, i);
    }
    configSettingReadOnly(c, i) {
        return this.text(this.x.shimmer_logandstream_config_setting_read_only(c, i));
    }
    configSettingOptionCount(c, i) {
        return this.x.shimmer_logandstream_config_setting_option_count(c, i);
    }
    configSettingOptionValue(c, i, j) {
        return Number(this.x.shimmer_logandstream_config_setting_option_value(c, i, j));
    }
    configSettingOptionLabel(c, i, j) {
        return this.text(this.x.shimmer_logandstream_config_setting_option_label(c, i, j));
    }
    configGet(c, key) {
        return this.withText(key, (k) => this.withBuffer(8, (out) => {
            const code = this.x.shimmer_logandstream_config_get(c, k, out);
            return [code, Number(new DataView(this.x.memory.buffer).getBigInt64(out, true))];
        }));
    }
    configSet(c, key, value) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_config_set(c, k, BigInt(value)));
    }
    configGetText(c, key) {
        return this.withText(key, (k) => this.text(this.x.shimmer_logandstream_config_get_text(c, k)));
    }
    configSetText(c, key, text) {
        return this.withText(key, (k) => this.withText(text, (t) => this.x.shimmer_logandstream_config_set_text(c, k, t)));
    }
    configSensorCount(c) {
        return this.x.shimmer_logandstream_config_sensor_count(c);
    }
    configSensorKey(c, i) {
        return this.text(this.x.shimmer_logandstream_config_sensor_key(c, i));
    }
    configSensorEnabled(c, key) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_config_sensor_enabled(c, k));
    }
    configSetSensorEnabled(c, key, on) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_config_set_sensor_enabled(c, k, on ? 1 : 0));
    }
    configSensorUnavailable(c, key) {
        return this.withText(key, (k) => this.text(this.x.shimmer_logandstream_config_sensor_unavailable(c, k)));
    }
    configExgModeCount(c) {
        return this.x.shimmer_logandstream_config_exg_mode_count(c);
    }
    configExgModeLabel(c, i) {
        return this.text(this.x.shimmer_logandstream_config_exg_mode_label(c, i));
    }
    configExgModeSensor(c, i) {
        return this.text(this.x.shimmer_logandstream_config_exg_mode_sensor(c, i));
    }
    configExgMode(c) {
        return this.x.shimmer_logandstream_config_exg_mode(c);
    }
    configSetExgMode(c, i) {
        return this.x.shimmer_logandstream_config_set_exg_mode(c, i);
    }
    configRateRowCount(c) {
        return this.x.shimmer_logandstream_config_rate_row_count(c);
    }
    configRateRow(c, i) {
        return this.withBuffer(24, (out) => {
            const code = this.x.shimmer_logandstream_config_rate_row(c, i, out, out + 8, out + 16);
            const view = new DataView(this.x.memory.buffer);
            return [code, this.text(view.getUint32(out, true)), view.getFloat64(out + 8, true), view.getInt32(out + 16, true)];
        });
    }
    configSettingGate(c, key) {
        return this.withText(key, (k) => this.text(this.x.shimmer_logandstream_config_setting_gate(c, k)));
    }
    configNoteCount(c) {
        return this.x.shimmer_logandstream_config_note_count(c);
    }
    configNote(c, i) {
        return this.text(this.x.shimmer_logandstream_config_note(c, i));
    }
    configProblemCount(c) {
        return this.x.shimmer_logandstream_config_problem_count(c);
    }
    configProblem(c, i) {
        return this.text(this.x.shimmer_logandstream_config_problem(c, i));
    }
    configMessage(c) {
        return this.text(this.x.shimmer_logandstream_config_message(c));
    }
    configSetEventChannel(c, on) {
        return this.x.shimmer_logandstream_config_set_event_channel(c, on ? 1 : 0);
    }
    configSetAudio(c, on) {
        return this.x.shimmer_logandstream_config_set_audio(c, on ? 1 : 0);
    }
    configApplyFirmwareRules(p, c) {
        return this.x.shimmer_logandstream_config_apply_firmware_rules(p, c);
    }
    audioModeRecordsSpeech(value) {
        return this.x.shimmer_logandstream_audio_mode_records_speech(value);
    }
    buttonModeRecordsPresses(raw) {
        return this.x.shimmer_logandstream_button_mode_records_presses(raw);
    }
    buttonModeLogging(raw) {
        return this.x.shimmer_logandstream_button_mode_logging(raw);
    }
    joinButtonMode(recordsPresses, logging) {
        return this.x.shimmer_logandstream_join_button_mode(recordsPresses ? 1 : 0, logging);
    }
    canRecordPressesWith(logging) {
        return this.x.shimmer_logandstream_can_record_presses_with(logging);
    }
    withPressRecording(raw, userButtonEnable) {
        return this.x.shimmer_logandstream_with_press_recording(raw, userButtonEnable ? 1 : 0);
    }
    buttonLoggingOptionCount() {
        return this.x.shimmer_logandstream_button_logging_option_count();
    }
    buttonLoggingOptionValue(i) {
        return this.x.shimmer_logandstream_button_logging_option_value(i);
    }
    buttonLoggingOptionLabel(i) {
        return this.text(this.x.shimmer_logandstream_button_logging_option_label(i));
    }
    srBoardCount(hardware) {
        return this.x.shimmer_logandstream_sr_board_count(hardware >>> 0);
    }
    srBoardId(hardware, i) {
        return this.x.shimmer_logandstream_sr_board_id(hardware >>> 0, i);
    }
    srBoardName(hardware, i) {
        return this.text(this.x.shimmer_logandstream_sr_board_name(hardware >>> 0, i));
    }
    srBoardLabel(hardware, i) {
        return this.text(this.x.shimmer_logandstream_sr_board_label(hardware >>> 0, i));
    }
    // --- A Verisense's messages ------------------------------------------------------------------
    verisenseNew() {
        return this.x.shimmer_logandstream_verisense_new();
    }
    verisenseFree(m) {
        this.x.shimmer_logandstream_verisense_free(m);
    }
    verisenseRequest(m, request, timeMs, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_request(m, request, BigInt(timeMs), ptr, len));
    }
    verisenseRequestBytes(m) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_request_bytes(m, this.scratch));
    }
    verisenseReceive(m, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_receive(m, ptr, len));
    }
    verisenseReset(m) {
        return this.x.shimmer_logandstream_verisense_reset(m);
    }
    verisenseNextReceived(m) {
        return this.x.shimmer_logandstream_verisense_next_received(m);
    }
    verisenseReceivedHeader(m) {
        return this.x.shimmer_logandstream_verisense_received_header(m);
    }
    verisenseReceivedPayload(m) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_received_payload(m, this.scratch));
    }
    verisenseReceivedDropped(m) {
        return this.x.shimmer_logandstream_verisense_received_dropped(m);
    }
    verisenseParsePayload(m, kind, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_parse_payload(m, kind, ptr, len));
    }
    verisensePayloadRecordCount(m) {
        return this.x.shimmer_logandstream_verisense_payload_record_count(m);
    }
    verisensePayloadFieldCount(m, record) {
        return this.x.shimmer_logandstream_verisense_payload_field_count(m, record);
    }
    verisensePayloadFieldKey(m, record, i) {
        return this.text(this.x.shimmer_logandstream_verisense_payload_field_key(m, record, i));
    }
    verisensePayloadFieldNumber(m, record, i) {
        return this.x.shimmer_logandstream_verisense_payload_field_number(m, record, i);
    }
    verisensePayloadFieldText(m, record, i) {
        return this.text(this.x.shimmer_logandstream_verisense_payload_field_text(m, record, i));
    }
    verisenseRefusal(m) {
        return this.text(this.x.shimmer_logandstream_verisense_refusal(m));
    }
    verisenseCrcCheck(data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_crc_check(ptr, len));
    }
    // --- A Verisense's operational configuration ------------------------------------------------
    verisenseConfigNew(hardwareMajor, hardwareMinor, firmwareMajor, firmwareMinor, firmwareInternal, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_config_new(hardwareMajor, hardwareMinor, firmwareMajor, firmwareMinor, firmwareInternal, ptr, len));
    }
    verisenseConfigFree(c) {
        this.x.shimmer_logandstream_verisense_config_free(c);
    }
    verisenseConfigBytes(c) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_config_bytes(c, this.scratch));
    }
    verisenseConfigSettingCount(c) {
        return this.x.shimmer_logandstream_verisense_config_setting_count(c);
    }
    verisenseConfigSettingKey(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_setting_key(c, i));
    }
    verisenseConfigSettingLabel(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_setting_label(c, i));
    }
    verisenseConfigSettingOptionCount(c, i) {
        return this.x.shimmer_logandstream_verisense_config_setting_option_count(c, i);
    }
    verisenseConfigSettingOptionValue(c, i, j) {
        return Number(this.x.shimmer_logandstream_verisense_config_setting_option_value(c, i, j));
    }
    verisenseConfigSettingOptionLabel(c, i, j) {
        return this.text(this.x.shimmer_logandstream_verisense_config_setting_option_label(c, i, j));
    }
    verisenseConfigGet(c, key) {
        return this.withText(key, (k) => this.withBuffer(8, (out) => {
            const code = this.x.shimmer_logandstream_verisense_config_get(c, k, out);
            return [code, Number(new DataView(this.x.memory.buffer).getBigInt64(out, true))];
        }));
    }
    verisenseConfigSet(c, key, value) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_verisense_config_set(c, k, BigInt(value)));
    }
    verisenseConfigSensorCount(c) {
        return this.x.shimmer_logandstream_verisense_config_sensor_count(c);
    }
    verisenseConfigSensorKey(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_sensor_key(c, i));
    }
    verisenseConfigSensorEnabled(c, key) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_verisense_config_sensor_enabled(c, k));
    }
    verisenseConfigSetSensorEnabled(c, key, on) {
        return this.withText(key, (k) => this.x.shimmer_logandstream_verisense_config_set_sensor_enabled(c, k, on ? 1 : 0));
    }
    verisenseConfigNoteCount(c) {
        return this.x.shimmer_logandstream_verisense_config_note_count(c);
    }
    verisenseConfigNote(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_note(c, i));
    }
    verisenseConfigRefusal(c) {
        return this.text(this.x.shimmer_logandstream_verisense_config_refusal(c));
    }
    verisenseConfigPpgNeedsAlgorithmHub(c) {
        return this.x.shimmer_logandstream_verisense_config_ppg_needs_algorithm_hub(c);
    }
    verisenseConfigIssueCount(c) {
        return this.x.shimmer_logandstream_verisense_config_issue_count(c);
    }
    verisenseConfigIssueKey(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_issue_key(c, i));
    }
    verisenseConfigIssue(c, i) {
        return this.text(this.x.shimmer_logandstream_verisense_config_issue(c, i));
    }
    // --- A Verisense's data: its stream, its files, their blocks ------------------------------------
    verisenseStreamNew(config) {
        return this.x.shimmer_logandstream_verisense_stream_new(config);
    }
    verisenseStreamFree(s) {
        this.x.shimmer_logandstream_verisense_stream_free(s);
    }
    verisenseStreamDecode(s, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_stream_decode(s, ptr, len));
    }
    verisenseStreamBlock(s) {
        return this.x.shimmer_logandstream_verisense_stream_block(s);
    }
    verisenseStreamRefusal(s) {
        return this.text(this.x.shimmer_logandstream_verisense_stream_refusal(s));
    }
    verisenseFilesNew() {
        return this.x.shimmer_logandstream_verisense_files_new();
    }
    verisenseFilesFree(f) {
        this.x.shimmer_logandstream_verisense_files_free(f);
    }
    verisenseFilesRead(f, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_files_read(f, ptr, len));
    }
    verisenseFilesRecoverRtc(f) {
        return this.x.shimmer_logandstream_verisense_files_recover_rtc(f);
    }
    verisenseFilesCount(f) {
        return this.x.shimmer_logandstream_verisense_files_count(f);
    }
    verisenseFilesPayloadCount(f, file) {
        return this.x.shimmer_logandstream_verisense_files_payload_count(f, file);
    }
    verisenseFilesPayloadFieldCount(f, file, payload) {
        return this.x.shimmer_logandstream_verisense_files_payload_field_count(f, file, payload);
    }
    verisenseFilesPayloadFieldKey(f, file, payload, i) {
        return this.text(this.x.shimmer_logandstream_verisense_files_payload_field_key(f, file, payload, i));
    }
    verisenseFilesPayloadFieldNumber(f, file, payload, i) {
        return this.x.shimmer_logandstream_verisense_files_payload_field_number(f, file, payload, i);
    }
    verisenseFilesPayloadFieldText(f, file, payload, i) {
        return this.text(this.x.shimmer_logandstream_verisense_files_payload_field_text(f, file, payload, i));
    }
    verisenseFilesBlockCount(f, file, payload) {
        return this.x.shimmer_logandstream_verisense_files_block_count(f, file, payload);
    }
    verisenseFilesBlock(f, file, payload, block) {
        return this.x.shimmer_logandstream_verisense_files_block(f, file, payload, block);
    }
    verisenseFilesProblemCount(f, file) {
        return this.x.shimmer_logandstream_verisense_files_problem_count(f, file);
    }
    verisenseFilesProblemFieldCount(f, file, problem) {
        return this.x.shimmer_logandstream_verisense_files_problem_field_count(f, file, problem);
    }
    verisenseFilesProblemFieldKey(f, file, problem, i) {
        return this.text(this.x.shimmer_logandstream_verisense_files_problem_field_key(f, file, problem, i));
    }
    verisenseFilesProblemFieldNumber(f, file, problem, i) {
        return this.x.shimmer_logandstream_verisense_files_problem_field_number(f, file, problem, i);
    }
    verisenseFilesProblemFieldText(f, file, problem, i) {
        return this.text(this.x.shimmer_logandstream_verisense_files_problem_field_text(f, file, problem, i));
    }
    verisenseBlockFieldCount(b) {
        return this.x.shimmer_logandstream_verisense_block_field_count(b);
    }
    verisenseBlockFieldKey(b, i) {
        return this.text(this.x.shimmer_logandstream_verisense_block_field_key(b, i));
    }
    verisenseBlockFieldNumber(b, i) {
        return this.x.shimmer_logandstream_verisense_block_field_number(b, i);
    }
    verisenseBlockFieldText(b, i) {
        return this.text(this.x.shimmer_logandstream_verisense_block_field_text(b, i));
    }
    verisenseBlockChannelCount(b) {
        return this.x.shimmer_logandstream_verisense_block_channel_count(b);
    }
    verisenseBlockChannelName(b, i) {
        return this.text(this.x.shimmer_logandstream_verisense_block_channel_name(b, i));
    }
    verisenseBlockChannelUnits(b, i) {
        return this.text(this.x.shimmer_logandstream_verisense_block_channel_units(b, i));
    }
    verisenseBlockChannelHasRaw(b, i) {
        return this.x.shimmer_logandstream_verisense_block_channel_has_raw(b, i);
    }
    verisenseBlockTimes(b) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_block_times(b, this.scratch));
    }
    verisenseBlockCalibrated(b) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_block_calibrated(b, this.scratch));
    }
    verisenseBlockRaw(b) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_block_raw(b, this.scratch));
    }
    // --- SD data files ---------------------------------------------------------------------------
    sdDataFileNew() {
        return this.x.shimmer_logandstream_sd_data_file_new();
    }
    sdDataFileFree(f) {
        this.x.shimmer_logandstream_sd_data_file_free(f);
    }
    sdDataFileReceive(f, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_sd_data_file_receive(f, ptr, len));
    }
    sdDataFileFinish(f) {
        return this.x.shimmer_logandstream_sd_data_file_finish(f);
    }
    sdDataFileSamplingRate(f) {
        return this.x.shimmer_logandstream_sd_data_file_sampling_rate(f);
    }
    sdDataFileRecords(f) {
        return this.x.shimmer_logandstream_sd_data_file_records(f);
    }
    sdDataFileDroppedRecords(f) {
        return this.x.shimmer_logandstream_sd_data_file_dropped_records(f);
    }
    sdDataFileChannelCount(f) {
        return this.x.shimmer_logandstream_sd_data_file_channel_count(f);
    }
    sdDataFileChannelName(f, i) {
        return this.text(this.x.shimmer_logandstream_sd_data_file_channel_name(f, i));
    }
    sdDataFileChannelUnits(f, i) {
        return this.text(this.x.shimmer_logandstream_sd_data_file_channel_units(f, i));
    }
    sdDataFileChannelFormat(f, i) {
        return this.x.shimmer_logandstream_sd_data_file_channel_format(f, i);
    }
    sdDataFileNextEvent(f) {
        return this.x.shimmer_logandstream_sd_data_file_next_event(f);
    }
    sdDataFileEventText(f) {
        return this.text(this.x.shimmer_logandstream_sd_data_file_event_text(f));
    }
    sdDataFileEventValues(f) {
        return this.doublesOut(this.x.shimmer_logandstream_sd_data_file_event_values(f, this.scratch));
    }
    sdDataFileEventPacket(f) {
        return this.bytesOut(this.x.shimmer_logandstream_sd_data_file_event_packet(f, this.scratch));
    }
    sdDataFileButtonLogMode(f) {
        return this.x.shimmer_logandstream_sd_data_file_button_log_mode(f);
    }
    sdDataFileAudioMode(f) {
        return this.x.shimmer_logandstream_sd_data_file_audio_mode(f);
    }
    sdDataFileCalibrationWarningCount(f) {
        return this.x.shimmer_logandstream_sd_data_file_calibration_warning_count(f);
    }
    sdDataFileCalibrationWarningKey(f, i) {
        return this.text(this.x.shimmer_logandstream_sd_data_file_calibration_warning_key(f, i));
    }
    sdDataFileCalibrationWarning(f, i) {
        return this.text(this.x.shimmer_logandstream_sd_data_file_calibration_warning(f, i));
    }
    if820UpdateNew(image, firstChunk) {
        return this.withBytes(image, (ptr, len) => this.x.shimmer_logandstream_if820_update_new(ptr, len, firstChunk));
    }
    if820UpdateFree(u) {
        this.x.shimmer_logandstream_if820_update_free(u);
    }
    if820UpdateStart(u, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_start(u, BigInt(monotonicMs));
    }
    if820UpdateOpened(u, attempt, secure, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_opened(u, attempt, secure, BigInt(monotonicMs));
    }
    if820UpdateOpenFailed(u, attempt, why, transient, monotonicMs) {
        return this.withText(why, (w) => this.x.shimmer_logandstream_if820_update_open_failed(u, attempt, w, transient, BigInt(monotonicMs)));
    }
    if820UpdateWritten(u, id, ok, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_written(u, id, ok, BigInt(monotonicMs));
    }
    if820UpdateStatus(u, status, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_status(u, status, BigInt(monotonicMs));
    }
    if820UpdateLinkLost(u, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_link_lost(u, BigInt(monotonicMs));
    }
    if820UpdateCancel(u, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_cancel(u, BigInt(monotonicMs));
    }
    if820UpdateTick(u, monotonicMs) {
        return this.x.shimmer_logandstream_if820_update_tick(u, BigInt(monotonicMs));
    }
    if820UpdateNextDeadline(u) {
        return Number(this.x.shimmer_logandstream_if820_update_next_deadline(u));
    }
    if820UpdateNextStep(u) {
        return this.x.shimmer_logandstream_if820_update_next_step(u);
    }
    if820UpdateStepValues(u) {
        const ptr = this.x.shimmer_logandstream_if820_update_step_values(u, this.scratch);
        return ptr ? this.doublesOut(ptr) : new Float64Array(0);
    }
    if820UpdateStepBytes(u) {
        return this.bytesOut(this.x.shimmer_logandstream_if820_update_step_bytes(u, this.scratch));
    }
    if820UpdateStepText(u) {
        return this.text(this.x.shimmer_logandstream_if820_update_step_text(u));
    }
    if820Unsupported(p) {
        return this.text(this.x.shimmer_logandstream_if820_unsupported(p));
    }
    if820ModuleVersion(p, banner) {
        return this.withText(banner, (b) => this.text(this.x.shimmer_logandstream_if820_module_version(p, b)));
    }
    if820UpdateAvailable(banner, latest) {
        return this.withText(banner, (b) => this.withText(latest, (l) => this.x.shimmer_logandstream_if820_update_available(b, l)));
    }
    // --- Reconnecting after a lost link (ABI 33) ---------------------------------------------------
    reconnectorNew(nowMs) {
        return this.x.shimmer_logandstream_reconnector_new(BigInt(nowMs));
    }
    reconnectorNewWithPolicy(initialDelayMs, retryDelayMs, backoffFactor, maxDelayMs, attemptTimeoutMs, settleMs, maxAttempts, maxDurationMs, nowMs) {
        return this.x.shimmer_logandstream_reconnector_new_with_policy(BigInt(initialDelayMs), BigInt(retryDelayMs), backoffFactor, BigInt(maxDelayMs), BigInt(attemptTimeoutMs), BigInt(settleMs), BigInt(maxAttempts), BigInt(maxDurationMs), BigInt(nowMs));
    }
    reconnectorFree(r) {
        this.x.shimmer_logandstream_reconnector_free(r);
    }
    reconnectorNextDeadline(r) {
        return Number(this.x.shimmer_logandstream_reconnector_next_deadline(r));
    }
    reconnectorTick(r, nowMs) {
        return this.x.shimmer_logandstream_reconnector_tick(r, BigInt(nowMs));
    }
    reconnectorAttemptSucceeded(r, attempt, nowMs) {
        return this.x.shimmer_logandstream_reconnector_attempt_succeeded(r, attempt, BigInt(nowMs));
    }
    reconnectorAttemptFailed(r, attempt, nowMs) {
        return this.x.shimmer_logandstream_reconnector_attempt_failed(r, attempt, BigInt(nowMs));
    }
    reconnectorCancel(r) {
        return this.x.shimmer_logandstream_reconnector_cancel(r);
    }
    reconnectorNextAction(r) {
        return this.x.shimmer_logandstream_reconnector_next_action(r);
    }
    reconnectorActionValues(r) {
        const ptr = this.x.shimmer_logandstream_reconnector_action_values(r, this.scratch);
        return ptr ? this.doublesOut(ptr) : new Float64Array(0);
    }
    planStreamResume(streamingBefore, sdLoggingBefore, streamingAfter, sdLoggingAfter) {
        return this.x.shimmer_logandstream_plan_stream_resume(streamingBefore, sdLoggingBefore, streamingAfter, sdLoggingAfter);
    }
    // --- The dock protocol -----------------------------------------------------------------------
    dockNew() {
        return this.x.shimmer_logandstream_dock_new();
    }
    dockFree(d) {
        this.x.shimmer_logandstream_dock_free(d);
    }
    dockConnect(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_connect(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockReceive(d, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_dock_receive(d, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    dockTick(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_tick(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockLinkLost(d, reason, monotonicMs, wallMs) {
        return this.withText(reason, (r) => this.x.shimmer_logandstream_dock_link_lost(d, r, BigInt(monotonicMs), BigInt(wallMs)));
    }
    dockReadBattery(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_battery(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockReadRealTimeClock(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_real_time_clock(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockSetRealTimeClock(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_set_real_time_clock(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockReadConfiguration(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_configuration(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockWriteConfiguration(d, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_dock_write_configuration(d, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    dockSetClockWithConfiguration(d, on) {
        return this.x.shimmer_logandstream_dock_set_clock_with_configuration(d, on ? 1 : 0);
    }
    dockClockWithConfiguration(d) {
        return this.x.shimmer_logandstream_dock_clock_with_configuration(d);
    }
    dockReadExpansionBoardMemory(d, offset, length, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_expansion_board_memory(d, offset, length, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockWriteExpansionBoardMemory(d, offset, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_dock_write_expansion_board_memory(d, offset, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    dockReadBluetoothModuleVersion(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_bluetooth_module_version(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockStartFactoryTest(d, suite, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_start_factory_test(d, suite, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockReadClockSetTime(d, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_read_clock_set_time(d, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockClockSetTime(d) {
        return this.x.shimmer_logandstream_dock_clock_set_time(d);
    }
    dockWriteExpansionBoardId(d, offset, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_dock_write_expansion_board_id(d, offset, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    dockEnterBootloader(d, seconds, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_enter_bootloader(d, seconds, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockWriteExpansionBoard(d, boardId, revision, specialRevision, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_dock_write_expansion_board(d, boardId, revision, specialRevision, BigInt(monotonicMs), BigInt(wallMs));
    }
    dockState(d) {
        return this.x.shimmer_logandstream_dock_state(d);
    }
    dockNextDeadline(d) {
        return Number(this.x.shimmer_logandstream_dock_next_deadline(d));
    }
    dockMacAddress(d) {
        return this.text(this.x.shimmer_logandstream_dock_mac_address(d));
    }
    dockConfiguration(d) {
        return this.bytesOut(this.x.shimmer_logandstream_dock_configuration(d, this.scratch));
    }
    dockDevice(d, item) {
        return this.x.shimmer_logandstream_dock_device(d, item);
    }
    configNewFromDock(d) {
        return this.x.shimmer_logandstream_config_new_from_dock(d);
    }
    dockCalibrationCount(d) {
        return this.x.shimmer_logandstream_dock_calibration_count(d);
    }
    dockCalibrationSensorId(d, i) {
        return this.x.shimmer_logandstream_dock_calibration_sensor_id(d, i);
    }
    dockCalibrationRange(d, i) {
        return this.x.shimmer_logandstream_dock_calibration_range(d, i);
    }
    dockCalibrationSensorKey(d, i) {
        return this.text(this.x.shimmer_logandstream_dock_calibration_sensor_key(d, i));
    }
    dockCalibrationRangeLabel(d, i) {
        return this.text(this.x.shimmer_logandstream_dock_calibration_range_label(d, i));
    }
    dockCalibrationValues(d, i) {
        return this.doublesOut(this.x.shimmer_logandstream_dock_calibration_values(d, i, this.scratch));
    }
    dockCalibrationWarningCount(d) {
        return this.x.shimmer_logandstream_dock_calibration_warning_count(d);
    }
    dockCalibrationWarningKey(d, i) {
        return this.text(this.x.shimmer_logandstream_dock_calibration_warning_key(d, i));
    }
    dockCalibrationWarning(d, i) {
        return this.text(this.x.shimmer_logandstream_dock_calibration_warning(d, i));
    }
    dockConfigRewrittenRangeCount(d) {
        return this.x.shimmer_logandstream_dock_config_rewritten_range_count(d);
    }
    dockConfigRewrittenRangeStart(d, i) {
        return this.x.shimmer_logandstream_dock_config_rewritten_range_start(d, i);
    }
    dockConfigRewrittenRangeLength(d, i) {
        return this.x.shimmer_logandstream_dock_config_rewritten_range_length(d, i);
    }
    dockConfigRewrittenRangeMask(d, i) {
        return this.x.shimmer_logandstream_dock_config_rewritten_range_mask(d, i);
    }
    dockNextWrite(d) {
        return this.bytesOut(this.x.shimmer_logandstream_dock_next_write(d, this.scratch));
    }
    dockNextEvent(d) {
        return this.x.shimmer_logandstream_dock_next_event(d);
    }
    dockEventState(d) {
        return this.x.shimmer_logandstream_dock_event_state(d);
    }
    dockEventText(d) {
        return this.text(this.x.shimmer_logandstream_dock_event_text(d));
    }
    dockEventValues(d) {
        const ptr = this.x.shimmer_logandstream_dock_event_values(d, this.scratch);
        return ptr ? this.doublesOut(ptr) : new Float64Array(0);
    }
    dockEventBytes(d) {
        return this.bytesOut(this.x.shimmer_logandstream_dock_event_bytes(d, this.scratch));
    }
    dockNamesUnsupported(d) {
        return this.text(this.x.shimmer_logandstream_dock_names_unsupported(d));
    }
    dockReadNames(d, record) {
        return this.withBytes(record, (ptr, len) => this.x.shimmer_logandstream_dock_read_names(d, ptr, len));
    }
    dockNames(d, field) {
        return this.text(this.x.shimmer_logandstream_dock_names(d, field));
    }
    dockNamesProblem(d) {
        return this.text(this.x.shimmer_logandstream_dock_names_problem(d));
    }
    dockBuildNames(d, btClassic, ble, usbProduct, usbManufacturer) {
        return this.withText(btClassic, (c) => this.withText(ble, (b) => this.withText(usbProduct, (u) => this.withText(usbManufacturer, (m) => this.bytesOut(this.x.shimmer_logandstream_dock_build_names(d, c, b, u, m, this.scratch))))));
    }
    dockNameLimit(d, field) {
        return this.x.shimmer_logandstream_dock_name_limit(d, field);
    }
    dockNameProblem(d, field, text) {
        return this.withText(text, (t) => this.text(this.x.shimmer_logandstream_dock_name_problem(d, field, t)));
    }
    dockNamePreview(d, field, text) {
        return this.withText(text, (t) => this.text(this.x.shimmer_logandstream_dock_name_preview(d, field, t)));
    }
    dockStockName(d, field) {
        return this.text(this.x.shimmer_logandstream_dock_stock_name(d, field));
    }
    // --- A multi-slot dock's own protocol ----------------------------------------------------------
    smartDockNew() {
        return this.x.shimmer_logandstream_smart_dock_new();
    }
    smartDockFree(b) {
        this.x.shimmer_logandstream_smart_dock_free(b);
    }
    smartDockConnect(b, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_connect(b, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockReceive(b, data, monotonicMs, wallMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_smart_dock_receive(b, ptr, len, BigInt(monotonicMs), BigInt(wallMs)));
    }
    smartDockTick(b, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_tick(b, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockLinkLost(b, reason, monotonicMs, wallMs) {
        return this.withText(reason, (r) => this.x.shimmer_logandstream_smart_dock_link_lost(b, r, BigInt(monotonicMs), BigInt(wallMs)));
    }
    smartDockReadOccupancy(b, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_read_occupancy(b, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockReadActiveSlot(b, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_read_active_slot(b, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockSelectSlot(b, slot, access, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_select_slot(b, slot, access, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockDisconnectAllSlots(b, monotonicMs, wallMs) {
        return this.x.shimmer_logandstream_smart_dock_disconnect_all_slots(b, BigInt(monotonicMs), BigInt(wallMs));
    }
    smartDockState(b) {
        return this.x.shimmer_logandstream_smart_dock_state(b);
    }
    smartDockNextDeadline(b) {
        return Number(this.x.shimmer_logandstream_smart_dock_next_deadline(b));
    }
    smartDockBase(b, item) {
        return this.x.shimmer_logandstream_smart_dock_base(b, item);
    }
    smartDockSlotCount(b) {
        return this.x.shimmer_logandstream_smart_dock_slot_count(b);
    }
    smartDockNextWrite(b) {
        return this.bytesOut(this.x.shimmer_logandstream_smart_dock_next_write(b, this.scratch));
    }
    smartDockNextEvent(b) {
        return this.x.shimmer_logandstream_smart_dock_next_event(b);
    }
    smartDockEventState(b) {
        return this.x.shimmer_logandstream_smart_dock_event_state(b);
    }
    smartDockEventText(b) {
        return this.text(this.x.shimmer_logandstream_smart_dock_event_text(b));
    }
    smartDockEventValues(b) {
        const ptr = this.x.shimmer_logandstream_smart_dock_event_values(b, this.scratch);
        return ptr ? this.doublesOut(ptr) : new Float64Array(0);
    }
    // --- SD sessions ---------------------------------------------------------------------------
    sdSessionNew() {
        return this.x.shimmer_logandstream_sd_session_new();
    }
    sdSessionFree(s) {
        this.x.shimmer_logandstream_sd_session_free(s);
    }
    sdSessionChooseFiles(s, names) {
        return this.withText(names, (t) => this.x.shimmer_logandstream_sd_session_choose_files(s, t));
    }
    sdSessionFileName(s, i) {
        return this.text(this.x.shimmer_logandstream_sd_session_file_name(s, i));
    }
    sdSessionRefusal(s) {
        return this.text(this.x.shimmer_logandstream_sd_session_refusal(s));
    }
    sdSessionStartFile(s, name) {
        return this.withText(name, (t) => this.x.shimmer_logandstream_sd_session_start_file(s, t));
    }
    sdSessionReceive(s, data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_sd_session_receive(s, ptr, len));
    }
    sdSessionFinishFile(s) {
        return this.x.shimmer_logandstream_sd_session_finish_file(s);
    }
    sdSessionFinish(s) {
        return this.x.shimmer_logandstream_sd_session_finish(s);
    }
    sdSessionSamplingRate(s) {
        return this.x.shimmer_logandstream_sd_session_sampling_rate(s);
    }
    sdSessionRecords(s) {
        return this.x.shimmer_logandstream_sd_session_records(s);
    }
    sdSessionDroppedRecords(s) {
        return this.x.shimmer_logandstream_sd_session_dropped_records(s);
    }
    sdSessionChannelCount(s) {
        return this.x.shimmer_logandstream_sd_session_channel_count(s);
    }
    sdSessionChannelName(s, i) {
        return this.text(this.x.shimmer_logandstream_sd_session_channel_name(s, i));
    }
    sdSessionChannelUnits(s, i) {
        return this.text(this.x.shimmer_logandstream_sd_session_channel_units(s, i));
    }
    sdSessionChannelFormat(s, i) {
        return this.x.shimmer_logandstream_sd_session_channel_format(s, i);
    }
    sdSessionNextEvent(s) {
        return this.x.shimmer_logandstream_sd_session_next_event(s);
    }
    sdSessionEventText(s) {
        return this.text(this.x.shimmer_logandstream_sd_session_event_text(s));
    }
    sdSessionEventValues(s) {
        return this.doublesOut(this.x.shimmer_logandstream_sd_session_event_values(s, this.scratch));
    }
    sdSessionEventPacket(s) {
        return this.bytesOut(this.x.shimmer_logandstream_sd_session_event_packet(s, this.scratch));
    }
    sdSessionButtonLogMode(s) {
        return this.x.shimmer_logandstream_sd_session_button_log_mode(s);
    }
    sdSessionAudioMode(s) {
        return this.x.shimmer_logandstream_sd_session_audio_mode(s);
    }
    // --- The factory test report -----------------------------------------------------------------
    factoryTestReportParse(text) {
        return this.withText(text, (t) => this.x.shimmer_logandstream_factory_test_report_parse(t));
    }
    factoryTestReportFree(r) {
        this.x.shimmer_logandstream_factory_test_report_free(r);
    }
    factoryTestReportRecordCount(r) {
        return this.x.shimmer_logandstream_factory_test_report_record_count(r);
    }
    factoryTestReportFieldCount(r, record) {
        return this.x.shimmer_logandstream_factory_test_report_field_count(r, record);
    }
    factoryTestReportFieldKey(r, record, i) {
        return this.text(this.x.shimmer_logandstream_factory_test_report_field_key(r, record, i));
    }
    factoryTestReportFieldNumber(r, record, i) {
        return this.x.shimmer_logandstream_factory_test_report_field_number(r, record, i);
    }
    factoryTestReportFieldText(r, record, i) {
        return this.text(this.x.shimmer_logandstream_factory_test_report_field_text(r, record, i));
    }
    factoryTestReportFailedCount(r) {
        return this.x.shimmer_logandstream_factory_test_report_failed_count(r);
    }
    factoryTestReportFailedNumber(r, i) {
        return this.x.shimmer_logandstream_factory_test_report_failed_number(r, i);
    }
    factoryTestReportFailedTest(r, i) {
        return this.text(this.x.shimmer_logandstream_factory_test_report_failed_test(r, i));
    }
    // --- A Verisense on one link, its firmware update, its calibration blob and its report ------
    verisenseSessionNew() {
        return this.x.shimmer_logandstream_verisense_session_new();
    }
    verisenseSessionFree(s) {
        this.x.shimmer_logandstream_verisense_session_free(s);
    }
    verisenseSessionConnect(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_connect(s, BigInt(monotonicMs));
    }
    verisenseSessionReceive(s, data, monotonicMs) {
        return this.withBytes(data, (dataPtr, dataLen) => this.x.shimmer_logandstream_verisense_session_receive(s, dataPtr, dataLen, BigInt(monotonicMs)));
    }
    verisenseSessionTick(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_tick(s, BigInt(monotonicMs));
    }
    verisenseSessionLinkLost(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_link_lost(s, BigInt(monotonicMs));
    }
    verisenseSessionStartStreaming(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_start_streaming(s, BigInt(monotonicMs));
    }
    verisenseSessionStopStreaming(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_stop_streaming(s, BigInt(monotonicMs));
    }
    verisenseSessionWriteOperationalConfig(s, data, monotonicMs) {
        return this.withBytes(data, (dataPtr, dataLen) => this.x.shimmer_logandstream_verisense_session_write_operational_config(s, dataPtr, dataLen, BigInt(monotonicMs)));
    }
    verisenseSessionSync(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_sync(s, BigInt(monotonicMs));
    }
    verisenseSessionState(s) {
        return this.x.shimmer_logandstream_verisense_session_state(s);
    }
    verisenseSessionNextDeadline(s) {
        return Number(this.x.shimmer_logandstream_verisense_session_next_deadline(s));
    }
    verisenseSessionProductionFieldCount(s) {
        return this.x.shimmer_logandstream_verisense_session_production_field_count(s);
    }
    verisenseSessionProductionFieldKey(s, i) {
        return this.text(this.x.shimmer_logandstream_verisense_session_production_field_key(s, i));
    }
    verisenseSessionProductionFieldNumber(s, i) {
        return this.x.shimmer_logandstream_verisense_session_production_field_number(s, i);
    }
    verisenseSessionProductionFieldText(s, i) {
        return this.text(this.x.shimmer_logandstream_verisense_session_production_field_text(s, i));
    }
    verisenseSessionOperational(s) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_session_operational(s, this.scratch));
    }
    verisenseSessionNextWrite(s) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_session_next_write(s, this.scratch));
    }
    verisenseSessionWriteWithResponse(s) {
        return this.x.shimmer_logandstream_verisense_session_write_with_response(s);
    }
    verisenseSessionNextEvent(s) {
        return this.x.shimmer_logandstream_verisense_session_next_event(s);
    }
    verisenseSessionEventState(s) {
        return this.x.shimmer_logandstream_verisense_session_event_state(s);
    }
    verisenseSessionEventText(s) {
        return this.text(this.x.shimmer_logandstream_verisense_session_event_text(s));
    }
    verisenseSessionEventValues(s) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_session_event_values(s, this.scratch));
    }
    verisenseSessionEventBytes(s) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_session_event_bytes(s, this.scratch));
    }
    verisenseSessionReadCalibration(s, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_read_calibration(s, BigInt(monotonicMs));
    }
    verisenseSessionWriteCalibration(s, data, monotonicMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_verisense_session_write_calibration(s, ptr, len, BigInt(monotonicMs)));
    }
    verisenseSessionMax86xxxLedTest(s, start, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_max86xxx_led_test(s, start ? 1 : 0, BigInt(monotonicMs));
    }
    verisenseSessionDebugCommand(s, command, arg0, arg1, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_debug_command(s, command, arg0, arg1, BigInt(monotonicMs));
    }
    verisenseSessionRunFactoryTestReport(s, hardwareMajor, hardwareMinor, hardwareInternal, suite, quietMs, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_session_run_factory_test_report(s, hardwareMajor, hardwareMinor, hardwareInternal, suite, BigInt(quietMs), BigInt(monotonicMs));
    }
    verisenseConnectRetryNew(retries) {
        return this.x.shimmer_logandstream_verisense_connect_retry_new(retries);
    }
    verisenseConnectRetryFree(r) {
        this.x.shimmer_logandstream_verisense_connect_retry_free(r);
    }
    verisenseConnectRetryBegin(r) {
        return this.x.shimmer_logandstream_verisense_connect_retry_begin(r);
    }
    verisenseConnectRetryCancel(r) {
        return this.x.shimmer_logandstream_verisense_connect_retry_cancel(r);
    }
    verisenseConnectRetryFailed(r, cause) {
        return this.x.shimmer_logandstream_verisense_connect_retry_failed(r, cause);
    }
    verisenseConnectRetryAgain(r) {
        return this.x.shimmer_logandstream_verisense_connect_retry_again(r);
    }
    verisenseConnectRetryReason(r) {
        return this.text(this.x.shimmer_logandstream_verisense_connect_retry_reason(r));
    }
    verisenseDfuNew(transport, writeSize, packetGapMs, init, image, pingId, objectAttempts, requestTimeoutMs) {
        return this.withBytes(init, (initPtr, initLen) => this.withBytes(image, (imagePtr, imageLen) => this.x.shimmer_logandstream_verisense_dfu_new(transport, writeSize, packetGapMs, initPtr, initLen, imagePtr, imageLen, pingId, objectAttempts, requestTimeoutMs)));
    }
    verisenseDfuNewButtonless() {
        return this.x.shimmer_logandstream_verisense_dfu_new_buttonless();
    }
    verisenseDfuFree(d) {
        this.x.shimmer_logandstream_verisense_dfu_free(d);
    }
    verisenseDfuStart(d, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_dfu_start(d, BigInt(monotonicMs));
    }
    verisenseDfuReceived(d, data, monotonicMs) {
        return this.withBytes(data, (dataPtr, dataLen) => this.x.shimmer_logandstream_verisense_dfu_received(d, dataPtr, dataLen, BigInt(monotonicMs)));
    }
    verisenseDfuWritten(d, id, ok, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_dfu_written(d, id, ok, BigInt(monotonicMs));
    }
    verisenseDfuLinkLost(d, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_dfu_link_lost(d, BigInt(monotonicMs));
    }
    verisenseDfuCancel(d, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_dfu_cancel(d, BigInt(monotonicMs));
    }
    verisenseDfuTick(d, monotonicMs) {
        return this.x.shimmer_logandstream_verisense_dfu_tick(d, BigInt(monotonicMs));
    }
    verisenseDfuNextDeadline(d) {
        return Number(this.x.shimmer_logandstream_verisense_dfu_next_deadline(d));
    }
    verisenseDfuWriteSize(d) {
        return this.x.shimmer_logandstream_verisense_dfu_write_size(d);
    }
    verisenseDfuNextStep(d) {
        return this.x.shimmer_logandstream_verisense_dfu_next_step(d);
    }
    verisenseDfuStepValues(d) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_dfu_step_values(d, this.scratch));
    }
    verisenseDfuStepBytes(d) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_dfu_step_bytes(d, this.scratch));
    }
    verisenseDfuStepText(d) {
        return this.text(this.x.shimmer_logandstream_verisense_dfu_step_text(d));
    }
    verisenseDfuAttemptsNew(stage, total) {
        return this.x.shimmer_logandstream_verisense_dfu_attempts_new(stage, total);
    }
    verisenseDfuAttemptsFree(a) {
        this.x.shimmer_logandstream_verisense_dfu_attempts_free(a);
    }
    verisenseDfuAttemptsTotal(a) {
        return this.x.shimmer_logandstream_verisense_dfu_attempts_total(a);
    }
    verisenseDfuAttemptsAttempt(a) {
        return this.x.shimmer_logandstream_verisense_dfu_attempts_attempt(a);
    }
    verisenseDfuAttemptsFailed(a, complete, cancelled, transient) {
        return this.x.shimmer_logandstream_verisense_dfu_attempts_failed(a, complete, cancelled, transient);
    }
    verisenseDfuAttemptsStatus(a) {
        return this.text(this.x.shimmer_logandstream_verisense_dfu_attempts_status(a));
    }
    verisenseUsbDfuRefused(header) {
        return this.x.shimmer_logandstream_verisense_usb_dfu_refused(header);
    }
    verisenseCalibrationNew() {
        return this.x.shimmer_logandstream_verisense_calibration_new();
    }
    verisenseCalibrationFree(c) {
        this.x.shimmer_logandstream_verisense_calibration_free(c);
    }
    verisenseCalibrationParse(c, data) {
        return this.withBytes(data, (dataPtr, dataLen) => this.x.shimmer_logandstream_verisense_calibration_parse(c, dataPtr, dataLen));
    }
    verisenseCalibrationSeed(c, hardwareMajor, hardwareMinor, firmwareMajor, firmwareMinor, firmwareInternal) {
        return this.x.shimmer_logandstream_verisense_calibration_seed(c, hardwareMajor, hardwareMinor, firmwareMajor, firmwareMinor, firmwareInternal);
    }
    verisenseCalibrationRefusal(c) {
        return this.text(this.x.shimmer_logandstream_verisense_calibration_refusal(c));
    }
    verisenseCalibrationBytes(c) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_calibration_bytes(c, this.scratch));
    }
    verisenseCalibrationValues(c) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_calibration_values(c, this.scratch));
    }
    verisenseCalibrationBlockCount(c) {
        return this.x.shimmer_logandstream_verisense_calibration_block_count(c);
    }
    verisenseCalibrationBlockValues(c, i) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_calibration_block_values(c, i, this.scratch));
    }
    verisenseCalibrationBlockData(c, i) {
        return this.bytesOut(this.x.shimmer_logandstream_verisense_calibration_block_data(c, i, this.scratch));
    }
    verisenseCalibrationImu(c, sensorId, range) {
        return this.doublesOut(this.x.shimmer_logandstream_verisense_calibration_imu(c, sensorId, range, this.scratch));
    }
    verisenseCalibrationCrc(data) {
        return this.withBytes(data, (dataPtr, dataLen) => this.x.shimmer_logandstream_verisense_calibration_crc(dataPtr, dataLen));
    }
    verisenseCalibrationSensorCount(hardwareMajor, hardwareMinor) {
        return this.x.shimmer_logandstream_verisense_calibration_sensor_count(hardwareMajor, hardwareMinor);
    }
    verisenseCalibrationSensor(hardwareMajor, hardwareMinor, i) {
        return this.x.shimmer_logandstream_verisense_calibration_sensor(hardwareMajor, hardwareMinor, i);
    }
    verisenseCalibrationFirmwareHasBlob(firmwareMajor, firmwareMinor, firmwareInternal) {
        return this.x.shimmer_logandstream_verisense_calibration_firmware_has_blob(firmwareMajor, firmwareMinor, firmwareInternal);
    }
    verisenseStreamSetCalibration(s, c) {
        return this.x.shimmer_logandstream_verisense_stream_set_calibration(s, c);
    }
    verisenseFilesSetCalibration(f, c) {
        return this.x.shimmer_logandstream_verisense_files_set_calibration(f, c);
    }
    verisenseFactoryTestReportParse(text) {
        return this.withText(text, (textPtr) => this.x.shimmer_logandstream_verisense_factory_test_report_parse(textPtr));
    }
    // --- The files written beside a data file ----------------------------------------------------
    eventFileParse(data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_event_file_parse(ptr, len));
    }
    audioWavHeaderParse(data, fileLength) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_audio_wav_header_parse(ptr, len, BigInt(fileLength)));
    }
    audioFingerprintFileParse(data) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_audio_fingerprint_file_parse(ptr, len));
    }
    fileRecordsFree(r) {
        this.x.shimmer_logandstream_file_records_free(r);
    }
    fileRecordsRefusal(r) {
        return this.text(this.x.shimmer_logandstream_file_records_refusal(r));
    }
    fileRecordsRecordCount(r) {
        return this.x.shimmer_logandstream_file_records_record_count(r);
    }
    fileRecordsFieldCount(r, record) {
        return this.x.shimmer_logandstream_file_records_field_count(r, record);
    }
    fileRecordsFieldKey(r, record, i) {
        return this.text(this.x.shimmer_logandstream_file_records_field_key(r, record, i));
    }
    fileRecordsFieldNumber(r, record, i) {
        return this.x.shimmer_logandstream_file_records_field_number(r, record, i);
    }
    fileRecordsFieldText(r, record, i) {
        return this.text(this.x.shimmer_logandstream_file_records_field_text(r, record, i));
    }
    // --- A Verisense host's utilities ------------------------------------------------------------
    verisensePairingPin(m, uniqueId) {
        return this.withText(uniqueId, (id) => this.text(this.x.shimmer_logandstream_verisense_pairing_pin(m, id)));
    }
    verisenseDefaultPasskey(passkeyId) {
        return this.withText(passkeyId, (id) => this.text(this.x.shimmer_logandstream_verisense_default_passkey(id)));
    }
    verisenseAdvertisedNamePart(m, name, part) {
        return this.withText(name, (n) => this.text(this.x.shimmer_logandstream_verisense_advertised_name_part(m, n, part)));
    }
    verisenseBuildAdvertisedName(m, prefix, passkeyId, uniqueId) {
        return this.withText(prefix, (a) => this.withText(passkeyId, (b) => this.withText(uniqueId, (c) => this.text(this.x.shimmer_logandstream_verisense_build_advertised_name(m, a, b, c)))));
    }
    verisenseMacIdFromName(m, name) {
        return this.withText(name, (n) => this.text(this.x.shimmer_logandstream_verisense_mac_id_from_name(m, n)));
    }
    verisenseDeviceFileTag(m, idOrName) {
        return this.withText(idOrName, (n) => this.text(this.x.shimmer_logandstream_verisense_device_file_tag(m, n)));
    }
    verisenseBinaryFileName(m, uploadTimeMs, firstPayloadIndex) {
        return this.text(this.x.shimmer_logandstream_verisense_binary_file_name(m, BigInt(uploadTimeMs), firstPayloadIndex));
    }
    verisenseCalibrationFileName(m, readTimeMs, calibrationCrc) {
        return this.text(this.x.shimmer_logandstream_verisense_calibration_file_name(m, BigInt(readTimeMs), calibrationCrc));
    }
    verisenseParsedCsvFileName(m, startTimeMs, dataSource, firstPayloadIndex) {
        return this.withText(dataSource, (source) => this.text(this.x.shimmer_logandstream_verisense_parsed_csv_file_name(m, BigInt(startTimeMs), source, firstPayloadIndex)));
    }
    verisenseSensorFolder(m, trialId, participantId, sensorUniqueId, i) {
        return this.withText(trialId, (a) => this.withText(participantId, (b) => this.withText(sensorUniqueId, (c) => this.text(this.x.shimmer_logandstream_verisense_sensor_folder(m, a, b, c, i)))));
    }
    verisenseDuplicateFileName(m, fileName, duplicateIndex) {
        return this.withText(fileName, (n) => this.text(this.x.shimmer_logandstream_verisense_duplicate_file_name(m, n, duplicateIndex)));
    }
    verisenseNextAvailableFileName(m, fileName, existing) {
        return this.withText(fileName, (n) => this.withBytes(existing, (ptr, len) => this.text(this.x.shimmer_logandstream_verisense_next_available_file_name(m, n, ptr, len))));
    }
    verisenseChargerStatusText(hardwareMajor, hardwareMinor, hardwareInternal, statusValue) {
        return this.text(this.x.shimmer_logandstream_verisense_charger_status_text(hardwareMajor, hardwareMinor, hardwareInternal, statusValue));
    }
    verisenseFirmwareVersionText(m, major, minor, internal) {
        return this.text(this.x.shimmer_logandstream_verisense_firmware_version_text(m, major, minor, internal));
    }
    // --- The recorded sensor (ABI 25) --------------------------------------------------------------
    recordedNew() {
        return this.x.shimmer_logandstream_recorded_new();
    }
    recordedFree(r) {
        this.x.shimmer_logandstream_recorded_free(r);
    }
    recordedAddTrace(r, text) {
        return this.withText(text, (t) => this.x.shimmer_logandstream_recorded_add_trace(r, t));
    }
    recordedAnswers(r) {
        return this.x.shimmer_logandstream_recorded_answers(r);
    }
    recordedSetOption(r, option, value) {
        return this.x.shimmer_logandstream_recorded_set_option(r, option, BigInt(value));
    }
    recordedSetVersionAfterUpdate(r, text) {
        return this.withText(text, (t) => this.x.shimmer_logandstream_recorded_set_version_after_update(r, t));
    }
    recordedOpen(r, monotonicMs) {
        return this.x.shimmer_logandstream_recorded_open(r, BigInt(monotonicMs));
    }
    recordedIsOpen(r) {
        return this.x.shimmer_logandstream_recorded_is_open(r);
    }
    recordedWrite(r, data, monotonicMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_recorded_write(r, ptr, len, BigInt(monotonicMs)));
    }
    recordedSent(r, id) {
        return this.x.shimmer_logandstream_recorded_sent(r, id);
    }
    recordedClose(r) {
        return this.x.shimmer_logandstream_recorded_close(r);
    }
    recordedDrop(r, reason) {
        return this.withText(reason, (t) => this.x.shimmer_logandstream_recorded_drop(r, t));
    }
    recordedHold(r, prefix) {
        return this.withBytes(prefix, (ptr, len) => this.x.shimmer_logandstream_recorded_hold(r, ptr, len)) >>> 0;
    }
    recordedHeld(r, hold) {
        return this.x.shimmer_logandstream_recorded_held(r, hold) >>> 0;
    }
    recordedRelease(r, hold, monotonicMs) {
        return this.x.shimmer_logandstream_recorded_release(r, hold, BigInt(monotonicMs));
    }
    recordedFailNext(r, prefix, reply) {
        return this.withBytes(prefix, (p, pl) => this.withBytes(reply, (q, ql) => this.x.shimmer_logandstream_recorded_fail_next(r, p, pl, q, ql)));
    }
    recordedPush(r, data, monotonicMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_recorded_push(r, ptr, len, BigInt(monotonicMs)));
    }
    recordedUpdateOpen(r, monotonicMs) {
        return this.x.shimmer_logandstream_recorded_update_open(r, BigInt(monotonicMs));
    }
    recordedUpdateReconnect(r, monotonicMs) {
        return this.x.shimmer_logandstream_recorded_update_reconnect(r, BigInt(monotonicMs));
    }
    recordedUpdateWrite(r, toData, data, monotonicMs) {
        return this.withBytes(data, (ptr, len) => this.x.shimmer_logandstream_recorded_update_write(r, toData, ptr, len, BigInt(monotonicMs)));
    }
    recordedUpdateClose(r) {
        return this.x.shimmer_logandstream_recorded_update_close(r);
    }
    recordedNextAction(r) {
        return this.x.shimmer_logandstream_recorded_next_action(r);
    }
    recordedActionId(r) {
        return this.x.shimmer_logandstream_recorded_action_id(r) >>> 0;
    }
    recordedActionAfterMs(r) {
        return Number(this.x.shimmer_logandstream_recorded_action_after_ms(r));
    }
    recordedActionBytes(r) {
        return this.bytesOut(this.x.shimmer_logandstream_recorded_action_bytes(r, this.scratch));
    }
    recordedActionText(r) {
        return this.text(this.x.shimmer_logandstream_recorded_action_text(r));
    }
    recordedActionStatus(r) {
        return this.x.shimmer_logandstream_recorded_action_status(r);
    }
    // --- Memory. Views are made afresh each time: the memory can grow during a call. ------------
    /** A copy of the bytes at `ptr`, as long as the length the call wrote to `scratch`; null for NULL. */
    bytesOut(ptr) {
        if (!ptr)
            return null;
        const p = ptr >>> 0;
        const len = new DataView(this.x.memory.buffer).getUint32(this.scratch, true);
        return new Uint8Array(this.x.memory.buffer).slice(p, p + len);
    }
    /** A copy of the doubles at `ptr`, as many as the count the call wrote to `scratch`. */
    doublesOut(ptr) {
        if (!ptr)
            return new Float64Array(0);
        const p = ptr >>> 0;
        const view = new DataView(this.x.memory.buffer);
        const count = view.getUint32(this.scratch, true);
        const out = new Float64Array(count);
        for (let i = 0; i < count; i++)
            out[i] = view.getFloat64(p + 8 * i, true);
        return out;
    }
    /** The NUL-terminated UTF-8 string at `ptr`, or null for NULL. */
    text(ptr) {
        if (!ptr)
            return null;
        const p = ptr >>> 0;
        const m = new Uint8Array(this.x.memory.buffer);
        let end = p;
        while (end < m.length && m[end] !== 0)
            end++;
        return decoder.decode(m.subarray(p, end));
    }
    /** Copies `data` into the module, runs `f` with its address and length, and frees it. */
    withBytes(data, f) {
        if (data.length > 0xffffffff)
            throw new RangeError("buffer exceeds 4 GiB WASM address space");
        const ptr = this.x.shimmer_logandstream_buffer_alloc(data.length) >>> 0;
        try {
            if (!ptr)
                throw new Error("WASM buffer allocation failed");
            new Uint8Array(this.x.memory.buffer).set(data, ptr);
            return f(ptr, data.length);
        }
        finally {
            if (ptr)
                this.x.shimmer_logandstream_buffer_free(ptr, data.length);
        }
    }
    /** As `withBytes`, for a string passed NUL-terminated. */
    withText(text, f) {
        return this.withBytes(encoder.encode(text + "\0"), (ptr) => f(ptr));
    }
    /** `len` zeroed bytes in the module, aligned for a double or an int64, for `f`; freed after. */
    withBuffer(len, f) {
        return this.withBytes(new Uint8Array(len + 7), (ptr) => f(Math.ceil(ptr / 8) * 8));
    }
    /** As `withBytes`, for doubles: `f` gets their address. */
    withDoubles(values, f) {
        return this.withBuffer(8 * values.length, (ptr) => {
            const view = new DataView(this.x.memory.buffer);
            for (let i = 0; i < values.length; i++)
                view.setFloat64(ptr + 8 * i, values[i], true);
            return f(ptr);
        });
    }
}
//# sourceMappingURL=wasm.js.map