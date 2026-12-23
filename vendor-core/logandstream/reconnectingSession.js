/**
 * A session that reconnects after a lost link, as bindings/HOST.md's reconnect section describes:
 * a `ShimmerSession` at a time, each on a new link from the host's factory, the tries timed by the
 * library's `Reconnector` (C ABI 33), and what was running put back as `planStreamResume` says.
 *
 *     const rs = new ReconnectingSession(lib, () => new SerialLink(port), {
 *       onSample: (values) => ...,
 *       onReconnecting: (attempt) => show(`reconnecting, try ${attempt}`),
 *       onReconnected: ({ resume }) => show(`back; ${resume}`),
 *       onGaveUp: (why) => show(why),
 *     });
 *     await rs.start();                     // the first link and its handshake; no reconnect if it fails
 *     await rs.session!.startStreaming();   // the session of the moment: null while reconnecting
 *     rs.cancelReconnect();                 // stops a reconnect under way
 *     await rs.close();                     // never reconnects after this
 *
 * Over BLE, give it `bleLinkFactory(device)` (the package's `/web`): each try waits until no module
 * update holds the device, then opens a new `BleLink` to it, with no chooser.
 */
import { planStreamResume, } from "./reconnect.js";
import { ShimmerSession } from "./session.js";
import { EventType, State, monotonicMs } from "./types.js";
const message = (e) => (e instanceof Error ? e.message : String(e));
const PLATFORM_CLOCK = {
    now: monotonicMs,
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (timer) => clearTimeout(timer),
};
/**
 * One device, kept connected across lost links: a `ShimmerSession` on a link from `makeLink`, and
 * after a loss (the session ends without `close()`) a new link and a new session, tried as the
 * library's `Reconnector` says, until one connects, the policy gives up, or the app cancels. Once
 * back, the status is read and the stream put back as `planStreamResume` says: the firmware stops a
 * stream on a lost link and leaves an SD log running (log-and-stream-common
 * `Comms/shimmer_bt_uart.c`, `Sensing/shimmer_sensing.c`). Samples sent while the link was down are
 * lost; only an SD log has them. Whether it was logging is the last status the session had, read or
 * pushed: read the status after starting a log for a reconnect to know of it.
 */
export class ReconnectingSession {
    /** Whether a lost link is reconnected. Set it false before a loss the app causes on purpose (a
     * reboot, the Bluetooth module's update): that loss then ends it, as a `ShimmerSession`'s would. */
    enabled = true;
    lib;
    makeLink;
    options;
    clock;
    current = null;
    /** Why each session ended without close(), for one that ends before it is taken on. */
    endedWith = new WeakMap();
    /** The current session is streaming, or starting to: what a loss puts back. */
    streaming = false;
    reconnector = null;
    tries = new Map();
    /** The try that connected, while the reconnect it ends is told. */
    connected = null;
    before = { streaming: false, sdLogging: false };
    lastError = "";
    attempts = 0;
    timer = undefined;
    started = false;
    closed = false;
    endedReason = null;
    constructor(lib, makeLink, options = {}) {
        this.lib = lib;
        this.makeLink = makeLink;
        this.options = options;
        this.clock = options.clock ?? PLATFORM_CLOCK;
    }
    /** The session of the moment: null before `start`, while reconnecting, and once over. */
    get session() {
        return this.current;
    }
    /** A reconnect is under way. */
    get reconnecting() {
        return this.reconnector !== null;
    }
    /** Why it is over, if it is: the reconnect gave up or was cancelled, a loss while not `enabled`,
     * or `close()`. */
    get ended() {
        return this.endedReason;
    }
    /**
     * Opens the first link and runs its handshake, as `ShimmerSession.start` does. A first link that
     * does not open, or a handshake that fails, rejects: only a loss after this is reconnected.
     */
    async start() {
        if (this.closed)
            throw new Error("the session is closed");
        if (this.started)
            throw new Error("the session is started already");
        this.started = true;
        const session = new ShimmerSession(this.lib, await this.makeLink(), this.sessionOptions());
        try {
            await session.start();
        }
        catch (e) {
            await session.close();
            throw e;
        }
        if (this.closed) {
            await session.close();
            throw new Error("the session was closed while it started");
        }
        this.take(session);
    }
    /** Stops a reconnect under way: a try in progress is abandoned and its link closed, and it is
     * over. Nothing if none is under way. */
    cancelReconnect() {
        const r = this.reconnector;
        if (r)
            this.drive(r, r.cancel());
    }
    /** Ends it: a reconnect under way is cancelled, the session closed, and nothing is reconnected
     * after. Closing again does nothing. */
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        this.cancelReconnect();
        this.endedReason ??= "the session was closed";
        const session = this.current;
        this.current = null;
        await session?.close();
    }
    // --- Internals -------------------------------------------------------------------------------
    /** Each session's options: the app's, with the session's events tracked and its end taken here. */
    sessionOptions() {
        const o = this.options;
        return {
            ...o,
            onEvent: (e, s) => {
                this.track(e, s);
                o.onEvent?.(e, s);
            },
            onEnded: (reason, s) => {
                this.endedWith.set(s, reason);
                if (s === this.current)
                    this.lost(reason, s);
            },
        };
    }
    /** Whether the current session is streaming, from its states; not those its end brings. */
    track(e, s) {
        if (s !== this.current || e.type !== EventType.STATE_CHANGED)
            return;
        if (e.state === State.DISCONNECTED || e.state === State.FAILED)
            return;
        this.streaming = e.state === State.STREAMING || e.state === State.STARTING;
    }
    /** `session` is READY: it is the session of the moment, unless it ended on the way. */
    take(session) {
        this.current = session;
        const ended = this.endedWith.get(session);
        if (ended !== undefined) {
            this.lost(ended, session);
            return false;
        }
        return true;
    }
    /** The current session ended without close(): reconnect, unless not enabled. */
    lost(reason, session) {
        if (this.closed || session !== this.current)
            return;
        this.current = null;
        this.before = { streaming: this.streaming, sdLogging: session.status?.sdLogging ?? false };
        this.options.onDisconnected?.(reason);
        if (!this.enabled) {
            this.end(reason);
            return;
        }
        this.lastError = reason;
        this.attempts = 0;
        this.reconnector = this.lib.reconnector(this.now(), this.options.policy);
        this.schedule();
    }
    /** Carries out what the reconnector said, in order, then waits for its next deadline. */
    drive(r, actions) {
        if (r !== this.reconnector)
            return;
        for (const a of actions) {
            switch (a.kind) {
                case "start":
                    this.startTry(r, a.attempt);
                    break;
                case "abandon":
                    this.release(a.attempt);
                    break;
                case "closeLate":
                    this.release(a.attempt);
                    this.tries.delete(a.attempt);
                    break;
                case "failed":
                    if (a.timedOut)
                        this.lastError = `try ${a.attempt} took too long, and was abandoned`;
                    this.options.onAttemptFailed?.(a.attempt, this.lastError);
                    break;
                case "finished":
                    this.finished(r, a.outcome);
                    return;
            }
        }
        this.schedule();
    }
    /** Try `attempt`: a new link, a new session, its handshake; then reported to `r`. */
    startTry(r, attempt) {
        const t = { attempt, session: null, abandoned: false };
        this.tries.set(attempt, t);
        this.attempts = Math.max(this.attempts, attempt);
        this.options.onReconnecting?.(attempt);
        const run = async () => {
            const session = new ShimmerSession(this.lib, await this.makeLink(), this.sessionOptions());
            t.session = session;
            if (t.abandoned)
                throw new Error("the try was abandoned");
            await session.start();
            return session;
        };
        run().then((session) => {
            if (r !== this.reconnector || this.closed) {
                // The reconnect is over: nothing will take this link.
                void session.close();
                return;
            }
            this.connected = t;
            this.drive(r, r.attemptSucceeded(attempt, this.now()));
            this.connected = null;
        }, (e) => {
            void t.session?.close();
            if (this.tries.get(attempt) === t)
                this.tries.delete(attempt);
            if (r !== this.reconnector)
                return;
            this.lastError = message(e);
            this.drive(r, r.attemptFailed(attempt, this.now()));
        });
    }
    /** Abandons try `attempt`, or closes its link that connected late: its session closed, which
     * ends a connect still pending; the try's end then reports it. */
    release(attempt) {
        const t = this.tries.get(attempt);
        if (!t)
            return;
        t.abandoned = true;
        void t.session?.close();
    }
    /** The reconnect is over: connected, cancelled or given up. */
    finished(r, outcome) {
        this.clock.clearTimeout(this.timer);
        this.timer = undefined;
        r.close();
        this.reconnector = null;
        const winner = outcome === "connected" ? this.connected : null;
        for (const t of this.tries.values()) {
            if (t === winner)
                continue;
            t.abandoned = true;
            void t.session?.close();
        }
        this.tries.clear();
        if (winner?.session) {
            void this.resume(winner.session, winner.attempt);
        }
        else if (outcome === "gaveUp") {
            const n = this.attempts;
            const reason = `gave up reconnecting after ${n} ${n === 1 ? "try" : "tries"}: ${this.lastError}`;
            this.options.onGaveUp?.(reason);
            this.end(reason);
        }
        else if (!this.closed) {
            this.endedReason = "the reconnect was cancelled";
        }
    }
    /** Takes on the session that connected, reads its status and puts back what was running. */
    async resume(session, attempt) {
        const before = this.before;
        this.streaming = before.streaming;
        if (!this.take(session))
            return;
        let resume = "none";
        let resumeError = null;
        if (this.options.resume !== false && before.streaming) {
            // The status now; else the one the handshake read, which is from after the loss too; else
            // none, and the plan never starts a second log on a guess.
            let status = session.status;
            try {
                status = await session.readStatus();
            }
            catch {
                // Kept as the handshake left it.
            }
            const after = status && { streaming: status.streaming, sdLogging: status.sdLogging };
            if (session !== this.current)
                return;
            resume = planStreamResume(this.lib, before, after);
            try {
                if (resume === "startStreaming")
                    await session.startStreaming();
                else if (resume === "startStreamingAndLogging")
                    await session.startStreamingAndLogging();
            }
            catch (e) {
                resumeError = e instanceof Error ? e : new Error(String(e));
            }
        }
        // Lost again on the way: the next reconnect is under way, and this one is not told.
        if (session !== this.current)
            return;
        this.options.onReconnected?.({ session, attempt, before, resume, resumeError });
    }
    /** It is over without close(). */
    end(reason) {
        if (this.closed)
            return;
        this.endedReason = reason;
        this.options.onEnded?.(reason);
    }
    schedule() {
        this.clock.clearTimeout(this.timer);
        this.timer = undefined;
        const r = this.reconnector;
        const deadline = r?.nextDeadline ?? null;
        if (!r || deadline === null)
            return;
        this.timer = this.clock.setTimeout(() => {
            this.timer = undefined;
            if (r === this.reconnector)
                this.drive(r, r.tick(this.now()));
        }, Math.max(0, deadline - this.now()));
    }
    now() {
        return Math.floor(this.clock.now());
    }
}
//# sourceMappingURL=reconnectingSession.js.map