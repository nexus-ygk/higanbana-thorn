// WebAudio synthesized music and sound effects. No audio files.
const SCALES = [ // semitone offsets: phrygian dominant, harmonic minor, aeolian, phrygian, locrian-ish, double harmonic
  [0, 1, 4, 5, 7, 8, 10], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 8, 10], [0, 1, 3, 5, 7, 8, 10], [0, 1, 3, 5, 6, 8, 10], [0, 1, 4, 5, 7, 8, 11],
];
const ROOTS = [45, 43, 40, 42, 47, 38]; // MIDI roots per zone

export class Audio {
  constructor() { this.ctx = null; this.music = null; this.vol = 0.7; this.mvol = 0.5; this.step = 0; this.zone = -1; this.boss = false; this.muted = false; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
    this.mbus = this.ctx.createGain(); this.mbus.gain.value = this.mvol; this.mbus.connect(this.master);
    // simple feedback-delay "cathedral" reverb
    this.rev = this.ctx.createDelay(1); this.rev.delayTime.value = 0.23; const fb = this.ctx.createGain(); fb.gain.value = 0.45;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    this.rev.connect(lp); lp.connect(fb); fb.connect(this.rev); lp.connect(this.master);
    this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 90);
  }
  setVolume(v, m) { this.vol = v; this.mvol = m; if (this.master) { this.master.gain.value = v; this.mbus.gain.value = m; } }
  hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  tone(f, t, dur, type, vol, dest, attack = 0.005, glide) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); if (dest !== this.mbus) g.connect(this.rev);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise(t, dur, vol, freq, q = 1, type = 'bandpass', dest) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  bell(f, t, vol, dest) { for (const [m, v, d] of [[1, 1, 2.2], [2.76, 0.4, 1.2], [5.4, 0.2, 0.6], [0.5, 0.3, 2.6]]) this.tone(f * m, t, d, 'sine', vol * v, dest); }
  setZone(z, boss) { if (z === this.zone && boss === this.boss) return; this.zone = z; this.boss = boss; this.step = 0; }
  schedule() {
    if (!this.ctx || this.zone < 0) return;
    const c = this.ctx, bpm = this.boss ? 132 : 64 + this.zone * 4, spb = 60 / bpm / 2;
    while (this.next < c.currentTime + 0.3) {
      const t = this.next, s = this.step, sc = SCALES[this.zone % 6], root = ROOTS[this.zone % 6];
      const deg = (k) => root + sc[((k % 7) + 7) % 7] + 12 * Math.floor(k / 7);
      const bar = Math.floor(s / 16) % 4, prog = [0, 5, 3, 4][bar];
      if (s % 16 === 0) { // drone + pad chord
        this.tone(this.hz(deg(prog) - 12), t, spb * 16, 'sawtooth', 0.05, this.mbus, 0.6);
        for (const k of [0, 2, 4]) this.tone(this.hz(deg(prog + k)), t, spb * 15, 'triangle', 0.035, this.mbus, 0.8);
      }
      // melody: deterministic pseudo-random walk per zone
      const r = Math.sin((s + 1) * 12.9898 + this.zone * 78.233) * 43758.5453, rr = r - Math.floor(r);
      if ((this.boss ? s % 2 === 0 : s % 4 === 0) && rr > 0.25) {
        const k = prog + Math.floor(rr * 7) + 7;
        if (this.zone === 2) this.bell(this.hz(deg(k)), t, 0.05, this.mbus);
        else this.tone(this.hz(deg(k)), t, spb * (this.boss ? 2 : 3.5), this.zone === 3 ? 'square' : 'triangle', 0.045, this.mbus, 0.02);
      }
      if (s % 32 === 0 && !this.boss) this.bell(this.hz(deg(prog) + 12), t, 0.04, this.mbus);
      if (this.boss) {
        if (s % 4 === 0) this.tone(70, t, 0.25, 'sine', 0.35, this.mbus, 0.002, 40);
        if (s % 8 === 4) this.noise(t, 0.18, 0.18, 1800, 0.7, 'bandpass', this.mbus);
        if (s % 2 === 1) this.noise(t, 0.04, 0.05, 7000, 1, 'highpass', this.mbus);
      }
      this.step++; this.next += spb;
    }
  }
  sfx(name) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, n = name.split(':')[0];
    switch (n) {
      case 'swing': this.noise(t, 0.09, 0.25, 2500, 0.8); break;
      case 'eswing': this.noise(t, 0.12, 0.2, 1400, 0.8); break;
      case 'heavy': this.noise(t, 0.22, 0.35, 900, 0.6); break;
      case 'hit': this.noise(t, 0.08, 0.4, 600, 1.2); this.tone(110, t, 0.1, 'square', 0.12, null, 0.002, 60); break;
      case 'hitHeavy': this.noise(t, 0.18, 0.5, 400, 1); this.tone(80, t, 0.25, 'square', 0.2, null, 0.002, 40); break;
      case 'riposte': this.bell(880, t, 0.12); break;
      case 'parry': this.bell(1320, t, 0.16); this.noise(t, 0.05, 0.3, 5000, 2); break;
      case 'parryTry': this.noise(t, 0.04, 0.1, 4000, 2); break;
      case 'block': this.tone(900, t, 0.08, 'square', 0.1); break;
      case 'hurt': this.tone(220, t, 0.2, 'sawtooth', 0.2, null, 0.002, 90); break;
      case 'death': this.tone(196, t, 1.6, 'sawtooth', 0.2, null, 0.01, 40); this.bell(98, t + 0.2, 0.2); break;
      case 'spike': this.noise(t, 0.3, 0.4, 3000, 1); this.tone(150, t, 0.6, 'sawtooth', 0.2, null, 0.002, 40); break;
      case 'jump': this.tone(300, t, 0.08, 'triangle', 0.08, null, 0.002, 500); break;
      case 'djump': this.tone(400, t, 0.15, 'triangle', 0.1, null, 0.002, 900); this.noise(t, 0.1, 0.1, 3000, 1); break;
      case 'land': this.noise(t, 0.06, 0.15, 300, 1); break;
      case 'dodge': this.noise(t, 0.16, 0.15, 1200, 0.5, 'lowpass'); break;
      case 'slam': case 'quake': this.tone(60, t, 0.4, 'sine', 0.5, null, 0.002, 30); this.noise(t, 0.3, 0.3, 200, 0.7); break;
      case 'kill': this.tone(150, t, 0.3, 'square', 0.08, null, 0.002, 50); break;
      case 'pickup': [0, 4, 7].forEach((k, i) => this.tone(this.hz(76 + k), t + i * 0.07, 0.3, 'triangle', 0.1)); break;
      case 'shrine': case 'travel': this.bell(440, t, 0.15); this.bell(660, t + 0.3, 0.1); break;
      case 'absolve': this.bell(523, t, 0.15); break;
      case 'flask': this.tone(500, t, 0.3, 'sine', 0.1, null, 0.01, 800); break;
      case 'prayer': this.bell(660, t, 0.12); this.noise(t, 0.4, 0.15, 3000, 0.5); break;
      case 'cast': case 'spit': case 'bow': this.noise(t, 0.08, 0.12, 2000, 1); break;
      case 'telegraph': this.tone(880, t, 0.08, 'square', 0.04); break;
      case 'beam': this.noise(t, 0.4, 0.25, 5000, 0.5); this.tone(1200, t, 0.4, 'sawtooth', 0.05); break;
      case 'spikeUp': this.noise(t, 0.12, 0.25, 2500, 1); break;
      case 'roar': this.tone(90, t, 1.0, 'sawtooth', 0.25, null, 0.05, 50); this.noise(t, 0.8, 0.2, 400, 0.5); break;
      case 'bossStart': this.bell(110, t, 0.3); break;
      case 'bossDie': this.tone(120, t, 2.5, 'sawtooth', 0.25, null, 0.01, 30); this.bell(220, t + 0.5, 0.25); break;
      case 'victory': [0, 3, 7, 12].forEach((k, i) => this.bell(this.hz(57 + k), t + i * 0.25, 0.12)); break;
      case 'break': this.noise(t, 0.25, 0.35, 700, 0.8); break;
      case 'menu': case 'talk': case 'equip': this.tone(660, t, 0.05, 'square', 0.05); break;
      case 'deny': this.tone(140, t, 0.12, 'square', 0.08); break;
      case 'buy': case 'forge': this.tone(988, t, 0.1, 'square', 0.06); this.tone(1318, t + 0.08, 0.15, 'square', 0.06); break;
      case 'charged': this.tone(700, t, 0.12, 'triangle', 0.1); break;
      case 'swoop': case 'charge': this.noise(t, 0.3, 0.15, 800, 0.5); break;
      case 'wave': case 'splash': this.noise(t, 0.4, 0.2, 500, 0.5, 'lowpass'); break;
      case 'summon': this.tone(200, t, 0.5, 'sawtooth', 0.1, null, 0.1, 400); break;
      case 'hop': this.tone(500, t, 0.06, 'square', 0.05, null, 0.001, 800); break;
      case 'step': this.noise(t, 0.05, 0.08, 500, 1); break;
      default: break;
    }
  }
}
