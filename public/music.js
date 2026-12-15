// A slow sixteen-bar piece. Each bar has a bass, two sustained voices
// and a little answering phrase, all played on a separate Web Audio bus.
const bars = [
  [36, 55, 64, 67, 72, 76],
  [43, 59, 62, 74, 71],
  [45, 60, 64, 69, 72, 76],
  [41, 57, 60, 67],
  [40, 55, 59, 64, 67, 71],
  [45, 55, 60, 72, 69],
  [38, 53, 60, 65, 69, 72],
  [43, 55, 62, 69, 67],
  [36, 52, 59, 64, 67, 74],
  [40, 55, 62, 76, 74, 71],
  [41, 57, 64, 72, 69],
  [43, 55, 62, 67],
  [45, 55, 60, 64, 72, 76],
  [41, 57, 60, 74, 72],
  [43, 55, 62, 69, 67, 62],
  [36, 55, 64, 60, 67],
];
const beat = 60 / 64;
export class Soundtrack {
  constructor(ctx) {
    this.ctx = ctx;
    this.bar = 0;
  }
  start() {
    if (this.bus) return;
    const c = this.ctx,
      bus = (this.bus = c.createGain());
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(1, c.currentTime + 0.5);
    bus.connect(c.destination);
    const echo = c.createDelay(),
      wet = c.createGain();
    echo.delayTime.value = beat * 0.75;
    wet.gain.value = 0.17;
    bus.connect(echo).connect(wet).connect(c.destination);
    let next = c.currentTime + 0.04;
    const schedule = () => {
      if (next > c.currentTime + 0.5) return;
      next = Math.max(next, c.currentTime + 0.02);
      const [root, low, high, ...phrase] = bars[this.bar];
      const tone = (note, when, volume, attack, length, pan, partial = 1) => {
        const osc = c.createOscillator(),
          env = c.createGain(),
          stereo = c.createStereoPanner();
        osc.frequency.value = 440 * 2 ** ((note - 69) / 12) * partial;
        stereo.pan.value = pan;
        env.gain.setValueAtTime(0, when);
        env.gain.linearRampToValueAtTime(volume, when + attack);
        env.gain.exponentialRampToValueAtTime(0.00001, when + length);
        osc.connect(env).connect(stereo).connect(bus);
        osc.start(when);
        osc.stop(when + length);
      };
      tone(root, next, 0.036, 0.35, 6, 0);
      tone(low, next, 0.018, 1.2, 7, -0.35);
      tone(high, next + 0.12, 0.014, 1.4, 7, 0.35);
      phrase.forEach((note, i) => {
        const t =
          next + beat * ([0.25, 1.5, 2.5][i] + (this.bar % 2 ? 0.45 : 0));
        const pan = (note - 68) / 30;
        tone(note, t, 0.032 - i * 0.004, 0.026, 4.6, pan);
        tone(note, t, 0.007, 0.014, 1.65, pan, 2.003);
        tone(note, t, 0.009, 0.04, 3.8, -pan, 0.998);
      });
      next += beat * 4;
      this.bar = (this.bar + 1) % bars.length;
    };
    schedule();
    this.timer = setInterval(schedule, 250);
  }
  stop() {
    if (!this.bus) return;
    clearInterval(this.timer);
    const bus = this.bus,
      now = this.ctx.currentTime;
    this.bus = null;
    const volume = bus.gain.value;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(volume, now);
    bus.gain.linearRampToValueAtTime(0, now + 0.16);
    setTimeout(() => bus.disconnect(), 250);
  }
}
