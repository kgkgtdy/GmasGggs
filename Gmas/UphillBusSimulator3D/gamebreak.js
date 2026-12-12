/* Ad-free bridge for the Y8 build: the game calls these functions; with no ads they just resume play. */
var GO_NAME = 'IDNET(Idnet.cs)';
function getUnity() {
  var ui = window.unityInstance || window.gameInstance;
  return ui && typeof ui.SendMessage === 'function' ? ui : null;
}
function sendUnity(method, arg) {
  var ui = getUnity();
  if (!ui) return false;
  try {
    if (typeof arg === 'undefined') ui.SendMessage(GO_NAME, method);
    else ui.SendMessage(GO_NAME, method, String(arg));
    return true;
  } catch (e) { return false; }
}
function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (v == null) return false;
  var s = String(v).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'on';
}
function setTimeScale(value, allowGamePause) {
  sendUnity('SetAudio', value);
  if (allowGamePause) sendUnity('SetTimeScale', value);
}
window.InitExternEval = function () { getUnity(); };
// Behave like an ad that finished normally, so the game's "start"/"continue" flow proceeds.
window.Y8ExternEval = function (allowGamePause) {
  var allow = toBool(allowGamePause);
  setTimeScale('0', allow);
  setTimeout(function () {
    sendUnity('AdShown', 'shown');
    setTimeScale('1', allow);
    window.focus();
  }, 60);
};
window.Y8ExternEvalReward = function (allowGamePause) {
  var allow = toBool(allowGamePause);
  sendUnity('DisableRewardLoader');
  setTimeScale('0', allow);
  setTimeout(function () {
    sendUnity('SetRewardCallback', 'true');
    setTimeScale('1', allow);
    window.focus();
  }, 60);
};

// PreventStealing: blank on purpose.
window.PreventStealing = function () {};

/* Hook: the game's domain check downloads account.y8.com/api/v1/json/protection-lists.
   Answer that one request with an empty blacklist and an approved list that includes this page's host. */
(function () {
  var PROT = 'account.y8.com/api/v1/json/protection-lists';
  function body() {
    return JSON.stringify({
      approved_domains: [location.hostname, '.y8.com', 'y8.com', '.id.net', 'storage.y8.com'],
      blacklisted_urls: []
    });
  }
  var origOpen = XMLHttpRequest.prototype.open;
  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) {
    this._prot = String(url).indexOf(PROT) !== -1;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (this._prot) {
      var xhr = this, text = body();
      setTimeout(function () {
        Object.defineProperty(xhr, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(xhr, 'status', { value: 200, configurable: true });
        Object.defineProperty(xhr, 'responseText', { value: text, configurable: true });
        Object.defineProperty(xhr, 'response', { value: text, configurable: true });
        if (xhr.onreadystatechange) xhr.onreadystatechange();
        if (xhr.onload) xhr.onload();
        xhr.dispatchEvent(new Event('load'));
      }, 0);
      return;
    }
    return origSend.apply(this, arguments);
  };
  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (input) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (String(url).indexOf(PROT) !== -1) {
        return Promise.resolve(new Response(body(), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return origFetch.apply(this, arguments);
    };
  }
})();
