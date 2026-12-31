/* Plan and weights. Pure functions: nothing here touches the page or the storage. */
export const LB = 0.45359237;

const SLOTS = {
  squat: ['leg_press', 'goblet_squat', 'glute_bridge'], hpush: ['chest_press', 'db_bench', 'incline_pushup'],
  vpull: ['lat_pulldown', 'seated_row', 'chest_row'], hinge: ['leg_curl', 'rdl', 'glute_bridge'], hpull: ['seated_row', 'chest_row'],
  shoulder: ['shoulder_press', 'lateral_raise'], biceps: ['db_curl'], triceps: ['pushdown'],
  core: ['plank', 'dead_bug', 'bird_dog'], core2: ['dead_bug', 'bird_dog', 'plank'],
  quad: ['leg_ext', 'lunge'], glute: ['glute_bridge', 'lunge'], calf: ['calf_raise']
};
export const FOCUS = {
  full: { name: '전신', order: ['squat', 'hpush', 'vpull', 'hinge', 'hpull', 'core', 'biceps', 'triceps', 'shoulder'], mains: ['squat', 'hpush', 'vpull', 'hinge', 'hpull'] },
  upper: { name: '상체', order: ['hpush', 'vpull', 'hpull', 'shoulder', 'biceps', 'triceps', 'core'], mains: ['hpush', 'vpull', 'hpull'] },
  lower: { name: '하체', order: ['squat', 'hinge', 'quad', 'glute', 'calf', 'core', 'core2'], mains: ['squat', 'hinge'] },
  cardio: { name: '유산소와 코어', order: ['core', 'core2'], mains: [] }
};
export const GOALS = { recomp: { name: '지방은 줄이고 근육은 늘리기', share: 0.21 }, muscle: { name: '근육 늘리기', share: 0.12 }, fitness: { name: '전반적인 체력', share: 0.22 } };
const WARM = ['arm_circles', 'squat_bw', 'hip_hinge', 'torso_rot', 'blade_squeeze'];
const COOL = ['ham_stretch', 'hipflex', 'chest_stretch', 'lat_stretch', 'calf_stretch', 'breathe'];

/* ---------- weights ---------- */
/* Estimated share of body weight for a first try: 00_AI/notes/2026-12-30-starting-weights.md [men, women].
   The two swap-only moves at the end are not in the note; they use a cautious value of a similar move. */
const SHARE = {
  leg_press: [.70, .50], leg_curl: [.25, .20], leg_ext: [.30, .25], chest_press: [.35, .20], lat_pulldown: [.35, .25],
  seated_row: [.35, .25], shoulder_press: [.20, .10], pushdown: [.15, .08], db_bench: [.12, .06], goblet_squat: [.12, .08],
  rdl: [.12, .08], chest_row: [.12, .08], lateral_raise: [.03, .02], db_curl: [.06, .04],
  cable_curl: [.10, .06], oh_ext: [.06, .04]
};
const FINE = new Set(['lateral_raise', 'db_curl', 'oh_ext']);

export const weighted = (id, EX) => EX[id].equipment !== 'body' && EX[id].group !== 'cardio';
export function stepOf(id, unit, EX) {
  if (unit === 'lb') return 5;
  if (EX[id].equipment === 'dumbbell') return FINE.has(id) ? 1 : 2;
  return id === 'leg_press' ? 5 : 2.5;
}
export const toKg = (w, unit) => unit === 'lb' ? w * LB : w;
export const fromKg = (kg, unit) => unit === 'lb' ? kg / LB : kg;
/* Down to a weight that exists, never below one step */
export function snap(value, id, unit, EX) {
  const s = stepOf(id, unit, EX);
  return Math.max(s, Math.floor(value / s + 1e-6) * s);
}
/* Both units, the one on the equipment first: ["55 lb", "25 kg"] */
export function bothUnits(w, unit) {
  const kg = v => (Math.round(v * 2) / 2) + ' kg', lb = v => Math.round(v) + ' lb';
  return unit === 'lb' ? [lb(w), kg(w * LB)] : [(Math.round(w * 10) / 10) + ' kg', lb(w / LB)];
}
/* Skeletal muscle as a share of body weight in 468 adults (Janssen 2000) [men, women]. Someone with more or less muscle
   than that starts heavier or lighter. Only half of the difference counts: scales measure muscle in another way than the study. */
const MUSCLE = [.384, .306];
const between = (lo, x, hi) => Math.max(lo, Math.min(hi, x));
const muscleFactor = (p, man, kg) => p.muscle > 0 && p.weight > 0 ? between(.85, 1 + (p.muscle / (kg * MUSCLE[man ? 0 : 1]) - 1) / 2, 1.15) : 1;
const ageFactor = a => a < 30 ? 1 : a < 40 ? .9 : a < 50 ? .8 : a < 60 ? .7 : a < 70 ? .6 : .5;

/* First weight for someone with no record: {w, why, missing}. `strength`: how the weights this person really lifts compare with the estimate */
export function firstWeight(id, p, unit, EX, year, strength = 1) {
  const known = (p.known || {})[id];
  if (known && known.w > 0 && known.reps > 0) {
    const max = toKg(known.w, known.unit) * (1 + Math.min(15, known.reps) / 30);
    return { w: snap(fromKg(max * .6, unit), id, unit, EX), why: '알려 주신 무게로 계산했어요', missing: [] };
  }
  const missing = [];
  if (!p.sex) missing.push('sex');
  if (!p.birthYear) missing.push('birthYear');
  if (!p.weight) missing.push('weight');
  if (missing.length === 3 && !p.experience && strength === 1) return { w: stepOf(id, unit, EX), why: '정보가 없어 가장 가벼운 무게예요', missing };
  const share = SHARE[id][p.sex === 'm' ? 0 : 1], cap = p.sex === 'm' ? 79.5 : 63.6;
  const age = p.birthYear ? ageFactor(year - p.birthYear) : .6;
  const exp = { new: 1, some: 1.2, regular: 1.4 }[p.experience] || 1;
  const body = Math.min(p.weight || 50, cap), kg = share * body * muscleFactor(p, p.sex === 'm', body) * age * exp * strength;
  return { w: snap(fromKg(kg, unit), id, unit, EX), why: strength !== 1 ? '다른 운동에서 든 무게를 보고 맞췄어요' : missing.length ? '정보가 부족해 가볍게 잡았어요' : '몸 정보로 계산한 첫 무게예요', missing };
}
/* The weights of other exercises tell more than body weight and age: the middle value of lifted / estimated.
   One exercise alone counts half. */
export function strengthOf(lifts, p, EX, year) {
  const all = Object.keys(lifts).filter(id => SHARE[id] && EX[id] && lifts[id].w > 0).map(id => {
    const x = lifts[id]; return x.w / firstWeight(id, { ...p, known: {} }, x.unit || 'kg', EX, year).w * (x.feel === 'hard' || x.missed ? .9 : 1);
  }).sort((a, b) => a - b), n = all.length;
  if (!n) return 1;
  const mid = (all[Math.floor((n - 1) / 2)] + all[Math.ceil((n - 1) / 2)]) / 2;
  return between(.7, n === 1 ? 1 + (mid - 1) / 2 : mid, 1.5);
}
/* Weight rules as agreed in the design, section 7. The break is counted from the last workout of any kind: the A and B
   days alternate, so one exercise is often two weeks old although the person trains every week. */
const DAY = 24 * 3600e3, RETURN_AFTER = 14 * DAY, LONG_BREAK = 56 * DAY;
export function nextWeight(id, last, unit, feel, EX, now, profile, lastWorkout = last.at) {
  const step = stepOf(id, unit, EX), away = now - lastWorkout;
  const w = last.unit === unit ? last.w : snap(fromKg(toKg(last.w, last.unit), unit), id, unit, EX);
  if (Number.isFinite(lastWorkout) && away >= RETURN_AFTER) {
    const lower = snap(w - step, id, unit, EX), start = away >= LONG_BREAK ? firstWeight(id, profile, unit, EX, new Date(now).getFullYear()) : { w: lower, missing: [] };
    return { w: Math.max(step, Math.min(start.w, lower)), why: '오랜만이라 무게를 낮춰 시작해요', missing: start.missing, returning: true };
  }
  if (last.missed && last.feel === 'easy') return { w, why: '지난번과 같은 무게예요', missing: [] };
  if (last.missed) return { w: Math.max(step, w - step), why: '지난번에 횟수를 못 채워 한 단계 내려요', missing: [] };
  if (last.feel === 'easy' && feel !== 'tired') {
    if (step / w <= .1 + 1e-9) return { w: w + step, why: '지난번에 쉬웠다고 해서 한 단계 올려요', missing: [] };
    if (last.easyRun >= 2) return { w: w + step, why: '두 번 연속 쉬웠다고 해서 한 단계 올려요', missing: [] };
    return { w, why: '이번에도 쉬우면 다음에 올려요', missing: [] };
  }
  return { w, why: '지난번과 같은 무게예요', missing: [] };
}

/* Up by about `part`, to the nearest weight that exists, at least one step */
const jump = (w, part, step) => Math.max(w + step, Math.round(w * (1 + part) / step) * step);
/* The next set of the same workout. After the light first set the planned weight follows, unless it was hard.
   feel: easy | ok | hard | light ("much too easy"). On an exercise without a record the right weight is still being looked for:
   "easy" then goes up by about 15 % instead of the smallest step. All these shares are estimates. */
export function afterSet(item, index, feel, EX, missed = false) {
  const set = item.sets[index], step = stepOf(item.id, item.unit, EX);
  // Fewer repetitions on purpose, but easy: that is no reason to go down
  if (missed && feel !== 'easy' && feel !== 'light') return Math.max(step, set.w - step);
  if (set.ramp) return feel === 'hard' ? set.w : Math.max(set.w, feel === 'light' ? jump(item.goalW, .2, step) : item.goalW);
  if (feel === 'hard') return Math.max(step, set.w - step);
  if (missed) return set.w;
  if (feel === 'light') return jump(set.w, .25, step);
  if (feel === 'easy' && item.first) return jump(set.w, .15, step);
  // Later on, a step of more than 10 % is too much within one workout
  return feel === 'easy' && step / set.w <= .1 + 1e-9 ? set.w + step : set.w;
}
/* What was lifted so far makes the first weight of an exercise to come more exact. Returns whether it changed. */
export function retune(it, strength, ctx) {
  if (!it.first || it.sets.some(s => s.manual)) return false;
  const a = firstWeight(it.id, ctx.profile, it.unit, ctx.EX, new Date(ctx.now).getFullYear(), strength);
  if (a.w === it.goalW) return false;
  it.goalW = a.w; it.why = a.why;
  for (const s of it.sets) s.w = s.ramp ? snap(a.w * LIGHT, it.id, it.unit, ctx.EX) : a.w;
  return true;
}

/* ---------- plan ---------- */
const SCALE = { slow: 1.25, normal: 1, fast: .85 };
/* Phase seconds of one rep: [first, pause, second]. The first phase must leave room for number and word. */
export function tempoOf(id, speed, EX) {
  const k = SCALE[speed] || 1, [a, h, b] = EX[id].tempo;
  return [Math.max(1.5, a * k), h, Math.max(1.5, b * k)];
}
export const repTime = (id, speed, EX) => tempoOf(id, speed, EX).reduce((a, b) => a + b, 0);
/* One second after the last rep belongs to the set */
export const setTime = (it, s, speed, EX) => (it.hold ? it.hold : s.reps * repTime(it.id, speed, EX)) + 1;
export const itemTime = (it, speed, EX) => it.prep + it.sets.reduce((a, s) => a + setTime(it, s, speed, EX), 0) + (it.sets.length - 1) * it.rest;

export function resolveFocus(focus, sessions, now) {
  const sorted = sessions.slice().sort((a, b) => b.at - a.at), last = sorted[0], full = sorted.find(s => s.focus === 'full');
  const variant = full && full.variant === 'A' ? 'B' : 'A';
  if (focus !== 'auto') return { focus, variant, why: '' };
  if (last && last.focus !== 'cardio' && now - last.at < 18 * 3600e3) return { focus: 'cardio', variant, why: '근력 운동을 한 지 하루가 안 됐어요. 오늘은 유산소와 코어로 가요.' };
  return { focus: 'full', variant, why: last ? '지난번과 다른 동작으로 전신을 해요.' : '처음에는 일주일에 세 번, 전신 운동이 좋아요.' };
}
const allowed = (id, p, EX) => !(EX[id].stress || []).some(k => (p.limits || {})[k]) && !(p.without || []).includes(id);

/* The light first set, as a share of the planned weight, which is a careful one already */
const LIGHT = .6;
/* ctx: {profile, lifts, sessions, speed, EX, now, strength (worked out from the lifts when missing)} */
export function makeItem(id, base, ctx, feel, fresh) {
  const { profile: p, lifts, EX, now } = ctx, it = { ...base, id };
  if (EX[id].holdOnly) {
    it.hold = p.experience === 'regular' ? 45 : 30;
    it.sets = Array.from({ length: Math.min(2, base.count) }, () => ({ w: null, reps: 0 }));
    return it;
  }
  it.unit = (p.units || {})[id] || p.unit || 'kg';
  const last = lifts[id];
  let a = { w: null, why: '', missing: [] };
  if (weighted(id, EX)) a = last ? nextWeight(id, last, it.unit, feel, EX, now, p, Math.max(last.at, ...(ctx.sessions || []).map(s => s.at))) : firstWeight(id, p, it.unit, EX, new Date(now).getFullYear(), ctx.strength || strengthOf(lifts, p, EX, new Date(now).getFullYear()));
  Object.assign(it, { goalW: a.w, why: a.why, missing: a.missing, ramp: a.w != null && (!last || !!fresh || !!a.returning), first: a.w != null && (!last || !!fresh) });
  it.sets = Array.from({ length: base.count }, (_, i) => i === 0 && it.ramp
    ? { reps: 10, w: snap(a.w * LIGHT, id, it.unit, EX), ramp: true } : { reps: base.reps, w: a.w });
  return it;
}
/* today: {minutes, feel: tired|normal|fresh, focus} */
export function buildPlan(today, ctx) {
  const { profile: p, sessions, speed, EX, now } = ctx, T = today.minutes * 60, tired = today.feel === 'tired';
  const rf = resolveFocus(today.focus, sessions, now), F = FOCUS[rf.focus], reg = p.experience === 'regular';
  const W = T >= 2400 ? 300 : T >= 1500 ? 240 : T >= 1200 ? 180 : 120, C = T >= 2400 ? 240 : T >= 1500 ? 180 : T >= 1200 ? 120 : 90;
  const share = (GOALS[p.goal] || GOALS.recomp).share;
  let budget = rf.focus === 'cardio' ? (T >= 1500 ? Math.min(Math.round(T * .16), 330) : 0)
    : T - W - C - Math.max(240, Math.min(1500, Math.round(share * T)));
  const used = new Set(), items = [];
  // When time is short, a core exercise comes before a second row; the session itself keeps the usual order
  const first = rf.focus === 'full' ? ['squat', 'hpush', 'vpull', 'hinge', 'core', ...F.order.filter(s => !['squat', 'hpush', 'vpull', 'hinge', 'core'].includes(s))] : F.order;
  const passes = first.map(s => [s, 1]).concat(rf.focus === 'cardio' ? [] : F.order.map(s => [s, 2])), place = {};
  for (const [slot, pass] of passes) {
    const c = SLOTS[slot].filter(id => !used.has(id) && allowed(id, p, EX));
    if (!c.length) continue;
    const id = c[pass === 1 && rf.variant === 'B' && rf.focus === 'full' && c.length > 1 ? 1 : 0], main = pass === 1 && F.mains.includes(slot);
    const base = EX[id].holdOnly ? { slot, main: false, count: 2, reps: 10, rest: 45, prep: 30 }
      : main ? { slot, main,
        // A tired day has two sets. Without a record the first one is only light, so one more is needed to do any work.
        count: tired ? (weighted(id, EX) && !ctx.lifts[id] ? 3 : 2) : reg && today.feel === 'fresh' ? 4 : 3, reps: reg ? 10 : 12, rest: (reg ? 90 : 75), prep: items.length ? 40 : 45 }
      : { slot, main, count: 2, reps: EX[id].group === 'core' ? 10 : 12, rest: 60, prep: 35 };
    if (main && tired) base.rest = 90;
    let it = makeItem(id, base, ctx, today.feel);
    // From 40 minutes on, a main lift gives up a set rather than push the core exercise out
    const spare = rf.focus === 'full' && T >= 2400 && first.indexOf(slot) < first.indexOf('core') ? 170 : 0;
    if (itemTime(it, speed, EX) > budget - spare && main && base.count > 2) it = makeItem(id, { ...base, count: 2 }, ctx, today.feel);
    const t = itemTime(it, speed, EX);
    if (t > budget) continue;
    budget -= t; used.add(id); items.push(it); place[id] = pass * 100 + F.order.indexOf(slot);
  }
  items.sort((a, b) => place[a.id] - place[b.id]);
  const rest = T - W - C - items.reduce((a, it) => a + itemTime(it, speed, EX), 0);
  const n = Math.floor(W * .45 / 30), walk = C >= 180 ? 60 : 30, cn = Math.floor((C - walk) / 30);
  const machine = ['treadmill', 'bike', 'elliptical'].includes(p.cardio) ? p.cardio : 'treadmill';
  return {
    focus: rf.focus, variant: rf.variant, why: rf.why, name: F.name + (rf.focus === 'full' ? ' ' + rf.variant : ''), minutes: today.minutes, feel: today.feel, total: T,
    warm: [{ id: machine, dur: W - 30 * n, easy: true }, ...WARM.slice(0, n).map(id => ({ id: allowed(id, p, EX) ? id : 'march', dur: 30 }))],
    items, cardio: { id: machine, dur: rest },
    cool: [{ id: 'stroll', dur: C - 30 * cn, easy: true }, ...COOL.slice(0, cn).map(id => ({ id, dur: 30 }))],
    order: rf.focus === 'cardio' ? ['warm', 'cardio', 'items', 'cool'] : ['warm', 'items', 'cardio', 'cool']
  };
}
/* Puts item `it` at place k; what it takes more or less goes into a part that is still to come, so the total stays exact */
export function replaceItem(plan, k, it, ctx) {
  const next = { ...plan, items: plan.items.map((x, i) => i === k ? it : x), cardio: { ...plan.cardio }, cool: plan.cool.map(c => ({ ...c })) };
  let diff = itemTime(plan.items[k], ctx.speed, ctx.EX) - itemTime(it, ctx.speed, ctx.EX);
  const later = plan.order.indexOf('cardio') > plan.order.indexOf('items') ? next.cardio : next.cool[0];
  const give = Math.max(diff, Math.min(0, 20 - later.dur));
  later.dur += give; diff -= give;
  if (diff) it.prep += diff;
  return next;
}
/* Another number of repetitions or seconds for sets of item k. A part that is still to come takes up the difference. */
export function resizeItem(plan, k, change, ctx) {
  const it = plan.items[k], before = itemTime(it, ctx.speed, ctx.EX);
  change(it);
  const later = plan.order.indexOf('cardio') > plan.order.indexOf('items') && plan.cardio.dur >= 1 ? plan.cardio : plan.cool[0];
  if (later) later.dur += Math.max(before - itemTime(it, ctx.speed, ctx.EX), Math.min(0, 20 - later.dur));
}
/* Another move in place of item k. Null when nothing fits. */
export function swapItem(plan, k, ctx) {
  const { EX, profile } = ctx, old = plan.items[k], tried = old.tried || [old.id], used = plan.items.map(i => i.id);
  const same = Object.keys(EX).filter(id => EX[id].group === EX[old.id].group);
  const pool = [...new Set([...same, ...(EX[old.id].related || []), 'dead_bug', 'bird_dog'])];
  const id = pool.find(x => (EX[x].tempo || EX[x].holdOnly) && !tried.includes(x) && !used.includes(x) && allowed(x, profile, EX));
  if (!id) return null;
  const { slot, main, count, reps, rest, prep } = old, it = makeItem(id, { slot, main, count, reps, rest, prep }, ctx, plan.feel);
  it.tried = [...tried, id];
  return replaceItem(plan, k, it, ctx);
}
/* Item k and the one after it change places, for a machine that is taken */
export function laterItem(plan, k) {
  if (k + 1 >= plan.items.length) return null;
  const items = plan.items.slice(), a = items[k], b = items[k + 1];
  items[k] = { ...b, prep: a.prep }; items[k + 1] = { ...a, prep: b.prep };
  return { ...plan, items };
}
/* The same move on a machine used for the first time: starts with a light set again */
export function freshItem(plan, k, ctx) {
  const { id, slot, main, count, reps, rest, prep, tried } = plan.items[k], it = makeItem(id, { slot, main, count, reps, rest, prep }, ctx, plan.feel, true);
  it.tried = tried;
  return replaceItem(plan, k, it, ctx);
}

/* Target heart rate, 40 to 60 % of the reserve; null without a birth year */
export function heartZone(p, year) {
  if (!p.birthYear) return null;
  const max = 208 - .7 * (year - p.birthYear), rest = p.restHr || 65, r5 = x => Math.round(x / 5) * 5;
  return [r5(rest + .4 * (max - rest)), r5(rest + .6 * (max - rest))];
}
