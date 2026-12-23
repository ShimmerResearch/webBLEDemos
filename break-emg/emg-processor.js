// break-emg's data layer, lifted out of the page unchanged so a test can drive it: the two ExG
// channels of a frame (raw 16-bit counts, as the web SDK's oc.get("Exg1_CH1_16Bit") gave), and the
// high-pass / rectify / smooth / hysteresis chain that turns them into two "muscle active" flags.

export function readEmg(frame) {
  const ch1 = frame.get("Exg1_CH1_16Bit");
  const ch2 = frame.get("Exg1_CH2_16Bit");
  // If EXG isn't enabled yet or fields aren't present, there is nothing to read.
  if (typeof ch1 !== "number" || typeof ch2 !== "number") return null;
  return { status: frame.get("Exg1_Status") ?? 0, ch1, ch2 };
}

function blackmanWindow(N) {
  const a0 = 0.42,
    a1 = 0.5,
    a2 = 0.08;
  return Array.from(
    { length: N },
    (_, n) =>
      a0 -
      a1 * Math.cos((2 * Math.PI * n) / (N - 1)) +
      a2 * Math.cos((4 * Math.PI * n) / (N - 1)),
  );
}
function sinc(x) {
  return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
}
function highPassKernel(N, cutoff, sampleRate) {
  const fc = cutoff / sampleRate;
  const mid = Math.floor(N / 2);
  const window = blackmanWindow(N);
  const kernel = [];
  for (let i = 0; i < N; i++) {
    const n = i - mid;
    const low = 2 * fc * sinc(2 * fc * n);
    const hp = (n === 0 ? 1 : 0) - low;
    kernel[i] = hp * window[i];
  }
  return kernel;
}

/** getOnThresh() is read per sample (the page's slider). push(ch1, ch2) returns the smoothed
 * values and the flags. */
export function createEmgProcessor({ getOnThresh = () => 3 } = {}) {
  const hpKernel = highPassKernel(51, 50, 256);
  const hpKernel2 = highPassKernel(51, 50, 256);
  const firLen = hpKernel.length;
  const emg1FIR = new Array(firLen).fill(0);
  let firIndex = 0;
  const smoothWindow = 5;
  const emg1Smooth = new Array(smoothWindow).fill(0);
  let smoothIndex = 0;
  const emg2FIR = new Array(firLen).fill(0);
  let firIndex2 = 0;
  const emg2Smooth = new Array(smoothWindow).fill(0);
  let smoothIndex2 = 0;
  let emg1Active = false;
  let emg2Active = false;

  return {
    get active() {
      return { emg1Active, emg2Active };
    },
    push(ch1, ch2) {
      const onThresh = getOnThresh();
      // === EMG1 filtering ===
      emg1FIR[firIndex] = ch1;
      let filtered = 0;
      for (let i = 0; i < hpKernel.length; i++) {
        const idx = (firIndex - i + firLen) % firLen;
        filtered += emg1FIR[idx] * hpKernel[i];
      }
      firIndex = (firIndex + 1) % firLen;
      const rectified = Math.abs(filtered);
      emg1Smooth[smoothIndex] = rectified;
      smoothIndex = (smoothIndex + 1) % smoothWindow;
      const smoothed = emg1Smooth.reduce((a, b) => a + b, 0) / smoothWindow;

      // === EMG2 filtering ===
      emg2FIR[firIndex2] = ch2;
      let filtered2 = 0;
      for (let i = 0; i < hpKernel2.length; i++) {
        const idx = (firIndex2 - i + firLen) % firLen;
        filtered2 += emg2FIR[idx] * hpKernel2[i];
      }
      firIndex2 = (firIndex2 + 1) % firLen;
      const rectified2 = Math.abs(filtered2);
      emg2Smooth[smoothIndex2] = rectified2;
      smoothIndex2 = (smoothIndex2 + 1) % smoothWindow;
      const smoothed2 = emg2Smooth.reduce((a, b) => a + b, 0) / smoothWindow;

      // Hysteresis + mutually-exclusive decision
      if (!emg1Active && smoothed >= onThresh) emg1Active = true;
      else if (emg1Active && smoothed < onThresh - 1) emg1Active = false;
      if (!emg2Active && smoothed2 >= onThresh) emg2Active = true;
      else if (emg2Active && smoothed2 < onThresh - 1) emg2Active = false;
      if (emg1Active && emg2Active) {
        if (smoothed > smoothed2) emg2Active = false;
        else emg1Active = false;
      }
      return { smoothed, smoothed2, emg1Active, emg2Active };
    },
  };
}
