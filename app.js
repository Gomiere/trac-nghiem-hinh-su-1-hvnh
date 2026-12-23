(function () {
  'use strict';

  const DECKS = window.LHS1_DECKS || [];
  const ARTICLES = window.LHS1_ARTICLES || [];
  const ALL_QUESTIONS = [];
  DECKS.forEach(function (d) {
    d.questions.forEach(function (q, idx) {
      q.deckId = d.id;
      q.deckTitle = d.title;
      q.numInDeck = idx + 1;
      ALL_QUESTIONS.push(q);
    });
  });

  const STORE_KEY = 'hvnh_lhs1_quiz_v1';
  const DEFAULT_STORE = {
    theme: 'light',
    answers: {},    // { [qId]: chosenIndex }
    wrong: [],      // [qId]
    bookmarks: [],  // [qId]
    mastered: []    // [qId] for flashcards
  };

  let store = loadStore();
  let view = 'home'; // home | practice | tf50 | exam | flashcard | ref | wrong
  let activeDeckId = 0; // 0 = All 300 questions, 1..10 = specific deck
  let practiceFilter = 'all'; // all | mcq | tf | unanswered
  let currentIdx = 0;

  // Flashcard state
  let fcSource = 'all'; // all | deck-1..deck-10 | tf50 | wrong
  let fcIdx = 0;
  let fcFlipped = false;

  // Exam state
  let examState = null; // { questions, answers, idx, timeLeft, totalSec, submitted, timerId }

  // Reference search
  let refQuery = '';

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STORE));
      return Object.assign(JSON.parse(JSON.stringify(DEFAULT_STORE)), JSON.parse(raw));
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT_STORE));
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) {}
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyTheme() {
    if (store.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  function toggleTheme() {
    store.theme = store.theme === 'dark' ? 'light' : 'dark';
    saveStore();
    applyTheme();
    render();
  }

  function recordAnswer(q, chosen) {
    store.answers[q.id] = chosen;
    const isCorrect = chosen === q.ans;
    const wIdx = store.wrong.indexOf(q.id);
    if (!isCorrect && wIdx === -1) {
      store.wrong.push(q.id);
    } else if (isCorrect && wIdx !== -1) {
      store.wrong.splice(wIdx, 1);
    }
    saveStore();
  }

  function toggleBookmark(qId) {
    const idx = store.bookmarks.indexOf(qId);
    if (idx === -1) store.bookmarks.push(qId);
    else store.bookmarks.splice(idx, 1);
    saveStore();
    render();
  }

  function toggleMastered(qId) {
    const idx = store.mastered.indexOf(qId);
    if (idx === -1) store.mastered.push(qId);
    else store.mastered.splice(idx, 1);
    saveStore();
    render();
  }

  function getStats() {
    const total = ALL_QUESTIONS.length;
    const answeredIds = Object.keys(store.answers).map(Number);
    let correct = 0;
    answeredIds.forEach(function (id) {
      const q = ALL_QUESTIONS.find(function (x) { return x.id === id; });
      if (q && store.answers[id] === q.ans) correct++;
    });
    return {
      total: total,
      answered: answeredIds.length,
      correct: correct,
      wrongCount: store.wrong.length,
      tfCount: ALL_QUESTIONS.filter(function (q) { return q.type === 'tf'; }).length,
      pct: total ? Math.round((answeredIds.length / total) * 100) : 0
    };
  }

  function stopExamTimer() {
    if (examState && examState.timerId) {
      clearInterval(examState.timerId);
      examState.timerId = null;
    }
  }

  function setView(nextView, opts) {
    if (nextView !== 'exam') stopExamTimer();
    view = nextView;
    if (opts && typeof opts.deckId === 'number') activeDeckId = opts.deckId;
    if (opts && typeof opts.filter === 'string') practiceFilter = opts.filter;
    if (opts && typeof opts.resetIdx === 'boolean' && opts.resetIdx) currentIdx = 0;
    if (opts && opts.fcSource) {
      fcSource = opts.fcSource;
      fcIdx = 0;
      fcFlipped = false;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    render();
  }

  function renderTopbar() {
    const wrongN = store.wrong.length;
    const topEl = document.getElementById('topbar');
    topEl.innerHTML =
      '<div class="topbar-inner">' +
        '<button type="button" class="brand-btn" id="btn-brand-home">' +
          '<span class="brand-icon">HS1</span>' +
          '<div>' +
            '<div class="brand-title">HVNH · Luật Hình sự 1</div>' +
            '<div class="brand-sub">300 Câu Trắc nghiệm & Đúng/Sai · BLHS 2025</div>' +
          '</div>' +
        '</button>' +
        '<nav class="nav-tabs" aria-label="Điều hướng chính">' +
          navPill('home', 'Trang chủ') +
          navPill('practice', 'Luyện đề') +
          navPill('tf50', '50 Đúng / Sai') +
          navPill('exam', 'Thi thử') +
          navPill('flashcard', 'Flashcard 3D') +
          navPill('ref', 'Tra cứu 60 Điều') +
          '<button type="button" class="nav-pill' + (view === 'wrong' ? ' active' : '') + '" data-nav="wrong">Câu sai ' +
            (wrongN > 0 ? '<span class="badge-count">' + wrongN + '</span>' : '') +
          '</button>' +
        '</nav>' +
        '<div class="topbar-actions">' +
          '<a class="icon-btn" href="https://gomiere.github.io/luat-hinh-su-1-hvnh/" target="_blank" rel="noopener noreferrer">Video 1 Giờ</a>' +
          '<button type="button" class="icon-btn" id="btn-theme">' + (store.theme === 'dark' ? 'Sáng' : 'Tối') + '</button>' +
        '</div>' +
      '</div>';

    document.getElementById('btn-brand-home').addEventListener('click', function () { setView('home'); });
    document.getElementById('btn-theme').addEventListener('click', toggleTheme);
    topEl.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () {
        setView(b.getAttribute('data-nav'), { resetIdx: true });
      });
    });
  }

  function navPill(id, label) {
    return '<button type="button" class="nav-pill' + (view === id ? ' active' : '') + '" data-nav="' + id + '">' + label + '</button>';
  }

  function renderHome(app) {
    const st = getStats();
    let decksHtml = '';
    DECKS.forEach(function (d) {
      const done = d.questions.filter(function (q) { return store.answers[q.id] !== undefined; }).length;
      const ok = d.questions.filter(function (q) { return store.answers[q.id] === q.ans; }).length;
      const pct = Math.round((done / d.questions.length) * 100);
      decksHtml +=
        '<article class="deck-card">' +
          '<div class="deck-top">' +
            '<span class="deck-tag">' + esc(d.part) + '</span>' +
            '<span class="deck-prog-text font-mono">' + ok + '/' + done + ' đúng (' + done + '/' + d.questions.length + ')</span>' +
          '</div>' +
          '<h3 class="deck-title">' + esc(d.title) + '</h3>' +
          '<p class="deck-sub">' + esc(d.subtitle) + '</p>' +
          '<div class="progress-bar"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
          '<div class="deck-foot">' +
            '<button type="button" class="btn btn-navy btn-sm" data-open-deck="' + d.id + '">Luyện 30 câu</button>' +
            '<button type="button" class="btn btn-sm" data-fc-deck="' + d.id + '">Flashcard 3D</button>' +
          '</div>' +
        '</article>';
    });

    app.innerHTML =
      '<section class="hero">' +
        '<div class="hero-kicker">Học viện Ngân hàng (BAV) · Học phần Luật Hình sự 1 (Phần chung)</div>' +
        '<h1 class="font-serif">Ngân hàng 300 Câu Trắc nghiệm và Nhận định Đúng/Sai Phá Bẫy Ngôn Từ</h1>' +
        '<p>Tổng hợp toàn diện từ Điều 1 đến Điều 60, vở ghi bài giảng trên lớp, video chuyên sâu 01 giờ và cập nhật Bộ luật Hình sự năm 2015 hợp nhất năm 2025 (Luật số 86/2025/QH15 và Luật Tư pháp người chưa thành niên số 59/2024/QH15). Gồm 250 câu trắc nghiệm 4 lựa chọn và 50 câu nhận định Đúng/Sai chuẩn thi cuối kỳ.</p>' +
        '<div class="hero-actions">' +
          '<button type="button" class="btn btn-gold" id="hero-start-exam">Thi thử bấm giờ (40 câu / 45 phút)</button>' +
          '<button type="button" class="btn btn-hero-ghost" id="hero-start-tf50">Luyện riêng 50 Câu Đúng / Sai</button>' +
          '<button type="button" class="btn btn-hero-ghost" id="hero-open-ref">Tra cứu 60 Điều & Điều 134 vs 135/136/137</button>' +
          '<a class="btn btn-hero-ghost" href="https://gomiere.github.io/luat-hinh-su-1-hvnh/" target="_blank" rel="noopener noreferrer">Mở Video Bài giảng 01 Giờ</a>' +
        '</div>' +
      '</section>' +
      '<section class="stats-grid">' +
        '<div class="stat-card"><div class="stat-label">Tổng ngân hàng câu hỏi</div><div class="stat-val font-mono">' + st.total + '</div><div class="stat-sub">250 Trắc nghiệm + ' + st.tfCount + ' Đúng/Sai</div></div>' +
        '<div class="stat-card"><div class="stat-label">Tiến độ đã luyện</div><div class="stat-val font-mono">' + st.answered + ' / ' + st.total + '</div><div class="stat-sub">Đạt ' + st.pct + '% toàn học phần</div></div>' +
        '<div class="stat-card"><div class="stat-label">Số câu trả lời đúng</div><div class="stat-val font-mono" style="color:var(--emerald)">' + st.correct + '</div><div class="stat-sub">Độ chính xác ' + (st.answered ? Math.round((st.correct / st.answered) * 100) : 0) + '%</div></div>' +
        '<div class="stat-card"><div class="stat-label">Sổ tay câu sai cần ôn</div><div class="stat-val font-mono" style="color:var(--crimson)">' + st.wrongCount + '</div><div class="stat-sub">Đã đánh dấu: ' + store.bookmarks.length + ' câu</div></div>' +
      '</section>' +
      '<div class="section-head">' +
        '<h2>10 Bộ Đề Chuyên sâu (Mỗi đề 25 Trắc nghiệm + 05 Nhận định Đúng/Sai)</h2>' +
        '<button type="button" class="btn btn-sm" id="btn-reset-all-progress">Đặt lại toàn bộ tiến độ</button>' +
      '</div>' +
      '<section class="deck-grid">' + decksHtml + '</section>';

    document.getElementById('hero-start-exam').addEventListener('click', function () { startExam(40, 45); });
    document.getElementById('hero-start-tf50').addEventListener('click', function () { setView('tf50', { resetIdx: true }); });
    document.getElementById('hero-open-ref').addEventListener('click', function () { setView('ref'); });
    document.getElementById('btn-reset-all-progress').addEventListener('click', function () {
      if (confirm('Xóa toàn bộ lịch sử làm bài và câu sai đã lưu trên máy?')) {
        store.answers = {};
        store.wrong = [];
        store.bookmarks = [];
        store.mastered = [];
        saveStore();
        render();
      }
    });
    app.querySelectorAll('[data-open-deck]').forEach(function (b) {
      b.addEventListener('click', function () {
        setView('practice', { deckId: Number(b.getAttribute('data-open-deck')), filter: 'all', resetIdx: true });
      });
    });
    app.querySelectorAll('[data-fc-deck]').forEach(function (b) {
      b.addEventListener('click', function () {
        setView('flashcard', { fcSource: 'deck-' + b.getAttribute('data-fc-deck') });
      });
    });
  }

  function getBasePracticePool() {
    if (activeDeckId === 0) return ALL_QUESTIONS.slice();
    const deck = DECKS.find(function (d) { return d.id === activeDeckId; }) || DECKS[0];
    return deck ? deck.questions.slice() : [];
  }

  function getActiveQuestionPool() {
    if (view === 'tf50') {
      return ALL_QUESTIONS.filter(function (q) { return q.type === 'tf'; });
    }
    if (view === 'wrong') {
      return ALL_QUESTIONS.filter(function (q) { return store.wrong.indexOf(q.id) !== -1; });
    }
    let list = getBasePracticePool();
    if (practiceFilter === 'mcq') list = list.filter(function (q) { return q.type === 'mcq'; });
    if (practiceFilter === 'tf') list = list.filter(function (q) { return q.type === 'tf'; });
    if (practiceFilter === 'unanswered') list = list.filter(function (q) { return store.answers[q.id] === undefined; });
    return list;
  }

  function renderPractice(app) {
    const pool = getActiveQuestionPool();
    if (currentIdx >= pool.length) currentIdx = 0;

    let topToolbar = '';
    if (view === 'practice') {
      const baseList = getBasePracticePool();
      const totalBase = baseList.length;
      const mcqBase = baseList.filter(function (q) { return q.type === 'mcq'; }).length;
      const tfBase = baseList.filter(function (q) { return q.type === 'tf'; }).length;

      let deckStrip = '<button type="button" class="pill-btn' + (activeDeckId === 0 ? ' active' : '') + '" data-deck-pill="0">Tất cả 300 câu</button>';
      deckStrip += DECKS.map(function (d) {
        return '<button type="button" class="pill-btn' + (activeDeckId === d.id ? ' active' : '') + '" data-deck-pill="' + d.id + '">Đề ' + d.id + ' (30)</button>';
      }).join('');

      let optsHtml = '<option value="0"' + (activeDeckId === 0 ? ' selected' : '') + '>Tất cả 10 Bộ đề (300 câu: 250 Trắc nghiệm + 50 Đúng/Sai)</option>';
      optsHtml += DECKS.map(function (d) {
        return '<option value="' + d.id + '"' + (d.id === activeDeckId ? ' selected' : '') + '>' + esc(d.title) + '</option>';
      }).join('');
      topToolbar =
        '<div class="quiz-toolbar">' +
          '<div class="deck-strip">' + deckStrip + '</div>' +
          '<select id="deck-select" class="btn btn-sm" style="max-width:440px">' + optsHtml + '</select>' +
          '<div class="filter-pills">' +
            filterPill('all', 'Tất cả (' + totalBase + ')') +
            filterPill('mcq', 'Trắc nghiệm (' + mcqBase + ')') +
            filterPill('tf', 'Đúng/Sai (' + tfBase + ')') +
            filterPill('unanswered', 'Chưa làm') +
          '</div>' +
        '</div>';
    } else if (view === 'tf50') {
      topToolbar =
        '<div class="quiz-toolbar">' +
          '<div><strong>Bộ 50 Câu Nhận định Đúng / Sai Phá Bẫy Ngôn Từ</strong> (Điều 1 đến Điều 60 và Tình huống thực tiễn)</div>' +
          '<button type="button" class="btn btn-sm" id="btn-fc-tf50">Học 50 câu này bằng Flashcard 3D</button>' +
        '</div>';
    } else if (view === 'wrong') {
      topToolbar =
        '<div class="quiz-toolbar">' +
          '<div><strong>Sổ tay Câu sai cần ôn lại</strong> (Trả lời đúng lại câu hỏi sẽ tự động gỡ khỏi sổ tay câu sai)</div>' +
          '<button type="button" class="btn btn-sm" id="btn-clear-wrong-ans">Cho làm lại các câu sai</button>' +
        '</div>';
    }

    if (!pool.length) {
      app.innerHTML =
        topToolbar +
        '<div class="q-card" style="text-align:center;padding:42px 20px">' +
          '<h3>Chưa có câu hỏi nào trong mục này</h3>' +
          '<p style="color:var(--text-muted)">Bạn đã hoàn thành hết hoặc chưa có câu sai nào được ghi nhận.</p>' +
          '<button type="button" class="btn btn-navy" id="btn-back-home-empty">Quay về Trang chủ</button>' +
        '</div>';
      bindPracticeToolbar(app);
      const bh = document.getElementById('btn-back-home-empty');
      if (bh) bh.addEventListener('click', function () { setView('home'); });
      return;
    }

    const q = pool[currentIdx];
    const chosen = store.answers[q.id];
    const isAnswered = chosen !== undefined;
    const isBookmarked = store.bookmarks.indexOf(q.id) !== -1;
    const letters = q.type === 'tf' ? ['Đ', 'S'] : ['A', 'B', 'C', 'D'];

    let optsHtml = q.options.map(function (opt, idx) {
      let cls = 'opt-btn';
      if (isAnswered) {
        if (idx === q.ans) cls += ' correct';
        else if (idx === chosen && chosen !== q.ans) cls += ' wrong';
      }
      return '<button type="button" class="' + cls + '" data-choose="' + idx + '"' + (isAnswered ? ' disabled' : '') + '>' +
        '<span class="opt-letter">' + letters[idx] + '</span>' +
        '<span>' + esc(opt) + '</span>' +
      '</button>';
    }).join('');

    let explainHtml = '';
    if (isAnswered) {
      const ok = chosen === q.ans;
      explainHtml =
        '<div class="explain-box">' +
          '<div class="explain-title" style="color:' + (ok ? 'var(--emerald)' : 'var(--crimson)') + '">' +
            (ok ? 'Chính xác! Căn cứ pháp lý và giải thích' : 'Chưa chính xác! Đáp án đúng là ' + letters[q.ans] + ' (' + esc(q.options[q.ans]) + ')') +
          '</div>' +
          '<div>' + esc(q.explain) + '</div>' +
        '</div>';
    }

    let paletteHtml = pool.map(function (item, i) {
      let cls = 'p-dot';
      if (i === currentIdx) cls += ' current';
      if (store.answers[item.id] !== undefined) {
        cls += store.answers[item.id] === item.ans ? ' done-ok' : ' done-err';
      }
      return '<button type="button" class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</button>';
    }).join('');

    app.innerHTML =
      topToolbar +
      '<div class="quiz-layout">' +
        '<article class="q-card">' +
          '<div class="q-meta">' +
            '<div class="q-badges">' +
              '<span class="q-badge font-mono">Câu ' + (currentIdx + 1) + ' / ' + pool.length + ' (#' + q.id + ')</span>' +
              '<span class="q-badge ' + (q.type === 'tf' ? 'tf' : '') + '">' + (q.type === 'tf' ? 'Nhận định Đúng/Sai' : 'Trắc nghiệm 4 lựa chọn') + '</span>' +
              '<span class="q-badge art">' + esc(q.article) + '</span>' +
              '<span class="q-badge">' + esc(q.source) + '</span>' +
            '</div>' +
            '<button type="button" class="btn btn-sm" id="btn-bookmark">' + (isBookmarked ? 'Đã đánh dấu ★' : 'Đánh dấu ☆') + '</button>' +
          '</div>' +
          '<h3 class="q-text">' + esc(q.q) + '</h3>' +
          '<div class="opt-list">' + optsHtml + '</div>' +
          explainHtml +
          '<div class="q-nav-row">' +
            '<div style="display:flex;gap:8px">' +
              '<button type="button" class="btn btn-sm" id="btn-prev-q"' + (currentIdx === 0 ? ' disabled' : '') + '>Câu trước</button>' +
              '<button type="button" class="btn btn-navy btn-sm" id="btn-next-q"' + (currentIdx >= pool.length - 1 ? ' disabled' : '') + '>Câu tiếp theo</button>' +
            '</div>' +
            (isAnswered ? '<button type="button" class="btn btn-sm" id="btn-redo-q">Làm lại câu này</button>' : '') +
          '</div>' +
        '</article>' +
        '<aside class="q-palette">' +
          '<div class="palette-head"><span>Bảng câu hỏi</span><span class="font-mono">' + pool.length + ' câu</span></div>' +
          '<div class="palette-grid">' + paletteHtml + '</div>' +
        '</aside>' +
      '</div>';

    bindPracticeToolbar(app);
    document.getElementById('btn-bookmark').addEventListener('click', function () { toggleBookmark(q.id); });
    app.querySelectorAll('[data-choose]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        recordAnswer(q, Number(btn.getAttribute('data-choose')));
        render();
      });
    });
    app.querySelectorAll('[data-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentIdx = Number(btn.getAttribute('data-jump'));
        render();
      });
    });
    document.getElementById('btn-prev-q').addEventListener('click', function () {
      if (currentIdx > 0) { currentIdx--; render(); }
    });
    document.getElementById('btn-next-q').addEventListener('click', function () {
      if (currentIdx < pool.length - 1) { currentIdx++; render(); }
    });
    const redoBtn = document.getElementById('btn-redo-q');
    if (redoBtn) {
      redoBtn.addEventListener('click', function () {
        delete store.answers[q.id];
        saveStore();
        render();
      });
    }
  }

  function filterPill(val, label) {
    return '<button type="button" class="pill-btn' + (practiceFilter === val ? ' active' : '') + '" data-pfilter="' + val + '">' + label + '</button>';
  }

  function bindPracticeToolbar(app) {
    const sel = document.getElementById('deck-select');
    if (sel) {
      sel.addEventListener('change', function () {
        activeDeckId = Number(sel.value);
        currentIdx = 0;
        render();
      });
    }
    app.querySelectorAll('[data-deck-pill]').forEach(function (b) {
      b.addEventListener('click', function () {
        activeDeckId = Number(b.getAttribute('data-deck-pill'));
        currentIdx = 0;
        render();
      });
    });
    app.querySelectorAll('[data-pfilter]').forEach(function (b) {
      b.addEventListener('click', function () {
        practiceFilter = b.getAttribute('data-pfilter');
        currentIdx = 0;
        render();
      });
    });
    const fcTf = document.getElementById('btn-fc-tf50');
    if (fcTf) fcTf.addEventListener('click', function () { setView('flashcard', { fcSource: 'tf50' }); });
    const clearWrongAns = document.getElementById('btn-clear-wrong-ans');
    if (clearWrongAns) {
      clearWrongAns.addEventListener('click', function () {
        store.wrong.forEach(function (id) { delete store.answers[id]; });
        saveStore();
        currentIdx = 0;
        render();
      });
    }
  }

  // Timed Exam Mode
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function startExam(count, minutes) {
    stopExamTimer();
    const tfTarget = Math.min(Math.round(count * 0.25), 50);
    const mcqTarget = count - tfTarget;
    const mcqs = shuffle(ALL_QUESTIONS.filter(function (q) { return q.type === 'mcq'; })).slice(0, mcqTarget);
    const tfs = shuffle(ALL_QUESTIONS.filter(function (q) { return q.type === 'tf'; })).slice(0, tfTarget);
    const questions = shuffle(mcqs.concat(tfs));

    examState = {
      questions: questions,
      answers: {},
      idx: 0,
      timeLeft: minutes * 60,
      totalSec: minutes * 60,
      submitted: false,
      timerId: null
    };
    examState.timerId = setInterval(function () {
      if (!examState || examState.submitted) return;
      examState.timeLeft--;
      const timerEl = document.getElementById('exam-timer-val');
      if (timerEl) timerEl.textContent = formatTimer(examState.timeLeft);
      if (examState.timeLeft <= 0) {
        submitExam();
      }
    }, 1000);
    view = 'exam';
    render();
  }

  function formatTimer(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function submitExam() {
    if (!examState || examState.submitted) return;
    stopExamTimer();
    examState.submitted = true;
    examState.questions.forEach(function (q) {
      if (examState.answers[q.id] !== undefined) {
        recordAnswer(q, examState.answers[q.id]);
      }
    });
    render();
  }

  function renderExam(app) {
    if (!examState) {
      app.innerHTML =
        '<div class="q-card" style="max-width:680px;margin:16px auto;text-align:center;padding:32px 24px">' +
          '<h2 class="font-serif" style="margin-top:0">Thi thử Bấm giờ Học phần Luật Hình sự 1</h2>' +
          '<p style="color:var(--text-muted);margin-bottom:22px">Đề thi trộn ngẫu nhiên từ ngân hàng 300 câu (gồm cả Trắc nghiệm 4 lựa chọn và Nhận định Đúng/Sai phá bẫy ngôn từ), tự động chấm thang điểm 10 và lưu câu sai vào Sổ tay.</p>' +
          '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-navy" id="ex-30">Đề nhanh: 30 câu (30 phút)</button>' +
            '<button type="button" class="btn btn-gold" id="ex-40">Đề chuẩn: 40 câu (45 phút)</button>' +
            '<button type="button" class="btn" id="ex-50">Đề tổng lực: 50 câu (50 phút)</button>' +
          '</div>' +
        '</div>';
      document.getElementById('ex-30').addEventListener('click', function () { startExam(30, 30); });
      document.getElementById('ex-40').addEventListener('click', function () { startExam(40, 45); });
      document.getElementById('ex-50').addEventListener('click', function () { startExam(50, 50); });
      return;
    }

    const qs = examState.questions;
    if (examState.submitted) {
      let ok = 0;
      qs.forEach(function (q) { if (examState.answers[q.id] === q.ans) ok++; });
      const score10 = ((ok / qs.length) * 10).toFixed(2);
      let reviewHtml = qs.map(function (q, i) {
        const chosen = examState.answers[q.id];
        const isOk = chosen === q.ans;
        const letters = q.type === 'tf' ? ['Đ', 'S'] : ['A', 'B', 'C', 'D'];
        return '<div class="q-card" style="margin-bottom:12px">' +
          '<div class="q-meta"><div class="q-badges">' +
            '<span class="q-badge font-mono">Câu ' + (i + 1) + '</span>' +
            '<span class="q-badge art">' + esc(q.article) + '</span>' +
            '<span class="q-badge" style="background:' + (isOk ? 'var(--emerald-soft);color:var(--emerald)' : 'var(--crimson-soft);color:var(--crimson)') + '">' + (isOk ? 'Đúng' : (chosen === undefined ? 'Bỏ trống' : 'Sai')) + '</span>' +
          '</div></div>' +
          '<p class="q-text" style="font-size:0.96rem">' + esc(q.q) + '</p>' +
          '<p style="font-size:0.88rem;margin:0 0 8px"><strong>Đáp án đúng:</strong> ' + letters[q.ans] + '. ' + esc(q.options[q.ans]) +
            (chosen !== undefined && !isOk ? ' | <strong>Bạn chọn:</strong> ' + letters[chosen] + '. ' + esc(q.options[chosen]) : '') + '</p>' +
          '<div class="explain-box" style="margin-top:8px">' + esc(q.explain) + '</div>' +
        '</div>';
      }).join('');

      app.innerHTML =
        '<div class="hero" style="text-align:center">' +
          '<div class="hero-kicker">KẾT QUẢ BÀI THI THỬ LUẬT HÌNH SỰ 1</div>' +
          '<h1 class="font-mono" style="font-size:2.4rem">' + score10 + ' / 10 điểm</h1>' +
          '<p style="margin:0 auto 16px">Đúng ' + ok + ' / ' + qs.length + ' câu. Toàn bộ câu sai đã được tự động thêm vào Sổ tay câu sai để bạn ôn lại.</p>' +
          '<div class="hero-actions" style="justify-content:center">' +
            '<button type="button" class="btn btn-gold" id="btn-new-exam">Thi đề mới ngẫu nhiên</button>' +
            '<button type="button" class="btn btn-hero-ghost" id="btn-go-wrong">Mở Sổ tay câu sai</button>' +
          '</div>' +
        '</div>' + reviewHtml;
      document.getElementById('btn-new-exam').addEventListener('click', function () { examState = null; render(); });
      document.getElementById('btn-go-wrong').addEventListener('click', function () { setView('wrong', { resetIdx: true }); });
      return;
    }

    const q = qs[examState.idx];
    const chosen = examState.answers[q.id];
    const letters = q.type === 'tf' ? ['Đ', 'S'] : ['A', 'B', 'C', 'D'];
    const answeredCount = Object.keys(examState.answers).length;

    const optsHtml = q.options.map(function (opt, idx) {
      return '<button type="button" class="opt-btn' + (chosen === idx ? ' selected' : '') + '" data-ex-choose="' + idx + '">' +
        '<span class="opt-letter">' + letters[idx] + '</span><span>' + esc(opt) + '</span>' +
      '</button>';
    }).join('');

    const palHtml = qs.map(function (item, i) {
      let cls = 'p-dot';
      if (i === examState.idx) cls += ' current';
      if (examState.answers[item.id] !== undefined) cls += ' done-ans';
      return '<button type="button" class="' + cls + '" data-ex-jump="' + i + '">' + (i + 1) + '</button>';
    }).join('');

    app.innerHTML =
      '<div class="quiz-toolbar">' +
        '<div><strong>Thi thử bấm giờ</strong> · Đã trả lời <span class="font-mono">' + answeredCount + '/' + qs.length + '</span> câu</div>' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<span class="timer-pill font-mono" id="exam-timer-val">' + formatTimer(examState.timeLeft) + '</span>' +
          '<button type="button" class="btn btn-gold btn-sm" id="btn-submit-exam">Nộp bài chấm điểm</button>' +
        '</div>' +
      '</div>' +
      '<div class="quiz-layout">' +
        '<article class="q-card">' +
          '<div class="q-meta"><div class="q-badges">' +
            '<span class="q-badge font-mono">Câu ' + (examState.idx + 1) + ' / ' + qs.length + '</span>' +
            '<span class="q-badge ' + (q.type === 'tf' ? 'tf' : '') + '">' + (q.type === 'tf' ? 'Đúng/Sai' : 'Trắc nghiệm') + '</span>' +
            '<span class="q-badge art">' + esc(q.article) + '</span>' +
          '</div></div>' +
          '<h3 class="q-text">' + esc(q.q) + '</h3>' +
          '<div class="opt-list">' + optsHtml + '</div>' +
          '<div class="q-nav-row">' +
            '<button type="button" class="btn btn-sm" id="btn-ex-prev"' + (examState.idx === 0 ? ' disabled' : '') + '>Câu trước</button>' +
            '<button type="button" class="btn btn-navy btn-sm" id="btn-ex-next"' + (examState.idx >= qs.length - 1 ? ' disabled' : '') + '>Câu tiếp theo</button>' +
          '</div>' +
        '</article>' +
        '<aside class="q-palette">' +
          '<div class="palette-head"><span>Phiếu làm bài</span><span class="font-mono">' + answeredCount + '/' + qs.length + '</span></div>' +
          '<div class="palette-grid">' + palHtml + '</div>' +
        '</aside>' +
      '</div>';

    document.getElementById('btn-submit-exam').addEventListener('click', function () {
      if (confirm('Bạn chắc chắn muốn nộp bài thi thử ngay bây giờ?')) submitExam();
    });
    app.querySelectorAll('[data-ex-choose]').forEach(function (b) {
      b.addEventListener('click', function () {
        examState.answers[q.id] = Number(b.getAttribute('data-ex-choose'));
        render();
      });
    });
    app.querySelectorAll('[data-ex-jump]').forEach(function (b) {
      b.addEventListener('click', function () {
        examState.idx = Number(b.getAttribute('data-ex-jump'));
        render();
      });
    });
    document.getElementById('btn-ex-prev').addEventListener('click', function () { if (examState.idx > 0) { examState.idx--; render(); } });
    document.getElementById('btn-ex-next').addEventListener('click', function () { if (examState.idx < qs.length - 1) { examState.idx++; render(); } });
  }

  // 3D Flashcard Mode
  function getFlashcardPool() {
    if (fcSource === 'all') return ALL_QUESTIONS;
    if (fcSource === 'tf50') return ALL_QUESTIONS.filter(function (q) { return q.type === 'tf'; });
    if (fcSource === 'wrong') return ALL_QUESTIONS.filter(function (q) { return store.wrong.indexOf(q.id) !== -1; });
    const dId = Number(fcSource.replace('deck-', '')) || 1;
    const d = DECKS.find(function (x) { return x.id === dId; }) || DECKS[0];
    return d ? d.questions : [];
  }

  function renderFlashcard(app) {
    const pool = getFlashcardPool();
    if (fcIdx >= pool.length) fcIdx = 0;

    let selOpts = '<option value="all"' + (fcSource === 'all' ? ' selected' : '') + '>Tất cả 300 Thẻ (10 Bộ đề)</option>';
    selOpts += DECKS.map(function (d) {
      return '<option value="deck-' + d.id + '"' + (fcSource === 'deck-' + d.id ? ' selected' : '') + '>' + esc(d.title) + '</option>';
    }).join('');
    selOpts += '<option value="tf50"' + (fcSource === 'tf50' ? ' selected' : '') + '>Bộ 50 Câu Đúng / Sai Phá Bẫy</option>';
    selOpts += '<option value="wrong"' + (fcSource === 'wrong' ? ' selected' : '') + '>Sổ tay Câu sai (' + store.wrong.length + ')</option>';

    if (!pool.length) {
      app.innerHTML =
        '<div class="fc-wrap"><div class="quiz-toolbar"><select id="fc-source-sel" class="btn btn-sm">' + selOpts + '</select></div>' +
        '<div class="q-card" style="text-align:center;padding:36px">Không có thẻ nào trong bộ này. Hãy chọn bộ đề khác.</div></div>';
      document.getElementById('fc-source-sel').addEventListener('change', function (e) {
        fcSource = e.target.value; fcIdx = 0; fcFlipped = false; render();
      });
      return;
    }

    const q = pool[fcIdx];
    const isMastered = store.mastered.indexOf(q.id) !== -1;
    const letters = q.type === 'tf' ? ['ĐÚNG', 'SAI'] : ['A', 'B', 'C', 'D'];

    app.innerHTML =
      '<div class="fc-wrap">' +
        '<div class="quiz-toolbar">' +
          '<select id="fc-source-sel" class="btn btn-sm" style="max-width:440px">' + selOpts + '</select>' +
          '<span class="font-mono" style="font-weight:700">Thẻ ' + (fcIdx + 1) + ' / ' + pool.length + '</span>' +
        '</div>' +
        '<div class="fc-scene" id="fc-scene">' +
          '<div class="fc-card' + (fcFlipped ? ' flipped' : '') + '">' +
            '<div class="fc-face">' +
              '<div class="q-badges">' +
                '<span class="q-badge art">' + esc(q.article) + '</span>' +
                '<span class="q-badge ' + (q.type === 'tf' ? 'tf' : '') + '">' + (q.type === 'tf' ? 'Nhận định Đúng/Sai' : 'Trắc nghiệm') + '</span>' +
                (isMastered ? '<span class="q-badge" style="background:var(--emerald-soft);color:var(--emerald)">Đã thuộc</span>' : '') +
              '</div>' +
              '<div class="fc-front-q">' + esc(q.q) + '</div>' +
              '<div class="fc-hint">Nhấn vào thẻ (hoặc phím Space) để lật xem đáp án và căn cứ pháp lý</div>' +
            '</div>' +
            '<div class="fc-face fc-back">' +
              '<div>' +
                '<div class="fc-back-ans">Đáp án chuẩn: ' + (q.type === 'tf' ? letters[q.ans] : letters[q.ans] + '. ' + esc(q.options[q.ans])) + '</div>' +
                '<div class="fc-back-exp">' + esc(q.explain) + '</div>' +
              '</div>' +
              '<div class="fc-hint">Nhấn Space để lật lại · Phím mũi tên Trái / Phải để chuyển thẻ</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="q-nav-row" style="border-top:none;padding-top:0">' +
          '<button type="button" class="btn btn-sm" id="fc-prev"' + (fcIdx === 0 ? ' disabled' : '') + '>Thẻ trước</button>' +
          '<button type="button" class="btn ' + (isMastered ? '' : 'btn-gold') + ' btn-sm" id="fc-master">' + (isMastered ? 'Bỏ đánh dấu Đã thuộc' : 'Đánh dấu Đã thuộc ✓') + '</button>' +
          '<button type="button" class="btn btn-navy btn-sm" id="fc-next"' + (fcIdx >= pool.length - 1 ? ' disabled' : '') + '>Thẻ tiếp theo</button>' +
        '</div>' +
      '</div>';

    document.getElementById('fc-source-sel').addEventListener('change', function (e) {
      fcSource = e.target.value; fcIdx = 0; fcFlipped = false; render();
    });
    document.getElementById('fc-scene').addEventListener('click', function () { fcFlipped = !fcFlipped; render(); });
    document.getElementById('fc-prev').addEventListener('click', function () { if (fcIdx > 0) { fcIdx--; fcFlipped = false; render(); } });
    document.getElementById('fc-next').addEventListener('click', function () { if (fcIdx < pool.length - 1) { fcIdx++; fcFlipped = false; render(); } });
    document.getElementById('fc-master').addEventListener('click', function () { toggleMastered(q.id); });
  }

  // Reference Tab: 60 Articles + Trap Matrices
  function renderRef(app) {
    const q = refQuery.trim().toLowerCase();
    const filtered = ARTICLES.filter(function (a) {
      if (!q) return true;
      return (a.ch + ' ' + a.art + ' ' + a.name + ' ' + a.key).toLowerCase().indexOf(q) !== -1;
    });

    const rowsHtml = filtered.map(function (a) {
      return '<tr>' +
        '<td style="white-space:nowrap;font-weight:800;color:var(--navy)">' + esc(a.art) + '</td>' +
        '<td style="font-weight:700">' + esc(a.name) + '<div style="font-size:0.75rem;color:var(--text-faint)">' + esc(a.ch) + '</div></td>' +
        '<td>' + esc(a.key) + '</td>' +
      '</tr>';
    }).join('');

    app.innerHTML =
      '<div class="ref-box">' +
        '<h3>Ma trận Phá bẫy Định tội: Điều 134 vs Điều 135, Điều 136 và Điều 137 (Tình huống A đánh B thương tích 65%)</h3>' +
        '<p style="font-size:0.88rem;color:var(--text-muted);margin-top:0">Tình huống mẫu: A ở nhà bị B xông vào cầm dao tấn công, A né được nhát đâm đầu tiên; B lập tức bỏ dao và quay đầu chạy, nhưng A vẫn đuổi theo đánh B gây thương tích 65%. Vì sao định <strong>Điều 134</strong> mà không định 135, 136, 137?</p>' +
        '<div class="table-wrap"><table><thead><tr><th>Điều luật</th><th>Điều kiện pháp lý bắt buộc</th><th>Ngưỡng thương tích</th><th>Lý do áp dụng hoặc loại trừ trong vụ A và B (65%)</th></tr></thead><tbody>' +
          '<tr><td><strong>Điều 134</strong><br/>Cố ý gây thương tích</td><td>Cố ý xâm hại sức khỏe người khác, không thuộc các trường hợp giảm nhẹ đặc biệt</td><td>Từ 11% trở lên (hoặc dưới 11% thuộc điểm a đến k K1)</td><td><strong>ÁP DỤNG (điểm a khoản 3 Điều 134, phạt tù từ 05 năm đến 10 năm)</strong> vì sự tấn công của B đã chấm dứt hoàn toàn (B bỏ dao chạy), A đuổi đánh trả thù gây thương tích 65% (61% trở lên).</td></tr>' +
          '<tr><td><strong>Điều 135</strong><br/>Kích động mạnh</td><td>Nạn nhân có hành vi trái pháp luật nghiêm trọng VÀ đẩy chủ thể vào trạng thái <strong>tinh thần bị kích động mạnh</strong> (mất tự chủ)</td><td>Từ 31% trở lên</td><td><strong>LOẠI TRỪ</strong> nếu A chỉ tức giận bình thường cố tình đuổi đánh trả thù (chưa mất tự chủ). Chỉ xét điểm b khoản 2 Điều 135 nếu có chứng cứ chứng minh A rơi vào trạng thái kích động mạnh mất khả năng tự chủ ngay tức thì.</td></tr>' +
          '<tr><td><strong>Điều 136</strong><br/>Vượt quá PVCD hoặc bắt giữ</td><td>Đang tồn tại hành vi xâm hại (Điều 22) hoặc đang bắt giữ người phạm tội (Điều 24) nhưng chống trả/dùng vũ lực quá mức cần thiết</td><td>Từ 31% trở lên</td><td><strong>LOẠI TRỪ</strong> vì B đã vứt dao và bỏ chạy nên sự tấn công đã chấm dứt, mất cơ sở phòng vệ (phòng vệ quá muộn = không phải phòng vệ). Chỉ xét Điều 136 nếu A đuổi theo nhằm bắt giữ B giao công an nhưng đánh quá tay.</td></tr>' +
          '<tr><td><strong>Điều 137</strong><br/>Khi thi hành công vụ</td><td>Chủ thể đặc biệt là <strong>người đang thi hành công vụ</strong> dùng vũ lực ngoài trường hợp pháp luật cho phép</td><td>Từ 31% trở lên</td><td><strong>LOẠI TRỪ NGAY</strong> vì A là công dân bình thường đang ở nhà, không có tư cách chủ thể đặc biệt đang thi hành công vụ.</td></tr>' +
        '</tbody></table></div>' +
      '</div>' +

      '<div class="ref-box">' +
        '<h3>Đối chiếu nhanh 03 Bẫy Ngôn từ Kinh điển: Điều 27 vs Điều 60, Điều 54 và Điều 55/56</h3>' +
        '<div class="table-wrap"><table><thead><tr><th>Chế định</th><th>Từ khóa sống còn</th><th>Bẫy thi hay sai nhất</th></tr></thead><tbody>' +
          '<tr><td><strong>Điều 27 vs Điều 60</strong></td><td>Điều 27 (Truy cứu) tính theo <strong>đỉnh khung điều luật</strong> (03, 07, 15 năm); Điều 60 (Thi hành án) tính theo <strong>mức án Tòa đã tuyên</strong> (đến 03 năm: 05 năm; trên 03 đến 15 năm: 10 năm; trên 15 đến 30 năm: 15 năm; chung thân/tử hình: 20 năm).</td><td>Nhầm mức án Tòa tuyên 12 năm tù thành thời hiệu thi hành 15 năm (đúng là 10 năm theo điểm b khoản 2 Điều 60). Quên điều kiện "trên 01 năm tù" và "đã có quyết định truy nã" ở khoản 3 Điều 27.</td></tr>' +
          '<tr><td><strong>Điều 54</strong></td><td>Tòa án <strong>CÓ THỂ</strong> (không phải PHẢI) hạ xuống khung liền kề nhẹ hơn khi có ít nhất 02 tình tiết cùng thuộc <strong>khoản 1 Điều 51</strong> (Tự thú là K1; Đầu thú chỉ là K2!).</td><td>Đếm nhầm tình tiết Đầu thú (K2 Điều 51) vào đủ 02 tình tiết K1 Điều 51; hoặc viết Tòa án BẮT BUỘC phải giảm khung.</td></tr>' +
          '<tr><td><strong>Điều 55 và Điều 56</strong></td><td>03 ngày CTKGG = 01 ngày tù; trần tù có thời hạn là <strong>30 năm</strong>; Phạt tiền và Trục xuất không tổng hợp với loại khác. Khoản 1 Điều 56 (tội phạm trước bản án): cộng 02 án rồi TRỪ đã chấp hành; Khoản 2 Điều 56 (tội mới khi đang thụ án): lấy phần CHƯA chấp hành cộng án mới.</td><td>Đổi tiền phạt sang ngày tù (sai!); hoặc lấy mức án cũ trừ đã chấp hành ở khoản 2 Điều 56 giống khoản 1 (sai!).</td></tr>' +
        '</tbody></table></div>' +
      '</div>' +

      '<div class="ref-box">' +
        '<h3>Bảng Tra cứu 60 Điều luật Trọng tâm (Từ Điều 1 đến Điều 60 BLHS 2015 hợp nhất 2025)</h3>' +
        '<input type="search" id="ref-search-input" class="search-bar" value="' + esc(refQuery) + '" placeholder="Gõ số điều hoặc từ khóa: Điều 54, Điều 40, ung thư, truy nã, hỗn hợp, cẩu thả..." />' +
        '<div class="table-wrap"><table><thead><tr><th style="width:92px">Điều</th><th style="width:260px">Tên điều luật</th><th>Từ khóa tư duy IRAC và điểm mới 2025</th></tr></thead><tbody>' +
          (rowsHtml || '<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">Không tìm thấy điều luật phù hợp.</td></tr>') +
        '</tbody></table></div>' +
      '</div>';

    const inp = document.getElementById('ref-search-input');
    inp.addEventListener('input', function () {
      refQuery = inp.value;
      renderRef(app);
      const nextInp = document.getElementById('ref-search-input');
      if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(refQuery.length, refQuery.length); }
    });
  }

  function render() {
    renderTopbar();
    const app = document.getElementById('app');
    if (view === 'home') renderHome(app);
    else if (view === 'practice' || view === 'tf50' || view === 'wrong') renderPractice(app);
    else if (view === 'exam') renderExam(app);
    else if (view === 'flashcard') renderFlashcard(app);
    else if (view === 'ref') renderRef(app);
  }

  // Keyboard shortcuts for Flashcard 3D
  document.addEventListener('keydown', function (e) {
    if (view !== 'flashcard') return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const pool = getFlashcardPool();
    if (!pool.length) return;
    if (e.code === 'Space') {
      e.preventDefault();
      fcFlipped = !fcFlipped;
      render();
    } else if (e.code === 'ArrowRight' && fcIdx < pool.length - 1) {
      fcIdx++; fcFlipped = false; render();
    } else if (e.code === 'ArrowLeft' && fcIdx > 0) {
      fcIdx--; fcFlipped = false; render();
    }
  });

  applyTheme();
  render();
})();
