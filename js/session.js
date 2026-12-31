/* Turns a plan into segments with every count, beat and spoken line at its time. Pure functions. */
import { tempoOf, setTime, bothUnits } from './plan.js';

const NUM = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열하나', '열둘'];
export const EXTRA = { 천천히: '천천히', 절반: '절반 왔어요', 두개: '두 개 더', 끝까지: '끝까지' };
const TWO_SIDES = new Set(['ham_stretch', 'hipflex', 'chest_stretch', 'calf_stretch']);
export const STROLL = { name: '가볍게 걷기', setup: '편하게 걸으면서 숨을 골라요.' };
export const moveOf = (id, EX) => EX[id] || STROLL;

/* Numbers are spoken as words but read faster as digits */
const SAID = { 'set-up': '좋아요. 그럼 무게를 올릴게요.', 'set-down': '알겠어요. 무게를 조금 내릴게요.', 'set-same': '좋아요. 같은 무게로 갈게요.', 'set-slow': '알겠어요. 같은 무게로 천천히 해 봐요.',
  'set-missed': '횟수를 다 못 채워서 무게를 조금 내릴게요.', 'set-noted': '알겠어요. 다음번 무게를 정할 때 반영할게요.' };
function shownText(id, said) {
  if (SAID[id]) return SAID[id];
  const next = /^next-(kg|lb)-([\d.]+)$/.exec(id);
  if (next) return `다음 세트는 ${weightText(+next[2], next[1])}예요.`;
  const m = /^(rest|hold|kg|lb)-([\d.]+)$/.exec(id);
  if (m) return m[1] === 'rest' ? `${m[2]}초 쉴게요.` : m[1] === 'hold' ? `${m[2]}초` : `오늘은 ${weightText(+m[2], m[1])}예요.`;
  return said && /^(ten-|hold-five|cardio-minute)/.test(id) ? said.replace('십 초', '10초').replace('오 초', '5초').replace('일 분', '1분') : said;
}

/* Replace only the weight cue, which names the weight of the first set. Preserve other instructions, the countdown and the segment duration. */
export function updateReadyWeight(segment, item, voice, elapsed) {
  const isWeight = c => /^(kg-|lb-|weight-see$|per-hand$)/.test(c.id), hand = segment.clips.find(c => c.id === 'per-hand');
  const old = segment.clips.find(isWeight);
  const ramp = item.sets[0].ramp && segment.clips.find(c => c.id === 'ramp');
  const setup = segment.clips.find(c => c.id === 'setup-' + item.id);
  const countdown = segment.clips.find(c => c.id === 'go');
  const limit = countdown ? countdown.t : segment.dur;
  const id = readyClip(item.sets[0].w, item.unit, voice);
  const sec = voice[id]?.[1];
  segment.clips = segment.clips.filter(c => !isWeight(c) && c.id !== 'ramp');
  // Never over another sentence: wait until it is finished
  const free = (from, need) => { for (const c of segment.clips) if (c.t < from + need && c.t + c.sec > from) from = c.t + c.sec + .3; return from; };
  const t = free(Math.max(old ? old.t : setup ? setup.t + setup.sec + .5 : 1.2, elapsed + .15), sec || 0);
  if (sec && t + sec <= limit) {
    segment.clips.push({ id, t, sec, text: shownText(id), line: null });
  }
  let end = t + (sec || 0);
  segment.clips.sort((a, b) => a.t - b.t);
  const at = hand && free(end + .4, hand.sec);
  if (hand && at + hand.sec <= limit) { segment.clips.push({ ...hand, t: at }); segment.clips.sort((a, b) => a.t - b.t); end = at + hand.sec; }
  if (ramp) {
    const start = free(Math.max(ramp.t, end + .5), ramp.sec);
    if (start + ramp.sec <= limit) segment.clips.push({ ...ramp, t: start });
  }
  segment.clips.sort((a, b) => a.t - b.t);
}

/* Without a recording of exactly this weight the coach points to the screen instead of saying nothing */
export const nextClip = (set, unit, voice) => !set || set.w == null ? null : !voice || voice[`next-${unit}-${set.w}`] ? `next-${unit}-${set.w}` : 'next-see';
const readyClip = (w, unit, voice) => !voice || voice[`${unit}-${w}`] ? `${unit}-${w}` : 'weight-see';
/* The reminder of the next weight, just before "ten seconds left". The weight can change until then. */
export function updateRestWeight(segment, set, unit, voice) {
  const ten = segment.clips.find(c => c.id.startsWith('ten-')), id = nextClip(set, unit, voice), sec = id && voice[id] ? voice[id][1] : 0;
  segment.clips = segment.clips.filter(c => !c.reminder);
  if (!ten || !sec) return;
  const t = ten.t - sec - .35;
  // A coaching line that would run into it gives way
  segment.clips = segment.clips.filter(c => c.t >= ten.t || c.t + c.sec <= t || c.t < 1.3);
  if (!segment.clips.some(c => c.t < t + sec && c.t + c.sec > t)) segment.clips.push({ id, t, sec, text: shownText(id), line: null, reminder: true });
  segment.clips.sort((a, b) => a.t - b.t);
}
/* Says `ids` one after the other as soon as possible after second `at`. In a rest the coaching lines give way to it;
   the fixed cues never do. Returns whether it found a place. */
export function speakNow(segment, ids, voice, at) {
  // An earlier answer that is not finished is out of date now
  segment.clips = segment.clips.filter(c => !c.answer || c.t + c.sec <= at);
  const said = ids.filter(id => id && voice[id]), rest = segment.kind === 'rest';
  if (!said.length) return false;
  const total = said.reduce((a, id) => a + voice[id][1] + .3, 0), fixed = c => !rest || /^(ten-|rest-|go$)/.test(c.id);
  const keep = segment.clips.filter(c => c.t + c.sec <= at || fixed(c)), go = segment.clips.find(c => c.id === 'go'), end = go ? go.t : segment.dur - .5;
  let t = at + .15;
  for (const c of keep.slice().sort((a, b) => a.t - b.t)) if (c.t < t + total && c.t + c.sec > t) t = c.t + c.sec + .3;
  if (t + total > end) return said.length > 1 ? speakNow(segment, said.slice(-1), voice, at) : false;
  const from = t;
  const fresh = said.map(id => { const c = { id, t, sec: voice[id][1], text: shownText(id), line: null, answer: true }; t += c.sec + .3; return c; });
  // Lines still to come stay when they do not touch the new ones
  segment.clips = keep.concat(segment.clips.filter(c => !keep.includes(c) && c.t >= t + (c.reminder ? 6 : 0)), fresh).sort((a, b) => a.t - b.t);
  return from;
}

/* Hands out lines: never the same one twice in a session, and those not heard for longest first */
export function linePicker(lines, heard, voice, rnd = Math.random) {
  const used = new Set();
  return (kinds, ex) => {
    const free = lines.filter(l => kinds.includes(l.kind) && (!ex || l.ex === ex) && !used.has(l.id) && (!voice || voice[l.id]));
    if (!free.length) return null;
    const fresh = free.filter(l => !heard[l.id]);
    const pool = fresh.length ? fresh : free.sort((a, b) => heard[a.id] - heard[b.id]).slice(0, Math.max(1, Math.ceil(free.length / 4)));
    const l = pool[Math.floor(rnd() * pool.length)];
    used.add(l.id);
    return l;
  };
}

/* Beats of one set: {t, sec, dir, word, rep, from, to, clip, extra}. dir 1 fills the screen, -1 empties it, 0 holds. */
export function setBeats(id, reps, speed, EX, len) {
  const e = EX[id], [a, hold, b] = tempoOf(id, speed, EX), [first, second] = e.words, up = e.effortFirst, beats = [];
  const special = { 2: '천천히', [Math.round(reps / 2)]: '절반', [reps - 2]: '두개', [reps]: '끝까지' };
  const fits = (clip, sec) => { const s = len(clip); return s != null && s <= sec; };
  let t = 0;
  for (let rep = 1; rep <= reps; rep++) {
    const num = rep === reps ? '마지막' : NUM[rep - 1], key = special[rep];
    const long1 = `n-${num}-${first}-${key}`, long2 = `w-${second}-${key}`;
    const x1 = key && a > b && fits(long1, a), x2 = key && a <= b && fits(long2, b);
    beats.push({ t, sec: a, dir: up ? 1 : -1, word: first, rep, from: up ? 0 : 1, to: up ? 1 : 0, clip: x1 ? long1 : `n-${num}-${first}`, extra: x1 ? EXTRA[key] : '' });
    t += a;
    if (hold) { beats.push({ t, sec: hold, dir: 0, word: '멈추고', rep, from: up ? 1 : 0, to: up ? 1 : 0, clip: 'w-멈추고', extra: '' }); t += hold; }
    beats.push({ t, sec: b, dir: up ? -1 : 1, word: second, rep, from: up ? 1 : 0, to: up ? 0 : 1, clip: x2 ? long2 : `w-${second}`, extra: x2 ? EXTRA[key] : '' });
    t += b;
  }
  return beats;
}

/* o: {EX, speed, clips: id -> text, voice: id -> [file, seconds] or null, pick, rnd}
   Segment: {kind, label, title, cue, sub, dur, anim, item, set, reps, clips: [{t, id, sec, text, line}], beats} */
export function buildSegments(plan, o) {
  const { EX, speed, clips, voice, pick, rnd = Math.random } = o, segs = [];
  const len = id => voice && voice[id] ? voice[id][1] : clips[id] ? .6 + clips[id].replace(/\s/g, '').length * .15 : null;
  const one = (base, n) => `${base}-0${1 + Math.floor(rnd() * n)}`;
  const nth = (base, n) => `${base}-${1 + Math.floor(rnd() * n)}`;
  // The praise after a set runs over into the next segment; that one starts to speak afterwards
  let tail = 0;
  const put = (seg, t, id, text = shownText(id, clips[id]), line = null) => { const s = len(id); if (s != null) seg.clips.push({ t, id, sec: s, text, line }); return s; };
  // Places clips one after the other; a clip that does not fit before `end` is left out
  const speaker = (seg, start, end) => {
    let t = Math.max(start, tail);
    tail = 0;
    return {
      say(id, gap = .5, line) { const s = id && len(id); if (s == null || t + s > end) return false; put(seg, t, id, undefined, line ? line.id : null); t += s + gap; return true; },
      at(x) { t = Math.max(t, x); }
    };
  };
  // Places a clip so that it ends `before` seconds before the segment does; returns its start
  const ending = (seg, id, before = .05) => { const s = len(id); if (s == null || s + before > seg.dur) return seg.dur; put(seg, seg.dur - s - before, id); return seg.dur - s - before; };
  const push = seg => { segs.push(Object.assign({ clips: [], beats: [], sub: '', cue: '' }, seg)); return segs[segs.length - 1]; };
  const lineOf = (v, kinds, ex) => { const l = pick(kinds, ex); if (l) v.say(l.id, .8, l); };

  const add = {
    warm() {
      plan.warm.forEach((m, i) => {
        const e = moveOf(m.id, EX), s = push({ kind: 'warm', label: '준비운동', title: e.name, cue: e.setup, dur: m.dur, anim: m.id }), v = speaker(s, .4, s.dur - 1);
        if (!i) { v.say(one('transition-start', 2)); v.say(one('transition-warmup', 2)); }
        v.say('name-' + m.id); v.say('setup-' + m.id);
        if (m.dur >= 100) { v.at(m.dur * .45); lineOf(v, ['form'], m.id); }
      });
    },
    items() {
      plan.items.forEach((it, k) => {
        const e = EX[it.id], n = it.sets.length, last = k === plan.items.length - 1;
        const r = push({ kind: 'ready', label: '준비', title: e.name, cue: e.setup, dur: it.prep, item: k, set: 0, anim: it.id });
        const v = speaker(r, 1.2, ending(r, 'go') - .3);
        v.say(it.tried ? 'transition-swap-01' : k === 0 ? one('transition-main', 2) : last ? one('transition-last-move', 2) : one('transition-next', 4));
        v.say('name-' + it.id); v.say('setup-' + it.id);
        if (it.goalW != null) { v.say(readyClip(it.sets[0].w, it.unit, voice)); if (e.perHand) v.say('per-hand', .4); }
        if (it.sets[0].ramp) v.say('ramp');
        it.sets.forEach((set, i) => {
          const w = push({ kind: it.hold ? 'hold' : 'reps', label: '운동', title: e.name, sub: `${i + 1} / ${n} 세트`, cue: e.setup, dur: setTime(it, set, speed, EX), item: k, set: i, anim: it.id, reps: set.reps });
          if (it.hold) {
            put(w, .1, 'hold-go');
            for (let t = 10; t < it.hold - 7; t += 10) put(w, t, 'hold-' + t);
            put(w, it.hold - 6.6, 'hold-five');
            w.beats = [{ t: 0, sec: it.hold, dir: 1, word: '버티고', rep: 0, from: 0, to: 1, clip: null, extra: '', count: true }];
          } else {
            w.beats = setBeats(it.id, set.reps, speed, EX, len);
            for (const b of w.beats) put(w, b.t, b.clip, null);
          }
          tail = (put(w, w.dur - .95, nth('done', 4)) || 0) - .95 + .4;
          if (i === n - 1) return;
          const p = push({ kind: 'rest', label: '휴식', title: e.name, sub: `다음 ${i + 2} / ${n} 세트`, dur: it.rest, item: k, set: i, anim: it.id });
          const go = ending(p, 'go'), ten = i + 2 === n ? 'ten-last' : 'ten-' + (i + 2), at = Math.min(p.dur - 11.5, go - (len(ten) || 0) - .4), next = nextClip(it.sets[i + 1], it.unit, voice);
          put(p, at, ten);
          const s = speaker(p, 1.2, at - .6 - (next && len(next) ? len(next) + .4 : 0));
          s.say('rest-' + it.rest);
          if (set.ramp) s.say('feel', 1);
          lineOf(s, (k + i) % 2 ? ['caution', 'form'] : ['form'], it.id);
          s.at(it.rest * .45);
          lineOf(s, rnd() < .7 ? ['fact'] : ['cheer']);
          if (voice) updateRestWeight(p, it.sets[i + 1], it.unit, voice);
        });
      });
    },
    cardio() {
      if (plan.cardio.dur < 1) return;
      const id = plan.cardio.id, e = EX[id], d = plan.cardio.dur;
      const s = push({ kind: 'cardio', label: '유산소', title: e.name, cue: e.setup, dur: d, anim: id });
      const minute = d >= 180 ? d - 62 : d - 2, v = speaker(s, 1.2, minute - 1);
      v.say(one('transition-cardio', 2)); v.say('name-' + id); v.say('setup-' + id);
      const half = d >= 240 ? d / 2 : 0;
      for (let t = 60, i = 0, told = false; t < minute - 15; t += 60, i++) {
        v.at(t);
        if (half && !told && t + 30 >= half) { v.say('cardio-half'); told = true; } else if (i % 2) lineOf(v, ['fact']); else lineOf(v, ['form', 'caution'], id);
      }
      if (d >= 180) put(s, minute, 'cardio-minute');
    },
    cool() {
      plan.cool.forEach((m, i) => {
        const e = moveOf(m.id, EX), s = push({ kind: 'cool', label: '마무리', title: e.name, cue: e.setup, dur: m.dur, anim: m.id }), end = i === plan.cool.length - 1;
        const v = speaker(s, i ? .4 : 1.2, end ? ending(s, one('transition-finish', 2), .3) - .5 : m.dur - .5);
        if (!i) v.say(one('transition-cooldown', 2));
        if (EX[m.id]) { v.say('name-' + m.id); v.say('setup-' + m.id); } else v.say('easy-walk');
        if (TWO_SIDES.has(m.id)) { v.at(m.dur / 2); v.say('switch'); }
      });
    }
  };
  plan.order.forEach(k => add[k]());
  for (const s of segs) s.clips.sort((a, b) => a.t - b.t);
  return segs;
}

export const weightText = (w, unit) => w == null ? '맨몸' : bothUnits(w, unit).join(' · ');
