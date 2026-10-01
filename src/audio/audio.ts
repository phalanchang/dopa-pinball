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
  | "levelup"
  | "multup";

/** 倍率で音を重ねる対象のヒット音と、その基音 */
const HIT_SFX = new Set<Sfx>(["hit", "peg", "coin", "mult", "zap", "bomb", "split"]);
const HIT_BASE: Partial<Record<Sfx, number>> = {
  hit: 440,
  peg: 660,
  coin: 988,
  mult: 523,
  zap: 880,
  bomb: 220,
  split: 300,
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private out!: DynamicsCompressorNode;
  private sfxBus!: GainNode;
  private bgmBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private bgmTimer = 0;
  private nextNoteTime = 0;
  private step = 0;
  private lastPlay = new Map<Sfx, number>();
  private lastTier = new Map<number, number>();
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
    this.out = comp;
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

  /** 録音用（プロモ動画の収録）: スピーカーへ出ている音と同じものを MediaStream で取り出す */
  captureStream(): MediaStream | null {
    if (!this.ctx) return null;
    const dest = this.ctx.createMediaStreamDestination();
    this.out.connect(dest);
    return dest.stream;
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

  /** combo でピッチが上がる。mult（ボールの倍率）が高いほどヒット音に音が重なる（CR-010） */
  play(name: Sfx, combo = 0, mult = 1): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // 同一 SFX の鳴らし過ぎ防止（25ms）
    const now = ctx.currentTime;
    if ((this.lastPlay.get(name) ?? 0) > now - 0.025) return;
    this.lastPlay.set(name, now);
    const up = 2 ** (Math.min(combo, 24) / 12);
    if (mult >= 2 && HIT_SFX.has(name)) this.multLayer((HIT_BASE[name] ?? 440) * up, mult);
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
      case "multup": {
        // 倍率が高いほど高い「パワーアップ音」（×1→×20 で約 2 オクターブ上がる）
        const f = 330 * 2 ** ((Math.log2(Math.max(1, mult)) * 1.6 * 12) / 12 / 1.2);
        this.tone(f, 0.12, "sawtooth", 0.07, 0, f * 2);
        this.tone(f * 1.5, 0.1, "triangle", 0.08, 0.03);
        if (mult >= 10) this.tone(f * 2, 0.16, "square", 0.05, 0.06);
        break;
      }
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

  /** 倍率に応じてヒット音に倍音・和音・きらめきを重ねる（CR-010） */
  private multLayer(base: number, mult: number): void {
    this.tone(base * 2, 0.1, "triangle", 0.07);
    if (mult >= 4) this.tone(base * 3, 0.12, "square", 0.045, 0.02);
    if (mult >= 8) {
      this.tone(base * 4, 0.16, "sawtooth", 0.035, 0.04);
      this.noise(0.12, 0.07, 9000, 0, "highpass");
    }
    if (mult >= 15) [5, 6, 8].forEach((h, i) => this.tone(base * h, 0.2, "triangle", 0.03, 0.05 + i * 0.025));
  }

  /**
   * 1 回の獲得ポイントの桁に応じて、段階的に派手な音を重ねる（CR-010）。
   * 段階ごとに最小間隔を設け、ボール大量時にうるさくなりすぎないようにする
   */
  score(pts: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const tier = pts >= 100_000 ? 4 : pts >= 10_000 ? 3 : pts >= 1_000 ? 2 : pts >= 100 ? 1 : 0;
    if (tier === 0) return;
    const now = ctx.currentTime;
    const gap = [0, 0.06, 0.09, 0.15, 0.25][tier];
    if ((this.lastTier.get(tier) ?? 0) > now - gap) return;
    this.lastTier.set(tier, now);
    switch (tier) {
      case 1: // キラーン
        this.tone(1568, 0.08, "sine", 0.1);
        this.tone(2093, 0.12, "sine", 0.08, 0.04);
        break;
      case 2: // 和音のアルペジオ＋ドスッ
        [1047, 1319, 1568].forEach((f, i) => this.tone(f, 0.14, "square", 0.07, i * 0.03));
        this.tone(90, 0.2, "sine", 0.5, 0, 45);
        break;
      case 3: // ファンファーレ＋上昇ノイズ
        [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, 0.18, "sawtooth", 0.06, i * 0.035));
        this.noise(0.35, 0.25, 600, 0, "bandpass", 8000);
        this.tone(70, 0.3, "sine", 0.6, 0, 35);
        break;
      default: // 大和音＋ブーム＋クラッシュ
        for (const f of [523, 659, 784, 1047, 1319, 1568]) this.tone(f, 0.7, "sawtooth", 0.045);
        this.tone(55, 0.8, "sine", 0.8, 0, 30);
        this.noise(1.0, 0.35, 5000, 0.02, "highpass");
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
    // 盛り上がってきたら（コンボ・高倍率・スキル中）1 オクターブ上のリードを重ねる
    if (this.intensity > 0.75 && s % 2 === 0) {
      this.tone(root * 4 * 2 ** (semi / 12), 0.08, "sawtooth", 0.035, at, undefined, bus);
    }
  }
}

export const sound = new Sound();
