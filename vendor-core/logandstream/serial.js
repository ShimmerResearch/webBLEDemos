/**
 * A Shimmer3 or Shimmer3R over Bluetooth Classic, through Web Serial: a `Link` for
 * `ShimmerSession`, as `BleLink` is for BLE. And a port that speaks the dock protocol, a Shimmer3R's
 * USB-C port or a dock's (`UsbSerialLink`, at the end), and a multi-slot dock's two ports
 * (`requestBasePort`).
 *
 *     const link = new SerialLink(await requestSerialPort());   // the browser's port chooser
 *     const [port] = await allowedSerialPorts();                // or one allowed before
 *     const session = new ShimmerSession(lib, link);
 *     await session.start();                                    // opens the port, then the handshake
 *
 * Both devices offer Bluetooth Classic's serial port profile (SPP), so the chooser lists the paired
 * Shimmers that offer it. Pair the sensor with the computer first. The protocol is the same as over
 * BLE; only the bytes' path differs, and the library frames whatever chunks arrive.
 */
/** Bluetooth Classic's serial port profile (SPP), the service both devices offer. */
export const SERIAL_PORT_PROFILE = "00001101-0000-1000-8000-00805f9b34fb";
/** For `requestPort`: the ports that offer SPP, which the page may then open. */
export const SHIMMER_SERIAL_REQUEST_OPTIONS = {
    filters: [{ bluetoothServiceClassId: SERIAL_PORT_PROFILE }],
    allowedBluetoothServiceClassIds: [SERIAL_PORT_PROFILE],
};
/** Whether a port's Bluetooth service is the serial port profile, in either form. */
function offersSerialPortProfile(id) {
    return typeof id === "number" ? id === 0x1101 : String(id).toLowerCase() === SERIAL_PORT_PROFILE;
}
/**
 * The Shimmer serial ports this page is already allowed to open, with no chooser. Chrome remembers
 * a port a person picked, for that site and that browser profile, until it is forgotten. Web Serial
 * gives no device name, so with more than one allowed, which is which is not known.
 */
export async function allowedSerialPorts(serial = globalThis.navigator?.serial) {
    if (!serial?.getPorts)
        return [];
    return (await serial.getPorts()).filter((p) => offersSerialPortProfile(p.getInfo?.().bluetoothServiceClassId));
}
/**
 * Opens the browser's chooser for a Shimmer's Bluetooth Classic serial port. Call it from a click:
 * Web Serial asks for a user's gesture.
 */
export function requestSerialPort(serial = globalThis.navigator?.serial) {
    if (!serial)
        return Promise.reject(new Error("this browser has no Web Serial: use Chrome or Edge"));
    return serial.requestPort(SHIMMER_SERIAL_REQUEST_OPTIONS);
}
/** The baud rate is the serial port's, not the radio's: Bluetooth Classic ignores it. */
const BAUD_RATE = 115200;
/**
 * `port` as a `Link`. The computer makes the Bluetooth connection as the port opens, so opening can
 * take seconds, and fails if the sensor is off or holds another link.
 */
export class SerialLink {
    name;
    description = "Classic";
    port;
    timeoutMs;
    reader = null;
    writer = null;
    opened = false;
    closed = false;
    constructor(port, options = {}) {
        this.port = port;
        this.name = options.name ?? "Bluetooth Classic";
        this.timeoutMs = options.timeoutMs ?? 20000;
    }
    async open(onBytes, onLost) {
        if (this.opened)
            throw new Error("a link is opened once");
        this.opened = true;
        const port = this.port;
        let timer;
        try {
            await Promise.race([
                port.open(this.openOptions()),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error(`the serial port did not open within ${this.timeoutMs / 1000} s`)), this.timeoutMs);
                }),
            ]);
        }
        catch (e) {
            await port.close().catch(() => { });
            throw e;
        }
        finally {
            clearTimeout(timer);
        }
        // Some serial stacks cannot set the control lines, and a Bluetooth link does not need them.
        await port.setSignals?.(this.signals()).catch(() => { });
        if (!port.readable || !port.writable) {
            await port.close().catch(() => { });
            throw new Error("the serial port opened without its streams");
        }
        if (this.closed) {
            await port.close().catch(() => { });
            throw new Error("the link was closed while it opened");
        }
        const reader = port.readable.getReader();
        const writer = port.writable.getWriter();
        this.reader = reader;
        this.writer = writer;
        const lost = (reason) => {
            if (this.closed)
                return;
            this.closed = true;
            writer.releaseLock();
            void port.close().catch(() => { });
            onLost(reason);
        };
        void (async () => {
            try {
                for (;;) {
                    const { value, done } = await reader.read();
                    if (done)
                        break;
                    if (value?.length && !this.closed)
                        onBytes(value);
                }
                lost("the serial port closed");
            }
            catch (e) {
                lost(`the serial port failed: ${e instanceof Error ? e.message : String(e)}`);
            }
            finally {
                reader.releaseLock();
            }
        })();
    }
    /** How the port is opened: Bluetooth Classic ignores the rate. */
    openOptions() {
        return { baudRate: BAUD_RATE };
    }
    /** The control lines once it is open: DTR and RTS asserted, as the Python host's serial port has
     * them. */
    signals() {
        return { dataTerminalReady: true, requestToSend: true };
    }
    write(bytes) {
        if (this.closed)
            return Promise.reject(new Error("the link is closed"));
        if (!this.writer)
            return Promise.reject(new Error("the link is not open"));
        return this.writer.write(bytes);
    }
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        // Still opening: open() sees `closed` and closes the port.
        if (!this.reader || !this.writer)
            return;
        await this.reader.cancel().catch(() => { });
        this.writer.releaseLock();
        await this.port.close().catch(() => { });
    }
}
/**
 * How a port that speaks the dock protocol is opened (bindings/HOST.md, the USB link): 115200 baud,
 * 8 data bits, no parity, 1 stop bit, no flow control, as Consensys opens a dock's port
 * (BasicDock.initialiseDock, SHIMMER_UART_BAUD_RATES.SHIMMER3_DOCKED, through SerialPortCommJssc)
 * and both firmwares run their dock UART. A Shimmer3R's USB-C port is a CDC-ACM port, which ignores
 * the rate.
 */
export const DOCK_SERIAL_OPTIONS = {
    baudRate: 115200,
    dataBits: 8,
    stopBits: 1,
    parity: "none",
    flowControl: "none",
};
/** FTDI's USB vendor ID: a Shimmer3's dock (an FT2232, 0403:6010) and a base (an FT4232H, 0403:6011). */
export const FTDI_USB_VENDOR_ID = 0x0403;
/**
 * Whether Consensys asserts DTR on a port that speaks the dock protocol, from the port's USB vendor:
 * not on an FTDI port, a Shimmer3's dock or a base's command port or Shimmer UART (SerialPortCommJssc's
 * default, and SmartDockUart's setParams); yes on any other, a Shimmer3R's USB-C port
 * (BasicDock.initialiseDock, setDtrOnConnect for a Shimmer3R). A port that gives no USB vendor is
 * taken for a Shimmer3R's.
 */
export function dockDataTerminalReady(port) {
    return port.getInfo?.().usbVendorId !== FTDI_USB_VENDOR_ID;
}
/**
 * The ports this page is already allowed to open that are not a Bluetooth device's: a Shimmer3R's
 * USB-C port, or a dock's.
 */
export async function allowedUsbSerialPorts(serial = globalThis.navigator?.serial) {
    if (!serial?.getPorts)
        return [];
    return (await serial.getPorts()).filter((p) => p.getInfo?.().bluetoothServiceClassId === undefined);
}
/**
 * Opens the browser's chooser for a USB serial port: a Shimmer3R's USB-C port, or a dock's. Call it
 * from a click.
 */
export function requestUsbSerialPort(serial = globalThis.navigator?.serial) {
    if (!serial)
        return Promise.reject(new Error("this browser has no Web Serial: use Chrome or Edge"));
    return serial.requestPort();
}
/**
 * A port that speaks the dock protocol, as a `Link` (bindings/HOST.md, the USB link): a Shimmer3R's
 * USB-C port, or a Shimmer3 in its dock. It moves bytes as `SerialLink` does; the dock protocol is
 * `DockProtocol`'s. A USB port opens at once or fails at once.
 */
export class UsbSerialLink extends SerialLink {
    description = "USB";
    dataTerminalReady;
    constructor(port, options = {}) {
        super(port, { name: options.name ?? "USB", timeoutMs: options.timeoutMs ?? 5000 });
        this.dataTerminalReady = options.dataTerminalReady ?? dockDataTerminalReady(port);
    }
    openOptions() {
        return DOCK_SERIAL_OPTIONS;
    }
    signals() {
        return { dataTerminalReady: this.dataTerminalReady, requestToSend: true };
    }
}
/**
 * For `requestPort`: a Base6's or a Base15's ports. A base is an FTDI FT4232H, USB 0403:6011, as
 * Consensys finds one (HwDriverShimmerDeviceDetails.COMP_DEV_BASE), with four serial ports, one per
 * channel: A the base's bootloader, B its command port, C the Shimmer's bootloader and D the
 * Shimmer's UART (DeviceInfoWin.findMatchingCompositeSubDevices, by interface MI_00 to MI_03).
 * Web Serial gives a port's USB ids but not its channel, so the chooser lists all four, and the
 * person picks B, then D (bindings/HOST.md, the base's link).
 */
export const BASE_SERIAL_REQUEST_OPTIONS = {
    filters: [{ usbVendorId: 0x0403, usbProductId: 0x6011 }],
};
/**
 * Opens the browser's chooser for one of a base's ports: its command port, or the Shimmer's UART.
 * Open either as a `UsbSerialLink`, which leaves DTR deasserted on a base's FTDI ports, as Consensys
 * opens both (SmartDockUart's setParams, and SerialPortCommJssc's default for the Shimmer's UART).
 * Call it from a click.
 */
export function requestBasePort(serial = globalThis.navigator?.serial) {
    if (!serial)
        return Promise.reject(new Error("this browser has no Web Serial: use Chrome or Edge"));
    return serial.requestPort(BASE_SERIAL_REQUEST_OPTIONS);
}
//# sourceMappingURL=serial.js.map