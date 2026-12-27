/* 휴대폰 앱에서만 도는 코드: 아래 탭 막대, 안드로이드 뒤로 단추, 상태 막대 색, 파일 내보내기.
   build.mjs 가 앱용 shell.html 끝에 넣는다. window.__APP_PREVIEW 는 브라우저에서 화면만 보는 미리보기(preview.html) */
(function () {
  'use strict';
  var C = window.Capacitor, native = !!(C && C.isNativePlatform && C.isNativePlatform());
  if (!native && !window.__APP_PREVIEW) return;
  document.documentElement.classList.add('sj-app');
  function T(x) { return window.SJ_t ? window.SJ_t(x) : x; }
  function activeId() { var v = document.querySelector('.view.active'); return v ? v.id : ''; }

  /* ---- 아래 탭 막대 ---- */
  function icon(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var TABS = [
    { label: '서재', icon: '<path d="M4 4.5h4v15H4zM9.5 4.5h4v15h-4zM15.2 5.6l3.6-1 3.7 13.9-3.6 1z"/>', on: function (v) { return v === 'view-hub'; }, go: function () { window.showView('view-hub'); } },
    { label: '단어장', icon: '<path d="M12 6.5C10 4.9 7 4.6 3.5 5v13c3.500-.400 6.500-.100 8.500 1.5 2-1.600 5-1.900 8.500-1.5V5C17 4.6 14 4.900 12 6.500zM12 6.5v13"/>', on: function (v) { return v.indexOf('view-vocab') === 0; }, go: function () { window.openVocabHome(); } },
    { label: '북마크', icon: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>', on: function (v) { return v === 'view-bookmarks'; }, go: function () { window.openBookmarks(); } },
    { label: '검색', icon: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', on: function () { return false; }, go: function () { window.openQuickSearch(); } }
  ];
  var bar = document.createElement('nav'); bar.className = 'sj-tabbar';
  TABS.forEach(function (t) {
    var b = document.createElement('button'); b.type = 'button';
    b.innerHTML = icon(t.icon) + '<span></span>';
    b.lastChild.textContent = T(t.label);
    b.onclick = t.go; t.el = b; bar.appendChild(b);
  });
  document.body.appendChild(bar);
  function mark() {
    var v = activeId();
    TABS.forEach(function (t) { if (t.on(v)) t.el.setAttribute('aria-current', 'page'); else t.el.removeAttribute('aria-current'); });
  }
  new MutationObserver(mark).observe(document.body, { attributes: true, attributeFilter: ['data-bg'] });   // showView 가 data-bg 를 바꾼다
  mark();

  if (!native) return;   // 아래는 기기 기능이 필요하다

  /* ---- 상태 막대 글자색을 테마에 맞춤 ---- */
  var bars = window.capacitorExports && window.capacitorExports.SystemBars;
  function paint() {
    if (!bars) return;
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    bars.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(function () {});
  }
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  paint();

  /* ---- 안드로이드 뒤로: 열린 창 닫기 → 앞 화면 → 서재 → 앱 내려놓기 ---- */
  var OPEN = '.info-panel.word-sheet.show, .ai-overlay.show, #qsOverlay.show, .vocab-flash-modal-overlay.show, .vocab-range-modal-overlay.show, #artView.in, #navMore.open, .mac-dd-menu, .mac-ng, #sjPrintDlg, #sjRecall, .sj-ov.show, .sc-overlay.show, .vw-pick, .vq-menu, .row-pick, #sjSizeBox, .font-pop.open, .split-menu';
  function shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }   // 닫혀서 안 보이는 것은 세지 않는다
  var App = window.capacitorApp && window.capacitorApp.App;
  if (App) App.addListener('backButton', function () {
    var dlg = document.querySelector('dialog[open]');
    if (dlg) { dlg.close(); return; }
    if (Array.prototype.some.call(document.querySelectorAll(OPEN), shown)) {
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return;
    }
    if (window.SJ_canBack && window.SJ_canBack()) history.back();
    else if (activeId() !== 'view-hub') window.showView('view-hub');
    else App.minimizeApp();
  });

  /* ---- 내보내기(Anki·Word·백업 JSON): 웹뷰는 a[download] 를 저장하지 못한다 → 임시 파일로 쓰고 공유 창을 연다 ---- */
  var FS = window.capacitorFilesystemPluginCapacitor, SH = window.capacitorShare;
  if (FS && SH) document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a || !/^blob:/.test(a.href)) return;
    e.preventDefault();
    var name = (a.getAttribute('download') || 'unstolen.txt').replace(/[\\/:*?"<>|]+/g, '_');
    fetch(a.href).then(function (r) { return r.blob(); }).then(function (blob) {
      return new Promise(function (ok, fail) {
        var rd = new FileReader();
        rd.onload = function () { ok(String(rd.result).replace(/^data:[^,]*,/, '')); };
        rd.onerror = fail; rd.readAsDataURL(blob);
      });
    }).then(function (data) {
      return FS.Filesystem.writeFile({ path: name, data: data, directory: FS.Directory.Cache });
    }).then(function (f) {
      return SH.Share.share({ title: name, files: [f.uri] });
    }).catch(function (err) {
      if (/cancel/i.test(String(err && err.message))) return;
      if (window.SJ_notify) window.SJ_notify(T('데이터를 내보내지 못했어요.'));
    });
  }, true);
})();
