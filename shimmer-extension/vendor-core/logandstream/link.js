/**
 * The link, as bindings/HOST.md defines it in every binding: a byte link to one device, which
 * `ShimmerSession` drives the protocol over, and the Bluetooth module's update channel beside it.
 * Also the services every BLE link finds, by their UUIDs: the Shimmer3R's and the Shimmer3's serial
 * services, and the Shimmer3R's Bluetooth module update services. Every platform's links meet these:
 * the web's (`BleLink`, `SerialLink`, from the package's `/web`) and `TraceSensor`.
 */
/** Why an update channel did not open: `transient` for the link's trouble, worth another try, not
 * for a device that has no update service or a page not granted it. */
export class UpdateChannelError extends Error {
    transient;
    constructor(message, transient) {
        super(message);
        this.name = "UpdateChannelError";
        this.transient = transient;
    }
}
const CA102 = "65333333-a115-11e2-9e9a-0800200ca102";
/** Shimmer3R: CA102 offers notify and write without response, and carries both directions; CA103 is
 * the IF820 CYSPP's RX flow. */
export const SHIMMER3R_GATT = {
    service: "65333333-a115-11e2-9e9a-0800200ca100",
    write: CA102,
    notify: CA102,
    rxFlow: "65333333-a115-11e2-9e9a-0800200ca103",
};
/** Shimmer3 (RN4678): its data characteristic offers notifications and indications. */
export const SHIMMER3_GATT = {
    service: "49535343-fe7d-4ae5-8fa9-9fafd205e455",
    write: "49535343-8841-43f4-a8d4-ecbe34729bb3",
    notify: "49535343-1e4d-4bd9-ba61-23c647249616",
};
// --- Finding a Shimmer over BLE (bindings/HOST.md) ----------------------------------------------
//
// A device has two names: the local name in its advertisement, and its device name, which a
// platform reads and caches. A Shimmer3 advertises its stock BLE name, S3BLE-XXXX, while its device
// name is its Classic one, Shimmer3-XXXX.
/** The prefixes a Shimmer's names start with: Shimmer3-XXXX, Shimmer3R-XXXX-BLE, and a Shimmer3's
 * stock BLE name, S3BLE-XXXX. */
export const SHIMMER_NAME_PREFIXES = ["Shimmer", "S3BLE"];
/** Whether a device is a Shimmer: either of its names starts with one of `SHIMMER_NAME_PREFIXES`, or
 * it advertises the Shimmer3R's serial service (which a renamed Shimmer3R still does). */
export function isShimmer(advertised, device, services = []) {
    if ((services ?? []).some((u) => u.toLowerCase() === SHIMMER3R_GATT.service))
        return true;
    return [advertised, device].some((n) => !!n && SHIMMER_NAME_PREFIXES.some((p) => n.startsWith(p)));
}
/** Whether a device answers to `name`: its advertised name or its device name starts with it. */
export function matchesShimmerName(name, advertised, device) {
    return [advertised, device].some((n) => !!n && n.startsWith(name));
}
/** The name a scan lists a device under: its device name where the platform reports one, else its
 * advertised name; null for neither. */
export function shownShimmerName(advertised, device) {
    return device || advertised || null;
}
/** A Shimmer3R's Bluetooth module update service (Infineon's OTA firmware upgrade), and the same
 * for signed images, with their control point and data characteristic. Neither is advertised. */
export const IF820_UPDATE_GATT = {
    service: "ae5d1e47-5c13-43a0-8635-82ad38a1381f",
    secureService: "c7261110-f425-447a-a1bd-9d7246768bd8",
    controlPoint: "a3dd50bf-f7a7-4e99-838e-570a086c661b",
    data: "a2e86c7a-d961-4091-b74f-2409e72efe26",
};
//# sourceMappingURL=link.js.map