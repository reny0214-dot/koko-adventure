'use strict';
/*
 * 직접 그린 도트 그래픽 — 이미지 파일 없이 전부 코드로 생성합니다.
 * 문자 하나 = 픽셀 하나, '.' = 투명. 팔레트(PAL)에서 색을 고릅니다.
 */

function makeCanvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  paint(g);
  return c;
}

function pixelSprite(rows, pal) {
  return makeCanvas(rows[0].length, rows.length, g => {
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const col = pal[ch];
        if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
      });
    });
  });
}

// ---------------- 주인공: 여우 탐험가 코코 ----------------
const FOX_PAL = { o: '#ee7d2b', O: '#c25a1b', w: '#fff4e2', k: '#2b1b17', g: '#3fae5a', G: '#2a7a3d' };
const FOX_BODY = [
  '........o...o...',
  '........oo.oo...',
  '.......ooooooo..',
  '.......oooooko..',
  '.......oooowwwk.',
  '........owwwww..',
  '......gggggg....',
  '.ww..GgooowwG...',
  'owoo..ooowwwo...',
  'oooo.oooowwwo...',
  '.oooooooowwoo...',
  '..ooooooooooo...',
  '......oOOOOo....',
];
const FOX_LEGS = {
  idle: ['......k...k.....', '......k...k.....', '.....kk..kk.....'],
  run1: ['.....k.....k....', '....k.......k...', '...kk.......kk..'],
  run2: ['.......kk.......', '.......kk.......', '......kk.kk.....'],
  jump: ['.....k....k.....', '....k....k......', '................'],
};

// ---------------- 적: 돌벌레 ----------------
const BUG_PAL = { s: '#8a8f9c', L: '#c3c8d4', d: '#4b4f5a', k: '#1d1d24', w: '#ffffff' };
const BUG_TOP = [
  '................', '................', '................', '................', '................',
  '.....LLLLLL.....',
  '...ssLLssLLss...',
  '..ssssssssssss..',
  '.sssLssssssLsss.',
  '.ssssssssssssss.',
  'wkwsssssssssssd.',
  '.dddddddddddddd.',
  '..dddddddddddd..',
];
const BUG_A = BUG_TOP.concat(['..k..k...k..k...', '.k..k...k..k....', '................']);
const BUG_B = BUG_TOP.concat(['...k..k...k..k..', '....k..k...k..k.', '................']);
const BUG_FLAT = Array(12).fill('................').concat([
  '.LLssssssssssLL.', 'wkssssssssssssd.', '.dddddddddddddd.', '................',
]);

// ---------------- 적: 가시두지 (밟으면 다침) ----------------
const HEDGE_PAL = { P: '#7b4bb0', p: '#4e2d78', y: '#ece4ff', c: '#f2c7a0', k: '#1d1424' };
const HEDGE_TOP = [
  '................', '................', '................',
  '....y..y..y.....',
  '..yPPyyPPyyPPy..',
  '..PPPPPPPPPPPPy.',
  '.yPPpPPpPPpPPPP.',
  'ccPPPPPPPPPPPPPy',
  'kcPpPPpPPpPPPPP.',
  'cccPPPPPPPPPPPy.',
  '.ccPPPPPPPPPPP..',
  '..cPPPPPPPPPP...',
  '...PPPPPPPPP....',
];
const HEDGE_A = HEDGE_TOP.concat(['...k..k..k..k...', '..kk.kk.kk.kk...', '................']);
const HEDGE_B = HEDGE_TOP.concat(['....k..k..k..k..', '...kk.kk.kk.kk..', '................']);

// ---------------- 적: 밤박쥐 ----------------
const BAT_PAL = { b: '#3a2f5c', B: '#6a58a0', r: '#ff5a5a', w: '#ffffff' };
const E16 = '................';
const BAT_A = [E16, E16, E16,
  'b..............b',
  'bb............bb',
  'bBb...b..b...bBb',
  'bBBb..bbbb..bBBb',
  '.bBBbbbbbbbbBBb.',
  '..bBbbrbbrbbBb..',
  '...bbbbbbbbbb...',
  '.....bwbbwb.....',
  '......bbbb......',
  E16, E16, E16, E16];
const BAT_B = [E16, E16, E16, E16, E16,
  '......b..b......',
  '......bbbb......',
  '..bbbbbbbbbbbb..',
  '.bBbbbrbbrbbbBb.',
  'bBBbbbbbbbbbbBBb',
  'bBb..bwbbwb..bBb',
  'b.....bbbb.....b',
  'b..............b',
  E16, E16, E16];

// ---------------- 아이템: 힘딸기 ----------------
const BERRY_PAL = { r: '#e23a4f', R: '#a81f33', h: '#ffb0b8', g: '#4caf50', G: '#2e7d32', y: '#ffe08a' };
const BERRY = [
  E16,
  '.......G........',
  '......Gg..gg....',
  '....ggGGggg.....',
  '...rrrgGgrrr....',
  '..rrrrrrrrrrrr..',
  '.rrhhrryrrrryrr.',
  '.rhhrrrrrrrrrrR.',
  '.rhrryrrrryrrrR.',
  '.rrrrrrrrrrrrRR.',
  '..rrrrryrrrrRR..',
  '...rrrrrrrrRR...',
  '....rrrrrRR.....',
  '.....RRRRR......',
  E16, E16,
];

const SPR = {};
for (const [k, legs] of Object.entries(FOX_LEGS)) SPR['fox_' + k] = pixelSprite(FOX_BODY.concat(legs), FOX_PAL);
SPR.bug_a = pixelSprite(BUG_A, BUG_PAL);
SPR.bug_b = pixelSprite(BUG_B, BUG_PAL);
SPR.bug_flat = pixelSprite(BUG_FLAT, BUG_PAL);
SPR.hedge_a = pixelSprite(HEDGE_A, HEDGE_PAL);
SPR.hedge_b = pixelSprite(HEDGE_B, HEDGE_PAL);
SPR.bat_a = pixelSprite(BAT_A, BAT_PAL);
SPR.bat_b = pixelSprite(BAT_B, BAT_PAL);
SPR.berry = pixelSprite(BERRY, BERRY_PAL);

// ---------------- 테마(스테이지별 색) ----------------
const THEMES = {
  meadow: {
    sky: ['#6ec3f2', '#cdeeff'],
    dirt: '#9b6a3f', dirtDark: '#7a4f2c', dirtLight: '#b5845a',
    top: '#5cc85a', topDark: '#3b9a3f', topLight: '#9be58a',
    stone: '#9aa2ad', stoneLight: '#c9cfd6', stoneDark: '#6a717c',
    far: '#a9cfe0', mid: '#7cc47f', near: '#5aa95f',
  },
  cave: {
    sky: ['#151527', '#2a2443'],
    dirt: '#4b4563', dirtDark: '#36304b', dirtLight: '#5e5878',
    top: '#8a82ad', topDark: '#6a6290', topLight: '#b3abd6',
    stone: '#6e6889', stoneLight: '#958fb0', stoneDark: '#4a4562',
    far: '#221e38', mid: '#2e2949', near: '#3a3458', crystal: '#7ef3ff',
  },
  sunset: {
    sky: ['#3b2a6e', '#c95e7d', '#ffb46a'],
    dirt: '#7c4a3a', dirtDark: '#5e3428', dirtLight: '#98604c',
    top: '#d8a443', topDark: '#a8782a', topLight: '#f3cf73',
    stone: '#a58c8c', stoneLight: '#cdb3ad', stoneDark: '#735e60',
    far: '#6c3f78', mid: '#4d2d63', near: '#3a2350',
  },
};

// ---------------- 타일 그리기 ----------------
function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

function paintGround(g, th, top) {
  g.fillStyle = th.dirt; g.fillRect(0, 0, 16, 16);
  const r = seeded(11);
  for (let i = 0; i < 9; i++) { g.fillStyle = th.dirtDark; g.fillRect(Math.floor(r() * 15), Math.floor(r() * 15), 2, 1); }
  for (let i = 0; i < 5; i++) { g.fillStyle = th.dirtLight; g.fillRect(Math.floor(r() * 15), Math.floor(r() * 15), 1, 1); }
  if (top) {
    g.fillStyle = th.top; g.fillRect(0, 0, 16, 4);
    g.fillStyle = th.topDark;
    for (let x = 0; x < 16; x += 2) g.fillRect(x, 4, 2, x % 4 === 0 ? 2 : 1);
    g.fillStyle = th.topLight; g.fillRect(0, 0, 16, 1);
    g.fillRect(3, 1, 1, 1); g.fillRect(10, 1, 1, 1);
  }
}

function paintStone(g, th) {
  g.fillStyle = th.stone; g.fillRect(0, 0, 16, 16);
  g.fillStyle = th.stoneLight; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = th.stoneDark; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  // 돌 결
  g.fillRect(4, 4, 3, 1); g.fillRect(7, 5, 1, 2); g.fillRect(9, 10, 4, 1); g.fillRect(3, 11, 1, 2);
  g.fillStyle = th.stoneLight; g.fillRect(4, 5, 2, 1); g.fillRect(9, 11, 3, 1);
}

function paintCrate(g) {
  g.fillStyle = '#b07a3c'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#d29a55'; g.fillRect(1, 1, 14, 1); g.fillRect(1, 6, 14, 1); g.fillRect(1, 11, 14, 1);
  g.fillStyle = '#7a5025'; g.fillRect(1, 5, 14, 1); g.fillRect(1, 10, 14, 1);
  for (let i = 2; i < 14; i++) { g.fillStyle = '#8a5a2a'; g.fillRect(i, 15 - i, 1, 1); g.fillRect(i + 1, 15 - i, 1, 1); }
  g.fillStyle = '#5a3818';
  g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  g.fillStyle = '#e0c070'; g.fillRect(2, 2, 1, 1); g.fillRect(13, 2, 1, 1); g.fillRect(2, 13, 1, 1); g.fillRect(13, 13, 1, 1);
}

const STAR_PIX = ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];
function paintStarBlock(g, frame) {
  const base = ['#f0b429', '#ffd060', '#f7c03c'][frame];
  g.fillStyle = base; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#ffe9a6'; g.fillRect(1, 1, 14, 1); g.fillRect(1, 1, 1, 14);
  g.fillStyle = '#b97d12'; g.fillRect(1, 14, 14, 1); g.fillRect(14, 1, 1, 14);
  g.fillStyle = '#6a4508';
  g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  STAR_PIX.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '#') {
      g.fillStyle = '#b97d12'; g.fillRect(5 + x, 5 + y, 1, 1);
      g.fillStyle = '#fffbe8'; g.fillRect(4 + x, 4 + y, 1, 1);
    }
  }));
}

function paintUsed(g) {
  g.fillStyle = '#8a7660'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#a8957c'; g.fillRect(1, 1, 14, 1); g.fillRect(1, 1, 1, 14);
  g.fillStyle = '#5c4c3c';
  g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  g.fillRect(3, 3, 1, 1); g.fillRect(12, 3, 1, 1); g.fillRect(3, 12, 1, 1); g.fillRect(12, 12, 1, 1);
}

function paintPlank(g) {
  g.fillStyle = '#c08a4a'; g.fillRect(0, 0, 16, 5);
  g.fillStyle = '#e6b878'; g.fillRect(0, 0, 16, 1);
  g.fillStyle = '#7a5228'; g.fillRect(0, 4, 16, 1); g.fillRect(7, 1, 1, 3);
  g.fillRect(2, 5, 2, 3); g.fillRect(12, 5, 2, 3);
}

function paintSpikes(g) {
  for (let i = 0; i < 4; i++) {
    const x = i * 4;
    g.fillStyle = '#d9dde6';
    g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 2, 7); g.lineTo(x + 4, 16); g.closePath(); g.fill();
    g.fillStyle = '#8a90a0';
    g.beginPath(); g.moveTo(x + 2, 7); g.lineTo(x + 4, 16); g.lineTo(x + 2, 16); g.closePath(); g.fill();
  }
}

const TILE_ART = {};
function getTileArt(name) {
  if (TILE_ART[name]) return TILE_ART[name];
  const th = THEMES[name];
  const s = paint => makeCanvas(16, 16, paint);
  return (TILE_ART[name] = {
    top: s(g => paintGround(g, th, true)),
    dirt: s(g => paintGround(g, th, false)),
    stone: s(g => paintStone(g, th)),
    crate: s(paintCrate),
    star: [0, 1, 2].map(f => s(g => paintStarBlock(g, f))),
    used: s(paintUsed),
    plank: s(paintPlank),
    spikes: s(paintSpikes),
  });
}
