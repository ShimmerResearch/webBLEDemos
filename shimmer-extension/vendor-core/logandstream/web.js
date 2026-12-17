/**
 * The links a browser has, as bindings/HOST.md defines a link: a Shimmer over Web Bluetooth
 * (`BleLink`, with its Bluetooth module's update channel) and over Web Serial, for Bluetooth Classic
 * (`SerialLink`) and for the dock protocol over USB (`UsbSerialLink`, a Shimmer3R's USB-C port or a
 * dock's, or a base's two ports, `requestBasePort`). The package's `/web`, apart from what every platform shares.
 *
 *     import { ShimmerSession } from "@shimmerresearch/logandstream";
 *     import { BleLink, requestShimmer } from "@shimmerresearch/logandstream/web";
 *     const session = new ShimmerSession(lib, new BleLink(await requestShimmer()));
 */
export { SHIMMER_REQUEST_OPTIONS, BleLink, bleLinkFactory, requestShimmer, whenModuleUpdateIdle, } from "./ble.js";
export { BASE_SERIAL_REQUEST_OPTIONS, DOCK_SERIAL_OPTIONS, FTDI_USB_VENDOR_ID, SERIAL_PORT_PROFILE, SHIMMER_SERIAL_REQUEST_OPTIONS, SerialLink, UsbSerialLink, allowedSerialPorts, allowedUsbSerialPorts, dockDataTerminalReady, requestBasePort, requestSerialPort, requestUsbSerialPort, } from "./serial.js";
//# sourceMappingURL=web.js.map