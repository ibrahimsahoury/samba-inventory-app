/* Samba Inventory: the public part of the app.
 *
 * The web address (and the Android app) holds only this: the login screen. The program itself is kept in the
 * database and only a logged-in, active employee can fetch it. After a login it is fetched, kept on the device (so
 * the app opens at once next time, also without internet) and run. A newer version is fetched when the app opens
 * with internet. Logging out removes the program from the device.
 */
(function () {
'use strict';
const CFG = window.SAMBA_CFG || {};
const FACTORY = 'مصنع سامبا للصناعات البلاستيكية';
// the owner's «forgot PIN» email link opens the app with a one-time login in the address
const RECOVERY = /type=recovery/.test(location.hash);
const LINK_BAD = /error_code=|error=access_denied/.test(location.hash);
const sb = window.supabase.createClient(CFG.url, CFG.key, {
  auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'samba-inv-auth'},
  realtime: {params: {eventsPerSecond: 100}}
});
window.SAMBA_SB = sb;   // the program uses this same connection (one login per page)

const $ = s => document.querySelector(s);
// what can be typed in a box, as in every box of the program (fieldRule / fieldHint in app/src/app.js): Arabic-Indic
// digits become 0-9 at once, typed, pasted or put there by the browser (the acceptance test of 2026-11-25, item A2:
// they were refused with «الأرقام بالإنجليزي بس», so a PIN typed with an Arabic keyboard lost its digits); «٫» and «٬»
// become «.» and «,». The login PIN keeps every other character: the owner's first password was set in Supabase and may
// have letters (a digits PIN is chosen right after such a login). «اختار رقمك السري» keeps digits only, the login name
// English letters, digits, «.» «_» «-»; anything else is kept out with the hint.
const toEn = v => String(v ?? '').replace(/[\u0660-\u0669\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x6F0 ? 0x6F0 : 0x660)))
  .replace(/\u066B/g, '.').replace(/\u066C/g, ',');
const RULES = {
  user: {re: /[A-Za-z0-9._-]/, msg: 'أحرف وأرقام إنجليزية، و«.» «_» «-» بس', lower: true},
  pin: {},
  digits: {re: /[0-9]/, msg: 'الرقم السري أرقام بس'}
};
function fieldHint(t, msg) {
  let h = document.getElementById('fhint');
  if (!h) { h = document.createElement('div'); h.id = 'fhint'; h.setAttribute('role', 'status'); document.body.appendChild(h); }
  const b = t.getBoundingClientRect(); h.textContent = msg; h.hidden = false;
  h.style.top = Math.max(4, Math.min(innerHeight - h.offsetHeight - 4, b.bottom + 4)) + 'px'; h.style.right = Math.max(8, innerWidth - b.right) + 'px';
  clearTimeout(h._t); h._t = setTimeout(() => { h.hidden = true; }, 6000);
}
// The owner's limits of 2026-11-26 (as every box of the program: app.js «what a box takes, at most»): each box of this
// screen has a maxlength (a login name 20, a PIN chosen here 12, the login PIN 72: the owner's first password, the
// most the login service takes; the owner's e-mail 254, the most an address has). A paste past it is cut to it (by the
// browser) and the box says so, «انقصّ الكلام لـ 20 حرف»; a key typed at the limit says the limit.
const nForm = (n, f) => n === 1 ? f[0] : n === 2 ? f[1] : n <= 10 ? n + ' ' + f[2] : n.toLocaleString('en-US') + ' ' + f[3];
function guard(t, r) {
  if (!t) return;
  const clean = v => { const s = toEn(v), out = r.re ? [...s].filter(c => r.re.test(c)).join('') : s; return {out: r.lower ? out.toLowerCase() : out, bad: out !== s}; };
  // its limit in digits for a PIN of digits, else in characters (the login PIN may have letters)
  const limN = n => r === RULES.digits ? nForm(n, ['رقم واحد', 'رقمين', 'أرقام', 'رقم']) : nForm(n, ['حرف واحد', 'حرفين', 'حروف', 'حرف']);
  const room = add => { let a = 0, b = 0; try { a = t.selectionStart || 0; b = t.selectionEnd || 0; } catch (e) {} return t.value.length - Math.abs(b - a) + add.length <= t.maxLength; };
  t.addEventListener('beforeinput', e => {
    if (e.isComposing || !(t.maxLength > 0) || e.inputType !== 'insertText') return;
    if (!room(String(e.data || ''))) fieldHint(t, `هون ${limN(t.maxLength)} بالكتير.`);
  });
  const fix = () => {
    const v = t.value, c = clean(v); if (c.out === v) return;
    let p = null; try { p = t.selectionStart; } catch (e) {}
    t.value = c.out;
    if (p != null) { const q = Math.min(c.out.length, clean(v.slice(0, p)).out.length); try { t.setSelectionRange(q, q); } catch (e) {} }
    if (c.bad) fieldHint(t, r.msg);
  };
  // a keyboard composing a word: the box is left alone until the word ends (changing it meanwhile breaks the typing)
  t.addEventListener('input', e => { if (!e.isComposing) fix(); });
  t.addEventListener('compositionend', fix);
  t.addEventListener('paste', e => {
    const tx = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (tx && clean(tx).bad) { e.preventDefault(); fieldHint(t, 'ما انلصق: ' + r.msg); }
    else if (tx && t.maxLength > 0 && !room(tx.replace(/[\r\n]/g, ''))) fieldHint(t, (t.type === 'password' || t.hasAttribute('data-pin') ? 'انقصّ الرقم السري لـ ' : 'انقصّ الكلام لـ ') + limN(t.maxLength));
  });
}
// ---------- the eye on a PIN box (the owner's request of 2026-11-29) ----------
// Every box a PIN is typed in gets an eye at its right end. The PIN is hidden as before; a press on the eye shows the
// digits, another hides them; shown digits hide again when the box's form is sent and when the page goes to the
// background. A box shown is still a PIN's («data-pin»: its rules and limits stay, app.js fieldRule). The same code is in
// app/src/loader.js (the login screen and «اختار رقمك السري») and app/src/app.js (every PIN box of the program): a box
// one of them has done («data-eye») is left by the other.
const PIN_EYE = {
  on: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  off: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'
};
function pinEyeSet(i, show) {
  const b = i.parentNode && i.parentNode.querySelector('.pineye');
  i.type = show ? 'text' : 'password';
  if (!b) return;
  b.innerHTML = show ? PIN_EYE.off : PIN_EYE.on;
  b.setAttribute('aria-label', show ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'); b.setAttribute('aria-pressed', String(!!show));
}
function pinEye() {
  if (!document.getElementById('samba-pineye-css')) document.head.insertAdjacentHTML('beforeend', `<style id="samba-pineye-css">
  .pinw{position:relative;display:block;width:100%;min-width:0}
  .pinw>input[data-eye]{width:100%;padding-right:48px}
  .pineye{position:absolute;top:0;bottom:0;right:0;width:46px;min-width:0;min-height:0;margin:0;padding:0;display:flex;align-items:center;justify-content:center;background:none;border:0;border-radius:8px;box-shadow:none;color:var(--muted,#52636b);cursor:pointer}
  .pineye:disabled{opacity:.45;cursor:default}
  .pineye:focus-visible{outline:2px solid var(--accent,#0d6b78);outline-offset:-3px}</style>`);
  for (const i of document.querySelectorAll('input[type="password"]:not([data-eye])')) {
    i.setAttribute('data-eye', '1'); i.setAttribute('data-pin', '');
    const had = document.activeElement === i, w = document.createElement('span'), b = document.createElement('button');
    w.className = 'pinw'; i.parentNode.insertBefore(w, i); w.appendChild(i);
    b.type = 'button'; b.className = 'pineye'; b.disabled = i.disabled; w.appendChild(b);
    pinEyeSet(i, false);
    b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      pinEyeSet(i, i.type === 'password');
      try { i.focus({preventScroll: true}); const n = i.value.length; i.setSelectionRange(n, n); } catch (_) {}
    });
    if (had) { try { i.focus({preventScroll: true}); } catch (_) {} }
  }
}
const pinEyeHide = () => document.querySelectorAll('input[data-eye][type="text"]').forEach(i => pinEyeSet(i, false));
if (!window.__pinEye) {
  window.__pinEye = true;
  new MutationObserver(pinEye).observe(document.documentElement, {childList: true, subtree: true});
  document.addEventListener('submit', pinEyeHide, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pinEyeHide(); });
}
pinEye();
const isNet = e => !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || /Failed to fetch|NetworkError|Load failed|fetch failed|network|timeout/i.test(String(e.message || e)));
const LS = {get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }};
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// ---------- the program kept on the device (IndexedDB) ----------
const DB = (() => {
  let p;
  const db = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('samba-inventory-app', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('b');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = (mode, f) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction('b', mode), q = f(t.objectStore('b'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  return {get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k))};
})();

// ---------- running the program ----------
let started = false;
function run(b) {
  if (started) return; started = true;
  LOADER.version = b.version;
  // the bundle's parts, in the order of app/full (build.py): sync.js, the reference's script, import.js, app.js
  const names = ['samba-sync.js', 'samba-main.js', 'samba-import.js', 'samba-app.js'];
  b.parts.forEach((code, i) => {
    const s = document.createElement('script');
    s.textContent = code + '\n//# sourceURL=' + (names[i] || ('samba-part' + i + '.js'));
    document.body.appendChild(s);
  });
}
async function fetchBundle() {
  const {data, error} = await sb.rpc('app_bundle');
  if (error) throw error;
  if (!data || !Array.isArray(data.parts)) return null;
  await DB.set('bundle', data).catch(() => {});
  return data;
}

// ---------- the login screen (the reference's, as it looks there) ----------
// Logging in goes through the Edge Function "login" (the 2026-11-24 review item 19, the owner's decision of 2026-11-25):
// the login name and the PIN in, a session out, never an address (public.login_email, which gave anyone any login's
// address, the owner's real e-mail among them, is gone). The server counts wrong PINs per account: the fifth in a row
// locks it for 5 minutes, «محاولات كتير غلط. استنى 5 دقايق (4:59)» counting down, the typed name kept in its box and the
// boxes free (acctLock). That lock is the main one. This page's own lock is the fallback, for five wrong tries here that
// no account's lock answered (names with no account, or different accounts): after 5 wrong PINs the screen was drawn
// again with the name box empty, and «استنى نص دقيقة» never changed (the acceptance test of 2026-11-25, Q3-10): the name
// typed stays, the boxes wait, and the time left counts down, «جرّب بعد 25 ثانية» (lockUntil). lockTick counts both down.
let fails = 0, lockUntil = 0, busy = false, keepName = '', lockT = null, acctLock = null;   // acctLock: {user, until, note}
const escH = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
// this page's own lock: the seconds left
function devLockMsg() {
  const n = Math.max(1, Math.ceil((lockUntil - Date.now()) / 1000));
  return 'محاولات كتير غلط. جرّب بعد ' + (n === 1 ? 'ثانية' : n === 2 ? 'ثانيتين' : n <= 10 ? n + ' ثواني' : n + ' ثانية') + '.';
}
// the account's lock: the minutes and seconds left
const acctLockMsg = sec => {
  const s = Math.max(1, Math.ceil(sec)), m = Math.ceil(s / 60);
  return 'محاولات كتير غلط. استنى ' + (m <= 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m + ' دقايق') + ` (${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}) وجرّب مرة تانية.`;
};
// «نسيت رقمك السري» asked and not answered yet (the 2026-11-24 review item 26): said with a wrong PIN or a lock too
const PINWAIT = 'طلبك وصل للإدارة ومستني موافقتها.';
// every second while a lock lasts: its line under the form; when this page's own ends, the form is free again with the
// focus on the PIN; when the account's ends, «هلأ فيك تجرّب مرة تانية.»
function lockTick() {
  clearInterval(lockT); lockT = null;
  const end = () => { clearInterval(lockT); lockT = null; };
  const tick = () => {
    if (started) return end();
    const f = $('#loginForm'), e = f && f.querySelector('#formErr');
    if (lockUntil) {
      if (Date.now() < lockUntil) { if (e) e.textContent = devLockMsg(); return; }
      lockUntil = 0;
      if (f && $('#lg_user') && $('#lg_user').disabled) { showLogin(); const p = $('#lg_pin'); if (p) p.focus(); }
      if (!acctLock) end();
      return;
    }
    if (!acctLock) return end();
    const left = (acctLock.until - Date.now()) / 1000;
    if (left <= 0) { acctLock = null; end(); if (e) { e.textContent = 'هلأ فيك تجرّب مرة تانية.'; e.hidden = false; } return; }
    if (e) { e.textContent = acctLockMsg(left) + (acctLock.note ? ' ' + PINWAIT : ''); e.hidden = false; }
  };
  lockT = setInterval(tick, 1000);
  if (!lockUntil) tick();   // (this page's own lock's first line is loginHTML's)
}
// the account's lock, from the login's answer
function showLock(user, sec, note) { acctLock = {user, until: Date.now() + sec * 1000, note: !!note}; lockTick(); }
// this page's own lock: the form is drawn again waiting, the typed name kept
function deviceLock() { fails = 0; lockUntil = Date.now() + 30000; keepName = $('#lg_user').value; showLogin(); lockTick(); }
// the function's answer: {session}, or {error, wait}; no internet throws
async function callLogin(login, pin) {
  const r = await sb.functions.invoke('login', {body: {login, pin}});
  if (!r.error) return r.data || {};
  if (r.error.name === 'FunctionsFetchError' || isNet(r.error)) throw r.error;
  let j = null; try { j = await r.error.context.json(); } catch (e) {}
  return j && typeof j.error === 'string' ? j : {error: 'failed'};
}
function loginHTML(msg) {
  const lock = lockUntil && Date.now() < lockUntil, year = LS.get('samba-inv-year') || 2026;
  const m = lock ? devLockMsg() : (msg || '');
  return `<div class="login"><div class="panel lbox"><div class="brand"><b>Samba Inventory</b><span class="muted small">${FACTORY} · الجرد السنوي ${year}</span></div>
  <h1>تسجيل الدخول</h1><form id="loginForm" autocomplete="on"><label>اسم الدخول<input id="lg_user" dir="ltr" data-user maxlength="20" autocomplete="username" autocapitalize="off" spellcheck="false" value="${escH(keepName)}" ${lock ? 'disabled' : ''}></label>
  <label>الرقم السري<input id="lg_pin" type="password" inputmode="numeric" data-keep0 dir="ltr" maxlength="72" autocomplete="current-password" ${lock ? 'disabled' : ''}></label>
  <div id="formErr" class="err" ${m ? '' : 'hidden'}>${m}</div><button class="btn primary big" ${lock ? 'disabled' : ''}>دخول</button></form>
  <p class="hint"><a href="#" id="lg_forgot">نسيت رقمك السري؟</a></p></div></div>`;
}
function showLogin(msg) {
  if (started) return;
  $('#app').innerHTML = loginHTML(msg);
  const f = $('#loginForm'); f.addEventListener('submit', onLogin);
  guard($('#lg_pin'), RULES.pin); guard($('#lg_user'), RULES.user);
  const u = $('#lg_user'); if (u && !u.disabled && !('ontouchstart' in window)) u.focus();
  $('#lg_forgot').addEventListener('click', e => { e.preventDefault(); showForgot(); });
}
// employees get a new PIN from management; the owner gets an email link (only the owner's account has a real email)
function showForgot(msg, ok) {
  if (started) return;
  const u0 = ((document.getElementById('lg_user') || document.getElementById('fg_user') || {}).value || '').trim();
  const esc = v => String(v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  $('#app').innerHTML = `<div class="login"><div class="panel lbox"><div class="brand"><b>Samba Inventory</b><span class="muted small">${FACTORY}</span></div>
  <h1>نسيت رقمك السري؟</h1>
  ${ok ? `<div class="okbox small">${msg}</div>` : ''}<div id="formErr" class="err" ${msg && !ok ? '' : 'hidden'}>${msg && !ok ? msg : ''}</div>
  <form id="fgEmp"><p class="muted" style="margin:0 0 6px"><b>إذا إنت موظف:</b> اكتب اسم الدخول، وبيوصل طلبك للإدارة، وهي بتعطيك رقم سري جديد.</p>
  <label>اسم الدخول<input id="fg_user" dir="ltr" maxlength="20" autocomplete="username" autocapitalize="off" spellcheck="false" value="${esc(u0)}"></label>
  <button class="btn primary big">ابعت الطلب للإدارة</button></form>
  <form id="fgOwner" style="margin-top:16px"><p class="muted" style="margin:0 0 6px"><b>إذا إنت المالك:</b> اكتب إيميلك، وبيوصلك عليه رابط بتختار منه رقم سري جديد.</p>
  <label>الإيميل<input id="fg_mail" type="email" dir="ltr" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false"></label>
  <button class="btn big">ابعتلي الرابط</button></form>
  <p class="hint"><a href="#" id="fg_back">رجوع لتسجيل الدخول</a></p></div></div>`;
  const hold = on => { busy = on; document.querySelectorAll('#app input, #app button').forEach(x => { x.disabled = on; }); };
  $('#fg_back').addEventListener('click', e => { e.preventDefault(); showLogin(); });
  // an employee: a request to management (public.pin_forgot); a login name with no account gets a request sent's answer.
  // Capped per login name and per device on the server (the 2026-11-24 review item 26): a request of his already
  // waiting is said so, and past the day's caps nothing is sent
  $('#fgEmp').addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    const un = toEn($('#fg_user').value).trim().toLowerCase();
    if (!un) return err('اكتب اسم الدخول.');
    hold(true);
    // rpc() gives a PostgREST builder: it has then(), not catch()
    const r = await sb.rpc('pin_forgot', {login: un, device: deviceId()}).then(x => x, x => ({error: x}));
    busy = false;
    if (r.error) return showForgot(isNet(r.error) ? 'ما في اتصال بالإنترنت. جرّب كمان مرة.' : 'ما انبعت الطلب. جرّب كمان مرة.');
    // («الإدارة» feminine in both sentences: «…ومستني موافقتها. لما يعطيك…» mixed them; the retest of 2026-11-27, Q7)
    if (r.data === 'waiting') return showForgot(PINWAIT + ' لما تعطيك الإدارة رقم سري جديد بتدخل فيه.', true);
    if (r.data === 'limit') return showForgot('انبعتت طلبات كتير اليوم. راجع الإدارة مباشرة.');
    showForgot('وصل طلبك للإدارة. هي بتعطيك رقم سري جديد، وبتدخل فيه.', true);
  });
  // the owner: the email link (Supabase)
  $('#fgOwner').addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    const em = $('#fg_mail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return err('اكتب إيميلك كامل وصح.');
    hold(true);
    const r = await sb.auth.resetPasswordForEmail(em, {redirectTo: location.origin + location.pathname}).catch(x => ({error: x}));
    busy = false;
    if (r.error) return showForgot(isNet(r.error) ? 'ما في اتصال بالإنترنت. جرّب كمان مرة.' : r.error.status === 429 ? 'انبعت رابط من شوي. استنى شوي وجرّب كمان مرة.' : 'ما زبط الإرسال: ' + String(r.error.message || r.error));
    showForgot('إذا هاد إيميل المالك، وصلك هلأ رابط عليه. افتحه، وبيفتح البرنامج على شاشة بتختار فيها رقمك السري الجديد. إذا ما لقيته، شوف بالـ Junk أو Spam.', true);
  });
  guard($('#fg_user'), RULES.user); guard($('#fg_mail'), RULES.pin);
  $('#fg_user').focus();
}
function err(m) { const e = $('#formErr'); if (e) { e.textContent = m; e.hidden = false; } }
// this device's own random id, for the server's cap of «نسيت رقمك السري» requests per device (item 26)
function deviceId() {
  let d = null; try { d = localStorage.getItem('samba-inv-dev'); } catch (e) {}
  if (!d || !/^[A-Za-z0-9_-]{8,64}$/.test(d)) {
    d = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('samba-inv-dev', d); } catch (e) {}
  }
  return d;
}
// a red line under the form goes as soon as he types again (the acceptance test of 2026-11-25, Q2-11); a lock's stays
document.addEventListener('input', () => {
  if (started || (lockUntil && Date.now() < lockUntil) || acctLock) return;
  const e = $('#formErr'); if (e && !e.hidden) e.hidden = true;
}, true);
function setBusy(on, label) {
  busy = on; const f = $('#loginForm'); if (!f) return;
  f.querySelectorAll('input,button').forEach(x => { x.disabled = on; });
  const b = f.querySelector('button.primary'); if (b) b.textContent = on ? (label || 'عم يفوت…') : 'دخول';
}
async function onLogin(e) {
  e.preventDefault();
  if (busy || started) return;
  // (what the browser filled in is converted as typing would have it)
  const un = toEn($('#lg_user').value).trim().toLowerCase(), pin = toEn($('#lg_pin').value).trim();
  if (!un) return err('اكتب اسم الدخول.');
  if (!pin) return err('اكتب الرقم السري.');
  if (lockUntil && Date.now() < lockUntil) return;
  // (a locked account is asked about again: the server answers with the time left, its own)
  if (acctLock) { acctLock = null; clearInterval(lockT); lockT = null; }
  setBusy(true);
  try {
    const r = await callLogin(un, pin);
    if (!r.session) {
      setBusy(false);
      if (r.error === 'locked') { $('#lg_pin').value = ''; return showLock(un, Number(r.wait) || 300, r.waiting); }
      if (r.error === 'stopped') return err('هذا الحساب موقوف. راجع الإدارة.');
      if (r.error === 'limit') return err('محاولات كتير. استنى شوي وجرّب مرة تانية.');
      if (r.error !== 'bad' && r.error !== 'nouser') return err('ما زبط الدخول. جرّب كمان مرة.');
      // (the server wrote the failed try in the audit log)
      if (++fails >= 5) return deviceLock();
      return err(r.error === 'nouser' ? 'ما إلك حساب بهالاسم. تأكد من اسم الدخول أو راجع الإدارة.' : 'اسم الدخول أو الرقم السري غلط.' + (r.waiting ? ' ' + PINWAIT : ''));
    }
    const s = await sb.auth.setSession({access_token: r.session.access_token, refresh_token: r.session.refresh_token});
    if (s.error) throw s.error;
    const w = await sb.rpc('whoami');
    if (w.error) throw w.error;
    if (!w.data) { await sb.auth.signOut({scope: 'local'}).catch(() => {}); setBusy(false); return err('هذا الحساب موقوف. راجع الإدارة.'); }
    fails = 0; acctLock = null;
    // in the app a PIN is English digits only (6 to 12); a first password set outside the app (the owner's, in
    // Supabase) may have letters: then a PIN is chosen now, before the program opens
    if (!/^\d{6,12}$/.test(pin)) { setBusy(false); return showNewPin(); }
    await openProgram();
  } catch (x) {
    setBusy(false);
    err(isNet(x) || /timeout/.test(String(x && x.message)) ? 'ما في اتصال بالإنترنت. أول دخول على هالجهاز بدّه إنترنت.' : 'ما زبط الدخول. جرّب كمان مرة.');
  }
}

async function openProgram() {
  setBusy(true, 'عم ينزّل البرنامج…');
  try {
    const b = await fetchBundle();
    if (!b) { setBusy(false); return err('البرنامج مش جاهز على السيرفر لسا. جرّب بعد شوي.'); }
    LOADER.justLoggedIn = true; run(b);
  } catch (x) { setBusy(false); err(isNet(x) ? 'ما في اتصال بالإنترنت. جرّب كمان مرة.' : 'ما زبط تنزيل البرنامج. جرّب كمان مرة.'); }
}
function showNewPin(msg, why) {
  const intro = why === 'recovery' ? 'فتحت رابط «نسيت رقمك السري». اختار رقمك السري الجديد: أرقام بس، من 6 لـ 12 رقم. ومن هلأ ورايح بتدخل فيه.'
    : 'كلمة السر الي دخلت فيها فيها أحرف. بالبرنامج الرقم السري أرقام بس، من 6 لـ 12 رقم. اختار رقمك الجديد، ومن هلأ ورايح بتدخل فيه.';
  $('#app').innerHTML = `<div class="login"><div class="panel lbox"><div class="brand"><b>Samba Inventory</b><span class="muted small">${FACTORY}</span></div>
  <h1>اختار رقمك السري</h1><p class="muted small" style="margin:0 0 10px">${intro}</p>
  <form id="loginForm"><label>الرقم السري الجديد<input id="np_1" type="password" inputmode="numeric" dir="ltr" maxlength="12" autocomplete="new-password"></label>
  <label>أعد كتابة الرقم الجديد<input id="np_2" type="password" inputmode="numeric" dir="ltr" maxlength="12" autocomplete="new-password"></label>
  <div id="formErr" class="err" ${msg ? '' : 'hidden'}>${msg || ''}</div><button class="btn primary big">حفظ الرقم والدخول</button></form></div></div>`;
  ['np_1', 'np_2'].forEach(id => guard($('#' + id), RULES.digits));
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    const a = toEn($('#np_1').value).trim(), b2 = toEn($('#np_2').value).trim();
    if (!/^\d{6,12}$/.test(a)) return err('الرقم السري أرقام بس، من 6 لـ 12 رقم.');
    if (a !== b2) return err('الرقم الجديد والتأكيد مش متطابقين.');
    setBusy(true, 'عم يحفظ…');
    const r = await sb.auth.updateUser({password: a}).catch(x => ({error: x}));
    if (r.error) { setBusy(false); return err(isNet(r.error) ? 'ما في اتصال بالإنترنت. جرّب كمان مرة.' : 'ما انحفظ الرقم: ' + String(r.error.message || r.error)); }
    LOADER.pinChanged = true;
    await openProgram();
  });
  $('#np_1').focus();
}

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.Capacitor) navigator.serviceWorker.register('sw.js').catch(() => {});
  const cached = await DB.get('bundle').catch(() => null);
  let ses = null, netErr = false;
  try { const r = await sb.auth.getSession(); ses = r.data && r.data.session; if (r.error && isNet(r.error)) netErr = true; } catch (e) { netErr = true; }
  const last = LS.get('samba-inv-last');
  if (RECOVERY || LINK_BAD) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  if (RECOVERY && ses) return showNewPin('', 'recovery');
  if ((RECOVERY || LINK_BAD) && !ses) { if (cached) await DB.del('bundle').catch(() => {}); return showLogin('الرابط انتهى أو انستعمل قبل. اطلب رابط جديد من «نسيت رقمك السري؟».'); }
  if (!ses) {
    // without internet the login can't be checked: the person did not log out, so carry on with what is on the device
    if (cached && last && (netErr || navigator.onLine === false)) return run(cached);
    if (cached) await DB.del('bundle').catch(() => {});
    // the program closed itself because the account was stopped meanwhile (app.js realStopped; the acceptance test of
    // 2026-11-25, Q3-06): «حسابك انوقف. راجع المدير.»
    let bye = ''; try { bye = sessionStorage.getItem('samba-inv-bye') || ''; sessionStorage.removeItem('samba-inv-bye'); } catch (e) {}
    return showLogin(bye);
  }
  if (navigator.onLine !== false) {
    try {
      const v = await timeout(sb.rpc('app_version'), 8000);
      if (v && !v.error) {
        if (v.data && (!cached || cached.version !== v.data)) { const b = await fetchBundle(); if (b) return run(b); }
        if (!v.data) {
          const w = await sb.rpc('whoami');
          if (!w.error && !w.data) { await sb.auth.signOut({scope: 'local'}).catch(() => {}); await DB.del('bundle').catch(() => {}); return showLogin('هذا الحساب موقوف. راجع الإدارة.'); }
        }
      }
    } catch (e) {}
  }
  if (cached) return run(cached);
  showLogin(navigator.onLine === false ? 'ما في اتصال بالإنترنت. أول دخول على هالجهاز بدّه إنترنت.' : '');
}

const LOADER = window.LOADER = {
  version: null,
  justLoggedIn: false,
  pinChanged: false,
  // the program calls this after logging out (or when the login ended): it leaves the device and the login screen comes back
  async signedOut() {
    try { await DB.del('bundle'); } catch (e) {}
    try { await sb.auth.signOut({scope: 'local'}); } catch (e) {}
    // (the stored session too, whatever signOut did: one the server ended is kept by the auth library, and the reload
    // would open it again, in a loop; the acceptance test of 2026-11-26, after V3)
    for (const k of ['samba-inv-auth', 'samba-inv-auth-code-verifier', 'samba-inv-auth-user']) { try { localStorage.removeItem(k); } catch (e) {} }
    location.reload();
  }
};
start();
})();
