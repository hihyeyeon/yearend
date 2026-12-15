
/* =====================================================================
 * ▼▼▼ 여기부터 구글 시트 연결 부분 ▼▼▼
 * ===================================================================== */

var TABLES = {
  roster: { sheet: '학생명단', cols: [['id', '학번'], ['name', '이름']] },
  self: { sheet: '나의한해', cols: [['time', '제출시각'], ['id', '학번'], ['name', '이름'], ['word', '올해의한단어'], ['reason', '고른이유'],
    ['score', '만족도(1~5)'], ['happy', '즐거웠던순간'], ['proud', '뿌듯했던일'], ['regret', '아쉽거나후회되는일'], ['reflect', '스스로반성'], ['letter', '내년의나에게']] },
  cards: { sheet: '마음카드', cols: [['time', '작성시각'], ['fromId', '보낸학번'], ['fromName', '보낸이름'], ['toId', '받는학번'], ['toName', '받는이름'],
    ['type', '카드종류'], ['text', '내용'], ['validLen', '인정글자수'], ['points', '포인트'], ['color', '카드색'], ['hidden', '숨김(교사)']] },
  awards: { sheet: '어워즈', cols: [['time', '투표시각'], ['voterId', '투표자학번'], ['voterName', '투표자이름'], ['cat', '부문'], ['candId', '후보학번'], ['candName', '후보이름']] },
  blocked: { sheet: '차단기록', cols: [['time', '시각'], ['id', '학번'], ['name', '이름'], ['toName', '받을친구'], ['text', '쓰려던 내용'], ['word', '걸린 말']] },
  logins: { sheet: '접속기록', cols: [['time', '접속시각'], ['id', '학번'], ['name', '이름'], ['device', '기기'], ['warn', '확인필요']] }
};
var SETTINGS_SHEET = '설정';
var SCORE_SHEET = '점수판';
// 시트 전체를 다시 쓰는 작업(투표)만 잠금. 카드·제출은 각자 자기 줄만 고쳐서 동시에 처리돼요.
var WRITE_ACTIONS = { vote: 1, adminSetting: 1, adminReset: 1, adminHide: 1 };
var BACKUP_SHEET = '리셋백업';

/* ---------- 웹앱 진입점 ---------- */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action) return ContentService.createTextOutput('✅ 한 해 마무리 서버가 작동 중이에요. 이 주소를 config.js의 API_URL에 넣으세요.');
  return respond_(function () { return run_(p.action, p); });
}
function doPost(e) {
  return respond_(function () {
    var p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return run_(p.action, p);
  });
}
function respond_(fn) {
  var out;
  try { out = { ok: true, data: fn() }; }
  catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function run_(action, p) {
  if (action === 'board') {
    // 보드는 여러 화면이 5초마다 부르므로 4초간 캐시
    var cache = CacheService.getScriptCache(), key = 'board_' + p.cls;
    var hit = cache.get(key);
    if (hit) return JSON.parse(hit);
    var r = YE.createEngine(sheetStore_()).handle('board', p);
    try { cache.put(key, JSON.stringify(r), 4); } catch (e) { /* 용량 초과 시 무시 */ }
    return r;
  }
  if (WRITE_ACTIONS[action]) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) throw new Error('지금 접속한 친구가 많아요. 잠시 후 다시 눌러 주세요.');
    try { return YE.createEngine(sheetStore_()).handle(action, p); }
    finally { lock.releaseLock(); }
  }
  return YE.createEngine(sheetStore_()).handle(action, p);
}

/* ---------- 시트 저장소 ---------- */
function sheetStore_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cache = {};

  function sh(t) {
    var s = ss.getSheetByName(TABLES[t].sheet);
    if (!s) throw new Error('[' + TABLES[t].sheet + '] 탭이 없어요. 시트 메뉴에서 "처음 설정하기"를 먼저 실행해 주세요.');
    return s;
  }
  function fmt(v) {
    return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : v;
  }
  function readRaw(t) {
    if (cache[t]) return cache[t];
    var s = sh(t), cols = TABLES[t].cols, n = s.getLastRow() - 1, out = [];
    if (n > 0) {
      var vals = s.getRange(2, 1, n, cols.length).getValues();
      vals.forEach(function (r, i) {
        if (!r.some(function (v) { return v !== '' && v !== null; })) return;
        var o = { _row: i + 2 };
        cols.forEach(function (c, j) { o[c[0]] = fmt(r[j]); });
        out.push(o);
      });
    }
    return (cache[t] = out);
  }
  function safe(v) {
    if (typeof v !== 'string') return v;
    return /^[=+\-@]/.test(v) ? "'" + v : v; // 수식 주입 방지
  }
  function toRow(t, obj) {
    return TABLES[t].cols.map(function (c) {
      var v = obj[c[0]];
      if (c[0] === 'time' && !v) v = new Date();
      return safe(v == null ? '' : v);
    });
  }
  function strip(o) { var c = {}; Object.keys(o).forEach(function (k) { if (k !== '_row') c[k] = o[k]; }); return c; }

  return {
    all: function (t) { return readRaw(t).map(strip); },
    upsert: function (t, match, obj) {
      var rows = readRaw(t), s = sh(t), row = toRow(t, obj);
      for (var i = 0; i < rows.length; i++) {
        if (match(strip(rows[i]))) {
          s.getRange(rows[i]._row, 1, 1, row.length).setValues([row]);
          delete cache[t]; return;
        }
      }
      s.appendRow(row); delete cache[t];
    },
    replaceWhere: function (t, remove, newRows) {
      var s = sh(t), cols = TABLES[t].cols.length;
      var keep = readRaw(t).filter(function (r) { return !remove(strip(r)); }).map(function (r) { return toRow(t, strip(r)); });
      var all = keep.concat(newRows.map(function (r) { return toRow(t, r); }));
      var last = s.getLastRow();
      if (last > 1) s.getRange(2, 1, last - 1, cols).clearContent();
      if (all.length) s.getRange(2, 1, all.length, cols).setValues(all);
      delete cache[t];
    },
    append: function (t, obj) { sh(t).appendRow(toRow(t, obj)); delete cache[t]; },
    settings: function () {
      var s = ss.getSheetByName(SETTINGS_SHEET), map = {};
      if (!s || s.getLastRow() < 2) return map;
      s.getRange(2, 1, s.getLastRow() - 1, 2).getValues().forEach(function (r) { map[String(r[0]).trim()] = r[1]; });
      return map;
    },
    setSetting: function (key, value) {
      var s = ss.getSheetByName(SETTINGS_SHEET);
      if (!s) throw new Error('[설정] 탭이 없어요. "처음 설정하기"를 실행해 주세요.');
      var n = Math.max(0, s.getLastRow() - 1);
      var keys = n ? s.getRange(2, 1, n, 1).getValues() : [];
      for (var i = 0; i < keys.length; i++) {
        if (String(keys[i][0]).trim() === key) { s.getRange(i + 2, 2).setValue(value); return; }
      }
      s.appendRow([key, value, '']);
    },
    backup: function (t, cls, rows) {
      var b = ss.getSheetByName(BACKUP_SHEET);
      if (!b) {
        b = ss.insertSheet(BACKUP_SHEET);
        b.getRange(1, 1, 1, 4).setValues([['리셋시각', '반', '탭', '지운 내용(복구용)']]).setFontWeight('bold').setBackground('#F4CCCC');
        b.setFrozenRows(1);
      }
      var now = new Date();
      var vals = rows.map(function (r) { return [now, cls + '반', TABLES[t].sheet, JSON.stringify(strip(r))]; });
      b.getRange(b.getLastRow() + 1, 1, vals.length, 4).setValues(vals);
    },
    now: function () { return new Date(); }
  };
}

/* =====================================================================
 * 선생님 메뉴 (시트 상단 "🎄 한해마무리" 메뉴)
 * ===================================================================== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🎄 한해마무리')
    .addItem('① 처음 설정하기 (탭 만들기)', 'setup')
    .addItem('② 점수판 새로고침', 'refreshScoreboard')
    .addSeparator()
    .addItem('명단 확인하기 (반별 인원)', 'checkRoster')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach(function (t) {
    var name = TABLES[t].sheet, s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    // 제목 줄은 항상 최신으로 (새 열이 생겨도 다시 실행하면 반영돼요. 데이터는 그대로)
    var head = TABLES[t].cols.map(function (c) { return c[1]; });
    s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground(t === 'blocked' ? '#F4CCCC' : '#FFE3A3');
    s.setFrozenRows(1);
  });
  var roster = ss.getSheetByName(TABLES.roster.sheet);
  roster.getRange('A:A').setNumberFormat('@'); // 학번을 글자로
  roster.getRange('D1').setValue('← A열 학번(10101 형식), B열 이름을 2행부터 붙여넣으세요. (1~11반, 번호는 30번까지)').setFontColor('#888888');
  ss.getSheetByName(TABLES.cards.sheet).setColumnWidth(7, 360);

  var st = ss.getSheetByName(SETTINGS_SHEET);
  if (!st) st = ss.insertSheet(SETTINGS_SHEET, 0);
  if (st.getLastRow() === 0) {
    st.getRange(1, 1, 1, 3).setValues([['항목', '값', '설명']]).setFontWeight('bold').setBackground('#FFE3A3');
    st.setColumnWidth(1, 140); st.setColumnWidth(2, 160); st.setColumnWidth(3, 520);
    st.setFrozenRows(1);
  }
  // 없는 항목만 추가 (이미 설치한 시트에서 다시 실행해도 안전)
  var defaults = [
    ['롤링페이퍼공개', false, '체크하면 학생들이 자기에게 온 카드를 볼 수 있어요 (교사용 /admin 에서도 켜고 끌 수 있어요)', true],
    ['어워즈결과공개', false, '체크하면 우리반 보드에 어워즈 결과가 나타나요', true],
    ['포인트순위공개', true, '체크 해제하면 보드에서 TOP 10 순위를 숨기고 반 전체 게이지만 보여요', true],
    ['금지어추가', '', '쉼표로 구분해서 추가 금지어를 적어요 (예: 별명1, 별명2)', false],
    ['관리자비밀번호', '', '교사용 페이지(/admin) 비밀번호를 정해서 적어 주세요. 학생에게 알려 주지 마세요!', false]
  ];
  var have = {};
  if (st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(r[0]).trim()] = true; });
  defaults.forEach(function (d) {
    if (have[d[0]]) return;
    var row = st.getLastRow() + 1;
    st.getRange(row, 1, 1, 3).setValues([[d[0], d[1], d[2]]]);
    if (d[3]) st.getRange(row, 2).insertCheckboxes();
    if (d[0] === '관리자비밀번호') st.getRange(row, 1, 1, 2).setBackground('#FDE2E2');
  });
  var sb = ss.getSheetByName(SCORE_SHEET) || ss.insertSheet(SCORE_SHEET);
  if (sb.getLastRow() === 0) {
    sb.getRange(1, 1, 1, 10).setValues([['반', '학번', '이름', '쓴 카드', '써야 할 카드', '카드 포인트', '보너스', '총점', '나의한해', '어워즈 투표']])
      .setFontWeight('bold').setBackground('#FFE3A3');
    sb.setFrozenRows(1);
  }
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  ss.toast('설정 완료! [학생명단] 탭에 명단을, [설정] 탭에 관리자비밀번호를 적어 주세요.', '🎄 한해마무리', 8);
}

function refreshScoreboard() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sb = ss.getSheetByName(SCORE_SHEET);
  if (!sb) { setup(); sb = ss.getSheetByName(SCORE_SHEET); }
  var engine = YE.createEngine(sheetStore_()), rows = [];
  for (var c = 1; c <= 11; c++) {
    var cls = (c < 10 ? '0' : '') + c;
    engine.scoresFor(cls).forEach(function (s) {
      var b = s.bonus.types + s.bonus.friends + s.bonus.self + s.bonus.awards;
      rows.push([c, s.id, s.name, s.cards, s.need, s.cardPts, b, s.total, s.selfDone ? 'O' : '', s.votes + '/' + YE.AWARD_KEYS.length]);
    });
  }
  var last = sb.getLastRow();
  if (last > 1) sb.getRange(2, 1, last - 1, 10).clearContent();
  if (rows.length) sb.getRange(2, 1, rows.length, 10).setValues(rows);
  ss.toast('점수판을 새로 계산했어요. (' + rows.length + '명)', '🎄 한해마무리', 5);
}

function checkRoster() {
  var engine = YE.createEngine(sheetStore_()), msg = [];
  for (var c = 1; c <= 11; c++) {
    var cls = (c < 10 ? '0' : '') + c;
    msg.push(c + '반: ' + engine.members(cls).length + '명');
  }
  var raw = sheetStore_().all('roster');
  var bad = raw.filter(function (r) { return !YE.parseId(r.id) || !String(r.name).trim(); })
    .map(function (r) { return r.id + ' ' + r.name; });
  var text = msg.join('\n') + (bad.length ? '\n\n⚠️ 형식이 맞지 않는 줄:\n' + bad.slice(0, 20).join('\n') : '\n\n✅ 모든 학번 형식이 올바릅니다.');
  try { SpreadsheetApp.getUi().alert('명단 확인', text, SpreadsheetApp.getUi().ButtonSet.OK); }
  catch (e) { Logger.log(text); }
}
