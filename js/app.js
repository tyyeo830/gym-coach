/* Screens around the workout: joining, today, records, body and settings. */
import { save, lifts, latest, queue, profileOut, online, sync, signIn, signOut, restore, forget, lastUser, newId, api } from './store.js';
import { buildPlan, FOCUS, GOALS, bothUnits, toKg, weighted } from './plan.js';
import { weightText } from './session.js';
import { createPlayer } from './player.js';

let S = null;
const view = document.getElementById('view'), tabs = document.getElementById('tabs');
const json = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const year = () => new Date().getFullYear();
const day = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const niceDay = t => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
let EX, data, player, tab = 'today', open = null, graphEx = null, graphBody = 'weight', plan = null, syncNote = '';

const ctx = () => ({ profile: { ...S.profile, weight: latest(S.body, 'weight'), muscle: latest(S.body, 'muscle'), restHr: latest(S.body, 'rhr') }, lifts: lifts(S.sessions), sessions: S.sessions, speed: S.settings.speed, EX, now: Date.now() });
const keep = () => { if (!save(S)) alert('이 휴대폰에 저장할 수 없어요. 저장 공간이나 사파리의 개인정보 보호 모드를 확인해 주세요.'); };
const saveProfile = () => { queue(S, 'profile', 'me', profileOut(S)); keep(); };
async function send() {
  if (!online(S) || !player) return;
  const why = await sync(S);
  if (why === 'auth') {
    // Never break off a workout; what is unsent stays on the phone and goes out after the next sign-in
    if (!document.getElementById('player').hidden) return;
    forget(); S = null;
    return loginScreen('로그인 기간이 끝났어요. 다시 로그인하면 기록이 그대로 이어져요.');
  }
  // A record made while another sync was under way was not part of it: send it now
  if (!why && S.outbox.length) return send();
  syncNote = { offline: '인터넷이 되면 자동으로 보내요.', busy: '잠시 뒤에 다시 보내요.', error: '시트에 저장하지 못했어요. 잠시 뒤에 다시 보내요.' }[why] || '';
  // Never redraw under someone's fingers
  if (!view.contains(document.activeElement) && !open && document.getElementById('player').hidden) show();
}

/* ---------- pieces ---------- */
const opts = (path, list, now, n = list.length, left = false) => `<div class="opts${left ? ' left' : ''}" style="--n:${n}" role="group">${list.map(([v, name, sub]) => `<button type="button" data-set="${path}" data-val="${esc(v)}" aria-pressed="${String(v) === String(now)}">${name}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
const field = (label, attrs, value, wide) => `<label class="${wide ? 'wide' : ''}">${label}<input ${attrs} value="${esc(value)}" autocomplete="off"></label>`;
const number = (label, path, value, hint = '') => field(label, `data-num="${path}" type="text" inputmode="decimal" placeholder="${hint}"`, value);
const LIMIT = { knee: '무릎', back: '허리', shoulder: '어깨', wrist: '손목' };
const RANGE = { birthYear: [1920, 2020], height: [120, 230], weight: [30, 250], fat: [3, 70], muscle: [10, 100], waist: [40, 200], rhr: [30, 130] };
const NAMES = { weight: ['체중', 'kg'], fat: ['체지방률', '%'], muscle: ['근육량', 'kg'], waist: ['허리둘레', 'cm'], rhr: ['안정 시 심박수', '회'] };
const parse = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

function profileForm() {
  const p = S.profile;
  return `<h2>성별</h2>${opts('profile.sex', [['m', '남성'], ['f', '여성'], ['', '비움']], p.sex)}
    <div class="fields" style="margin-top:16px">${number('태어난 해', 'birthYear', p.birthYear, '예: 1995')}${number('키 (cm)', 'height', p.height, '예: 172')}${number('체중 (kg)', 'weight', latest(S.body, 'weight'), '예: 70')}</div>
    <h2>운동 경험</h2>${opts('profile.experience', [['new', '3개월 미만이거나 오랜만이에요'], ['some', '3개월에서 1년쯤 했어요'], ['regular', '1년 넘게 꾸준히 했어요']], p.experience, 1, true)}
    <h2>목표</h2>${opts('profile.goal', Object.entries(GOALS).map(([k, g]) => [k, g.name]), p.goal, 1, true)}
    <h2>조심할 곳 (여러 개 골라도 돼요)</h2><div class="opts" style="--n:4">${Object.entries(LIMIT).map(([k, n]) => `<button type="button" data-act="limit" data-val="${k}" aria-pressed="${!!p.limits[k]}">${n}</button>`).join('')}</div>
    <h2>유산소 기구</h2>${opts('profile.cardio', [['treadmill', '러닝머신'], ['bike', '자전거'], ['elliptical', '일립티컬']], p.cardio)}
    <h2>기구에 적힌 무게 단위</h2>${opts('profile.unit', [['kg', '킬로그램'], ['lb', '파운드']], p.unit)}<p class="note">화면에는 두 단위가 함께 나와요. 운동마다 따로 바꿀 수도 있어요.</p>`;
}
/* Authentication precedes all local and remote record access. */
function loginScreen(message = '') {
  tabs.hidden = true;
  const pin = (label, name) => field(label, `type="password" name="${name}" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" title="숫자 4~6자리" required`, '');
  view.innerHTML = `<h1>Gym Coach</h1>
    <p class="lead">처음 한 번만 로그인하면 다음부터는 바로 열려요. 비밀번호는 첫 로그인 때 직접 정해요.</p>
    <form id="loginForm">
      <div class="fields">${field('아이디', 'type="text" name="userId" required maxlength="254" autocapitalize="none" autocorrect="off" spellcheck="false"', lastUser(), true)}
        ${pin('비밀번호 (숫자 4~6자리)', 'pin')}${pin('한 번 더', 'again')}</div>
      <label class="agree"><input type="checkbox" name="agree" required><span>운동 기록과 몸 정보를 관리자의 구글 시트에 저장하는 데 동의해요. 관리자는 기록을 볼 수 있어요. 삭제한 기록은 시트의 이전 버전에 남을 수 있어요.</span></label>
      <p class="note bad" id="loginNote" role="status"></p>
      <button class="main fire" type="submit" ${api.url ? '' : 'disabled'}>들어가기</button>
    </form>`;
  const { userId, pin: first, again } = document.getElementById('loginForm').elements;
  userId.autocomplete = 'username';
  first.autocomplete = 'current-password';
  again.autocomplete = 'new-password';
  chooseNew(false);
  // Another id may already have its number
  userId.oninput = () => chooseNew(false);
  document.getElementById('loginNote').textContent = api.url ? message : '로그인 서버 연결을 준비하고 있어요.';
}
/* The second field appears only at the very first sign-in, where the number is chosen */
function chooseNew(on) {
  const { again } = document.getElementById('loginForm').elements;
  again.disabled = !on;
  again.closest('label').hidden = !on;
  if (!on) again.value = '';
}

async function login(form) {
  const note = document.getElementById('loginNote'), button = form.querySelector('button');
  const { userId, pin, again, agree } = form.elements, create = !again.disabled;
  if (button.disabled || !agree.checked) return;
  if (create && again.value !== pin.value) { note.textContent = '두 번호가 달라요. 다시 적어 주세요.'; again.value = ''; return again.focus(); }
  button.disabled = true;
  note.textContent = '확인하는 중이에요.';
  try {
    const a = await signIn(userId.value.trim().toLowerCase(), pin.value, create);
    if (a.error) {
      note.textContent = {
        auth: '아이디나 비밀번호가 달라요. 다시 확인해 주세요.',
        new: '처음 로그인하시네요. 이 번호를 쓰려면 한 번 더 적어 주세요.',
        weak: '너무 쉬운 번호예요. 다른 번호로 정해 주세요.',
        locked: '여러 번 틀려서 로그인을 잠시 막았어요. 나중에 다시 하거나 관리자에게 말해 주세요.'
      }[a.error] || '잠시 뒤 다시 시도해 주세요.';
      chooseNew(a.error === 'new');
      if (a.error === 'new') again.focus(); else pin.value = '';
      return;
    }
    S = a.S;
    note.textContent = '운동 기록을 불러오고 있어요.';
    await enter();
  } catch (e) {
    note.textContent = '인터넷 연결을 확인해 주세요.';
  } finally {
    button.disabled = false;
  }
}

/* ---------- screens ---------- */
function welcome() {
  return `<h1>안녕하세요, 같이 운동할 코치예요</h1><p class="lead">몇 가지만 알려 주시면 첫 무게를 맞춰 드려요. 모두 건너뛰어도 괜찮아요. 그러면 가장 가벼운 무게부터 시작해요.</p>
    <p class="note">${esc(S.profile.name)}님으로 로그인했어요.</p>
    ${profileForm()}
    <button type="button" class="main fire" data-act="ready">시작하기</button>
    <button type="button" class="plain" data-act="logout">로그아웃</button>
    <p class="note">통증이나 치료 중인 병이 있으면 운동하기 전에 의사와 상의해 주세요. 이 앱은 의학적 조언을 하지 않아요.</p>`;
}
function today() {
  const t = S.today, p = S.profile;
  plan = buildPlan(t, ctx());
  const missing = [[!p.sex, '성별'], [!p.birthYear, '태어난 해'], [!latest(S.body, 'weight'), '체중'], [!p.experience, '운동 경험']].filter(x => x[0]).map(x => x[1]);
  const li = (a, b, c = '') => `<li><b>${a}</b><span class="r">${b}</span>${c ? `<small>${c}</small>` : ''}</li>`, min = s => Math.round(s / 60) + '분', sum = l => l.reduce((a, x) => a + x.dur, 0);
  const parts = {
    warm: li('준비운동', min(sum(plan.warm))), cardio: plan.cardio.dur ? li(EX[plan.cardio.id].name, min(plan.cardio.dur)) : '', cool: li('마무리 스트레칭', min(sum(plan.cool))),
    items: plan.items.map(it => li(EX[it.id].name, it.hold ? `${it.hold}초, ${it.sets.length}세트` : `${it.sets[it.sets.length - 1].reps}회, ${it.sets.length}세트`,
      it.goalW == null ? '' : it.ramp && it.sets[0].w < it.goalW ? `1세트 ${weightText(it.sets[0].w, it.unit)}${EX[it.id].perHand ? ' (한 손)' : ''}. 2세트부터 ${weightText(it.goalW, it.unit)}` : `${weightText(it.goalW, it.unit)}${EX[it.id].perHand ? ' (한 손)' : ''}. ${it.why}.`)).join('')
  };
  return `<h1>${p.name ? esc(p.name) + '님, ' : ''}오늘 운동할까요?</h1>
    ${savedNote ? `<p class="note" style="margin:0 0 10px">${savedNote}</p>` : ''}
    ${S.running ? `<button type="button" class="main fire" data-act="resume">하던 운동 이어서 하기</button><button type="button" class="plain" data-act="drop">하던 운동 정리하기</button>` : ''}
    ${missing.length ? `<button type="button" class="card" data-act="settings"><b>빠진 정보: ${missing.join(', ')}</b><span>눌러서 적으면 첫 무게와 심박수를 더 잘 맞춰 드려요.</span></button>` : ''}
    <h2>오늘 몸 상태</h2>${opts('today.feel', [['tired', '피곤해요', '세트만 줄여요'], ['normal', '보통이에요', '계획대로'], ['fresh', '좋아요', '계획대로']], t.feel)}
    <h2>운동 시간</h2>${opts('today.minutes', [20, 30, 45, 60, 75, 90].map(m => [m, m + '분']), t.minutes, 3)}
    <h2>운동 부위</h2>${opts('today.focus', [['auto', '추천'], ['full', '전신'], ['upper', '상체'], ['lower', '하체'], ['cardio', '유산소']], t.focus, 5)}
    <h2>${esc(plan.name)}, ${plan.minutes}분</h2>${plan.why ? `<p class="note" style="margin:0 0 8px">${plan.why}</p>` : ''}<ul class="plan">${plan.order.map(k => parts[k]).join('')}</ul>
    <button type="button" class="main fire" data-act="start">운동 시작</button>
    <p class="note">${S.settings.sound === 'mix' ? '음악을 먼저 틀어 두세요. 코치 목소리가 들리려면 아이폰의 무음 모드를 꺼야 해요.' : '코치 우선 모드예요. 듣던 음악이 멈출 수 있어요.'}</p>`;
}
const setText = x => x.hold ? `${x.hold}초` : `${x.w == null ? '맨몸' : weightText(x.w, x.unit)}, ${x.reps}회`;
function history() {
  const list = S.sessions.slice().sort((a, b) => b.at - a.at), s = open && S.sessions.find(x => x.id === open);
  if (s) return sessionPage(s);
  const done = [...new Set(list.flatMap(x => x.sets.filter(y => y.w != null && !y.ramp).map(y => y.ex)))];
  if (!done.includes(graphEx)) graphEx = done[0] || null;
  let graph = '';
  if (graphEx) {
    const pts = list.map(x => { const w = x.sets.filter(y => y.ex === graphEx && y.w != null && !y.ramp).map(y => toKg(y.w, y.unit)); return w.length ? { t: x.at, y: Math.max(...w) } : null; }).filter(Boolean).reverse();
    graph = `<h2>무게 변화</h2><select data-act-change="graphEx" aria-label="운동">${done.map(e => `<option value="${e}"${e === graphEx ? ' selected' : ''}>${EX[e].name}</option>`).join('')}</select>${chart(pts, v => bothUnits(v, 'kg').join(' · '))}`;
  }
  return `<h1>기록</h1>${list.length ? '' : '<p class="lead">첫 운동을 마치면 여기에 기록이 쌓여요.</p>'}${graph}${list.length ? '<h2>지난 운동</h2>' : ''}
    ${list.map(x => `<button type="button" class="card" data-act="open" data-val="${x.id}"><b>${niceDay(x.at)}, ${esc(x.name)}</b><span>${x.done ? x.minutes + '분 완료' : '중간에 마침'}${x.sets.length ? `, ${x.sets.length}세트` : ''}${x.cardio ? `, 유산소 ${x.cardio}분` : ''}</span></button>`).join('')}`;
}
function sessionPage(s) {
  const groups = []; for (const x of s.sets) { const g = groups[groups.length - 1]; if (g && g[0].ex === x.ex) g.push(x); else groups.push([x]); }
  return `<h1>${niceDay(s.at)}</h1><p class="lead">${esc(s.name)}, ${s.done ? s.minutes + '분 완료' : '중간에 마침'}${s.cardio ? `, 유산소 ${s.cardio}분` : ''}. 틀린 숫자는 바로 고칠 수 있어요.</p>
    ${groups.map(g => `<h2>${EX[g[0].ex] ? EX[g[0].ex].name : esc(g[0].ex)}</h2><div class="sets">${g.map(x => `<div data-id="${x.id}"><span>${x.n}세트${x.ramp ? '<small>가볍게</small>' : ''}</span>
      ${x.w == null ? `<span>${x.hold ? '버티기' : '맨몸'}</span>` : `<label><input data-cell="w" type="text" inputmode="decimal" value="${x.w}" aria-label="무게"><small>${bothUnits(x.w, x.unit).join(' · ')}</small></label>`}
      <label><input data-cell="${x.hold ? 'hold' : 'reps'}" type="text" inputmode="numeric" value="${x.hold || x.reps}" aria-label="${x.hold ? '초' : '횟수'}"><small>${x.hold ? '초' : '회'}</small></label>
      <select data-cell="feel" aria-label="느낌">${[['easy', '가벼움'], ['ok', '적당'], ['hard', '힘듦']].map(([v, n]) => `<option value="${v}"${v === x.feel ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <button type="button" class="x" data-act="delSet" data-val="${x.id}" aria-label="세트 지우기">×</button></div>`).join('')}</div>`).join('')}
    <button type="button" class="main" data-act="close">다 봤어요</button><button type="button" class="plain bad" data-act="delSession" data-val="${s.id}">이 운동 기록 지우기</button>`;
}
function body() {
  const list = S.body.slice().sort((a, b) => a.date < b.date ? 1 : -1), e = list.find(x => x.id === open), pts = list.filter(x => x[graphBody] != null).map(x => ({ t: Date.parse(x.date + 'T12:00'), y: x[graphBody] })).reverse();
  return `<h1>내 몸</h1><p class="lead">아는 것만 적으면 돼요. 새로 적어도 예전 기록은 그대로 남아요.</p>
    <form id="bodyForm"><div class="fields">${field('날짜', `name="date" type="date" max="${day(Date.now())}"`, e ? e.date : day(Date.now()))}
      ${Object.entries(NAMES).map(([k, [n, u]]) => field(`${n} (${u})`, `name="${k}" type="text" inputmode="decimal"`, (e ? e[k] : latest(S.body, k)) ?? '')).join('')}</div>
      ${!e && list.length ? '<p class="note">지난번 값이 들어 있어요. 바뀐 것만 고치고, 이번에 재지 않은 것은 지우세요.</p>' : ''}
      <p class="note bad" id="bodyNote" role="status"></p><button class="main">${e ? '고친 내용 저장' : '저장'}</button>${e ? '<button type="button" class="plain" data-act="close">그만두기</button>' : ''}</form>
    ${list.length ? `<h2>변화</h2>${opts('graphBody', Object.entries(NAMES).map(([k, [n]]) => [k, n]), graphBody, 3)}${chart(pts, v => (Math.round(v * 10) / 10) + ' ' + NAMES[graphBody][1])}<h2>지난 기록</h2>` : ''}
    ${list.map(x => `<div class="card"><div class="row"><b>${niceDay(x.date + 'T12:00')}</b><span><button type="button" class="link" data-act="open" data-val="${x.id}">고치기</button><button type="button" class="link bad" data-act="delBody" data-val="${x.id}">지우기</button></span></div><span>${Object.entries(NAMES).filter(([k]) => x[k] != null).map(([k, [n, u]]) => `${n} ${x[k]} ${u}`).join(', ')}</span></div>`).join('')}`;
}
function settings() {
  const p = S.profile, s = S.settings, can = Object.keys(EX).filter(id => weighted(id, EX) && !EX[id].swapOnly), n = S.outbox.length;
  return `<h1>설정</h1>
    <h2>계정</h2><p>${esc(p.name)}님</p>
    <button type="button" class="plain" data-act="logout">로그아웃</button>
    <h2>기록 저장</h2><p style="margin:0">${n ? `보낼 기록이 ${n}개 있어요.` : '모두 저장됐어요.'}</p>${syncNote ? `<p class="note bad">${syncNote}</p>` : ''}
    <button type="button" class="plain" data-act="sync">지금 맞추기</button>
    <h2>세는 속도</h2>${opts('settings.speed', [['slow', '천천히'], ['normal', '보통'], ['fast', '빠르게']], s.speed)}
    <h2>소리</h2>${opts('settings.sound', [['mix', '음악과 함께', '듣던 음악이 계속 나와요'], ['coach', '코치 우선', '음악이 멈출 수 있어요']], s.sound)}
    <h2>코치의 운동과 건강 이야기</h2>${opts('settings.talk', [['often', '자주', '15초에 한 번쯤'], ['some', '가끔', '40초에 한 번쯤']], s.talk)}
    <h2>톡톡 박자</h2>${opts('settings.beats', [[true, '켜기'], [false, '끄기']], s.beats)}
    ${profileForm()}
    <h2>이미 아는 무게</h2><p class="note" style="margin:0 0 8px">평소 들던 무게를 적으면 첫 무게를 더 정확하게 잡아요.</p>
    ${Object.entries(p.known).filter(([id]) => EX[id]).map(([id, k]) => `<div class="card row"><span><b>${EX[id].name}</b>${weightText(k.w, k.unit)}, ${k.reps}회</span><button type="button" class="link bad" data-act="delKnown" data-val="${id}">지우기</button></div>`).join('')}
    <form id="knownForm"><div class="fields" style="margin-top:10px"><label class="wide">운동<select name="ex">${can.map(id => `<option value="${id}">${EX[id].name}</option>`).join('')}</select></label>
      ${field('무게', 'name="w" type="text" inputmode="decimal"', '')}<label>단위<select name="unit"><option value="kg">kg</option><option value="lb"${p.unit === 'lb' ? ' selected' : ''}>lb</option></select></label>${field('할 수 있는 횟수', 'name="reps" type="text" inputmode="numeric"', '')}</div>
      <p class="note bad" id="knownNote" role="status"></p><button class="main">무게 추가</button></form>
    ${p.without.length ? `<h2>빼 둔 운동</h2>${p.without.filter(id => EX[id]).map(id => `<div class="card row"><b>${EX[id].name}</b><button type="button" class="link" data-act="allow" data-val="${id}">다시 넣기</button></div>`).join('')}` : ''}
    <h2>이 앱에 대해</h2><p class="note">코치 목소리는 AI로 만든 목소리예요. 첫 무게는 추정값이니, 아프거나 어지러우면 바로 멈추세요. 그림의 속도는 코칭용 기본값이에요.</p>
    <button type="button" class="plain bad" data-act="wipe">내 기록 모두 지우기</button>`;
}
function chart(pts, fmt) {
  if (!pts.length) return '<p class="note">아직 그릴 기록이 없어요.</p>';
  if (pts.length === 1) return `<div class="chart"><b>${fmt(pts[0].y)}</b><p class="note">기록이 하나 더 쌓이면 변화가 보여요.</p></div>`;
  const ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), a = pts[0].t, b = pts[pts.length - 1].t;
  const X = t => 8 + (b > a ? (t - a) / (b - a) : .5) * 304, Y = y => 112 - (hi > lo ? (y - lo) / (hi - lo) : .5) * 84, d = t => new Date(t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }), l = pts[pts.length - 1];
  return `<div class="chart"><b>지금 ${fmt(l.y)}</b><svg viewBox="0 0 320 140" role="img" aria-label="처음 ${fmt(pts[0].y)}, 지금 ${fmt(l.y)}"><text x="8" y="14">가장 높을 때 ${fmt(hi)}, 낮을 때 ${fmt(lo)}</text>
    <polyline points="${pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>${pts.length < 25 ? pts.map(p => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5"/>`).join('') : ''}
    <text x="8" y="136">${d(a)}</text><text x="312" y="136" text-anchor="end">${d(b)}</text></svg></div>`;
}
function show(top = false) {
  tabs.hidden = !S.ready;
  view.innerHTML = !S.ready ? welcome() : { today, history, body, settings }[tab]();
  for (const b of tabs.children) if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  if (top) scrollTo(0, 0);
}

/* ---------- actions ---------- */
function setWeight(v) {
  // The weight on the profile page is today's entry on the body page
  const d = day(Date.now()); let e = S.body.find(x => x.date === d);
  if (v == null) return;
  if (e) e.weight = v; else S.body.push(e = { id: newId(), date: d, weight: v });
  queue(S, 'body', e.id, e);
}
const session = () => S.sessions.find(x => x.id === open);
const act = {
  limit(v) { S.profile.limits[v] = !S.profile.limits[v]; saveProfile(); show(); },
  ready() { S.ready = true; saveProfile(); tab = 'today'; show(true); send(); },
  settings() { tab = 'settings'; show(true); },
  async start() {
    if (S.running && !confirm('하던 운동이 남아 있어요. 새로 시작하면 하던 운동은 지금까지 한 만큼만 저장돼요. 새로 시작할까요?')) return;
    // What was just saved counts for the new plan
    if (S.running) { dropRunning(); plan = buildPlan(S.today, ctx()); }
    player.start(plan);
  },
  resume() { player.resume(); },
  drop() { dropRunning(); show(true); send(); },
  open(v) { open = v; show(true); }, close() { open = null; show(true); send(); },
  delSet(v) { const s = session(); if (!s || !confirm('이 세트를 지울까요?')) return; s.sets = s.sets.filter(x => x.id !== v); queue(S, 'session', s.id, s); keep(); show(); },
  delSession(v) { if (!confirm('이 운동 기록을 지울까요? 되돌릴 수 없어요.')) return; S.sessions = S.sessions.filter(x => x.id !== v); queue(S, 'session', v, null); keep(); open = null; show(true); send(); },
  delBody(v) { if (!confirm('이 몸 기록을 지울까요? 되돌릴 수 없어요.')) return; S.body = S.body.filter(x => x.id !== v); queue(S, 'body', v, null); keep(); if (open === v) open = null; show(); send(); },
  delKnown(v) { delete S.profile.known[v]; saveProfile(); show(); send(); },
  allow(v) { S.profile.without = S.profile.without.filter(x => x !== v); saveProfile(); show(); send(); },
  async sync(v, b) { b.textContent = '맞추는 중이에요'; await send(); show(); },
  retry() { location.reload(); },
  async logout(v, b) {
    if (S.outbox.length && !confirm('아직 보내지 못한 기록이 있어요. 같은 계정으로 다시 로그인하면 보낼 수 있어요. 로그아웃할까요?')) return;
    b.disabled = true;
    try {
      if (await signOut(S)) return location.reload();
    } catch (e) {}
    b.disabled = false;
    alert('로그아웃하지 못했어요. 인터넷 연결을 확인해 주세요.');
  },
  async wipe(v, b) {
    if (!confirm('운동 기록과 몸 기록, 내 정보를 모두 지울까요?') || !confirm('정말 지울까요? 되돌릴 수 없어요.')) return;
    b.disabled = true;
    try {
      if (await signOut(S, true)) return location.reload();
    } catch (e) {}
    b.disabled = false;
    alert('기록을 지우지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
};
/* What was done in a session that was never finished still counts */
function dropRunning() {
  const R = S.running; S.running = null;
  const sets = Object.values(R.sets).map(({ asked, ...x }) => x);
  if (sets.length || R.cardio >= 60) addSession({ id: R.id, at: R.at, name: R.plan.name, focus: R.plan.focus, variant: R.plan.variant, minutes: R.plan.minutes, done: false, cardio: Math.round(R.cardio / 60), sets });
  keep();
}
/* Closed without an ending and left for three hours: nobody comes back to that set, so it goes into the records by itself */
let savedNote = '';
function closeOld() {
  const R = S && S.running;
  if (!R || !document.getElementById('player').hidden || Date.now() - (R.last || R.at) < 3 * 3600e3) return;
  const n = S.sessions.length; dropRunning();
  savedNote = S.sessions.length > n ? '지난번에 끝내지 않은 운동을 기록에 저장했어요.' : '';
}
function addSession(s) { S.sessions = S.sessions.filter(x => x.id !== s.id).concat(s); queue(S, 'session', s.id, s); }

view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (!S) return;
  if (b.dataset.set) {
    const v = { true: true, false: false }[b.dataset.val] ?? (b.dataset.set === 'today.minutes' ? +b.dataset.val : b.dataset.val);
    if (b.dataset.set === 'graphBody') { graphBody = v; return show(); }
    const [a, k] = b.dataset.set.split('.'); S[a][k] = v;
    if (a === 'today') keep(); else saveProfile();
    return show();
  }
  if (b.dataset.act) act[b.dataset.act](b.dataset.val, b);
});
view.addEventListener('change', e => {
  const x = e.target, d = x.dataset;
  if (!S) return;
  if (d.actChange === 'graphEx') { graphEx = x.value; return show(); }
  if (d.num) {
    const v = parse(x.value), r = RANGE[d.num], bad = x.value.trim() && (v == null || v < r[0] || v > r[1]);
    x.setCustomValidity(bad ? `${r[0]}에서 ${r[1]} 사이로 적어 주세요.` : ''); if (bad) return x.reportValidity();
    if (d.num === 'weight') setWeight(v); else S.profile[d.num] = v == null ? null : d.num === 'birthYear' ? Math.round(v) : v;
    return saveProfile();
  }
  if (d.cell) {
    const s = session(), r = s && s.sets.find(y => y.id === x.closest('[data-id]').dataset.id); if (!r) return;
    if (d.cell === 'feel') r.feel = x.value; else {
      const v = parse(x.value), max = d.cell === 'w' ? 600 : d.cell === 'hold' ? 600 : 100;
      if (v == null || v <= 0 || v > max) { x.value = r[d.cell]; return; }
      r[d.cell] = d.cell === 'w' ? Math.round(v * 100) / 100 : Math.round(v); x.value = r[d.cell];
      if (d.cell === 'w') x.nextElementSibling.textContent = bothUnits(r.w, r.unit).join(' · ');
    }
    queue(S, 'session', s.id, s); keep();
  }
});
// A tap on a filled field selects the old value, so typing replaces it
view.addEventListener('focusin', e => { if (e.target.closest('#bodyForm') && e.target.type === 'text') e.target.select(); });
view.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'loginForm') return login(e.target);
  if (!S) return;
  const f = new FormData(e.target);
  if (e.target.id === 'bodyForm') {
    // The form starts with the last values, so saving again today changes today's entry instead of adding a copy
    const date = f.get('date'), today = date === day(Date.now()) && S.body.find(y => y.date === date);
    const x = { id: open || (today ? today.id : newId()), date }, note = document.getElementById('bodyNote');
    for (const k in NAMES) { const raw = String(f.get(k)).trim(); if (!raw) continue; const v = parse(raw), r = RANGE[k]; if (v == null || v < r[0] || v > r[1]) { note.textContent = `${NAMES[k][0]}: ${r[0]}에서 ${r[1]} 사이로 적어 주세요.`; return; } x[k] = v; }
    if (!x.date || !Object.keys(NAMES).some(k => x[k] != null)) { note.textContent = '날짜와 숫자를 하나 이상 적어 주세요.'; return; }
    S.body = S.body.filter(y => y.id !== x.id).concat(x); queue(S, 'body', x.id, x); keep(); open = null; show(true); send();
  }
  if (e.target.id === 'knownForm') {
    const w = parse(f.get('w')), reps = parse(f.get('reps'));
    if (!(w > 0 && w <= 600 && reps >= 1 && reps <= 50)) { document.getElementById('knownNote').textContent = '무게와 횟수를 적어 주세요.'; return; }
    S.profile.known[f.get('ex')] = { w, unit: f.get('unit'), reps: Math.round(reps) }; saveProfile(); show(); send();
  }
});
tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; open = null; show(true); });
addEventListener('online', send);
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (S && S.running && player) { closeOld(); if (!S.running) show(true); } send(); });

/* ---------- start ---------- */
/* Records of this member must have arrived once before the app opens; otherwise an empty profile could replace the one in the sheet */
async function enter() {
  if (S.syncedAt) { await startApp(); return send(); }
  const why = await sync(S);
  if (why === 'auth') { forget(); S = null; return loginScreen('다시 로그인해 주세요.'); }
  if (why) {
    tabs.hidden = true;
    view.innerHTML = '<h1>기록을 불러오지 못했어요</h1><p class="lead">인터넷 연결을 확인하고 다시 해 주세요. 로그인은 그대로예요.</p><button type="button" class="main fire" data-act="retry">다시 불러오기</button>';
    return;
  }
  await startApp();
}
async function startApp() {
  try {
    const [exercises, lines, clips, voice] = await Promise.all([json('exercises.json'), json('lines.json'), json('clips.json'), json('voice.json')]);
    EX = exercises; data = { EX, lines, clips, voice };
  } catch (e) { view.innerHTML = '<h1>앱을 불러오지 못했어요</h1><p class="lead">인터넷 연결을 확인하고 다시 열어 주세요.</p>'; return; }
  player = createPlayer({
    S, data, ctx, save: keep, profile: () => queue(S, 'profile', 'me', profileOut(S)),
    done(s) { if (s) { addSession(s); open = s.id; tab = 'history'; } keep(); show(true); send(); }
  });
  closeOld();
  show(true);
  storeOffline();
}
async function storeOffline() {
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; } catch (e) { return; }
    // Counting clips are kept on the phone from the first visit on; the rest is loaded with each session
    const ids = Object.keys(data.voice).filter(id => /^(n-|w-|go$|rest-|ten-|done-|hold-|set-|feel|ramp|next-|kg-|lb-|weight-see|per-hand)/.test(id));
    for (const id of ids) { try { await fetch('voice/' + data.voice[id][0]); } catch (e) { break; } }
  }
}
S = restore();
if (S) enter(); else loginScreen();
