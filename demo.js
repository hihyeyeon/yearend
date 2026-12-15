/* =====================================================================
 * demo.js — config.js의 API_URL이 비어 있을 때 쓰는 "데모 모드" 저장소
 * 브라우저(localStorage)에만 저장되며, 실제 수업에서는 쓰이지 않아요.
 * 데모 로그인: 학번 10101 / 이름 김하늘 · 교사용(/admin) 비밀번호 0000
 * ===================================================================== */
window.createDemoStore = function () {
  var KEY = 'yearend-demo-v3';
  var db = null;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }

  if (!db) {
    var names = ['김하늘', '이도윤', '박서연', '최지호', '정하린', '강민준', '조수아', '윤시우', '장예린', '임준서',
      '한채원', '오지안', '서유준', '신다은', '권이안', '황서진', '안주원', '송하율', '전도현', '홍지유',
      '유은우', '고나윤', '문태오', '양소율', '손건우', '배아린', '백지환', '허윤아', '남궁별'];
    var nums = [];
    for (var n = 1; n <= 30; n++) if (n !== 17) nums.push(n); // 17번 결번 예시
    db = { roster: [], self: [], cards: [], awards: [], logins: [], blocked: [],
      settings: { '롤링페이퍼공개': true, '어워즈결과공개': true, '포인트순위공개': true, '금지어추가': '' } };
    nums.forEach(function (num, i) {
      db.roster.push({ id: '101' + (num < 10 ? '0' : '') + num, name: names[i] });
    });
    ['소나무', '김민지', '이준혁', '박하은', '최서우'].forEach(function (nm, i) {
      db.roster.push({ id: '1020' + (i + 1), name: nm });
    });

    // ---- 보드가 비어 보이지 않도록 샘플 데이터 ----
    var words = ['성장', '도전', '우정', '롤러코스터', '새싹', '성장', '버팀목', '설렘', '우정', '노력', '무지개', '성장', '거북이', '햇살'];
    var texts = {
      '고마워': ['모둠 활동 때 자료를 같이 찾아 줘서 든든했어. 정말 고마워!', '내가 아팠을 때 필기를 빌려줘서 고마웠어.'],
      '즐거웠어': ['수련활동 때 같은 조여서 진짜 재밌었어. 또 같이 놀자!', '합창제 연습하면서 같이 웃었던 거 잊지 못할 거야.'],
      '미안해': ['체육 시간에 내가 짜증 내서 미안했어. 앞으로 더 잘할게.', '약속 시간에 늦어서 미안해. 다음엔 꼭 지킬게.'],
      '응원해': ['항상 열심히 하는 모습 멋있었어. 2학년 때도 응원할게!', '너의 밝은 에너지 최고야. 내년에도 화이팅!']
    };
    var types = Object.keys(texts), colors = (window.CONFIG && CONFIG.CARD_COLORS) || ['#FFF1A8'];
    var cls1 = db.roster.filter(function (r) { return r.id.indexOf('101') === 0; });
    var seed = 7; function rnd(k) { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * k); }
    cls1.slice(1, 15).forEach(function (s, i) {
      db.self.push({ time: '', id: s.id, name: s.name, word: words[i % words.length], reason: '', score: 4,
        happy: '샘플', proud: '샘플', regret: '샘플', reflect: '샘플', letter: '샘플' });
    });
    cls1.slice(1).forEach(function (from, i) {
      var howMany = i < 3 ? cls1.length - 1 : 3 + rnd(10);
      var targets = cls1.filter(function (t) { return t.id !== from.id; });
      if (i >= 3) targets = targets.sort(function () { return rnd(3) - 1; }).slice(0, howMany);
      targets.forEach(function (to, j) {
        var t = types[(i + j) % 4], arr = texts[t];
        db.cards.push({ time: '', fromId: from.id, fromName: from.name, toId: to.id, toName: to.name, type: t,
          text: arr[(i + j) % arr.length], validLen: 0, points: 0, color: colors[(i + j) % colors.length] });
      });
    });
    var awardKeys = YE.AWARD_KEYS;
    cls1.slice(1, 18).forEach(function (v, i) {
      awardKeys.forEach(function (k, j) {
        var c = cls1[1 + ((i + j * 3 + rnd(4)) % 8)];
        if (c.id !== v.id) db.awards.push({ time: '', voterId: v.id, voterName: v.name, cat: k, candId: c.id, candName: c.name });
      });
    });
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* 저장 불가 환경 */ } }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  save();

  return {
    all: function (t) { return copy(db[t] || []); },
    upsert: function (t, match, obj) {
      var arr = db[t] = db[t] || [];
      for (var i = 0; i < arr.length; i++) if (match(arr[i])) { arr[i] = copy(obj); save(); return; }
      arr.push(copy(obj)); save();
    },
    replaceWhere: function (t, remove, rows) {
      db[t] = (db[t] || []).filter(function (r) { return !remove(r); }).concat(copy(rows)); save();
    },
    append: function (t, obj) { db[t] = db[t] || []; db[t].push(copy(obj)); if (db[t].length > 300) db[t].shift(); save(); },
    settings: function () {
      var s = copy(db.settings);
      if (!s['관리자비밀번호']) s['관리자비밀번호'] = '0000'; // 데모 교사 비밀번호
      return s;
    },
    setSetting: function (k, v) { db.settings[k] = v; save(); },
    backup: function (t, cls, rows) {
      db.backup = (db.backup || []).concat(rows.map(function (r) { return { cls: cls, table: t, row: r }; }));
      save();
    },
    now: function () { return new Date().toISOString(); },
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} }
  };
};
