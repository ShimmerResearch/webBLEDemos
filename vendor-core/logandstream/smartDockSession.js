/**
 * A multi-slot dock, a Base6 or a Base15, on its command port, run as bindings/HOST.md's base link
 * says: the port's bytes to `SmartDockProtocol.receive`, its writes to the port in order, `tick` at
 * its deadlines (a command unanswered, a command to send again, or a slot settled), and the port's
 * loss reported. Each
 * command resolves with its result, as `DockSession`'s do.
 *
 * The base's other port, the Shimmer's UART, is the selected slot's Shimmer's once `selectSlot`
 * resolves complete: run a `DockSession` on it then, and close that session before the next slot
 * change.
 *
 *     const base = new SmartDockSession(lib, new UsbSerialLink(commandPort));   // FTDI: DTR deasserted
 *     await base.start();                                   // the base's version, then its slots
 *     if ((await base.selectSlot(2, SlotAccess.WITHOUT_SD_CARD)).complete) {
 *       const docked = new DockSession(lib, new UsbSerialLink(shimmerUart));
 *       await docked.start();
 *     }
 */
import { EventType, State, monotonicMs, nameOf, } from "./types.js";
/** How long `start()` waits for the base to be identified and its slots read: SDV$ then SDQ$, each
 * sent up to 15 times by the protocol, 1 s each and 2 s apart, so up to 43 s each. */
const CONNECT_MS = 90000;
/** A base on its command port, through its own protocol (`LogAndStream.smartDock()`). */
export class SmartDockSession {
    link;
    protocol;
    /** What connecting said of the base, e.g. "Base6, firmware 0.5.0 (identifier 3), 6 slots". */
    identity = null;
    /** Which slots hold a Shimmer, slot 1 first, as the base last said; empty before. */
    occupancy = [];
    /** The slot routed to the Shimmer's UART as the base last said, or null. */
    activeSlot = null;
    handlers;
    pending = [];
    connected = null;
    timer;
    writing = Promise.resolve();
    ended = null;
    started = false;
    closed = false;
    /** A session over `link`, which `start()` opens. */
    constructor(lib, link, handlers = {}) {
        this.link = link;
        this.handlers = handlers;
        this.protocol = lib.smartDock();
    }
    get state() {
        return this.protocol.state;
    }
    /** The base's version; null before it is read. */
    get version() {
        return this.protocol.baseVersion;
    }
    /** How many slots the base has: 15 or 6 once identified, else 0. */
    get slotCount() {
        return this.protocol.slotCount;
    }
    /** Opens the port, then identifies the base and reads its slots: resolves once READY. Rejects if
     * the port does not open, the protocol fails (the port is not a base's command port, say), or not
     * READY within 50 s. */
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
        const ready = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.connected = null;
                reject(new Error(`the base was not identified within ${CONNECT_MS / 1000} s (the protocol is ${nameOf(State, this.state)})`));
            }, CONNECT_MS);
            this.connected = {
                resolve: () => (clearTimeout(timeout), resolve()),
                reject: (e) => (clearTimeout(timeout), reject(e)),
            };
        });
        this.apply(this.protocol.connect());
        return ready;
    }
    /** Reads which slots hold a Shimmer into `occupancy`. */
    readOccupancy() {
        return this.request(() => this.protocol.readOccupancy());
    }
    /** Reads which slot is routed into `activeSlot`. */
    readActiveSlot() {
        return this.request(() => this.protocol.readActiveSlot());
    }
    /** Routes `slot` (from 1) to the Shimmer's UART, with or without its SD card; resolves once the
     * base has confirmed it and it has settled. A result that is not complete is a result: its
     * message says why. */
    selectSlot(slot, access) {
        return this.request(() => this.protocol.selectSlot(slot, access));
    }
    /** Routes no slot. */
    disconnectAllSlots() {
        return this.request(() => this.protocol.disconnectAllSlots());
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
    request(call) {
        if (this.ended !== null)
            return Promise.reject(new Error(this.ended));
        if (this.closed)
            return Promise.reject(new Error("the session is closed"));
        const result = new Promise((resolve, reject) => this.pending.push({ resolve, reject }));
        this.apply(call());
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
        this.schedule();
    }
    onEvent(e) {
        switch (e.type) {
            case EventType.INITIALISED:
                this.identity = e.message;
                break;
            case EventType.OCCUPANCY:
                this.occupancy = e.occupancy;
                break;
            case EventType.ACTIVE_SLOT:
                this.activeSlot = e.activeSlot;
                break;
            case EventType.BASE_RESTARTED:
                this.activeSlot = null;
                break;
        }
        this.handlers.onEvent?.(e, this);
        switch (e.type) {
            case EventType.BASE_RESULT:
                // The protocol ends its requests in the order they were made.
                this.pending.shift()?.resolve(e.base);
                break;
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
    }
}
//# sourceMappingURL=smartDockSession.js.map