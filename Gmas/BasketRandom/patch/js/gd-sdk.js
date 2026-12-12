// Ad-free stand-in for the GameDistribution SDK. The game only needs it to report "ready"
// and to answer ad requests; nothing here loads remote code or opens anything.
(function () {
  function ev(e) { try { window.GD_OPTIONS && window.GD_OPTIONS.onEvent && window.GD_OPTIONS.onEvent(e); } catch (err) {} }
  function ok() { return Promise.resolve(true); }
  var sdk = {
    AdType: { Rewarded: "rewarded", Interstitial: "interstitial", Preroll: "interstitial", Midroll: "interstitial", Display: "display" },
    getSession: ok,
    Interstitial: function () {},
    preloadAd: function () { ev({ name: "SDK_READY", message: "Everything is ready.", status: "success" }); return ok(); },
    cancelAd: ok,
    showAd: function (type) {
      if (type === "rewarded") ev({ name: "SDK_REWARDED_WATCH_COMPLETE", message: "Rewarded", status: "success" });
      ev({ name: "SDK_GAME_START", message: "No Message" });
      return ok();
    },
    showBanner: function () { ev({ name: "SDK_GAME_START", message: "No Message" }); return ok(); },
    sendEvent: function () {},
    openConsole: function () {},
    leaderboard: { addScore: function () {}, show: function () {} }
  };
  window.gdsdk = sdk;
  // The game's "go to URL" action calls window.op3n; do nothing instead of opening a page.
  window.op3n = function () { return null; };
  ev({ name: "SDK_READY", message: "Everything is ready.", status: "success" });
})();
