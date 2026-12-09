/* Now playing readout.
   Runs on every page: fills the header pill, and the radio page player too
   when it's there. Everything degrades quietly, so if the feed fails or the
   station is off the page keeps whatever the build put in the markup. */
(function () {
  var url = window.FC_NOWPLAYING;
  if (!url) return;

  var pillLabel = document.getElementById('nplabel');
  var pillSong = document.getElementById('npsong');
  var pillGo = document.getElementById('npgo');
  var elTitle = document.getElementById('rtitle');
  var elArtist = document.getElementById('rartist');
  var elArt = document.getElementById('rart');

  var fallbackTitle = elTitle ? elTitle.textContent : '';
  var fallbackArtist = elArtist ? elArtist.textContent : '';
  var lastArt = '';
  var downSince = 0;      // when we first saw the station off
  var downTimer = 0;
  var lastSong = null;    // what is on screen
  var lastSeen = null;    // what the feed last reported, queued or not
  var pending = [];       // { due, info }, held until the listener catches up

  /* How far behind live the listener is, in seconds.

     BURST is the audio Shoutcast pushes the instant you connect, a station
     constant. Timed by ear against a real changeover at 29.95s, of which
     this browser's startup measured only 0.3s, so nearly all of it is the
     burst. Reading the socket suggested 21s and was wrong: the server keeps
     bursting past the first few seconds.

     Startup and any rebuffering are measured by player.js and added on top,
     so a slow connection is held back further, and a listener who stalls
     mid-session does not drift out of sync for the rest of it.

     Exact would mean reading the ICY metadata interleaved in the listener's
     own stream, which needs MediaSource and would break Safari and iOS. */
  var BURST = typeof window.FC_NOWPLAYING_DELAY === 'number'
    ? window.FC_NOWPLAYING_DELAY : 29.7;

  function listenerLag() {
    var a = document.getElementById('raudio');
    if (!a || a.paused || !a.currentTime) return 0;   // not listening here
    var st = window.FC_STREAM;
    if (!st || !st.playAt || !st.loadAt) return BURST;
    var startup = (st.playAt - st.loadAt) / 1000;     // buffering before play
    var stalled = (st.stall || 0) / 1000;             // dropped further back
    return BURST + startup + stalled;
  }

  function setArt(src) {
    if (!elArt || src === lastArt) return;
    lastArt = src;
    // The gradient lives in the stylesheet, so clearing the inline value
    // brings it back rather than leaving an empty square.
    elArt.style.backgroundImage = src ? 'url("' + src + '")' : '';
  }

  function apply(info) {
    var track = info && info.track;
    var title = '';
    var artist = '';

    // Prefer rawmeta: it's the untouched StreamTitle. Centova's parsed
    // track.title splits on every " - " and keeps the last piece, which turns
    // "What It Takes - Radio Edit" into "Radio Edit" and drops mix names.
    // Splitting on the first separator only keeps the whole title intact.
    var raw = info && info.rawmeta;
    if (raw) {
      var cut = raw.indexOf(' - ');
      if (cut > 0) {
        artist = raw.slice(0, cut).trim();
        title = raw.slice(cut + 3).trim();
      } else {
        title = raw.trim();
      }
    }

    if (!title && track) {
      artist = track.artist || '';
      title = track.title || '';
    }
    if (!title) return;

    var song = artist ? artist + ' - ' + title : title;
    if (song === lastSong) return;
    lastSong = song;

    if (pillSong) {
      pillSong.textContent = song;
      if (pillLabel) pillLabel.textContent = 'Now playing';
      if (pillGo) pillGo.textContent = ' · Listen live';
      var pill = document.getElementById('npill');
      if (pill) pill.title = 'Now playing: ' + song + '. Listen live.';
    }
    if (elTitle) elTitle.textContent = title;
    if (elArtist) elArtist.textContent = artist || fallbackArtist;

    // Centova hands back a grey nocover.png when a file has no embedded art.
    // The gradient we ship looks better than that, so treat it as no image.
    var art = (track && track.imageurl) || '';
    setArt(/nocover/i.test(art) ? '' : art);
  }

  function since(ms) {
    var m = Math.floor(ms / 60000);
    if (m < 1) return 'just now';
    if (m === 1) return 'for a minute';
    if (m < 60) return 'for ' + m + ' minutes';
    var h = Math.floor(m / 60);
    return 'for ' + h + (h === 1 ? ' hour' : ' hours');
  }

  var down = document.getElementById('rdown');

  /* The station is watched and restarted automatically, and a restart takes
     under a minute. Say that rather than invent a countdown we cannot keep:
     if the watchdog itself is not running, any promised time would be a lie. */
  function paintDown() {
    if (!down) return;
    var msg = 'The station is temporarily down. It restarts itself, so it should be '
            + 'back within a few minutes.';
    if (downSince) {
      var el = Date.now() - downSince;
      if (el > 30000) msg += ' Off air ' + since(el) + '.';
    }
    down.textContent = msg;
    down.hidden = false;
  }

  function offline() {
    // both, not just lastSong: leaving lastSeen set meant the next poll saw
    // the same track as already displayed and skipped it, so the pill stayed
    // on "Off air" after the station came back.
    lastSong = null;
    lastSeen = null;
    if (!downSince) downSince = Date.now();
    if (!downTimer) downTimer = setInterval(paintDown, 20000);
    paintDown();

    if (pillSong) {
      pillSong.textContent = 'Off air';
      if (pillLabel) pillLabel.textContent = 'Radio';
      if (pillGo) pillGo.textContent = '';
    }
    if (elTitle) elTitle.textContent = fallbackTitle;
    if (elArtist) elArtist.textContent = fallbackArtist;
    setArt('');
  }

  function backOnline() {
    if (!downSince) return;
    downSince = 0;
    if (downTimer) { clearInterval(downTimer); downTimer = 0; }
    if (down) { down.hidden = true; down.textContent = ''; }
  }

  function songOf(info) {
    var raw = info && info.rawmeta;
    if (raw) return raw.trim();
    var t = info && info.track;
    return t ? ((t.artist ? t.artist + ' - ' : '') + (t.title || '')) : '';
  }

  function drain() {
    var now = Date.now();
    while (pending.length && pending[0].due <= now) apply(pending.shift().info);
  }

  /* The feed carries the epoch second the encoder started the track, so the
     changeover is a known instant rather than "whenever the poll noticed".
     Scheduling from it takes the poll interval out of the error entirely.
     skew keeps it honest if the listener's clock is off. */
  var skew = 0;   // server clock minus local clock, in ms

  function dueAt(info) {
    var started = info && info.track && info.track.started;
    if (!started) return Date.now();                 // no timestamp, show now
    return (started * 1000) - skew + listenerLag() * 1000;
  }

  function handle(data) {
        var info = data && data.data && data.data[0];
        if (!info || info.server !== 'Online') { pending.length = 0; offline(); return; }
        backOnline();

        var song = songOf(info);
        if (song === lastSeen) return;
        lastSeen = song;

        if (listenerLag() < 1) { apply(info); return; }

        var due = dueAt(info);
        if (due <= Date.now()) apply(info);          // already past, catch up
        else pending.push({ due: due, info: info });
  }

  /* If the station will not serve the feed cross-origin with fetch, ask for it
     as JSONP instead (Centova supports ?callback=). Same data, different door. */
  function jsonp() {
    var cb = '__fcnp' + Date.now(), s = document.createElement('script'), done = false;
    function cleanup() { try { delete window[cb]; } catch (e) { window[cb] = undefined; }
      if (s.parentNode) s.parentNode.removeChild(s); }
    window[cb] = function (data) { done = true; handle(data); cleanup(); };
    s.onerror = cleanup;
    setTimeout(function () { if (!done) cleanup(); }, 8000);
    s.src = url + (url.indexOf('?') > -1 ? '&' : '?') + 'callback=' + cb;
    document.head.appendChild(s);
  }

  function poll() {
    fetch(url, { cache: 'no-store' })
      .then(function (r) {
        var d = r.headers.get('date');
        if (d) {
          var t = Date.parse(d);
          if (!isNaN(t)) skew = t - Date.now();
        }
        return r.json();
      })
      .then(handle)
      .catch(jsonp);
  }

  poll();
  // Shoutcast only publishes the change once the encoder rolls over, so a
  // slower poll than this leaves the title visibly lagging the audio.
  setInterval(poll, 3000);
  setInterval(drain, 500);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) poll();
  });
  // The player fires this the moment audio starts, to resync straight away.
  // Pressing play resets how far behind the listener is, so anything held
  // back was queued against the wrong offset.
  document.addEventListener('fc:resync', function () {
    pending.length = 0;
    lastSeen = null;
    poll();
  });

  // for checking the offset from the console
  window.FC_LAG = listenerLag;
  window.FC_DEBUG = function () {
    var st = window.FC_STREAM || {};
    return { burst: BURST,
             startup: st.playAt && st.loadAt ? (st.playAt - st.loadAt) / 1000 : null,
             stall: (st.stall || 0) / 1000,
             totalLag: listenerLag(),
             skewMs: skew, queued: pending.length,
             showing: lastSong, feedLast: lastSeen };
  };
})();
