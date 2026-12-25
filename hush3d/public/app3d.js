/* The Hunt - client. One screen at a time, one thumb on the stick. */

(function () {
  'use strict';

  var SESSION_KEY = 'hunt.session.v1';
  var NAME_KEY = 'hunt.name.v1';
  var CHARACTER_KEY = 'hush.character.v1';

  var CHARACTERS = [
    { id: 'hoodie', name: 'Hoodie', color: '#2a2d36' },
    { id: 'coat', name: 'Long coat', color: '#3d3a33' },
    { id: 'scrubs', name: 'Scrubs', color: '#9aa7a0' },
    { id: 'dress', name: 'Red dress', color: '#7c1a26' }
  ];

  var app = document.getElementById('app');
  var audioEl = document.getElementById('remote-audio');

  var socket = null;
  var toastTimer = null;
  var gameMounted = false;

  var state = {
    connected: false,
    session: readSession(),
    snap: null,
    name: localStorage.getItem(NAME_KEY) || '',
    joinCode: '',
    toast: '',
    confirm: null,
    character: localStorage.getItem(CHARACTER_KEY) || 'hoodie',
    voice: 'off',
    voiceNote: '',
    muted: false,
    offered: false,
    round: null,
    roundKey: '',
    explored: new Set(),
    cam: { x: 0, y: 0 },
    shown: { hunterX: 0, hunterY: 0 },
    input: { x: 0, y: 0 },
    minimap: null
  };

  // ------------------------------------------------------------ helpers

  function readSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.code && parsed.playerId && parsed.token) return parsed;
      return null;
    } catch (err) {
      return null;
    }
  }

  function saveSession(session) {
    state.session = session;
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (err) {
      /* private mode */
    }
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(text) {
    state.toast = text;
    paintToast();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      state.toast = '';
      paintToast();
    }, 3200);
  }

  function paintToast() {
    var el = document.getElementById('toast');
    if (!state.toast) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = state.toast;
  }

  function clock(ms) {
    var total = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' + s : s);
  }

  // ------------------------------------------------------------ screens

  function renderHome() {
    return '' +
      '<div class="screen">' +
        '<div class="hero">' +
          '<div class="mark">' +
            '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.6c-3.4 0-6.2 2.8-6.2 6.2 0 2.3 1.2 4.3 3.1 5.4l-1.1 7.2h8.4l-1.1-7.2c1.9-1.1 3.1-3.1 3.1-5.4 0-3.4-2.8-6.2-6.2-6.2Z" stroke="#c8102e" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="8.8" r="2.1" fill="#c8102e"/></svg>' +
            'Two phones &middot; one dark building' +
          '</div>' +
          '<h1>H<span>U</span>SH</h1>' +
          '<p>One of you hunts. One of you hides. The hunter sees the whole building and feels you getting closer. The hider sees a torch and nothing else.</p>' +
        '</div>' +
        '<section class="panel">' +
          '<div class="eyebrow">Your character</div>' +
          characterRow() +
          '<div class="fineprint">Your partner sees this one in the dark.</div>' +
        '</section>' +
        '<section class="panel solo-panel">' +
          '<div class="eyebrow">On your own tonight</div>' +
          '<button class="primary solo" data-action="solo">Play solo against the house</button>' +
          '<div class="fineprint">No second phone. The house hunts you, or hides from you.</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="eyebrow">Start a game with a partner</div>' +
          '<label class="field"><span>Your name</span>' +
            '<input type="text" id="name-create" maxlength="16" placeholder="Your name" value="' + esc(state.name) + '">' +
          '</label>' +
          '<button class="primary" data-action="create">Create a room</button>' +
          '<div class="fineprint">You get a four-letter code. Read it out to your partner.</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="eyebrow">Join a game</div>' +
          '<form data-form="join">' +
            '<label class="field"><span>Room code</span>' +
              '<input type="text" id="join-code" class="code-input" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="ABCD" value="' + esc(state.joinCode) + '">' +
            '</label>' +
            '<label class="field"><span>Your name</span>' +
              '<input type="text" id="name-join" maxlength="16" placeholder="Your name" value="' + esc(state.name) + '">' +
            '</label>' +
            '<button class="primary" type="submit">Join the room</button>' +
          '</form>' +
        '</section>' +
        '<div class="fineprint">Best of three. Roles swap every round. Voice chat is built in.</div>' +
      '</div>';
  }

  function characterRow() {
    return '<div class="chars">' +
      CHARACTERS.map(function (c) {
        return '<button type="button" class="char' + (state.character === c.id ? ' on' : '') + '" data-action="character" data-value="' + c.id + '">' +
          '<span class="swatch" style="background:' + c.color + '"></span>' +
          '<span class="cname">' + c.name + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  function characterName(id) {
    for (var i = 0; i < CHARACTERS.length; i += 1) if (CHARACTERS[i].id === id) return CHARACTERS[i].name;
    return 'Hoodie';
  }

  function levelCard(level, chosen, canPick) {
    return '<button type="button" class="level' + (level.id === chosen ? ' on' : '') + '"' +
      ' data-action="level" data-value="' + level.id + '"' + (canPick ? '' : ' disabled') + '>' +
      '<span class="lname"><span>' + esc(level.name) + '</span><span class="lnum">LVL ' + level.id + '</span></span>' +
      '<span class="lblurb">' + esc(level.blurb) + '</span>' +
      '<span class="lmeta">' + level.w + ' &times; ' + level.h + ' &middot; ' + level.spots + ' hiding spots</span>' +
    '</button>';
  }

  function voicePanel(snap) {
    var status = state.voice;
    var dot = status === 'on' ? 'on' : status === 'denied' ? 'off' : '';
    var copy;
    if (status === 'on') copy = 'Voice is on. You can hear each other.';
    else if (status === 'denied') copy = 'Voice is off - mic blocked or missing. The game plays fine without it.';
    else if (status === 'connecting') copy = 'Asking for the mic...';
    else copy = 'Turn on the mic to talk while you play.';
    return '<section class="panel">' +
      '<div class="eyebrow">Voice chat</div>' +
      '<div class="voice-row" style="margin-top:12px">' +
        '<span class="voice-dot ' + dot + '"></span>' +
        '<span class="voice-copy">' + esc(copy) + '</span>' +
      '</div>' +
      (status === 'on'
        ? '<button class="ghost" id="mute" data-action="mute">' + (state.muted ? 'Unmute the mic' : 'Mute the mic') + '</button>'
        : '<button class="ghost" data-action="voice">Turn on the mic</button>') +
      (snap && snap.voice && snap.voice.partnerReady && status !== 'on' ? '<div class="fineprint">Your partner has their mic on.</div>' : '') +
    '</section>';
  }

  function renderLobby(snap) {
    var isHost = snap.you === 'A';
    var partnerHere = snap.partner.present && snap.partner.connected;
    var letters = String(snap.code || '').split('');
    var chosen = snap.startLevel || 1;

    return '' +
      '<div class="screen">' +
        '<div class="mark">' +
          '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.6c-3.4 0-6.2 2.8-6.2 6.2 0 2.3 1.2 4.3 3.1 5.4l-1.1 7.2h8.4l-1.1-7.2c1.9-1.1 3.1-3.1 3.1-5.4 0-3.4-2.8-6.2-6.2-6.2Z" stroke="#c8102e" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="8.8" r="2.1" fill="#c8102e"/></svg>' +
          'HUSH' +
        '</div>' +
        '<section class="panel">' +
          '<div class="eyebrow">Room code</div>' +
          '<div class="code-row">' + letters.map(function (letter) { return '<div class="letter">' + esc(letter) + '</div>'; }).join('') + '</div>' +
          '<div class="players">' +
            '<div class="player"><div class="who">You</div><div class="name">' + esc(snap.youName) + '</div><div class="pchar">' + esc(characterName(snap.character)) + '</div></div>' +
            '<div class="player"><div class="who">Partner</div><div class="name">' + esc(partnerHere ? snap.partner.name : 'not here yet') + '</div>' +
              (partnerHere ? '<div class="pchar">' + esc(characterName(snap.partnerCharacter)) + '</div>' : '') + '</div>' +
          '</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="eyebrow">Level' + (isHost ? '' : ' &middot; the host picks') + '</div>' +
          '<div class="levels">' + snap.levels.map(function (level) { return levelCard(level, chosen, isHost); }).join('') + '</div>' +
          '<div class="fineprint">Every round moves up a level, and roles swap.</div>' +
        '</section>' +
        voicePanel(snap) +
        '<section class="panel">' +
          (isHost
            ? '<button class="primary" data-action="start"' + (partnerHere ? '' : ' disabled') + '>' +
                (partnerHere ? 'Start the game' : 'Waiting for your partner') + '</button>' +
              '<div class="fineprint">You hunt first. Then you hide.</div>'
            : '<div class="fineprint">Waiting for ' + esc(snap.partner.name || 'the host') + ' to start.</div>') +
          '<button class="ghost" data-action="leave">Leave the room</button>' +
        '</section>' +
      '</div>';
  }

  // ------------------------------------------------------------ game screen

  function mountGame() {
    if (gameMounted) return;
    gameMounted = true;
    app.innerHTML =
      '<div class="game" id="game">' +
        '<canvas id="board"></canvas>' +
        '<div class="hud">' +
          '<div class="left">' +
            '<div class="chip" id="chip-role">&mdash;</div>' +
            '<div class="chip" id="chip-time"><span class="big">2:00</span></div>' +
            '<div class="chip" id="chip-score">0 &ndash; 0</div>' +
          '</div>' +
          '<div class="right">' +
            '<canvas id="minimap" width="184" height="124" style="display:none"></canvas>' +
            '<button class="mute" id="mute" data-action="mute" aria-label="Mute voice">' + MIC_ON + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="signal" id="signal" style="display:none"><i></i></div>' +
        '<div class="controls">' +
          '<div class="stick" id="stick"><div class="knob" id="knob"></div></div>' +
          '<div class="actions" id="actions"></div>' +
        '</div>' +
        '<div id="overlay-slot"></div>' +
      '</div>';
    state.minimap = document.getElementById('minimap');
    bindStick();
    bindLook();
    resizeBoard();
    window.addEventListener('resize', resizeBoard);
    requestAnimationFrame(frame);
  }

  function unmountGame() {
    if (!gameMounted) return;
    gameMounted = false;
    window.removeEventListener('resize', resizeBoard);
    app.innerHTML = '';
  }

  function bindLook() {
    var cv = document.getElementById('board');
    if (!cv) return;
    var dragging = false;
    var lastX = 0;
    var lastY = 0;
    cv.addEventListener('pointerdown', function (event) {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      if (cv.setPointerCapture) cv.setPointerCapture(event.pointerId);
      Sound.ensure();
    });
    cv.addEventListener('pointermove', function (event) {
      if (!dragging) return;
      var dx = event.clientX - lastX;
      var dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      if (window.HushScene) window.HushScene.look(dx, dy);
    });
    var stop = function () { dragging = false; };
    cv.addEventListener('pointerup', stop);
    cv.addEventListener('pointercancel', stop);
    cv.addEventListener('pointerleave', stop);
  }

  function resizeBoard() {
    var cv = document.getElementById('board');
    if (!cv) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.floor(cv.clientWidth * dpr);
    cv.height = Math.floor(cv.clientHeight * dpr);
  }

  var MIC_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  var MIC_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16"/></svg>';

  var SPOT_COLORS = { locker: '#7fa6ff', table: '#c9a06a', curtain: '#b06ad0', cupboard: '#5fd6b4', bed: '#d06a8a', door: '#9aa0b4' };

  function frame() {
    var s = state.snap;
    if (!gameMounted) return;
    if (!s || !s.self || !state.round) {
      requestAnimationFrame(frame);
      return;
    }

    var map = state.round.level;
    var role = s.role || 'hider';

    state.cam.x += (s.self.x - state.cam.x) * 0.35;
    state.cam.y += (s.self.y - state.cam.y) * 0.35;

    if (role === 'hider' && !s.hidden) {
      var cx = Math.floor(s.self.x);
      var cy = Math.floor(s.self.y);
      for (var dy = -3; dy <= 3; dy += 1) {
        for (var dx = -3; dx <= 3; dx += 1) {
          var gx = cx + dx;
          var gy = cy + dy;
          if (gx < 0 || gy < 0 || gx >= map.w || gy >= map.h) continue;
          if (Math.hypot(gx + 0.5 - s.self.x, gy + 0.5 - s.self.y) <= 2.7) state.explored.add(gx + ',' + gy);
        }
      }
    }

    drawBoard(s, map, role);
    if (role === 'hunter') drawMinimap(s, map);
    updateAmbience(s, role, performance.now());
    updateHud(s, role);
    updateOverlay(s);
    updateSenses(s, role);

    requestAnimationFrame(frame);
  }

  function drawBoard(s, map, role) {
    if (!window.HushScene) return;
    window.HushScene.render(s, map, role, state.input, performance.now());
  }

  function drawMinimap(s, map, role) {
    var cv = document.getElementById('minimap');
    if (!cv) return;
    cv.style.display = 'block';
    if (window.HushScene) window.HushScene.minimap(cv, s, map, role);
  }

  // ------------------------------------------------------------ hud + feel

  var Sound = {
    ctx: null,
    ensure: function () {
      if (this.ctx) return this.ctx;
      try {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (Ctor) this.ctx = new Ctor();
      } catch (err) {
        this.ctx = null;
      }
      return this.ctx;
    },
    thump: function (strength) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 52;
        osc.connect(gain);
        gain.connect(ctx.destination);
        var now = ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.12 + strength * 0.22, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.25);
      } catch (err) {
        /* ignore */
      }
    },
    step: function (strength) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var bufferSize = Math.floor(ctx.sampleRate * 0.09);
        var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900 + strength * 900;
        var gain = ctx.createGain();
        gain.gain.value = 0.03 + strength * 0.1;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
      } catch (err) {
        /* ignore */
      }
    },
    handle: function (volume) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var vol = volume === undefined ? 1 : volume;
        var n = Math.floor(ctx.sampleRate * 0.06);
        var buf = ctx.createBuffer(1, n, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < n; i += 1) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1700;
        var g = ctx.createGain();
        g.gain.value = 0.2 * vol;
        src.connect(hp);
        hp.connect(g);
        g.connect(ctx.destination);
        src.start();
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var og = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 300;
        og.gain.setValueAtTime(0.001, now);
        og.gain.linearRampToValueAtTime(0.1 * vol, now + 0.005);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(og);
        og.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      } catch (err) {
        /* ignore */
      }
    },
    creak: function (opening, volume) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var vol = volume === undefined ? 1 : volume;
        if (vol <= 0.02) return;
        var dur = 0.85;
        var n = Math.floor(ctx.sampleRate * dur);
        var buf = ctx.createBuffer(1, n, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < n; i += 1) d[i] = Math.random() * 2 - 1;
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 11;
        var now = ctx.currentTime;
        var f0 = opening ? 380 : 640;
        var f1 = opening ? 940 : 280;
        bp.frequency.setValueAtTime(f0, now);
        bp.frequency.linearRampToValueAtTime(f1, now + dur);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.15 * vol, now + 0.1);
        g.gain.linearRampToValueAtTime(0.09 * vol, now + dur * 0.65);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        src.start(now);
        src.stop(now + dur);
        this.handle(vol * 0.8);
      } catch (err) {
        /* ignore */
      }
    },
    scare: function () {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sawtooth';
        var now = ctx.currentTime;
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.7);
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.85);
      } catch (err) {
        /* ignore */
      }
    }
  };

  var ambience = {
    started: false,
    rumble: null,
    rumbleGain: null,
    breath: null,
    breathGain: null,
    nextCreak: 0,
    lastX: 0,
    lastY: 0,
    walked: 0
  };

  function startAmbience(ctx) {
    if (ambience.started || !ctx) return;
    ambience.started = true;
    try {
      var master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);

      var drone = ctx.createGain();
      drone.gain.value = 0.05;
      drone.connect(master);
      [43, 58, 87].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        osc.type = i === 2 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        var g = ctx.createGain();
        g.gain.value = i === 2 ? 0.25 : 0.6;
        osc.connect(g);
        g.connect(drone);
        osc.start();
      });

      var lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      var lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain);
      lfoGain.connect(drone.gain);
      lfo.start();

      var noiseLen = Math.floor(ctx.sampleRate * 3);
      var noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      var nd = noiseBuf.getChannelData(0);
      for (var i = 0; i < noiseLen; i += 1) nd[i] = (Math.random() * 2 - 1) * 0.6;
      var air = ctx.createBufferSource();
      air.buffer = noiseBuf;
      air.loop = true;
      var airFilter = ctx.createBiquadFilter();
      airFilter.type = 'lowpass';
      airFilter.frequency.value = 380;
      var airGain = ctx.createGain();
      airGain.gain.value = 0.028;
      air.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(master);
      air.start();

      var rumble = ctx.createBufferSource();
      rumble.buffer = noiseBuf;
      rumble.loop = true;
      var rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 90;
      var rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0;
      rumble.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(master);
      rumble.start();
      ambience.rumble = rumble;
      ambience.rumbleGain = rumbleGain;

      var breath = ctx.createBufferSource();
      breath.buffer = noiseBuf;
      breath.loop = true;
      var breathFilter = ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.value = 620;
      breathFilter.Q.value = 0.8;
      var breathGain = ctx.createGain();
      breathGain.gain.value = 0;
      breath.connect(breathFilter);
      breathFilter.connect(breathGain);
      breathGain.connect(master);
      breath.start();
      ambience.breath = breath;
      ambience.breathGain = breathGain;
    } catch (err) {
      /* audio is a bonus, never a blocker */
    }
  }

  function creak() {
    var ctx = Sound.ensure();
    if (!ctx) return;
    try {
      var len = Math.floor(ctx.sampleRate * 1.1);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i += 1) {
        var env = Math.sin((i / len) * Math.PI);
        d[i] = (Math.random() * 2 - 1) * env * 0.5;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 9;
      var now = ctx.currentTime;
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(180, now + 0.9);
      var g = ctx.createGain();
      g.gain.value = 0.05;
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start();
    } catch (err) {
      /* ignore */
    }
  }

  function updateAmbience(s, role, now) {
    var ctx = Sound.ctx;
    if (!ctx) return;
    startAmbience(ctx);
    var prox = s.proximity || 0;
    var beat = s.heartbeat || 0;
    try {
      if (ambience.rumbleGain) {
        var target = role === 'hider' && !s.hidden ? 0.02 + prox * 0.16 : role === 'hunter' ? 0.015 : 0;
        var current = ambience.rumbleGain.gain.value;
        ambience.rumbleGain.gain.value = current + (target - current) * 0.06;
      }
      if (ambience.breathGain) {
        var bt = role === 'hider' && prox > 0.25 ? (0.012 + prox * 0.05) * (0.55 + 0.45 * Math.sin(now * 0.0042)) : 0;
        var bc = ambience.breathGain.gain.value;
        ambience.breathGain.gain.value = bc + (bt - bc) * 0.05;
      }
    } catch (err) {
      /* ignore */
    }
    if (now > ambience.nextCreak) {
      ambience.nextCreak = now + 9000 + Math.random() * 16000;
      creak();
    }

    // footsteps from real distance walked
    var dx = s.self.x - ambience.lastX;
    var dy = s.self.y - ambience.lastY;
    if (ambience.lastX || ambience.lastY) {
      ambience.walked += Math.hypot(dx, dy);
      if (ambience.walked > 0.62) {
        ambience.walked = 0;
        Sound.step(role === 'hunter' ? 0.75 : 0.45);
      }
    }
    ambience.lastX = s.self.x;
    ambience.lastY = s.self.y;
  }

  function vibrate(ms) {
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch (err) {
        /* iOS Safari has no Vibration API: the game carries on without it */
      }
    }
  }

  var senses = { nextBeat: 0, nextStep: 0, nextVibe: 0 };

  function updateSenses(s, role) {
    var now = performance.now();
    if (role === 'hunter') {
      var beat = s.heartbeat || 0;
      if (beat > 0.04 && now >= senses.nextBeat) {
        Sound.thump(beat);
        senses.nextBeat = now + (900 - beat * 620);
      }
      return;
    }
    var prox = s.proximity || 0;
    if (s.hidden) return;
    if (prox > 0.12 && now >= senses.nextStep) {
      Sound.step(prox);
      senses.nextStep = now + (900 - prox * 620);
    }
    if (prox > 0.35 && now >= senses.nextVibe) {
      vibrate(Math.round(30 + prox * 90));
      senses.nextVibe = now + Math.max(260, 1400 - prox * 1000);
    }
  }

  function nearestSpot(s, role) {
    if (!state.round) return null;
    var spots = state.round.level.spots;
    var best = null;
    var range = role === 'hunter' ? 1.7 : 1.0;
    for (var i = 0; i < spots.length; i += 1) {
      var spot = spots[i];
      var d = Math.hypot(spot.x + 0.5 - s.self.x, spot.y + 0.5 - s.self.y);
      if (d <= range && (!best || d < best.d)) best = { spot: spot, d: d };
    }
    return best ? best.spot : null;
  }

  function updateHud(s, role) {
    var chipRole = document.getElementById('chip-role');
    var chipTime = document.getElementById('chip-time');
    var chipScore = document.getElementById('chip-score');
    if (!chipRole) return;

    chipRole.textContent = role === 'hunter' ? 'Hunter' : 'Hider';
    chipRole.className = 'chip ' + role;

    var seconds = s.status === 'hunt' ? s.timeLeft : s.phaseEndsIn;
    chipTime.innerHTML = '<span class="big">' + clock(seconds || 0) + '</span>';
    chipTime.className = 'chip' + (s.status === 'hunt' && (s.timeLeft || 0) < 20000 ? ' warn' : '');

    chipScore.innerHTML = 'You <b>' + (s.scores ? s.scores.you : 0) + '</b> &ndash; <b>' + (s.scores ? s.scores.partner : 0) + '</b> them';

    var signal = document.getElementById('signal');
    if (signal) {
      if (role === 'hunter' && s.status === 'hunt') {
        signal.style.display = 'block';
        signal.firstElementChild.style.height = Math.round((s.heartbeat || 0) * 100) + '%';
      } else {
        signal.style.display = 'none';
      }
    }

    var actions = document.getElementById('actions');
    if (!actions) return;
    var html = '';
    if (role === 'hider') {
      if (s.hidden) {
        html = '<button class="action alt" data-action="unhide">Come out</button>';
      } else {
        var spot = s.nearSpot || nearestSpot(s, 'hider');
        if (spot) html = '<button class="action" data-action="hide" data-value="' + esc(spot.id) + '">Hide in ' + esc(spot.label.toLowerCase()) + '</button>';
      }
    } else if (s.status === 'hunt') {
      var target = nearestSpot(s, 'hunter');
      var ready = s.canSearch !== false;
      if (target) {
        html = '<button class="action" data-action="search" data-value="' + esc(target.id) + '"' + (ready ? '' : ' disabled') + '>' +
          (ready ? 'Search ' + esc(target.label.toLowerCase()) : 'Catch your breath') + '</button>';
      }
    }
    if (s.status === 'hunt' && s.nearDoor) {
      html += '<button class="action alt" data-action="door" data-value="' + esc(s.nearDoor.id) + '">' +
        (s.nearDoor.open ? 'Pull the door shut' : 'Open the door') + '</button>';
    }
    if (actions.innerHTML !== html) actions.innerHTML = html;

    var veil = document.getElementById('hidden-veil');
    if (s.hidden && !veil) {
      var div = document.createElement('div');
      div.id = 'hidden-veil';
      div.className = 'hidden-veil';
      div.innerHTML = '<div class="big">Hidden</div><div class="small">Hold still. You are silent in here.</div>';
      var game = document.getElementById('game');
      if (game) game.appendChild(div);
    } else if (!s.hidden && veil) {
      veil.remove();
    }
  }

  function updateOverlay(s) {
    var slot = document.getElementById('overlay-slot');
    if (!slot) return;
    var key = s.status + ':' + (s.roundNumber || 0) + ':' + (s.matchWinner || '') + ':' + (state.round ? state.round.level.id : '');
    if (state.overlayKey === key) return;
    state.overlayKey = key;

    if (s.status === 'countdown') {
      slot.innerHTML = '<div class="overlay"><div class="sheet">' +
        '<div class="kicker">Round ' + (s.roundNumber || 1) + ' &middot; ' + esc(state.round ? state.round.level.name : '') + '</div>' +
        '<div class="role-big ' + (s.role || 'hider') + '" style="margin-top:16px">' + (s.role === 'hunter' ? 'You hunt' : 'You hide') + '</div>' +
        '<p>' + (s.role === 'hunter' ? 'Feel for them. The closer you get, the harder your heart beats.' : 'Stay out of the light. Find somewhere to hide.') + '</p>' +
        '</div></div>';
    } else if (s.status === 'roundEnd') {
      var last = state.lastRound || {};
      slot.innerHTML = '<div class="overlay"><div class="sheet">' +
        '<div class="kicker">Round ' + (s.roundNumber || 1) + '</div>' +
        '<h2>' + (last.reason === 'survived' ? 'Survived' : 'Caught') + '</h2>' +
        '<p>' + esc(last.winnerName || '') + ' takes the round' + (last.reason === 'survived' ? ' - the clock ran out.' : '.') + '</p>' +
        '<div class="score">' + s.scores.you + '<span class="vs">-</span>' + s.scores.partner + '</div>' +
        '<p class="fineprint">Next round in ' + Math.max(0, Math.ceil((s.phaseEndsIn || 0) / 1000)) + 's. Roles swap.</p>' +
        '</div></div>';
    } else if (s.status === 'matchEnd') {
      var win = s.matchWinner === s.you;
      slot.innerHTML = '<div class="overlay"><div class="sheet">' +
        '<div class="kicker">Match over</div>' +
        '<h2>' + (win ? 'You win' : 'You lose') + '</h2>' +
        '<p>' + (win ? 'The building is yours.' : 'Better luck in the dark.') + '</p>' +
        '<div class="score">' + s.scores.you + '<span class="vs">-</span>' + s.scores.partner + '</div>' +
        (s.you === 'A' ? '<button class="primary" data-action="again">Play again</button>' : '<p class="fineprint">Waiting for the host.</p>') +
        '<button class="ghost" data-action="leave">Leave the room</button>' +
        '</div></div>';
    } else {
      slot.innerHTML = '';
    }
  }

  // ------------------------------------------------------------ input

  function bindStick() {
    var stick = document.getElementById('stick');
    var knob = document.getElementById('knob');
    if (!stick || !knob) return;
    var active = false;

    function move(event) {
      if (!active) return;
      var rect = stick.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var max = rect.width / 2 - 16;
      var dx = event.clientX - cx;
      var dy = event.clientY - cy;
      var dist = Math.hypot(dx, dy);
      var k = dist > max ? max / dist : 1;
      var kx = dx * k;
      var ky = dy * k;
      knob.style.transform = 'translate(' + kx + 'px,' + ky + 'px)';
      var nx = kx / max;
      var ny = ky / max;
      state.input = Math.hypot(nx, ny) < 0.2 ? { x: 0, y: 0 } : { x: nx, y: ny };
    }

    function end() {
      active = false;
      knob.style.transform = 'translate(0px,0px)';
      state.input = { x: 0, y: 0 };
    }

    stick.addEventListener('pointerdown', function (event) {
      active = true;
      if (stick.setPointerCapture) stick.setPointerCapture(event.pointerId);
      Sound.ensure();
      move(event);
      event.preventDefault();
    });
    stick.addEventListener('pointermove', move);
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    stick.addEventListener('lostpointercapture', end);
  }

  var keys = {};
  document.addEventListener('keydown', function (event) {
    keys[String(event.key).toLowerCase()] = true;
    syncLook();
    syncKeys();
  });
  document.addEventListener('keyup', function (event) {
    keys[String(event.key).toLowerCase()] = false;
    syncLook();
    syncKeys();
  });

  function syncLook() {
    if (!window.HushScene) return;
    var turn = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0);
    var tilt = (keys.arrowdown ? 1 : 0) - (keys.arrowup ? 1 : 0);
    if (turn || tilt) window.HushScene.look(-turn * 16, -tilt * 12);
  }

  function syncKeys() {
    var x = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    var y = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (x || y) state.input = { x: x, y: y };
    else state.input = { x: 0, y: 0 };
  }

  function pumpInput() {
    if (!socket || !state.connected) return;
    if (!state.snap || state.snap.status !== 'hunt') return;
    var ix = state.input.x;
    var iy = state.input.y;
    var yaw = window.HushScene ? window.HushScene.heading() : 0;
    var fwdX = -Math.sin(yaw);
    var fwdZ = -Math.cos(yaw);
    var rightX = Math.cos(yaw);
    var rightZ = -Math.sin(yaw);
    var wx = fwdX * -iy + rightX * ix;
    var wz = fwdZ * -iy + rightZ * ix;
    socket.emit('input', { x: wx, y: wz });
  }
  setInterval(pumpInput, 50);

  // ------------------------------------------------------------ socket

  function call(event, payload, done) {
    if (!socket) {
      toast('Not connected. Give it a second.');
      return;
    }
    function send() {
      socket.emit(event, payload || {}, function (res) {
        if (res && !res.ok && res.error) toast(res.error);
        if (typeof done === 'function') done(res);
      });
    }
    if (state.connected) {
      send();
      return;
    }
    var fired = false;
    var go = function () {
      if (fired) return;
      fired = true;
      socket.off('connect', go);
      send();
    };
    socket.on('connect', go);
    setTimeout(function () {
      if (!fired) {
        fired = true;
        socket.off('connect', go);
        toast('Not connected. Give it a second.');
      }
    }, 6000);
  }

  function maybeOffer() {
    var s = state.snap;
    if (!s || !s.voice) return;
    if (s.you !== 'A') return;
    if (state.offered) return;
    if (state.voice !== 'on' || !s.voice.partnerReady) return;
    if (window.HuntVoice.connectionState() === 'connected') return;
    if (s.you === 'A') {
      if (state.offered) return;
      state.offered = true;
      window.HuntVoice.offer();
      return;
    }
    if (state.fallbackTimer) return;
    state.fallbackTimer = setTimeout(function () {
      state.fallbackTimer = null;
      if (window.HuntVoice.connectionState() === 'connected') return;
      if (window.HuntVoice.state() !== 'on') return;
      window.HuntVoice.offer();
    }, 5000);
  }

  function connect() {
    socket = io({ transports: ['websocket', 'polling'] });

    socket.on('connect', function () {
      state.connected = true;
      if (state.session) {
        socket.emit('rejoin', state.session, function (res) {
          if (res && res.ok) {
            saveSession({ code: res.code, playerId: res.playerId, token: res.token });
            state.snap = res.state;
          } else {
            saveSession(null);
            state.snap = null;
          }
          render();
        });
      } else {
        render();
      }
    });

    socket.on('disconnect', function () {
      state.connected = false;
      render();
    });

    socket.on('state', function (snap) {
      state.snap = snap;
      maybeOffer();
      render();
    });

    socket.on('round', function (payload) {
      state.round = payload;
      state.explored = new Set();
      state.cam = { x: payload.level ? 0 : 0, y: 0 };
      state.overlayKey = null;
      if (window.HushScene) window.HushScene.reset();
      state.offered = state.offered && true;
      var veil = document.getElementById('hidden-veil');
      if (veil) veil.remove();
      if (state.snap && state.snap.self) {
        state.cam = { x: state.snap.self.x, y: state.snap.self.y };
      }
      render();
    });

    socket.on('huntStarted', function () {
      Sound.ensure();
      state.overlayKey = null;
    });

    socket.on('roundEnded', function (payload) {
      state.lastRound = payload;
      state.overlayKey = null;
      if (payload.reason === 'caught') {
        Sound.scare();
        vibrate([90, 60, 140]);
      }
    });

    socket.on('matchEnded', function () {
      state.overlayKey = null;
    });

    socket.on('caught', function () {
      Sound.scare();
      vibrate([140, 70, 160]);
    });

    socket.on('door', function (payload) {
      if (!payload) return;
      var s = state.snap;
      var level = state.round && state.round.level;
      var doors = level && level.doors;
      var door = null;
      if (doors) {
        for (var i = 0; i < doors.length; i += 1) if (doors[i].id === payload.id) door = doors[i];
      }
      var vol = 1;
      if (door && s && s.self) {
        var dist = Math.hypot(door.x + 0.5 - s.self.x, door.y + 0.5 - s.self.y);
        vol = Math.max(0, 1 - dist / 14);
      }
      Sound.creak(payload.open, vol);
    });

    socket.on('searchEmpty', function (payload) {
      toast('Nothing in the ' + String(payload.label || 'spot').toLowerCase() + '.');
    });

    socket.on('partnerJoined', function (payload) {
      toast(payload.name + ' joined.');
    });

    socket.on('partnerLeft', function (payload) {
      toast(payload.name + ' dropped out. Their seat is held.');
    });

    socket.on('partnerBack', function (payload) {
      toast(payload.name + ' is back.');
    });

    socket.on('voiceState', function () {
      maybeOffer();
    });

    socket.on('rtc-offer', function (payload) {
      window.HuntVoice.handleOffer(payload);
    });
    socket.on('rtc-answer', function (payload) {
      window.HuntVoice.handleAnswer(payload);
    });
    socket.on('rtc-ice', function (payload) {
      window.HuntVoice.handleIce(payload);
    });

    socket.on('roomClosed', function (payload) {
      saveSession(null);
      state.snap = null;
      state.round = null;
      state.overlayKey = null;
      unmountGame();
      toast((payload && payload.name ? payload.name : 'Your partner') + ' left, so the room closed.');
      render();
    });
  }

  // ------------------------------------------------------------ events

  function render() {
    var s = state.snap;
    var inGame = Boolean(s && s.self && (s.status === 'hunt' || s.status === 'countdown' || s.status === 'roundEnd' || s.status === 'matchEnd'));
    if (inGame) {
      mountGame();
      return;
    }
    if (gameMounted) unmountGame();
    var html;
    if (!s) html = renderHome();
    else if (s.status === 'lobby') html = renderLobby(s);
    else html = renderHome();
    if (!state.connected) html = '<div class="conn">reconnecting</div>' + html;
    app.innerHTML = html;
  }

  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var value = target.getAttribute('data-value');

    if (action === 'create') {
      var nameField = document.getElementById('name-create');
      var name = nameField ? nameField.value.trim() : '';
      state.name = name;
      try { localStorage.setItem(NAME_KEY, name); } catch (err) {}
      call('create', { name: name, character: state.character }, function (res) {
        if (res && res.ok) {
          saveSession({ code: res.code, playerId: res.playerId, token: res.token });
          state.snap = res.state;
          render();
        }
      });
      return;
    }

    if (action === 'character') {
      state.character = value;
      try { localStorage.setItem(CHARACTER_KEY, value); } catch (err) {}
      render();
      return;
    }

    if (action === 'solo') {
      var soloField = document.getElementById('name-create');
      var soloName = soloField && soloField.value.trim() ? soloField.value.trim() : state.name;
      state.name = soloName;
      try { localStorage.setItem(NAME_KEY, soloName); } catch (err) {}
      call('create', { name: soloName, solo: true, character: state.character }, function (res) {
        if (res && res.ok) {
          saveSession({ code: res.code, playerId: res.playerId, token: res.token });
          state.snap = res.state;
          render();
        }
      });
      return;
    }

    if (action === 'level') { call('level', { levelId: Number(value) }); return; }
    if (action === 'start') { call('start', {}); return; }
    if (action === 'again') { call('again', {}); return; }
    if (action === 'hide') { call('hide', { spotId: value }); return; }
    if (action === 'door') { Sound.handle(1); call('door', { id: value }); return; }
    if (action === 'unhide') { call('unhide', {}); return; }
    if (action === 'search') { call('search', { spotId: value }); return; }

    if (action === 'voice') {
      Sound.ensure();
      window.HuntVoice.start();
      return;
    }

    if (action === 'mute') {
      state.muted = window.HuntVoice.setMuted(!state.muted);
      var buttons = document.querySelectorAll('[data-action="mute"]');
      for (var i = 0; i < buttons.length; i += 1) {
        var btn = buttons[i];
        if (btn.classList.contains('mute')) {
          btn.className = 'mute' + (state.muted ? ' off' : '');
          btn.innerHTML = state.muted ? MIC_OFF : MIC_ON;
        } else {
          btn.textContent = state.muted ? 'Unmute the mic' : 'Mute the mic';
        }
      }
      return;
    }

    if (action === 'leave') {
      call('leave', {}, function () {
        saveSession(null);
        state.snap = null;
        state.round = null;
        state.overlayKey = null;
        unmountGame();
        render();
      });
      return;
    }
  });

  document.addEventListener('submit', function (event) {
    var form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    if (form.getAttribute('data-form') !== 'join') return;

    var code = (document.getElementById('join-code').value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    var name = (document.getElementById('name-join').value || '').trim();
    state.joinCode = code;
    state.name = name;
    try { localStorage.setItem(NAME_KEY, name); } catch (err) {}
    if (code.length !== 4) {
      toast('The code is four letters.');
      return;
    }
    call('join', { code: code, name: name, character: state.character }, function (res) {
      if (res && res.ok) {
        saveSession({ code: res.code, playerId: res.playerId, token: res.token });
        state.snap = res.state;
        render();
      }
    });
  });

  document.addEventListener('input', function (event) {
    if (event.target.id === 'join-code') {
      event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      state.joinCode = event.target.value;
    }
  });

  document.addEventListener('pointerdown', function () {
    Sound.ensure();
  }, { passive: true });

  // ------------------------------------------------------------ boot

  window.HuntVoice.init({
    send: function (event, payload) {
      if (socket) socket.emit(event, payload);
    },
    audio: audioEl,
    onState: function (next, detail) {
      state.voice = next;
      if (next === 'denied') state.voiceNote = detail || '';
      if (next === 'on') {
        if (socket) socket.emit('voice', { ready: true });
        maybeOffer();
      }
      if (!gameMounted) render();
    }
  });

  window.__hunt = {
    state: state,
    voice: window.HuntVoice,
    socket: function () {
      return socket;
    }
  };

  connect();
  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }
})();
