/* Turns a plan into segments with every count, beat and spoken line at its time. Pure functions. */
import { tempoOf, setTime, bothUnits } from './plan.js';

const NUM = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열하나', '열둘'];
export const EXTRA = { 천천히: '천천히', 절반: '절반 왔어요', 두개: '두 개 더', 끝까지: '끝까지' };
const TWO_SIDES = new Set(['ham_stretch', 'hipflex', 'chest_stretch', 'calf_stretch']);
export const STROLL = { name: '가볍게 걷기', setup: '편하게 걸으면서 숨을 골라요.' };
export const moveOf = (id, EX) => EX[id] || STROLL;

/* Numbers are spoken as words but read faster as digits */
const SAID = { 'set-jump': '그럼 무게를 확실하게 올려 볼게요.', 'set-up': '좋아요. 그럼 무게를 올릴게요.', 'set-down': '알겠어요. 무게를 조금 내릴게요.', 'set-same': '좋아요. 같은 무게로 갈게요.', 'set-slow': '알겠어요. 같은 무게로 천천히 해 봐요.',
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
/* Says `ids` one after the other as soon as possible after second `at`. Coaching lines and stories give way to it;
   the fixed cues never do. Returns whether it found a place. */
export function speakNow(segment, ids, voice, at) {
  // An earlier answer that is not finished is out of date now
  segment.clips = segment.clips.filter(c => !c.answer || c.t + c.sec <= at);
  const said = ids.filter(id => id && voice[id]), rest = segment.kind === 'rest';
  if (!said.length) return false;
  const total = said.reduce((a, id) => a + voice[id][1] + .3, 0), fixed = c => !c.line && (!rest || /^(ten-|rest-|go$)/.test(c.id));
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

/* Hands out lines: never the same one twice in a session, and those not heard for longest first.
   pick.talk() gives the next line of a talk: six lines on one subject, in order. A talk that was broken off goes on next time. */
export function linePicker(lines, heard, voice, rnd = Math.random) {
  const used = new Set(), ok = l => !used.has(l.id) && (!voice || voice[l.id]);
  // `room`: the longest it may take, in seconds
  const fits = (l, room) => !room || !voice || voice[l.id][1] <= room;
  const pick = (kinds, ex, room) => {
    const free = lines.filter(l => kinds.includes(l.kind) && (!ex || l.ex === ex) && ok(l) && fits(l, room));
    if (!free.length) return null;
    const fresh = free.filter(l => !heard[l.id]);
    const pool = fresh.length ? fresh : free.sort((a, b) => heard[a.id] - heard[b.id]).slice(0, Math.max(1, Math.ceil(free.length / 4)));
    const l = pool[Math.floor(rnd() * pool.length)];
    used.add(l.id);
    return l;
  };
  let row = null;
  const order = () => {
    const talks = {};
    for (const l of lines) if (l.kind === 'talk' && (!voice || voice[l.id])) (talks[l.talk] ||= []).push(l);
    return Object.values(talks).map(list => {
      list.sort((a, b) => a.n - b.n);
      // The place after the line heard last. Heard to the end: the talk starts again, after all the others.
      let last = -1; list.forEach((l, i) => { if (heard[l.id] && (last < 0 || heard[l.id] >= heard[list[last].id])) last = i; });
      const open = last >= 0 && last < list.length - 1, when = last < 0 ? 0 : heard[list[last].id];
      return { list: open ? list.slice(last + 1) : list, key: open ? -1 : when, tie: open ? -when : rnd() };
    }).sort((a, b) => a.key - b.key || a.tie - b.tie).flatMap(t => t.list);
  };
  pick.talk = room => { row ||= order(); while (row.length && !ok(row[0])) row.shift(); if (!row.length || !fits(row[0], room)) return null; const l = row.shift(); used.add(l.id); return l; };
  // A line that found no place can be said later
  pick.back = l => used.delete(l.id);
  return pick;
}
/* A coach is never quiet for long: from one sentence to the next it takes at most this many seconds */
const PACE = { often: 14.5, some: 40 };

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

/* o: {EX, speed, clips: id -> text, voice: id -> [file, seconds] or null, pick, rnd, talk: often | some}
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
      say(id, gap = .5, line) { const s = id && len(id); if (s == null || t + s > end) return false; put(seg, t, id, line ? line.text : undefined, line ? line.id : null); t += s + gap; return true; },
      at(x) { t = Math.max(t, x); }
    };
  };
  // Places a clip so that it ends `before` seconds before the segment does; returns its start
  const ending = (seg, id, before = .05) => { const s = len(id); if (s == null || s + before > seg.dur) return seg.dur; put(seg, seg.dur - s - before, id); return seg.dur - s - before; };
  const push = seg => { segs.push(Object.assign({ clips: [], beats: [], sub: '', cue: '' }, seg)); return segs[segs.length - 1]; };
  const pace = PACE[o.talk] || PACE.often;
  /* Fills the silence of a segment between the clips it has already. `sources` are asked in turn for a line that fits. */
  const fill = (seg, sources, end = seg.dur - 1) => {
    const full = new Set(); // places where nothing fits
    for (let turn = 0; turn < 200; turn++) {
      const l = seg.clips.slice().sort((a, b) => a.t - b.t), marks = [{ a: 0, b: 0 }, ...l.map(c => ({ a: c.t, b: c.t + c.sec })), { a: end, b: end, last: true }];
      const i = marks.findIndex((m, k) => k < marks.length - 1 && !full.has(m.a) && marks[k + 1].a - m.a > pace);
      if (i < 0) return;
      const m = marks[i], to = marks[i + 1].a - (marks[i + 1].last ? 0 : 1.2), room = to - m.b - 1.6;
      let line = null;
      for (const ask of sources) { line = room > 2 && ask(room); if (line) break; }
      if (!line) { full.add(m.a); continue; }
      put(seg, Math.max(m.b + 1.6, Math.min(m.a + pace - 1, to - len(line.id) - .4)), line.id, line.text, line.id);
    }
  };
  const talk = room => pick.talk(room), about = (kinds, id) => room => pick(kinds, id, room), facts = about(['fact']), any = about(['fact', 'cheer']);
  const lineOf = (v, kinds, ex) => { const l = pick(kinds, ex); if (l && !v.say(l.id, .8, l)) pick.back(l); };

  const add = {
    warm() {
      plan.warm.forEach((m, i) => {
        const e = moveOf(m.id, EX), s = push({ kind: 'warm', label: '준비운동', title: e.name, cue: e.setup, dur: m.dur, anim: m.id }), v = speaker(s, .4, s.dur - 1);
        if (!i) { v.say(one('transition-start', 2)); v.say(one('transition-warmup', 2)); }
        v.say('name-' + m.id); v.say('setup-' + m.id);
        if (m.dur >= 100) { v.at(m.dur * .45); lineOf(v, ['form'], m.id); }
        fill(s, [talk, any]);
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
        fill(r, [about(['form', 'caution'], it.id), any], r.clips.find(c => c.id === 'go')?.t ?? r.dur - 1);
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
          fill(p, [facts, talk, any]);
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
        if (half && !told && t + 30 >= half) { v.say('cardio-half'); told = true; } else if (i % 2 && o.talk === 'some') lineOf(v, ['fact']); else lineOf(v, ['form', 'caution'], id);
      }
      if (d >= 180) put(s, minute, 'cardio-minute');
      fill(s, [talk, any]);
    },
    cool() {
      plan.cool.forEach((m, i) => {
        const e = moveOf(m.id, EX), s = push({ kind: 'cool', label: '마무리', title: e.name, cue: e.setup, dur: m.dur, anim: m.id }), end = i === plan.cool.length - 1;
        const v = speaker(s, i ? .4 : 1.2, end ? ending(s, one('transition-finish', 2), .3) - .5 : m.dur - .5);
        if (!i) v.say(one('transition-cooldown', 2));
        if (EX[m.id]) { v.say('name-' + m.id); v.say('setup-' + m.id); } else v.say('easy-walk');
        if (TWO_SIDES.has(m.id)) { v.at(m.dur / 2); v.say('switch'); }
        fill(s, [talk, any], end ? undefined : m.dur - .5);
      });
    }
  };
  plan.order.forEach(k => add[k]());
  for (const s of segs) s.clips.sort((a, b) => a.t - b.t);
  return segs;
}

export const weightText = (w, unit) => w == null ? '맨몸' : bothUnits(w, unit).join(' · ');
