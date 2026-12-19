/** Tiny synthesised crazy-golf sound effects: no audio files to load. */
export class Sound {
  private ctx: AudioContext
  private master: GainNode
  private noise: AudioBuffer
  private pink: AudioBuffer
  private lastKnock = -1
  private lastBumper = -1

  /** Must be constructed from a user gesture (tap/click/key) so iOS lets audio start. */
  constructor() {
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain()
    this.master.gain.value = 0.9
    this.master.connect(ctx.destination)
    this.noise = this.makeNoise(false)
    this.pink = this.makeNoise(true)
    if (ctx.state === 'suspended') void ctx.resume()
  }

  /** One buffer of noise made once: white for clicks and splashes, pink (Paul Kellet's filter) for soft whooshes. */
  private makeNoise(pink: boolean) {
    const rate = this.ctx.sampleRate
    const buf = this.ctx.createBuffer(1, rate * 2, rate)
    const data = buf.getChannelData(0)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1
      if (!pink) {
        data[i] = w
        continue
      }
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    }
    return buf
  }

  /** One note: frequency (Hz), start delay and length (s), waveform, volume, optional slide to another frequency. */
  private tone(freq: number, at: number, len: number, type: OscillatorType = 'triangle', vol = 0.12, to?: number) {
    const t = this.ctx.currentTime + at
    const o = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(vol, t + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(gain).connect(this.master)
    o.start(t)
    o.stop(t + len + 0.02)
  }

  /** A burst of filtered noise: filter type, start/end cutoff (Hz), Q, delay and length (s), volume. */
  private burst(type: BiquadFilterType, from: number, to: number, q: number, at: number, len: number, vol: number, pink = false) {
    const t = this.ctx.currentTime + at
    const src = this.ctx.createBufferSource()
    src.buffer = pink ? this.pink : this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + len)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, len / 4))
    gain.gain.exponentialRampToValueAtTime(0.001, t + len)
    src.connect(filter).connect(gain).connect(this.master)
    src.start(t, Math.random() * 1.5)
    src.stop(t + len + 0.02)
  }

  /** Putter tick; power 0..1 makes it louder and a touch brighter. */
  putt(power: number) {
    const p = Math.max(0, Math.min(1, power))
    this.burst('bandpass', 1800 + p * 2200, 900, 2, 0, 0.04, 0.2 + p * 0.3)
    this.tone(260 + p * 140, 0, 0.06, 'sine', 0.15 + p * 0.2, 120)
  }

  /** Ball knocks a wall or obstacle; speed in m/s (0..12). Quiet below ~0.4 m/s, louder with speed. */
  knock(speed: number) {
    const t = this.ctx.currentTime
    if (speed < 0.4 || t - this.lastKnock < 0.04) return
    this.lastKnock = t
    const s = Math.min(1, speed / 12)
    const f = 300 + Math.random() * 60 // a hollow wooden "tok"
    this.tone(f, 0, 0.08, 'sine', 0.06 + s * 0.3, f * 0.6)
    this.burst('bandpass', 1200, 500, 1.5, 0, 0.03, 0.05 + s * 0.2)
  }

  /** Pinball bumper kick: a springy "boing". */
  bumper() {
    const t = this.ctx.currentTime
    if (t - this.lastBumper < 0.04) return
    this.lastBumper = t
    this.tone(180, 0, 0.35, 'sine', 0.3, 720)
    this.tone(360, 0.02, 0.3, 'triangle', 0.1, 1100)
    this.burst('bandpass', 2500, 1500, 2, 0, 0.04, 0.12)
  }

  /** Ball drops in the cup: plastic rattle, a few quick decaying clicks. */
  cup() {
    for (let i = 0; i < 5; i++) {
      const at = i * 0.07 + i * i * 0.012
      const v = 0.3 * 0.65 ** i
      this.burst('bandpass', 3000 - i * 250, 1800, 4, at, 0.03, v)
      this.tone(900 - i * 90, at, 0.04, 'square', v * 0.2)
    }
    this.tone(150, 0, 0.12, 'sine', 0.2, 80) // the thunk of the drop
  }

  /** Ball lands in water: filtered noise burst with a falling sweep, then a little plop. */
  splash() {
    this.burst('lowpass', 4000, 300, 0.8, 0, 0.6, 0.45)
    this.tone(500, 0.05, 0.2, 'sine', 0.15, 160)
  }

  /** One creak of the windmill's turning sails: short, woody, low. */
  creak() {
    const f = 90 + Math.random() * 40
    this.tone(f, 0, 0.35, 'sawtooth', 0.05, f * (1.4 + Math.random() * 0.4))
    this.burst('bandpass', 350, 250, 6, 0, 0.35, 0.1, true)
  }

  /** Cheer after holing out; big = a hole in one or under par: longer, brighter, with applause. */
  cheer(big: boolean) {
    const notes = big ? [523, 659, 784, 1047, 1319, 1047, 1319] : [523, 659, 784, 1047]
    notes.forEach((f, i) => {
      const last = i === notes.length - 1
      this.tone(f, i * 0.1, last ? 0.7 : 0.16, 'square', 0.05)
      this.tone(f * 2, i * 0.1, last ? 0.7 : 0.16, 'triangle', 0.04)
    })
    if (big) {
      // Applause: a bed of tiny noise clicks plus a soft wash of pink noise.
      this.burst('bandpass', 2000, 1500, 0.5, 0.5, 1.6, 0.2, true)
      for (let i = 0; i < 40; i++) this.burst('highpass', 2500, 2500, 0.7, 0.5 + Math.random() * 1.5, 0.02, 0.06)
    }
  }

  /** Soft UI click for buttons. */
  click() {
    this.tone(1100, 0, 0.05, 'triangle', 0.07, 700)
  }

  /** Short whoosh for camera flights and pipes: pink noise through a sweeping band-pass. */
  whoosh(duration = 0.6) {
    this.burst('bandpass', 400, 1800, 1.2, 0, duration, 0.5, true)
  }

  /** Mute or unmute everything, ramping the master gain so it doesn't click. */
  setMuted(muted: boolean) {
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.02)
  }

  /** Suspend or resume the audio context when the game is paused or the tab is hidden. */
  setPaused(paused: boolean) {
    if (paused) void this.ctx.suspend()
    else void this.ctx.resume()
  }
}
