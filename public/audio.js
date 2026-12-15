// Short physical transients and soft tuned resonances. Every effect is
// synthesized locally, and the sound bus stays quiet until a user gesture.
export class TableAudio {
  constructor(ctx) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.78;
    this.bus.connect(ctx.destination);
    const room = ctx.createConvolver();
    const tail = ctx.createBuffer(
      2,
      Math.ceil(ctx.sampleRate * 0.52),
      ctx.sampleRate,
    );
    for (let c = 0; c < 2; c++) {
      const data = tail.getChannelData(c);
      for (let i = 0; i < data.length; i++)
        data[i] =
          (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.073));
    }
    room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.105;
    this.bus.connect(room).connect(wet).connect(ctx.destination);
    this.stock = new Map();
    this.last = 0;
  }
  mute(m) {
    this.bus.gain.setTargetAtTime(m ? 0 : 0.78, this.ctx.currentTime, 0.006);
  }
  sample(name) {
    if (this.stock.has(name)) return this.stock.get(name);
    const ctx = this.ctx,
      sr = ctx.sampleRate;
    const [duration, frequency] =
      typeof name === "number"
        ? [1.25, name]
        : {
            wood: [0.145, 174],
            card: [0.11, 392],
            snap: [0.13, 760],
            rub: [0.18, 0],
          }[name];
    const b = ctx.createBuffer(1, Math.ceil(sr * duration), sr),
      data = b.getChannelData(0);
    let smooth = 0,
      slow = 0;
    const tau = Math.PI * 2;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr,
        phase = frequency * t * tau;
      const raw = Math.random() * 2 - 1;
      smooth += (raw - smooth) * 0.31;
      slow += (smooth - slow) * 0.049;
      const dust = smooth - slow;
      if (name === "rub") {
        const envelope = Math.sin((Math.PI * t) / duration) ** 2;
        data[i] =
          envelope *
          (dust * 0.66 + slow * 0.82) *
          (0.72 + 0.24 * Math.sin(95 * t) + 0.12 * Math.sin(321 * t));
      } else if (typeof name === "number") {
        // Felt mallet attack. Higher partials damp faster than the fundamental.
        const attack = 1 - Math.exp(-t * 230);
        data[i] =
          attack *
          (0.48 * Math.sin(phase) * Math.exp(-5 * t) +
            0.24 * Math.sin(phase * 1.003) * Math.exp(-6 * t) +
            0.16 * Math.sin(phase * 2.004) * Math.exp(-9 * t) +
            0.24 * Math.sin(phase * 3.012) * Math.exp(-19 * t) +
            0.09 * Math.sin(phase * 4.15) * Math.exp(-32 * t) +
            dust * 0.1 * Math.exp(-84 * t));
      } else {
        const decay = name === "wood" ? 49 : name === "card" ? 76 : 89;
        const click = (raw * 0.18 + dust * 0.93) * Math.exp(-t * 245);
        const body =
          (0.43 * Math.sin(phase) +
            0.26 * Math.sin(phase * 1.62) +
            0.14 * Math.sin(phase * 2.67)) *
          Math.exp(-t * decay);
        data[i] =
          (1 - Math.exp(-t * 3600)) *
          (click + body + dust * 0.32 * Math.exp(-t * 68));
      }
    }
    this.stock.set(name, b);
    return b;
  }
  play(name, gain, delay = 0, pan = 0, rate = 1) {
    const c = this.ctx,
      source = c.createBufferSource(),
      level = c.createGain(),
      position = c.createStereoPanner();
    source.buffer = this.sample(name);
    source.playbackRate.value = rate;
    level.gain.value = gain;
    position.pan.value = Math.max(-1, Math.min(1, pan));
    source.connect(level).connect(position).connect(this.bus);
    source.start(c.currentTime + delay);
  }
  effect(type, x = 0, step = 0, delay = 0) {
    const rate = 0.9 + Math.random() * 0.21,
      pan = x * 0.62;
    const tap = (sample, volume, t = 0, pitch = 1) =>
      this.play(sample, volume, t + delay, pan, rate * pitch);
    const chime = (hz, volume, t) =>
      this.play(hz, volume, t + delay, pan * 0.62);
    if (type === "press") tap("card", 0.055, 0, 1.26);
    if (type === "lift") {
      tap("rub", 0.08, 0, 1.55);
      tap("card", 0.126, 0.018, 0.86);
    }
    if (type === "slide" && this.ctx.currentTime - this.last > 0.085) {
      this.last = this.ctx.currentTime;
      tap("rub", 0.036, 0, 1.15);
    }
    if (type === "land") {
      tap("wood", 0.24);
      tap("card", 0.085, 0.021);
      tap("rub", 0.06, 0.01, 1.8);
    }
    if (type === "join" || type === "fit") {
      tap("wood", 0.21);
      tap("snap", 0.13, 0.012);
      tap("card", 0.11, 0.032, 1.28);
      const notes = [392, 440, 523.25, 587.33, 659.25, 587.33, 523.25, 440];
      chime(type === "join" ? 329.63 : notes[step % 8], 0.091, 0.022);
      if (type === "fit") chime(notes[(step + 2) % 8], 0.042, 0.078);
    }
    if (type === "hint") {
      tap("rub", 0.1, 0, 0.64);
      chime(293.66, 0.053, 0.014);
      chime(392, 0.045, 0.135);
    }
    if (type === "deal") {
      for (let i = 0; i < 11; i++) {
        const dt = 0.043 * i + Math.random() * 0.029;
        this.play(
          "rub",
          0.027,
          dt,
          Math.sin(i * 7) * 0.67,
          0.74 + Math.random(),
        );
        this.play(
          i % 3 ? "card" : "wood",
          0.12,
          dt + 0.125,
          Math.cos(i * 4) * 0.7,
          0.65 + 0.64 * Math.random(),
        );
      }
    }
    if (type === "complete")
      [261.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((n, i) =>
        chime(n, 0.125 - i * 0.008, i * 0.114),
      );
  }
}
