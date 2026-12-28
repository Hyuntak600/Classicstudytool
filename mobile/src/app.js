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

  /* ---- 로그인: 안드로이드만(아이폰은 애플 로그인을 함께 넣어야 해서 아직 숨김). 미리보기는 화면만 보인다 ---- */
  if (!native || C.getPlatform() === 'android') document.documentElement.classList.add('sj-login');

  /* 시험판(미리보기 서버)에서만: Google 설정 없이 동기화를 써 보는 시험 계정. 운영 서버에는 이 길이 없다(404) */
  if (window.__SJ_TEST_LOGIN && (!native || C.getPlatform() === 'android')) {
    var view = document.getElementById('view-account');
    var addTest = function () {
      var box = view && view.querySelector('.sj-ac-login');
      if (!box || box.querySelector('.sj-app-test') || !window.SJ_sync) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'sj-acct-btn sj-app-test';
      b.textContent = '시험 계정으로 로그인';
      b.onclick = function () {
        b.disabled = true;
        var fail = function () { b.disabled = false; if (window.SJ_notify) window.SJ_notify('로그인하지 못했어요. 다시 시도해 주세요.'); };
        window.SJ_sync.devLogin().then(function (j) { if (j && j.__status) fail(); }, fail);   // 서버 오류는 __status 로 돌아온다
      };
      box.lastElementChild.appendChild(b);
    };
    if (view) { new MutationObserver(addTest).observe(view, { childList: true, subtree: true }); addTest(); }
  }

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

  /* ---- 로그인: 기기 브라우저(Custom Tab)에서 Google 로그인 → 서버가 앱 주소로 돌려보냄 → 코드를 토큰으로 바꿈 ----
     Google 은 앱 안 웹 화면(WebView)에서의 로그인을 막는다(disallowed_useragent). 코드는 검증값을 가진 이 앱만 바꿀 수 있다 */
  var SERVER = window.__SJ_SERVER, BR = window.capacitorBrowser && window.capacitorBrowser.Browser;
  function openOutside(path) { if (BR) BR.open({ url: SERVER + path }).catch(function () {}); }
  function b64url(bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  if (SERVER && App && C.getPlatform() === 'android') {
    window.SJ_appLogin = function (startPath) {
      var verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (d) {
        localStorage.setItem('sjAppFlow', JSON.stringify({ v: verifier, at: Date.now() }));
        openOutside(startPath + '&app=1&challenge=' + b64url(new Uint8Array(d)) + '&lang=' + encodeURIComponent(window.UI_LANG || 'ko'));
      });
    };
    var done = function (url) {
      if (!url || url.indexOf('com.unstolenclassics.app://login') !== 0) return;
      var flow = null; try { flow = JSON.parse(localStorage.getItem('sjAppFlow')); } catch (e) {}
      if (!flow || Date.now() - flow.at > 15 * 60000) return;   // 이 앱이 시작하지 않았거나 이미 처리한 주소
      localStorage.removeItem('sjAppFlow');
      var code = (/[?&]code=([^&]+)/.exec(url) || [])[1];
      var back = function (result) { location.replace('index.html?sjLogin=' + result); };   // 그다음은 웹 코드가 한다(sj-sync-js)
      if (!code) return back('fail');
      fetch('/api/app/token', { method: 'POST', body: JSON.stringify({ code: decodeURIComponent(code), verifier: flow.v }) })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (j) { window.__SJ_token(j.token); back('ok'); }, function () { back('fail'); });
    };
    App.addListener('appUrlOpen', function (e) { done(e.url); });
    App.getLaunchUrl().then(function (r) { if (r) done(r.url); }).catch(function () {});   // 로그인하는 동안 앱이 꺼졌던 경우
  }

  /* 약관·개인정보 링크는 기기 브라우저로: 앱 화면을 떠나지 않아 로그인 창이 그대로 남는다 */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[target="_blank"]') : null;
    var href = a && a.getAttribute('href');
    if (!href || !SERVER || !/^[a-z-]+\.html$/.test(href)) return;
    e.preventDefault(); openOutside('/' + href);
  }, true);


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
