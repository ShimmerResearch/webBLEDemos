// break-gyro's data layer: gyro Z steers the paddle (same thresholds as the web SDK version).
// `frame` is what core/shimmer-core.js hands onFrame: frame.get("GYRO_X") is the raw count, as oc.get("GYRO_X") was in the web SDK
// (it returned the raw field, which came before the calibrated one), so 1000 is raw counts.
export function steer(frame) {
  const gx = frame.get("GYRO_X");
  const gy = frame.get("GYRO_Y");
  const gz = frame.get("GYRO_Z");
  if (gx === undefined || gy === undefined || gz === undefined) return null;
  return { gx, gy, gz, left: gz < -1000, right: gz > 1000 }; // setPaddleDir(left, right)
}
