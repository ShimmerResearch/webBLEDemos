// spell-gyro's data layer: the three gyro axes of a frame, as raw counts (what the web SDK's
// oc.get("GYRO_X") returned), or null until all three are there.
export function gyroXYZ(frame) {
  const gx = frame.get("GYRO_X");
  const gy = frame.get("GYRO_Y");
  const gz = frame.get("GYRO_Z");
  if (gx == null || gy == null || gz == null) return null;
  return [gx, gy, gz];
}
