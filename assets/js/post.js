/* ============================================================
   post.js — 글 읽기 페이지
   1) 여백주석: 넓은 화면 → 우측 여백 / 좁은 화면 → 마우스면 번호 옆 쪽지, 손가락이면 바텀 시트
   2) {{Ref-xx}} 인용 → 자료정리집 정보 자동 삽입
   3) 백링크 두 목록 + 인용 관계 그래프를 content.js 에서 자동 생성
   4) 읽는 시간 · 이전/다음 글 이동
   5) 본문 드래그 → 부분 코멘트 (GitHub 이슈로 전달)
   ============================================================ */

document.addEventListener('DOMContentLoaded', function () {
  var body = document.querySelector('.post-body');
  if (!body) return;

  var U = window.U;
  var S = window.SITE || {};
  var ROOT = window.ROOT || '.';
  var marginCol = document.querySelector('.margin-col');
  var here = location.pathname.split('/').pop();
  var me = U.postByFile(here);

  /* ── 2. 인용 마크 → 자료 정보를 여백주석으로 ────── */
  body.querySelectorAll('.cite[data-ref]').forEach(function (mark) {
    var id = mark.getAttribute('data-ref');
    var r = U.refById(id);
    var note = document.createElement('span');
    note.className = 'sidenote sidenote--ref';

    if (r) {
      note.innerHTML = '<span class="sn-cite">[' + U.esc(r.ref) + ']</span> ' + U.esc(r.title) +
        (r.author ? ' · ' + U.esc(r.author) : '') + (r.year ? ' (' + r.year + ')' : '') +
        ' <a href="' + ROOT + '/library.html#' + encodeURIComponent(r.ref) + '">자료정리집에서 보기</a>' +
        (U.real(r.url)
          ? ' · <a href="' + r.url + '"' +
            (/^https?:/.test(r.url) ? ' target="_blank" rel="noopener"' : '') + '>원문</a>'
          : '');
    } else {
      note.innerHTML = '<span class="sn-cite">[' + U.esc(id) + ']</span> ' +
        '자료정리집에 등록되지 않은 인용입니다. content.js 의 library 를 확인하세요.';
    }
    mark.parentNode.insertBefore(note, mark.nextSibling);
    mark.remove();
  });

  /* ── 3. 시뮬레이션 인용 → 액자·링크로 살리기 ────── */
  U.simFrames(body);

  /* ── 4. 읽는 시간 (한국어 분당 500자 기준) ──────── */
  /* 수식은 세 벌로 들어 있어 글자 수가 부풀려집니다 — 빼고 셉니다 */
  var plain = body.cloneNode(true);
  plain.querySelectorAll('.katex, .katex-display').forEach(function (x) { x.remove(); });
  var chars = plain.textContent.replace(/\s+/g, '').length;
  var mins = Math.max(1, Math.round(chars / 500));
  var metaBar = document.querySelector('.post-meta');
  if (metaBar && !metaBar.querySelector('.read-time')) {
    var rt = document.createElement('span');
    rt.className = 'read-time';
    rt.textContent = '읽는 데 약 ' + mins + '분';
    metaBar.appendChild(rt);
  }

  /* 이 글을 작성 도구로 열어 고치는 링크 */
  if (metaBar && !metaBar.querySelector('.edit-link')) {
    var file = location.pathname.split('/').pop();
    if (file) {
      var el = document.createElement('a');
      el.className = 'edit-link plain';
      el.href = (window.ROOT || '.') + '/write.html?edit=' + encodeURIComponent(file);
      el.textContent = '고치기';
      el.title = '작성 도구에서 이 글을 불러옵니다';
      metaBar.appendChild(el);
    }
  }

  /* ── 목차 — 소제목이 3개 이상일 때만 ──────────────
     KaTeX 는 수식 하나를 세 벌(MathML · TeX 원문 · 화면 표시용)로 담습니다.
     그래서 textContent 로 글자를 뽑으면 $(a_n)$ 이 "(an)(a_n)(an)" 처럼
     세 번 나옵니다. 목차에는 이미 렌더된 내용을 그대로 옮기고(innerHTML),
     id 를 만들 때만 수식을 통째로 빼낸 글자를 씁니다.                */
  function headText(h) {
    var c = h.cloneNode(true);
    c.querySelectorAll('.katex, .katex-display').forEach(function (x) { x.remove(); });
    return c.textContent.replace(/\s+/g, ' ').trim();
  }

  var heads = Array.prototype.slice.call(body.querySelectorAll('h2, h3'));
  if (heads.length >= 3) {
    heads.forEach(function (h, i) {
      if (!h.id) h.id = 'h-' + (i + 1) + '-' + U.slug(headText(h)).slice(0, 24);
    });
    /* ── 길이에 따라 줄이기 — 펼쳤을 때의 «줄 수» 로 셉니다 ──
       · 대주제 + 소주제가 7줄 이하      → 전부 보임
       · 넘으면                          → 대주제만 (끝에 «소주제까지 보기»)
       · 대주제만으로도 7개를 넘으면     → 접힌 한 줄로 시작
       「글 쓰는 법」처럼 소제목이 20개 넘는 글은 목차가 첫 화면을
       통째로 덮어서, 본문이 어디서 시작하는지 보이지 않았습니다.
       h2 없이 h3 만 쓴 글이면 h3 가 곧 대주제입니다.                    */
    var TOC_MAX = 7;
    var hasH2 = heads.some(function (h) { return h.tagName === 'H2'; });
    var topTag = hasH2 ? 'H2' : 'H3';
    var tops = heads.filter(function (h) { return h.tagName === topTag; });
    var topsOnly = heads.length > TOC_MAX && tops.length < heads.length;
    var closed = heads.length > TOC_MAX && tops.length > TOC_MAX;

    /* 소주제마다 «어느 대주제 아래인가» — 소주제를 숨겼을 때
       지금 읽는 위치를 그 대주제에 표시하려고 기억해 둡니다. */
    var parentOf = {}, lastTop = null;
    heads.forEach(function (h) {
      if (h.tagName === topTag) lastTop = h.id;
      else parentOf[h.id] = lastTop;
    });

    var toc = document.createElement('details');
    toc.className = 'toc' + (topsOnly ? ' toc--tops' : '');
    toc.open = !closed;
    toc.innerHTML =
      '<summary><span class="toc-lab">목차</span>' +
        '<span class="toc-n">대주제 ' + tops.length + '개</span></summary>' +
      '<ol>' + heads.map(function (h) {
        return '<li class="lv-' + (h.tagName === topTag ? 'top' : 'sub') + '">' +
          /* plain — 본문 링크 규칙(main a:not(.plain))의 밑줄·색에서 빠지게 */
          '<a class="plain" href="#' + h.id + '">' + h.innerHTML + '</a></li>';
      }).join('') + '</ol>' +
      (topsOnly ? '<button type="button" class="toc-more">소주제까지 보기</button>' : '');
    body.parentNode.insertBefore(toc, body);

    var more = toc.querySelector('.toc-more');
    if (more) more.addEventListener('click', function () {
      var hide = toc.classList.toggle('toc--tops');
      more.textContent = hide ? '소주제까지 보기' : '대주제만 보기';
      mark(lastSeen);   /* 숨김이 바뀌었으니 표시할 줄도 다시 고릅니다 */
    });

    /* 목차를 만든 시점에 KaTeX 가 아직 안 왔다면 $…$ 가 그대로 들어옵니다.
       그때는 목차에 대고 한 번 더 렌더합니다. */
    if (window.renderMathInElement && /\$/.test(toc.textContent)) {
      window.renderMathInElement(toc, {
        delimiters: [{ left: '$$', right: '$$', display: false },
                     { left: '$', right: '$', display: false }],
        throwOnError: false
      });
    }

    /* 현재 읽는 위치 표시 (지원하지 않는 브라우저에서는 목차만 표시) */
    var links = {}, lastSeen = null;
    toc.querySelectorAll('a').forEach(function (a) {
      links[a.getAttribute('href').slice(1)] = a;
    });
    /* 블록 안 함수 선언은 ES5 에서 표준이 아니라 함수 식으로 둡니다 */
    var mark = function (id) {
      if (!id) return;
      lastSeen = id;
      toc.querySelectorAll('a.on').forEach(function (a) { a.classList.remove('on'); });
      /* 소주제가 숨어 있으면 그 소주제가 속한 대주제에 표시합니다 */
      if (parentOf[id] && toc.classList.contains('toc--tops')) id = parentOf[id];
      var a = links[id];
      if (a) a.classList.add('on');
    };
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) mark(en.target.id);
        });
      }, { rootMargin: '-70px 0px -75% 0px' });
      heads.forEach(function (h) { io.observe(h); });
    }
  }

  /* ── 3. 백링크 + 인용 그래프 자동 생성 ──────────── */
  var section = document.querySelector('.backlinks');
  if (section && me) {
    var cites = (me.links || []).map(U.postByFile).filter(Boolean);
    var citedBy = (S.posts || []).filter(function (p) {
      return (p.links || []).indexOf(here) >= 0;
    });

    function listOf(head, items) {
      if (!items.length) return '';
      return '<h2>' + head + '</h2><ul class="bl-list">' + items.map(function (p) {
        return '<li><a href="./' + p.file + '">' + U.mathify(p.title) + '</a>' +
          '<span class="bl-why">' + U.label(p.category) + ' · ' + U.dot(p.date) +
          (p.summary ? ' — ' + U.esc(p.summary) : '') + '</span></li>';
      }).join('') + '</ul>';
    }

    /* 없는 쪽은 제목째 그리지 않습니다. 예전에는 «다른 글의 links 에 이 파일을
       넣으면 나타납니다» 라고 적어 두었는데, 읽는 사람이 볼 말이 아닙니다. */
    if (!cites.length && !citedBy.length) {
      section.remove();
    } else {
      section.innerHTML =
        listOf('이 글이 인용한 글', cites) +
        listOf('이 글을 인용한 글', citedBy) +
        '<div class="cite-map"><h2>인용 관계</h2><div class="cite-graph" id="cite-graph"></div></div>';
    }

    /* 미니 그래프 */
    var g = document.getElementById('cite-graph');
    if (g) {
      var W = 640, rowH = 40;
      var H = Math.max(cites.length, citedBy.length, 1) * rowH + 50;
      var midY = H / 2;

      function node(x, y, text, isMe, anchor, href) {
        var cls = isMe ? 'cg-node cg-node--me' : 'cg-node';
        var lcls = isMe ? 'cg-label cg-label--me' : 'cg-label';
        var short = text.length > 16 ? text.slice(0, 15) + '…' : text;
        var tx = anchor === 'end' ? x - 12 : (anchor === 'start' ? x + 12 : x);
        var ty = anchor === 'middle' ? y - 14 : y + 4;
        var shape = '<circle class="' + cls + '" cx="' + x + '" cy="' + y + '" r="7"/>' +
          '<text class="' + lcls + '" x="' + tx + '" y="' + ty +
          '" text-anchor="' + anchor + '">' + U.esc(short) + '</text>';
        return href
          ? '<a href="' + href + '"><title>' + U.esc(text) + '</title>' + shape + '</a>'
          : shape;
      }

      var edges = '', nds = '';
      cites.forEach(function (p, i) {
        var y = 40 + i * rowH;
        edges += '<path class="cg-edge" fill="none" d="M' + (W / 2 - 8) + ',' + midY +
                 ' C' + (W / 2 - 90) + ',' + midY + ' 200,' + y + ' 128,' + y + '"/>';
        nds += node(120, y, U.mathPlain(p.title), false, 'end', './' + p.file);
      });
      citedBy.forEach(function (p, i) {
        var y = 40 + i * rowH;
        edges += '<path class="cg-edge" fill="none" d="M' + (W / 2 + 8) + ',' + midY +
                 ' C' + (W / 2 + 90) + ',' + midY + ' ' + (W - 200) + ',' + y +
                 ' ' + (W - 128) + ',' + y + '"/>';
        nds += node(W - 120, y, U.mathPlain(p.title), false, 'start', './' + p.file);
      });
      nds += node(W / 2, midY, U.mathPlain(me.title), true, 'middle', null);

      g.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" ' +
                    'role="img" aria-label="인용 관계 그래프">' + edges + nds + '</svg>';
    }
  }

  /* ── 4. 이전 / 다음 글 — 내가 정한 «흐름» 순서로 ──────
     예전에는 같은 분류 안에서 날짜순으로 이었습니다. 그러면 논리적으로
     먼저 읽어야 할 글이 나중에 쓰였다는 이유만으로 뒤에 놓였습니다.
     지금은 글 지도에서 정한 흐름(content.js 의 flows)을 따릅니다.
     흐름에 속하지 않은 글에는 아무것도 붙지 않습니다.              */
  if (me) {
    var fl = U.flowsOf(me.file);

    function side(p, dir, cls) {
      if (!p) return '<span class="pn-item pn-empty"></span>';
      return '<a class="pn-item ' + cls + '" href="./' + p.file + '">' +
        '<span class="pn-dir">' + dir + '</span>' +
        '<span class="pn-title">' + U.mathify(p.title) + '</span></a>';
    }

    fl.forEach(function (f) {
      var i = f.posts.indexOf(me.file);
      var prev = i > 0 ? U.postByFile(f.posts[i - 1]) : null;
      var next = i >= 0 && i < f.posts.length - 1 ? U.postByFile(f.posts[i + 1]) : null;
      if (!prev && !next) return;

      var nav = document.createElement('nav');
      nav.className = 'post-nav';
      nav.setAttribute('aria-label', (f.label || f.id) + ' 흐름에서 이동');
      nav.innerHTML =
        '<p class="pn-flow"><a href="' + (window.ROOT || '.') + '/graph.html">' +
        U.esc(f.label || f.id) + '</a>' +
        '<span class="pn-step">' + (i + 1) + ' / ' + f.posts.length + '</span></p>' +
        side(prev, '← 이전 글', 'pn-prev') + side(next, '다음 글 →', 'pn-next');

      var article = document.querySelector('article');
      if (article) article.appendChild(nav);
    });
  }

  /* ── 1. 여백주석 배치 ───────────────────────────── */
  /* 시트냐 쪽지냐는 «폭» 이 아니라 «마우스를 쓰는가» 로 가릅니다.
     예전에는 1180px 이하면 전부 시트였는데, 노트북에서 창을 조금만 줄여도
     화면이 흐려지며 아래에서 판이 올라와서 컴퓨터로 보는데 휴대폰 같다는
     말을 들었습니다.                                                   */
  var MOUSE = window.matchMedia('(hover: hover) and (pointer: fine)');
  var popTimer = null;
  var notes = Array.prototype.slice.call(body.querySelectorAll('.sidenote'));
  var refs = [];
  notes.forEach(function (note, i) {
    var no = i + 1;
    var ref = document.createElement('sup');
    ref.className = 'sn-ref';
    ref.textContent = no;
    ref.setAttribute('role', 'button');
    ref.setAttribute('tabindex', '0');
    ref.setAttribute('aria-label', '주석 ' + no + ' 보기');
    note.parentNode.insertBefore(ref, note);
    var lbl = document.createElement('span');
    lbl.className = 'sn-no';
    lbl.textContent = no;
    note.insertBefore(lbl, note.firstChild);
    refs.push(ref);

    function open() {
      if (window.matchMedia('(min-width: 1181px)').matches) return;
      if (MOUSE.matches) openPop(ref, note.innerHTML);
      else openSheet(note.innerHTML);
    }
    ref.addEventListener('click', open);
    /* 스치기만 해도 뜨면 글 위로 마우스를 옮길 때마다 번쩍여서 조금 기다립니다 */
    ref.addEventListener('mouseenter', function () {
      if (!MOUSE.matches) return;
      clearTimeout(popTimer);
      popTimer = setTimeout(open, 120);
    });
    ref.addEventListener('mouseleave', closePopSoon);
    ref.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  });

  var wide = null;
  var printing = false;
  function layout() {
    if (!marginCol || !notes.length) return;
    var shouldWide = !printing && window.matchMedia('(min-width: 1181px)').matches;

    if (!shouldWide) {
      if (wide !== false) {
        notes.forEach(function (note, i) {
          note.style.top = '';
          refs[i].parentNode.insertBefore(note, refs[i].nextSibling);
        });
        wide = false;
      }
      return;
    }
    wide = true;
    var colTop = marginCol.getBoundingClientRect().top + window.scrollY;
    var lastBottom = 0;
    notes.forEach(function (note, i) {
      if (note.parentNode !== marginCol) marginCol.appendChild(note);
      var refTop = refs[i].getBoundingClientRect().top + window.scrollY;
      var top = Math.max(refTop - colTop, lastBottom);
      note.style.top = top + 'px';
      lastBottom = top + note.offsetHeight + 14;
    });
    marginCol.style.minHeight = lastBottom + 'px';
  }
  layout();
  window.addEventListener('resize', function () { closePop(); layout(); });
  /* 인쇄할 때는 주석을 본문 자리로 돌려놓습니다.
     넓은 창에서는 주석이 오른쪽 칸(.margin-col)으로 옮겨져 있는데, 인쇄 CSS 는
     그 칸을 숨기고 «본문 안의» 주석만 보여 줍니다. 그래서 넓은 창에서 인쇄하면
     주석이 통째로 빠졌습니다. 인쇄 미리보기 폭에 맞춰 resize 가 올 거라
     기대했지만 브라우저마다 달라서, 인쇄 전후 이벤트로 직접 옮깁니다.        */
  window.addEventListener('beforeprint', function () { printing = true; layout(); });
  window.addEventListener('afterprint', function () { printing = false; layout(); });
  window.addEventListener('load', function () { setTimeout(layout, 150); });

  /* 쪽지 (좁은 화면 + 마우스) — 번호 바로 아래에 뜹니다.
     body 에 붙이는 이유: 본문 안에 두면 표나 수식 상자의 overflow 에 잘립니다.
     화면이 아니라 문서 좌표로 놓아서 스크롤하면 글과 같이 움직입니다.       */
  var pop = document.createElement('div');
  pop.className = 'sn-pop';
  pop.setAttribute('role', 'note');
  pop.hidden = true;
  document.body.appendChild(pop);
  function openPop(ref, html) {
    clearTimeout(popTimer);
    pop.innerHTML = html;
    pop.hidden = false;
    var r = ref.getBoundingClientRect();
    var box = body.getBoundingClientRect();
    /* 본문 칸 안에서만 움직이게 — 사이드바를 덮으면 떠다니는 창처럼 보입니다 */
    var left = Math.max(box.left, Math.min(r.left - 14, box.right - pop.offsetWidth));
    var top = r.bottom + 8;
    if (top + pop.offsetHeight > window.innerHeight - 12 && r.top - 8 - pop.offsetHeight > 60) {
      top = r.top - 8 - pop.offsetHeight;
    }
    pop.style.left = (left + window.scrollX) + 'px';
    pop.style.top = (top + window.scrollY) + 'px';
  }
  function closePop() { clearTimeout(popTimer); pop.hidden = true; }
  /* 곧바로 닫으면 쪽지 안의 링크를 누르러 가는 길에 사라집니다 */
  function closePopSoon() {
    clearTimeout(popTimer);
    popTimer = setTimeout(closePop, 220);
  }
  pop.addEventListener('mouseenter', function () { clearTimeout(popTimer); });
  pop.addEventListener('mouseleave', closePopSoon);
  document.addEventListener('click', function (e) {
    if (pop.hidden || pop.contains(e.target)) return;
    if (e.target.classList && e.target.classList.contains('sn-ref')) return;
    closePop();
  });

  /* 바텀 시트 (좁은 화면 + 손가락) */
  document.body.insertAdjacentHTML('beforeend',
    '<div class="sheet" id="sheet" hidden><div class="sheet-panel" role="dialog" aria-label="주석">' +
      '<div class="sheet-grip"></div><div class="sheet-body" id="sheet-body"></div>' +
    '</div></div>');
  var sheet = document.getElementById('sheet');
  var sheetBody = document.getElementById('sheet-body');
  function openSheet(html) {
    sheetBody.innerHTML = html;
    sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add('on'); });
  }
  function closeSheet() {
    sheet.classList.remove('on');
    setTimeout(function () { sheet.hidden = true; }, 220);
  }
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!pop.hidden) closePop();
    if (!sheet.hidden) closeSheet();
  });
  var sy = null;
  sheet.addEventListener('touchstart', function (e) { sy = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchmove', function (e) {
    if (sy !== null && e.touches[0].clientY - sy > 60) { closeSheet(); sy = null; }
  }, { passive: true });

  /* ── 5. 드래그 코멘트 ───────────────────────────── */
  var GH_REPO = 'jongdalsae11/jongdalsae11.github.io';
  document.body.insertAdjacentHTML('beforeend',
    '<button class="sel-btn" id="sel-btn" hidden>이 부분에 코멘트</button>');
  var selBtn = document.getElementById('sel-btn');
  var savedText = '';

  document.addEventListener('selectionchange', function () {
    var sel = document.getSelection();
    if (!sel || sel.isCollapsed) { selBtn.hidden = true; return; }
    var n = sel.anchorNode;
    if (!n || !body.contains(n.nodeType === 1 ? n : n.parentNode)) { selBtn.hidden = true; return; }
    var text = sel.toString().trim();
    if (text.length < 4) { selBtn.hidden = true; return; }
    savedText = text;
    var r = sel.getRangeAt(0).getBoundingClientRect();
    selBtn.style.top = (r.top + window.scrollY - 38) + 'px';
    selBtn.style.left = (r.left + r.width / 2) + 'px';
    selBtn.hidden = false;
  });

  selBtn.addEventListener('click', function () {
    var quote = savedText.length > 280 ? savedText.slice(0, 280) + '…' : savedText;
    var url = 'https://github.com/' + GH_REPO + '/issues/new' +
      '?title=' + encodeURIComponent('피드백: ' + document.title.split(' — ')[0]) +
      '&body=' + encodeURIComponent(
        '> ' + quote.replace(/\n/g, '\n> ') + '\n\n(위 부분에 대한 의견)\n\n---\n' + location.href);
    window.open(url, '_blank', 'noopener');
    selBtn.hidden = true;
  });
});
