/* ============================================================
   write.js — 글쓰기 도구
   · 마크다운 + 확장 문법
       ^[내용]      여백주석
       [[글 제목]]  내 글 연결
       {{Ref-A01}}  자료정리집 인용
       !!내용!!     결론 강조 상자
   · 자동 저장 · 등록 코드 자동 생성 · 자료/글 선택 목록
   ============================================================ */

(function () {
  var $ = function (s) { return document.querySelector(s); };
  var S = window.SITE || { posts: [], library: [], labels: {} };
  /* ── 초안 칸 이름 ──────────────────────────────────
     예전에는 초안이 'write-draft' 한 칸뿐이었습니다. 그래서 새 글을
     시작하거나 «수정» 으로 올린 글을 불러오면, 쓰던 초안이 그 자리에서
     조용히 사라졌습니다. 이제 초안마다 자기 칸을 씁니다.

     초안 전부를 한 객체에 몰아넣지 않은 이유 — save() 는 타자 한 번마다
     돕니다. 묶어 두면 매번 초안 «전부» 를 다시 직렬화해야 해서, 긴 글이
     몇 개 쌓이면 타자가 밀립니다. 본문은 각자 칸에 두고, 매번 건드리는
     것은 자기 칸과 목록(제목·시각만)뿐이게 나눴습니다.              */
  var DRAFT_OLD = 'write-draft';    /* 옛 단일 초안 — 한 번만 옮겨 옵니다 */
  var DRAFT_KEY = 'write-draft:';   /* + id — 초안 하나의 실제 내용 */
  var DRAFT_LIST = 'write-drafts';  /* [{ id, title, editing, updated }] */
  var DRAFT_CUR = 'write-draft-cur';/* 지금 열려 있는 초안 id */

  var ed = $('#editor');
  var F = {
    title: $('#f-title'), cat: $('#f-cat'), date: $('#f-date'),
    tags: $('#f-tags'), summary: $('#f-summary'), pinned: $('#f-pinned'),
    slug: $('#f-slug')
  };

  /* 분류 후보 — 상위·하위 경로를 모두 제안 */
  function catOptions(items) {
    var seen = [];
    (items || []).forEach(function (it) {
      (window.U.catChain(it.category) || []).forEach(function (c) {
        if (c && seen.indexOf(c) < 0) seen.push(c);
      });
    });
    return seen.sort().map(function (c) {
      return '<option value="' + c + '">' + window.U.catPath(c, ' › ') + '</option>';
    }).join('');
  }
  $('#cat-list').innerHTML = catOptions(S.posts);

  /* ── 유틸 (공통 함수는 util.js) ──────────────────── */
  var U = window.U;
  var esc = U.esc, slug = U.slug, todayStr = U.today;

  /* 파일명 — 직접 적었으면 그것을, 비워 두면 제목에서 자동으로 */
  function autoSlug() { return slug(F.title.value) || 'untitled'; }
  function fileBase() {
    var manual = F.slug && F.slug.value.trim();
    var name = manual ? slug(manual) : autoSlug();
    return (F.date.value || '날짜') + '-' + (name || 'untitled');
  }
  function tagArr() {
    return F.tags.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ── 확장 마크다운 파서 ──────────────────────────── */
  /* unmask: 가려 둔 수식을 원래 글자로 되돌리는 함수.
     [[실수체 $R$의 완비성]] 처럼 대상 제목에 수식이 있으면, 가려진 채로는
     content.js 의 제목과 대조가 안 되어 «아직 쓰지 않은 글» 로 떨어집니다.
     그래서 찾을 때만 원문으로 되돌립니다. (보이는 이름은 가린 채 둬야
     그 안의 수식이 나중에 KaTeX 로 렌더됩니다)                      */
  /* 인용 태그가 시뮬레이션인지 — 등록돼 있거나 Sim- 으로 시작하면.
     («Sim-» 으로 시작하는데 등록이 안 된 경우도 시뮬레이션으로 봐야
      자료정리집이 아니라 sims 를 확인하라는 안내가 나갑니다)          */
  function isSim(id) {
    return !!U.simByRef(id) || /^Sim-/i.test(id);
  }
  /* 그 줄에 시뮬레이션 인용 하나만 있는가 (있으면 액자로 끼워 넣습니다) */
  function simLineOf(line) {
    var m = String(line).trim().match(/^\{\{([A-Za-z0-9_-]+)(?:\s+([^}]*))?\}\}$/);
    return (m && isSim(m[1])) ? m : null;
  }
  function isSimLine(line) { return !!simLineOf(line); }

  function inlineLinks(s, unmask) {
    unmask = unmask || function (x) { return x; };
    /* 인용 {{Ref-xx}} · {{Sim-xx}} · {{Sim-xx 잡음=20}}
       자료면 여백주석으로, 시뮬레이션이면 그리로 가는 링크로 살아납니다.
       (한 줄에 혼자 둔 {{Sim-xx}} 는 parse 가 먼저 잡아 액자로 만듭니다) */
    s = s.replace(/\{\{([A-Za-z0-9_-]+)(?:\s+([^}]*))?\}\}/g, function (_, id, opts) {
      if (isSim(id)) {
        return '<span class="simcite" data-sim="' + id + '"' +
               (opts && opts.trim() ? ' data-opts="' + esc(opts.trim()) + '"' : '') +
               '></span>';
      }
      return '<span class="cite" data-ref="' + id + '"></span>';
    });
    /* 글 연결 [[대상]] 또는 [[대상|보이는 이름]]
       대상은 글 제목이나 파일명. 보이는 이름은 문장에 자연스럽게 녹이려고
       쓰며, 수식도 들어갈 수 있습니다. (수식은 이미 가려져 있으므로 안전) */
    return s.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, function (_, target, alias) {
      target = unmask(target.trim());
      var hit = (S.posts || []).filter(function (p) {
        return p.title === target || p.file === target;
      })[0];
      var show = (alias != null && alias.trim()) ? alias.trim() : target;
      if (!hit) {
        /* 대상을 data 로 남겨야 나중에 원고로 되돌릴 때 잃지 않습니다 */
        return '<span class="wikilink nolink" data-target="' + target +
               '" title="아직 쓰지 않은 글입니다">' + show + '</span>';
      }
      return '<a class="wikilink" href="' + hit.file + '">' + show + '</a>';
    });
  }
  function inline(s) {
    /* 수식은 마크다운 규칙에서 통째로 빼 두었다가 마지막에 되돌려 놓습니다.
       LaTeX 는 ^[ * [[ {{ ` 같은 기호를 일상적으로 쓰는데, 이것들이 각각
       여백주석·기울임·글연결·자료인용·인라인코드로 잘못 해석되어 수식이
       깨지고 있었습니다. (예: $x^{[n]}$ 의 ^[ 가 여백주석으로 먹혔음) */
    var math = [];
    s = s.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, function (m) {
      math.push(m);
      return '\u0003' + (math.length - 1) + '\u0004';
    });

    var unmask = function (x) {
      return String(x).replace(/\u0003(\d+)\u0004/g, function (_, i) { return math[+i]; });
    };

    s = s.replace(/\^\[((?:[^\[\]]|\[\[[^\]]*\]\]|\{\{[^}]*\}\})*)\]/g, function (_, b) {
      return '\u0001' + inlineLinks(b, unmask) + '\u0002';
    });
    s = inlineLinks(s, unmask);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\u0001/g, '<span class="sidenote">').replace(/\u0002/g, '</span>');

    /* 빼 두었던 수식을 원문 그대로 되돌립니다 */
    return s.replace(/\u0003(\d+)\u0004/g, function (_, i) { return math[+i]; });
  }

  /* ── 정리 환경 (LaTeX 의 \begin{theorem} … 에 해당) ──────────
       :::정리 코시 판정법
       내용
       :::
     한글·영어 이름 둘 다 받습니다. 번호는 종류별로 자동으로 붙고,
     증명은 번호 없이 끝에 ∎ 가 붙습니다.                        */
  var ENV = {
    'thm': 'thm', 'theorem': 'thm', '정리': 'thm',
    'lem': 'lem', 'lemma': 'lem', '보조정리': 'lem',
    'cor': 'cor', 'corollary': 'cor', '따름정리': 'cor', '계': 'cor',
    'prop': 'prop', 'proposition': 'prop', '명제': 'prop',
    'def': 'def', 'definition': 'def', '정의': 'def',
    'ex': 'ex', 'example': 'ex', '예': 'ex', '예제': 'ex',
    'rem': 'rem', 'remark': 'rem', '참고': 'rem', '비고': 'rem',
    'proof': 'proof', 'pf': 'proof', '증명': 'proof'
  };
  /* 화면에 찍히는 이름. content.js 의 envLabels 로 덮어쓸 수 있습니다.
     증명은 수학 글의 관례대로 pf. (CSS 가 마침표를 붙입니다) */
  var ENV_LABEL_DEFAULT = {
    thm: '정리', lem: '보조정리', cor: '따름정리', prop: '명제',
    def: '정의', ex: '예', rem: '참고', proof: 'pf'
  };
  function envLabel(kind) {
    var over = (S.envLabels || {})[kind];
    return over != null ? over : ENV_LABEL_DEFAULT[kind];
  }
  var envCount = {};
  function resetEnv() { envCount = {}; }

  /* 블록 첫 태그에 원문 줄번호를 새깁니다 (SyncTeX 식 양방향 이동에 씀) */
  function at(line, html) {
    return html.replace(/^<([a-z0-9]+)/i, '<$1 data-src="' + line + '"');
  }

  function parse(src, base) {
    base = base || 0;
    var out = [], L = src.split('\n'), i = 0;
    while (i < L.length) {
      var ln = L[i], at0 = base + i;

      if (/^```/.test(ln)) {
        var lang = ln.slice(3).trim(), buf = [];
        i++;
        while (i < L.length && !/^```/.test(L[i])) { buf.push(L[i]); i++; }
        i++;
        out.push(at(at0, '<div class="codeblock"><pre><code class="language-' +
                 (lang || 'plaintext') + '">' + esc(buf.join('\n')) + '</code></pre></div>'));
        continue;
      }
      /* "!!" 한 줄 단독 — 다음 "!!" 줄까지 통째로 강조 박스.
         안의 내용은 그대로 다시 파싱하므로 수식블록·코드블록·문단이 섞여도 됩니다. */
      /* ::: 정리 … :::  */
      if (/^:::/.test(ln)) {
        var spec = ln.slice(3).trim();
        var sp = spec.match(/^(\S+)\s*([\s\S]*)$/) || [];

        var kind = ENV[(sp[1] || '').toLowerCase()] || ENV[sp[1]];
        if (kind) {
          var envTitle = (sp[2] || '').trim();
          var body = []; i++;
          while (i < L.length && L[i].trim() !== ':::') { body.push(L[i]); i++; }
          i++;
          var name = envLabel(kind);
          if (kind !== 'proof') {
            envCount[kind] = (envCount[kind] || 0) + 1;
            name += ' ' + envCount[kind];
          }
          out.push(at(at0,
            '<div class="thmbox thmbox--' + kind + '">' +
            '<p class="thm-head"><span class="thm-name">' + name + '</span>' +
            (envTitle ? '<span class="thm-title">' + inline(esc(envTitle)) + '</span>' : '') +
            '</p>' + parse(body.join('\n'), at0 + 1) + '</div>'));
          continue;
        }
      }
      if (/^!!\s*$/.test(ln.trim())) {
        var blk = []; i++;
        while (i < L.length && L[i].trim() !== '!!') { blk.push(L[i]); i++; }
        i++;
        out.push(at(at0, '<div class="key">' + parse(blk.join('\n'), at0 + 1) + '</div>'));
        continue;
      }
      /* 짧은 한 줄 강조 — !! 텍스트 !! */
      if (/^!!/.test(ln) && /!!\s*$/.test(ln)) {
        out.push(at(at0, '<div class="key">' + inline(esc(ln.replace(/^!!|!!\s*$/g, ''))) + '</div>'));
        i++; continue;
      }
      if (/^###\s/.test(ln)) { out.push(at(at0, '<h3>' + inline(esc(ln.slice(4))) + '</h3>')); i++; continue; }
      if (/^##\s/.test(ln))  { out.push(at(at0, '<h2>' + inline(esc(ln.slice(3))) + '</h2>')); i++; continue; }
      if (/^#\s/.test(ln))   { out.push(at(at0, '<h2>' + inline(esc(ln.slice(2))) + '</h2>')); i++; continue; }
      if (/^<figure/.test(ln)) {                       /* 이미지 블록은 그대로 통과 */
        var fg = [];
        while (i < L.length && !/<\/figure>/.test(L[i])) { fg.push(L[i]); i++; }
        fg.push(L[i] || ''); i++;
        out.push(at(at0, fg.join('\n')));
        continue;
      }
      if (/^>\s?/.test(ln)) {
        var q = [];
        while (i < L.length && /^>\s?/.test(L[i])) { q.push(L[i].replace(/^>\s?/, '')); i++; }
        out.push(at(at0, '<blockquote><p>' + inline(esc(q.join(' '))) + '</p></blockquote>'));
        continue;
      }
      if (/^[-*]\s/.test(ln)) {
        var it = [];
        while (i < L.length && /^[-*]\s/.test(L[i])) { it.push(L[i].slice(2)); i++; }
        out.push(at(at0, '<ul>' + it.map(function (t) {
          return '<li>' + inline(esc(t)) + '</li>';
        }).join('') + '</ul>'));
        continue;
      }
      if (/^---\s*$/.test(ln)) { out.push(at(at0, '<hr>')); i++; continue; }

      /* 시뮬레이션 인용이 한 줄에 혼자 있으면 → 글 안에 통째로 끼워 넣습니다.
         («…는 {{Sim-RLE}} 에서 볼 수 있다» 처럼 문장 속에 있으면 그냥 링크)
         액자는 util.js 의 simFrames 가 채웁니다. 여기서 주소를 굳혀 두면
         글(posts/)과 미리보기(맨 위)의 깊이가 달라 한쪽이 깨집니다.      */
      var simLine = simLineOf(ln);
      if (simLine) {
        out.push(at(at0,
          '<div class="sim-embed" data-sim="' + esc(simLine[1]) + '"' +
          (simLine[2] && simLine[2].trim()
            ? ' data-opts="' + esc(simLine[2].trim()) + '"' : '') + '>' +
          '<p class="sim-fallback">‹' + esc(simLine[1]) +
          '› 시뮬레이션 — 브라우저에서 열면 움직입니다.</p></div>'));
        i++; continue;
      }

      if (/^\s*$/.test(ln)) { i++; continue; }

      /* ── 문단 ────────────────────────────────────────
         빈 줄이 나올 때까지 모읍니다. 도중에 나오는 $$…$$ 는 문단 밖으로
         내보내지 않고 안에 품습니다. 한 문장이 수식을 가운데 두고 이어질 때
         (…대략적인 꼴은 / $$…$$ / 의 꼴이다) 앞뒤가 따로 떨어진 문단이 되어
         글이 뚝뚝 끊겨 보이던 문제를 없애기 위해서입니다. LaTeX 과 같은 방식.  */
      var chunks = [], txt = [];
      function flushTxt() {
        if (txt.length) { chunks.push(inline(esc(txt.join(' ')))); txt = []; }
      }
      while (i < L.length && !/^\s*$/.test(L[i]) &&
             !/^(#|```|>|[-*]\s|---|!!|:::|<figure)/.test(L[i]) &&
             !isSimLine(L[i])) {
        if (/^\$\$/.test(L[i])) {
          var m = [], oneLine = /^\$\$[\s\S]*\$\$\s*$/.test(L[i]);
          if (oneLine) {
            m.push(L[i].replace(/^\$\$/, '').replace(/\$\$\s*$/, ''));
            i++;
          } else {
            i++;
            while (i < L.length && !/^\$\$\s*$/.test(L[i])) { m.push(L[i]); i++; }
            i++;
          }
          flushTxt();
          chunks.push('$$' + esc(m.join('\n')) + '$$');
          continue;
        }
        txt.push(L[i]); i++;
      }
      flushTxt();
      /* 어떤 규칙에도 걸리지 않고 한 줄도 못 모으면 그 줄을 그냥 소비합니다.
         (예: 닫히지 않은 !!) 이 안전장치가 없으면 i 가 멈춰 무한 루프에 빠집니다. */
      if (!chunks.length) { chunks.push(inline(esc(L[i] || ''))); i++; }
      out.push(at(at0, '<p>' + chunks.join('\n') + '</p>'));
    }
    return out.join('\n');
  }

  /* ── 미리보기 ────────────────────────────────────── */
  /* 번호는 글 한 편마다 1 부터 — 최상위에서만 초기화합니다 */
  function parseDoc(src) { resetEnv(); return parse(src); }
  function bodyHTML() { return parseDoc(ed.value); }
  /* 내보내는 글 파일에는 편집용 줄번호를 남기지 않습니다 */
  function bodyHTMLClean() { return parseDoc(ed.value).replace(/ data-src="\d+"/g, ''); }

  /* ── 접힌 글 정보 한 줄 ────────────────────────────
     정보 칸을 접어 두는 대신, 무엇이 들어 있고 무엇이 비었는지는 늘
     보여야 합니다. 안 그러면 기본 분류(에세이)인 채로, 또는 요약 없이
     저장하고도 모릅니다.                                            */
  function drawInfo() {
    var cat = F.cat.value.trim(), tags = tagArr();
    var none = function (s) { return '<em>' + s + '</em>'; };
    var part = [
      cat ? esc(U.catPath(cat, ' › ')) : none('분류 없음'),
      F.date.value ? F.date.value.replace(/-/g, '.') : none('날짜 없음'),
      tags.length ? esc(tags.join(', ')) : none('태그 없음')
    ];
    if (!F.summary.value.trim()) part.push(none('요약 없음'));
    if (F.pinned.checked) part.push('홈에 고정');
    $('#info-line').innerHTML = part.join('<b>·</b>');
    /* 파일명 칸 앞의 날짜도 여기서 맞춥니다. 예전에는 날짜 칸의 input 사건만
       들었는데, «수정» 과 초안 갈아타기는 값을 직접 넣어 사건이 안 나므로
       «날짜» 라는 글자가 그대로 남아 있었습니다.                        */
    $('#f-fname-date').textContent = F.date.value || '날짜';
  }

  function refresh() {
    var pv = $('#preview');

    if (MODE === 'post') {
      pv.innerHTML =
        '<div class="post-head"><h1>' + esc(F.title.value || '제목 없음') + '</h1>' +
        '<div class="post-meta"><span class="post-date">' +
        (F.date.value || '').replace(/-/g, '.') + '</span>' +
        tagArr().map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') +
        '</div></div><div class="post-body">' + bodyHTML() + '</div>';

      /* 미리보기에서도 인용 마크를 실제 자료 정보로 보여줌 */
      pv.querySelectorAll('.cite[data-ref]').forEach(function (mk) {
        var id = mk.getAttribute('data-ref');
        var r = (S.library || []).filter(function (x) { return x.ref === id; })[0];
        var sn = document.createElement('span');
        sn.className = 'sidenote sidenote--ref';
        sn.innerHTML = r
          ? '<span class="sn-cite">[' + r.ref + ']</span> ' + esc(r.title) +
            (r.author ? ' · ' + esc(r.author) : '') + (r.year ? ' (' + r.year + ')' : '')
          : '<span class="sn-cite">[' + esc(id) + ']</span> 자료정리집에 없는 인용입니다';
        mk.parentNode.replaceChild(sn, mk);
      });

      if (window.renderMathInElement) {
        window.renderMathInElement(pv, {
          delimiters: [{ left: '$$', right: '$$', display: true },
                       { left: '$', right: '$', display: false }],
          throwOnError: false
        });
      }
      /* 시뮬레이션 인용도 미리보기에서 그대로 살립니다.
         한 글자 칠 때마다 미리보기를 다시 그리므로, 이미 채워 둔 액자는
         그대로 두고(dataset.ready) 새로 생긴 것만 채웁니다.          */
      U.simFrames(pv, { reuse: true });

      if (window.hljs) {
        pv.querySelectorAll('pre code').forEach(function (c) { window.hljs.highlightElement(c); });
      }
      drawInfo();

    } else {
      /* 자료 · 문제 · 연구 — 실제 페이지에 어떻게 보일지 그대로 렌더 */
      pv.innerHTML = '<p class="pv-note">실제 페이지에 이렇게 표시됩니다</p>' + itemPreview();
    }

    genRegister();
    save();
  }

  var tagHTML = U.tags;
  function itemPreview() {
    if (MODE === 'library') {
      return '<ul class="ref-list"><li class="ref">' +
        '<div class="ref-body">' +
          '<div class="ref-title">' + esc(val('l-title') || '자료 제목') + '</div>' +
          '<div class="ref-src">' + esc(val('l-author')) +
            (val('l-year') ? ' · ' + esc(val('l-year')) : '') + '</div>' +
          (val('l-desc') ? '<p class="ref-desc">' + esc(val('l-desc')) + '</p>' : '') +
          '<div class="row-tags">' + tagHTML(listOf('l-tags')) + '</div>' +
        '</div>' +
        '<span class="ref-fmt tag tag--dim">' + esc(({ LINK: '링크', BOOK: '책' })[val('l-fmt')] || val('l-fmt') || 'PDF') + '</span>' +
        '<button class="ref-id">[' + esc(val('l-ref') || 'Ref-XX') + ']</button>' +
      '</li></ul>';
    }
    if (MODE === 'problem') {
      var dl = { easy: '쉬움', mid: '보통', hard: '어려움' }[val('p-diff')] || val('p-diff');
      return '<ul class="prob-list"><li class="prob">' +
        '<div class="prob-head">' +
          '<h3 class="prob-title">' + esc(val('p-title') || '문제 제목') + '</h3>' +
          '<div class="prob-meta">' + tagHTML(listOf('p-tags')) +
            '<span class="tag tag--dim">' + dl + '</span></div>' +
        '</div>' +
        (val('p-note') ? '<p class="prob-note">' + esc(val('p-note')) + '</p>' : '') +
        '<p class="prob-date mono">' + val('p-date').replace(/-/g, '.') + '</p>' +
      '</li></ul>';
    }
    var linked = val('r-post');
    return '<ul class="cards"><li><div class="card card--static">' +
      '<p class="card-meta">' + esc(val('r-kind') || 'PROJECT') + ' · ' + esc(val('r-year')) + '</p>' +
      '<p class="card-title">' + esc(val('r-title') || '제목') + '</p>' +
      '<p class="card-desc">' + esc(val('r-desc')) + '</p>' +
      '<div class="row-tags">' + tagHTML(listOf('r-tags')) + '</div>' +
      (linked ? '<p class="card-link mono">관련 글 →</p>' : '') +
    '</div></li></ul>';
  }

  var t = null;
  function queue() { clearTimeout(t); t = setTimeout(refresh, 220); }
  Object.keys(F).forEach(function (k) {
    F[k].addEventListener(F[k].type === 'checkbox' ? 'change' : 'input', queue);
  });
  ed.addEventListener('input', queue);
  document.querySelectorAll('.w-fields input, .w-fields select').forEach(function (el) {
    el.addEventListener('input', queue);
    el.addEventListener('change', queue);
  });

  /* ── 자동 저장 ─────────────────────────────────────
     초안 여러 개를 오갑니다. 칸 나누기의 까닭은 파일 위쪽 DRAFT_* 주석에. */
  function lsGet(k) {
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
  }
  /* 비공개 모드나 저장 공간이 꽉 차면 setItem 이 던집니다. 예전에는 조용히
     삼켰는데, 초안이 여러 개면 «저장된 줄 알았는데 아니었다» 가 훨씬
     아프므로 헤더의 «자동 저장됨» 자리에 알립니다.                   */
  function lsSet(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { return false; }
  }
  function draftList() {
    var a = lsGet(DRAFT_LIST);
    return Object.prototype.toString.call(a) === '[object Array]' ? a : [];
  }
  function setList(a) { return lsSet(DRAFT_LIST, a); }
  function newId() {
    return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  var curId = null;

  function save() {
    if (!curId) return;                 /* 초안을 지우는 도중에는 되살리지 않습니다 */
    var d = {
      title: F.title.value, cat: F.cat.value, date: F.date.value,
      tags: F.tags.value, summary: F.summary.value,
      slug: F.slug ? F.slug.value : '',
      editing: window.WRITE && window.WRITE.editing || null,
      pinned: F.pinned.checked, body: ed.value
    };
    var ok = lsSet(DRAFT_KEY + curId, d);

    /* 목록에는 제목과 시각만 — 본문까지 넣으면 타자마다 전부 다시 씁니다 */
    var list = draftList(), hit = false, i;
    for (i = 0; i < list.length; i++) {
      if (list[i].id !== curId) continue;
      list[i].title = d.title; list[i].editing = !!d.editing;
      list[i].updated = Date.now(); hit = true; break;
    }
    if (!hit) list.unshift({ id: curId, title: d.title,
                             editing: !!d.editing, updated: Date.now() });
    ok = setList(list) && ok;

    var s = $('#w-saved');
    s.textContent = ok ? '자동 저장됨' : '저장 실패 — 저장 공간 확인';
    s.classList.toggle('w-saved--bad', !ok);
    if (ok) {
      s.classList.add('flash');
      setTimeout(function () { s.classList.remove('flash'); }, 400);
    }
    updateCount();
  }

  /* 초안 하나를 화면에 붓습니다 */
  function apply(d) {
    d = d || {};
    F.title.value = d.title || '';
    F.cat.value = d.cat || 'essay';
    F.date.value = d.date || todayStr();
    F.tags.value = d.tags || '';
    F.summary.value = d.summary || '';
    if (F.slug) F.slug.value = d.slug || '';
    F.pinned.checked = !!d.pinned;
    ed.value = d.body || '';
    /* 새로고침하거나 초안을 갈아타도 «고치는 중» 상태가 따라옵니다.
       editing 이 없을 때 markEditing(null) 을 «반드시» 불러야 합니다 —
       안 그러면 앞 초안의 띠가 남아, 새로 쓴 글이 엉뚱한 글을 덮어씁니다. */
    var mark = function () {
      if (!window.WRITE || !window.WRITE.markEditing) return;
      window.WRITE.markEditing(d.editing ? d.editing.id : null,
                               d.editing ? d.editing.kind : 'post');
    };
    /* 첫 restore() 때는 compose.js 가 아직 안 왔으므로 값만 적어 두고,
       띠는 compose.js 가 도착해서 세웁니다. 예전에는 setTimeout(…, 0) 으로
       미뤘는데, 그 스크립트가 0초보다 늦게 도착하면 띠가 안 서고 곧이은
       자동 저장이 «고치는 중 아님» 을 초안에 적어 버렸습니다. 그 뒤로 이름을
       바꿔 저장하면 같은 글이 두 벌 남습니다 (새로고침만 해도 그랬습니다).
       compose.js 가 와 있으면 «곧바로» 불러야 합니다 — 미루면 «수정» 으로 글을
       불러올 때 newDraft() 의 markEditing(null) 이 뒤늦게 터져 띠를 지웁니다. */
    if (window.WRITE && window.WRITE.markEditing) mark();
    else if (window.WRITE) window.WRITE.editing = d.editing || null;
  }

  function openDraft(id) {
    if (id === curId) return;
    save();                              /* 보던 것을 먼저 확정하고 */
    curId = id;
    lsSet(DRAFT_CUR, id);
    apply(lsGet(DRAFT_KEY + id));
    refresh();
  }

  function newDraft() {
    save();
    curId = newId();
    lsSet(DRAFT_CUR, curId);
    apply(null);
    refresh();
    return curId;
  }

  function deleteDraft(id) {
    /* curId 를 먼저 비웁니다 — 아래 openDraft/newDraft 안의 save() 가
       방금 지운 초안을 목록에 도로 넣어 버리지 않게.                 */
    var wasCur = (id === curId);
    if (wasCur) curId = null;
    try { localStorage.removeItem(DRAFT_KEY + id); } catch (e) {}
    setList(draftList().filter(function (x) { return x.id !== id; }));
    if (!wasCur) { updateCount(); return; }
    var rest = draftList();
    /* 마지막 하나를 지웠으면 빈 초안으로 갈아탑니다 —
       편집칸이 갈 곳 없이 남는 상태를 만들지 않으려고.               */
    if (rest.length) openDraft(rest[0].id); else newDraft();
  }

  function restore() {
    /* 옛 단일 초안을 첫 초안으로 옮겨 옵니다 (쓰던 글이 날아가지 않게) */
    var old = lsGet(DRAFT_OLD);
    if (old) {
      var oid = newId();
      lsSet(DRAFT_KEY + oid, old);
      setList([{ id: oid, title: old.title || '',
                 editing: !!old.editing, updated: Date.now() }].concat(draftList()));
      lsSet(DRAFT_CUR, oid);
      try { localStorage.removeItem(DRAFT_OLD); } catch (e) {}
    }

    var list = draftList();
    var id = lsGet(DRAFT_CUR);
    /* 가리키는 칸이 실제로 없으면(다른 탭에서 지웠거나) 가장 최근 것으로 */
    if (!id || !lsGet(DRAFT_KEY + id)) id = list.length ? list[0].id : null;
    if (!id) id = newId();
    curId = id;
    lsSet(DRAFT_CUR, id);
    if (!list.filter(function (x) { return x.id === id; }).length) {
      list.unshift({ id: id, title: '', editing: false, updated: Date.now() });
      setList(list);
    }
    apply(lsGet(DRAFT_KEY + id));
  }

  /* ── 초안 목록 (헤더의 «초안 n ▾») ───────────────── */
  var dWrap = $('#w-drafts'), dBtn = $('#btn-drafts'),
      dMenu = $('#draft-menu'), dNum = $('#draft-n');

  function when(t) {
    var s = Math.floor((Date.now() - (t || 0)) / 1000);
    if (s < 60) return '방금';
    if (s < 3600) return Math.floor(s / 60) + '분 전';
    if (s < 86400) return Math.floor(s / 3600) + '시간 전';
    if (s < 86400 * 7) return Math.floor(s / 86400) + '일 전';
    var d = new Date(t);
    return (d.getMonth() + 1) + '.' + d.getDate();
  }
  function updateCount() { if (dNum) dNum.textContent = draftList().length || 1; }

  function drawMenu() {
    if (!dMenu) return;
    var list = draftList().slice().sort(function (a, b) {
      return (b.updated || 0) - (a.updated || 0);
    });
    dMenu.innerHTML =
      '<div class="draft-list">' + list.map(function (d) {
        return '<div class="draft-row' + (d.id === curId ? ' on' : '') + '">' +
          '<button type="button" class="draft-item" data-open="' + esc(d.id) + '">' +
            /* 제목에 수식이 있을 수 있습니다 — 목록에는 KaTeX 가 닿지 않으므로
               다른 목록들과 똑같이 U.mathify 로 근사치를 씁니다.        */
            '<span class="dm-title">' +
              (d.title ? U.mathify(d.title) : '<em>제목 없음</em>') + '</span>' +
            (d.editing ? '<span class="dm-tag">수정</span>' : '') +
            '<span class="dm-when">' + when(d.updated) + '</span>' +
          '</button>' +
          '<button type="button" class="dm-x" data-del="' + esc(d.id) + '" ' +
                  'title="이 초안을 지웁니다" aria-label="초안 지우기">×</button>' +
        '</div>';
      }).join('') + '</div>' +
      '<button type="button" class="draft-new" data-new="1">+ 새 초안</button>';
    updateCount();
  }

  function closeMenu() {
    if (!dMenu || dMenu.hidden) return;
    dMenu.hidden = true;
    dBtn.setAttribute('aria-expanded', 'false');
  }

  if (dBtn) {
    dBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (dMenu.hidden) { drawMenu(); dMenu.hidden = false; dBtn.setAttribute('aria-expanded', 'true'); }
      else closeMenu();
    });
    dMenu.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-open],[data-del],[data-new]') : null;
      if (!b) return;
      if (b.hasAttribute('data-new')) { closeMenu(); newDraft(); return; }
      if (b.hasAttribute('data-open')) { closeMenu(); openDraft(b.getAttribute('data-open')); return; }
      var id = b.getAttribute('data-del');
      var it = draftList().filter(function (x) { return x.id === id; })[0] || {};
      var body = (lsGet(DRAFT_KEY + id) || {}).body || '';
      if ((it.title || body.trim()) &&
          !confirm('초안 «' + (it.title || '제목 없음') + '» 을 지울까요?')) return;
      deleteDraft(id);
      drawMenu();
    });
    /* Esc 를 document 에 걸면 전체화면 나가기(compose.js)까지 같이 터집니다.
       목록이 열려 있을 때 초점은 항상 이 안에 있으므로 여기서만 받습니다. */
    dWrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !dMenu.hidden) { closeMenu(); dBtn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!dMenu.hidden && !dWrap.contains(e.target)) closeMenu();
    });
  }

  /* ── «보기 ▾» 와 «⋯» 메뉴 ─────────────────────────
     고르면 닫힙니다. Esc 를 document 에 걸지 않은 까닭은 위 초안 목록과
     같습니다 — 전체화면 나가기까지 같이 터집니다.                     */
  function popMenu(wrapId, btnId, menuId) {
    var wrap = $('#' + wrapId), btn = $('#' + btnId), menu = $('#' + menuId);
    if (!wrap || !btn || !menu) return;
    function set(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    }
    btn.addEventListener('click', function () { set(menu.hidden); });
    menu.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('button')) set(false);
    });
    wrap.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || menu.hidden) return;
      e.stopPropagation();
      set(false); btn.focus();
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !wrap.contains(e.target)) set(false);
    });
  }
  popMenu('view-wrap', 'btn-view', 'view-menu');
  popMenu('act-wrap', 'btn-more', 'act-menu');

  $('#btn-clear').addEventListener('click', function () {
    if (!confirm('작성 중인 내용을 모두 지울까요?')) return;
    F.title.value = ''; F.tags.value = ''; F.summary.value = '';
    F.pinned.checked = false; ed.value = '';
    refresh();
  });

  /* ── 모드 (글 / 자료 / 문제 / 연구) ────────────── */
  var MODE = 'post';
  var G = function (id) { return document.getElementById(id); };
  var MODE_LABEL = { post: '글 작성', library: '자료 등록',
                     problem: '문제 등록', research: '연구·프로젝트 등록' };

  function setMode(m) {
    MODE = m;
    document.querySelectorAll('#w-modes button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === m);
    });
    document.querySelectorAll('[data-for]').forEach(function (el) {
      var f = el.getAttribute('data-for');
      if (f === 'other') el.hidden = (m === 'post');
      else el.hidden = (f !== m && ['post', 'library', 'problem', 'research'].indexOf(f) >= 0);
    });
    document.body.classList.toggle('mode-post', m === 'post');
    document.body.classList.toggle('mode-other', m !== 'post');
    /* 정보 접기는 글 모드에서만 — 다른 모드는 입력칸이 곧 내용이라 늘 펼칩니다 */
    var open = m !== 'post' || isOpen('w-open-info');
    document.querySelectorAll('.w-fields').forEach(function (el) {
      el.classList.toggle('collapsed', !open);
    });
    /* 모드 이름표는 이제 헤더의 탭 자체가 대신합니다 (있을 때만 갱신) */
    var lbl = $('#w-mode-label');
    if (lbl) lbl.textContent = MODE_LABEL[m];
    document.body.setAttribute('data-crumb', '~ / <b>' + MODE_LABEL[m] + '</b>');
    var cr = document.querySelector('.topbar .crumb');
    if (cr) cr.innerHTML = '~ / <b>' + MODE_LABEL[m] + '</b>';
    refresh();
  }
  document.querySelectorAll('#w-modes button').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
  });
  $('#go-register').addEventListener('click', function () {
    document.querySelector('.w-tabs button[data-tab="register"]').click();
  });

  /* ── 글 정보 · 서식 단추 줄 접기 ────────────────────
     둘 다 «접힌 채» 가 기본입니다. 서식은 슬래시 메뉴·단축키·드래그
     서식바가 다 하고, 정보는 글마다 한 번만 만지기 때문입니다.
     예전 칸(w-open-fields · w-open-toolbar)은 열기만 해도 '1' 을 적어
     두어서, 직접 고른 값인지 알 수 없습니다. 그대로 읽으면 쓰던 사람
     에게는 영영 펼쳐진 채로 보이므로 이름을 새로 지었습니다. 같은 일이
     없게 이제는 «눌렀을 때만» 적습니다.                              */
  function isOpen(key) {
    try { return localStorage.getItem(key) === '1'; } catch (e) { return false; }
  }
  try {
    localStorage.removeItem('w-open-fields');
    localStorage.removeItem('w-open-toolbar');
  } catch (e) {}
  function bindToggle(btnId, key, attr, targetSel) {
    var btn = G(btnId);
    function apply(open) {
      btn.setAttribute(attr, String(open));
      document.querySelectorAll(targetSel).forEach(function (el) {
        el.classList.toggle('collapsed', !open);
      });
    }
    apply(isOpen(key));
    btn.addEventListener('click', function () {
      var open = btn.getAttribute(attr) !== 'true';
      apply(open);
      try { localStorage.setItem(key, open ? '1' : '0'); } catch (e) {}
    });
  }
  bindToggle('tg-fields', 'w-open-info', 'aria-expanded', '.w-fields');
  bindToggle('tg-toolbar', 'w-open-tools', 'aria-pressed', '.w-toolbar');

  /* 자료 분류 후보 + 연구의 '연결할 글' 목록 채우기 */
  $('#lib-cat-list').innerHTML = catOptions(S.library);
  G('r-post').innerHTML = '<option value="">— 없음 —</option>' +
    (S.posts || []).map(function (p) {
      return '<option value="' + p.file + '">' + esc(p.title) + '</option>';
    }).join('');

  function val(id) { return (G(id) && G(id).value || '').trim(); }
  function listOf(id) {
    return val(id).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function q(s) { return "'" + String(s).replace(/'/g, "\\'") + "'"; }
  function arr(a) { return '[' + a.map(q).join(', ') + ']'; }

  /* 파일명 칸 — '자동' 을 누르면 제목에서 다시 만듭니다 (날짜 부분은 drawInfo) */
  (function () {
    var auto = $('#f-slug-auto');
    if (auto) {
      auto.addEventListener('click', function () {
        F.slug.value = autoSlug();
        queue();
      });
    }
    F.title.addEventListener('input', function () {
      if (F.slug && !F.slug.value.trim()) F.slug.placeholder = autoSlug();
    });
  }());

  /* 본문에 쓴 [[글 연결]] 을 모아 links 로 만듭니다.
     이걸 넣어야 글 아래 «인용한 글 / 이 글을 인용한 글» 과
     글 지도의 화살표가 생깁니다. 손으로 적을 필요가 없습니다. */
  function bodyLinks() {
    var out = [], re = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, m;
    while ((m = re.exec(ed.value))) {
      var t = m[1].trim();
      var hit = (S.posts || []).filter(function (p) {
        return p.title === t || p.file === t;
      })[0];
      if (hit && out.indexOf(hit.file) < 0 && hit.file !== fileBase() + '.html') {
        out.push(hit.file);
      }
    }
    return out;
  }

  /* ── 등록 코드 생성 ──────────────────────────────── */
  var LAST_REG = null;

  function genRegister() {
    var entry = '', where = '', steps = '', tip = '', commitMsg = '';

    if (MODE === 'post') {
      entry =
        "    { title: " + q(F.title.value || '제목') + ",\n" +
        "      file: '" + fileBase() + ".html',\n" +
        "      category: '" + (F.cat.value || 'essay') + "',\n" +
        "      date: '" + F.date.value + "',\n" +
        "      tags: " + arr(tagArr()) + ",\n" +
        (F.pinned.checked ? "      pinned: true,\n" : "") +
        "      links: " + arr(bodyLinks()) + ",\n" +
        "      summary: " + q(F.summary.value || '') + " },";
      where = "content.js 의 posts: [ 아래에 붙여 넣기";
      steps = '<li>내려받은 파일을 <code>jongdal/posts/</code> 폴더에 넣습니다.</li>' +
              '<li>아래 코드를 <code>assets/data/content.js</code> 의 <code>posts: [</code> 바로 아래에 붙여 넣습니다.</li>' +
              '<li>터미널에서 아래 명령을 실행합니다.</li>';
      tip = '분류에 새 이름을 쓰면 왼쪽 트리에 항목이 자동으로 생깁니다. 한글 이름표는 ' +
            '<code>labels</code> 에 <code>' + (F.cat.value || 'essay') + ": '한글이름'</code> 을 추가하세요.";
      commitMsg = '새 글: ' + (F.title.value || '제목');

    } else if (MODE === 'library') {
      entry =
        "    { ref: '" + (val('l-ref') || 'Ref-XX') + "',\n" +
        "      title: " + q(val('l-title') || '자료 제목') + ",\n" +
        "      author: " + q(val('l-author')) + ",\n" +
        "      year: " + (val('l-year') || 'null') + ",\n" +
        "      fmt: '" + (val('l-fmt') || 'PDF') + "',\n" +
        "      category: '" + (val('l-cat') || 'misc') + "',\n" +
        "      url: " + q(val('l-url') || '#') + ",\n" +
        "      desc: " + q(val('l-desc')) + ",\n" +
        "      tags: " + arr(listOf('l-tags')) + " },";
      where = "content.js 의 library: [ 아래에 붙여 넣기";
      steps = (val('l-fmt') === 'LINK' ? '' :
              '<li>PDF 파일을 <code>jongdal/assets/files/</code> 폴더에 넣습니다.</li>') +
              '<li>아래 코드를 <code>assets/data/content.js</code> 의 <code>library: [</code> 바로 아래에 붙여 넣습니다.</li>' +
              '<li>터미널에서 아래 명령을 실행합니다.</li>';
      tip = '등록하면 글에서 <code>{{' + (val('l-ref') || 'Ref-XX') +
            '}}</code> 로 인용할 수 있고, 새 분류를 쓰면 트리에 자동으로 생깁니다.';
      commitMsg = '자료 추가: ' + (val('l-title') || '자료');

    } else if (MODE === 'problem') {
      entry =
        "    { title: " + q(val('p-title') || '문제 제목') + ",\n" +
        "      date: '" + val('p-date') + "',\n" +
        "      diff: '" + val('p-diff') + "',\n" +
        "      tags: " + arr(listOf('p-tags')) + ",\n" +
        "      url: " + q(val('p-url') || '#') + ",\n" +
        "      note: " + q(val('p-note')) + " },";
      where = "content.js 의 problems: [ 아래에 붙여 넣기";
      steps = '<li>아래 코드를 <code>assets/data/content.js</code> 의 <code>problems: [</code> 바로 아래에 붙여 넣습니다.</li>' +
              '<li>터미널에서 아래 명령을 실행합니다.</li>';
      tip = '주소를 비워 두면 링크 없이 제목만 표시됩니다. 날짜는 홈 활동 잔디에도 반영됩니다.';
      commitMsg = '문제 추가: ' + (val('p-title') || '문제');

    } else {
      entry =
        "    { title: " + q(val('r-title') || '제목') + ",\n" +
        "      kind: '" + (val('r-kind') || 'PROJECT') + "',\n" +
        "      year: " + (val('r-year') || 'null') + ",\n" +
        "      desc: " + q(val('r-desc')) + ",\n" +
        "      tags: " + arr(listOf('r-tags')) + ",\n" +
        "      url: " + q(val('r-url') || '#') + ",\n" +
        "      post: " + (val('r-post') ? q(val('r-post')) : 'null') + " },";
      where = "content.js 의 research: [ 아래에 붙여 넣기";
      steps = '<li>아래 코드를 <code>assets/data/content.js</code> 의 <code>research: [</code> 바로 아래에 붙여 넣습니다.</li>' +
              '<li>터미널에서 아래 명령을 실행합니다.</li>';
      tip = '연결할 글을 고르면 카드가 그 글로 이어지고, 아니면 주소로 이어집니다.';
      commitMsg = '연구 추가: ' + (val('r-title') || '제목');
    }

    /* 폴더 직접 저장(save.js)이 쓰도록 보관 */
    LAST_REG = {
      key:  { post: 'posts', library: 'library', problem: 'problems', research: 'research' }[MODE],
      idKey: MODE === 'library' ? 'ref' : (MODE === 'post' ? 'file' : 'title'),
      idVal: MODE === 'library' ? (val('l-ref') || '')
           : MODE === 'post' ? fileBase() + '.html'
           : (val(MODE === 'problem' ? 'p-title' : 'r-title') || ''),
      text: entry,
      msg:  commitMsg
    };
    G('gen-entry').textContent = entry;
    G('reg-where').textContent = where;
    G('reg-steps').innerHTML = steps;
    G('reg-tip').innerHTML = tip;
    G('gen-git').textContent =
      'cd C:\\Users\\songh\\jongdal\n' +
      'git add -A\n' +
      'git commit -m "' + commitMsg + '"\n' +
      'git push';
  }

  /* ── 툴바 ────────────────────────────────────────── */

  /* 모든 자동 삽입은 이 함수를 거칩니다.
     ed.value 를 직접 바꾸거나 setRangeText 를 쓰면 브라우저의 되돌리기 기록이
     통째로 지워져 Ctrl+Z 가 먹지 않습니다. execCommand 로 넣으면 사용자가
     직접 타이핑한 것과 똑같이 취급되어 Ctrl+Z / Ctrl+Shift+Z 가 살아 있습니다. */
  function applyEdit(from, to, text) {
    ed.focus();
    ed.setSelectionRange(from, to);
    var ok = false;
    try {
      ok = (text === '')
        ? document.execCommand('delete')
        : document.execCommand('insertText', false, text);
    } catch (err) { ok = false; }
    if (!ok) ed.setRangeText(text, from, to, 'end');   /* 지원하지 않는 환경 대비 */
    return ok;
  }

  function wrap(before, after, placeholder) {
    var s = ed.selectionStart, e = ed.selectionEnd;
    var sel = ed.value.slice(s, e) || placeholder || '';
    applyEdit(s, e, before + sel + after);
    ed.setSelectionRange(s + before.length, s + before.length + sel.length);
    queue();
  }
  function insert(text) {
    var s = ed.selectionStart, e = ed.selectionEnd;
    applyEdit(s, e, text);
    ed.setSelectionRange(s + text.length, s + text.length);
    queue();
  }
  var INS = {
    h2:     ['\n## ', '\n', '제목'],
    h3:     ['\n### ', '\n', '소제목'],
    bold:   ['**', '**', '굵게'],
    italic: ['*', '*', '기울임'],
    list:   ['\n- ', '\n', '항목'],
    quote:  ['\n> ', '\n', '인용문'],
    code:   ['`', '`', 'code'],
    fence:  ['\n```cpp\n', '\n```\n', '// 코드를 여기에'],
    imath:  ['$', '$', 'x^2'],
    math:   ['\n$$\n', '\n$$\n', 'f(x) = x^2'],
    key:    ['\n!!', '!!\n', '핵심 결론'],
    thm:    ['\n:::정리 \n', '\n:::\n', '내용'],
    proof:  ['\n:::증명\n', '\n:::\n', '증명 내용'],
    sn:     ['^[', ']', '여백에 들어갈 설명'],
    link:   ['[', '](https://)', '링크 텍스트']
  };
  document.querySelectorAll('[data-ins]').forEach(function (b) {
    b.addEventListener('click', function () {
      var a = INS[b.getAttribute('data-ins')];
      if (a) wrap(a[0], a[1], a[2]);
    });
  });

  /* ── 이미지 넣기 ─────────────────────────────────── */
  $('#btn-img').addEventListener('click', function () {
    var name = prompt('assets/img/ 안의 파일명을 입력하세요\n예: my-diagram.svg');
    if (!name) return;
    var cap = prompt('캡션 (없으면 비워 두세요)') || '';
    insert('\n<figure>\n  <img src="../assets/img/' + name + '" alt="' + (cap || '그림') + '">\n' +
      (cap ? '  <figcaption><span class="fig-no">Fig.</span>' + cap + '</figcaption>\n' : '') +
      '</figure>\n');
  });

  /* ── 선택 목록 (글 연결 / 자료 인용) ─────────────── */
  var picker = $('#picker'), pq = $('#picker-q'), plist = $('#picker-list');
  var pmode = null, pdata = [];

  function placePicker() {
    var tb = document.querySelector('.w-toolbar');
    var body = document.querySelector('.w-body');
    if (!tb || !body) return;
    /* 툴바 바로 아래에 뜨도록 (편집칸을 밀지 않음) */
    picker.style.top = (tb.offsetTop + tb.offsetHeight + 8) + 'px';
  }

  var selBefore = { start: 0, end: 0 };
  function openPicker(mode) {
    if (pmode === mode && !picker.hidden) { picker.hidden = true; pmode = null; return; }
    pmode = mode;
    /* 목록을 누르면 편집칸 선택이 풀리므로 미리 적어 둡니다 */
    selBefore = { start: ed.selectionStart, end: ed.selectionEnd };
    pdata = mode === 'wiki'
      ? (S.posts || []).map(function (p) {
          return { main: p.title, sub: (S.labels[p.category] || p.category) + ' · ' + p.date,
                   find: (p.tags || []).join(' ') + ' ' + p.category,
                   file: p.file, title: p.title };
        })
      /* 인용 목록에는 자료와 시뮬레이션이 함께 뜹니다 — 넣는 방법이 같으니까 */
      : (S.sims || []).map(function (r) {
          return { main: r.title, sub: '시뮬레이션 · ' + r.ref,
                   find: (r.tags || []).join(' ') + ' ' + (r.category || '') + ' ' + (r.desc || '') +
                         ' 시뮬레이션 sim',
                   ins: '{{' + r.ref + '}}' };
        }).concat((S.library || []).map(function (r) {
          return { main: r.title, sub: r.ref + ' · ' + (r.author || ''),
                   find: (r.tags || []).join(' ') + ' ' + r.category + ' ' + (r.desc || ''),
                   ins: '{{' + r.ref + '}}' };
        }));
    picker.hidden = false;
    placePicker();
    pq.value = '';
    pq.placeholder = mode === 'wiki' ? '연결할 글 검색…' : '인용할 자료 · 시뮬레이션 검색…';
    drawPicker('');
    pq.focus();
  }
  function closePicker() { picker.hidden = true; pmode = null; }

  /* 바깥을 누르거나 Esc 로 닫기 */
  document.addEventListener('mousedown', function (e) {
    if (picker.hidden) return;
    var t = e.target;
    if (!t || t.nodeType !== 1) { closePicker(); return; }
    if (picker.contains(t) || t.closest('#btn-wiki, #btn-cite')) return;
    closePicker();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !picker.hidden) { closePicker(); ed.focus(); }
  });
  window.addEventListener('resize', function () { if (!picker.hidden) placePicker(); });
  function drawPicker(q) {
    var s = q.toLowerCase();
    var hits = pdata.filter(function (d) {
      return U.matches(d.main + ' ' + d.sub + ' ' + (d.find || ''), s);
    });
    plist.innerHTML = hits.length
      ? hits.map(function (d, i) {
          return '<li data-i="' + pdata.indexOf(d) + '">' + esc(d.main) +
                 '<span class="pk-sub">' + esc(d.sub) + '</span></li>';
        }).join('')
      : '<li class="pk-empty">결과 없음</li>';
  }
  pq.addEventListener('input', function () { drawPicker(pq.value); });
  plist.addEventListener('click', function (e) {
    var li = e.target.closest('li[data-i]');
    if (!li) return;
    var d = pdata[+li.getAttribute('data-i')];
    if (d.ins) {
      /* 자료 인용은 고른 글자를 지우지 않고 그 뒤에 붙입니다.
         («범위 최소 질의{{Ref-A02}}» 처럼 문장이 그대로 남아야 합니다) */
      ed.setSelectionRange(selBefore.end, selBefore.end);
      insert(d.ins);
      closePicker();
      return;
    }
    /* 글 연결 — 글자를 고르고 눌렀다면 그것을 보이는 이름으로 씁니다.
       예) "ε-N 논법" 을 고르고 «수열의 극한» 을 누르면
           [[수열의 극한|ε-N 논법]] 이 되어, 문장은 그대로 두고
           누르면 수열의 극한 글로 갑니다.                         */
    var sel = ed.value.slice(selBefore.start, selBefore.end).trim();
    ed.setSelectionRange(selBefore.start, selBefore.end);
    insert(sel && sel !== d.title ? '[[' + d.title + '|' + sel + ']]'
                                  : '[[' + d.title + ']]');
    closePicker();
  });
  $('#btn-wiki').addEventListener('click', function () { openPicker('wiki'); });
  $('#btn-cite').addEventListener('click', function () { openPicker('cite'); });

  /* ── 미리보기에서 문장을 고르면 편집칸에서도 같은 곳을 선택 ──
     미리보기는 마크다운이 렌더된 결과라 글자가 완전히 같지 않을 수
     있으므로, 공백을 무시한 비교로 가장 그럴듯한 위치를 찾습니다.  */
  function syncFromPreview() {
    /* Ctrl+클릭은 sync.js 가 정확한 줄로 보내므로 여기선 손대지 않습니다 */
    if (window.WRITE && window.WRITE.syncGuard && window.WRITE.syncGuard()) return;
    var sel = document.getSelection();
    if (!sel || sel.isCollapsed) return;
    var pv = $('#preview');
    var node = sel.anchorNode;
    if (!node || !pv.contains(node.nodeType === 1 ? node : node.parentNode)) return;

    var picked = sel.toString().replace(/\s+/g, ' ').trim();
    if (picked.length < 2) return;

    /* 편집칸 원문에서 공백을 지운 사본을 만들고, 위치를 되짚을 지도를 남김 */
    var raw = ed.value, bare = '', map = [];
    for (var i = 0; i < raw.length; i++) {
      if (!/\s/.test(raw[i])) { bare += raw[i]; map.push(i); }
    }
    var needle = picked.replace(/\s+/g, '');
    var at = bare.indexOf(needle);

    /* 통째로 못 찾으면 앞부분만으로 다시 시도 */
    if (at < 0 && needle.length > 10) {
      var head = needle.slice(0, Math.max(10, Math.floor(needle.length / 2)));
      at = bare.indexOf(head);
      if (at >= 0) needle = head;
    }
    if (at < 0) return;

    var from = map[at];
    var to = map[Math.min(at + needle.length - 1, map.length - 1)] + 1;

    ed.focus();
    ed.setSelectionRange(from, to);
    /* 선택한 줄이 보이도록 스크롤 */
    var before = raw.slice(0, from).split('\n').length - 1;
    var lineH = parseFloat(getComputedStyle(ed).lineHeight) || 22;
    ed.scrollTop = Math.max(0, before * lineH - ed.clientHeight / 3);
    ed.classList.add('flash-find');
    setTimeout(function () { ed.classList.remove('flash-find'); }, 700);
  }
  $('#preview').addEventListener('mouseup', function () { setTimeout(syncFromPreview, 0); });
  $('#preview').addEventListener('touchend', function () { setTimeout(syncFromPreview, 0); });

  /* ── 탭 ──────────────────────────────────────────── */
  document.querySelectorAll('.w-tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.w-tabs button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      ['preview', 'register', 'help'].forEach(function (n) {
        document.getElementById('tab-' + n).hidden = (n !== b.getAttribute('data-tab'));
      });
    });
  });

  /* ── 복사 버튼 ───────────────────────────────────── */
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var el = document.querySelector(b.getAttribute('data-copy'));
      navigator.clipboard.writeText(el.textContent).then(function () {
        b.textContent = '복사됨 ✓'; b.classList.add('ok');
        setTimeout(function () { b.textContent = '복사'; b.classList.remove('ok'); }, 1500);
      });
    });
  });

  /* ── 내보내기 ────────────────────────────────────── */
  function download(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  $('#exp-md').addEventListener('click', function () {
    var fm = '---\ntitle: ' + F.title.value + '\ncategory: ' + F.cat.value +
             '\ndate: ' + F.date.value + '\ntags: [' + F.tags.value + ']' +
             '\nsummary: ' + F.summary.value + '\n---\n\n';
    download(fileBase() + '.md', fm + ed.value, 'text/markdown');
  });

  /* 글 파일 전체 HTML — 내려받기와 폴더 직접 저장이 함께 씁니다 */
  function buildPostHTML() {
    var catLabel = (S.labels || {})[F.cat.value] || F.cat.value;
    var tagHTML = tagArr().map(function (t) {
      return '<span class="tag">' + esc(t) + '</span>';
    }).join('\n            ');

    var html = '<!doctype html>\n<html lang="ko">\n<head>\n' +
      '  <meta charset="UTF-8">\n' +
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
      '  <meta name="description" content="' + esc(F.summary.value || F.title.value) + '">\n' +
      '  <title>' + esc(F.title.value) + ' — ' + TAB_NAME + '</title>\n' +
      '  <meta property="og:type" content="article">\n' +
      '  <meta property="og:title" content="' + esc(F.title.value) + '">\n' +
      '  <meta property="og:description" content="' + esc(F.summary.value) + '">\n' +
      '  <meta property="og:image" content="https://jongdalsae11.github.io/assets/og.png">\n' +
      '  <meta name="twitter:card" content="summary_large_image">\n' +
      '  <link rel="icon" href="../assets/favicon.svg">\n' +
      '  <link rel="preconnect" href="https://fonts.googleapis.com">\n' +
      '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
      '  <link rel="stylesheet" href="https://hangeul.pstatic.net/hangeul_static/css/nanum-square-neo.css">\n' +
      '  <link rel="stylesheet" href="https://hangeul.pstatic.net/hangeul_static/css/maru-buri.css">\n' +
      '  <link href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap" rel="stylesheet">\n' +
      '  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">\n' +
      /* theme.js 는 CSS 보다 먼저, defer 없이 — 밝게로 골라 둔 사람에게
         먹색이 번쩍 지나가지 않게 (theme.js 머리말 참고)            */
      '  <script src="../assets/js/theme.js"><\/script>\n' +
      '  <link rel="stylesheet" href="../assets/css/base.css">\n' +
      '  <link rel="stylesheet" href="../assets/css/layout.css">\n' +
      '  <link rel="stylesheet" href="../assets/css/components.css">\n' +
      '  <link rel="stylesheet" href="../assets/css/post.css">\n' +
      '</head>\n<body data-crumb="글 / ' + esc(catLabel) +
      ' / <b>' + esc(F.title.value) + '</b>">\n' +
      '  <main id="main">\n    <div class="page page--post">\n      <article>\n' +
      '        <div class="post-head">\n          <h1>' + esc(F.title.value) + '</h1>\n' +
      '          <div class="post-meta">\n            <span class="post-date">' +
      F.date.value.replace(/-/g, '.') + '</span>\n' +
      (tagHTML ? '            ' + tagHTML + '\n' : '') +
      '          </div>\n        </div>\n' +
      '        <div class="post-body">\n' + bodyHTMLClean() + '\n        </div>\n' +
      '        <section class="backlinks"></section>\n' +
      /* 원고 보존 — '수정' 기능이 이걸 읽어 그대로 되살립니다 (화면에는 안 보임) */
      '        <script type="text/markdown" class="post-src">\n' +
      ed.value.replace(/<\/(script)/gi, '<\\/$1') + '\n        <\/script>\n' +
      '      </article>\n      <div class="margin-col"></div>\n    </div>\n  </main>\n' +
      '  <footer><p>&copy; 2026</p></footer>\n' +
      '  <script>window.ROOT=\'..\'<\/script>\n' +
      '  <script src="../assets/data/content.js"><\/script>\n' +
      '  <script src="../assets/js/util.js"><\/script>\n' +
      '  <script src="../assets/js/nav.js"><\/script>\n' +
      '  <script src="../assets/js/progress.js"><\/script>\n' +
      '  <script defer src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"><\/script>\n' +
      '  <script src="../assets/js/code.js"><\/script>\n' +
      '  <script src="../assets/js/post.js"><\/script>\n' +
      '  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script>\n' +
      '  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"\n' +
      '    onload="renderMathInElement(document.body,{delimiters:[{left:\'$$\',right:\'$$\',display:true},{left:\'$\',right:\'$\',display:false}],throwOnError:false})"><\/script>\n' +
      '</body>\n</html>\n';

    return html;
  }

  $('#exp-html').addEventListener('click', function () {
    if (!F.title.value.trim()) { alert('제목을 입력해 주세요.'); F.title.focus(); return; }
    var html = buildPostHTML();
    download(fileBase() + '.html', html, 'text/html');

    /* 내려받으면 등록 탭으로 자동 이동 */
    document.querySelector('.w-tabs button[data-tab="register"]').click();
    document.querySelectorAll('.w-steps li').forEach(function (li) { li.classList.add('on'); });
  });

  /* compose.js(태그 추천·수정 기능)가 쓰는 창구 */
  window.WRITE = {
    F: F, ed: ed, G: G, $: $, S: S, applyEdit: applyEdit,
    setMode: setMode, refresh: refresh, fileBase: fileBase, tagArr: tagArr,
    getMode: function () { return MODE; },
    /* «수정» 으로 올린 글을 불러올 때 compose.js 가 부릅니다 —
       쓰던 초안을 덮지 않고 새 칸에 담기게.                        */
    newDraft: newDraft,
    buildPostHTML: buildPostHTML,
    genRegister: genRegister,
    lastReg: function () { return LAST_REG; },
    /* 수식 라이브러리를 못 받아왔을 때 조용히 원문만 보여 주지 않고 알려 줍니다 */
    mathFailed: function () {
      var pv = $('#preview');
      if (!pv || document.getElementById('math-warn')) return;
      var p = document.createElement('p');
      p.id = 'math-warn';
      p.className = 'pv-note pv-warn';
      p.textContent = '수식 라이브러리(KaTeX)를 불러오지 못해 $…$ 가 그대로 보입니다. ' +
                      '네트워크를 확인하고 새로고침해 주세요.';
      pv.insertBefore(p, pv.firstChild);
    }
  };

  /* 늦게 도착하는 CDN 스크립트를 놓치지 않도록 한 번 더 */
  window.addEventListener('load', function () { refresh(); });

  restore();
  if (!G('p-date').value) G('p-date').value = todayStr();
  if (!G('r-year').value) G('r-year').value = new Date().getFullYear();
  setMode('post');
})();
