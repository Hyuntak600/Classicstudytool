/* <head> 에서 먼저 실행: iOS 앱에는 '뒤로' 쓸기가 없으므로, shell.html 의 '홈 화면 앱' 왼쪽 끝 쓸기를 그대로 쓴다 */
(function () {
  var C = window.Capacitor;
  if (C && C.getPlatform && C.getPlatform() === 'ios') {
    try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: function () { return true; } }); } catch (e) {}
  }
})();
