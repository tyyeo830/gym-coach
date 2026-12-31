/* The workout screen: runs the segments on the audio clock and collects the sets. */
import { Coach } from './audio.js';
import { buildSegments, linePicker, weightText, updateReadyWeight } from './session.js';
import { afterSet, swapItem, freshItem, makeItem, stepOf, snap, toKg, fromKg, bothUnits, heartZone } from './plan.js';
import { drawRep, drawLoop } from './figure.js';
import { newId } from './store.js';

const $ = id => document.getElementById(id);
const clock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const ease = p => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, p)))) / 2;
const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
const WORD = { warm: '몸 풀기', ready: '준비해요', rest: '쉬어요', cardio: '편하게 가요', cool: '천천히' };

/* o: {S, data: {EX, lines, clips, voice}, ctx: () => plan context, save, done(session)} */
export function createPlayer(o) {
  const { S, data } = o, { EX } = data, el = $('player'), coach = new Coach(data.voice);
  let R = null;            // the running session, saved with the records: {id, at, plan, i, pos, sets, cardio}
  let segs = [], after = []; // `after[i]`: seconds that follow segment i
  let playing = false, paused = false, t0 = 0, sound = false, token = 0, planned = -1, lineAt = null, lock = null, left = false, savedAt = 0, saidAt = 0, from0 = 0;
  const now = () => sound ? coach.now : performance.now() / 1000;
  const pos = () => playing ? now() - t0 : R.pos;
  const seg = () => segs[R.i];
  const key = (k, i) => k + '-' + i;
  coach.onstate = s => { if (playing && sound && s !== 'running') pause('전화나 다른 앱 때문에 소리가 멈췄어요.'); };

  /* A pause leaves the whole screen in view, so the weight and the form can be read while the equipment is moved */
  function setPaused(on) { paused = on; $('pBar').hidden = on; $('pHold').hidden = !on; }

  /* ---------- building ---------- */
  function build() {
    segs = buildSegments(R.plan, { EX, speed: S.settings.speed, clips: data.clips, voice: data.voice, pick: linePicker(data.lines, S.heard, data.voice) });
    after = []; let sum = 0;
    for (let i = segs.length - 1; i >= 0; i--) { after[i] = sum; sum += segs[i].dur; }
    coach.beatsOn = S.settings.beats;
  }
  async function awake() { try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch (e) {} }

  async function start(plan) {
    R = S.running = { id: newId(), at: Date.now(), plan: JSON.parse(JSON.stringify(plan)), i: 0, pos: 0, sets: {}, cardio: 0 };
    await enter();
  }
  async function resume() { R = S.running; await enter(); }
  async function enter() {
    // Sound has to be switched on inside the tap, so this comes before everything that waits
    const ready = coach.unlock(S.settings.sound);
    build();
    R.i = Math.min(R.i, segs.length - 1); left = false; playing = false;
    document.body.style.overflow = 'hidden'; el.hidden = false; $('pAsk').hidden = true;
    awake(); strip(); draw(R.pos);
    ask('목소리를 준비하고 있어요', '잠깐이면 돼요.', [['나가기', quit]]);
    sound = await ready;
    const bad = await coach.load(goSeg(), (n, all) => text($('askP'), `${n} / ${all}`));
    if (left) return;
    $('pAsk').hidden = true;
    if (!sound) return ask('소리를 켤 수 없어요', '화면으로만 진행하거나, 앱을 완전히 닫았다가 다시 열어 주세요.', [['화면으로 진행', () => play(R.i, R.pos)], ['나가기', quit]]);
    if (bad) return ask('목소리 일부를 받지 못했어요', `${bad}개는 소리 없이 화면으로만 나와요. 인터넷이 되는 곳에서 다시 열면 받아져요.`, [['그대로 시작', () => play(R.i, R.pos)], ['나가기', quit]]);
    play(R.i, R.pos);
  }
  const goSeg = () => [...segs, { clips: [{ id: 'go' }] }];

  /* ---------- running ---------- */
  async function play(i, from) {
    const my = ++token; playing = false; setPaused(false); coach.silence();
    if (i !== R.i) { R.i = i; }
    let p = Math.max(0, from), lead = .15;
    const s = segs[i], work = s.kind === 'reps' || s.kind === 'hold';
    if (s.kind === 'reps') { const b = s.beats.filter(x => x.t <= p).pop(), first = b && s.beats.find(x => x.rep === b.rep); if (first) p = first.t; }
    if (s.kind === 'hold') p = 0;
    R.pos = p; o.save(); strip(); draw(p);
    if (sound) { await coach.decode([s, segs[i + 1], { clips: [{ id: 'go' }] }]); if (my !== token) return; }
    // Starting in the middle of the work: count in first
    if (work) lead = 3.8;
    t0 = now() + lead - p; planned = i;
    if (sound) { if (work) coach.clip('go', now() + .1); coach.schedule(s, t0, p); }
    saidAt = from0 = p; playing = true; lineAt = null; frame();
  }
  function advance() {
    // Several segments can have passed when the page was held up
    while (playing && now() - t0 >= seg().dur) {
      finish(seg(), seg().dur);
      if (R.i === segs.length - 1) { playing = false; return end(true); }
      t0 += seg().dur; R.i++; R.pos = 0; saidAt = from0 = 0; lineAt = null;
      o.save(); strip();
      if (sound) { const a = seg(), b = segs[R.i + 1], my = token; coach.decode([a, b]).then(() => { if (my === token && planned < R.i) { planned = R.i; coach.schedule(a, t0, Math.max(0, now() - t0)); } }); }
    }
    if (playing && sound && planned === R.i && segs[R.i + 1] && seg().dur - (now() - t0) < 1.5) { planned = R.i + 1; coach.schedule(segs[R.i + 1], t0 + seg().dur); }
  }
  let raf = 0;
  function frame() {
    cancelAnimationFrame(raf);
    if (!playing) return;
    advance();
    if (!playing) return;
    // While the coach counts in, the picture waits at the place where the work starts
    const p = pos(); draw(Math.max(p, from0), p < from0);
    if (Math.abs(p - savedAt) > 5) { savedAt = p; R.pos = Math.max(0, p); o.save(); }
    raf = requestAnimationFrame(frame);
  }
  // Keeps the order of things right even when the screen is not drawn
  const timer = setInterval(() => { if (playing) advance(); }, 250);

  /* What a segment leaves behind when it ends or is skipped at `p` */
  function finish(s, p) {
    if (s.kind === 'cardio') R.cardio += p;
    const m = measure(s, p);
    if (!m) return;
    const { reps, hold } = m, it = R.plan.items[s.item], set = it.sets[s.set];
    const old = R.sets[key(s.item, s.set)];
    R.sets[key(s.item, s.set)] = { id: old ? old.id : newId(), ex: it.id, n: s.set + 1, w: set.w, unit: it.unit || null, reps, goal: set.reps, hold, feel: 'ok', asked: false, ramp: !!set.ramp };
    carry(s.item, s.set);
  }
  const lastOf = (s, rep) => s.beats.filter(b => b.rep === rep).pop();
  /* What was done of a set by second `p`; null when there is nothing to record */
  function measure(s, p) {
    if (s.kind !== 'reps' && s.kind !== 'hold') return null;
    const it = R.plan.items[s.item], full = p >= s.dur - 1.5;
    const reps = it.hold ? 0 : full ? it.sets[s.set].reps : s.beats.filter(b => b.t + b.sec <= p + .3 && b.sec && b === lastOf(s, b.rep)).length;
    const hold = it.hold ? Math.min(it.hold, Math.round(p)) : 0;
    return reps || hold >= 5 ? { reps, hold } : null;
  }
  const worthSaving = () => !!(Object.keys(R.sets).length || measure(seg(), R.pos) || R.cardio + (seg().kind === 'cardio' ? R.pos : 0) >= 60);
  /* The weight of the sets that follow set i */
  function carry(k, i) {
    const it = R.plan.items[k], rec = R.sets[key(k, i)];
    if (!rec || rec.w == null) return;
    const sets = it.sets.slice(); sets[i] = { ...sets[i], w: rec.w };
    const w = afterSet({ ...it, sets }, i, rec.feel, EX, rec.reps < rec.goal);
    for (let j = i + 1; j < it.sets.length; j++) if (!R.sets[key(k, j)] && !it.sets[j].manual) it.sets[j].w = w;
  }

  function pause(note = '') {
    if (!R || paused || !playing && !$('pAsk').hidden) return;
    if (playing) R.pos = Math.max(0, pos());
    playing = false; token++; cancelAnimationFrame(raf); coach.silence(); o.save();
    setPaused(true);
    $('pAgain').classList.toggle('off', !['reps', 'hold', 'rest'].includes(seg().kind));
    text($('pWord'), '잠시 멈췄어요');
    if (note) { text($('pLine'), note); $('pLine').classList.remove('small'); }
  }
  /* A tap that brings the sound back */
  async function go(i = R.i, from = R.pos) {
    if (typeof i !== 'number') { i = R.i; from = R.pos; }
    $('pAsk').hidden = true; awake();
    const ok = coach.ctx && coach.ctx.state === 'running' && !go.renew ? Promise.resolve(true) : coach.renew(S.settings.sound);
    go.renew = false; sound = await ok; play(i, from);
  }
  document.addEventListener('visibilitychange', () => {
    if (!R || el.hidden) return;
    if (document.hidden) { go.renew = true; if (playing) pause('이어서 하기를 누르면 소리도 다시 켜져요.'); } else awake();
  });

  function stop() {
    // Never promise to save when there is nothing to save
    if (!worthSaving()) return ask('아직 저장할 기록이 없어요', '한 번이라도 끝까지 해야 기록이 남아요. 준비운동과 바로 건너뛴 세트는 기록되지 않아요.', [['기록 없이 끝내기', () => end(false)], ['계속하기', go]]);
    ask('오늘은 여기까지 할까요?', '지금까지 한 세트는 기록에 저장돼요.', [['저장하고 끝내기', () => { finish(seg(), R.pos); end(false); }], ['계속하기', go]]);
  }
  function end(done) {
    const p = R.plan, sets = Object.keys(R.sets).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(k => { const { asked, ...x } = R.sets[k]; return x; });
    const session = sets.length || R.cardio >= 60 ? { id: R.id, at: R.at, name: p.name, focus: p.focus, variant: p.variant, minutes: p.minutes, done, cardio: Math.round(R.cardio / 60), sets } : null;
    leave(); S.running = null; R = null;
    o.done(session);
  }
  function quit() { leave(); o.save(); o.done(null); }
  function leave() {
    left = true; playing = false; token++; cancelAnimationFrame(raf); setPaused(false);
    // Let the last sentence finish before the sound is switched off
    const c = coach; setTimeout(() => { if (el.hidden) { c.silence(); if (c.ctx) c.ctx.suspend().catch(() => {}); } }, 4000);
    try { if (lock) lock.release(); } catch (e) {} lock = null;
    el.hidden = true; $('pAsk').hidden = true; document.body.style.overflow = '';
  }

  function ask(title, note, buttons) {
    setPaused(false);
    text($('askT'), title); text($('askP'), note);
    const box = $('askB'); box.textContent = '';
    for (const [label, run] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { $('pAsk').hidden = true; run(); }; box.append(b); }
    $('pAsk').hidden = false;
  }

  /* ---------- drawing ---------- */
  function draw(t, waiting = false) {
    const s = seg(), rest = Math.max(0, s.dur - Math.max(0, t)), work = s.kind === 'reps' || s.kind === 'hold', num = $('pNum');
    let level, word, n;
    if (s.kind === 'reps') {
      const b = s.beats.filter(x => x.t <= t).pop() || s.beats[0], over = t >= b.t + b.sec, p = ease((t - b.t) / b.sec);
      level = b.from + (b.to - b.from) * p;
      word = waiting ? '준비' : over ? '좋아요' : b.word + (b.extra ? ', ' + b.extra : '');
      n = String(b.rep);
      drawRep($('pFig'), s.anim, EX[s.anim].effortFirst ? level : 1 - level, b.rep);
      pips(s.reps, waiting ? b.rep - 1 : b.rep);
    } else {
      const secs = Math.ceil(s.kind === 'hold' ? Math.max(0, s.dur - 1 - Math.max(0, t)) : rest);
      n = secs >= 60 ? clock(secs) : String(secs);
      level = s.kind === 'hold' ? Math.min(1, Math.max(0, t) / (s.dur - 1)) : rest / s.dur;
      word = s.kind === 'hold' ? (waiting ? '준비' : secs ? '버티고' : '좋아요') : WORD[s.kind];
      drawLoop($('pFig'), s.anim, Math.max(0, t));
      pips(0);
    }
    $('level').style.transform = `scaleY(${level.toFixed(4)})`;
    el.classList.toggle('work', work);
    text(num, n); num.classList.toggle('long', n.length > 2);
    text($('pWord'), word); text($('pLeft'), clock(rest + after[R.i]));
    line(s, t);
  }
  let pipN = -1;
  function pips(all, on = 0) {
    const box = $('pPips');
    if (pipN !== all) { pipN = all; box.innerHTML = '<i></i>'.repeat(all); }
    [...box.children].forEach((x, i) => x.classList.toggle('on', i < on));
  }
  /* The line being spoken stays on screen until the next one */
  function line(s, t) {
    let c = null;
    for (const x of s.clips) {
      if (x.t > t) break;
      if (x.t >= saidAt && x.t <= t && x.line && !x.told) { x.told = true; if (t - x.t < 3) S.heard[x.line] = Date.now(); }
      if (x.text) c = x;
    }
    const id = c ? c.id : 'cue';
    if (lineAt === id + R.i) return;
    lineAt = id + R.i;
    let v = c ? c.text : s.cue;
    if (s.kind === 'cardio' && (!c || c.id.startsWith('setup-'))) { const z = heartZone(o.ctx().profile, new Date().getFullYear()); v = z ? `심박수 ${z[0]}에서 ${z[1]} 사이로 편하게 가요.` : '말은 할 수 있지만 노래는 못 할 만큼의 속도예요.'; }
    text($('pLine'), v || ''); $('pLine').classList.toggle('small', (v || '').length > 48);
  }

  /* Feedback always targets the last completed set. Weight controls target the upcoming one. */
  function previousSet() {
    const s = seg();
    if (s.kind === 'rest') return s;
    if (!['ready', 'cardio', 'cool'].includes(s.kind)) return null;
    const prev = segs[R.i - 1];
    return prev && ['reps', 'hold'].includes(prev.kind) ? prev : null;
  }
  function strip() {
    const s = seg(), it = R.plan.items[s.item], prev = previousSet();
    const rec = prev && R.sets[key(prev.item, prev.set)];
    const ready = s.kind === 'ready', rest = s.kind === 'rest', work = s.kind === 'reps' || s.kind === 'hold';
    // The big weight is always the one to lift now, or in the next set during a rest. No other weight is shown as a target.
    const n = ready ? 0 : rest ? s.set + 1 : work ? s.set : -1, target = n < 0 ? null : it.sets[n];
    const hide = (id, off) => $(id).classList.toggle('off', off);
    hide('pEquipment', !ready);
    hide('stepW', !target || target.w == null);
    $('stepW').classList.toggle('fixed', work);
    hide('stepR', !target);
    hide('pFeel', !rec);
    text($('pPrompt'), !target || target.w == null ? '' : work ? '지금 드는 무게' : rest ? '다음 세트 무게' : it.ramp ? '1세트 무게 (가볍게)' : '1세트 무게');
    if (target && target.w != null) {
      const [a, b] = bothUnits(target.w, it.unit);
      text($('vW'), a);
      text($('vW2'), b + (EX[it.id].perHand ? ', 한 손' : ''));
    }
    if (target) {
      text($('vR'), it.hold ? it.hold + '초' : target.reps + '회');
      text($('vR2'), `${it.sets.length}세트 중 ${n + 1}세트`);
    }
    if (rec) {
      for (const b of $('pFeel').children) b.setAttribute('aria-pressed', rec.asked && b.dataset.p === 'feel-' + rec.feel);
    }
    text($('pTitle'), s.title); $('pTitle').style.fontSize = s.title.length > 13 ? '16px' : '';
    // A light first set: say what makes the weight go up
    const up = it && it.ramp && it.goalW > it.sets[0].w ? weightText(it.goalW, it.unit) : '';
    text($('pSub'), ready ? (up ? `쉬우면 2세트부터 ${up}` : it.why || s.label)
      : rest && s.set === 0 && up && rec && !rec.asked && rec.reps >= rec.goal && !target.manual && target.w < it.goalW ? `쉬웠다고 누르면 ${up}` : s.sub || s.label);
  }

  /* ---------- buttons ---------- */
  function rebuild(k) {
    build();
    const my = ++token;
    const i = segs.findIndex(x => x.kind === 'ready' && x.item === k);
    R.i = i;
    coach.load(goSeg()).then(() => { if (my === token) play(i, 0); });
  }
  function refreshReady() {
    const s = seg(), at = Math.max(0, pos());
    updateReadyWeight(s, R.plan.items[s.item], data.voice, at);
    lineAt = null;
    if (!sound) return;
    if (paused) { coach.load([s]); return; }
    playing = false;
    R.pos = at;
    coach.silence();
    const my = ++token;
    coach.load([s]).then(() => { if (my === token) play(R.i, at); });
  }
  function weigh(dir) {
    const s = seg(), it = R.plan.items[s.item], step = stepOf(it.id, it.unit, EX);
    if (s.kind === 'rest') {
      const next = it.sets[s.set + 1];
      next.w = Math.max(step, next.w + dir * step);
      next.manual = true;
      return;
    }
    const first = it.sets[0], w = Math.max(step, first.w + dir * step);
    first.manual = true;
    // The light first set changes alone; the planned weight only follows when the first set is heavier
    if (!it.ramp || w > it.goalW) { it.goalW = w; it.why = '직접 고른 무게예요'; it.sets.forEach(x => { x.w = w; }); }
    first.w = w;
    refreshReady();
  }
  const act = {
    'w-': () => weigh(-1), 'w+': () => weigh(1),
    equipment: () => {
      const k = seg().item, it = R.plan.items[k];
      R.pos = Math.max(0, pos());
      playing = false;
      token++;
      coach.silence();
      const choices = [['기구가 없어요', act.swap]];
      if (it.goalW != null) {
        if (!it.ramp) choices.push(['처음 쓰는 기구', act.fresh]);
        choices.push([it.unit === 'kg' ? '파운드로' : '킬로로', act.unit]);
      }
      ask('기구 설정', EX[it.id].name, [...choices, ['이어서 하기', go]]);
    },
    unit: () => {
      const k = seg().item, it = R.plan.items[k], unit = it.unit === 'kg' ? 'lb' : 'kg';
      S.profile.units[it.id] = unit;
      const { slot, main, count, reps, rest, prep } = it;
      const x = makeItem(it.id, { slot, main, count, reps, rest, prep }, o.ctx(), R.plan.feel, it.ramp);
      if (it.sets[0].manual) {
        const other = w => snap(fromKg(toKg(w, it.unit), unit), it.id, unit, EX);
        x.why = it.why; x.goalW = other(it.goalW);
        x.sets.forEach((set, i) => { set.w = other(it.sets[i].w); });
        x.sets[0].manual = true;
      }
      R.plan.items[k] = { ...x, tried: it.tried };
      o.profile();
      refreshReady();
      if (!sound) play(R.i, R.pos);
      strip();
    },
    fresh: () => { const k = seg().item; R.plan = freshItem(R.plan, k, o.ctx()); rebuild(k); },
    swap: () => {
      const k = seg().item, it = R.plan.items[k], keep = R.pos = Math.max(0, pos());
      playing = false; token++; coach.silence();
      const swap = always => {
        if (always && !S.profile.without.includes(it.id)) { S.profile.without.push(it.id); o.profile(); }
        const p = swapItem(R.plan, k, o.ctx());
        if (!p) return ask('바꿀 운동이 없어요', '이 운동은 건너뛰고 다음으로 가요.', [['다음 운동으로', () => skipItem(k)], ['그냥 하기', () => go(R.i, keep)]]);
        R.plan = p; awake(); rebuild(k);
      };
      ask(`${EX[it.id].name}, 못 하나요?`, '비슷한 운동으로 바꿔 드려요. 전체 시간은 그대로예요.', [['오늘만 바꾸기', () => swap(false)], ['앞으로도 빼기', () => swap(true)], ['그냥 하기', () => go(R.i, keep)]]);
    },
    back: () => { const p = pos(); if (p > 4 || !R.i) return play(R.i, 0); play(R.i - 1, 0); },
    next: () => {
      const s = seg(), p = Math.max(0, pos());
      if ((s.kind === 'reps' || s.kind === 'hold') && p < s.dur - 1.5) return askSet(s, p);
      finish(s, p); onward();
    },
    pause: () => pause(), go: () => go(), stop: () => stop(),
    again: () => { const s = seg(), j = segs.findIndex(x => x.item === s.item && x.set === s.set && (x.kind === 'reps' || x.kind === 'hold')); go(j, 0); }
  };
  for (const f of ['easy', 'hard']) act['feel-' + f] = () => {
    const s = previousSet();
    if (!s) return;
    const rec = R.sets[key(s.item, s.set)];
    if (!rec) return;
    rec.feel = f;
    rec.asked = true;
    carry(s.item, s.set);
  };
  function onward(run = play) { if (R.i === segs.length - 1) return stop(); run(R.i + 1, 0); }
  /* "Next" in the middle of a set: people are often faster than the count, so ask instead of guessing */
  function askSet(s, p) {
    R.pos = p; playing = false; token++; coach.silence();
    const it = R.plan.items[s.item], m = measure(s, p), leave = sec => () => { if (sec) finish(s, sec); R.pos = sec; onward(go); };
    ask('이 세트는 어디까지 했어요?', '고른 만큼만 기록해요.', [
      [it.hold ? `${it.hold}초 다 했어요` : `${it.sets[s.set].reps}회 다 했어요`, leave(s.dur)],
      ...(m ? [[it.hold ? `${m.hold}초까지 했어요` : `${m.reps}회까지 했어요`, leave(p)]] : []),
      ['안 하고 건너뛸게요', leave(0)], ['계속 할게요', () => go()]]);
  }
  function skipItem(k) { const j = segs.findIndex((x, i) => i > R.i && x.item !== k); go(j < 0 ? segs.length - 1 : j, 0); }
  el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b || !R || b.classList.contains('off')) return; act[b.dataset.p](); if (R) { strip(); o.save(); } });

  // For the test page only: a look inside, and a jump in time
  return { start, resume, debug: { get state() { return { R, segs, playing, sound, pos: R ? pos() : 0 }; }, jump(sec) { t0 -= sec; coach.silence(); planned = R.i; if (sound) coach.schedule(seg(), t0, pos()); }, destroy() { clearInterval(timer); } } };
}
