/**
 * 寺務帳 × Googleカレンダー連携（Googleカレンダー → 寺務帳）
 *
 * 指定した「色」の予定を、寺務帳のスケジュールに「法要」として取り込みます。
 * Googleカレンダーで登録・修正・削除すると、数分以内に寺務帳に反映されます。
 *
 * 使い方：設定（下の3項目）を確認 → 関数「setup」を選んで ▷実行（最初の1回だけ）
 * 色の確認：関数「checkColors」を実行すると、これから30日の予定と色の名前が「実行ログ」に出ます。
 */
const 設定 = {
  // 法要として取り込む予定の色と、寺務帳での区分（本堂／自宅）
  法要の色: { バナナ: '本堂', ブドウ: '自宅' },
  カレンダーID: 'primary',   // 通常はこのまま（自分のメインのカレンダー）
  取り込み開始日数: 365,     // 最初の取り込みで、何日前の予定から取り込むか
};

// ---- ここから下は変更不要 ----
const PROJECT_ID = 'jimucho-f0105';
const TZ = 'Asia/Tokyo';
const COLOR_IDS = { ラベンダー: '1', セージ: '2', ブドウ: '3', フラミンゴ: '4', バナナ: '5', ミカン: '6', ピーコック: '7', グラファイト: '8', ブルーベリー: '9', バジル: '10', トマト: '11' };
const COLOR_NAMES = Object.fromEntries(Object.entries(COLOR_IDS).map(([k, v]) => [v, k]));
var FIRESTORE_BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/temples/main';

/** 最初に1回だけ実行：自動同期の設定と、最初の取り込み */
function setup() {
  checkSettings_();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncCalendar').forUserCalendar(calendarEmail_()).onEventUpdated().create();
  ScriptApp.newTrigger('syncCalendar').timeBased().everyMinutes(15).create();
  PropertiesService.getScriptProperties().deleteProperty('syncToken');
  const r = syncCalendar();
  console.log('設定が完了しました。取り込み：' + r.upserted + '件（うち檀家に自動で紐付け：' + r.linked + '件）');
}

/** 色の確認：これから30日の予定と、その色の名前を表示 */
function checkColors() {
  const now = new Date();
  const res = Calendar.Events.list(設定.カレンダーID, { timeMin: now.toISOString(), timeMax: new Date(now.getTime() + 30 * 864e5).toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 100 });
  const want = targetColors_();
  (res.items || []).forEach(ev => {
    const c = ev.colorId ? (COLOR_NAMES[ev.colorId] || ev.colorId) : '（カレンダーの既定色）';
    console.log(`${want.includes(ev.colorId) ? '◎取り込む' + (placeOf_(ev.colorId) ? '（' + placeOf_(ev.colorId) + '）' : '') : '　　　　　'}  ${(ev.start.date || ev.start.dateTime).slice(0, 16)}  ${c}  ${ev.summary || '(無題)'}`);
  });
}

/** 同期（トリガーから自動で呼ばれます） */
function syncCalendar() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return { upserted: 0, linked: 0, deleted: 0 };
  try {
    try { return doSync_(); }
    catch (e) {
      if (/410|sync token|fullSyncRequired/i.test(String(e))) { // 同期の目印が古くなった → 最初から取り込み直す
        PropertiesService.getScriptProperties().deleteProperty('syncToken');
        return doSync_();
      }
      throw e;
    }
  } finally { lock.releaseLock(); }
}

function doSync_() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('syncToken');
  const full = !token;
  const opts = { singleEvents: true, showDeleted: true, maxResults: 250 };
  if (token) opts.syncToken = token;
  else opts.timeMin = new Date(Date.now() - 設定.取り込み開始日数 * 864e5).toISOString();
  let items = [], page, pageToken = null;
  do {
    if (pageToken) opts.pageToken = pageToken;
    page = Calendar.Events.list(設定.カレンダーID, opts);
    items = items.concat(page.items || []);
    pageToken = page.nextPageToken;
  } while (pageToken);

  const want = targetColors_();
  const r = { upserted: 0, linked: 0, deleted: 0 };
  let danka = null;
  for (const ev of items) {
    const id = docId_(ev.id);
    const isHouyou = ev.status !== 'cancelled' && want.includes(ev.colorId);
    if (isHouyou) {
      if (!danka) danka = loadDanka_();
      const f = toFields_(ev, id);
      const did = matchDanka_(ev.summary, danka);
      if (did) { f.dankaId = did; r.linked++; }
      firestore_('patch', '/events/' + id + '?' + Object.keys(f).map(k => 'updateMask.fieldPaths=' + k).join('&'), { fields: encode_(f) });
      r.upserted++;
    } else if (!full) {
      // 削除された・色が変わった予定は寺務帳から消す（無い場合は何もしない）
      firestore_('delete', '/events/' + id);
      r.deleted++;
    }
  }
  if (page.nextSyncToken) props.setProperty('syncToken', page.nextSyncToken);
  return r;
}

// Googleカレンダーの予定 → 寺務帳の予定
function toFields_(ev, id) {
  const s = ev.start || {}, e = ev.end || {};
  let date, endDate, start = '', end = '';
  if (s.date) { // 終日
    date = s.date;
    endDate = e.date ? addDays_(e.date, -1) : s.date;
    if (endDate < date) endDate = date;
  } else {
    const sd = new Date(s.dateTime), ed = new Date(e.dateTime || s.dateTime);
    date = Utilities.formatDate(sd, TZ, 'yyyy-MM-dd'); start = Utilities.formatDate(sd, TZ, 'HH:mm');
    endDate = Utilities.formatDate(ed, TZ, 'yyyy-MM-dd'); end = Utilities.formatDate(ed, TZ, 'HH:mm');
  }
  const memo = [ev.location ? '場所：' + ev.location : '', stripHtml_(ev.description || '')].filter(Boolean).join('\n');
  const place = placeOf_(ev.colorId);
  return { id: id, date: date, endDate: endDate, start: start, end: end, cat: PLACE_CATS[place] || 'houyou', place: place, note: ev.summary || '(無題)', memo: memo, gcal: true, gcalLink: ev.htmlLink || '' };
}

// 予定名から檀家を探す（フルネーム → 「◯◯家」「◯◯様」の順）
function normName_(s) { return String(s || '').normalize('NFKC').replace(/[\s　]/g, '').replace(/[^\p{L}\p{N}]/gu, ''); }
function matchDanka_(title, list) {
  const t = normName_(title);
  if (!t) return null;
  const full = list.filter(d => d.n.length >= 2 && t.includes(d.n)).sort((a, b) => b.n.length - a.n.length);
  if (full.length) return full[0].id;
  const sur = list.filter(d => d.s && (t.includes(d.s + '家') || t.includes(d.s + '様') || t.includes(d.s + 'さん')));
  if (sur.length === 1) return sur[0].id;
  return null; // 見つからない・候補が複数 → 寺務帳の画面で選ぶ
}
function loadDanka_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('danka');
  if (hit) return JSON.parse(hit);
  const out = []; let pt = '';
  do {
    const res = firestore_('get', '/danka?pageSize=300&mask.fieldPaths=name' + (pt ? '&pageToken=' + encodeURIComponent(pt) : ''));
    (res && res.documents || []).forEach(doc => {
      const name = (doc.fields && doc.fields.name && doc.fields.name.stringValue) || '';
      const parts = String(name).normalize('NFKC').trim().split(/[\s　]+/);
      out.push({ id: doc.name.split('/').pop(), n: normName_(name), s: parts.length > 1 ? normName_(parts[0]) : '' });
    });
    pt = res && res.nextPageToken;
  } while (pt);
  try { cache.put('danka', JSON.stringify(out), 1800); } catch (_) {}
  return out;
}

// ---- 共通 ----
// 色 → 寺務帳の区分（本堂・自宅、それ以外は「法要」）
const PLACE_CATS = { 本堂: 'houyou_hondo', 自宅: 'houyou_jitaku' };
function colorMap_() {
  const m = {}, c = 設定.法要の色;
  if (Array.isArray(c)) c.forEach(n => { m[COLOR_IDS[n] || String(n)] = ''; });
  else Object.keys(c).forEach(n => { m[COLOR_IDS[n] || String(n)] = c[n]; });
  return m;
}
function targetColors_() { return Object.keys(colorMap_()); }
function placeOf_(colorId) { return colorMap_()[colorId] || ''; }
function checkSettings_() {
  const names = Array.isArray(設定.法要の色) ? 設定.法要の色 : Object.keys(設定.法要の色);
  const bad = names.filter(c => !COLOR_IDS[c] && !/^\d+$/.test(c));
  if (bad.length) throw new Error('色の名前が正しくありません：' + bad.join('、') + '（使える名前：' + Object.keys(COLOR_IDS).join('、') + '）');
}
function calendarEmail_() { return 設定.カレンダーID === 'primary' ? Calendar.Calendars.get('primary').id : 設定.カレンダーID; }
function docId_(evId) { return 'gc_' + String(evId).replace(/[^A-Za-z0-9_]/g, '_'); }
function addDays_(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function stripHtml_(s) { return String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(); }
function encode_(o) {
  const f = {};
  Object.keys(o).forEach(k => { const v = o[k]; f[k] = typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) }; });
  return f;
}
function firestore_(method, path, body) {
  const params = {
    method: method, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJECT_ID },
  };
  if (body) { params.contentType = 'application/json'; params.payload = JSON.stringify(body); }
  const res = UrlFetchApp.fetch(FIRESTORE_BASE + path, params);
  const code = res.getResponseCode();
  if (method === 'delete' && code === 404) return null;
  if (code >= 300) throw new Error('寺務帳（Firestore）への書き込みに失敗しました ' + code + '：' + res.getContentText().slice(0, 300));
  const txt = res.getContentText();
  return txt ? JSON.parse(txt) : null;
}
