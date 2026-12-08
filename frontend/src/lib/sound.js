import { readPrefs } from "./prefs.js";
import { soundOn } from "./motion.js";

// Quiet UI sounds, made in code with Web Audio (no audio files). The context
// is created on the first sound after the user's first tap, so browsers allow
// it. Never throws: no Web Audio means no sound, nothing else changes.
//   flick  paper page turning (Next issue)
//   thud   rubber stamp landing (score seal, Wear it)
//   print  receipt printer chatter (score receipt)
//   tick   a reel notch passing the pay line (issue reels)
//   hover  a faint blip as a mouse finds a control (lib/uiSound.js)
//   press  a paper click when a control is pressed (lib/uiSound.js)

const PEAK = 0.12; // loudest any sound gets (0..1)
let ctx = null;

function audio() {
  if (typeof window === "undefined") return null;
  // Browsers only allow audio after the user has tapped the page. Without a
  // tap yet (e.g. a page opened from a link), stay silent instead of warning.
  const activation = window.navigator && window.navigator.userActivation;
  if (activation ? !activation.hasBeenActive : !ctx) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) ctx = new Ctx();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function envelope(ac, start, attack, hold, release, peak = PEAK) {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.setValueAtTime(peak, start + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
  gain.connect(ac.destination);
  return gain;
}

function noise(ac, seconds) {
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * seconds), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  return src;
}

const SOUNDS = {
  flick(ac, t) {
    // A swept band of noise: paper sliding over paper.
    const src = noise(ac, 0.28);
    const band = ac.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(900, t);
    band.frequency.exponentialRampToValueAtTime(4200, t + 0.22);
    band.connect(envelope(ac, t, 0.03, 0.08, 0.16, PEAK * 0.8));
    src.connect(band);
    src.start(t);
    src.stop(t + 0.3);
  },
  thud(ac, t) {
    // A low sine dropping in pitch, plus a short click of noise on contact.
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    osc.connect(envelope(ac, t, 0.005, 0.02, 0.2, PEAK));
    osc.start(t);
    osc.stop(t + 0.26);
    const click = noise(ac, 0.04);
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 1800;
    low.connect(envelope(ac, t, 0.002, 0.005, 0.03, PEAK * 0.5));
    click.connect(low);
    click.start(t);
    click.stop(t + 0.05);
  },
  tick(ac, t) {
    // One reel notch passing the pay line: a tiny filtered click.
    const click = noise(ac, 0.02);
    const band = ac.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 3200;
    band.Q.value = 2;
    band.connect(envelope(ac, t, 0.001, 0.004, 0.012, PEAK * 0.3));
    click.connect(band);
    click.start(t);
    click.stop(t + 0.025);
  },
  hover(ac, t) {
    // The faintest sound: a tiny high blip as the pointer finds a control.
    // Kept above 1 kHz so laptop and phone speakers actually play it.
    const osc = ac.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(1900, t + 0.015);
    osc.connect(envelope(ac, t, 0.002, 0.004, 0.018, PEAK * 0.18));
    osc.start(t);
    osc.stop(t + 0.03);
  },
  press(ac, t) {
    // A paper click: a snap of band-passed noise over a short falling tone.
    const snap = noise(ac, 0.03);
    const band = ac.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2200;
    band.Q.value = 1.2;
    band.connect(envelope(ac, t, 0.001, 0.006, 0.02, PEAK * 0.5));
    snap.connect(band);
    snap.start(t);
    snap.stop(t + 0.035);
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(950, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.04);
    osc.connect(envelope(ac, t, 0.002, 0.008, 0.035, PEAK * 0.35));
    osc.start(t);
    osc.stop(t + 0.06);
  },
  print(ac, t, lines = 6) {
    // Dot-matrix ticks, one burst per receipt line.
    for (let i = 0; i < lines; i += 1) {
      const at = t + i * 0.09;
      const osc = ac.createOscillator();
      osc.type = "square";
      osc.frequency.value = 1900 + (i % 2) * 260;
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1200;
      hp.connect(envelope(ac, at, 0.002, 0.012, 0.02, PEAK * 0.22));
      osc.connect(hp);
      osc.start(at);
      osc.stop(at + 0.04);
    }
  },
};

/** Play a UI sound if the user's settings allow it. */
export function play(name, arg) {
  try {
    if (!soundOn(readPrefs()) || !SOUNDS[name]) return;
    const ac = audio();
    if (!ac) return;
    SOUNDS[name](ac, ac.currentTime + 0.01, arg);
  } catch {
    // Sound is decoration: never let it break a tap.
  }
}
