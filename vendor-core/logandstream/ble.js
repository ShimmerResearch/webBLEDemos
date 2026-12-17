/**
 * A Shimmer3 or Shimmer3R over Web Bluetooth: its serial service as a `Link`, and its Bluetooth
 * module's update channel, as bindings/HOST.md defines them. `ShimmerSession` drives either. The
 * rules are the shared link's (gatt.ts); this is Web Bluetooth's `GattDevice` under it.
 *
 *     const link = new BleLink(await requestShimmer());   // the browser's chooser
 *     const session = new ShimmerSession(lib, link);
 */
import { GattLink, whenGattIdle } from "./gatt.js";
import { IF820_UPDATE_GATT, SHIMMER3R_GATT, SHIMMER3_GATT, SHIMMER_NAME_PREFIXES, UpdateChannelError } from "./link.js";
/** The chooser lists a device whose name starts with one of `SHIMMER_NAME_PREFIXES` (a Shimmer3
 * advertises its stock BLE name, `S3BLE-XXXX`), or that advertises the Shimmer3R's serial service, as
 * every binding's scan does (bindings/HOST.md); and both serial services and the module update's
 * two are named, which Web Bluetooth must be told of when the device is chosen. */
export const SHIMMER_REQUEST_OPTIONS = {
    filters: [...SHIMMER_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })), { services: [SHIMMER3R_GATT.service] }],
    optionalServices: [
        SHIMMER3R_GATT.service,
        SHIMMER3_GATT.service,
        IF820_UPDATE_GATT.service,
        IF820_UPDATE_GATT.secureService,
    ],
};
/**
 * Opens the browser's device chooser for a Shimmer. Call it from a click: Web Bluetooth asks for
 * a user's gesture. `namePrefix` narrows the chooser to devices whose names start so.
 */
export function requestShimmer(namePrefix, bluetooth = globalThis.navigator?.bluetooth) {
    if (!bluetooth)
        return Promise.reject(new Error("this browser has no Web Bluetooth: use Chrome or Edge"));
    return bluetooth.requestDevice(namePrefix ? { ...SHIMMER_REQUEST_OPTIONS, filters: [{ namePrefix }] } : SHIMMER_REQUEST_OPTIONS);
}
/** Web Bluetooth's "no such service": a NotFoundError DOMException. */
function isNotFound(e) {
    return e?.name === "NotFoundError";
}
/** Web Bluetooth's "not granted": a service missing from the device request's optionalServices. */
function isSecurityError(e) {
    return e?.name === "SecurityError";
}
function notGranted(uuid) {
    const update = uuid === IF820_UPDATE_GATT.service || uuid === IF820_UPDATE_GATT.secureService;
    return update
        ? "the page was not granted the update service: request the device with IF820_UPDATE_GATT's services in optionalServices (SHIMMER_REQUEST_OPTIONS has them)"
        : `the page was not granted the service ${uuid}: request the device with it in optionalServices (SHIMMER_REQUEST_OPTIONS has the serial services)`;
}
function characteristic(c) {
    return {
        startNotifications: () => c.startNotifications(),
        stopNotifications: () => c.stopNotifications?.() ?? Promise.resolve(),
        onValue(listener) {
            // Copied at once: the characteristic's value is replaced by the next notification.
            const onChanged = () => {
                const v = c.value;
                if (v)
                    listener(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
            };
            c.addEventListener("characteristicvaluechanged", onChanged);
            return () => c.removeEventListener("characteristicvaluechanged", onChanged);
        },
        writeWithoutResponse(bytes) {
            if (!c.writeValueWithoutResponse)
                return Promise.reject(new Error("the characteristic cannot be written without response"));
            return c.writeValueWithoutResponse(bytes);
        },
        writeWithResponse(bytes) {
            const write = c.writeValueWithResponse ?? c.writeValue;
            if (!write)
                return Promise.reject(new Error("the characteristic cannot be written with response"));
            return write.call(c, bytes);
        },
    };
}
function service(s) {
    return { characteristic: async (uuid) => characteristic(await s.getCharacteristic(uuid)) };
}
/** `device` as the shared link reaches it. Web Bluetooth gives no MTU, so writes are not cut. */
function webGatt(device) {
    const name = device.name || device.id;
    const server = device.gatt;
    return {
        name,
        unavailable: server ? null : `${name} has no GATT server`,
        // By GATT server: one update at a time per device, however many objects wrap it.
        lease: server ?? device,
        get connected() {
            return server?.connected ?? false;
        },
        async connect() {
            await server.connect();
        },
        disconnect() {
            server?.disconnect();
        },
        onDisconnected(listener) {
            device.addEventListener("gattserverdisconnected", listener);
            return () => device.removeEventListener("gattserverdisconnected", listener);
        },
        async service(uuid) {
            try {
                return service(await server.getPrimaryService(uuid));
            }
            catch (e) {
                if (isNotFound(e))
                    return null;
                if (isSecurityError(e))
                    throw new UpdateChannelError(notGranted(uuid), false);
                throw e;
            }
        },
        maxWriteWithoutResponse: null,
        description: "BLE",
    };
}
/**
 * `device`'s serial service, as a `Link`, and its Bluetooth module's update channel
 * (`moduleUpdate()`): the shared link (gatt.ts) over Web Bluetooth.
 */
export class BleLink extends GattLink {
    constructor(device, options = {}) {
        super(webGatt(device), options);
    }
}
/** Resolves once no update holds `device`: none is running, and none has link work still settling. */
export function whenModuleUpdateIdle(device) {
    return device.gatt ? whenGattIdle(device.gatt) : Promise.resolve();
}
/** The links a `ReconnectingSession` tries, over Web Bluetooth: each a new `BleLink` to the device it
 * already has, with no chooser, made once no module update holds the device (`whenModuleUpdateIdle`),
 * since a link opened while one settles would fail. */
export function bleLinkFactory(device, options = {}) {
    return async () => {
        await whenModuleUpdateIdle(device);
        return new BleLink(device, options);
    };
}
//# sourceMappingURL=ble.js.map