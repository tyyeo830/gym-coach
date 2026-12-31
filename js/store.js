/* Records on the phone, and sending them to the sheet. The phone always saves first; the outbox is sent when possible. */
import { API_URL } from './config.js';
import { toKg } from './plan.js';

const KEY = 'gymcoach.v3.', LOGIN = 'gymcoach.login', USER = 'gymcoach.user';
// The phone stays signed in, so the app opens without a connection and an interrupted workout can go on.
// Each member has a separate device queue.
let session = null;
function remember(s) { session = s; try { if (s) localStorage.setItem(LOGIN, JSON.stringify(s)); else localStorage.removeItem(LOGIN); } catch (e) {} }
export const forget = () => remember(null);
/* The id used last on this phone. The PIN itself is never stored. */
export const lastUser = () => { try { return localStorage.getItem(USER) || ''; } catch (e) { return ''; } };
export const api = { url: API_URL };
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
export const blank = () => ({
  v: 2, ready: false,
  profile: { name: '', experience: '', goal: 'recomp', sex: '', birthYear: null, height: null, cardio: 'treadmill', unit: 'kg', limits: {}, known: {}, units: {}, without: [] },
  settings: { speed: 'normal', sound: 'coach', beats: true, talk: 'often' },
  today: { minutes: 45, feel: 'normal', focus: 'auto' },
  sessions: [], body: [], heard: {}, running: null, member: '', outbox: [], syncedAt: 0
});
function load(member) {
  const d = blank();
  d.member = member;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + member) || 'null');
    if (raw && raw.member === member) for (const k in d) if (raw[k] !== undefined) d[k] = d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) ? { ...d[k], ...raw[k] } : raw[k];
  } catch (e) {}
  return d;
}
export function save(S) { try { localStorage.setItem(KEY + S.member, JSON.stringify(S)); return true; } catch (e) { return false; } }
function wipe(S) { try { localStorage.removeItem(KEY + S.member); } catch (e) {} }

/* The member who is still signed in on this phone, with the records kept here; null when a new sign-in is needed */
export function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(LOGIN) || 'null');
    if (!s || !s.token || !s.userId || !/^[A-Za-z0-9_-]{1,60}$/.test(s.member) || !(s.expires > Date.now())) return null;
    session = s;
    return load(s.member);
  } catch (e) { return null; }
}

/* Session: {id, at, name, focus, variant, minutes, done, cardio, sets: [{id, ex, n, w, unit, reps, goal, hold, feel, ramp}]}
   Body entry: {id, date, weight, fat, muscle, waist, rhr} */

/* The last working weight of every exercise, always worked out from the records, so corrections count too */
export function lifts(sessions) {
  const out = {};
  for (const s of sessions.slice().sort((a, b) => a.at - b.at)) {
    const seen = {};
    for (const x of s.sets) if (x.w != null && !x.ramp) seen[x.ex] = x;
    for (const ex in seen) {
      const x = seen[ex], old = out[ex], kg = toKg(x.w, x.unit), same = old && Math.abs(old.kg - kg) < .01;
      out[ex] = { w: x.w, unit: x.unit, kg, feel: x.feel, missed: x.reps < x.goal, easyRun: x.feel === 'easy' ? (same ? old.easyRun : 0) + 1 : 0, at: s.at };
    }
  }
  return out;
}
/* The newest entry that has a value for `key` */
export const latest = (body, key) => { const b = body.filter(x => x[key] != null).sort((a, c) => a.date < c.date ? 1 : -1)[0]; return b ? b[key] : null; };

/* ---------- sheet ---------- */
export const online = S => !!(session && S && session.member === S.member);
/* type: session | body | profile; data null means deleted. A newer change of the same record replaces the waiting one. */
export function queue(S, type, id, data) {
  if (!online(S)) return;
  S.outbox = S.outbox.filter(o => !(o.type === type && o.id === id));
  S.outbox.push({ n: newId(), type, id, data: data === null ? null : JSON.parse(JSON.stringify(data)) });
}
export const profileOut = S => ({ ...S.profile, settings: S.settings });
async function call(body) {
  if (!api.url) throw new Error("Missing endpoint");
  // text/plain keeps the request simple: the browser then sends no preflight, which Apps Script cannot answer
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  try {
    const r = await fetch(api.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: stop.signal });
    return await r.json();
  } finally { clearTimeout(timer); }
}
/* Gives {S}, or {error}: auth (wrong id or PIN) | new (no PIN chosen yet) | weak | locked | busy | error */
export async function signIn(userId, pin, create) {
  if (session) throw new Error('Already signed in');
  const a = await call({ action: 'login', userId, pin, create, consent: true });
  if (!a.ok) return { error: ['auth', 'busy', 'locked', 'new', 'weak'].includes(a.error) ? a.error : 'error' };
  if (typeof a.member !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(a.member) || !a.token || !(a.expires > Date.now())) return { error: 'error' };
  try { localStorage.setItem(USER, userId); } catch (e) {}
  remember({ userId, token: a.token, member: a.member, expires: a.expires });
  const S = load(a.member);
  S.profile.name = a.name;
  save(S);
  return { S };
}

function authenticated(S, action, changes) {
  if (!online(S) || Date.now() >= session.expires) return { ok: false, error: 'auth' };
  return call({ action, userId: session.userId, token: session.token, changes });
}

export async function signOut(S, erase = false) {
  if (!online(S)) return false;
  const a = await authenticated(S, erase ? 'erase' : 'logout');
  if (!a.ok && (erase || a.error !== 'auth')) return false;
  forget();
  if (erase) wipe(S);
  return true;
}

let busy = null;
/* Sends what is waiting, then takes over the sheet's records; changes made meanwhile stay on top.
   Resolves to '' or a reason: offline | auth | busy | error */
export function sync(S) {
  if (!online(S)) return Promise.resolve('auth');
  return busy || (busy = (async () => {
    try {
      const sent = S.outbox.slice(), a = await authenticated(S, 'sync', sent.map(({ type, id, data }) => ({ type, id, data })));
      if (!a || !a.ok) return a && ['auth', 'busy'].includes(a.error) ? a.error : 'error';
      if (!online(S) || a.member !== S.member) return 'auth';
      if (a.expires > session.expires) remember({ ...session, expires: a.expires });
      const gone = new Set(sent.map(o => o.n));
      S.outbox = S.outbox.filter(o => !gone.has(o.n));
      const merge = (list, type) => {
        const map = new Map(list.map(x => [x.id, x]));
        for (const o of S.outbox) if (o.type === type) { if (o.data) map.set(o.id, o.data); else map.delete(o.id); }
        return [...map.values()];
      };
      S.sessions = merge(a.sessions || [], 'session'); S.body = merge(a.body || [], 'body');
      if (a.profile && !S.outbox.some(o => o.type === 'profile')) {
        const { settings, name, ready, ...p } = a.profile;
        Object.assign(S.profile, p); Object.assign(S.settings, settings || {});
      }
      // A profile the owner prepared in the sheet only fills in the first questions
      if (a.profile && a.profile.ready) S.ready = true;
      S.syncedAt = Date.now(); save(S);
      return '';
    } catch (e) { return 'offline'; } finally { busy = null; }
  })());
}

