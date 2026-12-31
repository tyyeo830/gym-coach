/* The moving figure: a 2D rig posed by hip, torso angle, hand and foot targets; elbows and knees are solved.
   100 x 100 box, floor at y = 90, the figure looks right. Taken over from the original app. */
const TAU = Math.PI * 2, STAND = { hip: [50, 54], t: -90, hand: [51, 52], foot: [50, 87.8] };
const FRONT = { hip: [50, 54], t: -90, shw: 7, hpw: 4, footL: [45, 87], footR: [55, 87], faL: 180, faR: 0 };
const walkB = (a, b) => ({ ['foot' + a]: [60, 86], ['foot' + b]: [41, 84.5], ['fa' + b]: 25, ['hand' + a]: [43, 49], ['hand' + b]: [58, 48] });
const LEGSEAT = [['l', 32, 66, 58, 66, 3], ['l', 36, 64, 31.5, 37, 3], ['l', 40, 66, 40, 88, 2], ['l', 52, 66, 52, 88, 2], ['dot', 'footR', 2.6]];
/* A: start of the rep, B: turning point */
const ANIM = {
  leg_press: { base: { hip: [36, 72], t: -125, hand: [34, 71], fa: -125 }, A: { foot: [50, 57] }, B: { foot: [63, 52] }, h: { kd: [0, -1] }, props: [['l', 33, 74.5, 18, 53, 3], ['l', 31, 77, 45, 77, 3], ['pad', 'footR', 55, 16]] },
  goblet_squat: { A: { hand: [57, 35] }, B: { hip: [40, 70], t: -66, hand: [59, 53] }, h: { ed: [0, 1], kd: [1, -.3] }, props: [['db', 'handR', 90]] },
  squat_bw: { cycle: 3, A: {}, B: { hip: [40, 70], t: -66, hand: [73, 45] }, h: { kd: [1, -.3] } },
  glute_bridge: { base: { hand: [46, 87], foot: [70, 87] }, A: { hip: [50, 84], t: 180 }, B: { hip: [50, 70], t: 152 }, h: { kd: [0, -1], ed: [0, -1] } },
  leg_curl: { base: { hip: [40, 62], t: -100, hand: [42, 62] }, A: { foot: [73, 61] }, B: { foot: [55, 79] }, h: { kd: [1, -1] }, props: LEGSEAT },
  leg_ext: { base: { hip: [40, 62], t: -100, hand: [42, 62] }, A: { foot: [56, 80] }, B: { foot: [73, 61] }, h: { kd: [1, -1] }, props: LEGSEAT },
  rdl: { A: { hand: [52, 52] }, B: { hip: [44, 56], t: -20, hand: [68, 70] }, h: { kd: [1, 0], ed: [-1, 0] }, props: [['db', 'handR', 0]] },
  hip_hinge: { cycle: 3, A: { hand: [54, 47] }, B: { hip: [44, 56], t: -25, hand: [48, 54] }, h: { kd: [1, 0], ed: [-1, -.3] } },
  lunge: { A: { hand: [53, 47] }, B: { hip: [50, 64], hand: [53, 57], footR: [56, 87], footL: [28, 84], faL: 60, h: { kdL: [0, 1] } }, B2: { hip: [50, 64], hand: [53, 57], footL: [56, 87], footR: [28, 84], faR: 60, h: { kdR: [0, 1] } }, h: { ed: [-1, 0], kd: [1, -.3] } },
  calf_raise: { base: { hand: [60, 40] }, A: {}, B: { hip: [50, 50], foot: [50, 83.2], fa: 38 }, h: { ed: [0, 1] }, props: [['l', 62, 34, 62, 89, 2.5]] },
  chest_press: { base: { hip: [38, 64], t: -95, foot: [56, 87] }, A: { hand: [45, 42] }, B: { hand: [59, 41] }, h: { ed: [-1, .4], kd: [1, -1] }, props: [['l', 31, 68, 47, 68, 3], ['l', 34, 66, 31.5, 38, 3], ['l', 38, 68, 38, 88, 2], ['cab', 47, 16, 'handR', 2], ['dot', 'handR', 2.2]] },
  // The bench press and the push-up start at the top
  db_bench: { base: { hip: [56, 64], t: 180, foot: [70, 87] }, A: { hand: [30, 40.5] }, B: { hand: [33, 56] }, h: { ed: [1, .6], kd: [.3, -1] }, props: [['l', 16, 68, 62, 68, 3], ['l', 24, 68, 24, 88, 2], ['l', 54, 68, 54, 88, 2], ['db', 'handR', 0]] },
  incline_pushup: { base: { hand: [64, 66], foot: [12, 84], fa: 70 }, A: { hip: [36, 63], t: -45 }, B: { hip: [39.5, 67], t: -36 }, h: { ed: [-1, .4], kd: [0, 1] }, props: [['l', 58, 68, 80, 68, 3], ['l', 62, 68, 62, 88, 2], ['l', 76, 68, 76, 88, 2]] },
  lat_pulldown: { base: { hip: [44, 66], foot: [60, 87] }, A: { t: -93, hand: [47, 16.5] }, B: { t: -100, hand: [49, 37] }, h: { ed: [-.4, 1], kd: [1, -1] }, props: [['l', 37, 70, 52, 70, 3], ['l', 44, 70, 44, 88, 2], ['l', 50, 62, 61, 62, 3], ['l', 40, 3, 58, 3, 2], ['cab', 48, 3, 'handR'], ['dot', 'handR', 2.2]] },
  seated_row: { base: { hip: [38, 72], foot: [66, 74] }, A: { t: -80, hand: [64, 52] }, B: { t: -94, hand: [46, 56] }, h: { ed: [-1, .3], kd: [0, -1] }, props: [['l', 28, 76, 50, 76, 3], ['l', 34, 76, 34, 88, 2], ['l', 70, 64, 70, 84, 3], ['l', 90, 40, 90, 88, 2], ['cab', 90, 54, 'handR'], ['dot', 'handR', 2.2]] },
  chest_row: { base: { hip: [38, 68], t: -42, foot: [20, 86] }, A: { hand: [58, 74] }, B: { hand: [53, 57] }, h: { ed: [-.7, -1], kd: [.2, 1] }, props: [['l', 36, 74, 62, 51, 3], ['l', 56, 57, 56, 88, 2], ['l', 40, 71, 40, 88, 2], ['db', 'handR', 0]] },
  shoulder_press: { base: { hip: [40, 66], t: -92, foot: [58, 87] }, A: { hand: [46, 36] }, B: { hand: [43, 16.5] }, h: { ed: [.3, 1], kd: [1, -1] }, props: [['l', 33, 70, 48, 70, 3], ['l', 36, 68, 35, 40, 3], ['l', 40, 70, 40, 88, 2], ['dot', 'handR', 2.2]] },
  lateral_raise: { front: 1, base: FRONT, A: { handL: [41, 52], handR: [59, 52] }, B: { handL: [20, 30], handR: [80, 30] }, h: { ed: [0, 1] }, props: [['db', 'handL', 0], ['db', 'handR', 0]] },
  db_curl: { A: { hand: [52, 52] }, B: { hand: [56, 33] }, h: { ed: [-.3, 1] }, props: [['db', 'handR', 0]] },
  cable_curl: { base: { hip: [44, 54], foot: [44, 87] }, A: { hand: [46, 52] }, B: { hand: [50, 33] }, h: { ed: [-.3, 1] }, props: [['l', 80, 60, 80, 88, 2], ['cab', 80, 86, 'handR'], ['dot', 'handR', 2.2]] },
  pushdown: { base: { hip: [44, 54], t: -85, foot: [44, 87] }, A: { hand: [56, 37] }, B: { hand: [52, 51.5] }, h: { ed: [-.4, 1] }, props: [['l', 52, 5, 64, 5, 2], ['cab', 58, 5, 'handR'], ['dot', 'handR', 2.2]] },
  oh_ext: { base: { hip: [44, 66], t: -90, foot: [60, 87] }, A: { hand: [37, 31] }, B: { hand: [45, 16.5] }, h: { ed: [.3, -1], kd: [1, -1] }, props: [['l', 37, 70, 52, 70, 3], ['l', 44, 70, 44, 88, 2], ['db', 'handR', 90]] },
  plank: { cycle: 4, base: { t: -13, hand: [86, 86], foot: [16, 83], fa: 75 }, A: { hip: [49, 78.4] }, B: { hip: [49, 77.4] }, h: { ed: [-1, 1], kd: [0, 1] } },
  dead_bug: { base: { hip: [52, 82], t: 180 }, A: { hand: [26, 58], foot: [69, 65] }, B: { handR: [4, 80], handL: [26, 58], footL: [84, 80], footR: [69, 65] }, B2: { handL: [4, 80], handR: [26, 58], footR: [84, 80], footL: [69, 65] }, h: { kd: [-.3, -1], ed: [0, -1] } },
  bird_dog: { base: { hip: [38, 65], t: -4 }, A: { hand: [64, 87], foot: [21, 85] }, B: { handR: [87, 58], handL: [64, 87], footL: [5, 64], footR: [21, 85] }, B2: { handL: [87, 58], handR: [64, 87], footR: [5, 64], footL: [21, 85] }, h: { kd: [.3, 1], ed: [-1, 0] } },
  treadmill: { cycle: .55, base: { t: -88 }, A: {}, B: walkB('R', 'L'), B2: walkB('L', 'R'), h: { ed: [-1, .3] }, props: [['l', 30, 90.5, 74, 90.5, 3], ['l', 72, 90, 78, 52, 2], ['l', 78, 52, 70, 50, 2]] },
  stroll: { cycle: .7, base: { t: -88 }, A: {}, B: walkB('R', 'L'), B2: walkB('L', 'R'), h: { ed: [-1, .3] } },
  elliptical: { cycle: .6, base: { t: -86 }, A: { hand: [59, 42] }, B: Object.assign(walkB('R', 'L'), { handR: [63, 40], handL: [55, 44] }), B2: Object.assign(walkB('L', 'R'), { handL: [63, 40], handR: [55, 44] }), h: { ed: [-.3, 1] }, props: [['l', 32, 90.5, 72, 90.5, 3], ['cab', 66, 89, 'handR', 2], ['cab', 66, 89, 'handL', 2]] },
  bike: { cycle: .8, gen: u => ({ hip: [40, 56], t: -62, hand: [66, 46], footR: [50 + 6 * Math.cos(TAU * u), 76 + 6 * Math.sin(TAU * u)], footL: [50 - 6 * Math.cos(TAU * u), 76 - 6 * Math.sin(TAU * u)] }), h: { kd: [1, -1], ed: [0, 1] }, props: [['c', 30, 79, 9.5], ['c', 74, 79, 9.5], ['l', 40, 59, 49, 76, 2.5], ['l', 49, 76, 66, 49, 2.5], ['l', 66, 49, 69, 45, 2.5], ['c', 50, 76, 6]] },
  arm_circles: { front: 1, cycle: 2.4, gen: u => Object.assign({}, FRONT, { handL: [43 - 23.5 * Math.sin(TAU * u), 28 + 23.5 * Math.cos(TAU * u)], handR: [57 + 23.5 * Math.sin(TAU * u), 28 + 23.5 * Math.cos(TAU * u)] }) },
  march: { cycle: .7, A: {}, B: { footR: [58, 70], handL: [58, 40], handR: [46, 50] }, B2: { footL: [58, 70], handR: [58, 40], handL: [46, 50] }, h: { kd: [1, -.5], ed: [-1, .5] } },
  torso_rot: { front: 1, cycle: 2.2, gen: u => { const s = Math.sin(TAU * u); return Object.assign({}, FRONT, { t: -90 + 6 * s, handL: [36 + 9 * s, 37], handR: [64 + 9 * s, 37] }); }, h: { edL: [-1, .5], edR: [1, .5] } },
  blade_squeeze: { cycle: 2.4, A: { hand: [63, 41] }, B: { hand: [54, 41] }, h: { ed: [-1, .3] } },
  ham_stretch: { cycle: 4, base: { hip: [46, 56], hand: [64, 72], footR: [64, 86], faR: -55, footL: [42, 87] }, A: { t: -40 }, B: { t: -34 }, h: { kd: [1, .2], ed: [0, 1] } },
  hipflex: { cycle: 4, base: { t: -88, hand: [56, 62], footR: [64, 87], footL: [26, 86], faL: 20 }, A: { hip: [47, 69.5] }, B: { hip: [50, 70] }, h: { kdR: [1, -1], kdL: [.3, 1], ed: [-1, 0] } },
  chest_stretch: { cycle: 4, base: { handL: [30, 29], handR: [51, 52] }, A: { t: -90 }, B: { t: -86 }, h: { edL: [0, 1] }, props: [['l', 28, 8, 28, 89, 2.5]] },
  lat_stretch: { cycle: 4, base: { t: -15, hand: [84, 51], foot: [44, 87] }, A: { hip: [36, 60] }, B: { hip: [34, 61] }, h: { kd: [1, 0] }, props: [['l', 86, 30, 86, 89, 2.5]] },
  calf_stretch: { cycle: 4, base: { t: -75, hand: [79, 38], footL: [32, 87], footR: [58, 87] }, A: { hip: [49, 58] }, B: { hip: [51, 58] }, h: { kd: [1, 0] }, props: [['l', 81, 8, 81, 89, 3]] },
  breathe: { cycle: 5, A: {}, B: { hip: [50, 53], hand: [52, 50.5] } }
};
export const hasFigure = id => !!ANIM[id];

function ik(R, T, a, b, hint) {
  const dx = T[0] - R[0], dy = T[1] - R[1], d = Math.hypot(dx, dy) || .001, dc = Math.min(Math.max(d, .5), a + b - .02), ux = dx / d, uy = dy / d;
  const x = (a * a - b * b + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, a * a - x * x)), s = (-uy * hint[0] + ux * hint[1]) >= 0 ? 1 : -1;
  return [[R[0] + ux * x - uy * h * s, R[1] + uy * x + ux * h * s], [R[0] + ux * dc, R[1] + uy * dc]];
}
const norm = p => ({ hip: p.hip, t: p.t, shw: p.shw || 0, hpw: p.hpw || 0, handL: p.handL || p.hand, handR: p.handR || p.hand, footL: p.footL || p.foot, footR: p.footR || p.foot, faL: p.faL != null ? p.faL : p.fa || 0, faR: p.faR != null ? p.faR : p.fa || 0 });
function mix(a, b, k) { const o = {}; for (const key in a) { const x = a[key], y = b[key]; o[key] = Array.isArray(x) ? [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k] : x + (y - x) * k; } return o; }
function solve(p, h) {
  const r = p.t * Math.PI / 180, dx = Math.cos(r), dy = Math.sin(r), sh = [p.hip[0] + 26 * dx, p.hip[1] + 26 * dy], J = { hip: p.hip, sh, head: [sh[0] + 8.2 * dx, sh[1] + 8.2 * dy] };
  for (const [s, sg] of [['L', -1], ['R', 1]]) {
    const S = [sh[0] + sg * p.shw, sh[1]], H = [p.hip[0] + sg * p.hpw, p.hip[1]];
    const arm = ik(S, p['hand' + s], 12, 12, h['ed' + s] || h.ed || [-.4, 1]), leg = ik(H, p['foot' + s], 17, 17, h['kd' + s] || h.kd || [1, -.2]), fa = p['fa' + s] * Math.PI / 180;
    J['sh' + s] = S; J['hip' + s] = H; J['elb' + s] = arm[0]; J['hand' + s] = arm[1]; J['knee' + s] = leg[0]; J['foot' + s] = leg[1]; J['toe' + s] = [leg[1][0] + 5 * Math.cos(fa), leg[1][1] + 5 * Math.sin(fa)];
  }
  return J;
}
/* k: 0 start of the rep, 1 turning point; round: number of the rep, for moves that change sides; u: place in a cycle */
function frame(id, k, round, u) {
  const d = ANIM[id] || ANIM.breathe; let hints = d.h || {}, pose;
  if (d.gen) pose = norm(d.gen(u));
  else {
    const B = d.B2 && round % 2 ? d.B2 : d.B; hints = Object.assign({}, hints, B.h || {});
    pose = mix(norm(Object.assign({}, STAND, d.base, d.A)), norm(Object.assign({}, STAND, d.base, B)), k);
  }
  return { d, J: solve(pose, hints) };
}
function draw({ d, J }) {
  const n = v => v.toFixed(1), far = d.front ? 1 : .45;
  const L = (a, b, w, o) => `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke-width="${w}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
  let eq = '<line x1="4" y1="90.6" x2="96" y2="90.6" stroke-width="1" opacity=".4"/>', held = '';
  for (const p of d.props || []) {
    if (p[0] === 'l') eq += L([p[1], p[2]], [p[3], p[4]], p[5] || 2, .55);
    else if (p[0] === 'c') eq += `<circle cx="${p[1]}" cy="${p[2]}" r="${p[3]}" stroke-width="2" opacity=".55"/>`;
    else if (p[0] === 'cab') eq += L([p[1], p[2]], J[p[3]], p[4] || 1.2, .6);
    else {
      const j = J[p[1]];
      if (p[0] === 'dot') { held += `<circle cx="${n(j[0])}" cy="${n(j[1])}" r="${p[2]}" fill="currentColor" stroke="none"/>`; continue; }
      const r = p[2] * Math.PI / 180, half = p[0] === 'pad' ? p[3] / 2 : 4.5, hx = Math.cos(r) * half, hy = Math.sin(r) * half, bar = [[j[0] - hx, j[1] - hy], [j[0] + hx, j[1] + hy]];
      if (p[0] === 'pad') eq += L(...bar, 3, .55); else held += L(...bar, 4.6, 1);
    }
  }
  const limb = (s, o) => L(J['sh' + s], J['elb' + s], 3.2, o) + L(J['elb' + s], J['hand' + s], 3.2, o) + L(J['hip' + s], J['knee' + s], 3.4, o) + L(J['knee' + s], J['foot' + s], 3.4, o) + L(J['foot' + s], J['toe' + s], 3.2, o);
  return eq + limb('L', far) + L(J.hip, J.sh, 4, 1) + (d.front ? L(J.shL, J.shR, 3.6, 1) + L(J.hipL, J.hipR, 3.6, 1) : '')
    + `<circle cx="${n(J.head[0])}" cy="${n(J.head[1])}" r="5.6" fill="currentColor" stroke="none"/>` + limb('R', 1) + held;
}
const still = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
/* In step with the count */
export function drawRep(el, id, k, rep) { el.innerHTML = draw(frame(id, still() ? 1 : k, rep, .2)); }
/* On its own, at its own pace */
export function drawLoop(el, id, t) {
  const c = (ANIM[id] || ANIM.breathe).cycle || 4, turn = Math.floor(t / c), u = still() ? .2 : t / c - turn;
  el.innerHTML = draw(frame(id, still() ? 1 : (1 - Math.cos(TAU * u)) / 2, turn, u));
}
