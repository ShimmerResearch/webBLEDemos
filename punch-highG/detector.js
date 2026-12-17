// punch-highG's data layer, lifted out of the page unchanged so a test can drive it:
// the high-g Z channel, and the punch detector that runs on it.

// Raw 12-bit ADXL371 counts, as the web SDK's oc.get("HG_ACCEL_Z", "raw") gave (the 30 below is counts).
export const hgAccelZ = (frame) => frame.get("HG_ACCEL_Z", "raw");

export function createPunchDetector({ threshold = 30, bufferSize = 102, onBuffering, onPunch }) {
  let buffer = [];
  let buffering = false;
  return {
    push(accelZ) {
      // Keep circular buffer capped
      buffer.push(accelZ);
      if (buffer.length > bufferSize) buffer.shift();

      // Punch detection (Z-axis)
      if (!buffering && Math.abs(accelZ) > threshold) {
        buffering = true;
        buffer = [accelZ];
        onBuffering?.();
      } else if (buffering && buffer.length >= bufferSize) {
        onPunch(Math.max(...buffer.map((v) => Math.abs(v))));
        buffering = false;
      }
    },
    reset() {
      buffer = [];
      buffering = false;
    },
  };
}
