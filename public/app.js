/* The Hunt - client. One screen at a time, one thumb on the stick. */

(function () {
  'use strict';

  var SESSION_KEY = 'hunt.session.v1';
  var NAME_KEY = 'hunt.name.v1';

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
            '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" stroke="#e0353f" stroke-width="1.6"/><circle cx="12" cy="12" r="2.6" fill="#e0353f"/></svg>' +
            'Two phones &middot; one dark building' +
          '</div>' +
          '<h1>H<span>U</span>SH</h1>' +
          '<p>One of you hunts. One of you hides. The hunter sees the whole building and feels you getting closer. The hider sees a torch and nothing else.</p>' +
        '</div>' +
        '<section class="panel">' +
          '<div class="eyebrow">Start a game</div>' +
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
          '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" stroke="#e0353f" stroke-width="1.6"/><circle cx="12" cy="12" r="2.6" fill="#e0353f"/></svg>' +
          'HUSH' +
        '</div>' +
        '<section class="panel">' +
          '<div class="eyebrow">Room code</div>' +
          '<div class="code-row">' + letters.map(function (letter) { return '<div class="letter">' + esc(letter) + '</div>'; }).join('') + '</div>' +
          '<div class="players">' +
            '<div class="player"><div class="who">You</div><div class="name">' + esc(snap.youName) + '</div></div>' +
            '<div class="player"><div class="who">Partner</div><div class="name">' + esc(partnerHere ? snap.partner.name : 'not here yet') + '</div></div>' +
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
    updateHud(s, role);
    updateOverlay(s);
    updateSenses(s, role);

    requestAnimationFrame(frame);
  }

  function drawBoard(s, map, role) {
    var cv = document.getElementById('board');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var w = cv.width;
    var h = cv.height;
    var cell = w / 8;
    var litRadius = role === 'hunter' ? 3.4 : 2.7;
    var ox = w / 2 - state.cam.x * cell;
    var oy = h / 2 - state.cam.y * cell;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#040408';
    ctx.fillRect(0, 0, w, h);

    var fromX = Math.max(0, Math.floor((0 - ox) / cell) - 1);
    var toX = Math.min(map.w - 1, Math.ceil((w - ox) / cell) + 1);
    var fromY = Math.max(0, Math.floor((0 - oy) / cell) - 1);
    var toY = Math.min(map.h - 1, Math.ceil((h - oy) / cell) + 1);

    for (var y = fromY; y <= toY; y += 1) {
      for (var x = fromX; x <= toX; x += 1) {
        var known = role === 'hunter' || state.explored.has(x + ',' + y);
        if (!known) continue;
        var px = ox + x * cell;
        var py = oy + y * cell;
        var lit = Math.hypot(x + 0.5 - s.self.x, y + 0.5 - s.self.y) <= litRadius;
        if (map.grid[y][x] === 1) {
          ctx.fillStyle = lit ? '#3b3b54' : role === 'hunter' ? '#232333' : '#1b1b28';
          ctx.fillRect(px, py, cell + 0.6, cell + 0.6);
          ctx.fillStyle = lit ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.05)';
          ctx.fillRect(px, py, cell + 0.6, 2);
        } else {
          ctx.fillStyle = lit ? '#15151f' : role === 'hunter' ? '#0c0c14' : '#090910';
          ctx.fillRect(px, py, cell + 0.6, cell + 0.6);
        }
      }
    }

    var spots = state.round.level.spots;
    for (var i = 0; i < spots.length; i += 1) {
      var spot = spots[i];
      var knownSpot = role === 'hunter' || state.explored.has(spot.x + ',' + spot.y);
      if (!knownSpot) continue;
      var sx = ox + (spot.x + 0.5) * cell;
      var sy = oy + (spot.y + 0.5) * cell;
      var size = cell * 0.5;
      var color = SPOT_COLORS[spot.kind] || '#9aa0b4';
      var near = s.nearSpot && s.nearSpot.id === spot.id;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.globalAlpha = near ? 0.95 : 0.55;
      ctx.fillStyle = color;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      if (near) {
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(-size * 0.9, -size * 0.9, size * 1.8, size * 1.8);
      }
      ctx.restore();
    }

    if (role === 'hider' && s.hunterVisible && s.hunter) {
      var hx = ox + s.hunter.x * cell;
      var hy = oy + s.hunter.y * cell;
      ctx.beginPath();
      ctx.arc(hx, hy, cell * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = '#e0353f';
      ctx.shadowColor = 'rgba(224,53,63,0.9)';
      ctx.shadowBlur = cell * 0.7;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    var mx = ox + s.self.x * cell;
    var my = oy + s.self.y * cell;
    ctx.beginPath();
    ctx.arc(mx, my, cell * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = role === 'hunter' ? '#ffd9dc' : '#dbe6ff';
    ctx.shadowColor = role === 'hunter' ? 'rgba(224,53,63,0.9)' : 'rgba(160,190,255,0.85)';
    ctx.shadowBlur = cell * 0.6;
    ctx.fill();
    ctx.shadowBlur = 0;

    var radius = (role === 'hunter' ? 5.4 : 2.9) * cell;
    var grad = ctx.createRadialGradient(mx, my, cell * 0.2, mx, my, radius);
    if (role === 'hunter') {
      grad.addColorStop(0, 'rgba(255, 236, 220, 0.08)');
      grad.addColorStop(0.5, 'rgba(4, 4, 8, 0.14)');
      grad.addColorStop(1, 'rgba(3, 3, 6, 0.42)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else {
      var glowGrad = ctx.createRadialGradient(mx, my, 0, mx, my, 3.1 * cell);
      glowGrad.addColorStop(0, 'rgba(255, 216, 176, 0.22)');
      glowGrad.addColorStop(0.55, 'rgba(255, 196, 156, 0.07)');
      glowGrad.addColorStop(1, 'rgba(255, 180, 140, 0)');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, w, h);
      var dark = ctx.createRadialGradient(mx, my, 2.6 * cell, mx, my, 4.6 * cell);
      dark.addColorStop(0, 'rgba(3, 3, 7, 0)');
      dark.addColorStop(1, 'rgba(3, 3, 7, 0.92)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
    }

    if (role === 'hunter') {
      var beat = s.heartbeat || 0;
      if (beat > 0.02) {
        var pulse = 0.55 + 0.45 * Math.sin(performance.now() / (520 - beat * 380));
        var red = ctx.createRadialGradient(mx, my, radius * 0.6, mx, my, Math.max(w, h) * 0.72);
        red.addColorStop(0, 'rgba(224,53,63,0)');
        red.addColorStop(1, 'rgba(224,53,63,' + (0.3 * beat * pulse).toFixed(3) + ')');
        ctx.fillStyle = red;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  function drawMinimap(s, map) {
    var cv = state.minimap;
    if (!cv || !cv.getContext) return;
    cv.style.display = 'block';
    var boxW = 112;
    var boxH = Math.max(58, Math.round((boxW * map.h) / map.w));
    if (cv.width !== boxW * 2 || cv.height !== boxH * 2) {
      cv.width = boxW * 2;
      cv.height = boxH * 2;
      cv.style.width = boxW + 'px';
      cv.style.height = boxH + 'px';
    }
    var ctx = cv.getContext('2d');
    var w = cv.width;
    var h = cv.height;
    ctx.clearRect(0, 0, w, h);
    var sx = w / map.w;
    var sy = h / map.h;
    ctx.fillStyle = 'rgba(10,10,16,0.9)';
    ctx.fillRect(0, 0, w, h);
    for (var y = 0; y < map.h; y += 1) {
      for (var x = 0; x < map.w; x += 1) {
        if (map.grid[y][x] !== 1) continue;
        ctx.fillStyle = 'rgba(120,130,160,0.30)';
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }
    var spots = state.round.level.spots;
    ctx.fillStyle = 'rgba(224,53,63,0.65)';
    for (var i = 0; i < spots.length; i += 1) {
      ctx.fillRect(spots[i].x * sx, spots[i].y * sy, Math.max(2.5, sx), Math.max(2.5, sy));
    }
    ctx.beginPath();
    ctx.arc(s.self.x * sx, s.self.y * sy, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9ec';
    ctx.fill();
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
    syncKeys();
  });
  document.addEventListener('keyup', function (event) {
    keys[String(event.key).toLowerCase()] = false;
    syncKeys();
  });

  function syncKeys() {
    var x = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    var y = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (x || y) state.input = { x: x, y: y };
    else state.input = { x: 0, y: 0 };
  }

  function pumpInput() {
    if (!socket || !state.connected) return;
    if (!state.snap || state.snap.status !== 'hunt') return;
    socket.emit('input', { x: state.input.x, y: state.input.y });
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
      call('create', { name: name }, function (res) {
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
    call('join', { code: code, name: name }, function (res) {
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
