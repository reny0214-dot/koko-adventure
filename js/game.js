'use strict';
/*
 * 코코의 모험 — 게임 본체
 * 구조: 입력 → update(고정 60fps) → render  /  상태: title → intro → play → (dying | clear) → ...
 */
const T = 16, VIEW_W = 400, VIEW_H = 224, STEP = 1 / 60;
const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

// 물리 수치 (px, 초 단위) — 손맛을 바꾸고 싶으면 여기를 조절하세요
const PHYS = {
  walk: 90, run: 150,
  accGround: 700, accAir: 480, fricGround: 620, fricAir: 220,
  jump: 360, jumpRunBonus: 0.45,   // 달리면서 뛰면 더 높이
  gravHold: 1000, grav: 1700,      // 점프 키를 누르고 있으면 더 높이 (가변 점프)
  maxFall: 480,
  stomp: 260, stompHold: 400,
};
const SOLID = new Set(['#', 'S', 'B', '?', '!', 'M', 'U']);

// ---------------- 화면 ----------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let SCALE = 1;
function resize() {
  // 큰 화면은 정수 배율(도트가 고르게), 휴대폰처럼 작은 화면은 꽉 채우기
  const s = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  const cssScale = s >= 2 ? Math.floor(s) : s;
  const dpr = window.devicePixelRatio || 1;   // 고해상도 화면에서 글자가 흐리지 않게
  SCALE = cssScale * dpr;
  canvas.width = Math.round(VIEW_W * SCALE);
  canvas.height = Math.round(VIEW_H * SCALE);
  canvas.style.width = Math.round(VIEW_W * cssScale) + 'px';
  canvas.style.height = Math.round(VIEW_H * cssScale) + 'px';
}
addEventListener('resize', resize);
resize();

// ---------------- 입력 ----------------
const keys = {};
const pressed = new Set();
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyZ: 'jump', KeyK: 'jump',
  ShiftLeft: 'run', ShiftRight: 'run', KeyX: 'run', KeyJ: 'run',
  Enter: 'start', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
};
addEventListener('keydown', e => {
  const a = KEYMAP[e.code];
  if (!a) return;
  e.preventDefault();
  Sound.unlock();
  if (!keys[a]) pressed.add(a);
  keys[a] = true;
});
addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) keys[a] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const anyPressed = () => pressed.has('jump') || pressed.has('start');

// ---------------- 유틸 ----------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const pad = (n, l) => String(Math.max(0, Math.floor(n))).padStart(l, '0');

// ---------------- 게임 상태 ----------------
const G = {
  state: 'title', stateT: 0, t: 0, paused: false,
  score: 0, gems: 0, lives: 3, level: 0, time: 300, hurry: false, clearPhase: '',
  hi: (() => { try { return +localStorage.getItem('koko_hi') || 0; } catch (e) { return 0; } })(),
};
let world = null;
let player = null;

function saveHi() {
  if (G.score > G.hi) {
    G.hi = G.score;
    try { localStorage.setItem('koko_hi', String(G.hi)); } catch (e) { /* 저장 불가 환경 */ }
  }
}

// ---------------- 타일 ----------------
function tileAt(tx, ty) {
  if (ty < 0 || ty >= world.H || tx < 0 || tx >= world.W) return ' ';
  return world.tiles[ty][tx];
}
function isSolid(tx, ty) {
  if (tx < 0 || tx >= world.W) return true;          // 맵 양 끝은 벽
  if (ty < 0 || ty >= world.H) return false;
  return SOLID.has(world.tiles[ty][tx]);
}
function forTilesIn(x, y, w, h, fn) {
  const x0 = Math.floor(x / T), x1 = Math.floor((x + w - 0.01) / T);
  const y0 = Math.floor(y / T), y1 = Math.floor((y + h - 0.01) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) fn(tx, ty, tileAt(tx, ty));
}
function boxSolid(x, y, w, h) {
  let hit = false;
  forTilesIn(x, y, w, h, (tx, ty) => { if (isSolid(tx, ty)) hit = true; });
  return hit;
}

// 가로 이동 + 충돌. 벽에 닿으면 true
function collideX(e, dx) {
  e.x += dx;
  const top = Math.floor(e.y / T), bot = Math.floor((e.y + e.h - 0.01) / T);
  if (dx > 0) {
    const tx = Math.floor((e.x + e.w - 0.01) / T);
    for (let ty = top; ty <= bot; ty++) if (isSolid(tx, ty)) { e.x = tx * T - e.w; return true; }
  } else if (dx < 0) {
    const tx = Math.floor(e.x / T);
    for (let ty = top; ty <= bot; ty++) if (isSolid(tx, ty)) { e.x = (tx + 1) * T; return true; }
  }
  return false;
}

// 세로 이동 + 충돌. 통과 발판('-')은 위에서 떨어질 때만 밟힘
function collideY(e, dy) {
  const prevBottom = e.y + e.h;
  e.y += dy;
  const res = { ground: false, ceil: false, heads: [], ty: 0 };
  const l = Math.floor(e.x / T), r = Math.floor((e.x + e.w - 0.01) / T);
  if (dy > 0) {
    const ty = Math.floor((e.y + e.h - 0.01) / T);
    for (let tx = l; tx <= r; tx++) {
      if (isSolid(tx, ty) || (tileAt(tx, ty) === '-' && prevBottom <= ty * T + 0.5)) {
        e.y = ty * T - e.h; res.ground = true; break;
      }
    }
  } else if (dy < 0) {
    const ty = Math.floor(e.y / T);
    for (let tx = l; tx <= r; tx++) if (isSolid(tx, ty)) { res.ceil = true; res.heads.push(tx); }
    if (res.ceil) { e.y = (ty + 1) * T; res.ty = ty; }
  }
  return res;
}

// ---------------- 레벨 ----------------
function loadLevel(i) {
  const def = LEVELS[i];
  const W = Math.max(...def.map.map(r => r.length));
  const H = def.map.length;
  world = {
    def, W, H, theme: def.theme, art: getTileArt(def.theme),
    tiles: def.map.map(r => r.padEnd(W, ' ').split('')),
    enemies: [], items: [], parts: [], pops: [],
    bumps: new Map(), multi: new Map(), portal: null, cam: 0,
  };
  let sx = 2, sy = 11;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ch = world.tiles[y][x];
      if (ch === '@') { sx = x; sy = y; world.tiles[y][x] = ' '; }
      else if (ch === 'w' || ch === 'h' || ch === 'b') { world.enemies.push(makeEnemy(ch, x, y)); world.tiles[y][x] = ' '; }
      else if (ch === 'E') { world.portal = { x: x * T - 4, y: (y + 1) * T - 32, w: 24, h: 32 }; world.tiles[y][x] = ' '; }
    }
  }
  player = makePlayer(sx * T + 2, (sy + 1) * T - 14);
  G.time = def.time || 300;
  G.hurry = false;
  updateCamera(true);
}

function makePlayer(x, y) {
  return {
    x, y, w: 12, h: 14, vx: 0, vy: 0, face: 1, onGround: false,
    big: false, pendingGrow: false, inv: 0, growT: 0,
    coyote: 0, jumpBuf: 0, anim: 0, combo: 0, prevBottom: y + 14,
    deathT: 0, fellOff: false, launched: false, drawScale: 1,
  };
}

function makeEnemy(ch, tx, ty) {
  const type = { w: 'walker', h: 'hedge', b: 'bat' }[ch];
  const e = {
    type, w: 14, h: type === 'bat' ? 10 : 14, vx: type === 'bat' ? -35 : -30, vy: 0,
    active: false, state: 'alive', t: 0, anim: Math.random() * 10, rot: 0,
  };
  e.x = tx * T + 1;
  e.y = (ty + 1) * T - e.h;
  if (type === 'bat') e.y = ty * T + 3;
  e.baseY = e.y;
  return e;
}

function newGame() {
  G.score = 0; G.gems = 0; G.lives = 3; G.level = 0;
  loadLevel(0);
  toIntro();
}
function toIntro() { G.state = 'intro'; G.stateT = 0; G.paused = false; }

// ---------------- 점수 / 보석 ----------------
function addScore(n, x, y, label) {
  G.score += n;
  if (x !== undefined) world.pops.push({ x, y, text: label || String(n), t: 0 });
}
function addGem() {
  G.gems++;
  addScore(100);
  Sound.sfx.gem();
  if (G.gems >= 100) {
    G.gems -= 100; G.lives++;
    Sound.sfx.oneup();
    world.pops.push({ x: player.x + player.w / 2, y: player.y - 8, text: '1UP!', t: 0 });
  }
}

// ---------------- 블록 치기 ----------------
function hitBlock(tx, ty) {
  const t = tileAt(tx, ty);
  const key = tx + ',' + ty;
  const bump = () => { world.bumps.set(key, 0.18); bumpAbove(tx, ty); };
  if (t === '?') {
    world.tiles[ty][tx] = 'U'; bump(); gemPop(tx, ty);
  } else if (t === '!') {
    world.tiles[ty][tx] = 'U'; bump(); spawnBerry(tx, ty); Sound.sfx.sprout();
  } else if (t === 'M') {
    const n = (world.multi.get(key) || 0) + 1;
    world.multi.set(key, n);
    if (n >= 6) world.tiles[ty][tx] = 'U';
    bump(); gemPop(tx, ty);
  } else if (t === 'B') {
    if (player.big) {
      world.tiles[ty][tx] = ' ';
      bumpAbove(tx, ty);
      breakCrate(tx, ty);
      addScore(50);
      Sound.sfx.break();
    } else { bump(); Sound.sfx.bump(); }
  } else {
    Sound.sfx.bump();
  }
}

// 친 블록 위에 있던 적/아이템/보석에 영향
function bumpAbove(tx, ty) {
  const top = ty * T, left = tx * T;
  for (const e of world.enemies) {
    if (e.state !== 'alive' || e.type === 'bat') continue;
    if (Math.abs(e.y + e.h - top) <= 3 && e.x < left + T && e.x + e.w > left) {
      flipKill(e, e.x + e.w / 2 < left + T / 2 ? -1 : 1);
      addScore(100, e.x + e.w / 2, e.y);
      Sound.sfx.stomp();
    }
  }
  for (const it of world.items) {
    if (!it.emerge && Math.abs(it.y + it.h - top) <= 3 && it.x < left + T && it.x + it.w > left) it.vy = -260;
  }
  if (tileAt(tx, ty - 1) === 'o') {
    world.tiles[ty - 1][tx] = ' ';
    gemPop(tx, ty - 1);
  }
}

function gemPop(tx, ty) {
  addGem();
  world.parts.push({ kind: 'gem', x: tx * T + 8, y: ty * T, vx: 0, vy: -260, grav: 900, t: 0, life: 0.45 });
}

function spawnBerry(tx, ty) {
  world.items.push({ kind: 'berry', x: tx * T + 1, y: ty * T, w: 14, h: 14, vx: 0, vy: 0, emerge: true, ty });
}

function breakCrate(tx, ty) {
  const cx = tx * T + 8, cy = ty * T + 8;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
    world.parts.push({
      kind: 'chunk', x: cx + sx * 4, y: cy + sy * 4, vx: sx * 70, vy: sy < 0 ? -330 : -220,
      grav: 1300, t: 0, life: 1.2, rot: 0, spin: sx * 12,
    });
  });
}

function dust(x, y, n = 4) {
  for (let i = 0; i < n; i++) {
    world.parts.push({
      kind: 'dust', x: x + (Math.random() - 0.5) * 10, y: y - 2,
      vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 30, grav: 0, t: 0, life: 0.35,
    });
  }
}

function sparkle(x, y) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    world.parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, grav: 0, t: 0, life: 0.3 });
  }
}

// ---------------- 성장 / 피해 / 사망 ----------------
function setBig(b) {
  const p = player;
  const bottom = p.y + p.h, cx = p.x + p.w / 2;
  p.big = b;
  p.w = b ? 14 : 12;
  p.h = b ? 28 : 14;
  p.x = cx - p.w / 2;
  p.y = bottom - p.h;
}

// 낮은 천장 아래에서 커지면 끼이므로, 공간이 생길 때까지 기다렸다가 커짐
function tryGrow() {
  const p = player;
  const bottom = p.y + p.h, cx = p.x + p.w / 2;
  if (boxSolid(cx - 7, bottom - 28, 14, 28)) { p.pendingGrow = true; return; }
  p.pendingGrow = false;
  setBig(true);
  p.growT = 0.7;
}

function collectBerry(it) {
  addScore(1000, it.x + it.w / 2, it.y);
  Sound.sfx.power();
  if (!player.big) tryGrow();
}

function hurtPlayer() {
  const p = player;
  if (p.inv > 0 || G.state !== 'play') return;
  if (p.big) {
    setBig(false);
    p.pendingGrow = false;
    p.inv = 2;
    Sound.sfx.hurt();
  } else {
    killPlayer(false);
  }
}

function killPlayer(fell) {
  const p = player;
  G.state = 'dying'; G.stateT = 0;
  if (p.big) setBig(false);
  p.deathT = 0; p.vx = 0; p.vy = 0; p.fellOff = fell; p.launched = false; p.inv = 0;
  Sound.stopMusic();
  Sound.sfx.die();
}

function flipKill(e, dir) {
  e.state = 'flip';
  e.vy = -250;
  e.vx = 40 * dir;
}

// ---------------- 업데이트 ----------------
function update(dt) {
  G.t += dt;
  if (pressed.has('mute')) Sound.toggleMute();
  switch (G.state) {
    case 'title':
      if (anyPressed()) newGame();
      break;
    case 'intro':
      G.stateT += dt;
      if (G.stateT > 2.2) { G.state = 'play'; Sound.startMusic(world.theme); }
      break;
    case 'play':
      if (pressed.has('pause')) {
        G.paused = !G.paused;
        Sound.sfx.pause();
        if (G.paused) Sound.stopMusic(); else Sound.startMusic(world.theme);
      }
      if (!G.paused) updatePlay(dt);
      break;
    case 'dying':
      updateDying(dt);
      updateFx(dt);
      break;
    case 'clear':
      updateClear(dt);
      updateFx(dt);
      break;
    case 'gameover':
    case 'ending':
      G.stateT += dt;
      if (G.stateT > 1.2 && anyPressed()) G.state = 'title';
      break;
  }
}

function updatePlay(dt) {
  G.time -= dt;
  if (G.time <= 100 && !G.hurry) { G.hurry = true; Sound.sfx.hurry(); }
  if (G.time <= 0) { G.time = 0; killPlayer(false); return; }
  updatePlayer(dt);
  updateItems(dt);
  updateEnemies(dt);
  updateFx(dt);
  updateCamera(false);
}

function updatePlayer(dt) {
  const p = player;
  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const max = keys.run ? PHYS.run : PHYS.walk;

  // 가로 가속 / 마찰
  if (dir) {
    const acc = p.onGround ? PHYS.accGround : PHYS.accAir;
    const turning = p.vx * dir < 0;
    p.vx = approach(p.vx, dir * max, acc * (turning ? 2.2 : 1) * dt);
    p.face = dir;
  } else {
    p.vx = approach(p.vx, 0, (p.onGround ? PHYS.fricGround : PHYS.fricAir) * dt);
  }

  // 점프 (점프 버퍼 + 코요테 타임으로 조작감 개선)
  if (pressed.has('jump')) p.jumpBuf = 0.12; else p.jumpBuf -= dt;
  p.coyote = p.onGround ? 0.08 : p.coyote - dt;
  if (p.jumpBuf > 0 && p.coyote > 0) {
    p.vy = -(PHYS.jump + Math.abs(p.vx) * PHYS.jumpRunBonus);
    p.jumpBuf = 0; p.coyote = 0; p.onGround = false;
    Sound.sfx.jump();
  }
  const g = keys.jump && p.vy < 0 ? PHYS.gravHold : PHYS.grav;
  p.vy = Math.min(p.vy + g * dt, PHYS.maxFall);

  // 이동 + 충돌
  p.prevBottom = p.y + p.h;
  const wasGround = p.onGround, fallV = p.vy;
  if (collideX(p, p.vx * dt)) p.vx = 0;
  const yBefore = p.y, dy = p.vy * dt;
  let r = collideY(p, dy);

  // 모서리 보정: 블록 모서리에 머리가 살짝 걸리면 옆으로 밀어줌
  if (r.ceil && r.heads.length === 1) {
    const left = r.heads[0] * T, right = left + T, cx = p.x + p.w / 2;
    let nx = null;
    if (cx > right && right - p.x <= 6) nx = right;
    else if (cx < left && p.x + p.w - left <= 6) nx = left - p.w;
    if (nx !== null && !boxSolid(nx, yBefore + dy, p.w, p.h)) {
      p.x = nx; p.y = yBefore + dy;
      r = { ground: false, ceil: false, heads: [] };
    }
  }

  p.onGround = r.ground;
  if (r.ground) {
    if (!wasGround && fallV > 250) dust(p.x + p.w / 2, p.y + p.h);
    p.vy = 0;
    p.combo = 0;
  }
  if (r.ceil) {
    p.vy = 0;
    const cx = (p.x + p.w / 2) / T;
    let best = r.heads[0];
    for (const tx of r.heads) if (Math.abs(tx + 0.5 - cx) < Math.abs(best + 0.5 - cx)) best = tx;
    hitBlock(best, r.ty);
  }

  p.anim += Math.abs(p.vx) * dt;
  p.inv = Math.max(0, p.inv - dt);
  p.growT = Math.max(0, p.growT - dt);
  if (p.pendingGrow) tryGrow();

  // 보석 / 가시
  forTilesIn(p.x, p.y, p.w, p.h, (tx, ty, ch) => {
    if (ch === 'o') {
      world.tiles[ty][tx] = ' ';
      addGem();
      sparkle(tx * T + 8, ty * T + 8);
    } else if (ch === '^') {
      const spike = { x: tx * T + 2, y: ty * T + 8, w: 12, h: 8 };
      if (overlap(p, spike) && p.inv <= 0) {
        hurtPlayer();
        if (G.state === 'play') p.vy = -320;
      }
    }
  });
  if (G.state !== 'play') return;

  // 낙사
  if (p.y > world.H * T + 8) { killPlayer(true); return; }

  // 골인 포탈
  const po = world.portal;
  if (po && overlap(p, { x: po.x + 6, y: po.y + 4, w: po.w - 12, h: po.h - 4 })) startClear();
}

function updateItems(dt) {
  for (const it of world.items) {
    if (overlap(player, it)) { it.dead = true; collectBerry(it); continue; }
    if (it.emerge) {
      it.y -= 24 * dt;
      if (it.y <= it.ty * T - it.h) {
        it.y = it.ty * T - it.h;
        it.emerge = false;
        it.vx = player.x + player.w / 2 < it.x + it.w / 2 ? 55 : -55;
      }
      continue;
    }
    it.vy = Math.min(it.vy + 1500 * dt, 450);
    if (collideX(it, it.vx * dt)) it.vx = -it.vx;
    const r = collideY(it, it.vy * dt);
    if (r.ground || r.ceil) it.vy = 0;
    if (it.y > world.H * T + 40) it.dead = true;
  }
  world.items = world.items.filter(it => !it.dead);
}

function updateEnemies(dt) {
  const camRight = world.cam + VIEW_W + 24;
  for (const e of world.enemies) {
    if (!e.active) { if (e.x < camRight) e.active = true; else continue; }
    e.anim += dt;
    if (e.state === 'squash') { e.t += dt; if (e.t > 0.5) e.dead = true; continue; }
    if (e.state === 'flip') {
      e.vy += 1500 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.rot += dt * 8;
      if (e.y > world.H * T + 40) e.dead = true;
      continue;
    }
    if (e.type === 'bat') {
      e.t += dt;
      e.x += e.vx * dt;
      e.y = e.baseY + Math.sin(e.t * 3) * 18;
      if (e.x < -32) e.dead = true;
    } else {
      e.vy = Math.min(e.vy + 1500 * dt, 450);
      if (collideX(e, e.vx * dt)) e.vx = -e.vx;
      const r = collideY(e, e.vy * dt);
      if (r.ground) {
        e.vy = 0;
        if (e.type === 'hedge') {   // 가시두지는 낭떠러지 앞에서 돌아섬
          const ax = e.vx > 0 ? e.x + e.w + 1 : e.x - 1;
          const tx = Math.floor(ax / T), ty = Math.floor((e.y + e.h + 2) / T);
          if (!isSolid(tx, ty) && tileAt(tx, ty) !== '-') e.vx = -e.vx;
        }
      }
      if (e.y > world.H * T + 40) e.dead = true;
    }
    if (overlap(player, e)) playerVsEnemy(e);
  }

  // 적끼리 부딪히면 방향 전환
  const walkers = world.enemies.filter(e => e.active && e.state === 'alive' && e.type !== 'bat');
  for (let i = 0; i < walkers.length; i++) {
    for (let j = i + 1; j < walkers.length; j++) {
      const a = walkers[i], b = walkers[j];
      if (!overlap(a, b)) continue;
      const [l, r] = a.x < b.x ? [a, b] : [b, a];
      l.vx = -Math.abs(l.vx); r.vx = Math.abs(r.vx);
    }
  }
  world.enemies = world.enemies.filter(e => !e.dead);
}

function playerVsEnemy(e) {
  const p = player;
  if (G.state !== 'play' || e.state !== 'alive') return;
  const stomp = p.vy > 0 && p.prevBottom <= e.y + 6 && e.type !== 'hedge';
  if (stomp) {
    p.y = e.y - p.h;
    p.vy = -(keys.jump ? PHYS.stompHold : PHYS.stomp);
    p.combo++;
    const pts = Math.min(100 * Math.pow(2, p.combo - 1), 3200);
    addScore(pts, e.x + e.w / 2, e.y);
    if (e.type === 'bat') flipKill(e, p.vx >= 0 ? 1 : -1);
    else { e.state = 'squash'; e.t = 0; }
    Sound.sfx.stomp();
  } else {
    hurtPlayer();
  }
}

function updateFx(dt) {
  for (const [k, v] of world.bumps) {
    if (v - dt <= 0) world.bumps.delete(k); else world.bumps.set(k, v - dt);
  }
  for (const pt of world.parts) {
    pt.t += dt;
    pt.vy += pt.grav * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.spin) pt.rot += pt.spin * dt;
  }
  world.parts = world.parts.filter(pt => pt.t < pt.life);
  for (const pp of world.pops) { pp.t += dt; pp.y -= 30 * dt; }
  world.pops = world.pops.filter(pp => pp.t < 0.8);
}

function updateCamera(snap) {
  const maxCam = Math.max(0, world.W * T - VIEW_W);
  const cx = player.x + player.w / 2;
  if (snap) world.cam = cx - VIEW_W * 0.35;
  if (cx > world.cam + VIEW_W * 0.45) world.cam = cx - VIEW_W * 0.45;
  if (cx < world.cam + VIEW_W * 0.3) world.cam = cx - VIEW_W * 0.3;
  world.cam = clamp(world.cam, 0, maxCam);
}

function updateDying(dt) {
  const p = player;
  G.stateT += dt;
  p.deathT += dt;
  if (!p.fellOff && p.deathT > 0.5) {
    if (!p.launched) { p.launched = true; p.vy = -380; }
    p.vy += 1100 * dt;
    p.y += p.vy * dt;
  }
  if (p.deathT > 3) {
    G.lives--;
    if (G.lives <= 0) {
      saveHi();
      G.state = 'gameover'; G.stateT = 0;
      Sound.sfx.gameover();
    } else {
      loadLevel(G.level);
      toIntro();
    }
  }
}

function startClear() {
  G.state = 'clear'; G.stateT = 0; G.clearPhase = 'enter';
  player.vx = 0;
  Sound.stopMusic();
  Sound.sfx.clear();
}

function updateClear(dt) {
  const p = player, po = world.portal;
  G.stateT += dt;
  if (G.clearPhase === 'enter') {
    const tx = po.x + po.w / 2 - p.w / 2, ty = po.y + po.h - p.h;
    p.x += (tx - p.x) * Math.min(1, dt * 6);
    p.y += (ty - p.y) * Math.min(1, dt * 6);
    p.drawScale = Math.max(0, 1 - G.stateT / 0.8);
    if (G.stateT > 1) { G.clearPhase = 'tally'; G.time = Math.ceil(G.time); }
  } else if (G.clearPhase === 'tally') {
    if (G.time > 0) {   // 남은 시간을 점수로 환산
      const n = Math.min(G.time, 3);
      G.time -= n;
      G.score += n * 10;
      if (Math.floor(G.t * 60) % 4 === 0) Sound.sfx.tick();
    } else { G.clearPhase = 'wait'; G.stateT = 0; }
  } else if (G.stateT > 1.5) {
    if (G.level + 1 < LEVELS.length) {
      G.level++;
      loadLevel(G.level);
      toIntro();
    } else {
      saveHi();
      G.state = 'ending'; G.stateT = 0;
      Sound.sfx.ending();
    }
  }
}

// ---------------- 그리기 ----------------
function text(str, x, y, o = {}) {
  const size = o.size || 9;
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = 'top';
  if (o.outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.outlineWidth || 3;
    ctx.strokeStyle = o.outline;
    ctx.strokeText(str, x, y);
  } else if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(str, x + 1, y + 1);
  }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(str, x, y);
}

function drawSpr(img, cx, bottom, o = {}) {
  const s = o.scale != null ? o.scale : 1;
  const w = img.width * s, h = img.height * s;
  if (w <= 0.5) return;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(bottom - h / 2));
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawGem(cx, cy, t, size = 1) {
  const w = Math.max(1.5, 10 * Math.abs(Math.cos(t * 3))) * size;
  const h = 6 * size;
  ctx.fillStyle = '#1a6fa0';
  ctx.beginPath();
  ctx.moveTo(cx, cy - h - 1); ctx.lineTo(cx + w / 2 + 1, cy - 1); ctx.lineTo(cx, cy + h + 1); ctx.lineTo(cx - w / 2 - 1, cy - 1);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4fc3f7';
  ctx.beginPath();
  ctx.moveTo(cx, cy - h); ctx.lineTo(cx + w / 2, cy - 1); ctx.lineTo(cx, cy + h); ctx.lineTo(cx - w / 2, cy - 1);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c8f2ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - h); ctx.lineTo(cx - w / 2, cy - 1); ctx.lineTo(cx, cy);
  ctx.closePath(); ctx.fill();
}

// ---- 배경 (스테이지마다 다른 풍경, 시차 스크롤) ----
function ridge(off, base, amp, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 4) {
    const wx = x + off;
    const y = base - (Math.sin(wx * 0.012 + seed) * amp + Math.sin(wx * 0.029 + seed * 2.3) * amp * 0.45 + Math.sin(wx * 0.07 + seed) * amp * 0.12);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.fill();
}

function cloud(x, y, r) {
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.arc(x + r, y - r * 0.5, r * 1.15, 0, Math.PI * 2);
  ctx.arc(x + r * 2.1, y, r * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x, y, r * 2.1, r * 0.8);
}

const wrap = (v, span) => ((v % span) + span) % span;

function drawBackground(name, cam, t) {
  const th = THEMES[name];
  const gr = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  th.sky.forEach((c, i) => gr.addColorStop(i / (th.sky.length - 1), c));
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (name === 'meadow') {
    for (let i = 0; i < 7; i++) {
      const span = VIEW_W + 160;
      const x = wrap(i * 137 - cam * 0.1 - t * 4, span) - 80;
      cloud(x, 22 + (i * 41) % 60, 8 + (i % 3) * 4);
    }
    ridge(cam * 0.15, 125, 26, th.far, 1.3);
    ridge(cam * 0.35, 165, 14, th.mid, 4.1);
    ridge(cam * 0.55, 190, 8, th.near, 2.2);
  } else if (name === 'cave') {
    for (let i = 0; i < 26; i++) {   // 반짝이는 수정
      const x = wrap(i * 97 - cam * 0.25, VIEW_W + 40) - 20;
      const y = 30 + (i * 53) % 150;
      const a = 0.35 + 0.35 * Math.sin(t * 2 + i);
      ctx.fillStyle = `rgba(126,243,255,${a})`;
      ctx.fillRect(x, y, 2, 2);
      ctx.fillRect(x - 1, y + 0.5, 4, 1);
    }
    ridge(cam * 0.2, 150, 30, th.far, 2);
    ctx.save();                          // 천장 종유석
    ctx.translate(0, VIEW_H);
    ctx.scale(1, -1);
    ridge(cam * 0.3, VIEW_H - 26, 16, th.mid, 0.4);
    ctx.restore();
    ridge(cam * 0.45, 185, 14, th.near, 5);
  } else {
    for (let i = 0; i < 30; i++) {      // 별
      const x = wrap(i * 71 - cam * 0.02, VIEW_W);
      const y = (i * 37) % 80;
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.25 * Math.sin(t * 1.5 + i * 2)})`;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.fillStyle = 'rgba(255,220,140,0.25)';
    ctx.beginPath(); ctx.arc(VIEW_W * 0.7 - cam * 0.03, 138, 48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(VIEW_W * 0.7 - cam * 0.03, 138, 32, 0, Math.PI * 2); ctx.fill();
    ridge(cam * 0.12, 140, 30, th.far, 0.7);
    ridge(cam * 0.3, 170, 18, th.mid, 3.3);
    ridge(cam * 0.5, 195, 10, th.near, 1.1);
  }
}

function drawTile(ch, tx, ty, oy) {
  const A = world.art, px = tx * T, py = ty * T + oy;
  switch (ch) {
    case '#': {
      const above = ty === 0 ? '#' : tileAt(tx, ty - 1);
      ctx.drawImage(above === '#' ? A.dirt : A.top, px, py);
      break;
    }
    case 'S': ctx.drawImage(A.stone, px, py); break;
    case 'B': ctx.drawImage(A.crate, px, py); break;
    case '?': case '!': case 'M':
      ctx.drawImage(A.star[[0, 1, 2, 1][Math.floor(G.t * 6) % 4]], px, py); break;
    case 'U': ctx.drawImage(A.used, px, py); break;
    case '-': ctx.drawImage(A.plank, px, py); break;
    case '^': ctx.drawImage(A.spikes, px, py); break;
    case 'o': drawGem(px + 8, py + 8 + Math.sin(G.t * 3 + tx) * 1, G.t + tx * 0.3); break;
  }
}

function drawPortal(po) {
  const cx = po.x + po.w / 2, cy = po.y + po.h / 2 + 1;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
  glow.addColorStop(0, 'rgba(190,150,255,0.55)');
  glow.addColorStop(1, 'rgba(190,150,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 26, cy - 26, 52, 52);
  ctx.fillStyle = '#1e0b4a';
  ctx.beginPath(); ctx.ellipse(cx, cy, 10, 15, 0, 0, Math.PI * 2); ctx.fill();
  const cols = ['#5b2bd1', '#8a5cff', '#b896ff', '#e6dcff'];
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const k = 1 - i * 0.22;
    ctx.strokeStyle = cols[i];
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, 10 * k + Math.sin(G.t * 4 + i) * 0.8), 15 * k, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (let j = 0; j < 5; j++) {
    const a = G.t * 2 + j * 1.2566;
    ctx.fillRect(cx + Math.cos(a) * 12, cy + Math.sin(a) * 17, 1.5, 1.5);
  }
}

function drawEnemy(e) {
  let img, flipY = e.state === 'flip';
  const f = Math.floor(e.anim * 6) % 2;
  if (e.type === 'walker') img = e.state === 'squash' ? SPR.bug_flat : (f ? SPR.bug_a : SPR.bug_b);
  else if (e.type === 'hedge') img = f ? SPR.hedge_a : SPR.hedge_b;
  else img = Math.floor(e.anim * 8) % 2 ? SPR.bat_a : SPR.bat_b;
  const bottom = e.type === 'bat' ? e.y + e.h / 2 + 8 : e.y + e.h + 1;
  drawSpr(img, e.x + e.w / 2, bottom, { flipX: e.vx > 0, flipY, rot: flipY ? 0 : 0 });
}

function drawPlayer() {
  const p = player;
  if (G.state === 'play' && p.inv > 0 && Math.floor(p.inv * 15) % 2 === 0) return;
  let img;
  if (G.state === 'dying' || !p.onGround) img = SPR.fox_jump;
  else if (Math.abs(p.vx) > 8) img = Math.floor(p.anim / 7) % 2 ? SPR.fox_run1 : SPR.fox_run2;
  else img = SPR.fox_idle;
  let sc = p.big ? 2 : 1;
  if (p.growT > 0) sc = Math.floor(p.growT * 12) % 2 ? 2 : 1.5;   // 커질 때 깜빡임
  if (G.state === 'clear') sc *= p.drawScale;
  drawSpr(img, p.x + p.w / 2, p.y + p.h + (sc === 1 ? 1 : 2), { flipX: p.face < 0, flipY: G.state === 'dying', scale: sc });
}

function drawParticles() {
  for (const pt of world.parts) {
    const k = 1 - pt.t / pt.life;
    if (pt.kind === 'gem') {
      drawGem(pt.x, pt.y, G.t * 3);
    } else if (pt.kind === 'chunk') {
      ctx.save();
      ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot);
      ctx.fillStyle = '#b07a3c'; ctx.fillRect(-3, -3, 6, 6);
      ctx.fillStyle = '#5a3818'; ctx.fillRect(-3, 2, 6, 1);
      ctx.restore();
    } else if (pt.kind === 'dust') {
      ctx.fillStyle = `rgba(255,255,255,${0.7 * k})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 2 + (1 - k) * 2, 0, Math.PI * 2); ctx.fill();
    } else if (pt.kind === 'spark') {
      ctx.fillStyle = `rgba(200,245,255,${k})`;
      ctx.fillRect(pt.x - 1, pt.y - 1, 2, 2);
    }
  }
  for (const pp of world.pops) {
    text(pp.text, pp.x, pp.y - 10, { size: 8, align: 'center', color: pp.text === '1UP!' ? '#7dff8a' : '#fff' });
  }
}

function drawWorld() {
  const cam = Math.round(world.cam);
  drawBackground(world.theme, cam, G.t);
  ctx.save();
  ctx.translate(-cam, 0);

  for (const it of world.items) if (it.emerge) drawSpr(SPR.berry, it.x + it.w / 2, it.y + it.h + 1);

  const x0 = Math.max(0, Math.floor(cam / T)), x1 = Math.min(world.W - 1, Math.floor((cam + VIEW_W) / T) + 1);
  for (let ty = 0; ty < world.H; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const ch = world.tiles[ty][tx];
      if (ch === ' ') continue;
      let oy = 0;
      if (world.bumps.size) {
        const b = world.bumps.get(tx + ',' + ty);
        if (b) oy = -Math.sin((1 - b / 0.18) * Math.PI) * 5;
      }
      drawTile(ch, tx, ty, oy);
    }
  }
  if (world.portal) drawPortal(world.portal);
  for (const e of world.enemies) if (e.active) drawEnemy(e);
  for (const it of world.items) if (!it.emerge) drawSpr(SPR.berry, it.x + it.w / 2, it.y + it.h + 1);
  drawPlayer();
  drawParticles();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, 0, VIEW_W, 15);
  text('점수 ' + pad(G.score, 6), 6, 3);
  drawGem(104, 7, G.t, 0.7);
  text('× ' + pad(G.gems, 2), 111, 3);
  text(`${G.level + 1}. ${world.def.name}`, 205, 3, { align: 'center' });
  const blink = G.hurry && Math.floor(G.t * 4) % 2 === 0;
  text('시간 ' + Math.ceil(G.time), 290, 3, { color: G.hurry ? (blink ? '#ff6b6b' : '#ffd0d0') : '#fff' });
  drawSpr(SPR.fox_idle, 352, 14, { scale: 0.75 });
  text('× ' + G.lives, 360, 3);
  if (Sound.muted) text('음소거', VIEW_W - 4, 18, { size: 7, align: 'right', color: '#ffd' });
}

function drawTitle() {
  const scroll = G.t * 25;
  drawBackground('meadow', scroll, G.t);
  const art = getTileArt('meadow');
  const off = Math.floor(scroll) % T;
  for (let x = -off; x < VIEW_W + T; x += T) {
    ctx.drawImage(art.top, x, 192);
    ctx.drawImage(art.dirt, x, 208);
  }
  const bob = Math.sin(G.t * 3) * 3;
  text('코코의 모험', VIEW_W / 2, 28 + bob, { size: 32, align: 'center', color: '#ffcc4d', outline: '#5a2d0c', outlineWidth: 6 });
  text("KOKO'S ADVENTURE", VIEW_W / 2, 70, { size: 9, align: 'center', color: '#5a2d0c', shadow: false });
  const run = Math.floor(G.t * 10) % 2 ? SPR.fox_run1 : SPR.fox_run2;
  drawSpr(run, VIEW_W / 2, 193, { scale: 3 });
  drawSpr(Math.floor(G.t * 6) % 2 ? SPR.bug_a : SPR.bug_b, VIEW_W / 2 + 90, 193, { scale: 1.5 });
  if (Math.floor(G.t * 2) % 2 === 0) {
    text(IS_TOUCH ? '화면을 터치해서 시작' : 'Enter 또는 Space를 눌러 시작', VIEW_W / 2, 92, { size: 11, align: 'center' });
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(40, 110, VIEW_W - 80, 30);
  if (IS_TOUCH) {
    text('◀ ▶ 이동    점프(길게 누르면 높이)    달리기 버튼과 함께 누르면 빠르게', VIEW_W / 2, 114, { size: 8, align: 'center' });
    text('가로 화면을 추천해요', VIEW_W / 2, 127, { size: 8, align: 'center' });
  } else {
    text('← → 이동    Space/Z/↑ 점프(길게 누르면 높이)    Shift/X 달리기', VIEW_W / 2, 114, { size: 8, align: 'center' });
    text('P 일시정지    M 소리 켜기/끄기', VIEW_W / 2, 127, { size: 8, align: 'center' });
  }
  text('최고 점수 ' + pad(G.hi, 6), VIEW_W - 6, 4, { size: 8, align: 'right', color: '#5a2d0c', shadow: false });
}

function drawIntro() {
  ctx.fillStyle = '#100c1c';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text('스테이지 ' + (G.level + 1), VIEW_W / 2, 52, { size: 18, align: 'center', color: '#ffcc4d' });
  text(world.def.name, VIEW_W / 2, 80, { size: 12, align: 'center' });
  drawSpr(SPR.fox_idle, VIEW_W / 2 - 12, 132, { scale: 1.5 });
  text('× ' + G.lives, VIEW_W / 2 + 2, 118, { size: 11 });
  text(world.def.hint, VIEW_W / 2, 160, { size: 8, align: 'center', color: '#cfc6ff' });
  text('점수 ' + pad(G.score, 6), VIEW_W / 2, 190, { size: 8, align: 'center', color: '#aaa' });
}

function drawGameOver() {
  ctx.fillStyle = '#0c0812';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text('게임 오버', VIEW_W / 2, 60, { size: 26, align: 'center', color: '#ff6b6b' });
  text('점수 ' + pad(G.score, 6), VIEW_W / 2, 110, { size: 11, align: 'center' });
  text('최고 점수 ' + pad(G.hi, 6), VIEW_W / 2, 128, { size: 11, align: 'center', color: '#ffcc4d' });
  if (G.stateT > 1.2 && Math.floor(G.t * 2) % 2 === 0) text(IS_TOUCH ? '화면을 터치해서 타이틀로' : 'Enter를 눌러 타이틀로', VIEW_W / 2, 170, { size: 9, align: 'center', color: '#aaa' });
}

function drawEnding() {
  drawBackground('sunset', G.t * 10, G.t);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text('축하해요!', VIEW_W / 2, 36, { size: 24, align: 'center', color: '#ffcc4d', outline: '#5a2d0c', outlineWidth: 5 });
  text('코코가 모든 스테이지를 클리어했어요!', VIEW_W / 2, 74, { size: 11, align: 'center' });
  drawSpr(Math.floor(G.t * 4) % 2 ? SPR.fox_jump : SPR.fox_idle, VIEW_W / 2, 140 - Math.abs(Math.sin(G.t * 4)) * 10, { scale: 2 });
  text('최종 점수 ' + pad(G.score, 6), VIEW_W / 2, 152, { size: 11, align: 'center' });
  text('최고 점수 ' + pad(G.hi, 6), VIEW_W / 2, 168, { size: 9, align: 'center', color: '#ffcc4d' });
  if (G.stateT > 1.2 && Math.floor(G.t * 2) % 2 === 0) text(IS_TOUCH ? '화면을 터치해서 타이틀로' : 'Enter를 눌러 타이틀로', VIEW_W / 2, 196, { size: 9, align: 'center', color: '#ddd' });
}

function render() {
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;
  switch (G.state) {
    case 'title': drawTitle(); break;
    case 'intro': drawIntro(); break;
    case 'gameover': drawGameOver(); break;
    case 'ending': drawEnding(); break;
    default:
      drawWorld();
      drawHUD();
      if (G.paused) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        text('일시정지', VIEW_W / 2, 90, { size: 18, align: 'center' });
        text(IS_TOUCH ? '❚❚ 버튼을 눌러 계속하기' : 'P를 눌러 계속하기', VIEW_W / 2, 118, { size: 9, align: 'center', color: '#ccc' });
      }
      if (G.state === 'clear' && G.clearPhase !== 'enter') {
        text('스테이지 클리어!', VIEW_W / 2, 80, { size: 20, align: 'center', color: '#ffcc4d', outline: '#3a1d08', outlineWidth: 5 });
      }
  }
}

// ---------------- 메인 루프 (고정 시간 간격) ----------------
let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= STEP) {
    update(STEP);
    pressed.clear();
    acc -= STEP;
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
