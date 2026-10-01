// FNC-006 サウンド。Web Audio で合成（素材ゼロ）。将来は SFX 名ごとに素材へ差し替える
export type Sfx =
  | "hit"
  | "peg"
  | "coin"
  | "bomb"
  | "flip"
  | "launch"
  | "buy"
  | "clear"
  | "drain"
  | "zap"
  | "split"
  | "jackpot"
  | "sling"
  | "mult"
  | "deny"
  | "gameover"
  | "skill"
  | "tick"
  | "lift"
  | "kicker"
  | "timeup"
  | "levelup";

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private bgmBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private bgmTimer = 0;
  private nextNoteTime = 0;
  private step = 0;
  private lastPlay = new Map<Sfx, number>();
  muted = false;
  intensity = 0;

  /** ユーザー操作の中で呼ぶこと（自動再生制限） */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.55;
    this.sfxBus.connect(this.master);
    this.bgmBus = ctx.createGain();
    this.bgmBus.gain.value = 0.22;
    this.bgmBus.connect(this.master);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    at = 0,
    slideTo?: number,
    bus?: GainNode,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(
    dur: number,
    vol: number,
    filterFreq: number,
    at = 0,
    type: BiquadFilterType = "lowpass",
    sweepTo?: number,
    bus?: GainNode,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src
      .connect(f)
      .connect(g)
      .connect(bus ?? this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /** combo でピッチが上がる */
  play(name: Sfx, combo = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // 同一 SFX の鳴らし過ぎ防止（25ms）
    const now = ctx.currentTime;
    if ((this.lastPlay.get(name) ?? 0) > now - 0.025) return;
    this.lastPlay.set(name, now);
    const up = 2 ** (Math.min(combo, 24) / 12);
    switch (name) {
      case "hit":
        this.tone(440 * up, 0.12, "square", 0.18);
        this.tone(880 * up, 0.08, "sine", 0.2);
        break;
      case "peg":
        this.tone(1320 * up, 0.07, "triangle", 0.22);
        break;
      case "coin":
        this.tone(988 * up, 0.08, "square", 0.14);
        this.tone(1319 * up, 0.18, "square", 0.14, 0.06);
        break;
      case "mult":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f * up, 0.1, "sawtooth", 0.08, i * 0.03));
        break;
      case "bomb":
        this.noise(0.5, 0.9, 1800, 0, "lowpass", 60);
        this.tone(120, 0.4, "sine", 0.7, 0, 35);
        break;
      case "zap":
        this.noise(0.18, 0.4, 3000, 0, "bandpass", 8000);
        this.tone(1800, 0.15, "sawtooth", 0.08, 0, 300);
        break;
      case "split":
        this.tone(300, 0.25, "square", 0.12, 0, 1200);
        this.tone(450, 0.25, "square", 0.08, 0.05, 1800);
        break;
      case "jackpot":
        [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
          this.tone(f, 0.25, "square", 0.12, i * 0.05),
        );
        this.noise(0.8, 0.25, 6000, 0.1, "highpass");
        break;
      case "flip":
        this.noise(0.05, 0.35, 900, 0, "bandpass");
        this.tone(160, 0.05, "square", 0.1);
        break;
      case "sling":
        this.tone(660 * up, 0.08, "square", 0.14, 0, 330);
        this.noise(0.05, 0.3, 2000, 0, "bandpass");
        break;
      case "launch":
        this.noise(0.45, 0.5, 300, 0, "bandpass", 4000);
        break;
      case "buy":
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, "square", 0.12, i * 0.05));
        break;
      case "deny":
        this.tone(160, 0.15, "square", 0.15);
        this.tone(120, 0.2, "square", 0.15, 0.1);
        break;
      case "clear":
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) =>
          this.tone(f, 0.22, "square", 0.12, i * 0.09),
        );
        break;
      case "drain":
        this.tone(440, 0.6, "sawtooth", 0.15, 0, 80);
        break;
      case "skill":
        [392, 523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
          this.tone(f, 0.3, "sawtooth", 0.1, i * 0.035),
        );
        this.noise(0.9, 0.35, 8000, 0, "highpass", 2000);
        this.tone(80, 0.6, "sine", 0.6, 0, 40);
        break;
      case "levelup":
        this.tone(660 * up, 0.08, "square", 0.12);
        this.tone(990 * up, 0.12, "square", 0.12, 0.04);
        this.tone(1320 * up, 0.14, "triangle", 0.1, 0.08);
        break;
      case "tick":
        this.tone(1760, 0.05, "square", 0.12);
        break;
      case "lift":
        this.tone(220, 0.3, "triangle", 0.2, 0, 1400);
        break;
      case "kicker":
        this.tone(180, 0.2, "square", 0.2, 0, 900);
        this.noise(0.12, 0.4, 1500, 0, "bandpass");
        break;
      case "timeup":
        [880, 660, 440, 220].forEach((f, i) => this.tone(f, 0.3, "square", 0.18, i * 0.18));
        this.noise(0.6, 0.3, 800, 0.6, "lowpass");
        break;
      case "gameover":
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.35, "triangle", 0.25, i * 0.25));
        break;
    }
  }

  // ---- BGM（先読みスケジューラ・4 小節ループ） ----
  startBgm(): void {
    if (!this.ctx || this.bgmTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.bgmTimer = window.setInterval(() => this.schedule(), 25);
  }

  stopBgm(): void {
    window.clearInterval(this.bgmTimer);
    this.bgmTimer = 0;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const bpm = 132;
    const s16 = 60 / bpm / 4;
    while (this.nextNoteTime < ctx.currentTime + 0.12) {
      this.bgmStep(this.step, this.nextNoteTime - ctx.currentTime);
      this.nextNoteTime += s16;
      this.step = (this.step + 1) % 64;
    }
  }

  private bgmStep(step: number, at: number): void {
    // Am - F - C - G
    const roots = [220, 174.61, 261.63, 196];
    const chords = [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
    ];
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const root = roots[bar];
    const bus = this.bgmBus;
    // キック・ハット
    if (s % 4 === 0) this.tone(150, 0.18, "sine", 0.9, at, 45, bus);
    if (s % 4 === 2) this.noise(0.04, 0.25, 7000, at, "highpass", undefined, bus);
    if (this.intensity > 0.5 && s % 2 === 1) this.noise(0.02, 0.12, 9000, at, "highpass", undefined, bus);
    // ベース（8 分）
    if (s % 2 === 0) this.tone(root / 2, 0.16, "sawtooth", 0.22, at, undefined, bus);
    // アルペジオ（16 分）
    const semi = chords[bar][s % 4] + (s >= 8 ? 12 : 0);
    this.tone(root * 2 * 2 ** (semi / 12), 0.1, "square", 0.07 + this.intensity * 0.05, at, undefined, bus);
  }
}

export const sound = new Sound();
