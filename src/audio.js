/** Minimal Web Audio atmosphere + SFX */

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.buzz = null;
    this.enabled = false;
  }

  async unlock() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
    this.enabled = true;
    this.startBuzz();
  }

  startBuzz() {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = 58;
    filter.type = "bandpass";
    filter.frequency.value = 120;
    filter.Q.value = 0.7;
    gain.gain.value = 0.04;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    this.buzz = { osc, gain };
  }

  tone(freq, dur, type = "square", vol = 0.12, slide = 0) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  shotgun() {
    this.tone(90, 0.12, "sawtooth", 0.22, -50);
    this.tone(40, 0.22, "square", 0.18, -20);
    this.noiseBurst(0.18, 0.2);
  }

  punch() {
    this.tone(120, 0.08, "triangle", 0.15, -80);
  }

  hit() {
    this.tone(220, 0.06, "square", 0.1, -100);
  }

  hurt() {
    this.tone(180, 0.15, "sawtooth", 0.16, -120);
  }

  pickup() {
    this.tone(520, 0.08, "square", 0.1, 200);
    this.tone(780, 0.1, "triangle", 0.08, 0);
  }

  monster() {
    this.tone(70, 0.35, "sawtooth", 0.08, -30);
  }

  win() {
    this.tone(440, 0.15, "square", 0.12, 0);
    setTimeout(() => this.tone(660, 0.2, "square", 0.12, 0), 120);
    setTimeout(() => this.tone(880, 0.35, "triangle", 0.14, 0), 260);
  }

  lose() {
    this.tone(160, 0.5, "sawtooth", 0.18, -100);
  }

  noiseBurst(dur, vol) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    src.buffer = buffer;
    f.type = "lowpass";
    f.frequency.value = 900;
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }
}
