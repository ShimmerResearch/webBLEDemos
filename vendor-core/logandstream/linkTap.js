/**
 * A tap on a link's bytes: what a session writes and what the device sends, each chunk with the
 * time it crossed, for a diagnostic view (DEV-1542, bindings/CAPTURE.md). `tapLink` wraps any
 * `Link` (`BleLink`, `SerialLink`, `UsbSerialLink`, `TraceSensor`'s) and changes nothing else: every
 * other member, its own extras included, is the link's. It is off until `tap.enabled = true`, and a
 * callback that throws costs the link nothing.
 *
 *     const link = tapLink(new BleLink(device), { onChunk: (c) => console.log(c.direction, c.bytes) });
 *     link.tap.enabled = true;
 *
 * `RawByteLines` turns chunks into log lines the way a person reads them: lowercase hex, every
 * byte, `TX` or `RX` first; streaming frames counted rather than printed unless asked for, and a
 * cap on lines a second, each with one summary line when it bites. A Shimmer3R at 1024 Hz sends a
 * packet a millisecond, which is a thousand log lines a second.
 */
/** Wraps `link` so that its bytes are reported to `onChunk`. Everything else delegates. */
export function tapLink(link, options) {
    const counts = { reported: 0, written: 0, read: 0 };
    const control = { enabled: options.enabled ?? false, counts };
    const report = (direction, bytes) => {
        if (direction === "TX")
            counts.written++;
        else
            counts.read++;
        if (!control.enabled)
            return;
        counts.reported++;
        try {
            // A copy: a link may reuse its buffer, and the consumer may keep the chunk.
            options.onChunk({ direction, atMs: Date.now(), bytes: bytes.slice() });
        }
        catch {
            // A diagnostic never breaks the link it reports on.
        }
    };
    const overrides = {
        tap: control,
        open: (onBytes, onLost) => link.open((bytes) => {
            report("RX", bytes);
            onBytes(bytes);
        }, onLost),
        write: (bytes) => {
            report("TX", bytes);
            return link.write(bytes);
        },
    };
    const bound = new WeakMap();
    // A Proxy rather than a forwarding object: a link carries more than the interface (a page reads
    // `device` or `port` off the concrete class), and the prototype stays the link's.
    return new Proxy(link, {
        get(target, prop) {
            if (Object.hasOwn(overrides, prop))
                return overrides[prop];
            const value = Reflect.get(target, prop, target);
            if (typeof value !== "function")
                return value;
            if (!bound.has(value))
                bound.set(value, value.bind(target));
            return bound.get(value);
        },
        has: (target, prop) => Object.hasOwn(overrides, prop) || Reflect.has(target, prop),
    });
}
/** Lowercase hex, space separated, every byte (or `max`, ending `… +N of M`). */
export function formatHexLine(bytes, max = Infinity) {
    const n = Math.min(bytes.length, max);
    let out = "";
    for (let i = 0; i < n; i++)
        out += (i ? " " : "") + bytes[i].toString(16).padStart(2, "0");
    if (bytes.length > n)
        out += ` … +${bytes.length - n} of ${bytes.length}`;
    return out;
}
/** The log lines for chunks, with the rules above. `add` gives the lines for one chunk (none, if it
 * is held back); `flush` the summaries of what a window held back. Driven by the chunks' own times,
 * so that an idle link needs no timer. */
export class RawByteLines {
    includeDataPackets;
    maxLines;
    dataOpcode;
    windowStart = 0;
    printed = 0;
    data = 0;
    capped = { TX: 0, RX: 0 };
    constructor(options = {}) {
        this.includeDataPackets = options.includeDataPackets ?? false;
        this.maxLines = options.maxLinesPerSecond ?? 100;
        this.dataOpcode = options.dataPacketOpcode ?? 0x00;
    }
    add(chunk) {
        const lines = [];
        if (!this.windowStart)
            this.windowStart = chunk.atMs;
        else if (chunk.atMs - this.windowStart >= 1000) {
            lines.push(...this.flush());
            this.windowStart = chunk.atMs;
        }
        if (!this.includeDataPackets && chunk.direction === "RX" && chunk.bytes.length > 0 && chunk.bytes[0] === this.dataOpcode) {
            this.data++;
            return lines;
        }
        if (this.printed >= this.maxLines) {
            this.capped[chunk.direction]++;
            return lines;
        }
        this.printed++;
        lines.push(`${chunk.direction} ${formatHexLine(chunk.bytes)}`);
        return lines;
    }
    /** What the open window held back, as lines, and a fresh window. */
    flush() {
        const lines = [];
        if (this.data) {
            lines.push(`RX - ${this.data} data packet${this.data === 1 ? "" : "s"} not shown (tick "include data packets" to see them)`);
            this.data = 0;
        }
        for (const dir of ["TX", "RX"]) {
            const n = this.capped[dir];
            if (!n)
                continue;
            lines.push(`${dir} - raw byte logging capped: ${n} more chunk${n === 1 ? "" : "s"} in the last second ${n === 1 ? "is" : "are"} not shown`);
            this.capped[dir] = 0;
        }
        this.printed = 0;
        this.windowStart = 0;
        return lines;
    }
}
//# sourceMappingURL=linkTap.js.map