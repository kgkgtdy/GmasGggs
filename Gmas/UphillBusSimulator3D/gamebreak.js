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
window.Y8ExternEval = function (allowGamePause) {
  setTimeScale('1', toBool(allowGamePause));
  window.focus();
};
window.Y8ExternEvalReward = function (allowGamePause) {
  sendUnity('SetRewardCallback', 'false');
  sendUnity('DisableRewardLoader');
  setTimeScale('1', toBool(allowGamePause));
  window.focus();
};
