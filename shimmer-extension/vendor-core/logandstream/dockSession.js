/**
 * One device on a serial port that speaks the dock protocol, run as bindings/HOST.md's USB link
 * says: the port's bytes to `DockProtocol.receive`, its writes to the port in order, `tick` at its
 * deadlines, and the port's loss reported. Each command resolves with its result, as
 * `ShimmerSession`'s do; the dock has no streaming, so there are no samples.
 *
 * A configuration write sets the device's clock to this host's first, by default, as Consensys
 * writes a docked device's configuration (C ABI 31): `writeConfiguration(data, { setClock: false })`
 * leaves the clock alone for that write, and `setClockWithConfiguration(false)` for every write.
 *
 *     const session = new DockSession(lib, new UsbSerialLink(await requestUsbSerialPort()));
 *     await session.start();                       // opens the port, then identifies the device
 *     const volts = (await session.readBattery()).volts;
 */
import { boardValues } from "./core.js";
import { NAME_RECORD_OFFSET, NAME_RECORD_SIZE } from "./dock.js";
import { EventType, NameField, State, monotonicMs, nameOf, } from "./types.js";
/** How long `start()` waits for the device to be identified and its configuration read. */
const CONNECT_MS = 30000;
/** The names over the dock, as `ShimmerSession`'s names results number a read and a write. */
const NAMES_READ = 0x69;
const NAMES_WRITE = 0x67;
/** A device on a USB serial port, through the dock protocol (`LogAndStream.dock()`). */
export class DockSession {
    link;
    protocol;
    lib;
    /** What connecting said of the device, e.g. "Shimmer3R GSR+ (SR48-8-1), LogAndStream v1.01.016,
     * MAC E747AA7D2F31". */
    identity = null;
    /** The latest battery reading. */
    battery = null;
    /** The bytes the last expansion board memory read gave, kept for its result. */
    memory = null;
    clockMs = null;
    handlers;
    pending = [];
    /** `whenFactoryTestIdle` waiters, resolved once the session leaves FACTORY_TESTING or ends. */
    idle = [];
    connected = null;
    timer;
    writing = Promise.resolve();
    ended = null;
    started = false;
    closed = false;
    /** A session over `link`, which `start()` opens. */
    constructor(lib, link, handlers = {}) {
        this.lib = lib;
        this.link = link;
        this.handlers = handlers;
        this.protocol = lib.dock();
    }
    get state() {
        return this.protocol.state;
    }
    /** The MAC the device answered with; null before. */
    get macAddress() {
        return this.protocol.macAddress;
    }
    /** The configuration bytes the device holds, as last read. */
    get configuration() {
        return this.protocol.configuration;
    }
    /** The device's calibrations (`DockProtocol.calibrations`): empty until the configuration is read. */
    get calibrations() {
        return this.protocol.calibrations;
    }
    /** What to tell a person about the device's calibrations (`DockProtocol.calibrationWarnings`). */
    get calibrationWarnings() {
        return this.protocol.calibrationWarnings;
    }
    /** The configuration bytes the firmware rewrites on a write (`DockProtocol.configRewrittenRanges`). */
    get configRewrittenRanges() {
        return this.protocol.configRewrittenRanges;
    }
    /** The sampling rate the configuration sets, in Hz; NaN before it is read. */
    get samplingRate() {
        const c = this.protocol.editConfiguration();
        if (!c)
            return Number.NaN;
        try {
            return c.samplingRate;
        }
        finally {
            c.close();
        }
    }
    /** The configuration the device holds, to edit; null before it is read. */
    editConfiguration() {
        return this.protocol.editConfiguration();
    }
    /** Whether `writeConfiguration` sets the device's clock first, unless told otherwise
     * (`DockProtocol.clockWithConfiguration`). True unless turned off. */
    get clockWithConfiguration() {
        return this.protocol.clockWithConfiguration;
    }
    /** Turns the clock setting before every configuration write off (false) or back on
     * (`DockProtocol.setClockWithConfiguration`). Sends nothing. */
    setClockWithConfiguration(on) {
        this.protocol.setClockWithConfiguration(on);
    }
    /** Opens the port, then identifies the device and reads its configuration: resolves once READY.
     * Rejects if the port does not open, the protocol fails, or not READY within 30 s. */
    async start() {
        if (this.ended !== null)
            throw new Error(this.ended);
        if (this.closed || this.started)
            throw new Error("a session is started once");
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
            this.ended = `the port did not open: ${e instanceof Error ? e.message : String(e)}`;
            throw new Error(this.ended, { cause: e });
        }
        if (this.ended !== null)
            throw new Error(this.ended);
        if (this.closed)
            throw new Error("the session is closed");
        const ready = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.connected = null;
                reject(new Error(`the device was not identified within ${CONNECT_MS / 1000} s (the protocol is ${nameOf(State, this.state)})`));
            }, CONNECT_MS);
            this.connected = {
                resolve: () => (clearTimeout(timeout), resolve()),
                reject: (e) => (clearTimeout(timeout), reject(e)),
            };
        });
        this.apply(this.protocol.connect());
        return ready;
    }
    /** The battery: its volts, percent and charger status. */
    async readBattery() {
        await this.complete(this.request(() => this.protocol.readBattery()));
        return this.battery;
    }
    /** The device's clock, in milliseconds since the Unix epoch. */
    async readRealTimeClock() {
        await this.complete(this.request(() => this.protocol.readRealTimeClock()));
        return this.clockMs;
    }
    /** The boards to offer when programming this device's SR number, for its hardware
     * (`LogAndStream.srBoards`); a hardware not yet identified is offered the Shimmer3's. */
    srBoards() {
        return this.lib.srBoards(this.protocol.deviceIdentity?.hardwareVersion ?? 0);
    }
    /** Programs the board's SR number, its identity page, then reads it back
     * (`DockProtocol.writeExpansionBoard`); resolves with its result, complete only if the board read
     * back is the one written. Factory work: the device keeps what it decided from its old board
     * until it restarts. */
    async writeExpansionBoard(boardId, revision, specialRevision) {
        boardValues(boardId, revision, specialRevision); // a RangeError before the request is queued
        const r = await this.request(() => this.protocol.writeExpansionBoard(boardId, revision, specialRevision));
        return { complete: r.complete, message: r.message };
    }
    /** Sets the device's clock to now, or to `atMs`, milliseconds since the Unix epoch, as
     * `ShimmerSession.setRealTimeClock` does: the dock sends the time it is given when the frame goes
     * (`DockProtocol.setRealTimeClock`). Resolves once the device acknowledges it. Rejects, sending
     * nothing, for an `atMs` that is not a whole number from 0. */
    async setRealTimeClock(atMs) {
        if (atMs !== undefined && (!Number.isSafeInteger(atMs) || atMs < 0)) {
            throw new RangeError(`the clock is set to a whole number of milliseconds from 0, not ${atMs}`);
        }
        await this.complete(this.request(() => atMs === undefined ? this.protocol.setRealTimeClock() : this.protocol.setRealTimeClock(monotonicMs(), atMs)));
    }
    /** The Bluetooth module's own version text (empty if the firmware has none). */
    async readBluetoothModuleVersion() {
        return (await this.complete(this.request(() => this.protocol.readBluetoothModuleVersion()))).message;
    }
    /** Writes configuration bytes the host built: by default the device's clock set from this host's
     * first, as Consensys does, then the changed chunks, then read back. If the clock is not set, no
     * chunk is sent. A result that is not complete is a result: its message says why.
     *
     * `setClock` sets the clock first (true) or leaves it alone (false) for this write alone; not
     * given, `clockWithConfiguration` decides. The setting is as it was afterwards. */
    async writeConfiguration(data, { setClock } = {}) {
        const r = await this.request(() => {
            if (setClock === undefined)
                return this.protocol.writeConfiguration(data);
            // The core takes the setting when the write is called, so it can go back straight after.
            const was = this.protocol.clockWithConfiguration;
            this.protocol.setClockWithConfiguration(setClock);
            try {
                return this.protocol.writeConfiguration(data);
            }
            finally {
                this.protocol.setClockWithConfiguration(was);
            }
        });
        return { complete: r.complete, samplingRate: this.samplingRate, message: r.message };
    }
    /** Reads the configuration again over the dock, as `start()` read it, replacing `configuration`
     * (`DockProtocol.readConfiguration`); resolves with the bytes now held. Rejects, saying why, if
     * the read did not complete. */
    async readConfiguration() {
        await this.complete(this.request(() => this.protocol.readConfiguration()));
        return this.protocol.configuration;
    }
    /** Reads `length` bytes of the configuration memory from `address` (0 its first byte), as
     * `ShimmerSession.readConfigurationMemory` does; resolves with them. The dock reads the whole
     * configuration (`DockProtocol.readConfiguration`), which `configuration` then holds, and this
     * gives the range asked for. Rejects, sending nothing, for a range outside the configuration, and
     * with the result's message if the read is not complete. */
    async readConfigurationMemory(address, length) {
        const size = this.protocol.configuration.length;
        if (!Number.isInteger(address) || !Number.isInteger(length) || address < 0 || length < 1 || address + length > size) {
            throw new Error(`the configuration memory read: ${length} byte(s) at ${address} is outside offsets 0 to ${size - 1}`);
        }
        await this.complete(this.request(() => this.protocol.readConfiguration()));
        return this.protocol.configuration.slice(address, address + length);
    }
    /** Reads the name record from the expansion board's memory into `protocol.names`. */
    async readNames() {
        const why = this.protocol.namesUnsupported();
        if (why !== null)
            return { command: NAMES_READ, complete: false, valid: null, message: `names read: not sent; ${why}` };
        const r = await this.request(() => this.protocol.readExpansionBoardMemory(NAME_RECORD_OFFSET, NAME_RECORD_SIZE));
        if (!r.complete)
            return { command: NAMES_READ, complete: false, valid: null, message: `names read: ${r.message}` };
        const valid = this.protocol.readNames(this.memory);
        const problem = this.protocol.namesProblem;
        const message = valid ? "names read: the record is valid" : `names read: the record is not valid (${problem}); the sensor uses its stock names`;
        return { command: NAMES_READ, complete: true, valid, message };
    }
    /** Writes the name record of these names, then reads it back: complete if read back as written.
     * A name the device would not take is refused unsent. */
    async writeNames(names) {
        const why = this.protocol.namesUnsupported();
        if (why !== null)
            return { command: NAMES_WRITE, complete: false, valid: null, message: `names write: not sent; ${why}` };
        const record = this.protocol.buildNames(names);
        if (record === null) {
            const fields = [NameField.BT_CLASSIC, NameField.BLE, NameField.USB_PRODUCT, NameField.USB_MANUFACTURER];
            const typed = [names.btClassic, names.ble, names.usbProduct, names.usbManufacturer];
            const problem = fields.map((f, i) => this.protocol.nameProblem(f, typed[i])).find((p) => p !== null);
            return { command: NAMES_WRITE, complete: false, valid: null, message: `names write: not sent; ${problem ?? "no record"}` };
        }
        const w = await this.request(() => this.protocol.writeExpansionBoardMemory(NAME_RECORD_OFFSET, record));
        if (!w.complete)
            return { command: NAMES_WRITE, complete: false, valid: null, message: `names write: ${w.message}` };
        const read = await this.readNames();
        const same = read.complete && this.memory !== null && this.memory.every((b, i) => b === record[i]);
        const message = same ? "names written and read back" : `names write: not read back as written; ${read.message}`;
        return { command: NAMES_WRITE, complete: same, valid: read.valid, message };
    }
    /** Writes this hardware's stock names, as `writeNames`. */
    restoreStockNames() {
        const p = this.protocol;
        return this.writeNames({
            btClassic: p.stockName(NameField.BT_CLASSIC),
            ble: p.stockName(NameField.BLE),
            usbProduct: p.stockName(NameField.USB_PRODUCT),
            usbManufacturer: p.stockName(NameField.USB_MANUFACTURER),
        });
    }
    /** Reads `length` bytes of the expansion board's memory from host `offset` (0 to 2031), as
     * `ShimmerSession.readExpansionBoardMemory` does; resolves with them. Rejects with the result's
     * message if the read is not complete. A range outside the memory fails the protocol, as it does
     * over Bluetooth. */
    async readExpansionBoardMemory(offset, length) {
        this.memory = null;
        await this.complete(this.request(() => this.protocol.readExpansionBoardMemory(offset, length)));
        if (this.memory === null)
            throw new Error("the expansion board memory read gave no bytes");
        return this.memory;
    }
    /** Writes `data` to the expansion board's memory at host `offset`, as
     * `ShimmerSession.writeExpansionBoardMemory` does; resolves with its result, complete or not.
     * Nothing is read back. */
    async writeExpansionBoardMemory(offset, data) {
        const r = await this.request(() => this.protocol.writeExpansionBoardMemory(offset, data));
        return { complete: r.complete, message: r.message };
    }
    /** Runs the factory self-test's suite, as `ShimmerSession.factoryTest` does; resolves with its
     * result and report. The dock gives the report whole, at its end, so `onText` gets it once, then.
     * `signal` stops waiting for it: the promise rejects at once with the signal's reason, the device
     * finishes the test, and calls made meanwhile wait for it; `whenFactoryTestIdle` resolves once it
     * has. */
    factoryTest(suite, { onText, signal } = {}) {
        if (signal?.aborted)
            return Promise.reject(signal.reason);
        const run = this.call(true, () => this.protocol.startFactoryTest(suite)).then((e) => {
            if (e.type !== EventType.FACTORY_TEST_RESULT)
                throw new Error("not a factory test's result");
            if (!signal?.aborted && e.factoryTest.report)
                onText?.(e.factoryTest.report);
            return e.factoryTest;
        });
        if (!signal)
            return run;
        return new Promise((resolve, reject) => {
            const abort = () => reject(signal.reason);
            signal.addEventListener("abort", abort, { once: true });
            run.then((r) => (signal.removeEventListener("abort", abort), resolve(r)), (e) => (signal.removeEventListener("abort", abort), reject(e)));
        });
    }
    /** Resolves once no factory test holds the link, as `ShimmerSession.whenFactoryTestIdle` does: at
     * once if the session is not FACTORY_TESTING, otherwise once it is READY again, or the session has
     * ended. Never rejects. */
    whenFactoryTestIdle() {
        if (this.ended !== null || this.closed || this.protocol.state !== State.FACTORY_TESTING) {
            return Promise.resolve();
        }
        return new Promise((resolve) => this.idle.push(resolve));
    }
    /** Ends the session and the port. Anything still awaited is rejected. */
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        clearTimeout(this.timer);
        this.fail(new Error("the session was closed"));
        this.apply(this.protocol.linkLost("the session was closed"));
        await this.writing;
        await this.link.close();
        this.protocol.close();
    }
    // --- Internals -----------------------------------------------------------------------------
    /** A request's DOCK_RESULT. */
    request(call) {
        return this.call(false, call).then((e) => {
            if (e.type !== EventType.DOCK_RESULT)
                throw new Error("not a dock result");
            return e.dock;
        });
    }
    /** A result that must be complete; else it fails, saying why. */
    async complete(result) {
        const r = await result;
        if (!r.complete)
            throw new Error(r.message);
        return r;
    }
    call(factoryTest, call) {
        if (this.ended !== null)
            return Promise.reject(new Error(this.ended));
        if (this.closed)
            return Promise.reject(new Error("the session is closed"));
        let entry;
        const result = new Promise((resolve, reject) => this.pending.push((entry = { factoryTest, resolve, reject })));
        let out;
        try {
            out = call();
        }
        catch (e) {
            // A call that throws (a value that is not a byte) sends nothing, so no result is owed to it:
            // left waiting, it would take the next call's.
            this.pending.splice(this.pending.indexOf(entry), 1);
            return Promise.reject(e instanceof Error ? e : new Error(String(e)));
        }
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
        if (this.connected && this.protocol.state === State.READY) {
            this.connected.resolve();
            this.connected = null;
        }
        if (this.idle.length > 0 && this.protocol.state !== State.FACTORY_TESTING) {
            for (const resolve of this.idle.splice(0))
                resolve();
        }
        this.schedule();
    }
    onEvent(e) {
        this.handlers.onEvent?.(e, this);
        switch (e.type) {
            case EventType.INITIALISED:
                this.identity = e.message;
                break;
            case EventType.BATTERY:
                this.battery = e.battery;
                break;
            case EventType.REAL_TIME_CLOCK:
                this.clockMs = e.realTimeClockMs;
                break;
            case EventType.EXPANSION_BOARD_MEMORY:
                this.memory = e.bytes;
                break;
            case EventType.DOCK_RESULT:
            case EventType.FACTORY_TEST_RESULT: {
                // Each ends the first call of its kind still waiting: the protocol ends them in order.
                const factoryTest = e.type === EventType.FACTORY_TEST_RESULT;
                const i = this.pending.findIndex((p) => p.factoryTest === factoryTest);
                if (i >= 0)
                    this.pending.splice(i, 1)[0].resolve(e);
                break;
            }
            case EventType.ERROR:
            case EventType.LINK_LOST:
                this.end(e.message);
                break;
        }
    }
    schedule() {
        clearTimeout(this.timer);
        if (this.closed)
            return;
        const deadline = this.protocol.nextDeadline;
        if (deadline === null)
            return;
        this.timer = setTimeout(() => {
            if (!this.closed)
                this.apply(this.protocol.tick());
        }, Math.max(0, deadline - monotonicMs()));
    }
    /** The session cannot go on: every wait fails, and onEnded hears why. */
    end(reason) {
        if (this.ended !== null || this.closed)
            return;
        this.ended = reason;
        this.fail(new Error(reason));
        this.handlers.onEnded?.(reason, this);
        void this.close();
    }
    fail(error) {
        this.connected?.reject(error);
        this.connected = null;
        for (const p of this.pending.splice(0))
            p.reject(error);
        for (const resolve of this.idle.splice(0))
            resolve();
    }
}
//# sourceMappingURL=dockSession.js.map