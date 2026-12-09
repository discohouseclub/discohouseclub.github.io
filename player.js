/* Disco House Club Radio player.

   Rebuilt from the page markup and from what nowplaying.js expects:
     #raudio   the <audio> element, src is the live stream
     #rplay    play/pause button, data-state="paused" | "playing"
     #rstate   status text next to the button
     #rvol     volume slider (0..1)
     #rviz     canvas above the controls
     (the chat drawer is handled by chat.js)

   nowplaying.js reads window.FC_STREAM (loadAt, playAt, stall, all in ms) to
   work out how far behind live the listener is, and listens for "fc:resync"
   on document. Both are kept here.

   The stream is live, so "pause" really means "disconnect": keeping the
   connection open would buffer audio and resume minutes behind. Pressing play
   again always joins at the live edge. */
(function () {
  var audio = document.getElementById('raudio');
  var btn = document.getElementById('rplay');
  if (!audio || !btn) return;

  var stateEl = document.getElementById('rstate');
  var vol = document.getElementById('rvol');
  var canvas = document.getElementById('rviz');
  var titleEl = document.getElementById('rtitle');
  var artistEl = document.getElementById('rartist');

  var STREAM = audio.getAttribute('data-src') || audio.getAttribute('src') || '';
  var want = false;        // does the listener want audio right now
  var retries = 0;
  var retryTimer = 0;
  var stallStart = 0;
  var started = false;     // has this connection produced sound yet

  var st = window.FC_STREAM = { loadAt: 0, playAt: 0, stall: 0 };

  function setState(label, playing) {
    if (stateEl) stateEl.textContent = label;
    btn.setAttribute('data-state', playing ? 'playing' : 'paused');
    btn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function resync() {
    document.dispatchEvent(new CustomEvent('fc:resync'));
  }

  function connect() {
    clearTimeout(retryTimer);
    started = false;
    st.loadAt = Date.now();
    st.playAt = 0;
    st.stall = 0;
    stallStart = 0;
    audio.src = STREAM;
    audio.load();
    setState('Connecting', true);
    var p = audio.play();
    if (p && p.catch) p.catch(function (err) {
      // Autoplay policy or a dead stream. Either way, hand control back.
      if (err && err.name === 'AbortError') return;   // we interrupted ourselves
      fail('Tap to retry');
    });
  }

  function disconnect() {
    clearTimeout(retryTimer);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();               // drops the HTTP connection
    st.loadAt = st.playAt = st.stall = 0;
    stallStart = 0;
    started = false;
  }

  function play() {
    want = true;
    retries = 0;
    connect();
  }

  function pause() {
    want = false;
    disconnect();
    setState('Tune in', false);
  }

  function fail(label) {
    want = false;
    disconnect();
    setState(label, false);
  }

  btn.addEventListener('click', function () {
    if (want) pause(); else play();
  });

  /* ---- audio events ---- */
  audio.addEventListener('playing', function () {
    if (!want) return;
    if (!started) {
      started = true;
      st.playAt = Date.now();
    } else if (stallStart) {
      st.stall += Date.now() - stallStart;
    }
    stallStart = 0;
    retries = 0;
    setState('Live', true);
    resync();
  });

  function stalled() {
    if (!want || !started || stallStart) return;
    stallStart = Date.now();
    setState('Buffering', true);
  }
  audio.addEventListener('waiting', stalled);
  audio.addEventListener('stalled', stalled);

  function dropped() {
    if (!want) return;
    // Live streams do not end. If one errors out or ends, the connection broke
    // or the station restarted. Try again a few times before giving up.
    if (retries >= 4) { fail('Stream offline'); return; }
    retries++;
    setState('Reconnecting', true);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { if (want) connect(); }, 1500 * retries);
  }
  audio.addEventListener('error', function () {
    // removing src on pause also fires an error; ignore it unless listening
    if (want && audio.getAttribute('src')) dropped();
  });
  audio.addEventListener('ended', dropped);

  /* ---- volume ---- */
  var VKEY = 'fc_radio_volume';
  try {
    var saved = parseFloat(localStorage.getItem(VKEY));
    if (!isNaN(saved) && saved >= 0 && saved <= 1 && vol) vol.value = saved;
  } catch (e) {}
  function applyVol() {
    if (!vol) return;
    audio.volume = parseFloat(vol.value);
    try { localStorage.setItem(VKEY, vol.value); } catch (e) {}
  }
  if (vol) { vol.addEventListener('input', applyVol); applyVol(); }

  /* ---- lock screen / media keys ---- */
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', play);
      navigator.mediaSession.setActionHandler('pause', pause);
      navigator.mediaSession.setActionHandler('stop', pause);
    } catch (e) {}
    var pushMeta = function () {
      if (!titleEl || typeof MediaMetadata === 'undefined') return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: titleEl.textContent || 'Disco House Club Radio',
        artist: artistEl ? artistEl.textContent : '',
        album: 'Disco House Club Radio'
      });
    };
    if (titleEl && window.MutationObserver) {
      new MutationObserver(pushMeta).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
    pushMeta();
  }

  /* ---- visualiser ----
     Drawn from a smooth moving pattern rather than from the audio itself.
     Reading the real signal needs the stream server to send CORS headers, and
     when it does not, the browser silences the audio instead of failing. A
     visualiser is not worth risking the sound for. */
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var BARS = 64, level = new Array(BARS).fill(0.04), t0 = performance.now();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var color = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim() || '#8b6bff';

    var frame = function (now) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      var playing = want && started && !stallStart && !reduce;
      var t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      var bw = W / BARS;
      for (var i = 0; i < BARS; i++) {
        var target = 0.04;
        if (playing) {
          var x = i / BARS;
          var kick = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 2.1)), 6);   // ~126 bpm pulse
          var body = 0.35 + 0.25 * Math.sin(t * 1.3 + i * 0.35) + 0.2 * Math.sin(t * 2.9 - i * 0.8);
          target = Math.max(0.05, (body * (1 - x * 0.6) + kick * 0.45 * (1 - x)) * (0.8 + 0.2 * Math.sin(i * 12.9898 + t * 7)));
        }
        level[i] += (target - level[i]) * (target > level[i] ? 0.35 : 0.12);
        var h = Math.max(2, Math.min(1, level[i]) * H);
        ctx.globalAlpha = 0.55 + 0.45 * level[i];
        ctx.fillStyle = color;
        ctx.fillRect(i * bw + 1, (H - h) / 2, Math.max(1, bw - 2), h);
      }
      ctx.globalAlpha = 1;
    };
    requestAnimationFrame(frame);
  }

  setState('Tune in', false);
})();
