/* =====================================================================
 * app.js — 화면 로직 (수정할 필요 없어요. 문구는 config.js에서!)
 * ===================================================================== */
(function () {
  'use strict';
  var C = window.CONFIG, R = YE.RULES;
  var DEMO = !C.API_URL;
  var ADMIN = document.body.getAttribute('data-mode') === 'admin'; // admin.html (/admin)
  var $app = document.getElementById('app');
  var $top = document.getElementById('topbar');
  var st = { data: null, timer: null, demoStore: null, engine: null, boardFirst: true, combo: { n: 0, t: 0 } };

  /* 🎮 레벨 (포인트로 계산, 화면 표시용) */
  var LEVELS = [
    { min: 0, e: '🌱', name: '새싹' }, { min: 100, e: '🐣', name: '병아리' }, { min: 250, e: '🧭', name: '탐험가' },
    { min: 420, e: '💌', name: '마음 전도사' }, { min: 600, e: '👑', name: '전설의 친구' }];
  function levelOf(p) {
    var i = 0; while (i < LEVELS.length - 1 && p >= LEVELS[i + 1].min) i++;
    var cur = LEVELS[i], next = LEVELS[i + 1];
    return { lv: i + 1, e: cur.e, name: cur.name, next: next, pct: next ? Math.round((p - cur.min) / (next.min - cur.min) * 100) : 100 };
  }

  /* ------------------------------------------------------------------ */
  /* 작은 도우미들                                                       */
  /* ------------------------------------------------------------------ */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (sk) {
        if (sk.slice(0, 2) === '--') el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk];
      });
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(el, k); }); return; }
    el.append(kid instanceof Node ? kid : String(kid));
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function safeGet(storage, k) { try { return window[storage].getItem(k); } catch (e) { return null; } }
  function safeSet(storage, k, v) { try { window[storage].setItem(k, v); } catch (e) { /* 무시 */ } }
  function safeDel(storage, k) { try { window[storage].removeItem(k); } catch (e) { /* 무시 */ } }

  function getUser() { try { return JSON.parse(safeGet('sessionStorage', 'ye-user')); } catch (e) { return null; } }
  function setUser(u) { safeSet('sessionStorage', 'ye-user', JSON.stringify(u)); }
  function clearUser() { safeDel('sessionStorage', 'ye-user'); st.data = null; }
  function cred() { var u = getUser() || {}; return { id: u.id, name: u.name }; }
  function deviceId() {
    var d = safeGet('localStorage', 'ye-device');
    if (!d) { d = Math.random().toString(36).slice(2, 10); safeSet('localStorage', 'ye-device', d); }
    return d;
  }
  function cardType(key) { return C.CARD_TYPES.filter(function (t) { return t.key === key; })[0] || C.CARD_TYPES[0]; }
  function award(key) { return C.AWARDS.filter(function (a) { return a.key === key; })[0] || { key: key, emoji: '🏅', desc: '' }; }

  function toast(msg, kind) {
    var t = document.getElementById('toast');
    var el = h('div', { class: 'toast ' + (kind || '') }, msg);
    t.append(el);
    setTimeout(function () { el.classList.add('out'); }, 2600);
    setTimeout(function () { el.remove(); }, 3100);
  }
  function loading(msg) { return h('div', { class: 'loading' }, h('div', { class: 'spinner' }), msg || '불러오는 중...'); }

  function confetti(n) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var fx = document.getElementById('fx'), colors = ['#FF7A59', '#FFC94A', '#5CC8A8', '#6AA9FF', '#A68BFF', '#FF8FB1'];
    for (var i = 0; i < (n || 90); i++) {
      var p = h('i', { class: 'confetti' });
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = Math.random() * 0.6 + 's';
      p.style.animationDuration = 2 + Math.random() * 1.6 + 's';
      p.style.transform = 'rotate(' + Math.random() * 360 + 'deg)';
      fx.append(p);
      setTimeout(function (el) { el.remove(); }.bind(null, p), 4200);
    }
  }
  function checkLevelUp(before, after) {
    var a = levelOf(before), b = levelOf(after);
    if (b.lv > a.lv) {
      setTimeout(function () {
        var fx = document.getElementById('fx');
        var el = h('div', { class: 'levelup' }, h('small', null, 'LEVEL UP!'), h('b', null, b.e + ' Lv.' + b.lv), h('span', null, b.name));
        fx.append(el); confetti(120);
        setTimeout(function () { el.remove(); }, 2600);
      }, 700);
    }
  }
  function pointPop(n, label) {
    if (!(n > 0)) return;
    var fx = document.getElementById('fx');
    var el = h('div', { class: 'pointpop' }, (n > 0 ? '+' : '') + n + '점', label ? h('small', null, label) : null);
    fx.append(el);
    setTimeout(function () { el.remove(); }, 1700);
    var chip = document.querySelector('.scorechip');
    if (chip) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
  }

  /* 모달 */
  function openModal(content, opts) {
    closeModal();
    var root = document.getElementById('modal-root');
    var box = h('div', { class: 'modal ' + ((opts && opts.cls) || ''), role: 'dialog', 'aria-modal': 'true' },
      h('button', { class: 'modal-x', 'aria-label': '닫기', onclick: closeModal }, '✕'), content);
    var back = h('div', { class: 'backdrop', onclick: function (e) { if (e.target === back) closeModal(); } }, box);
    root.append(back);
    document.body.classList.add('noscroll');
    return box;
  }
  function closeModal() {
    document.getElementById('modal-root').replaceChildren();
    document.body.classList.remove('noscroll');
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  /* ------------------------------------------------------------------ */
  /* 서버 통신                                                           */
  /* ------------------------------------------------------------------ */
  function api(action, payload) {
    payload = payload || {};
    if (DEMO) {
      if (!st.engine) { st.demoStore = window.createDemoStore(); st.engine = YE.createEngine(st.demoStore); }
      return sleep(180).then(function () {
        return JSON.parse(JSON.stringify(st.engine.handle(action, payload)));
      });
    }
    var body = Object.assign({ action: action }, payload);
    return fetch(C.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 구글 Apps Script CORS 우회용
      body: JSON.stringify(body)
    }).catch(function () {
      throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }).then(function (res) {
      return res.json().catch(function () { throw new Error('서버 응답을 읽지 못했어요. 잠시 후 다시 시도해 주세요.'); });
    }).then(function (j) {
      if (!j.ok) throw new Error(j.error || '오류가 생겼어요.');
      return j.data;
    });
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || '저장 중...'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }

  /* ------------------------------------------------------------------ */
  /* 라우터                                                              */
  /* ------------------------------------------------------------------ */
  var ROUTES = { home: vHome, self: vSelf, cards: vCards, awards: vAwards, mine: vMine };
  function go(route) {
    if (location.hash === '#' + route) render(); else location.hash = route;
  }
  function render() {
    clearInterval(st.timer); st.timer = null;
    closeModal();
    var parts = location.hash.replace(/^#/, '').split('/');
    var route = parts[0];
    if (ADMIN) {
      document.body.classList.toggle('board-mode', route === 'board');
      if (route === 'board') return vBoard(parts[1]);   // 보드는 TV에 띄우는 화면 (집계만 보여요)
      renderTopAdmin();
      return getAdminPw() ? vAdmin() : vAdminLogin();
    }
    document.body.classList.remove('board-mode');
    if (route === 'board') route = 'home'; // 학생 화면에서는 보드로 갈 수 없어요
    var u = getUser();
    if (!u) { renderTop(); return vLogin(); }
    var p = st.data ? Promise.resolve() : (function () {
      $app.replaceChildren(loading());
      return api('login', { id: u.id, name: u.name, device: deviceId() }).then(function (d) { st.data = d; });
    })();
    p.then(function () {
      renderTop();
      (ROUTES[route] || vHome)();
      window.scrollTo(0, 0);
    }).catch(function (e) {
      clearUser(); toast(e.message, 'error'); renderTop(); vLogin();
    });
  }
  window.addEventListener('hashchange', render);

  function renderTop() {
    var d = st.data, onBoard = document.body.classList.contains('board-mode');
    var left = h('button', { class: 'brand', onclick: function () { go(d ? 'home' : ''); } },
      h('span', { class: 'brand-ico' }, '💌'),
      h('span', null, C.TITLE), DEMO ? h('span', { class: 'demo-tag' }, '데모') : null);
    var right = h('div', { class: 'top-right' });
    if (d && !onBoard) {
      var L = levelOf(d.score.total);
      right.append(
        h('div', { class: 'lvbox', title: L.next ? '다음 레벨까지 ' + (L.next.min - d.score.total) + '점' : '최고 레벨!' },
          h('span', { class: 'lv' }, 'Lv.' + L.lv),
          h('div', { class: 'lv-main' }, h('span', { class: 'lv-name' }, L.e + ' ' + L.name),
            h('span', { class: 'xp' }, h('i', { style: { width: L.pct + '%' } })))),
        h('span', { class: 'scorechip', title: '내 포인트' }, '⭐ ', h('b', null, d.score.total)),
        h('span', { class: 'who' }, d.me.cls + '반 ' + d.me.num + '번 ', h('b', null, d.me.name)),
        h('button', { class: 'btn ghost sm', onclick: function () { clearUser(); location.hash = ''; render(); } }, '나가기'));
    }
    $top.replaceChildren(left, right);
  }

  /* ------------------------------------------------------------------ */
  /* 📅 기억 타임라인                                                     */
  /* ------------------------------------------------------------------ */
  function timeline(page, defaultOpen) {
    var key = 'ye-tl-' + page, saved = safeGet('sessionStorage', key);
    var open = saved === null ? defaultOpen : saved === '1';
    var detail = h('div', { class: 'tl-detail' }, h('span', { class: 'tl-tip' }, '👆 달을 눌러 그때를 떠올려 봐요'));
    var months = h('div', { class: 'tl-months' }, C.TIMELINE.map(function (m) {
      var b = h('button', { class: 'tl-month', type: 'button', onclick: function () {
        months.querySelectorAll('.tl-month').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        detail.replaceChildren(
          h('b', { class: 'tl-mname' }, m.emoji + ' ' + m.month),
          h('div', { class: 'tl-events' }, m.events.map(function (e) { return h('span', { class: 'tl-ev' }, e); })),
          h('span', { class: 'tl-tip' }, C.TIMELINE_TIP));
      } }, h('span', { class: 'tl-emoji' }, m.emoji), h('span', null, m.month));
      return b;
    }));
    var body = h('div', { class: 'tl-body' + (open ? '' : ' hide') }, months, detail);
    var toggle = h('button', { class: 'tl-toggle', type: 'button', onclick: function () {
      body.classList.toggle('hide');
      safeSet('sessionStorage', key, body.classList.contains('hide') ? '0' : '1');
      toggle.lastChild.textContent = body.classList.contains('hide') ? '펼치기 ▾' : '접기 ▴';
    } }, h('span', null, '📅 기억 타임라인 · 생각이 안 날 땐 여기!'), h('small', null, open ? '접기 ▴' : '펼치기 ▾'));
    return h('section', { class: 'timeline' }, toggle, body);
  }
  function frameTags(frame) {
    var out = h('div', { class: 'frame' }, h('span', { class: 'frame-label' }, '이런 틀로 써 봐요'));
    frame.forEach(function (f, i) {
      if (i) out.append(h('span', { class: 'frame-plus' }, '+'));
      out.append(h('span', { class: 'frame-tag' }, f));
    });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* 로그인                                                              */
  /* ------------------------------------------------------------------ */
  function vLogin() {
    var idIn = h('input', { class: 'inp big', inputmode: 'numeric', maxlength: '5', placeholder: '10101', autocomplete: 'off', 'aria-label': '학번' });
    var nmIn = h('input', { class: 'inp big', maxlength: '10', placeholder: '이름', autocomplete: 'off', 'aria-label': '이름' });
    var hint = h('div', { class: 'id-hint' }, '학번 5자리 · 예) 1학년 3반 7번 → 10307');
    idIn.addEventListener('input', function () {
      idIn.value = idIn.value.replace(/\D/g, '').slice(0, 5);
      var p = YE.parseId(idIn.value);
      hint.textContent = p ? '✅ ' + C.GRADE + '학년 ' + Number(p.cls) + '반 ' + p.num + '번' :
        (idIn.value.length === 5 ? '❗ 학번을 다시 확인해 주세요' : '학번 5자리 · 예) 1학년 3반 7번 → 10307');
      hint.classList.toggle('ok', !!p);
    });
    var btn = h('button', { class: 'btn primary big block', type: 'submit' }, '시작하기 ✨');
    var form = h('form', { class: 'login-card card', onsubmit: function (e) {
      e.preventDefault();
      if (!YE.parseId(idIn.value)) { toast('학번 5자리를 확인해 주세요.', 'error'); idIn.focus(); return; }
      if (!nmIn.value.trim()) { toast('이름을 입력해 주세요.', 'error'); nmIn.focus(); return; }
      busy(btn, true, '확인 중...');
      var u = { id: idIn.value, name: nmIn.value.trim() };
      api('login', Object.assign({ device: deviceId() }, u)).then(function (d) {
        setUser({ id: d.me.id, name: d.me.name }); st.data = d;
        toast(d.me.name + ', 환영해요! 🎉'); go('home');
      }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); });
    } },
      h('label', { class: 'lbl' }, '학번'), idIn, hint,
      h('label', { class: 'lbl' }, '이름'), nmIn,
      btn,
      DEMO ? h('p', { class: 'demo-note' }, '🧪 데모 모드예요. 학번 ', h('b', null, '10101'), ' / 이름 ', h('b', null, '김하늘'), '로 들어가 보세요.') : null);

    $app.replaceChildren(
      h('section', { class: 'hero' },
        h('div', { class: 'hero-badge' }, C.YEAR + '학년도 · ' + C.GRADE + '학년'),
        h('h1', null, '올 한 해,', h('br'), h('span', { class: 'hl' }, '우리 정말 수고했어')),
        h('p', null, '나를 돌아보고, 친구에게 마음을 전해요')),
      form);
    setTimeout(function () { idIn.focus(); }, 50);
  }

  /* ------------------------------------------------------------------ */
  /* 홈                                                                  */
  /* ------------------------------------------------------------------ */
  function vHome() {
    var d = st.data, s = d.score, need = d.classmates.length;
    var votes = Object.keys(d.votes).length;
    var missions = [
      { done: s.selfDone, t: '나의 한 해 제출', p: R.SELF_BONUS },
      { done: s.allFriends, t: '반 친구 전원에게 카드 (' + s.cards + '/' + need + ')', p: R.ALL_FRIENDS_BONUS },
      { done: s.allTypes, t: '카드 4종류 모두 써 보기', p: R.ALL_TYPES_BONUS },
      { done: votes >= C.AWARDS.length, t: '어워즈 전 부문 투표 (' + votes + '/' + C.AWARDS.length + ')', p: R.AWARDS_BONUS }
    ];
    function tile(route, emoji, title, sub, status, color, extra) {
      return h('button', { class: 'tile', onclick: function () { go(route); } },
        h('span', { class: 'tile-emoji' }, emoji),
        h('span', { class: 'tile-title' }, title),
        h('span', { class: 'tile-sub' }, sub),
        extra || null,
        h('span', { class: 'tile-status ' + (status.ok ? 'ok' : '') }, status.t));
    }
    var pct = need ? Math.round(s.cards / need * 100) : 0;
    $app.replaceChildren(
      h('section', { class: 'greet' }, h('div', null,
        h('h2', null, d.me.name + ', 올 한 해 정말 수고했어요! 👏'),
        h('p', null, '①→②→③ 순서로 퀘스트를 깨 보세요! 할 때마다 포인트가 쌓여요.'))),
      h('section', { class: 'score-card card' },
        h('div', { class: 'score-big' }, h('small', null, '내 포인트'), h('b', null, s.total), h('span', null, '점'),
          h('span', { class: 'score-lv' }, (function () { var L = levelOf(s.total); return 'Lv.' + L.lv + ' ' + L.e + ' ' + L.name; })())),
        h('ul', { class: 'missions', 'aria-label': '퀘스트' }, missions.map(function (m) {
          return h('li', { class: m.done ? 'done' : '' }, h('span', { class: 'chk' }, m.done ? '✅' : '⬜'), h('span', null, m.t), h('em', null, '+' + m.p));
        })),
        h('p', { class: 'rule-note' }, '💌 카드 1장 +' + R.CARD_BASE + '점 · 인정 글자 ' + R.LEN_UNIT + '자마다 +1점 (한 장에 최대 +' + R.LEN_BONUS_MAX + ')')),
      h('section', { class: 'tiles' },
        tile('self', '📝', '① 나의 한 해 돌아보기', '즐거웠던 일, 아쉬웠던 일, 내년의 나에게', { ok: s.selfDone, t: s.selfDone ? '완료 ✓ (수정 가능)' : '시작하기 →' }, '#FFE3A3'),
        tile('cards', '💌', '② 친구에게 마음 전하기', '반 친구 모두에게 한 장씩', { ok: s.allFriends, t: s.cards + ' / ' + need + '명' }, '#FFD3DF',
          h('span', { class: 'bar' }, h('i', { style: { width: pct + '%' } }))),
        tile('awards', '🏆', '③ 우리반 어워즈', '부문별로 친구를 뽑아요', { ok: votes >= C.AWARDS.length, t: votes + ' / ' + C.AWARDS.length + ' 부문' }, '#CDE6FF'),
        tile('mine', d.settings.openCards ? '📮' : '🔒', '④ 나에게 온 롤링페이퍼',
          d.settings.openCards ? '친구들의 마음을 열어 봐요' : '선생님이 열어 주시면 볼 수 있어요',
          { ok: d.settings.openCards, t: d.settings.openCards ? '열렸어요! →' : '잠김' }, '#D6F2DD')),
      h('p', { class: 'foot-note' }, '💡 친한 친구만이 아니라 ', h('b', null, '반 친구 모두'), '에게 써 주세요. 받는 친구는 모두 이름이 보여요.'));
  }

  /* ------------------------------------------------------------------ */
  /* ① 나의 한 해                                                        */
  /* ------------------------------------------------------------------ */
  function vSelf() {
    var d = st.data, key = 'ye-draft-' + d.me.id;
    var draft = {};
    try { draft = JSON.parse(safeGet('localStorage', key)) || {}; } catch (e) { draft = {}; }
    draft = Object.assign({}, d.self || {}, draft);
    var steps = C.SELF_STEPS, idx = 0;
    function saveDraft() { safeSet('localStorage', key, JSON.stringify(draft)); }

    var wrap = h('div', { class: 'self-wrap' });
    $app.replaceChildren(
      h('div', { class: 'page-head' },
        h('button', { class: 'btn ghost sm', onclick: function () { go('home'); } }, '← 홈'),
        h('h2', null, '📝 나의 한 해 돌아보기'),
        h('span', { class: 'pill' }, (d.score.selfDone ? '제출 완료 · ' : '') + '+' + R.SELF_BONUS + '점')),
      timeline('self', true), wrap);

    function dots() {
      return h('div', { class: 'dots' }, steps.concat([{ emoji: '✅' }]).map(function (s, i) {
        return h('button', { class: 'dot' + (i === idx ? ' on' : '') + (i < idx ? ' done' : ''), type: 'button',
          'aria-label': (i + 1) + '단계', onclick: function () { if (i <= idx || filled(idx)) { idx = i; draw(); } } }, s.emoji);
      }));
    }
    function filled(i) {
      var s = steps[i]; if (!s) return true;
      if (s.type === 'word') return !!String(draft.word || '').trim();
      if (s.type === 'score') return !!draft.score;
      return String(draft[s.key] || '').trim().length >= R.SELF_MIN;
    }
    function nav(nextLabel) {
      return h('div', { class: 'nav-row' },
        idx > 0 ? h('button', { class: 'btn ghost', onclick: function () { idx--; draw(); } }, '← 이전') : h('span'),
        h('button', { class: 'btn primary', onclick: function () {
          if (!filled(idx)) { toast(steps[idx].type === 'text' ? R.SELF_MIN + '자 이상 써 주세요.' : '답을 채워 주세요.', 'error'); return; }
          idx++; draw();
        } }, nextLabel || '다음 →'));
    }
    function draw() {
      var s = steps[idx];
      if (!s) return review();
      var body;
      if (s.type === 'word') {
        var w = h('input', { class: 'inp big center', maxlength: String(R.WORD_MAX), placeholder: '한 단어', value: draft.word || '' });
        var r = h('input', { class: 'inp', maxlength: '100', placeholder: '그 단어를 고른 이유 (한 줄)', value: draft.reason || '' });
        w.addEventListener('input', function () { draft.word = w.value; saveDraft(); });
        r.addEventListener('input', function () { draft.reason = r.value; saveDraft(); });
        body = h('div', { class: 'stack' }, w, r);
        setTimeout(function () { w.focus(); }, 30);
      } else if (s.type === 'score') {
        body = h('div', { class: 'faces' }, C.SCORE_FACES.map(function (f) {
          return h('button', { class: 'face' + (Number(draft.score) === f.v ? ' on' : ''), type: 'button', onclick: function () {
            draft.score = f.v; saveDraft(); draw();
          } }, h('span', { class: 'face-e' }, f.e), h('small', null, f.t));
        }));
      } else {
        var ta = h('textarea', { class: 'inp area', maxlength: String(R.SELF_MAX), rows: '6', placeholder: '틀을 참고해서 나만의 이야기로 써 보세요.' });
        ta.value = draft[s.key] || '';
        var cnt = h('span', { class: 'count' }, ta.value.length + ' / ' + R.SELF_MAX);
        ta.addEventListener('input', function () { draft[s.key] = ta.value; cnt.textContent = ta.value.length + ' / ' + R.SELF_MAX; saveDraft(); });
        body = h('div', { class: 'stack' }, ta, cnt);
        setTimeout(function () { ta.focus(); }, 30);
      }
      wrap.replaceChildren(dots(), h('div', { class: 'q-card card' },
        h('div', { class: 'q-step' }, (idx + 1) + ' / ' + steps.length),
        h('div', { class: 'q-emoji' }, s.emoji),
        h('h3', { class: 'q' }, s.q),
        s.frame ? frameTags(s.frame) : null,
        s.tip ? h('p', { class: 'q-tip' }, s.tip) : null,
        body, nav(idx === steps.length - 1 ? '확인하기 →' : null)));
    }
    function review() {
      var face = C.SCORE_FACES.filter(function (f) { return f.v === Number(draft.score); })[0] || {};
      var btn = h('button', { class: 'btn primary big' }, d.self ? '수정해서 다시 제출 ✨' : '제출하기 ✨');
      btn.addEventListener('click', function () {
        busy(btn, true);
        api('saveSelf', Object.assign(cred(), { data: draft })).then(function (res) {
          st.data = res.state; safeDel('localStorage', key);
          if (res.gained > 0) { pointPop(res.gained, '나의 한 해 완료!'); confetti(70); checkLevelUp(d.score.total, res.state.score.total); }
          toast('저장했어요! 정말 멋진 한 해였네요 🌟'); renderTop(); go('home');
        }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); });
      });
      wrap.replaceChildren(dots(), h('div', { class: 'review card' },
        h('h3', null, '✅ 내가 쓴 나의 한 해'),
        h('div', { class: 'rv-word' }, h('b', null, draft.word || ''), h('span', null, face.e || ''), draft.reason ? h('p', null, draft.reason) : null),
        steps.filter(function (s) { return s.type === 'text'; }).map(function (s, i) {
          return h('div', { class: 'rv-item' }, h('div', { class: 'rv-q' }, s.emoji + ' ' + s.q,
            h('button', { class: 'link', onclick: function () { idx = steps.indexOf(s); draw(); } }, '고치기')),
            h('p', null, draft[s.key] || ''));
        }),
        h('div', { class: 'nav-row' }, h('button', { class: 'btn ghost', onclick: function () { idx = steps.length - 1; draw(); } }, '← 이전'), btn)));
    }
    draw();
  }

  /* ------------------------------------------------------------------ */
  /* ② 마음 카드                                                         */
  /* ------------------------------------------------------------------ */
  function vCards() {
    var d = st.data, need = d.classmates.length;
    var sentMap = {}; d.sent.forEach(function (c) { sentMap[c.toId] = c; });
    var onlyLeft = safeGet('sessionStorage', 'ye-onlyleft') === '1';
    var done = d.classmates.filter(function (m) { return sentMap[m.id]; }).length;
    var left = d.classmates.filter(function (m) { return !sentMap[m.id]; });
    var usedTypes = {}; d.sent.forEach(function (c) { usedTypes[c.type] = true; });

    var grid = h('div', { class: 'friends' }, d.classmates.filter(function (m) { return !onlyLeft || !sentMap[m.id]; }).map(function (m) {
      var c = sentMap[m.id];
      return h('button', { class: 'friend' + (c ? ' sent' : ''), style: c ? { '--fc': c.color || '#FFF1A8' } : null, onclick: function () { openCompose(m); } },
        h('span', { class: 'f-num' }, Number(m.id.slice(3)) + '번'),
        h('span', { class: 'f-name' }, m.name),
        h('span', { class: 'f-ico' }, c ? cardType(c.type).emoji : '✉️'),
        c ? null : h('span', { class: 'f-go' }, '쓰기 ▶'),
        c ? h('span', { class: 'f-stamp' }, '✓ +' + c.points) : null);
    }));

    $app.replaceChildren(
      h('div', { class: 'page-head' },
        h('button', { class: 'btn ghost sm', onclick: function () { go('home'); } }, '← 홈'),
        h('h2', null, '💌 친구에게 마음 전하기'),
        h('span', { class: 'pill' }, '1장 +' + R.CARD_BASE + '점~')),
      timeline('cards', false),
      h('section', { class: 'card progress-card' },
        h('div', { class: 'pg-top' },
          h('div', { class: 'remain' }, h('small', null, '남은 친구'), h('b', null, left.length), h('span', null, '명')),
          st.combo.n >= 2 && Date.now() - st.combo.t < 120000 ? h('span', { class: 'combo' }, '🔥 ' + st.combo.n + ' 콤보') : null,
          h('b', null, done + ' / ' + need + '명'),
          h('span', null, left.length ? '모두 쓰면 +' + R.ALL_FRIENDS_BONUS + '점!' : '🎉 반 친구 모두에게 마음을 전했어요!')),
        h('div', { class: 'bar big' }, h('i', { style: { width: (need ? done / need * 100 : 0) + '%' } })),
        h('div', { class: 'type-check' }, h('span', null, '카드 4종류 모두 써 보기 (+' + R.ALL_TYPES_BONUS + ')'),
          C.CARD_TYPES.map(function (t) { return h('span', { class: 'tc' + (usedTypes[t.key] ? ' on' : '') }, t.emoji + ' ' + t.key); })),
        h('div', { class: 'pg-actions' },
          h('button', { class: 'btn primary', disabled: !left.length, onclick: function () {
            if (left.length) openCompose(left[Math.floor(Math.random() * left.length)]);
          } }, '🎲 랜덤 친구 뽑기'),
          h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: onlyLeft, onchange: function (e) {
            safeSet('sessionStorage', 'ye-onlyleft', e.target.checked ? '1' : '0'); vCards();
          } }), h('span', null, '아직 안 쓴 친구만 보기')))),
      grid);
  }

  function nextUnsent(afterId) {
    var d = st.data, sent = {}; d.sent.forEach(function (c) { sent[c.toId] = true; });
    var list = d.classmates, start = 0;
    for (var i = 0; i < list.length; i++) if (list[i].id === afterId) start = i + 1;
    for (var j = 0; j < list.length; j++) {
      var m = list[(start + j) % list.length];
      if (!sent[m.id]) return m;
    }
    return null;
  }

  function openCompose(friend) {
    var d = st.data;
    var ex = d.sent.filter(function (c) { return c.toId === friend.id; })[0];
    var type = ex ? ex.type : C.CARD_TYPES[0].key;
    var color = ex && ex.color ? ex.color : C.CARD_COLORS[Number(friend.id.slice(-2)) % C.CARD_COLORS.length];
    var autoNext = safeGet('sessionStorage', 'ye-autonext') !== '0';

    var ta = h('textarea', { class: 'inp area', rows: '4', maxlength: String(R.CARD_MAX) });
    ta.value = ex ? ex.text : '';
    var meter = h('div', { class: 'meter' });
    var warn = h('div', { class: 'warn-line', hidden: true }, '⚠️ 친구를 놀리거나 비난하는 말이 들어 있어요. 기분 좋은 말로 바꿔 주세요!');
    var frameBox = h('div');
    var typeRow = h('div', { class: 'types' });
    var preview = h('div', { class: 'preview-card' });
    var swatches = h('div', { class: 'swatches' });

    function refresh() {
      var t = cardType(type);
      typeRow.replaceChildren.apply(typeRow, C.CARD_TYPES.map(function (ct) {
        return h('button', { class: 'type' + (ct.key === type ? ' on' : ''), type: 'button', onclick: function () { type = ct.key; refresh(); } },
          h('span', null, ct.emoji), ct.key);
      }));
      frameBox.replaceChildren(frameTags(t.frame));
      ta.placeholder = '[' + t.frame.join('] [') + ']  ← 틀을 참고해 나만의 문장으로!';
      var v = YE.validLength(ta.value);
      var pts = v >= R.CARD_MIN ? YE.cardPoints(ta.value) : 0;
      var badNow = YE.findBadWord(ta.value);
      warn.hidden = !badNow;
      ta.classList.toggle('bad', !!badNow);
      meter.replaceChildren(
        h('span', { class: v >= R.CARD_MIN ? 'ok' : '' }, '인정 글자 ' + v + '자' + (v < R.CARD_MIN ? ' (최소 ' + R.CARD_MIN + '자)' : '')),
        h('span', null, ta.value.length + ' / ' + R.CARD_MAX),
        h('b', null, pts ? '예상 +' + pts + '점' : ''));
      swatches.replaceChildren.apply(swatches, C.CARD_COLORS.map(function (c) {
        return h('button', { class: 'sw' + (c === color ? ' on' : ''), type: 'button', style: { background: c }, 'aria-label': '카드 색', onclick: function () { color = c; refresh(); } });
      }));
      preview.style.background = color;
      preview.replaceChildren(
        h('div', { class: 'pc-type' }, t.emoji + ' ' + t.key),
        h('div', { class: 'pc-to' }, 'To. ' + friend.name),
        h('div', { class: 'pc-text' }, ta.value || '...'),
        h('div', { class: 'pc-from' }, 'From. ' + d.me.name));
    }
    ta.addEventListener('input', refresh);

    var sendBtn = h('button', { class: 'btn primary big' }, ex ? '수정해서 보내기 💌' : '보내기 💌');
    var autoChk = h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: autoNext, onchange: function (e) {
      autoNext = e.target.checked; safeSet('sessionStorage', 'ye-autonext', autoNext ? '1' : '0');
    } }), h('span', null, '보낸 뒤 다음 친구 바로 쓰기'));

    sendBtn.addEventListener('click', function () {
      if (YE.validLength(ta.value) < R.CARD_MIN) { toast('조금만 더 마음을 담아 볼까요? (글자 ' + R.CARD_MIN + '자 이상)', 'error'); ta.focus(); return; }
      var before = d.score;
      busy(sendBtn, true, '보내는 중...');
      api('sendCard', Object.assign(cred(), { to: friend.id, type: type, text: ta.value, color: color })).then(function (res) {
        st.data = res.state; renderTop();
        var s = res.state.score;
        if (s.allFriends && !before.allFriends) {
          confetti(140); toast('🎉 반 친구 모두에게 마음을 전했어요! 보너스 +' + R.ALL_FRIENDS_BONUS + '점');
        } else if (s.allTypes && !before.allTypes) {
          toast('🌈 카드 4종류 달성! +' + R.ALL_TYPES_BONUS + '점');
        } else {
          toast(ex ? friend.name + '에게 보낸 카드를 고쳤어요.' : friend.name + '에게 마음을 전했어요! 💌');
        }
        if (!ex) {
          var now = Date.now();
          st.combo.n = (now - st.combo.t < 120000) ? st.combo.n + 1 : 1; st.combo.t = now;
        }
        pointPop(res.gained, ex ? null : (st.combo.n >= 2 ? '🔥 ' + st.combo.n + ' 콤보!' : friend.name));
        checkLevelUp(before.total, s.total);
        vCards();
        var nx = nextUnsent(friend.id);
        if (autoNext && nx && !ex) openCompose(nx); else closeModal();
      }).catch(function (e) { busy(sendBtn, false); toast(e.message, 'error'); });
    });

    openModal(h('div', { class: 'compose' },
      h('div', { class: 'cp-head' }, h('span', { class: 'cp-to' }, Number(friend.id.slice(3)) + '번'), h('h3', null, friend.name + '에게')),
      h('div', { class: 'kind-note' }, '💡 받는 친구가 ', h('b', null, '웃을 수 있는 말'), '만 보낼 수 있어요. 모든 카드는 선생님이 확인해요.'),
      typeRow, frameBox, ta, warn, meter,
      h('div', { class: 'cp-row' }, h('span', { class: 'lbl' }, '카드 색'), swatches),
      h('div', { class: 'lbl' }, '미리보기 (보낸 사람 이름이 함께 보여요)'), preview,
      h('div', { class: 'cp-foot' }, autoChk, sendBtn)), { cls: 'wide' });
    refresh();
    setTimeout(function () { ta.focus(); }, 60);
  }

  /* ------------------------------------------------------------------ */
  /* ③ 어워즈                                                            */
  /* ------------------------------------------------------------------ */
  function vAwards() {
    var d = st.data, picks = Object.assign({}, d.votes);
    var counter = h('span', { class: 'pill' });
    function upd() { counter.textContent = Object.keys(picks).filter(function (k) { return picks[k]; }).length + ' / ' + C.AWARDS.length + ' 부문'; }
    var list = h('div', { class: 'awards' }, C.AWARDS.map(function (a) {
      var sel = h('select', { class: 'inp' }, h('option', { value: '' }, '— 친구 고르기 —'),
        d.classmates.map(function (m) { return h('option', { value: m.id }, Number(m.id.slice(3)) + '번 ' + m.name); }));
      sel.value = picks[a.key] || '';
      var card = h('div', { class: 'award card' + (sel.value ? ' picked' : '') },
        h('div', { class: 'aw-emoji' }, a.emoji),
        h('div', { class: 'aw-body' }, h('b', null, a.key), h('small', null, a.desc), sel));
      sel.addEventListener('change', function () { picks[a.key] = sel.value; card.classList.toggle('picked', !!sel.value); upd(); });
      return card;
    }));
    var btn = h('button', { class: 'btn primary big' }, '투표 저장하기 🗳️');
    btn.addEventListener('click', function () {
      busy(btn, true);
      api('vote', Object.assign(cred(), { votes: picks })).then(function (res) {
        st.data = res.state; renderTop();
        if (res.gained > 0) { pointPop(res.gained, '어워즈 투표 완료!'); confetti(60); checkLevelUp(d.score.total, res.state.score.total); }
        toast('투표를 저장했어요! 결과는 선생님이 함께 발표해요 🏆'); go('home');
      }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); });
    });
    upd();
    $app.replaceChildren(
      h('div', { class: 'page-head' },
        h('button', { class: 'btn ghost sm', onclick: function () { go('home'); } }, '← 홈'),
        h('h2', null, '🏆 우리반 어워즈'), counter),
      h('p', { class: 'sub' }, '부문마다 떠오르는 친구 한 명을 골라요. 투표는 비밀이고, 다 고르면 +' + R.AWARDS_BONUS + '점!'),
      list, h('div', { class: 'center-row' }, btn));
  }

  /* ------------------------------------------------------------------ */
  /* ④ 나에게 온 롤링페이퍼                                               */
  /* ------------------------------------------------------------------ */
  function vMine() {
    var d = st.data;
    var head = h('div', { class: 'page-head noprint' },
      h('button', { class: 'btn ghost sm', onclick: function () { go('home'); } }, '← 홈'),
      h('h2', null, '📮 나에게 온 롤링페이퍼'), h('span'));
    $app.replaceChildren(head, loading('편지함을 여는 중...'));
    api('myCards', cred()).then(function (res) {
      if (res.locked) {
        $app.replaceChildren(head, h('section', { class: 'locked card' },
          h('div', { class: 'lock-ico' }, '🔒'),
          h('h3', null, '아직 잠겨 있어요'),
          h('p', null, '친구들이 마음을 다 쓰고 나면 선생님이 함께 열어 줄 거예요.'),
          h('button', { class: 'btn ghost', onclick: function () { st.data = null; render(); } }, '🔄 다시 확인하기')));
        return;
      }
      st.data.settings.openCards = true;
      var cards = res.cards;
      var wall = h('div', { class: 'wall' }, cards.length ? cards.map(function (c, i) {
        var t = cardType(c.type);
        return h('div', { class: 'note', style: { background: c.color || '#FFF1A8', '--r': ((i * 37) % 7 - 3) + 'deg', animationDelay: (i * 0.06) + 's' } },
          h('div', { class: 'pc-type' }, t.emoji + ' ' + t.key),
          h('div', { class: 'pc-text' }, c.text),
          h('div', { class: 'pc-from' }, 'From. ' + c.fromName));
      }) : h('p', { class: 'empty' }, '아직 도착한 카드가 없어요.'));
      var counts = {}; cards.forEach(function (c) { counts[c.type] = (counts[c.type] || 0) + 1; });
      var self = res.self;
      $app.replaceChildren(head,
        h('section', { class: 'mine-hero card' },
          h('h2', null, d.me.name + '에게 도착한 마음 ', h('span', { class: 'hl' }, cards.length + '장')),
          h('div', { class: 'type-check center' }, C.CARD_TYPES.map(function (t) { return h('span', { class: 'tc on' }, t.emoji + ' ' + t.key + ' ' + (counts[t.key] || 0)); })),
          h('p', { class: 'teacher-msg' }, '🧑‍🏫 ', C.TEACHER_MESSAGE),
          h('button', { class: 'btn ghost sm noprint', onclick: function () { window.print(); } }, '🖨️ 인쇄 · PDF로 간직하기')),
        wall,
        self ? h('section', { class: 'card my-year' },
          h('h3', null, '📝 나의 ' + C.YEAR + '년'),
          h('div', { class: 'rv-word' }, h('b', null, self.word), self.reason ? h('p', null, self.reason) : null),
          C.SELF_STEPS.filter(function (s) { return s.type === 'text'; }).map(function (s) {
            return h('div', { class: 'rv-item' }, h('div', { class: 'rv-q' }, s.emoji + ' ' + s.q), h('p', null, self[s.key]));
          })) : null);
      if (cards.length) confetti(100);
    }).catch(function (e) { $app.replaceChildren(head, h('p', { class: 'empty' }, e.message)); });
  }

  /* ------------------------------------------------------------------ */
  /* ⑤ 우리반 보드 (TV용, 자동 새로고침)                                    */
  /* ------------------------------------------------------------------ */
  function vBoard(arg) {
    var n = parseInt(arg, 10);
    if (!(n >= 1 && n <= 11)) n = st.data ? st.data.me.cls : 1;
    st.boardFirst = true;
    var sel = h('select', { class: 'inp sm', 'aria-label': '반 선택', onchange: function () { location.hash = 'board/' + sel.value; } });
    for (var i = 1; i <= 11; i++) sel.append(h('option', { value: String(i) }, C.GRADE + '학년 ' + i + '반'));
    sel.value = String(n);
    var live = h('span', { class: 'live' }, h('i'), 'LIVE · ' + C.BOARD_REFRESH_SEC + '초마다 새로고침');
    var body = h('div', { class: 'board-body' }, loading());
    $app.replaceChildren(
      h('div', { class: 'board-head' },
        h('h1', null, '🌈 ' + C.GRADE + '학년 ' + n + '반 우리반 보드'),
        h('div', { class: 'board-tools' }, live, sel,
          h('button', { class: 'btn ghost sm', onclick: function () {
            if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
          } }, '⛶ 전체화면'),
          ADMIN ? h('button', { class: 'btn ghost sm', onclick: function () { location.hash = ''; } }, '← 관리 화면') : null)),
      body);

    function load() {
      return api('board', { cls: n }).then(function (b) { drawBoard(body, b); live.classList.remove('err'); })
        .catch(function (e) { live.classList.add('err'); if (st.boardFirst) body.replaceChildren(h('p', { class: 'empty' }, e.message)); });
    }
    load();
    st.timer = setInterval(load, C.BOARD_REFRESH_SEC * 1000);
  }

  function drawBoard(body, b) {
    var first = st.boardFirst; st.boardFirst = false;
    var pct = b.goal ? Math.min(100, Math.round(b.total / b.goal * 100)) : 0;
    var colors = ['#FF7A59', '#F4A300', '#2FAE8A', '#3D8BFD', '#8B6CF6', '#E8578C', '#0FA3B1'];
    var max = 1; b.words.forEach(function (w) { if (w.count > max) max = w.count; });
    var words = b.words.slice().sort(function (a, z) { return hash(a.word) - hash(z.word); });
    function hash(s) { var x = 0; for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 9973; return x; }

    var cloud = h('div', { class: 'cloud' + (first ? ' fresh' : '') }, words.length ? words.map(function (w, i) {
      var size = 20 + Math.round((w.count / max) * 52);
      return h('span', { class: 'cw', title: w.count + '명', style: { fontSize: size + 'px', color: colors[hash(w.word) % colors.length], animationDelay: (i * 0.05) + 's' } }, w.word);
    }) : h('p', { class: 'empty' }, '아직 올라온 단어가 없어요. 첫 번째 단어를 기다려요! ✨'));

    var sections = [
      h('div', { class: 'stats' },
        stat('📝', '나의 한 해 제출', b.selfCount + ' / ' + b.members + '명'),
        stat('💌', '오간 마음 카드', b.cardCount + ' / ' + b.cardGoal + '장'),
        stat('🌟', '전원에게 쓴 친구', b.allDone.length + '명')),
      h('section', { class: 'card gauge-card' },
        h('div', { class: 'pg-top' }, h('b', null, '🎯 우리반 포인트 ' + b.total.toLocaleString() + '점'), h('span', null, '목표 ' + b.goal.toLocaleString() + '점 · ' + pct + '%')),
        h('div', { class: 'bar huge' }, h('i', { style: { width: pct + '%' } }, pct >= 8 ? pct + '%' : ''))),
      h('section', { class: 'card cloud-card' }, h('h2', null, '🔤 우리반 올해의 한 단어'), cloud)
    ];
    var row = h('div', { class: 'board-row' });
    if (b.top) {
      row.append(h('section', { class: 'card rank' }, h('h2', null, '🏅 포인트 TOP 10'),
        b.top.length ? h('ol', null, b.top.map(function (t, i) {
          return h('li', { class: 'r' + (i + 1) }, h('span', { class: 'rk' }, i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1),
            h('span', { class: 'rn' }, t.name), h('span', { class: 'rc' }, '💌' + t.cards), h('b', null, t.total + '점'));
        })) : h('p', { class: 'empty' }, '곧 순위가 나타나요!')));
    }
    row.append(h('section', { class: 'card alldone' }, h('h2', null, '🌟 반 친구 모두에게 마음을 전한 친구'),
      b.allDone.length ? h('div', { class: 'chips' }, b.allDone.map(function (nm) { return h('span', { class: 'chip' }, nm); }))
        : h('p', { class: 'empty' }, '첫 번째 주인공은 누구일까요?')));
    sections.push(row);

    if (b.awards) {
      sections.push(h('section', { class: 'card awards-result' }, h('h2', null, '🏆 우리반 어워즈 결과'),
        h('div', { class: 'ar-grid' }, C.AWARDS.map(function (a) {
          var list = b.awards[a.key] || [], top = list[0];
          var winners = top ? list.filter(function (x) { return x.count === top.count; }) : [];
          return h('div', { class: 'ar' },
            h('div', { class: 'ar-emoji' }, a.emoji), h('b', null, a.key),
            h('div', { class: 'ar-win' }, winners.length ? winners.map(function (w) { return w.name; }).join(' · ') : '-'),
            winners.length ? h('small', null, top.count + '표') : null);
        }))));
    } else {
      sections.push(h('section', { class: 'card muted' }, '🏆 어워즈 결과는 선생님이 공개하면 여기에 나타나요!'));
    }
    body.replaceChildren.apply(body, sections);
  }
  function stat(e, label, val) { return h('div', { class: 'stat card' }, h('span', { class: 'st-e' }, e), h('small', null, label), h('b', null, val)); }

  /* ------------------------------------------------------------------ */
  /* 🧑‍🏫 교사용 관리 (/admin)                                              */
  /* ------------------------------------------------------------------ */
  function getAdminPw() { return safeGet('sessionStorage', 'ye-admin'); }
  function adminApi(action, payload) {
    return api(action, Object.assign({ pw: getAdminPw() }, payload || {})).catch(function (e) {
      if (/비밀번호/.test(e.message)) { safeDel('sessionStorage', 'ye-admin'); setTimeout(render, 0); }
      throw e;
    });
  }
  function renderTopAdmin() {
    $top.replaceChildren(
      h('div', { class: 'brand' }, h('span', { class: 'brand-ico' }, '🧑‍🏫'), h('span', null, '교사용 관리'),
        DEMO ? h('span', { class: 'demo-tag' }, '데모') : null),
      h('div', { class: 'top-right' }, getAdminPw() ? h('button', { class: 'btn ghost sm', onclick: function () {
        safeDel('sessionStorage', 'ye-admin'); render();
      } }, '로그아웃') : null));
  }

  function vAdminLogin() {
    var pw = h('input', { class: 'inp big center', type: 'password', placeholder: '관리자 비밀번호', autocomplete: 'off', 'aria-label': '관리자 비밀번호' });
    var btn = h('button', { class: 'btn primary big block', type: 'submit' }, '들어가기');
    $app.replaceChildren(
      h('section', { class: 'hero admin-hero' }, h('h1', null, '교사용 관리'), h('p', null, '공개 설정 · 반별 현황 · 반별 리셋')),
      h('form', { class: 'login-card card', onsubmit: function (e) {
        e.preventDefault();
        if (!pw.value.trim()) { pw.focus(); return; }
        busy(btn, true, '확인 중...');
        api('adminOverview', { pw: pw.value.trim() }).then(function (ov) {
          safeSet('sessionStorage', 'ye-admin', pw.value.trim());
          st.overview = ov; render();
        }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); pw.select(); });
      } }, h('label', { class: 'lbl' }, '비밀번호 (구글 시트 [설정] 탭의 관리자비밀번호)'), pw, btn,
        DEMO ? h('p', { class: 'demo-note' }, '🧪 데모 모드 비밀번호: ', h('b', null, '0000')) : null));
    setTimeout(function () { pw.focus(); }, 50);
  }

  function vAdmin() {
    var box = h('div', { class: 'admin-body' }, loading());
    var stamp = h('span', { class: 'live' }, h('i'), '10초마다 새로고침');
    $app.replaceChildren(
      h('div', { class: 'page-head' }, h('h2', null, '🧑‍🏫 교사용 관리'), stamp,
        h('button', { class: 'btn ghost sm', onclick: function () { load(true); } }, '🔄 새로고침')),
      box);
    function load(manual) {
      return adminApi('adminOverview').then(function (ov) { st.overview = ov; draw(); if (manual) toast('새로 불러왔어요.'); })
        .catch(function (e) { if (manual || !st.overview) box.replaceChildren(h('p', { class: 'empty' }, e.message)); });
    }
    function toggle(key, title, desc, on) {
      var input = h('input', { type: 'checkbox', checked: on });
      var card = h('label', { class: 'admin-toggle card' + (on ? ' on' : '') },
        h('div', null, h('b', null, title), h('small', null, desc)),
        h('span', { class: 'tg' }, input, h('i')));
      input.addEventListener('change', function () {
        input.disabled = true;
        adminApi('adminSetting', { key: key, value: input.checked }).then(function (ov) {
          st.overview = ov; draw(); toast(title + (input.checked ? ' 켰어요 ✅' : ' 껐어요'));
        }).catch(function (e) { input.checked = !input.checked; input.disabled = false; toast(e.message, 'error'); });
      });
      return card;
    }
    function draw() {
      var ov = st.overview, sx = ov.settings;
      var boardBase = location.pathname + '#board/';
      box.replaceChildren(
        h('h3', { class: 'admin-sub' }, '🔓 공개 설정 ', h('small', null, '모든 반에 함께 적용돼요. 다음 반 수업 전에는 꺼 두세요.')),
        h('div', { class: 'admin-toggles' },
          toggle('롤링페이퍼공개', '📮 롤링페이퍼 공개', '학생들이 자기에게 온 카드를 볼 수 있어요', sx.openCards),
          toggle('어워즈결과공개', '🏆 어워즈 결과 공개', '보드에 어워즈 결과가 나타나요', sx.openAwards),
          toggle('포인트순위공개', '🏅 포인트 TOP 10 공개', '끄면 보드에 반 전체 게이지만 보여요', sx.showRank)),
        h('h3', { class: 'admin-sub' }, '📊 반별 현황'),
        h('div', { class: 'admin-classes' }, ov.classes.map(function (c) {
          var pctSelf = c.members ? Math.round(c.selfCount / c.members * 100) : 0;
          var pctCard = c.cardGoal ? Math.round(c.cardCount / c.cardGoal * 100) : 0;
          var empty = !c.selfCount && !c.cardCount && !c.voters;
          return h('div', { class: 'admin-class card' + (c.members ? '' : ' dim') },
            h('div', { class: 'ac-head' }, h('b', null, c.cls + '반'), h('span', { class: 'pill' }, c.members + '명'),
              empty ? h('span', { class: 'ac-clean' }, '비어 있음') : null),
            h('ul', { class: 'ac-stats' },
              h('li', null, '📝 나의 한 해', h('b', null, c.selfCount + ' / ' + c.members), h('span', { class: 'mini-bar' }, h('i', { style: { width: pctSelf + '%' } }))),
              h('li', null, '💌 마음 카드', h('b', null, c.cardCount + ' / ' + c.cardGoal), h('span', { class: 'mini-bar' }, h('i', { style: { width: pctCard + '%' } }))),
              h('li', null, '🏆 어워즈 투표', h('b', null, c.voters + '명')),
              h('li', null, '🌟 전원 완료', h('b', null, c.allDone + '명')),
              h('li', { class: c.blocked ? 'alert' : '' }, '🚫 차단된 시도', h('b', null, c.blocked + '번'))),
            h('div', { class: 'ac-actions' },
              h('a', { class: 'btn ghost sm', href: boardBase + c.cls, target: '_blank', rel: 'noopener' }, '📺 보드'),
              h('button', { class: 'btn ghost sm', disabled: !c.cardCount && !c.blocked, onclick: function () { openReview(c); } }, '🔍 카드 검토'),
              h('button', { class: 'btn danger sm', disabled: empty || !c.members, onclick: function () { openReset(c); } }, '🗑️ 리셋')));
        })),
        h('p', { class: 'foot-note' }, '리셋하면 그 반의 나의 한 해·마음 카드·어워즈 투표·접속기록이 지워져요. 지운 내용은 시트 [리셋백업] 탭에 보관돼요. 학생명단은 그대로예요.'));
    }
    function openReview(c) {
      var body = h('div', { class: 'review-body' }, loading());
      var filterBad = false;
      openModal(h('div', { class: 'review-box' },
        h('h3', null, '🔍 ' + c.cls + '반 카드 검토'),
        h('p', { class: 'reset-note' }, '공개 전에 읽어 보고, 마음에 걸리는 카드는 "숨기기"를 누르세요. 숨긴 카드는 받는 친구에게 보이지 않아요. (점수는 유지)'),
        body), { cls: 'wide' });
      function drawList(res) {
        var tabs = h('div', { class: 'rv-tabs' },
          h('button', { class: 'btn sm ' + (filterBad ? 'ghost' : 'primary'), onclick: function () { filterBad = false; drawList(res); } }, '💌 카드 ' + res.cards.length + '장'),
          h('button', { class: 'btn sm ' + (filterBad ? 'primary' : 'ghost'), onclick: function () { filterBad = true; drawList(res); } }, '🚫 차단된 시도 ' + res.blocked.length + '번'));
        var list;
        if (filterBad) {
          list = res.blocked.length ? h('ul', { class: 'rv-list' }, res.blocked.map(function (b) {
            return h('li', { class: 'rv-card blocked' }, h('div', { class: 'rv-meta' }, h('b', null, b.name + ' → ' + b.toName), h('span', { class: 'tag' }, '걸린 말: ' + b.word)), h('p', null, b.text));
          })) : h('p', { class: 'empty' }, '차단된 시도가 없어요 👍');
        } else {
          list = res.cards.length ? h('ul', { class: 'rv-list' }, res.cards.map(function (k) {
            var t = cardType(k.type);
            var btn = h('button', { class: 'btn sm ' + (k.hidden ? 'primary' : 'ghost') }, k.hidden ? '다시 보이기' : '숨기기');
            btn.addEventListener('click', function () {
              busy(btn, true, '...');
              adminApi('adminHide', { fromId: k.fromId, toId: k.toId, hidden: !k.hidden }).then(function (r2) {
                drawList(r2); toast(k.hidden ? '다시 보이게 했어요.' : '숨겼어요. 받는 친구에게 보이지 않아요.');
              }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); });
            });
            return h('li', { class: 'rv-card' + (k.hidden ? ' is-hidden' : '') },
              h('div', { class: 'rv-meta' }, h('b', null, k.fromName + ' → ' + k.toName), h('span', { class: 'tag' }, t.emoji + ' ' + t.key), k.hidden ? h('span', { class: 'tag red' }, '숨김') : null, btn),
              h('p', null, k.text));
          })) : h('p', { class: 'empty' }, '아직 카드가 없어요.');
        }
        body.replaceChildren(tabs, list);
      }
      adminApi('adminCards', { cls: c.cls }).then(drawList).catch(function (e) { body.replaceChildren(h('p', { class: 'empty' }, e.message)); });
    }
    function openReset(c) {
      var word = c.cls + '반 리셋';
      var inp = h('input', { class: 'inp center', placeholder: word, autocomplete: 'off' });
      var go = h('button', { class: 'btn danger big block', disabled: true }, c.cls + '반 기록 모두 지우기');
      inp.addEventListener('input', function () { go.disabled = inp.value.replace(/\s/g, '') !== word.replace(/\s/g, ''); });
      go.addEventListener('click', function () {
        busy(go, true, '지우는 중...');
        adminApi('adminReset', { cls: c.cls }).then(function (res) {
          st.overview = res.overview; closeModal(); draw();
          var r = res.removed;
          toast(c.cls + '반 리셋 완료 · 나의한해 ' + r.self + ' · 카드 ' + r.cards + ' · 투표 ' + r.awards + '줄을 백업 후 지웠어요');
        }).catch(function (e) { busy(go, false); toast(e.message, 'error'); });
      });
      openModal(h('div', { class: 'reset-box' },
        h('div', { class: 'reset-ico' }, '⚠️'),
        h('h3', null, C.GRADE + '학년 ' + c.cls + '반을 리셋할까요?'),
        h('ul', null,
          h('li', null, '📝 나의 한 해 ', h('b', null, c.selfCount + '명')),
          h('li', null, '💌 마음 카드 ', h('b', null, c.cardCount + '장'), ' (이 반 학생이 보내거나 받은 카드)'),
          h('li', null, '🏆 어워즈 투표 ', h('b', null, c.voters + '명')),
          h('li', null, '🔑 접속기록 · 🚫 차단기록')),
        h('p', { class: 'reset-note' }, '지운 내용은 시트 [리셋백업] 탭에 남아요. 학생명단과 다른 반은 그대로예요. 다른 반이 수업 중일 때는 리셋하지 마세요.'),
        h('label', { class: 'lbl' }, '확인을 위해 ', h('b', null, word), ' 라고 입력하세요'), inp, go));
      setTimeout(function () { inp.focus(); }, 60);
    }
    if (st.overview) draw();
    load(false);
    st.timer = setInterval(function () { if (!document.querySelector('.backdrop')) load(false); }, 10000);
  }

  /* ------------------------------------------------------------------ */
  /* 눈 내리는 배경 + 시작                                                  */
  /* ------------------------------------------------------------------ */
  (function snow() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var s = document.getElementById('snow');
    for (var i = 0; i < 26; i++) {
      var f = h('i');
      f.style.left = Math.random() * 100 + '%';
      f.style.animationDuration = 9 + Math.random() * 10 + 's';
      f.style.animationDelay = -Math.random() * 15 + 's';
      f.style.opacity = 0.35 + Math.random() * 0.5;
      f.style.width = f.style.height = 4 + Math.random() * 6 + 'px';
      s.append(f);
    }
  })();

  render();
})();
