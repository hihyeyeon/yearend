/* =====================================================================
 * core.js — 규칙·점수 계산·검증 로직
 * 화면(데모 모드)과 구글 Apps Script 서버가 "똑같은 코드"를 함께 씁니다.
 * (apps-script/Code.gs 안에도 이 파일 내용이 그대로 들어 있어요)
 * 포인트 규칙을 바꾸려면 RULES 값을 바꾸고, Code.gs에도 똑같이 반영하세요.
 * ===================================================================== */
var YE = (function () {
  'use strict';

  /* ---------- 포인트 규칙 ---------- */
  var RULES = {
    CARD_BASE: 10,          // 친구 1명에게 카드 전송
    LEN_UNIT: 10,           // 인정 글자 10자마다
    LEN_BONUS_MAX: 10,      //   +1점, 카드 한 장에 최대 +10점
    ALL_TYPES_BONUS: 20,    // 카드 4종류 모두 사용
    ALL_FRIENDS_BONUS: 100, // 반 친구 전원에게 전송
    SELF_BONUS: 50,         // 나의 한 해 제출
    AWARDS_BONUS: 30,       // 어워즈 전 부문 투표
    CARD_MIN: 10,           // 카드 최소 인정 글자 수
    CARD_MAX: 150,          // 카드 최대 글자 수
    SELF_MIN: 5,
    SELF_MAX: 500,
    WORD_MAX: 10
  };

  /* 시트에 그대로 저장되는 값이라 한글로 둡니다. config.js의 key와 같아야 해요. */
  var CARD_TYPES = ['고마워', '즐거웠어', '미안해', '응원해'];
  var AWARD_KEYS = ['웃음 제조기', '친절왕', '성실왕', '아이디어 뱅크',
                    '폭풍 성장상', '우리반 지킴이', '분위기 메이커', '고민 상담소'];
  var SELF_KEYS = ['word', 'reason', 'score', 'happy', 'proud', 'regret', 'reflect', 'letter'];

  /* ---------- 금지어 ----------
   * 띄어쓰기·숫자·기호를 모두 빼고 비교해요. (예: '시 1 발', '바.보' 도 걸러져요)
   * 시트 [설정] 탭 '금지어추가'에 반 상황에 맞는 단어(놀리는 별명 등)를 더 넣을 수 있어요. */
  var SWEAR_WORDS = ['씨발', '시발', '씨빨', '씨팔', '시팔', '쓰발', '씌발', '시바알', '십새', '십쌔', 'ㅅㅂ', 'ㅆㅂ', 'ㅄ',
    '병신', '븅신', '빙신', '병쉰', 'ㅂㅅ', '좆', '존나', '졸라', '존내', 'ㅈㄴ', '개새', '개색', '개쌔', '개세끼', '쌔끼', '새키', '색히',
    '새퀴', 'ㅅㄲ', 'ㄱㅅㄲ', '지랄', 'ㅈㄹ', '닥쳐', '닥치', 'ㄷㅊ', '꺼져', 'ㄲㅈ', '엠창', '느금', '니애미', '니애비', '니엄마',
    '느그', '애미', '애비', '미친놈', '미친년', '미친새', '미친애', 'ㅁㅊ', '또라이', '돌아이', '썅', '염병', 'tlqkf', 'qudtls', 'ssibal', 'sibal', 'shibal', 'fuck', 'shit', 'bitch', 'wtf', 'stfu'];
  var TEASE_WORDS = ['바보', '멍청', '멍텅구리', '빡대가리', '돌대가리', '대가리', '찐따', '왕따', '루저', '한심',
    '못생', '못난이', '뚱뚱', '뚱땡', '냄새나', '역겨', '극혐', '혐오', '꼴불견', '꼴보기', '재수없', '재수탱',
    '노잼', '관종', '나댐', '나대지', '쓰레기같은너', '쓰레기같은놈', '쓰레기야', 'ㅗ', '돼지야', '돼지같', '더러운놈', '찌질', '징그러', '너싫', '니가싫', '너가싫', '죽어라', '죽을래',
    '뒤질', '뒤져라', '패버', '때릴', '맞을래', '틀딱', '급식충', '애자', '정신병', '사이코', '빠가', '병맛', '얼간이', '띨띨',
    '덜떨어', '저능', '꼴좋', '쌤통', '비웃'];
  var BAD_EMOJI = ['🖕', '💩', '🤮', '🤢', '🤬', '👎'];
  var BAD_WORDS = SWEAR_WORDS.concat(TEASE_WORDS);
  var BLOCK_MSG = '친구가 받고 기분 좋을 말로 바꿔 볼까요? 놀리거나 비난하는 말은 보낼 수 없어요 🙂';

  function err(msg) { return new Error(msg); }
  function toBool(v) { return v === true || String(v).trim().toUpperCase() === 'TRUE'; }
  function str(v) { return v == null ? '' : String(v); }
  function digits(v) { return str(v).replace(/\D/g, ''); }
  function normName(n) { return str(n).replace(/\s+/g, ''); }

  /** 학번 10101 → {id:'10101', cls:'01', num:1} (1학년, 1~11반, 1~30번) */
  function parseId(id) {
    var s = digits(id);
    var m = /^1(0[1-9]|1[01])(0[1-9]|[12]\d|30)$/.exec(s);
    if (!m) return null;
    return { id: s, cls: m[1], num: Number(m[2]) };
  }
  function classOf(id) { return str(id).slice(1, 3); }

  /** 포인트로 인정되는 글자 수: 한글 완성형·영문·숫자만, 같은 글자 연속은 1자로 */
  function validLength(text) {
    return str(text).replace(/[^가-힣a-zA-Z0-9]/g, '').replace(/(.)\1+/g, '$1').length;
  }
  function cardPoints(text) {
    return RULES.CARD_BASE + Math.min(RULES.LEN_BONUS_MAX, Math.floor(validLength(text) / RULES.LEN_UNIT));
  }
  function findBadWord(text, extra) {
    var raw = str(text);
    for (var e = 0; e < BAD_EMOJI.length; e++) if (raw.indexOf(BAD_EMOJI[e]) !== -1) return BAD_EMOJI[e];
    var t = raw.toLowerCase().replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z]/g, '');
    var list = BAD_WORDS.concat(extra || []);
    for (var i = 0; i < list.length; i++) {
      var w = str(list[i]).toLowerCase().replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z]/g, '');
      if (w && t.indexOf(w) !== -1) return list[i];
    }
    return null;
  }
  function clean(v, max) { return str(v).trim().slice(0, max); }

  /**
   * store 인터페이스
   *  all(table)                       → 객체 배열
   *  upsert(table, matchFn, obj)      → 일치하는 줄이 있으면 덮어쓰기, 없으면 추가
   *  replaceWhere(table, removeFn, rows)
   *  append(table, obj)
   *  settings()                       → {항목: 값}
   *  setSetting(key, value)           → 설정 탭 값 바꾸기 (교사용)
   *  backup(table, cls, rows)         → 리셋 전에 [리셋백업] 탭에 보관 (교사용)
   *  now()                            → 시각
   */
  function createEngine(store) {

    function roster() {
      return store.all('roster').map(function (r) {
        return { id: digits(r.id), name: str(r.name).trim() };
      }).filter(function (r) { return parseId(r.id) && r.name; });
    }

    function settings() {
      var s = store.settings() || {};
      return {
        openCards: toBool(s['롤링페이퍼공개']),
        openAwards: toBool(s['어워즈결과공개']),
        showRank: s['포인트순위공개'] === undefined ? true : toBool(s['포인트순위공개']),
        extraBad: str(s['금지어추가']).split(/[,\n]+/).map(function (x) { return x.trim(); }).filter(Boolean)
      };
    }
    function publicSettings() {
      var s = settings();
      return { openCards: s.openCards, openAwards: s.openAwards, showRank: s.showRank };
    }

    function auth(p) {
      var pid = parseId(p.id);
      if (!pid) throw err('학번 5자리를 확인해 주세요. (예: 10101)');
      var nm = normName(p.name);
      if (!nm) throw err('이름을 입력해 주세요.');
      var me = null, list = roster();
      for (var i = 0; i < list.length; i++) if (list[i].id === pid.id) { me = list[i]; break; }
      if (!me || normName(me.name) !== nm) throw err('명단에서 찾을 수 없어요. 학번과 이름을 다시 확인해 주세요.');
      return me;
    }

    function members(cls) {
      return roster().filter(function (r) { return classOf(r.id) === cls; })
        .sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    }

    /** 반 전체 점수 계산 (항상 실제 기록으로 다시 계산 → 조작 불가) */
    function scoresFor(cls) {
      var mem = members(cls);
      var ids = {}; mem.forEach(function (m) { ids[m.id] = m; });
      var cards = store.all('cards');
      var selfDone = {}; store.all('self').forEach(function (s) { selfDone[digits(s.id)] = true; });
      var voted = {};
      store.all('awards').forEach(function (v) {
        var vid = digits(v.voterId);
        if (!ids[vid]) return;
        (voted[vid] = voted[vid] || {})[str(v.cat)] = true;
      });
      var byFrom = {};
      cards.forEach(function (c) {
        var f = digits(c.fromId), t = digits(c.toId);
        if (!ids[f] || !ids[t] || f === t) return;
        (byFrom[f] = byFrom[f] || {})[t] = c; // 친구당 1장
      });
      var need = Math.max(0, mem.length - 1);
      return mem.map(function (m) {
        var mine = byFrom[m.id] || {};
        var list = Object.keys(mine).map(function (k) { return mine[k]; });
        var cardPts = 0, types = {};
        list.forEach(function (c) { cardPts += cardPoints(c.text); types[str(c.type)] = true; });
        var allTypes = CARD_TYPES.every(function (t) { return types[t]; });
        var allFriends = need > 0 && list.length >= need;
        var vcount = 0, vv = voted[m.id] || {};
        AWARD_KEYS.forEach(function (k) { if (vv[k]) vcount++; });
        var bonus = {
          types: allTypes ? RULES.ALL_TYPES_BONUS : 0,
          friends: allFriends ? RULES.ALL_FRIENDS_BONUS : 0,
          self: selfDone[m.id] ? RULES.SELF_BONUS : 0,
          awards: vcount >= AWARD_KEYS.length ? RULES.AWARDS_BONUS : 0
        };
        var total = cardPts + bonus.types + bonus.friends + bonus.self + bonus.awards;
        return {
          id: m.id, name: m.name, cards: list.length, need: need, cardPts: cardPts, bonus: bonus,
          total: total, selfDone: !!selfDone[m.id], votes: vcount, allTypes: allTypes, allFriends: allFriends
        };
      });
    }

    function state(me) {
      var cls = classOf(me.id);
      var mates = members(cls).filter(function (m) { return m.id !== me.id; });
      var selfRow = null;
      store.all('self').forEach(function (s) { if (digits(s.id) === me.id) selfRow = s; });
      var self = null;
      if (selfRow) { self = {}; SELF_KEYS.forEach(function (k) { self[k] = str(selfRow[k]); }); }
      var sent = store.all('cards').filter(function (c) { return digits(c.fromId) === me.id; })
        .map(function (c) {
          return { toId: digits(c.toId), type: str(c.type), text: str(c.text), color: str(c.color), points: cardPoints(c.text) };
        });
      var votes = {};
      store.all('awards').forEach(function (v) { if (digits(v.voterId) === me.id) votes[str(v.cat)] = digits(v.candId); });
      var score = null;
      scoresFor(cls).forEach(function (s) { if (s.id === me.id) score = s; });
      return {
        me: { id: me.id, name: me.name, cls: Number(cls), num: Number(me.id.slice(3)) },
        classmates: mates, self: self, sent: sent, votes: votes, score: score,
        settings: publicSettings(), rules: RULES, cardTypes: CARD_TYPES, awardKeys: AWARD_KEYS
      };
    }

    function withGain(me, fn) {
      var before = state(me).score.total;
      fn();
      var after = state(me);
      return { state: after, gained: after.score.total - before };
    }

    function saveSelf(me, d) {
      d = d || {};
      var row = {
        time: store.now(), id: me.id, name: me.name,
        word: clean(d.word, RULES.WORD_MAX), reason: clean(d.reason, 100),
        score: Math.max(1, Math.min(5, parseInt(d.score, 10) || 0)),
        happy: clean(d.happy, RULES.SELF_MAX), proud: clean(d.proud, RULES.SELF_MAX),
        regret: clean(d.regret, RULES.SELF_MAX), reflect: clean(d.reflect, RULES.SELF_MAX),
        letter: clean(d.letter, RULES.SELF_MAX)
      };
      if (!row.word) throw err('올해의 한 단어를 적어 주세요.');
      if (!parseInt(d.score, 10)) throw err('만족도를 골라 주세요.');
      ['happy', 'proud', 'regret', 'reflect', 'letter'].forEach(function (k) {
        if (row[k].length < RULES.SELF_MIN) throw err('모든 질문에 ' + RULES.SELF_MIN + '자 이상 써 주세요.');
      });
      // 한 단어는 우리반 보드에 공개되므로 금지어를 검사해요. (나머지는 선생님만 봐요)
      if (findBadWord(row.word + ' ' + row.reason, settings().extraBad)) throw err('우리반 보드에 모두 함께 보는 단어예요. 바르고 고운 말로 바꿔 볼까요? 🙂');
      return withGain(me, function () {
        store.upsert('self', function (r) { return digits(r.id) === me.id; }, row);
      });
    }

    function sendCard(me, p) {
      var to = null;
      members(classOf(me.id)).forEach(function (m) { if (m.id === digits(p.to) && m.id !== me.id) to = m; });
      if (!to) throw err('같은 반 친구에게만 보낼 수 있어요.');
      var type = str(p.type);
      if (CARD_TYPES.indexOf(type) === -1) throw err('카드 종류를 골라 주세요.');
      var text = clean(p.text, RULES.CARD_MAX);
      var bad = findBadWord(text, settings().extraBad);
      if (bad) {
        // 선생님이 확인할 수 있게 [차단기록]에 남겨요
        try { store.append('blocked', { time: store.now(), id: me.id, name: me.name, toName: to.name, text: text, word: bad }); } catch (e) { /* 무시 */ }
        throw err(BLOCK_MSG);
      }
      var vlen = validLength(text);
      if (vlen < RULES.CARD_MIN) throw err('조금만 더 마음을 담아 볼까요? (글자 ' + RULES.CARD_MIN + '자 이상)');
      var prevHidden = '';
      store.all('cards').forEach(function (r) { if (digits(r.fromId) === me.id && digits(r.toId) === to.id) prevHidden = str(r.hidden); });
      var row = {
        time: store.now(), fromId: me.id, fromName: me.name, toId: to.id, toName: to.name,
        type: type, text: text, validLen: vlen, points: cardPoints(text), color: clean(p.color, 20), hidden: prevHidden
      };
      return withGain(me, function () {
        store.upsert('cards', function (r) { return digits(r.fromId) === me.id && digits(r.toId) === to.id; }, row);
      });
    }

    function vote(me, votes) {
      votes = votes || {};
      var mates = {}; members(classOf(me.id)).forEach(function (m) { if (m.id !== me.id) mates[m.id] = m; });
      var rows = [], now = store.now();
      AWARD_KEYS.forEach(function (k) {
        var c = mates[digits(votes[k])];
        if (c) rows.push({ time: now, voterId: me.id, voterName: me.name, cat: k, candId: c.id, candName: c.name });
      });
      if (!rows.length) throw err('한 부문 이상 골라 주세요.');
      return withGain(me, function () {
        store.replaceWhere('awards', function (r) { return digits(r.voterId) === me.id; }, rows);
      });
    }

    function myCards(me) {
      var st = publicSettings();
      if (!st.openCards) return { locked: true };
      var cards = store.all('cards').filter(function (c) {
        return digits(c.toId) === me.id && classOf(digits(c.fromId)) === classOf(me.id) && !str(c.hidden);
      }).map(function (c) {
        return { fromName: str(c.fromName), type: str(c.type), text: str(c.text), color: str(c.color) };
      });
      return { locked: false, cards: cards, self: state(me).self };
    }

    function board(p) {
      var n = parseInt(p.cls, 10);
      if (!(n >= 1 && n <= 11)) throw err('반을 골라 주세요.');
      var cls = (n < 10 ? '0' : '') + n;
      var mem = members(cls);
      var ids = {}; mem.forEach(function (m) { ids[m.id] = m; });
      var st = publicSettings();
      var wc = {};
      store.all('self').forEach(function (s) {
        if (!ids[digits(s.id)]) return;
        var w = str(s.word).trim();
        if (w) wc[w] = (wc[w] || 0) + 1;
      });
      var words = Object.keys(wc).map(function (w) { return { word: w, count: wc[w] }; });
      var scores = scoresFor(cls);
      var total = 0, cardCount = 0, selfCount = 0, allDone = [];
      scores.forEach(function (s) {
        total += s.total; cardCount += s.cards; if (s.selfDone) selfCount++;
        if (s.allFriends) allDone.push(s.name);
      });
      var need = Math.max(0, mem.length - 1);
      var perStudentGoal = need * (RULES.CARD_BASE + 5) + RULES.ALL_FRIENDS_BONUS +
        RULES.ALL_TYPES_BONUS + RULES.SELF_BONUS + RULES.AWARDS_BONUS;
      var top = null;
      if (st.showRank) {
        top = scores.slice().sort(function (a, b) { return b.total - a.total || (a.id < b.id ? -1 : 1); })
          .filter(function (s) { return s.total > 0; }).slice(0, 10)
          .map(function (s) { return { name: s.name, total: s.total, cards: s.cards }; });
      }
      var awards = null;
      if (st.openAwards) {
        awards = {};
        AWARD_KEYS.forEach(function (k) { awards[k] = {}; });
        store.all('awards').forEach(function (v) {
          var vid = digits(v.voterId), cid = digits(v.candId), k = str(v.cat);
          if (!ids[vid] || !ids[cid] || !awards[k]) return;
          awards[k][cid] = (awards[k][cid] || 0) + 1;
        });
        Object.keys(awards).forEach(function (k) {
          awards[k] = Object.keys(awards[k]).map(function (cid) { return { name: ids[cid].name, count: awards[k][cid] }; })
            .sort(function (a, b) { return b.count - a.count; }).slice(0, 3);
        });
      }
      return {
        cls: n, members: mem.length, need: need, words: words, total: total,
        goal: perStudentGoal * mem.length, cardCount: cardCount, cardGoal: need * mem.length,
        selfCount: selfCount, allDone: allDone, top: top, awards: awards, settings: st
      };
    }

    function login(p) {
      var me = auth(p);
      var device = clean(p.device, 40);
      var warn = '';
      store.all('logins').forEach(function (l) {
        if (digits(l.id) === me.id && str(l.device) && device && str(l.device) !== device) warn = '⚠️ 다른 기기에서도 접속';
      });
      store.append('logins', { time: store.now(), id: me.id, name: me.name, device: device, warn: warn });
      return state(me);
    }

    /* ---------------- 교사용 (/admin) ---------------- */
    var ADMIN_TOGGLES = ['롤링페이퍼공개', '어워즈결과공개', '포인트순위공개'];

    function adminAuth(p) {
      var pw = str(store.settings()['관리자비밀번호']).trim();
      if (!pw) throw err('시트 [설정] 탭의 "관리자비밀번호" 값을 먼저 정해 주세요.');
      if (str(p.pw).trim() !== pw) throw err('관리자 비밀번호가 맞지 않아요.');
    }

    function overview() {
      var list = roster(), selfDone = {}, classes = [];
      store.all('self').forEach(function (s) { selfDone[digits(s.id)] = true; });
      var cards = store.all('cards'), awards = store.all('awards'), blocked = store.all('blocked');
      for (var n = 1; n <= 11; n++) {
        var cls = (n < 10 ? '0' : '') + n;
        var ids = {}, cnt = 0;
        list.forEach(function (r) { if (classOf(r.id) === cls) { ids[r.id] = true; cnt++; } });
        var selfCount = 0; Object.keys(ids).forEach(function (id) { if (selfDone[id]) selfCount++; });
        var sent = {}, cardCount = 0;
        cards.forEach(function (c) {
          var f = digits(c.fromId), t = digits(c.toId);
          if (ids[f] && ids[t] && f !== t) { cardCount++; sent[f] = (sent[f] || 0) + 1; }
        });
        var need = Math.max(0, cnt - 1), allDone = 0;
        Object.keys(sent).forEach(function (f) { if (need && sent[f] >= need) allDone++; });
        var voters = {};
        awards.forEach(function (v) { var vid = digits(v.voterId); if (ids[vid]) voters[vid] = true; });
        var blockedCount = 0, hiddenCount = 0;
        blocked.forEach(function (b) { if (ids[digits(b.id)]) blockedCount++; });
        cards.forEach(function (c) { if (ids[digits(c.fromId)] && str(c.hidden)) hiddenCount++; });
        classes.push({
          cls: n, members: cnt, selfCount: selfCount, cardCount: cardCount, cardGoal: need * cnt,
          voters: Object.keys(voters).length, allDone: allDone, blocked: blockedCount, hidden: hiddenCount
        });
      }
      return { classes: classes, settings: publicSettings() };
    }

    function adminSetting(p) {
      if (ADMIN_TOGGLES.indexOf(str(p.key)) === -1) throw err('바꿀 수 없는 설정이에요.');
      store.setSetting(str(p.key), p.value === true);
      return overview();
    }

    function adminCards(p) {
      var n = parseInt(p.cls, 10);
      if (!(n >= 1 && n <= 11)) throw err('반을 골라 주세요.');
      var cls = (n < 10 ? '0' : '') + n;
      function inC(id) { return classOf(digits(id)) === cls; }
      var cards = store.all('cards').filter(function (c) { return inC(c.fromId); }).map(function (c) {
        return { fromId: digits(c.fromId), fromName: str(c.fromName), toId: digits(c.toId), toName: str(c.toName),
          type: str(c.type), text: str(c.text), hidden: !!str(c.hidden), time: str(c.time) };
      }).sort(function (a, b) { return a.time < b.time ? 1 : -1; });
      var blocked = store.all('blocked').filter(function (b) { return inC(b.id); }).map(function (b) {
        return { name: str(b.name), toName: str(b.toName), text: str(b.text), word: str(b.word), time: str(b.time) };
      }).sort(function (a, b) { return a.time < b.time ? 1 : -1; });
      return { cls: n, cards: cards, blocked: blocked };
    }

    function adminHide(p) {
      var f = digits(p.fromId), t = digits(p.toId), found = null;
      store.all('cards').forEach(function (r) { if (digits(r.fromId) === f && digits(r.toId) === t) found = r; });
      if (!found) throw err('카드를 찾을 수 없어요.');
      found.hidden = p.hidden ? '숨김' : '';
      store.upsert('cards', function (r) { return digits(r.fromId) === f && digits(r.toId) === t; }, found);
      return adminCards({ cls: Number(classOf(f)) });
    }

    /** 반 하나의 기록(나의한해·마음카드·어워즈·접속기록)을 [리셋백업] 탭으로 옮기고 지워요. 학생명단은 그대로. */
    function adminReset(p) {
      var n = parseInt(p.cls, 10);
      if (!(n >= 1 && n <= 11)) throw err('반을 골라 주세요.');
      var cls = (n < 10 ? '0' : '') + n;
      function inC(id) { return classOf(digits(id)) === cls; }
      var plan = {
        self: function (r) { return inC(r.id); },
        cards: function (r) { return inC(r.fromId) || inC(r.toId); },
        awards: function (r) { return inC(r.voterId); },
        logins: function (r) { return inC(r.id); },
        blocked: function (r) { return inC(r.id); }
      };
      var removed = {};
      Object.keys(plan).forEach(function (t) {
        var rows = store.all(t).filter(plan[t]);
        removed[t] = rows.length;
        if (!rows.length) return;
        store.backup(t, n, rows);
        store.replaceWhere(t, plan[t], []);
      });
      return { removed: removed, overview: overview() };
    }

    function handle(action, p) {
      p = p || {};
      switch (action) {
        case 'ping': return { pong: true };
        case 'login': return login(p);
        case 'state': return state(auth(p));
        case 'saveSelf': return saveSelf(auth(p), p.data);
        case 'sendCard': return sendCard(auth(p), p);
        case 'vote': return vote(auth(p), p.votes);
        case 'myCards': return myCards(auth(p));
        case 'board': return board(p);
        case 'adminOverview': adminAuth(p); return overview();
        case 'adminSetting': adminAuth(p); return adminSetting(p);
        case 'adminReset': adminAuth(p); return adminReset(p);
        case 'adminCards': adminAuth(p); return adminCards(p);
        case 'adminHide': adminAuth(p); return adminHide(p);
        default: throw err('알 수 없는 요청이에요: ' + action);
      }
    }

    return { handle: handle, scoresFor: scoresFor, members: members };
  }

  return {
    RULES: RULES, CARD_TYPES: CARD_TYPES, AWARD_KEYS: AWARD_KEYS, SELF_KEYS: SELF_KEYS,
    BLOCK_MSG: BLOCK_MSG, parseId: parseId, validLength: validLength, cardPoints: cardPoints, findBadWord: findBadWord,
    createEngine: createEngine
  };
})();
