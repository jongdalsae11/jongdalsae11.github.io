/* ============================================================
   rating.js — 온라인 저지 등급을 API 로 직접 가져옵니다

   손으로 적어 두면 반드시 낡습니다. 페이지를 열 때마다 공개 API 에서
   최신값을 받아 채웁니다. 못 받아오면(네트워크·차단·핸들 변경)
   미리 적어 둔 글자가 그대로 남으므로 화면이 비지 않습니다.

   백준(solved.ac)은 여기서 다루지 않습니다. solved.ac 가 다른 사이트의
   스크립트를 막아서(CORS) 등급 칸이 늘 «—» 로만 남아 있었습니다.
   지금은 about.html 이 패널 그림을 바로 붙입니다 — 그림은 막히지 않습니다.

     data-cf="핸들"         Codeforces — 등급 · 레이팅
   ============================================================ */

(function () {
  /* 등급별 색 — 사이트 팔레트와 부딪히지 않게 차분한 값으로 */
  var CF_COLOR = {
    newbie: '#9a9ab0', pupil: '#34d399', specialist: '#2dd4bf',
    expert: '#818cf8', 'candidate master': '#c084fc', master: '#fbbf24',
    'international master': '#fbbf24', grandmaster: '#fb7185',
    'international grandmaster': '#fb7185', 'legendary grandmaster': '#fb7185'
  };

  function fill(el, text, color, title) {
    el.textContent = text;
    if (color) el.style.color = color;
    if (title) el.title = title;
    el.classList.add('rating--live');
  }

  /* Codeforces */
  document.querySelectorAll('[data-cf]').forEach(function (el) {
    var h = el.getAttribute('data-cf');
    fetch('https://codeforces.com/api/user.info?handles=' + encodeURIComponent(h))
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        var u = (d.result || [])[0];
        if (!u) throw new Error('없는 핸들');
        var rank = (u.rank || '').toLowerCase();
        fill(el, (u.rank || '—') + (u.rating ? ' · ' + u.rating : ''),
             CF_COLOR[rank] || null,
             u.maxRating ? '최고 ' + u.maxRating + ' (' + (u.maxRank || '') + ')' : '');
      })
      .catch(function () {});
  });
}());
