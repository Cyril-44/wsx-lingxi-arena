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
    const blocks = [], supplies = [];
    const sites = arenas[id].sites.map(([x, y], i) => ({ x, y, label: 'AB'[i] }));
    const clear = mode === 'solo' ? spawns : mode === 'bomb' ? sites : [];
    function put(x, y, w, h, type = 'building') {
      const gap = mode === 'bomb' ? 132 : 80;
      if (clear.some((p) => Math.abs(x - p.x) < w / 2 + gap && Math.abs(y - p.y) < h / 2 + gap)) return;
      if (blocks.some((b) => Math.abs(x - b.x) < (w + b.w) / 2 + 4 && Math.abs(y - b.y) < (h + b.h) / 2 + 4)) return;
      const hp = type === 'box' ? 32 : type === 'car' ? 54 : 130;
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
    return { blocks, sites, supplies };
  }
  return { WORLD, HALF, CENTER, arenas, spawns, laneY, gate, layout };
})();
if (typeof module !== 'undefined') module.exports = arenaData;
