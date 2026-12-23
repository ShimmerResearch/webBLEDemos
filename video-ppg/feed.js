// video-ppg's data layer: the PPG channel as raw ADC counts and the GSR as calibrated microsiemens,
// the two reads the web SDK version made (oc.get("PPG","raw"), oc.get("GSR","cal")).
export function readPpgGsr(frame) {
  return { ppg: frame.get("PPG", "raw"), gsr: frame.get("GSR", "cal") };
}
