/* 小狐狸摘星 —— 原生 Canvas 收集游戏（3 关 · 连击 · 萤火虫）
 * ============================================================
 * 规则（给玩家，也给接手的 AI）
 * 目标：每关在限定时间内攒够星光：第 1 关 45 秒/10 点，第 2 关 50 秒/13 点，
 *       第 3 关 60 秒/14 点。通关后解锁下一关，成绩（奖牌 · 最佳剩余时间）存本地。
 * 操作：方向键 / WASD / 屏幕方向键，小狐狸一格一格移动。
 * 收集：走到星星所在格自动收集；普通星 +1，金星 +3；星星消失，HUD 进度上升。
 * 连击：3 秒内连续收星累积连击，每达成 3 连击奖励 1 秒；弹回 / 撞萤火虫会断连击。
 * 护盾：走到蓝色气泡上获得 6 秒护盾；只有护盾 > 0 才能踩上荆棘；
 *       每踩一格荆棘额外消耗 1 秒护盾。
 * 代价：护盾耗尽时如果还站在荆棘上，会被弹回最近的空地，并扣 3 秒。
 * 萤火虫：第 2 关起沿虚线巡逻，碰到扣 4 秒、被撞回最近的空地，并短暂无敌。
 * 选择：金星都长在 3x3 的荆棘丛中心，进去再出来至少要踩 4 格荆棘，
 *       先扫普通星、先拿护盾冲金星，还是贴着萤火虫路线抢时间，由玩家自己规划。
 * 奖牌：零失误且剩余时间 ≥ 三星线拿 3 星，失误 ≤1 次且剩余 ≥4 秒拿 2 星。
 * 胜利：星光 ≥ 本关目标立即通关；时间归零仍未达标则失败。
 * ============================================================
 */
(function () {
  'use strict';

  /* ============================================================
   * 1. 常量与关卡数据
   * ============================================================ */
  const TILE = 48;
  const COLS = 16;
  const ROWS = 11;
  const W = COLS * TILE;   // 768
  const H = ROWS * TILE;   // 528
  const STEP_MS = 165;     // 走一格的时间

  const SHIELD_TIME = 6;
  const THORN_COST = 1;
  const BUBBLE_RESPAWN = 8;
  const BOUNCE_PENALTY = 3;
  const GUARD_PENALTY = 4;
  const GUARD_RADIUS = 25;
  const COMBO_WINDOW = 3;
  const SAVE_KEY = 'foxStarSave.v2';

  const MAP1 = [
    'TTTTTTTTTTTTTTTT',
    'T..............T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'T..............T',
    'T.....FFF......T',
    'T.....FFF......T',
    'T.....FFF......T',
    'T..............T',
    'TTTTTTTTTTTTTTTT'
  ];

  const MAP2 = [
    'TTTTTTTTTTTTTTTT',
    'T..............T',
    'T....FFF...FFF.T',
    'T....FFF...FFF.T',
    'T....FFF...FFF.T',
    'T..............T',
    'T..FFF.........T',
    'T..FFF.........T',
    'T..FFF.........T',
    'T..............T',
    'TTTTTTTTTTTTTTTT'
  ];

  const MAP3 = [
    'TTTTTTTTTTTTTTTT',
    'T..............T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'T....FF..FF....T',
    'T....FF..FF....T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'T..FFF....FFF..T',
    'TTTTTTTTTTTTTTTT'
  ];

  // p: 1 = 普通星；p: 3 = 金星（都落在荆棘上）
  const LEVELS = {
    1: {
      id: 1,
      tag: '第 1 关',
      name: '采摘星光',
      map: MAP1,
      time: 45,
      goal: 10,
      threeStarTime: 12,
      start: { x: 8, y: 9 },
      stars: [
        { x: 1, y: 1, p: 1 }, { x: 8, y: 1, p: 1 }, { x: 13, y: 1, p: 1 },
        { x: 1, y: 4, p: 1 }, { x: 14, y: 4, p: 1 },
        { x: 3, y: 6, p: 1 }, { x: 12, y: 6, p: 1 },
        { x: 1, y: 9, p: 1 }, { x: 9, y: 9, p: 1 },
        { x: 4, y: 3, p: 3 }, { x: 11, y: 3, p: 3 }, { x: 7, y: 7, p: 3 }
      ],
      bubbles: [[2, 6], [13, 4], [7, 5]],
      guards: [],
      palette: {
        grassA: '#3f6a56', grassB: '#3b6552',
        thornA: '#33574a', thornB: '#2f5145'
      }
    },
    2: {
      id: 2,
      tag: '第 2 关',
      name: '萤火巡逻',
      map: MAP2,
      time: 50,
      goal: 13,
      threeStarTime: 14,
      start: { x: 2, y: 9 },
      stars: [
        { x: 1, y: 1, p: 1 }, { x: 9, y: 1, p: 1 }, { x: 14, y: 1, p: 1 },
        { x: 1, y: 5, p: 1 }, { x: 8, y: 5, p: 1 }, { x: 14, y: 5, p: 1 },
        { x: 9, y: 7, p: 1 }, { x: 1, y: 9, p: 1 }, { x: 8, y: 9, p: 1 },
        { x: 14, y: 9, p: 1 },
        { x: 6, y: 3, p: 3 }, { x: 12, y: 3, p: 3 }, { x: 4, y: 7, p: 3 }
      ],
      bubbles: [[8, 4], [14, 4], [2, 6]],
      guards: [
        { path: [[3, 1], [13, 1], [13, 5], [3, 5]], speed: 2.3 },
        { path: [[7, 9], [14, 9], [14, 6], [7, 6]], speed: 1.9 }
      ],
      palette: {
        grassA: '#3d6861', grassB: '#39625c',
        thornA: '#315249', thornB: '#2d4c44'
      }
    },
    3: {
      id: 3,
      tag: '第 3 关',
      name: '星潮深处',
      map: MAP3,
      time: 60,
      goal: 14,
      threeStarTime: 18,
      start: { x: 7, y: 5 },
      stars: [
        { x: 1, y: 1, p: 1 }, { x: 8, y: 1, p: 1 }, { x: 14, y: 1, p: 1 },
        { x: 1, y: 5, p: 1 }, { x: 8, y: 5, p: 1 }, { x: 14, y: 5, p: 1 },
        { x: 1, y: 9, p: 1 }, { x: 14, y: 9, p: 1 },
        { x: 4, y: 3, p: 3 }, { x: 11, y: 3, p: 3 },
        { x: 4, y: 8, p: 3 }, { x: 11, y: 8, p: 3 }
      ],
      bubbles: [[1, 4], [14, 4], [8, 6]],
      guards: [
        { path: [[2, 1], [13, 1], [13, 4], [2, 4]], speed: 2.3 },
        { path: [[2, 9], [13, 9], [13, 7], [2, 7]], speed: 2.0 },
        { path: [[8, 1], [8, 9], [9, 9], [9, 1]], speed: 1.7 }
      ],
      palette: {
        grassA: '#42606b', grassB: '#3d5a66',
        thornA: '#35515b', thornB: '#304a55'
      }
    }
  };

  function briefRules(level) {
    const rules = [
      '普通星 +1，金星 +3；收集后星星消失，顶部进度增加。',
      '金星长在 3x3 荆棘丛中心，没有护盾进不去。',
      '捡到蓝色气泡获得 6 秒护盾；每踩一格荆棘消耗 1 秒。',
      '护盾耗尽时如果还在荆棘上，会被弹回空地并扣 3 秒。',
      '3 秒内连续收星会累积连击，每 3 连击奖励 1 秒。'
    ];
    if (level.guards.length) {
      rules.push(`萤火虫沿虚线巡逻，碰到扣 ${GUARD_PENALTY} 秒并被撞回空地。`);
    }
    rules.push(level.id === 1
      ? '先扫普通星，还是先拿护盾冲金星？'
      : '星星更多、路线更长，先拿哪一颗？');
    return rules;
  }

  /* ============================================================
   * 2. DOM
   * ============================================================ */
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const stage = $('stage');

  const el = {
    hud: $('hud'),
    progress: $('hudProgress'),
    score: $('hudScore'),
    goal: $('hudGoal'),
    time: $('hudTime'),
    pillTime: $('pillTime'),
    pillShield: $('pillShield'),
    shieldBar: $('hudShieldBar'),
    shieldText: $('hudShieldText'),
    overlayMenu: $('overlayMenu'),
    overlayBrief: $('overlayBrief'),
    overlayPause: $('overlayPause'),
    overlayResult: $('overlayResult'),
    briefTitle: $('briefTitle'),
    briefGoal: $('briefGoal'),
    briefRules: $('briefRules'),
    levelList: $('levelList'),
    btnStart: $('btnStart'),
    btnBriefMenu: $('btnBriefMenu'),
    btnPause: $('btnPause'),
    btnResume: $('btnResume'),
    btnPauseRestart: $('btnPauseRestart'),
    btnPauseMenu: $('btnPauseMenu'),
    btnSound: $('btnSound'),
    btnNext: $('btnNext'),
    btnRetry: $('btnRetry'),
    btnResultMenu: $('btnResultMenu'),
    resultMark: $('resultMark'),
    resultTitle: $('resultTitle'),
    resultSub: $('resultSub'),
    resultMedals: $('resultMedals'),
    resultRecord: $('resultRecord'),
    toast: $('toast'),
    botBadge: $('botBadge')
  };

  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  /* ============================================================
   * 3. 状态
   * ============================================================ */
  const G = {
    phase: 'menu',        // menu | briefing | playing | paused | won | lost
    levelId: 1,
    level: LEVELS[1],
    map: LEVELS[1].map,
    cat: null,
    stars: [],
    bubbles: [],
    guards: [],
    score: 0,
    collected: 0,
    shield: 0,
    timeLeft: LEVELS[1].time,
    elapsed: 0,
    bounces: 0,
    guardHits: 0,
    blocks: 0,
    combo: 0,
    comboTimer: 0,
    comboFlash: 0,
    maxCombo: 0,
    invuln: 0,
    controlLock: 0,
    shake: 0,
    flash: 0,
    particles: [],
    popups: [],
    t: 0,
    lastTick: 0,
    resultMedal: 0,
    newRecord: false,
    input: { held: [], botDir: null, tap: null }
  };

  let THORN_CELLS = [];
  const bgCache = new Map();

  const Save = {
    data: { unlocked: 1, records: {} },
    load() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            this.data.unlocked = Math.max(1, Math.min(3, Number(parsed.unlocked) || 1));
            this.data.records = parsed.records && typeof parsed.records === 'object'
              ? parsed.records : {};
          }
        }
      } catch (e) { /* 本地存储不可用时，本次会话仍可正常游玩 */ }
    },
    persist() {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* ignore */ }
    }
  };
  Save.load();

  /* ============================================================
   * 4. 音效（WebAudio 合成）
   * ============================================================ */
  const Sfx = {
    ctx: null,
    enabled: true,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, type, vol, delay) {
      if (!this.enabled || !this.ctx) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },
    collect() {
      this.tone(880, 0.09, 'triangle', 0.12, 0);
      this.tone(1320, 0.12, 'triangle', 0.09, 0.07);
    },
    gold() {
      this.tone(660, 0.09, 'triangle', 0.13, 0);
      this.tone(990, 0.09, 'triangle', 0.12, 0.07);
      this.tone(1320, 0.15, 'triangle', 0.1, 0.14);
    },
    combo() {
      this.tone(1180, 0.07, 'triangle', 0.11, 0);
      this.tone(1480, 0.1, 'triangle', 0.1, 0.06);
    },
    hit() {
      this.tone(300, 0.12, 'sawtooth', 0.1, 0);
      this.tone(170, 0.2, 'square', 0.08, 0.05);
      this.tone(90, 0.22, 'sine', 0.1, 0.1);
    },
    bubble() {
      this.tone(520, 0.1, 'sine', 0.12, 0);
      this.tone(780, 0.12, 'sine', 0.1, 0.08);
      this.tone(1040, 0.16, 'sine', 0.08, 0.16);
    },
    thorn() {
      this.tone(240, 0.06, 'sawtooth', 0.05, 0);
    },
    blocked() {
      this.tone(180, 0.12, 'square', 0.07, 0);
      this.tone(140, 0.16, 'square', 0.05, 0.06);
    },
    bounce() {
      this.tone(220, 0.18, 'sawtooth', 0.13, 0);
      this.tone(150, 0.26, 'square', 0.09, 0.06);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.12, i * 0.11));
    },
    lose() {
      [440, 349, 262].forEach((f, i) => this.tone(f, 0.24, 'sine', 0.11, i * 0.15));
    },
    tick() {
      this.tone(1180, 0.05, 'square', 0.045);
    }
  };

  /* ============================================================
   * 5. 工具
   * ============================================================ */
  function hash(x, y) {
    let h = x * 374761393 + y * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function ellipse(c, x, y, rx, ry, rot) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    c.fill();
  }
  function rrect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
    c.fill();
  }
  function tri(c, x1, y1, x2, y2, x3, y3) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.lineTo(x3, y3);
    c.closePath();
    c.fill();
  }
  function cellCenter(gx, gy) {
    return { x: gx * TILE + TILE / 2, y: gy * TILE + TILE / 2 };
  }
  function cellAt(x, y) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 'T';
    return G.map[y][x];
  }
  function isThorn(x, y) { return cellAt(x, y) === 'F'; }
  function isWall(x, y) { return cellAt(x, y) === 'T'; }

  /* ============================================================
   * 6. 背景绘制（只构建一次）
   * ============================================================ */

  function buildBackground(level) {
    const cv = document.createElement('canvas');
    cv.width = W * 2;
    cv.height = H * 2;
    const g = cv.getContext('2d');
    g.scale(2, 2);

    const pal = level.palette;
    const thorns = [];
    const blocked = new Set();
    level.stars.forEach(s => blocked.add(s.x + ',' + s.y));
    level.bubbles.forEach(([x, y]) => blocked.add(x + ',' + y));
    blocked.add(level.start.x + ',' + level.start.y);

    // 草地
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const ch = level.map[y][x];
        const px = x * TILE;
        const py = y * TILE;
        const alt = (x + y) % 2;

        g.fillStyle = ch === 'F'
          ? (alt ? pal.thornA : pal.thornB)
          : (alt ? pal.grassA : pal.grassB);
        g.fillRect(px, py, TILE, TILE);

        if (ch === 'F') thorns.push([x, y]);

        if (ch !== 'T') {
          // 草叶
          for (let i = 0; i < 3; i++) {
            const gx = px + 5 + hash(x + i, y * 3 + i) * 38;
            const gy = py + 8 + hash(x * 2 + i, y + i) * 34;
            g.strokeStyle = 'rgba(150, 205, 168, 0.18)';
            g.lineWidth = 1.4;
            g.beginPath();
            g.moveTo(gx, gy);
            g.lineTo(gx + 1, gy - 4);
            g.stroke();
          }
        }

        // 空地装饰：小花 / 石头 / 萤火虫
        if (ch === '.' && !blocked.has(x + ',' + y)) {
          const r = hash(x * 31 + 5, y * 17 + 3);
          const ox = px + 12 + hash(x + 2, y + 8) * 24;
          const oy = py + 14 + hash(x + 9, y + 1) * 22;

          if (r > 0.9) {
            // 萤火虫
            const grad = g.createRadialGradient(ox, oy, 0, ox, oy, 7);
            grad.addColorStop(0, 'rgba(255, 238, 170, 0.85)');
            grad.addColorStop(1, 'rgba(255, 238, 170, 0)');
            g.fillStyle = grad;
            circle(g, ox, oy, 7);
            g.fillStyle = '#fff6c8';
            circle(g, ox, oy, 1.2);
          } else if (r > 0.8) {
            // 小石头
            g.fillStyle = 'rgba(10, 24, 20, 0.18)';
            ellipse(g, ox, oy + 3, 7, 2.6);
            g.fillStyle = '#5c6f68';
            ellipse(g, ox, oy, 6, 4.2);
            g.fillStyle = '#7d9188';
            ellipse(g, ox - 1.4, oy - 1.2, 3.3, 2.2);
          } else if (r > 0.7) {
            // 夜花
            g.fillStyle = 'rgba(240, 248, 255, 0.75)';
            for (let k = 0; k < 5; k++) {
              const a = (Math.PI * 2 * k) / 5;
              circle(g, ox + Math.cos(a) * 2.4, oy + Math.sin(a) * 2.4, 1.9);
            }
            g.fillStyle = '#ffd166';
            circle(g, ox, oy, 1.6);
          }
        }
      }
    }

    // 荆棘丛
    thorns.forEach(([x, y]) => drawBramble(g, x, y));

    // 边界松树（按 y 排序）
    const trees = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (level.map[y][x] === 'T') trees.push({ x, y });
      }
    }
    trees.sort((a, b) => a.y - b.y || a.x - b.x);
    trees.forEach(o => drawPine(g, o.x, o.y));

    return cv;
  }

  function drawBramble(g, gx, gy) {
    const px = gx * TILE;
    const py = gy * TILE;

    g.fillStyle = 'rgba(12, 30, 24, 0.35)';
    rrect(g, px + 5, py + 7, TILE - 10, TILE - 12, 11);

    const seed = hash(gx * 3 + 1, gy * 5 + 2);
    // 藤蔓
    for (let i = 0; i < 4; i++) {
      const sx = px + 6 + seed * 30 + i * 3;
      const sy = py + 8 + ((i * 13 + seed * 20) % 32);
      const cx = px + 18 + Math.sin(seed * 9 + i) * 14;
      const cy = py + 16 + Math.cos(seed * 7 + i) * 13;
      g.strokeStyle = i % 2 ? '#284a39' : '#1d392c';
      g.lineWidth = 2.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo(cx, cy, px + 10 + ((i * 17 + seed * 30) % 28), py + 38 - i * 2);
      g.stroke();
    }

    // 尖刺
    g.fillStyle = '#6d5840';
    for (let i = 0; i < 4; i++) {
      const sx = px + 12 + hash(gx + i * 7, gy + i * 3) * 26;
      const sy = py + 12 + hash(gx * 5 + i, gy + i * 9) * 26;
      const a = hash(gx + i, gy * 2 + i) * Math.PI;
      tri(
        g,
        sx, sy,
        sx + Math.cos(a) * 5, sy + Math.sin(a) * 5,
        sx + Math.cos(a + 1.8) * 4, sy + Math.sin(a + 1.8) * 4
      );
    }

    // 紫色浆果
    g.fillStyle = 'rgba(167, 124, 196, 0.85)';
    circle(g, px + 16 + seed * 16, py + 30 - seed * 8, 1.8);
    circle(g, px + 33 - seed * 10, py + 17 + seed * 9, 1.4);
  }

  function drawPine(g, gx, gy) {
    const cx = gx * TILE + TILE / 2;
    const baseY = gy * TILE + TILE - 2;

    g.fillStyle = 'rgba(4, 12, 16, 0.32)';
    ellipse(g, cx, baseY + 2, 20, 6);

    g.fillStyle = '#4a3a2b';
    rrect(g, cx - 4, baseY - 12, 8, 14, 2);

    const layers = [
      { y: baseY - 6, w: 24, h: 22, color: '#153a31' },
      { y: baseY - 21, w: 19, h: 19, color: '#1b4a3d' },
      { y: baseY - 34, w: 14, h: 17, color: '#225a49' }
    ];
    layers.forEach((l, i) => {
      g.fillStyle = l.color;
      tri(g, cx, l.y - l.h, cx - l.w, l.y, cx + l.w, l.y);
      g.fillStyle = 'rgba(150, 220, 190, 0.14)';
      tri(g, cx, l.y - l.h, cx - l.w, l.y, cx - 2, l.y);
    });

    g.fillStyle = 'rgba(200, 240, 220, 0.35)';
    circle(g, cx - 4, baseY - 40, 1.6);
  }

  function getBackground() {
    if (!bgCache.has(G.levelId)) {
      bgCache.set(G.levelId, buildBackground(G.level));
    }
    return bgCache.get(G.levelId);
  }

  /* ============================================================
   * 7. 角色 / 道具绘制
   * ============================================================ */
  function drawStarShape(c, cx, cy, outer, inner) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? inner : outer;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
    c.fill();
  }

  function drawStar(c, cx, cy, t, star) {
    const gold = star.p > 1;
    const bob = Math.sin(t * 2.4 + star.phase) * 2.2;
    const y = cy + bob;

    c.fillStyle = 'rgba(4, 14, 20, 0.25)';
    ellipse(c, cx, cy + 11, 8, 3);

    const glowR = gold ? 27 : 18;
    const glow = c.createRadialGradient(cx, y, 1, cx, y, glowR);
    glow.addColorStop(0, gold ? 'rgba(255, 210, 96, 0.55)' : 'rgba(255, 245, 200, 0.34)');
    glow.addColorStop(1, 'rgba(255, 210, 96, 0)');
    c.fillStyle = glow;
    circle(c, cx, y, glowR);

    const tw = 0.92 + 0.08 * Math.sin(t * 4 + star.phase);
    c.save();
    c.translate(cx, y);
    c.rotate(gold ? Math.sin(t * 1.6 + star.phase) * 0.14 : 0);
    c.scale(tw, tw);

    c.fillStyle = gold ? '#ffd166' : '#fff1b8';
    drawStarShape(c, 0, 0, gold ? 15 : 11, gold ? 7 : 5.2);
    c.fillStyle = gold ? '#fff5cc' : '#fffdf2';
    drawStarShape(c, 0, -0.5, gold ? 8.6 : 6.2, gold ? 4.1 : 3);
    c.restore();

    if (gold) {
      for (let i = 0; i < 3; i++) {
        const a = t * 1.4 + i * 2.1 + star.phase * 6;
        const rr = 18 + Math.sin(t * 2 + i) * 2;
        c.fillStyle = 'rgba(255, 238, 170, 0.9)';
        circle(c, cx + Math.cos(a) * rr, y + Math.sin(a) * rr, 1.4);
      }
    }
  }

  function drawBubble(c, cx, cy, t, bubble) {
    const bob = Math.sin(t * 2 + bubble.phase) * 2.2;
    const y = cy + bob;
    const r = 15 + Math.sin(t * 3 + bubble.phase) * 0.8;

    const glow = c.createRadialGradient(cx, y, 1, cx, y, r + 12);
    glow.addColorStop(0, 'rgba(143, 232, 245, 0.26)');
    glow.addColorStop(1, 'rgba(143, 232, 245, 0)');
    c.fillStyle = glow;
    circle(c, cx, y, r + 12);

    c.fillStyle = 'rgba(143, 232, 245, 0.13)';
    circle(c, cx, y, r);
    c.strokeStyle = 'rgba(190, 248, 255, 0.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, y, r, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(cx, y, r - 3.5, -2.6, -1.2);
    c.stroke();

    // 中间的小盾牌
    c.fillStyle = 'rgba(225, 252, 255, 0.95)';
    c.beginPath();
    c.moveTo(cx, y - 6.5);
    c.lineTo(cx + 5.4, y - 3.8);
    c.lineTo(cx + 4.4, y + 3);
    c.quadraticCurveTo(cx, y + 7.5, cx - 4.4, y + 3);
    c.lineTo(cx - 5.4, y - 3.8);
    c.closePath();
    c.fill();
  }

  function drawGuardPath(c, guard) {
    c.save();
    c.strokeStyle = 'rgba(255, 232, 140, 0.26)';
    c.lineWidth = 1.3;
    c.setLineDash([5, 8]);
    c.lineCap = 'round';
    c.beginPath();
    guard.path.forEach(([x, y], i) => {
      const p = cellCenter(x, y);
      if (i === 0) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    });
    c.closePath();
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = 'rgba(255, 232, 140, 0.45)';
    guard.path.forEach(([x, y]) => {
      const p = cellCenter(x, y);
      circle(c, p.x, p.y, 1.8);
    });
    c.restore();
  }

  function drawFirefly(c, cx, cy, t, guard) {
    const bob = Math.sin(t * 3.2 + guard.phase) * 2.6;
    const y = cy + bob;

    const halo = c.createRadialGradient(cx, y, 1, cx, y, 22);
    halo.addColorStop(0, 'rgba(255, 238, 150, 0.42)');
    halo.addColorStop(0.5, 'rgba(255, 220, 120, 0.16)');
    halo.addColorStop(1, 'rgba(255, 220, 120, 0)');
    c.fillStyle = halo;
    circle(c, cx, y, 22);

    // 拖尾
    for (let i = 1; i <= 3; i++) {
      c.fillStyle = `rgba(255, 240, 170, ${0.26 / i})`;
      circle(c, cx - guard.vx * i * 3.6, y - guard.vy * i * 3.6, 3.4 - i * 0.6);
    }

    // 翅膀
    c.fillStyle = 'rgba(210, 245, 255, 0.3)';
    ellipse(c, cx - 4.5, y - 5.5, 5, 2.4, -0.55);
    ellipse(c, cx + 4.5, y - 5.5, 5, 2.4, 0.55);

    // 身体
    c.fillStyle = '#ffe27a';
    circle(c, cx, y, 4.8);
    c.fillStyle = '#fff9d0';
    circle(c, cx, y, 2.4);
    c.fillStyle = 'rgba(90, 70, 20, 0.75)';
    circle(c, cx - 1.4, y - 0.6, 0.8);
    circle(c, cx + 1.4, y - 0.6, 0.8);
  }

  function drawShieldAura(c, cx, cy, t) {
    const pulse = 0.9 + 0.1 * Math.sin(t * 6);
    const r = 27 * pulse;

    const grad = c.createRadialGradient(cx, cy, r * 0.35, cx, cy, r);
    grad.addColorStop(0, 'rgba(143, 232, 245, 0.04)');
    grad.addColorStop(0.72, 'rgba(143, 232, 245, 0.14)');
    grad.addColorStop(1, 'rgba(160, 240, 255, 0.42)');
    c.fillStyle = grad;
    circle(c, cx, cy, r);

    c.strokeStyle = 'rgba(180, 248, 255, 0.75)';
    c.lineWidth = 1.5;
    c.setLineDash([4, 5]);
    c.beginPath();
    c.arc(cx, cy, r, t * 1.2, t * 1.2 + Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    // 剩余护盾秒数：外圈青色进度弧
    const pct = Math.max(0, Math.min(1, G.shield / SHIELD_TIME));
    if (pct > 0) {
      c.strokeStyle = 'rgba(143, 232, 245, 0.95)';
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(cx, cy, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      c.stroke();
      c.lineCap = 'butt';
    }

    for (let i = 0; i < 4; i++) {
      const a = t * 1.5 + i * Math.PI / 2;
      c.fillStyle = 'rgba(210, 250, 255, 0.85)';
      circle(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.5);
    }
  }

  function drawFox(c, cx, cy, t, moving, face, blink) {
    const bob = moving ? Math.sin(t * 19) * 1.6 : Math.sin(t * 2.1) * 0.7;
    const y = cy + bob;
    const f = face;

    c.fillStyle = 'rgba(4, 14, 20, 0.28)';
    ellipse(c, cx, cy + 17, 17, 5.5);

    // 尾巴
    const wag = Math.sin(t * 3.2) * 4;
    c.strokeStyle = '#d9762f';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx - f * 10, y + 4);
    c.quadraticCurveTo(cx - f * 24, y + 2 + wag, cx - f * 20, y - 11 + wag);
    c.stroke();
    c.fillStyle = '#fff2df';
    circle(c, cx - f * 20, y - 12 + wag, 4);

    // 腿
    const phase = moving ? Math.sin(t * 21) : 0;
    c.fillStyle = '#c86a28';
    rrect(c, cx - 10, y + 7, 7, 11 + phase * 2, 3.5);
    rrect(c, cx + 4, y + 7, 7, 11 - phase * 2, 3.5);
    c.fillStyle = '#e8944f';
    rrect(c, cx - 3, y + 8, 7, 10 - phase * 2, 3.5);
    rrect(c, cx + 10, y + 8, 7, 10 + phase * 2, 3.5);

    // 身体
    c.fillStyle = '#e8833a';
    ellipse(c, cx, y + 2, 16, 11.5);
    c.fillStyle = '#ffd9ae';
    ellipse(c, cx + f * 2, y + 6, 9, 6);

    // 脑袋
    const hx = cx + f * 8;
    const hy = y - 9;

    c.fillStyle = '#d9762f';
    tri(c, hx - 10, hy - 6, hx - 5, hy - 18, hx + 1, hy - 8);
    tri(c, hx + 2, hy - 8, hx + 9, hy - 17, hx + 11, hy - 4);
    c.fillStyle = '#5a3a2c';
    tri(c, hx - 7.6, hy - 8, hx - 5, hy - 14, hx - 2.2, hy - 8.6);
    tri(c, hx + 4, hy - 8.6, hx + 7.8, hy - 14, hx + 8.4, hy - 7);

    c.fillStyle = '#f49a4e';
    circle(c, hx, hy, 11.5);
    c.fillStyle = '#fff3e2';
    ellipse(c, hx + f * 4, hy + 4.6, 7, 5.2);

    if (blink) {
      c.strokeStyle = '#3a2a22';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(hx - 4.5, hy - 2); c.lineTo(hx - 0.5, hy - 2);
      c.moveTo(hx + 2.5, hy - 2); c.lineTo(hx + 6.5, hy - 2);
      c.stroke();
    } else {
      c.fillStyle = '#3a2a22';
      circle(c, hx - 2.4, hy - 2.4, 2.4);
      circle(c, hx + 4.8, hy - 2.4, 2.4);
      c.fillStyle = '#fff';
      circle(c, hx - 1.7, hy - 3.1, 0.9);
      circle(c, hx + 5.5, hy - 3.1, 0.9);
    }

    c.fillStyle = '#3a2a22';
    circle(c, hx + f * 8.6, hy + 4.8, 2.1);
    c.fillStyle = 'rgba(255, 140, 120, 0.35)';
    circle(c, hx - 6.5, hy + 3.5, 2.5);
    circle(c, hx + 9.5, hy + 1.5, 2.1);
  }

  /* ============================================================
   * 8. 特效
   * ============================================================ */
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (speed || 90) * (0.4 + Math.random() * 0.8);
      G.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 30,
        life: 0.55 + Math.random() * 0.35,
        max: 0.9,
        size: 2 + Math.random() * 3,
        color,
        gravity: 240
      });
    }
  }

  function confetti() {
    const colors = ['#ffd166', '#8fe8f5', '#b79bff', '#ff9f68', '#fff1b8'];
    for (let i = 0; i < 60; i++) {
      G.particles.push({
        x: Math.random() * W,
        y: -20 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 60,
        vy: 60 + Math.random() * 90,
        life: 2.2 + Math.random() * 0.8,
        max: 3,
        size: 3 + Math.random() * 4,
        color: colors[i % colors.length],
        gravity: 30,
        square: true
      });
    }
  }

  function popup(gx, gy, text, color, emphasize) {
    const p = cellCenter(gx, gy);
    const duration = emphasize ? 1.4 : 1.1;
    G.popups.push({
      x: p.x,
      y: p.y - 12,
      text,
      color: color || '#fff',
      life: duration,
      max: duration,
      size: emphasize ? 21 : 14
    });
  }

  function updateEffects(dt) {
    const d = dt / 1000;
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.vy += (p.gravity || 0) * d;
      p.life -= d;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.popups.length - 1; i >= 0; i--) {
      const p = G.popups[i];
      p.y -= 26 * d;
      p.life -= d;
      if (p.life <= 0) G.popups.splice(i, 1);
    }
    if (G.shake > 0) G.shake = Math.max(0, G.shake - 60 * d);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - 2.2 * d);
    if (G.controlLock > 0) G.controlLock = Math.max(0, G.controlLock - d);
  }

  function renderEffects(c) {
    G.particles.forEach(p => {
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      c.fillStyle = p.color;
      if (p.square) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.x * 0.02 + p.life * 2);
        c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        c.restore();
      } else {
        circle(c, p.x, p.y, p.size * a);
      }
    });
    c.globalAlpha = 1;

    G.popups.forEach(p => {
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      c.font = `700 ${p.size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(20, 28, 34, 0.65)';
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
    });
    c.globalAlpha = 1;
    c.textAlign = 'left';
  }

  /* ============================================================
   * 9. 流程
   * ============================================================ */
  function setupLevel(levelId) {
    const level = LEVELS[levelId] || LEVELS[1];
    G.levelId = level.id;
    G.level = level;
    G.map = level.map;

    THORN_CELLS = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (level.map[y][x] === 'F') THORN_CELLS.push([x, y]);
      }
    }

    G.cat = {
      x: level.start.x, y: level.start.y,
      from: null, to: null, p: 0, moving: false,
      dir: { x: 1, y: 0 }, face: 1, bump: 0
    };
    G.stars = level.stars.map((s, i) => ({
      x: s.x, y: s.y, p: s.p, taken: false,
      phase: hash(s.x + i * 5, s.y + i * 3) * Math.PI * 2
    }));
    G.bubbles = level.bubbles.map(([x, y], i) => ({
      x, y, cd: 0,
      phase: hash(x + i * 7, y + i) * Math.PI * 2
    }));
    G.guards = level.guards.map((guard, i) => {
      const first = cellCenter(guard.path[0][0], guard.path[0][1]);
      const next = cellCenter(guard.path[1][0], guard.path[1][1]);
      const len = dist(first.x, first.y, next.x, next.y) || 1;
      return {
        path: guard.path,
        speed: guard.speed,
        seg: 0,
        segP: 0,
        px: first.x,
        py: first.y,
        vx: (next.x - first.x) / len,
        vy: (next.y - first.y) / len,
        phase: hash(i * 11 + 3, i * 7 + 5) * Math.PI * 2
      };
    });

    G.score = 0;
    G.collected = 0;
    G.shield = 0;
    G.timeLeft = level.time;
    G.elapsed = 0;
    G.bounces = 0;
    G.guardHits = 0;
    G.blocks = 0;
    G.combo = 0;
    G.comboTimer = 0;
    G.comboFlash = 0;
    G.maxCombo = 0;
    G.invuln = 0;
    G.controlLock = 0;
    G.shake = 0;
    G.flash = 0;
    G.particles = [];
    G.popups = [];
    G.lastTick = Math.ceil(level.time);
    G.resultMedal = 0;
    G.newRecord = false;
    G.input.held = [];
    G.input.botDir = null;
    G.input.tap = null;

    updateHUD();
    getBackground();
  }

  function medalText(n) {
    return '★'.repeat(n) + '☆'.repeat(3 - n);
  }

  function renderMenu() {
    el.levelList.querySelectorAll('.level-card').forEach(card => {
      const id = Number(card.dataset.level);
      const level = LEVELS[id];
      const unlocked = id <= Save.data.unlocked;
      const rec = Save.data.records[id];
      card.classList.toggle('locked', !unlocked);
      card.querySelector('[data-medal]').textContent = rec ? medalText(rec.medal) : '☆☆☆';
      card.querySelector('[data-medal]').classList.toggle('earned', !!rec && rec.medal > 0);
      card.querySelector('.level-meta').textContent = `${level.time} 秒 · 目标 ${level.goal}`;
      card.querySelector('[data-best]').textContent = unlocked
        ? (rec
          ? `最佳：${medalText(rec.medal)} · 剩余 ${rec.best.toFixed(1)} 秒`
          : '最佳：暂无记录')
        : '未解锁 · 先通过上一关';
    });
  }

  function showBrief(levelId) {
    G.phase = 'briefing';
    setupLevel(Number(levelId) || G.levelId || 1);
    hideOverlays();
    clearToast();

    const level = G.level;
    el.briefTitle.textContent = `${level.tag} · ${level.name}`;
    el.briefGoal.textContent = `目标：${level.time} 秒内收集 ${level.goal} 点星光。`;
    el.briefRules.replaceChildren(...briefRules(level).map(rule => {
      const li = document.createElement('li');
      li.textContent = rule;
      return li;
    }));

    el.overlayBrief.classList.add('show');
    el.btnStart.focus();
    updateHUD();
  }

  function startGame(levelId) {
    G.phase = 'playing';
    setupLevel(Number(levelId) || G.levelId || 1);
    hideOverlays();
    clearToast();
    Sfx.ensure();
    canvas.focus();
    updateHUD();
  }

  function restart() {
    startGame(G.levelId);
  }

  function showMenu() {
    G.phase = 'menu';
    setupLevel(G.levelId || 1);
    hideOverlays();
    clearToast();
    renderMenu();
    el.overlayMenu.classList.add('show');
    const first = el.levelList.querySelector('.level-card:not(.locked)');
    if (first) first.focus();
    updateHUD();
  }

  function pauseGame() {
    if (G.phase !== 'playing') return;
    G.phase = 'paused';
    G.input.held = [];
    G.input.botDir = null;
    G.input.tap = null;
    el.overlayPause.classList.add('show');
    el.btnPause.hidden = true;
    el.btnResume.focus();
    updateHUD();
  }

  function resumeGame() {
    if (G.phase !== 'paused') return;
    G.phase = 'playing';
    el.overlayPause.classList.remove('show');
    el.btnPause.hidden = false;
    canvas.focus();
    Sfx.ensure();
    updateHUD();
  }

  function hideOverlays() {
    el.overlayMenu.classList.remove('show');
    el.overlayBrief.classList.remove('show');
    el.overlayPause.classList.remove('show');
    el.overlayResult.classList.remove('show');
  }

  function computeMedal() {
    const mistakes = G.bounces + G.guardHits;
    if (mistakes === 0 && G.timeLeft >= G.level.threeStarTime) return 3;
    if (mistakes <= 1 && G.timeLeft >= 4) return 2;
    return 1;
  }

  function endGame(win) {
    if (G.phase === 'won' || G.phase === 'lost') return;
    G.phase = win ? 'won' : 'lost';
    G.input.held = [];
    G.input.botDir = null;
    clearToast();

    const nextId = G.levelId < 3 ? G.levelId + 1 : null;
    const prev = Save.data.records[G.levelId] || { medal: 0, best: 0 };
    G.resultMedal = win ? computeMedal() : 0;

    if (win) {
      Sfx.win();
      confetti();
      const p = cellCenter(G.cat.x, G.cat.y);
      burst(p.x, p.y - 10, '#ffe08a', 18, 140);

      G.newRecord = G.resultMedal > prev.medal || G.timeLeft > prev.best;
      Save.data.records[G.levelId] = {
        medal: Math.max(prev.medal, G.resultMedal),
        best: Math.max(prev.best, G.timeLeft)
      };
      Save.data.unlocked = Math.max(Save.data.unlocked, nextId || 3);
      Save.persist();
    } else {
      Sfx.lose();
    }

    el.resultMark.textContent = win ? '✓' : '!';
    el.resultMark.classList.toggle('lose', !win);

    el.resultMedals.replaceChildren(...[0, 1, 2].map(i => {
      const span = document.createElement('span');
      span.textContent = i < G.resultMedal ? '★' : '☆';
      if (i < G.resultMedal) span.classList.add('on');
      return span;
    }));

    if (win) {
      el.resultTitle.textContent = G.levelId === 3 ? '三个夜晚都点亮了！' : '星光装满啦！';
      el.resultSub.textContent =
        `用时 ${G.elapsed.toFixed(1)} 秒 · 最高连击 x${G.maxCombo} · 弹回 ${G.bounces} 次 · 撞萤火虫 ${G.guardHits} 次。`;
    } else {
      el.resultTitle.textContent = '时间到，还差一点';
      el.resultSub.textContent =
        `还差 ${Math.max(0, G.level.goal - G.score)} 点星光 · 最高连击 x${G.maxCombo} · 弹回 ${G.bounces} 次。`;
    }

    if (win) {
      const rec = Save.data.records[G.levelId];
      el.resultRecord.textContent =
        `${G.newRecord ? '新纪录！' : '本关最佳：'}${medalText(rec.medal)} · 剩余 ${rec.best.toFixed(1)} 秒`;
    } else {
      el.resultRecord.textContent = prev.medal
        ? `本关最佳：${medalText(prev.medal)} · 剩余 ${prev.best.toFixed(1)} 秒`
        : '还有机会，再试一次吧';
    }

    el.btnNext.hidden = !(win && nextId);
    if (win && nextId) {
      el.btnNext.textContent = `下一关 · ${LEVELS[nextId].name}`;
      el.btnNext.dataset.next = String(nextId);
    }

    setTimeout(() => {
      if (G.phase === 'won' || G.phase === 'lost') {
        el.overlayResult.classList.add('show');
        if (win && nextId) el.btnNext.focus();
        else el.btnRetry.focus();
      }
    }, 460);

    updateHUD();
  }

  function checkWin() {
    if (G.phase === 'playing' && G.score >= G.level.goal) endGame(true);
  }

  /* ============================================================
   * 10. 更新
   * ============================================================ */
  function updateCat(dt) {
    const cat = G.cat;
    if (!cat) return;
    if (cat.bump > 0) cat.bump = Math.max(0, cat.bump - dt / 1000);

    const wasMoving = cat.moving;
    if (cat.moving) {
      cat.p += dt / STEP_MS;
      if (cat.p >= 1) {
        cat.p = 1;
        cat.moving = false;
        cat.x = cat.to.x;
        cat.y = cat.to.y;
        onArrive();
      }
    }

    if (!wasMoving && !cat.moving && G.phase === 'playing' && G.controlLock <= 0) {
      tryStep();
    }
  }

  function tryStep() {
    const cat = G.cat;
    if (!cat || cat.bump > 0) return;
    const d = currentDir();
    if (!d) return;

    cat.dir = d;
    if (d.x) cat.face = d.x > 0 ? 1 : -1;

    const nx = cat.x + d.x;
    const ny = cat.y + d.y;

    if (isWall(nx, ny)) {
      cat.bump = 0.16;
      G.shake = Math.max(G.shake, 2);
      return;
    }

    if (isThorn(nx, ny)) {
      if (G.shield < THORN_COST) {
        cat.bump = 0.4;
        G.blocks++;
        G.shake = Math.max(G.shake, 4);
        if (G.shield > 0) {
          toast(`护盾只剩 ${G.shield.toFixed(1)} 秒，穿不过荆棘`, 1500);
        } else {
          toast('荆棘挡住了 · 先找蓝色护盾', 1500);
        }
        popup(cat.x, cat.y, '荆棘！', '#d8c3ff');
        Sfx.blocked();
        return;
      }

      G.shield = Math.max(0, G.shield - THORN_COST);
      updateHUD();
      popup(nx, ny, `护盾 −${THORN_COST}s`, '#9fe9ff');
      const p = cellCenter(nx, ny);
      burst(p.x, p.y, '#8fe8f5', 7, 70);
      Sfx.thorn();

      if (G.shield <= 0) {
        toast('护盾要耗尽了，拿到东西就撤', 1400);
      }
    }

    cat.from = { x: cat.x, y: cat.y };
    cat.to = { x: nx, y: ny };
    cat.p = 0;
    cat.moving = true;
  }

  function onArrive() {
    const cat = G.cat;

    const star = G.stars.find(s => !s.taken && s.x === cat.x && s.y === cat.y);
    if (star) {
      star.taken = true;
      G.collected++;
      G.score += star.p;

      G.combo = G.comboTimer > 0 ? G.combo + 1 : 1;
      G.comboTimer = COMBO_WINDOW;
      G.maxCombo = Math.max(G.maxCombo, G.combo);
      G.comboFlash = 0.6;

      if (G.combo >= 3 && G.combo % 3 === 0) {
        G.timeLeft += 1;
        popup(star.x, star.y - 1, '+1 秒', '#9fe9ff');
        toast(`连击 x${G.combo} · 奖励 1 秒`, 1300);
        Sfx.combo();
      }

      const p = cellCenter(star.x, star.y);
      burst(p.x, p.y, star.p > 1 ? '#ffd166' : '#ffb27a', star.p > 1 ? 18 : 10, star.p > 1 ? 150 : 100);
      popup(star.x, star.y, `+${star.p} 星光`, star.p > 1 ? '#ffe08a' : '#fff3d6', star.p > 1);
      if (star.p > 1) Sfx.gold(); else Sfx.collect();
      updateHUD();
      checkWin();
    }

    const bubble = G.bubbles.find(b => b.cd <= 0 && b.x === cat.x && b.y === cat.y);
    if (bubble) {
      bubble.cd = BUBBLE_RESPAWN;
      G.shield = SHIELD_TIME;
      const p = cellCenter(cat.x, cat.y);
      burst(p.x, p.y, '#8fe8f5', 14, 110);
      popup(cat.x, cat.y, '护盾 6 秒', '#b6f5ff', true);
      Sfx.bubble();
      toast('护盾 6 秒 · 每踩一格荆棘消耗 1 秒', 1700);
      updateHUD();
    }

    if (G.phase === 'playing' && G.shield <= 0 && isThorn(cat.x, cat.y)) {
      bounceOut();
    }
  }

  function bounceOut() {
    if (G.phase !== 'playing') return;
    const from = catPixel();
    const spot = nearestOpenCell(G.cat.x, G.cat.y);
    const cat = G.cat;

    cat.moving = false;
    cat.from = null;
    cat.to = null;
    cat.p = 0;
    cat.x = spot.x;
    cat.y = spot.y;

    G.bounces++;
    G.combo = 0;
    G.comboTimer = 0;
    G.shake = 12;
    G.flash = 1;
    G.controlLock = 0.3;
    G.timeLeft = Math.max(0, G.timeLeft - BOUNCE_PENALTY);
    Sfx.bounce();

    burst(from.x, from.y, '#c9a7ff', 14, 150);
    const p = cellCenter(spot.x, spot.y);
    burst(p.x, p.y, '#ffe0b8', 10, 90);
    popup(spot.x, spot.y, `−${BOUNCE_PENALTY} 秒`, '#ffb0a0');
    toast(`护盾耗尽，被困荆棘 · −${BOUNCE_PENALTY} 秒 · 已弹回空地`, 2000);
    updateHUD();

    if (G.timeLeft <= 0) endGame(false);
  }

  function nearestOpenCell(x, y) {
    let best = null;
    let bestD = Infinity;
    for (let gy = 0; gy < ROWS; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        if (G.map[gy][gx] === 'T' || G.map[gy][gx] === 'F') continue;
        const d = Math.abs(gx - x) + Math.abs(gy - y);
        if (d < bestD) {
          bestD = d;
          best = { x: gx, y: gy };
        }
      }
    }
    return best || { x: G.level.start.x, y: G.level.start.y };
  }

  function nearestSafeCell(x, y) {
    let best = null;
    let bestD = Infinity;
    for (let gy = 0; gy < ROWS; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        if (G.map[gy][gx] !== '.') continue;
        const nearGuard = G.guards.some(g => {
          const gxCell = Math.round((g.px - TILE / 2) / TILE);
          const gyCell = Math.round((g.py - TILE / 2) / TILE);
          return Math.abs(gx - gxCell) + Math.abs(gy - gyCell) < 3;
        });
        if (nearGuard) continue;
        const d = Math.abs(gx - x) + Math.abs(gy - y);
        if (d < bestD) {
          bestD = d;
          best = { x: gx, y: gy };
        }
      }
    }
    return best || nearestOpenCell(x, y);
  }

  function updateGuards(dt) {
    const d = dt / 1000;
    G.guards.forEach(g => {
      const path = g.path;
      let len = dist(
        cellCenter(path[g.seg][0], path[g.seg][1]).x,
        cellCenter(path[g.seg][0], path[g.seg][1]).y,
        cellCenter(path[(g.seg + 1) % path.length][0], path[(g.seg + 1) % path.length][1]).x,
        cellCenter(path[(g.seg + 1) % path.length][0], path[(g.seg + 1) % path.length][1]).y
      ) || 1;

      g.segP += g.speed * TILE * d;
      let guard = 0;
      while (g.segP >= len && guard++ < 8) {
        g.segP -= len;
        g.seg = (g.seg + 1) % path.length;
        len = dist(
          cellCenter(path[g.seg][0], path[g.seg][1]).x,
          cellCenter(path[g.seg][0], path[g.seg][1]).y,
          cellCenter(path[(g.seg + 1) % path.length][0], path[(g.seg + 1) % path.length][1]).x,
          cellCenter(path[(g.seg + 1) % path.length][0], path[(g.seg + 1) % path.length][1]).y
        ) || 1;
      }

      const a = cellCenter(path[g.seg][0], path[g.seg][1]);
      const b = cellCenter(path[(g.seg + 1) % path.length][0], path[(g.seg + 1) % path.length][1]);
      const k = g.segP / len;
      g.px = lerp(a.x, b.x, k);
      g.py = lerp(a.y, b.y, k);
      const dl = dist(a.x, a.y, b.x, b.y) || 1;
      g.vx = (b.x - a.x) / dl;
      g.vy = (b.y - a.y) / dl;
    });
  }

  function hitGuard(guard) {
    if (G.phase !== 'playing') return;
    const from = catPixel();
    const spot = nearestSafeCell(G.cat.x, G.cat.y);
    const cat = G.cat;

    cat.moving = false;
    cat.from = null;
    cat.to = null;
    cat.p = 0;
    cat.x = spot.x;
    cat.y = spot.y;

    G.guardHits++;
    G.combo = 0;
    G.comboTimer = 0;
    G.invuln = 1.6;
    G.controlLock = 0.28;
    G.shake = 14;
    G.flash = 1;
    G.timeLeft = Math.max(0, G.timeLeft - GUARD_PENALTY);

    const p = cellCenter(spot.x, spot.y);
    burst(from.x, from.y, '#ffe27a', 16, 160);
    burst(p.x, p.y, '#ffd166', 8, 80);
    popup(spot.x, spot.y, `−${GUARD_PENALTY} 秒`, '#ffb0a0', true);
    toast(`撞上萤火虫 · −${GUARD_PENALTY} 秒 · 连击中断`, 2000);
    Sfx.hit();
    updateHUD();

    if (G.timeLeft <= 0) endGame(false);
  }

  function checkGuardHit() {
    if (G.phase !== 'playing' || G.invuln > 0) return;
    const cp = catPixel();
    for (let i = 0; i < G.guards.length; i++) {
      const g = G.guards[i];
      if (dist(cp.x, cp.y, g.px, g.py) < GUARD_RADIUS) {
        hitGuard(g);
        return;
      }
    }
  }

  function updateCombo(dt) {
    if (G.comboTimer > 0) {
      G.comboTimer = Math.max(0, G.comboTimer - dt / 1000);
      if (G.comboTimer <= 0) G.combo = 0;
    }
    if (G.comboFlash > 0) G.comboFlash = Math.max(0, G.comboFlash - dt / 1000);
    if (G.invuln > 0) G.invuln = Math.max(0, G.invuln - dt / 1000);
  }

  function updateShield(dt) {
    if (G.shield <= 0) return;
    G.shield = Math.max(0, G.shield - dt / 1000);
    if (G.shield <= 0) {
      if (!G.cat.moving && isThorn(G.cat.x, G.cat.y)) {
        bounceOut();
      } else {
        toast('护盾消失了', 1200);
      }
    }
    updateHUD();
  }

  function updateBubbles(dt) {
    G.bubbles.forEach(b => {
      if (b.cd > 0) b.cd = Math.max(0, b.cd - dt / 1000);
    });
  }

  function tickSecond() {
    const s = Math.ceil(G.timeLeft);
    if (s !== G.lastTick) {
      G.lastTick = s;
      if (s <= 5 && s > 0) Sfx.tick();
    }
  }

  function update(dt) {
    if (G.phase !== 'playing') return;

    G.elapsed += dt / 1000;
    G.timeLeft -= dt / 1000;
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      updateHUD();
      endGame(false);
      return;
    }
    tickSecond();

    updateShield(dt);
    if (G.phase !== 'playing') return;

    updateBubbles(dt);
    updateGuards(dt);
    updateCat(dt);
    if (G.phase === 'playing') {
      checkGuardHit();
      updateCombo(dt);
    }
    updateHUD();
  }

  /* ============================================================
   * 11. 渲染
   * ============================================================ */
  function catPixel() {
    const cat = G.cat;
    if (cat.moving && cat.from && cat.to) {
      const e = ease(cat.p);
      return {
        x: (lerp(cat.from.x, cat.to.x, e) + 0.5) * TILE,
        y: (lerp(cat.from.y, cat.to.y, e) + 0.5) * TILE
      };
    }
    return cellCenter(cat.x, cat.y);
  }

  function drawComboTag(c, cx, cy, t) {
    if (G.combo < 2 || G.phase !== 'playing') return;
    const pulse = 1 + G.comboFlash * 0.22;
    const label = 'x' + G.combo + ' 连击';

    c.save();
    c.translate(cx, cy);
    c.scale(pulse, pulse);
    c.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    const w = c.measureText(label).width + 18;
    c.fillStyle = 'rgba(20, 34, 40, 0.72)';
    rrect(c, -w / 2, -11, w, 22, 11);
    c.strokeStyle = G.combo >= 3 ? 'rgba(255, 209, 102, 0.95)' : 'rgba(143, 232, 245, 0.75)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-w / 2 + 11, -11);
    c.arcTo(w / 2, -11, w / 2, 11, 11);
    c.arcTo(w / 2, 11, -w / 2, 11, 11);
    c.arcTo(-w / 2, 11, -w / 2, -11, 11);
    c.arcTo(-w / 2, -11, w / 2, -11, 11);
    c.closePath();
    c.stroke();

    c.fillStyle = G.combo >= 3 ? '#ffe08a' : '#c9f7ff';
    c.fillText(label, 0, 0.5);
    c.restore();
    c.textBaseline = 'alphabetic';
  }

  let lastBlink = 0;
  let blinkUntil = 0;

  function render() {
    const t = G.t;
    const cat = G.cat;
    if (!cat) return;

    ctx.save();
    if (G.shake > 0) {
      ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    }

    ctx.drawImage(getBackground(), 0, 0, W, H);

    // 萤火虫巡逻路线（虚线预警）
    G.guards.forEach(g => drawGuardPath(ctx, g));

    // 有护盾时，荆棘泛蓝，提示“现在能踩”
    if (G.shield > 0) {
      const a = 0.09 + 0.05 * (0.5 + 0.5 * Math.sin(t * 5));
      ctx.fillStyle = `rgba(140, 235, 255, ${a})`;
      THORN_CELLS.forEach(([x, y]) => {
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      });
    }

    G.stars.forEach(s => {
      if (s.taken) return;
      const p = cellCenter(s.x, s.y);
      drawStar(ctx, p.x, p.y - 2, t, s);
    });

    G.bubbles.forEach(b => {
      if (b.cd > 0) return;
      const p = cellCenter(b.x, b.y);
      drawBubble(ctx, p.x, p.y - 2, t, b);
    });

    // 萤火虫本体
    G.guards.forEach(g => drawFirefly(ctx, g.px, g.py, t, g));

    const cp = catPixel();
    if (G.shield > 0) drawShieldAura(ctx, cp.x, cp.y, t);

    const blink = t < blinkUntil;
    const flicker = G.invuln > 0 && Math.floor(t * 14) % 2 === 0;
    if (flicker) ctx.globalAlpha = 0.42;
    drawFox(ctx, cp.x, cp.y, t, cat.moving, cat.face, blink);
    ctx.globalAlpha = 1;

    drawComboTag(ctx, cp.x, cp.y - 34, t);

    renderEffects(ctx);

    // 受伤 / 弹回红闪
    if (G.flash > 0) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.8);
      grad.addColorStop(0, 'rgba(180, 110, 255, 0)');
      grad.addColorStop(1, `rgba(170, 90, 240, ${0.35 * G.flash})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 最后 10 秒：边缘橙色呼吸
    if (G.phase === 'playing' && G.timeLeft <= 10) {
      const a = 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(t * 6));
      const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
      grad.addColorStop(0, 'rgba(240, 130, 80, 0)');
      grad.addColorStop(1, `rgba(240, 120, 70, ${a})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();

    if (t - lastBlink > 3.2) {
      lastBlink = t;
      blinkUntil = t + 0.13;
    }
  }

  /* ============================================================
   * 12. 主循环
   * ============================================================ */
  let lastTs = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - lastTs);
    lastTs = now;
    G.t += dt / 1000;

    if (G.phase === 'playing') update(dt);
    updateEffects(dt);
    render();
    requestAnimationFrame(frame);
  }

  /* ============================================================
   * 13. 输入
   * ============================================================ */
  const KEYMAP = {
    ArrowUp: { x: 0, y: -1, code: 'U' },
    ArrowDown: { x: 0, y: 1, code: 'D' },
    ArrowLeft: { x: -1, y: 0, code: 'L' },
    ArrowRight: { x: 1, y: 0, code: 'R' },
    KeyW: { x: 0, y: -1, code: 'U' },
    KeyS: { x: 0, y: 1, code: 'D' },
    KeyA: { x: -1, y: 0, code: 'L' },
    KeyD: { x: 1, y: 0, code: 'R' }
  };

  function currentDir() {
    const held = G.input.held;
    if (held.length) return held[held.length - 1];
    const tap = G.input.tap;
    if (tap && performance.now() < tap.until) return tap;
    return G.input.botDir;
  }

  document.addEventListener('keydown', e => {
    if (KEYMAP[e.code]) {
      if (G.phase !== 'playing') return;
      e.preventDefault();
      const d = KEYMAP[e.code];
      const held = G.input.held;
      if (!held.some(h => h.code === d.code)) held.push(d);
      G.input.tap = { x: d.x, y: d.y, until: performance.now() + 110 };
      return;
    }

    if (e.code === 'Space') {
      if (e.target.closest('button')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (G.phase === 'menu') showBrief(Math.min(G.levelId || 1, Save.data.unlocked));
      else if (G.phase === 'briefing') startGame();
      else if (G.phase === 'won' || G.phase === 'lost') restart();
      else if (G.phase === 'paused') resumeGame();
      return;
    }

    if (e.code === 'KeyR') {
      e.preventDefault();
      if (e.repeat) return;
      if (['playing', 'paused', 'won', 'lost'].includes(G.phase)) restart();
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (G.phase === 'playing') pauseGame();
      else if (G.phase === 'paused') resumeGame();
      else if (['briefing', 'won', 'lost'].includes(G.phase)) showMenu();
    }
  });

  document.addEventListener('keyup', e => {
    if (!KEYMAP[e.code]) return;
    const d = KEYMAP[e.code];
    G.input.held = G.input.held.filter(h => h.code !== d.code);
  });

  window.addEventListener('blur', () => {
    G.input.held = [];
    G.input.tap = null;
  });

  // 屏幕方向键
  const touchDirections = { up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0] };
  document.querySelectorAll('[data-dir]').forEach(button => {
    const code = 'touch-' + button.dataset.dir;
    const [x, y] = touchDirections[button.dataset.dir];
    const release = () => {
      G.input.held = G.input.held.filter(h => h.code !== code);
      button.classList.remove('pressed');
    };
    button.addEventListener('pointerdown', event => {
      if (G.phase !== 'playing') return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      G.input.held = G.input.held.filter(h => !String(h.code).startsWith('touch-'));
      G.input.held.push({ code, x, y });
      G.input.tap = { x, y, until: performance.now() + 110 };
      button.classList.add('pressed');
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  });

  // 在游戏画面上按住并滑动，也能控制小狐狸（手机上除方向键外的第二套手势）
  const swipe = { id: null, x: 0, y: 0 };
  const SWIPE_DEADZONE = 14;
  const SWIPE_CODE = 'swipe-dir';

  function clearSwipe() {
    swipe.id = null;
    G.input.held = G.input.held.filter(h => h.code !== SWIPE_CODE);
  }

  function applySwipeDir(dx, dy) {
    let dir = null;
    if (Math.hypot(dx, dy) >= SWIPE_DEADZONE) {
      if (Math.abs(dx) >= Math.abs(dy)) dir = dx > 0 ? 'right' : 'left';
      else dir = dy > 0 ? 'down' : 'up';
    }
    G.input.held = G.input.held.filter(h => h.code !== SWIPE_CODE);
    if (!dir) return;
    const [x, y] = touchDirections[dir];
    G.input.held.push({ code: SWIPE_CODE, x, y });
    G.input.tap = { x, y, until: performance.now() + 110 };
  }

  // 鼠标 / 触屏按住画面：获得焦点，并开始识别滑动方向
  stage.addEventListener('pointerdown', event => {
    if (G.phase !== 'playing') return;
    if (event.target.closest('button')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    swipe.id = event.pointerId;
    swipe.x = event.clientX;
    swipe.y = event.clientY;
    try { stage.setPointerCapture(event.pointerId); } catch (e) { /* ignore */ }
  });

  stage.addEventListener('pointermove', event => {
    if (swipe.id !== event.pointerId || G.phase !== 'playing') return;
    applySwipeDir(event.clientX - swipe.x, event.clientY - swipe.y);
  });

  function endSwipe(event) {
    if (swipe.id !== event.pointerId) return;
    clearSwipe();
  }
  stage.addEventListener('pointerup', endSwipe);
  stage.addEventListener('pointercancel', endSwipe);
  stage.addEventListener('lostpointercapture', event => {
    if (swipe.id === event.pointerId) clearSwipe();
  });

  // 切换应用 / 锁屏时自动暂停，回来不会白白丢掉时间
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    G.input.held = [];
    G.input.tap = null;
    G.input.botDir = null;
    clearSwipe();
    if (G.phase === 'playing') pauseGame();
  });

  /* ============================================================
   * 14. UI 绑定
   * ============================================================ */
  function updateHUD() {
    const inGame = ['playing', 'paused', 'won', 'lost'].includes(G.phase);
    el.hud.hidden = !inGame;
    el.btnPause.hidden = G.phase !== 'playing';

    const goal = G.level.goal;
    el.progress.max = goal;
    el.progress.value = Math.min(G.score, goal);
    el.score.textContent = G.score;
    el.goal.textContent = ` / ${goal}`;

    el.time.textContent = Math.max(0, G.timeLeft).toFixed(1);
    el.pillTime.classList.toggle('warn', G.timeLeft <= 10 && G.phase === 'playing');

    const pct = clamp(G.shield / SHIELD_TIME, 0, 1) * 100;
    el.shieldBar.style.width = pct + '%';
    el.shieldText.textContent = G.shield.toFixed(1);
    el.pillShield.classList.toggle('off', G.shield <= 0);
  }

  let toastTimer = null;
  function clearToast() {
    clearTimeout(toastTimer);
    el.toast.classList.remove('show');
  }
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 2000);
  }

  el.levelList.addEventListener('click', event => {
    const card = event.target.closest('.level-card');
    if (!card) return;
    const id = Number(card.dataset.level);
    if (id > Save.data.unlocked) {
      toast('先通过上一关，才能解锁这个夜晚', 1700);
      return;
    }
    showBrief(id);
  });

  el.btnNext.addEventListener('click', () => {
    const next = Number(el.btnNext.dataset.next) || G.levelId + 1;
    if (next > Save.data.unlocked) return;
    showBrief(next);
  });

  el.btnStart.addEventListener('click', () => startGame());
  el.btnBriefMenu.addEventListener('click', showMenu);
  el.btnPause.addEventListener('click', pauseGame);
  el.btnResume.addEventListener('click', resumeGame);
  el.btnPauseRestart.addEventListener('click', restart);
  el.btnPauseMenu.addEventListener('click', showMenu);
  el.btnRetry.addEventListener('click', restart);
  el.btnResultMenu.addEventListener('click', showMenu);
  el.btnSound.addEventListener('click', () => {
    Sfx.enabled = !Sfx.enabled;
    el.btnSound.textContent = Sfx.enabled ? '音效 开' : '音效 关';
    if (Sfx.enabled) Sfx.ensure();
  });

  /* ============================================================
   * 15. 自动化接口（测试用，不影响正常游玩）
   * ============================================================ */
  function snapshot() {
    return {
      state: G.phase,
      levelId: G.levelId,
      goal: G.level.goal,
      cat: { x: G.cat.x, y: G.cat.y, moving: G.cat.moving },
      score: G.score,
      collected: G.collected,
      starsLeft: G.stars.filter(s => !s.taken).length,
      shield: G.shield,
      timeLeft: G.timeLeft,
      elapsed: G.elapsed,
      bounces: G.bounces,
      guardHits: G.guardHits,
      blocks: G.blocks,
      combo: G.combo,
      maxCombo: G.maxCombo,
      medal: G.resultMedal,
      unlocked: Save.data.unlocked
    };
  }

  function bfsPath(sx, sy, tx, ty, allowThorn) {
    const key = (x, y) => x + ',' + y;
    const prev = new Map();
    const seen = new Set([key(sx, sy)]);
    const queue = [{ x: sx, y: sy }];
    let found = null;

    while (queue.length) {
      const cur = queue.shift();
      if (cur.x === tx && cur.y === ty) { found = cur; break; }
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const ch = cellAt(nx, ny);
        if (ch === 'T') continue;
        if (ch === 'F' && !allowThorn) continue;
        if (seen.has(key(nx, ny))) continue;
        seen.add(key(nx, ny));
        prev.set(key(nx, ny), cur);
        queue.push({ x: nx, y: ny });
      }
    }

    if (!found) return null;
    const path = [];
    let node = found;
    while (node.x !== sx || node.y !== sy) {
      path.unshift({ x: node.x, y: node.y });
      const p = prev.get(key(node.x, node.y));
      if (!p) return null;
      node = p;
    }
    return path.length ? path : null;
  }

  function guardCell(g) {
    return {
      x: Math.round((g.px - TILE / 2) / TILE),
      y: Math.round((g.py - TILE / 2) / TILE)
    };
  }

  function shieldCanWalk(path) {
    let s = G.shield;
    for (const cell of path) {
      s -= STEP_MS / 1000 + 0.02;
      if (isThorn(cell.x, cell.y)) {
        if (s < THORN_COST + 0.05) return false;
        s -= THORN_COST;
      }
    }
    return true;
  }

  function guardRisk(x, y) {
    return G.guards.some(g => {
      const c = guardCell(g);
      return Math.abs(c.x - x) + Math.abs(c.y - y) <= 1;
    });
  }

  function botChoose() {
    if (!G.cat || G.cat.moving || G.phase !== 'playing') return null;
    const cat = G.cat;
    const remaining = G.stars.filter(s => !s.taken);
    const goldLeft = remaining.some(s => s.p > 1);
    const candidates = [];

    remaining.forEach(s => {
      const targetThorn = isThorn(s.x, s.y);
      if (targetThorn && G.shield < 2.2) return;
      const path = bfsPath(cat.x, cat.y, s.x, s.y, targetThorn);
      if (!path) return;
      const thornSteps = path.filter(p => isThorn(p.x, p.y)).length;
      if (targetThorn && !shieldCanWalk(path)) return;
      if (guardRisk(path[0].x, path[0].y)) return;
      const riskSteps = path.filter(p => guardRisk(p.x, p.y)).length;
      const cost = path.length * STEP_MS / 1000 + thornSteps * 0.9 + riskSteps * 1.8;
      candidates.push({ cost, first: path[0], gold: s.p > 1 });
    });

    if (goldLeft && (G.shield < 2.6 || remaining.length === 0)) {
      G.bubbles.forEach(b => {
        if (b.cd > 0) return;
        const path = bfsPath(cat.x, cat.y, b.x, b.y, false);
        if (!path) return;
        if (guardRisk(path[0].x, path[0].y)) return;
        const riskSteps = path.filter(p => guardRisk(p.x, p.y)).length;
        const cost = path.length * STEP_MS / 1000 + 1.6 + riskSteps * 1.8;
        candidates.push({ cost, first: path[0], gold: false, bubble: true });
      });
    }

    if (!candidates.length && goldLeft) {
      // 兜底：没有可走的目标时，去找任意一个刷新的气泡
      let best = null;
      G.bubbles.forEach(b => {
        if (b.cd > 0) return;
        const path = bfsPath(cat.x, cat.y, b.x, b.y, false);
        if (!path) return;
        if (guardRisk(path[0].x, path[0].y)) return;
        if (!best || path.length < best.length) best = path;
      });
      if (best) candidates.push({ cost: 0, first: best[0], gold: false });
    }

    if (!candidates.length) return null;

    candidates.sort((a, b) => a.cost - b.cost || (b.gold ? 1 : 0) - (a.gold ? 1 : 0));
    const best = candidates[0];
    return { x: best.first.x - cat.x, y: best.first.y - cat.y };
  }

  function botRun(opts) {
    opts = opts || {};
    const maxMs = opts.maxMs || 45000;
    const t0 = performance.now();
    return new Promise(resolve => {
      const step = () => {
        if (G.phase !== 'playing') {
          G.input.botDir = null;
          resolve(snapshot());
          return;
        }
        if (performance.now() - t0 > maxMs) {
          G.input.botDir = null;
          const s = snapshot();
          s.timeout = true;
          resolve(s);
          return;
        }
        if (!G.cat.moving && G.controlLock <= 0) {
          G.input.botDir = botChoose();
        }
        setTimeout(step, 25);
      };
      step();
    });
  }

  window.__fox = {
    start: startGame,
    brief: showBrief,
    restart,
    menu: showMenu,
    state: () => G.phase,
    snap: snapshot,
    botRun,
    debug: {
      setCat(x, y) {
        G.cat.moving = false;
        G.cat.x = x;
        G.cat.y = y;
        G.cat.from = null;
        G.cat.to = null;
        G.cat.p = 0;
      },
      setTime(sec) { G.timeLeft = sec; updateHUD(); },
      setShield(sec) { G.shield = sec; updateHUD(); },
      setCombo(n) { G.combo = n; G.comboTimer = n > 0 ? COMBO_WINDOW : 0; updateHUD(); },
      clearStars() { G.stars.forEach(s => { s.taken = true; }); G.score = 0; G.collected = 0; updateHUD(); },
      stars() { return G.stars.map(s => ({ x: s.x, y: s.y, p: s.p, taken: s.taken })); },
      guards() { return G.guards.map(g => ({ x: g.px, y: g.py, cell: guardCell(g) })); },
      placeOnGuard(i) {
        const g = G.guards[i || 0];
        if (!g) return false;
        const c = guardCell(g);
        this.setCat(c.x, c.y);
        G.invuln = 0;
        return true;
      },
      unlockAll() { Save.data.unlocked = 3; Save.persist(); renderMenu(); },
      clearSave() {
        try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
        Save.data = { unlocked: 1, records: {} };
        renderMenu();
      },
      choose() { return botChoose(); }
    }
  };

  /* ============================================================
   * 16. 启动
   * ============================================================ */
  const params = new URLSearchParams(location.search);
  const autoLevel = Number(params.get('auto'));
  if (autoLevel >= 1 && autoLevel <= 3) {
    Sfx.enabled = false;
    Save.data.unlocked = Math.max(Save.data.unlocked, autoLevel);
    showBrief(autoLevel);
    startGame(autoLevel);
    el.botBadge.hidden = false;
    el.botBadge.textContent = `BOT 第 ${autoLevel} 关运行中…`;
    setTimeout(() => {
      botRun({ maxMs: 80000 }).then(s => {
        el.botBadge.textContent =
          `BOT ${s.state} · 第${s.levelId}关 ${s.score}/${s.goal} · 用时 ${s.elapsed.toFixed(1)}s · 撞萤火虫 ${s.guardHits}`;
      });
    }, 250);
  } else {
    showMenu();
  }
  requestAnimationFrame(frame);
})();
