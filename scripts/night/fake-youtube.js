// Stand-in for https://www.youtube.com/iframe_api in headless checks (YouTube can't be reached from
// the cloud). Plays nothing: it keeps a clock and fires the same state changes as the real player.
// window.__fakeYT = { startDelayMs, duration } can be set before a load.
(function () {
  var S = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  var cfg = (window.__fakeYT = window.__fakeYT || { startDelayMs: 250, duration: 180, log: [] });
  function Player(container, opts) {
    var self = this;
    var el = typeof container === 'string' ? document.getElementById(container) : container;
    var frame = document.createElement('iframe');
    frame.setAttribute('data-fake-yt', '1');
    if (el && el.parentNode) el.parentNode.replaceChild(frame, el);
    this._f = frame; this._o = opts || {}; this._state = S.UNSTARTED; this._t = 0; this._at = 0; this._vid = ''; this._vol = 100; this._muted = false;
    this._timer = setInterval(function () {
      if (self._state === S.PLAYING && self.getCurrentTime() >= cfg.duration) { self._t = cfg.duration; self._set(S.ENDED); }
    }, 200);
    setTimeout(function () { self._emit('onReady', {}); }, 30);
  }
  Player.prototype._emit = function (name, extra) { var h = this._o.events && this._o.events[name]; if (h) h(Object.assign({ target: this }, extra)); };
  Player.prototype._set = function (s) { if (s === S.PLAYING) this._at = Date.now(); this._state = s; cfg.log.push([Date.now(), this._vid, s]); this._emit('onStateChange', { data: s }); };
  Player.prototype.loadVideoById = function (arg) {
    var self = this; this._vid = typeof arg === 'string' ? arg : arg.videoId; this._t = (arg && arg.startSeconds) || 0;
    this._set(S.BUFFERING);
    var vid = this._vid; setTimeout(function () { if (self._vid === vid) self._set(S.PLAYING); }, cfg.startDelayMs);
  };
  Player.prototype.cueVideoById = function (arg) { this._vid = typeof arg === 'string' ? arg : arg.videoId; this._t = 0; this._set(S.CUED); };
  Player.prototype.playVideo = function () { var self = this; if (!this._vid) return; if (this._state === S.CUED || this._state === S.ENDED) { this._set(S.BUFFERING); setTimeout(function () { self._set(S.PLAYING); }, cfg.startDelayMs); } else if (this._state !== S.PLAYING) this._set(S.PLAYING); };
  Player.prototype.pauseVideo = function () { if (this._state === S.PLAYING) { this._t = this.getCurrentTime(); this._set(S.PAUSED); } };
  Player.prototype.stopVideo = function () { this._t = 0; this._set(S.UNSTARTED); };
  Player.prototype.seekTo = function (t) { this._t = t; this._at = Date.now(); };
  Player.prototype.getCurrentTime = function () { return this._state === S.PLAYING ? this._t + (Date.now() - this._at) / 1000 : this._t; };
  Player.prototype.getDuration = function () { return this._vid ? cfg.duration : 0; };
  Player.prototype.getPlayerState = function () { return this._state; };
  Player.prototype.setVolume = function (v) { this._vol = v; };
  Player.prototype.getVolume = function () { return this._vol; };
  Player.prototype.mute = function () { this._muted = true; };
  Player.prototype.unMute = function () { this._muted = false; };
  Player.prototype.isMuted = function () { return this._muted; };
  Player.prototype.getVideoData = function () { return { video_id: this._vid }; };
  Player.prototype.getVideoLoadedFraction = function () { return 1; };
  Player.prototype.getIframe = function () { return this._f; };
  Player.prototype.destroy = function () { clearInterval(this._timer); };
  window.YT = { Player: Player, PlayerState: S, loaded: 1 };
  setTimeout(function () { if (typeof window.onYouTubeIframeAPIReady === 'function') window.onYouTubeIframeAPIReady(); }, 0);
})();
