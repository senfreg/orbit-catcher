// ============================================================
// Orbit Catcher — 60-second arcade: catch stars, dodge asteroids.
// Canvas, keyboard + mouse + touch, WebAudio synth SFX (no files).
// ============================================================
(function () {
  "use strict";
  const CFG = window.ORBIT_CONFIG || {};
  const GAME_SECONDS = CFG.GAME_SECONDS || 60;
  const W = 960, H = 600;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);
  const els = {
    score: $("hudScore"), time: $("hudTime"), timeFill: $("timebarFill"),
    combo: $("hudCombo"), hull: $("hudHull"),
    menu: $("menuOverlay"), pause: $("pauseOverlay"), over: $("overOverlay"),
    finalScore: $("finalScore"), overKicker: $("overKicker"),
    statCaught: $("statCaught"), statCombo: $("statCombo"),
    statAcc: $("statAcc"), statBest: $("statBest"),
    name: $("playerName"), submitBtn: $("submitBtn"),
    submitHint: $("submitHint"), submitStatus: $("submitStatus"),
    leaderboard: $("leaderboard"), lbSource: $("lbSource"), lbEmpty: $("lbEmpty"),
    chainBadge: $("chainBadge"), walletStatus: $("walletStatus"),
    connectBtn: $("connectBtn"), soundBtn: $("soundBtn"),
  };

  // HiDPI scaling, logical size stays 960x600
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * DPR; canvas.height = H * DPR;
  ctx.scale(DPR, DPR);

  // ---------------- audio (synthesized, no external files) ----------------
  const AudioFX = {
    ctx: null, muted: false,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },
    tone(freq, dur, type, vol, slideTo, delay) {
      if (this.muted || !this.ctx) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = type || "sine"; osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gain.gain.setValueAtTime(vol || 0.15, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    },
    catch(combo, kind) {
      const base = kind === "nova" ? 880 : kind === "crystal" ? 660 : 523;
      const step = Math.min(combo, 15);
      const f = base * Math.pow(2, step / 12);
      this.tone(f, 0.16, "sine", 0.16);
      this.tone(f * 2, 0.22, "triangle", 0.08, null, 0.04);
      if (kind === "nova") [0, 4, 7, 12].forEach((s, i) =>
        this.tone(880 * Math.pow(2, s / 12), 0.25, "sine", 0.12, null, i * 0.06));
    },
    hit() { this.tone(140, 0.3, "sawtooth", 0.18, 55); this.tone(70, 0.35, "square", 0.10, 40); },
    miss() { this.tone(320, 0.14, "sine", 0.05, 210); },
    click() { this.tone(700, 0.06, "triangle", 0.08); },
    beep(final) { this.tone(final ? 1180 : 880, final ? 0.4 : 0.12, "sine", 0.12); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.32, "triangle", 0.14, null, i * 0.13)); },
  };

  // ---------------- game state ----------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const TYPES = {
    star:    { points: 10, r: 15, color: "#ffd166", glow: "rgba(255,209,102," },
    crystal: { points: 25, r: 14, color: "#4cc9f0", glow: "rgba(76,201,240," },
    nova:    { points: 50, r: 17, color: "#f72585", glow: "rgba(247,37,133," },
    rock:    { points: -15, r: 20, color: "#a68a6d", glow: "rgba(166,138,109," },
  };

  let state = "menu"; // menu | playing | paused | over
  let score, streak, bestStreak, caught, missed, hull, elapsed, spawnTimer, shake, invuln, lastWholeSec;
  let entities = [], particles = [], floaters = [];
  const player = { x: W / 2, y: H - 84, targetX: null, tilt: 0, thrust: 0 };
  const keys = {};
  let best = Number(localStorage.getItem("orbit-catcher-best") || 0);
  let submittedThisRun = false;
  let myEntry = null; // {name, score} to highlight on the board

  // starfield (3 parallax layers)
  const starLayers = [0.25, 0.55, 1].map((speed, li) => ({
    speed,
    stars: Array.from({ length: 70 - li * 14 }, () => ({
      x: rand(0, W), y: rand(0, H), r: rand(0.6, 1.1 + li * 0.8),
      tw: rand(0, Math.PI * 2), hue: Math.random() < 0.18 ? "#ffe9b0" : "#dbe9ff",
    })),
  }));
  // a few distant decorative planets
  const planets = [
    { x: 838, y: 96, r: 34, c1: "#b8a7ff", c2: "#5a3ec8", ring: true },
    { x: 92, y: 150, r: 20, c1: "#9be7ff", c2: "#2b6cb0", ring: false },
    { x: 700, y: 210, r: 11, c1: "#ffd6a5", c2: "#c05621", ring: false },
  ];

  const multiplier = () => Math.min(5, 1 + Math.floor(streak / 5));
  const difficulty = () => Math.min(1, elapsed / GAME_SECONDS); // 0 -> 1

  function reset() {
    score = 0; streak = 0; bestStreak = 0; caught = 0; missed = 0;
    hull = 3; elapsed = 0; spawnTimer = 0.35; shake = 0; invuln = 0;
    lastWholeSec = GAME_SECONDS; entities = []; particles = []; floaters = [];
    player.x = W / 2; player.targetX = null; player.tilt = 0;
    submittedThisRun = false;
    updateHUD();
  }

  function spawn() {
    const d = difficulty();
    const roll = Math.random();
    const rockP = 0.15 + d * 0.16;
    let kind = "star";
    if (roll < rockP) kind = "rock";
    else if (roll < rockP + 0.045) kind = "nova";
    else if (roll < rockP + 0.045 + 0.15) kind = "crystal";
    const t = TYPES[kind];
    entities.push({
      kind, x: rand(46, W - 46), y: -34,
      vx: rand(-26, 26) * (0.5 + d), vy: rand(150, 215) * (1 + d * 0.95) * (kind === "nova" ? 1.18 : 1),
      r: t.r * rand(0.9, 1.12), rot: rand(0, Math.PI * 2), vr: rand(-2.2, 2.2),
      wobble: rand(0, Math.PI * 2),
      verts: kind === "rock" ? Array.from({ length: 9 }, () => rand(0.72, 1.08)) : null,
    });
  }

  function burst(x, y, color, n, power) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, power || 240);
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: rand(0.35, 0.8), age: 0, r: rand(1.4, 3.6), color });
    }
  }
  function floater(x, y, text, color, big) {
    floaters.push({ x, y, text, color, age: 0, life: 0.95, big: !!big });
  }

  // ---------------- update ----------------
  function update(dt) {
    // starfield always drifts (menu looks alive too)
    for (const layer of starLayers)
      for (const s of layer.stars) {
        s.y += layer.speed * (state === "playing" ? 26 : 9) * dt;
        s.tw += dt * 2.4;
        if (s.y > H + 3) { s.y = -3; s.x = rand(0, W); }
      }
    particles = particles.filter((p) => {
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt;
      return p.age < p.life;
    });
    floaters = floaters.filter((f) => { f.age += dt; f.y -= 56 * dt; return f.age < f.life; });
    if (state !== "playing") return;

    elapsed += dt;
    const timeLeft = Math.max(0, GAME_SECONDS - elapsed);
    const whole = Math.ceil(timeLeft);
    if (whole !== lastWholeSec) {
      lastWholeSec = whole;
      if (whole <= 5 && whole > 0) AudioFX.beep(false);
    }
    if (timeLeft <= 0) return gameOver(false);

    // player movement: keyboard velocity, or ease toward pointer
    const prevX = player.x;
    if (keys.left) { player.x -= 600 * dt; player.targetX = null; }
    if (keys.right) { player.x += 600 * dt; player.targetX = null; }
    if (player.targetX !== null)
      player.x += (player.targetX - player.x) * Math.min(1, dt * 14);
    player.x = Math.max(52, Math.min(W - 52, player.x));
    player.tilt += (((player.x - prevX) / Math.max(dt, 0.001)) * 0.00045 - player.tilt) * Math.min(1, dt * 10);
    player.tilt = Math.max(-0.35, Math.min(0.35, player.tilt));
    player.thrust = 0.6 + Math.random() * 0.4;
    if (invuln > 0) invuln -= dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 26);

    // spawning ramps up over the minute
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawn();
      if (difficulty() > 0.55 && Math.random() < 0.35) spawn();
      spawnTimer = rand(0.8, 1.05) * (1 - difficulty() * 0.55);
    }

    for (const e of entities) {
      e.wobble += dt * 3;
      e.x += (e.vx + Math.sin(e.wobble) * 14) * dt;
      e.y += e.vy * dt;
      e.rot += e.vr * dt;
      if (e.x < 26) e.vx = Math.abs(e.vx);
      if (e.x > W - 26) e.vx = -Math.abs(e.vx);
    }

    // collisions with the collector
    entities = entities.filter((e) => {
      const dx = Math.abs(e.x - player.x), dy = e.y - (player.y - 8);
      if (dx < 54 && dy > -30 && dy < 26) {
        if (e.kind === "rock") {
          if (invuln <= 0) {
            hull--; streak = 0; invuln = 1.1; shake = 11;
            score = Math.max(0, score + TYPES.rock.points);
            burst(e.x, e.y, "#ffb59e", 26, 320);
            floater(e.x, e.y - 24, "−15  HULL HIT!", "#ff7b8a", true);
            AudioFX.hit();
            updateHUD();
            if (hull <= 0) gameOver(true);
          }
          return false;
        }
        streak++; bestStreak = Math.max(bestStreak, streak); caught++;
        const gained = TYPES[e.kind].points * multiplier();
        score += gained;
        burst(e.x, e.y, TYPES[e.kind].color, e.kind === "nova" ? 42 : 20, e.kind === "nova" ? 340 : 250);
        floater(e.x, e.y - 22, "+" + gained + (multiplier() > 1 ? "  ×" + multiplier() : ""),
          TYPES[e.kind].color, e.kind !== "star");
        AudioFX.catch(streak, e.kind);
        updateHUD();
        return false;
      }
      if (e.y > H + 40) {
        if (e.kind !== "rock") {
          missed++;
          if (streak >= 5) floater(e.x, H - 46, "combo lost", "#9db1d8", false);
          streak = 0; AudioFX.miss(); updateHUD();
        }
        return false;
      }
      return true;
    });
    updateHUD(timeLeft);
  }

  // ---------------- drawing ----------------
  function drawStarShape(x, y, r, rot, color, glow) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.6);
    g.addColorStop(0, glow + "0.55)"); g.addColorStop(1, glow + "0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.48, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    body.addColorStop(0, "#ffffff"); body.addColorStop(0.45, color); body.addColorStop(1, color);
    ctx.fillStyle = body; ctx.shadowColor = color; ctx.shadowBlur = 16; ctx.fill();
    ctx.restore();
  }

  function drawEntity(e, now) {
    const t = TYPES[e.kind];
    if (e.kind === "star") drawStarShape(e.x, e.y, e.r, Math.sin(e.wobble) * 0.35, t.color, t.glow);
    else if (e.kind === "nova") {
      const pulse = 1 + Math.sin(now * 9 + e.wobble) * 0.14;
      drawStarShape(e.x, e.y, e.r * pulse, e.rot, t.color, t.glow);
      ctx.save(); ctx.strokeStyle = "rgba(247,37,133,.65)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * (1.7 + Math.sin(now * 6) * 0.22), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (e.kind === "crystal") {
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(Math.sin(e.wobble) * 0.5);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, e.r * 2.5);
      g.addColorStop(0, t.glow + "0.5)"); g.addColorStop(1, t.glow + "0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, e.r * 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -e.r * 1.35); ctx.lineTo(e.r * 0.78, 0); ctx.lineTo(0, e.r * 1.35); ctx.lineTo(-e.r * 0.78, 0);
      ctx.closePath();
      const body = ctx.createLinearGradient(-e.r, -e.r, e.r, e.r);
      body.addColorStop(0, "#eafcff"); body.addColorStop(0.5, "#4cc9f0"); body.addColorStop(1, "#4361ee");
      ctx.fillStyle = body; ctx.shadowColor = "#4cc9f0"; ctx.shadowBlur = 16; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, -e.r * 1.35); ctx.lineTo(0, e.r * 1.35); ctx.stroke();
      ctx.restore();
    } else { // asteroid
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot);
      ctx.beginPath();
      e.verts.forEach((v, i) => {
        const a = (i / e.verts.length) * Math.PI * 2;
        const px = Math.cos(a) * e.r * v, py = Math.sin(a) * e.r * v;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      });
      ctx.closePath();
      const body = ctx.createRadialGradient(-e.r * 0.4, -e.r * 0.4, e.r * 0.2, 0, 0, e.r * 1.15);
      body.addColorStop(0, "#cbb49a"); body.addColorStop(0.55, "#7d6752"); body.addColorStop(1, "#4a3a2e");
      ctx.fillStyle = body; ctx.shadowColor = "rgba(255,110,80,.55)"; ctx.shadowBlur = 12; ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.28)";
      [[-0.3, -0.15, 0.24], [0.28, 0.3, 0.3], [0.05, -0.45, 0.17]].forEach(([cx, cy, cr]) => {
        ctx.beginPath(); ctx.arc(cx * e.r, cy * e.r, cr * e.r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }
  }

  function drawPlayer(now) {
    const { x, y } = player;
    ctx.save(); ctx.translate(x, y); ctx.rotate(player.tilt);
    if (invuln > 0 && Math.floor(now * 14) % 2 === 0) ctx.globalAlpha = 0.35;

    // collector glow + tractor arc
    const g = ctx.createRadialGradient(0, -6, 4, 0, -6, 86);
    g.addColorStop(0, "rgba(76,201,240,.30)"); g.addColorStop(1, "rgba(76,201,240,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -6, 86, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(140,225,255,.85)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.shadowColor = "#4cc9f0"; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(0, 6, 54, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    ctx.shadowBlur = 0;

    // thruster flame
    if (state === "playing") {
      const fl = 16 + player.thrust * 16;
      const fg = ctx.createLinearGradient(0, 16, 0, 16 + fl + 14);
      fg.addColorStop(0, "rgba(255,240,190,.95)"); fg.addColorStop(0.4, "rgba(255,150,60,.8)");
      fg.addColorStop(1, "rgba(255,80,40,0)");
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.moveTo(-9, 16); ctx.lineTo(0, 16 + fl + 14); ctx.lineTo(9, 16); ctx.closePath(); ctx.fill();
    }

    // hull: sleek satellite-ship body
    const hullGrad = ctx.createLinearGradient(0, -26, 0, 20);
    hullGrad.addColorStop(0, "#f4f8ff"); hullGrad.addColorStop(0.5, "#a9c4f2"); hullGrad.addColorStop(1, "#4a6bb5");
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(0, -30); ctx.quadraticCurveTo(20, -12, 30, 8); ctx.quadraticCurveTo(32, 16, 20, 17);
    ctx.lineTo(-20, 17); ctx.quadraticCurveTo(-32, 16, -30, 8); ctx.quadraticCurveTo(-20, -12, 0, -30);
    ctx.closePath(); ctx.shadowColor = "rgba(120,180,255,.7)"; ctx.shadowBlur = 14; ctx.fill();
    ctx.shadowBlur = 0;

    // solar wings
    ctx.fillStyle = "#2b4c9b";
    [-1, 1].forEach((s) => {
      ctx.save(); ctx.translate(s * 30, 4); ctx.rotate(s * 0.16);
      ctx.fillRect(s > 0 ? 0 : -34, -6, 34, 13);
      ctx.strokeStyle = "rgba(150,200,255,.8)"; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const lx = (s > 0 ? 0 : -34) + i * 8.5;
        ctx.beginPath(); ctx.moveTo(lx, -6); ctx.lineTo(lx, 7); ctx.stroke();
      }
      ctx.restore();
    });

    // cockpit + beacon
    const cock = ctx.createRadialGradient(-3, -16, 1, 0, -12, 11);
    cock.addColorStop(0, "#eaffff"); cock.addColorStop(1, "#1d7fb8");
    ctx.fillStyle = cock; ctx.beginPath(); ctx.ellipse(0, -12, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = Math.sin(now * 6) > 0 ? "#ff7b8a" : "#8a3040";
    ctx.shadowColor = "#ff7b8a"; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(0, -31, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(now) {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);

    // deep-space backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#060b24"); bg.addColorStop(0.55, "#0a1233"); bg.addColorStop(1, "#140b33");
    ctx.fillStyle = bg; ctx.fillRect(-16, -16, W + 32, H + 32);
    const neb = (x, y, r, c) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    neb(180, 110, 330, "rgba(67,97,238,.20)");
    neb(820, 430, 380, "rgba(123,44,191,.20)");
    neb(560, 60, 260, "rgba(76,201,240,.12)");

    // orbit rings
    ctx.strokeStyle = "rgba(130,170,255,.13)"; ctx.lineWidth = 1.4;
    [150, 235, 330].forEach((r, i) => {
      ctx.beginPath();
      ctx.ellipse(W / 2, H + 190, r * 1.9, r, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      const a = now * (0.05 + i * 0.02) + i * 2.1;
      const px = W / 2 + Math.cos(a) * r * 1.9, py = H + 190 - Math.abs(Math.sin(a)) * r;
      if (py < H - 8) {
        ctx.fillStyle = "rgba(190,220,255,.85)";
        ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    });

    // planets
    for (const p of planets) {
      const g = ctx.createRadialGradient(p.x - p.r * 0.4, p.y - p.r * 0.4, p.r * 0.15, p.x, p.y, p.r * 1.05);
      g.addColorStop(0, p.c1); g.addColorStop(1, p.c2);
      ctx.globalAlpha = 0.9; ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      if (p.ring) {
        ctx.strokeStyle = "rgba(210,195,255,.55)"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, p.r * 1.65, p.r * 0.42, -0.32, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // stars
    for (const layer of starLayers)
      for (const s of layer.stars) {
        ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(s.tw));
        ctx.fillStyle = s.hue;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      }
    ctx.globalAlpha = 1;

    // home planet glow along the bottom
    const pg = ctx.createRadialGradient(W / 2, H + 330, 120, W / 2, H + 330, 560);
    pg.addColorStop(0, "rgba(76,201,240,.34)"); pg.addColorStop(0.72, "rgba(67,97,238,.14)");
    pg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pg; ctx.fillRect(0, H - 230, W, 230);
    ctx.strokeStyle = "rgba(140,225,255,.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(W / 2, H + 330, 560, 560 * 0.62, 0, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();

    for (const e of entities) drawEntity(e, now);
    drawPlayer(now);

    for (const p of particles) {
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const f of floaters) {
      ctx.globalAlpha = 1 - Math.pow(f.age / f.life, 2);
      ctx.font = (f.big ? "800 25px" : "700 18px") + " 'Segoe UI',system-ui,sans-serif";
      ctx.fillStyle = f.color; ctx.shadowColor = "rgba(0,0,0,.7)"; ctx.shadowBlur = 5;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.restore();
  }

  // ---------------- HUD / flow ----------------
  function updateHUD(timeLeft) {
    els.score.textContent = score;
    const t = timeLeft === undefined ? Math.max(0, GAME_SECONDS - elapsed) : timeLeft;
    els.time.textContent = Math.ceil(t);
    els.timeFill.style.width = (t / GAME_SECONDS * 100) + "%";
    els.timeFill.classList.toggle("low", t <= 10);
    els.combo.textContent = "×" + multiplier() + (streak > 0 ? " · " + streak : "");
    els.hull.textContent = "♥".repeat(Math.max(0, hull)) + "♡".repeat(Math.max(0, 3 - hull));
  }

  function show(overlay) {
    [els.menu, els.pause, els.over].forEach((o) => o.classList.toggle("hidden", o !== overlay));
  }
  function startGame() {
    AudioFX.ensure(); AudioFX.click();
    reset(); state = "playing"; show(null);
  }
  function pauseGame() { if (state === "playing") { state = "paused"; show(els.pause); } }
  function resumeGame() { if (state === "paused") { AudioFX.ensure(); state = "playing"; show(null); } }
  function gameOver(destroyed) {
    state = "over";
    AudioFX.beep(true); AudioFX.fanfare();
    burst(player.x, player.y - 30, "#ffd166", 46, 360);
    const isBest = score > best;
    if (isBest) { best = score; localStorage.setItem("orbit-catcher-best", String(best)); }
    els.overKicker.textContent = destroyed ? "Hull breached — mission over" : "Mission complete";
    els.finalScore.textContent = score;
    els.statCaught.textContent = caught;
    els.statCombo.textContent = "×" + Math.min(5, 1 + Math.floor(bestStreak / 5)) + " (" + bestStreak + " streak)";
    els.statAcc.textContent = (caught + missed) ? Math.round(caught / (caught + missed) * 100) + "%" : "—";
    els.statBest.textContent = best + (isBest && score > 0 ? " ★ new!" : "");
    els.submitStatus.textContent = ""; els.submitStatus.className = "submit-status";
    els.submitBtn.disabled = false; els.submitBtn.textContent = "Submit score on-chain";
    updateSubmitHint();
    show(els.over);
    setTimeout(() => els.name.focus({ preventScroll: true }), 60);
  }

  function updateSubmitHint() {
    const chain = window.OrbitChain;
    if (chain && chain.getWalletAddress())
      els.submitHint.textContent = "Signing with your Freighter wallet: " + shortAddr(chain.getWalletAddress());
    else if (chain && chain.isConfigured())
      els.submitHint.textContent = "No wallet connected — the built-in testnet demo account will sign this submission.";
    else
      els.submitHint.textContent = "Demo mode: contract not configured yet, submission will be simulated and saved locally.";
  }
  const shortAddr = (a) => a && a.length > 14 ? a.slice(0, 6) + "…" + a.slice(-4) : a;

  // ---------------- leaderboard UI ----------------
  async function refreshLeaderboard() {
    els.lbSource.textContent = "Loading leaderboard…";
    const res = await window.OrbitChain.getLeaderboard();
    const entries = res.entries || [];
    if (res.source === "chain")
      els.lbSource.textContent = "Live from Soroban contract · get_leaderboard() · Stellar testnet";
    else if (res.reason === "contract-not-configured")
      els.lbSource.textContent = "Demo mode — contract ID not set in config.js yet. Showing scores saved on this device.";
    else
      els.lbSource.textContent = "Couldn't read the chain (" + res.reason + "). Showing scores saved on this device.";

    els.leaderboard.innerHTML = "";
    entries.forEach((e, i) => {
      const li = document.createElement("li");
      if (myEntry && e.name === myEntry.name && e.score === myEntry.score) li.className = "me";
      const medal = ["🥇", "🥈", "🥉"][i] || (i + 1);
      li.innerHTML = '<span class="lb-rank"></span><span class="lb-name"></span><span class="lb-score"></span>';
      li.children[0].textContent = medal;
      li.children[1].textContent = e.name;
      if (e.player) {
        const addr = document.createElement("span");
        addr.className = "lb-addr"; addr.textContent = shortAddr(e.player);
        li.children[1].appendChild(addr);
      }
      li.children[2].textContent = e.score;
      els.leaderboard.appendChild(li);
    });
    const empty = entries.length === 0;
    els.lbEmpty.classList.toggle("hidden", !empty);
    if (empty)
      els.lbEmpty.textContent = res.source === "chain"
        ? "No scores on-chain yet — be the first pilot on the board!"
        : "No scores yet. Play a round and submit — your score will appear here (and on-chain once the contract ID is configured).";
  }

  // ---------------- submit / wallet UI ----------------
  async function onSubmit(ev) {
    ev.preventDefault();
    if (submittedThisRun) return;
    const name = (els.name.value || "Anonymous").trim().slice(0, 24) || "Anonymous";
    localStorage.setItem("orbit-catcher-name", name);
    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "Submitting…";
    els.submitStatus.className = "submit-status";
    els.submitStatus.textContent = window.OrbitChain.isConfigured()
      ? "Building Soroban transaction, simulating, and sending to testnet…"
      : "Simulating on-chain submission…";
    try {
      const res = await window.OrbitChain.submitScore(name, score);
      submittedThisRun = true;
      myEntry = { name, score };
      if (res.mode === "simulated") {
        els.submitStatus.className = "submit-status warn";
        els.submitStatus.textContent = "⚠️ Simulated submission recorded locally. " + (res.warning || "");
        els.submitBtn.textContent = "Recorded (simulated) ✓";
      } else {
        els.submitStatus.className = "submit-status ok";
        const who = res.mode === "freighter" ? "your Freighter wallet" : "the demo testnet account";
        els.submitStatus.innerHTML = "✅ Score recorded on Stellar testnet via " + who + ". " +
          '<a target="_blank" rel="noopener" href="' + (CFG.EXPLORER_TX_URL || "") + res.hash + '">View transaction ↗</a>';
        els.submitBtn.textContent = "Submitted on-chain ✓";
      }
      AudioFX.fanfare();
      await refreshLeaderboard();
    } catch (e) {
      els.submitStatus.className = "submit-status err";
      els.submitStatus.textContent = "Submission failed: " + (e && e.message || e);
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = "Retry submit";
    }
  }

  async function onConnect() {
    AudioFX.ensure();
    els.connectBtn.disabled = true; els.connectBtn.textContent = "Connecting…";
    try {
      const addr = await window.OrbitChain.connectWallet();
      els.connectBtn.textContent = "👛 " + shortAddr(addr);
      els.walletStatus.textContent = "Wallet connected: " + addr + " — submissions will be signed by you.";
      els.walletStatus.classList.add("connected");
      updateSubmitHint();
    } catch (e) {
      els.walletStatus.textContent = String(e && e.message || e);
      els.connectBtn.disabled = false; els.connectBtn.textContent = "Connect Freighter";
    }
  }

  // ---------------- input ----------------
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    const k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") { keys.left = true; e.preventDefault(); }
    if (k === "arrowright" || k === "d") { keys.right = true; e.preventDefault(); }
    if (k === "p" || k === "escape") state === "playing" ? pauseGame() : resumeGame();
    if (k === "m") toggleSound();
    if (k === " " || k === "enter") {
      if (state === "menu" || state === "over") { startGame(); e.preventDefault(); }
      else if (state === "paused") resumeGame();
    }
  });
  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") keys.left = false;
    if (k === "arrowright" || k === "d") keys.right = false;
  });
  function pointerToGameX(ev) {
    const r = canvas.getBoundingClientRect();
    return (ev.clientX - r.left) / r.width * W;
  }
  canvas.addEventListener("pointermove", (ev) => { player.targetX = pointerToGameX(ev); });
  canvas.addEventListener("pointerdown", (ev) => { AudioFX.ensure(); player.targetX = pointerToGameX(ev); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pauseGame(); });

  function toggleSound() {
    AudioFX.muted = !AudioFX.muted;
    els.soundBtn.textContent = AudioFX.muted ? "🔇" : "🔊";
  }
  els.soundBtn.addEventListener("click", () => { AudioFX.ensure(); toggleSound(); });
  $("startBtn").addEventListener("click", startGame);
  $("againBtn").addEventListener("click", startGame);
  $("restartFromPauseBtn").addEventListener("click", startGame);
  $("resumeBtn").addEventListener("click", resumeGame);
  $("pauseBtn").addEventListener("click", () => state === "playing" ? pauseGame() : resumeGame());
  $("menuBtn").addEventListener("click", () => { state = "menu"; reset(); show(els.menu); });
  $("refreshLbBtn").addEventListener("click", refreshLeaderboard);
  els.connectBtn.addEventListener("click", onConnect);
  $("submitForm").addEventListener("submit", onSubmit);

  // ---------------- init ----------------
  function initChainPanel() {
    const chain = window.OrbitChain;
    const configured = chain && chain.isConfigured();
    els.chainBadge.textContent = configured ? "● Live · Stellar testnet" : "● Demo mode";
    els.chainBadge.className = "badge " + (configured ? "badge-live" : "badge-demo");
    $("factContract").textContent = configured ? CFG.CONTRACT_ID : "not configured yet (set CONTRACT_ID in config.js)";
    $("factNetwork").textContent = CFG.NETWORK_NAME || "Stellar Testnet";
    els.name.value = localStorage.getItem("orbit-catcher-name") || "";
    updateSubmitHint();
    refreshLeaderboard();
  }

  reset(); state = "menu"; show(els.menu); initChainPanel();

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    draw(ts / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // hooks for headless testing / screenshots
  window.__orbit = {
    start: startGame, pause: pauseGame, resume: resumeGame,
    getState: () => ({ state, score, streak, caught, missed, hull,
      elapsed: Math.round(elapsed * 10) / 10, entities: entities.length }),
    moveTo: (x) => { player.targetX = x; },
    // test helper: drop a star right above the ship so scoring can be verified headlessly
    finish: () => { if (state === "playing") gameOver(false); },
    dropStar: () => entities.push({ kind: "star", x: player.x, y: player.y - 120,
      vx: 0, vy: 260, r: 15, rot: 0, vr: 0, wobble: 0, verts: null }),
  };
  if (new URLSearchParams(location.search).has("autostart"))
    setTimeout(startGame, 350);
})();
