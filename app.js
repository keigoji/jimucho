/* 寺務帳 — 檀家・故人・年忌・予定管理（データは端末内に保存） */
'use strict';
{
// ============================================================ 基本ユーティリティ
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const rid = () => { const a = 'abcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(8)); for (const b of r) s += a[b % 36]; return s; };
const clone = o => JSON.parse(JSON.stringify(o));
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => isoOf(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return isoOf(d); };
const lastDay = (y, m) => new Date(y, m, 0).getDate(); // m: 1-12
const validYMD = (y, m, d) => { if (!(y > 0 && m >= 1 && m <= 12 && d >= 1)) return false; return d <= lastDay(y, m); };
const ymdISO = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
const WD = ['日', '月', '火', '水', '木', '金', '土'];

// ひらがな化・検索用正規化
const toHira = s => String(s ?? '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const norm = s => toHira(String(s ?? '').normalize('NFKC').toLowerCase()).replace(/[\s\-‐ー－―]/g, '');
const cmpKana = (a, b) => (a || '').localeCompare(b || '', 'ja');

// ============================================================ 和暦
const ERAS = [
  { n: '令和', a: 'R', s: '2019-05-01' },
  { n: '平成', a: 'H', s: '1989-01-08' },
  { n: '昭和', a: 'S', s: '1926-12-25' },
  { n: '大正', a: 'T', s: '1912-07-30' },
  { n: '明治', a: 'M', s: '1868-01-25' },
];
const eraOf = iso => ERAS.find(e => iso >= e.s) || null;
const eraYear = (iso) => { const e = eraOf(iso); if (!e) return null; const y = +iso.slice(0, 4) - +e.s.slice(0, 4) + 1; return { e, y }; };
const yStr = y => y === 1 ? '元' : String(y);
// 年のみ（年忌の年見出し用）：その年の12月31日時点の元号
const warekiYear = (y) => { const w = eraYear(`${y}-12-31`); return w ? `${w.e.n}${yStr(w.y)}年` : ''; };

let S; // state
const order = () => (S && S.settings.order) || 'wa';
function both(wa, sei) { // 和暦(西暦) / 西暦(和暦)
  if (!wa) return sei;
  return order() === 'wa' ? `${wa}(${sei})` : `${sei}(${wa})`;
}
function fmtDate(iso, opt = {}) {
  if (!iso) return '';
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  const w = eraYear(iso);
  const md = `${m}月${d}日`;
  const wd = opt.wd ? `（${WD[parseISO(iso).getDay()]}）` : '';
  if (!w) return `${y}年${md}${wd}`;
  return order() === 'wa' ? `${w.e.n}${yStr(w.y)}年(${y}年)${md}${wd}` : `${y}年(${w.e.n}${yStr(w.y)}年)${md}${wd}`;
}
const fmtYM = (y, m) => { const w = eraYear(ymdISO(y, m, 1)); return (w ? both(`${w.e.n}${yStr(w.y)}年`, `${y}年`) : `${y}年`) + `${m}月`; };
const fmtYear = y => both(warekiYear(y), `${y}年`);
const slash = iso => iso ? iso.replace(/-/g, '/') : '';

// 和暦/西暦の文字列を解釈（インポート・入力補助用）
function parseDateText(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return isoOf(v);
  if (typeof v === 'number') { // Excel シリアル値
    if (v > 59) { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
    return null;
  }
  let s = String(v).normalize('NFKC').trim().replace(/\s/g, '');
  let m = s.match(/^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/);
  if (m) { const [y, mo, d] = [+m[1], +m[2], +m[3]]; return validYMD(y, mo, d) ? ymdISO(y, mo, d) : null; }
  m = s.match(/^(令和|平成|昭和|大正|明治|[RHSTMrhstm])(元|\d{1,2})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/);
  if (m) {
    const e = ERAS.find(x => x.n === m[1] || x.a === m[1].toUpperCase());
    const y = +e.s.slice(0, 4) + (m[2] === '元' ? 1 : +m[2]) - 1;
    return validYMD(y, +m[3], +m[4]) ? ymdISO(y, +m[3], +m[4]) : null;
  }
  return null;
}

// ============================================================ 年忌
const NENKI = [
  [1, '一周忌', 1], [3, '三回忌', 2], [7, '七回忌', 6], [13, '十三回忌', 12], [17, '十七回忌', 16],
  [23, '二十三回忌', 22], [25, '二十五回忌', 24], [27, '二十七回忌', 26], [33, '三十三回忌', 32],
  [37, '三十七回忌', 36], [50, '五十回忌', 49], [100, '百回忌', 99],
].map(([n, label, off]) => ({ n, label, off }));
function nenkiList(k) {
  if (!k.death) return [];
  const y = +k.death.slice(0, 4), m = +k.death.slice(5, 7), d = +k.death.slice(8, 10);
  return NENKI.filter(x => S.settings.nenki.includes(x.n)).map(x => {
    const yy = y + x.off; const dd = Math.min(d, lastDay(yy, m));
    return { ...x, date: ymdISO(yy, m, dd), year: yy };
  });
}
const nextNenki = k => { const t = todayISO(); return nenkiList(k).find(x => x.date >= t) || null; };
const sinceDeath = k => { if (!k.death) return ''; const n = new Date().getFullYear() - +k.death.slice(0, 4); return n >= 0 ? `没後${n}年` : ''; };

// ============================================================ 保存（IndexedDB）
const DEFAULT = () => ({
  v: 1, danka: [], kojin: [], events: [], types: [],
  cats: [
    { id: 'sougi', name: '葬儀', color: '#3a3f44', ots: true },
    { id: 'houyou', name: '法要', color: '#c8402a', ots: true },
    { id: 'houyou_hondo', name: '法要（本堂）', color: '#f6bf26', ots: true },
    { id: 'houyou_jitaku', name: '法要（自宅）', color: '#8e24aa', ots: true },
    { id: 'getsuki', name: '月忌参り', color: '#2f6f62', ots: true },
    { id: 'other', name: 'その他', color: '#b07a1f', ots: false },
  ],
  settings: { nenki: [1, 3, 7, 13, 17, 23, 25, 27, 33, 37, 50], tanto: [], order: 'wa', pin: null, lastBackup: null, meiArea: ['岐部'] },
});
const DB = {
  db: null,
  open() { return new Promise((res, rej) => { const r = indexedDB.open('jimucho', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = () => rej(r.error); }); },
  get(k) { return new Promise((res, rej) => { const t = this.db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); }); },
  put(k, v) { return new Promise((res, rej) => { const tx = this.db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); },
};
let saveTimer = null, memOnly = false;
function save() {
  if (CLOUD) { clearTimeout(saveTimer); saveTimer = setTimeout(pushDiff, 150); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => { if (memOnly) return; try { await DB.put('state', S); } catch (e) { toast('保存に失敗しました：' + e.message); } }, 200);
}
function migrate(s) {
  const d = DEFAULT();
  s = Object.assign(d, s); s.settings = Object.assign(DEFAULT().settings, s.settings || {});
  for (const k of ['danka', 'kojin', 'events', 'types', 'cats']) if (!Array.isArray(s[k])) s[k] = d[k];
  ensureCats(s);
  return s;
}

// 新しく増えた標準の区分（月忌参り・本堂/自宅の法要）を既存データに足す
function ensureCats(s) {
  let added = false;
  const def = DEFAULT().cats;
  def.forEach((c, i) => {
    if (s.cats.find(x => x.id === c.id)) return;
    const prev = def.slice(0, i).reverse().map(x => s.cats.findIndex(y => y.id === x.id)).find(k => k >= 0);
    s.cats.splice(prev == null || prev < 0 ? s.cats.length : prev + 1, 0, { ...c });
    added = true;
  });
  return added;
}
// 背景色に合わせて読みやすい文字色
function inkOn(hex) {
  const m = String(hex || '').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1d2326' : '#fff';
}

// 変更＋元に戻す
let undoSnap = null;
function commit(fn, msg, undoable = false) {
  const before = undoable ? clone(S) : null;
  fn();
  save();
  if (msg) toast(msg, before ? () => { S = before; save(); render(); toast('元に戻しました'); } : null);
}

// ============================================================ クラウド同期（家族で共有）
const CFG = window.JIMUCHO_CONFIG || {};
const CLOUD = !!(CFG.firebase && CFG.firebase.apiKey && window.FB);
const COLS = ['danka', 'kojin', 'events'];
const fb = { app: null, auth: null, db: null, user: null, meta: { owner: '', members: [] }, ready: false };
const synced = { danka: {}, kojin: {}, events: {} };
let syncedMeta = '';
const templeRef = () => FB.doc(fb.db, 'temples', 'main');
const lowerMail = e => String(e || '').trim().toLowerCase();
const isOwner = () => CLOUD && fb.user && lowerMail(fb.user.email) === lowerMail(fb.meta.owner);
const plain = o => JSON.parse(JSON.stringify(o));
const metaOf = () => ({ types: S.types, cats: S.cats, settings: S.settings });
function pushDiff() {
  if (!fb.ready) return;
  const ops = [];
  for (const col of COLS) {
    const cur = new Map(S[col].map(r => [r.id, r]));
    for (const [id, r] of cur) { const j = JSON.stringify(r); if (synced[col][id] !== j) { ops.push(b => b.set(FB.doc(fb.db, 'temples', 'main', col, id), plain(r))); synced[col][id] = j; } }
    for (const id of Object.keys(synced[col])) if (!cur.has(id)) { ops.push(b => b.delete(FB.doc(fb.db, 'temples', 'main', col, id))); delete synced[col][id]; }
  }
  const mj = JSON.stringify(metaOf());
  if (mj !== syncedMeta) { const m = plain(metaOf()); ops.push(b => b.set(templeRef(), m, { merge: true })); syncedMeta = mj; }
  for (let i = 0; i < ops.length; i += 400) {
    const b = FB.writeBatch(fb.db); ops.slice(i, i + 400).forEach(f => f(b));
    b.commit().catch(e => toast('クラウドへの保存に失敗しました：' + (e.code === 'permission-denied' ? '権限がありません' : e.message)));
  }
}
// 他の端末の変更を受け取ったら、入力中でなければ画面を描き直す
let rerenderTimer = null;
function remoteChanged() {
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => {
    const h = location.hash;
    if (/\/(edit|new)\b|#\/event\/new|#\/data|#\/settings/.test(h) || document.activeElement?.matches?.('input,textarea,select')) return;
    const y = scrollY; render(); scrollTo(0, y);
  }, 300);
}
function startSync() {
  return new Promise(resolve => {
    let pending = COLS.length + 1;
    const done = () => { if (--pending === 0) { fb.ready = true; resolve(); } };
    for (const col of COLS) {
      let first = true;
      FB.onSnapshot(FB.collection(fb.db, 'temples', 'main', col), snap => {
        const map = new Map(S[col].map(r => [r.id, r]));
        for (const ch of snap.docChanges()) {
          const id = ch.doc.id;
          if (ch.type === 'removed') { map.delete(id); delete synced[col][id]; }
          else { const r = { ...ch.doc.data(), id }; map.set(id, r); synced[col][id] = JSON.stringify(r); }
        }
        S[col] = [...map.values()];
        if (first) { first = false; done(); } else remoteChanged();
      }, e => { toast('同期できません：' + e.message); if (first) { first = false; done(); } });
    }
    let firstM = true;
    FB.onSnapshot(templeRef(), d => {
      const m = d.data() || {};
      fb.meta = { owner: m.owner || '', members: m.members || [] };
      if (m.types) S.types = m.types; if (m.cats) S.cats = m.cats; if (m.settings) S.settings = Object.assign(DEFAULT().settings, m.settings);
      syncedMeta = JSON.stringify(metaOf());
      if (ensureCats(S)) setTimeout(save, 500); // 足した区分をクラウドにも保存
      if (firstM) { firstM = false; done(); } else remoteChanged();
    }, e => { if (firstM) { firstM = false; done(); } });
  });
}
// ログイン画面
function authScreen(mode = 'login', msg = '') {
  const A = $('#auth'); A.hidden = false;
  const u = fb.auth.currentUser;
  if (mode === 'verify') {
    A.innerHTML = `<div class="authbox"><div class="brand"><span class="mark"></span>寺務帳</div>
      <p><b>${esc(u.email)}</b> に確認メールを送りました。メールのリンクを開いてから「確認しました」を押してください。</p>
      <p class="aerr">${esc(msg)}</p>
      <div class="acts2"><button class="btn pri" id="vok">確認しました</button><button class="btn" id="vre">メールを再送</button><button class="btn" id="vout">ログアウト</button></div>
      <p class="hint">メールが見つからない場合は、迷惑メールフォルダも確認してください。</p></div>`;
    $('#vok').onclick = async () => { await FB.reload(u); if (u.emailVerified) { await u.getIdToken(true); location.reload(); } else authScreen('verify', 'まだ確認が完了していません'); };
    $('#vre').onclick = async () => { try { await FB.sendEmailVerification(u); authScreen('verify', '再送しました'); } catch (e) { authScreen('verify', authErr(e)); } };
    $('#vout').onclick = () => FB.signOut(fb.auth).then(() => location.reload());
    return;
  }
  if (mode === 'denied') {
    A.innerHTML = `<div class="authbox"><div class="brand"><span class="mark"></span>寺務帳</div>
      <p><b>${esc(u.email)}</b> は、まだ利用を許可されていません。</p><p>管理者（住職）に、このメールアドレスを「設定 → 家族メンバー」に追加してもらってください。追加されたら「もう一度試す」を押してください。</p>
      <p class="aerr">${esc(msg)}</p>
      <div class="acts2"><button class="btn pri" id="dre">もう一度試す</button><button class="btn" id="dout">ログアウト</button></div></div>`;
    $('#dre').onclick = () => location.reload();
    $('#dout').onclick = () => FB.signOut(fb.auth).then(() => location.reload());
    return;
  }
  const reg = mode === 'register';
  A.innerHTML = `<form class="authbox" id="af" novalidate><div class="brand"><span class="mark"></span>寺務帳</div>
    <h2>${reg ? '新規登録' : 'ログイン'}</h2>
    <label class="f"><span>メールアドレス</span><input type="email" name="em" autocomplete="username" required></label>
    <label class="f"><span>パスワード${reg ? '（8文字以上）' : ''}</span><input type="password" name="pw" autocomplete="${reg ? 'new-password' : 'current-password'}" required></label>
    <p class="aerr">${esc(msg)}</p>
    <button class="btn pri" type="submit" style="width:100%">${reg ? '登録する' : 'ログイン'}</button>
    <div class="acts2"><button class="btn" type="button" id="sw">${reg ? 'ログインに戻る' : '初めての方（新規登録）'}</button>${reg ? '' : '<button class="btn" type="button" id="fg">パスワードを忘れた</button>'}</div>
    <p class="hint">家族のうち、管理者が許可したメールアドレスだけが使えます。</p></form>`;
  const f = $('#af');
  $('#sw').onclick = () => authScreen(reg ? 'login' : 'register');
  const fg = $('#fg'); fg && (fg.onclick = async () => { const em = f.em.value.trim(); if (!em) return authScreen('login', 'メールアドレスを入力してから押してください'); try { await FB.sendPasswordResetEmail(fb.auth, em); authScreen('login', 'パスワード再設定のメールを送りました'); } catch (e) { authScreen('login', authErr(e)); } });
  f.onsubmit = async e => {
    e.preventDefault(); const em = f.em.value.trim(), pw = f.pw.value;
    try {
      if (reg) { if (pw.length < 8) throw { code: 'short' }; const c = await FB.createUserWithEmailAndPassword(fb.auth, em, pw); await FB.sendEmailVerification(c.user); }
      else await FB.signInWithEmailAndPassword(fb.auth, em, pw);
    } catch (err) { authScreen(mode, authErr(err)); }
  };
}
function authErr(e) {
  const m = { 'auth/invalid-credential': 'メールアドレスかパスワードが違います', 'auth/wrong-password': 'パスワードが違います', 'auth/user-not-found': '登録されていないメールアドレスです', 'auth/email-already-in-use': 'このメールアドレスは登録済みです。ログインしてください', 'auth/invalid-email': 'メールアドレスの形式が正しくありません', 'auth/weak-password': 'パスワードが短すぎます', 'auth/too-many-requests': '試行回数が多すぎます。しばらく待ってください', 'auth/network-request-failed': 'インターネットに接続できません', short: 'パスワードは8文字以上にしてください' };
  return m[e.code] || ('エラー：' + (e.message || e.code));
}
async function bootCloud() {
  fb.app = FB.initializeApp(CFG.firebase);
  fb.auth = FB.getAuth(fb.app);
  fb.db = FB.initializeFirestore(fb.app, { localCache: FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() }) });
  if (CFG.emulator) { FB.connectAuthEmulator(fb.auth, 'http://localhost:9099', { disableWarnings: true }); FB.connectFirestoreEmulator(fb.db, 'localhost', 8080); }
  return new Promise(resolve => {
    let started = false;
    FB.onAuthStateChanged(fb.auth, async u => {
      fb.user = u;
      if (!u) { $('#main').innerHTML = ''; authScreen('login'); return; }
      if (!u.emailVerified) { authScreen('verify'); return; }
      if (started) return; started = true;
      // メール確認直後は古いトークン（email_verified=false）が残っていることがあるので更新する
      try { const t = await u.getIdTokenResult(); if (!t.claims.email_verified) await u.getIdToken(true); } catch (_) {}
      // 管理者の初回：お寺のデータ置き場を作る
      let snap = null;
      try { snap = await Promise.race([FB.getDoc(templeRef()), new Promise(r => setTimeout(() => r(null), navigator.onLine ? 8000 : 1500))]); }
      catch (e) { if (e.code === 'permission-denied') { authScreen('denied'); started = false; return; } }
      if (snap && !snap.exists()) {
        let local = null; try { await DB.open(); local = await DB.get('state'); } catch (_) {}
        const base = migrate(local || DEFAULT());
        try { await FB.setDoc(templeRef(), { owner: lowerMail(u.email), members: [lowerMail(u.email)], ...plain({ types: base.types, cats: base.cats, settings: base.settings }) }); }
        catch (e) { authScreen('denied', '最初の設定は管理者のアカウントで行ってください'); started = false; return; }
        S = base; fb.meta = { owner: lowerMail(u.email), members: [lowerMail(u.email)] };
        await startSync();
        S = Object.assign(S, { danka: base.danka, kojin: base.kojin, events: base.events });
        if (base.danka.length) { pushDiff(); setTimeout(() => toast(`この端末のデータ（檀家${base.danka.length}件・故人${base.kojin.length}名）をクラウドに移しました`), 800); }
      } else {
        S = DEFAULT();
        await startSync();
      }
      $('#auth').hidden = true; $('#auth').innerHTML = '';
      resolve();
    });
  });
}

// ============================================================ 参照ヘルパ
const dk = id => S.danka.find(x => x.id === id);
const kj = id => S.kojin.find(x => x.id === id);
const cat = id => S.cats.find(c => c.id === id) || { id, name: id || '未分類', color: '#888', ots: false };
const kojinOf = did => S.kojin.filter(k => k.dankaId === did).sort((a, b) => (a.death || '').localeCompare(b.death || ''));
const mailLabel = v => ['発送不可', '住所1', '住所2'][+v || 0];
const mapUrl = a => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a);
const telHref = t => 'tel:' + String(t).replace(/[^\d+]/g, '');

// ============================================================ 月忌参り（向こう3年分を自動表示）
function getsukiDays(g) { return String(g?.days || '').normalize('NFKC').split(/[,、\s]+/).map(Number).filter(n => n >= 1 && n <= 31); }
function getsukiOcc(from, to) { // from/to: ISO 含む
  const out = [];
  const limit = (() => { const d = new Date(); d.setFullYear(d.getFullYear() + 3); return isoOf(d); })();
  const materialized = new Set(S.events.filter(e => e.gdate && e.dankaId).map(e => e.dankaId + '|' + e.gdate));
  for (const d of S.danka) {
    const days = getsukiDays(d.getsuki); if (!days.length) continue;
    const since = d.getsuki.since || '1900-01-01';
    const skip = new Set(d.getsuki.skip || []);
    let y = +from.slice(0, 4), m = +from.slice(5, 7);
    const ty = +to.slice(0, 4), tm = +to.slice(5, 7);
    while (y < ty || (y === ty && m <= tm)) {
      const ld = lastDay(y, m);
      for (const dd of new Set(days.map(x => Math.min(x, ld)))) {
        const iso = ymdISO(y, m, dd);
        if (iso < from || iso > to || iso < since || iso > limit || skip.has(iso) || materialized.has(d.id + '|' + iso)) continue;
        out.push({ id: `g~${d.id}~${iso}`, virtual: true, date: iso, endDate: iso, start: d.getsuki.time || '', end: '', cat: 'getsuki', dankaId: d.id, note: '', tanto: d.getsuki.tanto || '', memo: '' });
      }
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  return out;
}
function eventsBetween(from, to, tanto) {
  const real = S.events.filter(e => (e.endDate || e.date) >= from && e.date <= to);
  let all = real.concat(getsukiOcc(from, to));
  if (tanto) all = all.filter(e => !e.tanto || e.tanto === tanto);
  return all.sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
}
function evOnDay(list, iso) { return list.filter(e => e.date <= iso && (e.endDate || e.date) >= iso); }
function evTitle(e) { const d = dk(e.dankaId); const parts = []; if (d) parts.push(d.name + ' 家'); if (e.note) parts.push(e.note); return parts.join('　') || cat(e.cat).name; }
function evTime(e) { if (!e.start) return '終日'; return e.start + (e.end ? '–' + e.end : ''); }

// ============================================================ UI 共通
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button type="button">元に戻す</button>' : '');
  t.classList.add('on');
  if (undo) t.querySelector('button').onclick = () => { t.classList.remove('on'); undo(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3000);
}
function modal(html, onOpen) {
  const m = $('#modal'); m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ''; };
  m.onclick = e => { if (e.target === m) close(); };
  onOpen && onOpen(m, close);
  const f = m.querySelector('input,button.pri,button'); f && f.focus();
  return close;
}
function confirmBox(msg, okLabel = 'OK', danger = false) {
  return new Promise(res => {
    modal(`<p>${esc(msg).replace(/\n/g, '<br>')}</p><div class="acts"><button class="btn" data-a="n">キャンセル</button><button class="btn ${danger ? 'danger' : 'pri'}" data-a="y">${esc(okLabel)}</button></div>`, (m, close) => {
      m.querySelector('[data-a=n]').onclick = () => { close(); res(false); };
      m.querySelector('[data-a=y]').onclick = () => { close(); res(true); };
    });
  });
}
const go = h => { location.hash = h; };

// 日付入力（元号＋年月日）— 和暦でも西暦でも入力可
function dateInput(name, iso, { required = false } = {}) {
  let era = 'R', y = '', m = '', d = '';
  if (iso) {
    const w = eraYear(iso);
    m = +iso.slice(5, 7); d = +iso.slice(8, 10);
    if (w) { era = w.e.a; y = w.y; } else { era = 'AD'; y = +iso.slice(0, 4); }
  }
  const opts = [['AD', '西暦'], ...ERAS.map(e => [e.a, e.n])].map(([v, l]) => `<option value="${v}"${v === era ? ' selected' : ''}>${l}</option>`).join('');
  return `<div class="dwrap" data-date="${esc(name)}" data-req="${required ? 1 : ''}">
    <div class="dinp"><select aria-label="元号">${opts}</select><input inputmode="numeric" aria-label="年" value="${esc(y)}" placeholder="年"><span>年</span><input inputmode="numeric" aria-label="月" value="${esc(m)}" placeholder="月"><span>月</span><input inputmode="numeric" aria-label="日" value="${esc(d)}" placeholder="日"><span>日</span></div>
    <div class="dprev"></div></div>`;
}
function readDate(w) {
  const [sel] = $$('select', w); const [yi, mi, di] = $$('input', w);
  const num = v => { const s = String(v).normalize('NFKC').trim(); return s === '元' ? 1 : (s === '' ? NaN : Number(s)); };
  const yv = num(yi.value), mv = num(mi.value), dv = num(di.value);
  if (isNaN(yv) && isNaN(mv) && isNaN(dv)) return w.dataset.req ? { err: '日付を入力してください' } : { iso: '' };
  if ([yv, mv, dv].some(isNaN)) return { err: '年・月・日をすべて入力してください' };
  let gy = yv;
  if (sel.value !== 'AD') {
    const e = ERAS.find(x => x.a === sel.value); gy = +e.s.slice(0, 4) + yv - 1;
    if (!validYMD(gy, mv, dv)) return { err: '存在しない日付です' };
    const iso = ymdISO(gy, mv, dv);
    const idx = ERAS.indexOf(e); const next = ERAS[idx - 1];
    if (iso < e.s || (next && iso >= next.s)) {
      const end = next ? addDays(next.s, -1) : null;
      return { err: `${e.n}は ${fmtDateSimple(e.s)}${end ? '〜' + fmtDateSimple(end) : '以降'} です` };
    }
    return { iso };
  }
  if (!validYMD(gy, mv, dv) || gy < 1000) return { err: '存在しない日付です' };
  return { iso: ymdISO(gy, mv, dv) };
}
const fmtDateSimple = iso => { const w = eraYear(iso); return `${w ? w.e.n + yStr(w.y) + '年' : ''}${+iso.slice(5, 7)}月${+iso.slice(8, 10)}日`; };
function wireDates(root) {
  for (const w of $$('.dwrap', root)) {
    const upd = () => { const r = readDate(w); const p = $('.dprev', w); p.classList.toggle('err', !!r.err); p.textContent = r.err ? r.err : (r.iso ? '→ ' + fmtDate(r.iso, { wd: true }) : ''); };
    w.addEventListener('input', upd); w.addEventListener('change', upd); upd();
  }
}
function collectDates(root) {
  const out = {}; let err = null;
  for (const w of $$('.dwrap', root)) { const r = readDate(w); if (r.err) { err = err || r.err; w.querySelector('input').focus(); } else out[w.dataset.date] = r.iso; }
  return { out, err };
}

// ============================================================ ルーター
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
function render() {
  const h = location.hash.replace(/^#\/?/, '') || 'calendar';
  const [path, qs] = h.split('?');
  const q = new URLSearchParams(qs || '');
  const top = path.split('/')[0];
  for (const a of $$('#tabs a')) a.classList.toggle('on', a.dataset.t === top || (top === 'day' && a.dataset.t === 'calendar') || (top === 'event' && a.dataset.t === 'calendar'));
  const main = $('#main');
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) { main.innerHTML = ''; fn(main, m.slice(1), q); wireDates(main); return; }
  }
  main.innerHTML = '<p>ページが見つかりません。</p>';
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

// ============================================================ カレンダー
let calTanto = '';
let selDay = null;
route(/^calendar(?:\/(\d{4})-(\d{2}))?$/, (el, [yy, mm]) => {
  const t = new Date();
  const y = yy ? +yy : (selDay ? +selDay.slice(0, 4) : t.getFullYear());
  const m = mm ? +mm : (selDay ? +selDay.slice(5, 7) : t.getMonth() + 1);
  if (!selDay || +selDay.slice(0, 4) !== y || +selDay.slice(5, 7) !== m) selDay = (y === t.getFullYear() && m === t.getMonth() + 1) ? todayISO() : ymdISO(y, m, 1);
  const first = new Date(y, m - 1, 1);
  const gridStart = addDays(isoOf(first), -first.getDay());
  const gridEnd = addDays(gridStart, 41);
  const evs = eventsBetween(gridStart, gridEnd, calTanto);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
  const tantoSel = S.settings.tanto.length ? `<select id="tanto" aria-label="担当者" style="width:auto"><option value="">全員</option>${S.settings.tanto.map(n => `<option${n === calTanto ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '';
  let cells = WD.map((w, i) => `<div class="wd ${i === 0 ? 'su' : i === 6 ? 'sa' : ''}">${w}</div>`).join('');
  const tISO = todayISO();
  for (let i = 0; i < 42; i++) {
    const iso = addDays(gridStart, i); const dd = parseISO(iso);
    const list = evOnDay(evs, iso);
    const byCat = {}; for (const e of list) byCat[e.cat] = (byCat[e.cat] || 0) + 1;
    const pills = Object.entries(byCat).map(([c, n]) => `<span class="pill" style="background:${esc(cat(c).color)};color:${inkOn(cat(c).color)}"><span class="pn">${esc(cat(c).name)} </span>${n}</span>`).join('');
    cells += `<button type="button" class="d ${dd.getMonth() + 1 !== m ? 'out' : ''} ${dd.getDay() === 0 ? 'su' : dd.getDay() === 6 ? 'sa' : ''} ${iso === tISO ? 'tdy' : ''} ${iso === selDay ? 'sel' : ''}" data-d="${iso}" aria-label="${fmtDate(iso)} 予定${list.length}件"><span class="n">${dd.getDate()}</span>${pills}</button>`;
  }
  const monthCounts = {}; for (const e of evs) if (e.date.slice(0, 7) === `${y}-${pad(m)}`) monthCounts[e.cat] = (monthCounts[e.cat] || 0) + 1;
  el.innerHTML = `
    <div class="calhead">
      <a class="btn sm" href="#/calendar/${prev}" aria-label="前の月">‹</a>
      <h1>${fmtYM(y, m)}</h1>
      <a class="btn sm" href="#/calendar/${next}" aria-label="次の月">›</a>
      <a class="btn sm" href="#/calendar/${tISO.slice(0, 7)}" id="gotoday">今日</a>
      ${tantoSel}
      <a class="btn sm pri" href="#/event/new?date=${selDay}">＋ 予定</a>
    </div>
    <div class="cal" id="cal">${cells}</div>
    <div class="legend">${S.cats.map(c => `<span><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)} ${monthCounts[c.id] || 0}件</span>`).join('')}</div>
    <section class="agenda" id="agenda"></section>`;
  const showDay = iso => {
    selDay = iso;
    for (const b of $$('.cal .d', el)) b.classList.toggle('sel', b.dataset.d === iso);
    $('#agenda', el).innerHTML = dayPanel(iso, evOnDay(evs, iso));
    const add = $('.calhead .pri', el); add.href = `#/event/new?date=${iso}`;
  };
  $('#cal', el).onclick = e => { const b = e.target.closest('.d'); if (!b) return; const iso = b.dataset.d; if (iso.slice(0, 7) !== `${y}-${pad(m)}`) { selDay = iso; go('#/calendar/' + iso.slice(0, 7)); } else showDay(iso); };
  const ts = $('#tanto', el); ts && (ts.onchange = () => { calTanto = ts.value; render(); });
  $('#gotoday', el).onclick = () => { selDay = tISO; };
  // 横スワイプで月移動
  let sx = null, sy = null;
  const cal = $('#cal', el);
  cal.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  cal.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go('#/calendar/' + (dx < 0 ? next : prev)); });
  showDay(selDay);
});
function nenkiOnDay(iso) {
  const out = [];
  for (const k of S.kojin) for (const n of nenkiList(k)) if (n.date === iso) out.push({ k, n });
  return out;
}
function dayPanel(iso, list) {
  const items = list.map(e => evRow(e)).join('') || '<p class="mute">予定はありません。</p>';
  const nk = nenkiOnDay(iso);
  const nkHtml = nk.length ? `<h3>この日が年忌の故人</h3><ul class="list">${nk.map(({ k, n }) => `<li><a href="#/kojin/${k.id}"><span class="chip shu">${n.label}</span><span class="main"><span class="t">${esc(k.name)}</span><span class="s"> ${esc(dk(k.dankaId)?.name || '')} 家</span></span></a></li>`).join('')}</ul>` : '';
  return `<h2>${fmtDate(iso, { wd: true })}</h2>${items}${nkHtml}`;
}
function evRow(e, showDate = false) {
  const c = cat(e.cat);
  return `<a class="ev" href="#/event/${encodeURIComponent(e.id)}"><span class="cbar" style="background:${esc(c.color)}"></span>
    <span class="tm">${showDate ? fmtDate(e.date) + '<br>' : ''}${esc(evTime(e))}</span>
    <span class="main"><b>${esc(c.name)}</b>　${esc(evTitle(e))}${e.tanto ? `<br><span class="small mute">担当：${esc(e.tanto)}</span>` : ''}${e.virtual ? '<br><span class="virt">月忌参り（自動）</span>' : ''}${e.gcal ? '<br><span class="virt">Googleカレンダー</span>' : ''}</span></a>`;
}

// ============================================================ 予定 詳細・編集
function findEvent(id) {
  if (id.startsWith('g~')) { const [, did, iso] = id.split('~'); const d = dk(did); if (!d) return null; return { id, virtual: true, date: iso, endDate: iso, start: d.getsuki?.time || '', end: '', cat: 'getsuki', dankaId: did, note: '', tanto: d.getsuki?.tanto || '', memo: '' }; }
  return S.events.find(e => e.id === id);
}
route(/^event\/([^/]+)$/, (el, [rawId], q) => {
  const id = decodeURIComponent(rawId);
  if (id === 'new') return eventForm(el, null, q);
  const e = findEvent(id); if (!e) { el.innerHTML = '<p>予定が見つかりません。</p>'; return; }
  const c = cat(e.cat); const d = dk(e.dankaId); const k = kj(e.kojinId);
  el.innerHTML = `
    <div class="bar"><a class="btn sm" href="#/calendar/${e.date.slice(0, 7)}">‹ カレンダー</a></div>
    <div class="card">
      <span class="chip" style="background:${esc(c.color)};color:${inkOn(c.color)}">${esc(c.name)}</span>
      <div class="big" style="margin-top:6px">${esc(evTitle(e))}</div>
      <dl class="kv" style="margin-top:12px">
        <dt>日時</dt><dd>${fmtDate(e.date, { wd: true })}　${esc(evTime(e))}${e.endDate && e.endDate !== e.date ? `<br>〜 ${fmtDate(e.endDate, { wd: true })}` : ''}</dd>
        ${d ? `<dt>檀家</dt><dd><a href="#/danka/${d.id}">${esc(d.name)}</a>${d.addr1 ? `<br><a href="${mapUrl(d.addr1)}" target="_blank" rel="noopener">${esc(d.addr1)}</a>` : ''}${d.tel1 ? `<br><a href="${telHref(d.tel1)}">${esc(d.tel1)}</a>` : ''}</dd>` : ''}
        ${k ? `<dt>故人</dt><dd><a href="#/kojin/${k.id}">${esc(k.name)}</a>${k.kaimyo ? '　' + esc(k.kaimyo) : ''}</dd>` : ''}
        ${e.note ? `<dt>補足</dt><dd>${esc(e.note)}</dd>` : ''}
        ${e.tanto ? `<dt>担当</dt><dd>${esc(e.tanto)}</dd>` : ''}
        ${e.memo ? `<dt>メモ</dt><dd>${esc(e.memo)}</dd>` : ''}
      </dl>
      ${e.gcal ? `<p class="hint">Googleカレンダーから取り込んだ予定です。日時・予定名・削除はGoogleカレンダーで行うと、ここにも反映されます。${e.gcalLink ? `<br><a href="${esc(e.gcalLink)}" target="_blank" rel="noopener">Googleカレンダーで開く</a>` : ''}</p>` : ''}
      ${e.virtual ? '<p class="hint">檀家情報の「月忌参り日取り」から自動で表示している予定です。時刻や担当を変えたい場合は「この回を編集」で通常の予定にできます。</p>' : ''}
    </div>
    <div class="bar">
      ${e.virtual ? `<a class="btn pri" href="#/event/new?from=${encodeURIComponent(e.id)}">この回を編集</a><button class="btn danger" id="skip">この回を取り消す</button>`
                  : e.gcal ? `<a class="btn pri" href="#/event/${encodeURIComponent(e.id)}/edit">檀家・故人・担当を設定</a>`
                  : `<a class="btn pri" href="#/event/${encodeURIComponent(e.id)}/edit">編集</a><a class="btn" href="#/event/new?copy=${encodeURIComponent(e.id)}">複製</a><button class="btn danger" id="del">削除</button>`}
    </div>`;
  const del = $('#del', el);
  del && (del.onclick = async () => { if (!await confirmBox('この予定を削除しますか？', '削除', true)) return; commit(() => { S.events = S.events.filter(x => x.id !== e.id); }, '予定を削除しました', true); go('#/calendar/' + e.date.slice(0, 7)); });
  const sk = $('#skip', el);
  sk && (sk.onclick = async () => { if (!await confirmBox(`${fmtDate(e.date)} の月忌参りを取り消しますか？`, '取り消す', true)) return; commit(() => { d.getsuki.skip = [...(d.getsuki.skip || []), e.date]; }, '取り消しました', true); go('#/calendar/' + e.date.slice(0, 7)); });
});
route(/^event\/([^/]+)\/edit$/, (el, [id]) => { const e = S.events.find(x => x.id === decodeURIComponent(id)); if (!e) { el.innerHTML = '<p>予定が見つかりません。</p>'; return; } eventForm(el, e); });

function dankaPicker(name, selId) {
  const opts = [...S.danka].sort((a, b) => cmpKana(a.kana || a.name, b.kana || b.name));
  return `<input type="search" class="dsearch" placeholder="檀家を検索（名前・かな・電話）" aria-label="檀家を検索">
    <select name="${name}" class="dsel" style="margin-top:6px"><option value="">（指定なし）</option>${opts.map(d => `<option value="${d.id}"${d.id === selId ? ' selected' : ''} data-s="${esc(norm(d.name + d.kana + d.tel1 + d.tel2))}">${esc(d.name)}（${esc(d.kana)}）</option>`).join('')}</select>`;
}
function wirePicker(root, onChange) {
  const s = $('.dsearch', root), sel = $('.dsel', root);
  if (!s) return;
  s.oninput = () => { const q = norm(s.value); let firstHit = null; for (const o of sel.options) { if (!o.value) continue; const hit = !q || o.dataset.s.includes(q); o.hidden = !hit; if (hit && !firstHit) firstHit = o; } if (q && firstHit) { sel.value = firstHit.value; onChange && onChange(); } };
  sel.onchange = () => onChange && onChange();
}
function eventForm(el, e, q = new URLSearchParams()) {
  const isNew = !e;
  let base = e;
  if (!base) {
    const from = q.get('from') && findEvent(q.get('from'));
    const copy = q.get('copy') && S.events.find(x => x.id === q.get('copy'));
    base = from ? { ...from, id: null, virtual: false, gdate: from.date } : copy ? { ...copy, id: null } : { date: q.get('date') || todayISO(), start: '', end: '', cat: q.get('cat') || 'houyou', dankaId: q.get('danka') || '', kojinId: q.get('kojin') || '', note: '', tanto: '', memo: '' };
    if (base.kojinId && !base.dankaId) base.dankaId = kj(base.kojinId)?.dankaId || '';
  }
  const kojinOpts = did => `<option value="">（指定なし）</option>` + (did ? kojinOf(did).map(k => `<option value="${k.id}"${k.id === base.kojinId ? ' selected' : ''}>${esc(k.name)}${k.kaimyo ? '（' + esc(k.kaimyo) + '）' : ''}</option>`).join('') : '');
  el.innerHTML = `
    <h1>${isNew ? '予定を登録' : '予定を編集'}</h1>
    <form id="f" novalidate>
      <div class="grid2">
        <label class="f"><span>予定区分</span><select name="cat">${S.cats.map(c => `<option value="${c.id}"${c.id === base.cat ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="f"><span>担当</span><input name="tanto" list="tantolist" value="${esc(base.tanto)}"><datalist id="tantolist">${S.settings.tanto.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
      </div>
      <div class="f"><span class="mute small">開始日</span>${dateInput('date', base.date, { required: true })}</div>
      <div class="grid2">
        <label class="f"><span>開始時刻（空欄なら終日）</span><input type="time" name="start" value="${esc(base.start)}"></label>
        <label class="f"><span>終了時刻</span><input type="time" name="end" value="${esc(base.end)}"></label>
      </div>
      <div class="f"><span class="mute small">終了日（複数日にまたがる場合）</span>${dateInput('endDate', base.endDate && base.endDate !== base.date ? base.endDate : '')}</div>
      <div class="grid2">
        <div class="f"><span class="mute small">檀家</span>${dankaPicker('dankaId', base.dankaId)}</div>
        <label class="f"><span>故人</span><select name="kojinId" id="kojinSel">${kojinOpts(base.dankaId)}</select></label>
      </div>
      <label class="f"><span>予定補足（例：三回忌、お通夜）</span><input name="note" value="${esc(base.note)}"></label>
      <label class="f"><span>メモ</span><textarea name="memo">${esc(base.memo)}</textarea></label>
      <div class="bar"><button class="btn pri" type="submit">保存</button><button class="btn" type="button" onclick="history.back()">キャンセル</button></div>
    </form>`;
  const f = $('#f', el);
  if (e && e.gcal) {
    for (const x of $$('[data-date] select,[data-date] input,[name=start],[name=end],[name=cat],[name=note]', f)) x.disabled = true;
    f.insertAdjacentHTML('afterbegin', '<p class="hint">Googleカレンダーから取り込んだ予定です。日時・区分・予定名はGoogleカレンダーで変更してください。ここでは檀家・故人・担当・メモを設定できます（メモはGoogleカレンダー側の説明で上書きされることがあります）。</p>');
  }
  wirePicker(f, () => { $('#kojinSel', f).innerHTML = kojinOpts(f.dankaId.value); });
  f.onsubmit = ev => {
    ev.preventDefault();
    const { out, err } = collectDates(f); if (err) return toast(err);
    const fd = Object.fromEntries(new FormData(f));
    const rec = { id: e?.id || rid(), date: out.date, endDate: out.endDate && out.endDate > out.date ? out.endDate : out.date, start: fd.start, end: fd.end, cat: fd.cat, dankaId: fd.dankaId, kojinId: fd.kojinId, note: (fd.note || '').trim(), tanto: (fd.tanto || '').trim(), memo: fd.memo || '' };
    if (base.gdate) rec.gdate = base.gdate;
    if (e && e.gcal) Object.assign(rec, { date: e.date, endDate: e.endDate, start: e.start, end: e.end, cat: e.cat, note: e.note, gcal: true, gcalLink: e.gcalLink || '' });
    commit(() => { if (e) Object.assign(e, rec); else S.events.push(rec); if (rec.tanto && !S.settings.tanto.includes(rec.tanto)) S.settings.tanto.push(rec.tanto); }, '保存しました');
    selDay = rec.date; go('#/event/' + encodeURIComponent(rec.id));
  };
}

// ============================================================ 檀家
let dankaQ = '', dankaType = '';
const kanaRow = s => { const c = toHira((s || '').normalize('NFKC'))[0] || ''; const rows = 'あかさたなはまやらわ'; const starts = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ']; if (!/[ぁ-ゖ]/.test(c)) return 'その他'; let r = 'あ'; for (let i = 0; i < starts.length; i++) if (c.localeCompare(starts[i], 'ja') >= 0) r = rows[i]; return r + '行'; };
route(/^danka$/, el => {
  el.innerHTML = `
    <div class="bar"><h1 style="margin:0" class="grow">檀家・門徒</h1><a class="btn pri" href="#/danka/new">＋ 新規登録</a></div>
    <div class="bar"><input type="search" id="q" class="grow" placeholder="名前・かな・電話・住所・メモで検索" value="${esc(dankaQ)}" aria-label="検索">
      <select id="ty" style="width:auto" aria-label="種別"><option value="">種別：すべて</option>${S.types.map(t => `<option${t === dankaType ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <p class="count" id="cnt"></p><ul class="list" id="ls"></ul>`;
  const draw = () => {
    const q = norm(dankaQ);
    const kc = {}; for (const k of S.kojin) kc[k.dankaId] = (kc[k.dankaId] || 0) + 1;
    const hits = S.danka.filter(d => (!dankaType || (d.types || []).includes(dankaType)) && (!q || norm([d.name, d.kana, d.tel1, d.tel2, d.addr1, d.addr2, d.memo, (d.types || []).join(' ')].join(' ')).includes(q)))
      .sort((a, b) => cmpKana(a.kana || a.name, b.kana || b.name));
    $('#cnt', el).textContent = `${hits.length}件 / 全${S.danka.length}件`;
    let html = '', row = '';
    for (const d of hits.slice(0, 1000)) {
      const r = kanaRow(d.kana); if (r !== row) { row = r; html += `<li class="kana-h">${r}</li>`; }
      html += `<li><a href="#/danka/${d.id}"><span class="main"><span class="t">${esc(d.name)}</span> <span class="s">${esc(d.kana)}</span><br><span class="s">${esc(d.addr1 || '')}</span>${(d.types || []).map(t => ` <span class="chip">${esc(t)}</span>`).join('')}</span><span class="r">故人 ${kc[d.id] || 0}名${+d.mail === 0 ? '<br>案内状なし' : ''}</span></a></li>`;
    }
    $('#ls', el).innerHTML = html || '<li class="row mute" style="padding:16px">該当する檀家はありません。</li>';
  };
  $('#q', el).oninput = e => { dankaQ = e.target.value; draw(); };
  $('#ty', el).onchange = e => { dankaType = e.target.value; draw(); };
  draw();
});
route(/^danka\/new$/, el => dankaForm(el, null));
route(/^danka\/([a-z0-9]+)\/edit$/, (el, [id]) => { const d = dk(id); d ? dankaForm(el, d) : el.innerHTML = '<p>見つかりません。</p>'; });
route(/^danka\/([a-z0-9]+)$/, (el, [id]) => {
  const d = dk(id); if (!d) { el.innerHTML = '<p>檀家が見つかりません。</p>'; return; }
  const ks = kojinOf(id);
  const t = todayISO();
  const from = '1900-01-01';
  const all = eventsBetween(from, addDays(t, 365 * 3)).filter(e => e.dankaId === id);
  const hist = all.filter(e => e.date <= t && cat(e.cat).ots).reverse();
  const fut = all.filter(e => e.date > t).slice(0, 5);
  const addrLine = (z, a) => a ? `${z ? '〒' + esc(z) + ' ' : ''}<a href="${mapUrl(a)}" target="_blank" rel="noopener">${esc(a)}</a>` : (z ? '〒' + esc(z) : '');
  const g = getsukiDays(d.getsuki);
  el.innerHTML = `
    <div class="bar"><a class="btn sm" href="#/danka">‹ 一覧</a><span class="spacer"></span><a class="btn sm" href="#/danka/${id}/edit">編集</a><a class="btn sm pri" href="#/event/new?danka=${id}">＋ 予定</a></div>
    <div class="card">
      <div class="small mute">${esc(d.kana)}</div><div class="big">${esc(d.name)}</div>
      <div>${(d.types || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}<span class="chip ${+d.mail === 0 ? 'shu' : ''}">案内状：${mailLabel(d.mail)}</span></div>
      <dl class="kv" style="margin-top:12px">
        ${d.addr1 || d.zip1 ? `<dt>住所1</dt><dd>${addrLine(d.zip1, d.addr1)}</dd>` : ''}
        ${d.tel1 ? `<dt>電話1</dt><dd><a href="${telHref(d.tel1)}">${esc(d.tel1)}</a></dd>` : ''}
        ${d.addr2 || d.zip2 ? `<dt>住所2</dt><dd>${addrLine(d.zip2, d.addr2)}</dd>` : ''}
        ${d.tel2 ? `<dt>電話2</dt><dd><a href="${telHref(d.tel2)}">${esc(d.tel2)}</a></dd>` : ''}
        ${d.graveName || d.graveAddr || d.graveLot ? `<dt>墓地</dt><dd>${esc(d.graveName)}${d.graveLot ? '　地番 ' + esc(d.graveLot) : ''}${d.graveAddr || d.graveZip ? '<br>' + addrLine(d.graveZip, d.graveAddr) : ''}</dd>` : ''}
        ${g.length ? `<dt>月忌参り</dt><dd>毎月 ${g.join('・')}日${d.getsuki.time ? '　' + esc(d.getsuki.time) : ''}${d.getsuki.tanto ? '　担当：' + esc(d.getsuki.tanto) : ''}</dd>` : ''}
        ${d.memo ? `<dt>メモ</dt><dd>${esc(d.memo)}</dd>` : ''}
      </dl>
    </div>
    <div class="bar"><h2 style="margin:0" class="grow">関係故人（${ks.length}名）</h2><a class="btn sm" href="#/kojin/new/${id}">＋ 故人を追加</a></div>
    <ul class="list">${ks.map(k => kojinRow(k, false)).join('') || '<li class="row mute" style="padding:12px">登録されていません。</li>'}</ul>
    ${ks.length ? `<p class="hint">お勤めで読み上げる戒名：${ks.filter(k => k.kaimyo).map(k => esc(k.kaimyo)).join('、') || 'なし'}</p>` : ''}
    <h2>今後の予定</h2>${fut.map(e => evRow(e, true)).join('') || '<p class="mute">予定はありません。</p>'}
    <h2>お勤め履歴</h2>${hist.slice(0, 50).map(e => evRow(e, true)).join('') || '<p class="mute">履歴はありません。</p>'}
    <div class="bar" style="margin-top:24px"><button class="btn danger" id="del">この檀家を削除</button></div>`;
  $('#del', el).onclick = async () => {
    if (!await confirmBox(`「${d.name}」を削除しますか？\n関係故人 ${ks.length}名 も一緒に削除されます。予定は残ります（檀家の紐付けは外れます）。`, '削除', true)) return;
    commit(() => { S.danka = S.danka.filter(x => x.id !== id); S.kojin = S.kojin.filter(k => k.dankaId !== id); for (const e of S.events) if (e.dankaId === id) { e.dankaId = ''; e.kojinId = ''; } }, '削除しました', true);
    go('#/danka');
  };
});
function dankaForm(el, d) {
  const b = d || { name: '', kana: '', types: [], mail: 1, getsuki: {} };
  const g = b.getsuki || {};
  const f = (n, l, attrs = '') => `<label class="f"><span>${l}</span><input name="${n}" value="${esc(b[n] ?? '')}" ${attrs}></label>`;
  el.innerHTML = `
    <h1>${d ? '檀家を編集' : '檀家を登録'}</h1>
    <form id="f" novalidate>
      <fieldset><legend>基本情報</legend><div class="grid2">
        ${f('name', '代表者名（必須）', 'required')}${f('kana', '代表者名（かな・必須）', 'required')}
      </div>
      <div class="f"><span class="mute small">種別（複数選択可）</span><div>${S.types.map(t => `<label class="chk" style="display:inline-flex;margin-right:14px"><input type="checkbox" name="types" value="${esc(t)}"${(b.types || []).includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('') || '<span class="hint">種別は「設定」で追加できます。</span>'}</div></div>
      <label class="f"><span>案内状の送付</span><select name="mail"><option value="1"${+b.mail === 1 ? ' selected' : ''}>住所1へ送付</option><option value="2"${+b.mail === 2 ? ' selected' : ''}>住所2へ送付</option><option value="0"${+b.mail === 0 ? ' selected' : ''}>発送不可</option></select></label>
      </fieldset>
      <fieldset><legend>連絡先</legend><div class="grid2">
        ${f('zip1', '郵便番号1', 'inputmode="numeric" placeholder="000-0000"')}${f('tel1', '電話番号1', 'inputmode="tel"')}
      </div>${f('addr1', '住所1')}<div class="grid2">
        ${f('zip2', '郵便番号2', 'inputmode="numeric" placeholder="000-0000"')}${f('tel2', '電話番号2', 'inputmode="tel"')}
      </div>${f('addr2', '住所2')}</fieldset>
      <fieldset><legend>所有墓地</legend><div class="grid2">
        ${f('graveName', '墓地名')}${f('graveLot', '墓地地番')}${f('graveZip', '墓地郵便番号', 'inputmode="numeric"')}${f('graveAddr', '墓地住所')}
      </div></fieldset>
      <fieldset><legend>月忌参り</legend><div class="grid2">
        <label class="f"><span>日取り（毎月○日、複数はカンマ区切り）</span><input name="gdays" value="${esc(g.days || '')}" inputmode="numeric" placeholder="例：10 または 10,25"></label>
        <label class="f"><span>時刻</span><input type="time" name="gtime" value="${esc(g.time || '')}"></label>
        <label class="f"><span>担当</span><input name="gtanto" list="tantolist" value="${esc(g.tanto || '')}"><datalist id="tantolist">${S.settings.tanto.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
      </div><p class="hint">登録すると、カレンダーに向こう3年分の月忌参りが自動で表示されます。</p></fieldset>
      <label class="f"><span>メモ（検索にも使えます）</span><textarea name="memo">${esc(b.memo || '')}</textarea></label>
      <div class="bar"><button class="btn pri" type="submit">保存</button><button class="btn" type="button" onclick="history.back()">キャンセル</button></div>
    </form>`;
  $('#f', el).onsubmit = ev => {
    ev.preventDefault();
    const fm = ev.target; const fd = new FormData(fm); const v = k => String(fd.get(k) || '').trim();
    if (!v('name') || !v('kana')) return toast('代表者名と、かなを入力してください');
    if (!d && S.danka.some(x => x.name === v('name') && x.kana === v('kana'))) return toast('同じ代表者名・かなの檀家がすでに登録されています');
    const rec = { name: v('name'), kana: toHira(v('kana')), types: fd.getAll('types'), mail: +v('mail'), zip1: v('zip1'), addr1: v('addr1'), tel1: v('tel1'), zip2: v('zip2'), addr2: v('addr2'), tel2: v('tel2'), graveName: v('graveName'), graveZip: v('graveZip'), graveAddr: v('graveAddr'), graveLot: v('graveLot'), memo: String(fd.get('memo') || '') };
    const gd = v('gdays');
    const oldG = d?.getsuki || {};
    rec.getsuki = gd ? { days: gd, time: v('gtime'), tanto: v('gtanto'), since: oldG.days ? (oldG.since || todayISO()) : todayISO(), skip: oldG.skip || [] } : {};
    let id = d?.id;
    commit(() => { if (d) Object.assign(d, rec, { updated: todayISO() }); else { id = rid(); S.danka.push({ id, ...rec, created: todayISO() }); } const gt = rec.getsuki.tanto; if (gt && !S.settings.tanto.includes(gt)) S.settings.tanto.push(gt); }, '保存しました');
    go('#/danka/' + id);
  };
}

// ============================================================ 故人
let kojinQ = '';
function kojinRow(k, withDanka = true) {
  const n = nextNenki(k); const d = dk(k.dankaId);
  return `<li><a href="#/kojin/${k.id}"><span class="main"><span class="t">${esc(k.name)}</span> <span class="s">${esc(k.kana)}</span>${k.kaimyo ? `<br><span>${esc(k.kaimyo)}</span>` : ''}<br><span class="s">命日 ${k.death ? fmtDate(k.death) : '未登録'}${k.age ? `　享年${esc(k.age)}` : ''}${withDanka && d ? `　${esc(d.name)} 家` : ''}</span></span>
    <span class="r">${n ? `<span class="chip shu">${n.label}</span><br>${both(warekiYear(n.year), n.year + '年')}` : ''}</span></a></li>`;
}
route(/^kojin$/, el => {
  el.innerHTML = `
    <div class="bar"><h1 style="margin:0" class="grow">故人</h1><a class="btn" href="#/nenki">年忌別リスト</a></div>
    <div class="bar"><input type="search" id="q" class="grow" placeholder="故人名・かな・戒名・施主・メモで検索" value="${esc(kojinQ)}" aria-label="検索"></div>
    <p class="hint">新しい故人は、檀家の画面から追加します。</p>
    <p class="count" id="cnt"></p><ul class="list" id="ls"></ul>`;
  const draw = () => {
    const q = norm(kojinQ);
    const hits = S.kojin.filter(k => !q || norm([k.name, k.kana, k.kaimyo, k.kaimyoKana, k.sesyu, k.memo, dk(k.dankaId)?.name].join(' ')).includes(q)).sort((a, b) => cmpKana(a.kana || a.name, b.kana || b.name));
    $('#cnt', el).textContent = `${hits.length}名 / 全${S.kojin.length}名`;
    let html = '', row = '';
    for (const k of hits.slice(0, 1500)) { const r = kanaRow(k.kana); if (r !== row) { row = r; html += `<li class="kana-h">${r}</li>`; } html += kojinRow(k); }
    $('#ls', el).innerHTML = html || '<li class="row mute" style="padding:16px">該当する故人はありません。</li>';
  };
  $('#q', el).oninput = e => { kojinQ = e.target.value; draw(); };
  draw();
});
route(/^kojin\/new\/([a-z0-9]+)$/, (el, [did]) => { const d = dk(did); d ? kojinForm(el, null, d) : el.innerHTML = '<p>檀家が見つかりません。</p>'; });
route(/^kojin\/([a-z0-9]+)\/edit$/, (el, [id]) => { const k = kj(id); k ? kojinForm(el, k, dk(k.dankaId)) : el.innerHTML = '<p>見つかりません。</p>'; });
route(/^kojin\/([a-z0-9]+)$/, (el, [id]) => {
  const k = kj(id); if (!k) { el.innerHTML = '<p>故人が見つかりません。</p>'; return; }
  const d = dk(k.dankaId); const t = todayISO(); const nl = nenkiList(k); const nx = nextNenki(k);
  const addr = (z, a) => a ? `${z ? '〒' + esc(z) + ' ' : ''}<a href="${mapUrl(a)}" target="_blank" rel="noopener">${esc(a)}</a>` : (z ? '〒' + esc(z) : '');
  el.innerHTML = `
    <div class="bar">${d ? `<a class="btn sm" href="#/danka/${d.id}">‹ ${esc(d.name)} 家</a>` : ''}<span class="spacer"></span><a class="btn sm" href="#/kojin/${id}/edit">編集</a></div>
    <div class="card">
      <div class="small mute">${esc(k.kana)}</div><div class="big">${esc(k.name)}</div>
      ${k.kaimyo ? `<div class="kaimyo" style="margin-top:6px">${esc(k.kaimyo)}</div>${k.kaimyoKana ? `<div class="small mute">${esc(k.kaimyoKana)}</div>` : ''}` : ''}
      <dl class="kv" style="margin-top:12px">
        <dt>命日</dt><dd>${k.death ? fmtDate(k.death, { wd: true }) + '　<span class="mute">' + sinceDeath(k) + '</span>' : '未登録'}</dd>
        ${k.age ? `<dt>享年・行年</dt><dd>${esc(k.age)}</dd>` : ''}
        ${k.sesyu || k.zoku ? `<dt>施主</dt><dd>${esc(k.sesyu)}${k.zoku ? `（施主との続柄：${esc(k.zoku)}）` : ''}</dd>` : ''}
        ${d ? `<dt>檀家</dt><dd><a href="#/danka/${d.id}">${esc(d.name)}</a></dd>` : ''}
        ${k.nokName || k.nokAddr || k.nokLot ? `<dt>納骨場所</dt><dd>${esc(k.nokName)}${k.nokLot ? '　地番 ' + esc(k.nokLot) : ''}${k.nokAddr || k.nokZip ? '<br>' + addr(k.nokZip, k.nokAddr) : ''}</dd>` : ''}
        ${k.memo ? `<dt>メモ</dt><dd>${esc(k.memo)}</dd>` : ''}
      </dl>
    </div>
    <h2>年忌</h2>
    ${nl.length ? `<table class="stack"><thead><tr><th>回忌</th><th>年忌日</th><th></th></tr></thead><tbody>${nl.map(n => `<tr class="${n.date < t ? 'past' : ''} ${nx && n.n === nx.n ? 'next' : ''}"><td>${n.label}</td><td>${fmtDate(n.date, { wd: true })}</td><td>${n.date >= t ? `<a class="btn sm" href="#/event/new?cat=houyou&kojin=${id}&date=${n.date}">予定に登録</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">命日を登録すると年忌が表示されます。</p>'}
    <div class="bar" style="margin-top:24px"><button class="btn danger" id="del">この故人を削除</button></div>`;
  $('#del', el).onclick = async () => {
    if (!await confirmBox(`「${k.name}」を削除しますか？`, '削除', true)) return;
    commit(() => { S.kojin = S.kojin.filter(x => x.id !== id); for (const e of S.events) if (e.kojinId === id) e.kojinId = ''; }, '削除しました', true);
    go(d ? '#/danka/' + d.id : '#/kojin');
  };
});
function kojinForm(el, k, d) {
  const b = k || { dankaId: d.id };
  const f = (n, l, attrs = '') => `<label class="f"><span>${l}</span><input name="${n}" value="${esc(b[n] ?? '')}" ${attrs}></label>`;
  el.innerHTML = `
    <h1>${k ? '故人を編集' : '故人を登録'}</h1><p class="mute">${esc(d?.name || '')} 家</p>
    <form id="f" novalidate>
      <fieldset><legend>基本情報</legend><div class="grid2">${f('name', '故人名（必須）')}${f('kana', '故人名（かな）')}${f('kaimyo', '戒名／法名／法号')}${f('kaimyoKana', '戒名／法名／法号（かな）')}</div>
      <div class="f"><span class="mute small">命日（必須・和暦でも西暦でも入力できます）</span>${dateInput('death', b.death, { required: true })}</div>
      <div class="grid2">${f('age', '享年／行年', 'inputmode="numeric"')}</div></fieldset>
      <fieldset><legend>施主</legend><div class="grid2">${f('sesyu', '施主')}${f('zoku', '施主との続柄')}</div></fieldset>
      <fieldset><legend>納骨場所</legend><div class="grid2">${f('nokName', '名称')}${f('nokLot', '地番')}${f('nokZip', '郵便番号', 'inputmode="numeric"')}${f('nokAddr', '住所')}</div></fieldset>
      ${k ? `<label class="f"><span>檀家（付け替え）</span><select name="dankaId">${[...S.danka].sort((a, c) => cmpKana(a.kana, c.kana)).map(x => `<option value="${x.id}"${x.id === b.dankaId ? ' selected' : ''}>${esc(x.name)}（${esc(x.kana)}）</option>`).join('')}</select></label>` : ''}
      <label class="f"><span>メモ</span><textarea name="memo">${esc(b.memo || '')}</textarea></label>
      <div class="bar"><button class="btn pri" type="submit">保存</button><button class="btn" type="button" onclick="history.back()">キャンセル</button></div>
    </form>`;
  $('#f', el).onsubmit = ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target); const v = n => String(fd.get(n) || '').trim();
    if (!v('name')) return toast('故人名を入力してください');
    const { out, err } = collectDates(ev.target); if (err) return toast('命日：' + err);
    const rec = { name: v('name'), kana: toHira(v('kana')), kaimyo: v('kaimyo'), kaimyoKana: toHira(v('kaimyoKana')), death: out.death, age: v('age'), sesyu: v('sesyu'), zoku: v('zoku'), nokName: v('nokName'), nokLot: v('nokLot'), nokZip: v('nokZip'), nokAddr: v('nokAddr'), memo: String(fd.get('memo') || ''), dankaId: v('dankaId') || b.dankaId };
    let id = k?.id;
    commit(() => { if (k) Object.assign(k, rec); else { id = rid(); S.kojin.push({ id, ...rec }); } }, '保存しました');
    go('#/kojin/' + id);
  };
}

// ============================================================ 年忌別リスト
let nenkiYear = null, nenkiFrom = null, nenkiTo = null;
function nenkiBetween(from, to) {
  const out = [];
  for (const k of S.kojin) for (const n of nenkiList(k)) if (n.date >= from && n.date <= to) out.push({ k, n, d: dk(k.dankaId) });
  return out.sort((a, b) => a.n.date.localeCompare(b.n.date));
}
// ===== 月命日（指定地区の檀家を、最も新しく亡くなった故人の命日の月ごとに）=====
let meiMonth = null;
function meinichiList() {
  const areas = (S.settings.meiArea || []).map(norm).filter(Boolean);
  const byD = {}; for (const k of S.kojin) if (k.death) (byD[k.dankaId] = byD[k.dankaId] || []).push(k);
  const out = [];
  for (const d of S.danka) {
    const ad = norm((d.addr1 || '') + ' ' + (d.addr2 || ''));
    if (!areas.length || !areas.some(a => ad.includes(a))) continue;
    const k = (byD[d.id] || []).sort((a, b) => b.death.localeCompare(a.death))[0] || null;
    out.push({ d, k, m: k ? +k.death.slice(5, 7) : 0, day: k ? +k.death.slice(8, 10) : 0 });
  }
  return out.sort((a, b) => a.day - b.day || (a.d.kana || a.d.name).localeCompare(b.d.kana || b.d.name, 'ja'));
}
route(/^meinichi$/, el => {
  if (meiMonth == null) meiMonth = new Date().getMonth() + 1;
  const all = meinichiList(); const cnt = m => all.filter(x => x.m === m).length;
  const areas = (S.settings.meiArea || []).join('・');
  el.innerHTML = `
    <h1>月命日</h1>
    <p class="hint">住所に「${esc(areas || '（未設定）')}」を含む檀家を、その家で最も新しく亡くなった故人の命日の月で表示します。地区は 設定 → 月命日の対象地区 で変更できます。</p>
    <div class="yeartabs">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => `<button type="button" data-m="${m}" class="${m === meiMonth ? 'on' : ''}">${m}月 <span class="small">${cnt(m)}</span></button>`).join('')}${cnt(0) ? `<button type="button" data-m="0" class="${meiMonth === 0 ? 'on' : ''}">命日未登録 <span class="small">${cnt(0)}</span></button>` : ''}</div>
    <div class="bar"><span class="count grow" id="cnt"></span><button class="btn sm" id="xl">Excelに出力</button><button class="btn sm" id="pr">印刷</button></div>
    <div id="out"></div>`;
  const list = all.filter(x => x.m === meiMonth);
  $('#cnt', el).textContent = `${meiMonth ? meiMonth + '月' : '命日未登録'}：${list.length}軒（対象 ${all.length}軒）`;
  $('#out', el).innerHTML = list.length ? `<ul class="list">${list.map(({ d, k, day }) => `<li><a href="#/danka/${d.id}"><span class="main">${k ? `<b style="color:var(--shu)">${day}日</b>　` : ''}<span class="t">${esc(d.name)} 家</span><br><span class="s">${esc(d.addr1 || d.addr2 || '')}${d.tel1 ? '　' + esc(d.tel1) : ''}</span>${k ? `<br><span class="s">故人 ${esc(k.name)}${k.kaimyo ? '　' + esc(k.kaimyo) : ''}　命日 ${fmtDate(k.death)}</span>` : '<br><span class="s">命日が登録された故人がいません</span>'}</span></a></li>`).join('')}</ul>` : '<p class="mute">この月に該当する檀家はいません。</p>';
  for (const b of $$('.yeartabs button', el)) b.onclick = () => { meiMonth = +b.dataset.m; render(); };
  $('#xl', el).onclick = () => exportSheet(`月命日${meiMonth || '未登録'}`, ['命日の日', '代表者名', 'かな', '郵便番号', '住所', '電話番号', '故人名', '戒名', '命日（和暦）', '命日（西暦）'],
    list.map(({ d, k, day }) => { const a = addrOf(d); return [k ? day + '日' : '', d.name, d.kana, a.zip, a.addr, d.tel1, k?.name || '', k?.kaimyo || '', k ? fmtDate(k.death) : '', k ? k.death.replace(/-/g, '/') : '']; }),
    `寺務帳_月命日_${meiMonth ? meiMonth + '月' : '未登録'}.xlsx`);
  $('#pr', el).onclick = () => print();
});

route(/^nenki$/, el => {
  const y0 = new Date().getFullYear();
  if (!nenkiYear) nenkiYear = y0;
  el.innerHTML = `
    <h1>年忌別リスト</h1>
    <div class="yeartabs">${[y0, y0 + 1, y0 + 2].map(y => `<button type="button" data-y="${y}" class="${y === nenkiYear ? 'on' : ''}">${fmtYear(y)}</button>`).join('')}<button type="button" data-y="custom" class="${nenkiYear === 'custom' ? 'on' : ''}">期間を指定</button></div>
    <div id="custom" ${nenkiYear === 'custom' ? '' : 'hidden'} class="card">
      <div class="grid2"><div class="f"><span class="mute small">開始日</span>${dateInput('from', nenkiFrom || todayISO())}</div><div class="f"><span class="mute small">終了日</span>${dateInput('to', nenkiTo || addDays(todayISO(), 90))}</div></div>
      <button class="btn sec" id="apply">この期間で表示</button>
    </div>
    <div class="bar"><span class="count grow" id="cnt"></span><button class="btn sm" id="xl">Excelに出力</button><button class="btn sm" id="pr">印刷</button></div>
    <div id="out"></div>`;
  const range = () => nenkiYear === 'custom' ? [nenkiFrom || todayISO(), nenkiTo || addDays(todayISO(), 90)] : [`${nenkiYear}-01-01`, `${nenkiYear}-12-31`];
  const draw = () => {
    const [from, to] = range(); const list = nenkiBetween(from, to);
    $('#cnt', el).textContent = `${fmtDate(from)} 〜 ${fmtDate(to)}：${list.length}件`;
    const groups = {}; for (const x of list) (groups[x.n.n] = groups[x.n.n] || []).push(x);
    $('#out', el).innerHTML = NENKI.filter(n => groups[n.n]).map(n => `<section class="ngroup"><h3><span class="chip shu">${n.label}</span><span class="c">${groups[n.n].length}名</span></h3>
      <ul class="list">${groups[n.n].map(({ k, n: nn, d }) => `<li><a href="#/kojin/${k.id}"><span class="main"><b style="color:var(--shu)">${fmtDate(nn.date, { wd: true })}</b><br><span class="t">${esc(k.name)}</span>${k.kaimyo ? `　${esc(k.kaimyo)}` : ''}<br><span class="s">${d ? esc(d.name) + ' 家　' : ''}命日 ${fmtDate(k.death)}</span></span></a></li>`).join('')}</ul></section>`).join('') || '<p class="mute">この期間に年忌を迎える故人はいません。</p>';
  };
  for (const b of $$('.yeartabs button', el)) b.onclick = () => { nenkiYear = b.dataset.y === 'custom' ? 'custom' : +b.dataset.y; render(); };
  const ap = $('#apply', el);
  ap.onclick = () => { const { out, err } = collectDates($('#custom', el)); if (err) return toast(err); if (out.from > out.to) return toast('開始日が終了日より後になっています'); nenkiFrom = out.from; nenkiTo = out.to; draw(); };
  $('#xl', el).onclick = () => { const [f, t] = range(); exportNenki(f, t); };
  $('#pr', el).onclick = () => print();
  draw();
});

// ============================================================ Excel 入出力
const COLS_D = [
  ['id', '檀家門徒ID（更新の場合は必須）'], ['name', '代表者名'], ['kana', '代表者名（かな）'], ['types', '種別'],
  ['mail', '案内状送付可否(0：発送不可, 1 : 住所1, 2 :　住所2)'], ['zip1', '郵便番号１'], ['addr1', '住所１'], ['tel1', '電話番号１'],
  ['zip2', '郵便番号2'], ['addr2', '住所2'], ['tel2', '電話番号2'], ['graveName', '所有墓地名'], ['graveZip', '墓地郵便番号'],
  ['graveAddr', '墓地住所'], ['graveLot', '墓地地番'], ['memo', 'メモ'],
];
const COLS_K = [
  ['id', '故人ID（更新の場合は必須）'], ['name', '故人名'], ['kana', '故人名（かな）'], ['death', '命日：YYYY/MM/DD'],
  ['kaimyo', '戒名/法名/法号'], ['kaimyoKana', '戒名/法名/法号（かな）'], ['age', '享年'], ['nokName', '納骨場所名称'],
  ['nokZip', '納骨場所郵便番号'], ['nokAddr', '納骨場所住所'], ['nokLot', '納骨場所地番'], ['sesyu', '施主'], ['zoku', '施主との続柄'], ['memo', 'メモ'],
];
const needX = () => { if (!window.XLSX) { toast('Excel機能を読み込み中です。少し待ってからもう一度お試しください'); return false; } return true; };
const cellStr = v => v == null ? '' : String(v).replace(/_x000[dD]_/g, '').replace(/\r\n?/g, '\n').trim();

// インポート計画を作る（既存データの複製に適用）
function planImport(rows, replaceAll) {
  const st = replaceAll ? Object.assign(clone(S), { danka: [], kojin: [] }) : clone(S);
  const res = { st, dNew: 0, dUpd: 0, kNew: 0, kUpd: 0, newTypes: [], warns: [], errors: [] };
  // ヘッダー行を探す
  let h = rows.findIndex(r => r && cellStr(r[0]).startsWith('檀家門徒ID'));
  if (h < 0) { res.errors.push('見出し行（「檀家門徒ID…」で始まる行）が見つかりません。お寺プラスから出力したExcelか、同じ形式のファイルを選んでください。'); return res; }
  const hdr = rows[h].map(cellStr);
  // 列位置：見出し名で検索（故人側は「故人ID」以降）
  const kStart = hdr.findIndex(x => x.startsWith('故人ID'));
  const sq = s => s.normalize('NFKC').replace(/\s/g, '');
  const findCol = (label, from, to) => { for (let i = from; i < to; i++) if (hdr[i] && sq(hdr[i]) === sq(label)) return i; return -1; };
  const dIdx = COLS_D.map(([, l], i) => { const c = findCol(l, 0, kStart < 0 ? hdr.length : kStart); return c >= 0 ? c : i; });
  const kIdx = COLS_K.map(([, l], i) => { if (kStart < 0) return -1; const c = findCol(l, kStart, hdr.length); return c >= 0 ? c : kStart + i; });
  const byId = new Map(st.danka.map(d => [d.id, d]));
  const byNK = new Map(st.danka.map(d => [d.name + '|' + d.kana, d]));
  const kById = new Map(st.kojin.map(k => [k.id, k]));
  const typeSet = new Set(st.types);
  let cur = null;
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || []; const ln = r + 1;
    const dv = Object.fromEntries(COLS_D.map(([k], i) => [k, cellStr(row[dIdx[i]])]));
    const kv = Object.fromEntries(COLS_K.map(([k], i) => [k, kIdx[i] >= 0 ? row[kIdx[i]] : '']));
    const dBlank = COLS_D.every(([k]) => !dv[k]);
    const kBlank = COLS_K.every(([k]) => cellStr(kv[k]) === '');
    if (dBlank && kBlank) continue;
    if (!dBlank) {
      const others = COLS_D.filter(([k]) => !['id', 'name', 'kana'].includes(k)).some(([k]) => dv[k]);
      let d = dv.id ? byId.get(dv.id) : null;
      if (!d && !dv.id && dv.name && dv.kana) d = byNK.get(dv.name + '|' + toHira(dv.kana));
      const refOnly = d && !others && (!dv.name || (dv.name === d.name));
      if (!d && !(dv.name && dv.kana)) { res.errors.push(`${ln}行目：代表者名とかなが必要です`); cur = null; continue; }
      if (!refOnly) {
        const mailN = /^[012]/.test(dv.mail) ? +dv.mail[0] : (dv.mail ? NaN : 1);
        if (isNaN(mailN)) res.warns.push(`${ln}行目：案内状送付可否「${dv.mail}」を読み取れないため「住所1」にしました`);
        const types = dv.types ? dv.types.split(/[,、，]/).map(s => s.trim()).filter(Boolean) : [];
        for (const t of types) if (!typeSet.has(t)) { typeSet.add(t); st.types.push(t); res.newTypes.push(t); }
        const rec = { name: dv.name || d?.name, kana: toHira(dv.kana || d?.kana || ''), types, mail: isNaN(mailN) ? 1 : mailN, zip1: dv.zip1, addr1: dv.addr1, tel1: dv.tel1, zip2: dv.zip2, addr2: dv.addr2, tel2: dv.tel2, graveName: dv.graveName, graveZip: dv.graveZip, graveAddr: dv.graveAddr, graveLot: dv.graveLot, memo: dv.memo };
        if (d) { Object.assign(d, rec); res.dUpd++; }
        else { d = { id: dv.id || rid(), ...rec, getsuki: {}, created: todayISO() }; st.danka.push(d); byId.set(d.id, d); res.dNew++; }
        byNK.set(d.name + '|' + d.kana, d);
      }
      cur = d;
    }
    if (!kBlank) {
      if (!cur) { res.errors.push(`${ln}行目：故人の所属する檀家がわかりません（上の行に檀家がありません）`); continue; }
      const name = cellStr(kv.name);
      if (!name) { res.errors.push(`${ln}行目：故人名がありません`); continue; }
      const death = parseDateText(kv.death);
      if (cellStr(kv.death) && !death) res.warns.push(`${ln}行目：命日「${cellStr(kv.death)}」を読み取れませんでした（空欄で登録）`);
      if (!cellStr(kv.death)) res.warns.push(`${ln}行目：${name} の命日が空欄です`);
      const rec = { dankaId: cur.id, name, kana: toHira(cellStr(kv.kana)), death: death || '', kaimyo: cellStr(kv.kaimyo), kaimyoKana: toHira(cellStr(kv.kaimyoKana)), age: cellStr(kv.age), nokName: cellStr(kv.nokName), nokZip: cellStr(kv.nokZip), nokAddr: cellStr(kv.nokAddr), nokLot: cellStr(kv.nokLot), sesyu: cellStr(kv.sesyu), zoku: cellStr(kv.zoku), memo: cellStr(kv.memo) };
      const kid = cellStr(kv.id);
      let k = kid ? kById.get(kid) : st.kojin.find(x => x.dankaId === cur.id && x.name === name && x.death === rec.death);
      if (k) { Object.assign(k, rec); res.kUpd++; }
      else { k = { id: kid || rid(), ...rec }; st.kojin.push(k); kById.set(k.id, k); res.kNew++; }
    }
  }
  return res;
}
async function readWorkbook(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const name = wb.SheetNames.includes('一覧情報') ? '一覧情報' : wb.SheetNames[0];
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, raw: true });
}
function exportAll({ type = '', mailOnly = false } = {}) {
  if (!needX()) return;
  const aoa = [Array(30).fill(null), [...COLS_D.map(c => c[1]), ...COLS_K.map(c => c[1])]];
  aoa[0][0] = '檀家門徒情報'; aoa[0][16] = '故人情報';
  const ds = S.danka.filter(d => (!type || (d.types || []).includes(type)) && (!mailOnly || +d.mail !== 0)).sort((a, b) => cmpKana(a.kana, b.kana));
  const mailStr = m => ['0:発送不可', '1:住所1', '2:住所2'][+m || 0];
  for (const d of ds) {
    const drow = COLS_D.map(([k]) => k === 'types' ? (d.types || []).join(',') : k === 'mail' ? mailStr(d.mail) : (d[k] || null));
    const ks = kojinOf(d.id);
    const krow = k => COLS_K.map(([c]) => c === 'death' ? slash(k.death) || null : c === 'age' ? (k.age !== '' && !isNaN(k.age) ? +k.age : (k.age || null)) : (k[c] || null));
    if (!ks.length) aoa.push([...drow, ...Array(14).fill(null)]);
    ks.forEach((k, i) => aoa.push([...(i === 0 ? drow : Array(16).fill(null)), ...krow(k)]));
  }
  for (const r of aoa) for (let i = 0; i < r.length; i++) if (typeof r[i] === 'string') r[i] = r[i].replace(/\r\n?/g, '\n');
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[1].map((h, i) => ({ wch: [1, 6, 9, 15, 17, 25, 29].includes(i) ? 24 : 14 }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '一覧情報');
  XLSX.writeFile(wb, `寺務帳_檀家故人_${todayISO()}.xlsx`);
  return ds.length;
}
function exportSheet(name, header, rows, file) {
  if (!needX()) return;
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = header.map(h => ({ wch: Math.max(10, Math.min(36, String(h).length * 2 + 6)) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, name);
  XLSX.writeFile(wb, file);
}
function addrOf(d) { const two = +d.mail === 2; return { zip: two ? d.zip2 : d.zip1, addr: two ? d.addr2 : d.addr1 }; }
function exportNenki(from, to) {
  const list = nenkiBetween(from, to);
  exportSheet('年忌リスト', ['年忌日（和暦・西暦）', '年忌日', '回忌', '故人名', '故人名（かな）', '戒名/法名/法号', '命日（和暦・西暦）', '命日', '享年', '施主', '施主との続柄', '檀家（代表者名）', '案内状', '郵便番号', '住所', '電話番号'],
    list.map(({ k, n, d }) => { const a = d ? addrOf(d) : {}; return [fmtDate(n.date), slash(n.date), n.label, k.name, k.kana, k.kaimyo, fmtDate(k.death), slash(k.death), k.age, k.sesyu, k.zoku, d?.name, d ? mailLabel(d.mail) : '', a.zip, a.addr, d?.tel1]; }),
    `寺務帳_年忌リスト_${from}_${to}.xlsx`);
}
function exportAtena(type) {
  const ds = S.danka.filter(d => +d.mail !== 0 && (!type || (d.types || []).includes(type))).sort((a, b) => cmpKana(a.kana, b.kana));
  exportSheet('宛名リスト', ['代表者名', 'かな', '郵便番号', '住所', '電話番号', '種別'], ds.map(d => { const a = addrOf(d); return [d.name, d.kana, a.zip, a.addr, d.tel1, (d.types || []).join(',')]; }), `寺務帳_宛名リスト_${todayISO()}.xlsx`);
  return ds.length;
}
function exportEvents(from, to) {
  const list = eventsBetween(from, to);
  exportSheet('予定一覧', ['日付（和暦・西暦）', '日付', '時刻', '区分', '檀家', '故人', '予定補足', '担当', 'メモ', '自動'], list.map(e => [fmtDate(e.date, { wd: true }), slash(e.date), evTime(e), cat(e.cat).name, dk(e.dankaId)?.name || '', kj(e.kojinId)?.name || '', e.note, e.tanto, e.memo, e.virtual ? '月忌参り(自動)' : '']), `寺務帳_予定_${from}_${to}.xlsx`);
  return list.length;
}
function downloadText(text, file, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = file; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

route(/^data$/, el => {
  const y = new Date().getFullYear();
  const lb = S.settings.lastBackup;
  el.innerHTML = `
    <h1>データ</h1>
    <div class="stat"><div>檀家<b>${S.danka.length}</b></div><div>故人<b>${S.kojin.length}</b></div><div>予定<b>${S.events.length}</b></div><div>最終バックアップ<b style="font-size:15px">${lb ? fmtDate(lb.slice(0, 10)) : 'なし'}</b></div></div>
    <section class="card">
      <h2 style="margin-top:0">Excelから取り込む</h2>
      <p class="hint">お寺プラスの「データ出力」で作ったExcel（シート「一覧情報」）をそのまま読み込めます。同じ形式で作ったファイルも取り込めます。IDが一致する檀家・故人は更新、ないものは新規に登録します。命日は「2011/02/10」のほか「昭和20年3月10日」「S20.3.10」も読み取れます。</p>
      <div class="drop" id="drop"><p>ここにExcelファイルをドロップ、または</p><label class="btn sec">ファイルを選ぶ<input type="file" id="file" accept=".xlsx,.xls,.csv" hidden></label></div>
      <label class="chk"><input type="checkbox" id="repl">今の檀家・故人をすべて消してから取り込む（予定と設定は残ります）</label>
      <div id="plan"></div>
    </section>
    <section class="card">
      <h2 style="margin-top:0">Excelに出力する</h2>
      <div class="grid2">
        <label class="f"><span>種別で絞り込み</span><select id="xtype"><option value="">すべて</option>${S.types.map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" id="xmail">案内状を送付する檀家だけ</label>
      </div>
      <div class="bar"><button class="btn pri" id="xall">檀家・故人（取込と同じ形式）</button><button class="btn" id="xatena">宛名リスト</button></div>
      <p class="hint">「取込と同じ形式」はお寺プラスのインポート形式と同じ列です。宛名リストは案内状の送付先（住所1/住所2）を使います。</p>
      <h3>予定・年忌の期間出力</h3>
      <div class="grid2"><div class="f"><span class="mute small">開始日</span>${dateInput('from', `${y}-01-01`)}</div><div class="f"><span class="mute small">終了日</span>${dateInput('to', `${y}-12-31`)}</div></div>
      <div class="bar"><button class="btn" id="xev">予定一覧</button><button class="btn" id="xnk">年忌リスト</button></div>
    </section>
    <section class="card">
      <h2 style="margin-top:0">バックアップ（全データ）</h2>
      <p class="hint">データはこの端末の中だけに保存されています。端末の故障や機種変更に備え、定期的にバックアップを保存してください。スマホとパソコンでデータを移すときも、このファイルを使います。</p>
      <div class="bar"><button class="btn pri" id="bk">バックアップを保存</button><label class="btn">バックアップから復元<input type="file" id="rs" accept=".json,application/json" hidden></label></div>
    </section>`;
  // 取り込み
  const handle = async file => {
    if (!file || !needX()) return;
    try {
      const rows = await readWorkbook(file);
      const p = planImport(rows, $('#repl', el).checked);
      const box = $('#plan', el);
      if (p.errors.length && !(p.dNew + p.dUpd + p.kNew + p.kUpd)) { box.innerHTML = `<p class="dprev err">${p.errors.map(esc).join('<br>')}</p>`; return; }
      box.innerHTML = `<h3>取り込み内容の確認：${esc(file.name)}</h3>
        <div class="stat"><div>檀家 新規<b>${p.dNew}</b></div><div>檀家 更新<b>${p.dUpd}</b></div><div>故人 新規<b>${p.kNew}</b></div><div>故人 更新<b>${p.kUpd}</b></div></div>
        ${p.newTypes.length ? `<p class="hint">新しい種別を追加します：${p.newTypes.map(esc).join('、')}</p>` : ''}
        ${p.errors.length ? `<p><b>取り込めない行 ${p.errors.length}件</b></p><div class="warnlist">${p.errors.map(esc).join('<br>')}</div>` : ''}
        ${p.warns.length ? `<p><b>確認が必要な行 ${p.warns.length}件</b>（取り込みは行われます）</p><div class="warnlist">${p.warns.map(esc).join('<br>')}</div>` : ''}
        <div class="bar"><button class="btn pri" id="go">取り込む</button><button class="btn" id="cancel">やめる</button></div>`;
      $('#cancel', box).onclick = () => { box.innerHTML = ''; };
      $('#go', box).onclick = () => { commit(() => { S = p.st; }, `取り込みました（檀家${p.dNew + p.dUpd}件・故人${p.kNew + p.kUpd}件）`, true); render(); };
    } catch (e) { toast('ファイルを読み込めませんでした：' + e.message); }
  };
  $('#file', el).onchange = e => handle(e.target.files[0]);
  const drop = $('#drop', el);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); };
  // 出力
  $('#xall', el).onclick = () => { const n = exportAll({ type: $('#xtype', el).value, mailOnly: $('#xmail', el).checked }); n != null && toast(`檀家${n}件を出力しました`); };
  $('#xatena', el).onclick = () => { const n = exportAtena($('#xtype', el).value); n != null && toast(`${n}件を出力しました`); };
  const per = () => { const { out, err } = collectDates(el.querySelectorAll('section')[1]); if (err) { toast(err); return null; } if (out.from > out.to) { toast('開始日が終了日より後です'); return null; } return out; };
  $('#xev', el).onclick = () => { const p = per(); if (p) { const n = exportEvents(p.from, p.to); n != null && toast(`予定${n}件を出力しました`); } };
  $('#xnk', el).onclick = () => { const p = per(); p && exportNenki(p.from, p.to); };
  // バックアップ
  $('#bk', el).onclick = () => { S.settings.lastBackup = new Date().toISOString(); save(); downloadText(JSON.stringify({ app: 'jimucho', exported: S.settings.lastBackup, data: S }), `寺務帳_バックアップ_${todayISO()}.json`); render(); toast('バックアップを保存しました'); };
  $('#rs', el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); const data = j.data || j;
      if (!Array.isArray(data.danka) || !Array.isArray(data.kojin)) throw new Error('寺務帳のバックアップではありません');
      if (!await confirmBox(`バックアップ（檀家${data.danka.length}件・故人${data.kojin.length}名・予定${(data.events || []).length}件）で、今のデータをすべて置き換えますか？`, '復元する', true)) return;
      commit(() => { S = migrate(data); }, '復元しました', true); render();
    } catch (err) { toast('復元できませんでした：' + err.message); }
  };
});

// ============================================================ 設定
const sha = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jimucho:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
route(/^settings$/, el => {
  const st = S.settings;
  el.innerHTML = `
    <h1>設定</h1>
    <section class="card"><h2 style="margin-top:0">日付の表示</h2>
      <label class="chk"><input type="radio" name="ord" value="wa"${st.order === 'wa' ? ' checked' : ''}>和暦(西暦)　例：${esc(fmtSample('wa'))}</label>
      <label class="chk"><input type="radio" name="ord" value="sei"${st.order === 'sei' ? ' checked' : ''}>西暦(和暦)　例：${esc(fmtSample('sei'))}</label>
    </section>
    <section class="card"><h2 style="margin-top:0">檀家の種別（最大50）</h2>
      <ul class="list" id="types">${S.types.map((t, i) => `<li><div class="row"><span class="main">${esc(t)}</span><span class="r">${S.danka.filter(d => (d.types || []).includes(t)).length}件</span><button class="btn sm" data-ren="${i}">名前変更</button><button class="btn sm danger" data-del="${i}">削除</button></div></li>`).join('')}</ul>
      <div class="bar" style="margin-top:10px"><input id="newtype" class="grow" placeholder="新しい種別（例：檀家、信徒、護持会）"><button class="btn sec" id="addtype">追加</button></div>
    </section>
    <section class="card"><h2 style="margin-top:0">予定区分と色</h2>
      ${S.cats.map((c, i) => `<div class="bar"><input type="color" value="${esc(c.color)}" data-ci="${i}" aria-label="色"><input value="${esc(c.name)}" data-cn="${i}" class="grow" aria-label="区分名"><label class="chk small"><input type="checkbox" data-co="${i}"${c.ots ? ' checked' : ''}>お勤め履歴に含める</label>${c.id === 'getsuki' || S.events.some(e => e.cat === c.id) ? '' : `<button class="btn sm danger" data-cd="${i}">削除</button>`}</div>`).join('')}
      <div class="bar"><input id="newcat" class="grow" placeholder="新しい区分（例：祥月命日、行事）"><button class="btn sec" id="addcat">追加</button></div>
    </section>
    <section class="card"><h2 style="margin-top:0">年忌の対象</h2><p class="hint">宗派・地域に合わせて、表示する年忌を選んでください。</p>
      <div>${NENKI.map(n => `<label class="chk" style="display:inline-flex;margin-right:16px"><input type="checkbox" data-nk="${n.n}"${st.nenki.includes(n.n) ? ' checked' : ''}>${n.label}</label>`).join('')}</div>
    </section>
    <section class="card"><h2 style="margin-top:0">担当者</h2><p class="hint">寺族・役僧など、予定の担当者の候補です。カレンダーを担当者別に絞り込めます。</p>
      <div class="bar"><input id="tanto" class="grow" value="${esc(st.tanto.join('、'))}" placeholder="例：住職、副住職、坊守（「、」区切り）"><button class="btn sec" id="savetanto">保存</button></div>
    </section>
    <section class="card"><h2 style="margin-top:0">月命日の対象地区</h2><p class="hint">住所1・住所2にこの言葉を含む檀家が「月命日」タブに表示されます（複数は「、」区切り）。</p>
      <div class="bar"><input id="meiarea" class="grow" value="${esc((st.meiArea || []).join('、'))}" placeholder="例：岐部"><button class="btn sec" id="savemei">保存</button></div>
    </section>
    <section class="card"><h2 style="margin-top:0">アプリのロック</h2>
      <p class="hint">起動時と、しばらく他のアプリを使った後に4桁の暗証番号を求めます。${st.pin ? '<b>現在：設定済み</b>' : '現在：未設定'}</p>
      <div class="bar"><input id="pin" inputmode="numeric" maxlength="4" placeholder="4桁の数字" style="width:10em" autocomplete="off"><button class="btn sec" id="setpin">${st.pin ? '変更' : '設定'}</button>${st.pin ? '<button class="btn danger" id="clrpin">解除</button>' : ''}</div>
    </section>
    ${CLOUD ? `<section class="card"><h2 style="margin-top:0">家族メンバー</h2>
      <p class="hint">ログイン中：<b>${esc(fb.user?.email)}</b>${isOwner() ? '（管理者）' : ''}</p>
      ${isOwner() ? `<p class="hint">ここに追加したメールアドレスの人だけが、ログインして同じデータを見たり編集したりできます。追加した人には、アプリのURLを伝えて「新規登録」してもらってください。</p>
      <ul class="list" id="mem">${fb.meta.members.map(m => `<li><div class="row"><span class="main">${esc(m)}${m === fb.meta.owner ? '（管理者）' : ''}</span>${m === fb.meta.owner ? '' : `<button class="btn sm danger" data-rm="${esc(m)}">外す</button>`}</div></li>`).join('')}</ul>
      <div class="bar" style="margin-top:10px"><input id="newmem" type="email" class="grow" placeholder="家族のメールアドレス"><button class="btn sec" id="addmem">追加</button></div>` : '<p class="hint">メンバーの追加・削除は管理者が行います。</p>'}
      <button class="btn" id="logout">ログアウト</button></section>` : ''}
    <section class="card" ${CLOUD && !isOwner() ? 'hidden' : ''}><h2 style="margin-top:0">すべてのデータを削除</h2><p class="hint">${CLOUD ? 'クラウド上の檀家・故人・予定・設定をすべて消します（家族全員の画面から消えます）。' : 'この端末に保存された檀家・故人・予定・設定をすべて消します。'}先にバックアップを保存してください。</p><button class="btn danger" id="wipe">すべて削除</button></section>
    <p class="hint">寺務帳 v1.1　${CLOUD ? 'データはクラウド（Firebase）に保存され、許可した家族だけが見られます。電波がない時も使え、つながると自動で同期します。' : 'データはこの端末のブラウザ内（IndexedDB）に保存され、外部には送信されません。'}</p>`;
  if (CLOUD) {
    $('#logout', el).onclick = async () => { if (await confirmBox('ログアウトしますか？')) { await FB.signOut(fb.auth); location.reload(); } };
    const am = $('#addmem', el);
    am && (am.onclick = async () => { const v = lowerMail($('#newmem', el).value); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('メールアドレスを確認してください'); if (fb.meta.members.includes(v)) return toast('すでに追加されています'); try { const nm = [...new Set([...fb.meta.members, v])]; await FB.updateDoc(templeRef(), { members: nm }); fb.meta.members = nm; toast('追加しました'); render(); } catch (e) { toast('追加できませんでした：' + e.message); } });
    const ml = $('#mem', el);
    ml && (ml.onclick = async e => { const m = e.target.dataset.rm; if (!m) return; if (!await confirmBox(`${m} を外しますか？この人は使えなくなります。`, '外す', true)) return; try { const nm = fb.meta.members.filter(x => x !== m); await FB.updateDoc(templeRef(), { members: nm }); fb.meta.members = nm; toast('外しました'); render(); } catch (err) { toast('変更できませんでした：' + err.message); } });
  }
  for (const r of $$('[name=ord]', el)) r.onchange = () => commit(() => { st.order = r.value; }, '表示を変更しました');
  $('#addtype', el).onclick = () => { const v = $('#newtype', el).value.trim(); if (!v) return; if (S.types.includes(v)) return toast('同じ種別があります'); if (S.types.length >= 50) return toast('種別は50までです'); commit(() => S.types.push(v), '追加しました'); render(); };
  $('#types', el).onclick = async e => {
    const ren = e.target.dataset.ren, del = e.target.dataset.del;
    if (ren != null) { const old = S.types[ren]; modal(`<h3>種別の名前を変更</h3><input id="nv" value="${esc(old)}"><div class="acts"><button class="btn" id="c">キャンセル</button><button class="btn pri" id="o">変更</button></div>`, (m, close) => { $('#c', m).onclick = close; $('#o', m).onclick = () => { const nv = $('#nv', m).value.trim(); if (!nv || (nv !== old && S.types.includes(nv))) return toast('名前を確認してください'); close(); commit(() => { S.types[ren] = nv; for (const d of S.danka) d.types = (d.types || []).map(t => t === old ? nv : t); }, '変更しました'); render(); }; }); }
    if (del != null) { const t = S.types[del]; if (!await confirmBox(`種別「${t}」を削除しますか？檀家からもこの種別が外れます。`, '削除', true)) return; commit(() => { S.types.splice(del, 1); for (const d of S.danka) d.types = (d.types || []).filter(x => x !== t); }, '削除しました', true); render(); }
  };
  for (const i of $$('[data-ci]', el)) i.onchange = () => commit(() => { S.cats[i.dataset.ci].color = i.value; }, '色を変更しました');
  for (const i of $$('[data-cn]', el)) i.onchange = () => { const v = i.value.trim(); if (v) commit(() => { S.cats[i.dataset.cn].name = v; }, '変更しました'); };
  for (const i of $$('[data-co]', el)) i.onchange = () => commit(() => { S.cats[i.dataset.co].ots = i.checked; }, '変更しました');
  for (const b of $$('[data-cd]', el)) b.onclick = () => { commit(() => { S.cats.splice(+b.dataset.cd, 1); }, '削除しました', true); render(); };
  $('#addcat', el).onclick = () => { const v = $('#newcat', el).value.trim(); if (!v) return; commit(() => S.cats.push({ id: rid(), name: v, color: '#6b7a8f', ots: false }), '追加しました'); render(); };
  for (const c of $$('[data-nk]', el)) c.onchange = () => commit(() => { const n = +c.dataset.nk; st.nenki = c.checked ? [...new Set([...st.nenki, n])].sort((a, b) => a - b) : st.nenki.filter(x => x !== n); }, '変更しました');
  $('#savemei', el).onclick = () => commit(() => { st.meiArea = $('#meiarea', el).value.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean); }, '保存しました');
  $('#savetanto', el).onclick = () => commit(() => { st.tanto = $('#tanto', el).value.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean); }, '保存しました');
  $('#setpin', el).onclick = async () => { const v = $('#pin', el).value.normalize('NFKC'); if (!/^\d{4}$/.test(v)) return toast('4桁の数字を入力してください'); const h = await sha(v); commit(() => { st.pin = h; }, '暗証番号を設定しました'); render(); };
  const cp = $('#clrpin', el); cp && (cp.onclick = () => { commit(() => { st.pin = null; }, 'ロックを解除しました'); render(); });
  $('#wipe', el).onclick = async () => { if (!await confirmBox('すべてのデータを削除します。よろしいですか？', 'すべて削除', true)) return; commit(() => { S = DEFAULT(); }, '削除しました', true); render(); };
});
function fmtSample(o) { const keep = S.settings.order; S.settings.order = o; const r = fmtDate(todayISO()); S.settings.order = keep; return r; }

// ============================================================ ロック
let hiddenAt = 0;
function showLock() {
  if (!S.settings.pin) return;
  const L = $('#lock'); let v = '';
  const draw = (msg = '') => { L.innerHTML = `<div style="text-align:center"><div class="brand" style="justify-content:center;font-size:24px"><span class="mark"></span>寺務帳</div><p>暗証番号を入力してください</p><div class="pindots">${[0, 1, 2, 3].map(i => `<i class="${i < v.length ? 'f' : ''}"></i>`).join('')}</div><p style="min-height:1.5em;color:#ffb4a6">${msg}</p><div class="pin">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(n => n === '' ? '<span></span>' : `<button type="button" data-k="${n}">${n}</button>`).join('')}</div></div>`; };
  const key = async k => {
    if (k === '⌫') v = v.slice(0, -1); else if (v.length < 4) v += k;
    draw();
    if (v.length === 4) { if (await sha(v) === S.settings.pin) { L.hidden = true; L.innerHTML = ''; removeEventListener('keydown', kd); } else { v = ''; draw('番号が違います'); } }
  };
  const kd = e => { if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('⌫'); };
  L.onclick = e => { const b = e.target.closest('[data-k]'); b && key(b.dataset.k); };
  addEventListener('keydown', kd);
  draw(); L.hidden = false;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (S && S.settings.pin && hiddenAt && Date.now() - hiddenAt > 60000 && $('#lock').hidden) showLock(); });

// ============================================================ 起動
async function boot() {
  if (CLOUD) { S = DEFAULT(); await bootCloud(); }
  else {
    try { await DB.open(); const s = await DB.get('state'); S = migrate(s || DEFAULT()); }
    catch (e) { memOnly = true; S = DEFAULT(); setTimeout(() => toast('この環境ではデータを保存できません（プライベートブラウズ等）'), 500); }
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
  $('#today').textContent = fmtDate(todayISO(), { wd: true });
  // オフライン表示（つながったら自動で同期される）
  const offMark = () => { const o = $('#offline'); o.hidden = navigator.onLine; document.body.classList.toggle('off', !navigator.onLine); o.title = CLOUD ? 'つながったら自動で同期します' : ''; };
  addEventListener('online', () => { offMark(); if (CLOUD) toast('オンラインに戻りました。変更を同期します'); }); addEventListener('offline', () => { offMark(); if (CLOUD) toast('オフラインです。入力した内容は、つながったときに自動で同期されます'); }); offMark();
  showLock();
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  // 30日以上バックアップがなければ知らせる
  const lb = S.settings.lastBackup;
  if (S.danka.length && (!lb || Date.now() - Date.parse(lb) > 30 * 864e5)) setTimeout(() => toast('しばらくバックアップを取っていません。「データ」から保存してください'), 1500);
}
// テスト・デバッグ用
window.__jimucho = { get S() { return S; }, fb, save, fmtDate, parseDateText, nenkiList, planImport };
// スマホ幅の表に見出しラベルを付ける
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, q = c; while ((q = q.previousElementSibling)) i += q.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }).observe(document.documentElement, { childList: true, subtree: true });
boot();
}
