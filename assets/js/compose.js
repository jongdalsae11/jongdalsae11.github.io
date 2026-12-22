/* ============================================================
   compose.js — 작성 편의 기능
   (write.js 다음에 로드되며 window.WRITE 를 통해 붙습니다)

     · 태그 추천     지금까지 쓴 태그를 많이 쓴 순서로
     · 수정          이미 올린 글·자료·문제·연구를 불러와 고치기
     · 전체화면      F9 로 화면 전체를 편집에 쓰기
   ============================================================ */

(function () {
  var W = window.WRITE;
  if (!W) return;
  var S = W.S, G = W.G, U = window.U, esc = U.esc;

  /* ══════════════════════════════════════════════════
     1. 태그 추천 — 많이 쓴 순서
     ══════════════════════════════════════════════════ */

  /* 사이트 전체에서 태그를 세어 빈도 내림차순으로 (동률이면 가나다) */
  function tagRank() {
    var n = {};
    ['posts', 'library', 'problems', 'research'].forEach(function (k) {
      (S[k] || []).forEach(function (it) {
        (it.tags || []).forEach(function (t) {
          t = String(t).trim();
          if (t) n[t] = (n[t] || 0) + 1;
        });
      });
    });
    return Object.keys(n)
      .sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b, 'ko'); })
      .map(function (t) { return { tag: t, n: n[t] }; });
  }
  var RANK = tagRank();

  function parseTags(v) {
    return v.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* 입력칸 하나에 추천 칩을 붙입니다 */
  function attachSuggest(input, limit) {
    if (!input) return;
    var box = document.createElement('div');
    box.className = 'tag-sug';
    input.closest('.w-field').insertAdjacentElement('afterend', box);

    function chosen() { return parseTags(input.value); }

    /* 마지막 쉼표 뒤에 치고 있는 조각 — 이걸로 후보를 좁힙니다 */
    function typing() {
      var parts = input.value.split(',');
      return parts[parts.length - 1].trim().toLowerCase();
    }

    function add(tag) {
      var list = chosen();
      var i = list.indexOf(tag);
      if (i >= 0) list.splice(i, 1);            /* 이미 있으면 뺍니다 (토글) */
      else {
        /* 치던 조각은 버리고 고른 태그로 대체 */
        if (typing()) list.pop();
        list.push(tag);
      }
      input.value = list.join(', ') + (list.length ? ', ' : '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      draw();
    }

    function draw() {
      var q = typing(), have = chosen();
      var hits = RANK.filter(function (r) {
        return U.matches(r.tag, q) || have.indexOf(r.tag) >= 0;
      }).slice(0, limit || 14);

      if (!hits.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<b>자주 쓴 태그</b>' + hits.map(function (r) {
        var on = have.indexOf(r.tag) >= 0;
        return '<button type="button" class="' + (on ? 'on' : '') + '" data-tag="' +
               esc(r.tag) + '">' + esc(r.tag) + '<i>' + r.n + '</i></button>';
      }).join('');
    }

    box.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-tag]') : null;
      if (b) { e.preventDefault(); add(b.getAttribute('data-tag')); }
    });
    input.addEventListener('input', draw);
    input.addEventListener('focus', draw);
    draw();
  }

  ['f-tags', 'l-tags', 'p-tags', 'r-tags'].forEach(function (id) {
    attachSuggest(G(id));
  });

  /* ══════════════════════════════════════════════════
     2. 전체화면 (F9 · 나가기 Esc)
     ══════════════════════════════════════════════════ */
  (function () {
    var btn = G('tg-max');
    if (!btn) return;
    function set(on) {
      document.body.classList.toggle('w-max', on);
      btn.setAttribute('aria-pressed', String(on));
      window.dispatchEvent(new Event('resize'));
    }
    btn.addEventListener('click', function () {
      set(btn.getAttribute('aria-pressed') !== 'true');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'F9') { e.preventDefault(); btn.click(); }
      if (e.key === 'Escape' && document.body.classList.contains('w-max')) {
        /* 슬래시 메뉴·선택창이 열려 있으면 그쪽이 먼저 닫히도록 양보 */
        var busy = (G('slash') && !G('slash').hidden) || (G('picker') && !G('picker').hidden);
        if (!busy) set(false);
      }
    });
  }());

  /* 힌트 줄 숨기기 (한 번 익히면 계속 볼 필요가 없으므로) */
  (function () {
    var x = G('hint-x');
    if (!x) return;
    try {
      if (localStorage.getItem('hint-off') === '1') document.body.classList.add('hint-off');
    } catch (e) {}
    x.addEventListener('click', function () {
      document.body.classList.add('hint-off');
      try { localStorage.setItem('hint-off', '1'); } catch (e) {}
    });
  }());

  /* ══════════════════════════════════════════════════
     3. 수정 — 이미 올린 것을 불러와 고치기
     ══════════════════════════════════════════════════ */

  var bar = G('w-editing'), barFile = G('w-editing-file');

  /* 지금 고치고 있는 원본 — 저장할 때 save.js 가 참고합니다.
     제목을 바꾸면 파일명도 바뀌므로, 원래 파일을 알아야 옛 항목·옛 파일을
     정리할 수 있습니다. (모르면 새 글로 취급되어 중복이 생깁니다)   */
  function markEditing(name, kind) {
    if (name) { barFile.textContent = name; bar.hidden = false; }
    else bar.hidden = true;
    document.body.classList.toggle('editing', !!name);
    W.editing = name ? { id: name, kind: kind || 'post' } : null;
  }
  W.markEditing = markEditing;
  /* 새로고침으로 돌아온 초안이 고치던 글이면 여기서 띠를 다시 세웁니다
     (write.js 의 apply 가 W.editing 에 적어 둔 것)                    */
  if (W.editing) markEditing(W.editing.id, W.editing.kind);
  G('w-editing-off').addEventListener('click', function () {
    markEditing(null);
    history.replaceState(null, '', location.pathname);
  });

  /* ── 글 본문 되살리기 ─────────────────────────────
     내려받은 글에는 원고가 <script class="post-src"> 로 들어 있습니다.
     손으로 쓴 옛 글에는 없으므로 그때만 HTML 을 되짚어 옮깁니다.   */
  function htmlToSrc(body) {
    var out = [];

    function inline(el) {
      var s = '';
      el.childNodes.forEach(function (n) {
        /* HTML 들여쓰기용 줄바꿈·공백은 한 칸으로 (코드블록은 별도 처리) */
        if (n.nodeType === 3) { s += n.nodeValue.replace(/\s+/g, ' '); return; }
        if (n.nodeType !== 1) return;
        var t = n.tagName.toLowerCase(), inner = inline(n);
        if (n.classList.contains('sidenote')) s += '^[' + inner + ']';
        else if (n.classList.contains('cite')) s += '{{' + (n.getAttribute('data-ref') || inner) + '}}';
        else if (n.classList.contains('simcite')) {
          s += '{{' + (n.getAttribute('data-sim') || inner) +
               (n.getAttribute('data-opts') ? ' ' + n.getAttribute('data-opts') : '') + '}}';
        }
        else if (n.classList.contains('wikilink')) {
          /* 보이는 이름이 대상 글 제목과 다르면 [[대상|보이는 이름]] 으로 되돌립니다 */
          var tgt = U.postByFile(n.getAttribute('href') || '');
          var name = tgt ? tgt.title : (n.getAttribute('data-target') || inner);
          s += (tgt && inner !== name) ? '[[' + name + '|' + inner + ']]' : '[[' + name + ']]';
        }
        else if (t === 'strong' || t === 'b') s += '**' + inner + '**';
        else if (t === 'em' || t === 'i') s += '*' + inner + '*';
        else if (t === 'code') s += '`' + inner + '`';
        else if (t === 'a') s += '[' + inner + '](' + (n.getAttribute('href') || '') + ')';
        else if (t === 'br') s += '\n';
        else s += inner;
      });
      return s;
    }

    var one = function (x) { return x.replace(/\s+/g, ' ').trim(); };

    /* 컨테이너 하나(글 전체 또는 강조 박스 안)를 줄들의 배열로 변환합니다.
       강조 박스 안에 문단·수식블록·코드블록이 여러 개 있어도 재귀로 처리됩니다. */
    function children(container) {
      var lines = [];
      Array.prototype.forEach.call(container.children, function (el) {
        var t = el.tagName.toLowerCase();
        if (t === 'h2') lines.push('## ' + one(inline(el)));
        else if (t === 'h3') lines.push('### ' + one(inline(el)));
        else if (t === 'blockquote') lines.push('> ' + one(inline(el)));
        else if (t === 'ul' || t === 'ol') {
          Array.prototype.forEach.call(el.children, function (li, i) {
            lines.push((t === 'ol' ? (i + 1) + '. ' : '- ') + one(inline(li)));
          });
        } else if (el.classList.contains('sim-embed')) {
          var sn = el.getAttribute('data-sim') || '';
          var sop = el.getAttribute('data-opts') || '';
          lines.push('{{' + sn + (sop ? ' ' + sop : '') + '}}');
        } else if (el.classList.contains('thmbox')) {
          /* 정리 환경 — 머리글은 다시 :::종류 제목 으로 되돌립니다 */
          var head = el.querySelector('.thm-head');
          var ti = head ? head.querySelector('.thm-title') : null;
          /* 이름표(pf. 등)는 바뀔 수 있으므로 class 로 종류를 알아냅니다 */
          var CANON = { thm: '정리', lem: '보조정리', cor: '따름정리', prop: '명제',
                        def: '정의', ex: '예', rem: '참고', proof: '증명' };
          var cls = (String(el.className).match(/thmbox--(\w+)/) || [])[1];
          var word = CANON[cls] || '정리';
          var clone = el.cloneNode(true);
          var ch = clone.querySelector('.thm-head');
          if (ch) ch.remove();
          lines.push(':::' + word + (ti ? ' ' + ti.textContent : '') +
                     '\n' + children(clone).join('\n\n') + '\n:::');
        } else if (el.classList.contains('key')) {
          /* 안이 문단 하나뿐이면 짧은 한 줄 강조, 여러 블록이면 통째로 강조 */
          var inner = children(el);
          lines.push(inner.length <= 1 ? '!!' + (inner[0] || '') + '!!'
                                        : '!!\n' + inner.join('\n\n') + '\n!!');
        } else if (el.classList.contains('codeblock') || t === 'pre') {
          var code = el.querySelector('code');
          var lang = ((code && code.className) || '').replace(/.*language-/, '').split(/\s/)[0];
          lines.push('```' + (lang || '') + '\n' + (code ? code.textContent : '') + '\n```');
        } else if (t === 'figure') {
          var img = el.querySelector('img'), cap = el.querySelector('figcaption');
          lines.push('![' + (cap ? cap.textContent.replace(/^Fig \d+\./, '').trim() : '') +
                     '](' + ((img && img.getAttribute('src')) || '') + ')');
        } else if (t === 'hr') lines.push('---');
        else if (t === 'table') lines.push('<!-- 표는 자동 변환하지 않습니다 -->\n' + el.outerHTML);
        else if (t === 'p' && /^\$\$[\s\S]*\$\$$/.test(el.textContent.trim())) {
          lines.push(el.textContent.trim());   /* 수식블록은 그대로 (역이스케이프됨) */
        } else lines.push(one(inline(el)));
      });
      return lines;
    }

    return children(body).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function loadPost(file) {
    var meta = (S.posts || []).filter(function (p) { return p.file === file; })[0];
    if (!meta) { alert('content.js 에 등록되지 않은 글입니다.'); return; }

    /* 쓰던 초안을 덮지 않도록 새 칸을 열고 그 위에 붓습니다.
       (예전에는 초안 칸이 하나뿐이라, 고치러 들어가는 순간 쓰던 글이
        그대로 사라졌습니다)                                        */
    if (W.newDraft) W.newDraft();

    var F = W.F;
    F.title.value = meta.title || '';
    F.cat.value = meta.category || '';
    F.date.value = meta.date || '';
    F.tags.value = (meta.tags || []).join(', ');
    F.summary.value = meta.summary || '';
    F.pinned.checked = !!meta.pinned;
    /* 파일명 칸을 «지금 이 글의 이름» 으로 채워 둡니다. 비워 두면 fileBase()
       가 제목에서 자동으로 만드는데, 한글 제목은 로마자로 떨어집니다
       ('코시 열의 완비성에서 상한공리로' → cauchy-yeolui-wanbiseongeseo-…).
       그래서 태그 하나만 고쳐 저장해도 «이름이 바뀌었습니다» 가 뜨고,
       확인을 누르면 주소가 깨지고 취소를 누르면 같은 글이 두 벌 생깁니다.
       실제로 한 번 당해서 파일을 손으로 되돌렸습니다.
       (날짜 부분은 fileBase() 가 F.date 로 다시 붙이므로 여기서는 뗍니다) */
    if (F.slug) F.slug.value = file.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.html$/, '');

    var url = (window.ROOT || '.') + '/posts/' + file;
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (txt) {
      var doc = new DOMParser().parseFromString(txt, 'text/html');
      var src = doc.querySelector('script.post-src');
      var body = doc.querySelector('.post-body');
      if (src) {
        W.ed.value = src.textContent.replace(/^\n/, '').replace(/\s+$/, '');
      } else if (body) {
        W.ed.value = htmlToSrc(body);
        alert('이 글에는 원고가 저장되어 있지 않아 본문에서 되짚어 옮겼습니다.\n' +
              '표나 특수한 HTML 은 그대로 남아 있으니 확인해 주세요.\n' +
              '(한 번 이 도구로 다시 내려받으면 다음부터는 정확히 복원됩니다.)');
      } else {
        throw new Error('본문을 찾지 못했습니다');
      }
      /* 값을 넣으면 커서가 글 끝에 서고, 타자기 스크롤이 그걸 따라가 맨 아래가
         보입니다. 고치러 들어왔으면 처음부터 읽는 것이 맞으므로 위로 옮깁니다. */
      W.ed.setSelectionRange(0, 0);
      W.ed.dispatchEvent(new Event('input', { bubbles: true }));
      markEditing(file, 'post');
      W.refresh();
    }).catch(function (err) {
      alert('글 파일을 읽지 못했습니다: ' + err.message +
            '\n로컬에서 파일을 직접 열면 브라우저가 막습니다. ' +
            'python -m http.server 로 띄운 뒤 다시 시도해 주세요.');
    });
  }

  function loadItem(mode, idx) {
    var it = (S[{ library: 'library', problem: 'problems', research: 'research' }[mode]] || [])[idx];
    if (!it) return;
    if (mode === 'library') {
      G('l-title').value = it.title || ''; G('l-author').value = it.author || '';
      G('l-year').value = it.year || ''; G('l-cat').value = it.category || '';
      G('l-fmt').value = it.fmt || ''; G('l-ref').value = it.ref || '';
      G('l-url').value = it.url || ''; G('l-desc').value = it.desc || '';
      G('l-tags').value = (it.tags || []).join(', ');
    } else if (mode === 'problem') {
      G('p-title').value = it.title || ''; G('p-date').value = it.date || '';
      G('p-diff').value = it.diff || 'mid'; G('p-url').value = it.url || '';
      G('p-tags').value = (it.tags || []).join(', '); G('p-note').value = it.note || '';
    } else {
      G('r-title').value = it.title || ''; G('r-kind').value = it.kind || '';
      G('r-year').value = it.year || ''; G('r-desc').value = it.desc || '';
      G('r-tags').value = (it.tags || []).join(', ');
      G('r-post').value = it.post || ''; G('r-url').value = it.url || '';
    }
    markEditing(it.ref || it.title, mode);
    W.refresh();
    document.querySelectorAll('.tag-sug').forEach(function (b) {
      var inp = b.previousElementSibling && b.previousElementSibling.querySelector('input');
      if (inp) inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  /* ── 무엇을 고칠지 고르는 창 ───────────────────── */
  var pick = document.createElement('div');
  pick.className = 'search-modal';
  pick.hidden = true;
  pick.innerHTML =
    '<div class="search-box">' +
      '<input type="text" id="ed-q" placeholder="고칠 것을 검색…" autocomplete="off">' +
      '<ul id="ed-list"></ul>' +
      '<p class="search-hint">↑↓ 이동 · Enter 불러오기 · Esc 닫기</p>' +
    '</div>';
  document.body.appendChild(pick);
  var pq = pick.querySelector('#ed-q'), plist = pick.querySelector('#ed-list');
  var pool = [], cur = 0;

  function buildPool() {
    var m = W.getMode();
    if (m === 'post') {
      return (S.posts || []).slice().sort(U.byDateDesc).map(function (p) {
        return { t: p.title, s: U.catPath(p.category, ' › ') + ' · ' + p.date,
                 go: function () { loadPost(p.file); } };
      });
    }
    var key = { library: 'library', problem: 'problems', research: 'research' }[m];
    return (S[key] || []).map(function (it, i) {
      return { t: it.title, s: it.ref || it.kind || it.diff || '',
               go: function () { loadItem(m, i); } };
    });
  }

  function drawPick(q) {
    q = (q || '').toLowerCase();
    var hits = pool.filter(function (d) { return U.matches(d.t, q); });
    cur = 0;
    plist.innerHTML = hits.length
      ? hits.map(function (d, i) {
          return '<li class="' + (i ? '' : 'on') + '" data-i="' + pool.indexOf(d) + '">' +
                 U.mathify(d.t) + '<span>' + esc(d.s) + '</span></li>';
        }).join('')
      : '<li class="empty">해당하는 것이 없습니다</li>';
  }
  function rows() { return plist.querySelectorAll('li[data-i]'); }
  function move(d) {
    var r = rows(); if (!r.length) return;
    r[cur].classList.remove('on');
    cur = (cur + d + r.length) % r.length;
    r[cur].classList.add('on');
    r[cur].scrollIntoView({ block: 'nearest' });
  }
  function choose(i) {
    closePick();
    pool[i].go();
  }
  function openPick() {
    pool = buildPool();
    if (!pool.length) { alert('아직 등록된 것이 없습니다.'); return; }
    pick.hidden = false;
    pq.value = '';
    drawPick('');
    pq.focus();
  }
  function closePick() { pick.hidden = true; }

  G('btn-edit').addEventListener('click', openPick);
  pq.addEventListener('input', function () { drawPick(pq.value); });
  pq.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      var r = rows();
      if (r.length) choose(+r[cur].getAttribute('data-i'));
    } else if (e.key === 'Escape') { e.preventDefault(); closePick(); }
  });
  plist.addEventListener('click', function (e) {
    var li = e.target.closest ? e.target.closest('li[data-i]') : null;
    if (li) choose(+li.getAttribute('data-i'));
  });
  pick.addEventListener('mousedown', function (e) { if (e.target === pick) closePick(); });

  /* 글 페이지의 '고치기' 링크로 바로 들어온 경우 — write.html?edit=파일명 */
  (function () {
    var m = /[?&]edit=([^&]+)/.exec(location.search);
    if (!m) return;
    var file = decodeURIComponent(m[1]);
    if ((S.posts || []).some(function (p) { return p.file === file; })) loadPost(file);
  }());
}());
