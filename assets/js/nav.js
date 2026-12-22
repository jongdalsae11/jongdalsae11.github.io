/* ============================================================
   nav.js — 사이드바 트리 · 얇은 헤더 · 모바일 드로어 · 검색(Ctrl+K)
   · 트리의 '글'과 '자료정리집' 하위 항목은 content.js 의
     데이터에서 카테고리를 자동 수집해 만듭니다.
   · 펼침 상태는 저장되어 페이지를 옮겨도 유지됩니다.
     (첫 렌더에는 애니메이션을 끄기 때문에 다시 펼쳐지는 깜빡임 없음)
   ============================================================ */

/* 이름이 두 개입니다.
   SITE_NAME  화면과 RSS 에 보이는 이름. build.mjs 가 이 줄을 읽어 갑니다.
   TAB_NAME   브라우저 탭(<title>)에만 쓰는 이름. 탭을 여러 개 띄워 두면
              누구 사이트인지가 먼저 보이는 편이 낫다고 해서 나눴습니다.  */
var SITE_NAME = 'Jongdalsae';
var TAB_NAME = 'Songhyun An';

/* ∀N — 성 «AN» 을 LEAN 로고(L∃∀N)처럼 쓴 것. A 를 뒤집으면 «모든» 기호입니다.
   처음에는 컴퓨터 모던으로 «AN» 을 그렸는데 그냥 머리글자로만 보였습니다.
   AHN 도 그려 봤지만 탭 아이콘 크기에서 세 글자가 뭉갰습니다.
   ∀ 의 팔 끝은 N 의 왼쪽 위 모서리에 붙입니다. LEAN 로고가 그렇게 이어져
   있고, 띄워 두면 글자 두 개를 나란히 적은 것처럼 보였습니다.
   획은 위아래로 10 씩 넘겨 긋고 viewBox 로 잘라 냅니다. 딱 맞춰 그으면
   비스듬한 획의 끝이 삐뚤게 남고, 세 획이 모이는 모서리가 가시처럼 솟습니다.
   글꼴이 아니라 획으로 그린 이유: ∀ 는 글꼴마다 굵기가 제각각이라 N 과
   맞지 않고, 글꼴이 늦게 오면 모양이 바뀝니다.
   assets/favicon.svg 도 같은 획이니 바꿀 때는 둘을 같이 바꿀 것.        */
var SITE_MARK = '<svg class="site-mark" viewBox="-3.9 0 171.4 100" aria-hidden="true">' +
  '<path d="M-4.8 -10L44 92L92.8 -10M22 46H66M88 -10V110M80.4 -10L171.6 110M164 110V-10"/></svg>';

(function () {
  /* 시뮬레이션이 글 안에 끼워진 상태(?embed=1)면 껍데기를 그리지 않습니다.
     좁은 액자 안에 사이드바와 헤더가 또 들어가면 안 되니까요.        */
  if (window.EMBED) return;

  var ROOT = window.ROOT || '.';
  var S = window.SITE || { posts: [], library: [], labels: {} };
  var here = (location.pathname.split('/').pop() || 'index.html');
  var LS_KEY = 'tree-open';

  function label(id) { return (S.labels && S.labels[id]) || id; }

  /* 지금 열려 있는 글 (posts/파일명.html 로 접속한 경우) */
  var currentPost = (S.posts || []).filter(function (p) { return p.file === here; })[0];

  var NODES = [
    { label: '홈',            href: 'index.html' },
    { label: '이력',          href: 'about.html' },
    { label: '연구·프로젝트', href: 'research.html', count: (S.research || []).length },
    { key: 'posts',   label: '글',        base: 'posts.html',
      tree: window.U.catTree(S.posts), total: (S.posts || []).length },
    { label: '글 지도',       href: 'graph.html' },
    { label: '시뮬레이션',    href: 'sims.html' },
    { label: '문제 아카이브', href: 'archive.html', count: (S.problems || []).length },
    { key: 'library', label: '자료정리집', base: 'library.html',
      tree: window.U.catTree(S.library), total: (S.library || []).length },
    { label: '연락처',        href: 'contact.html' }
  ].filter(function (n) {
    /* 항목이 0개인 갈래는 숨깁니다. 눌러 보면 «아직 없습니다» 뿐인 페이지가
       메뉴에 있으면 공사 중인 사이트처럼 보여서. 첫 항목을 올리면 저절로 생깁니다.
       지금 그 페이지에 와 있으면(주소로 직접 왔거나 작성 도구에서 넘어왔을 때)
       어디에 있는지는 보여야 하니 남깁니다.                                   */
    return n.count !== 0 || fileOf(n.href) === here;
  });

  function fileOf(href) { return (href || '').split('#')[0].split('/').pop() || 'index.html'; }
  function hashOf(href) { var i = (href || '').indexOf('#'); return i < 0 ? '' : href.slice(i); }
  function isActive(href) {
    if (fileOf(href) !== here) return false;
    var h = hashOf(href);
    return h ? h === (location.hash || '') : true;
  }

  /* 저장된 펼침 상태 */
  var openSet = {};
  try { (JSON.parse(localStorage.getItem(LS_KEY)) || []).forEach(function (k) { openSet[k] = true; }); }
  catch (e) {}

  /* 읽고 있는 글이 속한 분류 사슬은 항상 펼쳐 둠 */
  var openChain = {};
  if (currentPost) {
    window.U.catChain(currentPost.category).forEach(function (c) { openChain['posts:' + c] = true; });
  }
  /* 주소 해시가 가리키는 분류의 조상들도 펼침 */
  (function () {
    var h = decodeURIComponent((location.hash || '').slice(1));
    if (!h || h.indexOf('tag=') === 0) return;
    var pfx = here === 'library.html' ? 'library:' : 'posts:';
    var hit = (S.library || []).filter(function (r) { return r.ref === h; })[0];
    window.U.catChain(hit ? hit.category : h).forEach(function (c) { openChain[pfx + c] = true; });
  })();

  /* ── 분류 트리를 재귀적으로 그리기 ────────────────── */
  function renderCats(nodes, base, keyPrefix, depth) {
    return nodes.map(function (n) {
      var href = ROOT + '/' + base + '#' + encodeURIComponent(n.id);
      var key = keyPrefix + ':' + n.id;
      var hasKids = n.children && n.children.length;
      var isHere = currentPost && base === 'posts.html' &&
                   currentPost.category === n.id;
      var active = isActive(base + '#' + n.id) || isHere;
      var open = !!(openChain[key] || openSet[key]);

      var row = '<div class="tree-row"' + window.U.catVar(n.id) + '>' +
        (hasKids
          ? '<button type="button" class="caret-btn" data-key="' + key +
            '" aria-expanded="' + open + '" aria-label="' + n.label + ' 펼치기">▸</button>'
          : '<span class="caret-sp"></span>') +
        '<a class="plain tree-link' + (active ? ' active' : '') + '" href="' + href + '">' +
          '<span class="cat-dot"></span>' + n.label + '</a>' +
        '<span class="count">' + n.count + '</span>' +
      '</div>';

      var kids = hasKids
        ? '<ul class="branch" data-branch="' + key + '">' +
            renderCats(n.children, base, keyPrefix, depth + 1) + '</ul>'
        : '';

      /* 읽고 있는 글은 자기 분류 바로 아래에 표시 */
      var cur = isHere
        ? '<ul class="leaf"><li><span class="node-current" title="' +
          currentPost.title.replace(/"/g, '&quot;') + '">' + currentPost.title +
          '</span></li></ul>'
        : '';

      return '<li>' + row + kids + cur + '</li>';
    }).join('');
  }

  /* 영문 부제(SKYLARK ARCHIVE)는 걷었습니다 — 한국어 사이트에 붙은 영문
     대문자 눈썹이 «흔한 템플릿» 인상을 만든다는 말을 들어서 (5단계).
     «새로 쓰기» 는 손님에게 필요 없는 단추라 트리 맨 아래로 내렸습니다. */
  var html = '<div class="site-id"><a class="plain" href="' + ROOT + '/index.html">' +
             SITE_MARK + '<span class="site-name">' + SITE_NAME + '</span></a></div>' +
             '<button class="nav-search" type="button" id="open-search">' +
             '<span>검색</span><kbd>Ctrl K</kbd></button>' +
             '<ul class="tree">';

  NODES.forEach(function (n) {
    if (n.tree) {
      var key = n.key;
      /* !! 로 꼭 참/거짓으로 바꿔 둡니다. currentPost 는 글 객체라
         그대로 두면 아래 aria-expanded 에 "[object Object]" 가 들어가고,
         'true' 와 비교하는 펼침 처리가 실패해서 글을 읽는 중에도
         «글» 갈래가 접혀 있었습니다.                                 */
      var hasHere = here === fileOf(n.base) ||
                    !!(n.key === 'posts' && currentPost);
      var open = hasHere || !!openSet[key];
      html += '<li class="tree-group">' +
        '<div class="tree-row tree-row--top">' +
          '<button type="button" class="caret-btn" data-key="' + key +
            '" aria-expanded="' + open + '" aria-label="' + n.label + ' 펼치기">▸</button>' +
          '<a class="plain tree-link' +
            (here === fileOf(n.base) && !location.hash ? ' active' : '') +
            '" href="' + ROOT + '/' + n.base + '">' + n.label + '</a>' +
          '<span class="count">' + n.total + '</span>' +
        '</div>' +
        '<ul class="branch" data-branch="' + key + '">' +
          renderCats(n.tree, n.base, n.key, 1) +
        '</ul></li>';
    } else {
      html += '<li><div class="tree-row"><span class="caret-sp"></span>' +
        '<a class="plain tree-link' + (isActive(n.href) ? ' active' : '') +
        '" href="' + ROOT + '/' + n.href + '">' + n.label + '</a></div></li>';
    }
  });
  html += '</ul>' +
    '<a class="nav-new plain" href="' + ROOT + '/write.html">새로 쓰기</a>';

  var crumb = document.body.getAttribute('data-crumb') || '';

  document.body.insertAdjacentHTML('afterbegin',
    '<a class="skip-link" href="#main">본문 바로가기</a>' +
    '<header class="topbar">' +
      '<button class="nav-toggle" type="button" aria-label="메뉴 여닫기" title="메뉴 여닫기 (Ctrl+\\)">' +
        '<i></i><i></i><i></i></button>' +
      '<span class="crumb">' + crumb + '</span>' +
      /* 글자 크기 «가 가 가» 와 밝게/먹 전환.
         누르는 일은 둘 다 theme.js 가 문서 전체에서 받아 줍니다 */
      '<span class="size-pick" role="group" aria-label="글자 크기">' +
        '<button type="button" data-size-set="s" title="글자 작게" aria-label="글자 작게">가</button>' +
        '<button type="button" data-size-set="m" title="글자 보통" aria-label="글자 보통">가</button>' +
        '<button type="button" data-size-set="l" title="글자 크게" aria-label="글자 크게">가</button>' +
      '</span>' +
      '<button class="theme-toggle" type="button" data-theme-toggle></button></header>' +
    '<aside class="sidebar tree-noanim"><nav aria-label="사이트 메뉴">' + html + '</nav></aside>' +
    '<div class="nav-backdrop"></div>');

  /* 단추 글자(«밝게» / «먹») 는 theme.js 가 지금 상태를 보고 채웁니다 */
  var themeBtn = document.querySelector('.topbar .theme-toggle');
  if (themeBtn && window.THEME) window.THEME.paint(themeBtn);
  if (window.THEME && window.THEME.paintSize) window.THEME.paintSize();

  var sidebar = document.querySelector('.sidebar');

  /* ── 아코디언 (중첩 지원) ──────────────────────────
     하위를 펼치면 조상들의 높이도 다시 계산해야 잘리지 않습니다. */
  /* 분류 id 에 / 와 : 가 들어가므로 선택자 문자열 대신 값 비교로 찾습니다
     (CSS.escape 에 의존하지 않아 어느 환경에서나 안전)              */
  var caretBtns = Array.prototype.slice.call(sidebar.querySelectorAll('.caret-btn'));
  function btnForKey(key) {
    for (var i = 0; i < caretBtns.length; i++) {
      if (caretBtns[i].getAttribute('data-key') === key) return caretBtns[i];
    }
    return null;
  }
  function isOpen(b) {
    var btn = btnForKey(b.getAttribute('data-branch'));
    return !!btn && btn.getAttribute('aria-expanded') === 'true';
  }

  /* 펼쳐진 가지는 max-height 를 none 으로 둡니다.
     고정 px 로 두면 그 안의 하위를 펼쳤을 때 잘려서 아래 항목이
     사라져 보이는 문제가 생깁니다.                              */
  function settle(b) {
    b.style.maxHeight = isOpen(b) ? 'none' : '0px';
  }
  function refreshHeights() {
    Array.prototype.slice.call(sidebar.querySelectorAll('.branch')).forEach(settle);
  }

  /* 애니메이션을 곁들여 여닫기 (none ↔ 0 은 전환이 안 되므로
     실제 높이를 한 번 거쳐 갑니다)                              */
  function animate(b, open) {
    if (open) {
      b.style.maxHeight = b.scrollHeight + 'px';
      var done = function (e) {
        if (e && e.propertyName !== 'max-height') return;
        b.removeEventListener('transitionend', done);
        if (isOpen(b)) b.style.maxHeight = 'none';   /* 하위 확장 대비 */
      };
      b.addEventListener('transitionend', done);
      setTimeout(done, 400);                          /* 전환 이벤트 누락 대비 */
    } else {
      b.style.maxHeight = b.scrollHeight + 'px';      /* none → 실제 높이 */
      requestAnimationFrame(function () { b.style.maxHeight = '0px'; });
    }
    /* 조상들은 이미 none 이므로 잘리지 않습니다 */
  }

  function saveOpen() {
    var keys = [];
    caretBtns.forEach(function (x) {
      if (x.getAttribute('aria-expanded') === 'true') keys.push(x.getAttribute('data-key'));
    });
    try { localStorage.setItem(LS_KEY, JSON.stringify(keys)); } catch (e) {}
  }
  caretBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open);
      var b = null;
      sidebar.querySelectorAll('.branch').forEach(function (x) {
        if (x.getAttribute('data-branch') === btn.getAttribute('data-key')) b = x;
      });
      if (b) animate(b, open);
      saveOpen();
    });
  });
  refreshHeights();
  /* 다음 프레임부터 전환 애니메이션 활성화 */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { sidebar.classList.remove('tree-noanim'); });
  });

  /* 해시가 바뀌면(같은 페이지 내 카테고리 이동) 활성 표시만 갱신 */
  window.addEventListener('hashchange', function () {
    sidebar.querySelectorAll('.tree a.tree-link').forEach(function (a) {
      var href = decodeURIComponent(a.getAttribute('href').replace(ROOT + '/', ''));
      a.classList.toggle('active', isActive(href));
    });
  });

  /* ── 모바일 드로어 ─────────────────────────────────
     열림/닫힘을 한 곳에서 관리하고, 열릴 때 접힌 가지의
     높이를 다시 재서 내용이 잘리지 않게 합니다.          */
  var NARROW = window.matchMedia('(max-width: 920px)');

  /* ── 트리 접기 (데스크톱) — 상태 기억, 글쓰기 페이지는 기본 접힘 ── */
  (function () {
    var btn = document.querySelector('.nav-toggle');
    if (!btn) return;
    var KEY = 'nav-off';
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (err) {}
    var off = saved === null
      ? document.body.classList.contains('page-write')   /* 글쓰기는 처음부터 넓게 */
      : saved === '1';
    function apply() {
      document.body.classList.toggle('nav-off', off);
      btn.setAttribute('aria-expanded', String(!off));
      window.dispatchEvent(new Event('resize'));         /* 폭에 반응하는 것들 갱신 */
    }
    apply();
    function flip() {
      off = !off;
      try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (err) {}
      apply();
    }
    /* 좁은 화면에서는 같은 단추가 드로어를 엽니다 — 접기는 거기서 뜻이 없습니다 */
    btn.addEventListener('click', function () {
      if (NARROW.matches) setDrawer(!document.body.classList.contains('nav-open'));
      else flip();
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); flip(); }
    });
  }());

  var menuBtn = document.querySelector('.nav-toggle');
  var backdrop = document.querySelector('.nav-backdrop');

  function setDrawer(open) {
    document.body.classList.toggle('nav-open', open);
    if (NARROW.matches) menuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      /* 화면 밖에 있는 동안 계산된 높이가 어긋났을 수 있으므로 갱신 */
      refreshHeights();
      var first = sidebar.querySelector('.tree-link');
      if (first) first.focus({ preventScroll: true });
    }
  }
  if (NARROW.matches) menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-controls', 'site-nav');
  sidebar.querySelector('nav').id = 'site-nav';

  backdrop.addEventListener('click', function () { setDrawer(false); });
  sidebar.addEventListener('click', function (e) {
    if (e.target.closest('a')) setDrawer(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('nav-open')) setDrawer(false);
  });
  /* 왼쪽으로 쓸어 넘기면 닫기 */
  var tx = null;
  sidebar.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  sidebar.addEventListener('touchmove', function (e) {
    if (tx !== null && tx - e.touches[0].clientX > 55) { setDrawer(false); tx = null; }
  }, { passive: true });
  /* 화면이 넓어지면 드로어 상태 해제 */
  window.addEventListener('resize', function () {
    if (window.innerWidth > 920) setDrawer(false);
  });

  /* 스크롤하면 상단 헤더 숨김 (모바일 개방감) */
  var lastY = 0;
  window.addEventListener('scroll', function () {
    var y = window.scrollY;
    document.body.classList.toggle('hide-topbar', y > 80 && y > lastY);
    lastY = y;
  }, { passive: true });

  /* 표가 좁은 화면에서 화면을 밀어내지 않도록 스크롤 래퍼로 감쌈 */
  document.querySelectorAll('main table').forEach(function (t) {
    if (t.parentNode.classList.contains('table-scroll')) return;
    var wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    t.parentNode.insertBefore(wrap, t);
    wrap.appendChild(t);
  });

  /* 분류별 색 변수 주입 + content.js 실수 점검 */
  if (window.U) {
    window.U.applyTheme();
    window.U.validate();
  }

  /* ── 검색 (Ctrl+K) ─────────────────────────────── */
  var index = []
    .concat((S.posts || []).map(function (p) {
      return { t: p.title, s: '글 · ' + window.U.catPath(p.category),
               tags: p.tags || [], href: ROOT + '/posts/' + p.file };
    }))
    .concat((S.library || []).map(function (r) {
      return { t: r.title, s: '자료 · ' + window.U.catPath(r.category) + ' · ' + r.ref,
               tags: r.tags || [], href: ROOT + '/library.html#' + encodeURIComponent(r.category) };
    }))
    .concat((S.sims || []).map(function (r) {
      return { t: r.title, s: '시뮬레이션 · ' + r.ref,
               tags: r.tags || [], href: ROOT + '/sims/' + r.file };
    }))
    .concat((S.problems || []).map(function (p) {
      return { t: p.title, s: '문제', tags: p.tags || [], href: ROOT + '/archive.html' };
    }))
    .concat((S.research || []).map(function (r) {
      return { t: r.title, s: '연구', tags: r.tags || [], href: ROOT + '/research.html' };
    }));

  document.body.insertAdjacentHTML('beforeend',
    '<div class="search-modal" id="search-modal" hidden>' +
      '<div class="search-box">' +
        '<input type="text" id="search-input" placeholder="제목 · 태그 · 본문 검색" autocomplete="off">' +
        '<ul class="search-results" id="search-results"></ul>' +
      '</div></div>');

  var modal = document.getElementById('search-modal');
  var input = document.getElementById('search-input');
  var results = document.getElementById('search-results');

  /* ── 본문 검색 ─────────────────────────────────────
     본문 글자는 build.mjs 가 assets/data/search.js 로 모아 둡니다. 모든
     페이지에서 받으면 무거우므로 검색창을 처음 열 때 한 번만 가져옵니다.
     못 받아와도 제목·태그 검색은 그대로 됩니다.

     본문에서 찾은 것은 제목으로 찾은 것 «아래» 에 따로, 다섯 개까지만
     둡니다. 한데 섞으면 흔한 낱말 하나에 모든 글이 떠서, 찾던 제목이
     오히려 안 보입니다.                                              */
  var bodies = null, asked = false;
  function loadBodies() {
    if (asked) return;
    asked = true;
    var sc = document.createElement('script');
    sc.src = ROOT + '/assets/data/search.js';
    sc.onload = function () {
      bodies = window.SEARCH || {};
      if (!modal.hidden && input.value.trim()) render(input.value);
    };
    sc.onerror = function () { asked = false; };
    document.head.appendChild(sc);
  }
  function bodyHits(s, shown) {
    if (!bodies || s.length < 2) return [];
    var out = [];
    window.U.sortedPosts().forEach(function (p) {
      var href = ROOT + '/posts/' + p.file, text = bodies[p.file] || '';
      var at = text.toLowerCase().indexOf(s);
      if (at < 0 || out.length >= 5) return;
      if (shown.some(function (it) { return it.href === href; })) return;
      var from = Math.max(0, at - 24), word = text.slice(at, at + s.length);
      out.push({
        t: p.title,
        /* 글을 열면 그 낱말로 바로 내려갑니다 (지원하지 않는 브라우저는 글 맨 위).
           '-' 는 이 문법에서 구분자라 따로 감춥니다.                        */
        href: href + '#:~:text=' + encodeURIComponent(word).replace(/-/g, '%2D'),
        snip: (from ? '…' : '') + window.U.esc(text.slice(from, at)) +
              '<b>' + window.U.esc(word) + '</b>' +
              window.U.esc(text.slice(at + s.length, at + s.length + 60)) + '…'
      });
    });
    return out;
  }

  var cursor = -1;
  function render(q) {
    var s = q.trim().toLowerCase();
    var hits = !s ? index.slice(0, 8) : index.filter(function (it) {
      /* 한글 그대로도, 영문 자판 상태로 친 것도 찾습니다 */
      return window.U.matches(it.t + ' ' + it.s + ' ' + it.tags.join(' '), s);
    }).slice(0, 12);
    var deep = bodyHits(s, hits);
    results.innerHTML = hits.length || deep.length
      ? hits.map(function (it) {
          return '<li><a class="plain" href="' + it.href + '"><span class="sr-t">' + window.U.mathify(it.t) +
                 '</span><span class="sr-s">' + it.s + '</span></a></li>';
        }).join('') +
        (deep.length ? '<li class="sr-head">본문에서</li>' : '') +
        deep.map(function (it) {
          return '<li><a class="plain sr-deep" href="' + it.href + '"><span class="sr-t">' +
                 window.U.mathify(it.t) + '</span><span class="sr-snip">' + it.snip + '</span></a></li>';
        }).join('')
      : '<li class="sr-empty">결과 없음</li>';
    cursor = -1;
    move(1);   /* 첫 항목을 미리 선택해 엔터로 바로 이동 가능 */
  }

  /* 위/아래 키로 선택 이동 */
  function move(delta) {
    var items = results.querySelectorAll('li a');
    if (!items.length) return;
    cursor = (cursor + delta + items.length) % items.length;
    items.forEach(function (a, i) { a.classList.toggle('on', i === cursor); });
    var cur = items[cursor];
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function openSearch() {
    modal.hidden = false; input.value = ''; render(''); input.focus();
    loadBodies();
  }
  function closeSearch() { modal.hidden = true; }

  document.getElementById('open-search').addEventListener('click', openSearch);
  input.addEventListener('input', function () { render(input.value); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      var cur = results.querySelectorAll('li a')[cursor];
      if (cur) { e.preventDefault(); location.href = cur.getAttribute('href'); }
    }
  });
  modal.addEventListener('click', function (e) { if (e.target === modal) closeSearch(); });
  /* 글을 쓰는 중에는 Ctrl+K 를 편집기(링크 삽입)에 양보합니다 */
  function inEditor(el) {
    return !!el && (el.tagName === 'TEXTAREA' ||
                    (el.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(el.type)) ||
                    el.isContentEditable);
  }
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (inEditor(document.activeElement) && document.activeElement !== input) return;
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape' && !modal.hidden) closeSearch();
  });
})();
