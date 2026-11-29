/**
 * SDK version, exported so consumers (e.g. the webBLEDemos pages, which vendor
 * the built bundle) can log which build they are actually running — a stale
 * vendored copy is otherwise indistinguishable from a firmware fault.
 *
 * Kept in sync with package.json by tests/core/version.test.ts, and stamped
 * from it by the Bump step in cut-release.yml — the release bumps this file
 * as well as package.json, so a published bundle reports its own version.
 */
declare const SDK_VERSION = "0.5.29";

/**
 * Discriminated kind tag for a data field in an ObjectCluster.
 */
type FieldKind = 'raw' | 'cal' | null;
/**
 * A single named field stored inside an ObjectCluster.
 */
interface SensorField {
    /** Signal name, e.g. 'GYRO_X', 'GSR', 'TIMESTAMP'. */
    name: string;
    /** Numeric value. */
    value: number;
    /** Optional unit string, e.g. 'deg/s', 'µS', 'ticks'. */
    unit: string | null;
    /** Whether the value is raw ADC counts or calibrated engineering units. */
    kind: FieldKind;
}
/**
 * Constructor options common to all Shimmer device clients.
 */
interface ShimmerClientOptions {
    /** Enable verbose console logging. Defaults to `true`. */
    debug?: boolean;
}
/**
 * Contract that every Shimmer device client must satisfy.
 *
 * Both `Shimmer3RClient` and `VerisenseBleDevice` implement this interface,
 * allowing application code to remain device-agnostic for the common operations.
 */
interface IShimmerClient {
    /** Open a BLE connection to the device (triggers the browser picker). */
    connect(...args: unknown[]): Promise<unknown>;
    /** Close the BLE connection. */
    disconnect(...args: unknown[]): Promise<unknown>;
    /** Start streaming sensor data. */
    startStreaming(): Promise<void>;
    /** Stop streaming sensor data. */
    stopStreaming(): Promise<void>;
    /**
     * Called for every decoded data frame while streaming.
     * For Shimmer3R this delivers an ObjectCluster; for Verisense it delivers
     * a raw streaming packet (see `VerisenseBleDevice` for the exact shape).
     */
    onStreamFrame: ((frame: ObjectCluster) => void) | null;
    /** Called whenever the client emits a human-readable status message. */
    onStatus: ((msg: string) => void) | null;
    /**
     * Called when the link drops without the application asking for it. NOT
     * called by {@link IShimmerClient.disconnect} — see
     * `BaseShimmerClient.onDisconnect` for why.
     */
    onDisconnect: ((reason?: Error) => void) | null;
}
/**
 * Calibration parameters for a single inertial axis.
 */
interface InertialCalibration {
    /** Zero-g or zero-rate offset. */
    offset: [number, number, number];
    /** 3×3 alignment/cross-axis correction matrix (row-major). */
    align: [[number, number, number], [number, number, number], [number, number, number]];
    /** Per-axis sensitivity in LSB/unit. */
    sensitivity: [number, number, number];
}

/**
 * Container for a single decoded sensor frame.
 *
 * Mirrors the ObjectCluster concept from the Shimmer C# SDK:
 * a named, typed bag of raw and calibrated signal values produced
 * by parsing one data packet from a device.
 *
 * @example
 * ```ts
 * const oc = new ObjectCluster('MyShimmer3R');
 * oc.add('GYRO_X', rawVal, null, 'raw');
 * oc.add('GYRO_X', degPerSec, 'deg/s', 'cal');
 *
 * const cal = oc.get('GYRO_X', 'cal');
 * console.log(cal?.value, cal?.unit); // e.g. 12.5  "deg/s"
 * ```
 */
declare class ObjectCluster {
    /** Identifier of the source device (typically the BLE device name). */
    readonly deviceId: string;
    /** All signal fields decoded from this frame. */
    readonly fields: SensorField[];
    /**
     * The original unparsed byte array for this frame.
     * Populated by protocol parsers that keep the raw bytes for debug purposes.
     */
    raw: Uint8Array | null;
    /**
     * Whether this frame's appended CRC verified.
     *
     * `null` when the link carries no CRC — the firmware appends one only after
     * SET_CRC_COMMAND, and `null` rather than `true` because "not checked" and
     * "checked and good" must not look alike to anything counting failures.
     */
    crcOk: boolean | null;
    /**
     * Whether this frame carried a usable timestamp.
     *
     * False when the counter field was an invalid `0x000000` — a packet the
     * firmware published without stamping, which LogAndStream v1.00.x–1.01.003
     * could do under SD write back-pressure. The frame's sensor values are real;
     * its `TIMESTAMP` fields repeat the previous frame's and mean nothing. Like
     * `crcOk`, the frame is still emitted: dropping it silently would hide the
     * fault from anything counting it.
     */
    timestampValid: boolean;
    constructor(deviceId: string);
    /**
     * Append a named field to this cluster.
     *
     * @param name   Signal name, e.g. `'GYRO_X'`.
     * @param value  Numeric value.
     * @param unit   Optional unit string, e.g. `'deg/s'`, `'µS'`, `'ticks'`.
     * @param kind   `'raw'` for ADC counts, `'cal'` for calibrated units, or `null`.
     */
    add(name: string, value: number, unit?: string | null, kind?: FieldKind): void;
    /**
     * Look up a field by name and optional kind.
     *
     * When both a raw and a calibrated version exist for the same signal name,
     * pass `kind` to disambiguate.
     *
     * @returns The matching field, or `null` if not found.
     */
    get(name: string, kind?: FieldKind): SensorField | null;
    /**
     * Return all fields that match the given name (regardless of kind).
     */
    getAll(name: string): SensorField[];
}

/**
 * Abstract base class shared by all Shimmer device clients.
 *
 * Provides:
 * - A `debug` flag and `_log` helper.
 * - Stub implementations of `onStatus` and `onStreamFrame` callback properties.
 * - Abstract stubs for `connect`, `disconnect`, `startStreaming`, and `stopStreaming`
 *   that concrete sub-classes must override.
 *
 * Sub-classes should call `this._emitStatus(msg)` to surface status strings to
 * the application layer without depending on a particular event-emitter library.
 */
declare abstract class BaseShimmerClient implements IShimmerClient {
    /** Enable verbose console logging. */
    debug: boolean;
    /**
     * Invoked whenever the client emits a human-readable status message
     * (e.g. "GATT connected", "Sampling rate ACKed. Applied ≈ 51.200 Hz").
     */
    onStatus: ((msg: string) => void) | null;
    /**
     * Invoked for every fully-decoded sensor frame while streaming.
     * The exact shape depends on the concrete sub-class:
     * - `Shimmer3RClient` passes an {@link ObjectCluster}.
     * - `VerisenseBleDevice` passes a streaming packet object (see that class).
     */
    onStreamFrame: ((frame: ObjectCluster) => void) | null;
    /**
     * Invoked when the link to the device goes away **without the application
     * asking for it**: the sensor was switched off, walked out of BLE range, or
     * its USB / Classic-Bluetooth COM port was unplugged. `reason` carries the
     * transport's error when it supplied one.
     *
     * Deliberately NOT invoked by {@link disconnect}. A caller that closed the
     * link already knows it did, so firing there would make every teardown look
     * like a fault and force applications to filter their own action back out —
     * exactly the reconnect-loop trap this callback exists to avoid. Put shared
     * teardown after your own `await disconnect()` instead.
     *
     * Fires at most once per connection: a transport that reports the same drop
     * twice, or a `disconnect()` issued to clean up after a drop, is collapsed to
     * the first notification.
     */
    onDisconnect: ((reason?: Error) => void) | null;
    constructor(opts?: ShimmerClientOptions);
    /** Log to console when debug is enabled. */
    protected _log(...args: unknown[]): void;
    /** Emit a status message to `onStatus` and to the debug log. */
    protected _emitStatus(msg: string): void;
    /** Set once {@link onDisconnect} has fired (or been suppressed) for the current connection. */
    private _disconnectNotified;
    /**
     * Arm {@link onDisconnect} for a fresh connection. Sub-classes call this from
     * `connect()`, so the next drop is reported even after an earlier one.
     */
    protected _armDisconnectNotification(): void;
    /**
     * Mark the current connection's drop as already accounted for, so a transport
     * event arriving after an application-initiated `disconnect()` cannot surface
     * as a fault. Sub-classes call this from `disconnect()`.
     */
    protected _suppressDisconnectNotification(): void;
    /**
     * Report an unexpected transport drop to {@link onDisconnect}, at most once
     * per connection. Sub-classes call this from their transport-disconnect
     * handler — never from `disconnect()`. A throwing handler is logged and
     * swallowed: the drop has already happened, so there is nothing to fail.
     */
    protected _emitDisconnect(reason?: Error): void;
    abstract connect(...args: unknown[]): Promise<unknown>;
    abstract disconnect(...args: unknown[]): Promise<unknown>;
    abstract startStreaming(): Promise<void>;
    abstract stopStreaming(): Promise<void>;
}

/**
 * Which link types this browser can actually reach, and what to tell the user
 * when it cannot.
 *
 * Every consumer of this SDK was hand-writing the same advice — "Web Serial not
 * supported, use Chrome/Edge on desktop" — in its own words, in six places
 * across three repos. All six were wrong in the same way once Chrome shipped Web
 * Serial on Android, so the knowledge lives here once instead.
 *
 * The split this module insists on:
 *
 * - **Gate on capability.** `webSerial` / `webBluetooth` report whether the API's
 *   entry point is *callable* — stricter than `'serial' in navigator`, because a
 *   property that is `null`, a non-object, or an object without the entry point
 *   satisfies `in` and still throws the moment anything uses it. Whether calling
 *   would throw is a fact, and that is what a control's enabled state may rest on.
 * - **Message on platform.** `isAndroid` / `isIOS` come from the user-agent, and
 *   are used only to choose which words to show. A UA string is a guess, and
 *   guesses must never decide what a user is allowed to click.
 *
 * The awkward case that shaped the API is Android. Chrome 138+ implements Web
 * Serial there, but deliberately only for Bluetooth RFCOMM port emulation —
 * wired ports are a separate feature still rolling out. So `navigator.serial` is
 * present and callable, and `webSerial` is correctly `true`: the API is usable,
 * but only for RFCOMM. A wired dock still will not appear in the picker, and no
 * amount of feature detection separates the two. That is why
 * {@link transportAvailability} returns three states rather than a boolean:
 * `'unlikely'` is the honest answer for a wired port on Android, and it maps to
 * "leave the button enabled and warn" rather than "disable", so devices that do
 * gain wired support are not locked out.
 *
 * iOS is the opposite shape — a harder "no" than an unimplemented API. Every iOS
 * browser is WebKit, which ships neither API, and iOS exposes no
 * Classic-Bluetooth serial access to third-party apps at any layer: Core
 * Bluetooth is BLE-only, and classic profiles such as SPP require MFi licensing.
 * So Classic Bluetooth there is impossible rather than merely absent, and no
 * future browser release changes that. BLE via a browser that bundles its own
 * stack (Bluefy, WebBLE) is the ceiling.
 */
/**
 * The parts of `navigator` this module reads. Injectable so the logic is
 * testable without a browser — the reason this belongs in the SDK rather than
 * being copy-pasted into pages, where it could never be unit-tested.
 */
interface NavigatorLike {
    userAgent?: string;
    userAgentData?: {
        platform?: string;
    };
    maxTouchPoints?: number;
    serial?: unknown;
    bluetooth?: unknown;
}
/** A link the caller wants to offer, independent of how it is implemented. */
type TransportNeed = 'ble' | 'classicBluetooth' | 'wiredSerial';
/**
 * How likely a {@link TransportNeed} is to work here.
 *
 * - `available` — the API is present and unrestricted for this need.
 * - `unlikely` — the API is present but probably cannot serve this need. Keep the
 *   control enabled and warn; a hard disable would lock out the devices where it
 *   does work.
 * - `unavailable` — the API is absent. Disable the control.
 */
type Availability = 'available' | 'unlikely' | 'unavailable';
interface PlatformSupport {
    /**
     * `typeof navigator.serial?.requestPort === 'function'`. Safe to gate on.
     *
     * False whenever calling would throw: `serial` missing, `null`, `undefined`, a
     * non-object, an object without `requestPort`, or a `requestPort` that is not a
     * function. Note this is a stronger claim than "the property exists" — do not
     * read it as `'serial' in navigator`.
     */
    readonly webSerial: boolean;
    /**
     * `typeof navigator.bluetooth?.requestDevice === 'function'`. Safe to gate on.
     *
     * False whenever calling would throw: `bluetooth` missing, `null`, `undefined`,
     * a non-object, an object without `requestDevice`, or a `requestDevice` that is
     * not a function. All of those satisfy `'bluetooth' in navigator` while still
     * throwing synchronously on first use, which is why this is the stronger check.
     */
    readonly webBluetooth: boolean;
    /** UA hint. Advice only — never gate on this. */
    readonly isAndroid: boolean;
    /** UA hint. Advice only — never gate on this. */
    readonly isIOS: boolean;
    /**
     * Web Serial is present but expected to expose Bluetooth RFCOMM ports only,
     * so a wired dock will not appear in the picker. True on Android.
     */
    readonly serialBluetoothOnly: boolean;
}
/**
 * Snapshot what this browser can reach. Call once and pass the result around;
 * nothing here changes during a page's lifetime.
 *
 * Safe outside a browser — with no `navigator` every capability reads `false`,
 * so a Node or React Native caller gets "nothing available" rather than a throw.
 */
declare function describePlatformSupport(nav?: NavigatorLike): PlatformSupport;
/**
 * Whether to offer `need` here — see {@link Availability} for how to map the
 * three states onto a control's enabled state.
 */
declare function transportAvailability(support: PlatformSupport, need: TransportNeed): Availability;
/**
 * What to tell the user about `need` on this platform, or `null` when there is
 * nothing worth saying (the API is present and unrestricted).
 *
 * Returning `null` on the happy path is deliberate: it lets a caller write
 * `const msg = transportAdvice(...); if (msg) log(msg);` without first working
 * out whether this platform is interesting.
 */
declare function transportAdvice(support: PlatformSupport, need: TransportNeed): string | null;

/**
 * Shimmer transport abstraction (Phase 1 refactor).
 *
 * The device clients (`Shimmer3RClient`, `VerisenseBleDevice`) used to call
 * `navigator.bluetooth` / `navigator.serial` directly. That hard-wiring was the
 * single blocker to running the clients on React Native (react-native-ble-plx)
 * or over Bluetooth Classic (RFCOMM/SPP). This module extracts that byte pipe
 * behind {@link ShimmerTransport} so the clients become transport-consumers.
 *
 * Design rules the implementations MUST honour:
 *
 * - A transport does **no** protocol interpretation whatsoever — no ACK
 *   detection, no framing, no re-chunking. All framing/ACK/schema logic stays in
 *   the clients (and is pure).
 * - {@link ShimmerTransport.onNotify} delivers each inbound notification as the
 *   *exact* bytes received, preserving notification chunk boundaries. Shimmer3R's
 *   ACK-remainder handling depends on a response being piggybacked in the same
 *   chunk as its ACK, so a transport must never merge or re-split chunks.
 * - {@link TransportCapabilities} lets a client learn about an MTU-bounded pipe so
 *   it can chunk large writes when needed; a browser BLE write is MTU-bounded,
 *   RFCOMM is effectively unbounded.
 *
 * A web BLE implementation maps `write` → write-characteristic `writeValue`,
 * `onNotify` → notify-characteristic `characteristicvaluechanged`, and
 * `onDisconnect` → `gattserverdisconnected`. See {@link WebBluetoothTransport},
 * {@link WebSerialTransport}, and the in-repo {@link LoopbackTransport} used by
 * the test suites.
 */
/**
 * Which physical pipe a transport speaks over.
 *
 * Distinct from the Verisense client's public `TransportKind`
 * (`'ble' | 'serial' | null`), which describes that client's currently active
 * connection rather than a transport implementation.
 */
type ShimmerTransportKind = 'ble' | 'serial' | 'rfcomm' | 'loopback' | 'mock';
/** Device families the app understands (used for scan filtering + UI). */
type DeviceKind = 'shimmer3' | 'shimmer3r' | 'verisense';
/** Unsubscribe handle returned by the `on*` registration methods. */
type Unsubscribe = () => void;
/**
 * Optional transport capabilities the clients can query to adapt framing.
 * BLE reports an MTU-bounded `maxWriteBytes`; RFCOMM is effectively unbounded.
 */
interface TransportCapabilities {
    /**
     * Max bytes accepted by a single {@link ShimmerTransport.write}, if bounded.
     * Undefined means unbounded / unknown (the client should not chunk).
     */
    maxWriteBytes?: number;
    /**
     * True when the transport preserves message boundaries (BLE notifications
     * arrive one chunk per {@link ShimmerTransport.onNotify} call). A byte-stream
     * pipe such as Web Serial is not framed.
     */
    framed: boolean;
}
/** Per-write options. */
interface TransportWriteOptions {
    /**
     * Request an acknowledged (write-with-response) transfer. When omitted the
     * transport applies its own default (see each implementation). Ignored by
     * transports that do not distinguish the two (e.g. Web Serial).
     */
    withResponse?: boolean;
}
/**
 * A bidirectional byte pipe to a single Shimmer device.
 *
 * Lifecycle: `connect()` → any number of `write()` / notify callbacks →
 * `disconnect()`. Implementations must deliver notification payloads as the
 * exact bytes received (no protocol interpretation) so the pure protocol layer
 * above stays transport-agnostic.
 */
interface ShimmerTransport {
    /** The pipe kind — lets clients special-case (e.g. RFCOMM chunking). */
    readonly kind: ShimmerTransportKind;
    /**
     * Capability hints. `framed` is known up front; `maxWriteBytes` may only be
     * populated once connected (best-effort before then).
     */
    readonly capabilities: TransportCapabilities;
    /** Advertised device name, when the transport can supply one (for labels). */
    readonly deviceName?: string;
    /** Open the connection (and start notifications). Rejects on failure. */
    connect(): Promise<void>;
    /** Close the connection. Safe to call more than once. */
    disconnect(): Promise<void>;
    /** Send a command frame to the device (host → device). */
    write(data: Uint8Array, opts?: TransportWriteOptions): Promise<void>;
    /**
     * Register a listener for inbound notification chunks (device → host).
     * Each call delivers one notification's exact bytes. Returns an unsubscribe
     * function.
     */
    onNotify(cb: (data: Uint8Array) => void): Unsubscribe;
    /**
     * Register a listener for unexpected / requested disconnects.
     * `reason` is set when the link dropped rather than being closed by us.
     * Returns an unsubscribe function.
     */
    onDisconnect(cb: (reason?: Error) => void): Unsubscribe;
}
/**
 * A device surfaced by a {@link TransportScanner} during discovery.
 * `id` is the stable handle a transport uses to (re)connect.
 */
interface DiscoveredDevice {
    /** Stable transport-specific identifier (BLE peripheral id / MAC / mock id). */
    id: string;
    /** Advertised name, if any. */
    name: string;
    /** Best guess at the device family from the advertisement. */
    kind: DeviceKind;
    /** Received signal strength (dBm), if the transport reports it. */
    rssi?: number;
}
/**
 * Device discovery, decoupled from the connection pipe.
 *
 * On BLE this wraps a scan (Web Bluetooth `requestLEScan` / ble-plx
 * `startDeviceScan`); on RFCOMM it wraps classic inquiry. The app calls
 * `startScan`, receives {@link DiscoveredDevice}s via the callback, then
 * constructs a {@link ShimmerTransport} for the chosen device id.
 *
 * Not consumed by the SDK clients today (they select a device at connect time
 * via the platform picker); included as part of the agreed transport contract so
 * platform transports (e.g. React Native) implement a consistent shape.
 */
interface TransportScanner {
    readonly kind: ShimmerTransportKind;
    /**
     * Begin scanning. `onDevice` fires once per discovered (or updated) device.
     * Implementations should de-duplicate by `id` where the platform allows.
     */
    startScan(onDevice: (device: DiscoveredDevice) => void): Promise<void>;
    /** Stop an in-progress scan. Safe to call when not scanning. */
    stopScan(): Promise<void>;
}

/** Constructor options for {@link WebBluetoothTransport}. */
interface WebBluetoothTransportOptions {
    /** Primary GATT service UUID the write/notify characteristics live under. */
    serviceUUID: string;
    /** Characteristic the host writes command frames to (host → device). */
    writeCharUUID: string;
    /** Characteristic the host receives notifications from (device → host). */
    notifyCharUUID: string;
    /**
     * Optional second choice for the device → host subscription.
     *
     * The rule is **notify beats candidate order**, not "only when the first is
     * missing". Both UUIDs are tried in order and the first NOTIFY-capable one
     * wins; an indicate-only characteristic is held back and used only if
     * neither candidate can notify. So this fallback is chosen when
     * {@link notifyCharUUID} is absent, unsubscribable, *or* indicate-only while
     * this one can notify.
     *
     * That ordering exists because the two can differ in *kind*: CYSPP's
     * Unacknowledged Data characteristic is notify-capable (no confirmation per
     * payload) while its Acknowledged Data characteristic is indicate-only.
     * Preferring notify is a large throughput win — indicate costs a
     * confirmation round trip per payload, roughly halving it — and keeping
     * indicate as a last resort means a device offering only that still
     * connects. {@link notifyIsAcknowledged} reports which kind was taken.
     *
     * A characteristic with no `properties` at all (some polyfills, and test
     * doubles) counts as notify-capable rather than being rejected.
     */
    notifyCharUUIDFallback?: string;
    /**
     * Optional flow-control characteristic to subscribe to (indications), for
     * devices that expose one - CYSPP's RX Flow characteristic, which the module
     * uses to signal that it can no longer safely receive new data.
     *
     * Subscribing is observational: values are reported through
     * {@link WebBluetoothTransport.onFlowControl} and logged, and writes are NOT
     * gated on them. The guide documents the characteristic's purpose but not its
     * value encoding, so gating is deliberately left until real values have been
     * observed on hardware - guessing the polarity would risk blocking all
     * writes. Subscribing also tells the module the client honours flow control.
     */
    rxFlowCharUUID?: string;
    /**
     * Options passed straight to `navigator.bluetooth.requestDevice`. When omitted
     * a filter on `serviceUUID` is used. Ignored when {@link device} is supplied.
     */
    requestDeviceOptions?: RequestDeviceOptions;
    /**
     * A pre-selected device (skips the `requestDevice` picker). Useful for
     * reconnect flows that already hold a `BluetoothDevice`.
     */
    device?: BluetoothDevice | null;
    /**
     * Default acknowledgement mode for {@link write} when the per-write option is
     * unset. `true` → write-with-response (`writeValue`); `false` →
     * write-without-response when the characteristic supports it, else
     * `writeValue`.
     */
    defaultWriteWithResponse?: boolean;
    /** Enable verbose console logging. */
    debug?: boolean;
    /** Log tag prefix. Defaults to `[WebBluetoothTransport]`. */
    logTag?: string;
}
/**
 * A {@link ShimmerTransport} over the Web Bluetooth GATT API.
 *
 * Parameterised by service / write-characteristic / notify-characteristic UUIDs
 * so it serves both Shimmer3R and Verisense (which use different UUIDs, and
 * mirror-image write/notify roles). It performs no protocol interpretation: each
 * `characteristicvaluechanged` notification is forwarded verbatim to
 * `onNotify`, preserving chunk boundaries.
 *
 * The concrete GATT handles ({@link device}, {@link server},
 * {@link writeCharacteristic}, {@link notifyCharacteristic}) are exposed so a
 * client can reach adjacent services on the same connection (e.g. Verisense's
 * Nordic buttonless-DFU control point) without the transport having to model
 * them.
 */
declare class WebBluetoothTransport implements ShimmerTransport {
    readonly kind: ShimmerTransportKind;
    readonly capabilities: TransportCapabilities;
    private readonly _serviceUUID;
    private readonly _writeCharUUID;
    private readonly _notifyCharUUID;
    private readonly _notifyCharUUIDFallback?;
    private readonly _rxFlowCharUUID?;
    private readonly _requestDeviceOptions?;
    private readonly _defaultWriteWithResponse;
    private readonly _debug;
    private readonly _logTag;
    private _device;
    private _server;
    private _service;
    private _writeChar;
    private _notifyChar;
    private _rxFlowChar;
    private _notifyIsAcknowledged;
    private readonly _notifyCbs;
    private readonly _flowCbs;
    private readonly _disconnectCbs;
    constructor(opts: WebBluetoothTransportOptions);
    /** The selected `BluetoothDevice`, once chosen. */
    get device(): BluetoothDevice | null;
    /** The connected GATT server, once connected. */
    get server(): BluetoothRemoteGATTServer | null;
    /** The write characteristic (host → device), once discovered. */
    get writeCharacteristic(): BluetoothRemoteGATTCharacteristic | null;
    /** The notify characteristic (device → host), once discovered. */
    get notifyCharacteristic(): BluetoothRemoteGATTCharacteristic | null;
    /** The flow-control characteristic, when one was configured and found. */
    get rxFlowCharacteristic(): BluetoothRemoteGATTCharacteristic | null;
    /**
     * True when the device → host subscription had to fall back to an
     * indicate-only characteristic, which costs a confirmation round trip per
     * payload and so caps throughput. Useful for diagnosing an unexpectedly slow
     * link.
     */
    get notifyIsAcknowledged(): boolean;
    get deviceName(): string | undefined;
    private _log;
    connect(): Promise<void>;
    /**
     * Pick the device → host characteristic, preferring one that can notify.
     *
     * Selection is by advertised capability rather than by UUID alone, so the
     * faster path is chosen whenever the device offers it and a device that only
     * exposes an indicate-only characteristic still works. An indicate-only
     * choice is recorded in {@link notifyIsAcknowledged} and logged, because it
     * halves the achievable throughput and is otherwise invisible.
     */
    private _resolveNotifyCharacteristic;
    disconnect(): Promise<void>;
    write(data: Uint8Array, opts?: TransportWriteOptions): Promise<void>;
    onNotify(cb: (data: Uint8Array) => void): Unsubscribe;
    /**
     * Subscribe to flow-control values from the device, when
     * {@link WebBluetoothTransportOptions.rxFlowCharUUID} was configured and the
     * characteristic was found.
     *
     * Values are delivered verbatim and are NOT interpreted here: the CYSPP
     * guide documents the characteristic's purpose but not its value encoding,
     * so callers get the raw bytes. Writes are not gated on them.
     */
    onFlowControl(cb: (data: Uint8Array) => void): Unsubscribe;
    onDisconnect(cb: (reason?: Error) => void): Unsubscribe;
    private _onCharacteristicChanged;
    private _onFlowChanged;
    private _onGattServerDisconnected;
}

/** Constructor options for {@link WebSerialTransport}. */
interface WebSerialTransportOptions {
    /** A pre-opened / pre-selected port (skips the `requestPort` picker). */
    port?: SerialPort | null;
    baudRate?: number;
    dataBits?: number;
    stopBits?: number;
    parity?: ParityType;
    flowControl?: FlowControlType;
    /** `requestPort` filters. */
    filters?: readonly SerialPortFilter[] | null;
    /**
     * Service class IDs the port picker is *permitted* to surface Bluetooth
     * (RFCOMM/SPP) ports for — pass `[SHIMMER3_SPP_UUID]` to reach a Shimmer
     * paired over Classic Bluetooth. Chrome hides Bluetooth serial ports entirely
     * unless the origin names their service class, so `filters` alone is not
     * enough.
     *
     * **This permits; it does not narrow.** On its own it makes the picker offer
     * every COM port *and* every paired Bluetooth device. To narrow the list, also
     * pass {@link filters} with the same service class:
     *
     * ```ts
     * filters: [{ bluetoothServiceClassId: SHIMMER3_SPP_UUID }],
     * allowedBluetoothServiceClassIds: [SHIMMER3_SPP_UUID],
     * ```
     */
    allowedBluetoothServiceClassIds?: readonly BluetoothServiceClassId[] | null;
    /**
     * Read buffer size handed to `port.open`. Defaults to the browser's own
     * default (8 KiB in Chrome); raise it for bulk transfers so a slow turn of
     * the read loop cannot stall the sender.
     */
    bufferSize?: number;
    /**
     * Reported {@link ShimmerTransport.kind}. Defaults to `'serial'`; pass
     * `'rfcomm'` when the port is a Classic-Bluetooth virtual COM port so logs
     * and UI can tell the two apart (no client behaviour depends on it).
     */
    kind?: ShimmerTransportKind;
    /**
     * Abandon `port.open()` after this many ms (0 disables). Opening a classic
     * Bluetooth COM port is what actually establishes the RFCOMM link, so the
     * call can block for tens of seconds when the sensor is asleep or out of
     * range — where a USB CDC port either opens at once or fails at once.
     * Defaults to 15 s.
     */
    openTimeoutMs?: number;
    /**
     * DTR (data-terminal-ready) line state asserted right after the port opens.
     * Defaults to TRUE together with {@link requestToSend}: the Shimmer
     * single-slot dock wires the docked sensor's reset to the COM-port control
     * lines and holds the sensor in RESET until both DTR and RTS are asserted,
     * and asserted lines are also the safe norm for USB-CDC devices (hardware
     * that ignores them behaves the same either way). Set false only for
     * hardware that needs the line deasserted.
     */
    dataTerminalReady?: boolean;
    /** RTS (request-to-send) line state asserted right after the port opens.
     * Defaults to TRUE — see {@link dataTerminalReady}. */
    requestToSend?: boolean;
    /** Enable verbose console logging. */
    debug?: boolean;
}
/**
 * A {@link ShimmerTransport} over the Web Serial API (USB COM port).
 *
 * Web Serial is an unframed byte stream, so `capabilities.framed` is `false` and
 * the notify callback fires with whatever chunk the reader yields — the client's
 * assembler re-frames. Behaviour (open parameters, read-loop teardown, writer
 * lifecycle) is ported verbatim from `VerisenseBleDevice`'s former serial path.
 */
declare class WebSerialTransport implements ShimmerTransport {
    readonly kind: ShimmerTransportKind;
    readonly capabilities: TransportCapabilities;
    private readonly _debug;
    private readonly _openOptions;
    private readonly _filters;
    private readonly _allowedBluetoothServiceClassIds;
    private readonly _openTimeoutMs;
    private readonly _signals;
    private _port;
    private _abort;
    private _reader;
    private _readLoopTask;
    private readonly _notifyCbs;
    private readonly _disconnectCbs;
    constructor(opts?: WebSerialTransportOptions);
    /** The underlying serial port, once opened. */
    get port(): SerialPort | null;
    /**
     * Which kind of link this transport was configured to open, for choosing the
     * right advice when Web Serial is missing.
     *
     * Deliberately not `this._allowedBluetoothServiceClassIds ? ... : ...`: an
     * empty array is truthy, so `allowedBluetoothServiceClassIds: []` would be
     * called Bluetooth, and a caller who passed only a `bluetoothServiceClassId`
     * filter without the permission would be told about a wired dock. Both cases
     * would hand the user advice for the wrong link - most visibly on iOS, where
     * the two messages differ in kind rather than in wording.
     */
    private _need;
    connect(): Promise<void>;
    /**
     * `port.open()`, bounded by {@link WebSerialTransportOptions.openTimeoutMs}.
     *
     * Opening a Classic-Bluetooth COM port is what brings the RFCOMM link up, so
     * an asleep or out-of-range sensor blocks here rather than failing fast. If
     * the timeout wins we still close the port should the open land later —
     * otherwise the OS keeps an orphaned handle and the next attempt fails with
     * "port already open" instead of the real reason.
     */
    private _openWithTimeout;
    write(data: Uint8Array): Promise<void>;
    disconnect(reason?: string): Promise<void>;
    onNotify(cb: (data: Uint8Array) => void): Unsubscribe;
    onDisconnect(cb: (reason?: Error) => void): Unsubscribe;
    private _emitNotify;
    private _startReadLoop;
}

/** A single recorded host → device write. */
interface LoopbackWrite {
    bytes: Uint8Array;
    withResponse?: boolean;
}
/** Constructor options for {@link LoopbackTransport}. */
interface LoopbackTransportOptions {
    /**
     * Called for every {@link LoopbackTransport.write}. Use it to script device
     * replies: inspect the outgoing frame and call {@link LoopbackTransport.notify}
     * to deliver a response. May be async (its rejection is ignored).
     */
    onWrite?: (bytes: Uint8Array, transport: LoopbackTransport) => void | Promise<void>;
    /** Override capability hints (default `{ framed: true }`, like BLE). */
    capabilities?: Partial<TransportCapabilities>;
    /** Advertised device name for labelling. */
    deviceName?: string;
}
/**
 * An in-memory {@link ShimmerTransport} for tests. It preserves notification
 * chunk boundaries (each {@link notify} call = one chunk) so client behaviour
 * such as Shimmer3R's ACK-remainder handling can be exercised without a browser
 * or hardware.
 *
 * Scripting a device: pass `onWrite`, or set it later via {@link setOnWrite},
 * and respond by calling {@link notify}. Recorded writes are available on
 * {@link writes}.
 */
declare class LoopbackTransport implements ShimmerTransport {
    readonly kind: ShimmerTransportKind;
    readonly capabilities: TransportCapabilities;
    readonly deviceName?: string;
    /** Every write the client has issued, in order. */
    readonly writes: LoopbackWrite[];
    /** Whether {@link connect} has run and {@link disconnect} has not. */
    connected: boolean;
    private _onWrite?;
    private readonly _notifyCbs;
    private readonly _disconnectCbs;
    constructor(opts?: LoopbackTransportOptions);
    /** Replace the write handler (e.g. after connect-time bootstrap). */
    setOnWrite(fn: ((bytes: Uint8Array, transport: LoopbackTransport) => void | Promise<void>) | undefined): void;
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    write(data: Uint8Array, opts?: TransportWriteOptions): Promise<void>;
    onNotify(cb: (data: Uint8Array) => void): Unsubscribe;
    onDisconnect(cb: (reason?: Error) => void): Unsubscribe;
    /**
     * Deliver one inbound notification chunk to every {@link onNotify} listener,
     * exactly as given (no merge / re-split). Accepts a `Uint8Array` or number[].
     */
    notify(data: Uint8Array | number[]): void;
    /** Simulate a link drop / requested disconnect. */
    emitDisconnect(reason?: Error): void;
    /** The last recorded write, or undefined. */
    get lastWrite(): LoopbackWrite | undefined;
}

/**
 * True if `bytes` is non-empty and every byte equals `value` (0–255). Useful for
 * detecting uniform blobs such as erased flash (all `0xFF`) or zeroed regions.
 * Returns false for empty or nullish input.
 */
declare function isUniformByteArray(bytes: ArrayLike<number> | ArrayBuffer | null | undefined, value: number): boolean;

/**
 * CSV emission for decoded sensor data.
 *
 * A stream of {@link ObjectCluster}s is not a table: each frame carries the
 * channels that frame happened to have, in whatever order the schema listed
 * them, with a raw and a calibrated version of some signals and only one of
 * others. Turning that into a CSV means fixing a column set ONCE and then
 * projecting every frame onto it — otherwise a row silently shifts the moment a
 * frame's field list differs, and the file reads as valid data that is wrong.
 *
 * {@link objectClusterColumns} derives that column set from a representative
 * frame; {@link objectClusterRow} projects a frame onto it, writing `null`
 * where a frame lacks a column rather than dropping the cell.
 */

/**
 * Escape a value for a CSV cell (RFC 4180 style): whitespace runs — including
 * newlines — collapse to a single space, then cells containing a quote or
 * comma are quoted with internal quotes doubled. Null/undefined become the
 * empty cell.
 */
declare function csvCell(text: unknown): string;
/**
 * Join cells into one CSV line, each escaped by {@link csvCell}. No trailing
 * newline — the caller decides the line ending, which matters because a file
 * destined for Excel on Windows wants CRLF.
 */
declare function csvRow(cells: readonly unknown[]): string;
/** One column of a CSV built from {@link ObjectCluster} frames. */
interface ObjectClusterColumn {
    /** Signal name as it appears in the frame, e.g. `'GYRO_X'`. */
    readonly name: string;
    /** Which version of the signal this column holds. */
    readonly kind: FieldKind;
    /** Unit of the first frame's value, for a units header row. May be null. */
    readonly unit: string | null;
    /** Column heading: `NAME_RAW`, `NAME_CAL`, or `NAME` when kind is null. */
    readonly header: string;
}
/** Options for {@link objectClusterColumns}. */
interface ObjectClusterColumnOptions {
    /**
     * Restrict the columns to these kinds, e.g. `['cal']` for a calibrated-only
     * file or `['raw']` for one a user will calibrate themselves. Omit for every
     * kind present. Include `null` to keep the kindless channels (the timestamp,
     * typically) — a `kinds: ['cal']` file drops them, which is usually not
     * what the caller meant.
     */
    kinds?: readonly FieldKind[];
}
/**
 * Derive a CSV column set from one frame.
 *
 * Column ORDER follows `oc.fields`, so it matches the schema the device
 * negotiated rather than an alphabetical reordering the reader would have to
 * undo. A name/kind pair that appears twice in a frame contributes one column;
 * the first occurrence wins, and {@link objectClusterRow} reads that same one.
 *
 * Call this once, on the first frame, and reuse the result. Re-deriving it per
 * frame is the mistake this function exists to prevent.
 */
declare function objectClusterColumns(oc: ObjectCluster, opts?: ObjectClusterColumnOptions): ObjectClusterColumn[];
/**
 * Project a frame onto a column set: one value per column, in column order,
 * `null` for a column this frame does not carry.
 *
 * Matches on the column's kind EXACTLY, which `ObjectCluster.get` deliberately
 * does not — it treats a null `kind` as "any kind", so a kindless column would
 * pick up a raw field that shares its name. Hence the index below is keyed by
 * kind first: the three buckets can never see each other.
 *
 * The index is built once per call rather than scanning `oc.fields` per column,
 * which made the projection O(columns × fields). This runs on the streaming
 * path — a Shimmer3R can put twenty-odd channels through it at 1024 Hz, and
 * both factors grow with the channel count together — so the quadratic term is
 * the whole cost. Keyed by kind then name rather than by a joined string so
 * there is no per-field key allocation to collect afterwards.
 */
declare function objectClusterRow(oc: ObjectCluster, columns: readonly ObjectClusterColumn[]): (number | null)[];

/**
 * CSV recording: turn a live stream into a file on the host.
 *
 * Promoted from shimmer-capture-web's `common/csv-recorder.js` (DEV-1116) so
 * that page and verisense-device-console share one copy. Two layers:
 *
 * - {@link createCsvTableWriter} writes ONE file: a header row, an optional
 *   units row, then whatever cells the caller pushes. Every consumer's
 *   recorder is built on it.
 * - {@link createCsvRecorder} is the {@link ObjectCluster} recorder the
 *   capture page uses — same API and options as the page-local original.
 *   Verisense streams go through `createVerisenseStreamRecorder`
 *   (`devices/verisense/streamCsv.ts`), which runs one writer per sensor
 *   stream.
 *
 * Cells go through {@link csvCell}, so a unit or a device name containing a
 * comma cannot shift every following column, and rows stream to disk through
 * the File System Access API instead of being held in memory until the user
 * stops — a 512 Hz session with 12 channels is tens of megabytes of string,
 * and an in-memory recording loses all of it if the tab is closed.
 *
 * That choice decides what happens when a write to the picked file fails
 * mid-recording: there is no complete copy to fall back on, so the recording
 * ENDS there rather than quietly continuing into a second, partial file. See
 * `fail()` in {@link createCsvTableWriter}.
 *
 * No DOM access at import time.
 */

/** A logger, or a single function every message goes to. */
type CsvRecorderLog = ((message: string) => void) | {
    log?: (message: string) => void;
    warn?: (message: string) => void;
    error?: (message: string) => void;
};
/**
 * Where a file's bytes go. `FileSystemWritableFileStream` satisfies this, and
 * so does anything a test wants to put in its place.
 */
interface CsvByteSink {
    write(data: Uint8Array<ArrayBuffer>): Promise<void> | void;
    close(): Promise<void> | void;
    abort?(reason?: unknown): Promise<void> | void;
}
/** What a finished (or abandoned) file holds. */
interface CsvFileResult {
    /** Rows that actually reached the file — what it holds. */
    rows: number;
    /** Rows the recorder accepted that never reached it. Non-zero only on failure. */
    rowsDropped: number;
    bytes: number;
    fileName: string;
    /** False when a write failed part way through; `rows`/`bytes` then describe the short file. */
    complete: boolean;
    error: string | null;
}
/** Hand a finished in-memory file to the user. */
type CsvDownload = (fileName: string, blob: Blob) => void;
/**
 * Save a Blob through a temporary `<a download>`. The default for in-memory
 * recordings; needs a DOM, which it looks for only when called.
 */
declare function downloadCsvBlob(fileName: string, blob: Blob): void;
/** Options for {@link createCsvTableWriter}. */
interface CsvTableWriterOptions {
    /** Shown in results and log lines; also the download name in memory mode. */
    fileName: string;
    /** The heading row, written first. */
    header: readonly unknown[];
    /** A second heading row of units. Omit or pass null for none. */
    units?: readonly unknown[] | null;
    /**
     * Where the bytes go. A promise is allowed — rows queue until it settles,
     * so a file can be opened asynchronously without dropping the rows that
     * arrive meanwhile; a rejection ends the recording like a failed write.
     * Omit, or pass null, to buffer in memory and hand the file to `download`
     * on `stop()`.
     */
    sink?: CsvByteSink | Promise<CsvByteSink> | null;
    /** Memory mode only: receives the finished file. Defaults to {@link downloadCsvBlob}. */
    download?: CsvDownload;
    /** How often buffered rows are handed to the sink. */
    flushIntervalMs?: number;
    log?: CsvRecorderLog;
    /**
     * Called once, from the writer's own timeline, when a write fails and the
     * recording is abandoned. Receives what `stop()` would return. `active` is
     * already false by then; the page should repaint and say so somewhere the
     * user will see it (the log line this module writes is not enough on its
     * own). Not called for a failure discovered inside `stop()` — the caller
     * already has the result in hand.
     */
    onError?: (result: CsvFileResult & {
        complete: false;
        error: string;
    }) => void;
}
/** One CSV file being written. See {@link createCsvTableWriter}. */
interface CsvTableWriter {
    /** Append one row. Returns false once the writer is no longer active. */
    pushCells(cells: readonly unknown[]): boolean;
    /** Close the file (or download the buffer) and report what actually landed. Idempotent. */
    stop(): Promise<CsvFileResult>;
    /** What the file holds so far. */
    result(): CsvFileResult;
    readonly active: boolean;
    /** Rows accepted so far — the live counter a page shows while recording. */
    readonly rowsAccepted: number;
    readonly fileName: string;
}
/**
 * Start writing one CSV file: the header (and units) rows go out at once,
 * then every {@link CsvTableWriter.pushCells} row, flushed every
 * `flushIntervalMs`.
 */
declare function createCsvTableWriter(opts: CsvTableWriterOptions): CsvTableWriter;
/** One data column of a {@link createCsvRecorder} file. */
interface CsvRecorderColumn {
    name: string;
    kind?: FieldKind;
    unit?: string | null;
    header?: string;
}
/** A frame as {@link createCsvRecorder} reads it — an ObjectCluster fits. */
interface CsvRecorderFrame {
    fields: readonly {
        name: string;
        value: unknown;
        kind: FieldKind;
    }[];
}
/** Options for {@link createCsvRecorder}. */
interface CsvRecorderOptions {
    /** Names the file; called once per `start()`, so a name can carry the device id or a trial name. */
    fileNameFn?: () => string;
    /**
     * Stream to a file the user picks (default). Set false, or run in a browser
     * without `showSaveFilePicker`, to buffer in memory and download on `stop()`.
     */
    preferFileSystemAccess?: boolean;
    /** Emit a second header row of units (default true). */
    unitsRow?: boolean;
    /** Emit a leading `HostTime_ms` (default true). */
    hostTimeColumn?: boolean;
    log?: CsvRecorderLog;
    /** See {@link CsvTableWriterOptions.onError}. */
    onError?: CsvTableWriterOptions['onError'];
    /** Memory mode only: receives the finished file. Defaults to {@link downloadCsvBlob}. */
    download?: CsvDownload;
}
/** A {@link createCsvRecorder} instance. */
interface CsvRecorder {
    /**
     * Open a file and write the header. Must be called from a user gesture
     * when `preferFileSystemAccess` is on. Resolves false if the user
     * cancelled the picker, or there was nothing to record.
     */
    start(columns: readonly CsvRecorderColumn[]): Promise<boolean>;
    /** Append one frame. Returns false when the row was refused. */
    push(hostMs: number, frame: CsvRecorderFrame): boolean;
    stop(): Promise<CsvFileResult>;
    readonly active: boolean;
}
/**
 * Create a CSV recorder for {@link ObjectCluster} frames.
 *
 * Each row is `HostTime_ms` (optional), the raw `TIMESTAMP` tick counter, and
 * then the data columns the page derived from the first frame — typically
 * with `objectClusterColumns`.
 */
declare function createCsvRecorder(opts?: CsvRecorderOptions): CsvRecorder;

/** NUS primary service UUID. */
declare const NUS_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
/** NUS TX characteristic UUID (host writes to this). */
declare const NUS_TX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
/** NUS RX characteristic UUID (host subscribes to notifications from this). */
declare const NUS_RX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
/** Nordic Secure DFU service UUID (buttonless DFU). */
declare const NORDIC_DFU_SERVICE = "0000fe59-0000-1000-8000-00805f9b34fb";
/** Nordic buttonless DFU control-point characteristic (without bond sharing). */
declare const NORDIC_DFU_BUTTONLESS_WITHOUT_BONDS = "8ec90003-f315-4f60-9fb8-838830daea50";
/** Nordic buttonless DFU control-point characteristic (with bond sharing). */
declare const NORDIC_DFU_BUTTONLESS_WITH_BONDS = "8ec90004-f315-4f60-9fb8-838830daea50";
/** Buttonless DFU control-point op-code that reboots the device into the bootloader. */
declare const NORDIC_DFU_OP_ENTER_BOOTLOADER = 1;
/** Upper-nibble command classes used in protocol headers. */
declare const ASM_COMMAND: Readonly<{
    readonly READ: 16;
    readonly WRITE: 32;
    readonly RESPONSE: 48;
    readonly ACK: 64;
    readonly NACK_BAD_HEADER_COMMAND: 80;
    readonly NACK_BAD_HEADER_PROPERTY: 96;
    readonly NACK_GENERIC: 112;
    readonly ACK_NEXT_STAGE: 128;
}>;
type AsmCommand = (typeof ASM_COMMAND)[keyof typeof ASM_COMMAND];
/** Lower-nibble property IDs used in protocol headers. */
declare const ASM_PROPERTY: Readonly<{
    readonly STATUS1: 1;
    readonly DATA: 2;
    readonly PRODUCTION_CONFIGURATION: 3;
    readonly OPERATIONAL_CONFIGURATION: 4;
    readonly TIME: 5;
    readonly DFU_MODE: 6;
    readonly PENDING_EVENTS: 7;
    readonly TEST_MODE: 8;
    readonly DEBUG_COMMAND: 9;
    readonly STREAM_MODE: 10;
    readonly DEVICE_DISCONNECT: 11;
    readonly STATUS2: 12;
    readonly CALIBRATION: 13;
}>;
type AsmProperty = (typeof ASM_PROPERTY)[keyof typeof ASM_PROPERTY];
/** Stream mode payload values. */
declare const STREAM_MODE: Readonly<{
    readonly ENABLE: 1;
    readonly DISABLE: 2;
}>;
/** Test mode IDs documented by Verisense firmware. */
declare const TEST_MODE_ID: Readonly<{
    readonly STOP: 0;
    readonly FLASH_8MB_1: 1;
    readonly FLASH_8MB_2: 2;
    readonly FLASH_128MB_512MB: 3;
    readonly EEPROM: 4;
    readonly ACCEL1_LIS2DW12: 5;
    readonly BATTERY_VOLTAGE: 6;
    readonly USB_POWER: 7;
    readonly ACCEL2_GYRO_LSM6DS3: 8;
    readonly PPG_MAX86XXX: 9;
    readonly BIOZ_MAX30002: 11;
    readonly ACCEL2_GYRO_LSM6DSV: 12;
    readonly MAG_LIS2MDL: 13;
    readonly ALL_TESTS: 255;
}>;
type TestModeId = (typeof TEST_MODE_ID)[keyof typeof TEST_MODE_ID];
/** Debug command IDs documented by Verisense firmware. */
declare const DEBUG_COMMAND_ID: Readonly<{
    readonly FLASH_LOOKUP_TABLE_READ: 1;
    readonly FLASH_LOOKUP_TABLE_ERASE: 2;
    readonly RWC_SCHEDULER_READ: 3;
    readonly ERASE_128MB_512MB_FLASH: 4;
    readonly ERASE_8MB_FLASH_1: 5;
    readonly ERASE_8MB_FLASH_2: 6;
    readonly ERASE_OPERATIONAL_CONFIG: 7;
    readonly ERASE_PRODUCTION_CONFIG: 8;
    readonly CLEAR_PENDING_EVENTS: 9;
    readonly ERASE_FLASH_AND_LOOKUP_TABLE: 10;
    readonly TEST_DATA_TRANSFER_LOOP: 11;
    readonly LOAD_TEST_LOOKUP_TABLE: 12;
    readonly LED_TEST: 13;
    readonly MAX86XXX_LED_TEST: 14;
    readonly CHECK_PAYLOAD_CRC_ERRORS: 15;
    readonly READ_EVENT_LOG: 16;
    readonly POWER_PROFILER_TEST: 17;
    readonly READ_RECORD_BUFFER_DETAILS: 18;
    readonly SYSTEM_RESET: 19;
    readonly IC_POWER_CONSUMPTION_TEST: 20;
    readonly DELETE_ALL_BONDS: 21;
    readonly BLE_LINK_PARAMS_READ: 22;
    readonly BLE_LINK_OPTIMIZE: 23;
    /** Streamed MAX32674C algorithm-hub firmware (.msbl) upload (factory). The
     * byte after this id is a HUB_FW_UPLOAD_STAGE sub-stage. */
    readonly HUB_FW_UPLOAD: 24;
}>;
type DebugCommandId = (typeof DEBUG_COMMAND_ID)[keyof typeof DEBUG_COMMAND_ID];
/**
 * Byte indices into the Verisense operational config blob (`op[OP_IDX.xxx]`).
 * Index 0 is the config version byte (must be 0x5A for a valid config).
 */
declare const OP_IDX: Readonly<{
    readonly GEN_CFG_0: 1;
    readonly GEN_CFG_1: 2;
    readonly GEN_CFG_2: 3;
    readonly GEN_CFG_3: 4;
    readonly ACCEL1_CFG_0: 5;
    readonly ACCEL1_CFG_1: 6;
    readonly ACCEL1_CFG_2: 7;
    readonly ACCEL1_CFG_3: 8;
    readonly GYRO_ACCEL2_CFG_0: 10;
    readonly GYRO_ACCEL2_CFG_1: 11;
    readonly GYRO_ACCEL2_CFG_2: 12;
    readonly GYRO_ACCEL2_CFG_3: 13;
    readonly GYRO_ACCEL2_CFG_4: 14;
    readonly GYRO_ACCEL2_CFG_5: 15;
    readonly GYRO_ACCEL2_CFG_6: 16;
    readonly GYRO_ACCEL2_CFG_7: 17;
    readonly LSM6DSV_CFG_0: 18;
    readonly LSM6DSV_CFG_1: 19;
    readonly LSM6DSV_CFG_2: 20;
    readonly START_TIME: 21;
    readonly END_TIME: 25;
    readonly INACTIVE_TIMEOUT: 29;
    readonly BLE_RETRY_COUNT: 30;
    readonly BLE_TX_POWER: 31;
    readonly BLE_DATA_TRANS_WKUP_INT_HRS: 32;
    readonly BLE_DATA_TRANS_WKUP_TIME: 33;
    readonly BLE_DATA_TRANS_WKUP_DUR: 35;
    readonly BLE_DATA_TRANS_RETRY_INT: 36;
    readonly BLE_STATUS_WKUP_INT_HRS: 38;
    readonly BLE_STATUS_WKUP_TIME: 39;
    readonly BLE_STATUS_WKUP_DUR: 41;
    readonly BLE_STATUS_RETRY_INT: 42;
    readonly BLE_RTC_SYNC_WKUP_INT_HRS: 44;
    readonly BLE_RTC_SYNC_WKUP_TIME: 45;
    readonly BLE_RTC_SYNC_WKUP_DUR: 47;
    readonly BLE_RTC_SYNC_RETRY_INT: 48;
    readonly ADC_CHANNEL_SETTINGS_0: 50;
    readonly ADC_CHANNEL_SETTINGS_1: 51;
    readonly ADAPTIVE_SCHEDULER_INT: 52;
    readonly ADAPTIVE_SCHEDULER_FAILCOUNT_MAX: 54;
    readonly PPG_REC_DUR_SECS_LSB: 55;
    readonly PPG_REC_DUR_SECS_MSB: 56;
    readonly PPG_REC_INT_MINS_LSB: 57;
    readonly PPG_REC_INT_MINS_MSB: 58;
    readonly PPG_FIFO_CONFIG: 59;
    readonly PPG_MODE_CONFIG2: 60;
    readonly PPG_MA_DEFAULT: 61;
    readonly PPG_MA_MAX_RED_IR: 62;
    readonly PPG_MA_MAX_GREEN_BLUE: 63;
    readonly PPG_AGC_TARGET_PERCENT_OF_RANGE: 64;
    readonly PPG_MA_LED_PILOT: 66;
    readonly PPG_DAC1_CROSSTALK: 67;
    readonly PPG_DAC2_CROSSTALK: 68;
    readonly PPG_DAC3_CROSSTALK: 69;
    readonly PPG_DAC4_CROSSTALK: 70;
    readonly PROX_AGC_MODE: 71;
    readonly OP_CONFIG_VERSION: 9;
    readonly LIGHT_GAIN_INDEX: 72;
    readonly LIGHT_EXPOSURE_INDEX: 73;
    readonly LIGHT_CONFIG: 74;
    readonly LIGHT_SAMPLE_RATE_INDEX: 75;
    readonly SKIN_TEMP_CONFIG: 76;
    readonly SKIN_TEMP_SAMPLE_RATE_INDEX: 77;
    readonly ALGO_OP_MODE: 78;
    readonly ALGO_REPORT_MODE_RATE: 79;
    readonly ALGO_CONTROL: 80;
    readonly ALGO_INITIAL_HR: 81;
    readonly LED_AUTO_BRIGHTNESS_CFG: 82;
    readonly LED_MAX_BRIGHTNESS: 83;
    readonly LED_LUX_THRESHOLD: 84;
    readonly PERSON_HEIGHT_CM: 86;
    readonly PERSON_WEIGHT_KG: 88;
    readonly PERSON_AGE: 90;
    readonly PERSON_GENDER: 91;
}>;
type OpIdx = keyof typeof OP_IDX;
/** Minimum firmware version that supports the BLE-link debug commands
 * (read/optimize connection parameters). */
declare const BLE_LINK_MIN_FW: Readonly<{
    major: 1;
    minor: 4;
    internal: 23;
}>;
/** Human-readable labels for Verisense stream-packet sensor IDs. Each ID maps to
 * the device part(s) that produce that stream (some streams interleave several
 * physical sensors, e.g. id 6 = LSM6DSV accel + gyro + mag). */
declare const VERISENSE_STREAM_SENSOR_LABELS: Readonly<{
    readonly 1: "ADC (GSR / Battery)";
    readonly 2: "Accel 1 (LIS2DW12)";
    readonly 3: "Accel 2 + Gyro (LSM6DS3)";
    readonly 4: "PPG (MAX86xxx)";
    readonly 6: "Accel 2 + Gyro + Mag (LSM6DSV + LIS2MDL)";
    readonly 7: "Ambient Light (VD6283)";
    readonly 8: "Algo Hub (MAX32674 — HR + raw PPG)";
    readonly 9: "Skin Temperature (MLX90632)";
}>;

interface VerisenseMessage {
    header: number;
    command: AsmCommand;
    property: AsmProperty;
    payloadLength: number;
    payload: Uint8Array;
}
/** Build a protocol header byte from command/property nibbles. */
declare function buildHeader(command: AsmCommand, property: AsmProperty): number;
/** Decode a protocol header byte into command/property fields. */
declare function parseHeader(header: number): {
    command: AsmCommand;
    property: AsmProperty;
};
/** Build a complete protocol message (header + 16-bit LE payload length + payload bytes). */
declare function buildMessage(command: AsmCommand, property: AsmProperty, payloadBytes?: Uint8Array | number[]): Uint8Array;
/** Parse a complete protocol message into structured fields. */
declare function parseMessage(msg: Uint8Array): VerisenseMessage;
declare function isAckCommand(command: AsmCommand): boolean;
declare function isNackCommand(command: AsmCommand): boolean;
/** Convert a pending-events payload (property IDs) into a typed array. */
declare function parsePendingEvents(payload: Uint8Array): AsmProperty[];

/** Format a single byte as an uppercase `0xNN` string. */
declare function formatByteAsHex(v: number): string;
/** Format bytes as `[0xAA, 0xBB, ...]`. */
declare function formatByteArrayAsHex(bytes: ArrayLike<number> | ArrayBuffer | null | undefined): string;
/** Parse text containing hex bytes like `0x5A, 00 12` into a Uint8Array. */
declare function parseHexByteString(text: string): Uint8Array;
/** A Verisense firmware version triple (major.minor.internal). */
interface VerisenseFirmwareVersion {
    major: number;
    minor: number;
    internal: number;
}
/**
 * Compare two firmware version triples. Returns a negative number if `a < b`,
 * positive if `a > b`, and 0 if equal. Missing or non-numeric components are
 * treated as 0.
 */
declare function compareVerisenseFirmwareVersion(a: Partial<VerisenseFirmwareVersion> | null | undefined, b: Partial<VerisenseFirmwareVersion> | null | undefined): number;
/** Format a firmware version triple as `"major.minor.internal"`, or `"unknown"`
 * when the version is null/undefined. */
declare function formatVerisenseFirmwareVersion(v: Partial<VerisenseFirmwareVersion> | null | undefined): string;
/** Human-readable label for a Verisense stream-packet sensor ID, with a
 * `"Sensor 0xNN"` hex fallback for unknown IDs. */
declare function getVerisenseStreamSensorLabel(sensorId: number): string;
interface PendingEventPropertyLabel {
    value: number;
    hex: string;
    property: string;
}
/** Label pending-event property values with both enum name and hex representation. */
declare function formatPendingEventProperties(pendingProps: ArrayLike<number> | null | undefined): PendingEventPropertyLabel[];
/**
 * Convert a UTC unix-ms instant to the "local civil" timestamp domain used by
 * the Verisense real-world clock: unix ms with the host's local timezone
 * offset baked in, so that hour-of-day of the raw value equals the wall-clock
 * hour where the base station is.
 *
 * This is the documented time-sync contract ("synchronises the sensor's
 * real-world clock with the Base Station's local time" - Verisense
 * communication protocol) and what the downstream file parser assumes: it
 * evaluates midnight/midday CSV-split boundaries on the raw RWC value in a
 * pinned GMT+0 calendar, and labels CSV timestamp columns
 * "Unix_ms_plus_local_time_zone_offset".
 *
 * Note `getTimezoneOffset()` is evaluated at `utcMillis` itself, so the DST
 * rule in effect at that instant is applied.
 */
declare function utcToLocalCivilMillis(utcMillis?: number): number;
/** Current time in the Verisense local-civil RWC domain, in whole unix seconds. */
declare function localCivilUnixSecondsNow(): number;
/**
 * Compute CRC-16/CCITT-FALSE over `bytes`.
 *
 * Parameters: poly=0x1021, init=0xFFFF, xorOut=0x0000.
 * Matches the C# `ComputeCRC` implementation used by Verisense firmware.
 */
declare function crc16_ccitt_false(bytes: Uint8Array): number;
/**
 * Convert any reasonable representation of an operational config to a
 * `Uint8Array`. Throws if the input type is unrecognised.
 */
declare function normalizeOperationalConfig(payload: Uint8Array | ArrayBuffer | number[] | {
    buffer: ArrayBuffer;
    byteOffset?: number;
    byteLength?: number;
} | null | undefined): Uint8Array | null;
/** Alias for arbitrary protocol byte payload normalization. */
declare function normalizeBytePayload(payload: Uint8Array | ArrayBuffer | number[] | {
    buffer: ArrayBuffer;
    byteOffset?: number;
    byteLength?: number;
} | null | undefined): Uint8Array | null;
/**
 * Derive the 6-digit pairing PIN from a Verisense unique identifier.
 *
 * The PIN is built from digits 2, 4 and 6 (1-based) of the identifier,
 * followed by the decimal value of the final byte padded to 3 digits.
 */
declare function computeVerisensePairingPin(uniqueId: string): string;
interface ProductionConfig {
    hardware: string;
    firmware: string;
    asmid: string;
    configHeader: number;
    revHwMajor?: number;
    revHwMinor?: number;
    revHwInternal?: number;
    revFwMajor?: number;
    revFwMinor?: number;
    revFwInternal?: number;
}
interface ProductionConfigBuildOptions {
    manufacturingOrderNumberHex: string;
    macIdHex: string;
    revHwMajor: number;
    revHwMinor: number;
    revFwMajor: number;
    revFwMinor: number;
    revFwInternal?: number;
    revHwInternal?: number;
    passkeyId?: string;
    passkey?: string;
    advertisingNamePrefix?: string;
    dfuEnabled?: boolean;
}
interface ProductionConfigFull extends ProductionConfig {
    manufacturingOrderNumber: string;
    macId: string;
    uniqueIdentifier: string;
    revHwMajor: number;
    revHwMinor: number;
    revHwInternal: number;
    revFwMajor: number;
    revFwMinor: number;
    revFwInternal: number;
    passkeyId: string;
    passkey: string;
    advertisingNamePrefix: string;
    dfuEnabled: boolean;
}
interface VerisenseStatusFlags {
    usbPluggedIn: boolean;
    recordingPaused: boolean;
    flashIsFull: boolean;
    powerIsGood: boolean;
    adaptiveSchedulerOn: boolean;
    dfuServiceOn: boolean;
    firstBoot: boolean;
    repeatedBatteryMeasurement: boolean;
}
interface VerisenseStatusPayload {
    uniqueIdentifier: string;
    sourceStatusProperty: 'status1' | 'status2';
    statusTimestampSeconds: number;
    batteryMilliVolts: number;
    batteryPercent: number;
    lastOkTransferSeconds: number;
    lastFailTransferSeconds: number;
    memoryFreeKb: number;
    memoryCapacityKb: number | null;
    memoryUsedKb: number | null;
    /** kB of FULL (ready-to-sync) flash banks. Only populated for payloads >= 57 bytes. */
    memoryFullBanksKb: number | null;
    /** kB of 2DEL (partially-deleted) flash banks. Only populated for payloads >= 57 bytes. */
    memoryTwoDelBanksKb: number | null;
    /** kB of BAD flash banks. Only populated for payloads >= 57 bytes. */
    memoryBadBanksKb: number | null;
    statusFlags: VerisenseStatusFlags | null;
    batteryFallCounter: number | null;
    /** Byte 64 bit0 (charger chip present). Null for legacy payloads (<65 bytes). */
    chargerPresent: boolean | null;
    /** Byte 64 bits1..3 (BatteryChargerStatus_t). Null for legacy payloads (<65 bytes). */
    chargerStatusCode: number | null;
    /** Decoded charger status enum label from chargerStatusCode. */
    chargerStatusName: 'CHARGER_STATUS_BAD_BATTERY' | 'CHARGER_STATUS_CHARGING' | 'CHARGER_STATUS_CHARGING_COMPLETE' | 'CHARGER_STATUS_POWER_DOWN' | 'CHARGER_STATUS_TRICKLE_CHARGING' | 'CHARGER_STATUS_NOT_READ' | 'CHARGER_STATUS_UNKNOWN' | null;
    /**
     * Byte 65 bit0 (second status-flags byte — byte 26's flags are full): the
     * installed bootloader's DFU mode has the USB CDC transport (settings page
     * reports bootloader version >= 3), so USB DFU is available on this unit.
     * Null when the firmware predates the field (payload < 66 bytes) — treat
     * as unknown, not as unsupported.
     */
    usbDfuBootloader: boolean | null;
}
interface VerisenseUnixAndHumanTimestamp {
    unix: number;
    human: string;
}
interface VerisenseStatusPayloadForLog extends VerisenseStatusPayload {
    statusTimestamp: VerisenseUnixAndHumanTimestamp;
    lastOkTransfer: VerisenseUnixAndHumanTimestamp;
    lastFailTransfer: VerisenseUnixAndHumanTimestamp;
}
type VerisenseChargerChipFamily = 'LM3658D' | 'LTC4123' | 'XC6803' | 'UNKNOWN';
/** Infer charger chip family from hardware revision fields in production config. */
declare function inferVerisenseChargerChipFamily(revHwMajor: number, revHwMinor: number, revHwInternal: number): VerisenseChargerChipFamily;
/** Return chip-specific charger status text for a parsed 3-bit status code. */
declare function describeVerisenseChargerStatus(chipFamily: VerisenseChargerChipFamily, statusCode: number): string;
/** Format charger summary text for UIs, e.g. "XC6803: Charge completed". */
declare function formatVerisenseChargerStatus(status: Pick<VerisenseStatusPayload, 'chargerPresent' | 'chargerStatusCode' | 'chargerStatusName'>, hw?: {
    revHwMajor?: number;
    revHwMinor?: number;
    revHwInternal?: number;
}): string;
interface VerisenseSchedulerDebugPayload {
    currentTimeUnixSeconds: number;
    bleControlCounter: 'data-transfer' | 'status1' | 'rtc-sync' | 'status2' | 'never' | 'unknown';
    pendingDataTransferUnixSeconds: number;
    pendingStatus1UnixSeconds: number;
    pendingRtcSyncUnixSeconds: number;
    pendingRetryUnixSeconds: number;
    retryCount: number;
    retryOperation: 'ble-off' | 'ble-on' | 'unknown';
    adaptiveScheduler?: {
        nextUnixSeconds: number;
        enabled: boolean;
        syncFailCounter: number;
    };
    ltfRetry?: {
        nextUnixSeconds: number;
        currentOperation: 'flash-write-retry-inactive' | 'short-flash-write-retry' | 'attempt-flash-write' | 'long-flash-write-retry' | 'sensor-paused-until-usb-plug-in' | 'unknown';
        failCounterShort: number;
        failCounterLong: number;
    };
    pendingStatus2UnixSeconds?: number;
    ppgMeasurementUnixSeconds?: number;
    stepCounterResetUnixSeconds?: number;
    sensorInactivityUnixSeconds?: number;
}
interface VerisenseSchedulerDebugPayloadForLog extends VerisenseSchedulerDebugPayload {
    currentTime: VerisenseUnixAndHumanTimestamp;
    pendingDataTransfer: VerisenseUnixAndHumanTimestamp;
    pendingStatus1: VerisenseUnixAndHumanTimestamp;
    pendingRtcSync: VerisenseUnixAndHumanTimestamp;
    pendingRetry: VerisenseUnixAndHumanTimestamp;
    pendingStatus2?: VerisenseUnixAndHumanTimestamp;
    ppgMeasurement?: VerisenseUnixAndHumanTimestamp;
    stepCounterReset?: VerisenseUnixAndHumanTimestamp;
    sensorInactivity?: VerisenseUnixAndHumanTimestamp;
    adaptiveScheduler?: VerisenseSchedulerDebugPayload['adaptiveScheduler'] & {
        nextTime: VerisenseUnixAndHumanTimestamp;
    };
    ltfRetry?: VerisenseSchedulerDebugPayload['ltfRetry'] & {
        nextTime: VerisenseUnixAndHumanTimestamp;
    };
}
interface VerisenseBleLinkDebugPayload {
    attMtu: number;
    maxDataLength: number;
    connectionIntervalUnits: number;
    connectionIntervalMs: number;
    txPhy: number;
    rxPhy: number;
    optimizationResult: number;
    isConnected: boolean;
}
interface VerisenseEventLogEntry {
    index: number;
    eventId: number;
    eventName: string;
    timestampUnixSeconds: number | null;
    batteryMilliVolts: number | null;
}
/** Upper bound for a plausible device timestamp (2100-01-01 UTC in unix
 * seconds). Values beyond this are uninitialised/garbage bytes, not dates. */
declare const VERISENSE_MAX_PLAUSIBLE_UNIX_SECONDS = 4102444800;
/**
 * Format a device-RWC timestamp (unix seconds) as raw + human-readable datetime.
 *
 * The device RWC lives in the "local civil" domain (unix seconds with the
 * base station's timezone offset already baked in - see
 * {@link utcToLocalCivilMillis}), so the value is rendered VERBATIM via the
 * Date UTC accessors: the wall-clock time shown is exactly what the device's
 * clock reads. Rendering with the local-time accessors would apply the
 * browser's timezone offset a second time.
 */
declare function formatVerisenseUnixAndHuman(unixSeconds: number): VerisenseUnixAndHumanTimestamp;
/** Convert parsed status payload into an object with human-readable timestamps for logs. */
declare function formatStatusPayloadForLog(status: VerisenseStatusPayload): VerisenseStatusPayloadForLog;
/** Convert parsed scheduler payload into an object with human-readable timestamps for logs. */
declare function formatSchedulerPayloadForLog(parsed: VerisenseSchedulerDebugPayload): VerisenseSchedulerDebugPayloadForLog;
interface VerisenseRecordBufferDetails {
    bufferIndex: number;
    bufferState: number;
    packagedPayloadIndex: number;
    currentByteIndexForSensorData: number;
    usedBufferLength: number;
    fifoTicks: number;
    dataTimestampRwcMinutes: number;
    dataTimestampRwcTicks: number;
    temperatureData: number;
    dataTimestampUcClockMinutes: number | null;
    dataTimestampUcClockTicks: number | null;
}
interface VerisenseLookupTableEntry {
    bankIndex: number;
    statusCode: number;
    statusName: 'Full' | '2Del' | 'Emty' | 'Bad' | 'NUse' | 'Zero' | 'Unknown';
    pendingEepromWrite: boolean;
    payloadIndex: number;
}
interface VerisenseLookupTablePayload {
    head: number | null;
    tail: number | null;
    entries: VerisenseLookupTableEntry[];
}
/** Convert unix seconds into Verisense 7-byte RTC payload (4-byte minutes + 3-byte ticks). */
declare function unixSecondsToAsmRtcBytes(unixSeconds: number): Uint8Array;
/** Convert Verisense 7-byte RTC payload into unix seconds. */
declare function asmRtcBytesToUnixSeconds(rtc7: Uint8Array): number;
/** Convert Verisense 8-byte minute counter payload into unix seconds. */
declare function asmRtcMinutesBytesToUnixSeconds(minutes8: Uint8Array): number;
/**
 * Build a production configuration payload (56 bytes) from structured options.
 * This matches the Python tooling layout used by ASM_BLE.py / ASM_Device.py.
 */
declare function buildProductionConfigPayload(opts: ProductionConfigBuildOptions): Uint8Array;
/** Parse production configuration with optional passkey/name/flag fields. */
declare function parseProductionConfigPayloadFull(response: Uint8Array): ProductionConfigFull;
/**
 * Parse STATUS1/STATUS2 payload into a typed object.
 *
 * This ports the core byte parsing from ASM_Device.parse_status while keeping
 * the output concise and UI-friendly.
 */
declare function parseStatusPayload(response: Uint8Array, sourceStatusProperty?: 'status1' | 'status2'): VerisenseStatusPayload;
/** Parse scheduler debug response payload from DEBUG_COMMAND_ID.RWC_SCHEDULER_READ. */
declare function parseSchedulerDebugPayload(payload: Uint8Array): VerisenseSchedulerDebugPayload;
/** Decoded view of the BLE-link `optimizationResult` byte returned by the
 * optimize debug command: bit 7 = device reports "not connected" (the other
 * bits are then meaningless), bit 0 = a PHY change was requested, bit 1 = a
 * connection-interval change was requested, bit 2 = a data-length change was
 * requested. */
interface VerisenseBleOptimizationResult {
    notConnected: boolean;
    phyRequested: boolean;
    connIntervalRequested: boolean;
    dataLengthRequested: boolean;
    resultMask: number;
}
/** Decode the `optimizationResult` byte from {@link parseBleLinkDebugPayload}
 * (see {@link VerisenseBleOptimizationResult} for the bit meanings). */
declare function decodeVerisenseBleOptimizationResult(resultByte: number): VerisenseBleOptimizationResult;
/** Parse debug payload from BLE link read/optimize commands. */
declare function parseBleLinkDebugPayload(payload: Uint8Array): VerisenseBleLinkDebugPayload;
/** Parse debug payload listing bank indexes with bad CRC (2-byte LE entries). */
declare function parsePayloadCrcErrorBankIndexes(payload: Uint8Array): number[];
/** Parse 8-byte debug event-log entries. */
declare function parseEventLogPayload(payload: Uint8Array): VerisenseEventLogEntry[];
/** Parse record-buffer details payload (26-byte current layout, 19-byte legacy layout). */
declare function parseRecordBufferDetailsPayload(payload: Uint8Array): VerisenseRecordBufferDetails[];
/**
 * Infer the lookup-table bank count from a raw debug payload length. The payload
 * is 3 bytes per bank, optionally prefixed with a 4-byte head/tail block.
 * Returns 0 if the length matches neither layout.
 */
declare function inferVerisenseLookupBankCount(payloadLen: number): number;
/**
 * Parse lookup-table debug payload entries (3 bytes per bank), with optional
 * 4-byte tail/head prefix present in older firmware debug responses. When
 * `totalBanks` is omitted it is inferred from the payload length via
 * {@link inferVerisenseLookupBankCount}.
 */
declare function parseLookupTablePayload(payload: Uint8Array, totalBanks?: number): VerisenseLookupTablePayload;
/**
 * Parse the production config response payload into a structured object.
 */
declare function parseProductionConfigPayload(response: Uint8Array): ProductionConfig;
/**
 * Firmware default passkeys by passkey ID: a production config programmed
 * with passkey ID "01" pairs with the fixed PIN "123456". Other IDs have no
 * fixed default (ID "00" uses the per-device derived PIN — see
 * {@link computeVerisensePairingPin}).
 */
declare const VERISENSE_DEFAULT_PASSKEY_BY_ID: Readonly<Record<string, string>>;
/** The fixed passkey for a passkey ID, or undefined when the ID has none
 * (leave the passkey bytes unset in the production config). */
declare function defaultVerisensePasskeyForId(passkeyId: string | null | undefined): string | undefined;
/** Component parts of a Verisense advertised BLE name. */
interface VerisenseAdvertisedNameParts {
    /** Name prefix from the production config (normally "Verisense"). */
    prefix: string;
    /** 2-char passkey ID from the production config. */
    passkeyId: string;
    /** 12-hex unique identifier (8-hex manufacturing order + 4-hex MAC ID). */
    uniqueId: string;
}
/**
 * Build the name a Verisense sensor advertises over BLE:
 * `<prefix>-<passkeyId>-<uniqueId>` (e.g. "Verisense-01-25112101B10F").
 * Returns null when any part is missing — matches how apps derive the name
 * from a parsed production config that may be blank/erased.
 */
declare function buildVerisenseAdvertisedName(parts: Partial<VerisenseAdvertisedNameParts>): string | null;
/**
 * Split a Verisense advertised name back into its parts. The unique ID is the
 * final `-`-separated token; the passkey ID the token before it; anything
 * earlier (which may itself contain `-`) is the prefix. Returns null when the
 * name does not have at least three tokens.
 */
declare function parseVerisenseAdvertisedName(name: string | null | undefined): VerisenseAdvertisedNameParts | null;
/**
 * The 4-hex MAC ID from a Verisense advertised name (the advertised name ends
 * with the unique ID = manufacturing order + MAC; its last 4 hex chars are
 * the MAC ID). Returns null when the tail is not valid hex.
 */
declare function deriveVerisenseMacIdFromName(name: string | null | undefined): string | null;
/**
 * Short device tag for file names (e.g. "…-B10F-…"): the last 4 hex chars of
 * a device unique ID or advertised name. Returns "" when unknown so callers
 * can omit it cleanly.
 */
declare function verisenseDeviceFileTag(idOrName: string | null | undefined): string;

type ParsedSplitReason = 'midday-midnight-boundary' | 'config-change' | 'timestamp-discontinuity' | 'power-reset';
interface EvaluateParsedSplitInput {
    prevTimestampSec: number;
    currTimestampSec: number;
    expectedDeltaSec?: number;
    timestampToleranceSec?: number;
    prevConfigSignature?: string | null;
    currConfigSignature?: string | null;
    powerResetDetected?: boolean;
}
/** Build a binary upload file name: yyMMdd_HHmmss_00000.bin */
declare function buildUploadBinaryFileName(uploadDate: Date, firstPayloadIndex: number): string;
/**
 * Ensure a nested directory path exists under a root directory handle, creating
 * each level as needed, and return the leaf handle. Browser-only (File System
 * Access API) — the app obtains `root` from `showDirectoryPicker()` when the
 * user selects an output location at transfer start.
 */
declare function ensureDirectoryPath(root: FileSystemDirectoryHandle, segments: string[]): Promise<FileSystemDirectoryHandle>;
/** Build parsed CSV file name: yyMMdd_HHmmss_DataSource_00000.csv */
declare function buildParsedCsvFileName(startDate: Date, dataSource: string, firstPayloadIndex: number): string;
/** Add duplicate suffix like " (2)" before extension. */
declare function applyDuplicateSuffix(fileName: string, duplicateIndex: number): string;
/** Return first non-colliding duplicate name for a target file name. */
declare function nextAvailableDuplicateFileName(fileName: string, existingNames: Iterable<string>): string;
/** Parse first payload index (uint16 LE) from a payload byte array. */
declare function getFirstPayloadIndex(payload: Uint8Array): number;
/**
 * Evaluate whether parsed CSV output should roll to a new file.
 * Rules mirror ASM-DES08 split conditions.
 */
declare function evaluateParsedFileSplit(input: EvaluateParsedSplitInput): {
    shouldSplit: boolean;
    reasons: ParsedSplitReason[];
};

type VerisenseHardwareFriendlyName = 'IMU' | 'GSR+' | 'SDK' | 'Pulse+';
interface VerisenseHardwareCapabilities {
    readonly secondGeneration: boolean;
    readonly supportsMagnetometer: boolean;
}
interface VerisenseHardwareRevision {
    readonly major: number;
    readonly minor: number;
    readonly internal: number;
}
interface VerisenseHardwareRevisionSource {
    readonly revHwMajor?: number | null;
    readonly revHwMinor?: number | null;
    readonly revHwInternal?: number | null;
}
declare const VERISENSE_HW_MAJOR_FRIENDLY_NAMES: Readonly<Record<number, VerisenseHardwareFriendlyName>>;
declare function getVerisenseHardwareFriendlyName(revHwMajor: number): VerisenseHardwareFriendlyName | null;
/**
 * Second-generation Verisense hardware is currently defined as:
 * - SR61.5+
 * - SR68.9+
 * - Any future major revision above SR68
 */
declare function isVerisenseSecondGenerationHardware(revHwMajor: number, revHwMinor: number): boolean;
declare function getVerisenseHardwareCapabilities(revHwMajor: number, revHwMinor: number): VerisenseHardwareCapabilities;
/**
 * GSR-capable hardware. Mirrors the firmware's authoritative
 * `ShimBrd_isGsrSupportedForHwVersion` (shimmer_boards.c):
 * - SR62 (any revision)
 * - SR61 minor >= 5
 * - SR68 minor >= 5
 *
 * Deliberately NOT {@link isVerisenseSecondGenerationHardware}: that predicate
 * requires SR68 >= 9, but GSR arrived on the SR68 at minor revision 5.
 */
declare function isVerisenseGsrSupportedHardware(revHwMajor: number, revHwMinor: number): boolean;
/**
 * Hardware models with a permanently-attached rechargeable LiPo battery.
 * Mirrors the firmware's authoritative `ShimBrd_isLipoPresentForHwVersion`
 * (shimmer_boards.c):
 * - SR62 (any revision)
 * - SR61 minor >= 5
 * - SR68 minor >= 9
 *
 * On these boards the operational-config battery-type bit (GEN_CFG_2 bit 0,
 * Zinc-Air/NiMH) has no effect: the firmware hard-overrides the battery type
 * to LiPo regardless of the stored bit (`setBattType`, hal_asm_battery.c).
 * Config editors should therefore disable the Battery Type field on these
 * models rather than offer a choice that does nothing (DEV-809).
 */
declare function isVerisenseLipoBatteryHardware(revHwMajor: number, revHwMinor: number): boolean;
/**
 * Which physical sensor blocks a Verisense board carries. Each flag lines up
 * with an operational-config field group (see
 * `getVerisenseSupportedOperationalFieldGroupIds`), so callers can decide which
 * config groups are meaningful for the connected hardware.
 *
 * Derived from the firmware Model IC matrix
 * (verisense-firmware/docs/VERISENSE_MODEL_IC_MATRIX.md).
 */
interface VerisenseHardwareSensorSupport {
    /** 1st-gen low-power accel, LIS2DW12 (`accel1` group). */
    readonly accel1: boolean;
    /** 1st-gen gyro + accel2, LSM6DS3 (`gyro_accel2` group). */
    readonly gyroAccel2: boolean;
    /** 2nd-gen IMU + magnetometer, LSM6DSV + LIS2MDL (`lsm6dsv` group). */
    readonly imuGen2: boolean;
    /** Galvanic skin response front-end (`adc_gsr` group). */
    readonly gsr: boolean;
    /** Photoplethysmography front-end (`ppg` group). */
    readonly ppg: boolean;
    /** Ambient light sensor, VD6283 (`light` group). */
    readonly ambientLight: boolean;
    /** Skin temperature sensor, MLX90632 (`skin_temp` group). */
    readonly skinTemperature: boolean;
    /** Algorithm hub, MAX32674 (`algo` group). */
    readonly algorithmHub: boolean;
    /** 2xRGB status LEDs with auto-brightness (`led` group). */
    readonly ledAutoBrightness: boolean;
}
/**
 * Resolves which sensor blocks a given Verisense hardware revision carries,
 * derived from the firmware Model IC matrix
 * (verisense-firmware/docs/VERISENSE_MODEL_IC_MATRIX.md).
 *
 * Unknown / development hardware (e.g. SR64, or any unrecognised major
 * revision) reports every block as present so consumers never hide a setting
 * they cannot confidently rule out.
 */
declare function getVerisenseHardwareSensorSupport(revHwMajor: number, revHwMinor: number): VerisenseHardwareSensorSupport;
declare function getVerisenseHardwareRevision(source: VerisenseHardwareRevisionSource | null | undefined): VerisenseHardwareRevision | null;
declare function supportsVerisenseMagnetometer(source: VerisenseHardwareRevisionSource | null | undefined): boolean;
declare function formatVerisenseHardwareRevision(revHwMajor: number, revHwMinor: number, revHwInternal?: number, opts?: {
    prefix?: string;
    includeFriendlyName?: boolean;
}): string;
/**
 * Battery voltage scaling for streamed ADC battery samples.
 * Status responses already contain firmware-scaled battery values and should not use this helper.
 */
declare function getVerisenseStreamingBatteryVoltageMultiplier(revHwMajor: number, revHwMinor: number): number;

type VerisenseOperationalFieldKind = 'bit' | 'u8' | 'u16' | 'u32' | 'inactiveResume' | 'inactiveMinutes';
type VerisenseOperationalFieldOption = readonly [number, string];
interface VerisenseOperationalFieldDefinition {
    readonly key: string;
    readonly label: string;
    readonly desc: string;
    readonly kind: VerisenseOperationalFieldKind;
    readonly index: number;
    readonly shift?: number;
    readonly width?: number;
    readonly min?: number;
    readonly max?: number;
    readonly options?: readonly VerisenseOperationalFieldOption[];
}
declare const VERISENSE_OPERATIONAL_FIELD_SCHEMA: ({
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 1;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 2;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 3;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 4;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 5;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 6;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 7;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 8;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 8;
    shift: number;
    width: number;
    min: number;
    max: number;
    options?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 11;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 11;
    shift: number;
    width: number;
    min: number;
    max: number;
    options?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 12;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 13;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 14;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 15;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 16;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 17;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 17;
    shift: number;
    width: number;
    min: number;
    max: number;
    options?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 18;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 19;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 20;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 29;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 31;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 50;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 51;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 59;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 60;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: number;
    min: number;
    max: number;
    shift?: undefined;
    width?: undefined;
    options?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 71;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 72;
    min: number;
    max: number;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 73;
    min: number;
    max: number;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 74;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 75;
    min: number;
    max: number;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 76;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 78;
    min: number;
    max: number;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 79;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 79;
    shift: number;
    width: number;
    options?: undefined;
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 80;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 82;
    shift: number;
    width: number;
    options: (string | number)[][];
    min?: undefined;
    max?: undefined;
} | {
    key: string;
    label: string;
    desc: string;
    kind: string;
    index: 91;
    min: number;
    max: number;
    options: (string | number)[][];
    shift?: undefined;
    width?: undefined;
})[];
declare const VERISENSE_OP_CONFIG_BYTE_SIZE = 92;
type VerisenseOperationalField = VerisenseOperationalFieldDefinition;
declare function createBlankVerisenseOperationalConfig(byteSize?: number): Uint8Array;
declare function readVerisenseOperationalFieldValue(op: Uint8Array, field: VerisenseOperationalField): number;
declare function writeVerisenseOperationalFieldValue(op: Uint8Array, field: VerisenseOperationalField, rawValue: unknown): void;
declare function setVerisenseOperationalBitRange(op: Uint8Array, index: number, shift: number, width: number, rawValue: unknown): void;
/**
 * Enforce the USB/Bluetooth comms-channel interlock on an operational-config
 * buffer.
 *
 * A Verisense must never be configured with BOTH Bluetooth and USB disabled, or
 * it becomes unreachable for reconfiguration (the radio is the only wireless way
 * back in, and disabling USB removes the wired fallback). If a config has both
 * `BLUETOOTH_EN` and `USB_EN` cleared, this forces BOTH back on.
 *
 * This mirrors the firmware safeguard (`enforceCommsChannelInterlock` in
 * `ASM_Production/main.c`, applied on config write and parse). Enforcing it here
 * in the SDK means any consuming application is protected — a device can't be
 * stranded by a third-party tool writing 0/0.
 *
 * On firmware older than {@link VERISENSE_BLUETOOTH_OFF_MIN_FW} this is not
 * enough: there, Bluetooth off takes USB with it. See
 * {@link enforceVerisenseBluetoothOffFirmwareGuard}.
 *
 * Mutates `op` in place. Returns `true` if a correction was applied.
 */
declare function enforceVerisenseCommsChannelInterlock(op: Uint8Array): boolean;
/**
 * The first firmware on which `BLUETOOTH_EN = 0` leaves USB working (DEV-1096).
 *
 * ASM_Production handles USB events only while its SoftDevice is on, and before
 * this version it started the SoftDevice only for Bluetooth. With Bluetooth off,
 * USB therefore never enumerated either, and a write that turned Bluetooth off
 * over USB stopped USB at once. The sensor was left with no way back in but SWD.
 * {@link enforceVerisenseCommsChannelInterlock} cannot catch that, because USB
 * is still enabled in the config.
 */
declare const VERISENSE_BLUETOOTH_OFF_MIN_FW: VerisenseFirmwareVersion;
/** Whether the given firmware can run with Bluetooth disabled. Firmware whose
 * version is unknown cannot be assumed to. */
declare function supportsVerisenseBluetoothOff(fw: Partial<VerisenseFirmwareVersion> | null | undefined): boolean;
/** Whether an operational-config buffer has Bluetooth enabled (`BLUETOOTH_EN`). */
declare function isVerisenseBluetoothEnabled(op: Uint8Array | null | undefined): boolean;
/**
 * Keep Bluetooth enabled in an operational-config buffer bound for firmware that
 * cannot run without it: older than {@link VERISENSE_BLUETOOTH_OFF_MIN_FW}, or of
 * unknown version.
 *
 * That includes firmware older than V2.00.007, which ignores `BLUETOOTH_EN`. The
 * bit still stays in the sensor's EEPROM, and an update to V2.00.007 - V2.01.002
 * would then strand the sensor.
 *
 * Mutates `op` in place. Returns `true` if a correction was applied.
 */
declare function enforceVerisenseBluetoothOffFirmwareGuard(op: Uint8Array, fw: Partial<VerisenseFirmwareVersion> | null | undefined): boolean;
interface VerisenseOperationalSensorEnableField {
    readonly key: string;
    readonly index: number;
    readonly shift: number;
}
declare const VERISENSE_SENSOR_ENABLE_FIELDS: readonly VerisenseOperationalSensorEnableField[];
interface VerisenseOperationalFieldSubgroupDefinition {
    readonly id: string;
    readonly title: string;
    readonly keys: readonly string[];
}
interface VerisenseOperationalFieldGroupDefinition {
    readonly id: string;
    readonly title: string;
    readonly openByDefault: boolean;
    readonly keys: readonly string[];
    /**
     * Optional presentational partition of {@link keys} into labelled subpanels
     * rendered inside the group. Purely for layout: group membership, hardware
     * support detection and field resolution all continue to use {@link keys}.
     * Subgroups need not be exhaustive — any key in {@link keys} not covered by a
     * subgroup is rendered above the subpanels, so nothing is ever hidden.
     */
    readonly subgroups?: readonly VerisenseOperationalFieldSubgroupDefinition[];
}
declare const VERISENSE_OPERATIONAL_FIELD_GROUPS: readonly VerisenseOperationalFieldGroupDefinition[];
declare const VERISENSE_OPERATIONAL_FIELD_FALLBACK_GROUP_ID = "gen";
/**
 * Maps each hardware-gated operational-config group id to the sensor block that
 * gates it (see {@link VerisenseHardwareSensorSupport}). Group ids absent from
 * this map (e.g. `gen`, `ble_wake`) configure behaviour that applies to
 * every board and are always considered supported.
 */
declare const VERISENSE_OPERATIONAL_FIELD_GROUP_SENSOR: Readonly<Record<string, keyof VerisenseHardwareSensorSupport>>;
/**
 * Returns the set of operational-config group ids (from
 * {@link VERISENSE_OPERATIONAL_FIELD_GROUPS}) whose underlying sensor is present
 * on the given hardware revision. A group is supported when it is not gated by a
 * sensor block, or when its gating sensor is present.
 *
 * Returns `null` when the hardware revision is unknown so callers can fall back
 * to showing every group.
 */
declare function getVerisenseSupportedOperationalFieldGroupIds(source: VerisenseHardwareRevisionSource | null | undefined): ReadonlySet<string> | null;
/** LIGHT_CONFIG bit 1 is the VD6283 dark-channel select: when set, the shared
 * visible/clear slot carries the dark (covered-photodiode) baseline instead of
 * the visible reading. Returns false for empty/nullish config. */
declare function isVerisenseLightDarkChannelEnabled(op: Uint8Array | null | undefined): boolean;
/**
 * Pad an operational config authored at a legacy/shorter length onto a blank
 * full-size (v9, {@link VERISENSE_OP_CONFIG_BYTE_SIZE}-byte) image so the
 * working config is always canonical size — otherwise trailing v9 fields
 * (e.g. the person-parameter bytes) would be absent. Configs already at or
 * beyond full size are returned as-is.
 */
declare function padVerisenseOperationalConfig(bytes: Uint8Array | ArrayLike<number>): Uint8Array;
/** Which IMU generation an op-config field key targets: 'ds3' = first-gen
 * LSM6DS3, 'dsv' = second-gen LSM6DSV (+LIS2MDL mag). */
type VerisenseImuGeneration = 'ds3' | 'dsv';
interface VerisenseSensorRateDefaultField {
    /** Field key in {@link VERISENSE_OPERATIONAL_FIELD_SCHEMA}, when the field
     * is the same on both IMU generations. */
    readonly key?: string;
    /** Generation-specific field keys (accel2/gyro ODR live in different
     * fields on LSM6DS3 vs LSM6DSV configs). */
    readonly keyByGen?: Readonly<Record<VerisenseImuGeneration, string>>;
    /** Default rate/mode code to seed when the sensor is enabled. */
    readonly on: number;
    /** Power-down code to write when every enable in the group is off. */
    readonly off: number;
}
interface VerisenseSensorRateDefaultGroup {
    /** Sensor-enable field keys (see {@link VERISENSE_SENSOR_ENABLE_FIELDS})
     * that share the rate/mode field(s) below. */
    readonly enableKeys: readonly string[];
    readonly fields: readonly VerisenseSensorRateDefaultField[];
}
/**
 * Firmware default rate/mode codes per sensor group, for config editors that
 * auto-seed a rate when a sensor is first enabled and power it down when all
 * of its enables are cleared. Editors should only seed the `on` default when
 * the field currently holds the `off` (power-down) code, so a user-chosen
 * rate is never clobbered. Sensors whose rate field has no power-down value
 * (magnetometer LIS2MDL_ODR, PPG_SR) are omitted — their enable bit / channel
 * toggles are the on/off control. Default ODR codes mirror the standard
 * customer template (Accel1 = 50 Hz, ADC = 128 Hz).
 */
declare const VERISENSE_SENSOR_RATE_DEFAULT_GROUPS: readonly VerisenseSensorRateDefaultGroup[];
/** Resolve a rate-default field to its concrete schema key for the given IMU
 * generation, or null when the field has no key for that generation. */
declare function resolveVerisenseSensorRateFieldKey(field: VerisenseSensorRateDefaultField, generation: VerisenseImuGeneration): string | null;
/** One of the three firmware BLE wake/sync schedules and its four op-config
 * field keys (see the BLE Wake Schedule field group). */
interface VerisenseBleSyncSchedule {
    readonly id: 'data' | 'status' | 'rtcSync';
    /** Field-group subgroup id used by the operational field schema. */
    readonly subgroupId: string;
    readonly intervalKey: string;
    readonly timeKey: string;
    readonly durKey: string;
    readonly retryKey: string;
}
/**
 * The three firmware sync schedules (data transfer, status, RTC sync), each
 * with wake-interval-hours / wake-time / active-duration / retry-interval
 * fields. Interval semantics (from firmware `hal_rtc.c`): 0 = off, 24 = once
 * daily at the wake time, 1-23 = every N hours. Wake time is
 * minutes-since-midnight (device local time), duration is minutes 0-255,
 * retry interval is minutes 0-1439. The number of connection attempts per
 * window is the separate global `BLE_CONNECTION_TRIES_PER_DAY` field.
 */
declare const VERISENSE_BLE_SYNC_SCHEDULES: readonly VerisenseBleSyncSchedule[];
/** Value ranges for the BLE sync-schedule fields (clamp editor input to
 * these before writing). */
declare const VERISENSE_BLE_SCHEDULE_RANGES: Readonly<{
    intervalHours: Readonly<{
        min: 0;
        max: 24;
    }>;
    timeMins: Readonly<{
        min: 0;
        max: 1439;
    }>;
    durMin: Readonly<{
        min: 0;
        max: 255;
    }>;
    retryIntMin: Readonly<{
        min: 0;
        max: 1439;
    }>;
}>;
/**
 * Canonical schedule defaults: 01:00 daily, 10-minute window, 15-minute
 * retry, 5 connection attempts per wake. Also the "reset" values applied
 * when the pending-events scheduler is disabled, so a disabled config lands
 * in a clean known state.
 */
declare const VERISENSE_BLE_SCHEDULE_DEFAULTS: Readonly<{
    intervalHours: 24;
    timeMins: 60;
    durMin: 10;
    retryIntMin: 15;
    connectionTries: 5;
}>;
/** Format minutes-since-midnight as `"HH:MM"`, or null when out of range.
 * Fractional input is rounded to the nearest whole minute first, so the
 * minutes component always stays in 0–59. */
declare function minutesSinceMidnightToHHMM(mins: number | null | undefined): string | null;
/** Parse `"HH:MM"` (or `"H:MM"`) into minutes-since-midnight, or null when
 * malformed / out of range. */
declare function hhmmToMinutesSinceMidnight(text: string | null | undefined): number | null;
/** Boolean sensor enables used to predict which stream sensor IDs a config
 * will produce (see {@link expectedVerisenseStreamSensorIds}). */
interface VerisenseStreamSensorEnables {
    gsr?: boolean;
    vbatt?: boolean;
    vprog?: boolean;
    accel1?: boolean;
    accel2?: boolean;
    gyro?: boolean;
    mag?: boolean;
    ppg?: boolean;
    ambientLight?: boolean;
    skinTemp?: boolean;
    algoHub?: boolean;
}
/**
 * The stream-packet sensor IDs a device will emit for a given set of sensor
 * enables (see `VERISENSE_STREAM_SENSOR_LABELS` for the ID meanings). The
 * IMU block splits by hardware generation: first-gen streams accel2+gyro as
 * ID 3 (LSM6DS3); second-gen streams accel2+gyro+mag as ID 6 (LSM6DSV +
 * LIS2MDL). Any enabled PPG channel produces the single PPG stream (ID 4).
 */
declare function expectedVerisenseStreamSensorIds(enables: VerisenseStreamSensorEnables, opts: {
    secondGeneration: boolean;
}): Set<number>;
/** {@link expectedVerisenseStreamSensorIds} computed straight from op-config
 * bytes via the sensor-enable bit schema. */
declare function expectedVerisenseStreamSensorIdsFromConfig(op: Uint8Array | null | undefined, opts: {
    secondGeneration: boolean;
}): Set<number>;
/** The sensor-enable keys of the PPG channels; any one of them starts the PPG
 * stream (id 4). */
declare const VERISENSE_PPG_ENABLE_KEYS: readonly string[];
/**
 * The first firmware on which a Pulse+ with the MAX32674C algorithm hub
 * (SR68-9 and later) streams raw PPG without the hub's algorithm running.
 * `null` while no release carries the fix (DEV-1610): until then every
 * firmware needs it.
 *
 * On those boards the MAX86176 is wired to the hub, and up to v2.01.005 the hub
 * measures nothing unless its algorithm runs: a PPG channel enabled on its own,
 * or with the algorithm in report mode 0, streams no samples at all.
 *
 * The fix runs the hub's algorithm for every PPG start, never hands the hub
 * report mode 0, and turns AEC on whenever PPG runs. So on that firmware PPG
 * needs no Algorithm Hub tick, and report mode 0 or AEC off with PPG on no
 * longer leave the hub silent or saturated ({@link checkVerisenseAlgorithmHubConfig}).
 */
declare const VERISENSE_HUB_PPG_WITHOUT_ALGORITHM_MIN_FW: VerisenseFirmwareVersion | null;
/**
 * Whether raw PPG on this sensor needs the algorithm hub running
 * (`ALGO_HUB_EN`, with a report mode and AEC; see
 * {@link VERISENSE_SENSOR_RATE_DEFAULT_GROUPS}).
 *
 * True on a second-generation Pulse+ (SR68-9 and later) whose firmware is
 * older than {@link VERISENSE_HUB_PPG_WITHOUT_ALGORITHM_MIN_FW}, or of
 * unknown version. False on every other board, and when the hardware is
 * unknown: a model that may have no hub is never given one.
 *
 * `fixedFrom` defaults to that constant; a test, or a host that knows of a
 * newer release, can pass another.
 */
declare function verisensePpgNeedsAlgorithmHub(hardware: VerisenseHardwareRevisionSource | null | undefined, fw: Partial<VerisenseFirmwareVersion> | null | undefined, fixedFrom?: VerisenseFirmwareVersion | null): boolean;
type VerisenseAlgorithmHubConfigIssueCode = 
/** A PPG channel is on, the algorithm hub is off, and this sensor needs it
 * for PPG ({@link verisensePpgNeedsAlgorithmHub}): PPG will be empty. */
'ppg-without-algorithm-hub'
/** The algorithm hub is on with report mode 0: the hub sends no samples. */
 | 'algorithm-report-mode-off'
/** The algorithm hub is on with AEC off: the PPG front end saturates. */
 | 'algorithm-aec-off';
interface VerisenseAlgorithmHubConfigIssue {
    readonly code: VerisenseAlgorithmHubConfigIssueCode;
    readonly message: string;
}
/**
 * Settings in an operational config that leave a second-generation Pulse+
 * streaming nothing from its algorithm hub, or no PPG. Returns an empty list
 * when there is nothing to say, and for a board known to have no hub.
 *
 * Nothing is changed: a host shows the messages (before a write, say) and the
 * user decides. Editors can avoid the last two altogether by seeding the
 * defaults in {@link VERISENSE_SENSOR_RATE_DEFAULT_GROUPS} when the hub is
 * ticked.
 */
declare function checkVerisenseAlgorithmHubConfig(op: Uint8Array | null | undefined, ctx?: {
    hardware?: VerisenseHardwareRevisionSource | null;
    firmware?: Partial<VerisenseFirmwareVersion> | null;
    /** As for {@link verisensePpgNeedsAlgorithmHub}; defaults to
     * {@link VERISENSE_HUB_PPG_WITHOUT_ALGORITHM_MIN_FW}. */
    fixedFrom?: VerisenseFirmwareVersion | null;
}): VerisenseAlgorithmHubConfigIssue[];

/**
 * Verisense sensor-calibration TLV codec.
 *
 * Mirrors the firmware `asm_calibration.{c,h}` byte format. A calibration "blob"
 * is a self-describing block of per-sensor calibration that the device persists,
 * exposes over the `CALIBRATION` command, and stamps into every logged payload
 * header via a CRC-16 version tag.
 *
 * Layout (all little-endian):
 *
 *   Global header (12 bytes)
 *     0  u16  totalLen          (= blob.length - 2)
 *     2  u8   calibFormatVersion
 *     3  u8   hwVerMajor
 *     4  u8   hwVerMinor
 *     5  u8   fwVerMajor
 *     6  u8   fwVerMinor
 *     7  u16  fwVerPatch
 *     9  u8   sensorBlockCount
 *    10  u16  reserved
 *
 *   Per-sensor block (12-byte header + payload)
 *     0  u16  sensorId          (calibration-domain id, see {@link CalibSensorId})
 *     2  u8   range/quality     (bits[5:0] full-scale index; bits[7:6] calib quality)
 *     3  u8   dataLen
 *     4  u8[8] ts               (0 = default/seeded; RTC time = real per-unit cal)
 *    12  payload[dataLen]
 *
 *   IMU payload (60 bytes, float32): bias[3] · sens[3] · align[9] (row-major 3x3)
 *
 * Calibration math (ASM-DES04 §8): output = K·R·physical + b, so the host
 * recovers physical = R⁻¹·K⁻¹·(raw − b). K is the diagonal sensitivity, R the
 * rotation into the common ASM axes, b the offset bias.
 */
/**
 * Blob layout version. v2 is byte-for-byte identical in layout to v1 — the
 * firmware bumped it purely to force already-deployed gen-2 units to re-seed
 * with the corrected LSM6DSV/LIS2MDL alignment (its load path checks neither a
 * CRC nor the FW version, so nothing else would).
 *
 * `parseCalibrationBlob` accepts any version and reports what it read;
 * `serializeCalibrationBlob` preserves `input.formatVersion` when present and
 * only falls back to this constant. That matters when writing to a device: a
 * blob stamped with the wrong version is rejected at the device's next boot and
 * silently replaced by the seeded defaults.
 */
declare const SC_CALIB_FORMAT_VERSION = 2;
declare const SC_GLOBAL_HEADER_BYTES = 12;
declare const SC_DATA_LEN_IMU = 60;
/**
 * The per-block `range` byte packs the full-scale index in bits [5:0] and a 2-bit
 * calibration-quality indicator in bits [7:6]. Lookups/comparisons must use only
 * the index (`range & SC_CAL_RANGE_MASK`). Quality has no producer yet (always 0),
 * so it is reserved without growing the blob or bumping the format version.
 */
declare const SC_CAL_RANGE_MASK = 63;
declare const SC_CAL_QUALITY_SHIFT = 6;
declare const SC_CAL_QUALITY_MASK = 3;
/** Calibration-quality indicator (ST MotionAC / Android sensor-accuracy convention). */
declare const CalibQuality: {
    readonly UNKNOWN: 0;
    readonly POOR: 1;
    readonly OK: 2;
    readonly GOOD: 3;
};
type CalibQuality = (typeof CalibQuality)[keyof typeof CalibQuality];
/**
 * Calibration-domain sensor IDs. Distinct from the data-stream sensor IDs
 * (1=ADC, 2=LIS2DW12, 3=LSM6DS3, 4=PPG, 6=LSM6DSV, 7=VD6283, 8=MAX32674,
 * 9=MLX90632). These reuse the Shimmer3 `SC_SENSOR_*` values where they exist,
 * so accel/gyro/mag can each carry their own calibration even though one
 * data-stream id (6) covers all three.
 *
 * Data-stream → calibration mapping: 6 → {37, 38, 42}, 2 → {39}, 3 → {40, 41}.
 */
declare const CalibSensorId: {
    readonly LSM6DSV_ACCEL: 37;
    readonly LSM6DSV_GYRO: 38;
    readonly LIS2DW12_ACCEL: 39;
    /** 1st-gen LSM6DS3 accel (data-stream id 3). */
    readonly LSM6DS3_ACCEL: 40;
    /** 1st-gen LSM6DS3 gyro (data-stream id 3). */
    readonly LSM6DS3_GYRO: 41;
    readonly LIS2MDL_MAG: 42;
};
type CalibSensorId = (typeof CalibSensorId)[keyof typeof CalibSensorId];
/** Per-unit IMU calibration: offset bias, diagonal sensitivity, and 3x3 rotation. */
interface ImuCalibration {
    /** Offset bias `b`, per axis (sensor LSB). */
    bias: [number, number, number];
    /** Diagonal sensitivity `K`, per axis (LSB per physical unit). */
    sens: [number, number, number];
    /** Rotation `R`, row-major 3x3 (length 9), mapping sensor axes to ASM axes. */
    align: number[];
}
interface CalibrationBlock {
    sensorId: number;
    /** Full-scale index (the low 6 bits of the wire `range` byte). */
    range: number;
    /** Calibration quality, bits [7:6] of the wire `range` byte (0 = unknown today). */
    quality: number;
    dataLen: number;
    /** 8-byte calibration timestamp; all-zero means default/seeded. */
    ts: Uint8Array;
    isDefault: boolean;
    payload: Uint8Array;
    /** Decoded IMU calibration when the block is a 60-byte IMU payload. */
    imu?: ImuCalibration;
}
interface CalibrationSet {
    formatVersion: number;
    hwVerMajor: number;
    hwVerMinor: number;
    fwVerMajor: number;
    fwVerMinor: number;
    fwVerPatch: number;
    reserved: number;
    blocks: CalibrationBlock[];
    /** CRC-16/CCITT-FALSE over the whole blob — equals the payload-header version tag. */
    crc16: number;
    /** Find the IMU calibration for a calibration-domain sensor id + range, else null. */
    getImu(sensorId: number, range: number): ImuCalibration | null;
}
/** Parse a calibration blob into a typed, indexable {@link CalibrationSet}. */
declare function parseCalibrationBlob(blob: Uint8Array): CalibrationSet;
interface CalibrationBlockInput {
    sensorId: number;
    /** Full-scale index (only the low 6 bits are used). */
    range: number;
    /** Calibration quality (0-3); defaults to 0 (unknown). Packed into range byte bits [7:6]. */
    quality?: number;
    /** 8-byte timestamp; defaults to all-zero (a "default/seeded" marker). */
    ts?: Uint8Array | null;
    imu?: ImuCalibration;
    /** Raw payload override (used when `imu` is not supplied). */
    payload?: Uint8Array;
}
interface CalibrationSetInput {
    formatVersion?: number;
    hwVerMajor: number;
    hwVerMinor: number;
    fwVerMajor: number;
    fwVerMinor: number;
    fwVerPatch: number;
    reserved?: number;
    blocks: CalibrationBlockInput[];
}
/** Serialize a calibration set into a blob (inverse of {@link parseCalibrationBlob}). */
declare function serializeCalibrationBlob(input: CalibrationSetInput): Uint8Array;
/** CRC-16/CCITT-FALSE over a serialized blob — the value stamped into payload headers. */
declare function calibrationBlobCrc(blob: Uint8Array): number;
/**
 * Apply IMU calibration to a raw tri-axial sample.
 *
 *   physical = align · (K⁻¹ · (raw − bias))
 *
 * `bias` (b) is subtracted and `sens` (K, diagonal) divided per axis, then the
 * `align` matrix (row-major 3x3) is applied directly to rotate the sensor frame
 * into the common ASM frame. With identity `align` and zero `bias` this reduces
 * to `raw / sens`.
 *
 * Convention note: `align` is the directly-applied sensor-frame → ASM-frame
 * matrix (= R⁻¹ in ASM-DES04 §8's `output = K·R·physical + b` notation). This
 * matches the cloud calibration CSV `rotation_*` columns one-to-one — the CSV
 * stores the same applied matrix, row-major — so the sensor-calibration parser
 * maps blob → CSV with NO transpose. (Confirmed against a LIS2DW12 sample CSV:
 * offset→bias, sensitivity→sens, rotation→align.)
 */
declare function applyImuCalibration(raw: readonly [number, number, number], cal: ImuCalibration): [number, number, number];

/**
 * Device-agnostic live stream statistics: throughput, packet rate and
 * sample-gap-derived packet loss for a real-time sensor stream.
 *
 * The tracker is fed one call per received packet ({@link StreamStatsTracker.recordPacket})
 * and produces a {@link StreamStatsSnapshot} on demand ({@link StreamStatsTracker.snapshot}).
 *
 * Loss is derived from gaps in each sub-stream's *monotonic device clock*
 * (`lastSampleMillis`), NOT host receive time — host BLE buffering bunches
 * packets together and would otherwise create false gaps. Throughput and packet
 * rate, by contrast, are measured over a sliding window of host receive time
 * (`recvMillis`), which is what "bytes per wall-clock second" means.
 */
/**
 * One sub-stream's contribution from a single decoded packet. A sensor that
 * carries a single stream emits one of these per packet; a sensor whose FIFO
 * interleaves multiple streams (e.g. the LSM6DSV accel/gyro/mag) emits one per
 * active sub-stream.
 */
interface StreamContribution {
    /** Unique key per sub-stream, e.g. `"2"` or `"6:accel"`. */
    key: string;
    /** Human label, e.g. `"Accel"`. */
    label: string;
    /** Configured/expected rate for this sub-stream, or null if unknown. */
    samplingRateHz: number | null;
    /** Number of samples of this sub-stream in this packet. */
    sampleCount: number;
    /** Min `tsMillis` (monotonic device clock) of this sub-stream in this packet. */
    firstSampleMillis: number | null;
    /** Max `tsMillis` (monotonic device clock) of this sub-stream in this packet. */
    lastSampleMillis: number | null;
}
/** Per-sub-stream loss/rate accounting in a snapshot. */
interface StreamLossStats {
    key: string;
    sensorId: number;
    label: string;
    samplingRateHz: number | null;
    samples: number;
    expectedSamples: number;
    lostSamples: number;
    lossPct: number;
    /** Achieved sample rate over the sliding window (samples/sec). */
    windowSampleRateHz: number;
    lastSampleMillis: number | null;
}
/** Per-sensor rollup in a snapshot. */
interface SensorStreamStats {
    sensorId: number;
    packets: number;
    bytes: number;
    crcFails: number;
    /** Windowed throughput for this sensor's frames (bytes/sec). */
    windowThroughputBps: number;
    /** Windowed packet rate for this sensor (packets/sec). */
    windowPacketRateHz: number;
    streams: StreamLossStats[];
}
/** Full snapshot of stream statistics at a point in time. */
interface StreamStatsSnapshot {
    durationMillis: number;
    totalPackets: number;
    totalSamples: number;
    totalBytes: number;
    totalCrcFails: number;
    /**
     * Bytes discarded while re-locking onto frame boundaries after the stream lost
     * sync (e.g. dropped bytes on a weak BLE link). 0 on a healthy stream; a rising
     * count means data was lost on the wire but the parser is recovering cleanly.
     */
    resyncDroppedBytes: number;
    /** Overall windowed bytes/sec across all sensors. */
    throughputBps: number;
    /** Aggregate lostSamples / expectedSamples * 100. */
    lossPct: number;
    perSensor: Record<number, SensorStreamStats>;
}
/**
 * Accumulates live statistics for one streaming session. Call {@link reset} on
 * (re)start, {@link recordPacket} for every decoded packet, {@link recordCrcFail}
 * for CRC failures, and {@link snapshot} to read the current numbers.
 */
declare class StreamStatsTracker {
    private readonly windowMillis;
    private sessionStartMillis;
    private resyncDroppedBytes;
    private readonly sensors;
    private readonly streams;
    constructor(opts?: {
        windowMillis?: number;
    });
    /** Clear all state. Call when streaming (re)starts. */
    reset(): void;
    private getSensor;
    private getStream;
    /** Record one received (and decoded) streaming packet. */
    recordPacket(p: {
        sensorId: number;
        byteLength: number;
        crcOk: boolean | null;
        recvMillis: number;
        contributions: StreamContribution[];
    }): void;
    /** Record a CRC failure for a (possibly unknown) sensor. */
    recordCrcFail(sensorId?: number): void;
    /**
     * Record bytes discarded while re-synchronising the frame parser after the
     * stream lost alignment (typically a flaky link dropping bytes mid-stream).
     */
    recordResyncDrop(byteCount?: number): void;
    private prune;
    /**
     * Cadence-relative stall test: a stream is "stalled" only if its newest packet
     * is older than a multiple of its own observed packet interval (floored at the
     * window). This keeps a stalled stream reading 0 while NOT zeroing a healthy
     * stream that simply delivers less often than the window (big FIFO reads, slow
     * sensors). Events carry a receive time `t`.
     */
    private isStalled;
    /**
     * Achieved sample rate for a sub-stream's windowed events.
     *
     * Measured over the *device-clock* span of the samples — from the first
     * sample of the oldest packet to the last sample of the newest packet (their
     * tsMillis), not the host receive-time window. This is robust to bursty BLE
     * delivery AND to large packets: one packet can carry hundreds of samples
     * spanning several seconds (e.g. a high FIFO watermark), so dividing its count
     * by the fixed receive window would over-report. Using the samples' own
     * device-time span gives the true rate even from a single packet. A stream
     * whose newest packet is older than a cadence-relative threshold reads 0 (see
     * {@link isStalled}).
     */
    private windowRateHz;
    /**
     * Windowed throughput (bytes/sec) and packet rate over the *actual* receive
     * span of the retained events, robust to packets that arrive less often than
     * the window. Bytes/packets are counted after the oldest event (the span's
     * start point). Returns 0 if the stream is stalled (see {@link isStalled}).
     */
    private windowThroughput;
    /** Produce a snapshot of all statistics as of `nowMillis`. */
    snapshot(nowMillis: number): StreamStatsSnapshot;
}

/**
 * Abstract base class for all Verisense sensor decoders.
 *
 * Provides:
 * - Timestamp unwrapping (handles the 1-minute rollover at 32768 ticks/s).
 * - System-time offset tracking for plotting calibrated wall-clock timestamps.
 * - Per-sample time extrapolation based on sampling rate and last-sample tick.
 */
declare abstract class SensorBase {
    /** Verisense clock frequency in ticks per second. */
    static readonly CLOCK_FREQ = 32768;
    /** 1-minute rollover at 32768 ticks/s (matches C# Sensor.cs). */
    static readonly TICKS_MAX_VALUE: number;
    protected lastTicksUnwrapped: number;
    protected cycle: number;
    /** (system time) − (shimmer time) at first sample, in milliseconds. */
    systemOffsetFirstTime: number | null;
    /** Sampling rate in Hz (used for per-sample time extrapolation). */
    samplingRateHz: number | null;
    /** Whether this sensor is enabled in the operational config. */
    enabled: boolean;
    /**
     * Per-device calibration read from the sensor, or null when none is available
     * (decoders then fall back to nominal full-scale/datasheet scaling). Set via
     * {@link applyCalibration}; subclasses read it in their calibrate routines.
     */
    protected calibration: CalibrationSet | null;
    /** Supply (or clear) the device calibration set used by this decoder. */
    applyCalibration(set: CalibrationSet | null): void;
    /** Reset all timestamp state (call on (re)connect or when streaming restarts). */
    resetTimestamps(): void;
    /**
     * Unwrap a rolling 24-bit tick counter to a monotonically increasing value.
     */
    unwrapTicks(ticks: number): number;
    /** Convert unwrapped ticks to milliseconds. */
    ticksToMillis(unwrappedTicks: number): number;
    /**
     * Compute the calibrated shimmer timestamp for the *last* sample in a burst,
     * and store the first-seen system-offset for later plotting.
     *
     * @param lastSampleTicksU24  24-bit tick counter from the packet header.
     * @param systemMillis        `Date.now()` at the time of packet receipt.
     */
    getTimestampUnwrappedMillis(lastSampleTicksU24: number, systemMillis: number): {
        shimmerMillis: number;
        systemOffsetFirstTime: number;
    };
    /**
     * Extrapolate the timestamp for sample `i` of `numSamples` in a burst,
     * given the timestamp of the *last* sample and the sampling rate.
     *
     * @returns Object with `tsMillis`, `systemTsMillis`, and `systemTsPlotMillis`.
     */
    extrapolateSampleTimes(opts: {
        numSamples: number;
        i: number;
        samplingRateHz?: number | null;
        tsLastSampleMillis: number;
        systemTsLastSampleMillis: number;
        systemOffsetFirstTime?: number | null;
    }): {
        tsMillis: number;
        systemTsMillis: number;
        systemTsPlotMillis: number;
    };
    /**
     * Compute per-sample timestamps for a whole decoded burst.
     *
     * The base implementation treats every decoded sample as one evenly-spaced
     * time step at `samplingRateHz` (correct when each decoded sample is a single
     * combined time step). Sensors whose decoded array *interleaves* multiple
     * streams at different cadences (e.g. the LSM6DSV tagged FIFO, which mixes
     * accel / gyro / mag entries) override this to timestamp each stream on its
     * own rate — otherwise the shared rate spreads each stream's samples too far
     * back and consecutive blocks overlap on the time axis.
     */
    computeSampleTimestamps(decodedSamples: unknown[], block: {
        tsLastSampleMillis: number;
        systemTsLastSampleMillis: number;
        systemOffsetFirstTime?: number | null;
    }): Array<{
        tsMillis: number;
        systemTsMillis: number;
        systemTsPlotMillis: number;
    }>;
    /**
     * Turn a decoded + timestamped burst into one or more stream contributions
     * for live throughput / packet-loss tracking. The default treats the sensor
     * as a single stream; sensors whose decoded array interleaves several
     * sub-streams at different cadences (e.g. the LSM6DSV tagged FIFO) override
     * this to report one contribution per sub-stream so loss is tracked
     * independently.
     */
    getStreamContributions(samplesWithTime: Array<{
        timestamps?: {
            tsMillis: number;
        };
    }>, sensorId: number): StreamContribution[];
    /** Parse a raw sensor payload byte array into decoded samples. */
    abstract parsePayload(sensorPayloadBytes: Uint8Array): unknown[];
    /** Apply the Verisense operational config blob to update decoder settings. */
    abstract applyOperationalConfig(op: Uint8Array): void;
}

interface ADCGSRSample {
    raw: number;
    /** The 12-bit code. On range 3 a code below the open-circuit limit is raised to it. */
    adc12: number;
    /** The resistor in circuit when the sample was taken, 0-3. */
    range: number;
    volts: number;
    /**
     * Skin resistance. A fixed range clamps it to that range's window; auto-range
     * only floors it at 8 kΩ, so it can exceed 4.7 MΩ: an open circuit reads
     * hundreds of MΩ or more (DEV-1068). A code below the open-circuit limit
     * decodes as range 3 at the limit whatever `range` says (DEV-1070).
     */
    kOhms: number;
    uS: number;
    /**
     * `'Disconnected'` at or below `LIMIT_MIN_VALID_USIEMENS` (0.03 µS). Only
     * auto-range can get there: a fixed range pins the resistance to its own
     * window, and the top of range 3, 4.7 MΩ, is 0.213 µS. The Java driver and
     * the C# API behave the same way.
     */
    connectivity: 'Connected' | 'Disconnected';
}
interface ADCBatterySample {
    /** Full 16-bit packed ADC/flags word from payload. */
    raw16: number;
    /** 12-bit ADC value extracted from `raw16`. */
    adc12: number;
    mV: number;
    usbPluggedIn: boolean;
    chargerStatusBits: number;
    chargerStatus: string;
}
interface ADCPayloadSample {
    gsr: ADCGSRSample | null;
    batt: ADCBatterySample | null;
}
type HardwareIdentifier = 'VERISENSE_PULSE_PLUS' | 'VERISENSE_GSR_PLUS' | string;
/**
 * Decoder for grouped ADC channels (Verisense sensor id = 1).
 *
 * Includes GSR plus battery/ADC channels carried in the same packet source.
 * Implements C# `SensorGSR.cs` including:
 * - Per-hardware reference resistor selection (SR68 vs Shimmer3 resistors).
 * - Auto-range decoding from the raw ADC value's upper bits.
 * - Range-3 clamping threshold that differs by hardware.
 * - Conductance (uS) output with connectivity detection.
 */
declare class SensorADC extends SensorBase {
    readonly LIMIT_MIN_VALID_USIEMENS = 0.03;
    /**
     * Range-3 codes below this are raised to it before calibration so that an
     * open circuit reads as open, which only works if the limit is above the
     * amplifier reference. 1138 is the first code above 0.5 V at the gen-2 1.8 V
     * full scale (0.5 V = code 1137.5), so it also clears the 0.4986 V this decode
     * divides by (code 1134.3). The Java driver divides by 0.5 V, and 1138 is
     * correct under both. It was 1134, the last code below 0.4986 V: that decoded
     * to a negative resistance, nudged to 8 kΩ, so an open circuit read 125 µS
     * (DEV-1067).
     */
    readonly GSR_UNCAL_LIMIT_RANGE3_SR68 = 1138;
    readonly GSR_UNCAL_LIMIT_RANGE3_SR62 = 683;
    private readonly SHIMMER3_REF_KOHMS;
    private readonly SR68_REF_KOHMS;
    /**
     * ADC sample-rate code → divisor of the 32768 Hz clock. Mirrors the firmware
     * `samplingRateInTicksArray` (hal_adc.c): the sampling timer fires every
     * `divisor` ticks, producing one sample set per fire, so the streamed output
     * rate = 32768 / divisor. Oversampling uses SAADC burst mode and therefore
     * does NOT divide the output rate. Index 0 = "Off".
     */
    private static readonly ADC_RATE_DIVISORS;
    gsrEnabled: boolean;
    battEnabled: boolean;
    /** GSR range 0-3 (fixed) or 4 (auto-range). */
    gsrRangeSetting: number;
    hardwareIdentifier: HardwareIdentifier;
    hwRevisionMajor: number | null;
    hwRevisionMinor: number | null;
    hwRevisionInternal: number | null;
    gsrRateSettingRaw: number;
    gsrRangeSettingRaw: number;
    gsrOversamplingRateSettingRaw: number;
    constructor();
    setHardwareIdentifier(idStr: HardwareIdentifier): void;
    setHardwareRevision(revHwMajor: number, revHwMinor: number, revHwInternal?: number): void;
    setGsrRangeSetting(v: number): void;
    private getBatteryVoltageMultiplier;
    /**
     * Whether this board uses the SR62 (Verisense GSR+) Shimmer3-style analog
     * front end: 3.0 V SAADC reference, 40.2/287/1000/3300 kΩ GSR feedback
     * resistors, 0.5 V GSR reference and range-3 uncal limit 683. Every other
     * GSR-capable board (SR61 >= 5, SR68 >= 5 — firmware
     * `ShimBrd_isGsrSupportedForHwVersion`) carries the second-generation DC
     * front end: 1.8 V reference, 21/150/562/1740 kΩ, 0.4986 V, limit 1138.
     *
     * Mirrors the firmware's `selectFeedbackResistorsFromHwVersion` (hal_gsr.c),
     * which keys the choice on the major revision alone (SR62 vs everything
     * else). Prefers the production-config hardware revision; falls back to the
     * caller-supplied hardware identifier when no revision has been read yet.
     * Previously this was keyed only on the `VERISENSE_PULSE_PLUS` identifier
     * string, so an SR61-5/6 presenting its true identity decoded ~1.91× high
     * (DEV-874).
     */
    private usesSr62GsrFrontEnd;
    setEnabled(arg1: boolean | {
        gsr?: boolean;
        batt?: boolean;
    }, opConfigBytes?: Uint8Array | null): Uint8Array | Record<string, boolean>;
    private _patchEnabled;
    patchGsrRange(rangeCfg: number, op: Uint8Array): Uint8Array;
    patchGsrSamplingRate(rateCfg: number, op: Uint8Array): Uint8Array;
    patchGsrOversampling(overCfg: number, op: Uint8Array): Uint8Array;
    calibrateAdcToVolts(uncal12bit: number): number;
    calibrateGsrToKOhmsUsingAmplifierEq(volts: number, range: number): number;
    /** The front end's range-3 open-circuit limit: the first code above its amplifier reference. */
    private gsrUncalLimitRange3;
    /**
     * `calibrateGsrToKOhmsUsingAmplifierEq`, reading an open circuit as open on
     * every range (DEV-1070).
     *
     * The equation has no positive solution at or below the amplifier's
     * reference: no skin resistance can pull the output under it, so a code there
     * means the electrodes are open. Range 3 has long raised such a code to its
     * open-circuit limit, so that an open circuit decodes as hundreds of MΩ.
     * Ranges 0-2 did not, and in auto-range they see these codes too: when the
     * electrodes come off, the device climbs one range at a time and repeats the
     * sample that triggered each switch through the 80 ms settling time, tagged
     * with the range it was measured on. The equation gave those samples a
     * negative resistance, which the nudge floored at 8 kΩ: 125 µS and
     * `'Connected'` for an open circuit.
     *
     * So a code below the limit decodes as range 3 at the limit, whatever range
     * it was measured on, and an open circuit reads the same on every range as the
     * settled range 3 does. Codes at or above the limit decode on their own range,
     * as before. The test compares codes, so it holds under both this decode's
     * 0.4986 V and the Java driver's 0.5 V.
     *
     * @param adc12 The 12-bit code.
     * @param range The resistor in circuit, 0-3.
     */
    calibrateGsrToKOhmsWithOpenCircuitLimit(adc12: number, range: number): number;
    /**
     * Clamp a decoded resistance to what the circuit can measure. A fixed range
     * clamps both ends, to that range's window. Auto-range only floors it at
     * 8 kΩ, the smallest resistance any range can measure, and leaves the top
     * open, as the Java driver's `SensorGSR.nudgeGsrResistance` and the C#
     * `SensorGSR.NudgeGSRResistance` do (ASM-2156).
     *
     * `connectivity` depends on that open top. An open circuit on range 3
     * decodes to about 536 MΩ on gen-2 hardware (0.0019 µS), far below the
     * 0.03 µS threshold, but auto-range used to be capped at 4.7 MΩ too, which is
     * 0.213 µS, so `connectivity` could never say `'Disconnected'` (DEV-1068).
     * That cap was the first fix proposed under ASM-2156, withdrawn there for
     * this reason.
     */
    nudgeGsrResistance(kOhms: number): number;
    kOhmToUSiemens(kOhms: number): number;
    /**
     * Convert the 6-bit ADC sample-rate code to the streamed output rate in Hz,
     * or null for "Off"/unknown codes. Used for per-sample timestamp spacing.
     */
    decodeAdcSampleRateHz(rateCode: number): number | null;
    parsePayload(sensorPayloadBytes: Uint8Array): ADCPayloadSample[];
    applyOperationalConfig(op: Uint8Array): void;
}

type AccelRange$1 = '2G' | '4G' | '8G' | '16G';
interface LIS2DW12Sample {
    raw: [number, number, number];
    cal: [number, number, number];
    units: {
        cal: string;
    };
}
/**
 * Decoder for the LIS2DW12 low-power accelerometer (Verisense sensor id = 2).
 *
 * Sensitivity values are given in raw-LSB / (m/s²) per axis — matching
 * the C# `SensorLIS2DW12.cs` implementation.
 */
declare class SensorLIS2DW12 extends SensorBase {
    offset: [number, number, number];
    align: [[number, number, number], [number, number, number], [number, number, number]];
    private readonly sensitivityByRange;
    range: AccelRange$1;
    /** Numeric full-scale index (0=2G..3=16G) used to select the device calibration block. */
    private rangeIndex;
    constructor();
    setRange(rangeStr: AccelRange$1): void;
    setEnabled(enabled: boolean, opConfigBytes?: Uint8Array | null): Uint8Array | boolean;
    setAccelEnabled(enabled: boolean, opConfigBytes?: Uint8Array | null): Uint8Array | boolean;
    patchAccelRange(rangeCfg: number, op: Uint8Array): Uint8Array;
    patchAccelSamplingRate(rateCfg: number, op: Uint8Array): Uint8Array;
    private _calibrate;
    parsePayload(sensorPayloadBytes: Uint8Array): LIS2DW12Sample[];
    applyOperationalConfig(op: Uint8Array): void;
}

type AccelRange = '2G' | '4G' | '8G' | '16G';
type GyroRange = '250DPS' | '500DPS' | '1000DPS' | '2000DPS';
interface LSM6DS3Sample {
    accel: {
        raw: [number, number, number];
        cal: [number, number, number];
        units: string;
    } | null;
    gyro: {
        raw: [number, number, number];
        cal: [number, number, number];
        units: string;
    } | null;
}
/**
 * Decoder for the LSM6DS3 combined accelerometer + gyroscope (Verisense sensor id = 3).
 *
 * Sensitivity values mirror the C# `SensorLSM6DS3.cs` implementation.
 */
declare class SensorLSM6DS3 extends SensorBase {
    offset: [number, number, number];
    align: [[number, number, number], [number, number, number], [number, number, number]];
    private readonly accSensByRange;
    private readonly gyroSensByRange;
    accRange: AccelRange;
    gyroRange: GyroRange;
    accEnabled: boolean;
    gyroEnabled: boolean;
    constructor();
    setAccelEnabled(v: boolean): void;
    setGyroEnabled(v: boolean): void;
    setAccelRange(r: AccelRange): void;
    setGyroRange(r: GyroRange): void;
    private _applyAlignAndOffset;
    private static readonly ACC_RANGE_CODE;
    private static readonly GYRO_RANGE_CODE;
    private _calibrateAccel;
    private _calibrateGyro;
    parsePayload(sensorPayloadBytes: Uint8Array): LSM6DS3Sample[];
    applyOperationalConfig(op: Uint8Array): void;
}

interface LSM6DSVSample {
    tag: number;
    cnt: number;
    accel: {
        raw: [number, number, number];
        cal: [number, number, number];
        units: string;
    } | null;
    gyro: {
        raw: [number, number, number];
        cal: [number, number, number];
        units: string;
    } | null;
    mag: {
        raw: [number, number, number];
        cal: [number, number, number];
        units: string;
    } | null;
}
declare class SensorLSM6DSV extends SensorBase {
    private static readonly TAG_GYRO;
    private static readonly TAG_ACCEL;
    private static readonly TAG_SENSORHUB_SLAVE0;
    accEnabled: boolean;
    gyroEnabled: boolean;
    magEnabled: boolean;
    private accelFsG;
    private gyroFsDps;
    private fsXlCode;
    private fsGCode;
    accelHz: number;
    gyroHz: number;
    magHz: number;
    constructor();
    private decodeAccelFsG;
    private decodeGyroFsDps;
    private decodeOdrHz;
    private decodeMagOutputRateHz;
    private calibrateAccel;
    private calibrateGyro;
    private calibrateMag;
    parsePayload(sensorPayloadBytes: Uint8Array): LSM6DSVSample[];
    applyOperationalConfig(op: Uint8Array): void;
    /**
     * Timestamp each stream (accel / gyro / mag) so all three cover the same block
     * time window. The tagged FIFO interleaves the streams, so the generic
     * global-index spacing spreads each stream by (#interleaved-streams)x too far
     * back and makes consecutive blocks overlap on the time axis.
     *
     * Each stream's effective rate is derived from *this block*: the block's
     * covered duration is taken from a directly-sampled reference stream (accel,
     * else gyro) at its known ODR, and every stream is then spread evenly over
     * that same duration by its own sample count. This is important for the mag
     * (LIS2MDL), which is read via the LSM6DSV sensor hub — its entries land in
     * the FIFO at the hub batch rate, NOT the LIS2MDL ODR, so a fixed mag ODR
     * would mis-spread it (the zig-zag). Deriving the rate from the block keeps it
     * aligned regardless of the hub rate.
     */
    computeSampleTimestamps(decodedSamples: unknown[], block: {
        tsLastSampleMillis: number;
        systemTsLastSampleMillis: number;
        systemOffsetFirstTime?: number | null;
    }): Array<{
        tsMillis: number;
        systemTsMillis: number;
        systemTsPlotMillis: number;
    }>;
    /**
     * Report up to three independent sub-streams (accel / gyro / mag) so loss is
     * tracked per stream. Each sub-stream's expected rate is its configured rate
     * (ODR for accel/gyro, output rate for mag); loss is measured against that, so
     * the mag's hub-trigger bound — or any rate the firmware/link can't keep up
     * with — surfaces as loss when a configured rate exceeds what's delivered.
     */
    getStreamContributions(samplesWithTime: Array<{
        timestamps?: {
            tsMillis: number;
        };
    }>, sensorId: number): StreamContribution[];
}

interface PPGChannelSample {
    raw: number;
    cal: number;
    units: {
        raw: string;
        cal: string;
    };
}
interface PPGSample {
    RED?: PPGChannelSample;
    IR?: PPGChannelSample;
    GREEN?: PPGChannelSample;
    BLUE?: PPGChannelSample;
    /**
     * 2nd-generation hub PPG: 3 raw MAX86176 LED channel counts (24-bit), in the
     * order [green, IR, red] (LED1=green, LED2=IR, LED3=red per the board's LED
     * driver wiring). The MAX86176 is reached only via the MAX32674 algorithm hub
     * and measures these 3 LEDs on photodiode PD1 (its PD2 copies are not
     * forwarded).
     */
    leds?: [number, number, number];
}
type PPGChannel = 'RED' | 'IR' | 'GREEN' | 'BLUE';
/**
 * Decoder for the PPG sensor (Verisense sensor id = 4).
 *
 * Calibration constants mirror C# `SensorPPG.cs`.
 */
declare class SensorPPG extends SensorBase {
    red: boolean;
    ir: boolean;
    green: boolean;
    blue: boolean;
    /**
     * 2nd-gen hub mode: PPG arrives via the MAX32674 hub as a fixed block of 6 raw
     * MAX86176 LED channels (6 x u24), independent of the RED/IR/GREEN/BLUE enable
     * bits. Set from the connected device's hardware generation (see
     * VerisenseClient). When false, the 1st-gen named-channel layout is used.
     */
    hubMode: boolean;
    private readonly adcLsb;
    private readonly adcBitShift;
    adcResolutionIndex: number;
    /** PPG_SR code → base sampling rate in Hz (op byte PPG_MODE_CONFIG2 bits 4:2). */
    private readonly PPG_SR_HZ;
    /** SMP_AVE code → FIFO sample-averaging factor (op byte PPG_FIFO_CONFIG bits 7:5). */
    private readonly SMP_AVE_FACTOR;
    constructor();
    setChannels(channels: Partial<Record<PPGChannel, boolean>>): void;
    setHubMode(enabled: boolean): void;
    setAdcResolutionIndex(i: number): void;
    calibrateValue(uncalValue: number): number;
    /**
     * 2nd-gen hub PPG block: N samples x (3 x u24 LED channels = green, IR, red),
     * no count prefix (sample count derived from the block length, matching the
     * firmware packer).
     */
    private parseHubPayload;
    parsePayload(sensorPayloadBytes: Uint8Array): PPGSample[];
    applyOperationalConfig(op: Uint8Array): void;
}

/** Per-channel raw ambient-light counts (24-bit) plus the derived illuminance
 * (lux) and correlated colour temperature (CCT, Kelvin). Channel order matches
 * the firmware VD6283 AlsResults block: RED, VISIBLE, BLUE, GREEN, IR, CLEAR.
 *
 * The second slot is shared: the VD6283 routes EITHER the visible/clear reading
 * OR the dark (covered-photodiode) baseline onto it, selected by the op-config
 * dark-channel bit. They are mutually exclusive, so exactly one of `VISIBLE` /
 * `DARK` is a number per sample and the other is `null`. */
interface VD6283Sample {
    RED: number;
    /** Visible/clear channel count, or `null` when the dark channel is enabled
     * (the chip then routes the dark baseline onto this slot — see `DARK`). */
    VISIBLE: number | null;
    BLUE: number;
    GREEN: number;
    IR: number;
    CLEAR: number;
    /** Dark/covered-photodiode baseline count, or `null` when the dark channel is
     * disabled (the slot then carries the visible reading — see `VISIBLE`). */
    DARK: number | null;
    /** Illuminance in lux (XYZ Y component; clamped to >= 0). */
    lux: number;
    /** Correlated colour temperature in Kelvin (0 if undefined). */
    cct: number;
}
/**
 * Decoder for the VD6283TX45 ambient light sensor (Verisense sensor id = 7).
 *
 * Data block payload = N samples x 18 bytes (6 channels x 24-bit LE counts).
 * In addition to the raw channel counts, each sample carries the derived lux
 * and CCT, computed from the RED/GREEN/BLUE channels with the configured gain
 * and exposure (ported from firmware App_vd6283tx.c).
 */
declare class SensorVD6283 extends SensorBase {
    static readonly NUM_CHANNELS = 6;
    static readonly BYTES_PER_SAMPLE = 18;
    private exposureUs;
    private gain8p8;
    /** Op-config dark-channel bit (LIGHT_CONFIG bit 1): when set the shared second
     * slot carries the dark baseline (`DARK`) instead of the visible reading. */
    private darkEnabled;
    constructor();
    /** Normalise a raw channel count for the XYZ transform (gain + exposure). */
    private normalizeForXyz;
    /** Compute illuminance (lux) and CCT (K) from RED/GREEN/BLUE counts. */
    private computeLuxCct;
    parsePayload(sensorPayloadBytes: Uint8Array): VD6283Sample[];
    applyOperationalConfig(op: Uint8Array): void;
}

/**
 * The MAX32674C WearableSuite reports heart rate in tenths of a bpm and SpO2 in
 * tenths of a percent, and the firmware forwards both unchanged
 * (`hal_algoHubStream.c` `appendAlgoSample`). The NeuroLynQ node divides by
 * the same factor (`nlq_hr.c`), and the firmware's hub parser notes SpO2 as
 * "already x10" (`sensorhub_api.c` `whrm_wspo2_suite_data_rx_mode1`).
 */
declare const MAX32674_TENTHS_PER_UNIT = 10;
/**
 * One algorithm-hub sample: accel + WHRM algorithm output. The raw MAX86176 PPG
 * is no longer carried here - it streams separately under the PPG sensor id (4),
 * see SensorPPG hub mode.
 */
interface MAX32674Sample {
    accel: {
        raw: [number, number, number];
    };
    /** Heart rate in bpm, to a tenth (0 until the algorithm has an estimate). */
    hr: number;
    /** Heart rate as the hub reports it, in tenths of a bpm. */
    hrRaw: number;
    /** Heart-rate confidence (0-100). */
    hrConfidence: number;
    /** SpO2 in %, to a tenth; 0 until SpO2 mode is enabled. */
    spo2: number;
    /** SpO2 as the hub reports it, in tenths of a percent. */
    spo2Raw: number;
    /** SpO2 confidence (0-100). */
    spo2Confidence: number;
    activityClass: number;
    scdContactState: number;
}
/**
 * Decoder for the MAX32674 algorithm hub (Verisense sensor id = 8).
 *
 * Data block payload = [sampleCount:1] then sampleCount x 14 bytes:
 *   accel x,y,z : 3 x i16 (6) | hr u16 (2) | hr_conf u8 (1) |
 *   spo2 u16 (2) | spo2_conf u8 (1) | activity u8 (1) | scd_contact u8 (1)
 *
 * `hr` and `spo2` are in tenths on the wire (see {@link MAX32674_TENTHS_PER_UNIT});
 * the sample carries them in bpm and %, with the wire values in `hrRaw` and
 * `spo2Raw`.
 *
 * Raw PPG is reported separately under the PPG sensor id (4).
 */
declare class SensorMAX32674 extends SensorBase {
    static readonly BYTES_PER_SAMPLE = 14;
    constructor();
    parsePayload(sensorPayloadBytes: Uint8Array): MAX32674Sample[];
    applyOperationalConfig(op: Uint8Array): void;
}

/** One skin-temperature sample. Object = skin temperature, ambient = sensor
 * ambient, both in degrees Celsius. */
interface MLX90632Sample {
    object: {
        raw: number;
        cal: number;
        units: string;
    };
    ambient: {
        raw: number;
        cal: number;
        units: string;
    };
}
/**
 * Decoder for the MLX90632 skin temperature sensor (Verisense sensor id = 9).
 *
 * Data block payload = N samples x 4 bytes: object int16 then ambient int16,
 * each in centi-degrees Celsius (value / 100 = degrees C).
 */
declare class SensorMLX90632 extends SensorBase {
    static readonly BYTES_PER_SAMPLE = 4;
    constructor();
    parsePayload(sensorPayloadBytes: Uint8Array): MLX90632Sample[];
    applyOperationalConfig(op: Uint8Array): void;
}

type TransportKind = 'ble' | 'serial' | null;
type DeviceMode = 'idle' | 'streaming' | 'command' | 'logged';
interface SensorMap {
    1: SensorADC;
    2: SensorLIS2DW12;
    3: SensorLSM6DS3;
    4: SensorPPG;
    6: SensorLSM6DSV;
    7: SensorVD6283;
    8: SensorMAX32674;
    9: SensorMLX90632;
}
interface StreamPacket {
    sensorId: number;
    tick_u24: number;
    decoded: unknown[] | null;
    rawPayload: Uint8Array;
    crcOk: boolean | null;
}
interface LoggedTransferProgressInfo {
    payloadIndex: number;
    bytesWritten: number;
    crcOk: boolean;
}
interface TransferLoggedDataOptions {
    fileHandle?: FileSystemFileHandle | null;
    timeoutMs?: number;
    maxNack?: number;
    maxCrcNack?: number;
    onProgress?: ((info: LoggedTransferProgressInfo) => void) | null;
}
interface TransferLoggedDataResult {
    ok: boolean;
    bytesWritten: number;
    payloadIndex?: number;
    blob?: Blob;
}
interface RunHardwareTestReportOptions {
    /**
     * How long the report may go without sending anything before it is given up
     * (default 120000). The clock restarts with every chunk, so a long report
     * that keeps streaming, such as a NAND health test printing its progress
     * dots, is never cut off part-way.
     */
    timeoutMs?: number;
    marker?: string;
    endMarker?: string;
    completionIdleMs?: number;
    factoryTestType?: number;
    signal?: AbortSignal | null;
    onChunk?: ((chunk: string, aggregate: string) => void) | null;
}
interface VerisenseClientOptions {
    hardwareIdentifier?: string;
    /**
     * Streaming frames carry a 2-byte CRC-16 trailer. When `true` (default) the
     * trailer is used to lock onto frame boundaries — the parser accepts a frame
     * only when its CRC validates, so a flaky link that drops bytes recovers
     * cleanly instead of emitting misaligned packets — and is then stripped before
     * decoding. Set to `false` only for legacy firmware that streams without a CRC
     * trailer (falls back to length-only framing).
     */
    stripStreamCrc?: boolean;
    debug?: boolean;
    /**
     * Inject a transport (byte pipe) instead of the default web ones. Lets
     * non-browser runtimes (React Native, Bluetooth Classic) or tests drive the
     * client. When omitted, `connect()` builds a Web Bluetooth transport and
     * `connectSerial()` a Web Serial transport, so browser usage is unchanged.
     */
    transport?: ShimmerTransport;
}
interface ThroughputTestOptions {
    /** How long the device should saturate the link, in milliseconds. Clamped to [100, 60000]. Default 5000. */
    durationMs?: number;
    /**
     * Finish the measurement once no data has been received for this many
     * milliseconds (the device falls silent when the blast ends). Default 600.
     */
    idleMs?: number;
    /** Overall safety timeout, in milliseconds. Defaults to `durationMs + 5000`. */
    timeoutMs?: number;
    /** Abort the test early. */
    signal?: AbortSignal | null;
    /** Called on every received chunk with the running result so far. */
    onProgress?: ((partial: ThroughputTestResult) => void) | null;
}
interface ThroughputTestResult {
    /** Total bytes received from the device during the measurement window. */
    bytesReceived: number;
    /** Number of chunks received — BLE notifications, or serial reads. */
    packetsReceived: number;
    /** Duration requested of the device, in milliseconds. */
    durationRequestedMs: number;
    /** Measured window from first to last received byte, in milliseconds. */
    elapsedMs: number;
    /** Received goodput in bytes per second. */
    throughputBytesPerSec: number;
    /** Received goodput in kilobytes per second (bytes/sec ÷ 1000). */
    throughputKBps: number;
    /** Received goodput in kilobits per second (bytes/sec × 8 ÷ 1000). */
    throughputKbps: number;
}
/** @deprecated Renamed to {@link ThroughputTestOptions}: the test is not BLE-specific. */
type BleThroughputTestOptions = ThroughputTestOptions;
/** @deprecated Renamed to {@link ThroughputTestResult}: the test is not BLE-specific. */
type BleThroughputTestResult = ThroughputTestResult;
type VerisenseConnectRetryReason = 'request-timeout' | 'gatt-disconnected' | 'unexpected-response-property';
interface VerisenseConnectWithRetryOptions {
    device?: BluetoothDevice | null;
    filters?: BluetoothLEScanFilter[];
    optionalServices?: BluetoothServiceUUID[];
    bootstrapTimeoutMs?: number;
    pairingBootstrapTimeoutMs?: number;
    maxRetries?: number;
    retrySettleMs?: number;
    retryOnUnexpectedProperty?: boolean;
    onRetry?: ((info: VerisenseConnectRetryInfo) => void) | null;
}
interface VerisenseConnectRetryInfo {
    attempt: number;
    maxRetries: number;
    bootstrapTimeoutMs: number;
    nextBootstrapTimeoutMs?: number;
    reason: VerisenseConnectRetryReason;
    error: string;
}
interface VerisenseCommandResponse {
    header: number;
    command: AsmCommand;
    property: AsmProperty;
    payload: Uint8Array;
}
type BleLinkAutoOptimizeStopReason = 'stabilized' | 'timeout' | 'aborted' | 'unsupported' | 'not-ble';
interface BleLinkAutoOptimizeOptions {
    pollIntervalMs?: number;
    stableReadCount?: number;
    maxDurationMs?: number;
    settleMode?: 'target-and-stability' | 'stability';
    minSettleTimeMs?: number;
    forceOptimizeAttempts?: number;
    targetConnectionIntervalUnits?: number;
    targetPhy?: number;
    minDataLength?: number;
    signal?: AbortSignal | null;
    onSample?: ((sample: BleLinkAutoOptimizeSample) => void) | null;
}
interface BleLinkAutoOptimizeSample {
    source: 'read' | 'optimize';
    iteration: number;
    stableCount: number;
    parsed: VerisenseBleLinkDebugPayload;
    signature: string;
    optimizedEnough: boolean;
}
interface BleLinkAutoOptimizeResult {
    reason: BleLinkAutoOptimizeStopReason;
    iterations: number;
    optimizeAttempts: number;
    stableCount: number;
    lastParsed: VerisenseBleLinkDebugPayload | null;
    durationMs: number;
}

/**
 * CSV recording of a live Verisense stream (DEV-1116): one file per sensor
 * stream, in a session folder the user picks.
 *
 * Why one file per stream rather than one wide file: a Verisense sends one
 * packet per SENSOR, each at that sensor's own rate — accel at 51.2 Hz, GSR at
 * 50 Hz, skin temperature at a fraction of a hertz — and the LSM6DSV (id 6)
 * interleaves three sub-streams (accel, gyro, mag) in one FIFO, with each
 * decoded sample carrying exactly one of them. A single table across all of
 * that is mostly empty cells. One file per stream keeps every file
 * rectangular, and the device clock column lines them up.
 *
 * ## Timestamps
 *
 * A Verisense packet carries ONE measured time: the 24-bit tick in its header
 * (32768 Hz) is the time of the packet's LAST sample. The decoder places the
 * other samples backwards from it at the configured rate
 * (`SensorBase.extrapolateSampleTimes`). So every row gets a timestamp,
 * but only one row per packet was measured, and the file says which:
 *
 * | column          | what it is |
 * |-----------------|------------|
 * | `HostTime_ms`   | host `Date.now()` at packet arrival, placed back the same way; epoch ms, so it carries BLE latency jitter |
 * | `DeviceTime_ms` | the device clock, unwrapped, in ms — interpolated on every row but the measured one. Shared by all of a session's files: this is the column that aligns them |
 * | `PacketTick`    | the packet header's raw tick, ONLY on the row it measured (the last of the packet — for id 6, the last of each sub-stream in it); blank elsewhere |
 *
 * Keeping the raw tick on the measured row means anyone can see the anchors
 * and check or redo the interpolation, rather than having to trust it.
 *
 * Caveat, documented rather than fixed here: each decoder unwraps the tick
 * against a 60 s rollover (`SensorBase.TICKS_MAX_VALUE`, matching the C#
 * `Sensor.cs`). A stream whose packets arrived more than 60 s apart would miss
 * a wrap, and its `DeviceTime_ms` would fall a minute behind.
 *
 * ## Column layouts
 *
 * The layout for a stream is derived from its FIRST sample, the way the
 * capture page derives its columns from the first frame: which PPG channels
 * are enabled, and whether a GSR+ unit's ADC packet carries GSR, battery or
 * both, are properties of the configuration, and the configuration cannot
 * change while streaming. A later sample missing a column writes an empty
 * cell rather than shifting the row.
 *
 * No DOM access at import time.
 */

/** One data column of a Verisense stream file. */
interface VerisenseStreamCsvColumn {
    header: string;
    unit: string;
}
/** How one Verisense stream is written. See {@link verisenseStreamCsvLayout}. */
interface VerisenseStreamCsvLayout {
    /** Stream key, matching the stream-stats keys: `'2'`, `'6:accel'`, … */
    key: string;
    /** Short name used in the file name: `Accel1`, `GSR_Batt`, `Mag`, … */
    label: string;
    sensorId: number;
    /** The data columns, after the {@link VERISENSE_STREAM_CSV_TIME_COLUMNS}. */
    columns: readonly VerisenseStreamCsvColumn[];
    /** Project one decoded sample onto `columns`. */
    row(sample: unknown): unknown[];
}
/** The columns every Verisense stream file starts with. See the module header. */
declare const VERISENSE_STREAM_CSV_TIME_COLUMNS: readonly VerisenseStreamCsvColumn[];
/**
 * Which stream a decoded sample belongs to, or null for a sensor this module
 * does not know. Only id 6 splits: its samples each carry one of accel, gyro
 * or mag, and the key says which (the same keys the stream stats use).
 */
declare function verisenseStreamCsvKey(sensorId: number, sample: unknown): string | null;
/**
 * The file layout for the stream this sample opens, derived from the sample
 * itself. Returns null for an unknown sensor, or a sample with nothing to
 * write (an ADC packet with neither GSR nor battery, say).
 */
declare function verisenseStreamCsvLayout(sensorId: number, sample: unknown): VerisenseStreamCsvLayout | null;
/** A finished file in memory mode, as handed to `downloadFiles`. */
interface VerisenseStreamCsvFile {
    fileName: string;
    blob: Blob;
}
/** One stream's file in a {@link VerisenseStreamRecordingResult}. */
interface VerisenseStreamFileResult extends CsvFileResult {
    key: string;
    label: string;
    sensorId: number;
}
/** What `stop()` returns, and what `onError` receives. */
interface VerisenseStreamRecordingResult {
    /** The session name: the folder in the picked directory, and every file's prefix. */
    sessionName: string;
    /** False when the files went to memory and were downloaded instead. */
    toFolder: boolean;
    /** False when any file is short. */
    complete: boolean;
    /** The first failure, when there was one. */
    error: string | null;
    files: VerisenseStreamFileResult[];
}
/** Live progress of one stream's file, for a page to show while recording. */
interface VerisenseStreamFileProgress {
    key: string;
    label: string;
    sensorId: number;
    fileName: string;
    rows: number;
}
/** Options for {@link createVerisenseStreamRecorder}. */
interface VerisenseStreamRecorderOptions {
    /**
     * Names the session — the folder created in the picked directory, and the
     * prefix of every file in it. Called once per `start()`. Defaults to
     * `Verisense_2026-09-30_141530`.
     */
    sessionNameFn?: () => string;
    /**
     * Stream the files into a folder the user picks (default). Set false, or
     * run in a browser without `showDirectoryPicker`, to buffer in memory and
     * hand the files to `downloadFiles` on `stop()`.
     */
    preferFileSystemAccess?: boolean;
    /** Emit a second header row of units (default true). */
    unitsRow?: boolean;
    log?: CsvRecorderLog;
    /**
     * Called once when a write fails and the recording is abandoned — every
     * other file is closed first, so the result is final. `active` is already
     * false. Not called for a failure discovered inside `stop()`.
     */
    onError?: (result: VerisenseStreamRecordingResult) => void;
    /**
     * Memory mode only: receives every finished file at once, so a page can
     * bundle them. Defaults to downloading each one.
     */
    downloadFiles?: (files: VerisenseStreamCsvFile[]) => void;
}
/** A {@link createVerisenseStreamRecorder} instance. */
interface VerisenseStreamRecorder {
    /**
     * Pick a folder and create the session in it. Must be called straight from
     * a user gesture: `showDirectoryPicker` is gesture-gated. Resolves false if
     * the user cancelled the picker.
     */
    start(): Promise<boolean>;
    /** Append a `data` packet. Returns false when nothing was recorded from it. */
    push(pkt: StreamPacket): boolean;
    stop(): Promise<VerisenseStreamRecordingResult>;
    /** One entry per stream that has opened a file so far. */
    progress(): VerisenseStreamFileProgress[];
    readonly active: boolean;
    readonly sessionName: string;
    /** True once `start()` has a folder to write into; false while buffering in memory. */
    readonly toFolder: boolean;
}
/**
 * Create a recorder for a live Verisense stream: feed it every `data` packet,
 * and it writes one CSV per sensor stream, each opened on that stream's first
 * sample. A sensor that starts sending later gets its file when it starts.
 *
 * One failure ends the whole recording, for the reason the table writer gives:
 * a session whose files silently stop at different points is worse than one
 * that stops, closes everything, and says so.
 */
declare function createVerisenseStreamRecorder(opts?: VerisenseStreamRecorderOptions): VerisenseStreamRecorder;

/**
 * Device RTC drift estimation over a live connection (DEV-844).
 *
 * Sample the device clock periodically against the host clock and fit a
 * least-squares slope of (device − host) offset vs host time: the
 * dimensionless slope × 1e6 is directly the crystal error in ppm, giving a
 * usable estimate in hours instead of waiting days between connections.
 * Device time resolves to 1/32768 s, so per-sample noise is just transport
 * round-trip jitter (~tens of ms); the fit averages it out. Host timestamps
 * should be taken at the midpoint of the read round-trip, bounding transport
 * latency to ±rtt/2.
 *
 * Host clock steps (NTP corrections) are a measurement hazard: the wall
 * clock jumping mid-series pollutes the least-squares slope while looking
 * like device drift (seen live on DEV-844: a −1.4 s Windows NTP step bent
 * the fit from 1020 to 1077 ppm). Each sample therefore also records a
 * monotonic timestamp (`performance.now()`): wall-vs-monotonic divergence
 * between samples attributes a jump to the HOST, which resets the fit
 * baseline instead of counting as a device step.
 *
 * This class is pure bookkeeping — the caller owns the sampling timer, the
 * device read, and any UI. Feed it one {@link RtcDriftSampleInput} per read.
 */
interface RtcDriftSampleInput {
    /** Host wall-clock unix seconds at the midpoint of the device-time read. */
    hostSec: number;
    /** Device clock in unix seconds, as read from the device. */
    devSec: number;
    /** Read round-trip in ms (kept per sample so outliers are explainable). */
    rttMs: number;
    /** Host monotonic clock (e.g. `performance.now()`) in ms at the read. */
    perfMs: number;
}
interface RtcDriftSample extends RtcDriftSampleInput {
    /** Device-minus-host clock offset in seconds. */
    offsetSec: number;
}
/** What {@link RtcDriftMonitor.addSample} concluded about a new sample. */
type RtcDriftSampleEvent = {
    kind: 'sample';
    sample: RtcDriftSample;
}
/** The HOST wall clock stepped (NTP): the fit baseline was reset and the
 * series restarted from this sample. */
 | {
    kind: 'host-step';
    sample: RtcDriftSample;
    hostStepSec: number;
}
/** The DEVICE clock stepped between samples. */
 | {
    kind: 'device-step';
    sample: RtcDriftSample;
    deltaSec: number;
};
interface RtcDriftMonitorOptions {
    /** Offset jump treated as a device clock step (default 1 s). */
    deviceStepThresholdSeconds?: number;
    /** Wall-vs-monotonic divergence treated as a host clock step (default 0.5 s). */
    hostStepThresholdSeconds?: number;
}
declare class RtcDriftMonitor {
    readonly samples: RtcDriftSample[];
    /** Device clock steps detected across the whole run (survives rebaselines). */
    deviceSteps: number;
    /** Host (NTP) clock steps detected; each one rebaselines the fit. */
    hostSteps: number;
    private readonly deviceStepThresholdSeconds;
    private readonly hostStepThresholdSeconds;
    constructor(options?: RtcDriftMonitorOptions);
    /** Drop all samples and step counts (e.g. when starting a new run). */
    reset(): void;
    /**
     * Drop the samples but keep the step counters. Call when the device time is
     * written: a time write moves the offset baseline, so every prior sample is
     * invalid and the fit must not straddle the discontinuity.
     */
    rebaseline(): void;
    /**
     * Record one device-time reading. Attributes any offset jump before
     * recording it: wall-clock elapsed minus monotonic elapsed isolates host
     * clock steps (NTP) from device steps. A host step resets the fit baseline
     * (the fit must not straddle the discontinuity); a device step is counted
     * and kept in-series.
     */
    addSample(input: RtcDriftSampleInput): RtcDriftSampleEvent;
    /**
     * Least-squares slope of offset vs host time, in ppm (offset and time are
     * both in seconds, so the dimensionless slope × 1e6 is directly ppm).
     * Null until two samples spanning a non-zero interval exist.
     */
    ppmFit(): number | null;
    /** Elapsed span of the current sample series in minutes (0 when empty). */
    elapsedMinutes(): number;
    /**
     * CSV rows of the current series, matching the DEV-844 export format: a
     * header row (host ISO time, host/device unix seconds, offset, rtt,
     * monotonic seconds) followed by one row per sample.
     *
     * Optional `metadata` is emitted as `# key: value` comment lines BEFORE the
     * header (so the header is no longer row 0 when metadata is supplied), so a
     * saved file records what it came from (device, transport, the fit result,
     * etc.) - the S3R drift tool established this preamble and the console
     * adopts it. Each value has newlines collapsed so every entry stays a single
     * comment line; a caller can read the fit via
     * {@link ppmFit}/{@link deviceSteps}/{@link hostSteps} to build the map.
     */
    toCsvRows(metadata?: Record<string, string | number>): string[];
}

/**
 * Reconnecting to a sensor whose link dropped, without asking the user to pick
 * it again (DEV-1483).
 *
 * The browser's pickers appear only when a page asks for a NEW device:
 * `navigator.bluetooth.requestDevice()` and `navigator.serial.requestPort()`.
 * A page that kept what it was given can reconnect with neither:
 *
 * - **BLE:** a transport built with the same `BluetoothDevice`
 *   (`WebBluetoothTransportOptions.device`) reconnects through
 *   `device.gatt.connect()`.
 * - **Classic Bluetooth:** a transport built with the same `SerialPort`
 *   (`WebSerialTransportOptions.port`) reopens it, which brings the
 *   RFCOMM link up again.
 *
 * Neither needs a user gesture, so a timer can drive them.
 *
 * This module is the policy around those calls:
 * - when to try, and how long to wait between tries ({@link reconnectDelayMs},
 *   {@link nextReconnectDelayMs});
 * - the loop that runs the tries ({@link startAutoReconnect});
 * - what to send once the link is back ({@link planStreamResume}).
 *
 * What a try IS belongs to the caller: build a fresh client on a fresh
 * transport around the device or port it kept, connect, and run whatever its
 * own connect sequence is.
 *
 * @module
 */
/** When to try reconnecting, and when to stop. All times in milliseconds. */
interface ReconnectPolicy {
    /**
     * Wait before the first try. A sensor that has just dropped the link takes a
     * moment to start advertising again (BLE) or to accept a new RFCOMM link.
     */
    initialDelayMs: number;
    /** Wait before the second try. Each later wait is this times {@link backoffFactor}. */
    retryDelayMs: number;
    /** How much longer each wait is than the one before. 1 keeps them all equal. */
    backoffFactor: number;
    /** The longest wait between tries. */
    maxDelayMs: number;
    /**
     * How long one try may take before it is abandoned. Required, not a nicety:
     * on Windows, `gatt.connect()` to a sensor out of range, or one whose bond
     * the PC holds stale, can stay pending forever (DEV-845).
     */
    attemptTimeoutMs: number;
    /**
     * After abandoning a try, how long to wait for it to finish unwinding before
     * the next one starts. A try that still holds the link would make the next
     * one fail with "already open".
     */
    settleMs: number;
    /** Stop after this many tries. `Infinity`: keep trying until cancelled. */
    maxAttempts: number;
    /**
     * Stop once this long has passed since the link dropped (the next try would
     * start later than this). `Infinity`: no limit.
     */
    maxDurationMs: number;
}
/**
 * The policy {@link startAutoReconnect} uses for anything not given.
 *
 * Tries at 1 s, then 2, 4, 8 and every 15 s after that, each allowed 30 s,
 * until cancelled. 30 s covers a Shimmer3R connect sequence over BLE, which
 * reads its configuration and calibration (a few seconds), and a Classic
 * Bluetooth port's own open timeout (15 s, `WebSerialTransportOptions.openTimeoutMs`).
 */
declare const DEFAULT_RECONNECT_POLICY: Readonly<ReconnectPolicy>;
/**
 * A complete policy from a partial one.
 *
 * Each field not given, or given as something it cannot be, takes its value
 * from {@link DEFAULT_RECONNECT_POLICY}:
 * - the waits must be finite and not negative;
 * - `attemptTimeoutMs` must be finite and above 0;
 * - `backoffFactor` must be finite and at least 1, so waits never shrink;
 * - `maxAttempts` is rounded down, and must be at least 1;
 * - `maxAttempts` and `maxDurationMs` that are 0, negative or not numbers mean
 *   no limit.
 */
declare function resolveReconnectPolicy(partial?: Partial<ReconnectPolicy>): ReconnectPolicy;
/**
 * How long to wait before try `attempt` (1 for the first).
 *
 * The first waits {@link ReconnectPolicy.initialDelayMs}. Try n (n ≥ 2) waits
 * `retryDelayMs × backoffFactor^(n−2)`, rounded to the millisecond, and never
 * more than `maxDelayMs`. With the default policy: 1000, 2000, 4000, 8000,
 * 15000, 15000, …
 */
declare function reconnectDelayMs(policy: ReconnectPolicy, attempt: number): number;
/**
 * After a try fails, how long to wait before the next, or `null` to give up.
 *
 * Gives up once `failedAttempts` reaches {@link ReconnectPolicy.maxAttempts},
 * or when the next try would start after {@link ReconnectPolicy.maxDurationMs}
 * (counted, like `elapsedMs`, from the drop).
 *
 * @param failedAttempts tries made so far, all of which failed
 * @param elapsedMs time since the link dropped
 */
declare function nextReconnectDelayMs(policy: ReconnectPolicy, failedAttempts: number, elapsedMs: number): number | null;
/** What the sensor was doing for the host when the link dropped. */
interface ActivityAtDrop {
    /** Streaming to this host. */
    streaming: boolean;
    /** Logging to its SD card. */
    sdLogging: boolean;
}
/** What to send once the link is back. */
type StreamResumeAction = 'none' | 'start-streaming' | 'start-streaming-and-logging';
/**
 * What to send to a Shimmer3 or Shimmer3R, once reconnected, to put back what
 * was running when the link dropped.
 *
 * The firmware's rule on a lost link (log-and-stream-common
 * `Comms/shimmer_bt_uart.c`, the "BT is disconnected" branch): it stops the
 * stream (`ShimTask_setStopStreaming`) and leaves an SD log running, because
 * `ShimSens_stopSensing` closes the log only when the log itself was told to
 * stop (`Sensing/shimmer_sensing.c`). So:
 *
 * | Before the drop | Status read after | Send |
 * |---|---|---|
 * | not streaming | anything | nothing |
 * | streaming | streaming | nothing: it never stopped |
 * | streaming, no log | not streaming | start streaming |
 * | streaming and logging | logging | start streaming: the log went on |
 * | streaming and logging | not logging | start streaming and logging: the log ended too, so the sensor restarted |
 * | streaming and logging | no status | start streaming |
 *
 * Only a stream is put back. A log that was running on its own goes on without
 * the link, and one that ended is not restarted: the sensor ended it for a
 * reason a host cannot see. Without a status, a second log is never started on
 * a guess; the host should say the log's state is unknown.
 *
 * Fields of `statusAfter` that are `null` or missing count as unknown. A
 * Verisense has no SD log in this sense: pass `sdLogging: false`.
 */
declare function planStreamResume(before: ActivityAtDrop, statusAfter: {
    streaming?: boolean | null;
    sdLogging?: boolean | null;
} | null | undefined): StreamResumeAction;
/** What each try is given. */
interface AutoReconnectAttempt {
    /** 1 for the first try. */
    attempt: number;
    /**
     * Aborted when the try is abandoned: it overran
     * {@link ReconnectPolicy.attemptTimeoutMs}, or the loop was cancelled.
     */
    signal: AbortSignal;
}
/** Why a try was abandoned. */
type AutoReconnectAbandonReason = 'timeout' | 'cancelled';
/** Passed to {@link AutoReconnectOptions.abandon}. */
interface AutoReconnectAbandoned {
    attempt: number;
    reason: AutoReconnectAbandonReason;
    /**
     * True when the abandoned try went on to succeed anyway: the link it opened
     * is one nobody is waiting for, so close it.
     */
    late: boolean;
}
/** Passed to {@link AutoReconnectOptions.onAttemptFailed}. */
interface AutoReconnectFailure {
    attempt: number;
    error: unknown;
    /** The try overran its time and was abandoned. */
    timedOut: boolean;
    /** How long until the next try, or `null` when the loop is giving up. */
    nextDelayMs: number | null;
}
/** How a reconnect loop ended. */
type AutoReconnectOutcome = 'connected' | 'cancelled' | 'gave-up';
/** What {@link AutoReconnectHandle.done} resolves to. */
interface AutoReconnectResult {
    outcome: AutoReconnectOutcome;
    /** Tries started. */
    attempts: number;
    /** The last failed try's error, if any try failed. */
    lastError?: unknown;
    /** From the start of the loop to its end. */
    elapsedMs: number;
}
/** The clock the loop runs on. Tests pass their own. */
interface AutoReconnectTimers {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
    /** Milliseconds, monotonic. */
    now(): number;
}
/** Options for {@link startAutoReconnect}. */
interface AutoReconnectOptions extends Partial<ReconnectPolicy> {
    /**
     * One try: connect, and resolve once the link is usable; reject, saying why,
     * if it is not. Should give up when `signal` aborts.
     */
    attempt(ctx: AutoReconnectAttempt): Promise<unknown>;
    /**
     * Release what an abandoned try holds: for BLE, `device.gatt.disconnect()`,
     * which makes a pending `gatt.connect()` reject; for a client, its
     * `disconnect()`. Called once when the try is abandoned, and again with
     * `late: true` if the try then succeeds anyway. A throw is ignored.
     */
    abandon?(info: AutoReconnectAbandoned): unknown;
    /** A try is starting. A throw is ignored. */
    onAttempt?(info: {
        attempt: number;
    }): void;
    /** A try failed, and when the next one is due. A throw is ignored. */
    onAttemptFailed?(info: AutoReconnectFailure): void;
    /** Defaults to the global timers and `performance.now()` (else `Date.now()`). */
    timers?: AutoReconnectTimers;
}
/** A running reconnect loop. */
interface AutoReconnectHandle {
    /** Resolves once, when the loop ends. Never rejects. */
    readonly done: Promise<AutoReconnectResult>;
    /**
     * Stop now. A try in progress is abandoned (`signal` aborted, `abandon`
     * called) without waiting for it, and `done` resolves `'cancelled'`. Does
     * nothing once the loop has ended.
     */
    cancel(): void;
    /** True until the loop ends. */
    readonly active: boolean;
    /** Tries started so far. */
    readonly attempts: number;
}
/**
 * Start reconnecting: wait, try, wait longer, try again, until a try succeeds,
 * {@link AutoReconnectHandle.cancel} is called, or the policy runs out.
 *
 * Call it from the client's `onDisconnect`, which reports only a drop the
 * application did not ask for (see `BaseShimmerClient.onDisconnect`), so a
 * user's own Disconnect never starts it.
 *
 * Each try is abandoned if it overruns {@link ReconnectPolicy.attemptTimeoutMs}:
 * its signal aborts, {@link AutoReconnectOptions.abandon} is called, and once
 * the try has unwound (or {@link ReconnectPolicy.settleMs} has passed) the
 * loop moves on. A try that succeeds after being abandoned has opened a link
 * nobody wants, so `abandon` is called again with `late: true` to close it.
 *
 * The loop sends nothing to the sensor itself. Once `done` resolves
 * `'connected'`, put back what was running with {@link planStreamResume}.
 *
 * ```ts
 * const handle = startAutoReconnect({
 *   attempt: () => connectTo(keptDevice),   // no picker: the same BluetoothDevice
 *   abandon: () => keptDevice.gatt?.disconnect(),
 *   onAttemptFailed: ({ nextDelayMs }) => show(`retrying in ${nextDelayMs} ms`),
 * });
 * cancelButton.onclick = () => handle.cancel();
 * const { outcome } = await handle.done;
 * ```
 */
declare function startAutoReconnect(options: AutoReconnectOptions): AutoReconnectHandle;

/**
 * Shimmer3R BLE protocol opcodes.
 * Values taken directly from the Shimmer3 firmware header.
 */
/**
 * Feature ids for the SET_FEATURE (0xB7) command: `[0xB7][featureId][value]`.
 * Mirrors the FEATURE_* enum in log-and-stream-common
 * `Comms/shimmer_bt_uart.h`.
 */
declare const BT_FEATURE: Readonly<{
    readonly NONE: 0;
    /** Shimmer3 RN4678 error LEDs. */
    readonly RN4678_ERROR_LEDS: 1;
    /**
     * Arm a one-shot soft reboot that fires when the host disconnects. Lets a
     * host apply settings only read at boot (e.g. the EEPROM brand record's
     * advertising names) without the user power-cycling the device. Firmware
     * skips the reboot while sensing, so an armed request can never truncate an
     * active SD recording.
     */
    readonly REBOOT_ON_DISCONNECT: 2;
    /**
     * Stream the event channel's records to this host, as
     * `[0x8A][0xBB][len][record][CRC-16]` frames (DEV-971; log-and-stream-common
     * `docs/SHIMMER3_BT_COMMUNICATION_PROTOCOL.md` §7.15). Per connection: cleared
     * on connect and disconnect. Firmware without the event channel NACKs it.
     */
    readonly EVENT_STREAM: 3;
}>;
declare const OPCODES: Readonly<{
    readonly DATA_PACKET: 0;
    readonly INQUIRY_COMMAND: 1;
    readonly INQUIRY_RESPONSE: 2;
    readonly GET_SAMPLING_RATE_COMMAND: 3;
    readonly SAMPLING_RATE_RESPONSE: 4;
    readonly SET_SAMPLING_RATE_COMMAND: 5;
    readonly TOGGLE_LED_COMMAND: 6;
    readonly START_STREAMING_COMMAND: 7;
    readonly SET_SENSORS_COMMAND: 8;
    readonly SET_WR_ACCEL_RANGE_COMMAND: 9;
    readonly WR_ACCEL_RANGE_RESPONSE: 10;
    readonly GET_WR_ACCEL_RANGE_COMMAND: 11;
    readonly SET_CONFIG_SETUP_BYTES_COMMAND: 14;
    readonly CONFIG_SETUP_BYTES_RESPONSE: 15;
    readonly GET_CONFIG_SETUP_BYTES_COMMAND: 16;
    readonly SET_LN_ACCEL_CALIBRATION_COMMAND: 17;
    readonly LN_ACCEL_CALIBRATION_RESPONSE: 18;
    readonly GET_LN_ACCEL_CALIBRATION_COMMAND: 19;
    readonly SET_GYRO_CALIBRATION_COMMAND: 20;
    readonly GYRO_CALIBRATION_RESPONSE: 21;
    readonly GET_GYRO_CALIBRATION_COMMAND: 22;
    readonly SET_MAG_CALIBRATION_COMMAND: 23;
    readonly MAG_CALIBRATION_RESPONSE: 24;
    readonly GET_MAG_CALIBRATION_COMMAND: 25;
    readonly SET_WR_ACCEL_CALIBRATION_COMMAND: 26;
    readonly WR_ACCEL_CALIBRATION_RESPONSE: 27;
    readonly GET_WR_ACCEL_CALIBRATION_COMMAND: 28;
    readonly STOP_STREAMING_COMMAND: 32;
    readonly SET_GSR_RANGE_COMMAND: 33;
    readonly GSR_RANGE_RESPONSE: 34;
    readonly GET_GSR_RANGE_COMMAND: 35;
    readonly DEVICE_VERSION_RESPONSE: 37;
    readonly GET_ALL_CALIBRATION_COMMAND: 44;
    readonly ALL_CALIBRATION_RESPONSE: 45;
    readonly GET_FW_VERSION_COMMAND: 46;
    readonly FW_VERSION_RESPONSE: 47;
    readonly SET_CHARGE_STATUS_LED_COMMAND: 48;
    readonly CHARGE_STATUS_LED_RESPONSE: 49;
    readonly GET_CHARGE_STATUS_LED_COMMAND: 50;
    readonly BUFFER_SIZE_RESPONSE: 53;
    readonly GET_BUFFER_SIZE_COMMAND: 54;
    readonly SET_MAG_GAIN_COMMAND: 55;
    readonly MAG_GAIN_RESPONSE: 56;
    readonly GET_MAG_GAIN_COMMAND: 57;
    readonly SET_MAG_SAMPLING_RATE_COMMAND: 58;
    readonly MAG_SAMPLING_RATE_RESPONSE: 59;
    readonly GET_MAG_SAMPLING_RATE_COMMAND: 60;
    readonly UNIQUE_SERIAL_RESPONSE: 61;
    readonly GET_UNIQUE_SERIAL_COMMAND: 62;
    readonly GET_DEVICE_VERSION_COMMAND: 63;
    readonly SET_WR_ACCEL_SAMPLING_RATE_COMMAND: 64;
    readonly WR_ACCEL_SAMPLING_RATE_RESPONSE: 65;
    readonly GET_WR_ACCEL_SAMPLING_RATE_COMMAND: 66;
    readonly SET_WR_ACCEL_LPMODE_COMMAND: 67;
    readonly WR_ACCEL_LPMODE_RESPONSE: 68;
    readonly GET_WR_ACCEL_LPMODE_COMMAND: 69;
    readonly SET_WR_ACCEL_HRMODE_COMMAND: 70;
    readonly WR_ACCEL_HRMODE_RESPONSE: 71;
    readonly GET_WR_ACCEL_HRMODE_COMMAND: 72;
    readonly SET_GYRO_RANGE_COMMAND: 73;
    readonly GYRO_RANGE_RESPONSE: 74;
    readonly GET_GYRO_RANGE_COMMAND: 75;
    readonly SET_GYRO_SAMPLING_RATE_COMMAND: 76;
    readonly GYRO_SAMPLING_RATE_RESPONSE: 77;
    readonly GET_GYRO_SAMPLING_RATE_COMMAND: 78;
    readonly SET_ALT_ACCEL_RANGE_COMMAND: 79;
    readonly ALT_ACCEL_RANGE_RESPONSE: 80;
    readonly GET_ALT_ACCEL_RANGE_COMMAND: 81;
    readonly SET_PRESSURE_OVERSAMPLING_RATIO_COMMAND: 82;
    readonly PRESSURE_OVERSAMPLING_RATIO_RESPONSE: 83;
    readonly GET_PRESSURE_OVERSAMPLING_RATIO_COMMAND: 84;
    readonly BMP180_CALIBRATION_COEFFICIENTS_RESPONSE: 88;
    readonly GET_BMP180_CALIBRATION_COEFFICIENTS_COMMAND: 89;
    readonly RESET_TO_DEFAULT_CONFIGURATION_COMMAND: 90;
    readonly RESET_CALIBRATION_VALUE_COMMAND: 91;
    readonly MPU9150_MAG_SENS_ADJ_VALS_RESPONSE: 92;
    readonly GET_MPU9150_MAG_SENS_ADJ_VALS_COMMAND: 93;
    readonly SET_INTERNAL_EXP_POWER_ENABLE_COMMAND: 94;
    readonly INTERNAL_EXP_POWER_ENABLE_RESPONSE: 95;
    readonly GET_INTERNAL_EXP_POWER_ENABLE_COMMAND: 96;
    readonly SET_EXG_REGS_COMMAND: 97;
    readonly EXG_REGS_RESPONSE: 98;
    readonly GET_EXG_REGS_COMMAND: 99;
    readonly SET_DAUGHTER_CARD_ID_COMMAND: 100;
    readonly DAUGHTER_CARD_ID_RESPONSE: 101;
    readonly GET_DAUGHTER_CARD_ID_COMMAND: 102;
    readonly SET_DAUGHTER_CARD_MEM_COMMAND: 103;
    readonly DAUGHTER_CARD_MEM_RESPONSE: 104;
    readonly GET_DAUGHTER_CARD_MEM_COMMAND: 105;
    readonly SET_DERIVED_CHANNEL_BYTES: 109;
    readonly DERIVED_CHANNEL_BYTES_RESPONSE: 110;
    readonly GET_DERIVED_CHANNEL_BYTES: 111;
    readonly START_SDBT_COMMAND: 112;
    readonly STATUS_RESPONSE: 113;
    readonly GET_STATUS_COMMAND: 114;
    readonly SET_TRIAL_CONFIG_COMMAND: 115;
    readonly TRIAL_CONFIG_RESPONSE: 116;
    readonly GET_TRIAL_CONFIG_COMMAND: 117;
    readonly SET_CENTER_COMMAND: 118;
    readonly CENTER_RESPONSE: 119;
    readonly GET_CENTER_COMMAND: 120;
    readonly SET_SHIMMERNAME_COMMAND: 121;
    readonly SHIMMERNAME_RESPONSE: 122;
    readonly GET_SHIMMERNAME_COMMAND: 123;
    readonly SET_EXPID_COMMAND: 124;
    readonly EXPID_RESPONSE: 125;
    readonly GET_EXPID_COMMAND: 126;
    readonly SET_MYID_COMMAND: 127;
    readonly MYID_RESPONSE: 128;
    readonly GET_MYID_COMMAND: 129;
    readonly SET_NSHIMMER_COMMAND: 130;
    readonly NSHIMMER_RESPONSE: 131;
    readonly GET_NSHIMMER_COMMAND: 132;
    readonly SET_CONFIGTIME_COMMAND: 133;
    readonly CONFIGTIME_RESPONSE: 134;
    readonly GET_CONFIGTIME_COMMAND: 135;
    readonly DIR_RESPONSE: 136;
    readonly GET_DIR_COMMAND: 137;
    readonly INSTREAM_CMD_RESPONSE: 138;
    readonly SET_CRC_COMMAND: 139;
    readonly SET_INFOMEM_COMMAND: 140;
    readonly INFOMEM_RESPONSE: 141;
    readonly GET_INFOMEM_COMMAND: 142;
    readonly SET_RWC_COMMAND: 143;
    readonly RWC_RESPONSE: 144;
    readonly GET_RWC_COMMAND: 145;
    readonly START_LOGGING_COMMAND: 146;
    readonly STOP_LOGGING_COMMAND: 147;
    readonly VBATT_RESPONSE: 148;
    readonly GET_VBATT_COMMAND: 149;
    readonly TEST_CONNECTION_COMMAND: 150;
    readonly STOP_SDBT_COMMAND: 151;
    readonly SET_CALIB_DUMP_COMMAND: 152;
    readonly RSP_CALIB_DUMP_COMMAND: 153;
    readonly GET_CALIB_DUMP_COMMAND: 154;
    readonly UPD_CALIB_DUMP_COMMAND: 155;
    readonly UPD_SDLOG_CFG_COMMAND: 156;
    readonly BMP280_CALIBRATION_COEFFICIENTS_RESPONSE: 159;
    readonly GET_BMP280_CALIBRATION_COEFFICIENTS_COMMAND: 160;
    readonly GET_BT_VERSION_STR_COMMAND: 161;
    readonly BT_VERSION_STR_RESPONSE: 162;
    readonly SET_INSTREAM_RESPONSE_ACK_PREFIX_STATE: 163;
    readonly SET_DATA_RATE_TEST: 164;
    readonly DATA_RATE_TEST_RESPONSE: 165;
    readonly PRESSURE_CALIBRATION_COEFFICIENTS_RESPONSE: 166;
    readonly GET_PRESSURE_CALIBRATION_COEFFICIENTS_COMMAND: 167;
    readonly SET_FACTORY_TEST: 168;
    readonly SET_ALT_ACCEL_CALIBRATION_COMMAND: 169;
    readonly ALT_ACCEL_CALIBRATION_RESPONSE: 170;
    readonly GET_ALT_ACCEL_CALIBRATION_COMMAND: 171;
    readonly SET_ALT_ACCEL_SAMPLING_RATE_COMMAND: 172;
    readonly ALT_ACCEL_SAMPLING_RATE_RESPONSE: 173;
    readonly GET_ALT_ACCEL_SAMPLING_RATE_COMMAND: 174;
    readonly SET_ALT_MAG_CALIBRATION_COMMAND: 175;
    readonly ALT_MAG_CALIBRATION_RESPONSE: 176;
    readonly GET_ALT_MAG_CALIBRATION_COMMAND: 177;
    readonly SET_ALT_MAG_SAMPLING_RATE_COMMAND: 178;
    readonly ALT_MAG_SAMPLING_RATE_RESPONSE: 179;
    readonly GET_ALT_MAG_SAMPLING_RATE_COMMAND: 180;
    readonly DUMMY_COMMAND: 181;
    readonly RESET_BT_ERROR_COUNTS: 182;
    readonly SET_FEATURE: 183;
    /** Event channel (DEV-971): `[0xB9]` → `[ACK][0xBA][status × 9]`. */
    readonly GET_EVENT_CHANNEL_STATUS_COMMAND: 185;
    readonly EVENT_CHANNEL_STATUS_RESPONSE: 186;
    /** Event channel record frame, under the `0x8A` in-stream prefix. */
    readonly EVENT_RECORD_RESPONSE: 187;
    /**
     * Audio recording (DEV-99): `[0xBC]` → `[ACK][0xBD][status × 32]`. Firmware
     * before DEV-99 has no command 0xBC and drops it unanswered.
     */
    readonly GET_AUDIO_STATUS_COMMAND: 188;
    readonly AUDIO_STATUS_RESPONSE: 189;
    readonly SET_SD_SYNC_COMMAND: 224;
    readonly SD_SYNC_RESPONSE: 225;
    readonly NACK_COMMAND_PROCESSED: 254;
    readonly ACK_COMMAND_PROCESSED: 255;
}>;
type Opcode = (typeof OPCODES)[keyof typeof OPCODES];
/**
 * Timing for a byte-stream link: Web Serial, over a Bluetooth Classic COM port
 * or over USB.
 *
 * A Bluetooth Classic link that has carried nothing for a while answers its
 * next command late. shimmer-host-core measured about 1.8 s after 10-20 s of
 * quiet, on Windows, with a Shimmer3 and a Shimmer3R alike. On a Shimmer3
 * (RN4678) over Web Serial on 20 Nov 2026 (DEV-1516), the first battery read
 * after a minute's quiet took 1.1 s to over 1.5 s. BLE does not slow down this
 * way. The rule here is the one shimmer-host-core and the Java driver follow.
 */
declare const BYTE_STREAM_LINK: Readonly<{
    /**
     * How long the link may carry nothing before the client sends a command to
     * keep it awake. The Java driver's `TIMER_READ_STATUS_PERIOD` and
     * shimmer-host-core's `STATUS_READ_PERIOD_MS`. This is the default for
     * `Shimmer3RClient.idleKeepAliveMs`.
     */
    readonly KEEP_ALIVE_IDLE_MS: 5000;
    /**
     * The shortest ACK wait a command gets on this link, whatever its caller
     * asked for. shimmer-host-core's `DEFAULT_TIMEOUT_MS`. It covers the first
     * command after a quiet the keep-alive did not prevent: one sent while the
     * keep-alive was off, paused, or still waiting out its idle period.
     */
    readonly MIN_ACK_WAIT_MS: 2000;
    /**
     * When a keep-alive is due but the link is busy, how long before it looks
     * again: shimmer-host-core's `BATTERY_RETRY_MS`.
     */
    readonly KEEP_ALIVE_RETRY_MS: 1000;
}>;
/**
 * Default BLE service / characteristic UUIDs for Shimmer3R.
 *
 * The Shimmer3R's BLE transport is the CYW20820 module's CYSPP profile. Per the
 * EZ-Serial firmware platform user guide the service exposes three
 * characteristics, and which one you subscribe to decides the throughput:
 *
 * - `…ca101` Acknowledged Data (Write, **Indicate**) — "guaranteed
 *   reliability". Every payload costs an application-level confirmation round
 *   trip, so at a 7.5 ms connection interval one PDU takes two intervals.
 * - `…ca102` Unacknowledged Data (Write without response, **Notify**) — the
 *   guide's "faster potential throughput" path. One characteristic serves both
 *   directions. Loss of the ATT-level confirmation only: the BLE link layer
 *   still retransmits and preserves ordering, and LiteProtocol frames carry
 *   their own integrity checks on top.
 * - `…ca103` RX Flow (Indicate) — the server indicates when it can no longer
 *   safely receive new data.
 */
declare const SHIMMER3R_DEFAULTS: Readonly<{
    readonly SERVICE_UUID: "65333333-a115-11e2-9e9a-0800200ca100";
    /** Unacknowledged Data — host → device writes (write without response). */
    readonly CHAR_RX_UUID: "65333333-a115-11e2-9e9a-0800200ca102";
    /**
     * Device → host subscription. The Unacknowledged Data characteristic, which
     * is notify-capable and therefore does not pay a confirmation round trip per
     * payload — the same characteristic {@link CHAR_RX_UUID} writes to, which is
     * the documented CYSPP client pattern.
     *
     * This was `…ca101` (Acknowledged Data) up to SDK 0.2.1. That characteristic
     * is Indicate-only, so `startNotifications()` subscribed for indications and
     * device → host throughput was capped at one PDU per two connection
     * intervals — measured ~32 KB/s against a Windows 11 host, with an HCI
     * capture confirming ATT indications (opcode 0x1D) and one confirmation per
     * PDU. {@link WebBluetoothTransportOptions.notifyCharUUIDFallback} keeps the
     * old characteristic reachable if a device does not offer this one.
     */
    readonly CHAR_TX_UUID: "65333333-a115-11e2-9e9a-0800200ca102";
    /** Acknowledged Data — the pre-0.2.2 device → host subscription. */
    readonly CHAR_TX_ACKED_UUID: "65333333-a115-11e2-9e9a-0800200ca101";
    /**
     * RX Flow. Indicates that the device can no longer safely receive new data;
     * see {@link WebBluetoothTransportOptions.rxFlowCharUUID}.
     */
    readonly CHAR_RX_FLOW_UUID: "65333333-a115-11e2-9e9a-0800200ca103";
}>;
/**
 * Timestamp field descriptors keyed by width.
 * Shimmer3R firmware ≥ v1.0.22 always uses u24.
 */
declare const TIMESTAMP_FIELD: Readonly<{
    readonly u16: {
        readonly name: "TIMESTAMP";
        readonly fmt: "u16";
        readonly endian: "le";
        readonly sizeBytes: 2;
    };
    readonly u24: {
        readonly name: "TIMESTAMP";
        readonly fmt: "u24";
        readonly endian: "le";
        readonly sizeBytes: 3;
    };
}>;
type TimestampFmt = 'u16' | 'u24';
/** GSR signal name constant used in ObjectCluster fields. */
declare const GSR_NAME = "GSR";

/**
 * Bluetooth CRC mode for the Shimmer3 / Shimmer3R LiteProtocol.
 *
 * The firmware can append a CRC to everything it sends, in one of three modes,
 * selected by the host with `SET_CRC_COMMAND` (0x8b). With it on, a host can
 * *prove* a streaming frame is intact rather than inferring it from where the
 * preamble bytes fall, which is what keeps a stream from drifting out of sync
 * after a dropped byte.
 *
 * Three properties of the firmware's implementation shape this module, all read
 * from `log-and-stream-common`:
 *
 *  - **It is device-to-host only.** `checkCrc` is called from the EEPROM brand
 *    record and SD sync and from nowhere else — never on the Bluetooth command
 *    receive path — so a host never appends a CRC to a command, in any mode.
 *    Only inbound framing changes.
 *  - **The algorithm is the dock UART's.** `CRC/shimmer_crc.c:24` calls
 *    `platform_crcData`, which `Platform/platform_api.c:56-61` defines as
 *    `ShimSwCrc_calc` and neither platform overrides, and the dock protocol
 *    calls the same function (`Comms/shimmer_dock_usart.c:676,708`). So this
 *    module reuses {@link shimmerUartCrcCalc} rather than growing a third copy
 *    of a CRC that already exists twice in this SDK. Reimplementing its loop
 *    would be a mistake: the odd-length zero-pad means folding the bytes
 *    naively gives a different answer.
 *  - **One byte is the same CRC truncated.** `calculateCrcAndInsert`
 *    (`CRC/shimmer_crc.c:19-32`) computes over the whole message *including its
 *    header or opcode byte*, appends the low byte, and appends the high byte as
 *    well only in two-byte mode. So one-byte mode is not a weaker algorithm,
 *    just fewer bits of it on the wire.
 *
 * Note the firmware's CRC helper takes a `uint8_t` length, so at most 255 bytes
 * are covered. A worst-case Shimmer3R data packet is well inside that, but it
 * is a real bound rather than an oversight.
 */
/** CRC modes the firmware accepts as `SET_CRC_COMMAND`'s only argument. */
declare const CRC_MODE: Readonly<{
    /**
     * No CRC on anything the device sends.
     *
     * The firmware's default. It sets this at startup
     * (`ShimBt_btCommsProtocolInit`, `Comms/shimmer_bt_uart.c:114`) and again on
     * every disconnect (`ShimBt_handleBtRfCommStateChange`, `:2624`), on both
     * platforms. Every Shimmer3R release does this, and every Shimmer3 release
     * from LogAndStream v0.15.000, so on those releases a CRC never outlives the
     * connection it was set on, and a host that wants one asks again on the next.
     *
     * Two cases can still start a link with a CRC on, and a host cannot tell them
     * from the usual one because the mode cannot be read back:
     *
     *  - **Shimmer3 LogAndStream v0.11.0 and older** (v0.15.000 was the next
     *    release). `SET_CRC_COMMAND` sets `crcChecksum` there, and only `Init()`
     *    clears it (shimmer3-firmware `LogAndStream_v0.11.0`,
     *    `LogAndStream/main.c:581`), so it lasts until the device next boots.
     *  - **A link the firmware never saw drop.** Web Bluetooth's `disconnect()`
     *    keeps the physical link up while anything else on the host is using the
     *    device (the spec's "garbage-collect the connection"), and the next
     *    `connect()` reuses it, so the firmware's disconnect branch never ran. An
     *    injected transport can do the same. `SHIMMER3_BT_COMMUNICATION_PROTOCOL.md`
     *    also leaves open whether the reset happens across a BLE reconnection the
     *    radio module handles without telling the firmware ("Still unverified").
     *
     * This SDK therefore assumes off on connect, because that is the side that
     * fails safe: expecting a trailer that is not there misplaces every frame
     * boundary, while expecting none when there is one costs only a resync.
     *
     * Shimmer3R firmware before LogAndStream v1.00.011 also goes back to off
     * whenever sensing stops, mid-connection and without telling the host. This
     * SDK does not turn a CRC on there: see {@link SHIMMER3R_LINK_CRC_MIN_FIRMWARE}.
     */
    readonly OFF: 0;
    /** Low byte of the CRC-16 appended to everything the device sends. */
    readonly ONE_BYTE: 1;
    /**
     * Both bytes appended, low first.
     *
     * On Shimmer3R LogAndStream v1.00.024 to v1.00.049 this overruns the status
     * push unless its ACK prefix is off: see {@link twoByteCrcOverrunsStatusPush}.
     */
    readonly TWO_BYTE: 2;
}>;
/** A valid `SET_CRC_COMMAND` argument: 0, 1 or 2. */
type CrcMode = (typeof CRC_MODE)[keyof typeof CRC_MODE];
/**
 * True when `mode` is one the firmware understands.
 *
 * Worth checking, because the firmware does not: `SET_CRC_COMMAND` casts
 * `args[0]` straight into its enum (`shimmer_bt_uart.c:933-937`), so a bad
 * value from a host becomes an out-of-range mode on the device with no
 * complaint. Rejecting it here is the only thing standing in the way.
 */
declare function isCrcMode(mode: unknown): mode is CrcMode;
/**
 * How many bytes `mode` adds to the end of every message the device sends.
 * Numerically the mode itself, which is why the firmware writes
 * `packet_length += crcMode`; named so callers read as intent, not arithmetic.
 */
declare function crcTrailerBytes(mode: CrcMode): 0 | 1 | 2;
/**
 * Append `mode`'s CRC to `msg`, returning a new array.
 *
 * A host has no reason to call this — the firmware does not check commands —
 * but a test double pretending to *be* the firmware does, and building its
 * frames with the same function the verifier uses is what stops the two
 * drifting apart.
 *
 * A new array in EVERY mode, off included. Returning `msg` itself when there is
 * nothing to append would make the return value sometimes owned and sometimes
 * aliased, so a caller that retained or wrote through it would mutate its own
 * input in exactly one mode. The copy costs nothing at the sizes this is used
 * at, and callers are test doubles building frames rather than a hot path.
 */
declare function appendCrc(msg: Uint8Array, mode: CrcMode): Uint8Array;
/**
 * Check the CRC on a complete inbound message: `msg` is the payload followed by
 * `mode` trailing bytes.
 *
 * Mirrors the firmware's own `checkCrc` (`CRC/shimmer_crc.c:56-77`), including
 * that one-byte mode compares the low byte only and that `CRC_OFF` is vacuously
 * valid — a caller that has no CRC to check has nothing to reject.
 */
declare function verifyCrc(msg: Uint8Array, mode: CrcMode): boolean;
/**
 * The first Shimmer3R firmware this SDK turns a link CRC on for: LogAndStream
 * v1.00.011.
 *
 * Every release before it, v0.00.002 to v1.00.010 (November and December
 * 2024), turns the CRC off by itself whenever sensing stops, in
 * `S4Sens_stopSensing` (shimmer3r-firmware `S3R_Production/S4_App/s4_sensing.c`,
 * `:354` at v1.00.010). The host is not told. The clear arrived with 43926e49
 * and was removed by c8016de3, and v1.00.011 was the first release without it.
 * Every later release turns the CRC off only at startup and on disconnect.
 *
 * The stop's own ACK still carries the trailer. `BtUart_processCmd` schedules
 * the stop (task bit 12) and then the ACK (bit 6), and the task loop always
 * runs the lowest bit first (`S4_NORM_Task_getCurrent`), so the ACK is built
 * while the CRC is still on (`shimmer_bt_comms.c:2344`). Every reply after it
 * is bare, so a host still expecting the trailer waits for bytes that never
 * come, and the exchange after the stop is lost.
 *
 * A host cannot track the clear instead. `stopSensing` runs for more than the
 * host's own stops: STOP_STREAMING (0x20), STOP_SDBT (0x97) and STOP_LOGGING
 * (0x93), but also the user button and docking, which end SD logging without
 * the host asking. Nothing tells the host that the CRC went with them: a dock
 * pushes a status, but no status carries the CRC mode. Its own stops are no
 * easier, because the stream still in flight and the stop's ACK both carry the
 * CRC, so the moment the device stopped adding it cannot be seen from the host.
 */
declare const SHIMMER3R_LINK_CRC_MIN_FIRMWARE: Readonly<{
    readonly major: 1;
    readonly minor: 0;
    readonly internal: 11;
}>;
/**
 * True unless the firmware turns the link CRC off by itself whenever sensing
 * stops, which Shimmer3R LogAndStream did before
 * {@link SHIMMER3R_LINK_CRC_MIN_FIRMWARE}.
 *
 * The hardware decides which version line the number belongs to, because
 * Shimmer3 and Shimmer3R LogAndStream versions overlap. No Shimmer3 firmware
 * clears the CRC at a stop: every LogAndStream tag from v0.15.000 clears it only
 * at startup and on disconnect, and v0.11.0 and older only at startup.
 *
 * The hardware is taken as the device reports it, and one build reports it
 * wrongly. LogAndStream_Shimmer3R v1.00.008 is a side build for older Consensys,
 * v1.00.007 with `OLD_CONSENSYS_SUPPORT` set, and it reports hardware 3. It does
 * clear the CRC, but it sends exactly what a Shimmer3 on LogAndStream v1.00.008
 * sends, so it passes here. That is deliberate: refusing every Shimmer3 on that
 * release would be wrong far more often.
 *
 * Firmware other than LogAndStream returns true. No Shimmer3R build of anything
 * else is known, so there is no source to judge it by.
 *
 * HARDWARE-VERIFY: derived from the firmware source (the task order and both
 * clear sites at v1.00.010) and a scripted device. No Shimmer3R on v1.00.010 or
 * earlier has been run against this SDK.
 *
 * @param hardwareVersion The DEVICE_VERSION_RESPONSE hardware id: 10 for a
 *   Shimmer3R, 3 for a Shimmer3.
 * @param fw The FW_VERSION_RESPONSE, as `Shimmer3RClient.readFwVersion()`
 *   returns it. `patch` is the firmware's internal version number.
 */
declare function keepsLinkCrcWhenSensingStops(hardwareVersion: number, fw: Readonly<{
    fwId: number;
    major: number;
    minor: number;
    patch: number;
}>): boolean;
/**
 * The Shimmer3R firmware that made room for a 2-byte CRC in its unsolicited
 * status push: LogAndStream v1.00.050.
 *
 * Before it, the firmware builds the push in a six-byte stack buffer,
 * `uint8_t selfcmd[6]` (`ShimBt_instreamStatusRespSend`, log-and-stream-common
 * `Comms/shimmer_bt_uart.c:2262` at f39be8c1f, which v1.00.049 pins). The push
 * is the ACK prefix, 0x8A 0x71, the status bytes and the CRC. From v1.00.024 the
 * status is two bytes (`SHIMMER3R_TWO_BYTE_STATUS_MIN_FIRMWARE`), so a 2-byte
 * CRC makes seven, and `calculateCrcAndInsert` (`:2275`) writes the seventh past
 * the end of the buffer. The sensor hardfaults: DEV-621, "Streaming + SDLogging
 * (Triggered on Undock) with 2 bytes CRC enabled causing hardfaults".
 *
 * v1.00.050 sizes the buffer `3 + STATUS_BYTE_COUNT + CRC_MAX_SUPPORTED_BYTES`
 * (log-and-stream-common merge 4fb8696). It resized no other buffer, and none
 * needed it.
 */
declare const SHIMMER3R_STATUS_PUSH_BUFFER_FIX_FIRMWARE: Readonly<{
    readonly major: 1;
    readonly minor: 0;
    readonly internal: 50;
}>;
/**
 * True when a 2-byte link CRC overruns this firmware's unsolicited status push
 * for as long as the push carries its ACK prefix: Shimmer3R LogAndStream
 * v1.00.024 to v1.00.049. See {@link SHIMMER3R_STATUS_PUSH_BUFFER_FIX_FIRMWARE}
 * for the overrun.
 *
 * The overrun needs all three of the prefix, two status bytes and a 2-byte CRC.
 * Take any one away and the push is six bytes, which fits:
 *
 *  - **A 1-byte CRC.**
 *  - **One status byte.** v1.00.023 and earlier send one, and so does every
 *    Shimmer3 release. The width comes from {@link statusPayloadBytesFor}, so
 *    this boundary and the status framing's cannot drift apart.
 *  - **The prefix off.** It is on by default: `ShimBt_resetBtResponseVars` sets
 *    `useAckPrefixForInstreamResponses = 1` (`Comms/shimmer_bt_uart.c:185` at
 *    f39be8c1f). SET_INSTREAM_RESPONSE_ACK_PREFIX_STATE (0xA3) sets it from its
 *    argument (`:867`), and `Shimmer3RClient.setCrcMode` sends it, with 0,
 *    before a 2-byte CRC wherever this is true.
 *
 * The firmware pushes whenever its state changes for a reason the host did not
 * cause:
 *
 *  - docking and undocking (`log_and_stream_common.c:297,314`);
 *  - sensing starting or stopping because of the user button, a trial-duration
 *    expiry or a low battery (`ShimBt_instreamStatusRespSendIfNotBtCmd`,
 *    `:2242`, called from `TaskList/shimmer_taskList.c:127,131`).
 *
 * The host's own starts and stops do not push. So the overrun waits for an
 * event that can come at any point in a session, mid-stream included, and long
 * after the CRC went on.
 *
 * Any hardware but a Shimmer3R returns false, as does firmware other than
 * LogAndStream.
 *
 * Read off the firmware source at every Shimmer3R tag from v1.00.011 to
 * v1.00.051.
 *
 * @param hardwareVersion The DEVICE_VERSION_RESPONSE hardware id: 10 for a
 *   Shimmer3R, 3 for a Shimmer3.
 * @param fw The FW_VERSION_RESPONSE, as `Shimmer3RClient.readFwVersion()`
 *   returns it. `patch` is the firmware's internal version number.
 */
declare function twoByteCrcOverrunsStatusPush(hardwareVersion: number, fw: Readonly<{
    fwId: number;
    major: number;
    minor: number;
    patch: number;
}>): boolean;

/**
 * Channel format descriptor for a single Shimmer3 / Shimmer3R data channel.
 */
interface ChannelFormat {
    /** Human-readable signal name stored in ObjectCluster fields. */
    name: string;
    /** Encoding format: i16, u16, i24, u24, i12*, u8. */
    fmt: 'i16' | 'u16' | 'i24' | 'u24' | 'i12*' | 'u8';
    /** Byte order for multi-byte values. */
    endian: 'le' | 'be';
    /** Number of bytes this channel occupies in the packet. */
    sizeBytes: number;
}
/**
 * Which hardware family a channel list came from.
 *
 * The channel ID byte is *not* self-describing: the same ID can mean a
 * different signal, and occupy a different number of bytes, on the two
 * generations. See {@link resolveChannelFormat}.
 */
type ShimmerGeneration = 'shimmer3' | 'shimmer3r';
/**
 * Map a DEVICE_VERSION_RESPONSE hardware id onto a generation, or `null` when
 * the id is unknown/absent (the caller then has to pick a default and say so —
 * see `Shimmer3RClient.generation`).
 */
declare function generationFromHardwareVersion(hardwareVersion: number | null | undefined): ShimmerGeneration | null;
/**
 * Mapping from channel ID byte to its format descriptor, for the channels
 * whose name, width and encoding are **identical on Shimmer3 and Shimmer3R**.
 * Channel IDs are reported in the INQUIRY_RSP payload.
 *
 * This is the base layer of a two-layer table. Prefer
 * {@link channelFormatsFor} or {@link resolveChannelFormat}, which apply the
 * per-generation layer on top — a lookup straight into this map silently
 * misses every channel in {@link CHANNEL_FORMAT_OVERRIDES}, including the
 * pressure/temperature pair whose *width* differs between the generations.
 *
 * Two entries are kept generation-independent for API stability even though
 * the firmware names them differently on each platform:
 *
 * - `0x12` → `PPG`. The firmware calls it `INTERNAL_ADC_13` on a Shimmer3 and
 *   `INTERNAL_ADC_1` on a Shimmer3R (`shimmer_sensing.h:107-122`); it is the
 *   internal ADC line the optical front end sits on, and `PPG` is the name
 *   this SDK has always emitted for it. Width and encoding are the same on
 *   both, so nothing decodes wrongly — only the label is platform-neutral.
 * - `0x14`-`0x16` → `HG_ACCEL_*`. The firmware calls these `X/Y/Z_ALT_ACCEL`.
 *   Both generations send them **big-endian**, but in different encodings. This
 *   map keeps the Shimmer3R entry, a 12-bit value left-justified from the
 *   ADXL371's `XDATA_H` (the Java driver's `i12*>`), because that is what it has
 *   always exported. The Shimmer3 layer overrides it with a plain `i16`: there,
 *   these channels are the MPU9x50/ICM-20948's own accelerometer, read from
 *   `ACCEL_XOUT_H` (log-and-stream-common
 *   `docs/SHIMMER3_STREAMING_DATA_FORMAT.md` §5). Until DEV-1338 these entries
 *   said `le`. The `i12*` decoders never read that field, so Shimmer3R values
 *   were right, but a Shimmer3 got the 12-bit decode, which is a sixteenth of
 *   the value.
 */
declare const CHANNEL_FORMATS: Readonly<Record<number, ChannelFormat>>;
/**
 * Per-generation channel table, layered over {@link CHANNEL_FORMATS}.
 *
 * Six kinds of entry live here, and only the first is cosmetic:
 *
 * 1. **The ADC block, `0x0D`-`0x13`.** The IDs are reused with different
 *    meanings on the two platforms — `shimmer_sensing.h:107-122` defines
 *    `EXTERNAL_ADC_7/6/15` and `INTERNAL_ADC_1/12/13/14` under
 *    `#elif defined(SHIMMER3)` and `EXTERNAL_ADC_0/1/2` +
 *    `INTERNAL_ADC_3/0/1/2` under `#if defined(SHIMMER3R)`. All are 2 bytes
 *    little-endian on both, so picking the wrong platform costs a wrong
 *    *label*, not a wrong number.
 * 2. **`0x1A` BMP_TEMPERATURE and `0x1B` BMP_PRESSURE.** These differ in
 *    **width and byte order**, which is what makes the table generation-aware
 *    rather than merely generation-labelled:
 *
 *    - Shimmer3 carries a BMP180/BMP280 read over I²C, MSB first:
 *      2 big-endian bytes of temperature followed by 3 big-endian bytes of
 *      pressure (`LogAndStream_Shimmer3/i2c.c:389-394` emits
 *      `BMP_TEMPERATURE` then `BMP_PRESSURE` and advances `sensing.dataLen`
 *      by `BMPX80_PACKET_SIZE`, which `Shimmer_Driver/BMPX80/bmpX80.h:103-105`
 *      defines as `BMPX80_TEMP_BUFF_SIZE 0x02 + BMPX80_PRESS_BUFF_SIZE 0x03`).
 *    - Shimmer3R carries a BMP390/BMP581 read over SPI, LSB first: 3
 *      little-endian bytes each, **pressure first**
 *      (`LogAndStream_Shimmer3R/Core/Src/spi.c:739-756`, the
 *      `#if defined(SHIMMER3R)` arm, `sensing.dataLen += 3` twice).
 *
 *    So enabling the stock pressure sensor makes a Shimmer3 packet 1 byte and
 *    a Shimmer3R packet 2 bytes longer than a 2-bytes-per-channel assumption
 *    predicts, and every channel after pressure decodes from the wrong offset.
 *    The emission *order* of the pair is also reversed between the two
 *    generations, which is why a host must always take the channel order from
 *    the inquiry response rather than from a fixed list of its own.
 * 3. **`0x0A`-`0x0C` GYRO_X/Y/Z.** Same width, opposite **byte order**: a
 *    Shimmer3's MPU9x50 is read over I²C MSB first and streamed as the
 *    firmware read it, so the Java driver types these `i16r` on `SHIMMER_3`
 *    and `i16` on `SHIMMER_3R`, whose LSM6DSV is read LSB first
 *    (`ShimmerObject.java:3227-3239`, `interpretDataPacketFormat`). The SD-log
 *    decoder has always used `i16r` for the Shimmer3 (`sdlog/channels.ts`).
 *    Until DEV-1288 these were shared little-endian, which decoded every
 *    streamed Shimmer3 gyro sample byte-swapped: -591 read as -19971.
 * 4. **`0x27`/`0x28` STRAIN_HIGH/STRAIN_LOW.** Shimmer3-only: the bridge
 *    amplifier is an expansion board with no Shimmer3R equivalent, so these
 *    are deliberately absent from the `shimmer3r` table and a Shimmer3R
 *    reporting them is reported as an unknown channel rather than guessed at.
 * 5. **`0x14`-`0x16` HG_ACCEL_X/Y/Z, Shimmer3 only.** The shared entry is the
 *    Shimmer3R's 12-bit ADXL371 value. A Shimmer3 sends its 9-axis chip's own
 *    accelerometer there as a plain big-endian `i16`, so this layer overrides
 *    the shared entry (DEV-1338).
 * 6. **`0x38` SOUND_LEVEL, Shimmer3R only** (DEV-1413): the microphone's
 *    A-weighted level over its last 128 ms block, a signed 16-bit
 *    little-endian count of 0.01 dB(A), 0x8000 for no level
 *    (`devices/audio/soundLevel.ts`). A Shimmer3 has no microphone, so, like
 *    the bridge amplifier the other way round, it resolves to nothing there.
 *
 * Names follow the SD-log channel tables in `devices/sdlog/channels.ts` so the
 * streamed and logged copies of the same signal carry the same label. The one
 * exception is the BMP pair: the SD-log decoder names the exact part
 * (`TEMPERATURE_BMP390`, `PRESSURE_BMP581`), inferred from the board identity
 * the header records — the header itself names no part — whereas the inquiry
 * response does not say which sensor is fitted, so the streaming names stay
 * unqualified.
 *
 * The ADC block's Shimmer3R names are the firmware's logical indices
 * (`EXTERNAL_ADC_0`…), which is what `devices/sdlog/channels.ts` already uses.
 * The Java driver instead names the same channels after the STM32 ADC lines
 * they sit on — `ExtAdc9`/`ExtAdc11`/`ExtAdc12`, `IntAdc17`/`IntAdc10`/
 * `IntAdc16` (`Configuration.java:594-601`, a second block of constants for the
 * same ID values) — so a Shimmer3R CSV from the Java tools labels these columns
 * differently. Same channel, same bytes, different vocabulary.
 *
 * HARDWARE-VERIFY: every width and byte order here is read out of the firmware
 * sources cited above and pinned by unit tests, but no packet from a real sensor
 * with pressure/temperature enabled has been decoded yet, on either generation.
 * The endianness in particular is inferred from the sensors' register order
 * (BMP180/BMP280 burst MSB first over I²C; BMP390/BMP581 LSB first over SPI)
 * and agrees with the Java driver's `u16r`/`u24r` vs `u24` type strings.
 */
declare const CHANNEL_FORMAT_OVERRIDES: Readonly<Record<ShimmerGeneration, Readonly<Record<number, ChannelFormat>>>>;
/**
 * The mag channels as an **old-IMU Shimmer3** sends them: big-endian.
 *
 * Shimmer3 boards before the "new IMU" revisions carry an LSM303DLHC, whose
 * magnetometer registers run high byte first; the Java driver types `0x07`-`0x09`
 * `i16r` when `isSupportedNewImuSensors()` is false and `i16` otherwise
 * (`ShimmerObject.java:3156-3200`). Which boards are new-IMU is decided by
 * the daughter-card id — see `sdlog/header.ts` `isNewImuSensors`, the same
 * rule the SD-log decoder applies.
 *
 * This is not in {@link CHANNEL_FORMAT_OVERRIDES} because the generation does
 * not decide it: two Shimmer3s can disagree. A caller that knows the board is
 * old-IMU layers it on top of `channelFormatsFor('shimmer3')`; a caller that does
 * not know keeps the little-endian default, which is right for every board
 * made since the new IMU. (The SD-log decoder also reorders old-IMU mag to
 * X, Z, Y; streaming needs no reorder, because each channel carries its own id
 * and the inquiry lists them in the order they are sent.)
 *
 * Run on the bench (21 Oct 2026, `Shimmer3Client`, LogAndStream v1.01.007,
 * RN42 v4.77): a Shimmer3 whose id page is blank, so old-IMU by the rule above,
 * streamed mag at 256 Hz that read |B| ~1490 counts with a per-axis SD of
 * 3-11 big-endian, and SD 600-2700 (noise) little-endian. The new-IMU
 * revision thresholds themselves are still unverified; see `isNewImuSensors`.
 */
declare const SHIMMER3_OLD_IMU_MAG_FORMATS: Readonly<Record<number, ChannelFormat>>;
/**
 * The complete channel table for one hardware generation: every entry of
 * {@link CHANNEL_FORMATS} with {@link CHANNEL_FORMAT_OVERRIDES} applied on top.
 *
 * Frozen and pre-built, so this is a lookup rather than a merge per call.
 */
declare function channelFormatsFor(generation: ShimmerGeneration): Readonly<Record<number, ChannelFormat>>;
/**
 * Resolve one channel ID for one generation, or `undefined` when this SDK has
 * no description for it.
 *
 * `undefined` is the honest answer and callers must treat it as one: a channel
 * whose width is unknown makes the offset of every channel *after* it in the
 * packet unknown too, because the packet carries no per-channel length. Never
 * substitute a guessed width silently — see how
 * `Shimmer3RClient._buildSchemaFromChannels` and `buildShimmer3Schema` flag it.
 */
declare function resolveChannelFormat(id: number, generation: ShimmerGeneration): ChannelFormat | undefined;
/**
 * True when this channel ID is described differently on the two generations, by
 * label, by layout, or by existing on only one of them.
 *
 * This is the broad question, and a true answer is **not** on its own a reason
 * to distrust a frame: across most of the ADC block the difference is the
 * channel's *name* only. Use {@link channelLayoutDiffersByGeneration} for the
 * narrower question of whether the bytes would actually be misread.
 */
declare function isGenerationSensitiveChannel(id: number): boolean;
/**
 * True when assuming the wrong generation for this channel ID would **misread**
 * the bytes rather than merely mislabel them: the width, the byte order, or
 * whether the channel exists at all differs between the two generations.
 *
 * This is the predicate that gates `StreamSchema.trusted`, and it is
 * deliberately narrower than {@link isGenerationSensitiveChannel}:
 *
 * - `0x1A`/`0x1B` qualify — 2 big-endian bytes then 3 on a Shimmer3 versus 3
 *   little-endian bytes each on a Shimmer3R, emitted in the opposite order.
 * - The gyro `0x0A`-`0x0C` qualify — big-endian on a Shimmer3, little-endian on
 *   a Shimmer3R.
 * - The alt accel `0x14`-`0x16` qualify — a big-endian `i16` on a Shimmer3, a
 *   left-justified 12-bit value on a Shimmer3R.
 * - The Shimmer3-only `0x27`/`0x28` qualify, because they resolve to nothing at
 *   all on a Shimmer3R, so assuming the wrong way either invents a width or
 *   loses one.
 * - The ADC block `0x0D`-`0x13` does **not** qualify: `u16`, little-endian, 2
 *   bytes on both generations, so guessing wrong costs a column heading rather
 *   than a number.
 *
 * Compares the *resolved* formats, not the override layers, so a channel that
 * one generation overrides back to the same layout as the shared
 * {@link CHANNEL_FORMATS} entry is correctly reported as layout-identical.
 */
declare function channelLayoutDiffersByGeneration(id: number): boolean;
/**
 * The width assumed for a channel ID this SDK cannot describe.
 *
 * Two bytes is the commonest width by far, so it is the least-bad guess and it
 * keeps a packet with one unfamiliar channel decodable instead of undecodable.
 * It is only ever a guess, though: when a schema uses it, the schema is marked
 * untrustworthy (`StreamSchema.trusted === false`, the offending IDs listed in
 * `unknownChannelIds`) and every field from the guess onwards is marked
 * `offsetTrusted: false`. A host seeing that should treat those fields as
 * unusable and update the SDK, not publish the numbers.
 */
declare const UNKNOWN_CHANNEL_ASSUMED_BYTES = 2;

/**
 * ADS1292R (EXG) register-bank codec — decode a 10-byte per-chip register
 * bank into structured, human-readable settings and encode it back, enforcing
 * the hardware "must-be" bits.
 *
 * Pure port of the Java oracle:
 *   - decode           : ShimmerObject.exgBytesGetConfigFrom
 *                        (ShimmerObject.java:6894-6940)
 *   - field bit-layout : ExGConfigBytesDetails.mMapOfExGSettingsChip1
 *                        (ExGConfigBytesDetails.java:369-451) — every field's
 *                        byteIndex / bitShift / mask
 *   - encode           : ExGConfigBytesDetails.generateExgByteArray
 *                        (ExGConfigBytesDetails.java:487-502)
 *   - must-be bits     : ExGConfigBytesDetails.setExgByteArrayConstants
 *                        (ExGConfigBytesDetails.java:507-525)
 *   - option labels    : SensorEXG.java:116-149 (GUI value lists) and the
 *                        EXG_SETTING_OPTIONS enums (ExGConfigBytesDetails.java:116-360)
 *   - gain value map   : SensorEXG.convertEXGGainSettingToValue
 *                        (SensorEXG.java:2637)
 *
 * Resolution (16- vs 24-bit) is NOT a register field — it lives in the sensor
 * bitmap. See {@link exgResolutionFromSensors} in ./presets.ts
 * (ShimmerObject.checkExgResolutionFromEnabledSensorsVar, :7255-7279).
 */
/** Number of register bytes in one ADS1292R chip bank (InfoMem EXG_BANK_LENGTH). */
declare const EXG_BANK_LENGTH = 10;
/** REG1 conversion mode (ExGConfigBytesDetails.java:119-120). */
declare const CONVERSION_MODE_LABELS: readonly ["Continuous Conversion Mode", "Single-shot mode"];
/** REG1 data rate 0-6 (SensorEXG.java:148 ListOfExGRate). */
declare const DATA_RATE_LABELS: readonly ["125 Hz", "250 Hz", "500 Hz", "1 kHz", "2 kHz", "4 kHz", "8 kHz"];
/** REG2 voltage reference (ExGConfigBytesDetails.java:142-143). */
declare const VOLTAGE_REFERENCE_LABELS: readonly ["2.42 V", "4.033 V"];
/** REG2 test-signal frequency (ExGConfigBytesDetails.java:154-155). */
declare const TEST_SIGNAL_FREQUENCY_LABELS: readonly ["DC", "1 kHz Square Wave"];
/** REG3 lead-off comparator threshold 0-7 (SensorEXG.java:136). */
declare const COMPARATOR_THRESHOLD_LABELS: readonly ["Pos:95%-Neg:5%", "Pos:92.5%-Neg:7.5%", "Pos:90%-Neg:10%", "Pos:87.5%-Neg:12.5%", "Pos:85%-Neg:15%", "Pos:80%-Neg:20%", "Pos:75%-Neg:25%", "Pos:70%-Neg:30%"];
/** REG3 lead-off current 0-3 (SensorEXG.java:134). */
declare const LEAD_OFF_CURRENT_LABELS: readonly ["6 nA", "22 nA", "6 uA", "22 uA"];
/** REG3 lead-off frequency (ExGConfigBytesDetails.java:177-178). */
declare const LEAD_OFF_FREQUENCY_LABELS: readonly ["DC lead-off detect", "AC lead-off detect (fs / 4)"];
/** REG4/REG5 PGA gain setting 0-6 → GUI label (SensorEXG.java:116 ListOfExGGain). */
declare const GAIN_LABELS: readonly ["6", "1", "2", "3", "4", "8", "12"];
/** REG4/REG5 PGA gain setting 0-6 → numeric gain (SensorEXG.convertEXGGainSettingToValue, :2637). */
declare const GAIN_VALUES: readonly [6, 1, 2, 3, 4, 8, 12];
/** REG4/REG5 channel power-down (ExGConfigBytesDetails.java:184-185). */
declare const POWER_DOWN_LABELS: readonly ["Normal operation", "Power-down"];
/** REG4/REG5 input selection 0-9 (ExGConfigBytesDetails.java:196-234). */
declare const INPUT_SELECTION_LABELS: readonly ["Normal electrode input", "Input shorted", "RLD_MEASURE", "Supply measurement", "Temperature sensor", "Test signal", "RLD_DRP (positive side connected to RLDIN)", "RLD_DRM (negative side connected to RLDIN)", "RLD_DRPM (both connected to RLDIN)", "Route IN3P/IN3N to channel 1 inputs"];
/** REG6 PGA chop frequency (ExGConfigBytesDetails.java:240-242; value 1 is reserved). */
declare const CHOP_FREQUENCY_LABELS: readonly ["fMOD / 16", "reserved", "fMOD / 2", "fMOD / 4"];
/** REG9 respiration phase at 32 kHz, 0-15 (SensorEXG.java:143). */
declare const RESPIRATION_PHASE_32KHZ_LABELS: readonly ["0°", "11.25°", "22.5°", "33.75°", "45°", "56.25°", "67.5°", "78.75°", "90°", "101.25°", "112.5°", "123.75°", "135°", "146.25°", "157.5°", "168.75°"];
/** REG9 respiration phase at 64 kHz, 0-7 (SensorEXG.java:145). */
declare const RESPIRATION_PHASE_64KHZ_LABELS: readonly ["0°", "22.5°", "45°", "67.5°", "90°", "112.5°", "135°", "157.5°"];
/** REG10 respiration control frequency (SensorEXG.java:140). */
declare const RESPIRATION_FREQUENCY_LABELS: readonly ["32 kHz", "64 kHz"];
/** REG10 RLD reference signal (ExGConfigBytesDetails.java:357-358). */
declare const RLD_REFERENCE_SIGNAL_LABELS: readonly ["Fed externally", "(AVDD - AVSS) / 2"];
/** REG9 respiration control clock (ExGConfigBytesDetails.java:342-343). */
declare const RESPIRATION_CONTROL_LABELS: readonly ["Internal clock", "External Clock"];
/**
 * Lead-off detection mode (the "Lead-Off Detection" GUI knob). The GUI exposes
 * only Off / DC Current (SensorEXG.ListOfExGLeadOffDetection, SensorEXG.java:132);
 * the setter also supports an AC-current mode (value 2) which the GUI does not
 * offer (see the knob helpers in ./knobs.ts).
 */
declare const LEAD_OFF_DETECTION_LABELS: readonly ["Off", "DC Current"];
/**
 * Reference-electrode options as `{ value, label }`, verbatim from the Java
 * "All" list ListOfExGReferenceElectrodeAll / …ConfigValuesAll
 * (SensorEXG.java:123-124): Fixed Potential (0), Inverse of Ch1 (3), Inverse
 * Wilson CT (13), 3-Ch Single-ended (7). The value is the REG6 low-nibble RLD
 * input-routing code, NOT an index — see setEXGReferenceElectrode
 * (SensorEXG.java:2483-2489). The 3-Ch single-ended entry is kept for data
 * fidelity but EX4 builds no special UI for it (docs/handoff/13 EX4 descope).
 */
declare const REFERENCE_ELECTRODE_OPTIONS: ReadonlyArray<{
    value: number;
    label: string;
}>;
/** Every ADS1292R register field, keyed by a stable name. */
declare const FIELDS: {
    readonly conversionMode: {
        readonly byteIndex: 0;
        readonly bitShift: 7;
        readonly mask: 1;
    };
    readonly dataRate: {
        readonly byteIndex: 0;
        readonly bitShift: 0;
        readonly mask: 7;
    };
    readonly leadOffComparators: {
        readonly byteIndex: 1;
        readonly bitShift: 6;
        readonly mask: 1;
    };
    readonly referenceBuffer: {
        readonly byteIndex: 1;
        readonly bitShift: 5;
        readonly mask: 1;
    };
    readonly voltageReference: {
        readonly byteIndex: 1;
        readonly bitShift: 4;
        readonly mask: 1;
    };
    readonly oscillatorClockConnection: {
        readonly byteIndex: 1;
        readonly bitShift: 3;
        readonly mask: 1;
    };
    readonly testSignalSelection: {
        readonly byteIndex: 1;
        readonly bitShift: 1;
        readonly mask: 1;
    };
    readonly testSignalFrequency: {
        readonly byteIndex: 1;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly comparatorThreshold: {
        readonly byteIndex: 2;
        readonly bitShift: 5;
        readonly mask: 7;
    };
    readonly leadOffCurrent: {
        readonly byteIndex: 2;
        readonly bitShift: 2;
        readonly mask: 3;
    };
    readonly leadOffFrequency: {
        readonly byteIndex: 2;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly ch1PowerDown: {
        readonly byteIndex: 3;
        readonly bitShift: 7;
        readonly mask: 1;
    };
    readonly ch1Gain: {
        readonly byteIndex: 3;
        readonly bitShift: 4;
        readonly mask: 7;
    };
    readonly ch1InputSelection: {
        readonly byteIndex: 3;
        readonly bitShift: 0;
        readonly mask: 15;
    };
    readonly ch2PowerDown: {
        readonly byteIndex: 4;
        readonly bitShift: 7;
        readonly mask: 1;
    };
    readonly ch2Gain: {
        readonly byteIndex: 4;
        readonly bitShift: 4;
        readonly mask: 7;
    };
    readonly ch2InputSelection: {
        readonly byteIndex: 4;
        readonly bitShift: 0;
        readonly mask: 15;
    };
    readonly chopFrequency: {
        readonly byteIndex: 5;
        readonly bitShift: 6;
        readonly mask: 3;
    };
    readonly rldBufferPower: {
        readonly byteIndex: 5;
        readonly bitShift: 5;
        readonly mask: 1;
    };
    readonly rldLeadOffSenseFunction: {
        readonly byteIndex: 5;
        readonly bitShift: 4;
        readonly mask: 1;
    };
    readonly ch2RldNegInputs: {
        readonly byteIndex: 5;
        readonly bitShift: 3;
        readonly mask: 1;
    };
    readonly ch2RldPosInputs: {
        readonly byteIndex: 5;
        readonly bitShift: 2;
        readonly mask: 1;
    };
    readonly ch1RldNegInputs: {
        readonly byteIndex: 5;
        readonly bitShift: 1;
        readonly mask: 1;
    };
    readonly ch1RldPosInputs: {
        readonly byteIndex: 5;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly ch2FlipCurrent: {
        readonly byteIndex: 6;
        readonly bitShift: 5;
        readonly mask: 1;
    };
    readonly ch1FlipCurrent: {
        readonly byteIndex: 6;
        readonly bitShift: 4;
        readonly mask: 1;
    };
    readonly ch2LeadOffDetectNegInputs: {
        readonly byteIndex: 6;
        readonly bitShift: 3;
        readonly mask: 1;
    };
    readonly ch2LeadOffDetectPosInputs: {
        readonly byteIndex: 6;
        readonly bitShift: 2;
        readonly mask: 1;
    };
    readonly ch1LeadOffDetectNegInputs: {
        readonly byteIndex: 6;
        readonly bitShift: 1;
        readonly mask: 1;
    };
    readonly ch1LeadOffDetectPosInputs: {
        readonly byteIndex: 6;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly clockDividerSelection: {
        readonly byteIndex: 7;
        readonly bitShift: 6;
        readonly mask: 1;
    };
    readonly rldLeadOffStatus: {
        readonly byteIndex: 7;
        readonly bitShift: 4;
        readonly mask: 1;
    };
    readonly ch2NegElectrodeStatus: {
        readonly byteIndex: 7;
        readonly bitShift: 3;
        readonly mask: 1;
    };
    readonly ch2PosElectrodeStatus: {
        readonly byteIndex: 7;
        readonly bitShift: 2;
        readonly mask: 1;
    };
    readonly ch1NegElectrodeStatus: {
        readonly byteIndex: 7;
        readonly bitShift: 1;
        readonly mask: 1;
    };
    readonly ch1PosElectrodeStatus: {
        readonly byteIndex: 7;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly respirationDemodCircuitry: {
        readonly byteIndex: 8;
        readonly bitShift: 7;
        readonly mask: 1;
    };
    readonly respirationModCircuitry: {
        readonly byteIndex: 8;
        readonly bitShift: 6;
        readonly mask: 1;
    };
    readonly respirationPhase: {
        readonly byteIndex: 8;
        readonly bitShift: 2;
        readonly mask: 15;
    };
    readonly respirationControl: {
        readonly byteIndex: 8;
        readonly bitShift: 0;
        readonly mask: 1;
    };
    readonly respirationCalibration: {
        readonly byteIndex: 9;
        readonly bitShift: 7;
        readonly mask: 1;
    };
    readonly respirationControlFrequency: {
        readonly byteIndex: 9;
        readonly bitShift: 2;
        readonly mask: 1;
    };
    readonly rldReferenceSignal: {
        readonly byteIndex: 9;
        readonly bitShift: 1;
        readonly mask: 1;
    };
};
type FieldName = keyof typeof FIELDS;
/**
 * The stable name of a single ADS1292R register field (the keys of the internal
 * bit-layout table). Exported so the per-knob edit layer (./knobs.ts) can
 * address individual fields by name and reuse this module's bit-layout as the
 * single source of truth, rather than duplicating byteIndex/shift/mask.
 */
type ExgFieldName = FieldName;
/**
 * Read one register field's raw config value out of a 10-byte bank. Companion
 * to {@link setExgFieldPreserving}; both consult the internal bit-layout table.
 */
declare function readExgField(bank: Uint8Array, name: ExgFieldName): number;
/**
 * Write one register field's value into a 10-byte bank IN PLACE, clearing that
 * field's bits first so every OTHER bit in the byte is preserved (unlike the
 * encode-time {@link writeField}, which assumes a freshly zeroed bank and only
 * ORs bits in). This is the primitive the per-knob edit layer builds on: it lets
 * a single knob change exactly its field and leave the rest of the populated
 * bank untouched. Does NOT re-apply the must-be bits — callers do that once
 * after all field writes (see ./knobs.ts).
 */
declare function setExgFieldPreserving(bank: Uint8Array, name: ExgFieldName, value: number): void;
/** A decoded register field: raw config value plus a human-readable label. */
interface ExgFieldValue {
    /** Raw config value as read from the register bits. */
    value: number;
    /** Human-readable label from the Java GUI value lists. */
    label: string;
}
/** A decoded PGA-gain field with its numeric gain value. */
interface ExgGainValue extends ExgFieldValue {
    /** Numeric PGA gain (6,1,2,3,4,8,12) — SensorEXG.convertEXGGainSettingToValue. */
    gain: number;
}
/** Per-channel (CH1/CH2) settings from REG4/REG5. */
interface ExgChannelSettings {
    powerDown: ExgFieldValue;
    gain: ExgGainValue;
    inputSelection: ExgFieldValue;
}
/** Lead-off detection settings (REG2 comparator enable + REG3 + REG7 per-lead). */
interface ExgLeadOffSettings {
    /** True when the lead-off comparators are powered on (REG2 bit6). */
    detectionEnabled: boolean;
    comparators: ExgFieldValue;
    current: ExgFieldValue;
    comparatorThreshold: ExgFieldValue;
    frequency: ExgFieldValue;
    ch1: {
        posInput: ExgFieldValue;
        negInput: ExgFieldValue;
        flipCurrent: ExgFieldValue;
    };
    ch2: {
        posInput: ExgFieldValue;
        negInput: ExgFieldValue;
        flipCurrent: ExgFieldValue;
    };
}
/** Respiration circuitry settings (REG9/REG10 — only meaningful on chip 2). */
interface ExgRespirationSettings {
    /** True when both the modulation and demodulation circuits are on. */
    enabled: boolean;
    demod: ExgFieldValue;
    mod: ExgFieldValue;
    phase: ExgFieldValue;
    control: ExgFieldValue;
    calibration: ExgFieldValue;
    frequency: ExgFieldValue;
}
/** Right-leg-drive (RLD) routing (REG6 + REG10 reference). */
interface ExgRldSettings {
    bufferPower: ExgFieldValue;
    leadOffSenseFunction: ExgFieldValue;
    chopFrequency: ExgFieldValue;
    referenceSignal: ExgFieldValue;
    ch1: {
        posInput: ExgFieldValue;
        negInput: ExgFieldValue;
    };
    ch2: {
        posInput: ExgFieldValue;
        negInput: ExgFieldValue;
    };
}
/** Test-signal settings (REG2). */
interface ExgTestSignalSettings {
    enabled: ExgFieldValue;
    frequency: ExgFieldValue;
}
/** Read-only lead-off status bits (REG8). */
interface ExgStatusBits {
    clockDivider: ExgFieldValue;
    rldLeadOff: ExgFieldValue;
    ch1PosElectrode: ExgFieldValue;
    ch1NegElectrode: ExgFieldValue;
    ch2PosElectrode: ExgFieldValue;
    ch2NegElectrode: ExgFieldValue;
}
/** Fully decoded ADS1292R register bank for one chip. */
interface DecodedExgRegisters {
    conversionMode: ExgFieldValue;
    dataRate: ExgFieldValue;
    referenceBuffer: ExgFieldValue;
    voltageReference: ExgFieldValue;
    oscillatorClockConnection: ExgFieldValue;
    testSignal: ExgTestSignalSettings;
    /** CH1 settings (REG4). */
    ch1: ExgChannelSettings;
    /** CH2 settings (REG5). */
    ch2: ExgChannelSettings;
    /** Reference-electrode selection (byte5 & 0x0F, ShimmerObject.java:6912). */
    referenceElectrode: ExgFieldValue;
    leadOff: ExgLeadOffSettings;
    rld: ExgRldSettings;
    respiration: ExgRespirationSettings;
    /** Read-only status bits (REG8) — cleared on write by the must-be constants. */
    status: ExgStatusBits;
    /** The 10 raw register bytes this was decoded from. */
    raw: number[];
}
/**
 * Decode a single 10-byte ADS1292R register bank into structured settings.
 * Mirrors ShimmerObject.exgBytesGetConfigFrom (ShimmerObject.java:6894-6940)
 * combined with ExGConfigBytesDetails.updateFromRegisterArray (:528-539).
 *
 * @throws RangeError when the bank is not exactly 10 bytes.
 */
declare function decodeExgRegisters(bank: Uint8Array): DecodedExgRegisters;
/**
 * Force the ADS1292R "must-be" bits listed in the datasheet, exactly as
 * ExGConfigBytesDetails.setExgByteArrayConstants (ExGConfigBytesDetails.java:507-525).
 * Mutates and returns the array.
 */
declare function applyExgMustBeBits(bank: Uint8Array): Uint8Array;
/**
 * Encode structured settings back into a 10-byte register bank, applying the
 * mandatory must-be bits. Inverse of {@link decodeExgRegisters}; mirrors
 * ExGConfigBytesDetails.generateExgByteArray (ExGConfigBytesDetails.java:487-502).
 *
 * A round-trip `encodeExgRegisters(decodeExgRegisters(bank))` reproduces
 * `bank` for any bank already satisfying the must-be bits (all Java presets do).
 */
declare function encodeExgRegisters(settings: DecodedExgRegisters): Uint8Array;

/**
 * ADS1292R (EXG) per-knob EDITING — change a single named setting on a pair of
 * register banks, enforcing the hardware "must-be" bits and preserving every
 * other bit, with typed validation and the desktop's respiration coupling rules.
 *
 * Where EX2's `apply.ts` writes a WHOLE preset, this module (EX4) is the
 * per-knob layer the docked config editor stages individual edits through. It is
 * pure and transport-free.
 *
 * Java oracle:
 *   - knob set + GUI labels : SensorEXG.GuiLabelConfig (SensorEXG.java:157-168),
 *     value lists SensorEXG.java:116-149.
 *   - which chip(s) each knob writes: the SensorEXG setters behind
 *     setConfigValueUsingConfigLabel (SensorEXG.java:2948-2998):
 *       · Gain  — setExGGainSetting(chipID, channel, v) per chip+channel
 *                 (SensorEXG.java:2314-2331); the GUI's single "Gain" knob sets
 *                 all four via setExGGainSetting(v) (:2333-2338).
 *       · Rate  — setEXGRateSetting(v) writes REG1 on BOTH chips (:2468-2471).
 *       · Reference electrode — setEXGReferenceElectrode(v) writes the four REG6
 *                 RLD-input bits on CHIP1 only (:2483-2489).
 *       · Lead-off detection — setEXGLeadOffCurrentMode(mode) flips comparators /
 *                 RLD sense / per-lead detect bits across BOTH chips
 *                 (:2495-2575); Off=0 / DC=1 ported (AC=2 descoped, GUI omits it).
 *       · Lead-off current — setEXGLeadOffDetectionCurrent(v) REG3 both chips
 *                 (:2600-2604).
 *       · Lead-off comparator threshold — setEXGLeadOffComparatorTreshold(v) REG3
 *                 both chips (:2610-2614).
 *       · Respiration freq — setEXG2RespirationDetectFreq(v) CHIP2 only, and
 *                 FORCES the phase to the frequency's canonical default
 *                 (:2618-2628, see the freq-flip note below).
 *       · Respiration phase — setEXG2RespirationDetectPhase(v) CHIP2 only
 *                 (:2634-2635).
 *   - phase-by-frequency lists : ListOfExGRespirationDetectPhase32khz (16 steps,
 *     values 0-15) / …64khz (8 steps, values 0-7), SensorEXG.java:143-146.
 *   - freq-flip behaviour : setEXG2RespirationDetectFreq re-validates the phase
 *     against the new list (checkWhichExgRespPhaseValuesToUse, :2883-2907,
 *     resets to configvalues[0] if the current phase is now illegal) and THEN
 *     sets a canonical phase: 112.5° (reg value 10) at 32 kHz, 157.5° (reg value
 *     7) at 64 kHz (:2622-2627). We port that net effect: flipping the frequency
 *     auto-remaps the phase to that frequency's default.
 *   - respiration-locked-unless-enabled : the desktop only opens the freq/phase
 *     popups when the respiration sensor is enabled (PanelAdvancedExG.java:340,
 *     357-361, 416-420). We reject freq/phase/control edits when chip-2
 *     respiration (demod+mod) is off — see the contract note on the knob table.
 */
/** The two per-chip register banks the editor stages edits against. */
interface ExgBanks {
    /** EXG1 (chip-1) register bank — 10 bytes. */
    exg1: Uint8Array;
    /** EXG2 (chip-2) register bank — 10 bytes. */
    exg2: Uint8Array;
}
/** A selectable value for a knob: raw register/config value + human label. */
interface ExgKnobOption {
    value: number;
    label: string;
}
/**
 * Every editable EXG knob, keyed by a stable name. Chip addressing is explicit
 * in the name where it matters: the four gain knobs name their chip AND channel
 * ('exg1Ch1Gain' = chip-1 CH1), and the respiration knobs are chip-2 only.
 */
type ExgKnobField = 'exg1Ch1Gain' | 'exg1Ch2Gain' | 'exg2Ch1Gain' | 'exg2Ch2Gain' | 'dataRate' | 'referenceElectrode' | 'leadOffDetection' | 'leadOffCurrent' | 'leadOffComparatorThreshold' | 'respirationEnable' | 'respirationFrequency' | 'respirationPhase';
/** A single staged knob edit: which field, and the raw value to set. */
interface ExgKnobEdit {
    field: ExgKnobField;
    value: number;
}
/** Base class for all knob-edit errors (so callers can `instanceof` one type). */
declare class ExgKnobError extends Error {
}
/** Thrown when a knob field name is not recognised. */
declare class UnknownExgKnobError extends ExgKnobError {
    readonly field: string;
    constructor(field: string);
}
/** Thrown when a value is not one of the knob's legal options. */
declare class ExgKnobValueError extends ExgKnobError {
    readonly field: ExgKnobField;
    readonly value: number;
    readonly allowed: readonly number[];
    constructor(field: ExgKnobField, value: number, allowed: readonly number[]);
}
/**
 * Thrown when a respiration-only knob (frequency / phase) is edited while
 * chip-2 respiration is disabled (the desktop locks these — see the module
 * header). Enable respiration first (the `respirationEnable` knob, or the EX2
 * Respiration preset).
 */
declare class ExgRespirationLockedError extends ExgKnobError {
    readonly field: ExgKnobField;
    constructor(field: ExgKnobField);
}
/** Per-channel PGA gain options (label = GUI gain, value = REG4/5 setting 0-6). */
declare const GAIN_OPTIONS: readonly ExgKnobOption[];
/** REG1 data-rate options (values 0-6). */
declare const DATA_RATE_OPTIONS: readonly ExgKnobOption[];
/** REG3 lead-off current options (values 0-3). */
declare const LEAD_OFF_CURRENT_OPTIONS: readonly ExgKnobOption[];
/** REG3 lead-off comparator-threshold options (values 0-7). */
declare const LEAD_OFF_COMPARATOR_OPTIONS: readonly ExgKnobOption[];
/** Lead-off detection mode options — Off (0) / DC Current (1). */
declare const LEAD_OFF_DETECTION_OPTIONS: readonly ExgKnobOption[];
/** Respiration detection-frequency options — 32 kHz (0) / 64 kHz (1). */
declare const RESPIRATION_FREQUENCY_OPTIONS: readonly ExgKnobOption[];
/**
 * Legal respiration-phase options for a given detection frequency. At 32 kHz
 * (freq value 0) there are 16 phase steps (values 0-15); at 64 kHz (value 1)
 * there are 8 (values 0-7). Verbatim from SensorEXG.java:143-146.
 */
declare function respirationPhaseOptions(freq: number): ExgKnobOption[];
interface KnobSpec {
    /** Desktop GUI label (SensorEXG.GuiLabelConfig). */
    label: string;
    /** Which banks this knob writes (for must-be re-application + docs). */
    banks: ReadonlyArray<'exg1' | 'exg2'>;
    /** Fixed option list, or undefined when it depends on the banks (phase). */
    options?: readonly ExgKnobOption[];
    /** Resolve the option list from the current banks (respiration phase). */
    dynamicOptions?: (banks: ExgBanks) => ExgKnobOption[];
    /** True when the edit is rejected unless chip-2 respiration is enabled. */
    requiresRespiration: boolean;
    /** Apply the (already-validated) value to a mutable clone of the banks. */
    apply: (banks: ExgBanks, value: number) => void;
}
/** The complete editable-knob registry. */
declare const EXG_KNOBS: Readonly<Record<ExgKnobField, KnobSpec>>;
/**
 * The current legal option list for a knob, given the banks (needed for the
 * respiration phase list, which follows the current detection frequency).
 *
 * @throws UnknownExgKnobError for an unrecognised field.
 */
declare function exgKnobOptions(field: ExgKnobField, banks: ExgBanks): ExgKnobOption[];
/** True when chip-2 respiration (both demod + mod circuits) is enabled. */
declare function isExgRespirationEnabled(banks: ExgBanks): boolean;
/**
 * Set ONE knob to `value`, returning NEW banks with the field changed, the
 * must-be bits re-enforced, and every other bit preserved. Pure — the inputs
 * are not mutated.
 *
 * Respiration contract: `respirationFrequency` and `respirationPhase` are
 * REJECTED (throw {@link ExgRespirationLockedError}) unless chip-2 respiration
 * is enabled — matching the desktop, which greys these knobs out until the
 * respiration sensor is on (PanelAdvancedExG.java:340,357-361,416-420). The
 * app disables the corresponding controls, so this throw is a backstop rather
 * than a normal path. `respirationEnable` is the toggle itself and is never
 * gated.
 *
 * Phase/frequency coupling: setting `respirationFrequency` also auto-remaps the
 * phase to that frequency's canonical default (112.5° at 32 kHz, 157.5° at
 * 64 kHz), so the stored phase is never left illegal for the new frequency
 * (matches SensorEXG.setEXG2RespirationDetectFreq). Setting `respirationPhase`
 * directly to a value that is illegal for the CURRENT frequency throws
 * {@link ExgKnobValueError}.
 *
 * @throws RangeError when a bank is not 10 bytes.
 * @throws UnknownExgKnobError for an unrecognised field.
 * @throws ExgKnobValueError when the value is not a legal option.
 * @throws ExgRespirationLockedError for a locked respiration edit.
 */
declare function updateExgSetting(banks: ExgBanks, field: ExgKnobField, value: number): ExgBanks;
/**
 * Apply a batch of knob edits in order, threading each edit's result into the
 * next. Later edits win over earlier ones, and each edit sees the banks as left
 * by the previous (so e.g. a `respirationEnable: 1` edit can precede — and
 * unlock — a `respirationPhase` edit in the same batch). Pure.
 *
 * @throws the same typed errors as {@link updateExgSetting}, on the first
 * offending edit.
 */
declare function applyExgKnobEdits(banks: ExgBanks, edits: readonly ExgKnobEdit[]): ExgBanks;
/**
 * Read the current value of every knob out of a pair of banks — the inverse of
 * a full set. Handy for seeding an editor from the device's current config and
 * for round-trip tests. The respiration-enable and lead-off-detection knobs are
 * derived (they are macros over several bits), everything else reads its field.
 */
declare function readExgKnobs(banks: ExgBanks): Record<ExgKnobField, number>;

/**
 * ADS1292R (EXG) preset detection and resolution derivation.
 *
 * Pure port of the Java oracle:
 *   - preset register arrays : what the driver writes when an ExG sensor is
 *     enabled on a Shimmer3 or Shimmer3R — ShimmerObject's own preset setters
 *     (setDefaultECGConfiguration and the rest), NOT the commented-out byte
 *     arrays above SensorEXG's setters. See {@link EXG_PRESET_ARRAYS}.
 *   - preset detection       : SensorEXG.isEXGUsingDefault*
 *     (SensorEXG.java:2680-2763), invoked in the order
 *     Respiration → ECG → EMG → TestSignal → Custom
 *     (ShimmerObject.java:1791-1820)
 *   - resolution ↔ bitmap    : ShimmerObject.checkExgResolutionFromEnabledSensorsVar
 *     (ShimmerObject.java:7255-7279), using the ConfigByteLayoutShimmer3
 *     sensor-bitmap masks (ConfigByteLayoutShimmer3.java:300-303).
 */
/** A recognised EXG preset, or 'custom' / 'off'. */
type ExgPreset = 'ecg' | 'emg' | 'test-signal' | 'respiration' | 'custom' | 'off';
/** EXG resolution derived from the sensor bitmap. */
type ExgResolution = '16bit' | '24bit';
/**
 * Canonical per-chip register arrays for each preset: the bytes the Java driver
 * writes when the preset's sensor is enabled, as decimal values. The register
 * bytes are identical for the 16-bit and 24-bit variants of a preset — only the
 * sensor bitmap differs (see {@link exgResolutionFromSensors}).
 *
 * WHERE THEY COME FROM. Enabling a sensor runs
 * `ShimmerDevice.setSensorEnabledStateCommon` → `setDefaultConfigForSensor`,
 * which `ShimmerObject` overrides (ShimmerObject.java:6250, Shimmer-Java-Android-API
 * master a29481fe) and never hands an ExG sensor on to `SensorEXG`. ShimmerObject
 * has its own copy of each preset setter, and each one sets all four channel gains
 * at once with `setExGGainSetting(int)` (:7946):
 *   - ECG, respiration, custom: GAIN_4 (:7415, :7516, :7570)
 *   - EMG: GAIN_12 (:7449) — chip 2's powered-down channels included
 *   - test signal: GAIN_1 (:7483)
 * ShimmerObject's custom setter also leaves the CH1 input selection commented out
 * (:7572), so CH1 stays at normal input and only CH2 is RLDIN-to-negative.
 *
 * The `//`-commented byte arrays above SensorEXG's setters (SensorEXG.java:1782,
 * 1813, 1845, 1872, 1921) are NOT what the driver writes: they carry gain 6 for
 * the test signal and custom presets, gain 6 on EMG's chip 2, and an
 * RLDIN-to-negative CH2 on respiration's chip 2. This SDK copied them until
 * DEV-1607.
 *
 * Each array is the driver's output for a board whose chip clocks are separate
 * (a Shimmer3 on an SR47-3 ExG board) at a sampling rate in the 500 SPS bucket,
 * such as 256 Hz: byte0's data-rate bits are 2 and chip 1's oscillator-clock bit
 * is clear. `applyExgPreset` (apply.ts) rewrites both from the real sampling rate and
 * board, as the driver's `setDefaultExgCommon` does (:7602). The driver's output
 * at every sampling rate, on six boards, is pinned in
 * tests/fixtures/java_exg_presets.txt.
 */
declare const EXG_PRESET_ARRAYS: Readonly<{
    /** ShimmerObject.setDefaultECGConfiguration (:7401): gain 4, chip 2 CH2 RLDIN-to-negative. */
    readonly ecg: {
        readonly exg1: readonly number[];
        readonly exg2: readonly number[];
    };
    /** ShimmerObject.setDefaultEMGConfiguration (:7435): gain 12, chip 2 powered down and shorted. */
    readonly emg: {
        readonly exg1: readonly number[];
        readonly exg2: readonly number[];
    };
    /** ShimmerObject.setEXGTestSignal (:7471): gain 1, 1 kHz square-wave test signal on all four channels. */
    readonly 'test-signal': {
        readonly exg1: readonly number[];
        readonly exg2: readonly number[];
    };
    /** ShimmerObject.setDefaultRespirationConfiguration (:7502): gain 4, chip 2 modulation + demodulation on. */
    readonly respiration: {
        readonly exg1: readonly number[];
        readonly exg2: readonly number[];
    };
    /** ShimmerObject.setEXGCustom (:7555): gain 4, CH2 RLDIN-to-negative on both chips, test signal on. */
    readonly custom: {
        readonly exg1: readonly number[];
        readonly exg2: readonly number[];
    };
}>;
/**
 * Derive EXG resolution from the enabled-sensors bitmap. Resolution is not a
 * register field — it lives entirely in the sensor bitmap. Mirrors
 * ShimmerObject.checkExgResolutionFromEnabledSensorsVar (:7255-7279): the
 * 16-bit flags take precedence over the 24-bit flags.
 *
 * @returns '16bit' | '24bit', or null when no EXG chip is enabled.
 */
declare function exgResolutionFromSensors(enabledSensors: number): ExgResolution | null;
/**
 * Detect which preset a pair of register banks represents.
 *
 * Detection is TOLERANT, exactly as the Java oracle's isEXGUsingDefault*
 * checks (SensorEXG.java:2680-2763): it keys only off the CH1/CH2
 * input-selection nibbles (byte3/byte4 low nibble) plus the chip-2 respiration
 * modulation/demodulation bits, and — when {@link enabledSensors} is supplied
 * — the resolution flags. (Respiration is the exception: it keys off the
 * respiration bits and the resolution flags only, never the nibbles — see
 * below.) It does NOT compare the full byte arrays, so the
 * fields the firmware rewrites (the data-rate/oversampling bits in byte0, the
 * oscillator-clock bit in byte1, PGA gain, etc.) do not affect the result.
 * This is why the 16-bit-only hardcoded 3R preset arrays — which differ from
 * the Java reference arrays in byte1 (oscillator-clock bit) and the rate bits —
 * still detect correctly.
 *
 * The resolution gate mirrors Java: ECG/TestSignal/Respiration require both
 * chips at the same resolution; EMG requires chip 1 only. When
 * {@link enabledSensors} is omitted the resolution gate is relaxed (detection
 * proceeds purely on the input-selection/respiration fields), and empty banks
 * report 'off'.
 *
 * Evaluation order is Respiration → ECG → EMG → TestSignal → Custom
 * (ShimmerObject.java:1791-1820): respiration shares the ECG input selections
 * and is distinguished only by its modulation/demodulation bits, so it must be
 * tested first.
 *
 * **Respiration is detected on those two bits alone**, without looking at the
 * input-selection nibbles — so a bank that enables the respiration circuitry
 * over some other input selection is reported as 'respiration' rather than
 * 'custom'. That is deliberate, and it is what the oracle does: the driver's
 * `isEXGUsingDefaultRespirationConfiguration` (SensorEXG.java:1871-1884) tests
 * both chips' resolution flags and the chip-2 modulation and demodulation bits,
 * and the line that would also have required the ECG input selections is
 * commented out in its source. Tightening it here would be worse than the
 * looseness: a sensor that Consensys calls a respiration configuration would
 * then be called 'custom' by this SDK, and the point of this codec is that the
 * two agree about the same device.
 *
 * @throws RangeError when either bank is not exactly 10 bytes.
 */
declare function detectExgPreset(exg1: Uint8Array, exg2: Uint8Array, enabledSensors?: number): ExgPreset;
/** Human-readable label for a detected preset (for read-only display). */
declare function exgPresetLabel(preset: ExgPreset): string;

/**
 * What a Shimmer says about itself when asked: which Bluetooth module it
 * carries, and which board it is.
 *
 * The VALUES are the same whichever way a host reaches the sensor: one set of
 * SR codes, one set of module version strings, arriving over BLE, classic
 * Bluetooth and the dock alike. That is why the tables and the formatting live
 * here rather than inside a client.
 *
 * Two clients read them today — `Shimmer3RClient` and `WiredShimmerClient`.
 * `Shimmer3Client`, the classic-Bluetooth-only client, does not: it has no
 * identity reads of its own yet. Nothing here is Shimmer3R-specific, so it is
 * a matter of adding the two reads rather than of extending this module.
 */
/** Shimmer platform, from the hardware id the sensor reports. */
declare const SHIMMER_PLATFORM_NAMES: Readonly<Record<number, string>>;
/**
 * SR code → board name, from the Java driver's `mMapOfShimmerHardware`
 * (`ShimmerVerDetails.java:136-169`), whose codes match the firmware's own
 * `SR_BOARD_CODES` enum (`Boards/shimmer_boards.h:26-43`) exactly.
 *
 * These are NOT Shimmer3-only. A Shimmer3R reports the same codes for the
 * same sensor configurations — the firmware tests for them without regard to
 * platform, and in one place explicitly pairs `HW_ID_SHIMMER3R` with
 * `EXP_BRD_EXG_UNIFIED` (`Boards/shimmer_boards.c:136-137`).
 *
 * Codes 56-59 and 61-68 (ShimmerGQ, Shimmer4, ECGmd and the Verisense family)
 * are in the Java map but omitted here: they are other product lines, this SDK
 * addresses them through their own clients, and a Shimmer3-family sensor
 * reporting one of them would be a fault worth showing raw rather than naming.
 */
declare const SHIMMER_SR_BOARD_NAMES: Readonly<Record<number, string>>;
/** The three bytes at the start of the daughter-card id page. */
interface ShimmerSrBoard {
    boardId: number;
    boardRev: number;
    specialRev: number;
}
/**
 * `SR48-3-0` — the form Shimmer's own product documentation and labels use.
 *
 * The Java driver's `getBoardVerString()` (`ExpansionBoardDetails.java:100-102`)
 * joins the same three numbers with dots instead. Hyphens are used here
 * because that is what is printed on the boards.
 */
declare function formatShimmerSrCode(board: ShimmerSrBoard): string;
/**
 * True when the daughter-card id page holds a real board rather than one of
 * the two "nothing here" patterns — all zeroes (never written) or all 0xFF
 * (erased). Port of `isExpansionBoardValid()`
 * (`ExpansionBoardDetails.java:104-111`).
 */
declare function isShimmerSrBoardValid(board: ShimmerSrBoard | null | undefined): board is ShimmerSrBoard;
/**
 * True when `board` is `SR<boardId>` at revision `rev`-`specialRev` or later:
 * the rev is compared first, and the special rev only breaks a tie. Port of
 * the firmware's `ShimBrd_isBoardSrNumberGte()`
 * (`Boards/shimmer_boards.c:325-335`).
 *
 * A board with a different id is never "at least" anything, whatever its
 * revision — revision numbers are per board id and mean nothing across them.
 * Nor is an unprogrammed page: the firmware refuses an id of 0x00 or 0xFF
 * before comparing, because all-0xFF would pass every `>=`.
 */
declare function isShimmerSrBoardAtLeast(board: ShimmerSrBoard | null | undefined, boardId: number, rev: number, specialRev: number): boolean;
/**
 * The daughter-card identity page: page 0 of the board's CAT24C16 EEPROM,
 * absolute bytes 0-15. Only its first three bytes mean anything to a
 * Shimmer3 or Shimmer3R (`Boards/shimmer_boards.c`, which reads
 * `exp_brd_id`, `exp_brd_major` and `exp_brd_minor` and nothing past them).
 */
declare const SHIMMER_SR_ID_PAGE_SIZE = 16;
/**
 * The SR codes a Shimmer3R is built on: the five fourth-generation boards in
 * the "Shimmer3R revision quick reference" of log-and-stream-common's
 * `docs/SHIMMER3_BOARD_REVISIONS.md`. A Shimmer3R has no separate expansion
 * board, so its page names the main board itself.
 */
declare const SHIMMER3R_SR_BOARD_IDS: readonly number[];
/**
 * The SR codes a Shimmer3 can carry: every board in
 * {@link SHIMMER_SR_BOARD_NAMES} that is fitted to a sensor. The docks
 * (SR41 Base15U, SR42 Base6U) and the Span (SR9) are left out: they are
 * products of their own, and a sensor that claimed to be one would be
 * misprogrammed.
 */
declare const SHIMMER3_SR_BOARD_IDS: readonly number[];
/** One entry of the list a host offers when it programs an SR number. */
interface ShimmerSrBoardChoice {
    boardId: number;
    /** `'ECG/EMG/Resp'`. */
    name: string;
    /** `'ECG/EMG/Resp (SR47)'`, the form Consensys's own list uses. */
    label: string;
}
/**
 * `'ECG/EMG/Resp (SR47)'` for a named code, `'SR232'` for one this SDK has no
 * name for. The form is Consensys's (`PnlExpBrdIdSelection.createListOfExpBrds`).
 */
declare function formatShimmerSrBoardName(boardId: number): string;
/**
 * The boards a host should offer when it programs a sensor's SR number, in SR
 * order, each with its friendly name.
 *
 * `hardwareVersion` 10 (Shimmer3R) gives {@link SHIMMER3R_SR_BOARD_IDS};
 * anything else, a Shimmer3 or a sensor that has not said, gives
 * {@link SHIMMER3_SR_BOARD_IDS}, which contains the Shimmer3R's five.
 *
 * GSR+ and Bridge Amplifier+ each appear twice on a Shimmer3, as the
 * separate-board and the unified-board code. The label's SR number is what
 * tells them apart.
 */
declare function listShimmerSrBoards(hardwareVersion?: number | null): ShimmerSrBoardChoice[];
/**
 * Check that `board` can be written as an SR identity, and throw if not.
 *
 * - `boardId` is an integer 1..254. 0x00 and 0xFF are the two "nothing here"
 *   patterns ({@link isShimmerSrBoardValid}), so writing either would leave
 *   the sensor with no board at all; the firmware treats both as unset
 *   (`ShimBrd_isDaughterCardIdSet`).
 * - `boardRev` and `specialRev` are integers 0..255, one byte each.
 *
 * A code outside the SR table is accepted: a board newer than this SDK has to
 * be programmable. It is the host's job to warn about one.
 */
declare function assertShimmerSrBoardWritable(board: ShimmerSrBoard): void;
/**
 * The 16-byte identity page that programs `board`:
 * `[boardId, boardRev, specialRev, 0xFF × 13]`.
 *
 * Port of the Java driver's `ExpansionBoardDetails.generateExpBrdIdArray`,
 * which is what Consensys writes: the whole page, so bytes left over from an
 * earlier programming do not survive. Bytes 3-4 are reserved and 5-10 carry a
 * MAC on a ShimmerGQ 802.15.4 board only, so a Shimmer3 or Shimmer3R leaves
 * them erased.
 *
 * Throws as {@link assertShimmerSrBoardWritable} does.
 */
declare function buildShimmerSrIdPage(board: ShimmerSrBoard): Uint8Array;
/** True when `a` and `b` name the same board, revision and special revision. */
declare function isSameShimmerSrBoard(a: ShimmerSrBoard | null | undefined, b: ShimmerSrBoard | null | undefined): boolean;
/** A sensor's board identity, ready to render. */
interface ShimmerHardwareDescription {
    /** `'Shimmer3'` / `'Shimmer3R'`, or null when the hardware id is unknown. */
    platform: string | null;
    /** `'GSR+'`, or null when the SR code is not in {@link SHIMMER_SR_BOARD_NAMES}. */
    boardName: string | null;
    /** `'SR48-3-0'`, or null when no valid board was read. */
    srCode: string | null;
    /**
     * Everything known, as one line: `'Shimmer3R GSR+ (SR48-3-0)'`. Degrades a
     * piece at a time — an unnamed SR code gives `'Shimmer3R (SR52-1-0)'`, no
     * board at all gives `'Shimmer3R'`, a hardware id outside
     * {@link SHIMMER_PLATFORM_NAMES} gives `'hardware id 7 GSR+ (SR48-3-0)'`, a
     * board with no platform gives `'GSR+ (SR48-3-0)'`, and nothing known at all
     * gives `'unknown hardware'`.
     */
    label: string;
}
/**
 * Describe a sensor's hardware for display: platform, board name and SR code.
 *
 * Every part is optional because every part can be missing in practice — an
 * older firmware that does not answer the hardware-version command, a board
 * whose id page was never written, an SR code newer than this table.
 */
declare function describeShimmerHardware(hardwareVersion: number | null | undefined, board?: ShimmerSrBoard | null): ShimmerHardwareDescription;
/** Which module answered the version query. */
type BluetoothModuleFamily = 'rn41' | 'rn42' | 'rn4678' | 'cyw20820' | 'unknown';
/**
 * One row of the known-module table: the substring to look for, and what to
 * call the module when it is found.
 */
interface BluetoothModuleVersionEntry {
    /** Substring searched for in the module's own reply. */
    match: string;
    family: BluetoothModuleFamily;
    model: string;
    version: string;
}
/**
 * The Bluetooth module replies the Shimmer3 firmware is known to capture,
 * ported from the Java driver's `BT_MODULE_VERSION` enum
 * (`BluetoothModuleVersionDetails.java:15-39`) — its middle column is the
 * substring, its third column the user-facing name.
 *
 * Two of the Java names disagree with the reply they are matched against and
 * are corrected here, because a host that shows a version the module did not
 * report is worse than one that shows none:
 *
 * - `RN4678 V1.13.5` was labelled `v1.15.5`
 * - `RN4678 V1.22` was labelled `v1.23`, the same as the entry below it
 *
 * HARDWARE-VERIFY: transcribed from the Java table, not from modules of each
 * revision. The substrings are what matter and they come from the modules'
 * own datasheet-documented replies, but only RN4678 v1.23 and the CYW20820
 * have been seen by this SDK.
 */
declare const BLUETOOTH_MODULE_VERSIONS: readonly BluetoothModuleVersionEntry[];
/** Extra fields the CYW20820 reports alongside its application version. */
interface Cyw20820VersionDetails {
    /** Stack build, as the firmware prints it: `0x00000000`. */
    stack: string;
    /** EZ-Serial protocol version: `0x0000`. */
    protocol: string;
    /** Module hardware revision: `0x00`. */
    hardware: string;
}
/** A parsed answer to the Bluetooth-module version query. */
interface BluetoothModuleVersion {
    /** Exactly what the sensor reported, control characters and all. */
    raw: string;
    family: BluetoothModuleFamily;
    /** `'RN4678'` / `'CYW20820'`, or null when the reply is not recognised. */
    model: string | null;
    /** `'1.23'` / `'1.4.18.18'`, or null when the reply is not recognised. */
    version: string | null;
    /**
     * What to show a user. A recognised module gives `'RN4678 v1.23'`; an
     * unrecognised non-empty reply gives the reply itself, trimmed, because it
     * is more informative than "unknown"; an empty reply gives
     * `'not reported'`.
     */
    label: string;
    /** Present only for the CYW20820. */
    details?: Cyw20820VersionDetails;
}
/**
 * Parse the reply to `GET_BT_VERSION_STR_COMMAND` (0xA1).
 *
 * The reply is whatever the Bluetooth module said when the firmware asked it,
 * passed through unaltered apart from the RN4678's trailing `CMD>` prompt,
 * which the firmware strips (`Comms/shimmer_bt_uart.c:442-458`). So there is
 * no single grammar: an RN module answers with a Roving Networks / Microchip
 * banner, and a Shimmer3R answers with a line the Shimmer firmware composes
 * itself from the CYW20820's binary version record.
 *
 * Never throws, and the signature says so: `null` and `undefined` are accepted
 * because this parses a payload read off a device, and the SDK is consumed from
 * plain JavaScript as well as TypeScript. A caller should not need a cast to
 * hand it whatever a read actually produced.
 *
 * An unrecognised reply is returned with `family: 'unknown'` and
 * the raw text as its label — the Java equivalent has a bug here that returns
 * an empty name instead (its `NOT_READ` row carries an empty comparison
 * string, which `String.contains` matches against every input, so an
 * unrecognised module is reported as "not read"). What the module actually
 * said is the most useful thing a host can show.
 */
declare function parseBluetoothModuleVersion(raw: string | Uint8Array | null | undefined): BluetoothModuleVersion;

/**
 * ADS1292R (EXG) preset APPLICATION — turn a chosen preset + resolution into the
 * two register banks and the enabled-sensors bitmap to write.
 *
 * Pure, transport-free port of the Java oracle's preset setters. Where EX1
 * (`presets.ts`) ships the reference register arrays and preset *detection*,
 * this module ships the *write* side: the resolution↔bitmap coupling, the
 * sampling-rate→data-rate coupling, and the sensor-conflict clearing that
 * desktop performs when a preset tile is clicked.
 *
 * Java oracle:
 *   - preset setters        : ShimmerObject's own copies, which are what runs
 *     when a Shimmer3 or Shimmer3R sensor is enabled (ShimmerObject overrides
 *     setDefaultConfigForSensor, ShimmerObject.java:6250 at master a29481fe):
 *     setDefaultECGConfiguration (:7401), setDefaultEMGConfiguration (:7435),
 *     setEXGTestSignal (:7471), setDefaultRespirationConfiguration (:7502).
 *     Each calls clearExgConfig(), then setExgChannelBitsPerMode(sensorId), then
 *     setExGGainSetting(gain) for all four channels (:7946), then a series of
 *     named field writes, then setDefaultExgCommon(samplingRate) (:7602).
 *     SensorEXG's setters of the same names set no gain for the test signal or
 *     custom presets, and are not reached on these devices.
 *   - resolution↔bitmap     : SensorEXG.setExgChannelBitsPerMode (:2150-2183) +
 *     updateEnabledSensorsFromExgResolution (:2108-2148). Resolution is NOT a
 *     register field — it lives only in the sensor bitmap.
 *   - rate coupling         : SensorEXG.setDefaultExgCommon (:1999-2005) calls
 *     setExGRateFromFreq (:2784-2806), which rewrites REG1 data-rate on BOTH
 *     chips (setEXGRateSetting, :2468-2471) from the device sampling rate.
 *   - oscillator clock      : setDefaultExgCommon sets CHIP1 REG2 oscillator-
 *     clock-connection ON when the chip clocks are joined
 *     (ShimmerVerObject.isSupportedExgChipClocksJoined, :717-728).
 *   - conflict clearing     : ShimmerDevice.sensorMapConflictCheckandCorrect
 *     (:2497-2512) disables every sensor in a sensor's conflict list; EXG's
 *     conflict list is SensorEXG.sDRefEcg etc. (:332-344).
 */

/**
 * Sensors that conflict with any EXG preset, as the Shimmer3 streaming
 * enabled-sensors bitmap masks (Configuration.Shimmer3.SensorBitmap). Ported
 * from the EXG SensorDetailsRef conflict lists (SensorEXG.java:332-344 ECG,
 * identical set for EMG/Test/Respiration): the internal ADC channels, GSR, the
 * resistance amp, and the bridge amp. The resistance amp shares the bridge-amp
 * bit on Shimmer3 (Configuration.java:643), so clearing SENSOR_BRIDGE_AMP
 * covers both.
 *
 * NAMING: the internal-ADC labels below are the Java driver's Shimmer3-era
 * names (A1/A12/A13/A14, the MSP430 ADC input numbers). This SDK's own
 * `SensorBitmapShimmer3` names the SAME four bits A3/A0/A1/A2, following the
 * Shimmer3R firmware — so 0x000400 is `SENSOR_INT_A1` in Java but
 * `SENSOR_INT_A3` here, and 0x000100 is `SENSOR_INT_A13` there and
 * `SENSOR_INT_A1` here. The masks are what matter and they agree; only the
 * display names differ by generation.
 */
declare const EXG_CONFLICTING_SENSORS: ReadonlyArray<{
    mask: number;
    label: string;
}>;
/**
 * Report which currently-enabled sensors conflict with turning on EXG. Ported
 * from ShimmerDevice.sensorMapConflictCheckandCorrect (ShimmerDevice.java:2497)
 * reading the EXG conflict list — desktop *disables* these when an EXG tile is
 * clicked, so {@link applyExgPreset} clears them from the returned bitmap and
 * the UI can warn "disables: …" ahead of the write.
 */
declare function exgConflictingSensors(enabledSensors: number): Array<{
    mask: number;
    label: string;
}>;
/**
 * Map a device sampling rate (Hz) to the ADS1292R REG1 data-rate setting (0-6).
 * Byte-for-byte port of SensorEXG.setExGRateFromFreq (SensorEXG.java:2784-2806),
 * including the >8 kHz → 500 Hz fallback. NB the thresholds are `<=` here,
 * distinct from the Shimmer3R live-BT oversampling helper
 * `getOversamplingRatioADS1292R` (calibration.ts:89) which uses strict `<` and
 * so differs at the exact boundary rates — that helper is the live-BT streaming
 * path and is deliberately NOT used for the docked InfoMem write, which mirrors
 * the desktop config-generation path (this function).
 */
declare function exgRateSettingFromFreq(freq: number): number;
/** Inputs {@link applyExgPreset} needs from the current device configuration. */
interface ExgApplyInput {
    /** Current EXG1 (chip-1) register bank — 10 bytes. */
    exg1: Uint8Array;
    /** Current EXG2 (chip-2) register bank — 10 bytes. */
    exg2: Uint8Array;
    /** Current enabled-sensors bitmap (Shimmer3 streaming bitmap). */
    enabledSensors: number;
    /**
     * Device sampling rate in Hz. When a sampling-rate edit is also pending in the
     * same batch, pass the EDITED rate so the preset's data-rate bits match the
     * rate the device will actually run at.
     */
    samplingRateHz: number;
    /** HW_ID (3 = Shimmer3, 10 = Shimmer3R). Drives the joined-clock bit. */
    hardwareVersion?: number;
    /**
     * The expansion board's SR identity (`SR47-4-0` is boardId 47, boardRev 4),
     * when the host knows it. With it, chip 1's oscillator-clock bit follows the
     * Java rule exactly. Without it, a classic Shimmer3 keeps the bit its banks
     * already hold, because whether its chips share a clock depends on the board
     * revision (SR47-3 and earlier do not).
     */
    expansionBoard?: ExgApplyBoard | null;
}
/** The part of a board's SR identity {@link applyExgPreset} reads. */
type ExgApplyBoard = Pick<ShimmerSrBoard, 'boardId' | 'boardRev'>;
/** The banks + bitmap {@link applyExgPreset} produces, ready to fold into a config. */
interface ExgApplyResult {
    /** New EXG1 register bank (10 bytes). */
    exg1: Uint8Array;
    /** New EXG2 register bank (10 bytes). */
    exg2: Uint8Array;
    /** New enabled-sensors bitmap (resolution flags set, conflicts cleared). */
    enabledSensors: number;
}
/** A preset that can be *applied* (written). 'custom' is detect-only; 'off' clears EXG. */
type ApplicableExgPreset = 'ecg' | 'emg' | 'test-signal' | 'respiration' | 'off';
/**
 * Clear the four EXG resolution flags (the bits that enable the ADS1292R chips
 * in the Shimmer3 streaming bitmap) from an enabled-sensors mask, leaving every
 * non-EXG sensor untouched. This is how the Java driver DISABLES EXG live: it
 * never pushes zeroed register banks to the chip — the ADS1292R forces the
 * must-be bits (CONFIG2 bit7=1 etc., ExGConfigBytesDetails.java:507-525) so an
 * all-zero write would fail read-back — it simply drops the EXG bits from the
 * enabled-sensors bitmap and re-writes that (writeEnabledSensors is "always the
 * last command", ShimmerBluetooth.java:2732,2735; readEXGConfigurations /
 * writeEXGConfiguration only run while EXG stays enabled, :2670,4014-4018). The
 * live `applyExgPresetLive('off')` path uses this instead of {@link applyExgPreset}
 * so it never writes — nor read-back-verifies — a zeroed bank. See the docked-vs-
 * live asymmetry note on {@link applyExgPreset} step (2).
 */
declare function clearExgResolutionFlags(enabledSensors: number): number;
/**
 * Apply an EXG preset + resolution to a device configuration, returning the two
 * register banks and the updated enabled-sensors bitmap to write. Pure — does
 * not mutate the input.
 *
 * Ports the Java preset setters (SensorEXG.setDefault*) as a whole:
 *  1. Clears the four EXG resolution flags (clearExgConfig →
 *     setExgChannelBitsPerMode(-1) resets them, :2150-2154).
 *  2. For 'off', returns zeroed banks with no EXG flags set.
 *  3. Clears conflicting sensors from the bitmap
 *     (sensorMapConflictCheckandCorrect, ShimmerDevice.java:2497-2512).
 *  4. Sets the resolution flags for the chips this preset uses — EMG is chip-1
 *     only, every other preset is both chips (setExgChannelBitsPerMode,
 *     :2162-2182). Respiration is NOT forced to 24-bit: it honours the chosen
 *     resolution on both chips, exactly like ECG.
 *  5. Takes the preset register arrays, {@link EXG_PRESET_ARRAYS} (identical for
 *     16- and 24-bit — the resolution lives only in the bitmap, see step 4).
 *  6. Rewrites REG1 data-rate on both chips from {@link ExgApplyInput.samplingRateHz}
 *     (setDefaultExgCommon → setExGRateFromFreq, ShimmerObject.java:7606 / :8374).
 *  7. Sets the CHIP1 oscillator-clock-connection bit when the chip clocks are
 *     joined and clears it when they are not (:7603-7605). When that cannot be
 *     told — a classic Shimmer3 without {@link ExgApplyInput.expansionBoard} — it
 *     keeps the device's existing bit.
 *  8. Re-applies the mandatory must-be bits.
 *
 * @throws RangeError when either input bank is not exactly 10 bytes.
 */
declare function applyExgPreset(input: ExgApplyInput, preset: ApplicableExgPreset, resolution: ExgResolution): ExgApplyResult;

/**
 * ADS1292R (EXG) LIVE Bluetooth/BLE framing — the GET/SET register commands and
 * the read-back response decode used by the over-the-air (not docked) path.
 *
 * Pure, transport-free port of the Java oracle's EXG BT command flow
 * (com.shimmerresearch.bluetooth.ShimmerBluetooth). Where EX1 (`registers.ts`)
 * and EX2 (`apply.ts`) build the 10-byte-per-chip register banks, this module
 * turns a bank into the exact LiteProtocol instruction bytes and decodes the
 * response — so both `Shimmer3RClient` and `Shimmer3Client` share one framing
 * definition rather than each hand-rolling the byte layout.
 *
 * LiteProtocol opcodes (ShimmerLiteProtocolInstructionSet.java):
 *   SET_EXG_REGS_COMMAND = 97 (0x61) @:479, EXG_REGS_RESPONSE = 98 (0x62) @:1604,
 *   GET_EXG_REGS_COMMAND = 99 (0x63) @:1058.
 *
 * @packageDocumentation
 */
/** SET_EXG_REGS_COMMAND opcode (ShimmerLiteProtocolInstructionSet.java:479, value 97). */
declare const SET_EXG_REGS_COMMAND = 97;
/** EXG_REGS_RESPONSE opcode (ShimmerLiteProtocolInstructionSet.java:1604, value 98). */
declare const EXG_REGS_RESPONSE = 98;
/** GET_EXG_REGS_COMMAND opcode (ShimmerLiteProtocolInstructionSet.java:1058, value 99). */
declare const GET_EXG_REGS_COMMAND = 99;
/**
 * Number of payload bytes AFTER the {@link EXG_REGS_RESPONSE} opcode for a
 * full-bank read. The Java driver declares this response length as 11
 * (ShimmerBluetooth.java:468) and reads exactly 11 bytes (`readBytes(11, …)`,
 * ShimmerBluetooth.java:1642).
 *
 * The 11 bytes are `[count][reg0..reg9]`. Payload byte 0 is the number of
 * registers the firmware is returning, echoed back from the request — the
 * firmware writes the opcode then `exgLength`
 * (`log-and-stream-common/Comms/shimmer_bt_uart.c:2223-2229`, both the Shimmer3
 * and Shimmer3R trees) — which makes the response length-prefixed and, since
 * this SDK only ever asks for a whole 10-register bank, always 11 here. The
 * driver ignores that byte and copies the registers from offset 1
 * (`System.arraycopy(bufferAns, 1, …, 0, 10)`, ShimmerBluetooth.java:1646-1651),
 * because the chip identity is tracked host-side from the preceding GET
 * instruction rather than read back from the response
 * (`mTempChipID = insBytes[1]`, ShimmerBluetooth.java:1087-1089).
 */
declare const EXG_REGS_RESPONSE_PAYLOAD_LENGTH = 11;
/** EXG chip index — the `EXG_CHIP_INDEX` ordinal used in the instruction header. */
declare const EXG_CHIP1 = 0;
/** EXG chip index — chip 2. */
declare const EXG_CHIP2 = 1;
/** Chip index accepted by the framing builders. */
type ExgChipIndex = typeof EXG_CHIP1 | typeof EXG_CHIP2;
/**
 * Build the GET_EXG_REGS instruction for one chip:
 * `{0x63, chipID, 0, 10}` — read 10 registers starting at offset 0.
 * Byte-for-byte port of ShimmerBluetooth.readEXGConfigurations
 * (`writeInstruction(new byte[]{GET_EXG_REGS_COMMAND,(byte)(chipID.ordinal()),0,10})`,
 * ShimmerBluetooth.java:4027).
 */
declare function buildGetExgRegsCommand(chip: ExgChipIndex): Uint8Array;
/**
 * Build the SET_EXG_REGS instruction for one chip:
 * `{0x61, chipID, 0, 10, reg0..reg9}` — a single 14-byte write (the 10 register
 * bytes fit one instruction, never chunked). Byte-for-byte port of
 * ShimmerBluetooth.writeEXGConfiguration
 * (`writeInstruction(new byte[]{SET_EXG_REGS_COMMAND,(byte)(chipID.ordinal()),0,10,reg[0]..reg[9]})`,
 * ShimmerBluetooth.java:4224).
 *
 * @throws RangeError when `bank` is not exactly 10 bytes.
 */
declare function buildSetExgRegsCommand(chip: ExgChipIndex, bank: Uint8Array): Uint8Array;
/**
 * Extract the 10-byte register bank from an EXG_REGS_RESPONSE frame.
 *
 * The frame is `[0x62][count][reg0..reg9]` (opcode + {@link EXG_REGS_RESPONSE_PAYLOAD_LENGTH}
 * payload bytes). Mirrors the Java `System.arraycopy(bufferAns, 1, …, 0, 10)`
 * (ShimmerBluetooth.java:1646): the byte immediately after the opcode is the
 * register count, which the driver ignores, and the 10 register bytes follow.
 *
 * @param frame the complete response including the leading 0x62 opcode.
 * @throws RangeError when the frame is too short or does not start with 0x62.
 */
declare function decodeExgRegsResponse(frame: Uint8Array): Uint8Array;
/**
 * Register index of REG8 (LOFF_STAT) within the 10-byte bank — the read-only
 * lead-off status register (ExGConfigBytesDetails REG8). Its bits reflect the
 * chip's live lead-off state, so the device never echoes back what was written;
 * {@link exgBanksEqualIgnoringStatus} excludes it from read-back comparison.
 */
declare const EXG_REG8_STATUS_INDEX = 7;
/**
 * Compare two 10-byte register banks for read-back verification, ignoring the
 * read-only REG8 (LOFF_STAT) status byte at index {@link EXG_REG8_STATUS_INDEX}.
 * Every other register is host-writable and must echo back exactly.
 */
declare function exgBanksEqualIgnoringStatus(a: Uint8Array, b: Uint8Array): boolean;

/**
 * ExG (ADS1292R) counts → millivolts.
 *
 * The conversion needs two things out of the chip's own register bank — the
 * per-channel PGA gain and the reference voltage — so it lives beside the
 * register codec rather than with the kinematic calibration, which is
 * per-device rather than per-configuration.
 *
 * **The 16-bit mode is not a 16-bit conversion, and this is the part that gets
 * ported wrongly.** The firmware builds the 16-bit sample from bits **22:7** of
 * the chip's 24-bit conversion — its own header says so, "drops 7 least
 * significant bits and most significant bit"
 * (`Shimmer_Driver/EXG/exg.h:134`; the bit-shuffle is `exg.c:288-291` for chip 1
 * and `:261-266` for chip 2). The word is therefore the 24-bit value over 128
 * with bit 22 as its sign, and the full-scale denominator has to account for
 * it. Using `2^15 - 1` alone reports values **exactly twice too large**. The
 * Java driver's live path gets this right by doubling the gain instead
 * (`ShimmerObject.java:1856`), which is the same arithmetic; note that
 * `SensorEXG.computeCalConstantForChannel` (:3121-3132) does **not** double,
 * and disagrees with it.
 *
 * A consequence worth knowing: 16-bit mode halves the usable input range to
 * ±V_REF / (2·gain). Past that, bit 22 no longer agrees with bit 23, and the
 * two chips wrap differently — chip 1 takes bit 22 as the sign while chip 2
 * keeps bit 23 and drops bit 22 — so a saturated CH1 reads differently on the
 * two chips for the same input.
 */

/**
 * The ADS1292R's two reference voltages, selected by `CONFIG2` bit 4
 * (`VREF_4V`): 0 → 2.42 V, 1 → 4.033 V.
 *
 * The datasheet rounds these to 2.4 V and 4 V and the chip header follows it
 * (`Shimmer_Driver/EXG/ads1292.h:219,235-238`); the Java driver has always used
 * the unrounded 2.42 V in its conversion constants
 * (`ShimmerObject.java:721-724`), so these are the Java figures — a recording
 * from this SDK and one from Consensys agree to the last decimal.
 *
 * The firmware's own defaults write `CONFIG2 = 0x80`, i.e. bit 4 clear, so
 * 2.42 V is what an untouched sensor uses (`Configuration/shimmer_config.c`,
 * the ECG default set).
 */
declare const EXG_VREF_VOLTS: readonly [number, number];
/** Which resolution the enabled ExG sensor bits selected. */
type ExgSampleResolution = '24bit' | '16bit';
/**
 * The millivolts-per-count factor for one ExG channel.
 *
 * @param bank       That chip's 10-byte register bank, or `null` when the host
 *   has not read it. With `null` the chip's own defaults are assumed — gain 6,
 *   2.42 V — which is what the firmware writes and what the Java driver
 *   hard-codes; a caller that cares should read the bank
 *   (`Shimmer3RClient.readExgConfig()`) and say so to its user.
 * @param channel    1 or 2.
 * @param resolution Which sample width the sensor bitmap selected.
 */
declare function exgChannelMillivoltFactor(bank: Uint8Array | null, channel: 1 | 2, resolution: ExgSampleResolution): number;
/**
 * Convert one ExG sample to millivolts.
 *
 * `sample` must already be sign-extended — the stream decoder does that from
 * the channel's own width.
 */
declare function calibrateExgSample(sample: number, bank: Uint8Array | null, channel: 1 | 2, resolution: ExgSampleResolution): number;
/**
 * What a host should show about the ExG conversion in force: the reference
 * voltage and both channels' gains, per chip.
 */
interface ExgCalibrationSummary {
    vrefVolts: number;
    gainCh1: number;
    gainCh2: number;
}
/** Summarise one chip's bank; the chip defaults when `bank` is `null`. */
declare function summariseExgCalibration(bank: Uint8Array | null): ExgCalibrationSummary;
/** Summarise both chips. */
declare function summariseExgBanks(banks: ExgBanks | null): {
    chip1: ExgCalibrationSummary;
    chip2: ExgCalibrationSummary;
};

/**
 * Building the streaming packet schema from an inquiry response's channel list.
 *
 * Shared by both families: `Shimmer3RClient` (framed BLE) and
 * `buildShimmer3Schema` (unframed Classic Bluetooth) put the same channel-ID
 * bytes through the same table, and any difference in how they treat a channel
 * they do not recognise would be a difference in how quietly they corrupt data.
 * So the logic lives here once.
 *
 * The packet itself carries no per-channel length — a data frame is a preamble
 * byte, a timestamp, and then the channels' bytes back to back in the order the
 * inquiry listed them. The channel ID is therefore the *only* thing that says
 * how wide a channel is, and a wrong width does not fail: it shifts every
 * channel after it and decodes plausible-looking rubbish. That is why an
 * unrecognised ID has to be reported rather than assumed away.
 */

/** One decoded channel within a streaming data frame. */
interface StreamSchemaField {
    id: number;
    name: string;
    fmt: string;
    endian: string;
    sizeBytes: number;
    /**
     * True when this SDK has no description for the channel ID and
     * {@link UNKNOWN_CHANNEL_ASSUMED_BYTES} was assumed. The value decoded into
     * this field is meaningless.
     */
    assumed?: boolean;
    /**
     * False when this field's byte offset within the frame sits **after** an
     * assumed width, so the offset — and therefore the value — cannot be relied
     * on. Absent or true means the offset came entirely from described channels.
     *
     * A field that is itself {@link assumed} keeps `offsetTrusted: true`: where it
     * *starts* is known, because everything before it was described. What is not
     * known is where it ends, which is why the fields after it are the ones
     * marked. So the two flags answer different questions — `assumed` says this
     * value is meaningless, `offsetTrusted` says this value may have been read
     * from the wrong place — and a host wanting only trustworthy numbers has to
     * check both.
     */
    offsetTrusted?: boolean;
}
/** Describes how to slice a streaming data frame, built from an inquiry. */
interface StreamSchemaBase {
    timestampFmt: TimestampFmt;
    fields: StreamSchemaField[];
    /** Total bytes per frame, including the preamble byte. */
    frameBytes: number;
    enabledSensors: number;
    dataPreambleByte: number;
    /** Which generation's channel table resolved the IDs. */
    generation?: ShimmerGeneration;
    /**
     * True when {@link generation} was a default rather than something the device
     * was asked for. Harmless unless the channel list contains a
     * generation-sensitive channel, in which case {@link trusted} is false.
     */
    generationAssumed?: boolean;
    /**
     * Channel IDs in the inquiry that this SDK cannot describe. Empty when every
     * channel was recognised.
     */
    unknownChannelIds?: number[];
    /**
     * False when the field offsets, and hence `frameBytes`, may not match the
     * packet the firmware is actually sending. Absent or true means they do.
     *
     * A host must check this before publishing or storing the decoded values: a
     * false here means at least one channel's width was guessed, or the hardware
     * generation was, and the numbers after that point are not measurements. The
     * fixes, in order of preference, are to update this SDK so the channel is
     * described, to call `readDeviceVersion()` before `inquiry()` so the
     * generation is known rather than assumed, or to disable the offending sensor.
     */
    trusted?: boolean;
}
/** What {@link buildStreamSchema} needs beyond the channel list. */
interface BuildStreamSchemaOptions {
    /** Generation whose channel table resolves the IDs. */
    generation: ShimmerGeneration;
    /** True when `generation` is this SDK's default rather than the device's answer. */
    generationAssumed?: boolean;
    /** Frame preamble byte (DATA_PACKET, 0x00 on both families). */
    dataPreambleByte?: number;
    /**
     * Formats that replace the generation's own for these IDs, for a layout the
     * generation alone does not decide — the old-IMU Shimmer3 mag
     * (`SHIMMER3_OLD_IMU_MAG_FORMATS`). Only IDs the generation already describes
     * are replaced, so this can correct a byte order but never invents a channel.
     */
    formatOverrides?: Readonly<Record<number, ChannelFormat>>;
    /**
     * Called once per problem found, with a sentence fit for a status log. Wired
     * to the client's `onStatus` so an unrecognised channel is visible to the
     * host rather than only to the schema.
     */
    onProblem?: (message: string) => void;
}
/**
 * Build a stream schema from the channel-ID list reported by an inquiry.
 *
 * Mirrors `ShimmerObject#interpretDataPacketFormat`, with one deliberate
 * departure: where the Java driver falls through to a default width for an
 * unrecognised signal ID, this records the guess. See
 * {@link StreamSchemaBase.trusted}.
 */
declare function buildStreamSchema(channelIds: ArrayLike<number>, timestampFmt: TimestampFmt, opts: BuildStreamSchemaOptions): Required<Pick<StreamSchemaBase, 'generation' | 'unknownChannelIds' | 'trusted'>> & StreamSchemaBase;

/**
 * Turning a stream's 24-bit tick counter into a monotonic device clock, and
 * then into wall-clock time.
 *
 * Two problems, and they are separable.
 *
 * **The counter wraps.** It runs at 32768 Hz in 24 bits, so it returns to zero
 * every 512 seconds exactly — and in 16 bits, on Shimmer3 firmware older than
 * LogAndStream 0.5.4, every **2 seconds**. Plotting the raw value against time
 * draws a sawtooth. Unwrapping it is a matter of counting the wraps, and the
 * naive rule ("the value went down, so it wrapped") is wrong for a duplicated
 * or reordered packet: it adds 512 s permanently, which is what the Java
 * driver's `unwrapTimeStamp` does (`ShimmerObject.java:3830-3848`).
 *
 * **The counter has no origin.** It says nothing about what time it is. To place
 * samples on a wall clock a host has to anchor the counter against something,
 * and there are three ways of doing that, in descending order of how well they
 * work:
 *
 * | Anchor | When | Accuracy |
 * |---|---|---|
 * | `rwc-aligned` | Shimmer3R | exact, to the tick |
 * | `rwc-estimated` | Shimmer3 | ± half the round trip |
 * | `host` | no real-world clock set, or firmware without the command | ± half the round trip, and wrong by however wrong the sensor's clock is |
 *
 * The first is available because on a Shimmer3R the stream's timestamp **is**
 * the low 24 bits of the same 64-bit counter `GET_RWC` returns: the packet
 * timestamp comes from `RTC_get32()` and the real-world clock from
 * `RTC_get64()` (`Sensing/shimmer_sensing.c:445-476`; `RTC/shimmer_rtc.h:25-28`
 * defines `RTC_getRwcTime` as `RTC_get64`, and `Core/Src/rtc.c` gives the two
 * functions identical bodies). So one `GET_RWC` reply pins every subsequent
 * sample exactly, with no clock-comparison error at all: the host only has to
 * decide *which* wrap of the counter a sample belongs to, and elapsed host time
 * settles that with hundreds of seconds of slack.
 *
 * A Shimmer3's counter cannot be set. Its real-world clock is that free-running
 * counter plus a stored offset — `RTC_getRwcTime()` returns
 * `rwcTimeDiff64 + RTC_get64()` (`Shimmer_Driver/5xx_HAL/hal_RTC.c:73-76`) —
 * and the offset is not sent over Bluetooth, only into an SD header. So a host
 * can only estimate where the counter stood when the reply was composed, which
 * is what `rwc-estimated` does and why it carries the round trip as its
 * uncertainty.
 *
 * `host` is the Consensys method: the host's own clock at the first packet,
 * carried forward by the device's counter
 * (`SystemTimestampPlot.java:19-42`). It is the fallback rather than the
 * default because it inherits the host's clock error rather than the sensor's,
 * and a sensor whose clock is set is the better reference for its own data.
 */
/** The sample counter's frequency, on every Shimmer3-family device. */
declare const TICKS_PER_SECOND = 32768;
/** Ticks per millisecond — 32.768, as the firmware and the Java driver have it. */
declare const TICKS_PER_MS: number;
/**
 * How close to the top of the 24-bit range the previous sample must have been
 * for a drop to exactly zero to be believed as a roll-over.
 *
 * One second. Firmware stamps a packet when the sample tick starts it and does
 * not publish a packet it never stamped, so `0x000000` in the counter field
 * means the record is invalid rather than that the counter reached its origin.
 * LogAndStream v1.00.x–v1.01.003 could emit one under SD write back-pressure.
 * A genuine wrap onto zero means the counter advanced to its very last tick, so
 * its predecessor is within a sample or two of the maximum — a second is a
 * generous allowance for a gap in the data, and nine orders of magnitude away
 * from the mid-range predecessors the invalid records have.
 *
 * Only the 24-bit counter is judged this way. The 16-bit one's whole range is
 * 2 s, so a stall really can cross it, and it keeps its existing behaviour.
 */
declare const INVALID_ZERO_WINDOW_TICKS = 32768;
/**
 * How many sample periods behind its predecessor a value may be and still be
 * read as a reordered packet rather than as forward motion across a wrap.
 *
 * A reorder swaps packets that are adjacent in time, so it spans a handful of
 * sample periods; a dropout spans whatever the link lost. Eight periods sits
 * orders of magnitude clear of both at any rate the hardware offers.
 */
declare const REORDER_PERIODS = 8;
/**
 * The largest fraction of the counter's range a reorder window may occupy.
 *
 * At 1 Hz on the 16-bit counter eight sample periods is four whole modulos, and
 * a window at or above the modulo leaves no backward step large enough to be a
 * wrap — the unwrap would stop counting them altogether.
 */
declare const MAX_WINDOW_DIVISOR = 8;
/**
 * The reorder window for a stream at a known sampling rate, in counter ticks.
 *
 * Sized in **sample periods**, not as a fraction of the counter's range. The
 * two are easy to confuse and behave very differently: a reorder swaps adjacent
 * packets, whereas a dropout that happens to span the wrap point is most of a
 * modulo. Sizing the window by the modulo puts the boundary between them in the
 * middle of ordinary dropout territory — at 2^16 every gap between 1.75 s and
 * 2.0 s reads as a reorder and the wrap is silently lost, and 1.75 s is a gap a
 * Bluetooth link produces on a bad afternoon. Eight sample periods shrinks that
 * misread band to about 16 ms.
 *
 * `0` — the branch disabled — when the rate is not a positive finite number.
 * Never guess: an unknown rate must not become an infinite window, which would
 * read every backward step as a reorder and lose every wrap. That is a worse
 * failure than no reorder detection at all, and it is how a parallel fix for
 * this same defect reverted itself whenever the rate happened to read zero.
 *
 * @param samplingRateHz Samples per second. **The counter's own 32768 Hz tick
 *   domain is what the answer is in** — pass the rate in Hz, never a rate
 *   expressed against a TCXO sampling clock.
 * @param modulo The counter's range, `2 ** timestampBits`.
 */
declare function reorderWindowTicks(samplingRateHz: number | null | undefined, modulo: number): number;
/** Where a timeline's wall-clock time came from. See the module docblock. */
type TimelineSource = 'rwc-aligned' | 'rwc-estimated' | 'host';
/** How wide the device's sample counter is. */
type TimestampBits = 16 | 24;
/** One stamped sample. */
interface StreamStamp {
    /**
     * The counter with its wraps added back.
     *
     * **Not monotonic.** A reordered or duplicated packet reports the position it
     * actually holds, which is behind the sample before it — that is the honest
     * answer for a consumer plotting samples against their own times, and the
     * alternative (clamping to the running maximum) would place a late packet at
     * a time it was not taken. {@link TimelineState.wraps} *is* monotonic,
     * because a session's wrap count is not a property of one sample.
     */
    unwrappedTicks: number;
    /**
     * Milliseconds on the device's own clock: `unwrappedTicks / 32.768`.
     *
     * Not zeroed at stream start — it begins wherever the counter stood, which is
     * what the Java driver emits on its `TIMESTAMP` CAL channel. Subtract the
     * first sample's value for "seconds since start".
     */
    deviceMs: number;
    /** Unix milliseconds, or `null` when the timeline has no anchor yet. */
    unixMs: number | null;
    /** Which anchor produced `unixMs`; `null` when there is none. */
    source: TimelineSource | null;
    /**
     * True when the packet's counter field was an invalid `0x000000` rather than
     * a real reading — see {@link INVALID_ZERO_WINDOW_TICKS}.
     *
     * The timeline is held where it was, so the other three fields repeat the
     * previous sample's and say nothing about when this one was taken. The
     * sensor values on the frame are real; only its time is missing. Consumers
     * that need a true time axis should drop the sample.
     */
    invalid: boolean;
}
/** What a host should be told about a timeline's anchor. */
interface TimelineState {
    source: TimelineSource | null;
    /** Host clock reading the anchor was taken at, or `null`. */
    anchorHostMs: number | null;
    /** Unix time the anchor assigned, or `null`. */
    anchorUnixMs: number | null;
    /**
     * How far out the anchor could be, in milliseconds.
     *
     * Zero for `rwc-aligned` — the arithmetic is exact. Half the measured round
     * trip for the other two, which is the best a single request/response
     * exchange can say about when the far end read its clock.
     */
    anchorUncertaintyMs: number;
    /**
     * Device-minus-host at the moment of anchoring, or `null` — including while
     * the anchor is still waiting for its first sample.
     */
    skewMs: number | null;
    /**
     * For an aligned anchor, how far this host's clock could have been wrong and
     * still have selected the same wrap of the counter, in milliseconds. `null`
     * for the other sources, which do not choose a wrap.
     *
     * Read it beside `anchorUncertaintyMs`, which is zero for an aligned anchor
     * and honestly so: the value is exact to the tick once the wrap is right.
     * This is the size of the assumption that makes it right. A margin of
     * minutes is comfortable; one of seconds means a host clock that stepped
     * (a resumed laptop, an NTP correction) could have placed the whole stream a
     * clean 512 seconds out.
     */
    wrapMarginMs: number | null;
    /** How many counter wraps have been counted this session. Never decreases. */
    wraps: number;
    /** The counter width in use. */
    timestampBits: TimestampBits;
    /**
     * The reorder window in force, in counter ticks — how far behind its
     * predecessor a sample may be and still be placed where it was taken rather
     * than read as a wrap.
     *
     * Reported so a host can see that its sampling rate reached the timeline.
     * See {@link reorderWindowTicks} and
     * {@link StreamTimeline.setSamplingRateHz}.
     */
    reorderWindowTicks: number;
}
/** Options for {@link StreamTimeline}. */
interface StreamTimelineOptions {
    /** Counter width. Default 24. */
    timestampBits?: TimestampBits;
    /**
     * The stream's sampling rate, which sizes the reorder window. Omit, or pass
     * `null`, when it is not known yet — a client normally learns it from an
     * inquiry and calls {@link StreamTimeline.setSamplingRateHz} later.
     */
    samplingRateHz?: number | null;
    /**
     * The reorder window outright, in ticks, overriding the rate. For a caller
     * that knows better than the derivation — and for the shared conformance
     * vectors, which specify the window rather than the rate so that every host
     * API runs them identically.
     */
    reorderWindowTicks?: number | null;
}
/**
 * Unwraps a device sample counter and, once anchored, reports wall-clock time
 * for every sample.
 *
 * One instance per stream. A client resets it at stream start and re-anchors
 * whenever the device's clock is written, because that steps the very counter
 * the samples are timed by.
 */
declare class StreamTimeline {
    private _bits;
    private _modulo;
    private _lastRaw;
    private _lastUnwrapped;
    private _lastHostMs;
    private _wraps;
    /**
     * How far behind the previous sample a value may be and still be read as a
     * reordered packet rather than as forward motion across a wrap, in ticks.
     * Derived — see {@link _recomputeReorderWindow}.
     */
    private _reorderWindow;
    /** The stream's sampling rate, or `null` when it is not known. */
    private _samplingRateHz;
    /** A window set outright by the caller, overriding the derivation. */
    private _reorderWindowOverride;
    private _pending;
    private _anchor;
    /**
     * The last anchor REQUEST, kept so it can be re-bound to a new stream's first
     * sample. A request is durable in a way a binding is not: it says what the
     * device's clock read at a known host time, which stays true across a stream
     * restart, whereas the binding is to an unwrapped tick origin that does not.
     */
    private _request;
    constructor(opts?: StreamTimelineOptions);
    /**
     * Tell the timeline the stream's sampling rate, so that it can size the
     * reorder window in sample periods.
     *
     * `null` — or anything that is not a positive finite number — means "not
     * known", and the window falls back to an eighth of the modulo, which is what
     * this class has always used. That fallback is a compromise this SDK can
     * afford and a file importer cannot: on a live link the host-clock recovery
     * in {@link _unwrap} is a second witness, whereas an SD file has no clock to
     * appeal to and the other Shimmer host APIs therefore disable the branch
     * outright when the rate is unknown. Pass the rate and the question does not
     * arise: the derived window is better in every case.
     *
     * Cheap and idempotent. Both clients call it once per stream, from the rate
     * the inquiry reported; calling it mid-stream is allowed and the next sample
     * is judged by the new window.
     */
    setSamplingRateHz(samplingRateHz: number | null): void;
    /**
     * Set the reorder window outright, in ticks, or `null` to go back to deriving
     * it from the sampling rate. `0` disables the branch.
     *
     * Clamped to an eighth of the counter's range, as a derived window is — see
     * {@link _recomputeReorderWindow}. {@link reorderWindowTicks} reports what is
     * actually in force.
     */
    setReorderWindowTicks(ticks: number | null): void;
    /** The reorder window in force, in counter ticks. */
    get reorderWindowTicks(): number;
    /**
     * True when the window in force is a reorder-scale one — derived from a known
     * rate, or set outright by the caller — rather than the rate-unknown
     * fallback.
     *
     * It decides whether a reorder is allowed to overrule the invalid-zero test
     * (see {@link _unwrap}). A window of a few sample periods can: a zero that
     * close to an origin really is ambiguous, and the cost of choosing wrong is
     * about 16 ms. An eighth of the modulo cannot: it is 64 s on the 24-bit
     * counter, and reading an unstamped record as a packet 64 s late would place
     * it 64 s early and call it valid, which is worse than either answer the rule
     * is choosing between.
     */
    private get _windowIsReorderScale();
    /** Explicit window, else the rate-derived one, else the legacy fallback. */
    private _recomputeReorderWindow;
    /** The counter width this timeline is unwrapping. */
    get timestampBits(): TimestampBits;
    /**
     * Change the counter width.
     *
     * A Shimmer3 client learns this from the firmware version during its
     * handshake, which happens after the timeline exists. Resets everything: a
     * wrap count means nothing against a different modulo, and an anchor is
     * bound to an unwrapped tick value that is about to start again.
     */
    setTimestampBits(bits: TimestampBits): void;
    /**
     * Start again: new stream, new counter origin.
     *
     * Any anchor is dropped rather than carried over. Between two streams the
     * counter has kept running, so an anchor bound to the old stream's unwrapped
     * origin says nothing about the new one, and a host re-reads the clock.
     */
    reset(): void;
    /**
     * Anchor against the device's real-world clock.
     *
     * @param rwcTicks  The 64-bit tick count `GET_RWC` returned.
     * @param hostMs    The host clock at the **midpoint** of the exchange —
     *   `(before + after) / 2` — which is the best single estimate of when the
     *   device composed its reply.
     * @param opts.rttMs  The exchange's round-trip time. Half of it is the
     *   uncertainty, and it is ignored for an aligned anchor, which does not
     *   depend on when the reply was composed.
     * @param opts.aligned  True when the stream timestamp is the low bits of this
     *   same counter — a Shimmer3R. False for a Shimmer3, whose counter and
     *   real-world clock differ by a stored offset the host cannot read.
     */
    anchorToRwc(rwcTicks: bigint, hostMs: number, opts: {
        rttMs?: number;
        aligned: boolean;
    }): void;
    /**
     * Anchor against the host's own clock, the Consensys method: the next sample
     * is taken to have happened now, and the device's counter carries time
     * forward from there.
     */
    anchorToHost(hostMs: number, opts?: {
        rttMs?: number;
    }): void;
    /** Drop any anchor and any standing request, leaving the unwrap running. */
    clearAnchor(): void;
    /**
     * True when this timeline has been told how to place samples on a wall clock
     * — whether or not a sample has arrived to bind it to yet.
     *
     * A client checks this before spending a round trip on the clock: one reading
     * serves every stream of a session.
     */
    get hasAnchorRequest(): boolean;
    /**
     * Unwrap one sample's counter value and, if anchored, place it on a wall
     * clock.
     *
     * @param raw    The counter value from the packet, wraps included.
     * @param hostMs The host clock when the packet arrived. Used only to recover
     *   wraps that went by unseen — see below — never to time the sample, which
     *   the device's own counter does far better.
     * @returns the sample's place on the timeline, or, for a packet whose counter
     *   field is an invalid `0x000000`, the previous sample's place with
     *   {@link StreamStamp.invalid} set and the timeline untouched.
     */
    stamp(raw: number, hostMs?: number): StreamStamp;
    /** Places an unwrapped tick value on the wall clock, if there is one. */
    private _describe;
    /** @returns the unwrapped tick value, or `null` when the sample is invalid. */
    private _unwrap;
    /**
     * How much the sensor's clock and this host's may have separated between a
     * clock reading and the sample that binds it.
     *
     * Zero for the aligned source, whose value does not depend on the age of the
     * reading. For the others it is the elapsed time at
     * {@link CLOCK_DRIFT_PPM_ASSUMED} — a stated assumption rather than a
     * measurement, which is why it is an uncertainty and not a correction. A
     * host that wants better should read the clock again.
     */
    private _staleAnchorDriftMs;
    /**
     * Turn a pending anchor into a resolved one, now that a sample's unwrapped
     * tick value is known to bind it to.
     */
    private _resolveAnchor;
    /**
     * What a host should show about this timeline.
     *
     * `source` reports what *will* place these samples as soon as one arrives,
     * not only what already has: a host wants to label its time axis when the
     * stream starts, not one packet later. {@link anchored} is the narrower
     * question of whether a sample has bound the anchor yet.
     */
    get state(): TimelineState;
    /** True once wall-clock time is available. */
    get anchored(): boolean;
}

/**
 * Pressure/temperature sensor identity, coefficient block sizes and the shapes
 * the compensation functions exchange.
 *
 * Four Bosch parts appear across the Shimmer3 family, and a host needs to know
 * which one is fitted before it can turn a raw reading into kPa: three of them
 * need their factory trim coefficients, and the fourth needs none because it
 * compensates on-chip.
 *
 * The firmware answers that question in-band. `GET_PRESSURE_CALIBRATION_COEFFICIENTS`
 * (0xA7) replies `[0xA6][1 + n][sensorId][coeffs × n]`, where the length byte
 * counts the id (`log-and-stream-common/Comms/shimmer_bt_uart.c:2064-2099`, ids
 * at `Comms/shimmer_bt_uart.h:297-300`). A BMP581 answers with the id and
 * nothing else, which is a success rather than a refusal — the firmware's own
 * comment says the id is sent in-band precisely so a host can tell it from an
 * older firmware's NACK.
 */
/** Which Bosch part is fitted. */
type PressureSensorKind = 'bmp180' | 'bmp280' | 'bmp390' | 'bmp581';
/**
 * `sensorId` byte in a `PRESSURE_CALIBRATION_COEFFICIENTS_RESPONSE`.
 * `Comms/shimmer_bt_uart.h:297-300`.
 */
declare const PRESSURE_SENSOR_ID: Readonly<Record<number, PressureSensorKind>>;
/** Inverse of {@link PRESSURE_SENSOR_ID}. */
declare const PRESSURE_SENSOR_ID_BY_KIND: Readonly<Record<PressureSensorKind, number>>;
/**
 * Coefficient bytes each part sends after the id byte.
 *
 * BMP180 22 and BMP280 24 (`Shimmer_Driver/BMP280_driver/bmp280.h:693,740`),
 * BMP390 21 (`BMP3_LEN_CALIB_DATA`, `Shimmer_Driver/BMP3/hal_bmp3.h:16`),
 * BMP581 **zero** — it streams pre-compensated values.
 */
declare const PRESSURE_COEFFICIENT_BYTES: Readonly<Record<PressureSensorKind, number>>;
/**
 * Largest payload a 0xA6 response can carry, after the length byte: the id plus
 * the biggest coefficient block (BMP280's 24). Used to bound the framer so a
 * corrupt length cannot make a reader wait for bytes that will never come.
 */
declare const PRESSURE_CALIBRATION_RESPONSE_MAX_PAYLOAD: number;
/** BMP180 trim coefficients (BST-BMP180-DS000 §3.4). */
interface Bmp180Coefficients {
    ac1: number;
    ac2: number;
    ac3: number;
    ac4: number;
    ac5: number;
    ac6: number;
    b1: number;
    b2: number;
    mb: number;
    mc: number;
    md: number;
}
/** BMP280 trim coefficients (BST-BMP280-DS001 §3.11.2). */
interface Bmp280Coefficients {
    digT1: number;
    digT2: number;
    digT3: number;
    digP1: number;
    digP2: number;
    digP3: number;
    digP4: number;
    digP5: number;
    digP6: number;
    digP7: number;
    digP8: number;
    digP9: number;
}
/**
 * BMP390 coefficients, already quantized — i.e. each register value divided by
 * its scale factor, the form Bosch's floating-point compensation consumes
 * directly (`BMP3_SensorAPI/bmp3.c` `parse_calib_data`).
 */
interface Bmp390Coefficients {
    parT1: number;
    parT2: number;
    parT3: number;
    parP1: number;
    parP2: number;
    parP3: number;
    parP4: number;
    parP5: number;
    parP6: number;
    parP7: number;
    parP8: number;
    parP9: number;
    parP10: number;
    parP11: number;
}
/** Coefficients for whichever part is fitted; `null` for a BMP581. */
type PressureCoefficients = Bmp180Coefficients | Bmp280Coefficients | Bmp390Coefficients | null;
/** What {@link parsePressureCalibrationResponse} hands back. */
interface PressureCalibration {
    /** Which part answered. */
    sensor: PressureSensorKind;
    /**
     * Parsed coefficients, or `null` when the part needs none (BMP581) **or**
     * when the block it sent was blank — all `0x00`, all `0xFF`, or the `0x01`
     * filler a Shimmer3 sends for the wrong legacy command (see
     * {@link parsePressureCalibrationResponse}).
     */
    coefficients: PressureCoefficients;
    /**
     * True when this SDK can convert this part's raw readings to kPa and °C.
     * A BMP581 is `true` with no coefficients; a BMP390 whose block was blank is
     * `false`, because a compensation run against zeros is not a measurement.
     */
    calibrated: boolean;
    /** The coefficient bytes exactly as received, for a host that wants them. */
    raw: Uint8Array;
}
/** Compensated output, in the units this SDK emits. */
interface CompensatedPressure {
    /** Pressure in kilopascals. */
    pressureKPa: number;
    /** Temperature in degrees Celsius. */
    temperatureC: number;
}

/**
 * Kinematic (accel/gyro/mag) calibration math and the 21-byte calibration
 * parameter block codec.
 *
 * Pure, dependency-free port of the Shimmer Java driver:
 *   com.shimmerresearch.driver.calibration.CalibDetailsKinematic
 *     (parseCalParamByteArray / generateCalParamByteArray / scale factors)
 *   com.shimmerresearch.driver.calibration.UtilCalibration
 *     (calibrateInertialSensorData / matrixInverse3x3 — the efficient method)
 *
 * Calibration equation (Ferraris, Grimaldi & Parvis 1995), UtilCalibration §14-23:
 *
 *     C = R⁻¹ · K⁻¹ · (U − B)
 *
 * where C = calibrated vector, U = uncalibrated (raw) vector, B = offset,
 * R = alignment matrix, K = diagonal sensitivity matrix. The driver's
 * "efficient method" precomputes M = inv(R)·inv(K) once per calibration set and
 * then evaluates C = M · (U − B) per sample — this module does the same.
 */
/** A parsed/instantiated kinematic calibration set with precomputed matrix M. */
interface KinematicCalibration {
    /** Offset vector B (raw ADC counts), per axis. */
    offset: [number, number, number];
    /** Diagonal sensitivity K (counts per physical unit), per axis. */
    sensitivity: [number, number, number];
    /** Alignment matrix R, row-major 3x3 (length 9). */
    alignment: number[];
    /**
     * Precomputed M = inv(R)·inv(K), row-major 3x3 (length 9). Applied as
     * C = M·(U − B) by {@link calibrateVector3}.
     */
    m: number[];
}
/**
 * Invert a 3x3 matrix (row-major, length 9) via the adjugate/determinant.
 * Ported verbatim from UtilCalibration.matrixInverse3x3 (:133-162). Returns
 * `null` when the matrix is singular (determinant 0).
 */
declare function matrixInverse3x3(m: readonly number[]): number[] | null;
/** Multiply two 3x3 row-major matrices (length 9 each). */
declare function matrixMultiply3x3(x: readonly number[], y: readonly number[]): number[];
/**
 * Build a {@link KinematicCalibration} from offset/sensitivity/alignment,
 * precomputing M = inv(alignment)·inv(diag(sensitivity)) exactly as the Java
 * efficient path does (UtilCalibration.calibrateInertialSensorData :78 with
 * CalibArraysKinematic's cached matrixMultiplication(inv(AM), inv(SM))).
 *
 * A singular alignment or a zero sensitivity axis falls back to an identity M
 * component so calibration never throws — matching the driver's tolerance of a
 * degenerate default (it would emit NaN there rather than crash).
 */
declare function makeKinematicCalibration(offset: readonly [number, number, number], sensitivity: readonly [number, number, number], alignment: readonly number[]): KinematicCalibration;
/**
 * Apply a calibration set to one raw tri-axial sample:
 *
 *     C = M · (U − B)
 *
 * with M = inv(R)·inv(K) precomputed in {@link KinematicCalibration.m}.
 */
declare function calibrateVector3(raw: readonly [number, number, number], cal: KinematicCalibration): [number, number, number];
/** Options for {@link parseKinematicCalibBlock}. */
interface ParseKinematicOptions {
    /**
     * Sensitivity scale factor (CALIBRATION_SCALE_FACTOR). The stored sensitivity
     * i16s are divided by this. 100 for gyro (CalibDetailsKinematic gyro sets
     * mSensitivityScaleFactor = ONE_HUNDRED), 1 for accel/mag. Alignment is always
     * divided by 100; offset is never scaled.
     */
    sensitivityScale?: number;
}
/**
 * Parse a 21-byte kinematic calibration parameter block.
 *
 * Layout (CalibDetailsKinematic.parseCalParamByteArray :250-280, decoded with
 * UtilParseData.formatDataPacketReverse which is BIG-ENDIAN):
 *   bytes 0..5   : 3 × i16 big-endian offset  (x, y, z)
 *   bytes 6..11  : 3 × i16 big-endian sensitivity (x, y, z), ÷ sensitivityScale
 *   bytes 12..20 : 9 × i8 alignment, row-major, ÷ 100
 *
 * An all-0xFF or all-0x00 block means "no calibration stored"
 * (UtilShimmer.isAllFF / isAllZeros) and yields `null` so the caller keeps its
 * default.
 */
declare function parseKinematicCalibBlock(bytes: Uint8Array, opts?: ParseKinematicOptions): KinematicCalibration | null;
/**
 * Serialize offset/sensitivity/alignment back into a 21-byte block, inverse of
 * {@link parseKinematicCalibBlock}. Ported from
 * CalibDetailsKinematic.generateCalParamByteArray (:292-327): sensitivity is
 * rounded after ×sensitivityScale, alignment rounded after ×100, offset stored
 * as-is; all as big-endian i16 (offset, sensitivity) and i8 (alignment).
 *
 * Java truncates the offset with an `(int)` cast (`(int)offsetVector[i][0]`),
 * NOT Math.round — a fractional offset drops its fractional part toward zero.
 * We use Math.trunc to match that oracle behaviour exactly. Sensitivity and
 * alignment are Math.round'd before their `(int)` cast in Java, so they keep
 * Math.round here.
 */
declare function generateKinematicCalibBlock(offset: readonly [number, number, number], sensitivity: readonly [number, number, number], alignment: readonly number[], opts?: ParseKinematicOptions): Uint8Array;

/**
 * Hard-coded default kinematic calibration matrices, ported from the Shimmer
 * Java driver's per-sensor default constants. These are the already-scaled real
 * values (e.g. gyro sensitivity 131, not 13100) the driver instantiates each
 * CalibDetailsKinematic with when no per-device calibration is available.
 *
 * Sources (all READ-ONLY oracle):
 *   Shimmer3 low-noise accel  : SensorKionixKXRB52042 (:38-55)
 *   Shimmer3 wide-range accel + mag (old IMU) : SensorLSM303DLHC (:79-183, :325-358)
 *   Shimmer3 wide-range accel + mag (new IMU) : SensorLSM303AH (:41-89, :174-206)
 *   Shimmer3 gyro (MPU9x50)   : SensorMPU9X50 (:121-158, gyro scale ×100)
 *   Shimmer3R LN accel + gyro : SensorLSM6DSV (:53-165, gyro scale ×100)
 *   Shimmer3R WR accel        : SensorLIS2DW12 (:124-160)
 *   Shimmer3R mag             : SensorLIS2MDL (:58-66)
 *   Shimmer3R alt (high-g)    : SensorADXL371 (:113-124)
 *   Shimmer3R alt mag         : SensorLIS3MDL (:59-89)
 *
 * NB: alignment matrices below are written row-major; the values are the true
 * ±1/0 alignment entries (the driver stores them ×100 on the wire — see
 * generateKinematicCalibBlock — but keeps the real values in these constants).
 */

/** IMU sensor family selected from HW version + new-IMU detection. */
type ImuFamily = 'shimmer3-old' | 'shimmer3-new' | 'shimmer3r';
/** Inertial channel group. */
type InertialGroup = 'lnAccel' | 'wrAccel' | 'gyro' | 'mag' | 'altAccel' | 'altMag';
/**
 * Emitted unit strings — exact Java strings (Configuration.java :162-164).
 *
 * Kept as its own name because callers index it by channel group; the strings
 * themselves come from {@link CHANNEL_UNITS}, which is the whole vocabulary.
 */
declare const INERTIAL_UNITS: Readonly<{
    readonly accel: "m/(s^2)";
    readonly gyro: "deg/s";
    readonly mag: "local_flux";
}>;
/** Default calibration info for one channel group of one family. */
interface GroupDefaults {
    /** Emitted unit string. */
    unit: string;
    /** Sensitivity scale factor for parsing a device block of this group (gyro=100). */
    sensitivityScale: number;
    /** Default calibration keyed by hardware range value. */
    byRange: Readonly<Record<number, KinematicCalibration>>;
    /** Range value to fall back to when the active range is unknown/unmapped. */
    fallbackRange: number;
}
/** Return the default group table for a family, or null if the group is absent. */
declare function getGroupDefaults(family: ImuFamily, group: InertialGroup): GroupDefaults | null;
/**
 * Select the default {@link KinematicCalibration} for a family/group/range.
 * Falls back to the group's `fallbackRange` when the range value has no entry.
 * Returns `null` when the family has no such group.
 */
declare function getDefaultCalibration(family: ImuFamily, group: InertialGroup, range: number): {
    calibration: KinematicCalibration;
    unit: string;
    sensitivityScale: number;
} | null;

/**
 * Gyro on-the-fly offset calibration.
 *
 * Port of the Shimmer Java driver's
 *   com.shimmerresearch.algorithms.gyroOnTheFlyCal.GyroOnTheFlyCalModule
 *   com.shimmerresearch.algorithms.gyroOnTheFlyCal.OnTheFlyGyroOffsetCal
 * which Consensys runs whenever derived-sensor bit 29 (`GYRO_ON_THE_FLY_CAL`)
 * is set in the configuration (InfoMem over Bluetooth, the header on SD).
 *
 * While the sensor lies still it re-estimates the gyro offset. Every sample's
 * calibrated and raw triples go into a sliding window of round(fs) samples;
 * once the window is full and every calibrated axis has a standard deviation
 * under 1.2 deg/s, the mean of the raw window becomes the gyro offset
 * (`CalibDetailsKinematic.updateCurrentOffsetVector`), from the next sample on.
 *
 * The arithmetic is Apache Commons Math 2.2's — `Mean.evaluate` with its
 * correction pass, and the bias-corrected `Variance` — because that is what
 * makes the result bit-exact with Java. It is checked against the Java driver's
 * own output on two Bluetooth recordings, and against what Consensys stored for
 * an SD file (`tests/calibration/gyro-on-the-fly.test.ts`).
 */

/** Derived-sensor bit 29: `DerivedSensorsBitMask.GYRO_ON_THE_FLY_CAL`. */
declare const DERIVED_GYRO_ON_THE_FLY_CAL: bigint;
/** `OnTheFlyGyroOffsetCal.DEFAULT_THRESHOLD`, in deg/s. */
declare const GYRO_ON_THE_FLY_THRESHOLD_DPS = 1.2;
/** Whether a derived-sensors bitmap has the on-the-fly calibration enabled. */
declare function isGyroOnTheFlyEnabled(derivedSensors: bigint | number): boolean;
/**
 * The window length for a sampling rate: `(int) Math.round(fs)`, so halves
 * round up (`OnTheFlyGyroOffsetCal.setBufferSizeFromSamplingRate`). Zero for a
 * rate that is not known.
 */
declare function gyroOnTheFlyWindow(samplingRateHz: number): number;
type Triple = [number, number, number];
/**
 * The on-the-fly estimator for one device, plus the offsets it has estimated.
 *
 * Java writes an estimate into the calibration object in force
 * (`getCurrentCalibDetailsGyro()`, the one for the configured range), so it
 * lives exactly as long as that object does: a range change moves to another
 * object with its own offset, and re-reading the calibration replaces the
 * objects and with them every estimate. The offsets here are keyed the same
 * way — by the {@link KinematicCalibration} the estimate was made against —
 * which gives the same lifetimes without mutating a shared default.
 */
declare class GyroOnTheFlyCal {
    private _window;
    private readonly _cal;
    private readonly _raw;
    private _offsets;
    private _updates;
    private _lastOffset;
    /** Samples in the window, or 0 before a sampling rate is known. */
    get windowSamples(): number;
    /** How many times an estimate has replaced the offset. */
    get updates(): number;
    /** The most recent estimate, or `null` before the first. */
    get lastOffset(): Readonly<Triple> | null;
    /**
     * Size the window from the sampling rate. Values already in it are kept,
     * oldest first to go if it shrinks, as `DescriptiveStatistics.setWindowSize`
     * does. Java does this when streaming starts (`initializeAlgorithms`) and
     * when the rate changes.
     */
    setSamplingRate(samplingRateHz: number): void;
    /** Empty the window and forget every estimate: a new SD file, a new device. */
    reset(): void;
    /**
     * The calibration to apply to the next sample: `base` with the estimated
     * offset in place of its own, once there is an estimate for it.
     */
    calibrationFor(base: KinematicCalibration): KinematicCalibration;
    /** Whether an estimate is in force for `base`. */
    isActiveFor(base: KinematicCalibration): boolean;
    /**
     * Feed one sample (`updateGyroOnTheFlyGyroOVCal`): its calibrated triple and
     * the raw triple it came from. When the window is full and still, the raw
     * mean becomes the offset for `base` and is returned; otherwise `null`.
     */
    update(base: KinematicCalibration, cal: readonly [number, number, number], raw: readonly [number, number, number]): Readonly<Triple> | null;
}
/** What a client or decoder reports about the on-the-fly calibration. */
interface GyroOnTheFlyInfo {
    /** Derived-sensor bit 29 is set, so the offset is being re-estimated. */
    enabled: boolean;
    /** An estimate is replacing the stored offset of the calibration in force. */
    active: boolean;
    /** Window length in samples, round(fs); 0 before the rate is known. */
    windowSamples: number;
    /** Per-axis standard deviation under which the window counts as still. */
    thresholdDps: number;
    /** How many times an estimate has replaced the offset. */
    updates: number;
    /** The most recent estimated offset, in raw counts, or `null`. */
    offset: [number, number, number] | null;
}

/**
 * Streaming-path inertial calibration.
 *
 * Applies kinematic calibration to the inertial channels of a decoded
 * {@link ObjectCluster}, adding a `'cal'` field per axis (unit m/(s^2) | deg/s |
 * local_flux) alongside the existing `'raw'` field — exactly how the streaming
 * clients already emit GSR (raw + calibrated). Calibration is chosen per group:
 * a device calibration fetched via `readCalibration()` (source-priority ladder)
 * wins, otherwise the range-selected default is used.
 */

/** Per-group hardware ranges tracked by a streaming client. */
interface StreamingImuRanges {
    lnAccel: number;
    wrAccel: number;
    gyro: number;
    mag: number;
    altAccel: number;
    altMag: number;
}

/**
 * Per-channel streaming calibration: one registry, both clients.
 *
 * Every channel a Shimmer3 or Shimmer3R can stream gets a calibrated value
 * with a unit here, so a host can plot and record engineering units for all of
 * them rather than for the inertial triples and GSR alone.
 *
 * **What the device calibrates, and what it does not.** Only the kinematic
 * sensors carry per-device calibration: the firmware seeds exactly those
 * (`Calibration/shimmer_calibration.c` `ShimCalib_defaultAll`) and
 * `ShimCalib_findLength` answers zero for every other sensor id. Battery, the
 * ADC lines, PPG, GSR, the bridge amplifier and both ExG chips have no stored
 * parameters at all — a host converts them with fixed formulas, and this module
 * is that. Pressure sits between the two: nothing per-device is stored, but the
 * part's own factory trim has to be fetched once
 * (`Shimmer3RClient.readPressureCalibration()`).
 *
 * **The ADC reference is 3.0 V at 12 bits, on both generations.** On a
 * Shimmer3R every analog path right-aligns a 12-bit result and converts against
 * `VREF_EXTERNAL_SUPPLY_MV` = 3000: the ADS7028 packer masks with `0x0FFF`
 * (`Core/Src/spi.c:1415-1419`), the driver's own conversion is
 * `adcValue * 3000 / 4095`
 * (`Shimmer_Driver/ADS7028_38/hal_ads7028_38.c:614`), and the STM32's ADC runs
 * at `ADC_RESOLUTION_12B`. The Java driver's `u14` type string for these
 * channels describes no shipping firmware path — the only 14-bit resolution in
 * the platform code is under `SHIMMER4_SDK` — so dividing by 16383 would report
 * values four times too small.
 */

/** ADC reference, in volts. `Shimmer_Driver/hal_Board.h` `VREF_EXTERNAL_SUPPLY_MV`. */
declare const ADC_VREF_VOLTS = 3;
/** ADC resolution in bits, both generations. */
declare const ADC_BITS = 12;
/**
 * The battery input's resistive divider.
 *
 * The firmware's own conversions are `((raw * 3000) >> 12) * 2` on Shimmer3 and
 * `raw * 3000 / 4095 * 2` on Shimmer3R (`Shimmer_Driver/hal_adc.c`,
 * `saveBatteryVoltageAndUpdateStatus`), and the Java driver's live path also
 * doubles (`ShimmerObject.java:1343`). Java's `SensorBattVoltage` class instead
 * carries 1.988; the firmware's figure wins, and the two differ by 0.6%.
 */
declare const BATTERY_DIVIDER_RATIO = 2;
/** Everything {@link calibrateStreamFrame} needs from the client. */
interface StreamCalibrationState {
    /** Which generation's channel names this frame carries. */
    generation: ShimmerGeneration;
    /** Which IMU family's default calibrations apply. */
    family: ImuFamily;
    /** The configured hardware range per inertial group. */
    ranges: StreamingImuRanges;
    /** Per-device kinematic calibration, where the host has read any. */
    device?: Partial<Record<InertialGroup, KinematicCalibration>>;
    /** Whether to calibrate the inertial groups at all. */
    emitInertial: boolean;
    /** The gyro on-the-fly offset estimator, or `null` when bit 29 is clear. */
    gyroOnTheFly?: GyroOnTheFlyCal | null;
    /** The configured GSR range: 0-3 fixed, 4 auto. */
    gsrRange: number;
    /** Both ExG chips' register banks, or `null` when the host has not read them. */
    exg: ExgBanks | null;
    /** The fitted pressure part's calibration, or `null` when unread/unavailable. */
    pressure: PressureCalibration | null;
    /** Configured pressure oversampling, 0-3. Only the BMP180 uses it. */
    pressureOversampling: number;
}
interface ScalarCalibrator {
    unit: string;
    calibrate(raw: number, state: StreamCalibrationState): number;
}
/**
 * Every channel whose calibration is a function of one raw value, keyed by the
 * name the stream decoder emits.
 *
 * Both generations' names appear: the ADC block's ids are reused with different
 * meanings on the two platforms (`EXT_EXP_ADC_A7` on a Shimmer3 is `EXT_ADC_0`
 * on a Shimmer3R), and the numbers are identical either way, so a name-keyed
 * table serves both without a generation branch.
 *
 * Absent by design: the six inertial triples and GSR (whole-group
 * calibrations, below), `PRESSURE`/`TEMPERATURE` (a pair, and needing the
 * fetched coefficients), and `TIMESTAMP` (a clock, handled by the client).
 */
declare const SCALAR_CALIBRATORS: Readonly<Record<string, ScalarCalibrator>>;
/**
 * `'Timestamp_Unix'` — Unix milliseconds per sample.
 *
 * Only present when the client's timeline has an anchor. The name is the one
 * Consensys writes into its own exports, so a recording from either tool
 * describes wall-clock time under the same header.
 */
declare const UNIX_TIMESTAMP_NAME = "Timestamp_Unix";
/** `'PRESSURE'`, in kPa once compensated. */
declare const PRESSURE_NAME = "PRESSURE";
/** `'TEMPERATURE'`, in °C once compensated. */
declare const TEMPERATURE_NAME = "TEMPERATURE";
/**
 * Add a calibrated (`'cal'`) field, with a unit, for every channel in `oc` this
 * SDK can convert.
 *
 * Purely additive: the raw fields are left exactly as the decoder wrote them,
 * so a host can plot either and a CSV can carry both. A channel this SDK has no
 * conversion for keeps its raw field alone rather than gaining a `'cal'` field
 * that is the same number — which would claim a calibration that does not
 * exist.
 */
declare function calibrateStreamFrame(oc: ObjectCluster, state: StreamCalibrationState): void;
/** Where an inertial group's calibration came from. */
type StreamCalibrationSource = 'radio-dump' | 'bt-command' | 'default';
/** Where the ExG conversion's gain and reference came from. */
type ExgCalibrationSource = 'device' | 'infomem' | 'default';
/**
 * What a client is calibrating each streamed channel against.
 *
 * Field names follow `SdLogChannelCalibrationInfo` so a host can report the
 * provenance of live and logged data the same way.
 */
interface StreamCalibrationInfo {
    /** Per inertial group: the configured range, and whose numbers are in force. */
    inertial: Partial<Record<InertialGroup, {
        range: number;
        source: StreamCalibrationSource;
        usingDefaultCalibration: boolean;
        unit: string;
        /**
         * True when the calibration in force is a Shimmer3's pre-2025 KXTC9-2050
         * default record (offset 2253, sensitivity 92), which reads about 17 %
         * high (DEV-1528). Low-noise accel on a Shimmer3 only; false elsewhere.
         * The record stays in force: this only says so, for a host to show.
         * See `isStaleKxtc9DefaultCalibration`.
         */
        staleDefault: boolean;
    }>>;
    /**
     * The gyro on-the-fly offset calibration (derived-sensor bit 29): whether it
     * is enabled, and whether an estimate is replacing the offset of the gyro
     * calibration in force.
     */
    gyroOnTheFly: GyroOnTheFlyInfo;
    gsr: {
        range: number;
    };
    exg: {
        source: ExgCalibrationSource;
        chip1: {
            vrefVolts: number;
            gainCh1: number;
            gainCh2: number;
        };
        chip2: {
            vrefVolts: number;
            gainCh1: number;
            gainCh2: number;
        };
    };
    pressure: {
        /** The fitted part, or `null` when the host has not asked. */
        sensor: string | null;
        /** Whether PRESSURE/TEMPERATURE are being converted at all. */
        calibrated: boolean;
        oversampling: number;
    };
    adc: {
        vrefVolts: number;
        bits: number;
    };
}

/**
 * BMP180 — coefficient parsing and Bosch's integer compensation, in floating
 * point.
 *
 * Ported from the Java driver's `CalibDetailsBmp180.parseCalParamByteArray`
 * (:44-66) and `calibratePressureSensorData` (:93-124), which is itself the
 * datasheet's algorithm (BST-BMP180-DS000 §3.5) with the integer divisions left
 * as real divisions. The firmware does not implement any of this: it relays the
 * chip's trim registers and its raw readings untouched.
 *
 * The oversampling setting is part of the pressure maths, not a scale applied
 * afterwards — it appears twice, as `1 << oss` and `50000 >> oss` — which is why
 * {@link compensateBmp180} takes it as an argument rather than letting a caller
 * pre-scale.
 */

/**
 * Parse the 22-byte BMP180 trim block.
 *
 * Byte order is **big-endian per coefficient** — byte 0 is the MSB of `AC1`.
 * `AC4`, `AC5` and `AC6` are unsigned; the other eight are signed.
 *
 * @returns the coefficients, or `null` when the block carries nothing (see
 *   {@link parsePressureCalibrationResponse} for which fill patterns count).
 */
declare function parseBmp180Coefficients(bytes: Uint8Array): Bmp180Coefficients | null;
/**
 * Compensate one BMP180 sample.
 *
 * @param rawPressure    The 24-bit `BMP_PRESSURE` channel value, **unshifted**.
 *   The chip left-aligns its result by `8 - oss` bits and the datasheet's `UP`
 *   is the right-aligned value, so this function performs that shift itself
 *   (Java does it one layer up, `SensorBMP180.java:509`).
 * @param rawTemperature The 16-bit `BMP_TEMPERATURE` channel value.
 * @param c              Trim coefficients from {@link parseBmp180Coefficients}.
 * @param oversampling   The configured oversampling setting, 0-3.
 */
declare function compensateBmp180(rawPressure: number, rawTemperature: number, c: Bmp180Coefficients, oversampling: number): CompensatedPressure;

/**
 * BMP280 — coefficient parsing and Bosch's floating-point compensation.
 *
 * Ported from the Java driver's `CalibDetailsBmp280.parseCalParamByteArray`
 * (:56-81) and `calibratePressureSensorData` (:117-146), which is the
 * datasheet's `bmp280_compensate_T_double` / `_P_double` (BST-BMP280-DS001
 * §8.2).
 *
 * The raw shifts are the part that catches people. The datasheet's `adc_T` and
 * `adc_P` are **20-bit** values, but the Shimmer3 packet carries temperature in
 * 2 bytes and pressure in 3 — the chip's XLSB register never reaches the host.
 * So temperature has to be shifted up by 4 and pressure down by 4 before the
 * algorithm sees them, which is what `SensorBMP280.java:414-415` does and what
 * {@link compensateBmp280} does here.
 */

/**
 * Parse the 24-byte BMP280 trim block.
 *
 * Byte order is **little-endian per coefficient**, the opposite of BMP180's
 * block. `digT1` and `digP1` are unsigned; the other ten are signed.
 */
declare function parseBmp280Coefficients(bytes: Uint8Array): Bmp280Coefficients | null;
/**
 * Compensate one BMP280 sample.
 *
 * @param rawPressure    The 24-bit `BMP_PRESSURE` channel value, unshifted.
 * @param rawTemperature The 16-bit `BMP_TEMPERATURE` channel value, unshifted.
 * @param c              Trim coefficients from {@link parseBmp280Coefficients}.
 */
declare function compensateBmp280(rawPressure: number, rawTemperature: number, c: Bmp280Coefficients): CompensatedPressure;

/**
 * BMP390 — coefficient parsing and Bosch's floating-point compensation.
 *
 * Ported from the Bosch Sensor API bundled with the firmware
 * (`Shimmer_Driver/BMP3/BMP3_SensorAPI/bmp3.c`: `parse_calib_data` :2371-2425,
 * and the `BMP3_FLOAT_COMPENSATION` arms of `compensate_temperature` /
 * `compensate_pressure`), cross-checked against the Java driver's
 * `CalibDetailsBmp390` (:109-268), which is the same algorithm.
 *
 * **Two coefficient types follow Bosch rather than Java.** Java reads `par_T1`
 * and `par_T2` through `(short)`, i.e. signed
 * (`CalibDetailsBmp390.java:210,214`), where Bosch declares both `uint16_t`
 * (`bmp3_defs.h:566-567`). A real `par_T1` is well above 32767 — it is a
 * scaled-up reference temperature — so the Java cast turns it negative and the
 * reported temperature is wrong by hundreds of degrees. This port uses the
 * Bosch types.
 *
 * The clamps are Bosch's too: −40…85 °C and 30…125 kPa
 * (`bmp3_defs.h:318-325`). They are wide enough that hitting one means the
 * input was not a real reading.
 */

/**
 * Parse the 21-byte BMP390 trim block into Bosch's quantized form — each
 * register value already divided by its scale factor, which is what
 * {@link compensateBmp390} consumes.
 *
 * Byte order is little-endian per coefficient.
 */
declare function parseBmp390Coefficients(bytes: Uint8Array): Bmp390Coefficients | null;
/**
 * Compensate one BMP390 sample.
 *
 * Both raw values are the 24-bit channel values as streamed; the BMP390 needs
 * no pre-shift, unlike the BMP180 and BMP280.
 */
declare function compensateBmp390(rawPressure: number, rawTemperature: number, c: Bmp390Coefficients): CompensatedPressure;

/**
 * BMP581 — no coefficients, two fixed scale factors.
 *
 * The BMP581 compensates on-chip, so the firmware relays its output registers
 * verbatim and there is nothing per-device to read: the 0xA7 reply carries the
 * sensor id and no coefficient bytes at all
 * (`log-and-stream-common/Comms/shimmer_bt_uart.c:2067-2077`).
 *
 * Scale factors and signedness are the Bosch driver's
 * (`Shimmer_Driver/BMP5/BMP5_SensorAPI/bmp5.c:682-720`): pressure is an
 * **unsigned** 24-bit value over 64 for pascals, temperature a **signed**
 * 24-bit value over 65536 for degrees Celsius. The Java driver used the
 * temperature unsigned until DEV-1102, so Consensys exports read ~255 °C for
 * anything below 0 °C; it now sign-extends in `CalibDetailsBmp581.signExtend24`.
 */

/**
 * Scale one BMP581 sample.
 *
 * @param rawPressure    Unsigned 24-bit pressure register value.
 * @param rawTemperature 24-bit temperature register value, two's complement.
 */
declare function compensateBmp581(rawPressure: number, rawTemperature: number): CompensatedPressure;

/**
 * `PRESSURE_CALIBRATION_COEFFICIENTS_RESPONSE` (0xA6) payload parsing.
 */

/**
 * Parse a 0xA6 payload — `[sensorId][coeffs…]`, i.e. everything after the
 * opcode and its length byte.
 *
 * @throws RangeError when the payload is empty, the sensor id is not one of the
 *   four the firmware can report, or the block is not the length that part
 *   sends. All three mean the bytes are not what they claim to be, and a
 *   silently accepted short block would be compensated against whatever
 *   followed it in memory.
 */
declare function parsePressureCalibrationResponse(payload: Uint8Array): PressureCalibration;

/**
 * One entry point for "turn these two raw channel values into kPa and °C".
 */

/**
 * Compensate one pressure/temperature pair.
 *
 * @param calibration  What {@link parsePressureCalibrationResponse} returned,
 *   or `null` when the host never read it (or the firmware refused).
 * @param rawPressure    The `PRESSURE` channel value for this frame.
 * @param rawTemperature The `TEMPERATURE` channel value for this frame.
 * @param oversampling   The configured pressure oversampling, 0-3. Only the
 *   BMP180 uses it; the others ignore it.
 * @returns the compensated pair, or `null` when there is nothing to compensate
 *   with — no calibration read, a blank coefficient block, or a part whose
 *   coefficients this SDK could not parse. `null` is the honest answer and
 *   callers treat it as one: the channels stay raw-only for that frame rather
 *   than carrying a number derived from zeros.
 */
declare function compensatePressure(calibration: PressureCalibration | null, rawPressure: number, rawTemperature: number, oversampling?: number): CompensatedPressure | null;

/**
 * Which pressure part a Shimmer3R carries, when the sensor will not say.
 *
 * The in-band answer is the 0xA7 reply's sensor id (see `./types.ts`), but two
 * places have no such reply to read. An SD-log file from before
 * LogAndStream_Shimmer3R v1.01.018 carries no sensor id at all — for a BMP581
 * the firmware simply leaves the header's calibration region unwritten
 * (`SDCard/shimmer_sd_header.c:209-215`); later files record it in header byte
 * 224 (DEV-1123, `sdlog/header.ts`) — and a LogAndStream_Shimmer3R v1.01.006
 * NACKs 0xA7 on a BMP581. Both fall back to the rule the firmware itself uses
 * when the chip id cannot be read: the board's SR number.
 */

/** The first firmware that drives a BMP581: LogAndStream_Shimmer3R v1.01.006. */
declare const BMP581_MIN_FIRMWARE: Readonly<{
    readonly major: 1;
    readonly minor: 1;
    readonly internal: 6;
}>;
/** What {@link isBmp581PresentPerSrNumber} needs to know about the sensor. */
interface Bmp581DetectionContext {
    /** Hardware id: 10 for a Shimmer3R. */
    hardwareVersion: number;
    /** Firmware id: 3 for LogAndStream. */
    firmwareId: number;
    firmwareVersion: {
        major: number;
        minor: number;
        internal: number;
    };
    /** The daughter-card id page, or null when it was not read or not stored. */
    board: ShimmerSrBoard | null | undefined;
}
/**
 * True when a sensor should be assumed to carry a BMP581 rather than a BMP390.
 *
 * All three must hold:
 * - the hardware is a Shimmer3R — the firmware rule is Shimmer3R-only, and a
 *   daughter card can be moved onto a Shimmer3 host;
 * - the firmware is LogAndStream {@link BMP581_MIN_FIRMWARE} or later — older
 *   firmware has no BMP581 support, so its data is never BMP581 output;
 * - the board's SR number is in one of the windows in the firmware's
 *   `ShimBrd_isBmp581PresentPerSrNumber()`, where `>=` compares the rev first
 *   and then the special rev.
 *
 * The hardware and SR-number checks mirror the firmware exactly; the firmware
 * version check is the host's own addition, as it is in the Java driver
 * (`ShimmerObject.isSupportedBmp581`). Prefer the 0xA7 sensor id whenever the
 * sensor gives one: this is the fallback for when it cannot.
 */
declare function isBmp581PresentPerSrNumber(ctx: Bmp581DetectionContext): boolean;

/**
 * Decoded STATUS_RESPONSE payload: what the sensor is doing right now.
 *
 * The firmware sends this both on request (GET_STATUS_COMMAND) and unprompted
 * whenever one of these conditions changes, so it is the device's own account of
 * its state rather than anything the host has inferred.
 */
interface Shimmer3DeviceStatus {
    /** Sitting in a dock or base (its charger is connected). */
    docked: boolean;
    /** Sampling sensors — for a stream, an SD recording, or both. */
    sensing: boolean;
    /** The real-world clock has been set since the sensor last lost power. */
    rtcSet: boolean;
    /** Writing samples to the SD card. */
    sdLogging: boolean;
    /** Sending samples over the Bluetooth link. */
    streaming: boolean;
    /** An SD card is inserted. */
    sdPresent: boolean;
    /** The firmware could not open or write its SD file. */
    sdError: boolean;
    /** The red LED is lit (the firmware's own toggle-LED command state). */
    redLedOn: boolean;
    /**
     * USB plugged in — Shimmer3R only, from LogAndStream v1.00.024. `null` on a
     * Shimmer3, and on Shimmer3R firmware before v1.00.024, which omit the second
     * status byte entirely rather than sending a zero, so "unknown" and
     * "unplugged" stay distinguishable. See {@link statusPayloadBytesFor}.
     */
    usbPluggedIn: boolean | null;
    /**
     * Audio is being captured for the current log: status byte 1 bit 1, Shimmer3R
     * firmware with DEV-99 audio recording (log-and-stream-common
     * `docs/SHIMMER3R_AUDIO.md` §5). `null` where the second byte is absent.
     *
     * Firmware before DEV-99 sends 0 in this bit, so a `false` is the device's
     * word only where `Shimmer3RClient.supportsAudio` said yes.
     */
    audioRecording: boolean | null;
    /**
     * This session's audio failed or was degraded: status byte 1 bit 2, the same
     * firmware. It stays set after logging stops, until the next session starts;
     * `Shimmer3RClient.getAudioStatus` says which fault. `null` where the second
     * byte is absent, and gated as {@link audioRecording} is.
     */
    audioFault: boolean | null;
    /** The status bytes as received, for logging. */
    raw: Uint8Array;
}
/**
 * Decode the status bytes of a STATUS_RESPONSE.
 *
 * Takes the payload ONLY — the bytes after `[0x8A][0x71]`. It cannot be lenient
 * about a leading header the way `parseShimmer3DeviceVersionResponse` is,
 * because a status byte of 0x8A is a perfectly ordinary reading (red LED + SD
 * logging + sensing), so there is nothing to test a header against.
 *
 * Bit assignment from `ShimBt_assembleStatusBytes`
 * (log-and-stream-common `Comms/shimmer_bt_uart.c:2920-2932`): bit 7
 * toggleLedRedCmd, 6 sdBadFile, 5 sdInserted, 4 btStreaming, 3 sdLogging,
 * 2 RTC set, 1 sensing, 0 docked.
 *
 * The second byte exists only under `#if defined(SHIMMER3R)`, so
 * `STATUS_BYTE_COUNT` is 2 on a Shimmer3R and 1 on a Shimmer3
 * (`Comms/shimmer_bt_uart.h:259-263`), and only from LogAndStream_Shimmer3R
 * v1.00.024 — hence the nullable fields rather than plain booleans. Which
 * width a given device sends is {@link statusPayloadBytesFor}'s question; this
 * decodes whatever it is handed. Its bit 0 is usbPluggedIn, and from DEV-99
 * bits 1 and 2 are audio recording and audio fault
 * (`shimmerStatus.usbPluggedIn | ShimAudio_statusBits()`). Bit 0 alone is
 * USB: reading the whole byte as USB, as this did before DEV-99, reports a
 * unit recording audio on battery as plugged in.
 */
declare function parseShimmer3StatusBytes(bytes: Uint8Array): Shimmer3DeviceStatus;
/**
 * The first Shimmer3R firmware that sends a second status byte: LogAndStream
 * v1.00.024 (4 June 2025).
 *
 * The byte came with log-and-stream-common 8377afc (DEV-307), which turned
 * `ShimBt_assembleStatusByte` into `ShimBt_assembleStatusBytes` and appended
 * `usbPluggedIn` under `#if defined(SHIMMER3R)`. v1.00.024 is the first tag to
 * pin it. Every release before it sends one byte, both as the GET_STATUS reply
 * and as the push: v0.00.002 to v1.00.017 build it inline in
 * `S3R_Production/Shimmer_Driver/Bluetooth/shimmer_bt_comms.c` (`:1978-1987` at
 * v1.00.017), and v1.00.019 to v1.00.023 in log-and-stream-common's
 * `ShimBt_assembleStatusByte`.
 *
 * `STATUS_BYTE_COUNT` is not the boundary, though the name suggests it. It
 * arrived with DEV-621 in v1.00.050, as a tidy of the count v1.00.024 already
 * returned, in the same change that enlarged the push's buffer: an ACK prefix,
 * two status bytes and a 2-byte CRC had overrun its six bytes.
 */
declare const SHIMMER3R_TWO_BYTE_STATUS_MIN_FIRMWARE: Readonly<{
    readonly major: 1;
    readonly minor: 0;
    readonly internal: 24;
}>;
/**
 * How many status bytes this device puts in a STATUS_RESPONSE: 2 on a Shimmer3R
 * running LogAndStream {@link SHIMMER3R_TWO_BYTE_STATUS_MIN_FIRMWARE} or later,
 * 1 on anything else, or `null` while that cannot be told yet.
 *
 * The hardware comes first because the version numbers overlap: Shimmer3
 * LogAndStream is at v1.01.x too, and no Shimmer3 release sends a second byte.
 * Its build defines `SHIMMER3`, never `SHIMMER3R`. So hardware 3 settles the
 * width alone, while a Shimmer3R needs its firmware version as well. The
 * v1.00.008 side build for older Consensys reports hardware 3, and it sends
 * one byte like every release before v1.00.024, so it comes out right.
 *
 * Firmware other than LogAndStream gets 1. No Shimmer3R build of anything else
 * is known, so there is nothing to say it sends the second byte.
 *
 * HARDWARE-VERIFY: derived from the firmware source at each tag and scripted
 * devices. No Shimmer3R on v1.00.023 or earlier has been run against this SDK,
 * so the one-byte Shimmer3R path is unexercised on hardware.
 *
 * @param hardwareVersion The DEVICE_VERSION_RESPONSE hardware id: 10 for a
 *   Shimmer3R, 3 for a Shimmer3. `null` or `undefined` when not read.
 * @param fw The FW_VERSION_RESPONSE, as `Shimmer3RClient.readFwVersion()`
 *   returns it, or `null`/`undefined` when not read. `patch` is the firmware's
 *   internal version number.
 */
declare function statusPayloadBytesFor(hardwareVersion: number | null | undefined, fw: Readonly<{
    fwId: number;
    major: number;
    minor: number;
    patch: number;
}> | null | undefined): 1 | 2 | null;

/**
 * Transport-agnostic capture state machine for a Shimmer factory self-test.
 *
 * The firmware answers `SET_FACTORY_TEST` with a generic ACK first
 * (log-and-stream-common `Comms/shimmer_bt_uart.c:1618` — TASK_BT_RESPOND
 * outranks TASK_FACTORY_TEST) and only then runs the suite
 * (`shimmer_taskList.c:164`), printing the report as **raw ASCII on the same
 * link, with no framing and no CRC** — one write per line via
 * `ShimBt_writeToTxBufAndSend(str, len, SHIMMER_CMD)`
 * (`Test/shimmer_test.c:22-61` builds the envelope). There is no abort command:
 * once the suite starts, the firmware's main loop is blocked until it prints its
 * `TEST END` banner, so a host that gives up must keep swallowing bytes rather
 * than hand them to a framer that would resync through them one at a time.
 *
 * That is what this class is: the byte-level half of the runner, with no
 * knowledge of BLE, serial or the dock UART. A client supplies an
 * {@link AckClassifier} for its own link's ACK/NACK encoding and then simply
 * feeds it every inbound chunk; what comes back is whatever was NOT report
 * traffic, which the client routes as usual.
 *
 * Phases are `ack → text → done`:
 *  - **ack** — the classifier runs on the head of each chunk until it reaches a
 *    verdict. It runs on the head of the SAME chunk that carries text, because
 *    over BLE the ACK and the report's first bytes arrive in ONE notification.
 *  - **text** — printable bytes are kept (TAB/CR/LF and 0x20–0x7E), everything
 *    else is counted as noise and dropped. `TEST START` arms an idle timer that
 *    RESOLVES: an incomplete report is a short report, not an error. The
 *    `TEST END` line resolves synchronously and hands back the bytes after it —
 *    a deferred status push or a late ACK glued to the banner belongs to the
 *    client, not to the report.
 *  - **draining** — entered on timeout or abort, never on success. The result
 *    promise has already rejected; bytes keep being swallowed until the report
 *    ends, the link falls silent, or the hard cap expires.
 *
 * HARDWARE-VERIFY: that the ACK and the report's first bytes really do share one
 * BLE notification, and that a `[0x8A][0x71]` status push can arrive glued to
 * the `TEST END` banner, are the two shapes this class is built around; both are
 * reasoned from the firmware's single-buffer TX path and have not yet been
 * observed on a real Shimmer3/3R.
 */
/** What the capture is doing right now. */
type FactoryTestState = 'idle' | 'running' | 'draining';
/** Why a factory-test run failed. */
type FactoryTestFailureReason = 
/** The firmware refused the command (it is sensing, or SD sync is enabled). */
'nack'
/** Nothing at all came back within {@link FACTORY_TEST_ACK_TIMEOUT_MS}. */
 | 'no-response'
/** No `TEST END` within the overall timeout. */
 | 'timeout'
/** Another factory test is running, or its report is still draining. */
 | 'busy'
/** The link dropped mid-test. */
 | 'disconnected';
/** An error raised by the factory-test runner, tagged with a machine-readable reason. */
declare class FactoryTestError extends Error {
    readonly reason: FactoryTestFailureReason;
    constructor(reason: FactoryTestFailureReason, message: string);
}
/**
 * What an {@link AckClassifier} makes of the head of the buffer it was given.
 *
 * `consumed` is how many bytes the verdict accounts for; the rest of the buffer
 * is report text (after `ack`) or the caller's traffic (after `nack`).
 */
type AckVerdict = 
/** Not enough bytes yet to tell — keep accumulating. */
{
    kind: 'need-more';
}
/** The command was accepted; the report follows. */
 | {
    kind: 'ack';
    consumed: number;
    detail?: string;
}
/** The command was refused. */
 | {
    kind: 'nack';
    consumed: number;
    detail?: string;
}
/** Link noise to step over (a CRC-failed packet, a resync byte). */
 | {
    kind: 'ignore';
    consumed: number;
    detail?: string;
}
/** No ACK is coming — this is already report text. */
 | {
    kind: 'text';
};
/**
 * The refusal message the runner raises when the firmware NACKs the command.
 *
 * `ShimBt_isCmdBlockedWhileSensing` (`Comms/shimmer_bt_uart.c:2985`) refuses
 * `SET_FACTORY_TEST` outright while the device is sensing — streaming, or
 * logging to the SD card from its own button — and the same NACK comes back
 * when SD sync is enabled.
 */
declare const FACTORY_TEST_NACK_MESSAGE: string;
/**
 * How long the runner waits for the firmware's generic ACK — or for the first
 * report byte, since over one link those can arrive together — before deciding
 * the command never landed.
 */
declare const FACTORY_TEST_ACK_TIMEOUT_MS = 2000;
/**
 * Floor for the post-`TEST START` idle timer. A slow section of the suite (the
 * LED walk-through steps every 5 s) must not look like a finished report, so a
 * caller cannot ask for a shorter completion idle than this.
 */
declare const FACTORY_TEST_IDLE_FLOOR_MS = 10000;
/** Default silence, while draining, after which the report is assumed over. */
declare const FACTORY_TEST_DRAIN_IDLE_MS = 10000;
/** Options shared by every client's `runFactoryTest`. */
interface FactoryTestRunOptions {
    /**
     * Overall budget from the write to the `TEST END` line. Defaults to the
     * per-type value in `SHIMMER3_FACTORY_TEST_TYPES`. On expiry the result
     * rejects with reason `timeout` and the capture starts draining.
     */
    timeoutMs?: number;
    /**
     * Silence after `TEST START` that ends the report successfully. Floored at
     * {@link FACTORY_TEST_IDLE_FLOOR_MS}.
     */
    completionIdleMs?: number;
    /** Silence that ends the post-failure drain. Defaults to {@link FACTORY_TEST_DRAIN_IDLE_MS}. */
    drainIdleMs?: number;
    /**
     * Ask the sensor what it is doing before writing the command, so a refusal is
     * reported as "it is sensing" rather than as a bare NACK. Default `true`. A
     * status read that itself fails never aborts the run.
     */
    preflight?: boolean;
    /** Abort the wait (the sensor keeps printing — see the class docblock). */
    signal?: AbortSignal | null;
    /** Called once per fed chunk with that chunk's text and the aggregate so far. */
    onChunk?: (chunk: string, aggregate: string) => void;
    /** Called per completed line, with the trailing CR/LF stripped. */
    onLine?: (line: string) => void;
    /** Called when non-printable bytes were dropped from a chunk. */
    onNoise?: (droppedBytes: number) => void;
}

/**
 * Constants for the Shimmer wired/dock UART protocol.
 *
 * Ported from the Java driver's wiredProtocol package:
 *   com.shimmerresearch.comms.wiredProtocol.UartPacketDetails (UartPacketDetails.java)
 *   com.shimmerresearch.comms.wiredProtocol.AbstractCommsProtocolWired
 *
 * This is the protocol a Shimmer speaks when docked in a BasicDock/Base over the
 * dock's FTDI UART (host↔device). It is unrelated to the LiteProtocol used by
 * `Shimmer3Client` / `Shimmer3RClient` over Bluetooth — different framing,
 * commands, addressing and CRC.
 */
/** ASCII `$` — every packet starts with this byte (UartPacketDetails.java:28). */
declare const UART_PACKET_HEADER = 36;
/**
 * Serial-line settings for the dock FTDI UART (SerialPortCommJssc.connect:
 * 8 data bits, 1 stop bit, no parity, no flow control; baud below). These are
 * transport-level hints — the codec/client are byte-pipe-agnostic — surfaced so
 * a Web Serial / native transport can configure the port. Baud from
 * AbstractSerialPortHal.SHIMMER_UART_BAUD_RATES.SHIMMER3_DOCKED = 115200.
 */
declare const UART_DOCK_BAUD_RATE = 115200;
/**
 * UART packet commands (`enum UART_PACKET_CMD`, UartPacketDetails.java:34-54).
 * WRITE/READ are host→device requests; the rest are device→host responses.
 */
declare const UART_PACKET_CMD: Readonly<{
    /** Host→device: set a component property (expects ACK). */
    readonly WRITE: 1;
    /** Device→host: the data payload for a READ (carries component+property). */
    readonly DATA_RESPONSE: 2;
    /** Host→device: get a component property (expects DATA_RESPONSE). */
    readonly READ: 3;
    /** Device→host: unrecognised command. */
    readonly BAD_CMD_RESPONSE: 252;
    /** Device→host: bad argument. */
    readonly BAD_ARG_RESPONSE: 253;
    /** Device→host: CRC mismatch on the received command. */
    readonly BAD_CRC_RESPONSE: 254;
    /** Device→host: command accepted (the response to a successful WRITE). */
    readonly ACK_RESPONSE: 255;
}>;
type UartPacketCmd = (typeof UART_PACKET_CMD)[keyof typeof UART_PACKET_CMD];
/**
 * UART components — the addressable sub-systems (`enum UART_COMPONENT`,
 * UartPacketDetails.java:57-80).
 */
declare const UART_COMPONENT: Readonly<{
    readonly MAIN_PROCESSOR: 1;
    readonly BAT: 2;
    readonly DAUGHTER_CARD: 3;
    readonly PPG: 4;
    readonly GSR: 5;
    readonly LSM303DLHC_ACCEL: 6;
    readonly MPU9X50_ACCEL: 7;
    readonly BEACON: 8;
    readonly RADIO_802154: 9;
    readonly RADIO_BLUETOOTH: 10;
    readonly TEST: 11;
}>;
type UartComponent = (typeof UART_COMPONENT)[keyof typeof UART_COMPONENT];
/** Access permission for a component/property (UartComponentPropertyDetails.PERMISSION). */
type UartPermission = 'READ_ONLY' | 'WRITE_ONLY' | 'READ_WRITE';
/**
 * A component+property address, mirroring the Java
 * `UartComponentPropertyDetails` (component byte, property byte, permission,
 * human name). `mCompPropByteArray` in Java is simply `[component, property]`.
 */
interface UartComponentProperty {
    readonly component: UartComponent;
    readonly property: number;
    readonly permission: UartPermission;
    /** Human-readable name (matches the Java `mPropertyName`). */
    readonly name: string;
}
/**
 * The component/property table (`UART_COMPONENT_AND_PROPERTY`,
 * UartPacketDetails.java:98-160). Only the groups relevant to a docked
 * Shimmer3/3R identify + status + config path are surfaced, plus the factory
 * self-test; the GQ-only 802.15.4 radio entries are omitted (see README).
 */
declare const UART_PROP: Readonly<{
    MAIN_PROCESSOR: Readonly<{
        ENABLE: UartComponentProperty;
        SAMPLE_RATE: UartComponentProperty;
        MAC: UartComponentProperty;
        VER: UartComponentProperty;
        RTC_CFG_TIME: UartComponentProperty;
        CURR_LOCAL_TIME: UartComponentProperty;
        INFOMEM: UartComponentProperty;
        LED0_STATE: UartComponentProperty;
        DEVICE_BOOT: UartComponentProperty;
        ENTER_BOOTLOADER: UartComponentProperty;
    }>;
    /**
     * The factory self-test, addressed as a component whose PROPERTY byte is the
     * test type — there is no payload
     * (log-and-stream-common `Comms/shimmer_dock_usart.c:473-486`, which checks
     * the property against `FACTORY_TEST_COUNT` and answers BAD_CMD above it).
     * The same `factory_test_t` values the Bluetooth command takes
     * (`Test/shimmer_test.h:21-27`).
     *
     * Write-only, and unlike every other entry here the ACK is not the end of it:
     * the firmware then prints its report as raw text on this link. See
     * `WiredShimmerClient.runFactoryTest`.
     */
    TEST: Readonly<{
        MAIN: UartComponentProperty;
        LEDS: UartComponentProperty;
        ICS: UartComponentProperty;
        LED_STATES: UartComponentProperty;
    }>;
    BAT: Readonly<{
        ENABLE: UartComponentProperty;
        VALUE: UartComponentProperty;
        FREQ_DIVIDER: UartComponentProperty;
    }>;
    GSR: Readonly<{
        ENABLE: UartComponentProperty;
        RANGE: UartComponentProperty;
        FREQ_DIVIDER: UartComponentProperty;
    }>;
    PPG: Readonly<{
        ENABLE: UartComponentProperty;
        FREQ_DIVIDER: UartComponentProperty;
    }>;
    DAUGHTER_CARD: Readonly<{
        CARD_ID: UartComponentProperty;
        CARD_MEM: UartComponentProperty;
    }>;
    LSM303DLHC_ACCEL: Readonly<{
        ENABLE: UartComponentProperty;
        DATA_RATE: UartComponentProperty;
        RANGE: UartComponentProperty;
        LP_MODE: UartComponentProperty;
        HR_MODE: UartComponentProperty;
        FREQ_DIVIDER: UartComponentProperty;
        CALIBRATION: UartComponentProperty;
    }>;
    BEACON: Readonly<{
        ENABLE: UartComponentProperty;
        FREQ_DIVIDER: UartComponentProperty;
    }>;
    BLUETOOTH: Readonly<{
        VER: UartComponentProperty;
    }>;
}>;
/**
 * The ordered list of component/properties the Java config loops iterate
 * (`UartPacketDetails.mListOfUartCommandsConfig`, UartPacketDetails.java:172-197).
 *
 * NB: this list is GQ-oriented. `BasicDock.internalReadAllConfigByUart` only
 * issues each entry when the docked device's version is compatible
 * (`isVerCompatibleWithAnyOf`), and for a Shimmer3/3R the real configuration
 * path is InfoMem — not this list. It is surfaced here verbatim (same order) so
 * a caller can drive property-level get/set exactly as the Java does, and to
 * document precisely which properties the wired protocol exposes as discrete
 * commands. See README for what maps to the app config model.
 */
declare const UART_CONFIG_COMMANDS: readonly UartComponentProperty[];
/**
 * Packet framing overhead (UartPacketDetails.java:30-31).
 * DATA = header + cmd + length + component + property (CRC counted in length).
 * OTHER = header + cmd + CRC-LSB + CRC-MSB.
 */
declare const PACKET_OVERHEAD_RESPONSE_DATA = 5;
declare const PACKET_OVERHEAD_RESPONSE_OTHER = 4;
/**
 * Request/response timing (AbstractCommsProtocolWired.java).
 * SERIAL_PORT_TIMEOUT = 500 ms (line 69), polled at 100 ms intervals in
 * `waitForResponse` (line 507). Retry is a dock-layer concern
 * (`AbstractDock.READ_MAC_RETRY_ATTEMPTS = 2`), not the comms layer.
 *
 * `Object.freeze` keeps each value's literal type (`RESPONSE_TIMEOUT_MS` is
 * `500`, not `number`), so a parameter that defaults to one of these needs an
 * explicit `: number`. Without it, no caller can pass any other value.
 */
declare const WIRED_DEFAULTS: Readonly<{
    /** Per-request response timeout (ms). Matches Java SERIAL_PORT_TIMEOUT. */
    RESPONSE_TIMEOUT_MS: 500;
    /** MAC-read retry attempts, from AbstractDock.READ_MAC_RETRY_ATTEMPTS. */
    MAC_READ_RETRIES: 2;
}>;
/** Charging-status raw bytes (ShimmerBattStatusDetails.CHARGING_STATUS_BYTE). */
declare const CHARGING_STATUS_BYTE: Readonly<{
    readonly SUSPENDED: 192;
    readonly FULLY_CHARGED: 64;
    readonly PRECONDITIONING: 128;
    readonly BAD_BATTERY: 0;
    readonly UNKNOWN: 255;
}>;
/** Parsed charging state (ShimmerBattStatusDetails.CHARGING_STATUS). */
type ChargingStatus = 'SUSPENDED' | 'FULLY_CHARGED' | 'CHARGING' | 'BAD_BATTERY' | 'UNKNOWN' | 'CHECKING' | 'ERROR';

/**
 * Pure codec for the Shimmer wired/dock UART protocol.
 *
 * Everything here is a side-effect-free function so it can be unit-tested with
 * byte fixtures and reused by the {@link WiredShimmerClient} regardless of the
 * byte pipe underneath. Ported from the Java driver:
 *   com.shimmerresearch.comms.wiredProtocol.AbstractCommsProtocolWired
 *     (#assembleTxPacket — TX build, AbstractCommsProtocolWired.java:404-456)
 *     (#processRxBuf     — RX framing, :639-757)
 *   com.shimmerresearch.comms.wiredProtocol.UartRxPacketObject (RX field parse)
 *   com.shimmerresearch.comms.wiredProtocol.CommsProtocolWiredShimmerViaDock
 *     (MAC / VER / battery response parsing)
 *   com.shimmerresearch.driverUtilities.ShimmerVerObject#parseVersionByteArray
 *   com.shimmerresearch.driverUtilities.ShimmerBattStatusDetails
 *   com.shimmerresearch.driverUtilities.ExpansionBoardDetails
 */

/**
 * Assemble a command packet: `$ | cmd | [length] | [comp | prop] | [payload] | crcLSB | crcMSB`.
 *
 * Mirrors `AbstractCommsProtocolWired#assembleTxPacket` (AbstractCommsProtocolWired.java:404-456):
 * - the LENGTH byte = component(1) + property(1) + payload.length, and is
 *   OMITTED entirely when that sum is 0 (i.e. an ACK/bad-response echo with no
 *   arg) — see the `msgLength>0` guard at lines 414/435;
 * - the CRC (2 bytes, LSB then MSB) is computed over the whole preceding buffer
 *   and appended, and is NOT counted in the LENGTH byte.
 *
 * @param command one of `UART_PACKET_CMD`
 * @param arg     the component/property address, or null (ACK / bad responses)
 * @param payload optional value bytes (for WRITE / mem commands), or null
 */
declare function buildUartPacket(command: number, arg: UartComponentProperty | null, payload?: Uint8Array | null): Uint8Array;
/** Build a READ (get) request for a component/property. */
declare function buildReadPacket(arg: UartComponentProperty): Uint8Array;
/** Build a WRITE (set) request for a component/property with a value payload. */
declare function buildWritePacket(arg: UartComponentProperty, value: Uint8Array): Uint8Array;
/**
 * Build the memory-read payload used by INFOMEM / daughter-card reads:
 * `[sizeByte] [addressBytes...]`. The address is 2 bytes little-endian, except
 * for `DAUGHTER_CARD.CARD_ID` where it is a single byte
 * (AbstractCommsProtocolWired#shimmerUartGetMemCommand, :293-309).
 */
declare function buildMemReadPayload(arg: UartComponentProperty, address: number, size: number): Uint8Array;
/**
 * Build the memory-write payload: `[sizeByte] [addressBytes...] [data...]`
 * (AbstractCommsProtocolWired#shimmerUartSetMemCommand, :341-360). `size` is the
 * data length. Address encoding matches {@link buildMemReadPayload}.
 */
declare function buildMemWritePayload(arg: UartComponentProperty, address: number, data: Uint8Array): Uint8Array;
/**
 * Encode a UNIX-epoch millisecond value as the 8-byte, LSB-first RTC payload the
 * Shimmer expects on `MAIN_PROCESSOR.RTC_CFG_TIME`.
 *
 * Ported byte-for-byte from `UtilShimmer.convertMilliSecondsToShimmerRtcDataBytesLSB`
 * (UtilShimmer.java:854-868):
 *   1. `ticks = (long)((double)milliseconds * 32.768)` — the 32.768 kHz RTC tick
 *      count; the `(long)` cast truncates toward zero (`Math.trunc` here matches,
 *      since the IEEE-754 double multiply is identical).
 *   2. `ByteBuffer.allocate(8).putLong(ticks)` — 8 bytes big-endian (…MSB).
 *   3. `ArrayUtils.reverse(...)` — reversed to little-endian (LSB first).
 *
 * BigInt is used for the 64-bit width so the full 8-byte tick count is exact
 * (host-time ticks are ~5.6e13 in 2026 — within double range, but BigInt keeps
 * the byte extraction exact regardless).
 *
 * HARDWARE-VERIFY: this exact 8-byte LSB-first tick encoding has not been
 * exercised against a real dock/Shimmer; it is a faithful port of the Java only.
 */
declare function msToRtcBytesLE(milliseconds: number): Uint8Array;
/**
 * Whether the docked device supports setting its real-world clock over the dock
 * UART. Faithful port of `ShimmerVerObject.isSupportedRtcConfigViaUart(hwVer, fwId)`
 * (ShimmerVerObject.java:405-418) — desktop `CallableWriteConfig` only issues the
 * RTC write when this is true (BasicDock.java:1564), and SKIPS it otherwise. For
 * the Shimmer3/3R scope: Shimmer3 requires SDLog/LogAndStream/StroKare firmware;
 * Shimmer3R is supported on any firmware. The GQ/Shimmer4 branches are ported
 * verbatim for completeness.
 */
declare function isSupportedRtcConfigViaUart(hwVer: number, fwId: number): boolean;
/** Sentinel: not enough bytes buffered yet to know the message length. */
declare const NEED_MORE$2 = -1;
/** Sentinel: leading byte is not a valid header/command — caller drops 1 byte. */
declare const RESYNC$2 = 0;
/**
 * Given the head of the accumulated RX buffer, return the total byte length of
 * the complete UART packet it starts with, or {@link NEED_MORE} / {@link RESYNC}.
 *
 * This is the primitive that makes the unframed serial stream tractable: the
 * dock UART (over FTDI serial) delivers bytes split or coalesced arbitrarily, so
 * the client cannot assume one read == one packet. The Java driver solves the
 * same problem in `processRxBuf` with blocking top-up reads that know each
 * packet's length from `PACKET_OVERHEAD_RESPONSE_* + payloadLength`
 * (AbstractCommsProtocolWired.java:661-680); this expresses that as a pure
 * function.
 *
 * - Header must be `$` (0x24); otherwise RESYNC.
 * - DATA_RESPONSE/READ/WRITE: length = 5 + LENGTH-byte (needs index 2 present).
 * - ACK / BAD_*: length = 4.
 */
declare function wiredPacketLength(buf: Uint8Array): number;
/** A parsed inbound UART packet (UartRxPacketObject fields). */
interface UartRxPacket {
    command: number;
    /** Present only for DATA_RESPONSE / READ / WRITE. */
    component: number | null;
    property: number | null;
    /** The data payload (excludes component/property and CRC). Empty for ACK/bad. */
    payload: Uint8Array;
    /** Whether the trailing CRC validated. */
    crcOk: boolean;
    /** Total packet length consumed. */
    length: number;
}
/**
 * Parse exactly one complete packet from the START of `buf`. The caller is
 * responsible for having ensured a full packet is present (via
 * {@link wiredPacketLength}); the length is recomputed here and used to slice.
 *
 * Field extraction mirrors `UartRxPacketObject` (UartRxPacketObject.java:34-72):
 * for DATA_RESPONSE/READ/WRITE the LENGTH byte at index 2 counts
 * component+property+payload, so the payload is `LENGTH-2` bytes starting at
 * index 5 and the CRC is the final 2 bytes. CRC is validated with
 * `shimmerUartCrcCheck` over the whole packet (AbstractCommsProtocolWired
 * #parseSinglePacket, :760-767).
 *
 * @throws if `buf` does not start with a header or is too short for the packet.
 */
declare function parseUartPacket(buf: Uint8Array): UartRxPacket;
/** True when a parsed command byte is one of the device error responses. */
declare function isBadResponse(command: number): boolean;
/** Map a bad-response command byte to a human-readable reason. */
declare function badResponseReason(command: number): string;
/**
 * Format a MAC-address payload as a 12-char UPPERCASE hex string (no
 * separators), taking the first 6 bytes in the order the device sends them.
 * Mirrors `CommsProtocolWiredShimmerViaDock#readMacId` (:40-53) +
 * `UtilShimmer.bytesToHexString`, whose `hexArray = "0123456789ABCDEF"` renders
 * uppercase — matching this SDK's Verisense MAC/hex rendering.
 */
declare function parseMacId(payload: Uint8Array): string;
/** Parsed HW/FW version (ShimmerVerObject). */
interface WiredVersionInfo {
    hardwareVersion: number;
    firmwareIdentifier: number;
    firmwareVersionMajor: number;
    firmwareVersionMinor: number;
    firmwareVersionInternal: number;
}
/**
 * Parse a VER response payload. Accepts the 7-byte (1-byte HW version) or
 * 8-byte (2-byte HW version) layout, matching
 * `ShimmerVerObject#parseVersionByteArray` (ShimmerVerObject.java:193-217):
 *   7-byte: [hw][fwId LE(2)][major LE(2)][minor][internal]
 *   8-byte: [hw LE(2)][fwId LE(2)][major LE(2)][minor][internal]
 */
declare function parseVersionInfo(payload: Uint8Array): WiredVersionInfo;
/** Parsed battery status (ShimmerBattStatusDetails). */
interface WiredBatteryStatus {
    /** Raw 12-bit ADC value. */
    adcValue: number;
    /** Battery voltage in volts. */
    voltage: number;
    /** Estimated charge %, clamped 0–100 (null when voltage is implausible). */
    percentage: number | null;
    /** Raw charging-status byte. */
    chargingStatusRaw: number;
    /** Decoded charging state. */
    chargingStatus: ChargingStatus;
}
/**
 * Convert a raw 12-bit battery ADC value to volts.
 * `adcValToBattVoltage` (ShimmerBattStatusDetails.java:143-147): the U12 ADC is
 * calibrated to millivolts (Vref=3 V, gain=1, offset=0 — reusing the shared
 * {@link calibrateU12AdcValue}), scaled by the on-board divider factor 1.988,
 * then converted mV→V.
 */
declare function battAdcToVoltage(adcValue: number): number;
/**
 * 4th-order polynomial charge-% estimate from voltage
 * (ShimmerBattStatusDetails#battVoltageToBattPercentage, :175-181), with the
 * pre-clamp to [3.2, 4.167] V and post-clamp to [0, 100]
 * (#calculateBattPercentage, :155-173).
 */
declare function battVoltageToPercentage(voltage: number): number;
/**
 * Parse a BAT.VALUE response payload (needs ≥3 bytes). ADC is a 12-bit
 * little-endian value in bytes [0..1] (LSB first), charging status byte [2]
 * (ShimmerBattStatusDetails.java:74-82).
 */
declare function parseBatteryStatus(payload: Uint8Array): WiredBatteryStatus;
/** Parsed daughter-card (expansion board) ID (ExpansionBoardDetails.java:57-60). */
interface ExpansionBoardInfo {
    boardId: number;
    boardRev: number;
    specialRev: number;
}
/**
 * Parse the first 3 bytes of a daughter-card CARD_ID read as
 * `[boardId, boardRev, specialRev]` (ExpansionBoardDetails.java:58-60).
 *
 * Returns null when the board is absent, which is BOTH blank patterns: all
 * 0xFF for an erased page, and all zeroes for one that was never written.
 * Only the 0xFF case was rejected until now, so an all-zero page came back as
 * `{0, 0, 0}` and could be rendered as the board `SR0-0-0`. The Java driver's
 * own `isExpansionBoardValid()` (`ExpansionBoardDetails.java:104-111`) treats
 * the two the same way, and {@link isShimmerSrBoardValid} is the one
 * definition of it here.
 */
declare function parseExpansionBoard(payload: Uint8Array): ExpansionBoardInfo | null;

/**
 * Classify the head of a dock-UART RX buffer for a factory-test capture.
 *
 * The firmware answers the test command with an ordinary ACK packet and then
 * prints its report as raw text on the same link (`shimmer_dock_usart.c:473-486`
 * for the command, `hal_FactoryTest.c` for the printing) — so this has to tell
 * "a framed packet" from "the report has started", on a stream that may deliver
 * either a byte at a time.
 *
 * A CRC-bad packet is skipped one byte rather than treated as text: the report
 * has not started yet, and a single corrupt byte must not turn the rest of a
 * legitimate packet into report content.
 */
declare function classifyFactoryTestAckPacket(buf: Uint8Array): AckVerdict;

/**
 * Pure protocol helpers for the Classic Bluetooth (RFCOMM/SPP) Shimmer3.
 *
 * Classic Shimmer3 speaks the same LiteProtocol command set as the Shimmer3R
 * (see `../shimmer3r/constants.ts`), but over an **unframed RFCOMM byte stream**
 * rather than framed BLE notifications, and with a **different inquiry-response
 * layout** (a 4-byte config word instead of Shimmer3R's 7-byte word). Everything
 * in this file is a side-effect-free function so it can be unit-tested without a
 * transport.
 *
 * Ported from the Shimmer Java driver:
 *   com.shimmerresearch.driver.ShimmerObject#interpretInqResponse (HW_ID.SHIMMER_3 branch)
 *   com.shimmerresearch.bluetooth.ShimmerBluetooth (response byte layouts + handshake)
 */

/** The Shimmer3 acknowledgement byte (LiteProtocol). Shared with Shimmer3R. */
declare const ACK: 255;
/** The Shimmer3 negative-acknowledgement byte (LiteProtocol). */
declare const NACK: 254;
/**
 * Well-known SPP (Serial Port Profile) service UUID used to open an RFCOMM
 * socket to a classic Shimmer3. Documented here for the platform transport
 * (e.g. the React Native Android module calls
 * `createRfcommSocketToServiceRecord(SPP_UUID)`); the SDK client itself is
 * transport-agnostic and never touches it.
 */
declare const SHIMMER3_SPP_UUID = "00001101-0000-1000-8000-00805f9b34fb";
/** 0-based offset (within the opcode-prefixed message) of the config word. */
declare const SHIMMER3_INQ_CONFIG_OFFSET = 3;
/** Config word width in bytes (Shimmer3 = 4; Shimmer3R = 7). */
declare const SHIMMER3_INQ_CONFIG_LENGTH = 4;
/** Offset of the numChannels byte within the opcode-prefixed message. */
declare const SHIMMER3_INQ_NUM_CHANNELS_OFFSET: number;
/** Offset of the first channel-ID byte within the opcode-prefixed message. */
declare const SHIMMER3_INQ_CHANNELS_OFFSET: number;
/** The sampling clock frequency (Hz) used for divisor↔rate conversion. */
declare const SHIMMER3_SAMPLING_CLOCK_FREQ = 32768;
/**
 * One decoded channel within a streaming data frame.
 *
 * Structurally identical to the Shimmer3R client's field type — the two
 * families share the channel vocabulary — and kept as its own name because it
 * is exported. See {@link StreamSchemaField} for what `assumed` and
 * `offsetTrusted` mean.
 */
type Shimmer3ChannelField = StreamSchemaField;
/**
 * Describes how to slice a streaming data frame, built from an inquiry.
 *
 * `dataPreambleByte` is 0x00 (DATA_PACKET) and `frameBytes` includes it.
 * `trusted` is the field to check before believing the numbers — see
 * {@link StreamSchemaBase.trusted}.
 */
type Shimmer3StreamSchema = StreamSchemaBase;
/** Typed result of decoding an INQUIRY_RESPONSE. */
interface Shimmer3InquiryResult {
    opcode: number;
    /** Raw 16-bit sampling divisor from the response. */
    adcRaw: number;
    samplingRateHz: number;
    /** 32-bit config word (configByte0). */
    configByte0: number;
    gsrRange: number;
    internalExpPower: number;
    accelRange: number;
    gyroRange: number;
    magRange: number;
    /**
     * BMP180/BMP280 oversampling, 0-3 — ConfigSetupByte3 bits 4-5, i.e. bits
     * 28-29 of the config word. Part of the pressure compensation rather than a
     * scale applied to its result, so a host converting PRESSURE needs it.
     */
    pressureResolution: number;
    numChannels: number;
    bufferSize: number;
    channelIds: number[];
    schema: Shimmer3StreamSchema;
    /** The exact response bytes decoded (opcode-inclusive slice). */
    bytes: Uint8Array;
}
/**
 * Build a stream schema from the channel-ID list reported by the inquiry.
 *
 * Mirrors ShimmerObject#interpretDataPacketFormat. The generation is fixed at
 * `'shimmer3'`: this file is the Classic-Bluetooth Shimmer3 path, so unlike
 * `Shimmer3RClient` — which the same firmware answers on both platforms — there
 * is nothing to determine and nothing to assume. That matters for the BMP
 * channels, which are 2-byte big-endian temperature + 3-byte big-endian
 * pressure here and 3 little-endian bytes each on a Shimmer3R
 * (see `CHANNEL_FORMAT_OVERRIDES`).
 *
 * Two Shimmer3-relevant knobs remain: the timestamp width (u24 for firmware
 * code ≥ 6, else u16 — see ShimmerObject#updateTimestampByteLength), and the
 * IMU generation, which sets the mag byte order.
 *
 * @param onProblem optional sink for the message an unrecognised channel ID
 *   produces; `Shimmer3Client` wires it to `onStatus`. The schema's `trusted`
 *   and `unknownChannelIds` say the same thing to code rather than to a log.
 * @param imuGeneration `'old'` decodes mag `0x07`-`0x09` big-endian, as an
 *   LSM303DLHC board sends it (`SHIMMER3_OLD_IMU_MAG_FORMATS`). `'new'` or
 *   unknown (`null`, the default) keeps little-endian, which is right for every
 *   new-IMU board. The Java driver falls back to old when it has no board id;
 *   this does not, so that a failed or skipped board read never flips the byte
 *   order of the boards made since.
 */
declare function buildShimmer3Schema(channelIds: number[], timestampFmt: TimestampFmt, onProblem?: (message: string) => void, imuGeneration?: 'old' | 'new' | null): Shimmer3StreamSchema;
/**
 * Decode an INQUIRY_RESPONSE using the Shimmer3 (classic) layout.
 *
 * Accepts the message with or without the leading 0x02 opcode byte (the
 * byte-stream parser always includes it; a caller passing a bare body also
 * works, matching Shimmer3RClient's `base` handling).
 *
 * Ported from ShimmerObject#interpretInqResponse, HW_ID.SHIMMER_3 branch.
 *
 * @param onProblem optional sink for schema problems (an unrecognised channel
 *   ID); see {@link buildShimmer3Schema}.
 * @param imuGeneration the board's IMU generation when known; see
 *   {@link buildShimmer3Schema}.
 * @throws if the buffer is shorter than the header, or shorter than the channel
 *   count it declares. Rejecting is deliberate — see the body — and callers can
 *   let it propagate: nothing is assigned from the result until it returns.
 */
declare function interpretShimmer3InquiryResponse(u8: Uint8Array, timestampFmt?: TimestampFmt, onProblem?: (message: string) => void, imuGeneration?: 'old' | 'new' | null): Shimmer3InquiryResult;
/** Parsed DEVICE_VERSION (a.k.a. Shimmer HW version) response. */
interface Shimmer3DeviceVersion {
    hardwareVersion: number;
}
/** Decode a DEVICE_VERSION_RESPONSE (0x25) — 1 payload byte = HW version.
 *  Ported from ShimmerBluetooth (GET_SHIMMER_VERSION_RESPONSE handler). */
declare function parseShimmer3DeviceVersionResponse(u8: Uint8Array): Shimmer3DeviceVersion;
/**
 * Firmware identifier (type) values, from
 * com.shimmerresearch.driverUtilities.ShimmerVerDetails.FW_ID.
 */
declare const FW_ID$1: Readonly<{
    readonly BTSTREAM: 1;
    readonly SDLOG: 2;
    readonly LOGANDSTREAM: 3;
}>;
/** Parsed FW_VERSION_RESPONSE. */
interface Shimmer3FwVersion {
    /** Firmware type — one of {@link FW_ID} (BtStream / SDLog / LogAndStream). */
    firmwareIdentifier: number;
    major: number;
    minor: number;
    internal: number;
}
/**
 * Decode a FW_VERSION_RESPONSE (0x2F) — 6 payload bytes.
 * Ported from ShimmerBluetooth (FW_VERSION_RESPONSE handler):
 *   id  = b1<<8 | b0   (little-endian)
 *   maj = b3<<8 | b2
 *   min = b4
 *   int = b5
 */
declare function parseShimmer3FwVersionResponse(u8: Uint8Array): Shimmer3FwVersion;
/**
 * Whether streaming data frames use a 3-byte (u24) timestamp for this firmware.
 *
 * The Java driver widens the timestamp to 3 bytes when the derived firmware
 * version code is ≥ 6 (ShimmerObject#updateTimestampByteLength). That code is a
 * per-firmware-type version ladder (ShimmerVerObject); code ≥ 6 corresponds to
 * LogAndStream ≥ 0.5.4, BtStream ≥ 0.7.3, and SDLog ≥ 0.11.5. Anything at or
 * above those (and any firmware type we don't recognise, assumed modern) uses
 * u24; older firmware uses u16.
 */
declare function shimmer3UsesThreeByteTimestamp(v: Shimmer3FwVersion): boolean;
/**
 * Derive the `ShimmerVerObject` "firmware version code" from a parsed FW version
 * plus a hardware id — a port of the ladder at ShimmerVerObject.java:266-311.
 *
 * The code is a single monotonically-increasing capability number derived from
 * the (HW id, FW id, major.minor.internal) tuple; the Java driver gates several
 * protocol features on it rather than on the raw version. Returns `-1` when no
 * rung matches (firmware older than every known threshold), exactly as Java
 * initialises it.
 *
 * Only the rungs reachable by the hardware this SDK talks to are ported.
 * Java also awards code 7 on a bare hardware-id match for Shimmer4-SDK and
 * Arduino, code 6 for the two ShimmerGQ 802.15.4 boards and code 5 for SWEATCH,
 * none of which these clients connect to; and code 7 on `mFirmwareIdentifier ==
 * FW_ID.STROKARE`, a bespoke firmware build this SDK has no FW_ID for. A device
 * running one of those would land one rung lower here than in Java — still
 * above the ExG gate below in every case, so the difference is inert.
 *
 * `compareVersions` semantics (UtilShimmer.java:620-629, via :536-543): same HW
 * id AND same FW id AND `this` version >= the target, comparing major, then
 * minor, then internal with `>=`.
 */
declare function deriveShimmer3FirmwareVersionCode(fw: Shimmer3FwVersion, hardwareVersion: number): number;
/**
 * Whether this firmware carries the live ExG GET/SET register commands — the
 * gate the Java driver applies before every ExG read and write:
 * `(getFirmwareVersionInternal() >= 8 && getFirmwareVersionCode() == 2) ||
 * getFirmwareVersionCode() > 2` (ShimmerBluetooth.java:4015,4026,4205,4223).
 *
 * `firmwareVersionCode == 2` is exactly classic-Shimmer3 BtStream in
 * [0.2.0, 0.3.0), which only gained the ExG commands at internal 8 — hence the
 * extra `internal >= 8` leg. Everything newer (code > 2: all LogAndStream,
 * BtStream >= 0.3.0, SDLog, and every Shimmer3R) has them unconditionally.
 * BtStream 0.1.x (code 1) and anything below every rung (code -1) are rejected.
 */
declare function shimmer3SupportsExg(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Whether this firmware answers GET_STATUS. This is the gate the Java driver
 * applies before asking (`ShimmerVerObject.isSupportedBtStatusRequest`,
 * `ShimmerVerObject.java:734-738`): LogAndStream 0.5.2 or later, or BtStream
 * 0.8.1 or later, on a Shimmer3, and any Shimmer3R.
 *
 * Firmware without the command does not answer it, so asking would cost a
 * timeout rather than fail at once.
 */
declare function shimmer3SupportsStatusRequest(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Whether this firmware answers GET_VBATT, by the Java driver's gate
 * (`ShimmerVerObject.isSupportedBtBatteryRequest`, `ShimmerVerObject.java:740-744`).
 * It is the same as {@link shimmer3SupportsStatusRequest} except that
 * LogAndStream needs 0.5.9.
 */
declare function shimmer3SupportsBatteryRequest(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Whether this firmware has SET_FEATURE (0xB7) and NACKs a feature it does not
 * know: LogAndStream 1.0.52 on a Shimmer3R and 1.0.17 on a Shimmer3, where it
 * came with log-and-stream-common (the Java driver's
 * `ShimmerVerObject.isSupportedSetFeature`).
 *
 * Older firmware must not be sent it. It drops the 0xB7 byte unanswered and
 * runs each byte after it as a command - feature 3 is GET_SAMPLING_RATE_COMMAND,
 * and a value of 1 is INQUIRY_COMMAND - which it ACKs, so the request would
 * read as accepted.
 */
declare function shimmer3SupportsSetFeature(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Whether this firmware might record audio (DEV-99), and so is worth asking:
 * Shimmer3R LogAndStream v1.01.025 or later. False rules it out without
 * sending anything. True from v1.01.026 means yes
 * ({@link shimmer3RRecordsAudio}); on v1.01.025 it means ask the device
 * (`Shimmer3RClient.supportsAudio`).
 *
 * LogAndStream_Shimmer3R v1.01.026 is the first release with audio. The
 * development builds before it that have audio report the release they were
 * cut from, v1.01.025, so for that version only the device can say.
 * A Shimmer3 has no microphone.
 */
declare function shimmer3RMayRecordAudio(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Whether this firmware records audio (DEV-99) by its version alone:
 * Shimmer3R LogAndStream v1.01.026, the first release with audio, or later.
 * Every build from that release on has it, so a host need not ask. False
 * does not rule audio out on v1.01.025 ({@link shimmer3RMayRecordAudio}).
 */
declare function shimmer3RRecordsAudio(fw: Shimmer3FwVersion, hardwareVersion: number): boolean;
/**
 * Fixed payload lengths (bytes AFTER the opcode) for the control responses the
 * v1 client consumes. INQUIRY_RESPONSE is variable and handled specially in
 * {@link shimmer3ControlMessageLength}. Extend this table to teach the
 * byte-stream parser about further GET responses.
 *
 * Lengths taken from the `readBytes(n, ...)` calls in ShimmerBluetooth and the
 * LiteProtocol instruction-set response_size annotations.
 */
declare const SHIMMER3_RESPONSE_PAYLOAD_LENGTHS: Readonly<Record<number, number>>;
/**
 * How many status bytes follow `[0x8A][0x71]` in a Shimmer3's STATUS_RESPONSE:
 * always one.
 *
 * The firmware's `STATUS_BYTE_COUNT` is 1 under `SHIMMER3`, and 2 only under
 * `SHIMMER3R`, whose second byte is `usbPluggedIn` (log-and-stream-common
 * `Comms/shimmer_bt_uart.h:275-279`). LogAndStream releases older than that
 * shared code built the one byte inline, back to v0.8.0. So unlike
 * `shimmer3rControlMessageLength`, this framer needs no hardware or firmware
 * version to size a status.
 */
declare const SHIMMER3_STATUS_PAYLOAD_BYTES = 1;
/** Sentinel: need more bytes before the message length can be determined. */
declare const NEED_MORE$1 = -1;
/** Sentinel: leading byte is not a recognised control opcode — caller resyncs. */
declare const RESYNC$1 = 0;
/**
 * Given the head of the accumulated RFCOMM byte buffer, return the total length
 * (INCLUDING the leading opcode) of the complete control message it starts with,
 * or {@link NEED_MORE} if not enough bytes have arrived yet, or {@link RESYNC}
 * if the leading byte is not a control opcode we understand (garbage / a data
 * byte leaked into the control plane — the caller should drop one byte and
 * retry).
 *
 * This is the primitive that makes the unframed RFCOMM stream tractable: unlike
 * BLE (one notification == one message), RFCOMM delivers bytes split or
 * coalesced arbitrarily, so the client cannot assume `chunk[0]` is a whole
 * message. The Java driver solves the same problem with blocking `readBytes(n)`
 * calls that know each response's length up front (ShimmerBluetooth); this
 * expresses that length knowledge as a pure function.
 *
 * ACK (0xFF) and NACK (0xFE) are 1-byte messages. INQUIRY_RESPONSE (0x02) is
 * `9 + numChannels` bytes, and numChannels lives at index 7, so at least 8 bytes
 * are needed to compute the length. A message behind the 0x8A prefix is sized
 * by the byte after the prefix, so it needs two.
 */
declare function shimmer3ControlMessageLength(buf: Uint8Array): number;

/**
 * Which IMU a classic Shimmer3's board carries, and which default calibrations
 * follow from that.
 *
 * A Shimmer3 was built with two generations of inertial parts: the old IMU
 * (LSM303DLHC accel and mag) and the new one (LSM303AHTR). Their range codes
 * and default calibrations differ, and the old IMU's mag streams big-endian.
 * Only the daughter-card id says which a board carries.
 *
 * Both `Shimmer3Client` and `Shimmer3RClient` apply these rules. The second
 * also drives a Shimmer3, so the two must not drift apart (DEV-1515).
 */

/** A Shimmer3's IMU generation. */
type Shimmer3ImuGeneration = 'old' | 'new';

/**
 * Over-the-air firmware update of the Shimmer3R's Bluetooth module (DEV-1164).
 *
 * The Shimmer3R's radio is an Ezurio Vela IF820 (Infineon CYW20820) running
 * EZ-Serial. Its firmware cannot be reflashed by the Shimmer3R's own MCU: the
 * MCU is wired to the module's PUART, and the HCI UART that the module's
 * serial download mode needs reaches only test pads. What the module does
 * accept is Infineon's standard OTA firmware upgrade over BLE GATT — the
 * service `WsOtaUpgrade.exe` drives — so a host updates it directly over the
 * same BLE link the Shimmer3R is already connected on.
 *
 * Protocol (Infineon `wiced_bt_ota_firmware_upgrade`, as driven by Infineon's
 * own peer apps — `btsdk-peer-apps-ota`: Windows `WsOtaDownloader.cpp`, iOS
 * `UpgradeStateMachine.swift`). This is a clean implementation from that
 * description, not a port of their code:
 *
 * 1. Subscribe to the control point (notify / indicate).
 * 2. Control point ← `[PREPARE_DOWNLOAD]`; the module answers status `OK`.
 * 3. Control point ← `[DOWNLOAD, len u32 LE]`; status `OK`.
 * 4. Data characteristic ← the image, in chunks, each written with response.
 * 5. Control point ← `[VERIFY, crc32 u32 LE]` (CRC-32/IEEE of the whole image);
 *    status `OK` means the module has accepted the image. It then resets
 *    itself onto the new firmware, which drops the link.
 *
 * Every control-point answer is one status byte ({@link IF820_OTA_STATUS}).
 * Any non-`OK` answer aborts. The module only switches images after a good
 * VERIFY, so an update interrupted at any earlier point leaves the old
 * firmware running and the update can simply be run again.
 *
 * Like the Verisense DFU helpers this module does no DOM access: progress
 * goes through callbacks and the GATT objects are structurally typed, so
 * tests drive it with a fake.
 *
 * Bench-checked on a Shimmer3R (2026-10-11, from a Python BLE host running
 * this same sequence): EZ-Serial exposes the OTA service alongside CYSPP,
 * PREPARE / DOWNLOAD / data / VERIFY are accepted, the module resets onto
 * the new image and keeps its BLE address. The module may come back on
 * different UART settings, so the Shimmer3R MCU must reboot afterwards to
 * re-provision it - but only once the module has finished switching images
 * (see {@link Shimmer3RClient.updateBtModuleFirmware}).
 *
 * HARDWARE-VERIFY: the normal path has run end to end on a Shimmer3R from
 * Chrome on Windows (v1.4.16.16 to v1.4.18.18, on a link that took 512-byte
 * writes). The stall fallback has not: dropping a link whose first write goes
 * unanswered, reconnecting and carrying on at 63 bytes has run only against a
 * scripted device here, and as the same logic from a Python host on the bench.
 */
/** GATT UUIDs of the Infineon OTA firmware upgrade service. */
declare const IF820_OTA: Readonly<{
    /** The (unsigned-image) OTA firmware upgrade service. */
    readonly SERVICE_UUID: "ae5d1e47-5c13-43a0-8635-82ad38a1381f";
    /** The secure (signed-image) variant. Same characteristics and commands. */
    readonly SECURE_SERVICE_UUID: "c7261110-f425-447a-a1bd-9d7246768bd8";
    /** Control point: commands in, one-byte status notifications out. */
    readonly CONTROL_POINT_UUID: "a3dd50bf-f7a7-4e99-838e-570a086c661b";
    /** Image data, written in chunks during the transfer. */
    readonly DATA_UUID: "a2e86c7a-d961-4091-b74f-2409e72efe26";
}>;
/** Both OTA service UUIDs, for a Web Bluetooth `optionalServices` list. The
 * service is not advertised, so it must be granted at `requestDevice` time
 * for the update to run on an existing connection without a second picker. */
declare const IF820_OTA_SERVICE_UUIDS: readonly string[];
/** Control-point command opcodes. */
declare const IF820_OTA_COMMAND: Readonly<{
    readonly PREPARE_DOWNLOAD: 1;
    readonly DOWNLOAD: 2;
    readonly VERIFY: 3;
    readonly FINISH: 4;
    readonly GET_STATUS: 5;
    readonly CLEAR_STATUS: 6;
    readonly ABORT: 7;
}>;
/** Control-point status codes. */
declare const IF820_OTA_STATUS: Readonly<{
    readonly OK: 0;
    readonly UNSUPPORTED: 1;
    readonly ILLEGAL: 2;
    readonly VERIFICATION_FAILED: 3;
    readonly INVALID_IMAGE: 4;
    readonly INVALID_IMAGE_SIZE: 5;
    readonly MORE_DATA: 6;
    readonly INVALID_APP_ID: 7;
    readonly INVALID_VERSION: 8;
    readonly CONTINUE: 9;
}>;
/** Human-readable text for a control-point status byte. */
declare function if820OtaStatusText(status: number): string;
/**
 * Data chunk sizes, tried in this order.
 *
 * How large a write the Shimmer3R's IF820 takes depends on the link, not the
 * MTU (Windows HCI traces, 2026-10-11, all on the 2M PHY with a 517-byte MTU):
 * the radios agree a maximum packet airtime, and the module stalls - no ATT
 * response, then a supervision timeout - on any write that does not fit one
 * radio packet.
 *
 * - **2120 µs** (251-byte packets): 512-byte writes are accepted, about 43 ms
 *   each, so a 100 KB image takes ~8 s. Seen after a power-on of the module.
 * - **340 µs** (~70-byte packets on an encrypted 2M link): the largest write
 *   that fits is 63 bytes (+4 L2CAP +3 ATT), ~23 ms each, ~30 s per image. Seen
 *   after the module had only been soft-reset.
 *
 * Web Bluetooth exposes neither the airtime nor the MTU, so the update starts
 * at {@link IF820_OTA_FAST_CHUNK_SIZE} and, if that first write is not
 * answered within {@link IF820_OTA_FIRST_WRITE_TIMEOUT_MS}, drops the stalled
 * link itself, reconnects to the same device and starts again at
 * {@link IF820_OTA_SAFE_CHUNK_SIZE}. {@link IF820_OTA_MIN_CHUNK_SIZE} fits the
 * 23-byte default MTU every link supports, and is the last resort.
 */
declare const IF820_OTA_FAST_CHUNK_SIZE = 512;
declare const IF820_OTA_SAFE_CHUNK_SIZE = 63;
declare const IF820_OTA_MIN_CHUNK_SIZE = 20;
/** The first chunk size tried when `chunkSize` is not given. */
declare const IF820_OTA_DEFAULT_CHUNK_SIZE = 512;
/** How long the first data write may go unanswered before the link is
 * treated as stalled. An accepted 512-byte write answers in ~45 ms. */
declare const IF820_OTA_FIRST_WRITE_TIMEOUT_MS = 4000;
/** Reconnect attempts, and the pause before each, after dropping a stalled
 * link to retry smaller. */
declare const IF820_OTA_RECONNECT_ATTEMPTS = 5;
declare const IF820_OTA_RECONNECT_DELAY_MS = 2000;
/** Bound on each control-point command's status answer. */
declare const IF820_OTA_RESPONSE_TIMEOUT_MS = 10000;
/** Bound on VERIFY, which has the module CRC the whole stored image. */
declare const IF820_OTA_VERIFY_TIMEOUT_MS = 30000;
/**
 * Transient BLE-stack errors: the same wording the Verisense DFU flow treats
 * as retryable (Chrome-on-Windows reports most stack failures as
 * NotSupportedError "unknown reason"). A protocol refusal from the module is
 * never transient — retrying the same image gets the same answer.
 */
declare const IF820_OTA_TRANSIENT_ERROR_REGEX: RegExp;
/** An OTA failure, with the module's status byte when it refused a command. */
declare class If820OtaError extends Error {
    /** The control-point status byte, when the module answered with a refusal. */
    readonly status: number | null;
    /** True when retrying the update could succeed (link or stack trouble). */
    readonly transient: boolean;
    constructor(message: string, opts?: {
        status?: number | null;
        transient?: boolean;
    });
}
/** True when an error from {@link runIf820OtaUpdate} is worth retrying. */
declare function isIf820OtaTransientError(error: unknown): boolean;
interface If820OtaCharacteristicLike {
    readonly value?: DataView | null;
    startNotifications(): Promise<unknown>;
    stopNotifications?(): Promise<unknown>;
    addEventListener(type: 'characteristicvaluechanged', listener: (ev: Event) => void): void;
    removeEventListener(type: 'characteristicvaluechanged', listener: (ev: Event) => void): void;
    writeValueWithResponse?(value: BufferSource): Promise<void>;
    writeValue?(value: BufferSource): Promise<void>;
}
interface If820OtaServiceLike {
    getCharacteristic(uuid: string): Promise<If820OtaCharacteristicLike>;
}
interface If820OtaGattServerLike {
    readonly connected: boolean;
    connect(): Promise<If820OtaGattServerLike>;
    disconnect?(): void;
    getPrimaryService(uuid: string): Promise<If820OtaServiceLike>;
}
/** A `BluetoothDevice`, or anything carrying its `gatt` server. */
interface If820OtaDeviceLike {
    readonly gatt?: If820OtaGattServerLike | null;
}
/** Byte progress; the same field names as the Verisense DFU progress events,
 * so a host's progress UI can serve both. */
interface If820OtaProgress {
    object: 'firmware';
    totalBytes: number;
    currentBytes: number;
}
interface If820OtaOptions {
    /** User-facing progress text. */
    onStatus?: (message: string) => void;
    /** Byte-level transfer progress. */
    onProgress?: (progress: If820OtaProgress) => void;
    /** Diagnostic lines (protocol chatter; not for end users). */
    onLog?: (message: string) => void;
    /**
     * Cancels the update. The module is sent ABORT and keeps its old firmware.
     * Honoured up to the moment VERIFY is written; after that the module may
     * already be switching images, so the update runs to its end and a cancel
     * then has no effect.
     */
    signal?: AbortSignal;
    /** First chunk size to try. Default {@link IF820_OTA_DEFAULT_CHUNK_SIZE}. */
    chunkSize?: number;
    /**
     * Called when the first data write is refused or stalls and the update is
     * about to start again at a smaller chunk. `reconnecting` is true when the
     * link is being dropped and re-opened to do so: a host sees that as a
     * disconnect, which is part of the update and not the end of it. See
     * `reconnect` for a host whose own transport is on the link.
     */
    onRetry?: (info: {
        fromChunkSize: number;
        toChunkSize: number;
        reconnecting: boolean;
    }) => void;
    /** Bound on the first data write. */
    firstWriteTimeoutMs?: number;
    /** Reconnect attempts after dropping a stalled link. Each is bounded by
     * `responseTimeoutMs` and ends at once on a cancel. */
    reconnectAttempts?: number;
    /** Pause before each reconnect attempt. */
    reconnectDelayMs?: number;
    /**
     * Re-opens the link after a stalled first write is dropped, in place of
     * `gatt.connect()`. A host whose own transport is on this link passes one
     * that reconnects that transport, so its characteristics, notifications and
     * protocol state are rebuilt as well, not just the update's;
     * {@link Shimmer3RClient.updateBtModuleFirmware} does. The update then
     * re-opens its own characteristics on the new connection.
     */
    reconnect?: () => Promise<void>;
    /** Bound on each command's status answer. */
    responseTimeoutMs?: number;
    /** Bound on the VERIFY answer. */
    verifyTimeoutMs?: number;
}
interface If820OtaResult {
    /** Image size sent. */
    bytes: number;
    /** CRC-32 sent with VERIFY. */
    crc32: number;
    /** Chunk size the transfer completed at. */
    chunkSize: number;
    /** Which service UUID the module exposed. */
    serviceUuid: string;
    durationMs: number;
}
/**
 * Update the IF820 module's firmware over BLE.
 *
 * `device` is the `BluetoothDevice` the Shimmer3R is connected as (or any
 * object with its `gatt` server); the update runs on that same connection,
 * which must have been opened with {@link IF820_OTA_SERVICE_UUIDS} in its
 * `optionalServices`. `image` is the module's `.ota.bin`.
 *
 * Resolves once the module has verified the image. The module then resets
 * onto the new firmware by itself, so expect the link to drop shortly after.
 * Do NOT arm the Shimmer3R's reboot-on-disconnect for it: rebooting the MCU
 * on that drop cuts the module's power while it is still switching images,
 * and it comes back on the old one (see
 * {@link Shimmer3RClient.updateBtModuleFirmware}).
 *
 * Starts at {@link IF820_OTA_FAST_CHUNK_SIZE}. If the first data write is
 * refused, the update is aborted and rerun at the next size down; if it goes
 * unanswered (the link has stalled), the link is dropped and re-opened to the
 * same device first - see {@link IF820_OTA_DEFAULT_CHUNK_SIZE} for why, and
 * `onRetry` for telling the host.
 *
 * One update at a time per device: a second call for a device whose update is
 * still running is refused before it touches the module. "Running" lasts
 * until any link work the update gave up on (a connect, reconnect or write
 * that timed out or was cancelled, which cannot itself be stopped) has
 * settled, since it may still change the link; dropping the link settles it.
 * A browser whose Bluetooth stack never settles such a call therefore keeps
 * the device unavailable for updates until the page is reloaded. Two runs would share
 * the control point, each hearing the other's status bytes, and interleave
 * their writes into the one image buffer the module has.
 */
declare function runIf820OtaUpdate(device: If820OtaDeviceLike, image: ArrayBuffer | Uint8Array, opts?: If820OtaOptions): Promise<If820OtaResult>;
/**
 * Resolves once no Bluetooth module update holds `device` - at once if none
 * does. An update that has failed or been cancelled can keep the device for
 * a while after its promise settles, until link work it gave up on has
 * settled too (see {@link runIf820OtaUpdate}); a host that locks its own UI
 * for the update waits on this before unlocking it.
 */
declare function whenIf820OtaDeviceIdle(device: If820OtaDeviceLike): Promise<void>;
/**
 * Compare two dotted version strings numerically (`'1.4.16.16'` vs
 * `'1.4.18.18'`). Missing fields count as 0. Returns <0, 0 or >0.
 */
declare function compareIf820Versions(a: string, b: string): number;
/**
 * True when the module reported by `readBtModuleVersion()` is an IF820
 * (CYW20820) on an older firmware than `latest`. Anything else — another
 * module family, or a version that was not reported — is false: a host must
 * never offer this image to a module it cannot identify.
 */
declare function isIf820UpdateAvailable(current: {
    family: string;
    version: string | null;
} | null | undefined, latest: string): boolean;
/**
 * The first Shimmer3R LogAndStream release the module update is offered on:
 * v1.01.022. It is the first to recover by itself once the module restarts on
 * its new image (it reboots the MCU, which re-reads the module version), and
 * the first to repair the SPP MTU an update leaves broken on v1.4.18.x, which
 * otherwise runs the classic link at a fraction of its speed. Older firmware
 * keeps reporting the old module version until it is power-cycled.
 */
declare const IF820_OTA_MIN_SENSOR_FIRMWARE: Readonly<{
    major: 1;
    minor: 1;
    internal: 22;
}>;
/** What {@link if820OtaSensorSupport} needs to know about the sensor. */
interface If820OtaSensorIdentity {
    /** GET_DEVICE_VERSION's hardware version (10 = Shimmer3R). */
    hardwareVersion: number | null | undefined;
    /** GET_FW_VERSION's firmware identifier (3 = LogAndStream). */
    firmwareId: number | null | undefined;
    major: number | null | undefined;
    minor: number | null | undefined;
    /** The third field, e.g. 22 in v1.01.022. */
    internal: number | null | undefined;
}
type If820OtaSensorSupport = {
    supported: true;
} | {
    supported: false;
    reason: 'unknown' | 'not-shimmer3r' | 'not-logandstream' | 'firmware-too-old';
    /** One sentence a host can show as it is. */
    message: string;
};
/**
 * Whether this sensor may have its Bluetooth module updated: a Shimmer3R
 * running LogAndStream {@link IF820_OTA_MIN_SENSOR_FIRMWARE} or later. A
 * sensor whose versions were not read is not supported - a host must never
 * offer the update to a sensor it cannot identify.
 */
declare function if820OtaSensorSupport(sensor: If820OtaSensorIdentity | null | undefined): If820OtaSensorSupport;

/**
 * The Shimmer3 / Shimmer3R event channel's records: the user button's and the
 * TTL input's edges, each with its own RTC time, written to an event file
 * beside every SD data file and, to a Bluetooth host that opts in, streamed as
 * in-stream frames.
 *
 * One record layout serves both. Format: log-and-stream-common
 * `docs/SHIMMER3_EVENT_CHANNEL.md` §4.2 (file) and
 * `docs/SHIMMER3_BT_COMMUNICATION_PROTOCOL.md` §7.15 (frame and status); the
 * encoder is `Events/shimmer_event_record.c`, whose host test pins the bytes of
 * the worked examples this module's tests decode.
 *
 * HARDWARE-VERIFY: decoded from the firmware's own encoder and doc examples
 * only; no event file or frame from a device has been read through this SDK.
 */
/** The RTC the records are timed by: 32768 ticks a second. */
declare const EVENT_TICKS_PER_SECOND = 32768;
/** Event file and record sizes, and the file's magic. */
declare const EVENT_FILE: Readonly<{
    readonly MAGIC: "SEVT";
    /** The only format version this decoder knows. */
    readonly FORMAT_VERSION: 1;
    readonly HEADER_LENGTH: 64;
    readonly RECORD_LENGTH: 16;
}>;
/** Record type, byte 0. 0x10 and up are reserved. */
declare const EVENT_RECORD_TYPE: Readonly<{
    /** An input changed. */
    readonly EDGE: 1;
    /** Each input's state at a file's open, or at a Bluetooth opt-in. */
    readonly INITIAL_STATE: 2;
    /** Nothing was recorded for 60 s; with {@link EVENT_RECORD_FLAG.FINAL}, the file's end. */
    readonly HEARTBEAT: 3;
    /** Edges were lost just before this point. */
    readonly OVERFLOW: 4;
}>;
/** Record flags, byte 1. Bit 6 is never written. */
declare const EVENT_RECORD_FLAG: Readonly<{
    /** The time was latched by a timer (TTL edges). */
    readonly HW_CAPTURE: 1;
    /** An edge the debounce first took as bounce, put back at its own time. */
    readonly SYNTHESIZED: 2;
    /** A TTL capture read more than 32.768 ms after it happened (Shimmer3R). */
    readonly LATE: 4;
    /** Reserved. */
    readonly STATE_STALE: 8;
    /** The last record of a file. */
    readonly FINAL: 128;
}>;
/** Record channel, byte 12. */
declare const EVENT_CHANNEL: Readonly<{
    readonly BUTTON: 0;
    readonly TTL: 1;
    /** Records that describe no one input: initial state, heartbeat. */
    readonly NONE: 255;
}>;
/** Bits of a record's state byte, and of a file header's or status's input mask. */
declare const EVENT_INPUT: Readonly<{
    readonly BUTTON: 1;
    readonly TTL: 2;
}>;
/** One record, decoded. */
interface EventRecord {
    /** {@link EVENT_RECORD_TYPE}. */
    type: number;
    /** {@link EVENT_RECORD_FLAG} bits. */
    flags: number;
    /**
     * Sequence number. In a file it continues across a split; over Bluetooth it
     * is the link's own, from 0 at the opt-in, so a gap is records the link lost.
     */
    seq: number;
    /** RTC ticks at 32768 Hz, all 64 bits. Its low 24 bits line up with a data packet's timestamp. */
    ticks: bigint;
    /** {@link EVENT_CHANNEL}. */
    channel: number;
    /** Every input's state after this record, {@link EVENT_INPUT} bits. */
    state: number;
    /** Whether the button is held after this record. */
    buttonDown: boolean;
    /** Whether the TTL input is high after this record. */
    ttlHigh: boolean;
    /** Edges lost so far this session (in a file) or since the opt-in (over Bluetooth); stops at 0xFFFF. */
    dropped: number;
}
/**
 * Decode the 16-byte record at `bytes[offset]`.
 *
 * @throws RangeError when fewer than 16 bytes remain
 */
declare function parseEventRecord(bytes: Uint8Array, offset?: number): EventRecord;
/** A short description of a record, such as `Button pressed` or `TTL low`. */
declare function describeEventRecord(rec: EventRecord): string;
/** Why an event file was opened, header byte 36. */
declare const EVENT_FILE_OPEN_REASON: Readonly<{
    readonly SESSION_START: 1;
    readonly SPLIT: 2;
}>;
/** An event file's 64-byte header, decoded. */
interface EventFileHeader {
    version: number;
    headerLength: number;
    recordLength: number;
    /** 3 Shimmer3, 10 Shimmer3R. */
    hardwareId: number;
    /** The data file's initial timestamp, all 64 bits: pair the two files by it. */
    fileOpenTicks: bigint;
    /**
     * Shimmer3: the offset from boot time to real-world time (as SD header bytes
     * 44-51), added to a record's ticks for real-world time. Shimmer3R: 0, its
     * RTC already counts real-world time.
     */
    rtcOffsetTicks: bigint;
    /** Config time, Unix seconds. */
    configTime: number;
    firmwareId: number;
    firmwareVersion: {
        major: number;
        minor: number;
        internal: number;
    };
    /** The first record's sequence number; non-zero after a split. */
    firstSeq: number;
    /** {@link EVENT_FILE_OPEN_REASON}. */
    openReason: number;
    /** Which inputs the file records, {@link EVENT_INPUT} bits. */
    inputs: number;
}
/** Thrown for bytes that are not an event file this decoder can read. */
declare class EventFileFormatError extends Error {
    constructor(message: string);
}
/** A decoded event file. */
interface EventFile {
    header: EventFileHeader;
    records: EventRecord[];
    /** Bytes after the last whole record, from a file cut short mid-write. */
    trailingBytes: number;
    /** Whether the file ends with a final record. Without one it was cut short, by a flat battery say. */
    complete: boolean;
}
/**
 * Decode an event file: `events/<experiment>/<session>/<NNN>` on the card, the
 * partner of `data/<experiment>/<session>/<NNN>`.
 *
 * The header's own lengths are honoured, so a later format with a longer header
 * or longer records still decodes, its extra bytes skipped.
 *
 * @throws EventFileFormatError when the magic, version or lengths are wrong
 */
declare function parseEventFile(bytes: Uint8Array): EventFile;
/**
 * A record's real-world time in Unix milliseconds: its ticks, plus the file's
 * RTC offset on a Shimmer3, at 32768 a second.
 *
 * HARDWARE-VERIFY: the Shimmer3 offset's sign follows the firmware
 * (`RTC_getRwcTimeDiffPtr`, added to the RTC for real-world time); no Shimmer3
 * event file has been decoded.
 */
declare function eventTicksToUnixMs(ticks: bigint, rtcOffsetTicks?: bigint): number;
/** Opcodes of the event channel's Bluetooth commands and responses. */
declare const EVENT_CHANNEL_OPCODES: Readonly<{
    /** `[0x8A][0xBB][len][record][CRC-16 LE]`, only to a host that opted in. */
    readonly EVENT_RECORD_RESPONSE: 187;
    readonly GET_EVENT_CHANNEL_STATUS_COMMAND: 185;
    /** `[ACK][0xBA][status × 9]`. */
    readonly EVENT_CHANNEL_STATUS_RESPONSE: 186;
}>;
/** The length of a frame with the firmware's 16-byte record: 21. */
declare const EVENT_FRAME_LENGTH: number;
/**
 * The length of the event record frame at `buf[at]`, or `NEED_MORE` when the
 * buffer ends before that can be told, or `RESYNC` when it is not one.
 *
 * The frame carries its own CRC-16 (seed 0xB0CA, as the link CRC) whatever
 * CRC mode the link is in, and never the link CRC on top. A frame is only
 * taken once that CRC checks out, which is what lets a parser find one between
 * stream data packets with confidence.
 */
declare function eventFrameLength(buf: Uint8Array, at?: number): number;
/**
 * Decode a whole record frame, `[0x8A][0xBB][len][record][CRC]`.
 *
 * @returns the record, or null when the bytes are not a frame whose CRC checks out
 */
declare function parseEventFrame(frame: Uint8Array): EventRecord | null;
/** The answer to `GET_EVENT_CHANNEL_STATUS_COMMAND` (0xB9). */
interface EventChannelStatus {
    /** Inputs the configuration enables, {@link EVENT_INPUT} bits. */
    inputsEnabled: number;
    /** The stream is on for this connection, as asked; the task applies it moments later. */
    streaming: boolean;
    /** An event file is open. */
    fileOpen: boolean;
    /** The event file was stopped by an error, this session or the last. */
    fileError: boolean;
    /** The TTL input is armed. */
    ttlArmed: boolean;
    /** The TTL input is switched off for a second after a flood. */
    ttlThrottled: boolean;
    /** Each input's state now, {@link EVENT_INPUT} bits. */
    state: number;
    /** The link's next sequence number. */
    nextSeq: number;
    /** Edges lost this session: the event file's dropped count. */
    sessionDropped: number;
    /** Records the link lost since the opt-in, because its queue was full. */
    linkLost: number;
}
/** Length of the status payload after the 0xBA opcode. */
declare const EVENT_CHANNEL_STATUS_LENGTH = 9;
/**
 * Decode the 9 status bytes that follow `EVENT_CHANNEL_STATUS_RESPONSE`.
 *
 * @throws RangeError when fewer than 9 bytes are given
 */
declare function parseEventChannelStatus(payload: Uint8Array): EventChannelStatus;

/**
 * The Shimmer3R audio recorder's status over Bluetooth (DEV-99): the two bits
 * it adds to status byte 1, and the answer to `GET_AUDIO_STATUS_COMMAND`.
 *
 * Format: log-and-stream-common `docs/SHIMMER3R_AUDIO.md` §5 and
 * `docs/SHIMMER3_BT_COMMUNICATION_PROTOCOL.md` §5.3; the builder is
 * shimmer3r-firmware `Shimmer_Driver/hal_AudioRecorder.c` `PlatAudio_buildStatus`.
 *
 * HARDWARE-VERIFY: decoded from the firmware source only; no unit has answered
 * this SDK yet.
 */
/** Opcodes of the audio status command and its response. Shimmer3R only. */
declare const AUDIO_OPCODES: Readonly<{
    /** `[0xBC]` → `[ACK][0xBD][status × 32]`. Answered while streaming too. */
    readonly GET_AUDIO_STATUS_COMMAND: 188;
    readonly AUDIO_STATUS_RESPONSE: 189;
}>;
/** Length of the status payload after the 0xBD opcode. */
declare const AUDIO_STATUS_LENGTH = 32;
/** The only payload version this decoder knows. */
declare const AUDIO_STATUS_VERSION = 1;
/** Status byte 1 bits the recorder sets, beside bit 0, USB plugged in. */
declare const AUDIO_STATUS_BITS: Readonly<{
    /** Audio is being captured for the current log. */
    readonly RECORDING: 2;
    /** This session's audio failed or was degraded; cleared when the next session starts. */
    readonly FAULT: 4;
}>;
/** Payload byte 2: the recorder's state. */
declare const AUDIO_STATE: Readonly<{
    /** Not configured, or not logging. */
    readonly OFF: 0;
    /** Logging has started and the files and the microphone are coming up. */
    readonly STARTING: 1;
    readonly RECORDING: 2;
    /** The session's recording ended normally. */
    readonly STOPPED: 3;
    /** Stopped for the rest of the session by a fault. */
    readonly FAULT: 4;
}>;
/**
 * Payload byte 3, and byte 97 of each audio file's header: the session's first
 * fault. {@link AUDIO_FAULT.OVERRUN} and {@link AUDIO_FAULT.FP_BEHIND} are
 * degradations, and recording carries on; the others stop it, and logging
 * carries on.
 */
declare const AUDIO_FAULT: Readonly<{
    readonly NONE: 0;
    /** A directory or file could not be made. */
    readonly OPEN: 1;
    /** The microphone would not start. */
    readonly CAPTURE: 2;
    /** A write to the card failed. */
    readonly WRITE: 3;
    /** The card fell further behind than the capture ring holds; the gap was written as silence. */
    readonly OVERRUN: 4;
    /** The fingerprint fell further behind than the ring holds, and skipped chunks. */
    readonly FP_BEHIND: 5;
}>;
/** A short description of a recorder state. */
declare function describeAudioState(state: number): string;
/** A short description of a fault. */
declare function describeAudioFault(fault: number): string;
/** Whether a fault stopped the recording, rather than degrading it. */
declare function isAudioFaultFatal(fault: number): boolean;
/** The answer to `GET_AUDIO_STATUS_COMMAND` (0xBC). Counters are this session's. */
interface AudioStatus {
    /** Payload version, 1. */
    version: number;
    /** The mode configured (byte 233, corrected), {@link AUDIO_MODE}. */
    mode: number;
    /** {@link AUDIO_STATE}. */
    state: number;
    /** The session's first fault, {@link AUDIO_FAULT}. */
    fault: number;
    /** Seconds recorded: of WAV in modes 2 and 3, of audio fingerprinted in mode 1. */
    seconds: number;
    /** Samples written as silence after an overrun. */
    silenceSamples: number;
    /** Times the main loop wrote ahead of the task list to save the capture ring. */
    escapeDrains: number;
    writeErrors: number;
    /** ADF error interrupts. */
    adfErrors: number;
    /** Of them, saturation: loud sound, and a start-up transient. */
    adfSaturation: number;
    fingerprintChunks: number;
    fingerprintChunksSkipped: number;
}
/**
 * Decode the 32 status bytes that follow `AUDIO_STATUS_RESPONSE`. A later
 * version's extra bytes are ignored.
 *
 * @throws RangeError when fewer than 32 bytes are given
 */
declare function parseAudioStatus(payload: Uint8Array): AudioStatus;

/**
 * Calibration-dump (0x9A GET_CALIB_DUMP) wire-format codec and the
 * calibration source-priority ladder.
 *
 * Ported from the Shimmer Java driver:
 *   ShimmerDevice.calibByteDumpParse (:4319-4406) / calibByteDumpGenerate (:4255-4310)
 *   CalibDetails.CALIB_READ_SOURCE (:20-28) — source priority ordering
 *
 * Dump layout (all multi-byte little-endian unless noted):
 *   0   u16  packet length (= dump.length − 2)
 *   2   8B   version object: HwID u16, FwID u16, FwMajor u16, FwMinor u8, FwInternal u8
 *   10+ records, each:
 *          u16  sensorId
 *          u8   range
 *          u8   calibLen
 *          8B   timestamp ticks (LSB first)
 *          calibLen bytes calibration payload (a 21-byte kinematic block for IMU)
 */
/**
 * Largest calibration dump a host will accept — `MAX_CALIB_DUMP_MAX`, the
 * ceiling the Java driver passes to every `readMem`/`writeMem` of the dump
 * (LiteProtocol.java:128, ShimmerDevice.java:87).
 *
 * A dump read starts by trusting a length the device sent, so it needs a bound:
 * without one, a corrupt or unprovisioned header can ask a host to page
 * through 65 kB of nothing. The firmware's own calibration RAM is smaller
 * still — `SHIMMER_CALIB_RAM_MAX` is 1024 bytes on both Shimmer3 and
 * Shimmer3R (`Calibration/shimmer_calibration.h:16-20`) — so a real device
 * cannot produce a dump anywhere near this ceiling; it is the Java driver's
 * number, kept so the two implementations reject the same inputs.
 */
declare const MAX_CALIB_DUMP_BYTES = 4096;
/** One record parsed from a calibration dump. */
interface CalibDumpRecord {
    sensorId: number;
    range: number;
    /** Calibration payload length (21 for a kinematic block). */
    calibLen: number;
    /** 8-byte calibration timestamp (LSB first). All-zero = default/seeded. */
    timestampTicks: Uint8Array;
    /** Raw calibration payload bytes. */
    calibBytes: Uint8Array;
    /** True when the timestamp is all-zero (a default/seeded calibration). */
    isDefault: boolean;
}
/** Version identity from a calibration dump header. */
interface CalibDumpVersion {
    hardwareId: number;
    firmwareId: number;
    firmwareMajor: number;
    firmwareMinor: number;
    firmwareInternal: number;
}
/** Parsed calibration dump. */
interface CalibDump {
    packetLength: number;
    version: CalibDumpVersion;
    records: CalibDumpRecord[];
}
/**
 * Parse a 0x9A calibration dump. Tolerant of a trailing partial record (the
 * Java loop `while(remainingBytes.length>12)` stops before an incomplete one).
 * An all-zero buffer yields an empty record list (Java early-returns).
 */
declare function parseCalibDump(bytes: Uint8Array): CalibDump;
/**
 * Serialize a calibration dump (inverse of {@link parseCalibDump}) — used by
 * tests to build round-trippable fixtures.
 */
declare function generateCalibDump(version: CalibDumpVersion, records: CalibDumpRecord[]): Uint8Array;
/**
 * Calibration read-source priority ladder (CalibDetails.CALIB_READ_SOURCE
 * :20-28). A calibration from a higher-priority source overrides one from a
 * lower-priority source; equal priority also overrides (Java uses `>=`).
 */
declare const CALIB_READ_SOURCE: Readonly<{
    readonly UNKNOWN: 0;
    readonly SD_HEADER: 1;
    readonly LEGACY_BT_COMMAND: 2;
    readonly INFOMEM: 3;
    readonly RADIO_DUMP: 4;
    readonly FILE_DUMP: 5;
    readonly USER_MODIFIED: 6;
}>;
type CalibReadSource = (typeof CALIB_READ_SOURCE)[keyof typeof CALIB_READ_SOURCE];
/**
 * Whether a new calibration from `incoming` should replace one currently held
 * from `current`. Mirrors the Java guard in CalibDetails.parseCalibDump:
 *   `if (calibTimeMs > getCalibTimeMs()
 *        || calibReadSource.ordinal() >= getCalibReadSource().ordinal())`
 *
 * The timestamp arguments are optional and additive: when both are supplied a
 * strictly-newer incoming calibration timestamp wins regardless of source
 * priority (a fresher on-device calibration overrides a stale higher-priority
 * one). Omitting them falls back to the source-ordinal comparison alone, which
 * preserves the previous behaviour.
 */
declare function shouldOverrideCalibration(current: CalibReadSource, incoming: CalibReadSource, currentTimeMs?: number, incomingTimeMs?: number): boolean;

/**
 * A Shimmer3 still holding the pre-2025 KXTC9-2050 default calibration
 * (DEV-1528; the rule was agreed on DEV-1521).
 *
 * The KXTC9-2050 low-noise accelerometer's output is ratiometric to its
 * supply: Kionix specifies 1.65 V at zero g and 660 mV/g at Vdd = 3.3 V, with
 * an offset and a sensitivity ratiometric error. Every Shimmer3 board that
 * carries it runs it from the 3.0 V rail that is also the ADC's reference, so
 * it reads 2047 at zero g and 83 counts per m/s², the KXRB5-2042's figures and
 * this SDK's `shimmer3-new` defaults. Firmware before DEV-4 (log-and-stream-common
 * `8dce5c2`, Feb 2025) wrote 2253 and 92, the 3.3 V figures, into a new-IMU
 * unit's own default calibration record, and a unit first set up then still
 * carries that record. Applied as it stands, it makes the low-noise accel read
 * gravity about 17 % high.
 *
 * The rule is to warn, never to substitute: a host that quietly applied
 * 2047/83 instead would change a customer's calibrated output partway through
 * their use, after nothing more than an update. So the record stays in force,
 * output stays exactly as it was, and the user is told to recalibrate.
 */

/** The offset the pre-2025 firmware wrote for a KXTC9-2050, per axis. */
declare const STALE_KXTC9_DEFAULT_OFFSET = 2253;
/** The sensitivity the pre-2025 firmware wrote for a KXTC9-2050, per axis. */
declare const STALE_KXTC9_DEFAULT_SENSITIVITY = 92;
/** What a host tells the user once per connection or SD file when it finds the record. */
declare const STALE_LN_ACCEL_DEFAULT_WARNING: string;
/**
 * True when a Shimmer3 low-noise accel calibration is exactly the pre-2025
 * KXTC9-2050 default: offset 2253 and sensitivity 92 on every axis, with the
 * Kionix default alignment.
 *
 * Values alone decide it, with no timestamp or board condition: the firmware
 * wrote the record with a zero timestamp, but a host that wrote its own old
 * defaults back to a unit would have stored the same values with a real one,
 * and either way they are wrong for the hardware. A real calibration never
 * lands on exactly these numbers. Callers apply it to a Shimmer3's low-noise
 * accel only; a Shimmer3R's LSM6DSV has nothing to do with it.
 */
declare function isStaleKxtc9DefaultCalibration(cal: Pick<KinematicCalibration, 'offset' | 'sensitivity' | 'alignment'> | null | undefined): boolean;

/**
 * Public types for the Shimmer3-family InfoMem (configuration-memory) codec.
 *
 * The InfoMem is the 384-byte region of the MSP430/STM32 microcontroller
 * memory that holds a Shimmer's full device configuration (sampling rate,
 * enabled sensors, calibration, SD-logging / trial settings, sync node list,
 * …). It is the SAME configuration surface the Consensys desktop app reads and
 * writes when a Shimmer3/3R is docked — see the Java driver's
 * `ShimmerObject#configBytesParse` / `#configBytesGenerate` and
 * `ConfigByteLayoutShimmer3`.
 *
 * This module ports the read/parse and generate/write halves so a docked
 * Shimmer can be configured over the dock UART (configure-while-docked).
 */
/**
 * Firmware / hardware identity needed to resolve the correct InfoMem byte
 * layout (the Java `ConfigByteLayoutShimmer3` constructor mutates offsets and
 * the address base by firmware version and hardware id). This is exactly the
 * information the wired VER response already yields
 * ({@link import('../dock/protocol.js').WiredVersionInfo}).
 */
interface InfoMemContext {
    /** Hardware version code (HW_ID): Shimmer3 = 3, Shimmer3R = 10. */
    hardwareVersion: number;
    /** Firmware identifier (FW_ID): BtStream = 1, SDLog = 2, LogAndStream = 3, StroKare = 15. */
    firmwareId: number;
    /** Firmware version triplet. */
    firmwareVersion: {
        major: number;
        minor: number;
        internal: number;
    };
    /**
     * Whether the firmware has the event channel and configuration byte 232
     * (DEV-971), as the device itself answered: `Shimmer3RClient.supportsEventChannel`.
     * Absent or false leaves byte 232 out of the layout and the field schema.
     */
    eventChannel?: boolean;
    /**
     * Whether the firmware has audio recording and configuration byte 233
     * (DEV-99), as the device itself answered: `Shimmer3RClient.supportsAudio`.
     * Absent or false leaves byte 233 out of the layout and the field schema.
     * Only a Shimmer3R has a microphone; its field is Shimmer3R-only.
     */
    audio?: boolean;
}
/**
 * IMU sensor rate/range settings held in the InfoMem config-setup bytes.
 *
 * The SAME bits mean different things on Shimmer3 and Shimmer3R because the
 * firmware reuses them for the newer parts — the field names here follow the
 * firmware `gConfigBytes` struct (the neutral, part-independent naming), with
 * each Java accessor named in the JSDoc.
 */
interface InfoMemImuConfig {
    /**
     * Wide-range accel range. ConfigSetupByte0 (idx 6) bits 2-3
     * (`bitShiftLSM303DLHCAccelRange`, FW `wrAccelRange`). LSM303DLHC/LSM303AH on
     * Shimmer3, LIS2DW12 on Shimmer3R; 0-3 = ±2/4/8/16 g on both.
     */
    wrAccelRange: number;
    /**
     * Wide-range accel sampling rate. ConfigSetupByte0 bits 4-7
     * (`bitShiftLSM303DLHCAccelSamplingRate`, FW `wrAccelRate`). Register-code
     * enum whose labels depend on the part AND on {@link wrAccelLpm}.
     */
    wrAccelRate: number;
    /**
     * Wide-range accel low-power mode. ConfigSetupByte0 bit 1
     * (`bitShiftLSM303DLHCAccelLPM`, FW `wrAccelLpModeLsb`).
     *
     * The firmware also has a `wrAccelLpModeMsb` at ConfigSetupByte4 bit 1 with
     * no Java equivalent; it is not modelled and its bit survives round-trip.
     */
    wrAccelLpm: boolean;
    /**
     * Wide-range accel high-resolution mode. ConfigSetupByte0 bit 0
     * (`bitShiftLSM303DLHCAccelHRM`, FW `wrAccelHrMode`).
     */
    wrAccelHrm: boolean;
    /**
     * Gyro range — COMPOSITE. Low 2 bits at ConfigSetupByte2 (idx 8) bits 0-1
     * (`bitShiftMPU9150GyroRange`, FW `gyroRangeLsb`) plus, on Shimmer3R only, a
     * 3rd bit at ConfigSetupByte4 (idx 130) bit 2 (`bitShiftLSM6DSVGyroRangeMSB`,
     * FW `gyroRangeMsb`), combined as `(msb << 2) | lsb`
     * (SensorLSM6DSV.java:1017). 0-3 on Shimmer3 (MPU9x50 ±250…±2000 dps), 0-5
     * on Shimmer3R (LSM6DSV ±125…±4000 dps).
     */
    gyroRange: number;
    /**
     * IMU accel+gyro sampling rate — the whole of ConfigSetupByte1 (idx 7)
     * (`bitShiftMPU9150AccelGyroSamplingRate`, FW `gyroRate`). A raw MPU9x50
     * rate-divider byte 0-255 on Shimmer3; an LSM6DSV ODR enum 0-12 on
     * Shimmer3R.
     */
    imuRate: number;
    /**
     * Mag range. ConfigSetupByte2 bits 5-7 (`bitShiftLSM303DLHCMagRange`).
     * On Shimmer3 this is the LSM303DLHC mag range (FW `magRange`, 1-7); on
     * Shimmer3R the firmware names it `altMagRange` and it carries the LIS3MDL
     * ALT-mag range 0-3 (SensorLIS3MDL.java:806) — the LIS2MDL "mag" has a fixed
     * range and its range write is commented out in SensorLIS2MDL.java:579.
     */
    magRange: number;
    /**
     * Mag sampling rate. ConfigSetupByte2 bits 2-4
     * (`bitShiftLSM303DLHCMagSamplingRate`, FW `magRate`). NOT composite: the
     * declared `bitShiftLIS2MDLMagRateMSB` is commented out in both
     * SensorLIS2MDL.configBytesGenerate (@581) and .configBytesParse (@602), and
     * the firmware struct has no mag-rate MSB bit anywhere.
     */
    magRate: number;
    /**
     * ConfigSetupByte3 (idx 9) bits 6-7 (`bitShiftMPU9150AccelRange`). On
     * Shimmer3 the ALT-accel (MPU9x50) range (FW `altAccelRange`); on Shimmer3R
     * the firmware names the same bits `lnAccelRange` and Java writes the
     * LSM6DSV low-noise accel range there (SensorLSM6DSV.java:979). 0-3 =
     * ±2/4/8/16 g in both cases.
     */
    altAccelRange: number;
    /**
     * Pressure oversampling ratio — COMPOSITE. Low 2 bits at ConfigSetupByte3
     * bits 4-5 (`bitShiftBMPX80PressureResolution`, FW
     * `pressureOversamplingRatioLsb`) plus, on Shimmer3R only, a 3rd bit at
     * ConfigSetupByte4 bit 0 (`bitShiftBMP390PressureResolution`, FW
     * `pressureOversamplingRatioMsb`), combined as `(msb << 2) | lsb`
     * (SensorBMP390.java:490, SensorBMP581.java:371). 0-3 on Shimmer3
     * (BMP180/BMP280), 0-5 (BMP390) / 0-7 (BMP581) on Shimmer3R.
     */
    pressureOversampling: number;
    /**
     * Alt-mag (LIS3MDL) sampling rate. ConfigSetupByte5 (idx 131) bits 0-5
     * (`maskLIS3MDLAltMagSamplingRate` 0x3F, SensorLIS3MDL.java:809; FW
     * `altMagRate`). Raw LIS3MDL CTRL_REG1 code, e.g. 0x01 = 1000 Hz.
     *
     * The byte means this on **both** generations — the field sits outside every
     * `#if` in the shared firmware's config struct (`Configuration/
     * shimmer_config.h`, "Idx 131") — but only a Shimmer3R carries the LIS3MDL
     * it configures, so on a Shimmer3 it is inert rather than absent. It is
     * parsed and written back unconditionally so a read-modify-write preserves
     * whatever the byte held; a host should offer it only where the hardware has
     * the part, which is what the field schema's `appliesTo` expresses.
     */
    altMagRate: number;
    /**
     * Alt-accel (ADXL371) sampling rate. ConfigSetupByte4 bits 6-7
     * (`bitShiftADXL371AltAccelSamplingRate`, SensorADXL371.java:356; FW
     * `altAccelRate`). 0-3 = 320/640/1280/2560 Hz.
     *
     * As with {@link InfoMemImuConfig.altMagRate}, the byte carries this meaning
     * on both generations and is inert on a Shimmer3, which has no ADXL371.
     */
    altAccelRate: number;
}
/** SD-logging / sync timing bytes in InfoMem C. */
interface InfoMemSdConfig {
    /**
     * Sync broadcast interval in seconds. `idxSDBTInterval` (idx 219, FW
     * `btIntervalSecs`), ShimmerObject.java:5313.
     */
    btInterval: number;
    /**
     * Estimated experiment length in SECONDS, big-endian u16 at idx 220 (MSB) /
     * 221 (LSB) — ShimmerObject.java:5316-5317, used for SD sync.
     *
     * The unit is the firmware's, which is the byte-level oracle here: the
     * struct field is `experimentLengthEstimatedInSecMsb/Lsb` and its accessors
     * are `ShimConfig_experimentLengthEstimatedInSecSet/Get`
     * (log-and-stream-common `Configuration/shimmer_config.h:403-404, 539-540`).
     * The Java accessor `getTrialDurationEstimatedInSecs()` agrees; only Java's
     * layout comment ("Maximum and Estimated Length in minutes") disagrees, and
     * it is wrong for this field.
     *
     * This property was called `estimatedExpLengthMin` up to 0.1.25 — a name
     * that asserted minutes for a value the firmware counts in seconds.
     */
    estimatedExpLengthSec: number;
    /**
     * Maximum experiment length (auto-stop) in MINUTES, big-endian u16 at idx
     * 222 (MSB) / 223 (LSB) — ShimmerObject.java:5318-5319.
     *
     * Minutes here and seconds above is the firmware's own asymmetry, not a
     * transcription slip: the struct field is
     * `experimentLengthMaxInMinutesMsb/Lsb` (`shimmer_config.h:405-406`). The
     * Java accessor `getTrialDurationMaximumInSecs()` is the one that is wrong
     * about this one.
     */
    maxExpLengthMin: number;
}
/**
 * The six 21-byte kinematic calibration blocks, kept VERBATIM (bias/
 * sensitivity big-endian i16, alignment 3×3 i8 ×0.01 — see
 * `parseKinematicCalibBlock` / `generateKinematicCalibBlock` in
 * `devices/calibration/kinematic.ts`). The codec never re-encodes them, so an
 * unedited config round-trips byte-identically; a caller that wants to change
 * a calibration replaces the whole 21-byte array.
 */
interface InfoMemCalibrationBlocks {
    /** Low-noise accel: `idxAnalogAccelCalibration` (34), FW NV_LN_ACCEL_CALIBRATION. */
    lnAccel: Uint8Array;
    /** Gyro: `idxMPU9150GyroCalibration` (55), FW NV_GYRO_CALIBRATION. */
    gyro: Uint8Array;
    /** Mag: `idxLSM303DLHCMagCalibration` (76), FW NV_MAG_CALIBRATION. */
    mag: Uint8Array;
    /** Wide-range accel: `idxLSM303DLHCAccelCalibration` (97), FW NV_WR_ACCEL_CALIBRATION. */
    wrAccel: Uint8Array;
    /**
     * Alt-accel (ADXL371): `idxADXL371AltAccelCalibration` (133), FW
     * NV_ALT_ACCEL_CALIBRATION. Shimmer3R only — on Shimmer3 those bytes are the
     * (unmodelled) MPL accel calibration region, so the field is absent.
     */
    altAccel?: Uint8Array;
    /**
     * Alt-mag (LIS3MDL): `idxLIS3MDLAltMagCalibration` (154), FW
     * NV_ALT_MAG_CALIBRATION. Shimmer3R only — on Shimmer3 those bytes are the
     * (unmodelled) MPL mag calibration region, so the field is absent.
     */
    altMag?: Uint8Array;
}
/**
 * A decoded Shimmer3/3R device configuration. Read via {@link parseInfoMem};
 * write via {@link generateInfoMem}. Field-level semantics mirror the Java
 * `ShimmerObject` config accessors.
 */
interface InfoMemDeviceConfig {
    /** Sampling rate in Hz (`32768 / divider`, divider stored LSB-first at bytes 0-1). */
    samplingRateHz: number;
    /**
     * Enabled-sensors bitmap. Bits 0-23 are sensors bytes 0-2 (always present);
     * bits 24-39 (sensors bytes 3-4) are only populated on MPL firmware
     * (Shimmer3 + SDLog in [0.7.0, 0.8.0)), which no supported device runs, so in
     * practice this is a 24-bit field. Kept as a `number` (max 40 bits < 2^53).
     */
    enabledSensors: number;
    /** Derived-channels bitmap (up to 8 bytes / 64 bits → `bigint`). */
    derivedSensors: bigint;
    /** GSR range (ConfigSetupByte3 bits 1-3): 0-3 fixed, 4 = auto. */
    gsrRange: number;
    /** Internal expansion-board power enable (ConfigSetupByte3 bit 0). */
    expPowerEnabled: boolean;
    /** Device (Shimmer) name, ≤ 12 ASCII chars. */
    deviceName: string;
    /** Trial / experiment name, ≤ 12 ASCII chars. */
    trialName: string;
    /** Configuration timestamp (Unix seconds), stored big-endian at config-time bytes. */
    configTime: number;
    /** SD-logging / multi-Shimmer trial settings. */
    trial: {
        /** Trial id byte. */
        id: number;
        /** Number of Shimmers in the trial. */
        numShimmers: number;
        /** Sync-when-logging (ExperimentConfig0 bit 2). */
        syncWhenLogging: boolean;
        /** This Shimmer is the sync master (ExperimentConfig0 bit 1). */
        masterShimmer: boolean;
        /** Start logging on button press (ExperimentConfig0 bit 5). */
        buttonStart: boolean;
        /** Single-touch start (ExperimentConfig1 bit 7). */
        singleTouch: boolean;
        /** TCXO enabled (ExperimentConfig1 bit 4). */
        tcxo: boolean;
        /** Bluetooth disabled while logging (ExperimentConfig0 bit 3). */
        disableBluetooth: boolean;
    };
    /**
     * Configuration byte 232 as stored: the button mode, log triggers and TTL
     * input of LogAndStream firmware with the event channel (DEV-971).
     *
     * Kept raw, so a config read and written back unedited leaves it exactly as it
     * was. Read it through `decodeButtonLogMode` or `describeButtonLogMode`, which
     * apply the firmware's own rules: 0xFF, what older firmware leaves there, and
     * any other value the firmware cannot act on read as 0, "as before". Write it
     * with `encodeButtonLogMode`. 0 unless {@link InfoMemContext.eventChannel}
     * says the firmware has the byte.
     */
    buttonLogMode: number;
    /**
     * Configuration byte 233 as stored: what a Shimmer3R records from its
     * microphone while it logs to SD (DEV-99), and in bit 4 whether it samples
     * the sound level into the data as channel 0x38 (DEV-1413; read it with
     * `soundLevelEnabled`, set it with `withSoundLevel` or `joinAudioMode`).
     *
     * Kept raw, so a config read and written back unedited leaves it exactly as
     * it was. Read it through `audioModeOf`, which applies the firmware's own
     * rule: 0xFF, what older firmware leaves there, and any other value the
     * firmware cannot act on read as 0, off. Write it with `encodeAudioMode`,
     * and ask the user first for a mode that records speech
     * (`audioModeRecordsSpeech`). 0 unless {@link InfoMemContext.audio} says the
     * firmware has the byte.
     */
    audioMode: number;
    /** Bluetooth baud-rate index byte. */
    btBaudRate: number;
    /**
     * MAC address as read from InfoMem, 12-char UPPERCASE hex. Read-only /
     * informational: on a device write the MAC is forced to all-0xFF so the
     * firmware re-reads it from the Bluetooth transceiver (see
     * {@link generateInfoMem}).
     */
    macAddress: string;
    /** Raw 10-byte ADS1292R chip-1 (EXG1) register bank. */
    exg1: Uint8Array;
    /** Raw 10-byte ADS1292R chip-2 (EXG2) register bank. */
    exg2: Uint8Array;
    /** IMU rate/range settings from the config-setup bytes. */
    imu: InfoMemImuConfig;
    /** SD-logging interval / experiment-length bytes. */
    sd: InfoMemSdConfig;
    /** The six 21-byte kinematic calibration blocks, verbatim. */
    calibration: InfoMemCalibrationBlocks;
    /**
     * Multi-Shimmer sync node MAC list (InfoMem B, `idxNode0` = 256 + i*6, at
     * most 21 entries), as 12-char UPPERCASE hex. Parsing stops at the first
     * all-0xFF slot (ShimmerObject.java:5359-5366); generate pads the unused
     * slots back to 0xFF.
     */
    syncNodes: string[];
    /** The full InfoMem bytes this config was parsed from (defensive copy). */
    raw: Uint8Array;
    /**
     * False when the first 6 InfoMem bytes are all 0xFF — an unconfigured device
     * (the Java driver loads defaults in this case). When false, the decoded
     * fields are neutral defaults and only {@link raw} is meaningful.
     */
    valid: boolean;
}

/**
 * Firmware/hardware-conditional InfoMem byte-layout resolution for Shimmer3
 * and Shimmer3R.
 *
 * Ported verbatim from the Java driver:
 *   com.shimmerresearch.driver.shimmer2r3.ConfigByteLayoutShimmer3
 *     (field initialisers + the constructor @324-412 that mutates offsets and
 *      the InfoMem address base by firmware version / hardware id)
 *   com.shimmerresearch.driver.ConfigByteLayout (address defaults @36-40,
 *     checkConfigBytesValid @90)
 *   com.shimmerresearch.driverUtilities.UtilShimmer#compareVersions (@580-629)
 *   com.shimmerresearch.driverUtilities.ShimmerVerObject
 *     (#isSupportedMpl @390, #isSupportedEightByteDerivedSensors @472)
 *   com.shimmerresearch.driver.ShimmerDevice#isSupportedSdLogSync (@2091)
 *
 * Everything here is pure so it can be unit-tested with byte fixtures.
 */

/** Hardware version codes (`ShimmerVerDetails.HW_ID`). */
declare const HW_ID: Readonly<{
    readonly SHIMMER_3: 3;
    readonly SHIMMER_3R: 10;
}>;
/** Firmware identifier codes (`ShimmerVerDetails.FW_ID`). */
declare const FW_ID: Readonly<{
    readonly BTSTREAM: 1;
    readonly SDLOG: 2;
    readonly LOGANDSTREAM: 3;
    readonly GQ_802154: 9;
    readonly SHIMMER4_SDK_STOCK: 12;
    readonly STROKARE: 15;
}>;
/** `ShimmerVerDetails.ANY_VERSION` — wildcard for a version-field comparison. */
declare const ANY_VERSION = -1;
/** Total InfoMem config length used by Shimmer3/3R (D+C+B pages). */
declare const INFOMEM_SIZE = 384;
/** One InfoMem page (D/C/B) = 128 bytes; also the UART transfer chunk size. */
declare const INFOMEM_PAGE_SIZE = 128;
/** Number of validity sentinel bytes checked at the start of the InfoMem. */
declare const INFOMEM_VALIDITY_BYTES = 6;
/** Legacy MSP430 absolute page addresses (`ConfigByteLayout` defaults). */
declare const INFOMEM_ADDR_LEGACY: Readonly<{
    readonly D: 6144;
    readonly C: 6272;
    readonly B: 6400;
}>;
/** 0-based flat page addresses used by newer firmware / all Shimmer3R. */
declare const INFOMEM_ADDR_FLAT: Readonly<{
    readonly D: 0;
    readonly C: 128;
    readonly B: 256;
}>;
/**
 * True when the context firmware matches `fwId` (or `fwId` is
 * {@link ANY_VERSION}) AND the context version is >= the given threshold.
 * Major/minor use strict `>`, internal uses `>=`, exactly as
 * `UtilShimmer.compareVersions` (UtilShimmer.java:582-629). Passing
 * {@link ANY_VERSION} for the version fields makes the version test always pass
 * (any real version is `> -1`), matching the Java `ANY_VERSION` idiom.
 */
declare function fwCompare(ctx: InfoMemContext, fwId: number, major: number, minor: number, internal: number): boolean;
/**
 * `ShimmerVerObject#isSupportedMpl` (@390): Shimmer3 + SDLog in the half-open
 * window [0.7.0, 0.8.0). No supported/target device runs this, so enabled-
 * sensor bytes 3-4 (bits 24-39) are effectively never populated.
 */
declare function isSupportedMpl(ctx: InfoMemContext): boolean;
/**
 * `ShimmerVerObject#isSupportedEightByteDerivedSensors` (@472): SDLog>=0.13.1,
 * LogAndStream>=0.7.1, GQ_802154>=0.3.2, Shimmer4>=0.0.23, or StroKare (any).
 */
declare function isSupportedEightByteDerivedSensors(ctx: InfoMemContext): boolean;
/**
 * `ShimmerDevice#isSupportedSdLogSync` (@2091): SDLog (any), Shimmer3R+
 * LogAndStream (any), Shimmer3+LogAndStream>=0.16.11, or StroKare. Gates the
 * trial id / number-of-Shimmers, sync bits, sync-node list.
 */
declare function isSupportedSdLogSync(ctx: InfoMemContext): boolean;
/**
 * SDLog / LogAndStream / StroKare firmware — the family that stores the
 * experiment-config bytes (button-start, disable-BT, TCXO) and honours the
 * device-write MAC-0xFF + config-file-creation-flag semantics
 * (ShimmerObject.java:5035,5054,5278,5312,5320).
 */
declare function isSdLoggingFirmware(ctx: InfoMemContext): boolean;
/**
 * A fully-resolved InfoMem byte layout: every offset already reflects the
 * firmware/hardware-conditional mutations from the Java constructor, so callers
 * index directly without re-deriving branches.
 */
interface InfoMemLayout {
    addrD: number;
    addrC: number;
    addrB: number;
    /** True when the flat 0-based address base is used (vs. legacy 0x1800). */
    flatAddressing: boolean;
    idxSamplingRate: number;
    idxBufferSize: number;
    idxSensors0: number;
    idxSensors1: number;
    idxSensors2: number;
    idxConfigSetupByte0: number;
    idxConfigSetupByte1: number;
    idxConfigSetupByte2: number;
    idxConfigSetupByte3: number;
    idxExg1: number;
    idxExg2: number;
    idxBtCommBaudRate: number;
    /** LN-accel (KXRB5/KXTC9 on Shimmer3, LSM6DSV accel on Shimmer3R) 21-byte kinematic calib block. */
    idxAnalogAccelCalibration: number;
    /** Gyro (MPU9x50 on Shimmer3, LSM6DSV on Shimmer3R) 21-byte kinematic calib block. */
    idxMPU9150GyroCalibration: number;
    /** Mag (LSM303DLHC/AH on Shimmer3, LIS2MDL on Shimmer3R) 21-byte kinematic calib block. */
    idxLSM303DLHCMagCalibration: number;
    /** WR-accel (LSM303DLHC/AH on Shimmer3, LIS2DW12 on Shimmer3R) 21-byte kinematic calib block. */
    idxLSM303DLHCAccelCalibration: number;
    /** Alt-accel (ADXL371, Shimmer3R only) 21-byte kinematic calib block. */
    idxADXL371AltAccelCalibration: number;
    /** Alt-mag (LIS3MDL, Shimmer3R only) 21-byte kinematic calib block. */
    idxLIS3MDLAltMagCalibration: number;
    idxDerivedSensors0: number;
    idxDerivedSensors1: number;
    idxDerivedSensors2: number;
    idxDerivedSensors3: number;
    idxDerivedSensors4: number;
    idxDerivedSensors5: number;
    idxDerivedSensors6: number;
    idxDerivedSensors7: number;
    idxSensors3: number;
    idxSensors4: number;
    idxConfigSetupByte4: number;
    idxConfigSetupByte5: number;
    idxConfigSetupByte6: number;
    idxSDShimmerName: number;
    idxSDEXPIDName: number;
    idxSDConfigTime0: number;
    idxSDConfigTime1: number;
    idxSDConfigTime2: number;
    idxSDConfigTime3: number;
    idxSDMyTrialID: number;
    idxSDNumOfShimmers: number;
    idxSDExperimentConfig0: number;
    idxSDExperimentConfig1: number;
    idxSDBTInterval: number;
    idxEstimatedExpLengthMsb: number;
    idxEstimatedExpLengthLsb: number;
    idxMaxExpLengthMsb: number;
    idxMaxExpLengthLsb: number;
    idxMacAddress: number;
    idxSDConfigDelayFlag: number;
    /**
     * Configuration byte 232 (`NV_BUTTON_LOG_MODE`): button mode, log triggers
     * and the TTL input, on LogAndStream firmware with the event channel
     * (DEV-971). See `devices/events/buttonLogMode.ts`.
     *
     * Undefined unless {@link InfoMemContext.eventChannel} says the firmware has
     * it. LogAndStream_Shimmer3R v1.01.026 is the first Shimmer3R release with
     * it, and no Shimmer3 release has it yet. The development builds before a
     * release report the version of the release before them, so a host asks the
     * device (`Shimmer3RClient.supportsEventChannel`). Older firmware
     * never writes the byte and leaves it at 0xFF, which reads as "as before".
     */
    idxButtonLogMode?: number;
    /**
     * Configuration byte 233 (`NV_AUDIO_MODE`): what a Shimmer3R records from
     * its microphone while it logs to SD (DEV-99). See `devices/audio/mode.ts`.
     *
     * Undefined unless {@link InfoMemContext.audio} says the firmware has it, as
     * `Shimmer3RClient.supportsAudio` answers: from LogAndStream_Shimmer3R
     * v1.01.026, the first release with it, by the version alone; on v1.01.025,
     * which the development builds before it report, by asking the device.
     * Older firmware leaves the byte at 0xFF, which reads as off.
     */
    idxAudioMode?: number;
    idxBtFactoryReset: number;
    idxNode0: number;
    /** `ConfigByteLayoutShimmer3.lengthGeneralCalibrationBytes` (@238) — always 21. */
    lengthGeneralCalibrationBytes: number;
    supportsMpl: boolean;
    supportsEightByteDerived: boolean;
    supportsSdLogSync: boolean;
    isSdLoggingFirmware: boolean;
    /** True for HW_ID.SHIMMER_3R — gates the Shimmer3R-only composite MSB bits. */
    isShimmer3R: boolean;
}
declare const MAX_SYNC_NODES = 21;
/** One 21-byte kinematic calibration block (`lengthGeneralCalibrationBytes`). */
declare const GENERAL_CALIBRATION_LENGTH = 21;
/**
 * Bit positions within the InfoMem config-setup bytes. Every entry cites its
 * `ConfigByteLayoutShimmer3` declaration; where the Java DECLARATION comment
 * ("//Config ByteN") disagrees with the byte the Java code actually indexes, or
 * with the firmware `gConfigBytes` struct, the firmware wins and the
 * disagreement is called out inline.
 */
declare const BIT_SHIFT: Readonly<{
    /** WR-accel sampling rate. `bitShiftLSM303DLHCAccelSamplingRate` (@124); FW `wrAccelRate` bits 4-7. */
    readonly WR_ACCEL_RATE: 4;
    /** WR-accel range. `bitShiftLSM303DLHCAccelRange` (@126); FW `wrAccelRange` bits 2-3. */
    readonly WR_ACCEL_RANGE: 2;
    /** WR-accel low-power mode (LSB). `bitShiftLSM303DLHCAccelLPM` (@129); FW `wrAccelLpModeLsb` bit 1. */
    readonly WR_ACCEL_LPM: 1;
    /** WR-accel high-resolution mode. `bitShiftLSM303DLHCAccelHRM` (@132); FW `wrAccelHrMode` bit 0. */
    readonly WR_ACCEL_HRM: 0;
    /** IMU (MPU9x50 / LSM6DSV) accel+gyro rate. `bitShiftMPU9150AccelGyroSamplingRate` (@139); FW `gyroRate`. */
    readonly IMU_RATE: 0;
    /** Mag range. `bitShiftLSM303DLHCMagRange` (@143); FW `magRange` (S3) / `altMagRange` (S3R) bits 5-7. */
    readonly MAG_RANGE: 5;
    /** Mag sampling rate. `bitShiftLSM303DLHCMagSamplingRate` (@145); FW `magRate` bits 2-4. */
    readonly MAG_RATE: 2;
    /** Gyro range, LOW 2 bits. `bitShiftMPU9150GyroRange` (@147); FW `gyroRangeLsb` bits 0-1. */
    readonly GYRO_RANGE_LSB: 0;
    /** Alt-accel range (S3 MPU9x50) / LN-accel range (S3R LSM6DSV). `bitShiftMPU9150AccelRange` (@150); FW bits 6-7. */
    readonly ALT_ACCEL_RANGE: 6;
    /** Pressure oversampling, LOW 2 bits. `bitShiftBMPX80PressureResolution` (@152); FW `pressureOversamplingRatioLsb` bits 4-5. */
    readonly PRESSURE_OVERSAMPLING_LSB: 4;
    readonly GSR_RANGE: 1;
    readonly EXP_POWER: 0;
    /**
     * Alt-accel (ADXL371) sampling rate. `bitShiftADXL371AltAccelSamplingRate`
     * (@161) used with `idxConfigSetupByte4` in SensorADXL371.java:356/370;
     * FW `altAccelRate` bits 6-7 of idx 130. Java and firmware AGREE.
     */
    readonly ALT_ACCEL_RATE: 6;
    /**
     * Gyro range MSB (3rd bit). `bitShiftLSM6DSVGyroRangeMSB` (@163) used with
     * `idxConfigSetupByte4` in SensorLSM6DSV.java:980/1015; FW `gyroRangeMsb`
     * bit 2 of idx 130. Java and firmware AGREE.
     */
    readonly GYRO_RANGE_MSB: 2;
    /**
     * Pressure oversampling MSB (3rd bit). Java declares this as
     * `bitShiftBMP390PressureResolution` under a "//Config Byte0" comment
     * (@134-135) — that comment is WRONG: both SensorBMP390.java:499 and
     * SensorBMP581.java:380 index `idxConfigSetupByte4`, and the firmware struct
     * has `pressureOversamplingRatioMsb` as bit 0 of idx 130. FIRMWARE WINS →
     * ConfigSetupByte4 bit 0, not ConfigSetupByte0.
     */
    readonly PRESSURE_OVERSAMPLING_MSB: 0;
    /**
     * WR-accel low-power-mode MSB — FIRMWARE-ONLY (`wrAccelLpModeMsb`, bit 1 of
     * idx 130). The Java driver has no equivalent field and never writes it, so
     * the codec does not model it either; the bit survives round-trip untouched.
     */
    readonly WR_ACCEL_LPM_MSB: 1;
    /**
     * Alt-mag (LIS3MDL) sampling rate. Java declares
     * `bitShiftLIS3MDLAltMagSamplingRate` (@158) under a "//Config Byte4"
     * comment — that comment is WRONG: SensorLIS3MDL.java:809/831 index
     * `idxConfigSetupByte5`, and the firmware struct has `altMagRate` as bits
     * 0-5 of idx 131. FIRMWARE WINS → ConfigSetupByte5 bits 0-5.
     */
    readonly ALT_MAG_RATE: 0;
    /**
     * `bitShiftLIS2MDLMagRateMSB` (@167). NOT MODELLED: every use in
     * SensorLIS2MDL.java (@581 generate, @602 parse) is COMMENTED OUT, and the
     * firmware struct has idx 131 bits 6-7 as `unusedByte131Bit6/7` with no mag
     * MSB anywhere. LIS2MDL mag rate is the plain 3-bit ConfigSetupByte2 field.
     * Kept here only so the constant table is complete against the Java source;
     * writing it would corrupt `altMagRate` bits 3-5.
     */
    readonly LIS2MDL_MAG_RATE_MSB_UNUSED: 3;
    readonly BUTTON_START: 5;
    readonly DISABLE_BLUETOOTH: 3;
    readonly SYNC_WHEN_LOGGING: 2;
    readonly MASTER_SHIMMER: 1;
    readonly SINGLE_TOUCH: 7;
    readonly TCXO: 4;
    readonly SD_CFG_FILE_WRITE_FLAG: 0;
}>;
declare const MASK: Readonly<{
    readonly WR_ACCEL_RATE: 15;
    readonly WR_ACCEL_RANGE: 3;
    readonly WR_ACCEL_LPM: 1;
    readonly WR_ACCEL_HRM: 1;
    readonly IMU_RATE: 255;
    readonly MAG_RANGE: 7;
    readonly MAG_RATE: 7;
    readonly GYRO_RANGE_LSB: 3;
    readonly ALT_ACCEL_RANGE: 3;
    readonly PRESSURE_OVERSAMPLING_LSB: 3;
    readonly GSR_RANGE: 7;
    readonly EXP_POWER: 1;
    readonly ALT_ACCEL_RATE: 3;
    readonly GYRO_RANGE_MSB: 1;
    readonly PRESSURE_OVERSAMPLING_MSB: 1;
    readonly WR_ACCEL_LPM_MSB: 1;
    readonly ALT_MAG_RATE: 63;
    readonly LIS2MDL_MAG_RATE_MSB_UNUSED: 7;
    readonly ONE_BIT: 1;
    readonly DERIVED_BYTE: 255;
    readonly SD_CFG_FILE_WRITE_FLAG: 1;
}>;
/**
 * Resolve the InfoMem layout for a firmware/hardware context, applying the
 * same ordered constructor branches as `ConfigByteLayoutShimmer3` (oldest →
 * newest). Returns a frozen, fully-derived {@link InfoMemLayout}.
 */
declare function resolveInfoMemLayout(ctx: InfoMemContext): InfoMemLayout;
/**
 * The "first 6 bytes all 0xFF ⇒ unconfigured/invalid" check
 * (ConfigByteLayout.checkConfigBytesValid @90). Returns true when the InfoMem
 * holds a real configuration.
 */
declare function checkConfigBytesValid(bytes: Uint8Array): boolean;

/**
 * InfoMem → {@link InfoMemDeviceConfig} decode.
 *
 * Ported from `ShimmerObject#configBytesParse` (ShimmerObject.java:4931-5111)
 * and `#parseEnabledDerivedSensorsForMaps` (:5113-5149). Pure and byte-exact:
 * offsets come from {@link resolveInfoMemLayout}, field semantics from the Java
 * accessors.
 */

/**
 * Sampling clock frequency for the InfoMem sampling-rate field. The crystal
 * (non-TCXO) 32768 Hz is used, matching the Java SD-log sampling-rate math
 * (`getSamplingClockFreq()` resolves to the crystal for a fresh parse where the
 * TCXO flag is not yet known). See `ShimmerObject#getSamplingClockFreq`.
 */
declare const INFOMEM_SAMPLING_CLOCK_FREQ = 32768;
/**
 * Decode a Shimmer3/3R InfoMem byte array into a {@link InfoMemDeviceConfig}.
 *
 * When the first 6 bytes are all 0xFF the InfoMem is unconfigured: the returned
 * config has `valid = false` and neutral defaults (the Java driver loads
 * defaults in this case), with the raw bytes preserved.
 *
 * @param bytes the full InfoMem (≥ {@link INFOMEM_SIZE} bytes recommended;
 *   shorter input is tolerated but out-of-range fields read as 0).
 * @param ctx   firmware/hardware identity selecting the byte layout.
 */
declare function parseInfoMem(bytes: Uint8Array, ctx: InfoMemContext): InfoMemDeviceConfig;

/**
 * {@link InfoMemDeviceConfig} → InfoMem byte array.
 *
 * Ported from `ShimmerObject#configBytesGenerate` (ShimmerObject.java:5162-5380).
 *
 * Byte-layout, endianness and field gating are byte-exact against the Java
 * oracle. One deliberate structural refinement: the Java generate rebuilds the
 * whole InfoMem from scratch (0x00-filled) because a full `ShimmerObject`
 * carries every sub-setting (sensor rates/ranges, calibration blocks, sync-node
 * list) and rewrites them via per-sensor `configBytesGenerate`. This codec
 * intentionally models only the subset in {@link InfoMemDeviceConfig}, so it
 * instead layers the modelled fields over a BASE byte array (read-modify-write),
 * preserving every unmodelled region (sensor rate/range bytes, calibration
 * blocks, sync-node MAC list, showErrorLeds / low-batt bits). This matches the
 * real configure-while-docked flow (read InfoMem → change a field → write back)
 * and the spec requirement that "unknown regions must be preserved from a base
 * byte array".
 *
 * HARDWARE-VERIFY: the device-write finalization — forcing the MAC to all-0xFF
 * (so firmware re-reads it from the BT transceiver) and setting the
 * config-file-creation flag in the config-delay byte (so firmware regenerates
 * its SD config on undock/power-cycle) — is faithfully ported, but whether the
 * device accepts and applies the written InfoMem can only be confirmed on real
 * hardware.
 */

interface GenerateInfoMemOptions {
    /**
     * Byte array whose unmodelled regions are preserved. Defaults to the
     * config's own {@link InfoMemDeviceConfig.raw}. Copied (min length) into the
     * output before the modelled fields are layered on top.
     */
    base?: Uint8Array;
    /**
     * When true, apply the device-write finalization (MAC → 0xFF, config-file-
     * creation flag set). Use when the bytes are about to be written to the
     * device over the dock UART. Default false (produces a "for storage"
     * representation that leaves the MAC and config-delay byte as-is).
     */
    forDeviceWrite?: boolean;
}
/** Byte ranges that {@link generateInfoMem} intentionally leaves diverged after a device write. */
interface DeviceWriteDivergentRanges {
    /** MAC address bytes (forced to 0xFF). */
    mac: {
        start: number;
        length: number;
    };
    /** Config-delay / config-file-creation-flag byte. */
    configDelayFlag: {
        start: number;
        length: number;
    };
}
/**
 * Encode a {@link InfoMemDeviceConfig} to a {@link INFOMEM_SIZE}-byte InfoMem
 * array ready to write to the device (128-byte chunks) or store.
 */
declare function generateInfoMem(config: InfoMemDeviceConfig, ctx: InfoMemContext, opts?: GenerateInfoMemOptions): Uint8Array;
/**
 * Byte ranges that {@link generateInfoMem} with `forDeviceWrite` intentionally
 * leaves diverged from the input config — used by the write-back verify to
 * exclude them from the byte comparison.
 */
declare function deviceWriteDivergentRanges(ctx: InfoMemContext): DeviceWriteDivergentRanges;
/**
 * Byte-compare `written` against `readback` over the full InfoMem, ignoring the
 * ranges a device write intentionally leaves diverged — pass
 * {@link deviceWriteDivergentRanges} for the context that was written.
 *
 * This is what makes a write-back verify meaningful. A read-back after a device
 * write is NEVER byte-identical to what was sent: the firmware overwrites the
 * MAC bytes with the address it reads from its own Bluetooth transceiver, and
 * it rewrites the config-delay / config-file-creation flag byte as it
 * regenerates its SD configuration. Comparing the whole image would therefore
 * report a mismatch on every successful write, and comparing nothing would
 * report success on a corrupt one.
 *
 * Shared by the dock and radio config-write paths so both draw the exclusion
 * line in exactly the same place.
 */
declare function compareInfoMemExcluding(written: Uint8Array, readback: Uint8Array, ranges: DeviceWriteDivergentRanges): boolean;

/**
 * The TCXO setting, ExperimentConfig1 bit 4 (InfoMem byte 218, FW `tcxo`).
 *
 * It asked the firmware to clock sampling from a temperature-compensated
 * crystal oscillator. No LogAndStream build supports one: the firmware clears
 * the bit when it takes a configuration (log-and-stream-common
 * `Configuration/shimmer_config.c`, `ShimConfig_checkAndCorrectConfig`, under
 * `#if !IS_SUPPORTED_TCXO`, which holds on Shimmer3, where `main.c` defines it
 * as 0, and on Shimmer3R, which does not define it). So the field schema does
 * not offer it, and a host clears it before a write, which writes what the
 * sensor will read back.
 *
 * HARDWARE-VERIFY: from the firmware source; no unit with the bit set has been
 * configured through this SDK.
 */

/**
 * Clear the TCXO bit in `image`, as the firmware does when it takes the
 * configuration. Only on LogAndStream and SDLog layouts, where byte 218 holds
 * the experiment configuration. Returns the indices of the bytes it changed:
 * empty, or the one byte.
 */
declare function applyTcxoRule(image: Uint8Array, layout: InfoMemLayout): number[];

/**
 * Sensor enable bitmasks for Shimmer3 / Shimmer3R.
 *
 * Values are 24-bit integers sent as the payload of SET_SENSORS_CMD.
 * Multiple sensors are ORed together.
 *
 * @example
 * ```ts
 * const mask = SensorBitmapShimmer3.SENSOR_GYRO | SensorBitmapShimmer3.SENSOR_A_ACCEL;
 * await client.setSensors(mask);
 * ```
 */
declare const SensorBitmapShimmer3: Readonly<{
    readonly SENSOR_A_ACCEL: 128;
    readonly SENSOR_GYRO: 64;
    readonly SENSOR_MAG: 32;
    readonly SENSOR_GSR: 4;
    readonly SENSOR_VBATT: 8192;
    readonly SENSOR_D_ACCEL: 4096;
    readonly SENSOR_PRESSURE: 262144;
    readonly SENSOR_EXG1_24BIT: 16;
    readonly SENSOR_EXG2_24BIT: 8;
    readonly SENSOR_EXG1_16BIT: 1048576;
    readonly SENSOR_EXG2_16BIT: 524288;
    readonly SENSOR_BRIDGE_AMP: 32768;
    readonly SENSOR_ACCEL_ALT: 4194304;
    readonly SENSOR_MAG_ALT: 2097152;
    readonly SENSOR_EXT_A0: 2;
    readonly SENSOR_EXT_A1: 1;
    readonly SENSOR_EXT_A2: 2048;
    readonly SENSOR_INT_A3: 1024;
    readonly SENSOR_INT_A0: 512;
    readonly SENSOR_INT_A1: 256;
    readonly SENSOR_INT_A2: 8388608;
}>;
type SensorBitmapShimmer3Key = keyof typeof SensorBitmapShimmer3;
/**
 * Map a channel/signal ID from an inquiry response onto the
 * {@link SensorBitmapShimmer3} bit that enables it, or 0 when the ID has no
 * enable bit of its own.
 *
 * ORing these over a channel list reconstructs the enabled-sensor mask the
 * device is actually running, which is what `SET_SENSORS_CMD` would have to
 * send to reproduce it. Ported from
 * `ShimmerObject#interpretDataPacketFormat`, whose Shimmer3 and Shimmer3R
 * branches map the two generations' names for the shared ADC IDs onto the same
 * bits (`ShimmerObject.java:4081-4126`) — e.g. 0x0D is `ExtAdc7` on a Shimmer3
 * and `ExtAdc9` on a Shimmer3R, and both set `SENSOR_EXT_A0`. So this mapping
 * needs no generation of its own, unlike the channel *format* table.
 */
declare function channelIdToSensorBit(id: number): number;

/**
 * Configuration option tables for the Shimmer3 / Shimmer3R families.
 *
 * Every table is the set of values a firmware config field will accept, paired
 * with the label the Shimmer software has shown for it since Consensys. They
 * are ported VERBATIM from the Java driver
 * (`Shimmer-Java-Android-API/ShimmerDriver/.../com/shimmerresearch/`), values
 * and labels alike, with a `file:line` citation above each one.
 *
 * Verbatim matters more here than tidiness. These are the strings a researcher
 * recorded in a trial log next to their data, so a host that renames "Ultra
 * High" to "Very High" makes two records of the same setting disagree — and the
 * config values are register encodings, several of which are neither
 * contiguous nor monotonic. Where the Java list looks wrong (a duplicated
 * label, a gap in the values, a config array longer than its labels) that
 * oddity is reproduced and the comment says why, because the firmware is what
 * the Java list describes.
 *
 * The two families share this file because they share the command set: a table
 * belongs to a CHIP, not to a platform, and which chip answers is what changed
 * between a Shimmer3 (MPU9X50, LSM303DLHC/AH, BMP180/280) and a Shimmer3R
 * (LSM6DSV, LIS2DW12, LIS2MDL/LIS3MDL, ADXL371, BMP390/581).
 */

/**
 * One selectable option: `[configValue, label]`.
 *
 * Same shape as `VerisenseOperationalFieldOption`, so a UI that renders one
 * family's options renders the other's unchanged.
 */
type Shimmer3SensorOption = readonly [number, string];
/** `SensorLSM6DSV.java:61-67` (ListofLSM6DSVAccelRange[ConfigValues]). */
declare const SHIMMER3_LSM6DSV_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLSM6DSV.java:274-275` (ListofGyroRange / ListofLSM6DSVGyroRangeConfigValues). */
declare const SHIMMER3_LSM6DSV_GYRO_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorLSM6DSV.java:276-278` (ListofLSM6DSVGyroRate / …ConfigValues).
 *
 * One rate drives both halves of the chip — the Java field is
 * `mLSM6DSVGyroAccelRate` — so there is no separate accelerometer table.
 *
 * The Java config-value array runs 0-13 while the label array stops at 12, so
 * its last entry pairs with nothing; only the 13 labelled values are listed
 * here.
 */
declare const SHIMMER3_LSM6DSV_ACCEL_GYRO_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLIS2DW12.java:117-122, 236` (ListofLIS2DW12AccelRange[ConfigValues]). */
declare const SHIMMER3_LIS2DW12_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * High-performance-mode rates, `SensorLIS2DW12.java:238-239`.
 *
 * Values 1 and 2 both read "12.5Hz": in high-performance mode the chip's
 * lowest two ODR codes land on the same output rate. Reproduced from the Java
 * list rather than de-duplicated, because both codes are writable.
 */
declare const SHIMMER3_LIS2DW12_ACCEL_RATE_HPM_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * Low-power-mode rates, `SensorLIS2DW12.java:241-242`.
 *
 * Values 6-9 all read "200.0Hz" — low-power mode cannot go faster, so the
 * higher ODR codes saturate. Again as the Java list has it.
 */
declare const SHIMMER3_LIS2DW12_ACCEL_RATE_LPM_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorADXL371.java:179-180` (ListofADXL371AccelRate[ConfigValues]). */
declare const SHIMMER3_ADXL371_ACCEL_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorADXL371.java:181-182` (ListofADXL371AccelRange[ConfigValues]).
 * A single fixed range — the option exists so the UI can show it, not choose.
 */
declare const SHIMMER3_ADXL371_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLIS2MDL.java:147-148` (ListofLIS2MDLMagRate[ConfigValues]). */
declare const SHIMMER3_LIS2MDL_MAG_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLIS2MDL.java:150-151` (ListofLIS2MDLMagRange[ConfigValues]) — fixed range. */
declare const SHIMMER3_LIS2MDL_MAG_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorLIS3MDL.java:177-178` (ListofLIS3MDLAltMagRate[ConfigValues]).
 *
 * These config values are raw CTRL_REG1 codes, not indexes: 0x01, 0x11, 0x21,
 * 0x31, 0x3E, 0x3A, 0x08. They are neither contiguous nor monotonic — 0x3E
 * (80Hz) is numerically above 0x3A (20Hz), and 0x08 (10Hz) is below all of
 * them. Keep them exactly as they are; deriving them from the label order
 * would write the wrong register.
 */
declare const SHIMMER3_LIS3MDL_ALT_MAG_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLIS3MDL.java:179-180` (ListofLIS3MDLAltMagRange[ConfigValues]). */
declare const SHIMMER3_LIS3MDL_ALT_MAG_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorBMP390.java:124-125` (ListofPressureResolutionBMP390[ConfigValues]). */
declare const SHIMMER3_BMP390_PRESSURE_OVERSAMPLING_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorBMP390.java:126-127` (ListofPressureRateBMP390[ConfigValues]). */
declare const SHIMMER3_BMP390_PRESSURE_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorBMP581.java:107-108` (ListofPressureResolutionBMP581[ConfigValues]). */
declare const SHIMMER3_BMP581_PRESSURE_OVERSAMPLING_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorBMP581.java:109-110` — the Java source aliases the BMP390 arrays
 * rather than copying them, so this aliases the table for the same reason: one
 * definition, and the two cannot drift apart.
 */
declare const SHIMMER3_BMP581_PRESSURE_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorBMP180.java:107-108` (ListofPressureResolution[ConfigValues]). */
declare const SHIMMER3_BMP180_PRESSURE_RESOLUTION_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorBMP280.java:112-113` (ListofPressureResolutionBMP280[ConfigValues]).
 * The top label reads "Ultra High" where the BMP180's reads "Very High"; the
 * difference is in the Java source and is kept.
 */
declare const SHIMMER3_BMP280_PRESSURE_RESOLUTION_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorGSR.java:115-127` (ListofGSRRangeResistance / ListofGSRRangeConfigValues).
 * The same four hardware ranges the Shimmer software labels by resistance.
 */
declare const SHIMMER3_GSR_RANGE_RESISTANCE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorGSR.java:121-127` (ListofGSRRangeConductance / ListofGSRRangeConfigValues).
 * The identical ranges expressed as conductance, which is why the numbers run
 * downwards. Offer whichever unit the study reports in — the config value is
 * the same either way.
 */
declare const SHIMMER3_GSR_RANGE_CONDUCTANCE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLSM303.java:83-86` labels, `SensorLSM303DLHC.java:325` values. */
declare const SHIMMER3_LSM303DLHC_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * High-resolution-mode rates, `SensorLSM303DLHC.java:327-328`.
 *
 * The values skip 8: that ODR code is the low-power-only 1620Hz setting, so in
 * high-resolution mode 1344Hz is code 9. A table generated from label indexes
 * would silently select 1620Hz here.
 */
declare const SHIMMER3_LSM303DLHC_ACCEL_RATE_HR_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * Low-power-mode rates, `SensorLSM303DLHC.java:330-331`. 1620Hz and 5376Hz are
 * available in low-power mode only (the Java comment says as much).
 */
declare const SHIMMER3_LSM303DLHC_ACCEL_RATE_LPM_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorLSM303DLHC.java:357-358` (ListofLSM303DLHCMagRange[ConfigValues]).
 * Values start at 1 — the Java comment reads "no '0' option" — so the first
 * label is NOT config value 0.
 */
declare const SHIMMER3_LSM303DLHC_MAG_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLSM303DLHC.java:354-355` (ListofLSM303DLHCMagRate[ConfigValues]). */
declare const SHIMMER3_LSM303DLHC_MAG_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorLSM303.java:83-86` labels, `SensorLSM303AH.java:174` values.
 *
 * The values are `{0, 2, 3, 1}`: this chip's FS bits do not run in range
 * order, so ±4g is code 2, ±8g code 3 and ±16g code 1. Pairing labels with
 * their index — the obvious "simplification" — swaps ±4g with ±16g and
 * miscalibrates every sample by a factor of four.
 */
declare const SHIMMER3_LSM303AH_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** High-resolution-mode rates, `SensorLSM303AH.java:176-177`. */
declare const SHIMMER3_LSM303AH_ACCEL_RATE_HR_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * Low-power-mode rates, `SensorLSM303AH.java:179-180`.
 * Values jump from 0 straight to 8-15: low-power ODR codes live in the upper
 * half of the field, so only "Power-down" is shared with the table above.
 */
declare const SHIMMER3_LSM303AH_ACCEL_RATE_LPM_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLSM303AH.java:202-203` (ListofLSM303AHMagRate[ConfigValues]). */
declare const SHIMMER3_LSM303AH_MAG_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorLSM303AH.java:205-206` (ListofLSM303AHMagRange[ConfigValues]) — fixed range. */
declare const SHIMMER3_LSM303AH_MAG_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `SensorMPU9X50.java:366-367` (ListofGyroRange / ListofMPU9X50GyroRangeConfigValues).
 * Four ranges, where the Shimmer3R's LSM6DSV offers six — the reason a caller
 * must know which platform it is configuring before validating a gyro range.
 */
declare const SHIMMER3_MPU9X50_GYRO_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorMPU9X50.java:369-370` (ListofMPU9X50AccelRange[ConfigValues]). */
declare const SHIMMER3_MPU9X50_ACCEL_RANGE_OPTIONS: readonly Shimmer3SensorOption[];
/** `SensorMPU9X50.java:371-372` (ListofMPU9X50MagRate[ConfigValues]). */
declare const SHIMMER3_MPU9X50_MAG_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * `Configuration.java:649-650`
 * (Shimmer3.ListofBluetoothBaudRates[ConfigValues]).
 *
 * 115200 is config value 0 and heads the list, so the labels are NOT in
 * ascending rate order. That is the firmware's default-first ordering, kept as
 * it is.
 */
declare const SHIMMER3_BT_BAUD_RATE_OPTIONS: readonly Shimmer3SensorOption[];
/**
 * The sampling rates the Shimmer software offers for a Shimmer3 / Shimmer3R.
 *
 * NOT ported from the Java driver: it has no such list. Java holds a sampling
 * rate as a double and converts it to a divisor on the way out, so the picker
 * values live in the Consensys UI rather than in the driver.
 * (`Configuration.java:2365` is the ShimmerGqBle divider list — a different
 * device, and dividers rather than rates.) These are the conventional Shimmer3
 * rates: the ones that divide 32768 exactly, plus 1Hz and the 10.2 / 51.2 /
 * 102.4 / 204.8 family every Shimmer trial has used.
 *
 * Any positive rate is legal — the firmware takes a divisor, not an index — so
 * treat this as a picker's contents, not a validation set.
 */
declare const SHIMMER3_SAMPLING_RATES_HZ: readonly number[];
/**
 * Convert a sampling rate to the 16-bit divisor SET_SAMPLING_RATE_COMMAND
 * carries: `floor(32768 / rateHz)`, clamped to 1…0xFFFF.
 *
 * Mirrors `Shimmer3RClient.setSamplingRate` (and Java's
 * `ShimmerObject#setSamplingRateShimmer`). The floor is why a requested rate
 * and the applied one differ: run the result back through
 * {@link divisorToSamplingRate} to find out what the device will actually do
 * before telling a user it is sampling at their number.
 */
declare function samplingRateToDivisor(rateHz: number): number;
/** The rate a given divisor actually produces: `32768 / divisor`. */
declare function divisorToSamplingRate(divisor: number): number;
/** A friendly name for one bit of the Shimmer3 sensor-enable bitmap. */
interface Shimmer3SensorLabel {
    /** Display name, following the Shimmer software's own vocabulary. */
    readonly label: string;
    /**
     * True when a Shimmer3R serves this bit.
     *
     * It is true for every bit, and that is the finding rather than an oversight:
     * the enable bitmap is identical across the two platforms. What changed
     * between them is which chip answers a bit — SENSOR_GYRO is an MPU9X50 on a
     * Shimmer3 and an LSM6DSV on a Shimmer3R — which is why the option tables
     * above come in per-chip pairs while this map does not. The flag is kept
     * explicit so a caller gates on a stated fact instead of assuming, and so a
     * future divergence has one place to land.
     */
    readonly shimmer3r: boolean;
}
/**
 * Friendly labels for the sensor-enable bits, keyed by
 * {@link SensorBitmapShimmer3}.
 *
 * The ADC channels are the one place the two platforms disagree on wording, not
 * on availability: a Shimmer3's external channels are named for the MSP430 pins
 * (A7 / A6 / A15) and a Shimmer3R's are numbered 0-2 (`SensorADC.java:425-453`,
 * `Sensing/shimmer_sensing.h:105-122`). The labels below give both, because a
 * host that shows only one set leaves half its users unable to find their
 * channel.
 */
declare const SHIMMER3_SENSOR_LABELS: Readonly<Record<SensorBitmapShimmer3Key, Shimmer3SensorLabel>>;
/** Label for one sensor-enable bit, or null when the bit is not a known sensor. */
declare function shimmer3SensorLabel(mask: number): string | null;

/**
 * Declarative field schema for the Shimmer3/Shimmer3R InfoMem, so a generic UI
 * can render the whole configuration surface without hard-coding byte offsets.
 *
 * Shape mirrors `VerisenseOperationalFieldDefinition`
 * (devices/verisense/operationalConfig.ts:14-25) with ONE structural
 * difference: a Verisense field carries a literal `index`, whereas a Shimmer3
 * byte offset is firmware/hardware-conditional, so a field here carries a
 * `layoutKey` that {@link resolveFieldIndex} resolves against a
 * {@link InfoMemLayout} at runtime.
 *
 * SCOPE DECISION — LogAndStream only. This schema deliberately contains ONLY
 * options that LogAndStream firmware honours:
 *
 *  - No MPL / MPU9150-DMP fields (ConfigSetupByte4/5/6 MPL bits, the three MPL
 *    calibration blocks). They are SDLog-0.7.x-only, are never surfaced in host
 *    UI by product decision, and only need to survive round-trip.
 *  - No SDLog-only or BtStream-only settings (e.g. the showErrorLedsRwc /
 *    showErrorLedsSd bits, whose masks `ConfigByteLayoutShimmer3` zeroes unless
 *    a specific firmware generation is detected, and the `bufferSize` byte that
 *    "FW [is] not using" — ShimmerObject.java:5191).
 *  - Sensors0-4 and the derived-channel bitmaps are not fields here: they are
 *    per-channel enable bitmaps driven by the sensor/channel map, not scalar
 *    settings, and belong to a different UI surface.
 */

/**
 * Which Shimmer3-family part set a device has. Selects which fields are
 * meaningful and which option labels apply.
 *
 * HARDWARE-VERIFY: the old-IMU / new-IMU split for hardware id 3 is derived
 * from the expansion-board revision (`Configuration.Shimmer3.NEW_IMU_EXP_REV`,
 * Configuration.java:1300-1309) and can only be confirmed against physical
 * boards of each revision.
 */
type Shimmer3Generation = 'shimmer3-old-imu' | 'shimmer3-new-imu' | 'shimmer3r';
/**
 * How a field's value is encoded in the InfoMem bytes.
 *
 * `bytes10` and `bytes21` are opaque, fixed-length byte runs handed back and
 * taken verbatim: the 10-byte ADS1292R ExG register banks and the 21-byte
 * kinematic calibration blocks respectively. Neither has a scalar reading a
 * generic editor could offer, so the kind exists to say "this field is that
 * many bytes wide" — a `u8` there would put a 0-255 spinner on the first byte
 * and leave the rest of the run unreachable.
 */
type InfoMemFieldKind = 'bit' | 'u8' | 'u16le' | 'u16be' | 'u32be' | 'ascii12' | 'bytes10' | 'bytes21' | 'mac6[]';
/**
 * `[value, label]`, same tuple shape as the Java `Listof…ConfigValues` pairs.
 *
 * An alias of {@link Shimmer3SensorOption} rather than a second declaration of
 * the same tuple, so a field's `options` can BE a shared table from
 * `devices/shimmer3/sensorOptions.ts` — the same array object, not a copy of it.
 */
type InfoMemFieldOption = Shimmer3SensorOption;
interface InfoMemFieldDefinition {
    /** Stable identifier, unique across the schema. */
    readonly key: string;
    /** Short UI label. */
    readonly label: string;
    /** One-line description including the byte/bit citation. */
    readonly desc: string;
    readonly kind: InfoMemFieldKind;
    /**
     * Name of the {@link InfoMemLayout} index property holding this field's byte
     * offset — resolved by {@link resolveFieldIndex}, never a literal index.
     */
    readonly layoutKey: keyof InfoMemLayout;
    /** Bit position within the byte (`bit` kind only). */
    readonly shift?: number;
    /** Bit width within the byte (`bit` kind only). */
    readonly width?: number;
    /**
     * `bit` kind only: bits that, when any is set, make the firmware ignore the
     * whole byte and act as though it were 0 - bit 7 of configuration byte 232,
     * which older firmware and erased memory leave set. A read of such a byte
     * gives 0, and a write starts from 0, so setting one field of a 0xFF byte
     * does not leave the other bits saying 7.
     */
    readonly zeroWhenAnySet?: number;
    /**
     * COMPOSITE fields only: the layout key of the byte holding the field's high
     * bit(s). `layoutKey`/`shift`/`width` describe the LOW part, this pair the
     * high part, and the value is `(msb << width) | lsb` — exactly the Java
     * combination in SensorLSM6DSV.java:1017 and SensorBMP390.java:490.
     *
     * Both composite fields are Shimmer3R-only (`appliesTo: ['shimmer3r']`),
     * because on Shimmer3 the MSB byte (ConfigSetupByte4) holds MPL settings.
     */
    readonly msbLayoutKey?: keyof InfoMemLayout;
    /** COMPOSITE fields only: bit position of the high bit within its byte. */
    readonly msbShift?: number;
    /** COMPOSITE fields only: bit width of the high part (default 1). */
    readonly msbWidth?: number;
    readonly min?: number;
    readonly max?: number;
    readonly options?: readonly InfoMemFieldOption[];
    /** Key into {@link SHIMMER3_INFOMEM_FIELD_GROUPS}. */
    readonly group: string;
    /**
     * Render the field, but do not let it be edited.
     *
     * The value still round-trips: it is parsed, displayed and written back to
     * the device unchanged. This is for settings a host should show but must not
     * offer to change - a deprecated option whose meaning is no longer honoured,
     * or one belonging to a licensed feature (see {@link InfoMemFieldGroup}).
     */
    readonly readOnly?: boolean;
    /** Why the field is read-only, shown to the user in place of an editor. */
    readonly readOnlyReason?: string;
    readonly appliesTo: readonly Shimmer3Generation[];
    /** Dotted path into {@link InfoMemDeviceConfig}, e.g. `imu.gyroRange`. */
    readonly configKey: string;
}
interface InfoMemFieldSubgroup {
    readonly id: string;
    readonly title: string;
}
interface InfoMemFieldGroup {
    readonly id: string;
    readonly title: string;
    readonly openByDefault?: boolean;
    readonly subgroups?: readonly InfoMemFieldSubgroup[];
    /**
     * Show the group and let it be expanded, but do not let any of its fields be
     * edited. Applies to every field in the group, so individual fields need no
     * flag of their own.
     *
     * Values still round-trip untouched, so a device configured elsewhere keeps
     * its settings. Reading matters even when writing must not be offered:
     * without it a host cannot show what a device is actually set to.
     */
    readonly readOnly?: boolean;
    /** Why the group is read-only, shown once at the top of the group. */
    readonly readOnlyReason?: string;
}
declare const SHIMMER3_INFOMEM_FIELD_GROUPS: readonly InfoMemFieldGroup[];
declare const SHIMMER3_INFOMEM_FIELD_SCHEMA: readonly InfoMemFieldDefinition[];
/** Resolve a field's byte offset against a firmware/hardware-resolved layout. */
declare function resolveFieldIndex(field: InfoMemFieldDefinition, layout: InfoMemLayout): number;
/**
 * Read one schema field's raw value straight out of an InfoMem byte array.
 *
 * A COMPOSITE `bit` field (one declaring `msbLayoutKey`) returns the FULL
 * combined value, `(msb << width) | lsb`, matching
 * {@link import('./parse.js').parseInfoMem}.
 */
declare function readInfoMemFieldValue(bytes: Uint8Array, field: InfoMemFieldDefinition, layout: InfoMemLayout): number | string | Uint8Array | string[];
/**
 * Write one schema field's raw value into an InfoMem byte array, in place.
 *
 * `bit` fields are read-modify-write, so the other bits of the byte survive. A
 * COMPOSITE field splits the value across its two declared bytes, so both are
 * updated (and both read-modify-write).
 */
declare function writeInfoMemFieldValue(bytes: Uint8Array, field: InfoMemFieldDefinition, layout: InfoMemLayout, value: number | string | Uint8Array | readonly string[]): void;
/**
 * The schema fields that apply to a given part generation, in schema order.
 *
 * Pass the device's resolved layout to get exactly the fields it has bytes
 * for, byte 232's three and byte 233's one included when its firmware has
 * them. Without one,
 * fields on a byte only some firmware has are left out, so a caller that reads
 * every field it is given never meets an offset the layout does not define.
 */
declare function infoMemFieldsFor(generation: Shimmer3Generation, layout?: InfoMemLayout): InfoMemFieldDefinition[];
/**
 * Expansion-board revision that marks a Shimmer3 base board as "new IMU"
 * (LSM303AH + ICM20948 instead of LSM303DLHC + MPU9150).
 * `Configuration.Shimmer3.NEW_IMU_EXP_REV` (Configuration.java:1300-1309).
 *
 * HARDWARE-VERIFY: this table is transcribed from the Java driver and has not
 * been checked against physical boards of each revision.
 */
declare const NEW_IMU_EXP_REV: Readonly<{
    /** SR31-6-0 and later base board (HW_ID_SR_CODES.SHIMMER3 = 31). */
    readonly IMU: 6;
    /** SR48-3-0 GSR-unified. */
    readonly GSR_UNIFIED: 3;
    /** SR47-3-0 ExG-unified (SR48-2 was skipped). */
    readonly EXG_UNIFIED: 3;
    /** SR49-3-0 bridge-amp-unified. */
    readonly BRIDGE_AMP: 3;
    readonly PROTO3_DELUXE: 3;
    readonly PROTO3_MINI: 3;
    /** SRx-x-171: any expansion board attached to a new-IMU base board. */
    readonly ANY_EXP_BRD_WITH_SPECIAL_REV: 171;
}>;
/**
 * Decide which part generation a device is.
 *
 * - hardware id 10 (`HW_ID.SHIMMER_3R`) → `'shimmer3r'`
 * - hardware id 3 → new-vs-old IMU from the expansion-board revision:
 *   revision >= the board's {@link NEW_IMU_EXP_REV} threshold (or the
 *   `ANY_EXP_BRD_WITH_SPECIAL_REV` sentinel 171) means new IMU
 * - anything else, or no board info → `'shimmer3-old-imu'` (the safe default:
 *   the LSM303DLHC/MPU9150 option tables are the older, narrower ones)
 */
declare function inferShimmer3Generation(ctx: InfoMemContext, expansionBoard?: {
    boardId: number;
    boardRev: number;
}): Shimmer3Generation;

/**
 * Default trial identity for a Shimmer3/Shimmer3R configuration.
 *
 * These are the values a host should apply when it has to invent a
 * configuration — a blank or erased InfoMem, or an explicit reset to defaults —
 * rather than leaving the identity fields empty. They live here, in one place,
 * so every path that fills in a default agrees; a device named by one screen
 * and differently by another is worse than one not named at all.
 *
 * Deliberately NOT applied automatically on read: silently renaming a device
 * because its name is blank would present an edit the user did not make as if
 * it were the device's own setting.
 */
/** Experiment ID applied when none is set. */
declare const DEFAULT_TRIAL_NAME = "DefaultTrial";
/**
 * The last {@link MAC_SUFFIX_CHARS} hex characters of a MAC, upper-cased.
 *
 * Accepts the separator-free form the device reports (`DF1797A1F3F8`) and the
 * colon- or dash-separated forms a host may hold, since both reach this code
 * from different places.
 *
 * @param mac a MAC address in any common notation
 * @returns the suffix, or `null` when `mac` holds too few hex characters
 */
declare function macShortId(mac: string): string | null;
/**
 * Device name to apply when none is set, e.g. `Shimmer_F3F8`.
 *
 * @param mac the device's MAC address, as read from InfoMem or the transport
 * @returns the defaulted name, or `null` when the MAC is unusable — callers
 *   should then leave the existing name alone rather than write a placeholder
 *   that looks like an identity but identifies nothing
 */
declare function defaultDeviceName(mac: string): string | null;
/**
 * Both identity defaults together, for the usual case of applying them as a
 * pair.
 *
 * @param mac the device's MAC address
 * @returns `deviceName` (null when the MAC is unusable) and `trialName`
 */
declare function defaultTrialIdentity(mac: string): {
    deviceName: string | null;
    trialName: string;
};

/**
 * Does the configured sensor output rate keep up with the configured packet
 * rate?
 *
 * These are two independent InfoMem fields and nothing in the firmware relates
 * them. The packet rate (`samplingRate`, bytes 0-1) decides how often a frame
 * is assembled; the IMU's ODR (`ConfigSetupByte1`) decides how often the
 * LSM6DSV actually produces a new sample. Set the packet rate above the ODR and
 * the firmware dutifully packages the same sample several times over, with a
 * fresh timestamp on each - so the stream looks perfect (regular timestamps, no
 * loss, valid CRCs) while the plotted signal is a staircase of repeats.
 *
 * That the two are meant to agree is not an inference. The firmware's own
 * Shimmer3R defaults pair a 51.2 Hz packet rate with the ODR immediately above
 * it, and say so:
 *
 *     // LSM6DSV Gyro sampling rate, next highest to 51.2Hz
 *     ShimConfig_gyroRateSet(LSM6DSV_ODR_AT_60Hz);
 *     -- log-and-stream-common Configuration/shimmer_config.c:183-184
 *
 * Consensys maintains the invariant by deriving sensor ODRs from the trial
 * rate, which is why reconfiguring there makes the staircase disappear. A host
 * that edits the fields independently has to check it instead, and this is that
 * check.
 *
 * Each check covers one chip, with its own enable bits and its own ODR table,
 * and stays silent unless that sensor is enabled: a warning that fires on a
 * sensor the user has not enabled is worse than no warning at all. There are
 * two: the LSM6DSV accel/gyro pair ({@link checkImuRateCoversPacketRate}) and
 * the Shimmer3R's LIS2DW12 wide-range accelerometer
 * ({@link checkWrAccelRateCoversPacketRate}). The magnetometers have the same
 * trap and no check yet.
 */
/**
 * Output rate of an LSM6DSV accel/gyro ODR code, in Hz.
 *
 * @param code the value stored in `ConfigSetupByte1`
 * @returns the rate in Hz, or null for power-down and for codes with no rate
 *   (the Java table carries one writable value it does not name)
 */
declare function lsm6dsvAccelGyroRateHz(code: number): number | null;
/** Packet rate in Hz from the stored `samplingRate` divider. */
declare function samplingRateHzFromDivider(divider: number): number | null;
/** What {@link checkImuRateCoversPacketRate} found. */
interface ImuRateCoverage {
    /** Configured packet rate in Hz, or null when the divider is unusable. */
    packetRateHz: number | null;
    /** Configured LSM6DSV ODR in Hz; null for power-down or an unnamed code. */
    imuRateHz: number | null;
    /** Whole frames the device will repeat per genuinely new sample, when short. */
    repeatsPerSample: number | null;
    /** True when the IMU cannot keep up with the packet rate. */
    short: boolean;
    /** A message to show the user, or null when the pair is coherent. */
    problem: string | null;
}
/**
 * Check the LSM6DSV ODR against the packet rate.
 *
 * @param opts.samplingRateDivider stored `samplingRate` (bytes 0-1)
 * @param opts.imuRateCode stored `ConfigSetupByte1`
 * @param opts.enabledSensors the sensor bitmap; the check is skipped unless the
 *   low-noise accelerometer or the gyroscope is actually enabled, since the ODR
 *   is irrelevant to a stream that carries neither
 */
declare function checkImuRateCoversPacketRate(opts: {
    samplingRateDivider: number;
    imuRateCode: number;
    enabledSensors: number;
}): ImuRateCoverage;
/**
 * Output rate of a LIS2DW12 ODR code, in Hz, as the part delivers it.
 *
 * Mode-dependent, unlike the LSM6DSV's: code 1 is 12.5 Hz in high performance
 * but 1.6 Hz in a low-power mode, and codes 7-9 deliver only 200 Hz in a
 * low-power mode. Read from the Java driver's two lists
 * (`SensorLIS2DW12.ListofLIS2DW12AccelRateHpm` / `...Lpm`), which agree with
 * the firmware's `ShimConfig_lis2dw12OdrToHz`.
 *
 * @param code ConfigSetupByte0 bits 4-7
 * @param highPerformance ConfigSetupByte0 bit 0 (`wrAccelHrMode`). With it
 *   clear the part is in a low-power mode, whatever bit 1 says
 * @returns the rate in Hz, or null for power-down and for codes with no rate
 */
declare function lis2dw12AccelRateHz(code: number, highPerformance: boolean): number | null;
/** What {@link checkWrAccelRateCoversPacketRate} found. */
interface WrAccelRateCoverage {
    /** Configured packet rate in Hz, or null when the divider is unusable. */
    packetRateHz: number | null;
    /** The rate the LIS2DW12 will deliver in its configured mode; null for power-down. */
    wrAccelRateHz: number | null;
    /** True when bit 0 (high performance) is clear, so the part is in a low-power mode. */
    lowPower: boolean;
    /**
     * True when the shortfall is the low-power ceiling: the part is in a
     * low-power mode and the packet rate is above
     * {@link LIS2DW12_LOW_POWER_MAX_HZ}, so no rate code can fix it and only
     * high-performance mode (or a lower packet rate) does. A host should not
     * write this configuration.
     */
    lowPowerTooSlow: boolean;
    /**
     * The share of packets that will carry no new wide-range sample, when short.
     * At 256 Hz in a low-power mode it is about 0.22; a bench run measured 0.212,
     * because the part's real low-power ceiling is nearer 202 Hz.
     */
    unfilledFraction: number | null;
    /** True when the wide-range accelerometer cannot keep up with the packet rate. */
    short: boolean;
    /** A message to show the user, or null when the configuration is coherent. */
    problem: string | null;
}
/**
 * Check the Shimmer3R wide-range accelerometer (LIS2DW12) against the packet
 * rate, and above all flag a low-power mode above 200 Hz.
 *
 * That combination is what a Shimmer3R configured in Shimmer Capture at 256 Hz
 * was found holding: ConfigSetupByte0 `0x62`, high performance off. No
 * low-power mode passes 200 Hz, so the firmware lowers the rate to that cap,
 * and on the ticks the part has no new sample the slot goes out unfilled -
 * about one packet in five at 256 Hz, zero at first and a stale reading after
 * that. Consensys never writes it: enabling the sensor turns high performance
 * on (`SensorLIS2DW12.setDefaultLIS2DW12AccelSensorConfig`).
 *
 * Shimmer3R only. On a Shimmer3 the same bits drive an LSM303, whose modes and
 * rates are different.
 *
 * @param opts.samplingRateDivider stored `samplingRate` (bytes 0-1)
 * @param opts.wrAccelRateCode ConfigSetupByte0 bits 4-7
 * @param opts.highPerformance ConfigSetupByte0 bit 0
 * @param opts.enabledSensors the sensor bitmap; the check is skipped unless the
 *   wide-range accelerometer (`SENSOR_D_ACCEL`) is enabled
 */
declare function checkWrAccelRateCoversPacketRate(opts: {
    samplingRateDivider: number;
    wrAccelRateCode: number;
    highPerformance: boolean;
    enabledSensors: number;
}): WrAccelRateCoverage;

/**
 * Derive a sensor's output rate from the configured packet rate, the way the
 * Java driver does.
 *
 * In Consensys a user never writes an ODR: they set the trial rate or toggle a
 * sensor, and `ShimmerDevice.setShimmerAndSensorsSamplingRate` /
 * `setSensorEnabledState` fan that out to each sensor
 * (`ShimmerDevice.java:3399`, `:2357`). A host that edits the InfoMem fields
 * independently has to do the same fan-out, or it produces pairs the driver
 * never would — a 51.2 Hz packet rate against a 1.875 Hz IMU being the one that
 * cost bench time.
 *
 * Ported from `SensorLSM6DSV.getGyroRateFromFreq` (`SensorLSM6DSV.java:676`)
 * and `setDefaultLSM6DSVGyroSensorConfig`, against the checkouts in
 * `eclipse-java-workspace_2024`, and from `SensorLIS2DW12` for the wide-range
 * accelerometer (below), against `Shimmer-Java-Android-API` master.
 */
/** ODR codes with a meaning beyond "this many Hz". */
declare const LSM6DSV_ODR: Readonly<{
    /** Sensor off. What the driver writes when neither channel is enabled. */
    readonly POWER_DOWN: 0;
    /**
     * 1.875 Hz — and *also* how the driver represents "low-power gyro". There is
     * no separate bit: `checkLowPowerGyro` (`SensorLSM6DSV.java:752`) reads the
     * flag back **from** the rate. So this value is self-perpetuating — a
     * re-derivation from an existing 1 keeps 1, because it reads as a low-power
     * request. Only enabling the sensor clears it, which is why
     * {@link deriveLsm6dsvAccelGyroRate} takes `lowPower` explicitly rather than
     * inferring it from the current value.
     */
    readonly LOW_POWER: 1;
}>;
/**
 * The LSM6DSV accel+gyro ODR code for a packet rate — "as close to the Shimmer
 * sampling rate as possible, sensor rate >= shimmer rate", which is the
 * invariant the driver states in comment after comment and the firmware's own
 * defaults follow (`shimmer_config.c:183`, *"next highest to 51.2Hz"*).
 *
 * @param opts.enabled whether EITHER the low-noise accelerometer or the
 *   gyroscope is enabled — the two share this one rate field, and Java tests
 *   them with `||` (`SensorLSM6DSV.java:664-667`)
 * @param opts.samplingRateHz the configured packet rate
 * @param opts.lowPower request the low-power rate regardless of the packet
 *   rate, as Java's disabled-sensor default does. Pass it explicitly; do not
 *   infer it from the stored value, or a device already at 1.875 Hz stays there
 * @returns the ODR code to store in `ConfigSetupByte1`
 */
declare function deriveLsm6dsvAccelGyroRate(opts: {
    enabled: boolean;
    samplingRateHz: number;
    lowPower?: boolean;
}): number;
/**
 * The rate to store when the IMU's enabled state has just changed, mirroring
 * `setDefaultLSM6DSVGyroSensorConfig`: enabling clears low-power, disabling
 * sets it.
 *
 * Disabling therefore parks the sensor at 1.875 Hz rather than powering it
 * down, which is what Java does and is the state that stranded a device when
 * something later enabled the channel without re-deriving. Enabling is the only
 * thing that clears it.
 *
 * @param opts.enabled the state being applied
 * @param opts.samplingRateHz the configured packet rate
 */
declare function deriveLsm6dsvRateOnEnableChange(opts: {
    enabled: boolean;
    samplingRateHz: number;
}): number;
/** LIS2DW12 ODR codes with a meaning beyond "this many Hz". */
declare const LIS2DW12_ODR: Readonly<{
    /** Sensor off. What the driver writes for a disabled wide-range accelerometer. */
    readonly POWER_DOWN: 0;
    /**
     * `LIS2DW12_XL_ODR_1Hz6_LP_ONLY`: 1.6 Hz in a low-power mode, 12.5 Hz in high
     * performance. Java's ladder gives it for `freq <= 12.5` (high performance,
     * where it really is 12.5 Hz) and for every rate when low-power is asked for
     * (where it is 1.6 Hz).
     */
    readonly LOW_POWER: 1;
}>;
/**
 * The fastest output rate the LIS2DW12 delivers in any low-power mode. ODR
 * codes 7-9 saturate here (`SensorLIS2DW12.ListofLIS2DW12AccelRateLpm`, and the
 * firmware's `ShimConfig_lis2dw12OdrToHz`).
 */
declare const LIS2DW12_LOW_POWER_MAX_HZ = 200;
/**
 * The LIS2DW12 ODR code for a packet rate — `getAccelRateFromFreq(isEnabled,
 * freq, isLowPowerMode)`, same inputs, same results.
 *
 * @param opts.enabled whether the wide-range accelerometer is enabled
 * @param opts.samplingRateHz the configured packet rate
 * @param opts.lowPower Java's `mLowPowerAccelWR`. When set, Java answers code 1
 *   (1.6 Hz in a low-power mode) whatever the packet rate. A host that never
 *   wants a rate below its packet rate passes false
 * @returns the ODR code to store in ConfigSetupByte0 bits 4-7. A non-finite or
 *   non-positive packet rate gives power-down, as
 *   {@link deriveLsm6dsvAccelGyroRate} does, rather than Java's fall-through
 */
declare function deriveLis2dw12AccelRate(opts: {
    enabled: boolean;
    samplingRateHz: number;
    lowPower?: boolean;
}): number;
/** The ConfigSetupByte0 fields a LIS2DW12 enable or disable sets. */
interface Lis2dw12AccelDefaults {
    /** ODR code, bits 4-7. */
    rate: number;
    /** Range code, bits 2-3; null leaves the stored range alone. */
    range: number | null;
    /** Bit 1, `wrAccelLpModeLsb` (Java `mLowPowerAccelWR`). */
    lowPower: boolean;
    /** Bit 0, `wrAccelHrMode` (Java `mHighPerModeAccelWR`); always `!lowPower`. */
    highPerformance: boolean;
}
/**
 * What to store when the wide-range accelerometer's enabled state has just
 * changed — `setDefaultLIS2DW12AccelSensorConfig(isSensorEnabled)`.
 *
 * - **Enabled:** `setLowPowerAccelWR(false)` — low-power off, high-performance
 *   on, and the rate re-derived from the packet rate. The range is kept.
 * - **Disabled:** `setLIS2DW12AccelRange(0)` then `setLowPowerAccelWR(true)` —
 *   ±2 g, low-power on, high-performance off, and the rate re-derived. Java
 *   sets the enabled state before it applies these defaults
 *   (`ShimmerDevice.setSensorEnabledState`), so that re-derivation sees a
 *   disabled sensor and gives power-down. ConfigSetupByte0 ends up `0x02`.
 *
 * The disabled default is the state that stranded a Shimmer3R: a host that
 * later enables the channel without applying the enabled default leaves bit 0
 * clear, and the part in a low-power mode that cannot pass 200 Hz.
 *
 * @param opts.enabled the state being applied
 * @param opts.samplingRateHz the configured packet rate
 */
declare function deriveLis2dw12ConfigOnEnableChange(opts: {
    enabled: boolean;
    samplingRateHz: number;
}): Lis2dw12AccelDefaults;

/**
 * Wire protocol for Shimmer3R SD-card file transfer over BLE.
 *
 * Mirrors the firmware implementation in
 * `log-and-stream-common/Comms/shimmer_sd_file_transfer.{c,h}`, which only the
 * Shimmer3R build serves: LogAndStream_Shimmer3R v1.01.011 and later
 * (v1.01.009/.010 speak the protocol but corrupt every block), and no
 * Shimmer3 release — see SD_TRANSFER_MIN_FIRMWARE and
 * Shimmer3RClient.supportsSdTransfer.
 *
 * Command/response shapes (all multi-byte fields little-endian):
 *
 *   SD_LIST_DIR_COMMAND  0xCC: [startIdx u16][maxEntries u8][pathLen u8][path]
 *   SD_LIST_DIR_RESPONSE 0xC1: [status][startIdx u16][entriesLen u16][nEntries][flags][entries…]
 *       entry: [attr][size u32][fdate u16][ftime u16][nameLen][name…]
 *   SD_FILE_STAT_COMMAND 0xC2: [pathLen u8][path]
 *   SD_FILE_STAT_RESPONSE 0xC3: [status][size u32][fdate u16][ftime u16][attr]
 *   SD_FILE_READ_COMMAND 0xC4: [offset u32][windowLen u32][blockPayloadLen u16][pathLen u8][path]
 *   SD_FREE_SPACE_COMMAND 0xC8 / RESPONSE 0xC9: [status][freeKB u32][totalKB u32]
 *   SD_DELETE_COMMAND 0xCA / RESPONSE 0xCB: [status]
 *   SD_TRANSFER_ABORT_COMMAND 0xC7: no args
 *
 * Streamed frames (always self-CRC'd, independent of the global CRC mode):
 *   data:   [0x8A][0xC5][sessionId][seq u16][len u16][payload…][crc16 u16]
 *   status: [0x8A][0xC6][sessionId][status][nextOffset u32][crc16 u16]
 */

/**
 * The first LogAndStream release of each generation that serves the SD
 * file-transfer commands and transfers files intact; null where no release
 * does. The two generations number their releases separately, so a version
 * means nothing without the generation beside it.
 *
 * - **Shimmer3R: v1.01.011.** v1.01.009 and v1.01.010 serve the commands but
 *   ship every 512-byte block shifted 3 bytes, with a zero-padded tail. The
 *   STM32U5's SDMMC IDMA ignores the two low address bits, so each sector
 *   landed 3 bytes below the misaligned payload buffer, and the frame CRC,
 *   computed afterwards, covered the damage. Fixed by word-aligning the buffer
 *   (log-and-stream-common `679f94c`).
 * - **Shimmer3: none.** The Shimmer3 build compiles the transfer module as
 *   empty stubs, and every SD opcode in the shared command parser sits inside
 *   `#if defined(SHIMMER3R)` (`Comms/shimmer_bt_uart.c`). That has held since
 *   the feature landed (`71d283f`), through LogAndStream_Shimmer3 v1.01.009.
 *
 * Firmware without the commands ignores them rather than refusing them, so
 * this table is the only way a host can tell.
 */
declare const SD_TRANSFER_MIN_FIRMWARE: Readonly<Record<ShimmerGeneration, {
    major: number;
    minor: number;
    patch: number;
} | null>>;
declare const SD_TRANSFER_OPCODES: {
    readonly LIST_DIR_COMMAND: 204;
    readonly LIST_DIR_RESPONSE: 193;
    readonly FILE_STAT_COMMAND: 194;
    readonly FILE_STAT_RESPONSE: 195;
    readonly FILE_READ_COMMAND: 196;
    readonly FILE_DATA_RESPONSE: 197;
    readonly FILE_STATUS_RESPONSE: 198;
    readonly TRANSFER_ABORT_COMMAND: 199;
    readonly FREE_SPACE_COMMAND: 200;
    readonly FREE_SPACE_RESPONSE: 201;
    readonly DELETE_COMMAND: 202;
    readonly DELETE_RESPONSE: 203;
};
/** Status byte of the one-shot responses. 0x01–0x13 are raw FatFs FRESULTs. */
declare const SD_STATUS: {
    readonly OK: 0;
    readonly SD_UNAVAILABLE: 240;
    readonly BUSY: 241;
    readonly BAD_ARGS: 242;
    /** Host-side only, never on the wire: the connected sensor does not pass the
     * transfer gate — a Shimmer3, or Shimmer3R firmware before v1.01.011 (see
     * Shimmer3RClient.supportsSdTransfer). */
    readonly UNSUPPORTED_FW: 255;
};
/** Codes carried in SD_FILE_STATUS_RESPONSE frames. */
declare const SD_XFER: {
    readonly WINDOW_COMPLETE: 0;
    readonly EOF: 1;
    readonly HOST_ABORT: 2;
    readonly SD_LOST: 3;
    readonly FS_ERROR: 4;
    readonly SUPERSEDED: 5;
    readonly DENIED: 6;
    readonly NOT_FOUND: 7;
};
declare const SD_ATTR_DIR = 1;
declare const SD_ATTR_NAME_TRUNCATED = 2;
declare const SD_MAX_PATH_LEN = 96;
declare const SD_BLOCK_PAYLOAD_MIN = 64;
declare const SD_BLOCK_PAYLOAD_MAX = 1024;
declare const SD_BLOCK_PAYLOAD_DEFAULT = 512;
interface SdDirEntry {
    name: string;
    isDir: boolean;
    /** Truncated by the firmware to 64 bytes; such entries cannot be addressed by path. */
    nameTruncated: boolean;
    size: number;
    fdate: number;
    ftime: number;
    /** Decoded FAT timestamp, or null when the card holds no timestamp (e.g. a file
     * that was still open for logging when it was last written). */
    mtime: Date | null;
}
interface SdFileStat {
    size: number;
    isDir: boolean;
    fdate: number;
    ftime: number;
    mtime: Date | null;
}
interface SdCardSpace {
    freeKB: number;
    totalKB: number;
}
interface SdDataFrame {
    kind: 'data';
    sessionId: number;
    seq: number;
    payload: Uint8Array;
    crcOk: boolean;
}
interface SdStatusFrame {
    kind: 'status';
    sessionId: number;
    status: number;
    nextOffset: number;
    crcOk: boolean;
}
interface SdOneShotResponse {
    kind: 'oneshot';
    opcode: number;
    /** Complete response bytes, opcode included. */
    body: Uint8Array;
}
type SdMessage = SdDataFrame | SdStatusFrame | SdOneShotResponse;
/** Error carrying the in-band status byte of a refused/failed SD command. */
declare class SdTransferError extends Error {
    readonly status: number;
    constructor(message: string, status: number);
}
declare function sdStatusToString(status: number): string;
declare function sdXferStatusToString(status: number): string;
/** Shimmer CRC16 over `len` bytes of `data` (defaults to all of it). */
declare function sdCrc16(data: Uint8Array, len?: number): number;
/** Encode and validate a card path (ASCII, 1..96 bytes). */
declare function encodeSdPath(path: string): Uint8Array;
/** Decode a FAT date/time pair; null when unset or invalid. */
declare function fatDateTimeToDate(fdate: number, ftime: number): Date | null;
declare function buildListDirCmd(path: string, startIdx?: number, maxEntries?: number): Uint8Array;
declare function buildStatCmd(path: string): Uint8Array;
declare function buildDeleteCmd(path: string): Uint8Array;
declare function buildFreeSpaceCmd(): Uint8Array;
declare function buildAbortCmd(): Uint8Array;
declare function buildReadCmd(path: string, offset: number, windowLen: number, blockPayloadLen?: number): Uint8Array;
interface SdListDirPage {
    status: number;
    startIdx: number;
    entries: SdDirEntry[];
    hasMore: boolean;
}
declare function parseListDirRsp(buf: Uint8Array): SdListDirPage;
declare function parseStatRsp(buf: Uint8Array): {
    status: number;
    stat: SdFileStat;
};
declare function parseFreeSpaceRsp(buf: Uint8Array): {
    status: number;
    space: SdCardSpace;
};
declare function parseDeleteRsp(buf: Uint8Array): {
    status: number;
};
/**
 * Total length of the SD-transfer message at the head of `buf`, or
 * {@link NEED_MORE} / {@link RESYNC}.
 *
 * The single source of truth for SD frame spans: {@link tryExtractSdMessage}
 * uses it to slice a message before CRC-checking it, and the Shimmer3R client's
 * unframed-transport drain uses it to decide how many bytes of a serial byte
 * stream belong to one SD message. CRC validity is deliberately not considered
 * here — a frame with a bad CRC still occupies the same span, and it is the
 * extractor's job to reject it.
 */
declare function sdMessageSpan(buf: Uint8Array): number;
interface SdExtractResult {
    /** Bytes to drop from the front of the buffer (0 = need more data). */
    consumed: number;
    msg?: SdMessage;
    /** True when a data/status frame was recognised but failed its CRC; the
     * extractor resynchronises one byte at a time in that case. */
    crcError?: boolean;
}
/**
 * Try to extract one SD-transfer message from the front of `buf`.
 * Unknown bytes are skipped one at a time (resync) so interleaved traffic
 * (e.g. unsolicited instream status responses) cannot jam the stream.
 */
declare function tryExtractSdMessage(buf: Uint8Array): SdExtractResult;

/**
 * The sensor refused to start an SD log: it NACKed START_LOGGING_COMMAND (0x92)
 * or START_SDBT_COMMAND (0x70).
 *
 * The firmware starts a log only when the sensor is undocked, off USB power,
 * has a card with no file error and has logging on in configuration byte 232
 * (`ShimSens_checkStartLoggingConditions`). Firmware released so far ACKs a
 * start it cannot carry out and does nothing (START_SDBT then streams alone),
 * so there this error never comes and the status bits are what tell. Firmware
 * that NACKs such a start starts nothing, not even the stream.
 */
declare class LogStartRefusedError extends Error {
    readonly command: 'START_LOGGING' | 'START_SDBT';
    constructor(command: 'START_LOGGING' | 'START_SDBT');
}
interface Shimmer3RClientOptions extends ShimmerClientOptions {
    /** BLE service UUID override (default: Shimmer3R service UUID). */
    serviceUUID?: string;
    /** Write characteristic UUID override. */
    rxUUID?: string;
    /** Notify characteristic UUID override. */
    txUUID?: string;
    /**
     * Force a specific timestamp width.
     * Shimmer3R firmware ≥ v1.0.22 uses 24-bit timestamps.
     * @default 'u24'
     */
    timestampFmt?: TimestampFmt;
    /**
     * Inject a transport (byte pipe) instead of the default Web Bluetooth one. Lets
     * non-browser runtimes (React Native, Bluetooth Classic) or tests drive the
     * client. When omitted, `connect()` builds a {@link WebBluetoothTransport} over
     * the configured service/characteristic UUIDs, so browser usage is unchanged.
     */
    transport?: ShimmerTransport;
    /**
     * Emit calibrated (`'cal'`) inertial channel values alongside the raw ones.
     * Default true. Set false to keep the pre-calibration behaviour (raw only).
     */
    emitCalibratedInertial?: boolean;
    /**
     * Extra GATT services to grant at `requestDevice` time, on top of the
     * Shimmer3R service and the Bluetooth module's OTA update services
     * ({@link IF820_OTA_SERVICE_UUIDS}), which are always requested so that
     * {@link Shimmer3RClient.updateBtModuleFirmware} can run on the existing
     * connection. Web Bluetooth only lets a page reach services listed here.
     */
    optionalServices?: string[];
    /**
     * How long a byte-stream link (Web Serial: Bluetooth Classic, or USB) may
     * carry nothing before the client sends a command to keep it awake, in ms.
     * 0 turns the keep-alive off. Never used over BLE. Default
     * {@link BYTE_STREAM_LINK}.KEEP_ALIVE_IDLE_MS (5000). See
     * {@link Shimmer3RClient.idleKeepAliveMs}.
     */
    idleKeepAliveMs?: number;
    /**
     * A classic Shimmer3's IMU generation, when the host knows it: `'old'`
     * (LSM303DLHC) or `'new'` (LSM303AHTR). It wins over what
     * {@link Shimmer3RClient.readSrBoard} reads, as `Shimmer3ClientOptions`'s
     * option of the same name does. Ignored on a Shimmer3R, which has one IMU.
     *
     * Usually left out: reading the board decides it (see
     * {@link Shimmer3RClient.imuGeneration}).
     */
    imuGeneration?: Shimmer3ImuGeneration;
}
/**
 * Web Bluetooth client for the Shimmer3R sensor platform.
 *
 * Implements the ACK-first command flow used by Shimmer3R firmware ≥ v1.0.22:
 * every configuration command awaits an ACK (0xFF) before resolving.
 * Streaming data frames are framed with a DATA preamble (0x00).
 *
 * @example
 * ```ts
 * const client = new Shimmer3RClient({ timestampFmt: 'u24', debug: true });
 * client.onStatus = (msg) => console.log(msg);
 * client.onStreamFrame = (oc) => {
 *   const gz = oc.get('GYRO_Z', 'raw')?.value;
 *   console.log('gz =', gz);
 * };
 *
 * await client.connect();
 * await client.setSamplingRate(51.2);
 * await client.setSensors(SensorBitmapShimmer3.SENSOR_GYRO);
 * await client.startStreaming();
 * ```
 */
declare class Shimmer3RClient extends BaseShimmerClient {
    private serviceUUID;
    private rxUUID;
    private txUUID;
    /**
     * The selected `BluetoothDevice` when connected over the default Web Bluetooth
     * transport; `null` for injected transports (React Native / loopback).
     */
    device: BluetoothDevice | null;
    private _injectedTransport;
    private readonly _extraOptionalServices;
    private _transport;
    private _notifyUnsub;
    private _disconnectUnsub;
    private _rxBuf;
    private readonly _temps;
    private schema;
    private forceTimestampFmt;
    private _lastAckRemainder;
    private _expectingAck;
    private _streaming;
    private _lastTs;
    /**
     * Whether the stream parser has confirmed its frame alignment against the
     * device clock. False until a candidate passes the timestamp-step check, and
     * cleared again whenever the buffer stops looking frame-aligned, so a
     * re-acquisition is held to the same evidence as the first one.
     */
    private _streamAligned;
    /**
     * CRC bytes the firmware is appending to every message, 0 when off.
     *
     * Host-side mirror of the firmware's `btCrcMode`. There is no command to read
     * it back, so this tracks what {@link setCrcMode} last set.
     *
     * Reset to off wherever a link begins or ends, by
     * {@link _resetLinkProtocolState}, as the firmware resets its own on every
     * disconnect (`Comms/shimmer_bt_uart.c:2624`). Off is still assumed rather
     * than known: old Shimmer3 firmware, or a link the firmware never saw drop,
     * can start a link with the device's CRC on (see `CRC_MODE.OFF`), and off is
     * the direction that fails safe. The host's standing request lives in
     * {@link _desiredCrcMode} and is re-established on connect.
     */
    private _crcMode;
    /**
     * True while {@link runDataRateTest} owns the link. Every received chunk then
     * goes to the test's byte counter and nowhere else, except an ACK that a
     * command is waiting for, which still takes the normal path so the start and
     * stop ACKs are recognised.
     *
     * Without this, a framed transport (BLE) delivered the test stream exactly as
     * the module cut it into notifications, and since the counter's high bytes
     * are 0x00 most notifications started with the DATA_PACKET opcode. Once a
     * stream schema existed they were handed to the stream aligner: it flooded
     * "Frame timing does not match" (about 130 times in a 5 s test on the bench)
     * and could deliver test bytes to onStreamFrame as samples. A reframed link -
     * classic, or BLE with a link CRC on - was never affected, because there the
     * framer hands over whole 0xA5 test packets.
     *
     * It belongs to the link the test started on: {@link _resetLinkProtocolState}
     * clears it, so a reconnect is never diverted by a test from the old link.
     */
    private _dataRateTestActive;
    /**
     * When the last byte arrived while a data-rate test owned the link. The test
     * hands the link back only once this has gone quiet: see
     * {@link runDataRateTest}. Kept at the transport entry,
     * {@link _handleNotify}, so it sees every byte, including those a reframing
     * accumulator is still holding.
     */
    private _dataRateTestLastRxAt;
    /**
     * Chunks received while a data-rate test owned the link. The stop's ACK wait
     * asks whether this has moved since the stop went out, rather than comparing
     * arrival times: `Date.now()` counts whole milliseconds, and the ACK can land
     * in the one the stop was sent in.
     */
    private _dataRateTestRxCount;
    /**
     * The last {@link DATA_RATE_TAIL_BYTES} raw bytes received while a data-rate
     * test owned the link, CRC trailers included. Enough to see the stream's last
     * test packets and the stop's ACK packet behind them: see
     * {@link _dataRateStopAckEndsStream}.
     */
    private _dataRateTestTail;
    /**
     * Bumped by every {@link _resetLinkProtocolState}, so work that outlives a
     * link - a data-rate test waiting out its duration - can tell the link it
     * started on is gone.
     */
    private _linkGeneration;
    /** How to fail each waiter registered by {@link _onLinkTemp}, until it settles. */
    private readonly _linkWaiters;
    /** Candidate alignments the timestamp check has rejected since the last lock. */
    private _streamAlignRejects;
    /** Frames whose CRC failed since streaming last started. */
    private _crcFailures;
    /**
     * CRC mode to (re-)establish on connect.
     *
     * Kept across a disconnect precisely because the device does not keep it: a
     * host that asked for a CRC once means it for the next link too, and the
     * firmware clears its own mode on every disconnect
     * (`Comms/shimmer_bt_uart.c:2624`), apart from the exceptions listed under
     * `CRC_MODE.OFF`. {@link _crcMode} tracks what the device is actually doing;
     * this tracks what was asked for.
     */
    private _desiredCrcMode;
    /** True while the active transport is a byte stream with no message framing. */
    private _unframed;
    /**
     * True once this link has asked for event record frames
     * ({@link setEventStream}), and from then on until the link ends: a frame
     * queued before an opt-out still arrives after it. While set, inbound bytes
     * are re-framed even over BLE with no CRC ({@link _reframing}).
     */
    private _eventFramesPossible;
    /** Re-framing accumulator, used only while {@link _reframing}. */
    private _ctrlBuf;
    /** Bumped once per inbound chunk, for {@link _drainStreamTail}'s quiet test. */
    private _rxSeq;
    /** A stop's drain of the stream tail, while one runs; commands wait for it. */
    private _streamTailDrain;
    /**
     * Set only for the last parse of a drained stream tail. The link has gone
     * quiet, so a reply that ends the buffer ends the transmission, which is as
     * good as the next packet's preamble for telling where it stops.
     */
    private _streamTailQuiet;
    /**
     * How many bytes a STATUS_RESPONSE payload carries: 2 on a Shimmer3R running
     * LogAndStream v1.00.024 or later, 1 on anything else
     * ({@link statusPayloadBytesFor}). `null` until the versions that decide it
     * have been read: the hardware version, and on a Shimmer3R the firmware
     * version too. {@link _settleStatusWidth} sets it as each read lands.
     *
     * Handed to the framer, through {@link _frameLength} only, so a byte stream
     * splits the message in the right place. While it is `null` the framer sizes
     * a status from the byte after it instead of assuming a width.
     */
    private _statusPayloadBytes;
    /**
     * What {@link supportsAudio} learnt on this link: `null` until it has asked.
     * Cleared with the version caches at connect, since a reconnect may reach a
     * different sensor.
     */
    private _audioSupport;
    /**
     * The version reads {@link getStatus} has in flight to learn
     * {@link _statusPayloadBytes}, shared so that status reads made together
     * read the versions once. Resolves to why they failed, or `null`. Cleared
     * when they settle, so the next status read tries again after a failure,
     * and with the version caches at connect.
     */
    private _statusWidthReads;
    /**
     * Non-zero while a {@link getStatus} round trip is outstanding, so its answer
     * is not also reported as an unsolicited push. Counted rather than flagged:
     * two callers may be awaiting at once.
     */
    private _statusReadsInFlight;
    /** See {@link idleKeepAliveMs}. */
    private _idleKeepAliveMs;
    /**
     * The link the keep-alive watches: set by {@link connect} on a byte-stream
     * link and cleared with the rest of the link's state, so a timer left from
     * an earlier link never fires on the next one.
     */
    private _keepAliveLink;
    /** The keep-alive's next look at the link, while one is scheduled. */
    private _keepAliveTimer;
    /**
     * The keep-alive's command while it is in flight. Every other command waits
     * for it ({@link _keepAliveIdle}) before it is counted or written, so the two
     * never share the link. Never rejects.
     */
    private _keepAliveRun;
    /** When the link last carried a byte, either way: `Date.now()`. */
    private _lastLinkActivityAt;
    /**
     * The last status this link reported, as its raw bytes joined, from a push,
     * {@link getStatus} or the keep-alive; `null` until it reports one. The
     * keep-alive compares against it: see {@link _keepLinkAwake}.
     */
    private _lastStatusKey;
    /**
     * Whether the sensor is logging to its SD card, as far as this link has
     * heard: from a log start or stop it sent, or the `sdLogging` bit of the
     * last status. The keep-alive stays quiet while it is set.
     */
    private _deviceLogging;
    /**
     * The in-flight factory-test capture, or null when none is running.
     *
     * Non-null for the whole time the link is unusable — from the write until the
     * report ends, INCLUDING the drain after a cancelled or timed-out run, because
     * the firmware has no abort command and keeps printing regardless. Every
     * command write is refused while it is set; see {@link runFactoryTest}.
     */
    private _factoryTest;
    /**
     * How many status payload bytes a STATUS_RESPONSE must carry before it is
     * worth parsing.
     *
     * Once the versions have settled {@link _statusPayloadBytes}, it is a
     * contract — the firmware sends exactly that many — so a shorter message is
     * a truncated one, not a shorter status. Parsing it anyway would report
     * `usbPluggedIn: null`, which means "this firmware has no such field" and NOT
     * "the byte did not arrive"; the caller cannot tell those apart, so the
     * shorter message must not be surfaced as a status at all.
     *
     * Until then one byte is enough. The hardware version alone does not settle
     * it: a Shimmer3R on LogAndStream v1.00.023 or earlier sends one byte too, so
     * demanding two from every Shimmer3R timed out on those releases' replies
     * and dropped their pushes.
     */
    private get _minStatusPayloadBytes();
    enabledSensors: number;
    samplingRateHz: number;
    gsrRangeSetting: number;
    ExpPower: number;
    /**
     * Inertial-sensor hardware ranges, refreshed from each inquiry's config word.
     * Used to select the default calibration for streaming inertial channels.
     *
     * Read with the meanings of the device that answered ({@link generation}).
     * On a classic Shimmer3 `wrAccel` is the LSM303 accel, `gyro` the MPU9x50
     * gyro, `mag` the LSM303 mag, and the other three are 0, as
     * `Shimmer3Client.imuRanges` has them (DEV-1515).
     */
    imuRanges: StreamingImuRanges;
    /** When false, inertial channels are emitted raw-only (no `'cal'` field). Default true. */
    emitCalibratedInertial: boolean;
    /**
     * Whether the gyro on-the-fly offset calibration runs while streaming — the
     * Java driver's `GyroOnTheFlyCalModule`, which Consensys runs when
     * derived-sensor bit 29 (`GYRO_ON_THE_FLY_CAL`) is set. While the sensor lies
     * still, the mean of the last round(fs) raw gyro samples replaces the gyro
     * offset (`devices/calibration/gyroOnTheFly.ts`).
     *
     * Set from the configuration whenever {@link readInfoMemConfig} reads it or
     * {@link writeInfoMemConfig} writes it, and a host may set it itself.
     * Turning it off drops every estimate, so the stored offset is back in force
     * from the next sample.
     */
    get gyroOnTheFlyCal(): boolean;
    set gyroOnTheFlyCal(on: boolean);
    private _gyroOnTheFlyEnabled;
    private readonly _gyroOnTheFly;
    /**
     * The kinematic calibration actually applied to each streamed inertial group:
     * whichever of the dump and the per-sensor commands won, at the range now
     * configured. Recomputed by {@link _reselectDeviceCalibrations}; a group
     * absent here streams against its range-selected default.
     */
    private _deviceCalibrations;
    /**
     * Every usable block from the calibration dump, by group and range
     * ({@link applyCalibDump}). Kept whole rather than flattened because the
     * configured range changes while a host is connected, and the dump covers
     * ranges that are not currently selected.
     */
    private _dumpCalibrations;
    /**
     * The dump {@link applyCalibDump} adopted, and the IMU family its blocks
     * were sorted into groups for. A dump names its blocks by sensor ID, and the
     * IDs differ between families, so if the family changes afterwards (a
     * version or board read that lands later) {@link _reselectDeviceCalibrations}
     * sorts it again.
     */
    private _adoptedDump;
    /**
     * Whether this link has already warned that a Shimmer3's low-noise accel
     * calibration is the pre-2025 KXTC9-2050 default (DEV-1528): once per link,
     * however often the calibration is re-picked.
     */
    private _staleLnAccelWarned;
    /** `imuGeneration` as the caller gave it; it wins over a board read. */
    private readonly _imuGenerationOption;
    /**
     * What {@link readSrBoard} last read on this link (`board` is null for a
     * blank id page), or null when it has not been read. Kept as read rather
     * than as a generation, so that the version read may land before it or
     * after.
     */
    private _srBoardRead;
    /**
     * Blocks fetched by {@link readCalibration}, with the range each was read at.
     *
     * The per-sensor commands answer for the *currently configured* range only
     * and do not say which that was, so the range in force at read time is
     * recorded with them. Once a range setter runs, a block read at the old range
     * no longer describes the sensor and is dropped rather than misapplied.
     */
    private _btCommandCalibrations;
    /**
     * Both ExG chips' register banks, when a host has read them. The millivolt
     * conversion needs the PGA gain and the reference voltage out of these; with
     * `null` the chip defaults are assumed (gain 6, 2.42 V).
     */
    private _exgBanks;
    /** Where {@link _exgBanks} came from, for {@link calibrationInfo}. */
    private _exgBanksSource;
    /**
     * The fitted pressure part and its factory trim
     * ({@link readPressureCalibration}). Without it PRESSURE and TEMPERATURE
     * stream raw-only — a Bosch compensation against a blank block returns a
     * confident, wrong pressure.
     */
    private _pressureCalibration;
    /**
     * Configured pressure oversampling, 0-3, from the inquiry's config word.
     * Only the BMP180 uses it, and there it is part of the pressure maths rather
     * than a scale applied afterwards.
     */
    pressureOversampling: number;
    /**
     * Unwraps the sample counter and, once anchored, places every sample on a
     * wall clock. See `core/StreamTimeline.ts`.
     *
     * On a Shimmer3R the anchor is exact: the packet timestamp is the low 24 bits
     * of the same counter `GET_RWC` reads, so one clock reading pins the whole
     * stream to the tick.
     *
     * Constructed at 24 bits, which is what a Shimmer3R sends; the width is set
     * again from `timestampFmt` at every stream start, because that option can
     * ask for the 16-bit format.
     */
    private _timeline;
    /**
     * Whether {@link startStreaming} reads the real-world clock first, to place
     * samples on a wall clock. Default true; one round trip.
     */
    anchorStreamClock: boolean;
    /** Minimum valid GSR conductance in µS (below this, connectivity = "Disconnected"). */
    readonly LIMIT_MIN_VALID_USIEMENS = 0.03;
    onInquiry: ((info: ReturnType<Shimmer3RClient['_interpretInquiryResponseShimmer3R']>) => void) | null;
    onExpPowerChanged: ((expPower: number) => void) | null;
    /**
     * Invoked for a STATUS_RESPONSE the host did not ask for. The firmware pushes
     * one whenever docking, SD logging, streaming or the USB rail changes
     * (`ShimBt_instreamStatusRespSend`, log-and-stream-common
     * `Comms/shimmer_bt_uart.c:2445-2469`), so this is how a host learns the user
     * pressed the button or seated the sensor in a dock.
     *
     * The answer to a {@link getStatus} call is NOT delivered here — that would
     * report every state twice.
     *
     * Once the status length is known, a push whose payload is short of it is
     * dropped (with a debug log) rather than parsed. So `usbPluggedIn: null` here
     * means "a Shimmer3, or a Shimmer3R on LogAndStream before v1.00.024, neither
     * of which sends the field", never "the byte went missing". The length
     * follows from the hardware and firmware versions, read by
     * {@link readDeviceVersion} and {@link readFwVersion}, or by
     * {@link getStatus}, which reads them itself. Until both are known a
     * one-byte push is reported as it is, because it may be complete.
     *
     * **While streaming too.** The firmware queues a push between two packets, and
     * the stream parser takes it there once it knows the status length (the
     * versions are read at connect): with a link CRC it is checked by the CRC,
     * without one by the packet that follows it. So a host sees SD logging,
     * docking and the audio bits change during a stream as it does when idle. A
     * push that lands while the parser is still finding the packet boundary, at
     * the start of a stream, can still be lost.
     */
    onDeviceStatus: ((status: Shimmer3DeviceStatus) => void) | null;
    /**
     * Invoked for each event channel record the device streams: a button press
     * or release, a TTL edge, lost edges, and first the inputs' state at the
     * opt-in (DEV-971; log-and-stream-common
     * `docs/SHIMMER3_BT_COMMUNICATION_PROTOCOL.md` §7.15).
     *
     * Nothing arrives until {@link setEventStream} opts this connection in. Each
     * frame carries its own CRC and is delivered only once it checks out, whether
     * it arrives idle or between stream data packets. Frames can arrive after
     * packets sampled later than their edge, so order by `ticks`, whose low 24
     * bits line up with a packet's timestamp.
     *
     * HARDWARE-VERIFY: built from the firmware source and its doc's example
     * frame; no device has streamed a record to this client yet.
     */
    onEventRecord: ((record: EventRecord) => void) | null;
    /**
     * Invoked whenever {@link factoryTestState} changes, synchronously. A host uses
     * it to hold its own "the link is busy" gate through the whole run — including
     * the `draining` phase after a cancel, when the sensor is still printing and no
     * other command will be accepted.
     */
    onFactoryTestStateChange: ((state: FactoryTestState) => void) | null;
    constructor(opts?: Shimmer3RClientOptions);
    /**
     * How long a byte-stream link may carry nothing before the client sends a
     * command to keep it awake, in ms; 0 means never. Default 5000
     * ({@link BYTE_STREAM_LINK}).
     *
     * A Bluetooth Classic link left quiet for a while answers its next command
     * late: about 1.8 s after 10-20 s of quiet (shimmer-host-core), and on a
     * Shimmer3 over Web Serial (DEV-1516) late enough that most battery reads a
     * minute apart timed out. So on a byte-stream link (Web Serial, whether it
     * reaches a Bluetooth Classic COM port or USB) the client reads the device's
     * status once the link has been quiet this long, as the Java driver's status
     * timer and shimmer-host-core do. Until it knows how long a status reply is,
     * it reads the hardware and firmware versions instead, which tell it. Over
     * BLE it sends nothing.
     *
     * The keep-alive stays out of everyone's way:
     *
     * - **Nothing alongside it.** It goes only while no command is in flight,
     *   and a command issued while it is in flight waits for it first.
     * - **Paused** while streaming or starting a stream, while the sensor is
     *   logging to its SD card, during an SD file transfer, the data-rate test,
     *   a factory test or a Bluetooth module update.
     * - **Silent.** It writes nothing to {@link onStatus}, and its status read
     *   is not reported on {@link onDeviceStatus} unless the status changed
     *   since the last one this link reported. A push that lands while the read
     *   is in flight is taken for its answer, or dropped, as one landing in a
     *   {@link getStatus} is; reporting a change is what keeps the news it
     *   carried, from this read or the next. That needs a status to compare
     *   with, so a push lost in the link's first status read stays lost.
     * - **Per link.** It stops when the link ends, and starts again with the
     *   next {@link connect}.
     *
     * Set it at any time; the change applies at once.
     *
     * Run on a Shimmer3 (A615, LogAndStream v1.01.009, RN4678) over Bluetooth
     * Classic, from Chrome on Windows, on 20 Nov 2026 (DEV-1516).
     *
     * HARDWARE-VERIFY: not yet run on a Shimmer3R over Bluetooth Classic, nor
     * over USB.
     *
     * @throws RangeError for a negative or non-finite value
     */
    get idleKeepAliveMs(): number;
    set idleKeepAliveMs(ms: number);
    /**
     * The name the link reported, or `null` when it reported none. Never invented.
     *
     * Read off the transport rather than off `this.device`: for a
     * {@link WebBluetoothTransport} the two are the same string (`device` returns
     * the same `BluetoothDevice` whose `name` `deviceName` reads), so preferring
     * the field buys nothing and costs correctness — it is the one source that can
     * be left over from an earlier link.
     *
     * An empty or whitespace name counts as none. A transport that reports `''`
     * has told us nothing, and both callers below need to agree on that.
     */
    private _reportedDeviceName;
    /**
     * Stable, non-null identifier for {@link ObjectCluster.deviceId}, which every
     * streamed frame carries.
     *
     * The generation name is the fallback because a frame must always be
     * attributable to something — and that is precisely why it must never be
     * printed as though it were a name the link supplied. Status text uses
     * {@link _reportedDeviceName} instead; keeping the two apart is the whole
     * point of there being two methods.
     */
    private _deviceId;
    /** Build the default Web Bluetooth transport over the configured UUIDs. */
    private _makeWebTransport;
    protected _log(...args: unknown[]): void;
    /**
     * Open a connection. In a browser this triggers the Web Bluetooth device
     * picker (unchanged behaviour). Pass a {@link ShimmerTransport} to drive the
     * client over a different pipe (React Native, Bluetooth Classic, tests); it
     * takes precedence over any transport supplied to the constructor.
     */
    connect(transport?: ShimmerTransport): Promise<void>;
    /**
     * Re-apply a CRC the caller asked for on an earlier link.
     *
     * Done here so a reconnect does not silently come back unchecked — the
     * firmware clears its mode on every disconnect, and a host that asked once
     * means it for the next link too. It also brings back into step a device
     * whose CRC was still on (see `CRC_MODE.OFF`): whatever width that device was
     * left at, the confirmed SET_CRC_COMMAND puts both ends on the same one.
     *
     * A failure is reported and left off, never thrown: the link itself is fine
     * without a CRC, and turning a working connection into a failed one over a
     * diagnostic would be the wrong trade. `_crcMode` only advances on success,
     * so the parser cannot end up expecting bytes the device is not sending.
     */
    private _reestablishCrcMode;
    /**
     * Forget everything an inquiry set: the schema and every setting read from
     * the device's config word. They describe the device at the far end, so a
     * link to the next device - perhaps a different sensor - starts from the
     * declared defaults until it inquires. An inquiry stores them before its
     * last status line, so a reconnect made from that line relies on this too.
     */
    private _resetInquiredConfig;
    disconnect(): Promise<void>;
    /**
     * Protocol state that belongs to ONE link, cleared wherever a link ends or
     * a new one begins.
     *
     * Exists because there are three such places — {@link connect},
     * {@link disconnect} and {@link _handleTransportDisconnect} — and they had
     * drifted. Only the explicit disconnect cleared the CRC mode, so a link that
     * dropped under us left it set; `connect` did not clear it either, despite
     * {@link _crcMode}'s docblock saying it did. The reconnect's very first
     * exchange is `readDeviceVersion` inside {@link _reestablishCrcMode}, framed
     * expecting a trailer the device is no longer appending, because the firmware
     * cleared its mode when the link dropped.
     *
     * `_desiredCrcMode` deliberately does NOT reset: that is the host's standing
     * request, and re-establishing it is the whole point of surviving a
     * reconnect.
     */
    private _resetLinkProtocolState;
    /**
     * Forget everything read off the device about how to calibrate it.
     *
     * Per link, and in the same place as the rest of the per-link state: a
     * calibration belongs to the device that answered, and carrying one across a
     * reconnect would calibrate a different sensor's data with it. The
     * configured ranges are deliberately NOT reset here — they are refreshed by
     * the next inquiry, which every connect performs.
     */
    private _resetCalibrationState;
    /** Handle an unexpected transport disconnect (the link dropped under us). */
    private _handleTransportDisconnect;
    /**
     * Abandon an in-flight factory-test capture because the link has gone. No
     * drain: draining exists only to keep a still-arriving report out of the
     * framer, and nothing is arriving on a link that is closed.
     */
    private _failFactoryTest;
    /**
     * Transport entry point. A framed transport (BLE) delivers one firmware
     * message per call and goes straight to {@link _handleFramedChunk}; an
     * unframed one (Web Serial over USB or over a Classic-Bluetooth COM port)
     * is re-framed first, then funnelled through the very same handler.
     *
     * A running factory test is served FIRST, before either path. Its report is
     * bare ASCII with no opcode, no length and no CRC, so the framer would treat
     * every line as garbage and resync through it one byte at a time — and the
     * temp handlers, which only ever see whole framed messages, would never see it
     * at all. What the capture hands back is what was NOT report traffic (a status
     * push glued after `TEST END`, a late ACK), and that continues down the normal
     * path.
     */
    /**
     * Whether inbound bytes go through the length-aware byte-stream framer.
     *
     * True for a byte-stream transport, and **also true whenever a CRC is on** —
     * even on BLE. Verifying a CRC means knowing where the packet ends, and a
     * notification is not reliably one packet: the module's packetization does
     * not respect message boundaries, so a 132-byte InfoMem reply spans several
     * notifications and a short reply can share one. Checking per notification
     * would fail every long response. The framer already sizes each message from
     * its opcode and length, and already accumulates across reads, so a CRC just
     * turns on a path that splits correctly.
     *
     * **And true once the link has opted in to event records.** A record frame is
     * 21 bytes sent whenever an input changes, with no regard for the replies
     * around it, so a notification can cut one in two or carry it behind a reply
     * or in front of an ACK. Read a notification at a time, the first loses the
     * record and the others the reply or the ACK a command is waiting for.
     */
    private get _reframing();
    private _handleNotify;
    private _handleFramedChunk;
    /**
     * Whether a chunk beginning with 0xFF is really the ACK being waited for,
     * rather than a sample byte that happens to be 0xFF.
     *
     * The ambiguity is confined to the stream plane. `startStreaming` opens it
     * BEFORE writing the command - it has to, because the firmware streams as
     * soon as it processes one and a notification does not respect frame
     * boundaries - so for up to the ACK timeout there are stream bytes arriving
     * while an ACK is expected. 0xFF is common in at-rest inertial data (a small
     * negative reading is `…0xFF`), and a notification can begin on any byte, so
     * "first byte is 0xFF" is not on its own evidence of an ACK. Taken wrongly it
     * spends the ACK the start command is waiting on and diverts that
     * notification's samples to the control handlers.
     *
     * On the control plane, where nothing else is in flight, the old rule is kept
     * exactly: an expected ACK is an expected ACK.
     *
     * @param chunk a whole message, already CRC-stripped, starting with 0xFF
     * @returns false only when the chunk is better explained as stream data
     */
    private _chunkIsCredibleAck;
    /**
     * Surface a STATUS_RESPONSE nobody asked for on {@link onDeviceStatus}.
     *
     * Called for control-plane messages only, so it never sees stream data — and
     * so a push that lands mid-stream is lost to the schema parser instead, as
     * {@link onDeviceStatus} documents.
     *
     * Remembered whether or not anyone is listening: the keep-alive pauses while
     * a push says the sensor is logging, and compares its own reads with it.
     */
    private _maybeEmitDeviceStatus;
    /**
     * Note a status this link reported, from a push or a read.
     *
     * @returns whether it differs from the one before it on this link; false
     *   for the first.
     */
    private _rememberStatus;
    /**
     * Deliver the event record frames a control-plane chunk carries on
     * {@link onEventRecord}. A notification can hold several back to back - the
     * firmware sends up to eight a pass - and a stray ACK may sit in front.
     */
    private _maybeEmitEventRecords;
    /** Decode one whole, CRC-checked event frame and hand it to {@link onEventRecord}. */
    private _emitEventRecord;
    /**
     * Re-frame an unframed transport's read into whole firmware messages, then
     * replay them through {@link _handleFramedChunk} so every command, waiter and
     * SD handler above behaves exactly as it does over BLE.
     *
     * Without this a serial read can split a response down the middle (the waiter
     * resolves with a truncated buffer) or carry two messages at once (the second
     * is swallowed as the first's ACK remainder).
     */
    private _handleUnframedChunk;
    /**
     * The framer, told how wide this device's status response is.
     *
     * Only STATUS_RESPONSE's length depends on that — one byte on a Shimmer3 and
     * on Shimmer3R firmware before v1.00.024, two after — and only this client
     * knows which is answering. Every caller of the framer goes through here
     * rather than passing the option itself: the drain, the coalescing check,
     * the message behind an ACK under a CRC, and the stream plane's ACK check.
     * Supplying the option in one place and forgetting it in another is not a
     * hypothetical: it made a complete Shimmer3 status look perpetually one byte
     * short, so the ACK and its response were never coalesced and the waiter
     * timed out.
     *
     * While the width is unknown the framer is told so, and sizes a status from
     * the byte after it rather than from a guess. A guess of two ate the ACK after
     * every one-byte status; a guess of one left a two-byte status's second byte
     * to be framed as a message, and 0x00 there would end framing for the read.
     *
     * The inquiry reply's layout depends on the device too, through
     * {@link generation}: a Shimmer3's config word is 4 bytes and a Shimmer3R's
     * 7, so the channel count that sizes the reply sits at a different offset
     * (DEV-1514).
     */
    private _frameLength;
    /**
     * The length of the packet at the head of `buf`: {@link _frameLength}'s
     * message, plus the link CRC where the firmware appends one.
     */
    private _controlMessageLength;
    /**
     * Merge a bare ACK with the message that follows it, emulating BLE: the module
     * packs an ACK and the response the firmware wrote straight after it into ONE
     * notification, and the waiters rely on that — `_waitForAck` hands the
     * remainder over synchronously via `_lastAckRemainder`. Emitted as two
     * separate messages, the response would arrive before the caller's `await`
     * continuation had registered its response handler, and be dropped.
     *
     * Two ACKs are never merged: the second would masquerade as the first's
     * response body. The message is measured by {@link _controlMessageLength},
     * the drain's own function, so the two agree on where a status ends.
     */
    private _coalesceAckWithResponse;
    /** Run the schema parser if one has been built, swallowing parse errors. */
    private _parseStreamIfPossible;
    /**
     * Control the internal expansion power rail (required for ExG/EMG/ECG).
     * @param expPower 0 = disable, 1 = enable.
     */
    setInternalExpPower(expPower: 0 | 1): Promise<{
        expPower: number;
        ackRemainder: Uint8Array | null;
    }>;
    /**
     * Set the GSR measurement range.
     * @param gsrRange 0 = 8–63 kΩ, 1 = 63–220 kΩ, 2 = 220–680 kΩ, 3 = 680–4700 kΩ, 4 = Auto.
     */
    setGSRRange(gsrRange: number): Promise<{
        gsrRange: number;
        ackRemainder: Uint8Array | null;
    }>;
    /**
     * Set the wide-range accelerometer (LIS2DW12) range.
     *
     * Also updates {@link imuRanges} so streaming calibration picks the matching
     * sensitivity straight away. An inquiry would refresh it from the config word
     * anyway, but callers are free to set the range after their last inquiry.
     *
     * @param wrAccelRange 0 = ±2 g, 1 = ±4 g, 2 = ±8 g, 3 = ±16 g.
     */
    setWrAccelRange(wrAccelRange: number): Promise<{
        wrAccelRange: number;
        ackRemainder: Uint8Array | null;
    }>;
    /**
     * Set the gyroscope (LSM6DSV) range.
     *
     * Also updates {@link imuRanges}, as {@link setWrAccelRange} does.
     *
     * Note the firmware splits this setting across two config-setup bits when it
     * reports back in an inquiry (LSB pair plus one MSB bit), but the command
     * itself takes the full 0–5 index in one byte.
     *
     * @param gyroRange 0 = ±125, 1 = ±250, 2 = ±500, 3 = ±1000, 4 = ±2000,
     *   5 = ±4000 dps. (Shimmer3 supports only 0–3: ±250/500/1000/2000 dps.)
     */
    setGyroRange(gyroRange: number): Promise<{
        gyroRange: number;
        ackRemainder: Uint8Array | null;
    }>;
    /**
     * Set the alternative magnetometer (LIS3MDL) range on a Shimmer3R.
     *
     * The command is `SET_MAG_GAIN` (0x37) — the same opcode a Shimmer3 uses for
     * its own magnetometer range, which the Shimmer3R firmware routes to
     * `altMagRange` (`Comms/shimmer_bt_uart.c`, the `SET_MAG_GAIN` case). The
     * setting reads back in the inquiry's ConfigSetupByte2 bits 5-7.
     *
     * Worth having for calibration rather than for configuration: the LIS3MDL's
     * four ranges have sensitivities 6842/3421/2281/1711 LSB/gauss, so streaming
     * an alt-mag channel against the wrong one is out by up to a factor of four.
     *
     * @param range 0 = ±4, 1 = ±8, 2 = ±12, 3 = ±16 gauss.
     */
    setAltMagRange(range: number): Promise<{
        altMagRange: number;
        ackRemainder: Uint8Array | null;
    }>;
    /**
     * Read the fitted pressure sensor's identity and its factory trim
     * coefficients, so PRESSURE and TEMPERATURE can be streamed in kPa and °C.
     *
     * `GET_PRESSURE_CALIBRATION_COEFFICIENTS` (0xA7) answers
     * `[0xA6][1 + n][sensorId][coeffs × n]`
     * (`log-and-stream-common/Comms/shimmer_bt_uart.c:2064-2099`). One round trip,
     * and the answer cannot change while the link is up — the part is soldered
     * down — so a host calls this once, on connect.
     *
     * **A refusal is not an error.** Firmware older than the command NACKs it, and
     * older still does not answer at all; either way the honest outcome is that
     * these two channels stream raw-only, which this reports through
     * {@link onStatus} and by returning `null`. Throwing would make a host choose
     * between failing a whole connect over an optional capability and swallowing
     * every pressure fault alike. A BMP581 answering with its id and no
     * coefficients is a **success**: it compensates on-chip, and the firmware
     * sends the id in-band precisely so a host can tell that from a NACK.
     *
     * The reply shape is read from the firmware source and pinned by tests
     * against a scripted device, not from a captured exchange.
     *
     * @throws Error only when not connected.
     */
    readPressureCalibration(timeoutMs?: number): Promise<PressureCalibration | null>;
    getInternalExpPower(): number;
    getEnabledSensors(): number;
    /**
     * Enable sensors via a 24-bit bitmask.
     * Automatically performs an Inquiry after ACK to rebuild the stream schema.
     */
    setSensors(sensors: number): Promise<{
        sensors: number;
        ackRemainder: Uint8Array | null;
        enabledSensors: number;
    }>;
    /**
     * {@link setSensors} on `link`, the link its operation began on: the
     * re-inquiry goes to the device that took the SET, or nowhere.
     */
    private _setSensors;
    /**
     * Set the sampling rate.
     * The firmware expects a 16-bit divisor: `divisor = floor(32768 / rateHz)`.
     */
    setSamplingRate(rateHz: number): Promise<{
        requestedHz: number;
        appliedHz: number;
        divisor: number;
        ackRemainder: Uint8Array | null;
    }>;
    /** Send INQUIRY_CMD and parse the response to build the stream schema. */
    inquiry(): Promise<{
        opcode: number;
        adcRaw: number;
        samplingRateHz: number;
        numChannels: number;
        bufferSize: number;
        channelIds: number[];
        schema: StreamSchemaBase;
        bytes: Uint8Array<ArrayBuffer>;
    }>;
    /** {@link inquiry} on `link`, the link its operation began on. */
    private _inquiry;
    /**
     * Read an inquiry response, reassembling it across notifications.
     *
     * A framed transport surfaces one notification per chunk, and the module
     * decides those boundaries, so a response can arrive split at any point —
     * including after its first byte. Every other multi-byte response is
     * accumulated against its length byte by
     * {@link Shimmer3RClient._readLengthPrefixedResponse}; this one has no length
     * byte (see {@link INQUIRY_RSP_HEADER_BYTES}), so completeness is judged in
     * two steps: collect the header, then collect the channel list it sizes.
     *
     * Firmware writes the logical response contiguously, so fragments simply
     * concatenate in order.
     *
     * @param seed the post-ACK remainder, when the module packed the start of the
     *   response in behind its own ACK; otherwise the response is awaited
     */
    private _readInquiryResponse;
    /**
     * Read a block from the device's InfoMem (config memory).
     * Request layout is [cmd, length, addrLSB, addrMSB] (address is little-endian
     * 16-bit), matching readMem()/GET_INFOMEM_COMMAND in the Shimmer Java driver.
     * @returns the raw bytes read
     */
    /**
     * Issue a command and read back a length-prefixed response
     * (`[opcode][len][data...]`), reassembling it across BLE notifications.
     *
     * A notification carries at most one ATT payload — around 42 bytes at the
     * MTU the CYW20820 negotiates — and the transport surfaces one notification
     * per chunk, so any response longer than that arrives split. Firmware writes
     * the logical response contiguously, so the fragments simply concatenate in
     * order: accumulate until `want` data bytes have arrived instead of
     * assuming the first chunk holds the whole response.
     *
     * Firmware always emits the length byte after the opcode, but its absence is
     * tolerated (older/variant firmware) by treating the first byte as a prefix
     * only when it equals the requested length.
     *
     * `headerBytes` is how many bytes sit between the opcode and the payload:
     * 1 for the `[len]` of an InfoMem or daughter-card read, 3 for the
     * `[len][offsetLo][offsetHi]` a calibration-dump reply echoes back
     * (`Comms/shimmer_bt_uart.c:2119-2127`). The whole header is recognised — and
     * skipped — on the same condition either way, that its first byte is the
     * length that was asked for, so a response with no header at all still
     * reaches the caller intact.
     */
    /**
     * Accumulate temp-plane chunks onto `acc` until it holds at least `n` bytes.
     *
     * Resolves at once when it already does, so the common case costs nothing.
     * Registers no handler in that case either, which matters: the caller
     * carries straight on into its own handler with no gap in between, and
     * chunks arrive as transport tasks rather than microtasks, so nothing can
     * slip through the join.
     */
    private _awaitAtLeastBytes;
    private _readLengthPrefixedResponse;
    readInfoMem(address: number, length: number): Promise<Uint8Array>;
    /** {@link readInfoMem} on `link`, the link its operation began on. */
    private _readInfoMem;
    /**
     * Arm a one-shot soft reboot that the device performs as soon as this host
     * disconnects (SET_FEATURE / FEATURE_REBOOT_ON_DISCONNECT).
     *
     * Settings that firmware only reads at boot - notably the EEPROM brand
     * record's advertising names - otherwise need a manual power-cycle. The
     * reboot cannot happen while still connected, because the link has to drop
     * for the Bluetooth module to re-read its name; so the sequence is: write
     * settings, call this, then {@link disconnect}.
     *
     * Firmware skips the reboot while sensing so that it can never truncate an
     * active SD recording, and clears the request either way - it is strictly
     * one-shot and never carries into a later disconnect.
     *
     * Requires firmware with FEATURE_REBOOT_ON_DISCONNECT support; firmware
     * with SET_FEATURE but not this feature NACKs it. Firmware older than
     * SET_FEATURE itself (`shimmer3SupportsSetFeature`) is not sent it, and
     * this throws: there the bytes would run as commands and be ACKed.
     */
    setRebootOnDisconnect(enabled: boolean): Promise<void>;
    /**
     * Opt this connection in to (or out of) the event channel's records
     * (SET_FEATURE / FEATURE_EVENT_STREAM, DEV-971). Once in, every button and
     * TTL record arrives on {@link onEventRecord}, starting with the inputs'
     * state at the opt-in, whether or not the device is streaming or logging.
     *
     * It lasts for this connection only: the firmware clears it on connect and
     * on disconnect, so call it again after every reconnection. It enables no
     * input - configuration byte 232 decides which are recorded - but it does
     * arm an enabled TTL input outside a logging session.
     *
     * @returns false when the firmware NACKs feature 3, which is how firmware
     *   without the event channel answers, or is older than SET_FEATURE itself
     *   and so is not asked (`_hasSetFeature`); true once it is ACKed
     */
    setEventStream(enabled: boolean): Promise<boolean>;
    /**
     * Ask the device whether its firmware has the event channel, and with it
     * configuration byte 232 (DEV-971): {@link setEventStream} with `false`,
     * which firmware with SET_FEATURE answers - ACK with the event channel, NACK
     * without - and which changes nothing, since a connection starts opted out.
     * Firmware older than SET_FEATURE is not asked, and has no event channel.
     *
     * Pass the answer to the InfoMem context as `eventChannel`, which is what
     * brings byte 232 into the layout and the field schema. The version alone
     * cannot say: the builds that have it report the release before them.
     */
    supportsEventChannel(): Promise<boolean>;
    /**
     * Whether the firmware has SET_FEATURE (0xB7) and NACKs a feature it does
     * not know: LogAndStream_Shimmer3R v1.00.052 on, where it came with
     * log-and-stream-common (`shimmer3SupportsSetFeature`). Older firmware drops
     * the 0xB7 byte unanswered and runs the two bytes after it as commands, and
     * ACKs them, so a SET_FEATURE there would read as accepted.
     */
    private _hasSetFeature;
    /**
     * Read the event channel's status (GET_EVENT_CHANNEL_STATUS_COMMAND 0xB9 →
     * `[ACK][0xBA][9 bytes]`): which inputs the configuration enables, whether
     * this connection is opted in, whether an event file is open or has failed,
     * whether the TTL input is armed or throttled, each input's state, and the
     * link's counters.
     *
     * Firmware without the event channel does not answer, so this times out
     * there.
     *
     * HARDWARE-VERIFY: from the firmware source (`ShimEvt_buildStatus`) only.
     */
    getEventChannelStatus(): Promise<EventChannelStatus>;
    /**
     * Ask the device whether its firmware records audio (DEV-99): configuration
     * byte 233, status byte 1's audio bits, and `GET_AUDIO_STATUS_COMMAND`.
     * Pass the answer to the InfoMem context as `audio`, which is what brings
     * byte 233 into the layout and the field schema.
     *
     * LogAndStream_Shimmer3R v1.01.026 is the first release with audio, but the
     * development builds before it that have audio report v1.01.025, the
     * release they were cut from. So the version answers for every release, and
     * the device is asked only on v1.01.025:
     *
     * 1. Firmware older than v1.01.025, or not LogAndStream, is ruled out by its
     *    version ({@link shimmer3RMayRecordAudio}) and is sent nothing.
     * 2. v1.01.026 or later records audio ({@link shimmer3RRecordsAudio}), and
     *    is sent nothing either.
     * 3. On v1.01.025 this sends `GET_AUDIO_STATUS_COMMAND` (0xBC) and waits a
     *    second (`AUDIO_PROBE_TIMEOUT_MS`): a status reply is yes, silence no.
     *
     * The probe is safe on firmware without audio, which SET_FEATURE was not:
     * 0xBC was never a command before DEV-99, and it takes no arguments, so
     * older firmware drops the one byte unanswered and there is nothing after
     * it to run as a command. The cost is the timeout, once per link: the
     * answer is cached until the next connect.
     *
     * Not while streaming ({@link getAudioStatus}); ask at connect.
     *
     * HARDWARE-VERIFY: from the firmware source. Neither answer has been seen
     * from a unit: not the reply from a DEV-99 build, nor the silence from an
     * older one.
     */
    supportsAudio(): Promise<boolean>;
    /**
     * What the firmware's version says about audio: 'yes' from v1.01.026
     * ({@link shimmer3RRecordsAudio}), 'ask' on v1.01.025
     * ({@link shimmer3RMayRecordAudio}), 'no' otherwise.
     */
    private _audioByVersion;
    /**
     * Read the audio recorder's status (GET_AUDIO_STATUS_COMMAND 0xBC →
     * `[ACK][0xBD][32 bytes]`, DEV-99): the mode configured, the recorder's
     * state and first fault, and this session's counters.
     *
     * Firmware without audio does not answer, so this times out there; ask
     * {@link supportsAudio} first. The firmware answers while streaming too, but
     * between packets this client's stream parser takes only bare replies, event
     * frames and status pushes, so it refuses while streaming rather than lose
     * the reply. The status bits ({@link onDeviceStatus}) follow a recording
     * while streaming.
     *
     * HARDWARE-VERIFY: from the firmware source (`PlatAudio_buildStatus`) only.
     *
     * @param timeoutMs how long to wait for the ACK, and then the reply
     */
    getAudioStatus(timeoutMs?: number): Promise<AudioStatus>;
    /**
     * Read the board's SR identity — `{boardId, boardRev, specialRev}`, the
     * first three bytes of the daughter-card id page
     * (GET_DAUGHTER_CARD_ID_COMMAND 0x66 → `[0x65][length][bytes…]`,
     * `Comms/shimmer_bt_uart.c:1308-1317, 2268-2277`).
     *
     * This is the page the firmware caches at boot, not a live EEPROM read, so
     * it answers even on a board whose EEPROM has since gone away. Returns null
     * when the page holds either "nothing here" pattern — all zeroes, never
     * written, or all 0xFF, erased — which {@link parseExpansionBoard} decides
     * through {@link isShimmerSrBoardValid}.
     *
     * Despite the name there is no separate expansion board on a Shimmer3R: the
     * page carries the SR code of the board itself, drawn from the same table
     * the Shimmer3 uses. Pair it with {@link describeShimmerHardware} to get a
     * line like `Shimmer3R GSR+ (SR48-3-0)`.
     *
     * On a classic Shimmer3 the board also decides {@link imuGeneration}, and
     * with it the default calibrations for the inertial channels and the old
     * IMU's big-endian mag. That is `Shimmer3Client.readExpansionBoard`'s rule,
     * and a blank page means the old IMU there too. Call it before
     * {@link inquiry}, which builds the schema, and after
     * {@link readDeviceVersion}, which says whether the device is a Shimmer3.
     * Shimmer Capture Web does both on connect.
     */
    readSrBoard(): Promise<ShimmerSrBoard | null>;
    /**
     * Program the board's SR identity — the counterpart of {@link readSrBoard},
     * and what Consensys's factory "Program Exp. Board ID" does over a dock.
     *
     * Writes the whole 16-byte identity page, `[boardId, boardRev, specialRev,
     * 0xFF × 13]` ({@link buildShimmerSrIdPage}), with SET_DAUGHTER_CARD_ID_COMMAND
     * (0x64, `[0x64][16][offset 0][page…]` → ACK; `Comms/shimmer_bt_uart.c`,
     * `SET_DAUGHTER_CARD_ID_COMMAND`), then reads the page back and returns what
     * it read. A read-back that differs from what was written throws: the ACK
     * alone proves nothing, because the firmware acknowledges an out-of-range
     * write without writing anything.
     *
     * The firmware writes the EEPROM and its cached copy of the page together,
     * so the read-back sees the new board at once. What the firmware decided
     * from the old board at boot (which sensors are fitted, which pressure
     * chip, whether ExG is there) does not change until the sensor restarts,
     * so a host should have the sensor rebooted before it is used as the new
     * board.
     *
     * Refused while streaming here, and by the firmware while it is sensing
     * (`ShimBt_isCmdBlockedWhileSensing`), as every SET is.
     *
     * HARDWARE-VERIFY: the command and the read-back follow the firmware
     * source; no Shimmer3R has been reprogrammed over this client yet.
     */
    writeSrBoard(board: ShimmerSrBoard): Promise<ShimmerSrBoard>;
    /**
     * Read what the Bluetooth module says its own version is
     * (GET_BT_VERSION_STR_COMMAND 0xA1 → `[0xA2][length][ASCII…]`,
     * `Comms/shimmer_bt_uart.c:2092-2099`).
     *
     * The length is the firmware's `strlen()` of the module's reply, so the host
     * cannot know it in advance — and the Shimmer3R's reply is around seventy
     * characters, more than one BLE notification carries, so the reassembly in
     * the read helper is load-bearing here.
     *
     * What comes back differs by platform, which is why the result is parsed
     * rather than returned as a string: a Shimmer3 forwards the RN module's own
     * banner (minus the `CMD>` prompt the firmware strips), while a Shimmer3R
     * returns a line the Shimmer firmware composes from the CYW20820's binary
     * version record. {@link parseBluetoothModuleVersion} covers both and keeps
     * the raw text either way.
     *
     * An empty reply is not an error: `btVerStrResponse` starts zeroed and is
     * only filled once the module has answered the firmware's own query, so a
     * sensor asked early enough — or one whose module never replied — reports a
     * zero length. That arrives as `family: 'unknown'` with the label
     * `'not reported'`.
     */
    readBtModuleVersion(): Promise<BluetoothModuleVersion>;
    /**
     * The `optionalServices` this client requests when it opens the Web
     * Bluetooth picker: the Shimmer3R service, the Bluetooth module's OTA
     * update services, and any {@link Shimmer3RClientOptions.optionalServices}.
     * A host that builds its own `requestDevice` options must request the same
     * list, or {@link updateBtModuleFirmware} cannot run on that connection.
     */
    requestedOptionalServices(): string[];
    /**
     * Update the Bluetooth module's (IF820) firmware over this BLE connection.
     * `image` is the module's `.ota.bin`. See {@link runIf820OtaUpdate} for the
     * protocol.
     *
     * Refused while streaming, and only possible over Web Bluetooth — the
     * module is updated by its own GATT service, which a Bluetooth Classic or
     * USB link cannot reach.
     *
     * Deliberately does NOT arm reboot-on-disconnect. After VERIFY the module
     * resets and spends a moment switching to the new image; on the transparent
     * data path (every fielded v1.4.16.16 module) the MCU sees that reset as a
     * disconnect at once, and an armed reboot then cuts the module's power
     * mid-switch, so it comes back on the OLD image although VERIFY succeeded
     * (bench, 15BC, SWO-logged, 2026-10-11). Firmware with DEV-1164's
     * unexpected-module-boot handling reboots the MCU itself once the module
     * has come back, and so reports the new version; older firmware keeps the
     * old version string, and possibly a dead module link, until the sensor is
     * power-cycled.
     *
     * Resolves once the module has accepted the image; expect a disconnect
     * shortly after. Reconnect with a {@link WebBluetoothTransport} given the
     * same {@link device} to avoid a second picker.
     *
     * Refused unless the sensor is a Shimmer3R on LogAndStream
     * {@link IF820_OTA_MIN_SENSOR_FIRMWARE} or later (see
     * {@link if820OtaSensorSupport}).
     *
     * A second call while an update is running on this connection is refused
     * ({@link runIf820OtaUpdate} allows one per device).
     *
     * HARDWARE-VERIFY: run end to end on a Shimmer3R from Chrome; the fallback
     * that reconnects after a stalled 512-byte write has not been, on hardware —
     * see the note in `if820Ota.ts`.
     */
    updateBtModuleFirmware(image: ArrayBuffer | Uint8Array, opts?: If820OtaOptions): Promise<If820OtaResult>;
    /**
     * Resolves once no Bluetooth module update holds this connection's device:
     * at once if none does, or when the link is not Web Bluetooth. A failed or
     * cancelled {@link updateBtModuleFirmware} can keep the device for a while
     * after it rejects, until link work it gave up on has settled; a host that
     * locks its UI during the update waits on this before unlocking.
     */
    whenBtModuleUpdateIdle(): Promise<void>;
    /** The device {@link updateBtModuleFirmware} last ran on. */
    private _btModuleUpdateDevice;
    /** Set for the whole of {@link updateBtModuleFirmware}. */
    private _btModuleUpdateRunning;
    /** The update's fallback reconnect while it is in flight; see below. */
    private _btModuleReconnect;
    /**
     * The module update's fallback reconnect, one at a time. The update gives
     * up on an attempt that runs past its timeout, but connect() itself cannot
     * be stopped, and a second one started alongside it would leave the two
     * resetting this client's link and protocol state over each other. So a
     * later attempt waits on the same connect rather than starting another,
     * and a new update is refused until it has settled; a late one that
     * completes after the update has ended just leaves the client connected.
     */
    private _reconnectForBtModuleUpdate;
    /** Stream starts still waiting for their ACK, before `_streaming` is set. */
    private _streamStarting;
    /** Streaming would share the link with the module update's transfer. */
    private _refuseWhileBtModuleUpdating;
    /**
     * Read from the daughter-card (expansion board) EEPROM memory. `offset` is a
     * HOST offset — firmware maps it past the first (HW details) EEPROM page, so
     * host offsets 0..2031 cover absolute EEPROM bytes 16..2047.
     */
    readDaughterCardMem(offset: number, length: number): Promise<Uint8Array>;
    /**
     * Write to the daughter-card (expansion board) EEPROM memory. `offset` is a
     * HOST offset (see {@link readDaughterCardMem}). Max 128 bytes per write.
     */
    writeDaughterCardMem(offset: number, data: Uint8Array): Promise<void>;
    /**
     * Read the device's MAC address from InfoMem and return it as 12 uppercase hex
     * characters (e.g. "2601140185B8") — byte order as stored, matching the
     * identifier format used by Verisense.
     */
    getMacAddress(): Promise<string>;
    /**
     * Write one chunk of the device's InfoMem (SET_INFOMEM_COMMAND 0x8C, args
     * `[len][offsetLo][offsetHi][data…]`), resolving on the firmware's ACK — the
     * counterpart of {@link readInfoMem}, and the primitive that made configuring
     * a sensor over the radio possible at all: until this existed the client could
     * read the configuration image a page at a time and had no way to put one
     * back.
     *
     * `data` is at most 128 bytes, the firmware's own ceiling for the command
     * (`Comms/shimmer_bt_uart.c:1322-1327`, which also requires
     * `offset + len <= NV_NUM_RWMEM_BYTES`, 512 on this firmware); a longer chunk
     * or an out-of-range offset is NACKed rather than truncated. Most callers want
     * {@link writeInfoMemBytes} or {@link writeInfoMemConfig}, which chunk a whole
     * image for them; this is the byte-level escape hatch.
     *
     * The firmware refuses every SET while it is sensing
     * (`ShimBt_isCmdBlockedWhileSensing`, 0x8C included), so a write during
     * streaming or SD logging comes back as a NACK.
     *
     * HARDWARE-VERIFY: no real Shimmer3R has taken an InfoMem write over this
     * transport yet — the command layout is the Java driver's and the firmware's,
     * but the round trip is unconfirmed.
     */
    writeInfoMem(address: number, data: Uint8Array): Promise<void>;
    /** {@link writeInfoMem} on `link`, the link its operation began on. */
    private _writeInfoMem;
    /**
     * Read the whole {@link INFOMEM_SIZE}-byte configuration image in 128-byte
     * page reads (D → C → B), reassembled in order.
     *
     * The page addresses sent depend on the firmware and hardware — legacy MSP430
     * absolute 0x1800/0x1880/0x1900 versus flat 0/128/256 — and are resolved by
     * {@link resolveInfoMemLayout} from the device's own version replies, never
     * hard-coded here. A Shimmer3 on old firmware genuinely addresses its InfoMem
     * differently from a Shimmer3R, and this client talks to both, so the version
     * reads that {@link _infoMemCtx} performs are load-bearing rather than
     * defensive.
     */
    readInfoMemBytes(): Promise<Uint8Array>;
    /**
     * Write a whole {@link INFOMEM_SIZE}-byte configuration image, chunked, each
     * chunk resolving on its own ACK.
     *
     * `opts.chunkBytes` defaults to **128 on every transport**, so the image goes
     * out as whole pages at 0, 128 and 256: the dock path's page-at-a-time write,
     * and what Consensys sends. 128 is also the firmware's ceiling for the
     * command.
     *
     * Pass a smaller `chunkBytes` only for a device whose firmware has the
     * DEV-1562 fix, or for a test. Firmware up to v1.01.027 keeps calibration
     * from a chunk only when the chunk starts at 0 or 128, so 64-byte chunks
     * silently revert the gyro, mag and wide-range accel calibration there. See
     * {@link INFOMEM_WRITE_CHUNK_BYTES}.
     *
     * The firmware does its own bookkeeping on a chunk that starts exactly at a
     * page base: writing offset 0 makes it regenerate the calibration dump from
     * config bytes, and writing offset 128 makes it overwrite the MAC bytes and
     * (on a Shimmer3R) regenerate the dump again
     * (`Comms/shimmer_bt_uart.c:1322-1360`). It also runs `checkAndCorrectConfig`
     * after every chunk, so between pages the image is briefly part old and part
     * new, the same window the dock write has.
     *
     * Refuses while this client believes it is streaming: the firmware NACKs a
     * SET mid-stream, and a NACK partway through would leave a half-written image
     * on the device, which is far worse than not starting.
     */
    writeInfoMemBytes(bytes: Uint8Array, opts?: {
        chunkBytes?: number;
    }): Promise<void>;
    /**
     * Read and decode the device's configuration — {@link readInfoMemBytes}
     * followed by {@link parseInfoMem} against the same resolved layout, so every
     * field arrives named rather than as an offset a caller has to know.
     */
    readInfoMemConfig(): Promise<InfoMemDeviceConfig>;
    /**
     * Take from a configuration image the few settings the streaming conversion
     * depends on.
     *
     * A side effect on a read, which is worth justifying: without it a host that
     * reads the image — which every connect does — still converts ExG counts
     * against the chip's default gain, because the stored banks are the only
     * statement of it available before a stream starts and `readExgConfig`
     * cannot run during one. The values are the device's own; nothing here
     * overrides something a host set more recently, because the image IS what the
     * host would have set.
     *
     * The ExG banks are marked as coming from the image rather than the chip:
     * the firmware forces some bits at sensing start (`CLK_EN` where the clock
     * lines are tied), so a bank read back from the chip can differ from the
     * stored one, and {@link calibrationInfo} says which a host is looking at.
     */
    private _adoptConfigForCalibration;
    /**
     * Encode and write a configuration to the device over the radio — the
     * radio-side counterpart of `WiredShimmerClient.writeInfoMemConfig`, with the
     * same ordering and the same verify semantics, so a host can offer one
     * configuration screen for a docked and a connected sensor.
     *
     * The image is generated with device-write finalization: the MAC is forced to
     * all-0xFF and the config-file-creation flag is set, so the firmware re-reads
     * its MAC from the Bluetooth transceiver and regenerates its SD configuration.
     *
     * When `opts.setRtc` (default `true`, matching both the dock client and
     * desktop Consensys), the real-world clock is written FIRST from the host
     * time and only then the InfoMem — the order desktop
     * `CallableWriteConfig.call()` uses (BasicDock.java:1556-1587). An RTC failure
     * ABORTS the config write rather than being tolerated: the InfoMem write is
     * not attempted, matching the Java rethrow. The clock is written as a plain
     * Unix epoch; {@link setRtcTime} carries the detail.
     *
     * `opts.verify` (default `true`) re-reads the image afterwards and byte-
     * compares it against what was sent, EXCLUDING the ranges a device write
     * legitimately diverges in — the MAC the firmware overwrites and the
     * config-delay/config-file-creation flag byte it rewrites
     * ({@link deviceWriteDivergentRanges}). Returns `{ verified: boolean }`, or
     * `{ verified: null }` when verification was not attempted.
     *
     * Refuses before writing anything if this client believes it is streaming.
     *
     * HARDWARE-VERIFY: that the device accepts the write, applies it, and
     * regenerates its SD configuration can only be confirmed on real hardware.
     */
    writeInfoMemConfig(config: InfoMemDeviceConfig, opts?: {
        verify?: boolean;
        setRtc?: boolean;
    }): Promise<{
        verified: boolean | null;
    }>;
    /**
     * Ask the firmware to regenerate its SD-card configuration file from the
     * current InfoMem (UPD_SDLOG_CFG_COMMAND 0x9C, no arguments, ACK only).
     *
     * A configuration write updates the InfoMem the firmware samples with; the
     * text configuration file on the SD card, which a later offline analysis
     * reads to learn what the recording was configured as, is only rewritten when
     * the firmware is told to. Call this after {@link writeInfoMemConfig} when the
     * sensor will record to its card, so the card and the InfoMem agree.
     *
     * NACKed while sensing, like every other SET.
     */
    updateSdLogConfig(): Promise<void>;
    /**
     * Ask the firmware to apply its in-RAM calibration dump to its configuration
     * bytes and SD header, and to persist it (UPD_CALIB_DUMP_COMMAND 0x9B, no
     * arguments, ACK only).
     *
     * This is what makes a {@link writeCalibDump} take effect. The firmware also
     * applies a dump by itself the moment the bytes it has received add up to the
     * length the dump's own header declared
     * (`ShimCalib_ramWrite`, `Calibration/shimmer_calibration.c:330-370`), so on a
     * complete write this is a re-apply rather than the only trigger — which is
     * exactly why it is worth sending: it is also the way to apply a dump whose
     * declared length the host did not finish delivering.
     *
     * NACKed while sensing.
     */
    updateCalibDump(): Promise<void>;
    /** {@link updateCalibDump} on `link`, the link its operation began on. */
    private _updateCalibDump;
    /**
     * Build the InfoMem layout context from the device's own version replies.
     *
     * Both reads are cached on the client (and cleared on reconnect), so asking
     * for it costs at most one round trip each per connection — cheap enough that
     * every InfoMem entry point can ask rather than making callers remember to
     * call {@link readDeviceVersion} first, which is the dock client's contract
     * only because a dock caches an identity for a slot.
     */
    private _infoMemCtx;
    /**
     * Chunk size for an InfoMem or calibration-dump write: the caller's value
     * when given, else one whole 128-byte page on every transport. See
     * {@link INFOMEM_WRITE_CHUNK_BYTES} for why it is not smaller over BLE.
     */
    private _infoMemChunkBytes;
    /**
     * Refuse a configuration write while this client believes it is streaming.
     *
     * The firmware would NACK it (`ShimBt_isCmdBlockedWhileSensing`), and a NACK
     * arriving partway through a chunked write leaves a half-written image on the
     * device. A named refusal also reads far better than the ACK timeout the same
     * situation used to produce.
     *
     * The guard is **only** as good as `_streaming`, which tracks the streams
     * this client started. The firmware blocks configuration writes for anything
     * it considers sensing, SD logging included, and this client holds no local
     * SD-logging flag — {@link getStatus} is the only way to learn about a log
     * started before it connected or by another host. So a write can still be
     * refused by the device after passing this check; that refusal arrives as a
     * NACK and is reported as one. The message says as much rather than implying
     * the check covers both.
     */
    /**
     * Refuse a configuration write the firmware would reject anyway.
     *
     * Covers what this client started, streaming or streaming-plus-SD-logging,
     * since both set the same flag. It cannot cover a recording the client did
     * not start — one begun with the sensor's own button, or by a scheduled
     * trial — because no local flag is set for those; there the device NACKs the
     * write, which surfaces as a failure rather than as this refusal.
     * {@link getStatus} reports the sensor's actual sensing and SD-logging state
     * for a caller that wants to know before trying.
     */
    private _assertNotSensingForConfigWrite;
    /** Paged InfoMem read (D → C → B) against an already-resolved context. */
    private _readInfoMemBytesImpl;
    /**
     * Chunked InfoMem write against an already-resolved context.
     *
     * Addresses advance flat from the D-page base rather than being taken per
     * page, which is correct for both address bases because the three pages are
     * contiguous in each (0/128/256, and 0x1800/0x1880/0x1900). With the default
     * 128-byte chunk this reproduces the dock client's page-at-a-time write
     * exactly.
     */
    private _writeInfoMemBytesImpl;
    /**
     * Read the device's real-world clock (GET_RWC_COMMAND).
     *
     * The response payload is the current RTC value as a 64-bit little-endian
     * tick count at 32768 Hz since the Unix epoch (the same unit SET_RWC writes:
     * `ticks = ms * 32.768`). Intended for RTC drift measurement (DEV-844 /
     * DEV-866): pair the returned time with a host timestamp taken at the
     * midpoint of the round-trip and feed {@link RtcDriftMonitor}.
     *
     * @returns the raw tick count plus the conversion to Unix milliseconds.
     */
    getRtcTime(): Promise<{
        ticks: bigint;
        unixMs: number;
    }>;
    /**
     * Set the device's real-world clock (SET_RWC_COMMAND) to the given Unix
     * millisecond time, encoded as 64-bit little-endian 32768 Hz ticks via the
     * same {@link msToRtcBytesLE} helper as the dock path (truncating, matching
     * the Java driver's `(long)(ms * 32.768)`). Call with `Date.now()` to sync
     * the device clock to the host before a drift run.
     * The value is a plain Unix epoch: desktop Consensys and the Java dock
     * driver both write `System.currentTimeMillis() * 32.768`, and hardware set
     * by either reads back as UTC. (The Verisense console's local-civil
     * convention is that product's, not this one's — do not carry it across.)
     * For drift measurement only the rate matters, not the epoch.
     */
    setRtcTime(unixMs: number): Promise<void>;
    /** {@link setRtcTime} on `link`, the link its operation began on. */
    private _setRtcTime;
    /**
     * Read both ExG chips' 10-byte register banks over the radio
     * (GET_EXG_REGS ×2 → EXG_REGS_RESPONSE decode). Ported from
     * ShimmerBluetooth.readEXGConfigurations, which issues one GET for CHIP1 then
     * one for CHIP2 (ShimmerBluetooth.java:4014-4018).
     *
     * @throws Error when not connected, or while streaming — the read-back needs
     *   the control plane, which the data plane owns for the duration of a stream.
     */
    readExgConfig(timeoutMs?: number): Promise<{
        exg1: Uint8Array;
        exg2: Uint8Array;
    }>;
    /**
     * {@link readExgConfig} on `link`, the link its operation began on: both
     * banks come from one device.
     */
    private _readExgConfig;
    /**
     * Read one chip's bank. EXG_REGS_RESPONSE is `[0x62][count][reg0..reg9]` — the
     * byte after the opcode is the register COUNT the firmware is returning, which
     * it echoes from the request (`*(resPacket + packet_length++) = exgLength`,
     * `log-and-stream-common/Comms/shimmer_bt_uart.c:2227-2229`). That is the same
     * length-prefixed shape as an InfoMem or daughter-card read, so this reuses
     * {@link _readLengthPrefixedResponse} and inherits its ACK-piggyback handling,
     * notification reassembly, and tolerance of firmware that omits the prefix.
     */
    private _readExgChip;
    /**
     * Write both ExG chips' 10-byte register banks over the radio
     * (SET_EXG_REGS ×2), then read them back and verify.
     *
     * Ports ShimmerBluetooth.writeEXGConfiguration (:4222-4226) — one 14-byte
     * instruction per chip — with the Shimmer3R-specific oversampling-ratio
     * injection into REG1 (see {@link _injectOversamplingRatio}).
     *
     * WRITE-SAFETY DEVIATION FROM JAVA: the Java driver fires SET_EXG_REGS and does
     * not verify, relying on a timeout→disconnect failsafe if the write silently
     * fails (ShimmerBluetooth.java:4212-4216; the register array is cached
     * driver-side on the bare ACK, :2132). The safer flow is ported instead:
     * SET → await ACK → GET read-back → compare, ignoring only the read-only REG8
     * status byte → throw on mismatch. A bad or no-op write therefore surfaces here
     * rather than as a puzzling disconnect later.
     *
     * @throws Error when not connected, while streaming, or on a read-back mismatch.
     * @throws RangeError when either bank is not exactly 10 bytes.
     */
    writeExgConfig(exg1: Uint8Array, exg2: Uint8Array): Promise<void>;
    /**
     * {@link writeExgConfig} on `link`, the link its operation began on. Both
     * banks and the read-back go to one device: chip 2's bank must not go to
     * whatever replaced it, nor the replacement's registers pass the verify.
     */
    private _writeExgConfig;
    /**
     * Shimmer3R-only: overwrite REG1's (bank byte 0) low 3 bits with the ADS1292R
     * oversampling ratio for the current sampling rate. This reproduces exactly
     * what the previous `_writeExgPages` did — `exg[4] = ((exg[4] >> 3) << 3) |
     * ratio`, where byte 4 of the old 14-byte instruction was register byte 0 — and
     * keeps using {@link getOversamplingRatioADS1292R} rather than the codec's
     * `exgRateSettingFromFreq`. The two disagree on purpose: this one uses strict
     * `<` thresholds (calibration.ts:89, the live-BT path) where the docked
     * InfoMem/config-generation path uses `<=` (SensorEXG.setExGRateFromFreq), so
     * they differ at exactly the boundary rates. Classic Shimmer3 does neither —
     * ShimmerBluetooth.writeEXGConfiguration writes reg[0] verbatim (:4224).
     */
    private _injectOversamplingRatio;
    /**
     * Apply an ExG preset live: derive the register banks and the enabled-sensors
     * bitmap from the client's current inquiry state (sampling rate, enabled
     * sensors) via the codec's `applyExgPreset`, write the registers, then update
     * the bitmap.
     *
     * ORDER: ExG registers first, enabled sensors LAST. The desktop write flow
     * marks `writeEnabledSensors(...)` "this should always be the last command"
     * (ShimmerBluetooth.java:2732,2735) and runs `writeEXGConfiguration()` earlier
     * in the same flow (:2670). {@link setSensors} re-inquires, so the streaming
     * schema and `enabledSensors` end up reflecting the new preset.
     *
     * Every step runs on the link the preset began on: a drop part-way fails the
     * call rather than finish the preset on whatever device reconnects.
     *
     * HARDWARE-VERIFY: that binding - here and in {@link setSensors},
     * {@link readExgConfig}, {@link writeExgConfig}, {@link readCalibration}, the
     * chunked InfoMem reads and writes ({@link readInfoMemBytes},
     * {@link writeInfoMemBytes}, {@link readInfoMemConfig},
     * {@link writeInfoMemConfig}) and the calibration dump ({@link readCalibDump},
     * {@link writeCalibDump}) - has only been run against a scripted loopback
     * device that drops and reconnects between steps. No real Shimmer3R link has
     * dropped part-way through one of them.
     */
    applyExgPresetLive(preset: ApplicableExgPreset, resolution: ExgResolution): Promise<void>;
    /**
     * Enable EMG (ADS1292R) in 16-bit mode.
     *
     * Thin wrapper over {@link applyExgPresetLive} so the preset bytes have exactly
     * one source (`EXG_PRESET_ARRAYS` in `../exg/presets.ts`). NOTE that, following
     * the Java driver, the EMG preset powers chip 2 down and so enables the chip-1
     * resolution flag ONLY (SensorEXG.setExgChannelBitsPerMode, :2162-2182); the
     * hardcoded version of this helper enabled both chips' 16-bit flags and
     * streamed two channels of powered-down noise.
     */
    enableEMG16Bit(): Promise<void>;
    /**
     * Enable the ExG test signal in 16-bit mode (useful for verifying ExG hardware).
     * Thin wrapper over {@link applyExgPresetLive} — see {@link enableEMG16Bit}.
     */
    enableEXGTestSignal16Bit(): Promise<void>;
    /**
     * Enable ECG in 16-bit mode on EXG1 & EXG2.
     * Thin wrapper over {@link applyExgPresetLive} — see {@link enableEMG16Bit}.
     */
    enableECG16Bit(): Promise<void>;
    /**
     * Fetch the device's per-sensor kinematic calibration over the radio and
     * upgrade the active streaming calibration to use it (overriding the
     * range-selected defaults). Opt-in and non-fatal: any group that times out or
     * NACKs is skipped and keeps its default.
     *
     * Uses the per-sensor GET calibration commands, each of which answers with
     * `[responseOpcode][21-byte kinematic block]`
     * (ShimmerBluetooth: ACCEL/GYRO/MAG/LSM303DLHC_ACCEL_CALIBRATION_RESPONSE are
     * all 21-byte payloads). Chosen over the 0x9A GET_CALIB_DUMP because the
     * per-sensor commands + 21-byte responses are unambiguous in the Java oracle,
     * whereas the chunked dump read sequence is not verifiable for this transport.
     *
     * Run on a Shimmer3R (LogAndStream v1.01.017, SR48-8-2) over classic SPP,
     * with the link CRC off, one byte and two: all six replies framed, and the
     * lnAccel, gyro, mag and wrAccel blocks were the ones the device sent. Its
     * altAccel and altMag replies were all zeros, which is what the firmware sends
     * when its calibration dump holds no record for that sensor at that range
     * (`ShimCalib_singleSensorRead`, `Calibration/shimmer_calibration.c:288-313`).
     * Those two groups rightly kept their defaults.
     *
     * HARDWARE-VERIFY: two things that run did not cover. No real altAccel or
     * altMag block has been adopted, and BLE has not been run, with or without a
     * link CRC.
     *
     * @returns the set of groups whose calibration was successfully read.
     */
    readCalibration(timeoutMs?: number): Promise<InertialGroup[]>;
    private _readOneCalibration;
    /**
     * Read the device's whole calibration dump (GET_CALIB_DUMP_COMMAND 0x9A →
     * `[0x99][len][offsetLo][offsetHi][data…]`), paged, and return both the raw
     * bytes and the parsed {@link CalibDump}.
     *
     * The dump is the device's own record of every per-sensor calibration it
     * holds — sensor id, range, when it was calibrated, and the 21-byte block
     * itself — which is more than {@link readCalibration} can learn from the
     * per-sensor GET commands: those return a block with no provenance, so a host
     * cannot tell a factory calibration from a default the firmware seeded.
     *
     * The dump's own length is the first thing read: the first two payload bytes
     * at offset 0 are a little-endian u16 and the total size is that value **+ 2**
     * (the length field is not counted in it), so this reads 128 bytes, takes the
     * total from the header, and pages the remainder. A length of 0 or one beyond
     * {@link MAX_CALIB_DUMP_BYTES} is rejected rather than paged after — an
     * unprovisioned or corrupt header would otherwise ask the host to walk 64 kB
     * of nothing.
     *
     * HARDWARE-VERIFY: unexercised against a real Shimmer3R. The chunked read
     * sequence is ported from the Java driver's `readMem(GET_CALIB_DUMP_COMMAND…)`
     * (ShimmerBluetooth.java:4450-4453) and matches the firmware handler, but the
     * round trip is unconfirmed — which is why {@link readCalibration} still
     * prefers the per-sensor commands for streaming calibration.
     */
    readCalibDump(): Promise<{
        bytes: Uint8Array;
        dump: CalibDump;
    }>;
    /**
     * Write a calibration dump (SET_CALIB_DUMP_COMMAND 0x98, args
     * `[len][offsetLo][offsetHi][data…]`), chunked from offset 0, each chunk
     * resolving on its ACK, then — unless `opts.update` is `false` — apply it with
     * {@link updateCalibDump}.
     *
     * Writing must start at offset 0 and run forward: the firmware takes the
     * total length from the header bytes of the FIRST chunk and counts the
     * remainder in ("starting with offset > 2 is not accepted",
     * `Calibration/shimmer_calibration.c:343-346`), so an out-of-order write is
     * silently discarded — and discarded without a NACK, since the handler
     * ignores `ShimCalib_ramWrite`'s failure return. Chunks default to 128 bytes
     * on every transport, as {@link writeInfoMemBytes} does, and 128 is the most
     * `ShimCalib_ramWrite` takes. The dump has no alignment rule of its own; it
     * shares the InfoMem default because the 64-byte BLE size both used came from
     * a Verisense limit ({@link INFOMEM_WRITE_CHUNK_BYTES}).
     *
     * A dump written here is NOT the last word on the device's calibration: the
     * firmware regenerates its dump FROM the configuration bytes whenever InfoMem
     * page D (or, on a Shimmer3R, page C) is written
     * (`Comms/shimmer_bt_uart.c:1345-1360`), so a later
     * {@link writeInfoMemConfig} supersedes it. Write the dump after the
     * configuration, not before.
     *
     * Refuses while streaming; the firmware NACKs a SET while sensing.
     *
     * HARDWARE-VERIFY: unexercised against real hardware.
     */
    writeCalibDump(bytes: Uint8Array, opts?: {
        update?: boolean;
        chunkBytes?: number;
    }): Promise<void>;
    /**
     * One GET_CALIB_DUMP round trip. The reply carries a 3-byte
     * `[len][offsetLo][offsetHi]` header before its payload — the firmware echoes
     * the request back — so the shared length-prefixed reader is told to skip
     * three rather than one.
     */
    private _readCalibDumpChunk;
    /**
     * Turn the Bluetooth link's CRC on or off (SET_CRC_COMMAND 0x8B).
     *
     * With it on, firmware appends 1 or 2 CRC bytes to every message it sends —
     * `calculateCrcAndInsert` over the whole packet including its header, seeded
     * `0xB0CA` with an odd-length zero pad, LSB first
     * (log-and-stream-common `CRC/shimmer_swCrc.c`). The stream parser then
     * verifies each frame and reports the result on
     * {@link ObjectCluster.crcOk}, which is what separates "the link corrupted
     * these bytes" from "the host decoded them wrongly" — indistinguishable
     * otherwise, since a wrong value looks exactly like a wrong parse.
     *
     * **Set it before streaming starts.** The frame grows by the CRC width, so
     * changing it mid-stream moves every frame boundary; this refuses to do that
     * rather than corrupt an in-flight session.
     *
     * Two bytes is the useful setting. One byte still catches gross corruption
     * but lets roughly 1 in 256 bad frames through, and the saving is a single
     * byte per frame.
     *
     * Note this is a property of the link, not of streaming alone: command
     * responses carry the CRC too. Trailing bytes are ignored by the response
     * readers here, which parse by opcode and declared length rather than by
     * total length, so it is safe to leave on — but it is off by default, and
     * the firmware turns it off again on every disconnect
     * (`Comms/shimmer_bt_uart.c:2624`), apart from the exceptions listed under
     * `CRC_MODE.OFF`. A CRC this call turned on is asked for again on each later
     * {@link connect}.
     *
     * It can be turned down or off again on the same link. When the device
     * refuses (a NACK) or does not answer, this throws and the client keeps the
     * width the device last confirmed.
     *
     * **Refused on Shimmer3R firmware older than LogAndStream v1.00.011**
     * ({@link SHIMMER3R_LINK_CRC_MIN_FIRMWARE}), and nothing is sent. Those
     * releases turn the CRC off by themselves whenever streaming or logging
     * stops, so the reply after every stop would be lost; see
     * {@link keepsLinkCrcWhenSensingStops}. To check, turning a CRC on first reads
     * the device and firmware versions (each cached for the link), and it is
     * refused as well when the firmware version cannot be read. Turning the CRC
     * off is never refused and asks nothing first.
     *
     * **Two bytes on Shimmer3R LogAndStream v1.00.024 to v1.00.049 first turn
     * the status push's ACK prefix off** (SET_INSTREAM_RESPONSE_ACK_PREFIX_STATE,
     * 0xA3). Those releases hardfault when an unsolicited status push carries the
     * prefix and a 2-byte CRC together, because the push then overruns its buffer
     * by a byte (DEV-621, fixed in v1.00.050; see
     * {@link twoByteCrcOverrunsStatusPush}). Without the prefix it fits. When the
     * device refuses that or does not answer, the 2-byte CRC is refused and
     * SET_CRC is not sent. A 1-byte CRC never needs it.
     */
    setCrcMode(mode: CrcMode): Promise<void>;
    /**
     * Throw unless this device's firmware keeps a link CRC once it is on, which
     * Shimmer3R firmware before {@link SHIMMER3R_LINK_CRC_MIN_FIRMWARE} does not.
     *
     * Refusing is the only answer that covers every stop. The client could drop
     * its own expectation after {@link stopStreaming}, but the device also stops
     * on its own (the user button and docking end SD logging), and nothing tells
     * the host that the CRC went with it. See {@link keepsLinkCrcWhenSensingStops}
     * for the firmware side.
     *
     * @returns the versions it judged by, for {@link setCrcMode}'s check of the
     *   status push. Both were read from the device; a failed read throws.
     */
    private _assertFirmwareKeepsLinkCrc;
    /**
     * Turn the ACK prefix off on the firmware's unsolicited status pushes
     * (SET_INSTREAM_RESPONSE_ACK_PREFIX_STATE 0xA3, argument 0), which a 2-byte
     * CRC needs on Shimmer3R LogAndStream v1.00.024 to v1.00.049. With the
     * prefix on, the CRC's second byte overruns the push's buffer and the sensor
     * hardfaults (DEV-621; see {@link twoByteCrcOverrunsStatusPush}).
     *
     * Throws when the device refuses or does not answer, and the caller then
     * sends nothing more. The prefix may still be on, and a 2-byte CRC on top of
     * it is the overrun itself.
     *
     * Nothing has to be undone afterwards. The firmware turns the prefix back on
     * in one place, `ShimBt_resetBtResponseVars`, called at startup and on every
     * disconnect (`ShimBt_btCommsProtocolInit` and
     * `ShimBt_handleBtRfCommStateChange`, `Comms/shimmer_bt_uart.c:140,2351` at
     * f39be8c1f). Each call comes straight after the CRC has been set to off
     * (`:108,2349`). So the prefix cannot return while the CRC is on, and the next
     * link's {@link _reestablishCrcMode} sends this again before its SET_CRC, as
     * the protocol document asks of a host that relies on the prefix being off
     * (`SHIMMER3_BT_COMMUNICATION_PROTOCOL.md` §5.4, rule 3). Turning the CRC down
     * or off later leaves the prefix off until the link ends. That is harmless,
     * because this client reads a push with or without it.
     */
    private _turnPushAckPrefixOff;
    /** The CRC width currently in force, as last set by {@link setCrcMode}. */
    get crcMode(): CrcMode;
    /**
     * Inbound packets whose CRC did not check out, **stream frames and control
     * replies alike**.
     *
     * Not only frames: `_handleFramedChunk` discards any un-exempt message whose
     * CRC fails and counts it here, so a corrupt inquiry reply moves this as
     * surely as a corrupt data packet does. That is deliberate — both mean the
     * link is delivering bytes the firmware did not compose, which is the one
     * thing worth knowing — but it does mean the number is not per-plane and
     * cannot be read as a frame loss rate.
     *
     * Zeroed wherever a stream starts ({@link startStreaming}) and wherever a
     * link begins or ends, NOT by {@link setCrcMode}. Turning the CRC off leaves
     * the count standing on purpose: a caller inspecting it afterwards is asking
     * what happened while checking was on, and answering 0 would destroy the only
     * record of it.
     *
     * A zero therefore means "nothing failed", which on a link with no CRC means
     * "nothing was checked" rather than "nothing went wrong". Read it beside
     * {@link crcMode}.
     */
    get crcFailures(): number;
    startStreaming(): Promise<void>;
    private _startStreaming;
    /**
     * Open the stream plane *before* the start command goes out, so that frames
     * arriving before its ACK are accumulated whole.
     *
     * The firmware starts streaming the moment it processes the command, so data
     * can arrive before the ACK's `await` continuation has run. With `_streaming`
     * still false, {@link _handleFramedChunk} routes those notifications through
     * its control branch, which appends one to the stream buffer only when the
     * notification *starts* with a preamble — so the tail of a frame split across
     * two notifications was dropped while its head was kept, leaving a truncated
     * frame at the front of the buffer and every byte after it one frame boundary
     * out.
     *
     * That mattered far more than a few lost bytes: the frame layout is periodic,
     * so a wrong alignment that satisfies the resync check once satisfies it
     * forever (a channel resting at zero puts a `0x00` at a fixed offset in every
     * frame), and the parser stayed locked to it for the whole session, emitting
     * plausible numbers decoded from the wrong bytes.
     *
     * A byte-stream transport never had the problem: its framer stops at the
     * first preamble and hands the whole remainder over, continuity intact.
     */
    private _beginStreamPlane;
    /** Undo {@link _beginStreamPlane} when the start command never took. */
    private _endStreamPlane;
    /**
     * Stop streaming (STOP_STREAMING_COMMAND 0x20), best-effort: the command goes
     * out without waiting for the ACK the firmware sends back, and what arrives
     * after it is parsed as stream data until the link goes quiet
     * ({@link _stopStreamPlane}).
     *
     * Not waiting for the ACK as a command's reply is deliberate. Stream packets
     * keep arriving for hundreds of ms after the stop, and the framed path routes
     * a notification to its ACK branch on the first byte alone — so with an ACK
     * outstanding a residual frame that happened to begin 0xFF would be taken for
     * the ACK and its tail forwarded to the control plane, which is how a stray
     * 0xFE fabricates a NACK and a stray 0x02 frames a bogus inquiry. A
     * notification is not frame-aligned, which is why the stream parser resyncs
     * on a double preamble, so that first byte can be anything. That holds over
     * BLE too: a bench Shimmer3R split 24-byte packets across two notifications
     * and sent the stop's ACK as the last byte of a notification that began
     * part-way through a packet. So the stop drains the tail through the stream
     * parser on every link, as `Shimmer3Client.stopStreaming` does, and the ACK
     * and the status push behind it are taken there.
     *
     * Should the ACK come only after the drain has ended, it is still in flight
     * when the next command goes out, and `_expectingAck` counts rather than
     * queues, so it is spent on that command. {@link withoutLeadingAck} is what
     * keeps that from costing the command its own reply.
     */
    stopStreaming(): Promise<void>;
    /**
     * Write a stop, `op`, and end the stream plane once the stream's tail has
     * been drained ({@link _drainStreamTail}), on every link. That once excluded
     * BLE with no CRC, on the view that a notification there is one whole
     * message. It is not: on a bench Shimmer3R the read sent straight after a
     * stop took the status push that ends a log as its own reply, so it reported
     * the sensor still streaming, and its real reply and the push were both lost.
     *
     * Every other command waits from before the stop is written until the plane
     * has ended ({@link _write}). Held only from after the write, a command sent
     * alongside the stop could go out first and have its reply land among the
     * last packets, where it is lost.
     *
     * `_endStreamPlane`, not the two fields by hand. It also clears
     * `_streamAligned`, and leaving that set is not cosmetic: `_parseBySchema` is
     * gated on `schema`, NOT on `_streaming`, and a chunk starting with
     * DATA_PACKET is still appended to `_rxBuf` while not streaming. So frames
     * already in flight when the stop was sent got parsed with alignment still
     * claimed, skipping acquisition entirely and accepting whatever offset they
     * happened to land on. Not across a link reset, as in startStreaming.
     *
     * @param written told once the write has settled: with its error, if it failed
     */
    private _stopStreamPlane;
    /**
     * Keep parsing what arrives after a stop as stream data until the link has
     * been quiet for {@link STOP_DRAIN_QUIET_MS}, then end the stream plane.
     *
     * Packets go on arriving for a while after the stop, and with them the stop's
     * ACK and the status push the firmware sends when the log closes. Ending the
     * plane at once handed that tail to the control framer, part-way through a
     * packet. Its first byte is any sample byte, and
     * one that reads as a reply opcode with a length field swallows everything
     * behind it: on a bench Shimmer3R the tail began 0xC1, an SD directory
     * listing 2,840 bytes long by its own header, so the push was lost and the
     * next command timed out. The stream parser knows where the packets end, so
     * it takes the tail instead, as the Shimmer3 client's stop already does.
     *
     * Once quiet, the tail is parsed one last time with {@link _streamTailQuiet}
     * set, so a packet or reply that ends the transmission is taken without the
     * next packet behind it. Whatever is left is discarded. Not across a link
     * reset: that has ended the plane already, and the bytes are the next link's.
     */
    private _drainStreamTail;
    /** Start streaming AND SD card logging simultaneously. */
    startStreamingAndLogging(): Promise<void>;
    private _startStreamingAndLogging;
    /**
     * Start SD card logging only (START_LOGGING_COMMAND 0x92), without streaming.
     *
     * Allowed while streaming as well: the firmware then adds a log to the
     * running stream, and its ACK comes between two packets. The log goes on
     * after the link closes, until {@link stopLogging}, the button, the dock or
     * the configured duration ends it.
     *
     * The ACK says the command ran, not that a log started: firmware released so
     * far ACKs a start it cannot carry out (docked, on USB power, no card, an SD
     * file error, logging off in byte 232) and does nothing. Confirm with
     * {@link getStatus} (`sdLogging`) or the next status push. Firmware that
     * NACKs such a start makes this throw instead.
     *
     * @throws LogStartRefusedError when the firmware NACKs the start
     */
    startLogging(): Promise<void>;
    /**
     * Stop SD card logging only (STOP_LOGGING_COMMAND 0x93). A stream that is
     * running goes on; its ACK then comes between two packets. To end both at
     * once use {@link stopStreamingAndLogging}.
     */
    stopLogging(): Promise<void>;
    /**
     * Stop streaming AND SD card logging (STOP_SDBT_COMMAND 0x97), best-effort
     * and without waiting for its ACK, for the reasons {@link stopStreaming}
     * gives.
     */
    stopStreamingAndLogging(): Promise<void>;
    private _interpretInquiryResponseShimmer3R;
    /**
     * Which generation's channel table this client uses to decode a packet.
     *
     * Read from the cached DEVICE_VERSION_RESPONSE when the host has asked for it
     * ({@link readDeviceVersion}); `'shimmer3r'` otherwise, because that is what
     * this client is named for and what its default transport connects to.
     *
     * The default is not always harmless. This client also drives a classic
     * Shimmer3 over an RFCOMM byte stream (the two platforms share this command
     * set), and the two generations disagree about the width of the
     * pressure/temperature channels — a Shimmer3 sends 2 big-endian bytes of
     * temperature where a Shimmer3R sends 3 little-endian ones, and reverses the
     * order of the pair. They disagree about the inquiry reply itself too: its
     * config word is 4 bytes on a Shimmer3 and 7 on a Shimmer3R. Without the
     * version a Shimmer3's reply is read as a Shimmer3R's, so its channel list is
     * wrong, and on a byte stream or under a link CRC it is cut short and the
     * replies after it misframed (DEV-1514). So call `readDeviceVersion()` before
     * `inquiry()` on any link that might be a Shimmer3; `inquiry()` deliberately
     * does not send that
     * command itself, to keep the schema rebuild after `setSensors()` a single
     * round trip. When the generation is assumed *and* the channel list contains a
     * channel that depends on it, the schema says so (`trusted === false`) and a
     * status message names the channels.
     */
    get generation(): ShimmerGeneration;
    /** True when {@link generation} is this SDK's default rather than the device's answer. */
    get generationIsAssumed(): boolean;
    /**
     * A classic Shimmer3's IMU generation, as this client decodes and
     * calibrates it: the `imuGeneration` option when given, else what
     * {@link readSrBoard} read on this link, else null (not read). The rule
     * `Shimmer3Client.imuGeneration` follows.
     *
     * It matters only when {@link generation} is `'shimmer3'`. There it picks
     * the inertial channels' default calibrations, `'shimmer3-new'` for new and
     * `'shimmer3-old'` otherwise, null included, as `Shimmer3Client` and the
     * Java driver do. An old IMU's mag streams big-endian, and the schema
     * decodes it so; null keeps little-endian, as `buildShimmer3Schema` does,
     * so that a skipped board read never flips the byte order of the boards
     * made since. A Shimmer3R has one IMU and ignores this.
     *
     * HARDWARE-VERIFY: exercised against scripted Shimmer3s only (DEV-1515). The
     * rule is `Shimmer3Client`'s, which has run on Shimmer3 hardware, but no
     * Shimmer3 has yet streamed calibrated inertial data through this client,
     * nor has an old-IMU board's big-endian mag.
     */
    get imuGeneration(): Shimmer3ImuGeneration | null;
    /**
     * Whose default inertial calibrations, and whose calibration-dump sensor
     * IDs, apply to this device: the Shimmer3R's, or on a Shimmer3 those of its
     * IMU generation. Until {@link readDeviceVersion} has answered the device is
     * taken for a Shimmer3R, as {@link generation} takes it.
     */
    private get _imuFamily();
    private _buildSchemaFromChannels;
    /**
     * `'Timestamp_Unix'` — Unix milliseconds per sample, when the timeline is
     * anchored.
     *
     * Named for Consensys's own column so a CSV from this SDK and one from the
     * desktop describe the same thing with the same header.
     */
    static readonly UNIX_TIMESTAMP_NAME = "Timestamp_Unix";
    /**
     * Get the stream timeline ready, and anchor it if asked.
     *
     * Called before a stream starts, which is the right moment for two reasons:
     * the counter's unwrap has to begin from this stream's first sample, and a
     * clock reading taken now is as close as a host can get to the data it will
     * time. One round trip, and a failure is not fatal — the timeline falls back
     * to the host's own clock, which is what Consensys uses always.
     */
    private _prepareStreamTimeline;
    /** Where the streamed wall-clock times come from, and how well. */
    get timelineState(): TimelineState;
    /** The calibration state one decoded frame is converted against. */
    private _streamCalibrationState;
    /**
     * Add a calibrated field, with a unit, for every channel in the frame this
     * SDK can convert. See `devices/calibration/streamChannels.ts` for the
     * per-channel table and where each formula comes from.
     */
    private _calibrateData;
    /**
     * Re-pick which stored calibration applies to each inertial group, now.
     *
     * Runs whenever the inputs move: an inquiry (which refreshes every range), a
     * range setter, a dump adoption, or a per-sensor calibration read. The dump
     * wins over the per-sensor commands where both cover a group, which is the
     * calibration source-priority ladder's own ordering
     * (`CALIB_READ_SOURCE`: `RADIO_DUMP` outranks `LEGACY_BT_COMMAND`).
     *
     * A block read by the per-sensor commands is dropped once the range moves
     * away from the one it was read at: those commands answer for the configured
     * range without saying which it was, so after a range change the block
     * describes a scale the sensor is no longer using. Falling back to that
     * range's default is the safer of the two wrong answers, and the only honest
     * one.
     */
    private _reselectDeviceCalibrations;
    /**
     * True when a Shimmer3's low-noise accel is being calibrated against the
     * pre-2025 KXTC9-2050 default record (offset 2253, sensitivity 92), which
     * reads about 17 % high. See `isStaleKxtc9DefaultCalibration`.
     */
    private _lnAccelCalibrationIsStaleDefault;
    /**
     * Say so, once per link, when the calibration now in force is that stale
     * record (DEV-1528). It stays in force: substituting the corrected defaults
     * would change a user's calibrated output partway through their use, so the
     * output is left exactly as it was and the user is told to recalibrate.
     */
    private _warnIfStaleLnAccelCalibration;
    /**
     * Take the calibration a device just handed over as a dump and use it for
     * streaming.
     *
     * `readCalibDump()` returns the bytes and the parsed records but changes no
     * client state, because a dump is also the thing a host edits and writes
     * back — adopting every dump that passed through would mean a host could not
     * inspect one without changing how its data is calibrated. So adoption is
     * this separate step, and a host calls it for a dump that came off the
     * device it is streaming from (not for one loaded from a file, which is a
     * candidate for writing rather than a statement about this sensor).
     *
     * Blocks the dump holds for ranges other than the configured ones are kept,
     * so a later range change re-selects without another read.
     *
     * The dump's blocks are sorted into groups by the sensor IDs of this
     * device's IMU family: the Shimmer3R's, or a Shimmer3's old or new IMU
     * ({@link imuGeneration}). A {@link readDeviceVersion} or
     * {@link readSrBoard} that lands later and changes the family sorts them
     * again.
     *
     * @returns the groups this dump supplied a usable block for, at any range.
     */
    applyCalibDump(dump: CalibDump): InertialGroup[];
    /** Both ExG chips' register banks as last read, or `null`. */
    get exgBanks(): ExgBanks | null;
    /** The fitted pressure part and its trim, or `null` if never read. */
    get pressureCalibration(): PressureCalibration | null;
    /**
     * What every streamed channel is being calibrated against, right now.
     *
     * The point of this is provenance rather than the numbers: a host showing
     * "gyro ±500 dps (radio dump)" against "gyro ±500 dps (default)" is telling
     * a user whether they are looking at this sensor's own calibration or the
     * factory seed for its part, and those differ by percent. Computed on
     * demand — nothing here belongs on a per-frame field, at 1 kHz.
     */
    get calibrationInfo(): StreamCalibrationInfo;
    /**
     * Ticks the device clock should advance between consecutive frames, or 0 when
     * the rate is not known (streaming started without an inquiry), in which case
     * only the rate-free band below applies.
     */
    private _expectedFrameTicks;
    /**
     * Whether a timestamp step could belong to ANY valid configuration.
     *
     * The weak test, and the only one available when no interval is known or the
     * known one has already been contradicted by everything on the wire. It
     * cannot tell 320 ticks from 640, but it does reject the millions-of-ticks
     * steps a wrong byte offset produces, which is what the fallback used to
     * accept without looking.
     */
    private _frameDeltaInPlausibleBand;
    /**
     * Whether a timestamp step is consistent with correct frame alignment: one
     * sampling interval, or a few of them if the link dropped frames.
     *
     * The strong test. Falls back to {@link _frameDeltaInPlausibleBand} when no
     * interval is known, rather than accepting anything.
     */
    private _plausibleFrameDelta;
    /**
     * The length of the bare ACK or NACK at `buf[at]`, a whole reply with nothing
     * in it but the acknowledgement: `1 +` the link CRC. `RESYNC` when `buf[at]`
     * is not one, `NEED_MORE` when the buffer ends before that can be told.
     *
     * With a CRC on, the CRC is what tells. The firmware appends one over the
     * whole reply (`ShimBt_sendRsp`, `Comms/shimmer_bt_uart.c`), so a bare ACK is
     * `FF F4 65` and a bare NACK `FE C5 56`, each without its last byte under a
     * 1-byte CRC. An ACK with a response behind it fails the check, since its CRC
     * covers the response too, and no response can pass it either: no response
     * opcode is 0xF4 in any Shimmer3 or Shimmer3R firmware.
     *
     * With no CRC, a NACK is always bare, because it replaces the whole reply. An
     * ACK is bare when what follows it cannot be a response: the next packet, or
     * another ACK or NACK.
     *
     * HARDWARE-VERIFY: derived from the firmware source (`ShimBt_sendRsp`, and
     * replies sharing the transmit ring with the packets) and run against a
     * scripted device only. No sensor has been streamed against it with a command
     * in flight, in any CRC mode or over any link.
     */
    private _streamReplyLength;
    /**
     * The length of the status push at `buf[at]`, `[ACK][0x8A][0x71][status]` and
     * the link CRC: `RESYNC` when `buf[at]` does not start one, `NEED_MORE` when
     * the buffer ends before that can be told.
     *
     * The firmware sends it whenever docking, logging, streaming, the USB rail or
     * the audio bits change, streaming or not, into the same transmit ring as the
     * packets (`ShimBt_instreamStatusRespSend`, `Comms/shimmer_bt_uart.c`). The
     * ACK is there only while the in-stream ACK prefix is on, which is the
     * default. The CRC, when the link has one, covers every byte from the ACK.
     *
     * With a CRC, the CRC tells, as for a bare ACK. With none, the push says
     * nothing for itself, so it is taken only where the byte after it starts a
     * data packet or another reply, and it never vouches for the packet in front
     * of it: that packet's end is still found by the timestamp test.
     *
     * The width is the status's, 1 or 2 bytes ({@link statusPayloadBytesFor});
     * until the versions are read it is unknown, and nothing is taken.
     *
     * Run live on a Shimmer3R with DEV-99 firmware, over classic Bluetooth and
     * BLE with no CRC, a 1-byte and a 2-byte CRC: in every log, the push that
     * starts audio recording arrived between two packets about a second in, and
     * the one that ends it in the stop's tail.
     */
    private _streamStatusPushLength;
    /** How many bytes of bare replies run from `buf[at]`, each as {@link _streamReplyLength} measures it. */
    private _streamRepliesLength;
    /**
     * Hand a bare ACK or NACK found between stream packets to the command waiting
     * for it, as {@link _handleFramedChunk} does with one that arrives on its own.
     * An ACK that no command is counting on is dropped, such as the one for
     * {@link toggleLed}, which does not wait for it while streaming.
     */
    private _takeStreamReply;
    private _parseBySchema;
    /** Resolve once no stop is ending the stream plane ({@link _stopStreamPlane}). */
    private _afterStopDrain;
    /**
     * @param isStop the stop that holds the other commands back while it ends the
     *   stream plane ({@link _stopStreamPlane}), which must not wait for itself
     */
    private _write;
    /**
     * {@link _write} on the link `link`, failing at once if that link is reset
     * before the write settles. A transport can hold a write as its link goes
     * down, and one that settled only when the old transport let go resumed its
     * caller's cleanup against whatever link had replaced it by then: a held
     * START_STREAMING ended the next link's stream.
     */
    private _writeOnLink;
    /**
     * @param ackTimeoutMs how long to wait for the ACK; on a byte-stream link,
     *   never less than {@link BYTE_STREAM_LINK}.MIN_ACK_WAIT_MS, since the
     *   first command after a quiet spell is answered late there.
     * @param link the link the command belongs to: by default the current one,
     *   or, for one step of a multi-step operation, the link the operation began
     *   on - which fails the step at once if that link has since been reset.
     * @param keepAlive true only for the keep-alive's own command, which must not
     *   wait for itself.
     */
    private _writeExpectingAck;
    /**
     * @param link the link generation the command was written on, from the
     *   caller: read here instead, after an awaited write, it could already be
     *   the next link's.
     */
    private _waitForAck;
    /** @param link as for {@link Shimmer3RClient._waitForAck}: read before the command's write. */
    private _waitForResponse;
    /**
     * Await an instream response — one of the messages the firmware answers
     * behind the shared `[0x8A]` prefix, where the byte after it selects the
     * message rather than the leading opcode.
     *
     * @param subOpcode   The byte after 0x8A (STATUS_RESPONSE, VBATT_RESPONSE …).
     * @param payloadLen  Minimum payload the message must carry to count, so a
     *   truncated one is waited past rather than parsed. A *minimum*, not an
     *   exact length: a Shimmer3 sends one status byte where a Shimmer3R sends
     *   two, and a caller that has not yet asked which it is talking to must not
     *   time out on the shorter answer.
     * @param link as for {@link Shimmer3RClient._waitForAck}: read before the command's write.
     */
    private _waitForInstreamResponse;
    /**
     * What a waiter fails with when its link is reset under it: a command
     * stranded by a drop must not acknowledge, or answer, the next link's
     * commands. See {@link _onLinkTemp}.
     */
    private _linkResetError;
    /**
     * `p`, but failed instead if the link `link` has been reset by the time its
     * result would reach the caller. A waiter settles, and leaves
     * {@link _linkWaiters}, inside the notification that completes it; when the
     * transport then reports the link down in that same turn, before any
     * continuation has run, the reset cannot see it. Its result would then reach
     * its caller after the next link had begun - a coalesced firmware-version
     * reply refilled the version cache that connect() had just cleared.
     */
    private _settledOnLink;
    /**
     * Register `handler` on the temp plane for the link `link`. When that link
     * is reset, {@link _resetLinkProtocolState} removes the handler and calls
     * `fail`, which must clear the waiter's timer and reject it. A waiter whose
     * link has already gone fails at once.
     *
     * @returns the waiter's own unregister, for its other settle paths.
     */
    private _onLinkTemp;
    private _onTemp;
    private _offTemp;
    private _emitTemp;
    private _fwVersionCache;
    private _deviceVersionCache;
    /**
     * Read (and cache) the hardware version via GET_DEVICE_VERSION_COMMAND
     * (0x3F → `[0x25][hw]`). 3 = Shimmer3, 10 = Shimmer3R.
     *
     * Worth asking even though this client is named for the Shimmer3R: the two
     * platforms share this firmware and this command set, so a Shimmer3 reached
     * over Classic Bluetooth answers here too — and answers some commands with
     * fewer bytes than a Shimmer3R does (see {@link getStatus}). Cached, so the
     * gating call sites can ask freely.
     */
    readDeviceVersion(): Promise<Shimmer3DeviceVersion>;
    /**
     * The round trip behind {@link readDeviceVersion}, without its cache check,
     * on `link`. `keepAlive` as for {@link _writeExpectingAck}.
     */
    private _askDeviceVersion;
    /**
     * Set {@link _statusPayloadBytes} from whichever versions have been read, as
     * each read lands. A Shimmer3's hardware version settles it alone. A
     * Shimmer3R's needs the firmware version as well, because LogAndStream sent
     * one status byte there until v1.00.024 ({@link statusPayloadBytesFor}).
     *
     * Getting it wrong in either direction costs more than the status: a framer
     * waiting for a second byte that is never coming swallows the ACK that
     * follows the status instead, and one that expects a single byte leaves the
     * second to be framed as a message of its own.
     */
    private _settleStatusWidth;
    /**
     * Read what the status width still depends on, when it is not known yet: the
     * hardware version, and on a Shimmer3R the firmware version too. Both are
     * cached once read, so this costs a round trip each once per link, and
     * nothing once the width is known.
     *
     * Not while streaming. Both replies would have to get past the stream parser,
     * and a status read there does without the width: over BLE its reply shares
     * a notification with the ACK, and a byte stream hands every byte to the
     * stream parser anyway.
     *
     * A read that fails leaves the width unknown, and its error is returned for
     * {@link getStatus} to decide what that costs. The next status read tries
     * again ({@link _statusWidthReads}): a timeout, or a refusal while a factory
     * test holds the link, remembered for the rest of the link would leave every
     * later status read without the width. Real firmware answers both reads. A
     * link reset is the exception: the read that failed with it was the old
     * link's, so it is thrown, failing the caller too.
     *
     * @returns why the width could not be learnt, or `null` when it is known or
     *   was not asked for.
     */
    private _learnStatusWidth;
    /** The reads behind {@link _learnStatusWidth}. */
    private _readStatusWidth;
    /** Resolves once no keep-alive command is in flight. */
    private _keepAliveIdle;
    private _cancelKeepAliveTimer;
    /**
     * Schedule the keep-alive's next look at the link: for when the link will
     * have been quiet for {@link idleKeepAliveMs}, or after `delayMs`. Nothing
     * is scheduled while the keep-alive is off or no byte-stream link is open,
     * nor while its command is in flight, which schedules the next look itself
     * when it ends.
     */
    private _scheduleKeepAlive;
    private _keepAliveTick;
    /**
     * Whether nothing else holds the link, or is about to take it, and the
     * sensor is not doing anything the keep-alive should stay out of.
     *
     * `_expectingAck` covers a command whose ACK has not landed and `_temps` one
     * still waiting for its reply, or an SD transfer, whose handler stays
     * attached throughout. The rest are the operations that own the link, and
     * an SD log: the sensor's own work, left alone. Staying quiet costs only a
     * late answer to the first command after it, which the byte-stream ACK
     * wait covers.
     */
    private _linkFreeForKeepAlive;
    /**
     * One keep-alive round trip on `link`, with nothing written to
     * {@link onStatus}.
     *
     * GET_STATUS, the read the Java driver's status timer and shimmer-host-core
     * make, once this link knows how long a status reply is. Until then, the
     * version reads that tell it, one per round trip, cached as
     * {@link readDeviceVersion} and {@link readFwVersion} cache them. On
     * firmware without GET_STATUS, the firmware version again: any round trip
     * keeps the link awake.
     *
     * The status read is claimed, as {@link getStatus} claims its own, so its
     * answer is not reported as a push. But a push that lands while it is in
     * flight is taken as its answer, as it would be by {@link getStatus}, and the
     * keep-alive runs every few seconds for as long as the link is idle. So a
     * status that differs from the last one this link reported is passed to
     * {@link onDeviceStatus}: that is news, whichever message carried it. One
     * that does not is not news, and a host that logs every push stays quiet.
     */
    private _keepLinkAwake;
    /**
     * Ask what the sensor is doing: docked, sensing, logging, streaming, SD card
     * present, RTC set (GET_STATUS_COMMAND 0x72 → `[0x8A][0x71][status0]…`).
     *
     * This is the only way to learn several of those. An inquiry reports the
     * *configuration*; only the status bytes say whether a recording is actually
     * running, whether the clock has been set since the sensor last lost power,
     * or whether the firmware failed to open its SD file.
     *
     * How many status bytes come back depends on the device and its firmware:
     * one from a Shimmer3, and from a Shimmer3R before LogAndStream v1.00.024;
     * two from a Shimmer3R from v1.00.024 ({@link statusPayloadBytesFor}). Over a
     * byte stream, or with a link CRC on, the framer has to know which before it
     * can split the reply, and getting it wrong consumes the ACK that follows or
     * leaves a byte behind. So when the width is not known yet, this reads the
     * hardware version first, and on a Shimmer3R the firmware version too. Both
     * are cached per link once read, as {@link readDeviceVersion} and
     * {@link readFwVersion} cache them, so that costs a round trip each once per
     * link.
     *
     * With the width known, an answer shorter than it is a truncated message,
     * and this rejects on timeout rather than returning a status whose
     * `usbPluggedIn` is `null`.
     *
     * When the version reads fail, a link that splits replies by length rejects
     * at once with their error, and sends nothing. That means a byte stream, or a
     * link with a CRC on. There a one-byte reply cannot be told from the first
     * byte of a two-byte one until the byte after it arrives, and nothing would
     * follow a reply this method waits for: it would time out, and its bytes
     * would reach {@link onDeviceStatus} as a push when the next command's
     * reply arrived. Over BLE without a CRC each reply arrives whole, so the
     * status is read anyway, and a one-byte answer is accepted because it may be
     * complete. So it is while streaming, when the versions are not read.
     */
    getStatus(): Promise<Shimmer3DeviceStatus>;
    /**
     * Read the battery ADC and charger state (GET_VBATT_COMMAND 0x95 →
     * `[0x8A][0x94][raw x3]`).
     *
     * The three payload bytes are the firmware's own `BattStatusRaw` union
     * (`Battery/shimmer_battery.h:60-74`): a little-endian 12-bit ADC reading
     * followed by the charger chip's STAT1/STAT2 bits. That is the same record the
     * dock UART carries, so this reuses {@link parseBatteryStatus} rather than
     * adding a second reading of the same bytes — including its voltage curve and
     * the percentage it declines to report when the reading is out of range.
     */
    getBattery(): Promise<WiredBatteryStatus>;
    /** Read (and cache) the firmware version via GET_FW_VERSION_COMMAND. */
    readFwVersion(): Promise<{
        fwId: number;
        major: number;
        minor: number;
        patch: number;
    }>;
    /**
     * The round trip behind {@link readFwVersion}, without its cache check, on
     * `link`. `keepAlive` as for {@link _writeExpectingAck}.
     */
    private _askFwVersion;
    /**
     * True when the connected sensor serves the SD file-transfer commands AND
     * transfers files intact. That takes the generation as well as the version,
     * because the Shimmer3 and the Shimmer3R number their LogAndStream releases
     * separately ({@link SD_TRANSFER_MIN_FIRMWARE} has the reasons):
     *
     * - **Shimmer3R:** LogAndStream_Shimmer3R v1.01.011 or later. v1.01.009 and
     *   v1.01.010 serve the commands but shift every 512-byte block 3 bytes, and
     *   the frame CRC covers the damage, so nothing on the host could detect it.
     * - **Shimmer3:** never. No LogAndStream_Shimmer3 release serves the
     *   commands, and it must not be sent them: its parser skips an unknown
     *   opcode a byte at a time and reads the arguments behind it as commands.
     * - **Hardware this SDK does not recognise:** never.
     *
     * Reads the hardware version ({@link readDeviceVersion}) and, on a
     * Shimmer3R, the firmware version ({@link readFwVersion}); both are cached
     * for the connection, so this costs at most two round trips once. False when
     * either read fails. Firmware without the commands ignores them rather than
     * refusing them, so the versions are the only reliable probe.
     */
    supportsSdTransfer(): Promise<boolean>;
    /**
     * Why {@link supportsSdTransfer} answers false, as a sentence for the error
     * the SD entry points throw; null when it answers true.
     */
    private _sdTransferRefusal;
    /**
     * Measure raw link throughput with the firmware's data-rate test
     * (SET_DATA_RATE_TEST): the device free-runs 5-byte counter packets as
     * fast as the link drains them and we count received bytes for
     * `durationMs`. This measures the pipe itself (BLE connection interval and
     * MTU, or RFCOMM/serial buffering) independent of the SD/file-transfer
     * protocol, so it gives an upper bound for transfer rates on a given
     * host/adapter/OS — and a direct BLE-vs-Classic-Bluetooth comparison.
     * The device must be idle (the firmware NACKs the test while sensing).
     */
    runDataRateTest(durationMs?: number, onProgress?: (bytesSoFar: number, elapsedMs: number) => void): Promise<{
        bytesReceived: number;
        durationMs: number;
        kBps: number;
    }>;
    /**
     * Stop a data-rate test and wait for the stop's ACK, which the normal ACK
     * path often cannot see.
     *
     * Stopping aborts the firmware's transfer in flight, so the stream usually
     * ends part-way through a 5-byte test packet, and the ACK follows straight
     * after. A reframing link then takes the ACK as that packet's next byte -
     * bench, Shimmer3R over classic SPP: the stream ended `a5 26 d4 00 ff`, framed
     * as one test packet - and on BLE it can arrive at the end of a notification
     * rather than the start. Either way the wait timed out, and every classic
     * speed test took 2 s longer than it needed to.
     *
     * The ACK packet is always the last thing on the link, though. So once the
     * link has gone quiet after the stop, and the stream's structure shows its
     * end is the ACK packet rather than test data
     * ({@link _dataRateStopAckEndsStream}), the wait is completed the way the ACK
     * path would have completed it. When the structure cannot tell - or no ACK
     * comes, a module holding it back - the wait still runs to its timeout.
     *
     * Run on a Shimmer3R (module v1.4.16.16) with the link CRC off, one-byte and
     * two-byte: over classic SPP (transparent bridge), and over BLE (ATT MTU 517)
     * through Windows' own Bluetooth stack. There none of 15 stop ACKs started a
     * notification, and each was taken here, 186-273 ms after the test's
     * duration against 2 s without this.
     *
     * HARDWARE-VERIFY: not yet through a browser's Web Bluetooth.
     */
    private _stopDataRateTest;
    /**
     * Whether the data-rate test stream, as received, ends in the stop's ACK
     * packet rather than in test data.
     *
     * The stream's last bytes have to be exactly the ACK packet this link's CRC
     * mode sends: `0xFF`, then its CRC when one is on. Test packets carry no CRC,
     * so with a CRC on the last raw byte is the ACK's CRC, not `0xFF`.
     *
     * That alone is not proof. A cut packet's counter bytes can also be `0xFF`
     * (`a5 ff` is a valid aborted tail), so the candidate `0xFF` has to sit where
     * test data could not have put one. Test packets are `0xA5` followed by a
     * little-endian counter that steps by one per packet. So the last complete
     * packet predicts every byte of the one after it, once the packet alignment
     * is known. Two complete packets in sequence fix it. One does not, since
     * `0xA5` also occurs inside counters, and a packet misread from there can
     * predict a `0xFF` at the candidate. A misaligned pair cannot step by exactly
     * one: the counter's low byte, which changes every packet, lands in a higher
     * byte of the misread value.
     *
     * - **The candidate starts a packet** (the stream ended on a packet boundary).
     *   Only `0xA5` can be data there, so it is the ACK.
     * - **The candidate falls inside a cut packet.** The cut packet's received
     *   bytes must be the predicted counter's, and the candidate is the ACK only
     *   when the predicted byte at its position is not `0xFF`. When it is, data
     *   and ACK look alike, and this returns false: the wait then runs out its
     *   timeout, as it always did.
     *
     * Anything that does not fit this structure - garbage, or too few packets to
     * check against - also returns false.
     */
    private _dataRateStopAckEndsStream;
    /**
     * What the factory-test runner is doing: `idle` when the link is free,
     * `running` while the report is being captured, `draining` while a cancelled
     * or timed-out report is still being swallowed.
     */
    get factoryTestState(): FactoryTestState;
    /**
     * Resolve when the link is free again. Never rejects — a failed run still
     * releases the link, and this is the wait a host needs after cancelling one.
     */
    whenFactoryTestIdle(): Promise<void>;
    /**
     * Run the sensor's built-in factory self-test and return its report.
     *
     * `SET_FACTORY_TEST` (0xA8) with one type byte
     * (`Comms/shimmer_bt_uart.c:1285-1293`) makes the firmware ACK and then print
     * the same report it prints on the production line — as raw ASCII on this very
     * link, with no framing and no CRC (`Test/shimmer_test.c:22-61`). The
     * {@link FactoryTestCapture} owns those bytes for the duration; see its
     * docblock for the phases and the tail handoff.
     *
     * Three things about this command are unlike every other one here:
     * - **It cannot be stopped.** The firmware has no abort; its main loop is
     *   blocked for the whole suite (`shimmer_taskList.c:164`). `opts.signal`
     *   stops this client *listening*, and the link stays busy until the report
     *   ends — {@link whenFactoryTestIdle} is how a host waits that out.
     * - **Nothing else may be written meanwhile.** Every other command rejects
     *   with a {@link FactoryTestError} of reason `busy` until the capture is idle.
     * - **It is refused while sensing.** `ShimBt_isCmdBlockedWhileSensing`
     *   (`Comms/shimmer_bt_uart.c:2985`) NACKs it while streaming or logging, and
     *   also when SD sync is enabled.
     *
     * @param type 0 MAIN, 1 LEDS, 2 ICS, 3 LED_STATES (`Test/shimmer_test.h:21-27`).
     * @param opts see {@link FactoryTestRunOptions}; `timeoutMs` defaults to the
     *   type's own entry in `SHIMMER3_FACTORY_TEST_TYPES`.
     * @returns the report text, CRLF line endings intact.
     * @throws RangeError for a type the firmware would ACK and then print nothing
     *   for; {@link FactoryTestError} with reason `nack` (sensing), `busy`
     *   (another run), `no-response`, `timeout` or `disconnected`; or a
     *   `DOMException` named `AbortError` when `opts.signal` fires.
     *
     * HARDWARE-VERIFY: no real Shimmer3 or Shimmer3R has run this path yet.
     */
    runFactoryTest(type: number, opts?: FactoryTestRunOptions): Promise<string>;
    /**
     * Let go of the link at the end of a run: clear the capture, then drop
     * anything the report left in the accumulators. Called from the capture's own
     * `idle` transition, so it happens before the tail bytes it hands back are
     * routed through the framer.
     */
    private _releaseFactoryTest;
    /**
     * Flip the firmware's red-LED override (`TOGGLE_LED_COMMAND` 0x06,
     * `Comms/shimmer_bt_uart.c:603, :910-914`).
     *
     * The command toggles `shimmerStatus.toggleLedRedCmd`, and while it is set the
     * LED manager holds the LOWER LED solid red (`LEDs/shimmer_leds.c:425-428`) —
     * above the SD-error and battery indications, below a button press. That makes
     * it the "which sensor is this one" aid.
     *
     * Two things to know: the flag is **never cleared by the firmware**, so it
     * survives a disconnect and stays lit until it is toggled again or the sensor
     * loses power; and it is readable back as status bit 7
     * (`ShimBt_assembleStatusBytes`, `:2920-2932`) — {@link Shimmer3DeviceStatus}
     * `redLedOn` — which is what {@link setRedLed} uses to make "on"/"off" mean
     * something.
     *
     * While streaming this writes without waiting for the ACK. That began as a
     * way round the stream parser, which used to drop the ACK as junk, along with
     * the packet in front of it, so the wait timed out on a command the firmware
     * did in fact run. The parser now takes the ACK between the two packets and
     * keeps the packet, so the ACK the firmware sends costs nothing either way.
     *
     * HARDWARE-VERIFY: that the lower LED visibly lights, and that the flag really
     * does survive a disconnect, want confirming on a sensor.
     */
    toggleLed(): Promise<void>;
    /**
     * Drive the red-LED override to a definite state rather than flipping it.
     *
     * The firmware offers only a toggle, so this is a read-modify-verify:
     * {@link getStatus} for the current bit, {@link toggleLed} only if it differs,
     * then a second read to confirm. Calling it twice with the same argument
     * writes nothing the second time.
     *
     * @returns the LED state read back from the sensor.
     * @throws when the sensor is streaming (the status reads are unavailable), or
     *   when the read-back does not match — which means something else moved the
     *   flag between the two reads, and silently reporting success would be worse
     *   than saying so.
     */
    setRedLed(on: boolean): Promise<boolean>;
    private _sdRx;
    private _sdUsers;
    private _sdHandlerAttached;
    private _sdExpect;
    /** Fails the SD read window in flight, if there is one: see _resetLinkProtocolState. */
    private _sdWindowFail;
    private _sdFrameListener;
    private _sdCrcErrorListener;
    private _sdKnownSession;
    private _sdAcquire;
    private _sdRelease;
    private _sdChunkHandler;
    /**
     * Enforce the {@link supportsSdTransfer} gate on every SD entry point, so a
     * caller that skips the advisory check can neither pull silently-corrupted
     * data off a Shimmer3R at v1.01.009/.010 nor send SD commands to a Shimmer3,
     * which would read their arguments as commands of its own. Must complete
     * BEFORE the synchronous single-slot checks (`_sdExpect`,
     * `_sdFrameListener`): those are check-then-set atomically only while no
     * await sits between them. (The first call costs a GET_DEVICE_VERSION and a
     * GET_FW_VERSION round trip; both are cached for the rest of the connection.)
     */
    private _ensureSdTransferSupported;
    /** Send an SD command and await its reassembled one-shot response. */
    private _sdCommand;
    /**
     * List a directory on the SD card, transparently following the firmware's
     * startIdx paging. Path example: `'data'` or
     * `'data/DefaultTrial_123/Shimmer_ABCD-000'`.
     */
    sdListDir(path: string, opts?: {
        maxEntriesPerPage?: number;
    }): Promise<SdDirEntry[]>;
    /** Stat one file or directory on the SD card. */
    sdStatFile(path: string): Promise<SdFileStat>;
    /** Query free/total space on the SD card (in KB). */
    sdGetFreeSpace(): Promise<SdCardSpace>;
    /**
     * Delete one file (or empty directory) on the SD card. The firmware only
     * permits paths strictly under `data/`.
     */
    sdDeletePath(path: string): Promise<void>;
    /** Ask the firmware to abandon the in-flight read window, if any.
     * Deliberately NOT gated on {@link supportsSdTransfer}: it runs in cleanup
     * paths (abort signals, disconnects) where an extra version probe could
     * fail, and old firmware just ignores the unknown opcode. */
    sdAbortTransfer(): Promise<void>;
    /**
     * Read one window of a file. The firmware streams the window as CRC'd
     * blocks; `onBlock` is invoked for each verified block in order. Resolves
     * with the closing status frame. Rejects on stall, CRC failure or sequence
     * gap — the caller re-requests from its last good offset (the firmware is
     * stateless, so a fresh window is always a valid resume).
     */
    sdReadFileWindow(path: string, offset: number, windowLen: number, opts?: {
        blockPayloadLen?: number;
        stallTimeoutMs?: number;
        signal?: AbortSignal;
        onBlock?: (payload: Uint8Array, absOffset: number) => void;
    }): Promise<{
        status: number;
        nextOffset: number;
        bytesReceived: number;
    }>;
}

/**
 * Reading a protocol off an unframed pipe: the sentinels every framer returns,
 * and the drain loop that turns a framer into message boundaries.
 *
 * A **framer** is a pure function `(buf) => number` reporting how many bytes the
 * message at the head of `buf` occupies — the length knowledge the Java driver
 * encodes in its blocking `readBytes(n)` calls, expressed as a function. Each
 * device family owns its own (`shimmer3ControlMessageLength`,
 * `shimmer3rControlMessageLength`, the dock's `wiredPacketLength`), because that
 * part genuinely differs per protocol.
 *
 * The **drain** ({@link drainByteStream}) is the part that does not differ, so it
 * lives here once: accumulate, extract every complete message, resynchronise
 * past what cannot be framed, hand back the tail. `Shimmer3Client` and
 * `Shimmer3RClient` both run on it, differing only in their framer and in two
 * small hooks ({@link DrainOptions.inspect}, {@link DrainOptions.coalesce}).
 *
 * `src/devices/shimmer3/protocol.ts` and `src/devices/dock/protocol.ts` each
 * predate this module and export their own identically-valued sentinel copies;
 * they are public API and are left alone. New framers should import from here.
 */
/** Not enough bytes buffered yet to determine the message length. */
declare const NEED_MORE = -1;
/**
 * The leading byte is not the start of a message we understand — the caller
 * should drop one byte and retry (resynchronise) rather than guess a length.
 */
declare const RESYNC = 0;
/** A framer: total length of the message at the head of `buf`, or a sentinel. */
type MessageLengthFn = (buf: Uint8Array) => number;
/**
 * What {@link drainByteStream} should do with the byte at the head of the
 * buffer, before any framing is attempted.
 *
 * - `frame` — the normal path: consult the framer.
 * - `drop` — consume this one byte and carry on. For an opcode that is only
 *   valid in a context the caller tracks (an INQUIRY_RESPONSE with no inquiry
 *   outstanding is a stray stream byte, and framing it would swallow real
 *   control traffic).
 * - `stop` — end the drain, leaving this byte and everything after it in
 *   {@link DrainResult.rest}. For bytes that belong to another plane entirely,
 *   such as stream data whose length only the schema knows.
 */
type DrainVerdict = 'frame' | 'drop' | 'stop';
/**
 * Why a byte was consumed without becoming a message (for logging).
 *
 * - `resync` — the framer could not size a message here.
 * - `gated` — {@link DrainOptions.inspect} rejected the byte as out of context.
 * - `rejected` — the framer sized a message but {@link DrainOptions.decode}
 *   refused it (a failed CRC, a malformed body).
 */
type DropReason = 'resync' | 'gated' | 'rejected';
interface DrainOptions<T = Uint8Array> {
    /** Framer for the protocol being drained. */
    messageLength: MessageLengthFn;
    /**
     * Turn a framed message into whatever the caller's handlers consume, or return
     * `null` to refuse it. Omit to receive the raw bytes.
     *
     * Refusal deliberately resynchronises by **one byte**, not by the whole span:
     * a packet that framed but failed its CRC is evidence that the framing itself
     * was wrong — the real packet header may be a byte or two further on, and
     * skipping the whole supposed length would step over it. This mirrors the Java
     * driver's `parseSinglePacket` CRC-fail path.
     */
    decode?: (msg: Uint8Array) => T | null;
    /**
     * Per-head-byte gate, evaluated before framing. Defaults to always `frame`.
     * Called with the whole remaining buffer so a gate can look past byte 0.
     */
    inspect?: (buf: Uint8Array) => DrainVerdict;
    /**
     * Chance to merge the message that follows `msg` into it, returning how many
     * extra bytes to consume (0 = leave them for the next iteration). `rest`
     * starts immediately after `msg`.
     *
     * This exists because BLE coalesces an ACK with the response written straight
     * after it into a single notification, and clients built against BLE depend on
     * that. A drain that emitted them separately would deliver the response before
     * the awaiting caller had registered its handler.
     */
    coalesce?: (msg: Uint8Array, rest: Uint8Array) => number;
    /**
     * Dispatch each message the moment it is extracted, before the next head byte
     * is inspected. When omitted, messages are collected into
     * {@link DrainResult.messages} and the caller dispatches them afterwards.
     *
     * **Use this whenever `inspect` or `coalesce` read state that a handler
     * mutates synchronously.** Both Shimmer clients do: delivering a response
     * decrements the gate counters (`_awaitInq`/`_awaitCmd`) or the expected-ACK
     * count inside the handler, not on a later microtask. Collecting first would
     * evaluate every hook against the state as it was before *any* message was
     * delivered — so a stray 0x02 following a genuine INQUIRY_RESPONSE in the same
     * read would still look "awaited" and get framed, swallowing the bytes behind
     * it instead of being dropped.
     *
     * **Must not throw.** An exception here escapes `drainByteStream`, so the
     * caller never receives {@link DrainResult.rest} and never advances its
     * accumulator — every message in that read would be delivered again on the
     * next one. All three in-tree callers dispatch through an emit helper that
     * swallows handler exceptions, which is what makes this safe today.
     */
    onMessage?: (msg: T) => void;
    /** Notified for every byte dropped, so callers can log without duplicating the loop. */
    onDrop?: (byte: number, reason: DropReason) => void;
}
interface DrainResult<T = Uint8Array> {
    /** Complete messages, in wire order — decoded when a `decode` was supplied. */
    messages: T[];
    /** Bytes not consumed — the caller stores this back as its accumulator. */
    rest: Uint8Array;
    /** True when {@link DrainOptions.inspect} returned `stop`. */
    stopped: boolean;
}
/**
 * Rebuild message boundaries from an unframed byte stream.
 *
 * The shared half of what a client reading from Web Serial, RFCOMM/SPP or a dock
 * UART has to do: accumulate, extract every complete message the framer can
 * size, drop what cannot be framed one byte at a time (never guessing a length),
 * and hand back the incomplete tail. Pure — no client state is touched — so the
 * awkward cases are unit-testable without a transport.
 *
 * Byte-at-a-time resynchronisation is the deliberate choice over flushing the
 * buffer on garbage: a corrupt byte then costs one byte, not every valid message
 * queued behind it.
 *
 * Pass {@link DrainOptions.onMessage} to have each message dispatched as it is
 * extracted. That ordering matters whenever `inspect` or `coalesce` consult state
 * a handler mutates synchronously — see that option's note.
 */
declare function drainByteStream(buf: Uint8Array, opts: DrainOptions<Uint8Array> & {
    decode?: undefined;
}): DrainResult<Uint8Array>;
/**
 * Drain into decoded values of type `T`.
 *
 * `decode` is REQUIRED in this form, and that is the whole point of splitting
 * the signature: `T` is only ever inhabited by what `decode` returns, so
 * `drainByteStream<MyPacket>(buf, { messageLength, onMessage })` — no `decode` —
 * must not compile. It used to, and the implementation's cast then handed
 * `onMessage` a raw `Uint8Array` that the compiler believed was a `MyPacket`.
 */
declare function drainByteStream<T>(buf: Uint8Array, opts: DrainOptions<T> & {
    decode: (msg: Uint8Array) => T | null;
}): DrainResult<T>;

/**
 * Message framing for a Shimmer3R reached over an **unframed** byte stream.
 *
 * Over BLE the module hands the client one notification per firmware message,
 * so {@link Shimmer3RClient} can assume `chunk[0]` is an opcode and the rest of
 * the chunk is that message. A byte stream — Web Serial over USB, or over the
 * virtual COM port Windows/macOS create for a Shimmer paired via classic
 * Bluetooth (RFCOMM/SPP) — offers no such guarantee: messages arrive split
 * across reads and coalesced with their neighbours.
 *
 * {@link shimmer3rControlMessageLength} restores those boundaries the way
 * `shimmer3ControlMessageLength` does for the classic Shimmer3: as a pure
 * length function the client's drain loop can consult, expressing the same
 * length knowledge the Java driver encodes in its blocking `readBytes(n)`
 * calls.
 *
 * SD-transfer traffic is delegated to {@link sdMessageSpan} so the frame layout
 * has exactly one definition.
 */

/**
 * Offset of the `numChannels` byte within an opcode-prefixed
 * INQUIRY_RESPONSE. Shimmer3R's config word is 7 bytes at [3..9] (Shimmer3's is
 * 4 at [3..6]) which pushes numChannels to [10] and bufferSize to [11].
 */
declare const SHIMMER3R_INQ_NUM_CHANNELS_OFFSET = 10;
/** Offset of the first channel-ID byte within an INQUIRY_RESPONSE. */
declare const SHIMMER3R_INQ_CHANNELS_OFFSET: number;
/**
 * Offset of the `numChannels` byte within an opcode-prefixed INQUIRY_RESPONSE
 * from the given generation: 7 on a Shimmer3, whose config word is 4 bytes, and
 * 10 on a Shimmer3R, whose config word is 7. bufferSize follows it, and the
 * channel IDs start two bytes after it.
 */
declare function inquiryNumChannelsOffset(generation: ShimmerGeneration): number;
/**
 * Fixed payload lengths (bytes AFTER the opcode) for the fixed-width control
 * responses. Variable-length responses (INQUIRY_RESPONSE, DAUGHTER_CARD_MEM_
 * RESPONSE, everything SD) are handled explicitly in
 * {@link shimmer3rControlMessageLength}.
 *
 * **Extension point.** An opcode absent from here — and from the special cases
 * below — cannot be framed, so the drain loop resynchronises past it one byte at
 * a time and whatever command was awaiting it times out. Add an entry when
 * teaching the client a new GET over an unframed transport; the value is the
 * response's `response_size` in the LiteProtocol instruction set, minus the
 * opcode byte.
 */
declare const SHIMMER3R_RESPONSE_PAYLOAD_LENGTHS: Readonly<Record<number, number>>;
/**
 * The two lengths in this protocol that depend on which device answered, rather
 * than on the bytes themselves: how many status bytes a STATUS_RESPONSE
 * carries, which also depends on the firmware, and how long an
 * INQUIRY_RESPONSE's config word is.
 */
interface Shimmer3RFramingOptions {
    /**
     * Which generation's INQUIRY_RESPONSE layout to size: `'shimmer3'` reads the
     * channel count at offset 7, after a 4-byte config word, and `'shimmer3r'`
     * at offset 10, after a 7-byte one ({@link inquiryNumChannelsOffset}).
     * Defaults to `'shimmer3r'`.
     *
     * `Shimmer3RClient` also drives a classic Shimmer3 over Classic Bluetooth,
     * and this framer used to size every inquiry as a Shimmer3R's. On a Shimmer3
     * offset 10 is a channel ID, so a 21-channel inquiry was cut at 13 bytes of
     * its 30. Under a link CRC the CRC was then checked in the wrong place and the
     * reply dropped. The 17 bytes left over put the next few replies out of line,
     * so the battery, status and clock reads that followed failed too (DEV-1514,
     * seen with a Shimmer3 in Shimmer Capture Web).
     */
    generation?: ShimmerGeneration;
    /**
     * 2 on a Shimmer3R running LogAndStream v1.00.024 or later, 1 on anything
     * else (`STATUS_BYTE_COUNT`, log-and-stream-common
     * `Comms/shimmer_bt_uart.h:259-263`, and `statusPayloadBytesFor`, which
     * decides it from the hardware and firmware versions). Get it wrong and the
     * framer either eats the byte after a one-byte status, an ACK usually, or
     * leaves a two-byte status's second byte to be framed as a message of its own.
     *
     * `'unknown'` is for a caller that has not read both versions yet: the byte
     * after the first status byte decides, as described at the status branch of
     * {@link shimmer3rControlMessageLength}. Defaults to 2, the width every
     * Shimmer3R release from v1.00.024 sends.
     */
    statusPayloadBytes?: 1 | 2 | 'unknown';
}
/**
 * Total length (INCLUDING the leading opcode) of the control message at the
 * head of `buf`, or {@link NEED_MORE} when more bytes are required to tell, or
 * {@link RESYNC} when the leading byte starts nothing we recognise.
 *
 * Deliberately does NOT frame DATA_PACKET (0x00): stream data is length-defined
 * by the negotiated schema rather than by the protocol, so the client routes it
 * to its schema parser instead of through this function.
 */
declare function shimmer3rControlMessageLength(buf: Uint8Array, opts?: Shimmer3RFramingOptions): number;

/**
 * Convert a Shimmer3R 12-bit ADC value to millivolts.
 *
 * @param unCalData  Raw 12-bit ADC sample.
 * @param offset     ADC offset (typically 0).
 * @param vRefP      Reference voltage in volts (typically 3 V for Shimmer3R).
 * @param gain       Amplifier gain (typically 1).
 * @returns Calibrated voltage in millivolts.
 */
declare function calibrateU12AdcValue(unCalData: number, offset: number, vRefP: number, gain: number): number;
/**
 * Convert a Shimmer3R ADC channel value to millivolts using the
 * default Shimmer3R ADC parameters (Vref = 3 V, gain = 1, offset = 0).
 *
 * @param unCalData Raw 12-bit ADC sample.
 * @returns Voltage in millivolts.
 */
declare function calibrateShimmer3RAdcChannel(unCalData: number): number;
/**
 * Convert a raw GSR ADC sample to skin resistance (kΩ) using the
 * Shimmer3R amplifier equation.
 *
 * Reference resistors per range (kΩ): [40.2, 287.0, 1000.0, 3300.0].
 *
 * @param gsrUncalibratedData Raw 12-bit GSR ADC value.
 * @param range               Hardware range index 0–3.
 * @returns Resistance in kΩ.
 */
declare function calibrateGsrDataToResistanceFromAmplifierEq(gsrUncalibratedData: number, range: number): number;
/**
 * Clamp a GSR resistance value to the physical limits of the range in use.
 *
 * On a **fixed** range both ends are clamped, to that range's window. On
 * **auto-range** (setting 4) only the lower end is, to the smallest resistance
 * any range can measure — the circuit cannot report below it whatever range it
 * switched to, but the upper end depends on which range that was, and the
 * per-sample range bits have already been used to pick the resistor. This
 * matches `SensorGSR.nudgeGsrResistance` (:415-421).
 *
 * The auto-range floor never changes a real reading: range 0 at full scale
 * already decodes to 8.04 kΩ. The only values under 8 kΩ are the negative ones
 * that a code below the amplifier's reference produces, which is an open
 * circuit, and the floor used to report those as 125 µS. `calibrateGsrSample`
 * now decodes such a code as open before it gets here (DEV-1070), so the floor
 * is only a backstop.
 *
 * @param gsrResistanceKOhms Calibrated resistance in kΩ.
 * @param gsrRangeSetting    Range 0–3 (fixed) or 4 (auto).
 * @returns Clamped resistance in kΩ.
 */
declare function nudgeGsrResistance(gsrResistanceKOhms: number, gsrRangeSetting: number): number;
/**
 * Determine the ADS1292R oversampling ratio config byte for a given
 * Shimmer3R sampling rate.
 *
 * This value is ORed into the lower 3 bits of ExG config byte index 4.
 *
 * @param samplingRate Shimmer3R sampling rate in Hz (must be ≥ 0).
 * @returns Oversampling ratio index 0–6.
 */
declare function getOversamplingRatioADS1292R(samplingRate: number): number;

/**
 * The Shimmer3/Shimmer3R factory self-test: the type table and the two
 * LiteProtocol helpers a Bluetooth client needs to drive it.
 *
 * `SET_FACTORY_TEST` (0xA8, `Comms/shimmer_bt_uart.h:210`, one argument byte per
 * the command's entry in the argument table at `:695`, handler at
 * `Comms/shimmer_bt_uart.c:1285-1293`) selects one of the four suites the
 * firmware runs at the factory. Everything in this module is pure — the runner
 * itself lives in `../factoryTest/capture.ts` and the clients.
 *
 * The suites are shared between the two families: `log-and-stream-common` is
 * built into both the Shimmer3 (MSP430) and Shimmer3R (STM32) firmware, so the
 * type numbering, the ACK-then-report sequence and the report envelope are the
 * same on either. The bodies differ — only the Shimmer3R prints test IDs.
 */

/**
 * The factory-test types, exactly as the firmware enumerates them
 * (`Test/shimmer_test.h:21-27`). A type of 4 or more is silently ACKed and
 * produces NO report, which is why {@link requireShimmer3FactoryTestType}
 * refuses it rather than letting a caller wait out a timeout for a report the
 * firmware was never going to print.
 */
declare const SHIMMER3_FACTORY_TEST_TYPE: Readonly<{
    /** Everything: the IC suite, the LED walk-through and an overall verdict. */
    readonly MAIN: 0;
    /** The LEDs only — nothing to pass or fail, so no overall verdict. */
    readonly LEDS: 1;
    /** The ICs only, with an overall verdict. */
    readonly ICS: 2;
    /** The operational LED-state walk-through — again no overall verdict. */
    readonly LED_STATES: 3;
}>;
/** A factory-test type value (0–3). */
type Shimmer3FactoryTestType = (typeof SHIMMER3_FACTORY_TEST_TYPE)[keyof typeof SHIMMER3_FACTORY_TEST_TYPE];
/** Everything a host needs to offer one factory-test type in a UI. */
interface Shimmer3FactoryTestTypeInfo {
    /** The argument byte for `SET_FACTORY_TEST`. */
    readonly value: number;
    /** The firmware's own enumerator name. */
    readonly name: 'MAIN' | 'LEDS' | 'ICS' | 'LED_STATES';
    /** Short human label for a picker. */
    readonly label: string;
    /** One sentence explaining what the sensor will do. */
    readonly description: string;
    /**
     * Roughly how long the suite takes. The firmware's main loop is blocked for
     * the whole of it, so this is also how long the link is unusable.
     */
    readonly expectedDurationMs: number;
    /** Default overall budget for a run of this type — comfortably past the expected duration. */
    readonly defaultTimeoutMs: number;
    /** Whether the report ends with an `Overall Result =` line. */
    readonly hasOverall: boolean;
}
/**
 * The four types in firmware order.
 *
 * The durations are the firmware's own step counts, not measurements: the LED
 * suite is 9 steps of 2 s, and the operational-state walk-through holds 15
 * states for 5 s each — 2 with Bluetooth disabled, 6 with it enabled, 5 under
 * SD sync and 2 others, one `platform_delayMs` apiece
 * (`Test/shimmer_test_leds_states.c`). The IC suite's chip probes dominate
 * MAIN. HARDWARE-VERIFY: they have not been timed on a real Shimmer3 or
 * Shimmer3R, so the default timeouts carry generous headroom over them.
 */
declare const SHIMMER3_FACTORY_TEST_TYPES: readonly Shimmer3FactoryTestTypeInfo[];
/** Look up a type's table entry, or `null` when the value is not one of the four. */
declare function shimmer3FactoryTestTypeInfo(value: number): Shimmer3FactoryTestTypeInfo | null;
/**
 * Look up a type's table entry, or throw.
 *
 * @throws RangeError when `value` is not 0–3. The firmware ACKs a larger type
 *   and then prints nothing at all (`Test/shimmer_test.h:21-27`), so a run with
 *   one would hang until its timeout with no way to tell it from a dead link.
 */
declare function requireShimmer3FactoryTestType(value: number): Shimmer3FactoryTestTypeInfo;
/** Build the two-byte `SET_FACTORY_TEST` command for a type. */
declare function buildSetFactoryTestCommand(type: number): Uint8Array;
/**
 * Classify the head of a LiteProtocol chunk during a factory-test run.
 *
 * The firmware answers the command with the generic one-byte ACK (0xFF) or NACK
 * (0xFE) and then prints the report as bare ASCII on the same link, so anything
 * that is not one of those two bytes is already report text.
 *
 * **The link CRC counts, and this is the one place in the report path that has
 * to know about it.** A capture is fed the RAW notification, before the
 * client's CRC verification — it has to be, because report bytes are unframed
 * ASCII and must not reach the framer — so with a CRC on, the ACK arrives as
 * `[0xFF][crc…]` and `consumed: 1` leaves the trailer to be transcribed as the
 * first bytes of the report. The visible symptom was a report beginning
 * `e//**** TEST START`: of the two-byte trailer `F4 65`, `0xF4` fails
 * `isReportByte` and is counted as noise while `0x65` is printable ASCII and
 * became text. Anything comparing the report byte-for-byte against what the
 * sensor printed then failed, and only with the CRC on.
 *
 * @param crcBytes width of the link CRC in force, 0 when it is off
 */
declare function classifyLiteProtocolAck(buf: Uint8Array, crcBytes?: number): AckVerdict;

/**
 * Why the MAX86xxx PPG LED test did not run.
 *
 * The distinction that matters on a factory line is `ppg-comms` versus
 * everything else: the LED test is judged by an operator looking at the board,
 * so a unit whose PPG bus is wedged lights no LEDs and reads as "PPG LEDs
 * dead". That misdiagnosis scraps a good board, which is what DEV-973 changed
 * the firmware to prevent and what this classification surfaces to the host.
 */
type VerisensePpgLedTestFailureReason = 
/**
 * The device refused the command and the connected hardware is known to
 * carry a MAX86xxx, so the firmware reached the LED test and it failed —
 * a PPG comms failure (wedged or unreachable PPG I2C bus).
 *
 * Also used when the hardware revision is unknown: failing loud is the safe
 * direction here, because reporting "unsupported" on a real comms fault is
 * what leads to a good board being scrapped.
 */
'ppg-comms'
/**
 * The device refused the command and the connected hardware carries no PPG
 * front end, so the firmware never reached the LED test. Not a unit fault.
 */
 | 'not-supported'
/** No reply within the command timeout — link problem, not a PPG verdict. */
 | 'no-response'
/** Anything else the transport raised. */
 | 'unknown';
/**
 * A MAX86xxx PPG LED-test failure, tagged with a machine-readable reason.
 *
 * Mirrors the {@link FactoryTestError} pattern: callers switch on `reason`
 * rather than pattern-matching a message string.
 */
declare class VerisensePpgLedTestError extends Error {
    readonly reason: VerisensePpgLedTestFailureReason;
    /**
     * Whether the connected hardware is known to carry a PPG front end:
     * `true`/`false` when the production config was readable, `null` when the
     * hardware revision could not be established.
     */
    readonly hardwarePpgSupport: boolean | null;
    /** Operator-facing wording, safe to put straight into a toast or a log. */
    readonly operatorMessage: string;
    /** The underlying transport error, when there was one. */
    readonly cause?: unknown;
    constructor(reason: VerisensePpgLedTestFailureReason, operatorMessage: string, hardwarePpgSupport: boolean | null, cause?: unknown);
}
/** Type guard for {@link VerisensePpgLedTestError}. */
declare function isVerisensePpgLedTestError(e: unknown): e is VerisensePpgLedTestError;
/**
 * Classify a failure of the MAX86xxx LED-test debug command (0x0E).
 *
 * **The NACK is ambiguous on the wire.** In the firmware's debug dispatch
 * (`asm_payload_parse.c`) the MAX86xxx branch is guarded by
 * `doesHwSupportPpg()`, and the `else` that catches unrecognised debug
 * commands calls the same `sendNackGeneric()`. So after DEV-973 (commit
 * `b98c113c3`) three different causes produce a byte-identical
 * `NACK_GENERIC` on property `0x09`:
 *
 * 1. firmware too old to know debug command `0x0E`;
 * 2. hardware with no PPG front end (`doesHwSupportPpg()` false);
 * 3. the new one — `max86xxx_ledTest()` returned non-success, i.e. the PPG
 *    bus is wedged or unreachable.
 *
 * Nothing in the reply separates them, so the only usable discriminator is
 * the hardware revision the host already holds from the production config.
 * Known-PPG hardware reaching a NACK means the firmware got as far as the
 * LED test and it failed; known-no-PPG hardware means it never did.
 *
 * @param err     the error the command path raised
 * @param opts.hardwarePpgSupport
 *        `true`/`false` from {@link getVerisenseHardwareSensorSupport}, or
 *        `null` when the hardware revision is unknown
 */
declare function classifyPpgLedTestFailure(err: unknown, opts: {
    hardwarePpgSupport: boolean | null;
}): VerisensePpgLedTestError;
/**
 * Resolve whether a parsed production config describes hardware with a PPG
 * front end. Returns `null` when the revision cannot be established (config
 * erased, unreadable, or non-numeric fields), which
 * {@link classifyPpgLedTestFailure} treats as "assume a comms fault".
 */
declare function resolveHardwarePpgSupport(parsed: {
    revHwMajor?: number | null;
    revHwMinor?: number | null;
} | null | undefined): boolean | null;

/**
 * EEPROM brand (advertising name) record.
 *
 * Shimmer3/Shimmer3R firmware stores the effective BT/BLE/USB name prefixes in
 * a 64-byte record in the daughter-card EEPROM (log-and-stream-common
 * `EEPROM/shimmer_eeprom.h`, `gEepromBrandDetails`). On boot, firmware seeds
 * the record with its compile-time defaults when it is blank or invalid and
 * treats it as the single source of truth from then on — so hosts can always
 * read the current effective names back, and can rebrand a unit by writing a
 * new record (the new names apply at the next Bluetooth init / reboot).
 *
 * The record lives at HOST daughter-card-memory offset 1952 (absolute EEPROM
 * bytes 1968–2031 — host offsets skip the first, HW-details, EEPROM page).
 * Reachable over BLE/BT via GET/SET_DAUGHTER_CARD_MEM and over the dock UART /
 * USB-C via `UART_PROP.DAUGHTER_CARD.CARD_MEM` — both take host offsets.
 *
 * Layout v2 (all multi-byte fields little-endian, names NOT NUL-terminated):
 * ```
 * offset  size  field
 *      0     2  magic 0x5342 ("SB": bytes 0x42,0x53 on the wire)
 *      2     1  layoutVer (2)
 *      3     1  flags: bit0 reserved, bits1-2 seededPlatform
 *      4     1  btClassicLen        5     1  bleLen
 *      6     1  usbProductLen       7     1  usbManufacturerLen
 *      8    16  btClassic       (Classic BT name prefix)
 *     24    10  ble             (BLE name prefix)
 *     34    16  usbProduct      (USB product prefix)
 *     50    24  usbManufacturer (USB iManufacturer string)
 *     74     4  padding (zero)
 *     78     2  CRC over bytes 0..77 — Shimmer UART CRC, LSB first
 * ```
 *
 * The stock record carries the factory USB manufacturer string
 * ("Shimmer Research Ltd."), so firmware applies the record unconditionally
 * and an unbranded unit reports exactly what it always did. There is no
 * "customer branded" flag: bit 0 of `flags` is reserved.
 */
/** Host expansion-board-memory offset of the record (absolute EEPROM 1952). */
declare const BRAND_RECORD_HOST_OFFSET = 1936;
declare const BRAND_RECORD_SIZE = 80;
declare const BRAND_RECORD_MAGIC = 21314;
declare const BRAND_RECORD_LAYOUT_VER = 2;
declare const BRAND_BT_CLASSIC_MAX_CHARS = 16;
declare const BRAND_BLE_MAX_CHARS = 10;
declare const BRAND_USB_PRODUCT_MAX_CHARS = 16;
/** Long enough for the stock "Shimmer Research Ltd." (21 chars). */
declare const BRAND_USB_MANUFACTURER_MAX_CHARS = 24;
/**
 * Shimmer3 firmware truncates the BLE prefix to 8 chars so "<prefix>-XXXX"
 * fits the RN4678's 31-byte advertisement payload. Shimmer3R allows the full
 * field width.
 */
declare const BRAND_BLE_MAX_CHARS_SHIMMER3 = 8;
/** `flags` bits 1-2: which platform seeded a stock (non-customer) record. */
declare const BRAND_PLATFORM: Readonly<{
    readonly UNKNOWN: 0;
    readonly SHIMMER3: 1;
    readonly SHIMMER3R: 2;
    readonly SHIMMER4_SDK: 3;
}>;
interface BrandRecord {
    /** True when magic, layout version, lengths, charset and CRC all check out. */
    valid: boolean;
    /** Populated when `valid` is false — first failed check, for display. */
    invalidReason?: string;
    /** Classic BT name prefix (firmware appends the MAC suffix). */
    btClassic: string;
    /** BLE name prefix. */
    ble: string;
    /** USB product-name prefix (firmware appends the MAC suffix). */
    usbProduct: string;
    /** USB iManufacturer string, verbatim. */
    usbManufacturer: string;
    /** BRAND_PLATFORM value stamped by the seeding firmware. */
    seededPlatform: number;
}
interface BrandRecordFields {
    btClassic: string;
    ble: string;
    usbProduct: string;
    usbManufacturer: string;
    /** Defaults to BRAND_PLATFORM.UNKNOWN — informational only. */
    seededPlatform?: number;
}
/**
 * Firmware-mirrored character rule: 1..max printable ASCII (0x20–0x7E),
 * comma excluded (it would corrupt the RN4X `S-,<name>` command).
 * Returns null when OK, else a human-readable reason.
 */
declare function brandNameProblem(name: string, maxChars: number): string | null;
/** Decode and validate a brand record read from the device. */
declare function parseBrandRecord(bytes: Uint8Array): BrandRecord;
/**
 * Serialise a brand record ready to write to the device. Throws on names that
 * the firmware would reject (so callers surface errors before writing).
 */
declare function buildBrandRecord(fields: BrandRecordFields): Uint8Array;
/**
 * An all-0xFF (erased) record. Writing this restores the platform defaults:
 * firmware re-seeds them at the next boot.
 */
declare function buildBlankBrandRecord(): Uint8Array;

/**
 * High-level SD-card download orchestration for the Shimmer3R.
 *
 * Walks the on-card tree with the client's SD commands, mirrors the directory
 * structure on the host via the File System Access API, and pulls each file
 * down in windows with resume-from-on-disk-size semantics — the same shape as
 * the field-proven Verisense `transferLoggedData` flow.
 */

/**
 * Where the downloaded files are placed under the destination folder.
 *
 * - `card` mirrors the on-card tree as-is:
 *   `data/<TrialName>_<ConfigTime>/<ShimmerName>-<NNN>/<file>`
 * - `consensysBackup` nests that same tree under the two levels Consensys
 *   expects inside its workspace `Backup` folder:
 *   `<import-stamp>/<mac-id>/data/<TrialName>_<ConfigTime>/<ShimmerName>-<NNN>/<file>`
 *   so the download can be imported via
 *   *Application Settings -> Manage Data -> Import Data From Backup Directory*.
 */
type SdDestinationLayout = 'card' | 'consensysBackup';
/**
 * Device folder used when no MAC id is available and the session folder is not
 * `<Name>-<NNN>` either.
 */
declare const CONSENSYS_UNKNOWN_DEVICE = "Unknown_Shimmer";
/**
 * Normalise a MAC id to the form Consensys names its device folders with:
 * twelve LOWERCASE hex digits, no separators (`e8eb1b9767a0`).
 *
 * Lowercase because that is what Consensys writes, and what
 * {@link import('../../sdlog/header.js').parseSdLogHeader} reports for the same
 * six bytes inside the file - the two have to agree for an import to match a
 * folder to the sessions in it. Windows is case-insensitive about paths, so
 * this is cosmetic there and load-bearing on macOS and Linux.
 *
 * Returns null for anything that is not six bytes of hex, so a caller can tell
 * "no MAC" from "a MAC I could not use" and fall back deliberately rather than
 * creating a folder named after a truncated or unprovisioned address.
 */
declare function consensysMacFolderName(macId: string | null | undefined): string | null;
/**
 * Format an import-time folder name as Consensys does: `yyyy-MM-dd_HH.mm.ss`
 * in local time (e.g. `2025-06-25_15.30.36`).
 */
declare function formatSdImportStamp(date?: Date): string;
/**
 * Map a card directory chain to its Consensys Backup destination.
 *
 * The level between the import stamp and the card tree is the device's **MAC
 * id**, twelve lowercase hex digits:
 *
 *     <import-stamp>/e8eb1b9767a0/data/<TrialName>_<ConfigTime>/<ShimmerName>-<NNN>
 *
 * It is the MAC and not the Shimmer name because that is what Consensys itself
 * writes and what its importer looks for - a name folder produces a tree the
 * import walks straight past. The MAC is also the identifier that cannot drift:
 * a device renamed between two trials keeps one folder, where the name would
 * have split its sessions in two.
 *
 * `macId` is the CONNECTED device's MAC, so it is right whenever the card is
 * being read out of the device that wrote it - which is the only way this
 * transfer path can be reached at all. A card physically moved from another
 * device would be filed under the reading device's MAC; the alternative,
 * reading each session's first file header for the MAC stored in it, costs a
 * round trip per session to cover a case Bluetooth download cannot produce.
 *
 * With no usable MAC (`null`, or anything that is not six bytes of hex) it
 * falls back to the Shimmer name taken from the session folder, and then to
 * {@link CONSENSYS_UNKNOWN_DEVICE}. That tree is NOT importable by Consensys -
 * the fallback exists so a download still lands somewhere sensible and
 * separates two devices' sessions, not because it is equivalent.
 */
declare function consensysBackupSegments(cardDirSegments: string[], importStamp: string, macId?: string | null): string[];
interface SdRemoteFile {
    /** Full on-card path, e.g. `data/DefaultTrial_123/Shimmer_ABCD-000/000`. */
    path: string;
    size: number;
    mtime: Date | null;
}
interface SdRemoteTree {
    /** Directories in discovery order (parents before children), full paths. */
    dirs: string[];
    files: SdRemoteFile[];
    totalBytes: number;
}
interface SdTransferProgress {
    phase: 'enumerate' | 'download' | 'delete';
    /** On-card path of the file currently transferring (download phase). */
    currentFile?: string;
    fileBytesDone?: number;
    fileBytesTotal?: number;
    bytesDone: number;
    bytesTotal: number;
    filesDone: number;
    filesTotal: number;
    /** Rolling throughput estimate over the current file, in KB/s. */
    kbps?: number;
}
interface DownloadSdTreeOptions {
    /** Root to walk on the card. @default 'data' */
    rootPath?: string;
    /** Bytes requested per SD_FILE_READ window. @default 131072 */
    windowLen?: number;
    /** Payload bytes per streamed block (64..1024). @default 512 */
    blockPayloadLen?: number;
    /** Resume partially-downloaded files from their on-disk size. @default true */
    resume?: boolean;
    /** Skip files whose on-disk size already matches the card. @default true */
    skipExisting?: boolean;
    /**
     * After a file downloads completely (size verified), delete it from the
     * card; session/trial directories that emptied out are removed afterwards.
     * @default false
     */
    deleteAfterVerify?: boolean;
    /** Windows retried per file before the file is marked failed. @default 3 */
    maxRetriesPerFile?: number;
    /** Per-window stall watchdog passed to sdReadFileWindow. @default 6000 */
    stallTimeoutMs?: number;
    /** Destination folder layout. @default 'card' */
    layout?: SdDestinationLayout;
    /**
     * Import-time folder name for `consensysBackup` (one per download run).
     * Defaults to the current local time via {@link formatSdImportStamp}.
     */
    importStamp?: string;
    /**
     * The connected device's MAC id, for the device level of the
     * `consensysBackup` tree - see {@link consensysBackupSegments}. Any hex
     * format is accepted (`E8EB1B9767A0`, `e8:eb:1b:97:67:a0`); it is normalised
     * to the twelve lowercase digits Consensys uses.
     *
     * Pass it for `consensysBackup`: without it the download still completes,
     * but under a Shimmer-name folder that Consensys cannot import. Ignored by
     * the `card` layout.
     */
    macId?: string | null;
    signal?: AbortSignal;
    onProgress?: (p: SdTransferProgress) => void;
}
interface SdTransferSummary {
    /** Import folder used for `consensysBackup`; undefined for `card`. */
    importStamp?: string;
    filesDownloaded: number;
    filesSkipped: number;
    filesFailed: {
        path: string;
        error: string;
    }[];
    bytesDownloaded: number;
    deletedFromCard: string[];
}
/** Recursively enumerate the on-card tree below `rootPath` (depth-first). */
declare function enumerateSdTree(client: Shimmer3RClient, rootPath?: string, opts?: {
    signal?: AbortSignal;
    maxDepth?: number;
}): Promise<SdRemoteTree>;
/**
 * Download the card's `rootPath` tree into `destRoot`, recreating the on-card
 * directory structure. Re-running with the same destination resumes: complete
 * files are skipped and partial files continue from their on-disk size.
 */
declare function downloadSdTree(client: Shimmer3RClient, destRoot: FileSystemDirectoryHandle, opts?: DownloadSdTreeOptions): Promise<SdTransferSummary>;
/**
 * Delete verified files from the card (files first, then any directories that
 * emptied out, deepest first). The firmware accepts only paths under `data/`,
 * under `events/` once it has the event channel, and under `audio/` once it
 * records audio (DEV-99). Returns the paths actually deleted; failures are
 * skipped.
 */
declare function deleteDownloadedFromCard(client: Shimmer3RClient, filePaths: string[], dirPaths?: string[], opts?: {
    signal?: AbortSignal;
}): Promise<string[]>;

/**
 * Classic-Bluetooth (RFCOMM/SPP) Shimmer3 constants.
 *
 * The LiteProtocol opcode set, sensor bitmap, channel formats and timestamp
 * descriptors are byte-for-byte identical to the Shimmer3R, so they are
 * re-exported from `../shimmer3r/` rather than duplicated. Only the values that
 * are genuinely Shimmer3-classic-specific live here.
 */

/**
 * The `WebSerialTransport` options that reach a Shimmer over Classic Bluetooth.
 *
 * Both Bluetooth fields are required and they do different jobs, which is the
 * whole reason this is a constant rather than something each caller assembles:
 * `allowedBluetoothServiceClassIds` only *permits* Bluetooth ports to appear at
 * all, while `filters` is what *narrows* the picker to Shimmers. Supply the
 * permission alone and the picker lists every serial port and every paired
 * Bluetooth device, which is unusable — a mistake that has been made once
 * already, in the demos this constant replaces.
 *
 * Spread it and add whatever the call site needs on top:
 *
 * ```ts
 * new WebSerialTransport({ ...SHIMMER3_SPP_SERIAL_OPTIONS, bufferSize: 64 * 1024 })
 * ```
 *
 * Works on desktop Chrome/Edge 117+ and — because Android's Web Serial serves
 * RFCOMM and nothing else — on Android Chrome 138+, where the sensor must be
 * paired in system settings first. See `describePlatformSupport`.
 */
declare const SHIMMER3_SPP_SERIAL_OPTIONS: Readonly<{
    readonly filters: readonly Readonly<{
        bluetoothServiceClassId: "00001101-0000-1000-8000-00805f9b34fb";
    }>[];
    readonly allowedBluetoothServiceClassIds: readonly string[];
    readonly kind: "rfcomm";
}>;
/**
 * Connect-handshake defaults, ported from the timings/sequence in
 * com.shimmerresearch.bluetooth.ShimmerBluetooth.
 *
 * `Object.freeze` keeps each value's literal type (`RESPONSE_TIMEOUT_MS` is
 * `2000`, not `number`), so a parameter that defaults to one of these needs an
 * explicit `: number`. Without it, TypeScript callers can pass no other value.
 */
declare const SHIMMER3_DEFAULTS: Readonly<{
    /**
     * How long to drain-and-discard bytes after the dummy read that flushes the
     * RFCOMM buffer on connect. ShimmerBluetooth's dummy read polls the serial
     * buffer with short sleeps; 250 ms comfortably covers an ACK + response at
     * classic-BT latencies.
     */
    DUMMY_READ_DRAIN_MS: 250;
    /**
     * Per-command ACK timeout (ms). 2000, shimmer-host-core's `DEFAULT_TIMEOUT_MS`:
     * a Bluetooth Classic link left quiet for a while answers its next command
     * only after about 1.8 s, and this client has no keep-alive to stop it going
     * quiet (DEV-1516). It was 1500, which that first command usually missed.
     */
    ACK_TIMEOUT_MS: 2000;
    /** Response (post-ACK) timeout (ms). */
    RESPONSE_TIMEOUT_MS: 2000;
    /**
     * Default streaming timestamp width. Classic Shimmer3 LogAndStream firmware
     * with version code ≥ 6 uses a 3-byte timestamp
     * (ShimmerObject#updateTimestampByteLength); older firmware uses 2 bytes.
     */
    TIMESTAMP_FMT: "u24";
}>;

interface Shimmer3ClientOptions extends ShimmerClientOptions {
    /**
     * The RFCOMM/SPP byte pipe to the classic Shimmer3. **Required** — classic
     * Bluetooth is impossible in a browser, so unlike {@link Shimmer3RClient} this
     * client never builds a default transport. Supply one here or to
     * {@link Shimmer3Client.connect}.
     */
    transport?: ShimmerTransport;
    /**
     * Force a specific streaming timestamp width. When omitted the width is chosen
     * from the firmware version reported during the connect handshake (u24 for
     * firmware code ≥ 6, else u16 — ShimmerObject#updateTimestampByteLength).
     */
    timestampFmt?: TimestampFmt;
    /**
     * Send a best-effort STOP_STREAMING before the buffer-flush dummy read on
     * connect, so reconnecting to a device left mid-stream is clean. Default true.
     */
    stopStreamingOnConnect?: boolean;
    /**
     * IMU generation of the board. `'old'` = LSM303DLHC accel/mag + MPU9x50 gyro
     * (Shimmer3 SR<6); `'new'` = LSM303AHTR accel/mag (new-IMU boards). It
     * selects the default inertial calibration and, on an old-IMU board, decodes
     * the streamed mag big-endian (`SHIMMER3_OLD_IMU_MAG_FORMATS`).
     *
     * When omitted, the connect handshake decides it from the daughter-card id
     * on firmware code 5 and up, as the Java driver does
     * ({@link Shimmer3Client.readExpansionBoard}). Where the id is not read, or
     * the read fails, the default calibration is the old-IMU one, as before,
     * while the mag stays little-endian: a byte order is only flipped on a known
     * old-IMU board.
     */
    imuGeneration?: 'old' | 'new';
    /**
     * Emit calibrated (`'cal'`) inertial channel values alongside the raw ones.
     * Default true. Set false to keep the pre-calibration behaviour (raw only).
     */
    emitCalibratedInertial?: boolean;
}
/**
 * Client for the **Classic-Bluetooth (RFCOMM/SPP) Shimmer3**.
 *
 * Shimmer3 speaks the same LiteProtocol as the Shimmer3R (shared opcodes, sensor
 * bitmap, channel formats — all reused from `../shimmer3r/`), with two
 * differences this client owns:
 *
 * 1. **Unframed byte stream.** RFCOMM has no MTU and no message framing: bytes
 *    arrive split or coalesced arbitrarily. Rather than assume "one notification
 *    = one message" (as the BLE {@link Shimmer3RClient} does), this client
 *    accumulates inbound bytes and extracts complete control messages with a
 *    length-aware parser ({@link shimmer3ControlMessageLength}). This mirrors the
 *    Java driver's blocking `readBytes(n)` approach (ShimmerBluetooth) but as a
 *    non-blocking accumulator.
 * 2. **Inquiry-response layout.** Shimmer3's config word is 4 bytes vs
 *    Shimmer3R's 7 (see {@link interpretShimmer3InquiryResponse}).
 *
 * Transport injection is mandatory — `connect()` with no transport throws.
 *
 * @example
 * ```ts
 * const client = new Shimmer3Client({ transport: rfcommTransport });
 * client.onStatus = (m) => console.log(m);
 * await client.connect();               // handshake: flush → HW version → FW version
 * await client.setSamplingRate(51.2);
 * await client.setSensors(SensorBitmapShimmer3.SENSOR_GYRO);
 * await client.setGSRRange(2);
 * await client.startStreaming();
 * ```
 */
declare class Shimmer3Client extends BaseShimmerClient {
    private _injectedTransport;
    private _transport;
    private _notifyUnsub;
    private _disconnectUnsub;
    private _rxBuf;
    private readonly _temps;
    private schema;
    private _forceTimestampFmt;
    private _timestampFmt;
    private _stopStreamingOnConnect;
    private _streaming;
    private _streamStarting;
    private _lastTs;
    /** Bumped once per inbound transport chunk — used for quiescence detection. */
    private _rxSeq;
    /** While true, {@link _handleNotify} only accumulates; a drain loop owns `_rxBuf`. */
    private _drainingResidual;
    /** Number of {@link _waitForResponse} calls currently awaiting an INQUIRY_RESPONSE. */
    private _awaitInq;
    /**
     * Number of command handlers ({@link _waitForAck} / {@link _waitForResponse})
     * currently awaiting a response. Gates NACK framing in {@link _drainControl}
     * so a stray 0xFE arriving with no command in flight cannot fabricate a NACK.
     * Like `_awaitInq`, it counts the current link's waiters only.
     */
    private _awaitCmd;
    /**
     * Which link the client is on. {@link _resetLinkProtocolState} moves it on
     * and fails every waiter registered for the old link. An operation captures
     * `_link.current` before its first write and passes it to each step, so a
     * drop strands the operation: it neither takes the next link's ACK or reply
     * nor goes on issuing commands over the next link.
     */
    private readonly _link;
    /**
     * Whether the link in place is open: set once {@link connect}'s transport
     * has connected, cleared by every reset. A drop leaves the transport in
     * place for an explicit {@link disconnect}, so `_transport` alone said a
     * dropped link was still there, and a command issued before the next
     * `connect()` - from `onDisconnect`, say - took the new generation and was
     * written to the dead transport.
     */
    private _linkLive;
    /**
     * The chain the status and battery reads queue on, so they run one at a
     * time. See {@link _readInstream}.
     */
    private _instreamReads;
    /**
     * True from just before a GET_STATUS is written until a status message
     * arrives or the read gives up. The status message that clears it is the
     * reply, which goes to {@link getStatus}'s caller. Any other status message
     * is a push, which goes to {@link onDeviceStatus}. Per link: cleared by
     * {@link _resetLinkProtocolState}.
     */
    private _statusReplyOwed;
    deviceVersion: Shimmer3DeviceVersion | null;
    firmwareVersion: Shimmer3FwVersion | null;
    enabledSensors: number;
    samplingRateHz: number;
    gsrRangeSetting: number;
    ExpPower: number;
    /** Inertial-sensor hardware ranges, refreshed from each inquiry's config word. */
    imuRanges: StreamingImuRanges;
    /** When false, inertial channels are emitted raw-only (no `'cal'` field). Default true. */
    emitCalibratedInertial: boolean;
    /**
     * Whether the gyro on-the-fly offset calibration runs while streaming — the
     * Java driver's `GyroOnTheFlyCalModule`, which Consensys runs when
     * derived-sensor bit 29 (`GYRO_ON_THE_FLY_CAL`) is set. While the sensor lies
     * still, the mean of the last round(fs) raw gyro samples replaces the gyro
     * offset (`devices/calibration/gyroOnTheFly.ts`).
     *
     * This client does not decode the configuration, so a host that has read
     * it sets this from its derived sensors, with `isGyroOnTheFlyEnabled`.
     * Turning it off drops every estimate, so the stored offset is back in force
     * from the next sample.
     */
    get gyroOnTheFlyCal(): boolean;
    set gyroOnTheFlyCal(on: boolean);
    private _gyroOnTheFlyEnabled;
    private readonly _gyroOnTheFly;
    private _imuFamily;
    /** `imuGeneration` as the caller gave it; it wins over a board read. */
    private readonly _imuGenerationOption;
    /** What {@link readExpansionBoard} found on this link, or null before it. */
    private _imuGenerationFromBoard;
    /**
     * The daughter-card id {@link readExpansionBoard} last read on this link, or
     * null when it has not been read or the id page is blank.
     */
    expansionBoard: ShimmerSrBoard | null;
    private _deviceCalibrations;
    /**
     * Every usable block from a calibration dump, by group and range
     * ({@link applyCalibDump}).
     */
    private _dumpCalibrations;
    /**
     * Blocks fetched by {@link readCalibration}, with the range each was read at
     * — those commands answer for the configured range without saying which, so
     * a block stops applying once a range moves.
     */
    private _btCommandCalibrations;
    /** Both ExG chips' register banks, when read; `null` assumes chip defaults. */
    private _exgBanks;
    /** Where {@link _exgBanks} came from, for {@link calibrationInfo}. */
    private _exgBanksSource;
    /** The fitted pressure part and its trim, or `null` when unread. */
    private _pressureCalibration;
    /**
     * Configured pressure oversampling, 0-3, from the inquiry's config word. The
     * BMP180 and BMP280 a Shimmer3 can carry both use it.
     */
    pressureOversampling: number;
    /**
     * Unwraps the sample counter and, once anchored, places every sample on a
     * wall clock. The width follows the firmware: 16 bits — a 2-second wrap — on
     * anything older than LogAndStream 0.5.4.
     */
    private _timeline;
    /** Whether {@link startStreaming} reads the real-world clock first. */
    anchorStreamClock: boolean;
    /** Minimum valid GSR conductance in µS (below this, connectivity = "Disconnected"). */
    readonly LIMIT_MIN_VALID_USIEMENS = 0.03;
    onInquiry: ((info: Shimmer3InquiryResult) => void) | null;
    onExpPowerChanged: ((expPower: number) => void) | null;
    /**
     * Invoked for a STATUS_RESPONSE the host did not ask for. A Shimmer3 pushes
     * one when it is docked or undocked, and when sensing starts or stops for any
     * reason other than a host command, such as the button, the end of a trial,
     * or a low battery. This is how a host learns that the user pressed the
     * button or seated the sensor in its dock.
     *
     * The answer to a {@link getStatus} call is NOT delivered here, because that
     * would report every state twice.
     *
     * `usbPluggedIn` is always `null`. A Shimmer3 sends one status byte, and the
     * USB flag is the second byte, which only a Shimmer3R sends.
     *
     * **Only fires while idle.** Once streaming, every inbound byte belongs to
     * the stream parser, which cannot tell a push from sample bytes and skips it
     * while resynchronising. Do not rely on this callback to notice that a
     * recording stopped mid-stream.
     *
     * HARDWARE-VERIFY: exercised against a scripted device only. No Shimmer3 has
     * pushed a status to it.
     */
    onDeviceStatus: ((status: Shimmer3DeviceStatus) => void) | null;
    constructor(opts?: Shimmer3ClientOptions);
    protected _log(...args: unknown[]): void;
    /**
     * The name the link reported, or `null` when it reported none. Never invented.
     *
     * An empty or whitespace name counts as none: a transport reporting `''` has
     * told us nothing, and both callers below need to agree on that.
     */
    private _reportedDeviceName;
    /**
     * Stable, non-null identifier for {@link ObjectCluster.deviceId}, which every
     * streamed frame carries.
     *
     * The generation name is the fallback because a frame must always be
     * attributable to something — and that is precisely why it must never be
     * printed as though it were a name the link supplied. Status text uses
     * {@link _reportedDeviceName} instead; keeping the two apart is the whole
     * point of there being two methods.
     */
    private _deviceId;
    /** The streaming timestamp width currently in effect. */
    get timestampFmt(): TimestampFmt;
    /**
     * Open the RFCOMM connection and run the classic-Shimmer3 connect handshake.
     *
     * A transport is REQUIRED (constructor option or this parameter): Web
     * Bluetooth cannot open an RFCOMM socket, so there is no default. In a browser
     * the working transport is a {@link WebSerialTransport} over the virtual COM
     * port the OS creates for a Shimmer paired over Classic Bluetooth. Calling
     * without one throws.
     *
     * Handshake (ported from ShimmerBluetooth#initialize → readShimmerVersionNew →
     * readFWVersion):
     *   1. best-effort STOP_STREAMING (safety on reconnect; opt-out via options),
     *   2. dummy GET_SAMPLING_RATE write + drain to flush the RFCOMM buffer,
     *   3. GET_DEVICE_VERSION_COMMAND (0x3F) → DEVICE_VERSION_RESPONSE (HW version),
     *   4. GET_FW_VERSION_COMMAND (0x2E) → FW_VERSION_RESPONSE (firmware version),
     *   5. on firmware code 5 and up, best effort, GET_DAUGHTER_CARD_ID_COMMAND
     *      (0x66) → DAUGHTER_CARD_ID_RESPONSE, which sets {@link imuGeneration}
     *      (ShimmerBluetooth.java:1606-1610; see {@link readExpansionBoard}),
     *   then the streaming timestamp width is derived from the firmware code.
     */
    connect(transport?: ShimmerTransport): Promise<void>;
    /** @param link the link {@link connect} opened: every step runs on it alone. */
    private _handshake;
    /**
     * Forget everything an inquiry set: the schema and every setting read from
     * the device's config word. They describe the device at the far end, so a
     * link to the next device - perhaps a different sensor - starts from the
     * declared defaults until it inquires. An inquiry stores them before its
     * status line and onInquiry run, so a reconnect made from either relies on
     * this too. Same reset as Shimmer3RClient's.
     */
    private _resetInquiredConfig;
    disconnect(): Promise<void>;
    /**
     * Protocol state that belongs to ONE link, cleared wherever a link ends or a
     * new one begins: {@link connect}, {@link disconnect} and
     * {@link _handleTransportDisconnect}.
     *
     * Last, it fails every command still waiting on the old link. Such a command
     * used to stay registered: every waiter sees every message, so on the next
     * link it took the first ACK or matching reply as its own, and an operation
     * stranded part-way - the connect handshake, a stop's drain - went on over
     * the next link.
     *
     * Failing the old link's commands here assumes nothing that answers them can
     * arrive over the next link, or nothing that the connect handshake's flush
     * does not discard. Run on hardware (bench-tools shimmer3-link-drop.mjs,
     * 2026-10-16): a Base6 reset dropped the link of a Shimmer3 on each shipped
     * radio (RN42 v4.77 and v6.15, RN4678 V1.00.5 and V1.23, LogAndStream
     * v1.01.006) with a command, a status read and a battery read stranded, and
     * the app's disconnect() and reconnect left nothing crossing over, 12 runs of
     * 12.
     *
     * HARDWARE-VERIFY: the reset reached from a transport-reported drop. Over a
     * Windows Bluetooth COM port the drop is never reported - writes still
     * succeed and the bridge sees no error - so that run reached this reset
     * through disconnect() alone. Web Serial in Chrome is untested.
     */
    private _resetLinkProtocolState;
    /** Handle an unexpected transport disconnect (the link dropped under us). */
    private _handleTransportDisconnect;
    private _handleNotify;
    /**
     * Extract every complete control message currently buffered and dispatch each
     * to the temp handlers, then keep the incomplete tail for the next chunk. This
     * is what makes the unframed RFCOMM stream behave like framed BLE for the
     * ACK/response machinery below. A status push goes to {@link onDeviceStatus}
     * as well.
     */
    private _drainControl;
    /**
     * Gate the head byte before framing is attempted.
     *
     * Three bytes are only control traffic in the right context, and framing one
     * out of context would swallow the real control bytes behind it:
     *
     * - DATA_PACKET (0x00) while a stream is (about to be) live belongs to the
     *   stream parser — stop and leave it buffered.
     * - INQUIRY_RESPONSE (0x02) with no inquiry outstanding is a stray/stream
     *   byte; framing it would consume `9 + numChannels` bytes of garbage.
     * - NACK (0xFE) with no command outstanding is likewise dropped. This diverges
     *   from the Java driver (ShimmerObject processes every 0xFE unconditionally)
     *   but strictly reduces the risk of a leaked stream byte being read as a NACK.
     *   Defence-in-depth: a waiter only listens while it is counted in `_awaitCmd`,
     *   so an ungated stray 0xFE would emit to no listener anyway — this keeps that
     *   invariant explicit and survives refactors that add a longer-lived listener.
     */
    private _inspectControlHead;
    getEnabledSensors(): number;
    getInternalExpPower(): number;
    /**
     * Enable sensors via a 24-bit bitmask (SET_SENSORS_COMMAND). Automatically
     * re-inquires after the ACK to rebuild the stream schema, matching
     * {@link Shimmer3RClient.setSensors}.
     */
    setSensors(sensors: number): Promise<{
        sensors: number;
        enabledSensors: number;
    }>;
    /**
     * {@link setSensors} on `link`, the link its operation began on: the
     * re-inquiry goes to the device that took the SET, or nowhere.
     */
    private _setSensors;
    /**
     * Set the sampling rate (SET_SAMPLING_RATE_COMMAND). The firmware takes a
     * 16-bit divisor `floor(32768 / rateHz)`; identical to Shimmer3R.
     */
    setSamplingRate(rateHz: number): Promise<{
        requestedHz: number;
        appliedHz: number;
        divisor: number;
    }>;
    /**
     * Set the GSR measurement range (SET_GSR_RANGE_COMMAND).
     * @param gsrRange 0 = 8–63 kΩ, 1 = 63–220 kΩ, 2 = 220–680 kΩ, 3 = 680–4700 kΩ, 4 = Auto.
     */
    setGSRRange(gsrRange: number): Promise<{
        gsrRange: number;
    }>;
    /**
     * Control the internal expansion power rail (required for ExG/EMG/ECG).
     * @param expPower 0 = disable, 1 = enable.
     */
    setInternalExpPower(expPower: 0 | 1): Promise<{
        expPower: number;
    }>;
    /**
     * Assert this device's firmware has the live ExG GET/SET commands, so an ExG
     * call on firmware without them fails immediately instead of hanging until the
     * response timeout. Applies the Java gate via {@link shimmer3SupportsExg}
     * (ShimmerBluetooth.java:4015,4026,4205,4223), which derives the firmware
     * version code from the parsed FW version plus the hardware id exactly as
     * ShimmerVerObject does. Old BtStream (code 1, or code 2 below internal 8) is
     * rejected up front.
     *
     * @throws Error when not connected, before the connect handshake has learned
     *   the versions, or on firmware without the ExG command set.
     */
    private _assertExgSupported;
    /**
     * Read both ExG chips' 10-byte register banks (GET_EXG_REGS ×2 →
     * EXG_REGS_RESPONSE decode). Ported from
     * ShimmerBluetooth.readEXGConfigurations (:4014-4018): CHIP1 then CHIP2.
     *
     * @throws Error when the firmware lacks ExG support, when not connected, or
     *   while streaming (the control plane belongs to the stream parser then).
     */
    readExgConfig(timeoutMs?: number): Promise<{
        exg1: Uint8Array;
        exg2: Uint8Array;
    }>;
    /** {@link readExgConfig} on `link`, the link its operation began on. */
    private _readExgConfig;
    /**
     * True when this firmware serves the real-world-clock commands.
     *
     * The Java driver gates its own `readRealTimeClock` on LogAndStream with a
     * firmware version code of 6 or more (`ShimmerBluetooth.java:2847-2853`), and
     * this follows it. Older firmware answers nothing at all rather than NACKing,
     * so asking costs a timeout — worth avoiding when the version already says.
     */
    get supportsRealWorldClock(): boolean;
    /**
     * Read the device's real-world clock (GET_RWC → RWC_RESPONSE).
     *
     * **What a Shimmer3's real-world clock is, and why it is not the stream's
     * timestamp.** The MSP430's counter cannot be set: it free-runs from boot.
     * Setting the clock stores an offset instead, and the reply to this command
     * is `rwcTimeDiff64 + RTC_get64()` — counter plus offset
     * (`Shimmer_Driver/5xx_HAL/hal_RTC.c:73-76,85`). The offset itself never goes
     * over Bluetooth, only into an SD-file header. So unlike a Shimmer3R, whose
     * packet timestamp is the low 24 bits of this very value, a Shimmer3 leaves a
     * host to estimate where the counter stood when the reply was composed. This
     * anchors the stream timeline accordingly — `rwc-estimated`, carrying half
     * the round trip as its uncertainty.
     *
     * HARDWARE-VERIFY: not run on a real Shimmer3. Until DEV-1135 this client's
     * framer could not size RWC_RESPONSE, so the call has never completed against
     * a device.
     *
     * @throws Error when not connected, while streaming, or when the firmware
     *   does not serve the command.
     */
    getRtcTime(timeoutMs?: number): Promise<{
        ticks: bigint;
        unixMs: number;
    }>;
    /**
     * Set the device's real-world clock (SET_RWC) to a Unix millisecond time,
     * encoded as 64-bit little-endian 32768 Hz ticks.
     *
     * A plain Unix epoch, as desktop Consensys and the dock driver both write.
     * The firmware stores it as an offset from its free-running counter, so the
     * stream's own timestamps do not move — but the mapping from them to wall
     * time does, which is why any existing anchor is dropped.
     */
    setRtcTime(unixMs: number): Promise<void>;
    private _assertRwcSupported;
    /** Where the streamed wall-clock times come from, and how well. */
    get timelineState(): TimelineState;
    /**
     * Get the stream timeline ready, and anchor it if asked. See
     * `Shimmer3RClient._prepareStreamTimeline`; a Shimmer3's anchor is always the
     * estimated kind.
     */
    private _prepareStreamTimeline;
    /**
     * Read the fitted pressure sensor's identity and factory trim, so PRESSURE and
     * TEMPERATURE can be streamed in kPa and °C.
     *
     * The modern command is `GET_PRESSURE_CALIBRATION_COEFFICIENTS` (0xA7),
     * answering `[0xA6][1 + n][sensorId][coeffs]`. A classic Shimmer3 running
     * older LogAndStream firmware serves only the two legacy commands instead —
     * `0xA0 → 0x9F` (BMP280, 24 bytes) and `0x59 → 0x58` (BMP180, 22 bytes) — and
     * that firmware has **no NACK at all**, so an unsupported command produces
     * silence rather than a refusal
     * (`ccs_workspace/FW_Shimmer3/LogAndStream/main.c`, whose command switch has
     * no `sendNack`). Both legacy paths are therefore tried after the modern one,
     * and the part they name is inferred from which answered — with one trap
     * handled in the parser: asked for BMP180 coefficients on a BMP280 board,
     * that firmware answers a full-length block of `0x01` filler rather than
     * declining, and compensating against it would yield a confident, wrong
     * pressure.
     *
     * **A refusal is not an error**: the channels stream raw-only and this
     * returns `null`, having said so through {@link onStatus}.
     *
     * @throws Error only when not connected.
     */
    readPressureCalibration(timeoutMs?: number): Promise<PressureCalibration | null>;
    private _readExgChip;
    /**
     * Write both ExG chips' 10-byte register banks (SET_EXG_REGS ×2), then read
     * them back and verify. The banks go out verbatim — the oversampling-ratio
     * injection is Shimmer3R-only.
     *
     * WRITE-SAFETY DEVIATION FROM JAVA: Java applies SET_EXG_REGS immediately and
     * does not verify, relying on a timeout→disconnect failsafe
     * (ShimmerBluetooth.java:4212-4216). The safer flow is ported instead: SET →
     * await ACK → GET read-back → compare, ignoring only the read-only REG8 status
     * byte → throw on mismatch.
     *
     * @throws Error when unsupported, not connected, streaming, or on a mismatch.
     * @throws RangeError when either bank is not exactly 10 bytes.
     */
    writeExgConfig(exg1: Uint8Array, exg2: Uint8Array): Promise<void>;
    /**
     * {@link writeExgConfig} on `link`, the link its operation began on. Both
     * banks and the read-back go to one device: chip 2's bank must not go to
     * whatever replaced it, nor the replacement's registers pass the verify.
     */
    private _writeExgConfig;
    /**
     * Apply an ExG preset live: derive the register banks and the enabled-sensors
     * bitmap from the current inquiry state via the codec's `applyExgPreset`, write
     * the registers, then set the enabled sensors LAST — the desktop flow marks
     * `writeEnabledSensors(...)` "this should always be the last command"
     * (ShimmerBluetooth.java:2732,2735) and runs `writeEXGConfiguration()` earlier
     * (:2670).
     *
     * The device's own hardware version is passed through, so the joined-clock bit
     * follows `ShimmerVerObject.isSupportedExgChipClocksJoined` (:712-723) rather
     * than being forced on: a classic Shimmer3 keeps whatever bit it already had
     * (its unified-ExG board revision is not knowable from the hardware id), while
     * a Shimmer3R always gets it set.
     */
    applyExgPresetLive(preset: ApplicableExgPreset, resolution: ExgResolution): Promise<void>;
    /**
     * Send INQUIRY_COMMAND and parse the (Shimmer3-layout) response, building the
     * stream schema. Tolerant of an optional leading ACK before the response.
     */
    inquiry(): Promise<Shimmer3InquiryResult>;
    /** {@link inquiry} on `link`, the link its operation began on. */
    private _inquiry;
    /**
     * Arm a one-shot soft reboot that the device performs as soon as this host
     * disconnects (SET_FEATURE / FEATURE_REBOOT_ON_DISCONNECT).
     *
     * Settings that firmware only reads at boot - notably the EEPROM brand
     * record's advertising names - otherwise need a manual power-cycle. The
     * reboot cannot happen while still connected, because the link has to drop
     * for the Bluetooth module to re-read its name; so the sequence is: write
     * settings, call this, then {@link disconnect}.
     *
     * Firmware skips the reboot while sensing so that it can never truncate an
     * active SD recording, and clears the request either way - it is strictly
     * one-shot and never carries into a later disconnect.
     *
     * Requires firmware with FEATURE_REBOOT_ON_DISCONNECT support; firmware
     * with SET_FEATURE but not this feature NACKs it. Firmware older than
     * SET_FEATURE itself ({@link shimmer3SupportsSetFeature}) is not sent it,
     * and this throws: there the bytes would run as commands and be ACKed.
     */
    setRebootOnDisconnect(enabled: boolean): Promise<void>;
    /**
     * Ask what the sensor is doing: docked, sensing, SD logging, streaming, SD
     * card present, RTC set, SD error, red LED (GET_STATUS_COMMAND 0x72 →
     * `[ACK][0x8A][0x71][status0]`).
     *
     * An inquiry reports the configuration. Only the status says whether a
     * recording is actually running, whether the clock has been set since the
     * sensor last lost power, or whether the firmware failed to open its SD file.
     *
     * `usbPluggedIn` is always `null`. A Shimmer3 sends one status byte, and the
     * USB flag is the second byte, which only a Shimmer3R sends.
     *
     * Calls made together run one after another, each with its own round trip,
     * so every caller gets a reply to its own request.
     *
     * HARDWARE-VERIFY: exercised against a scripted device only. No Shimmer3 has
     * answered it.
     *
     * @throws Error when not connected, while streaming (the stream parser owns
     *   every byte then), on firmware without the command, on timeout, or when
     *   the link closes before the reply arrives.
     */
    getStatus(timeoutMs?: number): Promise<Shimmer3DeviceStatus>;
    /**
     * Read the battery voltage and charger state (GET_VBATT_COMMAND 0x95 →
     * `[ACK][0x8A][0x94][raw x3]`).
     *
     * The three bytes are the firmware's battery record: a 12-bit ADC reading,
     * little-endian, then the charger's STAT1 and STAT2 bits in bits 6 and 7.
     * Every Shimmer3 release sends it that way. It is the same record the dock
     * UART carries, so {@link parseBatteryStatus} decodes it, with the same
     * voltage curve and the same refusal to give a percentage for a reading out
     * of range.
     *
     * Calls made together run one after another, as {@link getStatus}'s do.
     *
     * HARDWARE-VERIFY: exercised against a scripted device only. No Shimmer3 has
     * answered it.
     *
     * @throws Error when not connected, while streaming, on firmware without the
     *   command, on timeout, or when the link closes before the reply arrives.
     */
    getBattery(timeoutMs?: number): Promise<WiredBatteryStatus>;
    /**
     * Write GET_STATUS or GET_VBATT and return its reply, `[0x8A][0x71|0x94][…]`.
     *
     * - **One at a time.** Every waiter sees every message. Two reads in flight
     *   together would both take the first reply, and the second reply would
     *   then reach nobody, or be reported as a push. Queued on
     *   {@link _instreamReads}, each reply has exactly one waiter.
     * - **Waiter first.** The waiter is registered before the write, so a reply
     *   that lands while the write is still being awaited is not lost.
     * - **Bound to the link it was asked on.** The link is captured when the
     *   read is called, not when its turn comes, so a read queued behind another
     *   when the link goes fails at its turn instead of asking the next device.
     *   The reset of {@link disconnect} and of a transport drop fails the read
     *   in flight at once, so it cannot take the next link's status as its
     *   reply, and a reply that settles in the same turn as the drop does not
     *   reach the caller.
     *
     * The connection, streaming and firmware checks run when the read's turn
     * comes, not when it is queued, because any of them can change in between.
     */
    private _readInstream;
    /**
     * Refuse a status or battery read on firmware that does not serve it,
     * before anything is written. That firmware sends no answer, so asking would
     * cost the whole response timeout. The gates are the Java driver's: see
     * {@link shimmer3SupportsStatusRequest} and
     * {@link shimmer3SupportsBatteryRequest}.
     */
    private _assertRequestSupported;
    /**
     * Report a STATUS_RESPONSE that nobody asked for on {@link onDeviceStatus}.
     *
     * This runs on control-plane messages only, so a push that lands mid-stream
     * is lost to the stream parser instead, as {@link onDeviceStatus} says. The
     * framer has already sized the message, so it is never short.
     *
     * While a GET_STATUS reply is owed, the next status message is taken as that
     * reply, and every other status message as a push. A push and a reply are
     * byte-for-byte identical. So a push that lands between a GET_STATUS and its
     * reply is taken for the reply, and the reply is then reported as the push.
     * Both carry the sensor's current state.
     *
     * The ACK that the firmware puts in front of a push arrives as a message of
     * its own. A command waiting for its ACK at that moment takes this one as its
     * own, and its real ACK then arrives with nothing waiting for it. Framing the
     * pair as one message would not prevent that, because the two bytes can
     * arrive in separate reads.
     */
    private _maybeEmitDeviceStatus;
    /**
     * The board's IMU generation as this client will decode it: the
     * `imuGeneration` option when given, else what {@link readExpansionBoard}
     * found, else null (unknown).
     */
    get imuGeneration(): 'old' | 'new' | null;
    private _setBoard;
    /**
     * Read the daughter-card id — `{boardId, boardRev, specialRev}`, the first
     * three bytes of the id page (GET_DAUGHTER_CARD_ID_COMMAND 0x66 →
     * `[0x65][length][bytes…]`) — and, unless the `imuGeneration` option was
     * given, take the board's IMU generation from it.
     *
     * The Java driver reads this while connecting, on firmware code 5 and up
     * (`ShimmerBluetooth.java:1606-1610`), and decides old- or new-IMU from it
     * (`isSupportedNewImuSensors`; here `sdlog/header.ts` `isNewImuSensors`, the
     * rule the SD-log decoder uses). On an old-IMU board that sets the mag
     * channels big-endian and selects the old-IMU default calibration. Call it
     * before {@link inquiry}: the schema is built from the generation known when
     * the inquiry is answered.
     *
     * Returns null when the page is blank (all 0x00 or all 0xFF), and the IMU
     * generation is then old, as Java's is for a board it cannot identify.
     *
     * The connect handshake already calls this on firmware code 5 and up, so a
     * host needs it only to re-read the board, or on older firmware.
     *
     * Run on the bench (21 Oct 2026, LogAndStream v1.01.006/v1.01.007) through
     * the connect handshake on one Shimmer3 per shipped radio: RN42 v6.15
     * (SR48-3-0, new IMU), RN4678 V1.23 (SR49-3-1, new), RN4678 V1.00.5
     * (SR31-9-1, new) and RN42 v4.77 (blank id page, so old IMU, whose mag then
     * decoded correctly big-endian). 26 connects reached the read and 24
     * answered it. The other two, on the RN4678 V1.23, timed out on a link that
     * then failed its inquiry too, and the connect still succeeded with the
     * generation unknown, as intended. No board with a real old-IMU id (such as
     * SR31-4) has been read.
     */
    readExpansionBoard(): Promise<ShimmerSrBoard | null>;
    /** {@link readExpansionBoard} on `link`: also run by the connect handshake. */
    private _readExpansionBoardOn;
    /**
     * Program the daughter-card id — the board's SR identity — and read it back.
     *
     * Writes the whole 16-byte identity page, `[boardId, boardRev, specialRev,
     * 0xFF × 13]` ({@link buildShimmerSrIdPage}, the page Consensys writes), with
     * SET_DAUGHTER_CARD_ID_COMMAND (0x64, `[0x64][16][offset 0][page…]` → ACK;
     * log-and-stream-common `Comms/shimmer_bt_uart.c`). Then
     * {@link readExpansionBoard} reads it back, which also takes the new board's
     * IMU generation into this client, and a read-back that differs from what
     * was written throws: the firmware acknowledges an out-of-range write
     * without writing anything, so the ACK alone proves nothing.
     *
     * The sensor keeps what it decided from the old board at boot (its sensors,
     * its pressure chip, whether ExG is fitted) until it restarts, so have it
     * rebooted before it is used as the new board.
     *
     * Refused while streaming here, and by the firmware while it is sensing.
     *
     * HARDWARE-VERIFY: follows the firmware source; no Shimmer3 has been
     * reprogrammed over this client yet.
     */
    writeExpansionBoard(board: ShimmerSrBoard): Promise<ShimmerSrBoard>;
    /**
     * Read from the daughter-card EEPROM memory. `offset` is a HOST offset —
     * firmware maps it past the first (HW details) EEPROM page, so host offsets
     * 0..2031 cover absolute EEPROM bytes 16..2047.
     */
    readDaughterCardMem(offset: number, length: number): Promise<Uint8Array>;
    /**
     * Read the device configuration memory (InfoMem) via GET_INFOMEM_COMMAND.
     *
     * `address` is a **wire** address, not an index into the 384-byte InfoMem
     * image: older firmware addresses the D/C/B pages at 0x1800/0x1880/0x1900
     * while newer firmware and all Shimmer3Rs use a flat 0/128/256. Use
     * {@link resolveInfoMemLayout} to pick the right page base for the connected
     * device — {@link getMacAddress} shows the pattern. Max 128 bytes per read
     * (one page), which the firmware enforces too.
     */
    readInfoMem(address: number, length: number): Promise<Uint8Array>;
    /**
     * Read the device's Bluetooth MAC as a 12-char uppercase hex string.
     *
     * The MAC lives in InfoMem rather than behind a command of its own, so this
     * resolves the layout for the connected device first: `idxMacAddress` (224) is
     * an index into the InfoMem image, which only equals the wire address on
     * firmware that uses flat page addressing. Older firmware needs the C-page
     * base instead, hence the page/offset split below.
     *
     * Requires a completed {@link connect} handshake — the layout depends on the
     * hardware and firmware version it reads.
     */
    getMacAddress(): Promise<string>;
    /**
     * Write to the daughter-card EEPROM memory. `offset` is a HOST offset (see
     * {@link readDaughterCardMem}). Max 128 bytes per write.
     */
    writeDaughterCardMem(offset: number, data: Uint8Array): Promise<void>;
    startStreaming(): Promise<void>;
    stopStreaming(): Promise<void>;
    /**
     * Resolve once no bytes have arrived for `quietMs` (checked every 50 ms via
     * the `_rxSeq` counter bumped in {@link _handleNotify}), or `maxMs` overall,
     * or once `link` has been reset: the bytes arriving after that are the next
     * link's, and they would keep a drain of the old one going.
     *
     * HEURISTIC (hardware QA, please probe): the Shimmer3 streaming protocol has
     * no end-of-stream handshake — STOP_STREAMING is ACKed but the firmware does
     * not signal when the last data frame has been flushed over RFCOMM. Draining
     * "until quiet" is therefore best-effort: the 300 ms quiet window / 3 s cap
     * are tuned guesses, not protocol guarantees. Too short and a late residual
     * frame leaks into the next command's control parsing; too long and stop()
     * stalls. Values may need adjusting against real BT latency/buffering.
     */
    private _drainQuiescent;
    private _parseStream;
    /** The calibration state one decoded frame is converted against. */
    private _streamCalibrationState;
    /**
     * Add a calibrated field, with a unit, for every channel this SDK can
     * convert — the same registry the Shimmer3R client uses
     * (`devices/calibration/streamChannels.ts`), so the two platforms cannot
     * drift apart on a formula.
     */
    private _calibrateData;
    /** Forget everything read off the device about how to calibrate it. */
    private _resetCalibrationState;
    /** Whether this link has already warned of a stale LN accel record (DEV-1528). */
    private _staleLnAccelWarned;
    /**
     * True when the low-noise accel is being calibrated against the pre-2025
     * KXTC9-2050 default record (offset 2253, sensitivity 92), which reads about
     * 17 % high. See `isStaleKxtc9DefaultCalibration`.
     */
    private _lnAccelCalibrationIsStaleDefault;
    /**
     * Say so, once per link, when the calibration now in force is that stale
     * record (DEV-1528). It stays in force; see the Shimmer3R client's method of
     * the same name for why.
     */
    private _warnIfStaleLnAccelCalibration;
    /**
     * Re-pick which stored calibration applies to each inertial group at the
     * ranges now configured. See the Shimmer3R client's method of the same name
     * for why a per-sensor block is dropped once its range moves.
     */
    private _reselectDeviceCalibrations;
    /**
     * Take a calibration dump this device just produced and use it for streaming.
     * See `Shimmer3RClient.applyCalibDump`.
     */
    applyCalibDump(dump: CalibDump): InertialGroup[];
    /** Both ExG chips' register banks as last read, or `null`. */
    get exgBanks(): ExgBanks | null;
    /** The fitted pressure part and its trim, or `null` if never read. */
    get pressureCalibration(): PressureCalibration | null;
    /** What every streamed channel is being calibrated against, right now. */
    get calibrationInfo(): StreamCalibrationInfo;
    /**
     * Fetch the device's per-sensor kinematic calibration over RFCOMM and upgrade
     * the active streaming calibration (overriding the range-selected defaults).
     * Opt-in and non-fatal: a group that times out or NACKs keeps its default.
     *
     * Uses the per-sensor GET calibration commands (each answers with
     * `[responseOpcode][21-byte block]`), chosen over the 0x9A GET_CALIB_DUMP
     * because the per-sensor path is unambiguous in the Java oracle.
     *
     * HARDWARE-VERIFY: no real Shimmer3 radio has exercised this path.
     *
     * @returns the groups whose calibration was successfully read.
     */
    readCalibration(timeoutMs?: number): Promise<InertialGroup[]>;
    /**
     * Write `u8` over the link `link`, the one the calling operation began on.
     * Refused once that link has been reset, and failed at the reset if the
     * transport is still holding the write then. Writing through
     * `this._transport` regardless let an operation stranded by a drop go on
     * over the next link, and a held write's failure ran its caller's cleanup
     * against that link once the old transport let go.
     */
    private _write;
    /**
     * @param link the link the operation began on, captured before its first
     *   await or callback. Required: read here, the link in place could already
     *   be the next one, since any status line can run a handler that ends it.
     */
    private _writeExpectingAck;
    /**
     * Resolve on the next ACK control message; reject on NACK, on timeout, or
     * when `link` is reset.
     *
     * @param link the link the command was written on, from the caller: read
     *   here instead, after an awaited write, it could already be the next link's.
     */
    private _waitForAck;
    /**
     * Resolve on the next control message whose opcode matches `expectedOpcode`.
     * Leading ACKs are ignored (classic firmware may or may not ACK-prefix a
     * response); a NACK rejects, and so does a reset of `link`.
     *
     * @param link as for {@link _waitForAck}: read before the command's write.
     * @param opts.subOpcode for a reply behind the 0x8A (INSTREAM_CMD_RESPONSE)
     *   prefix, the byte after it. That byte, not the prefix, says which message
     *   this is, and a status push shares the prefix with every such reply.
     * @param opts.signal stops the wait early: it rejects at once and stops
     *   taking messages. A link reset needs no signal; it fails the wait itself.
     */
    private _waitForResponse;
    private _emitTemp;
}

interface WiredShimmerClientOptions extends ShimmerClientOptions {
    /**
     * The dock UART byte pipe (a `ShimmerTransport` over the dock's FTDI serial
     * port). **Required** — a docked Shimmer is only reachable over this wired
     * link, so unlike the BLE clients this one never builds a default transport;
     * `connect()` without one throws. The transport should report
     * `capabilities.framed = false` (serial is an unframed byte stream). See
     * `UART_DOCK_BAUD_RATE` (115200 8N1) for how to configure the port.
     */
    transport?: ShimmerTransport;
}
/** Result of {@link WiredShimmerClient.identify}. */
interface WiredIdentity {
    /** 12-char UPPERCASE hex MAC, in device byte order. */
    mac: string;
    /** Hardware version (from the VER response). */
    hardwareVersion: number;
    /** Full firmware/hardware version info. */
    firmwareVersion: WiredVersionInfo;
    /** Daughter-card / expansion board, or null when none is fitted. */
    expansionBoard: ExpansionBoardInfo | null;
}
/**
 * Client for a Shimmer sitting in a BasicDock/Base, talking over the dock's
 * FTDI **UART** (host↔device). This is the wired/dock protocol
 * (`com.shimmerresearch.comms.wiredProtocol`), which is entirely separate from
 * the Bluetooth LiteProtocol used by {@link Shimmer3Client} /
 * `Shimmer3RClient` — different framing (`$`-header packets with a component +
 * property address, length, payload and a Shimmer-specific CRC), a different
 * request/response state machine, and a different CRC (`./crc.ts`).
 *
 * Scope (phase D1): identify + status + property-level config for a single
 * docked device. NO mass-storage/SD, NO firmware flashing, NO multi-slot Base
 * state machine (those are later phases). Streaming is not part of the dock
 * protocol.
 *
 * Robustness: the dock UART is an unframed byte stream (serial has no message
 * boundaries), so — exactly like {@link Shimmer3Client} — this client
 * accumulates inbound bytes and extracts complete packets with a length-aware
 * parser ({@link wiredPacketLength}), tolerant of packets split, dribbled or
 * coalesced arbitrarily. A packet whose CRC fails triggers a single-byte
 * resync, matching the Java `parseSinglePacket` recovery path.
 *
 * Transport injection is mandatory — `connect()` with no transport throws.
 *
 * @example
 * ```ts
 * const client = new WiredShimmerClient({ transport: dockSerialTransport });
 * await client.connect();
 * const id = await client.identify();     // { mac, hwVersion, firmwareVersion, expansionBoard }
 * const status = await client.getStatus(); // { voltage, percentage, chargingStatus, ... }
 * const range = await client.getConfig(UART_PROP.GSR.RANGE);
 * await client.setConfig(UART_PROP.GSR.RANGE, new Uint8Array([2]));
 * ```
 */
declare class WiredShimmerClient extends BaseShimmerClient {
    private _injectedTransport;
    private _transport;
    private _notifyUnsub;
    private _disconnectUnsub;
    private _rxBuf;
    private readonly _temps;
    /**
     * Serialization queue. Every public command method chains onto this so that
     * only one request/response exchange is in flight at a time — the docked
     * Shimmer speaks a strictly sequential request/response protocol and the
     * Java driver clears pending ACKs before each command
     * (AbstractCommsProtocolWired.java:318,358). Without this, overlapping
     * commands could cross-resolve on the shared temp-handler set (e.g. one
     * command's ACK satisfying another's {@link _waitForAck}), masking a failed
     * write. See {@link _serialize}.
     */
    private _queue;
    /**
     * The in-flight factory-test capture, or null when none is running. Non-null
     * for the whole time the report owns the link — including the drain after a
     * cancelled or timed-out run, because the firmware has no abort command and
     * keeps printing regardless.
     */
    private _factoryTest;
    /**
     * Invoked whenever {@link factoryTestState} changes, synchronously. A host
     * uses it to hold its own "the link is busy" gate through the whole run,
     * including the `draining` phase when the sensor is still printing.
     */
    onFactoryTestStateChange: ((state: FactoryTestState) => void) | null;
    identity: WiredIdentity | null;
    constructor(opts?: WiredShimmerClientOptions);
    protected _log(...args: unknown[]): void;
    /**
     * The name the link reported, or `null` when it reported none. Never invented.
     *
     * This client builds no `ObjectCluster` — the dock protocol has no streaming —
     * so there is no second caller needing a non-null identifier. The old
     * `?? 'Shimmer(dock)'` fired on every real connect (the wired link is a
     * `WebSerialTransport`, which reports no name), and it named a dock that need
     * not be there: this client also drives a Shimmer3R over a direct USB-C
     * cable, which is the same protocol and no dock at all.
     */
    private _reportedDeviceName;
    /**
     * Open the dock UART connection. A transport is REQUIRED (constructor option
     * or this parameter). Mirrors `BasicDock#setupDock` (open port); the identify
     * / status reads are exposed as explicit methods rather than run implicitly,
     * so callers control ordering (the Java auto-read order is preserved in
     * {@link identify}).
     */
    connect(transport?: ShimmerTransport): Promise<void>;
    disconnect(): Promise<void>;
    /** Handle an unexpected transport disconnect (the dock UART went away). */
    private _handleTransportDisconnect;
    /**
     * Discard any buffered inbound bytes, resyncing the byte stream. Used by
     * {@link SmartDockClient} after a SmartDock slot change: switching the active
     * slot re-routes the per-Shimmer UART to a different device, so any bytes left
     * over from the previous slot must be dropped before the next request. (The
     * `_drain` parser is already tolerant of leading garbage / bad CRC, so this is
     * belt-and-braces rather than strictly required.)
     */
    resyncStream(): void;
    /**
     * What the factory-test runner is doing: `idle` when the link is free,
     * `running` while a report is being captured, `draining` while a cancelled or
     * timed-out report is still being swallowed.
     */
    get factoryTestState(): FactoryTestState;
    /**
     * Resolve when the link is free again. Never rejects — a failed run still
     * releases the link, and this is the wait a host needs after cancelling one.
     */
    whenFactoryTestIdle(): Promise<void>;
    /**
     * Run the docked sensor's factory self-test and return its report.
     *
     * The dock protocol addresses the test as a WRITE to `UART_COMPONENT.TEST`
     * whose PROPERTY byte is the test type, with no payload
     * (`Comms/shimmer_dock_usart.c:473-486`). The firmware ACKs it and then prints
     * the same report the Bluetooth command produces — as raw text on this link,
     * with no packet framing and no CRC. A type the firmware does not know is
     * answered BAD_CMD, which surfaces here as a `nack`.
     *
     * On a Shimmer3R the report goes to the USB CDC port when the sensor is
     * plugged in by USB and to the dock UART otherwise (`hal_FactoryTest.c`), so
     * this one method serves a docked sensor and a USB-C-connected one alike.
     *
     * Two caveats worth passing on to whoever reads the report:
     * - The whole run holds this client's command queue. Nothing else reaches the
     *   sensor until the report ends — which is the truth about the firmware, not
     *   a limitation here: its main loop is blocked for the duration.
     * - **On a Shimmer3, the ExG chip test cannot pass from the dock.** Shimmer3
     *   (MSP430) firmware does not run it there: it prints
     *   `- FAIL: ADS1292R test will not work from dock` instead, because on that
     *   board the dock UART and the chip share pins (`hal_FactoryTest.c`,
     *   `SPI_test()`). A FAIL on that line from this transport says nothing about
     *   the board; run the test over Bluetooth to judge it. **This is Shimmer3
     *   only.** A Shimmer3R runs its ExG test (S3R_TEST_0021) normally over USB-C
     *   and over the dock alike — its ExG SPI3 (PB4/PB5/PG9) and dock USART1
     *   (PB6/PB7) share no pins — so an ExG FAIL from a Shimmer3R is a real result.
     *
     * @param type 0 MAIN, 1 LEDS, 2 ICS, 3 LED_STATES (`Test/shimmer_test.h:21-27`).
     * @param opts see {@link FactoryTestRunOptions}; `timeoutMs` defaults to the
     *   type's own entry in `SHIMMER3_FACTORY_TEST_TYPES`. `preflight` is ignored:
     *   the dock protocol has no equivalent status read.
     * @returns the report text, CRLF line endings intact.
     *
     * HARDWARE-VERIFY: no docked Shimmer3 or USB-C Shimmer3R has run this path.
     */
    runFactoryTest(type: number, opts?: FactoryTestRunOptions): Promise<string>;
    private _runFactoryTestImpl;
    /**
     * Let go of the link at the end of a run: clear the capture, then drop
     * anything the report left in the accumulator. Called from the capture's own
     * `idle` transition, so it happens before the tail bytes it hands back are
     * routed through the packet parser.
     */
    private _releaseFactoryTest;
    /**
     * Abandon an in-flight capture because the link has gone. No drain: draining
     * exists to keep a still-arriving report out of the packet parser, and nothing
     * is arriving on a link that is closed.
     */
    private _failFactoryTest;
    /** Streaming is not part of the dock UART protocol. */
    startStreaming(): Promise<void>;
    stopStreaming(): Promise<void>;
    /**
     * Read the docked device's identity. Follows the order of
     * `BasicDock#internalReadShimmerDetails` (MAC → HW/FW version → daughter-card
     * ID). Battery is read separately via {@link getStatus}. The three reads run
     * as one atomic serialized unit (see {@link _serialize}).
     */
    identify(): Promise<WiredIdentity>;
    private _identifyImpl;
    /** Read battery voltage / % / charging state (BAT.VALUE). */
    getStatus(): Promise<WiredBatteryStatus>;
    private _getStatusImpl;
    /**
     * Read the MAC address (MAIN_PROCESSOR.MAC), retrying a total of
     * `WIRED_DEFAULTS.MAC_READ_RETRIES` (= 2) attempts as the Java dock does
     * (`AbstractDock.readMacId`, AbstractDock.java:1153 `for(i=0;i<
     * READ_MAC_RETRY_ATTEMPTS;i++)` → 2 total attempts).
     */
    readMac(): Promise<string>;
    private _readMacImpl;
    /** Read the HW/FW version (MAIN_PROCESSOR.VER). */
    readVersion(): Promise<WiredVersionInfo>;
    private _readVersionImpl;
    /**
     * Read the daughter-card (expansion board) ID — the first 16 bytes of the
     * card memory (`DAUGHTER_CARD.CARD_ID`, address 0). Returns null when no board
     * is fitted. Cheap enough to include in {@link identify}.
     */
    readExpansionBoard(): Promise<ExpansionBoardInfo | null>;
    private _readExpansionBoardImpl;
    /**
     * Program the daughter-card (expansion board) ID — the SR identity — and
     * read it back. This is exactly what Consensys's factory "Program Exp.
     * Board ID" does: `DockManager.writeExpansionBoardId` →
     * `CommsProtocolWiredShimmerViaDock.writeDaughterCardId`, a WRITE of
     * `DAUGHTER_CARD.CARD_ID` at address 0 with the 16-byte page
     * `[boardId, boardRev, specialRev, 0xFF × 13]` ({@link buildShimmerSrIdPage}).
     *
     * The page is then read back (READ `CARD_ID`, 16 bytes from 0), and a
     * read-back that differs from what was written throws. On success
     * {@link identity}, when it has been read, takes the new board.
     *
     * The sensor keeps what it decided from the old board at boot until it
     * restarts, so have it rebooted (undocked and powered off and on) before it
     * is used as the new board.
     *
     * HARDWARE-VERIFY: the WRITE is the Java driver's, which Consensys has used
     * in production for years; this client has not yet sent it to a sensor.
     */
    writeExpansionBoard(board: ShimmerSrBoard): Promise<ExpansionBoardInfo>;
    /**
     * Read what the Bluetooth module says its own version is
     * (`BLUETOOTH.VER`, the dock protocol's equivalent of the Bluetooth
     * link's GET_BT_VERSION_STR_COMMAND).
     *
     * Same reply, same parser, same caveat: a Shimmer3 forwards the RN module's
     * banner and a Shimmer3R returns the line the Shimmer firmware composes from
     * the CYW20820's version record, so the result is parsed rather than handed
     * back as a string. See {@link parseBluetoothModuleVersion}.
     *
     * Worth knowing over this link in particular: the module has to have been
     * powered and asked for the firmware to have anything cached, and a sensor
     * sitting in a dock may have had its radio off since boot. An empty reply is
     * reported as `family: 'unknown'` with the label `'not reported'` rather
     * than as an error.
     */
    readBtModuleVersion(): Promise<BluetoothModuleVersion>;
    /**
     * Read from the daughter-card EEPROM memory (`DAUGHTER_CARD.CARD_MEM`).
     * `address` is a HOST offset — firmware maps it past the first (HW details)
     * EEPROM page, so host offsets 0..2031 cover absolute EEPROM bytes 16..2047.
     */
    readDaughterCardMem(address: number, size: number): Promise<Uint8Array>;
    /**
     * Write to the daughter-card EEPROM memory (`DAUGHTER_CARD.CARD_MEM`).
     * `address` is a HOST offset (see {@link readDaughterCardMem}).
     */
    writeDaughterCardMem(address: number, data: Uint8Array): Promise<void>;
    /** Read one config property's raw payload (READ). */
    getConfig(arg: UartComponentProperty): Promise<Uint8Array>;
    /** Write one config property (WRITE), resolving on ACK. */
    setConfig(arg: UartComponentProperty, value: Uint8Array): Promise<void>;
    /**
     * Read every property in `UART_CONFIG_COMMANDS` (the Java
     * `mListOfUartCommandsConfig` order). Individual reads that error (e.g. a
     * property the docked firmware does not implement) are captured rather than
     * aborting the batch — the returned map's value is the raw payload or the
     * Error for that property.
     */
    getConfigAll(): Promise<Map<UartComponentProperty, Uint8Array | Error>>;
    private _getConfigAllImpl;
    /**
     * Raw InfoMem read (`MAIN_PROCESSOR.INFOMEM`). Returns `size` bytes from
     * `address`. The InfoMem *layout* is deliberately NOT interpreted in D1 — this
     * is a byte-level escape hatch.
     */
    readInfoMem(address: number, size: number): Promise<Uint8Array>;
    /** Raw InfoMem write (`MAIN_PROCESSOR.INFOMEM`), resolving on ACK. */
    writeInfoMem(address: number, data: Uint8Array): Promise<void>;
    /**
     * Read the full {@link INFOMEM_SIZE}-byte InfoMem in 128-byte page chunks
     * (D → C → B), reassembled in order. The page addresses sent depend on the
     * firmware/hardware (legacy MSP430 0x1800/… vs. flat 0/128/256), resolved
     * from the cached {@link identity} — call {@link identify} (or
     * {@link readVersion}) first.
     */
    readInfoMemBytes(): Promise<Uint8Array>;
    /**
     * Write the full {@link INFOMEM_SIZE}-byte InfoMem in 128-byte page chunks,
     * each resolving on its per-chunk ACK (the write guarantee is per-chunk
     * CRC + ACK). Requires a cached {@link identity} for the page addressing.
     */
    writeInfoMemBytes(bytes: Uint8Array): Promise<void>;
    /**
     * Read + decode the docked device's configuration. Uses the cached
     * {@link identity} (already-read version info) as the {@link InfoMemContext}.
     */
    readInfoMemConfig(): Promise<InfoMemDeviceConfig>;
    /**
     * Write the docked device's real-world clock from a host timestamp
     * (`MAIN_PROCESSOR.RTC_CFG_TIME`), resolving on ACK. Port of
     * `CommsProtocolWiredShimmerViaDock.writeRealWorldClockFromPcTime`
     * (CommsProtocolWiredShimmerViaDock.java:138-153), which calls
     * `writeRealWorldClock(System.currentTimeMillis())`.
     *
     * `nowMs` (UNIX epoch ms) is injectable for testability; it defaults to
     * `Date.now()` — captured at call time, matching the Java's use of the current
     * PC time. The payload is the 8-byte, LSB-first 32.768 kHz tick count
     * ({@link msToRtcBytesLE}).
     *
     * NB the target property is `RTC_CFG_TIME` (0x04) — hardware-confirmed
     * (DEV-866 drift tool bring-up): the firmware's UART_SET handler implements
     * a time write ONLY for this property (RTC_setTimeFromTicksPtr), while a
     * SET on CURR_LOCAL_TIME (0x05) is answered with BAD_CMD. The Java props
     * table's READ_ONLY flag on 0x04 was wrong; the SDK table now says
     * READ_WRITE, matching the firmware.
     */
    writeRtcFromHostTime(nowMs?: number): Promise<void>;
    /** Non-serialized RTC write — callers must already hold the queue. */
    private _writeRtcFromHostTimeImpl;
    /**
     * Encode + write a configuration to the docked device. The MAC is forced to
     * all-0xFF and the config-file-creation flag is set (device-write semantics),
     * so the firmware re-reads its MAC from the BT transceiver and regenerates the
     * SD config on undock/power-cycle.
     *
     * When `opts.setRtc` (default `true`, matching desktop), the device's
     * real-world clock is written FIRST from the host time, then the InfoMem — the
     * exact order of desktop `CallableWriteConfig.call()`
     * (BasicDock.java:1556-1587): (1) RTC write when `isSupportedRtcConfigViaUart`,
     * (2) chunked InfoMem write. The RTC write and InfoMem write are one atomic
     * queued unit. RTC failure ABORTS the config write (the InfoMem write is NOT
     * attempted) — desktop rethrows the RTC `ExecutionException` before reaching
     * the InfoMem write (BasicDock.java:1564-1573), so this is deliberately NOT
     * best-effort. On an identity that does not support RTC-via-UART the RTC write
     * is SKIPPED (not failed), also matching desktop.
     *
     * Finalization (plain config write): there is NO reboot/poll/rewrite here — the
     * device applies the new config and regenerates its SD config file on the next
     * undock / power-cycle. This is identical for Shimmer3 and Shimmer3R. The
     * reboot-then-rewrite dance is a DFU (firmware-update) concern only and is out
     * of scope for a plain config write (BasicDock.java:1556).
     *
     * With `opts.verify`, the InfoMem is read back and byte-compared against the
     * written bytes, EXCLUDING the intentionally-divergent ranges (the MAC bytes,
     * forced to 0xFF, and the config-delay/flag byte). Returns
     * `{ verified: boolean }` when verify was requested, or `{ verified: null }`
     * otherwise.
     *
     * HARDWARE-VERIFY: whether the device accepts and applies the write (and
     * regenerates its SD config on undock) can only be confirmed on real hardware.
     */
    writeInfoMemConfig(config: InfoMemDeviceConfig, opts?: {
        verify?: boolean;
        setRtc?: boolean;
    }): Promise<{
        verified: boolean | null;
    }>;
    /** Build the InfoMem layout context from the cached identity (requires identify/readVersion). */
    private _infoMemCtx;
    /** Non-serialized chunked read (D/C/B pages) — callers must already hold the queue. */
    private _readInfoMemBytesImpl;
    /** Non-serialized chunked write (D/C/B pages) — callers must already hold the queue. */
    private _writeInfoMemBytesImpl;
    /**
     * Run `fn` after every previously-queued operation has settled, so all public
     * command methods execute strictly one-at-a-time (see {@link _queue}). The
     * queue itself never rejects — a failed op does not poison later ones — while
     * the caller still receives `fn`'s own resolution/rejection.
     */
    private _serialize;
    /** Send a READ and await the matching DATA_RESPONSE payload. */
    private _read;
    /** Send a memory READ and await the matching DATA_RESPONSE payload. */
    private _readMem;
    /** Send a WRITE with a value and await ACK. */
    private _write;
    /** Send a WRITE with a pre-built payload (e.g. mem write) and await ACK. */
    private _writeRaw;
    /** Resolve with the payload of a DATA_RESPONSE matching comp+prop; reject on bad/timeout. */
    private _waitForDataResponse;
    /** Resolve on the next ACK; reject on bad response or timeout. */
    private _waitForAck;
    private _handleNotify;
    /**
     * Extract every complete packet currently buffered and dispatch each to the
     * temp handlers, keeping the incomplete tail for the next chunk.
     *
     * Runs on the shared {@link drainByteStream} loop, decoding straight to
     * {@link UartRxPacket} so the temp handlers receive parsed packets. A packet
     * that frames but fails its CRC (or will not parse) is refused, and the drain
     * resyncs by ONE byte rather than skipping the whole supposed length —
     * matching the Java `parseSinglePacket` CRC-fail path, on the reasoning that a
     * bad CRC means the framing itself was probably wrong.
     */
    private _drain;
    private _onTemp;
    private _offTemp;
    private _emitTemp;
}

/**
 * Shimmer wired/dock UART CRC.
 *
 * This is the Shimmer-specific 16-bit CRC used by the dock UART protocol — it is
 * **not** CRC-16/CCITT-FALSE (the algorithm the Verisense client uses in
 * `../verisense/protocolUtils.ts#crc16_ccitt_false`), so it cannot be reused:
 * different seed (0xB0CA), a byte-swap step, and an odd-length zero-pad rule.
 * Ported verbatim from the Java driver:
 *   com.shimmerresearch.comms.wiredProtocol.ShimmerCrc (ShimmerCrc.java:12-60).
 *
 * All functions are pure. Every operation mirrors the Java `int` (32-bit,
 * two's-complement) arithmetic exactly — JavaScript bitwise operators are also
 * 32-bit, so the results are byte-for-byte identical (verified against the Java
 * implementation compiled and run directly; e.g. CRC over `[0x24, 0xFF]` = the
 * `TEST_ACK` header+command → `0xD9 0xB2`, matching
 * `AbstractCommsProtocolWired.TEST_ACK`).
 */
/** Seed value for the wired UART CRC (ShimmerCrc.java:29 `CRC_INIT`). */
declare const SHIMMER_UART_CRC_INIT = 45258;
/**
 * Fold a single byte into the running CRC.
 * Ported from `ShimmerCrc.shimmerUartCrcByte` (ShimmerCrc.java:12-21).
 *
 * NB: only the first and last lines mask to 0xFFFF, exactly as in Java — the
 * intermediate byte-swap / shift / XOR steps run on the full 32-bit word. Adding
 * intermediate masks changes the result, so do not "tidy" this.
 */
declare function shimmerUartCrcByte(crc: number, b: number): number;
/**
 * Compute the 2-byte CRC over the first `len` bytes of `msg`.
 * Returns `[LSB, MSB]` — the on-wire order (LSB first), matching
 * `ShimmerCrc.shimmerUartCrcCalc` (ShimmerCrc.java:28-46).
 *
 * If `len` is odd, one `0x00` byte is folded in before finalising
 * (ShimmerCrc.java:37-39) — the padding is part of the algorithm and must be
 * kept.
 *
 * @param msg the input bytes
 * @param len number of bytes to CRC (defaults to `msg.length`)
 */
declare function shimmerUartCrcCalc(msg: Uint8Array, len?: number): [number, number];
/**
 * Validate a full packet whose last two bytes are the CRC (LSB then MSB).
 * Recomputes over `msg[0 .. length-2)` and compares, matching
 * `ShimmerCrc.shimmerUartCrcCheck` (ShimmerCrc.java:52-60).
 */
declare function shimmerUartCrcCheck(msg: Uint8Array): boolean;

/**
 * Pure codec for the Shimmer **SmartDock** (Base-6 / Base-15) multi-slot base
 * command layer.
 *
 * This is the *base-level* protocol a SmartDock speaks over its FTDI UART — it
 * is entirely distinct from the per-Shimmer binary `$`-header UART protocol in
 * `./protocol.ts` (D1). The base commands are short **ASCII** strings
 * terminated with `$`; the base replies with `\r\n`-terminated ASCII lines. The
 * SmartDock switches which physical slot (docked Shimmer) is routed onto the
 * *separate* per-Shimmer UART channel, so multi-slot support is: drive these
 * ASCII base commands to enumerate/select a slot, then speak the D1 binary
 * protocol to the now-active slot.
 *
 * Ported from the Java driver (read-only oracle):
 *   com.shimmerresearch.managers.dockManager.SmartDockUart
 *     (SmartDockUart.java:44-65   — BASE_CMD ASCII command strings)
 *     (SmartDockUart.java:194-242 — set active slot / connection type)
 *     (SmartDockUart.java:793-869 — version / active-slot response parse)
 *   com.shimmerresearch.managers.dockManager.SmartDockUartListener
 *     (SmartDockUartListener.java:62-296 — `\r\n` line framing + response
 *      classification by leading char; the `Q,<map>` / `V,...` / `P,NN` shapes)
 *   com.shimmerresearch.comms.wiredProtocol.SmartDockActiveSlotDetails
 *     (SmartDockActiveSlotDetails.java:13-26 — connection types)
 *   com.shimmerresearch.managers.dockManager.SmartDockVerInfoDetails
 *     (SmartDockVerInfoDetails.java:11-31 — HW/FW version fields)
 *   com.shimmerresearch.driverUtilities.HwDriverShimmerDeviceDetails
 *     (HwDriverShimmerDeviceDetails.java:248-250 BASE_HARDWARE_IDS; :313-321
 *      slot counts BASE15→15, BASE6→6)
 *
 * Everything here is side-effect-free so it can be unit-tested with fixtures and
 * reused by {@link SmartDockClient} regardless of the byte pipe underneath.
 */
/** ASCII carriage-return + line-feed — every base response line ends with this. */
declare const SMARTDOCK_LINE_TERMINATOR = "\r\n";
/**
 * SmartDock connection type for a slot select (SmartDockActiveSlotDetails.java:13-15).
 * D2 is read-only and only ever uses `WITHOUT_SD_CARD` (partial connect, enough
 * to read the docked Shimmer over the per-Shimmer UART); `WITH_SD_CARD` (full
 * connect for mass-storage) is defined for completeness but NOT driven.
 */
declare const SMARTDOCK_CONNECTION_TYPE: Readonly<{
    readonly DISCONNECTED: 0;
    readonly WITH_SD_CARD: 1;
    readonly WITHOUT_SD_CARD: 2;
}>;
type SmartDockConnectionType = (typeof SMARTDOCK_CONNECTION_TYPE)[keyof typeof SMARTDOCK_CONNECTION_TYPE];
/**
 * SmartDock base ASCII commands (SmartDockUart.java:44-65). Each is sent as-is
 * over the base UART; a `$` terminates the command. Slot-select commands append
 * `,NN$` (two-digit zero-padded slot, `%02d`, SmartDockUart.java:231).
 *
 * Only the READ-ONLY subset needed for D2 (version, occupancy query, slot
 * select without SD, disconnect) is surfaced as a driven command; the BSL-mask
 * / GPIO / reset / indicator-LED commands in the Java table are deliberately
 * omitted (out of scope, and several are write/flash-adjacent).
 */
declare const SMARTDOCK_BASE_CMD: Readonly<{
    /** `SDV$` → version info. */
    readonly GET_VERSION: "SDV$";
    /** `SDQ$` → per-slot occupancy bitmap. */
    readonly QUERY_CONNECTED_SLOTS: "SDQ$";
    /** `SDP$` → current active slot (without-SD form). */
    readonly GET_ACTIVE_SLOT: "SDP$";
    /** `SDP` prefix → set active slot WITHOUT SD access (append `,NN$`). */
    readonly SET_SLOT_WITHOUT_SD: "SDP";
    /** `SDC` prefix → set active slot WITH SD access (append `,NN$`). Not driven in D2. */
    readonly SET_SLOT_WITH_SD: "SDC";
    /** `SDD$` → disconnect all slots. */
    readonly DISCONNECT_ALL: "SDD$";
}>;
/**
 * SmartDock request/response timing, ported from
 * com.shimmerresearch.managers.dockManager.SmartDock (SmartDock.java):
 * - `SMARTDOCK_RESPONSE_TIMEOUT` = 1000 ms (:66) — normal base command reply.
 * - `SMARTDOCK_RESPONSE_TIMEOUT_SLOT_CHANGE` = 10000 ms (:67) — slot switch.
 * and com.shimmerresearch.managers.dockManager.AbstractDock:
 * - `SLOT_CHANGEOVER_DELAY_WITHOUT_SD_CARD` = 1500 ms (AbstractDock.java:96) —
 *   settle delay after a without-SD slot change before talking to the Shimmer.
 *
 * The two retry values are not the Java's: see `CMD_RETRY_ATTEMPTS` below.
 */
declare const SMARTDOCK_DEFAULTS: Readonly<{
    RESPONSE_TIMEOUT_MS: 1000;
    SLOT_CHANGE_TIMEOUT_MS: 10000;
    /**
     * Settle after a WITHOUT-SD slot change, before the per-Shimmer UART is
     * usable (`SLOT_CHANGEOVER_DELAY_WITHOUT_SD_CARD`, AbstractDock.java:96).
     *
     * The unqualified name is kept for compatibility; the qualified aliases
     * below say which of the Java's three delays this actually is.
     */
    SLOT_CHANGEOVER_DELAY_MS: 1500;
    /** The same value, named for what it is. */
    SLOT_CHANGEOVER_DELAY_WITHOUT_SD_MS: 1500;
    /**
     * Settle after a WITH-SD slot change, which has to wait for the host to
     * mount the card as well as for the dock to re-route
     * (`SLOT_CHANGEOVER_DELAY_WITH_SD_CARD_WIN`, AbstractDock.java:94).
     *
     * More than three times the without-SD delay, and the Java carries the note
     * "2017-05-17 was 3000" against it — it had to be raised in the field.
     */
    SLOT_CHANGEOVER_DELAY_WITH_SD_WIN_MS: 5000;
    /** As above on macOS/Linux (AbstractDock.java:95, selected by `getSDMountDelay()`). */
    SLOT_CHANGEOVER_DELAY_WITH_SD_UNIX_MS: 6000;
    /**
     * How many times in all a base command is sent while each try fails: on an
     * `E`, on no answer in time, or, for a slot change, on an answer naming
     * another slot (a slot, for `SDD$`).
     *
     * The Java has 2 (`CMD_RETRY_ATTEMPTS`, SmartDockUart.java:30), but
     * `waitForSmartDockResponse` throws on the first `E` and the first timeout,
     * so Consensys sends each command once. That is not enough. On 24 Nov 2026 a
     * Base6 (`V,2,1,0,1,0`) answered most `SDC,NN$`, `SDP,NN$` and `SDD$` with an
     * `E` within 20 ms and others not at all, through a power cycle; sent again
     * every 2 s, each got through within 6 tries.
     *
     * The base firmware loses bytes (smartdock-firmware `CBase6/main.c` at
     * 66532f8). Its UART interrupt (`USCI_A0_ISR`) keeps only the last byte
     * received, and the main loop decodes one byte per pass, so a byte that
     * arrives while the loop is busy is lost. A command short a byte is answered
     * `E` at its `$`; one that loses its `$` is not answered at all.
     *
     * 15, not the 8 first chosen: the same Base6 later refused one select 8
     * times in a row, so the HIL harness's Base6 driver went to 15
     * (log-and-stream-common DEV-1533), and shimmer-host-core sends 15 too.
     *
     * The cost is time when the base will not answer: a query refused on every
     * try ends after 28 s, and unanswered after 43 s; a slot change unanswered,
     * after 178 s.
     */
    CMD_RETRY_ATTEMPTS: 15;
    /**
     * How long after a try fails the command is sent again: the 2 s that got
     * every command through on that Base6.
     */
    CMD_RETRY_INTERVAL_MS: 2000;
    /**
     * Attempts at the FIRST per-Shimmer read after a slot change
     * (`READ_MAC_RETRY_ATTEMPTS`, AbstractDock.java:92, used by
     * `readMacId()` at :1151-1165, which throws only on the last attempt).
     *
     * The settle delay above is **not** treated as sufficient on its own by the
     * Java driver: it expects the first read after a re-route to fail sometimes
     * and retries it. Observed here too — a Base 6 slot answered `BAD_CMD` to a
     * `READ VER` immediately after a slot change and answered correctly on the
     * next attempt.
     */
    READ_RETRY_ATTEMPTS: 2;
    /**
     * Wait between writing a docked Shimmer's configuration and reading it back
     * (`SHIMMER_CONFIG_WRITE_READ_DELAY`, AbstractDock.java:90, applied at
     * BasicDock.java:1039 between an InfoMem write and the re-read).
     *
     * A read-back issued immediately after a config write is not guaranteed to
     * see the write.
     */
    CONFIG_WRITE_READ_DELAY_MS: 500;
}>;
/**
 * Base hardware IDs from the version response's hardware-version field
 * (HwDriverShimmerDeviceDetails.java:248-250 `BASE_HARDWARE_IDS`).
 */
declare const BASE_HARDWARE_IDS: Readonly<{
    readonly BASE15U: 1;
    readonly BASE6U: 2;
}>;
/** The SmartDock family a base belongs to (derived from its hardware-version). */
type SmartDockHardwareType = 'base6' | 'base15' | 'basic' | 'unknown';
/**
 * Map a base hardware-version byte to a family + slot count
 * (HwDriverShimmerDeviceDetails.java:313-321: BASE15→15 slots, BASE6→6 slots,
 * BASICDOCK→1). NB: in the Java driver the slot count actually comes from the
 * USB device descriptor, not the version byte. The version byte alone was
 * right on a Base6 and a Base15, both firmware 0.1.0 (25 Nov 2026); other
 * firmware versions and board revisions are unconfirmed — see the SmartDock
 * README hardware-verify note.
 */
declare function baseHardwareType(hardwareVersion: number): {
    hardwareType: SmartDockHardwareType;
    slotCount: number;
};
/** Encode a base ASCII command string to bytes (UTF-8 == ASCII for this set). */
declare function buildBaseCommand(cmd: string): Uint8Array;
/**
 * Build a slot-select command: `SDP,NN$` (without SD) or `SDC,NN$` (with SD),
 * or `SDD$` (disconnect all). Slot is formatted `%02d`
 * (SmartDockUart.java:194-231). Slot values 1..15 (1-based, matching the UI /
 * the Java `SmartDockActiveSlotDetails.mSlot`).
 */
declare function buildSelectSlotCommand(slot: number, connectionType: SmartDockConnectionType): Uint8Array;
/**
 * Extract the first complete `\r\n`-terminated line from an accumulated ASCII
 * buffer, returning the line (WITHOUT the terminator) and the remaining bytes,
 * or null when no complete line is buffered yet.
 *
 * This is the base-channel analogue of the D1 `wiredPacketLength` framing: the
 * SmartDock UART is an unframed serial byte stream, so the client accumulates
 * inbound bytes and pulls out whole lines. Mirrors the `indexOf("\r\n")` split
 * in SmartDockUartListener.java:62-67.
 */
declare function extractBaseLine(buf: Uint8Array): {
    line: string;
    rest: Uint8Array;
} | null;
/** The kinds of base response line we recognise. */
type SmartDockResponseKind = 'version' | 'occupancy' | 'slotWithoutSd' | 'slotWithSd' | 'disconnected' | 'error' | 'boot' | 'unknown';
/** Parsed SmartDock HW/FW version (SmartDockVerInfoDetails.java). */
interface SmartDockVersionInfo {
    hardwareVersion: number;
    firmwareIdentifier: number;
    firmwareVersionMajor: number;
    firmwareVersionMinor: number;
    firmwareVersionInternal: number;
}
/** Parsed active-slot response (SmartDockActiveSlotDetails). */
interface SmartDockActiveSlot {
    /** 1-based slot number, or -1 when disconnected. */
    slot: number;
    connectionType: SmartDockConnectionType;
}
/**
 * Classify a base response line by its leading character
 * (SmartDockUartListener.java:71-296). Used to route a line to the awaiting
 * operation and to discard unrelated / garbage lines (resync discipline).
 */
declare function classifyBaseResponse(line: string): SmartDockResponseKind;
/**
 * Parse a `V,<hw>,<fwId>,<major>,<minor>,<internal>` version line
 * (SmartDockUart.java:796-806). Returns null when malformed (wrong prefix or not
 * exactly 5 comma-separated integers after `V,`).
 */
declare function parseSmartDockVersion(line: string): SmartDockVersionInfo | null;
/**
 * Parse a slot-occupancy line `Q,<map>` (or auto-notify `S,<map>`) into a
 * per-slot boolean array (SmartDockUartListener.java:140-181). Each map char is
 * ASCII `'0'`/`'1'`; index 0 → slot 1, etc. The map length is the base's slot
 * count. Returns null when malformed.
 *
 * NB: the Java `remapSlotsSmartDockToUi` remap for the BASE15U *prototype*
 * board (firmware 1.0.0.≤5) is deliberately NOT applied here — it only affects
 * pre-production hardware. A Base15 on 1.0.1.0 (identifier 1, firmware 0.1.0)
 * needed none (25 Nov 2026); see the README hardware-verify note.
 */
declare function parseSlotOccupancy(line: string): boolean[] | null;
/**
 * Parse an active-slot response line into slot + connection type
 * (SmartDockUart.java:810-869):
 * - `P,NN` → WITHOUT_SD, slot NN
 * - `C,NN` → WITH_SD, slot NN
 * - `C` / `D` → DISCONNECTED, slot -1
 * Returns null when the numeric slot is malformed.
 */
declare function parseActiveSlot(line: string): SmartDockActiveSlot | null;

interface SmartDockClientOptions extends ShimmerClientOptions {
    /**
     * The SmartDock **base control** UART (a `ShimmerTransport` over the base's
     * FTDI serial port carrying the ASCII `SDx$` command channel). **Required** —
     * a SmartDock is only reachable over this wired link, so `connect()` throws
     * without one. The transport should report `capabilities.framed = false`
     * (serial is an unframed byte stream); configure the port per
     * `UART_DOCK_BAUD_RATE` (115200 8N1).
     */
    transport?: ShimmerTransport;
    /**
     * The **per-Shimmer** UART channel (a *separate* FTDI serial port on the
     * SmartDock, onto which the base routes whichever slot is active). Required
     * only for {@link SmartDockClient.identifyDockedShimmer} /
     * {@link SmartDockClient.getDockedShimmerStatus}, which drive the D1
     * `WiredShimmerClient` against the active slot. In the Java driver these are
     * two distinct COM ports (SmartDock.java:226-229). Omit it if you only need
     * dock info / occupancy / slot selection.
     */
    shimmerTransport?: ShimmerTransport;
    /** Timeout overrides (defaults ported from Java; see {@link SMARTDOCK_DEFAULTS}). */
    timeouts?: Partial<{
        /** Normal base-command reply timeout (ms). Default 1000. */
        responseTimeoutMs: number;
        /** Slot-change confirmation timeout (ms). Default 10000. */
        slotChangeTimeoutMs: number;
        /** Post-slot-change settle delay (ms). Default 1500. */
        slotChangeoverDelayMs: number;
        /** Wait after a try that fails before the command is sent again (ms). Default 2000. */
        retryIntervalMs: number;
    }>;
    /**
     * How many times in all a base command is sent while each try fails.
     * Default {@link SMARTDOCK_DEFAULTS.CMD_RETRY_ATTEMPTS} (15), which a base
     * that refuses commands at random needs. A host probing a port that may not
     * be a base at all can pass fewer, at the risk of taking a refusing base for
     * no base.
     */
    commandTries?: number;
}
/** Result of {@link SmartDockClient.getDockInfo}. */
interface SmartDockInfo {
    /** Base family derived from the version response's hardware-version field. */
    hardwareType: SmartDockHardwareType;
    /** Full parsed HW/FW version. */
    firmwareVersion: SmartDockVersionInfo;
    /**
     * Number of slots. Derived from `hardwareType` (base6→6, base15→15). 0 when
     * the hardware version is unrecognised — call {@link SmartDockClient.getSlotOccupancy}
     * to discover the count from the wire in that case.
     */
    slotCount: number;
}
/** One slot's occupancy. */
interface SlotOccupancy {
    /** 1-based slot number. */
    slot: number;
    /** True when a Shimmer is docked in this slot. */
    occupied: boolean;
}
/**
 * Client for a **SmartDock** multi-slot base (Base-6 / Base-15) — phase **D2**
 * of dock support, building on D1's single-device {@link WiredShimmerClient}.
 *
 * A SmartDock exposes two logical channels over (two) FTDI serial ports:
 *   1. a **base control** channel speaking short ASCII `SDx$` commands (this
 *      client), used to read the base version, query per-slot occupancy, and
 *      switch which slot is *active*; and
 *   2. a **per-Shimmer** UART channel onto which the base routes the active
 *      slot, spoken with the D1 binary `$`-header protocol.
 *
 * Multi-slot support is therefore: select a slot on the base channel, then talk
 * to the docked Shimmer on the per-Shimmer channel. This client **composes**
 * (does not duplicate) {@link WiredShimmerClient} for the per-Shimmer half —
 * see {@link identifyDockedShimmer} / {@link getDockedShimmerStatus}.
 *
 * Scope (D2): **READ-ONLY**. Dock info, occupancy, slot select, and per-slot
 * identify/status. NO config writes, NO SD/mass-storage (the `SDC` with-SD
 * connect and `getSDMountDelay` path exist in the Java oracle but are not
 * driven), NO bootloader/flashing.
 *
 * Robustness: the base UART is an unframed byte stream, so — like D1 — this
 * client accumulates inbound bytes and extracts complete `\r\n`-terminated
 * lines ({@link extractBaseLine}); unrecognised / partial lines are ignored,
 * which naturally resyncs after garbage. Per-op timeouts are ported from Java
 * (normal 1000 ms; slot change 10000 ms).
 *
 * A base can refuse commands at random, so a command that is refused (`E`),
 * unanswered, or, for a slot change, answered with another slot is sent again,
 * up to {@link SMARTDOCK_DEFAULTS.CMD_RETRY_ATTEMPTS} (15) tries 2 s apart; see
 * {@link _sendWithRetry}. Each call still ends with one result.
 *
 * Transport injection is mandatory — `connect()` with no base transport throws.
 *
 * @example
 * ```ts
 * const dock = new SmartDockClient({ transport: baseSerial, shimmerTransport: shimmerSerial });
 * await dock.connect();
 * const info = await dock.getDockInfo();       // { hardwareType, firmwareVersion, slotCount }
 * const slots = await dock.getSlotOccupancy(); // [{ slot: 1, occupied: true }, ...]
 * const id = await dock.identifyDockedShimmer(1);   // selects slot 1, then D1 identify()
 * const st = await dock.getDockedShimmerStatus(1);  // selects slot 1, then D1 getStatus()
 * ```
 */
declare class SmartDockClient extends BaseShimmerClient {
    private _injectedTransport;
    private _transport;
    private _notifyUnsub;
    private _disconnectUnsub;
    private _rxBuf;
    private readonly _temps;
    /**
     * Serialization queue: all public operations chain onto this so slot
     * select + per-slot reads run as atomic, non-interleaved units. Concurrent
     * `selectSlot` / `identifyDockedShimmer` / `getDockedShimmerStatus` otherwise
     * race on the shared {@link activeSlot} and single {@link _wired} client,
     * mis-attributing one slot's data to another. See {@link _serialize}.
     */
    private _queue;
    private _shimmerTransport;
    private _wired;
    private _wiredConnected;
    private readonly _responseTimeoutMs;
    private readonly _slotChangeTimeoutMs;
    private readonly _slotChangeoverDelayMs;
    private readonly _retryIntervalMs;
    private readonly _commandTries;
    /** Ends the base command in progress, saying why; it sends nothing more. */
    private readonly _aborts;
    /** The base transport reported a disconnect; cleared by {@link connect}. */
    private _linkLost;
    /** Cached dock info (from the last {@link getDockInfo}). */
    dockInfo: SmartDockInfo | null;
    /** The last active slot confirmed by {@link selectSlot} (1-based; -1 when disconnected). */
    activeSlot: number;
    constructor(opts?: SmartDockClientOptions);
    protected _log(...args: unknown[]): void;
    /**
     * The name the link reported, or `null` when it reported none. Never invented.
     *
     * This client builds no `ObjectCluster` — the dock protocol has no streaming —
     * so unlike the Shimmer3/3R clients there is no second caller needing a
     * non-null identifier, and nothing to trade off against saying so plainly.
     * The old `?? 'SmartDock'` fired on every real connect, because the base UART
     * arrives over a `WebSerialTransport` and Web Serial reports no name at all.
     */
    private _reportedDeviceName;
    /**
     * Open the SmartDock base UART connection. A base transport is REQUIRED
     * (constructor option or this parameter). The per-Shimmer transport (if
     * supplied) is opened lazily on the first docked-Shimmer op.
     */
    connect(transport?: ShimmerTransport): Promise<void>;
    disconnect(): Promise<void>;
    private _handleTransportDisconnect;
    /** End the base command in progress, if any: it rejects, and sends nothing more. */
    private _abortCommands;
    /** Streaming is not part of the SmartDock protocol. */
    startStreaming(): Promise<void>;
    stopStreaming(): Promise<void>;
    /**
     * Read the base HW/FW version and derive its family + slot count. Sends
     * `SDV$` and parses the `V,<hw>,<fwId>,<major>,<minor>,<internal>` reply
     * (SmartDockUart.java:148-157, :796-806).
     */
    getDockInfo(): Promise<SmartDockInfo>;
    private _getDockInfoImpl;
    /**
     * Query which slots are occupied. Sends `SDQ$` and parses the
     * `Q,<map>` bitmap (one ASCII `0`/`1` per slot) into per-slot occupancy
     * (SmartDockUart.java:162-171, SmartDockUartListener.java:140-181). The number
     * of entries is the base's slot count as reported on the wire.
     */
    getSlotOccupancy(): Promise<SlotOccupancy[]>;
    private _getSlotOccupancyImpl;
    /**
     * Select the active slot (WITHOUT SD access — the read path). Sends
     * `SDP,NN$`, awaits the `P,NN` confirmation with the ported ~10 s slot-change
     * timeout, verifies the returned slot matches the request, then waits
     * the ported settle delay (1500 ms) before the per-Shimmer UART is usable
     * (SmartDock.java:674-691). Finally resyncs the per-Shimmer byte stream (the
     * slot re-route may leave stale bytes) — reusing D1's
     * {@link WiredShimmerClient.resyncStream}.
     *
     * An answer naming another slot fails that try, and the command is sent
     * again: it may be a late answer to an earlier command. Only after the last
     * try does the call fail (`DOCK_CMD_ERR_FAIL_SET`, as the Java does at once,
     * SmartDockUart.java:233-241), and then {@link activeSlot} is what that last
     * answer named.
     *
     * @param slotNumber 1-based slot (1..slotCount).
     */
    selectSlot(slotNumber: number): Promise<void>;
    /** Disconnect all slots (`SDD$`); no slot is active afterwards. */
    disconnectAllSlots(): Promise<void>;
    private _disconnectAllSlotsImpl;
    private _selectSlotInternal;
    /**
     * Select `slotNumber`, then read the docked Shimmer's identity by delegating
     * to the D1 {@link WiredShimmerClient.identify} over the per-Shimmer UART. The
     * per-Shimmer protocol (MAC/HW/FW/expansion) is NOT re-implemented here.
     */
    identifyDockedShimmer(slotNumber: number): Promise<WiredIdentity>;
    /**
     * Select `slotNumber`, then read the docked Shimmer's battery/charging status
     * by delegating to the D1 {@link WiredShimmerClient.getStatus}.
     */
    getDockedShimmerStatus(slotNumber: number): Promise<WiredBatteryStatus>;
    /**
     * Select `slotNumber`, then read + decode the docked Shimmer's InfoMem
     * configuration (configure-while-docked, phase P2). Slot-select and the
     * per-Shimmer identify + InfoMem read run as one atomic unit under this
     * client's queue, so concurrent calls for different slots cannot interleave.
     * The docked device is (re)identified after the slot change to resolve the
     * correct InfoMem byte layout for that slot.
     */
    readInfoMemConfig(slotNumber: number): Promise<InfoMemDeviceConfig>;
    /**
     * Select `slotNumber`, then encode + write a configuration to the docked
     * Shimmer's InfoMem, atomically. See
     * {@link WiredShimmerClient.writeInfoMemConfig} for the device-write, RTC
     * (`opts.setRtc`, default true) and verify semantics.
     */
    writeInfoMemConfig(slotNumber: number, config: InfoMemDeviceConfig, opts?: {
        verify?: boolean;
        setRtc?: boolean;
    }): Promise<{
        verified: boolean | null;
    }>;
    /** Lazily build + connect the composed D1 client over the per-Shimmer transport. */
    private _ensureWired;
    /**
     * Send a query (`SDV$`, `SDQ$`) and await its answer of `kind`. A malformed
     * answer ends the call; the caller says why.
     */
    private _command;
    /**
     * Send a slot change, or `SDD$` (`slot` -1), and await the answer naming
     * `slot` (-1: none). An answer naming another slot fails that try. If the
     * last try's does, the call fails, and {@link activeSlot} is what it named:
     * only the last try's answer is taken as what the base routes.
     */
    private _changeSlot;
    /**
     * Write `cmdBytes` and await the base's answer of one of `kinds` that
     * `judge` takes, sending the command again while it is refused or
     * unanswered. A base can refuse commands at random: it loses bytes that
     * arrive while its main loop is busy (see
     * {@link SMARTDOCK_DEFAULTS.CMD_RETRY_ATTEMPTS}). So:
     *
     * - The command is sent up to `commandTries` (15) times, `retryIntervalMs`
     *   (2 s) after each try that fails.
     * - A try fails on an `E`, on no answer within `timeoutMs`, or on an answer
     *   `judge` calls `otherSlot`. That answer may be a late one to an earlier
     *   command, so it is not taken.
     * - An answer `judge` takes that arrives between tries is still taken, and
     *   the command is not sent again. Anything else between tries, an `E`
     *   included, is dropped: it is not this try's.
     * - A `malformed` answer to a try in flight ends the call at once, with that
     *   line; the caller says why. It is not a refusal.
     * - Lines of other kinds (garbage, partial lines) are ignored: the resync
     *   discipline.
     * - The call ends with one result: the answer, or the last try's failure.
     *   It also ends, sending nothing more, when the link is lost or
     *   {@link disconnect} is called.
     *
     * The rule is the one that got every command through on a Base6 refusing
     * them at random (24 Nov 2026), sent from the HIL harness. This client ran
     * it from Node on 25 Nov 2026, at commit afc58f6, on that Base6 and on a
     * Base15 (both firmware 0.1.0), three runs on each: getDockInfo,
     * getSlotOccupancy, an identify, status and InfoMem read of each docked
     * Shimmer3 (four on the Base6; six on the Base15, slots 14 and 15
     * included), and disconnectAllSlots, all passing. In each run the first try
     * of `SDQ$`, `SDP,01$` and `SDD$` was cut short a byte and refused with
     * `E`, and the first `SDV$` was sent without its `$` and left unanswered;
     * each was taken on try 2.
     *
     * HARDWARE-VERIFY: not yet seen on a base: two or more failed tries in a
     * row, and `SDC,NN$` (a select with the SD card).
     */
    private _sendWithRetry;
    private _delay;
    /**
     * Run `fn` after every previously-queued operation has settled, so all public
     * operations execute strictly one-at-a-time (see {@link _queue}). The queue
     * never rejects — a failed op does not poison later ones — while the caller
     * still receives `fn`'s own resolution/rejection.
     */
    private _serialize;
    private _handleNotify;
    private _drain;
    private _onTemp;
    private _offTemp;
    private _emitTemp;
}

/**
 * The unit vocabulary emitted on {@link SensorField.unit}.
 *
 * These are the Java driver's exact strings (`Configuration.java:117-176`,
 * `CHANNEL_UNITS`), and they are exact on purpose: a recording made by this SDK
 * and one made by Consensys describe the same signal with the same word, so a
 * script that reads a units row does not have to know which tool wrote the
 * file. That is also why the long spellings survive here — `'Degrees Celsius'`
 * rather than `'°C'`, `'m/(s^2)'` rather than `'m/s²'`. A user interface is
 * free to render something prettier (the demo pages do); the recorded string is
 * the interchange format, and it stays ASCII so a CSV cannot depend on the
 * reader's encoding.
 *
 * Two entries deviate from Java, both deliberately:
 *
 * - `TICKS` is lowercase where Java writes `'Ticks'`. This SDK has emitted
 *   `'ticks'` on the timestamp channel since the first release, the demo pages
 *   and their tests hard-code it, and the capitalisation carries no
 *   information.
 * - Java has no name for "this value is raw ADC counts". It writes
 *   `NO_UNITS = 'no_units'` there, and so does this SDK — see {@link NO_UNITS}
 *   for why a raw field carries that rather than `null`.
 */
declare const CHANNEL_UNITS: Readonly<{
    /**
     * A value with no unit: raw ADC counts, a range code, a register readback.
     *
     * Raw fields carry this string rather than `null` because a units row with an
     * empty cell reads as "the unit was not recorded", where this reads as "there
     * is no unit" — and those are different facts about a column. Java makes the
     * same distinction with the same word.
     */
    readonly NO_UNITS: "no_units";
    /** The 32768 Hz sample counter. Lowercase — see the module docblock. */
    readonly TICKS: "ticks";
    /** Milliseconds. Used for a calibrated timestamp and a real-world time. */
    readonly MILLISECONDS: "ms";
    readonly MILLIVOLTS: "mV";
    readonly KOHMS: "kOhms";
    /** Microsiemens. Java's `U_SIEMENS`; this SDK previously said `'uSiemens'`. */
    readonly MICRO_SIEMENS: "uS";
    readonly KPASCAL: "kPa";
    /** Java's `DEGREES_CELSIUS`, spelled out. */
    readonly DEGREES_CELSIUS: "Degrees Celsius";
    /** Java's `DEGREES_CELSIUS_SHORT`. For a UI label, never for a recording. */
    readonly DEGREES_CELSIUS_SHORT: "°C";
    readonly PERCENT: "%";
    /** Acceleration. Java's `METER_PER_SECOND_SQUARE` / `ACCEL_CAL_UNIT`. */
    readonly ACCEL: "m/(s^2)";
    /** Angular rate. Java's `DEGREES_PER_SECOND` / `GYRO_CAL_UNIT`. */
    readonly GYRO: "deg/s";
    /**
     * Magnetic flux in the magnetometer's own units. Java's `LOCAL_FLUX` /
     * `MAG_CAL_UNIT` — the kinematic block's sensitivity is in LSB/Gauss on some
     * parts and LSB/gauss-equivalent on others, and the driver has never claimed
     * more precision than "local flux" for the result.
     */
    readonly MAG: "local_flux";
    /** Microtesla. What the Verisense decoders emit for their magnetometer. */
    readonly MICRO_TESLA: "uT";
    /**
     * A-weighted sound pressure level, in decibels: the Shimmer3R sound-level
     * channel's unit, and nominal (`devices/audio/soundLevel.ts`).
     */
    readonly DECIBELS_A: "dB(A)";
}>;
/** One of the {@link CHANNEL_UNITS} strings. */
type ChannelUnit = (typeof CHANNEL_UNITS)[keyof typeof CHANNEL_UNITS];

/**
 * GSR: one raw ADC word → skin resistance, conductance, and the range that
 * produced them.
 *
 * The maths already lived in `devices/shimmer3r/calibration.ts`; what lived in
 * three places was the *sequence* around it — mask off the range bits, resolve
 * auto-range from the sample, apply the range-3 floor, clamp, invert. Both
 * streaming clients and the SD-log decoder each had their own copy, and they
 * had begun to drift. This is that sequence, once.
 *
 * Ported from `SensorGSR.processDataCustom` (:326-358) and
 * `nudgeGsrResistance` (:415-421).
 */

/** `'GSR_RESISTANCE'` — skin resistance in kΩ, Java's `GSR_RESISTANCE`. */
declare const GSR_RESISTANCE_NAME = "GSR_RESISTANCE";
/**
 * `'GSR_RANGE'` — which of the four feedback resistors produced this sample.
 *
 * Worth recording rather than inferring: on auto-range the firmware reports it
 * per sample in the top two bits, it changes mid-recording, and a step in the
 * conductance trace at a range boundary is a switching artefact rather than a
 * physiological event (`SHIMMER3_GSR_AUTORANGE.md` §4).
 */
declare const GSR_RANGE_NAME = "GSR_RANGE";
/** What one GSR sample resolves to. */
interface CalibratedGsr {
    /** The resistor actually in circuit for this sample, 0-3. */
    range: number;
    /**
     * Skin resistance in kΩ, clamped to what the range can measure. An open
     * circuit decodes as range 3 at its limit on every range, about 4.5 GΩ before
     * a fixed range clamps it to the top of its window.
     */
    resistanceKOhms: number;
    /** Skin conductance in µS. */
    conductanceUSiemens: number;
}
/**
 * Resolve the range for one sample.
 *
 * A configured range of 0-3 is used as-is. Range 4 is auto, and then the
 * firmware puts the resistor it chose in bits 14-15 of the sample itself, so it
 * has to be read per sample and not once per trial
 * (`SHIMMER3_STREAMING_DATA_FORMAT.md` §8, rule 7).
 */
declare function gsrRangeForSample(rawSample: number, gsrRangeSetting: number): number;
/**
 * Calibrate one raw GSR word.
 *
 * @param rawSample        The 16-bit `GSR` channel value, range bits included.
 * @param gsrRangeSetting  The configured range: 0-3 fixed, 4 auto.
 */
declare function calibrateGsrSample(rawSample: number, gsrRangeSetting: number): CalibratedGsr;
/**
 * Add the calibrated GSR fields to a decoded frame, if it carries a GSR
 * channel. No-op otherwise.
 *
 * Three fields, because they answer different questions and two of them cannot
 * be recovered from the third alone: conductance under the channel's own name
 * (what a host plots, and what this SDK has always emitted there), resistance
 * because that is what the amplifier measures and what some analyses want, and
 * the range because on auto-range it changes underneath the data.
 */
declare function calibrateGsrChannel(oc: ObjectCluster, gsrRangeSetting: number): void;

/**
 * Calibration-domain sensor ids, and the mapping from a calibration dump's
 * records onto this SDK's inertial channel groups.
 *
 * The ids are the firmware's own `SC_SENSOR_*`
 * (`log-and-stream-common/Calibration/shimmer_calibration.h:99-116`). They are
 * **not** the SDK's Verisense `CalibSensorId`, which disagrees on two values:
 * there 40 is an LSM6DS3 accelerometer and 41 an LSM6DS3 gyroscope, where
 * Shimmer3R firmware uses 40 for the ADXL371 high-g accelerometer and 41 for
 * the LIS3MDL alternative magnetometer. Reading a Shimmer3R dump through the
 * Verisense table mislabels two of its six sensors, so the two tables stay
 * separate and this one is named for the firmware it came from.
 */

/**
 * `SC_SENSOR_*` from the firmware. The Shimmer3 and Shimmer3R sets are in
 * mutually exclusive `#if` blocks there; both are listed here because one host
 * talks to both platforms and a dump carries its own hardware id.
 */
declare const SC_SENSOR: Readonly<{
    readonly ANALOG_ACCEL: 2;
    readonly MPU9X50_GYRO: 30;
    readonly LSM303_ACCEL: 31;
    readonly LSM303_MAG: 32;
    readonly MPU9X50_ACCEL: 33;
    readonly MPU9X50_MAG: 34;
    readonly BMP180_PRESSURE: 36;
    readonly LSM6DSV_ACCEL: 37;
    readonly LSM6DSV_GYRO: 38;
    readonly LIS2DW12_ACCEL: 39;
    readonly ADXL371_ACCEL: 40;
    readonly LIS3MDL_MAG: 41;
    readonly LIS2MDL_MAG: 42;
    readonly BMP390_PRESSURE: 43;
    readonly BMP581_PRESSURE: 44;
    readonly HOST_ECG: 100;
    readonly ALL: 255;
}>;
/** Human-readable name per id, for a log line or a card title. */
declare const SC_SENSOR_NAMES: Readonly<Record<number, string>>;
/**
 * Which `SC_SENSOR_*` id carries each channel group's calibration, per family.
 *
 * A Shimmer3 has no high-g accelerometer and no second magnetometer, so those
 * two groups are absent from both Shimmer3 rows — a dump from one cannot carry
 * them, and inventing an id would make a lookup succeed against the wrong
 * record.
 */
declare const CALIB_SENSOR_ID_BY_GROUP: Readonly<Record<ImuFamily, Readonly<Partial<Record<InertialGroup, number>>>>>;
/** The dump sensor id for one group, or `undefined` if that family lacks it. */
declare function calibSensorIdForGroup(family: ImuFamily, group: InertialGroup): number | undefined;
/** The group a dump sensor id belongs to, or `null` for one that is not inertial. */
declare function groupForCalibSensorId(family: ImuFamily, sensorId: number): InertialGroup | null;
/** Per group, the calibration this dump holds for each range it covers. */
type DumpCalibrationsByGroup = Partial<Record<InertialGroup, Record<number, KinematicCalibration>>>;
/**
 * Pull every usable inertial calibration out of a parsed dump, keyed by group
 * and then by hardware range.
 *
 * Keyed by range rather than flattened to "the current one" because the dump
 * carries ranges that are not currently selected — that is most of the point of
 * it — and the selected range changes while a host is connected. A caller keeps
 * this and re-selects from it whenever a range setter runs.
 *
 * Records this SDK cannot use are dropped rather than guessed at: a sensor id
 * that is not an inertial group (a pressure coefficient block, say), and a
 * block that holds nothing — all `0xFF` or all `0x00`, which
 * {@link parseKinematicCalibBlock} answers `null` for. Dropping the latter is
 * what keeps a factory default in force instead of calibrating against zeros.
 */
declare function selectDumpCalibrations(dump: CalibDump, family: ImuFamily): DumpCalibrationsByGroup;

/**
 * Which sensors can be enabled together, which need the expansion rail, and
 * which need a particular board.
 *
 * A Shimmer3 or Shimmer3R has more sensors than it has ADC inputs, so some
 * combinations are impossible. The firmware silently corrects a few of them and
 * says nothing about the rest, which leaves a host in an awkward position: a
 * configuration it wrote and read back unchanged can still not be the one in
 * force, and a channel can stream a well-formed packet of nothing.
 *
 * This module is the host-side rule set that closes that gap. It is pure — no
 * transport, no device state — so a configuration editor can consult it against
 * an image it has not written yet, which is the whole point: telling somebody
 * before they press Apply beats correcting them afterwards.
 *
 * **Two kinds of rule, and the difference matters to a user.**
 *
 * `enforcedBy: 'firmware'` means the device will make this change itself at its
 * next configuration write, whatever the host sends —
 * `ShimConfig_checkAndCorrectConfig` (`Configuration/shimmer_config.c`, the
 * GSR/bridge-amp/ExG-versus-internal-ADC block). A host that reports these is
 * predicting the device, not overruling it.
 *
 * `enforcedBy: 'host'` means the firmware will accept the combination and
 * stream it, and it still cannot work — most often because the two sensors are
 * on different expansion boards and only one board can be fitted. These come
 * from the Java driver's `SensorDetailsRef.mListOfSensorIdsConflicting`, which
 * is what Consensys enforces in its own editor.
 *
 * **Those lists are easy to look for and not find.** Almost every Shimmer3
 * entry passes its list as argument 5 of the eight-argument `SensorDetailsRef`
 * constructor (`driverUtilities/SensorDetailsRef.java:122-140`) rather than
 * assigning the field, so a search for `mListOfSensorIdsConflicting =` turns up
 * the Shimmer2 block (`driver/Configuration.java:337-380`) and little else.
 * Read the constructor calls: `sensors/SensorGSR.java:139-167` names both
 * internal ADC channels, the bridge amplifier and the host ExG modes, and
 * `sensors/SensorBridgeAmp.java:97-121` names GSR back.
 *
 * Two details of those lists are worth knowing, because they explain what this
 * table does and does not say. The ExG conflicts are listed as the **host
 * algorithm** ids (`HOST_ECG`, `HOST_EMG`, `HOST_EXG_TEST` and the rest) and
 * the four raw ExG bit ids sit commented out beside them, so Java expresses
 * "GSR cannot be used with ExG" at the level of a chosen ExG mode — which is
 * exactly what `'EXG'` is here. And Java's per-channel lists are asymmetric
 * where a derived channel is involved (PPG, the resistance amplifier, skin
 * temperature); this SDK models none of those, so its table is symmetric.
 *
 * **One firmware rule is deliberately absent.** `checkAndCorrectConfig` also
 * clears a chip's 16-bit ExG flag when its 24-bit flag is set
 * (`Configuration/shimmer_config.c:839-848`). That is a sample width, not a
 * pair of sensors, and `'EXG'` covers all four bits at once here — so it cannot
 * be expressed as a conflict and is not one. A host picks a width when it picks
 * a preset; `exgResolutionFromSensors` in `devices/exg/` reads back which one a
 * bitmap holds.
 *
 * **On required sensors.** There are none in the enabled-bitmap sense.
 * `mListOfSensorIdsRequired` is declared on every `SensorDetailsRef`
 * (`driverUtilities/SensorDetailsRef.java:34`) and populated nowhere in the
 * Java driver, so the code that reads it (`ShimmerDevice.java:2365`,
 * `:2519-2536`) never does anything. The real dependencies are the expansion
 * rail (below), the firmware's own skin-temperature and resistance-amplifier
 * rule — which forces an internal ADC channel on, and concerns derived channels
 * this SDK does not model — and the algorithm layer, which does not exist here.
 * Saying so is more use to a host than inventing a requirement.
 */

/**
 * A sensor these rules talk about.
 *
 * Everything is a {@link SensorBitmapShimmer3} key except `'EXG'`, which stands
 * for the ExG front end as a whole. The four ExG bits select a chip and a
 * sample width rather than a sensor, no combination of them is a different
 * *sensor*, and every conflict applies to all four alike — so a host chooses an
 * ExG mode and this module talks about that.
 */
type SensorRuleKey = SensorBitmapShimmer3Key | 'EXG';
/** Any ExG bit set means the ExG front end is enabled. */
declare const EXG_ANY_MASK: number;
/** The bitmap mask for one rule key; 0 for `'EXG'`, which owns no single bit. */
declare function sensorRuleMask(key: SensorRuleKey): number;
interface ConflictPair {
    a: SensorRuleKey;
    b: SensorRuleKey;
    /** True when the firmware corrects this itself at its next config write. */
    firmware: boolean;
    /** What the two share, for the message a host shows. */
    shares: string;
}
/** Conflicts for one key, resolved from the symmetric pair table. */
declare function sensorConflicts(key: SensorRuleKey): ReadonlyArray<{
    key: SensorRuleKey;
    firmware: boolean;
    shares: string;
}>;
/** The whole pair table, for a host that wants to render it. */
declare const SENSOR_RULE_CONFLICTS: readonly ConflictPair[];
/** Whether this sensor needs the expansion rail. */
declare function requiresExpansionPower(key: SensorRuleKey): boolean;
/**
 * SR board codes these rules refer to (`ShimmerVerDetails.java:113-126`, the
 * same codes `devices/identity.ts` names).
 */
declare const SR_BOARD: Readonly<{
    BRIDGE_AMP: 8;
    BRIDGE_AMP_UNIFIED: 49;
    GSR: 14;
    GSR_UNIFIED: 48;
    EXG: 37;
    EXG_UNIFIED: 47;
    PROTO3_MINI: 36;
    PROTO3_DELUXE: 38;
    IMU: 31;
}>;
/** How firmly a hardware rule should be applied. */
type SensorGate = 'block' | 'warn';
/** The configuration these rules are evaluated against. */
interface SensorRuleState {
    /** The 24-bit enabled-sensor bitmap. */
    enabledSensors: number;
    /**
     * The host's ExG mode selection, where it has one: `'off'`, or any other
     * string for an ExG preset. Optional — with it absent the ExG front end
     * counts as enabled when any of its bitmap bits is set.
     */
    exgMode?: string | null;
    /** The expansion-power bit, or `null` when the host does not know it. */
    expPower?: 0 | 1 | null;
    /** The platform, or `null` when the device has not said. */
    generation?: ShimmerGeneration | null;
    /** The fitted board's SR id, or `null` when unknown or unreadable. */
    boardId?: number | null;
}
/** One change a rule made, or would make. */
interface SensorRuleChange {
    /** The sensor that moved, or `'expPower'` for the rail. */
    key: SensorRuleKey | 'expPower';
    from: number;
    to: number;
    /** A sentence a host can show as-is. */
    reason: string;
}
/** Something about this configuration that cannot work. */
interface SensorRuleViolation {
    kind: 'conflict' | 'expPower' | 'hardware' | 'generation';
    /** The sensors involved. */
    sensors: SensorRuleKey[];
    enforcedBy: 'firmware' | 'host';
    /** A sentence a host can show as-is. */
    message: string;
}
/** What {@link checkSensorRules} found. */
interface SensorRuleCheck {
    violations: SensorRuleViolation[];
    /** The nearest configuration that breaks no rule. */
    derivations: {
        enabledSensors: number;
        expPower: 0 | 1 | null;
        exgOff: boolean;
    };
    /** How to get from the given state to {@link derivations}. */
    changes: SensorRuleChange[];
}
/** What {@link applySensorToggle} produced. */
interface SensorToggleResult {
    enabledSensors: number;
    expPower: 0 | 1 | null;
    /** True when the ExG front end was turned off, so a host resets its mode control. */
    exgOff: boolean;
    /**
     * Whether the ExG front end is on after this toggle.
     *
     * Feed it back as {@link SensorRuleState.exgMode} on the next call. It is not
     * derivable from `enabledSensors`, because `'EXG'` owns no single bit: a host
     * ORs in the width bits its chosen preset needs, and until it does, an ExG
     * that this call turned on is invisible in the bitmap. Without it a caller
     * that toggles and then validates gets `expPower` derived on by the toggle
     * and derived straight back off by {@link checkSensorRules}, which would
     * read the rail off the bits and find none set.
     */
    exgOn: boolean;
    changes: SensorRuleChange[];
}
/** Whether a sensor can be offered at all, given the hardware. */
interface SensorAvailability {
    available: boolean;
    gate: SensorGate | null;
    reason: string | null;
}
/** Everything known about one sensor's rules, for a tooltip. */
interface SensorRuleDescription {
    key: SensorRuleKey;
    label: string;
    bit: number;
    conflicts: ReadonlyArray<{
        key: SensorRuleKey;
        firmware: boolean;
    }>;
    requiresExpPower: boolean;
    boards: readonly number[] | null;
    generations: readonly ShimmerGeneration[] | null;
    /** A few lines of prose, ready to be a `title` attribute. */
    text: string;
}
/**
 * A sensor's name, in the vocabulary of the generation in play.
 *
 * The ADC lines are the reason this takes a generation: the same bit is
 * "Internal ADC A1" on a Shimmer3 and "Internal ADC A3" on a Shimmer3R, and a
 * message naming the wrong one sends a user looking at the wrong pin.
 */
declare function sensorRuleLabel(key: SensorRuleKey, generation?: ShimmerGeneration | null): string;
/**
 * The expansion-power bit this configuration should carry.
 *
 * Port of `ShimmerDevice.checkIfInternalExpBrdPowerIsNeeded` (:2279-2298): on
 * if any enabled sensor needs the rail; otherwise off, **unless** an internal
 * ADC channel is enabled, in which case it is left as it was. That last clause
 * is deliberate in the Java driver — the internal ADC lines can be wired to
 * something that needs power without the driver knowing — so `null` in means
 * `null` out.
 */
declare function deriveExpPower(enabledSensors: number, exgOn: boolean, current: 0 | 1 | null | undefined): 0 | 1 | null;
/**
 * Whether a sensor can be offered, given what is known about the hardware.
 *
 * `available: false` with `gate: 'block'` means a host should refuse the choice
 * — but only for a sensor that is currently OFF. A host must always be able to
 * turn off something that is on, whatever the board says, or a configuration
 * read from a device cannot be corrected.
 */
declare function sensorAvailability(key: SensorRuleKey, state: SensorRuleState): SensorAvailability;
/** Everything known about one sensor's rules, for a tooltip. */
declare function describeSensorRules(key: SensorRuleKey, generation?: ShimmerGeneration | null): SensorRuleDescription;
/**
 * Enable or disable one sensor, correcting whatever that breaks.
 *
 * **The newest choice wins**, which is `ShimmerDevice.sensorMapConflictCheckandCorrect`
 * (:2497-2516): every sensor conflicting with the one just enabled is turned
 * off, unconditionally. There is no "refuse the edit" path in the Java driver
 * and there is none here — a user who ticks a box expects the box to tick, and
 * being told what else changed is friendlier than being told no.
 *
 * The expansion rail follows, by {@link deriveExpPower}.
 *
 * @returns the corrected bitmap, the derived rail, and a sentence per change.
 */
declare function applySensorToggle(state: SensorRuleState, key: SensorRuleKey, enabled: boolean): SensorToggleResult;
/**
 * Check a configuration against every rule, and say what the nearest working
 * one would be.
 *
 * Idempotent: checking {@link SensorRuleCheck.derivations} produces no
 * violations.
 */
declare function checkSensorRules(state: SensorRuleState): SensorRuleCheck;

/**
 * Constants for the Shimmer3 / Shimmer3R binary SD-log file format.
 *
 * Ported from the Shimmer Java driver:
 *   com.shimmerresearch.binaryfile.ShimmerSDLog (header layout + read loop)
 *   com.shimmerresearch.driver.ShimmerObject.SDLogHeader (sensor bitmasks)
 *   com.shimmerresearch.driverUtilities.ShimmerVerDetails (HW_ID / FW_ID)
 */
/** Shimmer hardware identifiers (ShimmerVerDetails.HW_ID). */
declare const SDLOG_HW_ID: Readonly<{
    readonly SHIMMER_3: 3;
    readonly SHIMMER_3R: 10;
}>;
/** Firmware identifiers (ShimmerVerDetails.FW_ID). */
declare const SDLOG_FW_ID: Readonly<{
    readonly BTSTREAM: 1;
    readonly SDLOG: 2;
    readonly LOGANDSTREAM: 3;
    readonly GQ_BLE: 5;
    readonly GQ_802154: 9;
    readonly STROKARE: 15;
}>;
/** SD-log header lengths in bytes, keyed by generation. */
declare const SDLOG_HEADER_LENGTH: Readonly<{
    /** SDLog v0.5.x (unsupported — rejected with LEGACY_UNSUPPORTED). */
    readonly LEGACY: 178;
    /** Modern Shimmer3 (SDLog >= 0.8.69, LogAndStream >= 0.5.0). */
    readonly SHIMMER3: 256;
    /** Shimmer3R. */
    readonly SHIMMER3R: 384;
}>;
/** The 32 kHz sampling/RTC clock frequency shared by Shimmer3 and Shimmer3R. */
declare const SDLOG_CLOCK_FREQ = 32768;
/**
 * Length in bytes of the sync timestamp-offset field prefixed to the first
 * sample of each 512-byte block when "sync when logging" is enabled
 * (ShimmerObject.OFFSET_LENGTH — always 9 for modern firmware; the 5-byte
 * variant only exists on legacy SDLog 0.5.x, which is out of scope).
 */
declare const SDLOG_SYNC_OFFSET_LENGTH = 9;
/** SD sector size used for the sync-when-logging block framing. */
declare const SDLOG_SYNC_BLOCK_LENGTH = 512;
/**
 * Enabled-sensor bitmasks as stored in SD-log header bytes 3-7 (40-bit,
 * LSB-first). Ported verbatim from ShimmerObject.SDLogHeader (values > 2^31
 * are plain numbers — always test them with {@link hasSensorBit}, never with
 * 32-bit bitwise operators).
 */
declare const SDLogHeaderBitmask: Readonly<{
    readonly ACCEL_LN: number;
    readonly GYRO: number;
    readonly MAG: number;
    readonly EXG1_24BIT: number;
    readonly EXG2_24BIT: number;
    readonly GSR: number;
    readonly EXT_EXP_A7: number;
    readonly EXT_EXP_A6: number;
    readonly BRIDGE_AMP: number;
    readonly ECG_TO_HR_FW: number;
    readonly BATTERY: number;
    readonly ACCEL_WR: number;
    readonly EXT_EXP_A15: number;
    readonly INT_EXP_A1: number;
    readonly INT_EXP_A12: number;
    readonly INT_EXP_A13: number;
    readonly INT_EXP_A14: number;
    readonly ACCEL_MPU: number;
    readonly MAG_MPU: number;
    readonly EXG1_16BIT: number;
    readonly EXG2_16BIT: number;
    readonly BMPX80: number;
    readonly MPL_TEMPERATURE: number;
    readonly MPL_QUAT_6DOF: number;
    readonly MPL_QUAT_9DOF: number;
    readonly MPL_EULER_6DOF: number;
    readonly MPL_EULER_9DOF: number;
    readonly MPL_HEADING: number;
    readonly MPL_PEDOMETER: number;
    readonly MPL_TAP: number;
    readonly MPL_MOTION_ORIENT: number;
    readonly GYRO_MPU_MPL: number;
    readonly ACCEL_MPU_MPL: number;
    readonly MAG_MPU_MPL: number;
    readonly MPL_QUAT_6DOF_RAW: number;
}>;
/**
 * Test a bit in the (up to 40-bit) enabled-sensors value. JavaScript bitwise
 * operators truncate to 32 bits, so masks >= 2^31 must be tested arithmetically.
 */
declare function hasSensorBit(enabledSensors: number, mask: number): boolean;

/**
 * Public types for the Shimmer3 / Shimmer3R binary SD-log decoder.
 */

/**
 * The pressure part an SD-log header records (byte 224, DEV-1123): a known
 * part, `'unknown'` for an id this SDK does not recognise, or `'none'` when
 * the firmware found no pressure sensor fitted.
 */
type SdLogPressureSensor = PressureSensorKind | 'unknown' | 'none';
/** One decoded channel within an SD-log data packet. */
interface SdLogChannel {
    /** Signal name, following the SDK's streaming channel naming where a streaming equivalent exists. */
    name: string;
    /** Unit of the emitted value, or null when the value is uncalibrated/raw. */
    unit: string | null;
    /** True when the SDK applies calibration to this channel's values. */
    calibrated: boolean;
}
/** Raw calibration parameter blocks copied verbatim from the SD-log header. */
interface SdLogCalibrationBytes {
    /** Wide-range (digital) accelerometer block — header offset 76, 21 bytes. */
    wrAccel: Uint8Array;
    /** Gyroscope block — header offset 97, 21 bytes. */
    gyro: Uint8Array;
    /** Magnetometer block — header offset 118, 21 bytes. */
    mag: Uint8Array;
    /** Low-noise (analog) accelerometer block — header offset 139, 21 bytes. */
    lnAccel: Uint8Array;
    /**
     * Pressure/temperature block — header offset 160, 22 bytes, plus header
     * bytes 222-223 appended (24 bytes total) when the device carries a
     * BMP280/BMP390 (new-IMU boards and every Shimmer3R). A BMP581 has no trim
     * block and the firmware leaves this region unwritten (0xFF) for one.
     */
    pressure: Uint8Array;
    /** Shimmer3R alternative (high-g) accel block — header offset 256, 21 bytes. */
    altAccel?: Uint8Array;
    /** Shimmer3R alternative magnetometer block — header offset 285, 21 bytes. */
    altMag?: Uint8Array;
}
/** Expansion-board identity from SD-log header bytes 214-216 (when present). */
interface SdLogExpansionBoard {
    id: number;
    rev: number;
    revSpecial: number;
}
/** Parsed SD-log file header. */
interface SdLogHeader {
    hardwareVersion: number;
    firmwareId: number;
    firmwareVersion: {
        major: number;
        minor: number;
        internal: number;
    };
    samplingRateHz: number;
    macAddress: string;
    /** 40-bit enabled-sensors value (header bytes 3-7, after firmware-specific masking). */
    enabledSensors: number;
    /**
     * Derived-sensors value (header bytes 40-42, plus 217-221 on newer
     * firmware). Exact only through byte 219 / bit 47 — bytes 220-221 reach
     * bit 56, beyond a JS number's 2^53 exact-integer range. For full fidelity
     * above bit 52 use {@link derivedSensorsBig}.
     */
    derivedSensors: number;
    /**
     * Full-fidelity derived-sensors value as a BigInt (Java uses a `long`),
     * carrying all 8 bytes exactly. Prefer this when testing bits at or above
     * byte 220 (bit 56).
     */
    derivedSensorsBig: bigint;
    /**
     * TCXO (temperature-compensated crystal oscillator) flag — SD header
     * byte 17 bit 4. Affects only the wall-clock (RTC) tick→ms conversion.
     */
    tcxo: boolean;
    /** Config time — Unix seconds, header bytes 52-55 MSB-first. */
    configTime: number;
    /** RTC difference in 32.768 kHz ticks — header bytes 44-51, signed 64-bit MSB-first. */
    rtcDifferenceTicks: bigint;
    /** Initial timestamp in ticks — header bytes 251-255 (non-sequential packing). */
    initialTimestampTicks: number;
    trial: {
        id: number;
        numShimmers: number;
        syncWhenLogging: boolean;
        masterShimmer: boolean;
        buttonStart: boolean;
    };
    headerLengthBytes: number;
    timestampBytes: 2 | 3;
    /**
     * Bytes per data packet: timestamp + all enabled channels. The 9-byte sync
     * timestamp-offset field prefixed to the first packet of each 512-byte
     * block (when trial.syncWhenLogging is set) is NOT included — the decoder
     * strips it transparently.
     */
    packetSizeBytes: number;
    /** Decoded channel list, in on-disk packet order (timestamp excluded). */
    channels: SdLogChannel[];
    /** Raw calibration blocks from the header, kept for future calibrated decoding. */
    calibrationBytes: SdLogCalibrationBytes;
    /** GSR hardware range setting from the header (0-3 fixed, 4 = auto). */
    gsrRange: number;
    /**
     * Raw 10-byte ADS1292R chip-1 (ExG1) register bank, from SD header bytes
     * 56-65 (ShimmerSDLog.java:253 Shimmer3R, :323 Shimmer3). Decode it with
     * `decodeExgRegisters`, or identify the whole-device preset with
     * `detectExgPreset(exg1, exg2)`. All-zero on a non-ExG device.
     */
    exg1: Uint8Array;
    /** Raw 10-byte ADS1292R chip-2 (ExG2) register bank, from header bytes 66-75. */
    exg2: Uint8Array;
    /** Expansion-board identity, when the firmware stores it in the header. */
    expansionBoard: SdLogExpansionBoard | null;
    /**
     * Inertial-sensor hardware ranges decoded from the SD config setup bytes,
     * used to select the correct default calibration when the header carries no
     * per-device calibration block for a channel group. Values are the raw
     * config-value indices (see the per-sensor range tables in the Java driver).
     */
    imuRanges: SdLogImuRanges;
    /**
     * Per-group inertial calibration metadata, one entry per calibrated channel
     * group present in this file. Additive: absent groups (or non-inertial
     * files) yield an empty array.
     */
    calibration: SdLogChannelCalibrationInfo[];
    /**
     * The pressure part header byte 224 records, or null when the header does
     * not record one: SDLog firmware, LogAndStream older than v1.01.006 on a
     * Shimmer3 or v1.01.018 on a Shimmer3R, or the byte left at 0xFF. When null,
     * the part is inferred from the expansion-board revision (Shimmer3) or SR
     * number (Shimmer3R), as before the field existed.
     *
     * When set it decides the pressure channels, even against that inference:
     * a BMP581 pair on a Shimmer3R is emitted calibrated (kPa, °C), every other
     * part's pair raw. `'unknown'`, and `'none'` with pressure channels
     * nonetheless enabled, yield raw, part-neutral `PRESSURE`/`TEMPERATURE`
     * channels and an entry in {@link warnings}.
     */
    pressureSensor: SdLogPressureSensor | null;
    /**
     * The sensor id from byte 224 (its low 7 bits) when the byte names a part,
     * known or not; null when {@link pressureSensor} is null or `'none'`.
     */
    pressureSensorId: number | null;
    /**
     * True when byte 224 has bit 7 set: the firmware could not confirm the part
     * by chip id and inferred it from the board's SR number. Always comes with
     * an entry in {@link warnings}.
     */
    pressureSensorInferred: boolean;
    /**
     * Header byte 225 (`SDH_BUTTON_LOG_MODE`, DEV-971): configuration byte 232
     * as the firmware acted on it for this file - button mode, log triggers and
     * TTL input - raw. Firmware before the field leaves 0xFF, which
     * `decodeButtonLogMode` reads as "as before" by the byte's own rule. Null
     * for firmware other than LogAndStream.
     *
     * HARDWARE-VERIFY: from the firmware source only; no file carrying the field
     * has been decoded.
     */
    buttonLogMode: number | null;
    /**
     * Header byte 226 (`SDH_AUDIO_MODE`, DEV-99): configuration byte 233 as the
     * firmware acted on it for this file - what the microphone recorded into
     * `audio/` beside it, and in bit 4 whether the sound level (channel 0x38,
     * DEV-1413) was sampled into it - raw. Firmware before the field leaves
     * 0xFF, which `audioModeOf` and `soundLevelEnabled` read as off by the
     * byte's own rule. For the sound level the channel list says the same, and
     * the decoder goes by the channel list. Null for a Shimmer3,
     * which has no microphone, and for firmware other than LogAndStream.
     *
     * HARDWARE-VERIFY: from the firmware source only; no file carrying the field
     * has been decoded.
     */
    audioMode: number | null;
    /**
     * Human-readable notes on anything the decoder had to work around or could
     * not confirm in this header. Empty when there is nothing to report.
     */
    warnings: string[];
}
/** Inertial-sensor hardware ranges from the SD config setup bytes. */
interface SdLogImuRanges {
    /** Low-noise (analog) accel range. Shimmer3 LN accel (Kionix) is fixed → 0. */
    lnAccel: number;
    /** Wide-range (digital) accel range. */
    wrAccel: number;
    /** Gyroscope range. */
    gyro: number;
    /** Magnetometer range (LSM303DLHC uses 1-7; single-range sensors use 0). */
    mag: number;
    /** Shimmer3R alternative (high-g) accel range. */
    altAccel: number;
    /** Shimmer3R alternative magnetometer range. */
    altMag: number;
}
/** Calibration metadata for one inertial channel group in an SD-log file. */
interface SdLogChannelCalibrationInfo {
    /** Channel group: lnAccel | wrAccel | gyro | mag | altAccel | altMag. */
    group: string;
    /** Emitted unit for the group's channels ('m/(s^2)' | 'deg/s' | 'local_flux'). */
    unit: string;
    /** True when the range-selected default was used (no valid device block). */
    usingDefaultCalibration: boolean;
    /** Where the applied calibration came from. */
    source: 'sd-header' | 'default';
    /** The hardware range value used to select the calibration. */
    range: number;
    /**
     * True when the header's calibration is a Shimmer3's pre-2025 KXTC9-2050
     * default record (offset 2253, sensitivity 92), which reads about 17 % high
     * (DEV-1528). Low-noise accel on a Shimmer3 only; false elsewhere. The record
     * is still the one applied, and the header's `warnings` say so once.
     */
    staleDefault: boolean;
    /**
     * Gyro only: the on-the-fly offset calibration (derived-sensor bit 29).
     * `enabled` comes from the header; `active`, `updates` and `offset` describe
     * the decode once it has run - for a session, the state the last file left,
     * with `updates` summed over every file.
     */
    gyroOnTheFly?: GyroOnTheFlyInfo;
}
/** Machine-readable reasons for rejecting an SD-log input. */
type SdLogFormatErrorCode = 'LEGACY_UNSUPPORTED' | 'UNSUPPORTED_DEVICE' | 'NO_DATA' | 'TOO_SMALL' | 'BAD_HEADER' | 'INCONSISTENT_SESSION';
/** Typed error thrown by the SD-log parsing/decoding entry points. */
declare class SdLogFormatError extends Error {
    code: SdLogFormatErrorCode;
    constructor(code: SdLogFormatErrorCode, message: string);
}
/** One decoded sample. `values` aligns 1:1 with `SdLogHeader.channels`. */
interface SdLogRecord {
    /**
     * Device-clock time in milliseconds: the record's own 40-bit counter value
     * / 32768 * 1000. The first packet's full value is rebuilt from the header's
     * initial timestamp (the RTC at file creation) and the packet's 24-bit raw
     * timestamp, and later packets advance by their unwrapped ticks — as the
     * Java driver computes the SD calibrated timestamp (parseTimestampShimmer3
     * with mFirstTsOffsetFromInitialTsTicks; DEV-1095).
     */
    timestampMs: number;
    /**
     * Wall-clock (RTC) time in Unix milliseconds — timestampMs shifted by the
     * header's rtcDifferenceTicks — or null when the RTC difference is unset (0).
     */
    wallClockMs: number | null;
    values: number[];
}

/**
 * SD-log channel tables and raw datatype decoding.
 *
 * Ported from the Shimmer Java driver:
 *   ShimmerSDLog#interpretdatapacketformat  — Shimmer3 enabled-sensors channel order
 *   ShimmerObject#interpretDataPacketFormat(nChannels, signalIds) — Shimmer3R
 *     dynamic signal-ID table (HW_ID.SHIMMER_3R branches)
 *   UtilParseData#parseData(byte[], String[]) — datatype byte semantics
 *
 * Datatype string conventions (UtilParseData): suffix `r` = big-endian,
 * otherwise little-endian; `i` = signed two's complement, `u` = unsigned;
 * `i12*>` = Shimmer3R high-g accel packing (MSB << 4 | LSB >> 4).
 */

/** Raw encodings used by SD-log channels (subset of UtilParseData's set). */
type SdLogDataType = 'u8' | 'u12' | 'u14' | 'u16' | 'u16r' | 'i16' | 'i16r' | 'u24' | 'u24r' | 'i24r' | 'u32r' | 'i32r' | 'i12*>';
declare const SDLOG_DATA_TYPE_BYTES: Readonly<Record<SdLogDataType, number>>;
/** Internal channel descriptor: public shape plus the raw encoding. */
interface SdLogChannelSpec extends SdLogChannel {
    dataType: SdLogDataType;
    sizeBytes: number;
}
/**
 * Decode one channel value at `off` in `bytes`.
 *
 * Mirrors UtilParseData.parseData(byte[], String[]) exactly — including the
 * quirk that `u12`/`u14` are read as full unsigned 16-bit little-endian values
 * with no masking (the firmware guarantees the upper bits are zero).
 */
declare function decodeSdLogValue(bytes: Uint8Array, off: number, type: SdLogDataType): number;

/**
 * SD-log header parsing for modern Shimmer3 (256-byte) and Shimmer3R
 * (384-byte) binary log files.
 *
 * Ported from the Shimmer Java driver:
 *   ShimmerSDLog#processSDLogHeader / #parseHwFwVerForMaps /
 *   #parseEnabledDerivedSensorsForMaps / #readSdConfigHeader
 *   ShimmerVerObject (firmware version-code ladder → timestamp byte width)
 *   ShimmerObject#isSupportedNewImuSensors / ShimmerVerObject
 *   #isSupportedExpansionBrdIdInSdHeader / #isSupportedEightByteDerivedSensors
 */

/**
 * "New IMU sensors" detection for Shimmer3 (LSM303AHTR / MPU9250 / BMP280
 * generation) — controls mag channel order/endianness and BMP naming.
 * Port of ShimmerObject.isSupportedNewImuSensors(svo, expansionBoardDetails);
 * a Shimmer3R always qualifies, a Shimmer3 without expansion-board info in
 * the header never does (Java passes a LOG_FILE placeholder board → false).
 */
declare function isNewImuSensors(hw: number, expBrd: SdLogExpansionBoard | null): boolean;
/**
 * Parse an SD-log file header (first 256 bytes for Shimmer3, 384 bytes for
 * Shimmer3R). The whole file may be passed — only the header is read.
 */
declare function parseSdLogHeader(bytes: Uint8Array): SdLogHeader;

/**
 * SD-log packet decoding — single file and multi-file session.
 *
 * Ported from the Shimmer Java driver:
 *   ShimmerSDLog#readPacketMsg / #isEndOfFile — read loop and sync-block
 *     accounting (the 9-byte timestamp-offset field before the first packet
 *     of each 512-byte block is consumed and DISCARDED; porting the sync
 *     algorithm itself is out of scope)
 *   TimestampUnwrap (ShimmerObject#unwrapTimeStamp / #isLastTimestampRejected)
 *     — rollover unwrapping with the DEV-1023 reorder window and invalid-zero
 *     rejection, through the SDK's shared StreamTimeline; a record the firmware
 *     never stamped is dropped, as the Java file reader drops it
 *   ShimmerObject#parseTimestampShimmer3 — tick→ms conversion
 *   ParserLoggedDataToDatabase#createMapOfFiles / #parseDataToDB /
 *   #compareSDHeader — numeric file ordering + cross-file consistency
 *     (modern files are self-contained: each restarts its own unwrap state
 *     and carries its own initial timestamp; only legacy 0.5.x — out of
 *     scope — carried rollover state across files)
 */

/** Options accepted by {@link decodeSdLogFile} and {@link decodeSdSession}. */
interface SdLogDecodeOptions {
    /** Stop after this many records (the result is flagged `truncated`). */
    maxRecords?: number;
}
/** Result of decoding one SD-log file or a whole session. */
interface SdLogDecodeResult {
    header: SdLogHeader;
    records: SdLogRecord[];
    /** True when decoding stopped early because `maxRecords` was reached. */
    truncated: boolean;
    /**
     * Records dropped because their timestamp field was an invalid `0x000000` —
     * a record the firmware never stamped (LogAndStream v1.00.x–v1.01.003 could
     * write one under SD back-pressure). Read as a counter wrap it would put
     * every later record 512 s late, so it is left out of {@link records}, as the
     * Java driver's file reader leaves it out. See `INVALID_ZERO_WINDOW_TICKS`.
     */
    droppedUnstampedRecords: number;
}
/**
 * Decode a single SD-log binary file (e.g. `000`) into typed records.
 *
 * @throws SdLogFormatError `NO_DATA` when the file contains only a header.
 */
declare function decodeSdLogFile(bytes: Uint8Array, opts?: SdLogDecodeOptions): SdLogDecodeResult;
/**
 * Decode a multi-file SD session (files `000`, `001`, … within one
 * `<ShimmerName>-<SessionNumber>` folder).
 *
 * - Files whose names contain a `.` are ignored (UtilDock's "a log file is a
 *   name containing no dot" rule); remaining names must be numeric.
 * - Files are concatenated in ascending numeric order.
 * - Headers must agree on MAC address, sampling rate, enabled sensors and
 *   trial id (ParserLoggedDataToDatabase#compareSDHeader), otherwise
 *   `INCONSISTENT_SESSION` is thrown.
 * - Each file restarts its own timestamp-unwrap state and uses its own
 *   header's initial timestamp, so absolute times remain continuous across
 *   file boundaries on modern firmware.
 */
declare function decodeSdSession(files: {
    name: string;
    bytes: Uint8Array;
}[], opts?: SdLogDecodeOptions): SdLogDecodeResult;

/**
 * SD-card directory naming helpers.
 *
 * The SD layout written by SDLog/LogAndStream firmware is:
 *
 *   <root>/data/<TrialName>_<ConfigTime>/<ShimmerName>-<SessionNumber>/000, 001, …
 *
 * with 3-digit numeric log-file names (no extension). Ported from
 * UtilDock#splitFileName (trial folder splits on the LAST `_`) and
 * ShimmerSDLog#parseSessionNameAndNumber (session folder splits on the
 * LAST `-`). Unlike the Java (which produces garbage or throws on malformed
 * names), these helpers validate and throw a typed BAD_HEADER error.
 */
/**
 * Split a session folder name (`<ShimmerName>-<SessionNumber>`) on its last
 * `-`. The Shimmer name may itself contain dashes.
 */
declare function parseSdSessionName(folder: string): {
    shimmerName: string;
    sessionNumber: number;
};
/**
 * Split a trial folder name (`<TrialName>_<ConfigTime>`) on its last `_`.
 * The trial name may itself contain underscores; the config time is kept as
 * the raw string written by the firmware.
 */
declare function parseSdTrialFolderName(folder: string): {
    trialName: string;
    configTime: string;
};
/** The root the data files are under: `data/<TrialName>_<ConfigTime>/…`. */
declare const SD_DATA_ROOT = "data";
/**
 * A kind of companion file: a file written beside a data file, at the data
 * file's path under a root of its own (log-and-stream-common
 * `docs/SHIMMER3_EVENT_CHANNEL.md` §4.1):
 *
 *   data/<TrialName>_<ConfigTime>/<ShimmerName>-<NNN>/<NNN>
 *   <root>/<TrialName>_<ConfigTime>/<ShimmerName>-<NNN>/<NNN>[<extension>]
 *
 * One kind can keep more than one file per data file under its root, told
 * apart by extension. A companion file splits when its data file does, and
 * names the data file it belongs with in its own header, not in its name. The
 * event file is the first kind (DEV-971), and the Shimmer3R's audio files the
 * second (DEV-99): `audio/…/<NNN>.WAV`, the raw audio, and `audio/…/<NNN>.AFP`,
 * its fingerprint (log-and-stream-common `docs/SHIMMER3R_AUDIO.md` §2).
 */
interface SdCompanionKind {
    /** The root directory on the card, in lower case. */
    readonly root: string;
    /** What one file of this kind is called, for display: `event file`. */
    readonly label: string;
    /**
     * The extensions its files add to the data file's name, each with its dot.
     * Empty for a kind whose one file has the data file's bare name.
     */
    readonly extensions: readonly string[];
}
/**
 * Every kind of companion file that firmware writes, in the order a host
 * lists them. A new kind is one more entry here, as it is one more entry in
 * the firmware's table of roots a host may delete under
 * (`sdFtDeletableRoots`).
 */
declare const SD_COMPANION_KINDS: readonly SdCompanionKind[];
/** The kind of companion file whose tree `path` is in, or null. */
declare function sdCompanionKindOf(path: string, kinds?: readonly SdCompanionKind[]): SdCompanionKind | null;
/**
 * The path of `kind`'s companion to a data path: a folder's companion folder
 * (`data/T_1/S-000` → `events/T_1/S-000`, `data` → `events`), or a data file's
 * companion file (`data/T_1/S-000/001` → `events/T_1/S-000/001`). For a kind
 * with extensions, pass the one wanted for a file.
 *
 * @returns null when `dataPath` is not under `data/`, or `extension` is not
 *   one of the kind's
 */
declare function sdCompanionPathFor(dataPath: string, kind: SdCompanionKind, extension?: string): string | null;
/**
 * The data path a companion path belongs with, the inverse of
 * {@link sdCompanionPathFor}: `events/T_1/S-000/001` → `data/T_1/S-000/001`,
 * any of the kind's extensions dropped from a file name.
 *
 * Pairing by path is only a first guess. A copied or renamed file is paired
 * by its header, whose data-file initial timestamp (`fileOpenTicks` in an
 * event file) matches the data file's own.
 *
 * @param kinds the kinds to look among; the firmware's by default
 * @returns null when `path` is not under a companion root
 */
declare function sdDataPathForCompanion(path: string, kinds?: readonly SdCompanionKind[]): string | null;

/**
 * Configuration byte 232 (`NV_BUTTON_LOG_MODE`) on a Shimmer3 or Shimmer3R:
 * what the user button does, what else may start SD logging, and whether the
 * TTL input is recorded.
 *
 *    bits 0-2  button mode   {@link BUTTON_MODE}
 *    bits 3-4  log triggers  {@link LOG_TRIGGERS}, read only when the button
 *                            mode is not {@link BUTTON_MODE.LEGACY}
 *    bit 5     TTL input recorded, whatever the button mode
 *    bit 6     unused, cleared
 *    bit 7     must be 0
 *
 * 0 means "as before": `userButtonEnable` (byte 217 bit 5) decides both what a
 * press does and whether leaving the dock starts logging. Anything the firmware
 * cannot act on reads as 0 too: bit 7 set (erased flash, and firmware before the
 * byte, is 0xFF), a reserved value, or a button mode that is not built.
 *
 * A port of log-and-stream-common `Configuration/shimmer_button_log_mode.c`,
 * kept rule for rule so a host reads every one of the 256 values exactly as the
 * firmware does. `docs/SHIMMER3_CONFIGURATION_INFOMEM.md` §8.3 has the table and
 * the reasons behind each rule.
 *
 * HARDWARE-VERIFY: ported from the firmware source and its host tests; no
 * device running the byte has been configured through this SDK yet.
 */

/** Bit masks of configuration byte 232. */
declare const BUTTON_LOG_MODE: Readonly<{
    /** InfoMem offset of the byte (`NV_BUTTON_LOG_MODE`, 128 + 104). */
    readonly INFOMEM_OFFSET: 232;
    readonly BUTTON_MASK: 7;
    readonly TRIGGER_SHIFT: 3;
    readonly TRIGGER_MASK: 24;
    readonly TTL_INPUT: 32;
    readonly INVALID: 128;
}>;
/**
 * Bits 0-2: what a press does. 6 and 7 are reserved and read as
 * {@link BUTTON_MODE.LEGACY}. "Recorded" means every press and release goes to
 * the event channel; a double press is then what starts and stops logging, so a
 * marker press cannot stop a recording.
 */
declare const BUTTON_MODE: Readonly<{
    /** `userButtonEnable` decides, as before the byte existed. */
    readonly LEGACY: 0;
    /** A press does nothing, and the LED shows nothing while it is held. */
    readonly DISABLED: 1;
    /** A press starts and stops logging. */
    readonly SINGLE_PRESS: 2;
    /** A double press starts and stops logging. */
    readonly DOUBLE_PRESS: 3;
    /** A double press starts and stops logging, and every press is recorded. */
    readonly DOUBLE_RECORDED: 4;
    /** Every press is recorded, and a press never starts or stops logging. */
    readonly RECORDED: 5;
}>;
type ButtonMode = (typeof BUTTON_MODE)[keyof typeof BUTTON_MODE];
/** Bits 3-4: what else may start logging. 3 is reserved. */
declare const LOG_TRIGGERS: Readonly<{
    /** A host command only. */
    readonly HOST: 0;
    /** A host command, or leaving the dock (on Shimmer3R, unplugging USB-C). */
    readonly HOST_UNDOCK: 1;
    /** Nothing: SD logging is off. */
    readonly NONE: 2;
}>;
type LogTriggers = (typeof LOG_TRIGGERS)[keyof typeof LOG_TRIGGERS];
/** `[value, label]` pairs for a button-mode selector, in value order. */
declare const BUTTON_MODE_OPTIONS: readonly (readonly [number, string])[];
/** `[value, label]` pairs for a log-trigger selector, in value order. */
declare const LOG_TRIGGER_OPTIONS: readonly (readonly [number, string])[];
/**
 * The byte the firmware acts on, and writes back after a configuration write:
 * `raw` itself when it is valid, 0 when bit 7 is set, and otherwise the button
 * mode and log triggers cleared when either is not valid (a legacy byte's log
 * triggers are not read, so they are cleared too). Bit 5 stands on its own
 * unless bit 7 is set. Bit 6 is cleared.
 */
declare function correctButtonLogMode(raw: number): number;
/** The button mode the firmware acts on (bits 0-2 of the corrected byte). */
declare function buttonModeOf(raw: number): number;
/** The log triggers the firmware acts on: 0 whenever the button mode is legacy. */
declare function logTriggersOf(raw: number): number;
/** Whether the TTL input's edges are recorded. */
declare function isTtlInputEnabled(raw: number): boolean;
/** Whether every press and release goes to the event channel (modes 4 and 5). */
declare function recordsButtonPresses(raw: number): boolean;
/** Whether starting and stopping takes a double press (modes 3 and 4). */
declare function isDoublePress(raw: number): boolean;
/** Whether SD logging is off: log triggers 2, which only a non-legacy mode reads. */
declare function isLoggingDisabled(raw: number): boolean;
/** Whether the button does nothing, its LED included (mode 1). */
declare function isButtonDisabled(raw: number): boolean;
/**
 * Whether a press starts and stops logging. Starting still has to pass the
 * firmware's start check, which logging off fails.
 */
declare function doesPressToggleLogging(raw: number, userButtonEnable: boolean): boolean;
/**
 * Whether leaving the dock, or on Shimmer3R unplugging USB-C, starts logging.
 * Never with single touch, where the sync centre's press starts every node.
 */
declare function doesUndockStartLogging(raw: number, userButtonEnable: boolean, singleTouchStart?: boolean): boolean;
/**
 * The `userButtonEnable` the firmware holds byte 217 at for this byte, so a
 * host or firmware that knows only byte 217 never falls back to an undock
 * start. 0 only where a press cannot start logging and leaving the dock does;
 * otherwise 1. A legacy byte leaves `userButtonEnable` as it is.
 */
declare function nearestUserButtonEnable(raw: number, userButtonEnable: boolean): boolean;
/**
 * Whether single touch can work: it needs a press that can start logging.
 * Firmware built with single touch clears `singleTouchStart` when this is
 * false. No LogAndStream release is built with it, and those clear it
 * whatever the byte ({@link EventChannelBoardSupport.singleTouchSupported}).
 */
declare function allowsSingleTouch(raw: number): boolean;
/**
 * The corrected byte with press recording taken out, as the firmware does on a
 * board with no button edges to record (SR48-6-0): a recorded double press
 * becomes a plain double press, and recording alone becomes disabled.
 */
declare function withoutPressRecording(raw: number): number;
/**
 * What a press does to logging: the other half of bits 0-2, beside whether
 * presses are recorded. A host that offers press recording as an event-marker
 * enable, beside the sensor enables, offers this as a setting of its own.
 */
declare const BUTTON_LOGGING: Readonly<{
    /** `userButtonEnable` decides, as before the byte existed (mode 0). */
    readonly AS_BEFORE: "asBefore";
    /** A press never starts or stops logging (modes 1 and 5). */
    readonly NONE: "none";
    /** A press starts and stops logging (mode 2). */
    readonly SINGLE_PRESS: "singlePress";
    /** A double press starts and stops logging (modes 3 and 4). */
    readonly DOUBLE_PRESS: "doublePress";
}>;
type ButtonLogging = (typeof BUTTON_LOGGING)[keyof typeof BUTTON_LOGGING];
/** `[value, label]` pairs for a "button starts and stops logging" selector. */
declare const BUTTON_LOGGING_OPTIONS: readonly (readonly [ButtonLogging, string])[];
/** Bits 0-2 as the two settings a host can show apart. */
interface ButtonModeParts {
    /** Every press and release goes to the event channel (modes 4 and 5). */
    recordsPresses: boolean;
    /** What a press does to logging. */
    logging: ButtonLogging;
}
/** The two settings bits 0-2 hold, as the firmware reads them (corrected first). */
declare function splitButtonMode(raw: number): ButtonModeParts;
/**
 * Whether presses can be recorded while the button does `logging`. Not where a
 * single press starts and stops logging, because a marker press must never
 * stop a recording, and not as before, where byte 217 decides what a press
 * does and there is no mode that records.
 */
declare function canRecordPressesWith(logging: ButtonLogging): boolean;
/** The button mode for the two settings, or null where they cannot go together. */
declare function joinButtonMode(parts: ButtonModeParts): number | null;
/**
 * The corrected byte with press recording turned on, the button's part in
 * logging moved to the nearest that can go with it: a single press becomes a
 * double press. As before becomes a double press, starting logging on a host
 * command, where `userButtonEnable` let a press start logging, and otherwise no
 * press, with leaving the dock still starting logging, as before. The TTL input,
 * and the log triggers of a byte that was not as before, stand. The inverse of
 * {@link withoutPressRecording}.
 */
declare function withPressRecording(raw: number, userButtonEnable: boolean): number;
/** The three settings byte 232 holds. */
interface ButtonLogModeSettings {
    /** Bits 0-2, {@link BUTTON_MODE}. */
    buttonMode: number;
    /** Bits 3-4, {@link LOG_TRIGGERS}. Not read while the button mode is legacy. */
    logTriggers: number;
    /** Bit 5. */
    ttlInput: boolean;
}
/** The settings a byte holds, as the firmware reads them (corrected first). */
declare function decodeButtonLogMode(raw: number): ButtonLogModeSettings;
/**
 * The byte for a set of settings, corrected the way the firmware will correct
 * it, so what a host writes is what it reads back. A legacy button mode drops
 * the log triggers, and an out-of-range value makes the button mode and log
 * triggers read as legacy while the TTL bit stands.
 */
declare function encodeButtonLogMode(settings: ButtonLogModeSettings): number;
/** What a byte does, worked out the way the firmware works it out. */
interface ButtonLogModeBehaviour extends ButtonLogModeSettings {
    /** The byte as stored. */
    raw: number;
    /** The byte the firmware acts on, and writes back. */
    corrected: number;
    /** Whether a press starts and stops logging. */
    pressTogglesLogging: boolean;
    /** Whether that takes a double press. */
    doublePress: boolean;
    /** Whether every press and release is recorded. */
    recordsPresses: boolean;
    /** Whether leaving the dock (or unplugging USB-C on Shimmer3R) starts logging. */
    undockStartsLogging: boolean;
    /** Whether nothing can start SD logging. */
    loggingDisabled: boolean;
    /** Whether the button does nothing, LED included. */
    buttonDisabled: boolean;
    /** The `userButtonEnable` the firmware will hold byte 217 at. */
    userButtonEnable: boolean;
}
/**
 * Everything a byte means for a device, given its `userButtonEnable` (byte 217
 * bit 5) and `singleTouchStart` (byte 218 bit 7), which decide the legacy
 * behaviour and gate the undock start.
 *
 * `singleTouchStart` counts only where `singleTouchSupported` says the firmware
 * is built with single touch, which no LogAndStream release is
 * ({@link EventChannelBoardSupport.singleTouchSupported}); everywhere else the
 * firmware clears it.
 */
declare function describeButtonLogMode(raw: number, userButtonEnable: boolean, singleTouchStart?: boolean, singleTouchSupported?: boolean): ButtonLogModeBehaviour;
/** What a board and its firmware support, which the firmware's checks take into account. */
interface EventChannelBoardSupport {
    /** Whether the button's edges reach the firmware. Not on SR48-6-0, whose button is used for dock detection. */
    recordsButtonEdges: boolean;
    /** Whether the board has the TTL input. Not on SR48-6-0. */
    ttlInputSupported: boolean;
    /**
     * Whether the firmware is built with single touch (`IS_SUPPORTED_SINGLE_TOUCH`,
     * log-and-stream-common `log_and_stream_definitions.h`). No LogAndStream
     * release is, so left out it is false, and the firmware clears single touch
     * (byte 218 bit 7) on every configuration it takes.
     */
    singleTouchSupported?: boolean;
}
/**
 * What a board supports, from its hardware version and SR identity
 * (`ShimBrd_isBoardSr48_6_0`, `ShimBrd_isTtlInputSupported`,
 * log-and-stream-common `Boards/shimmer_boards.c`). Both rules are Shimmer3R
 * only; a board whose identity is unknown gets everything.
 */
declare function eventChannelBoardSupport(hardwareVersion: number, board?: {
    boardId: number;
    boardRev: number;
    specialRev: number;
} | null): EventChannelBoardSupport;
/**
 * Apply, to an InfoMem image about to be written, the checks the firmware makes
 * on byte 232 when it takes a configuration
 * (`ShimConfig_checkAndCorrectConfig`, log-and-stream-common
 * `Configuration/shimmer_config.c`), so that what a host writes is what it
 * reads back:
 *
 * - byte 232 corrected, with press recording and the TTL input taken out where
 *   the board has neither;
 * - single touch (byte 218 bit 7) cleared, as every LogAndStream release does.
 *   Where `board.singleTouchSupported` says the firmware is built with it, it
 *   is cleared only when no press can start logging, and kept it turns on
 *   Start Logging On Button Press and Sync When Logging (byte 217 bits 5 and
 *   2), which it needs;
 * - Start Logging On Button Press (`userButtonEnable`, byte 217 bit 5) held at
 *   the button mode's nearest equivalent.
 *
 * The firmware's other checks are not made here. Does nothing when the layout
 * has no byte 232.
 *
 * @returns the offsets of the bytes it changed
 */
declare function applyButtonLogModeRules(image: Uint8Array, layout: InfoMemLayout, board?: EventChannelBoardSupport): number[];

/**
 * Configuration byte 233 (`NV_AUDIO_MODE`) on a Shimmer3R: whether it records
 * from its microphone while it logs to SD, and what it keeps (DEV-99), and
 * whether it samples the sound level into the data (DEV-1413).
 *
 *    bits 0-1  mode          {@link AUDIO_MODE}
 *    bits 2-3  gain preset   0, the calibrated default; 1-3 reserved
 *    bit 4     sound level   the 0x38 channel, in the stream and the data file
 *    bits 5-6  unused, cleared
 *    bit 7     must be 0
 *
 * Anything the firmware cannot act on reads as 0, off: bit 7 set (erased
 * flash, and firmware before the byte, is 0xFF), a reserved gain preset, or a
 * mode it does not build. So a host that writes a mode and reads the byte back
 * learns whether the unit records it. Shimmer3 has no microphone, and its
 * firmware holds the byte at 0.
 *
 * **The sound level is independent of the mode.** Bits 0-1 govern only what
 * goes to the SD card beside the data file; bit 4 adds a channel to the data
 * itself, streamed and logged, with any mode or none. Firmware without the
 * channel clears bit 4 when it corrects the byte, so the readback says whether
 * a unit has it ({@link soundLevelSupportedByReadback}).
 *
 * A port of log-and-stream-common `Configuration/shimmer_audio_mode.c`, kept
 * rule for rule. `docs/SHIMMER3_CONFIGURATION_INFOMEM.md` §8.5 has the table
 * and `docs/SHIMMER3R_AUDIO.md` the recording itself.
 *
 * **Raw audio records speech.** Ask the user to confirm before setting mode 2
 * or 3 ({@link audioModeRecordsSpeech}); everyone near the device needs to know
 * it is recording. The fingerprint (mode 1) stores no audio.
 *
 * HARDWARE-VERIFY: ported from the firmware source and its host test; no unit
 * has been configured through this SDK yet.
 */

/** Bit masks of configuration byte 233. */
declare const AUDIO_MODE_BYTE: Readonly<{
    /** InfoMem offset of the byte (`NV_AUDIO_MODE`, 128 + 105). */
    readonly INFOMEM_OFFSET: 233;
    readonly MODE_MASK: 3;
    readonly GAIN_SHIFT: 2;
    readonly GAIN_MASK: 12;
    /** Bit 4: sample the sound level into the data, channel 0x38 (DEV-1413). */
    readonly SOUND_LEVEL: 16;
    readonly INVALID: 128;
}>;
/** Byte 233 bits 0-1: what is recorded while logging. */
declare const AUDIO_MODE: Readonly<{
    readonly OFF: 0;
    /** The audio fingerprint only: landmark hashes, no audio. */
    readonly FINGERPRINT: 1;
    /** The fingerprint and the raw 16 kHz audio. */
    readonly FINGERPRINT_RAW: 2;
    /** The raw 16 kHz audio only. */
    readonly RAW: 3;
}>;
/** Byte 233 bits 2-3. Only the calibrated default is built; 1-3 read as off. */
declare const AUDIO_GAIN_PRESET: Readonly<{
    readonly DEFAULT: 0;
}>;
/** `[value, label]` pairs for an audio-mode selector, in value order. */
declare const AUDIO_MODE_OPTIONS: readonly (readonly [number, string])[];
/**
 * The byte the firmware acts on, and writes back after a configuration write:
 * `raw` with bits 5-6 cleared when it is valid and its mode is built, and 0
 * otherwise (`ShimAudioMode_correct`). Bit 4, the sound level, is kept; firmware
 * from before the sound-level channel clears it as well.
 */
declare function correctAudioMode(raw: number): number;
/** The mode the firmware acts on, {@link AUDIO_MODE}. */
declare function audioModeOf(raw: number): number;
/** The gain preset the firmware acts on: always 0 until a preset is built. */
declare function audioGainPresetOf(raw: number): number;
/** Whether the unit keeps the fingerprint, an `.AFP` file (modes 1 and 2). */
declare function recordsAudioFingerprint(raw: number): boolean;
/** Whether the unit keeps raw audio, a `.WAV` file (modes 2 and 3). */
declare function recordsRawAudio(raw: number): boolean;
/**
 * Whether the unit samples the sound level into its data, channel 0x38
 * (DEV-1413): bit 4 of the byte as the firmware corrects it. Streamed and
 * logged alike, whatever the mode.
 */
declare function soundLevelEnabled(raw: number): boolean;
/**
 * What a readback says about the sound-level channel, after a host wrote
 * byte 233 with bit 4 set: true when the bit came back (the firmware has the
 * channel), false when the firmware cleared it (it does not). `null` when the
 * byte written did not set the bit, which asks nothing.
 *
 * The firmware corrects the byte when it takes a configuration, so compare
 * with what the device reads back (`readInfoMemConfig`), not with the image
 * that was written. Only firmware that has byte 233 corrects it: firmware
 * from before audio recording stores it as written, so there the bit reads
 * back set with no channel behind it. Ask only where `supportsAudio()` said
 * yes, which is where the layout has the byte (`InfoMemContext.audio`).
 */
declare function soundLevelSupportedByReadback(written: number, readBack: number): boolean | null;
/**
 * What byte 233 turns on, apart: {@link recordsAudioFingerprint},
 * {@link recordsRawAudio} and {@link soundLevelEnabled}.
 */
interface AudioModeParts {
    /** The fingerprint: landmark hashes, which store no sound. */
    fingerprint: boolean;
    /** The raw 16 kHz audio, which records speech. */
    raw: boolean;
    /**
     * The sound-level channel, bit 4 (DEV-1413). Absent reads as off, so a host
     * written before the channel builds the byte it always did.
     */
    soundLevel?: boolean;
}
/**
 * The byte that turns on exactly `parts`, at the default gain. Every
 * combination of the fingerprint and raw audio is a mode, so a host can offer
 * byte 233 as enables, as Shimmer Capture's Microphone tile does; `soundLevel`
 * sets bit 4 as well.
 */
declare function joinAudioMode(parts: AudioModeParts): number;
/**
 * Byte 233 split into {@link AudioModeParts}, as the firmware reads it: the
 * inverse of {@link joinAudioMode} on every corrected byte.
 */
declare function splitAudioMode(raw: number): Required<AudioModeParts>;
/**
 * Whether setting this mode records speech, so a host must ask the user to
 * confirm first: modes 2 and 3, which keep raw audio. Takes a mode (0-3); a
 * whole byte is read by its bits 0-1, so the sound-level bit never hides a
 * mode that records speech.
 */
declare function audioModeRecordsSpeech(mode: number): boolean;
/**
 * The byte for a mode at the default gain, corrected the way the firmware
 * will correct it, so what a host writes is what it reads back from firmware
 * that builds the mode. A mode outside 0-3 gives 0. The sound level is off;
 * {@link withSoundLevel} turns it on.
 */
declare function encodeAudioMode(mode: number): number;
/**
 * The byte with the sound level (bit 4) turned on or off and everything else
 * as the firmware reads it: corrected first, so a byte the firmware reads as
 * off stays off apart from bit 4. Firmware without the channel reads bit 4
 * back clear ({@link soundLevelSupportedByReadback}).
 */
declare function withSoundLevel(raw: number, on: boolean): number;
/** A short name for a mode: `Off`, `Fingerprint`, `Fingerprint + raw`, `Raw`. */
declare function describeAudioMode(mode: number): string;
/**
 * Apply, to an InfoMem image about to be written, the firmware's check on
 * byte 233 (`ShimConfig_checkAndCorrectConfig`): the byte corrected, so what a
 * host writes is what it reads back from firmware that builds every mode. Pass
 * `microphone: false` for hardware without one, where the firmware holds the
 * byte at 0 (every Shimmer3). Does nothing when the layout has no byte 233.
 *
 * @returns the offsets of the bytes it changed
 */
declare function applyAudioModeRules(image: Uint8Array, layout: InfoMemLayout, microphone?: boolean): number[];

/**
 * The Shimmer3R sound-level channel (DEV-1413): channel id 0x38, two bytes,
 * a signed 16-bit little-endian count of 0.01 dB(A).
 *
 * **What it measures.** The A-weighted sound level, LAeq, over the most recent
 * completed 128 ms block from the microphone, in dB(A) SPL. The firmware adds
 * the microphone's datasheet sensitivity (the board carries an MP23DB01HP or an
 * IM68D121, and each has its own), and nothing more: no unit has been checked
 * against a calibrated sound level meter. So the level is **nominal**, and a
 * host should say so wherever it shows one.
 *
 * **No level.** `0x8000` (-32768) says there is no level to report: while
 * capture settles, for about the first 256 ms; when it is stopped; or when it
 * failed. {@link soundLevelDbA} turns it into `NaN`, never -327.68 dB.
 *
 * **When.** A value describes the block that ended 0-128 ms before the
 * packet's timestamp, plus the main loop's latency, which can add up to about
 * 0.2 s more while an SD card is slow. Nothing here corrects for it.
 *
 * **Where.** The firmware places the channel just before the ADS7028 block
 * (GSR, the ADCs and battery), so battery stays last. Hosts take the order from
 * the channel list, the inquiry response or the SD header, as for any channel.
 * It is sampled while streaming, logging, or both, whenever configuration
 * byte 233 bit 4 is set ({@link soundLevelEnabled}). A Shimmer3 never sends it.
 *
 * HARDWARE-VERIFY: written from the firmware specification. Decoding has since
 * been checked against a unit's bytes: two streams (122,482 packets) and an SD
 * data file (30,719 records) captured from a Shimmer3R on the channel's
 * firmware build, replayed here, give the level the firmware's own test rig
 * decoded on every one, no level included. Turning the channel on over a live
 * link, and the readback check in mode.ts, have not run against a unit.
 */
/** The channel id in the inquiry response and the SD header's channel list. */
declare const SOUND_LEVEL_CHANNEL_ID = 56;
/** The name the stream and SD decoders give the channel. */
declare const SOUND_LEVEL_NAME = "SOUND_LEVEL";
/** The raw value that means no level: 0x8000 as a signed 16-bit count. */
declare const SOUND_LEVEL_NO_LEVEL = -32768;
/** Counts per dB(A). */
declare const SOUND_LEVEL_COUNTS_PER_DB = 100;
/** The calibrated value's unit: nominal dB(A) SPL. */
declare const SOUND_LEVEL_UNIT: "dB(A)";
/**
 * A raw sound-level count in nominal dB(A) SPL, or `NaN` for the no-level value
 * (and for anything that is not a 16-bit count).
 */
declare function soundLevelDbA(raw: number): number;

/**
 * The Shimmer3R's audio files (DEV-99), which sit beside each SD data file:
 *
 *   data/<experimentId>_<configTime>/<shimmerName>-<NNN>/<NNN>
 *   audio/<experimentId>_<configTime>/<shimmerName>-<NNN>/<NNN>.WAV   modes 2 and 3
 *   audio/<experimentId>_<configTime>/<shimmerName>-<NNN>/<NNN>.AFP   modes 1 and 2
 *
 * The WAV is a standard 16 kHz, mono, 16-bit PCM WAV whose first 512 bytes
 * also carry a `shim` chunk saying which data file it goes with and when its
 * first and last samples were captured, on the Shimmer clock. The `.AFP` file
 * holds the audio fingerprint: audfprint's landmark hashes, in chunks of 5 s
 * analysed every 4 s.
 *
 * Format: log-and-stream-common `docs/SHIMMER3R_AUDIO.md` §3.1 and §3.2; the
 * encoder is `Audio/shimmer_audio_file.c`, whose host test pins the layout.
 * All fields are little-endian.
 *
 * HARDWARE-VERIFY: decoded from the firmware's encoder and doc only; no file
 * from a unit has been read through this SDK.
 */
/** The audio files' sizes, magics and rates. */
declare const AUDIO_FILE: Readonly<{
    /** Both headers are 512 bytes, so a WAV's samples start on a card sector. */
    readonly HEADER_LENGTH: 512;
    /** The identity block's magic, at offset 44 in both files. */
    readonly IDENTITY_MAGIC: "SAUD";
    /** The only identity format version this decoder knows (byte 48). */
    readonly FORMAT_VERSION: 1;
    readonly SAMPLE_RATE_HZ: 16000;
    /** The Shimmer clock the headers' times count: 32768 ticks a second. */
    readonly TICKS_PER_SECOND: 32768;
}>;
/** The fingerprint file's layout constants. */
declare const AUDIO_FINGERPRINT_FILE: Readonly<{
    readonly MAGIC: "SAFP";
    /** The only chunk and record layout version this decoder knows (bytes 4-5). */
    readonly FORMAT_VERSION: 1;
    readonly CHUNK_HEADER_LENGTH: 16;
    readonly RECORD_LENGTH: 4;
    /** `0x4843`, `CH` on the card: finds the chunks again in a file cut short. */
    readonly CHUNK_MARK: 18499;
    /** A chunk is 5 s of audio, */
    readonly CHUNK_SAMPLES: 80000;
    /** one every 4 s, */
    readonly CHUNK_HOP_SAMPLES: 64000;
    /** and a record's `t1` counts frames of 256 samples (16 ms). */
    readonly FRAME_HOP_SAMPLES: 256;
}>;
/** Why an audio file was opened, byte 51. */
declare const AUDIO_FILE_OPEN_REASON: Readonly<{
    /** The session's first file. */
    readonly SESSION_START: 0;
    /** The data file split, and this follows it. */
    readonly SPLIT: 1;
}>;
/** Thrown for bytes that are not an audio file this decoder can read. */
declare class AudioFileFormatError extends Error {
    constructor(message: string);
}
/** Bytes 44-95 and 96-131, the same in both files except where each says. */
interface AudioFileIdentity {
    /** Byte 48: the identity block's format version, 1. */
    formatVersion: number;
    /** 10, Shimmer3R. */
    hardwareId: number;
    /** Byte 233's mode as recorded, `AUDIO_MODE`. */
    mode: number;
    /** {@link AUDIO_FILE_OPEN_REASON}. */
    openReason: number;
    /** `NNN`, the data file's number. */
    fileNumber: number;
    /**
     * The data file's initial timestamp, all 64 bits: pair the two files by it.
     * The data file's own header keeps the low 40 (bytes 251-255), so compare
     * those.
     */
    dataFileTicks: bigint;
    /** Config time, Unix seconds. */
    configTime: number;
    firmwareId: number;
    firmwareVersion: {
        major: number;
        minor: number;
        internal: number;
    };
    /** Bluetooth MAC, 12 upper-case hex digits. */
    macAddress: string;
    /** The ADF's sinc5 decimation ratio. */
    decimation: number;
    /** The ADF's gain code, SCALE, which follows the microphone fitted. */
    gain: number;
    /**
     * 1 when the file closed normally. A file whose closed byte is 0 was cut
     * short, by a flat battery or a removed card: its contents are good up to
     * its length, but its sizes and summary are not.
     */
    closed: boolean;
    /** The session's first fault, `AUDIO_FAULT`; 0 if none. */
    fault: number;
    /** Writes forced ahead of other tasks to save the capture ring, since the session began. */
    escapeDrains: number;
    writeErrors: number;
    /** ADF error interrupts since the session began, */
    adfErrors: number;
    /** of them saturation, */
    adfSaturation: number;
    /** and of them overflow. */
    adfOverflow: number;
}
/** A WAV's header, decoded. */
interface AudioWavHeader extends AudioFileIdentity {
    /** The samples' offset in the file: 512. */
    dataOffset: number;
    /** Bytes 100-103: samples in the file, as the closing summary says. 0 until it closes. */
    samplesInHeader: number;
    /** The `data` chunk's byte count, as the header says. 0 until the file closes. */
    dataBytesInHeader: number;
    /**
     * Samples the file holds: from the header when the file closed normally, and
     * otherwise from the file's length, (size − 512) / 2, when the whole file was
     * given. Null for a file cut short when only its header was given.
     */
    samples: number | null;
    /** Shimmer clock of the first sample. */
    firstSampleTicks: bigint;
    /** Shimmer clock of the last sample. 0 until the file closes. */
    lastSampleTicks: bigint;
    /** Samples written as silence after an overrun. */
    silenceSamples: number;
}
/** A fingerprint file's header, decoded. */
interface AudioFingerprintHeader extends AudioFileIdentity {
    /** Bytes 4-5: the version of the chunk and record layout, 1. */
    layoutVersion: number;
    /** Bytes 6-7: header bytes, 512; the first chunk starts here. */
    headerLength: number;
    sampleRateHz: number;
    /** Samples in a frame, which a record's `t1` counts: 256. */
    frameHopSamples: number;
    chunkHeaderLength: number;
    recordLength: number;
    /** Samples a chunk analyses: 80000, 5 s. */
    chunkSamples: number;
    /** Samples from one chunk's start to the next's: 64000, 4 s. */
    chunkHopSamples: number;
    /** Shimmer clock of the file's first chunk. */
    firstChunkTicks: bigint;
    /** Chunks in the file, as the closing summary says. 0 until it closes. */
    chunks: number;
    /** Shimmer clock of the file's last chunk. 0 until it closes. */
    lastChunkTicks: bigint;
    /** Records in the file. 0 until it closes. */
    records: number;
    /** Chunks skipped since the session began, because the analysis fell behind. */
    chunksSkipped: number;
}
/** One landmark: audfprint's hash, and when in its chunk it occurred. */
interface AudioFingerprintRecord {
    /** The record as stored. */
    raw: number;
    /** The frame within the chunk, 0-312, in 256-sample (16 ms) frames. */
    t1: number;
    /** Frames from the first peak to the second. */
    dt: number;
    /** (f2 − f1) & 63. */
    df: number;
    /** f1 & 127. */
    f1: number;
    /** audfprint's hash, `f1 << 25 | df << 19 | dt`. */
    hash: number;
}
/** One chunk of a fingerprint file. */
interface AudioFingerprintChunk {
    /** The chunk's number k, from the session's first chunk; a gap is chunks skipped. */
    index: number;
    /**
     * Shimmer clock of the chunk's first sample, measured. It can be a few
     * ticks late; for alignment finer than about 0.1 ms, fit a line through a
     * file's chunk clocks.
     */
    startTicks: bigint;
    /** Records its header says follow. */
    declaredRecords: number;
    /** The records that are in the file: fewer than declared only in a chunk cut short. */
    records: AudioFingerprintRecord[];
}
/** A decoded fingerprint file. */
interface AudioFingerprintFile {
    header: AudioFingerprintHeader;
    chunks: AudioFingerprintChunk[];
    /**
     * Whether the last chunk has fewer records than its header says, which
     * happens only in a file cut short. Ignore that chunk.
     */
    lastChunkTruncated: boolean;
    /** Bytes after the last chunk that are not a whole chunk header. */
    trailingBytes: number;
}
/**
 * Decode a WAV's header: `audio/<experiment>/<session>/<NNN>.WAV`. Pass the
 * whole file, or at least its first 512 bytes; with the whole file, a file cut
 * short gets its sample count from its length.
 *
 * @throws AudioFileFormatError when the bytes are not a Shimmer audio WAV
 */
declare function parseAudioWavHeader(bytes: Uint8Array): AudioWavHeader;
/**
 * The Shimmer clock of sample `n` of a WAV of `count` samples, spread evenly
 * between the header's first and last sample clocks.
 *
 * The audio clock runs from the 16 MHz crystal and the Shimmer clock from the
 * 32 kHz one, so the two drift apart by however far that unit's 32 kHz crystal
 * is off, up to about 200 ms an hour. Placing samples at n / 16000 s from the
 * first would carry that error; this does not.
 *
 * @returns the time in ticks, as a fraction; null when the file has no last
 *   sample clock (a file cut short) or fewer than two samples
 */
declare function audioSampleTicks(header: Pick<AudioWavHeader, 'firstSampleTicks' | 'lastSampleTicks'>, n: number, count: number): number | null;
/**
 * Decode a fingerprint file's header: `audio/<experiment>/<session>/<NNN>.AFP`.
 *
 * @throws AudioFileFormatError when the bytes are not a fingerprint file this
 *   decoder can read
 */
declare function parseAudioFingerprintHeader(bytes: Uint8Array): AudioFingerprintHeader;
/** Decode one landmark record, a u32. */
declare function parseAudioFingerprintRecord(raw: number): AudioFingerprintRecord;
/**
 * Decode a fingerprint file: its header, then each chunk header and its
 * records, by the lengths the header gives, so a later layout with longer
 * chunk headers or records still decodes.
 *
 * A file whose closed byte is 0 was cut short. Its chunks are walked by their
 * headers all the same, and a last chunk with fewer records than its header
 * says is kept, flagged {@link AudioFingerprintFile.lastChunkTruncated}, for
 * the caller to ignore. The walk stops at anything that is not a chunk mark.
 *
 * @throws AudioFileFormatError when the header cannot be read
 */
declare function parseAudioFingerprintFile(bytes: Uint8Array): AudioFingerprintFile;
/**
 * The Shimmer clock of a landmark: its chunk's clock plus `t1` frames of 256
 * samples of audio clock. Over one chunk the two clocks drift by under a
 * millisecond.
 */
declare function audioFingerprintRecordTicks(chunk: Pick<AudioFingerprintChunk, 'startTicks'>, record: Pick<AudioFingerprintRecord, 't1'>): number;

/**
 * Web Bluetooth client for the Verisense sensor platform.
 *
 * Extends {@link BaseShimmerClient} and adds an event-emitter API
 * (on/off/emit) for the richer event model the Verisense protocol needs.
 *
 * Supports:
 * - BLE streaming (accel, ADC/GSR, gyro, PPG)
 * - Web Serial (USB COM port) as an alternative transport
 * - Logged-data download (`transferLoggedData`)
 * - Operational config read/write
 *
 * Events:
 * - `"connected"` — `{ name?: string; id?: string; kind?: string }`
 * - `"disconnected"` — `{ kind: TransportKind }`
 * - `"streaming"` — `{ on: boolean }`
 * - `"streamPacket"` / `"data"` — `StreamPacket`
 * - `"streamStats"` — `StreamStatsSnapshot` (throttled ~3 Hz live throughput/loss)
 * - `"opConfig"` — `{ op: Uint8Array }`
 * - `"productionConfig"` — `ProductionConfig`
 * - `"commandPayload"` — `{ payload: Uint8Array }`
 */
declare class VerisenseBleDevice extends BaseShimmerClient {
    private static readonly MAX_FRAME_PAYLOAD_LEN;
    private static readonly MAX_DEBUG_FRAME_PAYLOAD_LEN;
    static readonly NUS_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
    static readonly NUS_TX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
    static readonly NUS_RX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
    private readonly _evMap;
    on<T = unknown>(ev: string, fn: (data: T) => void): () => void;
    off(ev: string, fn: (data: unknown) => void): void;
    emit(ev: string, data?: unknown): void;
    private _transportKind;
    private _injectedTransport;
    private _transport;
    private _notifyUnsub;
    private _disconnectUnsub;
    device: BluetoothDevice | null;
    private server;
    private service;
    tx: BluetoothRemoteGATTCharacteristic | null;
    rx: BluetoothRemoteGATTCharacteristic | null;
    port: SerialPort | null;
    private _suppressDisconnectedEvent;
    private _mode;
    private _rxStreamBuf;
    private _pending;
    private _loggedChain;
    private _sync;
    private _testReportMode;
    private _throughputTestMode;
    private _endCapture;
    private _bootstrapRequestTimeoutOverrideMs;
    private _connectCancelRequested;
    private _isSecondGenerationHw;
    private readonly _streamStats;
    private _lastStreamStatsEmitMillis;
    readonly stripStreamCrc: boolean;
    readonly hardwareIdentifier: string;
    readonly sensors: SensorMap;
    operationalConfig: Uint8Array | null;
    productionConfig: Uint8Array | null;
    debugSync: boolean;
    private _syncRxCount;
    private _syncPayloadCount;
    constructor(opts?: VerisenseClientOptions);
    protected _log(...args: unknown[]): void;
    get adc(): SensorADC;
    get accel1(): SensorLIS2DW12;
    get gyroAccel2(): SensorLSM6DS3 | SensorLSM6DSV;
    get gyroAccel2Lsm6ds3(): SensorLSM6DS3;
    get gyroAccel2Lsm6dsv(): SensorLSM6DSV;
    get ppg(): SensorPPG;
    private _setOperationalConfigErasedFallback;
    private _bootstrapConfigsAfterConnect;
    /** Build the default Web Bluetooth transport over the NUS service. */
    private _makeWebBleTransport;
    /** Subscribe to a transport's notify/disconnect streams. */
    private _wireTransport;
    /** Drop the current transport's notify/disconnect subscriptions. */
    private _unwireTransport;
    /** Handle an unexpected / requested transport disconnect (link drop). */
    private _handleTransportDisconnect;
    /**
     * Mirror the active WebBluetoothTransport's GATT handles onto the legacy
     * public fields so the web-only paths (Nordic DFU, connectWithRetry) can reach
     * the live connection. Injected (non-web) transports leave them null.
     */
    private _mirrorTransportHandles;
    connect(opts?: {
        device?: BluetoothDevice | null;
        filters?: BluetoothLEScanFilter[];
        optionalServices?: BluetoothServiceUUID[];
        transport?: ShimmerTransport;
    }): Promise<boolean>;
    private _cleanupFailedBleConnectAttempt;
    private _retryBootstrapInPlaceWithBudget;
    connectWithRetry(opts?: VerisenseConnectWithRetryOptions): Promise<boolean>;
    connectSerial(opts?: {
        port?: SerialPort | null;
        baudRate?: number;
        dataBits?: number;
        stopBits?: number;
        parity?: ParityType;
        flowControl?: FlowControlType;
        filters?: SerialPortFilter[] | null;
        transport?: ShimmerTransport;
    }): Promise<boolean>;
    disconnect(opts?: {
        reason?: string;
    }): Promise<boolean>;
    startStreaming(): Promise<void>;
    stopStreaming(): Promise<void>;
    transferLoggedData(opts?: TransferLoggedDataOptions): Promise<TransferLoggedDataResult>;
    writeBytes(bytes: Uint8Array | number[], opts?: {
        withResponse?: boolean;
    }): Promise<void>;
    /**
     * What is using the link right now, as a phrase for an error message, or
     * null when nothing is. A request sent then would take over how incoming
     * bytes are routed: stream frames would be read as its reply and decoding
     * would stop, a sync would lose its frames, and a test report's or throughput
     * test's raw capture would be parsed as frames and lost (DEV-1513).
     */
    private _linkBusyReason;
    /**
     * Refuse a request that would corrupt what is using the link. During a test
     * report the only request allowed is a TEST_MODE write: the report's own
     * start, or the exit that stops it ({@link stopTestMode}). During a
     * throughput test the only one is the data-transfer loop that starts it.
     */
    private _assertRequestAllowed;
    /** Reject the pending request now rather than leaving it to time out. */
    private _rejectPending;
    private _requestByCommand;
    readProperty(property: AsmProperty, timeoutMs?: number): Promise<VerisenseCommandResponse>;
    writeProperty(property: AsmProperty, payloadBytes?: number[] | Uint8Array, timeoutMs?: number): Promise<VerisenseCommandResponse>;
    request(opcode: number, payloadBytes?: number[] | Uint8Array, timeoutMs?: number): Promise<{
        payload: Uint8Array;
    }>;
    readStatus(): Promise<{
        payload: Uint8Array;
    }>;
    readStatusParsed(): Promise<VerisenseStatusPayload>;
    readStatus2(): Promise<{
        payload: Uint8Array;
    }>;
    readStatus2Parsed(): Promise<VerisenseStatusPayload>;
    readData(): Promise<{
        payload: Uint8Array;
    }>;
    readProductionConfig(): Promise<{
        payload: Uint8Array;
    }>;
    readOperationalConfig(): Promise<{
        payload: Uint8Array;
    }>;
    readTime(): Promise<{
        payload: Uint8Array;
    }>;
    readTimeUnixSeconds(): Promise<number>;
    readPendingEvents(): Promise<{
        payload: Uint8Array;
    }>;
    readPendingEventsParsed(): Promise<AsmProperty[]>;
    writeProductionConfig(bytes: Uint8Array | number[]): Promise<void>;
    writeOperationalConfig(bytes: Uint8Array | number[]): Promise<void>;
    writeTime(rtc7: Uint8Array | number[]): Promise<void>;
    /**
     * Write a raw timestamp to the device RWC. NOTE: the Verisense time-sync
     * contract is that the RWC holds the base station's LOCAL civil time (unix
     * seconds with the local timezone offset baked in), not UTC - callers
     * syncing "now" should use {@link writeTimeLocalNow} rather than passing
     * `Date.now()/1000` here.
     */
    writeTimeUnixSeconds(unixSeconds: number): Promise<void>;
    /**
     * Synchronise the device RWC to the host's current LOCAL civil time - the
     * documented Verisense time-sync semantics ("the Base Station's local
     * time"). The downstream file parser relies on this domain for its
     * midnight/midday CSV splits and "Local =" header times.
     *
     * @returns the unix-seconds value written (local-civil domain).
     */
    writeTimeLocalNow(): Promise<number>;
    /**
     * Request the Verisense firmware to expose the Nordic Secure DFU service.
     *
     * Writes the ASM `DFU_MODE` property. The firmware treats this as a request
     * to enable the buttonless DFU service but does NOT reboot or expose the
     * service immediately — it enables it on the next BLE disconnect. The host
     * must therefore disconnect and reconnect before the Nordic DFU service (and
     * {@link rebootToDfuBootloader}) become available on the connection.
     */
    enableDfuServiceOnNextDisconnect(): Promise<void>;
    /**
     * Request a reboot straight into the DFU bootloader over the USB serial
     * transport.
     *
     * Writes the same ASM `DFU_MODE` property, but the firmware's USB handling
     * differs from BLE: it ACKs and resets into the bootloader ~300 ms later
     * (the delay lets the ACK drain), after which THIS serial port disappears
     * and the bootloader enumerates as its own USB CDC device (0x1915/0x521F,
     * "Verisense DFU" — see `VERISENSE_USB_DFU_PORT_FILTERS`). Expect the
     * transport to drop shortly after this resolves.
     *
     * Firmware running on a BLE-only (v2) bootloader NACKs instead of
     * rebooting (`isUsbDfuUnsupportedError` classifies the rejection); fall
     * back to the BLE DFU flow there. Only meaningful on a serial connection —
     * over BLE the same property write follows the
     * {@link enableDfuServiceOnNextDisconnect} semantics.
     */
    requestUsbDfuBootloaderReboot(): Promise<void>;
    /**
     * Reboot the device straight into the Nordic Secure DFU bootloader using the
     * buttonless DFU service.
     *
     * Requires the Nordic DFU service to already be active on the current BLE
     * connection — call {@link enableDfuServiceOnNextDisconnect}, then disconnect
     * and reconnect first. Writes the "Enter Bootloader" op-code (0x01) to the
     * buttonless DFU control-point characteristic; the device acknowledges via an
     * indication, then disconnects and resets into the bootloader.
     *
     * @param options.waitForDisconnect      Resolve only once the device drops the
     *   link (i.e. has begun rebooting). Default `true`.
     * @param options.disconnectAfterCommand Force a local GATT disconnect if the
     *   device has not dropped the link itself. Default `true`.
     * @param options.timeoutMs              Max time to wait for the device to
     *   disconnect after the command. Default `10000`.
     */
    rebootToDfuBootloader(options?: {
        waitForDisconnect?: boolean;
        disconnectAfterCommand?: boolean;
        timeoutMs?: number;
    }): Promise<void>;
    /**
     * Resolve when the BLE link drops (`gattserverdisconnected`), or after
     * `timeoutMs`. Resolves `true` if the device disconnected, `false` on timeout.
     */
    private _waitForGattDisconnect;
    runTestMode(testPayload: Uint8Array | number[]): Promise<void>;
    runHardwareTest(testId: TestModeId, hwMajor: number, hwMinor?: number, hwInternal?: number): Promise<void>;
    /**
     * Ask the device to stop/exit any running test, including an in-progress
     * hardware test report (TEST_MODE "exit", id 0x00). The firmware acts on this
     * from interrupt context, so it aborts the blocking report promptly instead of
     * running it to completion against a connection no one is reading. Best-effort
     * and safe to call when no test is running.
     */
    stopTestMode(hwMajor?: number, hwMinor?: number, hwInternal?: number): Promise<void>;
    runHardwareTestReport(hwMajor: number, hwMinor?: number, hwInternal?: number, opts?: RunHardwareTestReportOptions): Promise<string>;
    private _buildDebugPayload;
    private _debugIndexArgs;
    private _waitForDebugResponse;
    readDebugCommand(debugId: DebugCommandId, args?: Uint8Array | number[], timeoutMs?: number): Promise<{
        payload: Uint8Array;
    }>;
    sendDebugCommand(debugId: DebugCommandId, args?: Uint8Array | number[], timeoutMs?: number): Promise<{
        payload: Uint8Array;
    }>;
    /**
     * Stream a MAX32674C algorithm-hub firmware image (.msbl) to the device and
     * flash it into the hub via the Maxim bootloader. This is a one-time factory
     * operation: it blocks the device for ~1-2 minutes while the hub flash is
     * erased and each page is written. Only SR68 Pulse+ hardware (the only board
     * carrying the hub) accepts it — other hardware NACKs the BEGIN stage.
     *
     * The image is refused, before anything is sent, unless its header says
     * `msbl` and names the hub's die, `MAX32670`. BEGIN erases the hub's
     * application and the device does not read the target, so an image for
     * another part, such as a MAX32664's (`MAX32660`), would leave the hub empty.
     * The C-keyed and development-keyed builds both name `MAX32670`, so this
     * cannot tell which key an image carries.
     *
     * @param msbl       raw .msbl file bytes
     * @param onProgress optional progress callback (pagesDone, totalPages)
     * @returns the hub application firmware version string read back after flashing
     */
    uploadHubFirmware(msbl: Uint8Array | number[], onProgress?: (pagesDone: number, totalPages: number) => void): Promise<string>;
    /** Build a debug payload `[HUB_FW_UPLOAD, stage, ...stageArgs]`. */
    private _buildHubUploadPayload;
    /** Send one 8208-byte page as in-order <=64-byte chunks; await ACK_NEXT_STAGE. */
    private _sendHubPage;
    /** Best-effort abort: tell the device to reset the hub back to application mode. */
    private _abortHubUpload;
    /** Read the flash lookup table. The read walks the whole flash on-device
     * and can time out on busy sensors, so `retries` re-issues the command
     * (total attempts = retries + 1) before giving up. Non-finite or negative
     * `retries` is treated as 0; rejections are always `Error` instances. */
    readFlashLookupTable(index?: number, timeoutMs?: number, retries?: number): Promise<{
        payload: Uint8Array;
    }>;
    readRealWorldClockScheduler(index?: number): Promise<{
        payload: Uint8Array;
    }>;
    readRealWorldClockSchedulerParsed(index?: number): Promise<VerisenseSchedulerDebugPayload>;
    loadTestLookupTable(index?: number): Promise<{
        payload: Uint8Array;
    }>;
    checkPayloadCrcErrors(index?: number): Promise<{
        payload: Uint8Array;
    }>;
    checkPayloadCrcErrorsParsed(index?: number): Promise<number[]>;
    readEventLog(index?: number): Promise<{
        payload: Uint8Array;
    }>;
    readEventLogParsed(index?: number): Promise<VerisenseEventLogEntry[]>;
    readRecordBufferDetails(index?: number): Promise<{
        payload: Uint8Array;
    }>;
    readRecordBufferDetailsParsed(index?: number): Promise<VerisenseRecordBufferDetails[]>;
    eraseOperationalConfig(): Promise<void>;
    eraseProductionConfig(): Promise<void>;
    clearPendingEvents(): Promise<void>;
    eraseAllLoggedData(timeoutMs?: number): Promise<void>;
    /**
     * Low-level: ask the device to saturate the link with dummy data for
     * `durationMs` milliseconds (debug command 0x0B). The device ACKs immediately
     * and then blasts a fixed 244-byte buffer as fast as the link will accept it.
     *
     * This only starts the blast; it does not measure anything. Prefer
     * {@link runThroughputTest}, which sends this command and measures the
     * throughput actually received at the host.
     *
     * @param durationMs Blast duration in milliseconds (clamped to the protocol's 0..65535 range).
     */
    testDataTransferLoop(durationMs: number): Promise<void>;
    /**
     * Measure the maximum throughput of the link in use, independent of sensor
     * configuration. Asks the device to blast dummy data for `durationMs`
     * (see {@link testDataTransferLoop}) and measures the goodput actually
     * received at the host.
     *
     * Nothing here is BLE-specific: the blast is counted as it arrives on the
     * attached transport, so this measures a Web Serial link as readily as a
     * Web Bluetooth one. Over BLE the rate is governed by the negotiated PHY,
     * connection interval, MTU and packets per connection interval; over serial
     * by that link's own ceiling. Either way it is the real link that is
     * measured, not any sensor's sample rate.
     *
     * The measurement finishes when the device falls silent for `idleMs` after
     * the blast (or when the overall safety timeout elapses).
     *
     * @returns received byte/packet counts and the computed throughput.
     */
    runThroughputTest(opts?: ThroughputTestOptions): Promise<ThroughputTestResult>;
    /**
     * @deprecated Renamed to {@link runThroughputTest}. The old name said BLE,
     * but the measurement counts whatever arrives on the attached transport and
     * is used over Web Serial too. Kept so existing callers — including the
     * consoles running an older vendored build — keep working; it forwards
     * unchanged.
     */
    runBleThroughputTest(opts?: ThroughputTestOptions): Promise<ThroughputTestResult>;
    ledTest(ledIndex: number): Promise<void>;
    /**
     * Run the MAX86xxx PPG LED test — `start` lights the PPG LEDs, `!start`
     * turns them back off.
     *
     * Since DEV-973 (firmware commit `b98c113c3`) the device NACKs this command
     * when it cannot talk to the PPG chip, where it previously ACKed
     * unconditionally. A rejection therefore no longer means "unsupported": on
     * hardware known to carry a MAX86xxx it means the PPG bus is wedged, and the
     * LEDs are unlit *because the test never ran*. Callers must not present that
     * to an operator as a dead-LED fault — see {@link classifyPpgLedTestFailure}
     * for why the NACK cannot be disambiguated from the reply alone.
     *
     * @throws {@link VerisensePpgLedTestError} tagged with a `reason` — every
     *         failure of this command is re-thrown classified.
     */
    max86xxxLedTest(start: boolean): Promise<void>;
    /**
     * PPG support of the connected hardware, from the production config already
     * cached on this client. Deliberately does not read from the device: this is
     * called on a failure path where the unit may be in a bad state, and a
     * second round-trip could turn one classified failure into a timeout.
     */
    private _cachedHardwarePpgSupport;
    startPowerProfilerTest(): Promise<void>;
    requestSystemReset(): Promise<void>;
    startIcPowerConsumptionTest(loopCount: number, stageIntervalMs: number): Promise<void>;
    deleteAllBonds(): Promise<void>;
    private _assertBleLinkDebugSupported;
    readBleLinkParams(): Promise<{
        payload: Uint8Array;
    }>;
    readBleLinkParamsParsed(): Promise<VerisenseBleLinkDebugPayload>;
    optimizeBleLink(): Promise<{
        payload: Uint8Array;
    }>;
    optimizeBleLinkParsed(): Promise<VerisenseBleLinkDebugPayload>;
    private _bleLinkSignature;
    private _bleLinkOptimizedEnough;
    private _isAbortError;
    private _waitWithAbort;
    autoOptimizeBleLink(opts?: BleLinkAutoOptimizeOptions): Promise<BleLinkAutoOptimizeResult>;
    setStreamingMode(enabled: boolean): Promise<void>;
    disconnectRequest(): Promise<{
        payload: Uint8Array;
    }>;
    getOpConfig(): Promise<Uint8Array>;
    private _isErasedBlob;
    private _isZeroBlob;
    private _isUninitializedBlob;
    /**
     * The firmware version the sensor reported in the production config last read,
     * or null when that holds none: nothing read yet, a config that is erased or
     * blank, or a major version of 0xFF. No release has one: it is the erased
     * EEPROM value, and the sentinel a production config is written with before
     * the firmware fills its own version in.
     */
    getReportedFirmwareVersion(): VerisenseFirmwareVersion | null;
    /** {@link getReportedFirmwareVersion}, reading the production config from the
     * sensor first if none is cached. Null, too, when that read fails. */
    private _reportedFirmwareVersion;
    readProductionConfigFromDevice(): Promise<ProductionConfig>;
    readOpConfigFromDevice(): Promise<Uint8Array>;
    /**
     * Push an operational config into every sensor decoder (rates, ranges,
     * channel enables) and cache it as the client's working config. Used
     * automatically after {@link readOpConfigFromDevice}; call it directly when
     * loading a config from a template/file without a device round-trip.
     */
    applyOperationalConfig(opConfigBytes: Uint8Array | number[]): void;
    writeOpConfig(opConfigBytes: Uint8Array | number[]): Promise<void>;
    /** Per-device calibration last read from the device, or null. */
    private _calibration;
    /** The parsed calibration set last read via {@link readCalibrationParsed}, or null. */
    getCalibration(): CalibrationSet | null;
    /**
     * Read the raw calibration blob from the device (CMD_AR_CFG_CALIB). The whole
     * blob (~1 KB) arrives in one response, reassembled across BLE/USB fragments.
     * Requires FW v2.0.4+; older firmware NACKs or times out.
     */
    readCalibration(timeoutMs?: number): Promise<Uint8Array>;
    /**
     * Read + parse the calibration set, cache it, and push it into the IMU
     * decoders so subsequent samples calibrate from per-device values. Call before
     * a logged-data transfer and/or after connect (no-op on FW that lacks it —
     * the call rejects and the decoders keep their full-scale fallback).
     */
    readCalibrationParsed(): Promise<CalibrationSet>;
    /**
     * Write a calibration blob to the device (CMD_AR_CFG_CALIB), chunked in
     * <=128-byte pieces as [offset_lo, offset_hi, ...chunk]. The device reassembles
     * and commits on the final chunk. Requires FW v2.0.4+.
     */
    writeCalibration(blob: Uint8Array, chunkSize?: number): Promise<void>;
    getSensor(name: string | number): SensorBase | null;
    private _abortSync;
    private _finishSync;
    private _handleLoggedPayload;
    private _resetAssembler;
    private _appendStreamBuf;
    private _clearSyncRxBuffers;
    private _isPlausibleHeaderByte;
    private _isPlausibleFrameStart;
    private _resolvePendingCommand;
    private _feedStreamBytes;
    private _handleStreamingPayload;
    /** Snapshot of live stream statistics (throughput / packet-loss). */
    getStreamStats(): StreamStatsSnapshot;
}

/**
 * Verisense Nordic Secure-DFU flow helpers (DEV-845).
 *
 * The byte transport is Nordic's `web-bluetooth-dfu` library (`SecureDfu` +
 * `SecureDfuPackage`, vendored by consuming apps); this module owns everything
 * learned about running that library reliably against Verisense sensors over
 * desktop Chrome/Edge Web Bluetooth:
 *
 * - classification of transient BLE-stack errors vs DFU protocol errors
 * - a fix for the library's swallowed-rejection hang in `sendOperation`
 * - bounded + retried `setDfuMode` (with a full GATT reset between attempts)
 * - the two-phase combined-package update (SoftDevice/bootloader then
 *   application), including resume of an interrupted combined update
 * - the bootloader device-picker filter and packet-pacing defaults
 *
 * The library objects are injected (structurally typed), so this module has no
 * build-time dependency on the vendored scripts. All user-visible progress is
 * reported through an `onStatus` callback; no DOM access happens here.
 */
/**
 * Transient connection/BLE-stack errors worth retrying. "unknown reason"
 * (NotSupportedError) is Chrome-on-Windows' generic wrapper for any GATT
 * operation the OS stack fails without an ATT error code (DEV-845) —
 * typically a startNotifications/write right after a (re)connect, or a
 * link being torn down mid-encryption. Recoverable on retry; DFU protocol
 * errors (wrong image, version too low, ...) never match.
 */
declare const VERISENSE_DFU_TRANSIENT_ERROR_REGEX: RegExp;
/** Total attempts (first try + retries) for the DFU connection-retry helpers. */
declare const VERISENSE_DFU_CONNECT_ATTEMPTS = 3;
/** Delay between DFU connection retries, letting the device finish rebooting. */
declare const VERISENSE_DFU_RETRY_DELAY_MS = 2000;
/** Time allowed for the base image's post-install reboot back into the bootloader. */
declare const VERISENSE_DFU_REBOOT_DELAY_MS = 3000;
/** Bound on `setDfuMode` (connect + notifications + one write): the happy path
 * completes in seconds, so a hit means a genuine stall — including the vendored
 * library's swallowed-rejection case that {@link patchSecureDfuSendOperation}
 * and {@link promiseWithTimeout} exist to catch. */
declare const VERISENSE_DFU_SET_MODE_TIMEOUT_MS = 30000;
/**
 * Per-packet pacing for the firmware transfer, in ms. The packet
 * characteristic is written without response; over Web Bluetooth, Chrome
 * drops packets if it outruns the device, so at 0 ms the first pass can fail
 * object CRC validation and the library silently retries the WHOLE transfer
 * at ~10 ms (the pass that succeeds). Pacing at 10 ms makes the first pass
 * succeed outright. Pass 0 ("fast") for full speed on a known-clean link.
 * (nRF Connect sidesteps this via a wired connectivity dongle rather than
 * the OS BLE stack.)
 */
declare const VERISENSE_DFU_RELIABLE_PACKET_DELAY_MS = 10;
declare const VERISENSE_DFU_FAST_PACKET_DELAY_MS = 0;
/**
 * The Verisense bootloader advertises with a MAC-suffixed name; app-mode
 * sensors ("Verisense-..." without the marker) are deliberately excluded from
 * DFU device pickers to keep them unambiguous. The DFU service UUID is not
 * advertised in app mode, so it cannot be used to widen the filter; it still
 * needs to be granted via `optionalServices` for the GATT connection.
 *
 * Two prefixes exist across the fleet: v3 (BLE+USB) bootloaders advertise
 * "Verisense-DFU-XXXX" — harmonised with their USB product string so the same
 * name identifies a unit on either transport — while fielded v2 (BLE-only)
 * bootloaders advertise "Verisense-BL-XXXX" forever. Pickers must match both.
 */
declare const VERISENSE_DFU_BOOTLOADER_NAME_PREFIX = "Verisense-BL";
declare const VERISENSE_DFU_BOOTLOADER_NAME_PREFIXES: readonly string[];
/**
 * The library's routine object-retransmission notices (e.g. "object failed to
 * validate"). Over Web Bluetooth, firmware packets are written without
 * response and Chrome can drop one if it outruns the device; that makes a
 * 4 KB object's CRC mismatch, so the library transparently re-creates and
 * re-sends that object. The transfer still completes correctly (every object
 * is CRC-checked before Execute, and the bootloader CRC/signature-checks the
 * whole image), so these are non-issues that only alarm users. Real failures
 * still surface via the promise rejection paths.
 */
declare const VERISENSE_DFU_ROUTINE_LOG_REGEX: RegExp;
/** True for library log messages that are routine retransmission noise and
 * should not be surfaced to end users (see {@link VERISENSE_DFU_ROUTINE_LOG_REGEX}). */
declare function isRoutineVerisenseDfuLogMessage(message: string): boolean;
/** "attempt N of M" wording for retry status lines. The retry helpers count
 * attempts DOWN (remaining, including the one that just failed), so the
 * attempt about to start is total - remaining + 2. */
declare function verisenseDfuAttemptLabel(attemptsRemaining: number, totalAttempts?: number): string;
/** A firmware image entry from a Nordic DFU package (`SecureDfuPackage`). */
interface VerisenseDfuImage {
    type?: string;
    initFile?: string;
    imageFile?: string;
    initData: ArrayBuffer;
    imageData: ArrayBuffer;
}
/** Structural view of Nordic's `SecureDfuPackage` (base = SoftDevice /
 * bootloader / both; app = application image). */
interface VerisenseDfuPackage {
    getBaseImage(): Promise<VerisenseDfuImage | null | undefined>;
    getAppImage(): Promise<VerisenseDfuImage | null | undefined>;
}
/** Structural view of the `SecureDfu` instance methods this module drives. */
interface SecureDfuLike {
    /** Resolves with the device when it is already in bootloader mode, or
     * null/undefined after the buttonless reboot command has been sent. */
    setDfuMode(device: BluetoothDevice): Promise<BluetoothDevice | null | undefined>;
    update(device: BluetoothDevice, init: ArrayBuffer, image: ArrayBuffer): Promise<unknown>;
}
interface SecureDfuSendOperationInternals {
    notifyFns: Record<number, {
        resolve: (value: unknown) => void;
        reject: (reason?: unknown) => void;
    }>;
    log(message: unknown): void;
    delayPromise(ms: number): Promise<unknown>;
}
type SecureDfuSendOperation = (this: SecureDfuSendOperationInternals, characteristic: {
    writeValue(value: BufferSource): Promise<unknown>;
}, operation: ArrayLike<number>, buffer?: ArrayBuffer) => Promise<unknown>;
/**
 * Fix the swallowed-rejection hang in `web-bluetooth-dfu` v1.2.1 (DEV-845):
 * upstream `SecureDfu.sendOperation` retries a failed control-point write once
 * after 500 ms, but if the retry ALSO fails the rejection is dropped and the
 * returned promise never settles — the transfer hangs forever. This replaces
 * the method with the same logic as upstream, plus: a second write failure
 * rejects the pending operation.
 *
 * Call once per page load with the vendored `SecureDfu` constructor before
 * creating instances. Safe to call repeatedly (idempotent).
 */
declare function patchSecureDfuSendOperation(SecureDfuCtor: {
    prototype: SecureDfuSendOperationInternals & {
        sendOperation: SecureDfuSendOperation;
    };
}): void;
/** How a DFU-flow error should be presented / handled. */
type VerisenseDfuErrorCategory = 'device-disconnected' | 'stack-operation-failed';
interface VerisenseDfuErrorInfo {
    /** Known Bluetooth-stack failure signature, or null for anything else
     * (including genuine DFU protocol errors, which pass through untouched). */
    category: VerisenseDfuErrorCategory | null;
    /** Plain-language, platform-neutral description for the category, or null.
     * Apps typically append their own platform-specific remediation hint (e.g.
     * "remove the sensor in Windows Bluetooth settings, then retry"). */
    friendlyMessage: string | null;
    /** True when the error matches {@link VERISENSE_DFU_TRANSIENT_ERROR_REGEX}
     * and is worth retrying. */
    transient: boolean;
    /** DOMException/Error name when available, else "GATT error". */
    name: string;
    rawMessage: string;
}
/**
 * Classify known Bluetooth-stack failures seen during Verisense DFU (DEV-845).
 * Two signatures of the same Windows pairing/GATT-cache failure loop:
 * "unknown reason" (NotSupportedError) is the stack failing an operation on a
 * live link, and "GATT Server is disconnected" (NetworkError) is the sensor
 * tearing the link down mid-operation — on units without the firmware fix,
 * typically its ~400 ms security request colliding with a stale pairing key.
 * Unrecognised errors return `category: null` so their raw text passes
 * through unchanged.
 */
declare function classifyVerisenseDfuError(error: unknown): VerisenseDfuErrorInfo;
/**
 * Reject a promise that hasn't settled within `ms`. Used to guard
 * `SecureDfu.setDfuMode()`: the library builds its buttonless branch as
 * `new Promise((resolve, reject) => { startNotifications().then(
 * ...sendOperation...).then(resolve) })` with NO `.catch(reject)`, so if
 * startNotifications() or the button-command write fails the promise never
 * settles. (The {@link patchSecureDfuSendOperation} override makes that write
 * reject rather than hang, which this same missing catch would swallow.)
 * The timeout message deliberately includes "connection" so it matches
 * {@link VERISENSE_DFU_TRANSIENT_ERROR_REGEX} and drives the retry helpers.
 * Kept as a timeout rather than re-implementing setDfuMode so the buttonless
 * reboot logic isn't duplicated, and so it defends against any stall cause.
 */
declare function promiseWithTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T>;
/** A bundled firmware name must be a plain `.zip` filename — no path
 * separators or traversal — so a malformed/hostile manifest can't make an app
 * fetch outside its firmware folder. */
declare function isSafeFirmwareArchiveName(name: unknown): name is string;
/**
 * `navigator.bluetooth.requestDevice()` options for picking a Verisense
 * bootloader (replaces the DFU library's `acceptAllDevices`; see
 * {@link VERISENSE_DFU_BOOTLOADER_NAME_PREFIXES} for why name-prefix only and
 * why there are two). Pass the vendored library's `SecureDfu.SERVICE_UUID`.
 */
declare function buildVerisenseDfuRequestDeviceOptions(dfuServiceUuid: string | number): {
    filters: {
        namePrefix: string;
    }[];
    optionalServices: (string | number)[];
};
interface VerisenseDfuRetryInfo {
    stage: 'set-dfu-mode' | 'update';
    /** Attempts left including the retry about to run. */
    attemptsRemaining: number;
    /** Ready-made "attempt N of M" wording for status lines. */
    attemptLabel: string;
    error: unknown;
}
interface VerisenseDfuFlowOptions {
    /** Total attempts for connection-level retries (default
     * {@link VERISENSE_DFU_CONNECT_ATTEMPTS}). */
    attempts?: number;
    /** Delay between retries (default {@link VERISENSE_DFU_RETRY_DELAY_MS}). */
    retryDelayMs?: number;
    /** Bound on setDfuMode (default {@link VERISENSE_DFU_SET_MODE_TIMEOUT_MS}). */
    setDfuModeTimeoutMs?: number;
    /** Wait after the base image installs, for the reboot back into the
     * bootloader (default {@link VERISENSE_DFU_REBOOT_DELAY_MS}). */
    rebootDelayMs?: number;
    /** User-facing progress text (the same strings the Verisense console shows). */
    onStatus?: (message: string) => void;
    /** Called before each connection-level retry; protocol errors never retry. */
    onRetry?: (info: VerisenseDfuRetryInfo) => void;
}
/**
 * `SecureDfu.update()` with retries on connection-level errors. Combined
 * (SoftDevice+bootloader+application) packages transfer in two parts with a
 * device reset in between; the reconnect for part 2 can fail while the device
 * is still rebooting, so transient errors retry after a settle delay. DFU
 * protocol errors are not retried.
 */
declare function updateVerisenseDfuImageWithRetry(dfu: SecureDfuLike, device: BluetoothDevice, image: VerisenseDfuImage, options?: VerisenseDfuFlowOptions): Promise<void>;
/**
 * `SecureDfu.setDfuMode()` bounded by a timeout and retried on transient
 * errors (DEV-845). setDfuMode (connect + find the buttonless characteristic
 * + startNotifications + write) is where Windows' BLE stack intermittently
 * fails with "GATT operation failed for unknown reason", typically on the
 * first GATT operation after a connect that follows a disconnect. Before each
 * retry the GATT connection is fully torn down so the next attempt starts
 * from a clean link. Protocol errors (e.g. "Unsupported device") are not
 * retried. Resolves like setDfuMode: the device when it is already in
 * bootloader mode, or null after the buttonless reboot command has been sent.
 */
declare function setVerisenseDfuModeWithRetry(dfu: SecureDfuLike, device: BluetoothDevice, options?: VerisenseDfuFlowOptions): Promise<BluetoothDevice | null>;
/**
 * Run a full Verisense DFU transfer from a loaded Nordic DFU package: base
 * image (SoftDevice/bootloader) first when present, then the application
 * image. Resumes interrupted combined updates: a bootloader only installs
 * once per version number, so if a previous (interrupted) attempt already
 * installed this base image the target rejects it with a firmware-version
 * error — that is swallowed and the flow continues to the application image.
 *
 * Progress text is reported via `options.onStatus`; transfer byte progress
 * comes from the `SecureDfu` instance's own "progress" events, which the app
 * subscribes to directly. Rejects with the raw library error on failure (run
 * it through {@link classifyVerisenseDfuError} for display).
 */
declare function runVerisenseDfuUpdate(dfu: SecureDfuLike, device: BluetoothDevice, dfuPackage: VerisenseDfuPackage, options?: VerisenseDfuFlowOptions): Promise<void>;

/** SLIP-encode one frame (terminating END appended; none prepended, matching
 * Nordic's encoder). */
declare function slipEncode(frame: Uint8Array | number[]): Uint8Array;
/**
 * Streaming SLIP decoder: feed arbitrary chunks, get back completed frames.
 * Empty frames (back-to-back ENDs) are dropped, matching Nordic's decoder.
 */
declare class SlipDecoder {
    private _frame;
    private _escaped;
    /** Decode a chunk; returns every frame completed by it (possibly none). */
    push(chunk: Uint8Array): Uint8Array[];
    reset(): void;
}
/** CRC-32 of `data`, continuing from `seed` (pass a previous crc32 result to
 * extend it). Returns an unsigned 32-bit value. */
declare function crc32(data: Uint8Array, seed?: number): number;
/** Request opcodes (identical to the BLE control-point opcodes; over serial,
 * data writes are the explicit OBJECT_WRITE opcode instead of a second
 * characteristic). */
declare const SERIAL_DFU_OP: Readonly<{
    OBJECT_CREATE: 1;
    RECEIPT_NOTIF_SET: 2;
    CRC_GET: 3;
    OBJECT_EXECUTE: 4;
    OBJECT_SELECT: 6;
    MTU_GET: 7;
    OBJECT_WRITE: 8;
    PING: 9;
    RESPONSE: 96;
}>;
declare const SERIAL_DFU_OBJECT_TYPE: Readonly<{
    COMMAND: 1;
    DATA: 2;
}>;
/** Result codes carried in responses (nrf_dfu_response_t). */
declare const SERIAL_DFU_RESULT_NAMES: Readonly<Record<number, string>>;
/** Extended-error codes (nrf_dfu_ext_error_code_t) that follow result 0x0B. */
declare const SERIAL_DFU_EXTENDED_ERROR_NAMES: Readonly<Record<number, string>>;
/**
 * The v3 bootloader's USB identity in DFU mode. Deliberately distinct from
 * the application's CDC port (0x1915/0x520F) so a Web Serial picker — which
 * can only filter on VID/PID — shows exactly the bootloader.
 */
declare const VERISENSE_USB_DFU_VID = 6421;
declare const VERISENSE_USB_DFU_PID = 21023;
/** `navigator.serial.requestPort()` filters for the bootloader's DFU port. */
declare const VERISENSE_USB_DFU_PORT_FILTERS: ReadonlyArray<{
    usbVendorId: number;
    usbProductId: number;
}>;
/**
 * After the firmware ACKs a `DFU_MODE` request received over USB it reboots
 * ~300 ms later (the delay lets the ACK drain), the application port
 * disappears, and the bootloader enumerates as 0x1915/0x521F. Give the OS a
 * moment to enumerate before offering the picker.
 */
declare const VERISENSE_USB_DFU_REENUMERATION_DELAY_MS = 2000;
/**
 * True when a `DFU_MODE` property-write rejection means the unit cannot enter
 * DFU mode from USB: firmware on a BLE-only (v2) bootloader NACKs the request
 * (the reboot would strand the device off the bus until the bootloader's
 * inactivity timeout). The caller should fall back to the BLE DFU flow.
 *
 * Keyed on the DFU_MODE property code (0x6) in the client's NACK message
 * ("Device returned NACK command=0x.. property=0x6", unpadded hex — see
 * `validatePendingResponse` in requestValidation.ts) so NACKs from unrelated
 * requests are never misclassified as "USB DFU unsupported".
 */
declare function isUsbDfuUnsupportedError(error: unknown): boolean;
/** The slice of {@link WebSerialTransport} this module drives (structural, so
 * tests can supply a mock and no import cycle is created). */
interface SerialDfuTransportLike {
    write(data: Uint8Array): Promise<void>;
    onNotify(cb: (data: Uint8Array) => void): () => void;
}
interface VerisenseSerialDfuProgress {
    object: 'init' | 'firmware';
    totalBytes: number;
    currentBytes: number;
}
interface VerisenseSerialDfuOptions {
    /** User-facing progress text (same role as the BLE flow's onStatus). */
    onStatus?: (message: string) => void;
    /** Byte-level transfer progress (same field names as the vendored
     * `SecureDfu` "progress" events, so UI code is shared). */
    onProgress?: (progress: VerisenseSerialDfuProgress) => void;
    /** Diagnostic log lines (protocol chatter; not for end users). */
    onLog?: (message: string) => void;
    /**
     * Bound on each request/response exchange. Execute of the final data object
     * covers the bootloader's signature verification and can take several
     * seconds; the default is generous because USB itself is not the
     * bottleneck.
     */
    requestTimeoutMs?: number;
    /** Attempts per data object before giving up (a CRC mismatch re-creates and
     * re-sends just that object). */
    objectAttempts?: number;
}
declare const VERISENSE_SERIAL_DFU_REQUEST_TIMEOUT_MS = 15000;
declare const VERISENSE_SERIAL_DFU_OBJECT_ATTEMPTS = 3;
/**
 * Nordic secure DFU over a SLIP-framed serial byte stream.
 *
 * One instance drives one transfer session; construct it around a connected
 * transport whose port is the bootloader's DFU port (see
 * {@link VERISENSE_USB_DFU_PORT_FILTERS}) and call {@link update} with the
 * `initData`/`imageData` of each image in the package (base image first when
 * present, application after — same ordering as `runVerisenseDfuUpdate`).
 */
declare class VerisenseSerialDfu {
    private readonly _transport;
    private readonly _options;
    private readonly _decoder;
    private _pending;
    private _unsubscribe;
    private _mtu;
    constructor(transport: SerialDfuTransportLike, options?: VerisenseSerialDfuOptions);
    /** Max unencoded bytes per OBJECT_WRITE frame: worst-case SLIP encoding
     * doubles every byte, plus the terminating END, minus the opcode byte
     * (matches nrfutil's `(mtu - 1) // 2 - 1`). */
    get maxWriteSize(): number;
    /**
     * Transfer one image (init packet + firmware binary). Resolves when the
     * final Execute is acknowledged — for an application image that is the
     * point where the bootloader resets to activate it, which also drops the
     * serial port; the caller should expect the port to disappear.
     */
    update(init: ArrayBuffer, image: ArrayBuffer): Promise<void>;
    private _handshake;
    private _transferInit;
    private _transferFirmware;
    private _writeData;
    private _select;
    private _crcGet;
    private _request;
    private _onData;
}

/**
 * Verisense calibration defaults, hardware/firmware gating, and timestamp helpers.
 *
 * The byte-level codec lives in `calibration.ts`; this module is the host-side
 * single source of truth for the *default* calibration (the mirror of the
 * firmware `AsmCalib_seedDefaults`) plus the small amount of domain logic the UI
 * used to carry: which calibration blocks a board has, the minimum firmware that
 * supports `CMD_AR_CFG_CALIB`, and the 8-byte timestamp encode/decode.
 */

/** Minimum firmware that implements the `CMD_AR_CFG_CALIB` (0x0D) command. */
declare const VERISENSE_CALIBRATION_MIN_FW: VerisenseFirmwareVersion;
/** Whether the given firmware version supports the calibration command. */
declare function supportsVerisenseCalibration(fw: Partial<VerisenseFirmwareVersion> | null | undefined): boolean;
/** Encode Unix-epoch seconds into the 8-byte little-endian calibration `ts`. */
declare function unixSecondsToCalibTsBytes(unixSeconds: number): Uint8Array;
/** Decode the 8-byte little-endian calibration `ts` back to Unix-epoch seconds
 * (0 = default/seeded). */
declare function calibTsBytesToUnixSeconds(ts: ArrayLike<number> | null | undefined): number;
interface VerisenseCalibrationRange {
    /** Full-scale index as stored in the block `range` byte (low 6 bits). */
    code: number;
    /** Display label, e.g. "±2g" / "±250dps". */
    label: string;
    /** Default sensitivity `K` (LSB per physical unit) for this range. */
    sens: number;
}
interface VerisenseCalibrationSensor {
    /** Calibration-domain sensor id (see {@link CalibSensorId}). */
    id: number;
    /** Display label, e.g. "Accelerometer (LSM6DSV)". */
    label: string;
    /** Physical unit of the calibrated output. */
    unit: string;
    /** Default sensor->ASM alignment `R` (row-major 3x3, applied as
     * physical = align · sensor). See VERISENSE_CALIBRATION.md §4. */
    align: number[];
    ranges: VerisenseCalibrationRange[];
}
/**
 * The calibration sensor catalog for a board: the 1st-generation set
 * (LIS2DW12 + LSM6DS3) for 1st-gen hardware, otherwise the 2nd-generation set
 * (LSM6DSV + LIS2DW12 + LIS2MDL). Unknown/offline (no revision) defaults to
 * 2nd-gen. Note id 39 (LIS2DW12) appears in both with a generation-specific
 * alignment, so the catalog must be resolved per hardware revision.
 */
declare function getVerisenseCalibrationSensors(revHwMajor?: number, revHwMinor?: number): VerisenseCalibrationSensor[];
/**
 * Build the default calibration set for a board (bias=0, default sensitivity,
 * default alignment, ts=0). Host-side mirror of `AsmCalib_seedDefaults`; useful
 * for "reset to defaults" and round-trip tests.
 */
declare function buildDefaultVerisenseCalibrationSet(opts: {
    hwVerMajor: number;
    hwVerMinor: number;
    fwVerMajor: number;
    fwVerMinor: number;
    fwVerPatch: number;
}): CalibrationSetInput;
type VerisenseCalibrationAvailability = 'enabled' | 'disabled' | 'hidden';
/**
 * Map each calibration-domain sensor id to whether it is present and usable on
 * the connected hardware:
 *  - `enabled`  — present and recorded from; show + allow edit.
 *  - `disabled` — physically present but not recorded from (LIS2DW12 routed to
 *    the algorithm hub on 2nd-gen SR68); show greyed.
 *  - `hidden`   — not fitted on this hardware.
 *
 * `support` is the result of `getVerisenseHardwareSensorSupport`. A null/absent
 * support object (offline / unknown hardware) reports every sensor `enabled`.
 */
declare function getVerisenseCalibrationSensorAvailability(support: VerisenseHardwareSensorSupport | null | undefined): Record<number, VerisenseCalibrationAvailability>;

/**
 * Shared core for the plain-text factory test reports printed by every Shimmer
 * firmware family — Verisense (`Includes/ASM_common_source/Test/hal_factoryTest.c`)
 * and Shimmer3/Shimmer3R (`log-and-stream-common/Test/shimmer_test.c` plus each
 * board's `hal_FactoryTest.c`).
 *
 * The envelope is identical across families (a `TEST START` banner, a
 * `Firmware version:` line, a body of ` - <verdict>: <detail>` lines, an
 * optional `Overall Result = FAIL (0x…)` bitmask, a `TEST END` banner), so the
 * line loop, the truncation repair, the verdict tiers, the bitmask decode and
 * the CSV writer live here once. Everything a family prints differently is a
 * field of the `FactoryTestGrammar` it passes in.
 *
 * Two properties drive the whole design, and both came from Verisense:
 *
 * 1. **Tests are identified by line content, never by the printed test
 *    number.** Verisense renumbered its ids at firmware v2.00.010, so the same
 *    number means different tests across builds while the descriptive text
 *    stayed stable. Printed ids are still recorded per test and collected into
 *    an observed id-to-name map, which is what decodes the fail mask — so the
 *    mask is read correctly under either numbering.
 *
 * 2. **The report format is unversioned and still changing.** Nothing here
 *    throws: unrecognized test lines become generic entries, unrecognized text
 *    is preserved verbatim in `unparsedLines`, and the caller keeps the raw
 *    report alongside the parse.
 */
/** Verdict carried by a single report line. */
type FactoryTestVerdict = 'PASS' | 'FAIL' | 'WARNING' | 'NOT_APPLICABLE' | 'INFO' | 'UNKNOWN';
/** A value extracted from the report, as it should land in a spreadsheet cell. */
type FactoryTestMetricValue = number | string | boolean;
/** One test as it appeared in the report. */
interface FactoryTestResult {
    /** The test number printed in *this* report, or null if the line carried
     * none (Shimmer3 prints no numbers at all). Not stable across firmware
     * versions — see `name`. */
    id: number | null;
    /** Canonical snake_case key derived from the line's content. Stable across
     * firmware versions; this is what column names are built from. */
    name: string;
    /** Human-readable test name, e.g. `'VD6283TX Light sensor'`. */
    label: string;
    verdict: FactoryTestVerdict;
    /** The report text for this test, sub-lines joined with `' | '`. */
    detail: string;
    metrics: Record<string, FactoryTestMetricValue>;
}
/** Overall verdict block printed just before the TEST END banner. */
interface FactoryTestOverall {
    /** null when the report never reached its footer (e.g. a blank board aborts
     * the run at the Shimmer model test), and for the suites that print no
     * overall verdict at all (the LED walks). */
    result: 'PASS' | 'FAIL' | null;
    failMaskHex: string | null;
    failMask: number | null;
    /** Canonical names of the tests whose bits are set, resolved through the ids
     * actually observed in this report. */
    failedTestNames: string[];
}
/** The fields every family's parse result carries. */
interface FactoryTestReportParsedBase {
    /** The TEST START banner was found. */
    ok: boolean;
    /** The TEST END banner was found — a report can be valid but truncated. */
    complete: boolean;
    /** Dotted firmware version from the `Firmware version:` line, e.g. `'2.00.024'`. */
    firmwareVersion: string | null;
    overall: FactoryTestOverall;
    /** Tests in the order they were printed. */
    tests: FactoryTestResult[];
    /** Every metric merged into one flat map — one spreadsheet column per key. */
    metrics: Record<string, FactoryTestMetricValue>;
    /** Lines no rule recognized. Never dropped, so nothing is silently lost. */
    unparsedLines: string[];
    /** Anomalies worth surfacing (repaired truncation, stripped progress dots…). */
    parserWarnings: string[];
}
/** One content rule: the first whose `match` hits the line body wins. */
interface FactoryTestClassifier {
    name: string;
    label: string;
    match: RegExp;
    /** Column holding this test's verdict. Defaults to `<name>_result`. */
    resultKey?: string;
    extract?: (body: string, out: Record<string, FactoryTestMetricValue>) => void;
}
/** What a grammar hook is handed for the line it is being offered. */
interface FactoryTestLineContext<R extends FactoryTestReportParsedBase> {
    /** The result being built. */
    result: R;
    /** The flat, report-wide metrics map. */
    metrics: Record<string, FactoryTestMetricValue>;
    /** The test this line would attach to, or null between tests. */
    current: FactoryTestResult | null;
    /** Append a test to the report; returns the entry that ended up holding it
     * (a different object when `mergeRepeatedNames` folded it into an earlier
     * test of the same name). */
    pushTest: (test: FactoryTestResult) => FactoryTestResult;
    /** Append this line's text to the open test's `detail`. */
    addDetail: (line: string) => void;
    /** Record a parser warning. */
    warn: (message: string) => void;
}
/** A hook offered one trimmed line; returns true when it consumed it. */
type FactoryTestLineRule<R extends FactoryTestReportParsedBase> = (trimmed: string, ctx: FactoryTestLineContext<R>) => boolean;
/**
 * Everything one firmware family prints differently.
 *
 * Flags default to off, which is the Verisense behaviour the shared core was
 * extracted from: a grammar that sets none of them parses exactly as the
 * standalone Verisense parser did.
 */
interface FactoryTestGrammar<R extends FactoryTestReportParsedBase> {
    /** Test-number prefix, e.g. `'WS_TEST'` or `'S3R_TEST'`. Also seeds the
     * fallback name for a test no classifier recognized (`ws_test_0027`). */
    idToken: string;
    /** Content rules, matched in order against the text after the id prefix. */
    classifiers: FactoryTestClassifier[];
    /** Section headers that carry no data but end the open test's sub-line run. */
    sectionHeadings: RegExp;
    /** Line starts that may appear glued onto the end of a previous line, because
     * the firmware assembles each line in a fixed-size buffer and drops the CRLF
     * of anything that overruns it. */
    repairAnchors: RegExp[];
    /** `Firmware version:` line; capture group 1 is the dotted version. */
    firmwareVersion?: RegExp;
    /** LED test heading; capture group 1 is the printed id, if the family prints
     * one inside the heading. */
    ledHeading?: RegExp;
    /** Classifier name that means "this line is the LED test", so an id line for
     * it is routed through `ledTest` as the heading would have been. */
    ledClassifierName?: string;
    /** Name/label for the `index`-th LED test block in the report. */
    ledTest?: (index: number, id: number | null) => {
        name: string;
        label: string;
    };
    /** Operator-visual narration lines belonging to the open LED test. */
    ledNarration?: RegExp;
    /** Second chance to name a test whose line content no classifier recognized,
     * from the number the firmware printed. Content still wins, because the
     * numbering is the part that has moved between firmware releases; this is
     * for the lines that carry a bare verdict and no describing words at all
     * (Shimmer3R prints ` - S3R_TEST_0026 - PASS` for the microphone). A name
     * found here is looked up among the classifiers for its label and extractor. */
    testNameById?: (id: number) => string | undefined;
    /** Name used for a fail-mask bit whose id was never seen in this report.
     * Defaults to `<idToken lowercased>_00NN`. */
    maskTestName?: (id: number) => string;
    /** Accept ` - PASS: …` lines that carry no test number, as Shimmer3 prints
     * them. Off for families that always print a number. */
    idlessVerdictLines?: boolean;
    /** Attach an unrecognized *indented* line to the open test as detail rather
     * than filing it under `unparsedLines`. */
    attachIndentedSubLines?: boolean;
    /** Fold a second test of the same canonical name into the first,
     * worst-verdict-wins (Shimmer3/3R print one line per ADS1292R chip, and one
     * line per LED, for what is a single test). */
    mergeRepeatedNames?: boolean;
    /** Fold transport-mangled characters before parsing. Defaults to the degree
     * sign normalizer. */
    normalizeText?: (text: string) => string;
    /** Identification lines printed above the first test. */
    headerLine?: FactoryTestLineRule<R>;
    /** Indented continuation lines belonging to a test. */
    subLine?: FactoryTestLineRule<R>;
    /** Last chance before a line is filed as unparsed. */
    extraLine?: FactoryTestLineRule<R>;
}
/** Which firmware family printed a report. */
type FactoryTestReportFamily = 'verisense' | 'shimmer3r' | 'shimmer3' | 'unknown';
/**
 * Guess which firmware family printed a report.
 *
 * The test-number prefix is decisive when one is printed. Shimmer3 (MSP430)
 * prints none, so it is recognized by its section headings instead — which
 * also means an LED-states walk, printed by identical shared code on both
 * Shimmer boards and carrying no numbers, reports as `'shimmer3'` whichever
 * board ran it. That is the right parse either way: with no ids to resolve,
 * the two Shimmer grammars differ only in names this report does not contain.
 */
declare function detectFactoryTestReportFamily(text: string): FactoryTestReportFamily;
/**
 * Render a parsed report as two CSV rows (header, values): the caller's `meta`
 * columns first, then the parsed metrics sorted by name. A metric whose name
 * collides with a meta column is dropped in favour of the meta value — the
 * caller's identity columns are authoritative, and a duplicated header name
 * breaks most CSV consumers.
 */
declare function factoryTestReportToCsvRows(parsed: FactoryTestReportParsedBase, meta?: Record<string, string | number | boolean | null>): string[];

/**
 * Verisense grammar for the shared factory-test report parser.
 *
 * The report is printed by `Includes/ASM_common_source/Test/hal_factoryTest.c`.
 * Everything generic about it — the banners, the verdict tiers, the truncation
 * repair, the `Overall Result` bitmask decode and the CSV writer — now lives in
 * `../factoryTest/report.ts`, shared with the Shimmer3/3R families. What is
 * left here is what only Verisense prints: the `WS_TEST_` numbering, the
 * twenty content rules, the MCU header block and the indented production-config
 * and NAND blocks.
 *
 * Two properties drive the design, and both are Verisense's:
 *
 * 1. **Tests are identified by line content, never by the printed
 *    `WS_TEST_00NN` number.** The IDs were renumbered at firmware v2.00.010
 *    (the LF-crystal test took 0003 and everything from the old 0003 up to
 *    0019 shifted by one), so the same number means different tests across
 *    builds while the descriptive text stayed stable. Printed IDs are still
 *    recorded per test and collected into an observed id-to-name map, which is
 *    what decodes the `Overall Result = FAIL (0x…)` bitmask — so the mask is
 *    read correctly under either numbering.
 *
 * 2. **The report format is unversioned and still changing.** Nothing here
 *    throws: unrecognized test lines become generic entries, unrecognized text
 *    is preserved verbatim in `unparsedLines`, and the caller keeps the raw
 *    report alongside the parse.
 */
/** Verdict carried by a single report line. */
type VerisenseFactoryTestVerdict = FactoryTestVerdict;
/** A value extracted from the report, as it should land in a spreadsheet cell. */
type VerisenseFactoryTestMetricValue = FactoryTestMetricValue;
/** One test as it appeared in the report. */
type VerisenseFactoryTestResult = FactoryTestResult;
/** Overall verdict block printed just before the TEST END banner. */
type VerisenseFactoryTestOverall = FactoryTestOverall;
/** MCU header block printed above the first test. */
interface VerisenseFactoryTestMcuInfo {
    macId: string | null;
    deviceId: string | null;
    part: string | null;
    variant: string | null;
    lastResetHex: string | null;
    lastResetReasons: string | null;
    bootCount: number | null;
}
/** The indented production-config block printed by the Shimmer model test. */
interface VerisenseFactoryTestModelInfo {
    name: string | null;
    srRevision: string | null;
    manufacturingOrder: string | null;
    macSuffix: string | null;
    advertisingPrefix: string | null;
    passkeyId: string | null;
    passkeyKind: string | null;
}
/** Everything a single report yields. */
interface VerisenseFactoryTestReportParsed extends FactoryTestReportParsedBase {
    /** Which `WS_TEST_00NN` numbering this report uses, derived from the firmware
     * version. Informational: parsing never depends on it. */
    idScheme: 'legacy' | 'v2_00_010' | 'unknown';
    mcu: VerisenseFactoryTestMcuInfo;
    model: VerisenseFactoryTestModelInfo | null;
}
/**
 * Parse a full Verisense factory test report into structured metrics.
 *
 * Never throws: malformed or unrecognized input comes back with `ok: false`
 * and/or its lines preserved in `unparsedLines`.
 */
declare function parseVerisenseFactoryTestReport(text: string): VerisenseFactoryTestReportParsed;
/**
 * Render a parsed report as two CSV rows (header, values): the caller's `meta`
 * columns first, then the parsed metrics sorted by name. A metric whose name
 * collides with a meta column is dropped in favour of the meta value — the
 * caller's identity columns are authoritative, and a duplicated header name
 * breaks most CSV consumers.
 */
declare const verisenseFactoryTestReportToCsvRows: typeof factoryTestReportToCsvRows;

/**
 * Shimmer3 and Shimmer3R grammar for the shared factory-test report parser.
 *
 * The report envelope is printed by the shared LogAndStream code
 * (`log-and-stream-common/Test/shimmer_test.c:22-61`) and is byte-identical to
 * the Verisense one; the body comes from each board's own file:
 *
 * - Shimmer3R: `Shimmer_Driver/hal_FactoryTest.c`, which numbers every test
 *   `S3R_TEST_00NN` and sets bit n-1 of the `Overall Result = FAIL (0x…)` mask
 *   (`Shimmer_Driver/hal_FactoryTest.h:96-124`). The numbers are sparse — 0003,
 *   0007-0026 and 0028 — and 0027 appears only in the LED heading, never in the
 *   mask, because the LED walk is an operator-visual check with no verdict.
 * - Shimmer3 (MSP430): `Shimmer_Driver/5xx_HAL/hal_FactoryTest.c:65-420`, which
 *   prints no numbers at all and never sets the mask, so its report always ends
 *   `Overall Result = PASS` and its tests are identified purely by content.
 * - The operational-LED-state walk, `log-and-stream-common/Test/
 *   shimmer_test_leds_states.c`, is shared by both boards and prints neither
 *   numbers nor an overall verdict.
 *
 * Because the numbering is the volatile part, content rules resolve a test
 * first and the id table only answers for the lines that carry a bare verdict
 * and no describing words (the microphone prints ` - S3R_TEST_0026 - PASS`).
 *
 * Nothing here throws: empty, truncated and unrecognized input all come back as
 * a result with `ok: false` and the lines preserved.
 *
 * HARDWARE-VERIFY: every line shape below is transcribed from firmware source,
 * not from a report captured off a bench unit. The Shimmer3R BT module version
 * string and the SD card CID line in particular are reconstructed from their
 * `sprintf` formats.
 */
/** Which of the two Shimmer boards printed a report. */
type ShimmerFactoryTestReportFamily = 'shimmer3r' | 'shimmer3' | 'unknown';
/** The `- I/O status:` block, printed by both boards. */
interface ShimmerFactoryTestIoStatus {
    docked: boolean | null;
    btConnected: boolean | null;
    buttonPressed: boolean | null;
    usbConnected: boolean | null;
}
/** MCU identification block printed under the `MCU:` heading. */
interface ShimmerFactoryTestMcuInfo {
    /** The Bluetooth module's MAC, printed under `BT Module:`. */
    macId: string | null;
    deviceId: string | null;
    revisionId: string | null;
    uniqueId: string | null;
    /** Shimmer3 only; the MSP430 decodes its reset cause to words. */
    lastResetReason: string | null;
    /** Shimmer3R only: the LSE drive level the boot bring-up settled on. */
    lseDrive: string | null;
    io: ShimmerFactoryTestIoStatus;
}
/** The daughter-card identity printed by the Shimmer model test. */
interface ShimmerFactoryTestModelInfo {
    name: string | null;
    srRevision: string | null;
}
/** Everything a single Shimmer3/3R report yields. */
interface ShimmerFactoryTestReportParsed extends FactoryTestReportParsedBase {
    family: ShimmerFactoryTestReportFamily;
    /** `Date (yyyy-mm-dd):` from the report header, Shimmer3R only. */
    reportDate: string | null;
    /** `Time (hh:mm:ss):` from the report header, always UTC, Shimmer3R only. */
    reportTimeUtc: string | null;
    mcu: ShimmerFactoryTestMcuInfo;
    model: ShimmerFactoryTestModelInfo | null;
}
/**
 * Shimmer3R test numbers, from the bitmask enum in
 * `Shimmer_Driver/hal_FactoryTest.h:96-124`. Bit n-1 of the `Overall Result`
 * mask is test n.
 *
 * 0027 is deliberately absent: the shipped reports already print
 * `LED test (S3R_TEST_0027)`, so the number is spoken for, but the LED walk has
 * no pass/fail bit and can never appear in the mask.
 */
declare const SHIMMER3R_FACTORY_TEST_ID_NAMES: Readonly<Record<number, string>>;
/**
 * Matched in order against the text following the test number (or, on
 * Shimmer3, following the bare `- `); first hit wins. Every pattern keys on
 * wording rather than on a number, so one list serves both boards and survives
 * a renumbering.
 */
declare const SHIMMER_FACTORY_TEST_CLASSIFIERS: FactoryTestClassifier[];
/**
 * Parse a Shimmer3 or Shimmer3R factory test report into structured metrics.
 *
 * The family is detected from the report itself, so the caller does not have to
 * know which board it is talking to — useful because the same page drives both.
 * A report from neither board still parses under the id-less grammar and comes
 * back with `family: 'unknown'` and a parser warning saying so.
 *
 * Never throws: empty, truncated and garbage input all return a result.
 */
declare function parseShimmerFactoryTestReport(text: string): ShimmerFactoryTestReportParsed;
/**
 * Render a parsed report as two CSV rows (header, values): the caller's `meta`
 * columns first, then the parsed metrics sorted by name. A metric whose name
 * collides with a meta column is dropped in favour of the meta value.
 */
declare function shimmerFactoryTestReportToCsvRows(parsed: ShimmerFactoryTestReportParsed, meta?: Record<string, string | number | boolean | null>): string[];

export { ADC_BITS, ADC_VREF_VOLTS, ASM_COMMAND, ASM_PROPERTY, AUDIO_FAULT, AUDIO_FILE, AUDIO_FILE_OPEN_REASON, AUDIO_FINGERPRINT_FILE, AUDIO_GAIN_PRESET, AUDIO_MODE, AUDIO_MODE_BYTE, AUDIO_MODE_OPTIONS, AUDIO_OPCODES, AUDIO_STATE, AUDIO_STATUS_BITS, AUDIO_STATUS_LENGTH, AUDIO_STATUS_VERSION, AudioFileFormatError, BASE_HARDWARE_IDS, BATTERY_DIVIDER_RATIO, BLE_LINK_MIN_FW, BLUETOOTH_MODULE_VERSIONS, BMP581_MIN_FIRMWARE, BRAND_BLE_MAX_CHARS, BRAND_BLE_MAX_CHARS_SHIMMER3, BRAND_BT_CLASSIC_MAX_CHARS, BRAND_PLATFORM, BRAND_RECORD_HOST_OFFSET, BRAND_RECORD_LAYOUT_VER, BRAND_RECORD_MAGIC, BRAND_RECORD_SIZE, BRAND_USB_MANUFACTURER_MAX_CHARS, BRAND_USB_PRODUCT_MAX_CHARS, BT_FEATURE, BUTTON_LOGGING, BUTTON_LOGGING_OPTIONS, BUTTON_LOG_MODE, BUTTON_MODE, BUTTON_MODE_OPTIONS, BYTE_STREAM_LINK, BaseShimmerClient, CALIB_READ_SOURCE, CALIB_SENSOR_ID_BY_GROUP, CHANNEL_FORMATS, CHANNEL_FORMAT_OVERRIDES, CHANNEL_UNITS, CHARGING_STATUS_BYTE, CHOP_FREQUENCY_LABELS, COMPARATOR_THRESHOLD_LABELS, CONSENSYS_UNKNOWN_DEVICE, CONVERSION_MODE_LABELS, CRC_MODE, CalibQuality, CalibSensorId, DATA_RATE_LABELS, DATA_RATE_OPTIONS, DEBUG_COMMAND_ID, DEFAULT_RECONNECT_POLICY, DEFAULT_TRIAL_NAME, DERIVED_GYRO_ON_THE_FLY_CAL, EVENT_CHANNEL, EVENT_CHANNEL_OPCODES, EVENT_CHANNEL_STATUS_LENGTH, EVENT_FILE, EVENT_FILE_OPEN_REASON, EVENT_FRAME_LENGTH, EVENT_INPUT, EVENT_RECORD_FLAG, EVENT_RECORD_TYPE, EVENT_TICKS_PER_SECOND, EXG_ANY_MASK, EXG_BANK_LENGTH, EXG_CHIP1, EXG_CHIP2, EXG_CONFLICTING_SENSORS, EXG_KNOBS, EXG_PRESET_ARRAYS, EXG_REG8_STATUS_INDEX, EXG_REGS_RESPONSE, EXG_REGS_RESPONSE_PAYLOAD_LENGTH, EXG_VREF_VOLTS, EventFileFormatError, ExgKnobError, ExgKnobValueError, ExgRespirationLockedError, FACTORY_TEST_ACK_TIMEOUT_MS, FACTORY_TEST_DRAIN_IDLE_MS, FACTORY_TEST_IDLE_FLOOR_MS, FACTORY_TEST_NACK_MESSAGE, FW_ID$1 as FW_ID, FactoryTestError, GAIN_LABELS, GAIN_OPTIONS, GAIN_VALUES, GET_EXG_REGS_COMMAND, GSR_NAME, GSR_RANGE_NAME, GSR_RESISTANCE_NAME, GYRO_ON_THE_FLY_THRESHOLD_DPS, GyroOnTheFlyCal, IF820_OTA, IF820_OTA_COMMAND, IF820_OTA_DEFAULT_CHUNK_SIZE, IF820_OTA_FAST_CHUNK_SIZE, IF820_OTA_FIRST_WRITE_TIMEOUT_MS, IF820_OTA_MIN_CHUNK_SIZE, IF820_OTA_MIN_SENSOR_FIRMWARE, IF820_OTA_RECONNECT_ATTEMPTS, IF820_OTA_RECONNECT_DELAY_MS, IF820_OTA_RESPONSE_TIMEOUT_MS, IF820_OTA_SAFE_CHUNK_SIZE, IF820_OTA_SERVICE_UUIDS, IF820_OTA_STATUS, IF820_OTA_TRANSIENT_ERROR_REGEX, IF820_OTA_VERIFY_TIMEOUT_MS, INERTIAL_UNITS, INFOMEM_ADDR_FLAT, INFOMEM_ADDR_LEGACY, ANY_VERSION as INFOMEM_ANY_VERSION, BIT_SHIFT as INFOMEM_BIT_SHIFT, FW_ID as INFOMEM_FW_ID, GENERAL_CALIBRATION_LENGTH as INFOMEM_GENERAL_CALIBRATION_LENGTH, HW_ID as INFOMEM_HW_ID, MASK as INFOMEM_MASK, MAX_SYNC_NODES as INFOMEM_MAX_SYNC_NODES, INFOMEM_PAGE_SIZE, INFOMEM_SAMPLING_CLOCK_FREQ, INFOMEM_SIZE, INFOMEM_VALIDITY_BYTES, INPUT_SELECTION_LABELS, INVALID_ZERO_WINDOW_TICKS, If820OtaError, LEAD_OFF_COMPARATOR_OPTIONS, LEAD_OFF_CURRENT_LABELS, LEAD_OFF_CURRENT_OPTIONS, LEAD_OFF_DETECTION_LABELS, LEAD_OFF_DETECTION_OPTIONS, LEAD_OFF_FREQUENCY_LABELS, LIS2DW12_LOW_POWER_MAX_HZ, LIS2DW12_ODR, LOG_TRIGGERS, LOG_TRIGGER_OPTIONS, LSM6DSV_ODR, LogStartRefusedError, LoopbackTransport, MAX32674_TENTHS_PER_UNIT, MAX_CALIB_DUMP_BYTES, MAX_WINDOW_DIVISOR, NEED_MORE, NEW_IMU_EXP_REV, NORDIC_DFU_BUTTONLESS_WITHOUT_BONDS, NORDIC_DFU_BUTTONLESS_WITH_BONDS, NORDIC_DFU_OP_ENTER_BOOTLOADER, NORDIC_DFU_SERVICE, NUS_RX, NUS_SERVICE, NUS_TX, OPCODES, OP_IDX, ObjectCluster, PACKET_OVERHEAD_RESPONSE_DATA, PACKET_OVERHEAD_RESPONSE_OTHER, POWER_DOWN_LABELS, PRESSURE_CALIBRATION_RESPONSE_MAX_PAYLOAD, PRESSURE_COEFFICIENT_BYTES, PRESSURE_NAME, PRESSURE_SENSOR_ID, PRESSURE_SENSOR_ID_BY_KIND, REFERENCE_ELECTRODE_OPTIONS, REORDER_PERIODS, RESPIRATION_CONTROL_LABELS, RESPIRATION_FREQUENCY_LABELS, RESPIRATION_FREQUENCY_OPTIONS, RESPIRATION_PHASE_32KHZ_LABELS, RESPIRATION_PHASE_64KHZ_LABELS, RESYNC, RLD_REFERENCE_SIGNAL_LABELS, RtcDriftMonitor, SCALAR_CALIBRATORS, SC_CALIB_FORMAT_VERSION, SC_CAL_QUALITY_MASK, SC_CAL_QUALITY_SHIFT, SC_CAL_RANGE_MASK, SC_DATA_LEN_IMU, SC_GLOBAL_HEADER_BYTES, SC_SENSOR, SC_SENSOR_NAMES, SDK_VERSION, SDLOG_CLOCK_FREQ, SDLOG_DATA_TYPE_BYTES, SDLOG_FW_ID, SDLOG_HEADER_LENGTH, SDLOG_HW_ID, SDLOG_SYNC_BLOCK_LENGTH, SDLOG_SYNC_OFFSET_LENGTH, SDLogHeaderBitmask, SD_ATTR_DIR, SD_ATTR_NAME_TRUNCATED, SD_BLOCK_PAYLOAD_DEFAULT, SD_BLOCK_PAYLOAD_MAX, SD_BLOCK_PAYLOAD_MIN, SD_COMPANION_KINDS, SD_DATA_ROOT, SD_MAX_PATH_LEN, SD_STATUS, SD_TRANSFER_MIN_FIRMWARE, SD_TRANSFER_OPCODES, SD_XFER, SENSOR_RULE_CONFLICTS, SERIAL_DFU_EXTENDED_ERROR_NAMES, SERIAL_DFU_OBJECT_TYPE, SERIAL_DFU_OP, SERIAL_DFU_RESULT_NAMES, SET_EXG_REGS_COMMAND, SHIMMER3R_DEFAULTS, SHIMMER3R_FACTORY_TEST_ID_NAMES, SHIMMER3R_INQ_CHANNELS_OFFSET, SHIMMER3R_INQ_NUM_CHANNELS_OFFSET, SHIMMER3R_LINK_CRC_MIN_FIRMWARE, SHIMMER3R_RESPONSE_PAYLOAD_LENGTHS, SHIMMER3R_SR_BOARD_IDS, SHIMMER3R_STATUS_PUSH_BUFFER_FIX_FIRMWARE, SHIMMER3R_TWO_BYTE_STATUS_MIN_FIRMWARE, ACK as SHIMMER3_ACK, SHIMMER3_ADXL371_ACCEL_RANGE_OPTIONS, SHIMMER3_ADXL371_ACCEL_RATE_OPTIONS, SHIMMER3_BMP180_PRESSURE_RESOLUTION_OPTIONS, SHIMMER3_BMP280_PRESSURE_RESOLUTION_OPTIONS, SHIMMER3_BMP390_PRESSURE_OVERSAMPLING_OPTIONS, SHIMMER3_BMP390_PRESSURE_RATE_OPTIONS, SHIMMER3_BMP581_PRESSURE_OVERSAMPLING_OPTIONS, SHIMMER3_BMP581_PRESSURE_RATE_OPTIONS, SHIMMER3_BT_BAUD_RATE_OPTIONS, SHIMMER3_DEFAULTS, SHIMMER3_FACTORY_TEST_TYPE, SHIMMER3_FACTORY_TEST_TYPES, SHIMMER3_GSR_RANGE_CONDUCTANCE_OPTIONS, SHIMMER3_GSR_RANGE_RESISTANCE_OPTIONS, SHIMMER3_INFOMEM_FIELD_GROUPS, SHIMMER3_INFOMEM_FIELD_SCHEMA, SHIMMER3_INQ_CHANNELS_OFFSET, SHIMMER3_INQ_CONFIG_LENGTH, SHIMMER3_INQ_CONFIG_OFFSET, SHIMMER3_INQ_NUM_CHANNELS_OFFSET, SHIMMER3_LIS2DW12_ACCEL_RANGE_OPTIONS, SHIMMER3_LIS2DW12_ACCEL_RATE_HPM_OPTIONS, SHIMMER3_LIS2DW12_ACCEL_RATE_LPM_OPTIONS, SHIMMER3_LIS2MDL_MAG_RANGE_OPTIONS, SHIMMER3_LIS2MDL_MAG_RATE_OPTIONS, SHIMMER3_LIS3MDL_ALT_MAG_RANGE_OPTIONS, SHIMMER3_LIS3MDL_ALT_MAG_RATE_OPTIONS, SHIMMER3_LSM303AH_ACCEL_RANGE_OPTIONS, SHIMMER3_LSM303AH_ACCEL_RATE_HR_OPTIONS, SHIMMER3_LSM303AH_ACCEL_RATE_LPM_OPTIONS, SHIMMER3_LSM303AH_MAG_RANGE_OPTIONS, SHIMMER3_LSM303AH_MAG_RATE_OPTIONS, SHIMMER3_LSM303DLHC_ACCEL_RANGE_OPTIONS, SHIMMER3_LSM303DLHC_ACCEL_RATE_HR_OPTIONS, SHIMMER3_LSM303DLHC_ACCEL_RATE_LPM_OPTIONS, SHIMMER3_LSM303DLHC_MAG_RANGE_OPTIONS, SHIMMER3_LSM303DLHC_MAG_RATE_OPTIONS, SHIMMER3_LSM6DSV_ACCEL_GYRO_RATE_OPTIONS, SHIMMER3_LSM6DSV_ACCEL_RANGE_OPTIONS, SHIMMER3_LSM6DSV_GYRO_RANGE_OPTIONS, SHIMMER3_MPU9X50_ACCEL_RANGE_OPTIONS, SHIMMER3_MPU9X50_GYRO_RANGE_OPTIONS, SHIMMER3_MPU9X50_MAG_RATE_OPTIONS, NACK as SHIMMER3_NACK, NEED_MORE$1 as SHIMMER3_NEED_MORE, SHIMMER3_OLD_IMU_MAG_FORMATS, SHIMMER3_RESPONSE_PAYLOAD_LENGTHS, RESYNC$1 as SHIMMER3_RESYNC, SHIMMER3_SAMPLING_CLOCK_FREQ, SHIMMER3_SAMPLING_RATES_HZ, SHIMMER3_SENSOR_LABELS, SHIMMER3_SPP_SERIAL_OPTIONS, SHIMMER3_SPP_UUID, SHIMMER3_SR_BOARD_IDS, SHIMMER3_STATUS_PAYLOAD_BYTES, SHIMMER_FACTORY_TEST_CLASSIFIERS, SHIMMER_PLATFORM_NAMES, SHIMMER_SR_BOARD_NAMES, SHIMMER_SR_ID_PAGE_SIZE, SHIMMER_UART_CRC_INIT, SMARTDOCK_BASE_CMD, SMARTDOCK_CONNECTION_TYPE, SMARTDOCK_DEFAULTS, SMARTDOCK_LINE_TERMINATOR, SOUND_LEVEL_CHANNEL_ID, SOUND_LEVEL_COUNTS_PER_DB, SOUND_LEVEL_NAME, SOUND_LEVEL_NO_LEVEL, SOUND_LEVEL_UNIT, SR_BOARD, STALE_KXTC9_DEFAULT_OFFSET, STALE_KXTC9_DEFAULT_SENSITIVITY, STALE_LN_ACCEL_DEFAULT_WARNING, STREAM_MODE, SdLogFormatError, SdTransferError, SensorADC, SensorBase, SensorBitmapShimmer3, SensorLIS2DW12, SensorLSM6DS3, SensorLSM6DSV, SensorMAX32674, SensorMLX90632, SensorPPG, SensorVD6283, Shimmer3Client, Shimmer3RClient, SlipDecoder, SmartDockClient, StreamStatsTracker, StreamTimeline, TEMPERATURE_NAME, TEST_MODE_ID, TEST_SIGNAL_FREQUENCY_LABELS, TICKS_PER_MS, TICKS_PER_SECOND, TIMESTAMP_FIELD, UART_COMPONENT, UART_CONFIG_COMMANDS, UART_DOCK_BAUD_RATE, UART_PACKET_CMD, UART_PACKET_HEADER, UART_PROP, UNIX_TIMESTAMP_NAME, UNKNOWN_CHANNEL_ASSUMED_BYTES, UnknownExgKnobError, VERISENSE_BLE_SCHEDULE_DEFAULTS, VERISENSE_BLE_SCHEDULE_RANGES, VERISENSE_BLE_SYNC_SCHEDULES, VERISENSE_BLUETOOTH_OFF_MIN_FW, VERISENSE_CALIBRATION_MIN_FW, VERISENSE_DEFAULT_PASSKEY_BY_ID, VERISENSE_DFU_BOOTLOADER_NAME_PREFIX, VERISENSE_DFU_BOOTLOADER_NAME_PREFIXES, VERISENSE_DFU_CONNECT_ATTEMPTS, VERISENSE_DFU_FAST_PACKET_DELAY_MS, VERISENSE_DFU_REBOOT_DELAY_MS, VERISENSE_DFU_RELIABLE_PACKET_DELAY_MS, VERISENSE_DFU_RETRY_DELAY_MS, VERISENSE_DFU_ROUTINE_LOG_REGEX, VERISENSE_DFU_SET_MODE_TIMEOUT_MS, VERISENSE_DFU_TRANSIENT_ERROR_REGEX, VERISENSE_HUB_PPG_WITHOUT_ALGORITHM_MIN_FW, VERISENSE_HW_MAJOR_FRIENDLY_NAMES, VERISENSE_MAX_PLAUSIBLE_UNIX_SECONDS, VERISENSE_OPERATIONAL_FIELD_FALLBACK_GROUP_ID, VERISENSE_OPERATIONAL_FIELD_GROUPS, VERISENSE_OPERATIONAL_FIELD_GROUP_SENSOR, VERISENSE_OPERATIONAL_FIELD_SCHEMA, VERISENSE_OP_CONFIG_BYTE_SIZE, VERISENSE_PPG_ENABLE_KEYS, VERISENSE_SENSOR_ENABLE_FIELDS, VERISENSE_SENSOR_RATE_DEFAULT_GROUPS, VERISENSE_SERIAL_DFU_OBJECT_ATTEMPTS, VERISENSE_SERIAL_DFU_REQUEST_TIMEOUT_MS, VERISENSE_STREAM_CSV_TIME_COLUMNS, VERISENSE_STREAM_SENSOR_LABELS, VERISENSE_USB_DFU_PID, VERISENSE_USB_DFU_PORT_FILTERS, VERISENSE_USB_DFU_REENUMERATION_DELAY_MS, VERISENSE_USB_DFU_VID, VOLTAGE_REFERENCE_LABELS, VerisenseBleDevice, VerisensePpgLedTestError, VerisenseSerialDfu, WIRED_DEFAULTS, NEED_MORE$2 as WIRED_NEED_MORE, RESYNC$2 as WIRED_RESYNC, WebBluetoothTransport, WebSerialTransport, WiredShimmerClient, allowsSingleTouch, appendCrc, applyAudioModeRules, applyButtonLogModeRules, applyDuplicateSuffix, applyExgKnobEdits, applyExgMustBeBits, applyExgPreset, applyImuCalibration, applySensorToggle, applyTcxoRule, asmRtcBytesToUnixSeconds, asmRtcMinutesBytesToUnixSeconds, assertShimmerSrBoardWritable, audioFingerprintRecordTicks, audioGainPresetOf, audioModeOf, audioModeRecordsSpeech, audioSampleTicks, badResponseReason, baseHardwareType, battAdcToVoltage, battVoltageToPercentage, brandNameProblem, buildAbortCmd, buildBaseCommand, buildBlankBrandRecord, buildBrandRecord, buildDefaultVerisenseCalibrationSet, buildDeleteCmd, buildFreeSpaceCmd, buildGetExgRegsCommand, buildHeader, buildListDirCmd, buildMemReadPayload, buildMemWritePayload, buildMessage, buildParsedCsvFileName, buildProductionConfigPayload, buildReadCmd, buildReadPacket, buildSelectSlotCommand, buildSetExgRegsCommand, buildSetFactoryTestCommand, buildShimmer3Schema, buildShimmerSrIdPage, buildStatCmd, buildStreamSchema, buildUartPacket, buildUploadBinaryFileName, buildVerisenseAdvertisedName, buildVerisenseDfuRequestDeviceOptions, buildWritePacket, buttonModeOf, calibSensorIdForGroup, calibTsBytesToUnixSeconds, calibrateExgSample, calibrateGsrChannel, calibrateGsrDataToResistanceFromAmplifierEq, calibrateGsrSample, calibrateShimmer3RAdcChannel, calibrateStreamFrame, calibrateU12AdcValue, calibrateVector3, calibrationBlobCrc, canRecordPressesWith, channelFormatsFor, channelIdToSensorBit, channelLayoutDiffersByGeneration, checkConfigBytesValid, checkImuRateCoversPacketRate, checkSensorRules, checkVerisenseAlgorithmHubConfig, checkWrAccelRateCoversPacketRate, classifyBaseResponse, classifyFactoryTestAckPacket, classifyLiteProtocolAck, classifyPpgLedTestFailure, classifyVerisenseDfuError, clearExgResolutionFlags, compareIf820Versions, compareInfoMemExcluding, compareVerisenseFirmwareVersion, compensateBmp180, compensateBmp280, compensateBmp390, compensateBmp581, compensatePressure, computeVerisensePairingPin, consensysBackupSegments, consensysMacFolderName, correctAudioMode, correctButtonLogMode, crc16_ccitt_false, crc32, crcTrailerBytes, createBlankVerisenseOperationalConfig, createCsvRecorder, createCsvTableWriter, createVerisenseStreamRecorder, csvCell, csvRow, decodeButtonLogMode, decodeExgRegisters, decodeExgRegsResponse, decodeSdLogFile, decodeSdLogValue, decodeSdSession, decodeVerisenseBleOptimizationResult, defaultDeviceName, defaultTrialIdentity, defaultVerisensePasskeyForId, deleteDownloadedFromCard, deriveExpPower, deriveLis2dw12AccelRate, deriveLis2dw12ConfigOnEnableChange, deriveLsm6dsvAccelGyroRate, deriveLsm6dsvRateOnEnableChange, deriveShimmer3FirmwareVersionCode, deriveVerisenseMacIdFromName, describeAudioFault, describeAudioMode, describeAudioState, describeButtonLogMode, describeEventRecord, describePlatformSupport, describeSensorRules, describeShimmerHardware, describeVerisenseChargerStatus, detectExgPreset, detectFactoryTestReportFamily, deviceWriteDivergentRanges, divisorToSamplingRate, doesPressToggleLogging, doesUndockStartLogging, downloadCsvBlob, downloadSdTree, drainByteStream, encodeAudioMode, encodeButtonLogMode, encodeExgRegisters, encodeSdPath, enforceVerisenseBluetoothOffFirmwareGuard, enforceVerisenseCommsChannelInterlock, ensureDirectoryPath, enumerateSdTree, evaluateParsedFileSplit, eventChannelBoardSupport, eventFrameLength, eventTicksToUnixMs, exgBanksEqualIgnoringStatus, exgChannelMillivoltFactor, exgConflictingSensors, exgKnobOptions, exgPresetLabel, exgRateSettingFromFreq, exgResolutionFromSensors, expectedVerisenseStreamSensorIds, expectedVerisenseStreamSensorIdsFromConfig, extractBaseLine, factoryTestReportToCsvRows, fatDateTimeToDate, formatByteArrayAsHex, formatByteAsHex, formatPendingEventProperties, formatSchedulerPayloadForLog, formatSdImportStamp, formatShimmerSrBoardName, formatShimmerSrCode, formatStatusPayloadForLog, formatVerisenseChargerStatus, formatVerisenseFirmwareVersion, formatVerisenseHardwareRevision, formatVerisenseUnixAndHuman, fwCompare, generateCalibDump, generateInfoMem, generateKinematicCalibBlock, generationFromHardwareVersion, getDefaultCalibration, getFirstPayloadIndex, getGroupDefaults, getOversamplingRatioADS1292R, getVerisenseCalibrationSensorAvailability, getVerisenseCalibrationSensors, getVerisenseHardwareCapabilities, getVerisenseHardwareFriendlyName, getVerisenseHardwareRevision, getVerisenseHardwareSensorSupport, getVerisenseStreamSensorLabel, getVerisenseStreamingBatteryVoltageMultiplier, getVerisenseSupportedOperationalFieldGroupIds, groupForCalibSensorId, gsrRangeForSample, gyroOnTheFlyWindow, hasSensorBit, hhmmToMinutesSinceMidnight, if820OtaSensorSupport, if820OtaStatusText, inferShimmer3Generation, inferVerisenseChargerChipFamily, inferVerisenseLookupBankCount, infoMemFieldsFor, inquiryNumChannelsOffset, interpretShimmer3InquiryResponse, isAckCommand, isAudioFaultFatal, isBadResponse, isBmp581PresentPerSrNumber, isButtonDisabled, isCrcMode, isDoublePress, isExgRespirationEnabled, isGenerationSensitiveChannel, isGyroOnTheFlyEnabled, isIf820OtaTransientError, isIf820UpdateAvailable, isLoggingDisabled, isNackCommand, isNewImuSensors, isRoutineVerisenseDfuLogMessage, isSafeFirmwareArchiveName, isSameShimmerSrBoard, isSdLoggingFirmware, isShimmerSrBoardAtLeast, isShimmerSrBoardValid, isStaleKxtc9DefaultCalibration, isSupportedEightByteDerivedSensors, isSupportedMpl, isSupportedRtcConfigViaUart, isSupportedSdLogSync, isTtlInputEnabled, isUniformByteArray, isUsbDfuUnsupportedError, isVerisenseBluetoothEnabled, isVerisenseGsrSupportedHardware, isVerisenseLightDarkChannelEnabled, isVerisenseLipoBatteryHardware, isVerisensePpgLedTestError, isVerisenseSecondGenerationHardware, joinAudioMode, joinButtonMode, keepsLinkCrcWhenSensingStops, lis2dw12AccelRateHz, listShimmerSrBoards, localCivilUnixSecondsNow, logTriggersOf, lsm6dsvAccelGyroRateHz, macShortId, makeKinematicCalibration, matrixInverse3x3, matrixMultiply3x3, minutesSinceMidnightToHHMM, msToRtcBytesLE, nearestUserButtonEnable, nextAvailableDuplicateFileName, nextReconnectDelayMs, normalizeBytePayload, normalizeOperationalConfig, nudgeGsrResistance, objectClusterColumns, objectClusterRow, padVerisenseOperationalConfig, parseActiveSlot, parseAudioFingerprintFile, parseAudioFingerprintHeader, parseAudioFingerprintRecord, parseAudioStatus, parseAudioWavHeader, parseBatteryStatus, parseBleLinkDebugPayload, parseBluetoothModuleVersion, parseBmp180Coefficients, parseBmp280Coefficients, parseBmp390Coefficients, parseBrandRecord, parseCalibDump, parseCalibrationBlob, parseDeleteRsp, parseEventChannelStatus, parseEventFile, parseEventFrame, parseEventLogPayload, parseEventRecord, parseExpansionBoard, parseFreeSpaceRsp, parseHeader, parseHexByteString, parseInfoMem, parseKinematicCalibBlock, parseListDirRsp, parseLookupTablePayload, parseMacId, parseMessage, parsePayloadCrcErrorBankIndexes, parsePendingEvents, parsePressureCalibrationResponse, parseProductionConfigPayload, parseProductionConfigPayloadFull, parseRecordBufferDetailsPayload, parseSchedulerDebugPayload, parseSdLogHeader, parseSdSessionName, parseSdTrialFolderName, parseShimmer3DeviceVersionResponse, parseShimmer3FwVersionResponse, parseShimmer3StatusBytes, parseShimmerFactoryTestReport, parseSlotOccupancy, parseSmartDockVersion, parseStatRsp, parseStatusPayload, parseUartPacket, parseVerisenseAdvertisedName, parseVerisenseFactoryTestReport, parseVersionInfo, patchSecureDfuSendOperation, planStreamResume, promiseWithTimeout, readExgField, readExgKnobs, readInfoMemFieldValue, readVerisenseOperationalFieldValue, reconnectDelayMs, recordsAudioFingerprint, recordsButtonPresses, recordsRawAudio, reorderWindowTicks, requireShimmer3FactoryTestType, requiresExpansionPower, resolveChannelFormat, resolveFieldIndex, resolveHardwarePpgSupport, resolveInfoMemLayout, resolveReconnectPolicy, resolveVerisenseSensorRateFieldKey, respirationPhaseOptions, runIf820OtaUpdate, runVerisenseDfuUpdate, samplingRateHzFromDivider, samplingRateToDivisor, sdCompanionKindOf, sdCompanionPathFor, sdCrc16, sdDataPathForCompanion, sdMessageSpan, sdStatusToString, sdXferStatusToString, selectDumpCalibrations, sensorAvailability, sensorConflicts, sensorRuleLabel, sensorRuleMask, serializeCalibrationBlob, setExgFieldPreserving, setVerisenseDfuModeWithRetry, setVerisenseOperationalBitRange, shimmer3ControlMessageLength, shimmer3FactoryTestTypeInfo, shimmer3RMayRecordAudio, shimmer3RRecordsAudio, shimmer3SensorLabel, shimmer3SupportsBatteryRequest, shimmer3SupportsExg, shimmer3SupportsSetFeature, shimmer3SupportsStatusRequest, shimmer3UsesThreeByteTimestamp, shimmer3rControlMessageLength, shimmerFactoryTestReportToCsvRows, shimmerUartCrcByte, shimmerUartCrcCalc, shimmerUartCrcCheck, shouldOverrideCalibration, slipEncode, soundLevelDbA, soundLevelEnabled, soundLevelSupportedByReadback, splitAudioMode, splitButtonMode, startAutoReconnect, statusPayloadBytesFor, summariseExgBanks, summariseExgCalibration, supportsVerisenseBluetoothOff, supportsVerisenseCalibration, supportsVerisenseMagnetometer, transportAdvice, transportAvailability, tryExtractSdMessage, twoByteCrcOverrunsStatusPush, unixSecondsToAsmRtcBytes, unixSecondsToCalibTsBytes, updateExgSetting, updateVerisenseDfuImageWithRetry, utcToLocalCivilMillis, verifyCrc, verisenseDeviceFileTag, verisenseDfuAttemptLabel, verisenseFactoryTestReportToCsvRows, verisensePpgNeedsAlgorithmHub, verisenseStreamCsvKey, verisenseStreamCsvLayout, whenIf820OtaDeviceIdle, wiredPacketLength, withPressRecording, withSoundLevel, withoutPressRecording, writeInfoMemFieldValue, writeVerisenseOperationalFieldValue };
export type { ADCBatterySample, ADCGSRSample, ADCPayloadSample, AckVerdict, ActivityAtDrop, ApplicableExgPreset, AsmCommand, AsmProperty, AudioFileIdentity, AudioFingerprintChunk, AudioFingerprintFile, AudioFingerprintHeader, AudioFingerprintRecord, AudioModeParts, AudioStatus, AudioWavHeader, AutoReconnectAbandonReason, AutoReconnectAbandoned, AutoReconnectAttempt, AutoReconnectFailure, AutoReconnectHandle, AutoReconnectOptions, AutoReconnectOutcome, AutoReconnectResult, AutoReconnectTimers, Availability, BleLinkAutoOptimizeOptions, BleLinkAutoOptimizeResult, BleLinkAutoOptimizeSample, BleLinkAutoOptimizeStopReason, BleThroughputTestOptions, BleThroughputTestResult, BluetoothModuleFamily, BluetoothModuleVersion, BluetoothModuleVersionEntry, Bmp180Coefficients, Bmp280Coefficients, Bmp390Coefficients, Bmp581DetectionContext, BrandRecord, BrandRecordFields, BuildStreamSchemaOptions, ButtonLogModeBehaviour, ButtonLogModeSettings, ButtonLogging, ButtonMode, ButtonModeParts, CalibDump, CalibDumpRecord, CalibDumpVersion, CalibReadSource, CalibratedGsr, CalibrationBlock, CalibrationBlockInput, CalibrationSet, CalibrationSetInput, ChannelFormat, ChannelUnit, ChargingStatus, CompensatedPressure, CrcMode, CsvByteSink, CsvDownload, CsvFileResult, CsvRecorder, CsvRecorderColumn, CsvRecorderFrame, CsvRecorderLog, CsvRecorderOptions, CsvTableWriter, CsvTableWriterOptions, Cyw20820VersionDetails, DebugCommandId, DecodedExgRegisters, DeviceKind, DeviceMode, DeviceWriteDivergentRanges, DiscoveredDevice, DownloadSdTreeOptions, DrainOptions, DrainResult, DrainVerdict, DropReason, DumpCalibrationsByGroup, EvaluateParsedSplitInput, EventChannelBoardSupport, EventChannelStatus, EventFile, EventFileHeader, EventRecord, ExgApplyBoard, ExgApplyInput, ExgApplyResult, ExgBanks, ExgCalibrationSource, ExgCalibrationSummary, ExgChannelSettings, ExgChipIndex, ExgFieldName, ExgFieldValue, ExgGainValue, ExgKnobEdit, ExgKnobField, ExgKnobOption, ExgLeadOffSettings, ExgPreset, ExgResolution, ExgRespirationSettings, ExgRldSettings, ExgSampleResolution, ExgStatusBits, ExgTestSignalSettings, ExpansionBoardInfo, FactoryTestClassifier, FactoryTestFailureReason, FactoryTestGrammar, FactoryTestLineContext, FactoryTestLineRule, FactoryTestMetricValue, FactoryTestOverall, FactoryTestReportFamily, FactoryTestReportParsedBase, FactoryTestResult, FactoryTestRunOptions, FactoryTestState, FactoryTestVerdict, FieldKind, GenerateInfoMemOptions, GroupDefaults, GyroOnTheFlyInfo, IShimmerClient, If820OtaCharacteristicLike, If820OtaDeviceLike, If820OtaGattServerLike, If820OtaOptions, If820OtaProgress, If820OtaResult, If820OtaSensorIdentity, If820OtaSensorSupport, If820OtaServiceLike, ImuCalibration, ImuFamily, ImuRateCoverage, InertialCalibration, InertialGroup, InfoMemCalibrationBlocks, InfoMemContext, InfoMemDeviceConfig, InfoMemFieldDefinition, InfoMemFieldGroup, InfoMemFieldKind, InfoMemFieldOption, InfoMemFieldSubgroup, InfoMemImuConfig, InfoMemLayout, InfoMemSdConfig, KinematicCalibration, LIS2DW12Sample, LSM6DS3Sample, LSM6DSVSample, Lis2dw12AccelDefaults, LogTriggers, LoopbackTransportOptions, LoopbackWrite, MAX32674Sample, MLX90632Sample, MessageLengthFn, NavigatorLike, ObjectClusterColumn, ObjectClusterColumnOptions, OpIdx, Opcode, PPGChannelSample, PPGSample, ParseKinematicOptions, ParsedSplitReason, PendingEventPropertyLabel, PlatformSupport, PressureCalibration, PressureCoefficients, PressureSensorKind, ProductionConfig, ProductionConfigBuildOptions, ProductionConfigFull, ReconnectPolicy, RtcDriftMonitorOptions, RtcDriftSample, RtcDriftSampleEvent, RtcDriftSampleInput, RunHardwareTestReportOptions, SdCardSpace, SdCompanionKind, SdDataFrame, SdDestinationLayout, SdDirEntry, SdExtractResult, SdFileStat, SdListDirPage, SdLogCalibrationBytes, SdLogChannel, SdLogChannelCalibrationInfo, SdLogChannelSpec, SdLogDataType, SdLogDecodeOptions, SdLogDecodeResult, SdLogExpansionBoard, SdLogFormatErrorCode, SdLogHeader, SdLogImuRanges, SdLogPressureSensor, SdLogRecord, SdMessage, SdOneShotResponse, SdRemoteFile, SdRemoteTree, SdStatusFrame, SdTransferProgress, SdTransferSummary, SecureDfuLike, SensorAvailability, SensorBitmapShimmer3Key, SensorField, SensorGate, SensorMap, SensorRuleChange, SensorRuleCheck, SensorRuleDescription, SensorRuleKey, SensorRuleState, SensorRuleViolation, SensorStreamStats, SensorToggleResult, SerialDfuTransportLike, Shimmer3ChannelField, Shimmer3ClientOptions, Shimmer3DeviceStatus, Shimmer3DeviceVersion, Shimmer3FactoryTestType, Shimmer3FactoryTestTypeInfo, Shimmer3FwVersion, Shimmer3Generation, Shimmer3InquiryResult, Shimmer3RClientOptions, Shimmer3RFramingOptions, Shimmer3SensorLabel, Shimmer3SensorOption, Shimmer3StreamSchema, ShimmerClientOptions, ShimmerFactoryTestIoStatus, ShimmerFactoryTestMcuInfo, ShimmerFactoryTestModelInfo, ShimmerFactoryTestReportFamily, ShimmerFactoryTestReportParsed, ShimmerGeneration, ShimmerHardwareDescription, ShimmerSrBoard, ShimmerSrBoardChoice, ShimmerTransport, ShimmerTransportKind, SlotOccupancy, SmartDockActiveSlot, SmartDockClientOptions, SmartDockConnectionType, SmartDockHardwareType, SmartDockInfo, SmartDockResponseKind, SmartDockVersionInfo, StreamCalibrationInfo, StreamCalibrationSource, StreamCalibrationState, StreamContribution, StreamLossStats, StreamPacket, StreamResumeAction, StreamSchemaBase, StreamSchemaField, StreamStamp, StreamStatsSnapshot, StreamTimelineOptions, TestModeId, ThroughputTestOptions, ThroughputTestResult, TimelineSource, TimelineState, TimestampBits, TimestampFmt, TransferLoggedDataOptions, TransferLoggedDataResult, TransportCapabilities, TransportKind, TransportNeed, TransportScanner, TransportWriteOptions, UartComponent, UartComponentProperty, UartPacketCmd, UartPermission, UartRxPacket, Unsubscribe, VD6283Sample, VerisenseAdvertisedNameParts, VerisenseAlgorithmHubConfigIssue, VerisenseAlgorithmHubConfigIssueCode, VerisenseBleLinkDebugPayload, VerisenseBleOptimizationResult, VerisenseBleSyncSchedule, VerisenseCalibrationAvailability, VerisenseCalibrationRange, VerisenseCalibrationSensor, VerisenseChargerChipFamily, VerisenseClientOptions, VerisenseCommandResponse, VerisenseConnectRetryInfo, VerisenseConnectWithRetryOptions, VerisenseDfuErrorCategory, VerisenseDfuErrorInfo, VerisenseDfuFlowOptions, VerisenseDfuImage, VerisenseDfuPackage, VerisenseDfuRetryInfo, VerisenseEventLogEntry, VerisenseFactoryTestMcuInfo, VerisenseFactoryTestMetricValue, VerisenseFactoryTestModelInfo, VerisenseFactoryTestOverall, VerisenseFactoryTestReportParsed, VerisenseFactoryTestResult, VerisenseFactoryTestVerdict, VerisenseFirmwareVersion, VerisenseHardwareCapabilities, VerisenseHardwareRevision, VerisenseHardwareRevisionSource, VerisenseHardwareSensorSupport, VerisenseImuGeneration, VerisenseLookupTableEntry, VerisenseLookupTablePayload, VerisenseMessage, VerisenseOperationalField, VerisenseOperationalFieldDefinition, VerisenseOperationalFieldGroupDefinition, VerisenseOperationalFieldKind, VerisenseOperationalFieldOption, VerisenseOperationalSensorEnableField, VerisensePpgLedTestFailureReason, VerisenseRecordBufferDetails, VerisenseSchedulerDebugPayload, VerisenseSchedulerDebugPayloadForLog, VerisenseSensorRateDefaultField, VerisenseSensorRateDefaultGroup, VerisenseSerialDfuOptions, VerisenseSerialDfuProgress, VerisenseStatusPayload, VerisenseStatusPayloadForLog, VerisenseStreamCsvColumn, VerisenseStreamCsvFile, VerisenseStreamCsvLayout, VerisenseStreamFileProgress, VerisenseStreamFileResult, VerisenseStreamRecorder, VerisenseStreamRecorderOptions, VerisenseStreamRecordingResult, VerisenseStreamSensorEnables, VerisenseUnixAndHumanTimestamp, WebBluetoothTransportOptions, WebSerialTransportOptions, WiredBatteryStatus, WiredIdentity, WiredShimmerClientOptions, WiredVersionInfo, WrAccelRateCoverage };
