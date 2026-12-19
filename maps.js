'use strict';
// 同一套几何数据用于地图预览、碰撞、AI 路线和小地图。联机只需约定地图编号。
const arenaData = (() => {
  const WORLD = 3024, HALF = WORLD / 2;
  const CENTER = { x: HALF, y: HALF };
  const arenas = [
    { name: '迷宫市', detail: '交错街区 · 十字路口', color: '#a9beff', floor: '#282e4a', gap: 864, sites: [[2020, 740], [2020, 2284]] },
    { name: '午夜幽灵船', detail: '甲板货舱 · 双侧长廊', color: '#4ee7e3', floor: '#113843', gap: 720, sites: [[2190, 920], [1820, 2150]] },
    { name: '魔鬼城', detail: '沙棘车队 · 峡谷迂回', color: '#ffc480', floor: '#613e39', gap: 940, sites: [[1810, 630], [2230, 2394]] },
    { name: '遗忘之墙', detail: '毒气禁区 · 突破关口', color: '#b3ee69', floor: '#222f33', gap: 790, sites: [[2150, 665], [2150, 2359]] },
    { name: '彩虹游乐场', detail: '环形广场 · 放射小径', color: '#ff96dc', floor: '#382654', gap: 990, sites: [[1980, 860], [1980, 2164]] },
  ];
  const spawns = [[0, 1080], [-1080, 1080], [-1080, 0], [-1080, -1080],
    [0, -1080], [1080, -1080], [1080, 0], [1080, 1080]].map(([x, y]) => ({ x: HALF + x, y: HALF + y }));
  const laneY = (id, lane) => HALF + (lane - 1) * arenas[id].gap;
  const gate = 660;
  function layout(id, mode) {
    const blocks = [],
      supplies = [],
      brush = [],
      camps = [];
    const sites = arenas[id].sites.map(([x, y], i) => ({ x, y, label: 'AB'[i] }));
    const clear = mode === 'solo' ? spawns : mode === 'bomb' ? sites : [];
    function put(x, y, w, h, type = 'building') {
      const gap = mode === 'bomb' ? 132 : 80;
      if (
        [...supplies, ...camps, ...brush].some(
          (p) => Math.abs(x - p.x) < w / 2 + (p.r || 24) && Math.abs(y - p.y) < h / 2 + (p.r || 24),
        )
      )
        return;
      if (clear.some((p) => Math.abs(x - p.x) < w / 2 + gap && Math.abs(y - p.y) < h / 2 + gap)) return;
      if (blocks.some((b) => Math.abs(x - b.x) < (w + b.w) / 2 + 4 && Math.abs(y - b.y) < (h + b.h) / 2 + 4)) return;
      const hp = type === 'barricade' ? 245 : type === 'box' ? 32 : type === 'car' ? 54 : 130;
      blocks.push({ x, y, w, h, type, hp, max: hp, style: blocks.length % 5, flash: 0 });
    }
    const box = (x, y) => put(x, y, 56, 56, 'box');
    function supply(x, y, kind) {
      if (!blocks.some((b) => Math.abs(x - b.x) < b.w / 2 + 24 && Math.abs(y - b.y) < b.h / 2 + 24))
        supplies.push({ x, y, kind });
    }
    if (mode === 'tower') {
      // 所有掩体都在分路之间，两边基地留出斜向汇入口。
      const patterns = [
        [[740, 0, 154, 208], [1110, -80, 210, 118]],
        [[800, 65, 260, 108], [1220, -65, 260, 108]],
        [[775, -100, 172, 148], [1010, 86, 145, 168], [1300, 0, 114, 122]],
        [[780, 0, 108, 350], [1190, 0, 132, 294]],
        [[800, 92, 150, 150], [1090, -125, 142, 146], [1330, 60, 104, 110]],
      ];
      for (const sign of [-1, 1]) {
        const y = HALF + sign * arenas[id].gap / 2;
        for (const [x, dy, w, h] of patterns[id]) {
          put(x, y + dy * sign, w, h);
          put(WORLD - x, y + dy * sign, w, h);
        }
        for (const x of [960, WORLD - 960]) box(x, y - 26 * sign);
        supply(HALF, y, 'hp');
      }
    } else if (mode === 'bomb') {
      const patterns = [
        [[670, 740, 144, 170], [1050, 390, 236, 144], [1240, 1020, 171, 260], [1650, 630, 122, 210]],
        [[800, 440, 420, 130], [820, 1070, 350, 120], [1420, 730, 300, 110], [1450, 1200, 226, 124]],
        [[620, 1080, 140, 212], [910, 670, 205, 196], [1200, 392, 168, 146], [1450, 950, 234, 195]],
        [[750, 570, 120, 604], [750, 1260, 120, 310], [1500, 406, 156, 392], [1500, 1090, 156, 480]],
        [[670, 1170, 172, 158], [970, 706, 202, 188], [1430, 502, 154, 164], [1450, 1040, 172, 180]],
      ];
      for (const [x, y, w, h] of patterns[id]) {
        put(x, y, w, h);
        put(x, WORLD - y, w, h);
      }
      for (const p of sites) {
        for (const dy of [-245, 245]) {
          put(p.x + 60, p.y + dy, 205, 120);
          box(p.x - 106, p.y + dy);
        }
        put(p.x + 338, p.y, 115, 180);
        supply(p.x - 540, p.y, 'energy');
      }
      // 双向侧巷、中央转点和防守方回防掩体，重型路障可以集中火力打通。
      for (const sign of [-1, 1]) {
        const y = HALF + sign * (480 + id * 42);
        put(435, y, 104, 295, 'barricade');
        put(1025, y + sign * 325, 115, 212);
        put(1660 + id * 34, HALF + sign * 295, 108, 194, 'barricade');
        put(2490, HALF + sign * 350, 360, 96);
        put(2620, HALF + sign * 880, 106, 340, 'barricade');
        put(1940, HALF + sign * 1250, 246, 96);
        put(1230 + id * 42, HALF + sign * 1300, 172, 84);
        put(806, HALF + sign * 338, 116, 58, 'car');
        box(2370, HALF + sign * 645);
      }
      put(1010 + id * 65, HALF, 155, 182);
      put(2180 - id * 42, HALF, 169, 146);
      supply(1650, HALF, 'hp');
    } else {
      if (id === 0) {
        for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
          if (i === 3 && j === 3) continue;
          const x = i * 432 + 216, y = j * 432 + 216;
          if ((i + j) % 2) {
            put(x + 38, y + 54, 166, 96);
            box(x - 96, y - 58);
          } else {
            put(x - 53, y - 33, 146, 176);
            put(x + 85, y - 85, 58, 98, 'car');
            box(x + 84, y + 62);
          }
        }
      } else if (id === 4) {
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          for (const r of [555, 950, 1310]) {
            const t = a + (r === 950 ? 0 : Math.PI / 12);
            put(HALF + r * Math.cos(t), HALF + r * Math.sin(t), 166, 166);
          }
          box(HALF + 740 * Math.cos(a), HALF + 740 * Math.sin(a));
        }
      } else {
        for (const side of [-1, 1]) for (const sign of [-1, 1]) {
          const add = (x, y, w, h, type) => put(HALF + side * x, HALF + sign * y, w, h, type);
          for (let i = 0; i < 3; i++) {
            const d = 360 + i * 432;
            if (id === 1) {
              add(d, 320, 310, 132);
              add(d - 120, 820, 275, 155);
              add(d, 1220, 240, 100);
            } else if (id === 2) {
              add(d, d - 112, 164, 246);
              add(d - 188, d + 160, 168, 120);
              add(d, 1330 - i * 510, 110, 56, 'car');
            } else {
              add(390, d, 145, 302);
              add(970, d - 130, 118, 278);
              add(685, d + 75, 196, 104);
            }
            add(d + 64, 570, 56, 56, 'box');
          }
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, t = a + Math.PI / 8;
        box(HALF + Math.cos(a) * 260, HALF + Math.sin(a) * 260);
        supply(HALF + Math.cos(t) * 655, HALF + Math.sin(t) * 655, i % 2 ? 'energy' : 'hp');
      }
      supply(HALF, HALF, 'hp');
    }
    // 优先在预定区域内找空地，避免营地、伏击点被掩体覆盖。
    const clearSpot = (x, y, r) => {
      for (const dx of [0, -80, 80, -160, 160, -230, 230])
        for (const dy of [0, 80, -80, 145, -145]) {
          const p = { x: x + dx, y: y + dy };
          if (p.x < 120 || p.y < 120 || p.x > WORLD - 120 || p.y > WORLD - 120) continue;
          if (blocks.some((b) => Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.y - b.y) < b.h / 2 + r))
            continue;
          if (
            [...camps, ...brush, ...supplies, ...clear].some(
              (b) => Math.hypot(b.x - p.x, b.y - p.y) < r + (b.r || 55),
            )
          )
            continue;
          return p;
        }
    };
    const grove = (x, y) => {
      const p = clearSpot(x, y, 76);
      if (p) brush.push({ ...p, r: 92 });
    };
    for (const sign of [-1, 1]) {
      if (mode === 'tower') {
        const y = HALF + (sign * arenas[id].gap) / 2;
        for (const x of [HALF, 650, WORLD - 650]) {
          const p = clearSpot(x, y, 46);
          if (!p) continue;
          const buff = x === HALF ? (sign < 0 ? 'blue' : 'red') : null,
            max = buff ? 235 : 145;
          camps.push({
            ...p,
            r: 31,
            team: -1,
            neutral: true,
            buff,
            hp: max,
            max,
            mark: null,
            reload: 0,
            respawn: 0,
          });
        }
        for (const x of [1130, WORLD - 1130]) {
          put(x, y + sign * 179, 156, 66, 'barricade');
          grove(x, y - sign * 190);
        }
        grove(HALF, y + sign * 205);
      } else {
        for (const x of [610, 1360, 2280]) grove(x, HALF + sign * (mode === 'bomb' ? 405 : 630));
        for (const x of [920, 2080]) grove(x, HALF + sign * 1100);
      }
    }
    // 追加交错的短墙和可破坏入口。保留横向兵线、战术据点和出生口。
    const stagger = [0, 80, -50, 115, -90][id];
    for (const sign of [-1, 1]) {
      const flank = (x, d, w, h, type) => put(x, HALF + sign * d, w, h, type);
      if (mode === 'tower') {
        const gap = arenas[id].gap;
        for (const side of [-1, 1]) {
          const x = HALF + side * (490 + stagger);
          // 边路外侧新绕后小路，内侧丛林交叉口可破墙突入。
          flank(x, gap + 205, 218, 78, 'barricade');
          flank(x + side * 172, gap + 290, 86, 138);
          flank(HALF + side * 338, gap * .72, 68, 105, 'barricade');
          flank(HALF + side * 240, gap * .25, 172, 65);
          flank(HALF + side * 915, gap * .34, 104, 62, 'box');
          grove(HALF + side * 225, HALF + sign * (gap + 130));
          grove(HALF + side * 710, HALF + sign * gap * .68);
        }
        flank(HALF, gap + 330, 264, 72);
        supply(HALF, HALF + sign * (gap + 170), 'energy');
      } else if (mode === 'bomb') {
        // 中门两侧交替开口，外圈的掩体让绕后队员可以分段推进。
        flank(552, 195, 202, 68);
        flank(720, 88, 72, 145, 'barricade');
        flank(1410 + stagger, 222, 158, 72, 'barricade');
        flank(1845, 142, 100, 105, 'car');
        flank(2190, 255, 140, 58);
        flank(487, 1190, 240, 86);
        flank(650, 1110, 72, 208, 'barricade');
        flank(940 + stagger, 1335, 148, 72, 'car');
        flank(1690 + stagger, 1120, 85, 246);
        flank(2500, 1260, 245, 76);
        flank(2770, 475, 108, 214, 'barricade');
        flank(2850, 1110, 116, 74);
        grove(1550 + stagger, HALF + sign * 815);
        grove(2640, HALF + sign * 1170);
        grove(935, HALF + sign * 240);
        supply(740, HALF + sign * 1360, 'energy');
      } else {
        // 风暴收紧时仍可在中心环和外环之间交替转移。
        for (const side of [-1, 1]) {
          const x = HALF + side * (550 + stagger);
          flank(x, 175, 175, 64, 'barricade');
          flank(x + side * 120, 288, 62, 134);
          flank(HALF + side * 1360, 520 + stagger, 82, 205, 'barricade');
          flank(HALF + side * 710, 1330 + stagger, 182, 68);
          flank(HALF + side * 260, 900, 82, 170, 'barricade');
          grove(x, HALF + sign * 820);
        }
      }
    }
    return { blocks, sites, supplies, brush, camps };
  }
  return { WORLD, HALF, CENTER, arenas, spawns, laneY, gate, layout };
})();
if (typeof module !== 'undefined') module.exports = arenaData;
