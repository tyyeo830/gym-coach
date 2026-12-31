const wait = ms => new Promise(r => setTimeout(r, ms));
// On some iOS versions these calls never answer, so nothing waits for them forever
const soon = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), wait(ms)]);

/* Plays one session on the audio clock: spoken clips and small beats. Everything is scheduled ahead, so a busy
   screen cannot delay a count. The user's music keeps playing in "mix" mode. */
export class Coach {
  constructor(voice, base = 'voice/') {
    this.voice = voice || {}; this.base = base; this.raw = new Map(); this.bufs = new Map(); this.nodes = new Set();
    this.ctx = null; this.beatsOn = true; this.onstate = null;
  }

  /* Must be called from a tap. Resolves to true when sound really runs. */
  async unlock(mode) {
    try { if (navigator.audioSession) navigator.audioSession.type = mode === 'coach' ? 'playback' : 'ambient'; } catch (e) {}
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx || this.ctx.state === 'closed') {
      const ctx = this.ctx = new AC();
      this.bufs.clear();
      this.out = ctx.createGain(); this.out.connect(ctx.destination);
      ctx.onstatechange = () => { if (this.ctx === ctx && this.onstate) this.onstate(ctx.state); };
    }
    const ctx = this.ctx;
    await soon(ctx.resume(), 1500);
    if (await this.alive()) return true;
    if (this.ctx !== ctx) return false;
    // Switching it off and on again wakes a clock that stands still
    await soon(ctx.suspend(), 500); await soon(ctx.resume(), 1000);
    return this.alive();
  }
  /* iOS can say "running" while the clock stands still after another app was in front (WebKit bugs 263627, 202846, 276687).
     Only a clock that moves counts. */
  async alive(ms = 500) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return false;
    const from = ctx.currentTime;
    for (let t = 0; t < ms && ctx === this.ctx; t += 50) { await wait(50); if (ctx === this.ctx && ctx.currentTime > from) return true; }
    return false;
  }
  /* After the app was in the background, sound can stay silent although it "runs": start a new one.
     The new one is made first, still inside the tap. */
  renew(mode) {
    this.silence();
    const old = this.ctx; this.ctx = null;
    const ready = this.unlock(mode);
    if (old) old.close().catch(() => {});
    return ready;
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  /* Loads the files of all segments; progress(done, all). Returns the number of files that are missing. */
  async load(segs, progress) {
    const ids = [...new Set(segs.flatMap(s => s.clips.map(c => c.id)))].filter(id => this.voice[id] && !this.raw.has(id)), all = ids.length;
    let done = 0, bad = 0;
    const worker = async () => {
      for (let id = ids.pop(); id; id = ids.pop()) {
        try { const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000), r = await fetch(this.base + this.voice[id][0], { signal: stop.signal }).finally(() => clearTimeout(t)); if (!r.ok) throw new Error(r.status); this.raw.set(id, await r.arrayBuffer()); } catch (e) { bad++; }
        if (progress) progress(++done, all);
      }
    };
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    return bad;
  }
  /* Decoded sound needs much memory: only the clips of the given segments stay decoded */
  async decode(segs) {
    const want = new Set(segs.filter(Boolean).flatMap(s => s.clips.map(c => c.id))), ctx = this.ctx;
    if (!ctx) return;
    for (const id of [...this.bufs.keys()]) if (!want.has(id)) this.bufs.delete(id);
    // A loudspeaker that is dead may never answer: then the workout goes on without these clips
    await soon(Promise.all([...want].filter(id => this.raw.has(id) && !this.bufs.has(id)).map(id => new Promise(ok => {
      const end = b => { if (b && ctx === this.ctx) this.bufs.set(id, b); ok(); };
      const p = ctx.decodeAudioData(this.raw.get(id).slice(0), end, () => end(null));
      if (p && p.catch) p.catch(() => end(null));
    }))), 5000);
  }

  keep(node) { this.nodes.add(node); node.onended = () => this.nodes.delete(node); }
  clip(id, at, skip = 0) {
    const buf = this.bufs.get(id), now = this.ctx.currentTime, late = Math.max(skip, now - at);
    if (!buf || late >= buf.duration) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.connect(this.out); this.keep(s); s.start(Math.max(now, at + late), Math.max(0, late));
  }
  /* Schedules a segment whose time 0 is at clock time `t0`; what lies before `from` seconds is skipped */
  schedule(seg, t0, from = 0) {
    for (const c of seg.clips) this.clip(c.id, t0 + c.t, Math.max(0, from - c.t));
    if (!this.beatsOn) return;
    for (const b of seg.beats) {
      if (b.count) { for (let i = 5; i > 0; i--) if (b.sec - i >= from) this.knock(t0 + b.sec - i, 520, .16); continue; }
      if (b.t >= from) this.knock(t0 + b.t, b.dir > 0 ? 330 : b.dir < 0 ? 220 : 270, .4);
      for (let x = .5; x < b.sec - .01; x += .5) if (b.t + x >= from) this.knock(t0 + b.t + x, 520, .09);
    }
    const l = seg.beats[seg.beats.length - 1];
    if (l && l.t + l.sec >= from) this.knock(t0 + l.t + l.sec, 330, .4);
  }
  /* A short, round wooden knock without a melody, so it does not clash with music */
  knock(at, freq, level) {
    const c = this.ctx;
    if (at < c.currentTime) return;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(freq * 1.5, at); o.frequency.exponentialRampToValueAtTime(freq, at + .03);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + .003); g.gain.exponentialRampToValueAtTime(.0001, at + .13);
    o.connect(g); g.connect(this.out); this.keep(o); o.start(at); o.stop(at + .15);
  }
  silence() { for (const n of this.nodes) { n.onended = null; try { n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} } this.nodes.clear(); }
  close() { this.silence(); this.raw.clear(); this.bufs.clear(); const old = this.ctx; this.ctx = null; if (old) old.close().catch(() => {}); }
}
