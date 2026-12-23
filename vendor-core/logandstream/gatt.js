/**
 * A Shimmer's BLE link and its Bluetooth module's update channel, as bindings/HOST.md defines them,
 * over any platform's Bluetooth API. The rules are here once: the serial service found by its UUID,
 * an attempt to open that fails undone and tried again, `onLost` once and never after `close()`, a
 * write cut to what the radio carries and the pieces of two writes never interleaved, the update's
 * statuses in order with none from a dropped connection reaching a later one, and one update at a
 * time per device, including any reconnect still settling that it gave up on.
 *
 * Each platform gives a `GattDevice`: Web Bluetooth's is `BleLink`'s (the package's /web), React
 * Native's is react-native-ble-plx's (@shimmerresearch/logandstream-react-native).
 */
import { IF820_UPDATE_GATT, SHIMMER3R_GATT, SHIMMER3_GATT, UpdateChannelError, } from "./link.js";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const message = (e) => (e instanceof Error ? e.message : String(e));
/**
 * The device's serial service, as a `Link`: whichever of the Shimmer3R's and the Shimmer3's it
 * offers, found by the service rather than the name, which a host is not always given.
 *
 * An attempt to open it that fails is closed and tried again. A link reopened soon after the
 * previous one closed can fail its service discovery ("GATT Server is disconnected"): Web
 * Bluetooth's disconnect returns before the link is down, and on Windows a Shimmer3R took about
 * 7 s after a disconnect to take the next link.
 */
export class GattLink {
    name;
    gatt;
    options;
    writeChar = null;
    /** The writes, one after another: the pieces of two never interleave. */
    writing = Promise.resolve();
    /** Undoes an attempt to open: the listeners removed, the link disconnected. */
    teardown = null;
    opened = false;
    isOpen = false;
    closed = false;
    /** Counts attempts: one abandoned for time must not finish later and attach to the link. */
    attemptNo = 0;
    /** Set once open() has given up: no later attempt will use the device, so one that connects late must let it go. */
    gaveUp = false;
    constructor(gatt, options = {}) {
        this.gatt = gatt;
        this.options = options;
        this.name = gatt.name;
    }
    get description() {
        return this.gatt.description;
    }
    async open(onBytes, onLost) {
        if (this.opened)
            throw new Error("a link is opened once");
        this.opened = true;
        const attempts = this.options.attempts ?? 3;
        const retryMs = this.options.retryMs ?? 3000;
        const openTimeoutMs = this.options.openTimeoutMs ?? 20000;
        for (let attempt = 1;; attempt++) {
            if (this.closed)
                throw new Error("the link was closed while it opened");
            try {
                let timer;
                const timedOut = new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error(`the link did not open within ${openTimeoutMs / 1000} s`)), openTimeoutMs);
                });
                try {
                    await Promise.race([this.openOnce(onBytes, onLost, ++this.attemptNo), timedOut]);
                }
                finally {
                    clearTimeout(timer);
                }
            }
            catch (e) {
                this.attemptNo++;
                this.teardown?.();
                this.teardown = null;
                if (this.gatt.connected)
                    this.gatt.disconnect();
                if (attempt >= attempts || this.closed) {
                    this.gaveUp = true;
                    throw e;
                }
                try {
                    this.options.onRetry?.(e, attempt);
                }
                catch (retryError) {
                    this.gaveUp = true;
                    throw retryError;
                }
                await sleep(retryMs);
                continue;
            }
            if (this.closed || !this.gatt.connected) {
                this.teardown?.();
                this.teardown = null;
                throw new Error(this.closed ? "the link was closed while it opened" : "the device disconnected while opening");
            }
            this.isOpen = true;
            return;
        }
    }
    write(bytes) {
        if (this.closed)
            return Promise.reject(new Error("the link is closed"));
        const c = this.writeChar;
        if (!c)
            return Promise.reject(new Error("the link is not open"));
        const max = this.gatt.maxWriteWithoutResponse;
        const send = async () => {
            if (max === null || bytes.length <= max)
                return c.writeWithoutResponse(bytes);
            for (let at = 0; at < bytes.length; at += max)
                await c.writeWithoutResponse(bytes.slice(at, at + max));
        };
        const done = this.writing.then(send, send);
        this.writing = done.catch(() => { });
        return done;
    }
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        this.attemptNo++;
        if (this.isOpen || this.teardown) {
            this.teardown?.();
            this.teardown = null;
            // Still opening: the attempt sees `closed` and undoes itself, and a connect still pending is
            // ended, which a platform can otherwise hold forever (a reconnect's try, abandoned).
        }
        else if (this.opened)
            this.gatt.disconnect();
    }
    /** The Bluetooth module's update channel on this device. */
    moduleUpdate() {
        return new GattUpdateChannel(this.gatt);
    }
    async openOnce(onBytes, onLost, attemptNo) {
        const stale = () => {
            if (attemptNo !== this.attemptNo)
                throw new Error("this attempt was abandoned");
        };
        const gatt = this.gatt;
        if (gatt.unavailable)
            throw new Error(gatt.unavailable);
        await gatt.connect();
        try {
            stale();
        }
        catch (e) {
            // Connected after it was abandoned: with no later attempt to use the connection, let it go.
            if ((this.closed || this.gaveUp) && gatt.connected)
                gatt.disconnect();
            throw e;
        }
        let profile = null;
        let service = null;
        // Not this device's service: try the other. Anything else (a link still settling) is the
        // attempt's failure, and open() retries it.
        for (const p of [SHIMMER3R_GATT, SHIMMER3_GATT]) {
            service = await gatt.service(p.service);
            stale();
            if (service) {
                profile = p;
                break;
            }
        }
        if (!profile || !service) {
            throw new Error(`${this.name} offers neither the Shimmer3R's nor the Shimmer3's serial service`);
        }
        const writeChar = await service.characteristic(profile.write);
        const notifyChar = profile.notify === profile.write ? writeChar : await service.characteristic(profile.notify);
        stale();
        let removeDisconnected = () => { };
        const removeValue = notifyChar.onValue((bytes) => {
            if (!this.closed)
                onBytes(bytes);
        });
        const detach = () => {
            removeValue();
            removeDisconnected();
        };
        // Lost only once open: a disconnect while opening fails the attempt instead.
        removeDisconnected = gatt.onDisconnected(() => {
            if (this.closed || !this.isOpen)
                return;
            this.closed = true;
            detach();
            onLost("the device disconnected");
        });
        this.teardown = () => {
            detach();
            if (gatt.connected)
                gatt.disconnect();
        };
        await notifyChar.startNotifications();
        stale();
        if (this.options.rxFlow && profile.rxFlow) {
            try {
                await (await service.characteristic(profile.rxFlow)).startNotifications();
            }
            catch {
                // Best effort: a module that does not offer it carries bytes without it.
            }
        }
        try {
            stale();
        }
        catch (e) {
            // Abandoned while it awaited the RX-flow characteristic: undo this attempt's listeners only, and
            // leave `writeChar` to the attempt that has taken over.
            detach();
            throw e;
        }
        this.writeChar = writeChar;
    }
}
/** The leases, by the device's lease object: one update at a time per device, however many objects
 * wrap it. */
const leases = new WeakMap();
/** Resolves once no update holds the device with this lease object: none is running, and none has
 * link work still settling. */
export function whenGattIdle(lease) {
    return leases.get(lease)?.idle ?? Promise.resolve();
}
/**
 * The update channel. Each open or reconnect is numbered: one that finishes after a later one
 * began, or after the channel was dropped or closed, leaves nothing behind (no listener, no
 * subscription), so no status from it reaches the update.
 */
class GattUpdateChannel {
    gatt;
    name;
    lease = null;
    generation = 0;
    control = null;
    data = null;
    detach = null;
    onStatus = null;
    onLost = null;
    closed = false;
    constructor(gatt) {
        this.gatt = gatt;
        this.name = gatt.name;
    }
    open(onStatus, onLost) {
        if (this.closed)
            return Promise.reject(new UpdateChannelError("the update channel is closed", false));
        if (this.gatt.unavailable)
            return Promise.reject(new UpdateChannelError(this.gatt.unavailable, false));
        if (!this.lease) {
            if (leases.has(this.gatt.lease)) {
                const why = "another update of this device's Bluetooth module is running, or still settling";
                return Promise.reject(new UpdateChannelError(why, false));
            }
            let release = () => { };
            const idle = new Promise((r) => (release = r));
            this.lease = { pending: new Set(), ended: false, idle, release };
            leases.set(this.gatt.lease, this.lease);
        }
        this.onStatus = onStatus;
        this.onLost = onLost;
        return this.track(this.attach(++this.generation, false));
    }
    reconnect() {
        if (this.closed || this.gatt.unavailable) {
            return Promise.reject(new UpdateChannelError("the update channel is closed", false));
        }
        return this.track(this.attach(++this.generation, true));
    }
    write(toData, bytes) {
        const c = toData ? this.data : this.control;
        if (this.closed || !c)
            return Promise.reject(new Error("the update channel is not open"));
        return this.track(c.writeWithResponse(bytes));
    }
    drop() {
        this.generation++;
        this.detach?.();
        this.detach = null;
        this.control = this.data = null;
        if (this.gatt.connected)
            this.gatt.disconnect();
    }
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        this.generation++;
        this.detach?.();
        this.detach = null;
        const control = this.control;
        this.control = this.data = null;
        if (control && this.gatt.connected)
            await control.stopNotifications().catch(() => { });
        if (this.lease) {
            this.lease.ended = true;
            this.settle();
        }
    }
    /** Keeps the lease until `work` settles, even once the update has given up on it. */
    track(work) {
        const lease = this.lease;
        if (lease) {
            lease.pending.add(work);
            const done = () => {
                lease.pending.delete(work);
                this.settle();
            };
            work.then(done, done);
        }
        return work;
    }
    settle() {
        const lease = this.lease;
        if (!lease || !lease.ended || lease.pending.size > 0)
            return;
        if (leases.get(this.gatt.lease) === lease)
            leases.delete(this.gatt.lease);
        lease.release();
    }
    async attach(generation, reconnect) {
        const gatt = this.gatt;
        const current = () => generation === this.generation && !this.closed;
        const stale = () => new UpdateChannelError("given up: a later attempt, or the update ended", true);
        try {
            if (reconnect || !gatt.connected)
                await gatt.connect();
        }
        catch (e) {
            throw new UpdateChannelError(`connecting: ${message(e)}`, true);
        }
        if (!current())
            throw stale();
        let found = null;
        for (const [uuid, kind] of [
            [IF820_UPDATE_GATT.service, "plain"],
            [IF820_UPDATE_GATT.secureService, "secure"],
        ]) {
            let service;
            try {
                service = await gatt.service(uuid);
            }
            catch (e) {
                if (e instanceof UpdateChannelError)
                    throw e;
                throw new UpdateChannelError(`finding the update service: ${message(e)}`, true);
            }
            if (service) {
                found = { service, kind };
                break;
            }
        }
        if (!found)
            throw new UpdateChannelError(`${this.name} has no Bluetooth module update service`, false);
        let control;
        let data;
        try {
            control = await found.service.characteristic(IF820_UPDATE_GATT.controlPoint);
            data = await found.service.characteristic(IF820_UPDATE_GATT.data);
            if (!current())
                throw stale();
            await control.startNotifications();
        }
        catch (e) {
            if (e instanceof UpdateChannelError)
                throw e;
            throw new UpdateChannelError(`opening the update characteristics: ${message(e)}`, true);
        }
        if (!current()) {
            // Subscribed for an attempt given up on: undone, and nothing listens.
            if (gatt.connected)
                void control.stopNotifications().catch(() => { });
            throw stale();
        }
        // The listener goes on only now, for the current attempt; nothing comes before a command.
        this.detach?.();
        const removeValue = control.onValue((bytes) => {
            if (bytes.length > 0 && current())
                this.onStatus?.(bytes[0]);
        });
        const removeDisconnected = gatt.onDisconnected(() => {
            if (current()) {
                this.detach?.();
                this.detach = null;
                this.onLost?.();
            }
        });
        this.detach = () => {
            removeValue();
            removeDisconnected();
        };
        this.control = control;
        this.data = data;
        return found.kind;
    }
}
//# sourceMappingURL=gatt.js.map