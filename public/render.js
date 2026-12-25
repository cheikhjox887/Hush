/* HUSH - first person renderer.
 * Software raycasting on a 2D canvas: textured walls, cast floor, billboard
 * furniture, a single flickering torch as the only light, film grain.
 * No dependencies, no assets: every texture is drawn once at boot.
 */
(function () {
  'use strict';

  var FOV = 1.16;
  var TEX = 64;
  var AMBIENT = 0.035;
  var R = {
    buf: null,
    bctx: null,
    W: 0,
    H: 0,
    zbuf: null,
    cone: null,
    floorImg: null,
    floorData: null,
    grain: null,
    cam: { x: 0, y: 0, angle: 0.6, bob: 0, last: 0, moving: 0 },
    tex: null,
    tintCache: {},
    ready: false
  };

  function make(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function noiseOn(g, w, h, count, alpha, dark) {
    for (var i = 0; i < count; i += 1) {
      var x = Math.random() * w;
      var y = Math.random() * h;
      var r = 0.4 + Math.random() * 2.6;
      g.fillStyle = dark ? 'rgba(0,0,0,' + alpha + ')' : 'rgba(255,255,255,' + alpha + ')';
      g.beginPath();
      g.arc(x, y, r, 0, 6.2832);
      g.fill();
    }
  }

  function grime(g, w, h) {
    var grad = g.createLinearGradient(0, h * 0.45, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------ textures

  function texWallpaper() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#241c22';
    g.fillRect(0, 0, TEX, TEX);
    for (var x = 0; x < TEX; x += 8) {
      g.fillStyle = (x / 8) % 2 === 0 ? '#2b2129' : '#1f181e';
      g.fillRect(x, 0, 4, TEX);
    }
    for (var y = 0; y < TEX; y += 16) {
      for (var x2 = 0; x2 < TEX; x2 += 16) {
        g.fillStyle = 'rgba(126,92,104,0.13)';
        g.beginPath();
        g.arc(x2 + 8, y + 8, 2.4, 0, 6.2832);
        g.fill();
        g.fillStyle = 'rgba(10,6,10,0.5)';
        g.beginPath();
        g.arc(x2 + 8, y + 8, 0.9, 0, 6.2832);
        g.fill();
      }
    }
    noiseOn(g, TEX, TEX, 140, 0.06, true);
    noiseOn(g, TEX, TEX, 30, 0.03, false);
    grime(g, TEX, TEX);
    return c;
  }

  function texConcrete() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#1b1b1e';
    g.fillRect(0, 0, TEX, TEX);
    for (var i = 0; i < 260; i += 1) {
      var v = Math.random();
      g.fillStyle = v > 0.5 ? 'rgba(58,58,64,0.5)' : 'rgba(8,8,10,0.5)';
      g.fillRect(Math.random() * TEX, Math.random() * TEX, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 1;
    for (var k = 0; k < 3; k += 1) {
      g.beginPath();
      var sx = Math.random() * TEX;
      var sy = 0;
      g.moveTo(sx, sy);
      for (var s = 0; s < 8; s += 1) {
        g.lineTo(sx + (Math.random() - 0.5) * 8, (sy += TEX / 8));
      }
      g.stroke();
    }
    grime(g, TEX, TEX);
    return c;
  }

  function texTiles() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#15181a';
    g.fillRect(0, 0, TEX, TEX);
    for (var y = 0; y < TEX; y += 16) {
      for (var x = 0; x < TEX; x += 16) {
        var t = 0.85 + Math.random() * 0.3;
        g.fillStyle = 'rgba(' + Math.round(38 * t) + ',' + Math.round(44 * t) + ',' + Math.round(46 * t) + ',1)';
        g.fillRect(x + 1, y + 1, 14, 14);
        g.fillStyle = 'rgba(120,140,140,0.05)';
        g.fillRect(x + 1, y + 1, 14, 2);
      }
    }
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 1;
    for (var i = 0; i <= TEX; i += 16) {
      g.beginPath();
      g.moveTo(i + 0.5, 0);
      g.lineTo(i + 0.5, TEX);
      g.moveTo(0, i + 0.5);
      g.lineTo(TEX, i + 0.5);
      g.stroke();
    }
    noiseOn(g, TEX, TEX, 80, 0.07, true);
    grime(g, TEX, TEX);
    return c;
  }

  function texPanels() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#1a1410';
    g.fillRect(0, 0, TEX, TEX);
    for (var x = 0; x < TEX; x += 32) {
      g.fillStyle = '#221a13';
      g.fillRect(x + 2, 0, 28, TEX);
      g.fillStyle = 'rgba(255,220,180,0.04)';
      g.fillRect(x + 2, 0, 1, TEX);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x + 30, 0, 2, TEX);
      for (var i = 0; i < 6; i += 1) {
        g.strokeStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.moveTo(x + 3, Math.random() * TEX);
        g.lineTo(x + 29, Math.random() * TEX);
        g.stroke();
      }
    }
    grime(g, TEX, TEX);
    return c;
  }

  function texFloorBoards() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#17120e';
    g.fillRect(0, 0, TEX, TEX);
    for (var y = 0; y < TEX; y += 8) {
      var tone = 0.8 + Math.random() * 0.5;
      g.fillStyle = 'rgba(' + Math.round(40 * tone) + ',' + Math.round(30 * tone) + ',' + Math.round(22 * tone) + ',1)';
      g.fillRect(0, y + 1, TEX, 6);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(0, y, TEX, 1);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      var cut = Math.random() * TEX;
      g.fillRect(cut, y, 1, 8);
    }
    noiseOn(g, TEX, TEX, 120, 0.08, true);
    return c;
  }

  function texFloorConcrete() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#141416';
    g.fillRect(0, 0, TEX, TEX);
    for (var i = 0; i < 320; i += 1) {
      var v = Math.random();
      g.fillStyle = v > 0.55 ? 'rgba(52,52,58,0.35)' : 'rgba(4,4,6,0.5)';
      g.fillRect(Math.random() * TEX, Math.random() * TEX, 1 + Math.random() * 4, 1 + Math.random() * 4);
    }
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    for (var k = 0; k < 2; k += 1) {
      g.beginPath();
      g.moveTo(0, Math.random() * TEX);
      g.lineTo(TEX, Math.random() * TEX);
      g.stroke();
    }
    return c;
  }

  function texFloorTiles() {
    var c = make(TEX, TEX);
    var g = c.getContext('2d');
    g.fillStyle = '#0f1214';
    g.fillRect(0, 0, TEX, TEX);
    for (var y = 0; y < TEX; y += 16) {
      for (var x = 0; x < TEX; x += 16) {
        var t = 0.7 + Math.random() * 0.5;
        g.fillStyle = 'rgba(' + Math.round(30 * t) + ',' + Math.round(36 * t) + ',' + Math.round(38 * t) + ',1)';
        g.fillRect(x + 1, y + 1, 14, 14);
      }
    }
    noiseOn(g, TEX, TEX, 90, 0.09, true);
    return c;
  }

  // ------------------------------------------------------------ sprite art

  function spriteCanvas(w, h) {
    return make(w, h);
  }

  function drawLocker(g, w, h) {
    var body = g.createLinearGradient(0, 0, w, 0);
    body.addColorStop(0, '#20262a');
    body.addColorStop(0.5, '#39424a');
    body.addColorStop(1, '#1b2126');
    g.fillStyle = body;
    g.fillRect(w * 0.14, h * 0.06, w * 0.72, h * 0.9);
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.lineWidth = 2;
    g.strokeRect(w * 0.14, h * 0.06, w * 0.72, h * 0.9);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(w * 0.5 - 1, h * 0.06, 2, h * 0.9);
    for (var i = 0; i < 5; i += 1) {
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(w * 0.22, h * 0.12 + i * h * 0.05, w * 0.22, 3);
      g.fillRect(w * 0.56, h * 0.12 + i * h * 0.05, w * 0.22, 3);
    }
    g.fillStyle = '#8a939b';
    g.fillRect(w * 0.44, h * 0.52, 3, h * 0.1);
    g.fillRect(w * 0.55, h * 0.52, 3, h * 0.1);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(w * 0.16, h * 0.07, w * 0.06, h * 0.88);
  }

  function drawCupboard(g, w, h) {
    var body = g.createLinearGradient(0, 0, w, 0);
    body.addColorStop(0, '#241a12');
    body.addColorStop(0.5, '#3a2a1c');
    body.addColorStop(1, '#1d140e');
    g.fillStyle = body;
    g.fillRect(w * 0.1, h * 0.08, w * 0.8, h * 0.88);
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.lineWidth = 2;
    g.strokeRect(w * 0.1, h * 0.08, w * 0.8, h * 0.88);
    g.strokeRect(w * 0.16, h * 0.16, w * 0.3, h * 0.32);
    g.strokeRect(w * 0.54, h * 0.16, w * 0.3, h * 0.32);
    g.strokeRect(w * 0.16, h * 0.56, w * 0.3, h * 0.32);
    g.strokeRect(w * 0.54, h * 0.56, w * 0.3, h * 0.32);
    g.fillStyle = '#b9a06a';
    g.beginPath();
    g.arc(w * 0.47, h * 0.52, 2.2, 0, 6.2832);
    g.fill();
    g.beginPath();
    g.arc(w * 0.53, h * 0.52, 2.2, 0, 6.2832);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(w * 0.1, h * 0.5, w * 0.8, 1);
  }

  function drawTable(g, w, h) {
    g.fillStyle = '#2b1d13';
    g.fillRect(w * 0.08, h * 0.34, w * 0.84, h * 0.08);
    g.fillStyle = 'rgba(255,220,180,0.07)';
    g.fillRect(w * 0.08, h * 0.34, w * 0.84, 2);
    g.fillStyle = '#1c1209';
    g.fillRect(w * 0.14, h * 0.42, w * 0.05, h * 0.5);
    g.fillRect(w * 0.81, h * 0.42, w * 0.05, h * 0.5);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(w * 0.12, h * 0.4, w * 0.76, h * 0.04);
  }

  function drawCurtain(g, w, h) {
    var i;
    for (i = 0; i < 9; i += 1) {
      var x = w * 0.12 + (i * w * 0.76) / 9;
      var dark = i % 2 === 0;
      g.fillStyle = dark ? '#2a1220' : '#3a1a2c';
      g.fillRect(x, h * 0.05, w * 0.085, h * 0.92);
    }
    g.fillStyle = 'rgba(0,0,0,0.65)';
    g.fillRect(w * 0.44, h * 0.05, w * 0.1, h * 0.92);
    g.fillStyle = '#4a4550';
    g.fillRect(w * 0.1, h * 0.04, w * 0.8, 3);
    g.fillStyle = 'rgba(255,255,255,0.04)';
    for (i = 0; i < 9; i += 2) {
      g.fillRect(w * 0.12 + (i * w * 0.76) / 9, h * 0.05, 1, h * 0.92);
    }
  }

  function drawBed(g, w, h) {
    g.fillStyle = '#1a1319';
    g.fillRect(w * 0.06, h * 0.44, w * 0.88, h * 0.46);
    g.fillStyle = '#2a1c26';
    g.fillRect(w * 0.08, h * 0.42, w * 0.84, h * 0.12);
    g.fillStyle = 'rgba(140,120,140,0.16)';
    g.fillRect(w * 0.08, h * 0.42, w * 0.84, 2);
    g.fillStyle = '#141018';
    g.fillRect(w * 0.1, h * 0.56, w * 0.8, h * 0.3);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(w * 0.1, h * 0.56, w * 0.8, 3);
    g.fillStyle = '#0e0b12';
    g.fillRect(w * 0.1, h * 0.86, w * 0.06, h * 0.1);
    g.fillRect(w * 0.84, h * 0.86, w * 0.06, h * 0.1);
  }

  function drawDoor(g, w, h) {
    var body = g.createLinearGradient(0, 0, w, 0);
    body.addColorStop(0, '#1d1409');
    body.addColorStop(0.45, '#332412');
    body.addColorStop(1, '#160f07');
    g.fillStyle = body;
    g.fillRect(w * 0.16, h * 0.04, w * 0.68, h * 0.94);
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.lineWidth = 2;
    g.strokeRect(w * 0.16, h * 0.04, w * 0.68, h * 0.94);
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.strokeRect(w * 0.23, h * 0.1, w * 0.54, h * 0.36);
    g.strokeRect(w * 0.23, h * 0.52, w * 0.54, h * 0.36);
    g.fillStyle = '#c9b06a';
    g.beginPath();
    g.arc(w * 0.74, h * 0.52, 2.6, 0, 6.2832);
    g.fill();
    g.fillStyle = 'rgba(255,240,200,0.06)';
    g.fillRect(w * 0.18, h * 0.05, 2, h * 0.92);
  }

  var SPRITE_ART = {
    locker: drawLocker,
    cupboard: drawCupboard,
    table: drawTable,
    curtain: drawCurtain,
    bed: drawBed,
    door: drawDoor
  };

  function buildSprites() {
    var out = {};
    Object.keys(SPRITE_ART).forEach(function (kind) {
      var w = 96;
      var h = 128;
      var c = spriteCanvas(w, h);
      var g = c.getContext('2d');
      SPRITE_ART[kind](g, w, h);
      out[kind] = c;
    });
    return out;
  }

  function buildGrain() {
    var size = 128;
    var c = make(size, size);
    var g = c.getContext('2d');
    var img = g.createImageData(size, size);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 110 + Math.random() * 90;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function build() {
    R.tex = {
      walls: [texWallpaper(), texConcrete(), texTiles(), texPanels()],
      floors: [texFloorBoards(), texFloorConcrete(), texFloorTiles()],
      sprites: buildSprites()
    };
    R.floorPixels = R.tex.floors.map(function (c) {
      return c.getContext('2d').getImageData(0, 0, TEX, TEX).data;
    });
    R.grain = buildGrain();
    R.ready = true;
  }

  // ------------------------------------------------------------ helpers

  function angleDelta(target, current) {
    var d = target - current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function torch(dist, cone, now, reach) {
    var f = 1 - dist / reach;
    if (f < 0) f = 0;
    f = f * f * (3 - 2 * f);
    var flick = 0.93 + 0.05 * Math.sin(now * 0.011) + 0.035 * Math.sin(now * 0.031 + 2.1) + 0.02 * Math.sin(now * 0.07);
    var v = AMBIENT + (1 - AMBIENT) * f * (0.22 + 0.78 * cone) * flick;
    return v > 1 ? 1 : v < 0 ? 0 : v;
  }

  function ensureBuffer(canvas) {
    var cssW = canvas.clientWidth || window.innerWidth;
    var cssH = canvas.clientHeight || window.innerHeight;
    var target = Math.round(Math.min(560, Math.max(320, cssW * 0.62)));
    var aspect = cssH / cssW;
    var W = target;
    var H = Math.round(W * aspect);
    if (R.buf && R.W === W && R.H === H) return;
    R.W = W;
    R.H = H;
    R.buf = make(W, H);
    R.bctx = R.buf.getContext('2d');
    R.bctx.imageSmoothingEnabled = true;
    R.zbuf = new Float32Array(W);
    R.cone = new Float32Array(W);
    for (var x = 0; x < W; x += 1) {
      var cx = Math.abs((2 * x) / W - 1);
      R.cone[x] = Math.pow(1 - cx, 1.5);
    }
    R.floorImg = R.bctx.createImageData(W, H);
    R.floorData = R.floorImg.data;
  }

  function floorIndex(map) {
    var id = map && map.id ? map.id : 1;
    if (id === 2) return 1;
    if (id === 3) return 2;
    return 0;
  }

  function wallVariant(x, y) {
    var n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    n -= Math.floor(n);
    if (n > 0.86) return 3;
    if (n > 0.62) return 2;
    if (n > 0.3) return 1;
    return 0;
  }

  // ------------------------------------------------------------ drawing

  function updateCamera(s, input, now) {
    var dt = R.cam.last ? Math.min(0.06, (now - R.cam.last) / 1000) : 0.016;
    R.cam.last = now;
    var k = Math.min(1, dt * 16);
    R.cam.x += (s.self.x - R.cam.x) * k;
    R.cam.y += (s.self.y - R.cam.y) * k;
    var mag = Math.hypot(input.x, input.y);
    R.cam.moving = mag;
    if (mag > 0.18) {
      var target = Math.atan2(input.y, input.x);
      var d = angleDelta(target, R.cam.angle);
      if (Math.abs(d) < 2.55) R.cam.angle += d * Math.min(1, dt * 7.5);
    }
    R.cam.bob += dt * (mag > 0.18 ? 9 : 1.4);
  }

  function resetCamera(s) {
    R.cam.x = s.self.x;
    R.cam.y = s.self.y;
    R.cam.last = 0;
  }

  function drawFloor(g, map, s, now, reach) {
    var W = R.W;
    var H = R.H;
    var horizon = Math.round(H / 2);
    var data = R.floorData;
    var img = R.floorImg;
    var texData = R.floorPixels[floorIndex(map)];
    var dirX = Math.cos(R.cam.angle);
    var dirY = Math.sin(R.cam.angle);
    var planeX = -dirY * Math.tan(FOV / 2);
    var planeY = dirX * Math.tan(FOV / 2);
    var rayX0 = dirX - planeX;
    var rayY0 = dirY - planeY;
    var rayX1 = dirX + planeX;
    var rayY1 = dirY + planeY;
    var posZ = 0.5 * H;
    var cone = R.cone;
    var hidden = s.hidden ? 0.45 : 1;
    var flick = 0.93 + 0.05 * Math.sin(now * 0.011) + 0.035 * Math.sin(now * 0.031 + 2.1) + 0.02 * Math.sin(now * 0.07);

    // ceiling: unlit, almost black, a hair lighter right above the torch
    var cg = g.createLinearGradient(0, 0, 0, horizon);
    cg.addColorStop(0, '#050507');
    cg.addColorStop(1, '#0b0b0f');
    g.fillStyle = cg;
    g.fillRect(0, 0, W, horizon);

    for (var y = horizon; y < H; y += 1) {
      var p = y - horizon + 0.5;
      var rowDist = posZ / p;
      if (rowDist > 40) rowDist = 40;
      var stepX = (rowDist * (rayX1 - rayX0)) / W;
      var stepY = (rowDist * (rayY1 - rayY0)) / W;
      var fx = R.cam.x + rowDist * rayX0;
      var fy = R.cam.y + rowDist * rayY0;
      var f = 1 - rowDist / reach;
      if (f < 0) f = 0;
      f = f * f * (3 - 2 * f) * flick * hidden;
      var base = AMBIENT + (1 - AMBIENT) * f;
      var rowOff = y * W * 4;
      for (var x = 0; x < W; x += 1) {
        var tx = (fx * TEX) | 0;
        var ty = (fy * TEX) | 0;
        tx &= TEX - 1;
        ty &= TEX - 1;
        var ti = ((ty * TEX) + tx) * 4;
        var light = base * (0.25 + 0.75 * cone[x]);
        var o = rowOff + x * 4;
        data[o] = texData[ti] * light + 26 * light;
        data[o + 1] = texData[ti + 1] * light + 16 * light;
        data[o + 2] = texData[ti + 2] * light + 10 * light;
        data[o + 3] = 255;
        fx += stepX;
        fy += stepY;
      }
    }
    g.putImageData(img, 0, 0, 0, horizon, W, H - horizon);
  }

  function drawWalls(g, map, s, role, now) {
    var W = R.W;
    var H = R.H;
    var grid = map.grid;
    var mw = map.w;
    var mh = map.h;
    var dirX = Math.cos(R.cam.angle);
    var dirY = Math.sin(R.cam.angle);
    var tanHalf = Math.tan(FOV / 2);
    var planeX = -dirY * tanHalf;
    var planeY = dirX * tanHalf;
    var reach = role === 'hunter' ? 11.5 : 8.5;
    var step = 2;
    var hidden = s.hidden ? 0.4 : 1;

    for (var x = 0; x < W; x += step) {
      var cameraX = (2 * (x + step / 2)) / W - 1;
      var rdx = dirX + planeX * cameraX;
      var rdy = dirY + planeY * cameraX;
      var mapX = Math.floor(R.cam.x);
      var mapY = Math.floor(R.cam.y);
      var deltaX = Math.abs(1 / (rdx || 1e-6));
      var deltaY = Math.abs(1 / (rdy || 1e-6));
      var stepX;
      var stepY;
      var sideX;
      var sideY;
      if (rdx < 0) {
        stepX = -1;
        sideX = (R.cam.x - mapX) * deltaX;
      } else {
        stepX = 1;
        sideX = (mapX + 1 - R.cam.x) * deltaX;
      }
      if (rdy < 0) {
        stepY = -1;
        sideY = (R.cam.y - mapY) * deltaY;
      } else {
        stepY = 1;
        sideY = (mapY + 1 - R.cam.y) * deltaY;
      }
      var side = 0;
      var hit = false;
      var guard = 0;
      while (!hit && guard < 96) {
        guard += 1;
        if (sideX < sideY) {
          sideX += deltaX;
          mapX += stepX;
          side = 0;
        } else {
          sideY += deltaY;
          mapY += stepY;
          side = 1;
        }
        if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) {
          hit = true;
          break;
        }
        if (grid[mapY][mapX] === 1) hit = true;
      }
      var perp = side === 0 ? sideX - deltaX : sideY - deltaY;
      if (perp < 0.02) perp = 0.02;
      R.zbuf[x] = perp;
      R.zbuf[Math.min(W - 1, x + 1)] = perp;

      var lineH = H / perp;
      var start = H / 2 - lineH / 2;
      if (start > H) continue;

      if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) continue;
      var wallX = side === 0 ? R.cam.y + perp * rdy : R.cam.x + perp * rdx;
      wallX -= Math.floor(wallX);
      var texX = Math.floor(wallX * TEX);
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) texX = TEX - texX - 1;
      var tex = R.tex.walls[wallVariant(mapX, mapY)];
      g.drawImage(tex, texX, 0, 1, TEX, x, start, step, lineH);

      var light = torch(perp, R.cone[Math.min(W - 1, x)], now, reach) * hidden;
      if (side === 1) light *= 0.82;
      g.fillStyle = 'rgba(255,168,96,' + (0.09 * light).toFixed(3) + ')';
      g.fillRect(x, start, step, lineH);
      if (light < 0.995) {
        g.fillStyle = 'rgba(3,3,5,' + (1 - light).toFixed(3) + ')';
        g.fillRect(x, start, step, lineH);
      }
    }
  }

  function drawSprites(g, map, s, role, now) {
    var W = R.W;
    var H = R.H;
    var spots = map.spots || [];
    var dirX = Math.cos(R.cam.angle);
    var dirY = Math.sin(R.cam.angle);
    var tanHalf = Math.tan(FOV / 2);
    var planeX = -dirY * tanHalf;
    var planeY = dirX * tanHalf;
    var invDet = 1 / (planeX * dirY - dirX * planeY);
    var reach = role === 'hunter' ? 11.5 : 8.5;
    var list = [];

    for (var i = 0; i < spots.length; i += 1) {
      var spot = spots[i];
      var dx = spot.x + 0.5 - R.cam.x;
      var dy = spot.y + 0.5 - R.cam.y;
      var dist = Math.hypot(dx, dy);
      if (dist > reach + 2) continue;
      var tx = invDet * (dirY * dx - dirX * dy);
      var ty = invDet * (-planeY * dx + planeX * dy);
      if (ty <= 0.25) continue;
      list.push({ spot: spot, dist: dist, tx: tx, ty: ty });
    }
    list.sort(function (a, b) {
      return b.dist - a.dist;
    });

    for (var k = 0; k < list.length; k += 1) {
      var item = list[k];
      var art = R.tex.sprites[item.spot.kind];
      if (!art) continue;
      var screenX = (W / 2) * (1 + item.tx / item.ty);
      var size = (H / item.ty) * 0.86;
      var sw = size * (96 / 128);
      var sh = size;
      var bottom = H / 2 + (H / (2 * item.ty));
      var top = bottom - sh;
      var left = screenX - sw / 2;
      var centerCol = Math.max(0, Math.min(W - 1, Math.round(screenX)));
      if (R.zbuf[centerCol] && R.zbuf[centerCol] < item.ty - 0.2) continue;

      var light = torch(item.dist, R.cone[centerCol], now, reach) * (s.hidden ? 0.4 : 1);
      var bucket = Math.max(0, Math.min(9, Math.round(light * 9)));
      var cacheKey = item.spot.kind + ':' + bucket;
      var tinted = R.tintCache[cacheKey];
      if (!tinted) {
        tinted = make(art.width, art.height);
        var tg = tinted.getContext('2d');
        tg.drawImage(art, 0, 0);
        tg.globalCompositeOperation = 'source-atop';
        tg.fillStyle = 'rgba(255,170,100,0.10)';
        tg.fillRect(0, 0, art.width, art.height);
        var b = bucket / 9;
        tg.fillStyle = 'rgba(2,2,4,' + (1 - b).toFixed(3) + ')';
        tg.fillRect(0, 0, art.width, art.height);
        tg.globalCompositeOperation = 'source-over';
        R.tintCache[cacheKey] = tinted;
      }
      g.drawImage(tinted, left, top, sw, sh);
    }
  }

  function present(canvas, s, role, now) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.floor((canvas.clientWidth || window.innerWidth) * dpr);
    var ch = Math.floor((canvas.clientHeight || window.innerHeight) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    var g = canvas.getContext('2d');
    g.clearRect(0, 0, cw, ch);
    var bob = Math.sin(R.cam.bob) * (R.cam.moving > 0.18 ? ch * 0.006 : ch * 0.001);
    g.imageSmoothingEnabled = true;
    g.drawImage(R.buf, 0, bob, cw, ch + Math.abs(bob));

    // hidden: look out through a slit
    if (s.hidden) {
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(0, 0, cw, ch);
      var slitTop = ch * 0.34;
      var slitH = ch * 0.3;
      var mask = g.createLinearGradient(0, 0, 0, ch);
      mask.addColorStop(0, 'rgba(0,0,0,0.96)');
      mask.addColorStop(slitTop / ch, 'rgba(0,0,0,0.9)');
      mask.addColorStop(0.49, 'rgba(0,0,0,0.18)');
      mask.addColorStop((slitTop + slitH) / ch, 'rgba(0,0,0,0.9)');
      mask.addColorStop(1, 'rgba(0,0,0,0.97)');
      g.fillStyle = mask;
      g.fillRect(0, 0, cw, ch);
    }

    // vignette
    var vig = g.createRadialGradient(cw * 0.5, ch * 0.52, ch * 0.12, cw * 0.5, ch * 0.52, ch * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.65, 'rgba(0,0,0,0.35)');
    vig.addColorStop(1, 'rgba(0,0,0,0.86)');
    g.fillStyle = vig;
    g.fillRect(0, 0, cw, ch);

    // the hunter's dread: a red pulse that grows with the signal
    if (role === 'hunter' && s.status === 'hunt') {
      var beat = s.heartbeat || 0;
      if (beat > 0.05) {
        var pulse = 0.5 + 0.5 * Math.sin(now * (0.004 + beat * 0.012));
        var red = g.createRadialGradient(cw * 0.5, ch * 0.5, ch * 0.2, cw * 0.5, ch * 0.5, ch * 0.9);
        red.addColorStop(0, 'rgba(120,10,16,0)');
        red.addColorStop(1, 'rgba(120,10,16,' + (0.10 + beat * 0.26 * pulse).toFixed(3) + ')');
        g.fillStyle = red;
        g.fillRect(0, 0, cw, ch);
      }
    }

    // film grain
    if (R.grain) {
      g.globalAlpha = 0.055;
      g.globalCompositeOperation = 'overlay';
      var ox = Math.random() * 128;
      var oy = Math.random() * 128;
      for (var y = -128; y < ch; y += 128) {
        for (var x = -128; x < cw; x += 128) {
          g.drawImage(R.grain, x + ox, y + oy);
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  function draw(canvas, s, map, role, input, now) {
    if (!R.ready) build();
    if (!s || !s.self || !map) return;
    ensureBuffer(canvas);
    if (!R.cam.last) resetCamera(s);
    updateCamera(s, input, now);
    var g = R.bctx;
    var reach = role === 'hunter' ? 11.5 : 8.5;
    g.clearRect(0, 0, R.W, R.H);
    drawFloor(g, map, s, now, reach);
    drawWalls(g, map, s, role, now);
    drawSprites(g, map, s, role, now);
    present(canvas, s, role, now);
  }

  function minimap(canvas, s, map, role) {
    if (!canvas || !map) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.floor((canvas.clientWidth || 184) * dpr);
    var ch = Math.floor((canvas.clientHeight || 124) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    var g = canvas.getContext('2d');
    g.clearRect(0, 0, cw, ch);
    var pad = 6 * dpr;
    var sx = (cw - pad * 2) / map.w;
    var sy = (ch - pad * 2) / map.h;
    var cell = Math.min(sx, sy);
    var ox = pad + ((cw - pad * 2) - cell * map.w) / 2;
    var oy = pad + ((ch - pad * 2) - cell * map.h) / 2;

    g.fillStyle = 'rgba(6,6,9,0.55)';
    g.fillRect(0, 0, cw, ch);

    for (var y = 0; y < map.h; y += 1) {
      for (var x = 0; x < map.w; x += 1) {
        if (map.grid[y][x] !== 1) continue;
        g.fillStyle = 'rgba(120,124,140,0.5)';
        g.fillRect(ox + x * cell, oy + y * cell, Math.max(1, cell), Math.max(1, cell));
      }
    }

    var spots = map.spots || [];
    for (var i = 0; i < spots.length; i += 1) {
      var sp = spots[i];
      g.fillStyle = 'rgba(190,150,90,0.75)';
      g.fillRect(ox + sp.x * cell, oy + sp.y * cell, Math.max(1.5, cell), Math.max(1.5, cell));
    }

    var px = ox + s.self.x * cell;
    var py = oy + s.self.y * cell;
    var a = R.cam.angle;
    g.beginPath();
    g.moveTo(px + Math.cos(a) * cell * 1.5, py + Math.sin(a) * cell * 1.5);
    g.lineTo(px + Math.cos(a + 2.5) * cell * 1.1, py + Math.sin(a + 2.5) * cell * 1.1);
    g.lineTo(px + Math.cos(a - 2.5) * cell * 1.1, py + Math.sin(a - 2.5) * cell * 1.1);
    g.closePath();
    g.fillStyle = role === 'hunter' ? 'rgba(255,120,120,0.95)' : 'rgba(210,225,255,0.95)';
    g.fill();
  }

  window.HushView = {
    draw: draw,
    minimap: minimap,
    reset: function () {
      R.cam.last = 0;
    }
  };
})();
