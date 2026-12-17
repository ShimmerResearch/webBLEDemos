/**
 * The Shimmer LogAndStream protocol (every LogAndStream release on a Shimmer3 or Shimmer3R) and the
 * device model behind it, from the shimmer-logandstream library: the one implementation every
 * platform uses. This is what every platform shares; the engine and the links are the platform's.
 *
 *     import { loadWasm } from "@shimmerresearch/logandstream/wasm";   // or new LogAndStream(core)
 *     const lib = await loadWasm(fetch("shimmer_logandstream.wasm"));
 *     const p = lib.protocol();
 *     let out = p.connect();                 // once the link is open
 *     out = p.receive(notification);         // every chunk of bytes from the device
 *     out = p.tick();                        // when p.nextDeadline is due
 *     // out.writes: send each to the device, in order; out.events: states, samples, errors
 *
 * The engine is a `Core`: in a browser or Node, `WasmCore`, the core built as WebAssembly, from the
 * package's `/wasm`. The transport is the host's. `ShimmerSession` drives the protocol over a `Link`,
 * as bindings/HOST.md defines a link: the web's are `BleLink` (Web Bluetooth) and `SerialLink` (Web
 * Serial, for Bluetooth Classic), from the package's `/web`; `TraceSensor` answers from a recorded
 * session. `ReconnectingSession` keeps one device connected across lost links, a new session on a
 * new link each time, timed by the library's `Reconnector` (C ABI 33), and puts back the stream as
 * `planStreamResume` says. The files the same firmware logs to its SD card are read by `SdDataFile`, as Consensys
 * imports them; a file it does not read (one logged with SD sync, for one) throws `SdDataFileError`.
 * A logging session's files are read as one recording by `SdSession`. The factory test's report is
 * read test by test by `LogAndStream.parseFactoryTestReport`. The files the firmware writes beside
 * a data file (the event file, the audio WAV and fingerprint) are read by
 * `LogAndStream.parseEventFile`, `parseAudioWavHeader` and `parseAudioFingerprintFile`.
 * A device's configuration is edited with `Configuration`, as the Java driver changes it: a
 * connected device's from `LogAndStreamProtocol.editConfiguration()`, then written with
 * `writeConfiguration`.
 *
 * A Shimmer3R's USB-C port, and a Shimmer3 in its dock, speak the dock protocol: `DockProtocol`
 * (`LogAndStream.dock()`), which `DockSession` drives over a serial port's link (`UsbSerialLink`,
 * from the package's `/web`, in a browser). A multi-slot dock, a Base6 or a Base15, has a command
 * port of its own: `SmartDockProtocol` (`LogAndStream.smartDock()`, run by `SmartDockSession`)
 * selects a slot, whose Shimmer is then a `DockSession`'s on the base's other port.
 *
 * A Verisense speaks its own protocol over BLE: `VerisenseMessages` builds its requests, joins the
 * messages it sends from its notifications, and reads their payloads as named fields;
 * `VerisenseOperationalConfig` edits its operational configuration. Its data is decoded into
 * `VerisenseDataBlock`s of samples: streamed, by `VerisenseDataStream`; logged, in the files
 * `LogAndStream.readVerisenseFile` reads. `VerisenseSession` runs one on a link, and
 * `VerisenseUtilities` (`LogAndStream.verisenseUtilities`) does what a host does around one: its
 * advertised name, its pairing PIN, the names of the files it syncs.
 */
export { ABI_VERSION } from "./core.js";
export { LogAndStream } from "./library.js";
export { Configuration } from "./configuration.js";
export { LogAndStreamProtocol } from "./protocol.js";
export { DockProtocol, EXPANSION_BOARD_MEMORY_SIZE, NAME_RECORD_OFFSET, NAME_RECORD_SIZE } from "./dock.js";
export { DockSession } from "./dockSession.js";
export { SETTLE_WITHOUT_SD_CARD_MS, SETTLE_WITH_SD_CARD_MS, SmartDockProtocol } from "./smartDock.js";
export { SmartDockSession } from "./smartDockSession.js";
export { SdDataFile, SdDataFileError } from "./sdDataFile.js";
export { SdSession } from "./sdSession.js";
export {} from "./factoryTestReport.js";
export {} from "./fileRecords.js";
export { If820Update } from "./if820Update.js";
export { DEFAULT_RECONNECT_POLICY, Reconnector, planStreamResume, } from "./reconnect.js";
export { ReconnectingSession, } from "./reconnectingSession.js";
export { IF820_UPDATE_GATT, SHIMMER3R_GATT, SHIMMER3_GATT, SHIMMER_NAME_PREFIXES, UpdateChannelError, isShimmer, matchesShimmerName, shownShimmerName, } from "./link.js";
export { RawByteLines, formatHexLine, tapLink, } from "./linkTap.js";
export { GattLink, whenGattIdle, } from "./gatt.js";
export { ShimmerSession, } from "./session.js";
export { RecordedSensor, TraceSensor, } from "./traceSensor.js";
export { VerisenseDataStream, VerisenseMessages, VerisenseOperationalConfig, VerisensePayloadKind, VerisenseRequest, } from "./verisense.js";
export { VERISENSE_CONNECT_RETRIES, VERISENSE_PAYLOAD_CRC_CHECK_MOST, VERISENSE_REPORT_QUIET_MIN_MS, VERISENSE_REPORT_QUIET_MS, VerisenseCause, VerisenseConnectRetry, VerisenseDebugCommand, VerisenseOperation, VerisensePpgLedTestFailure, VerisenseSession, VerisenseSessionRequest, verisenseDebugCommandName, verisenseOperationName, verisensePpgLedTestFailureName, } from "./verisenseSession.js";
export { VerisenseUtilities } from "./verisenseUtilities.js";
export { VERISENSE_DFU_ATTEMPTS, VERISENSE_DFU_BLE_PACKET_GAP_MS, VERISENSE_DFU_RETRY_DELAY_MS, VerisenseDfu, VerisenseDfuAttempts, } from "./verisenseDfu.js";
export { VerisenseCalibration, VerisenseCalibrationSensor, } from "./verisenseCalibration.js";
export { BaseOutcome, BaseRequest, ButtonLogging, ButtonMode, CalibrationSource, DockOutcome, DockRequest, EventType, FactoryTestOutcome, FactoryTestVerdict, Format, NameField, SdCommand, SlotAccess, State, TimelineSource, monotonicMs, nameOf, wallMs, } from "./types.js";
//# sourceMappingURL=index.js.map