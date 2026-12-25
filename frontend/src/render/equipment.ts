import { equipment } from '../../../shared/tactics';

// Keep the silhouettes legible at 24px, independently of the hero artwork.
// Names bind each shape to its item. The simulation still owns the purchase ID.
const groups = [
  {
    title: '攻击',
    color: '#ff977e',
    paths: {
      强攻: 'M12 23 31 4l6 0v6L18 29Zm3 3L32 9M7 22l11 11M5 31l4 4 6-6-4-4Zm-2 3 4 4',
      速射: 'M10 14h17l8 6-8 6H10Zm5 0v12m10-12v12M5 8h15M2 20h4m-2 12h16',
      暮刃: 'M10 23C21 20 30 11 32 3c5 13-2 24-15 27Zm-3-1 11 11m-5-6-8 8M8 5v10M3 10h10',
      追风弓: 'M7 4q31 16 0 32l6-16Zm6 16h24m-7-6 7 6-7 6M3 16l5 4-5 4m5-4h5',
      星火: 'M24 3l3 9 10 3-10 4-3 10-4-10-10-4 10-3ZM4 31l10-10m-5 16 10-10m-1 10 3-3',
    },
  },
  {
    title: '防御',
    color: '#80d5ff',
    paths: {
      护甲: 'M4 8l9-4q7 12 14 0l9 4-3 10-4-2v17l-9 4-9-4V16l-4 2ZM11 16l9 5 9-5m-18 8 9 5 9-5m-9-3v16',
      强健: 'M20 35 6 21C-4 10 10-1 20 10 30-1 44 10 34 21ZM20 14v12m-6-6h12',
      韧性: 'M17 25a7 7 0 0 1 0-10l9-9a7 7 0 1 1 10 10l-6 6M23 15a7 7 0 0 1 0 10l-9 9A7 7 0 1 1 4 24l6-6M6 6l5 5m18 18 5 5',
      守望铠:
        'M20 3 35 9v9q0 12-15 19Q5 30 5 18V9Zm-11 16q11-14 22 0-11 14-22 0Zm15 0a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
      泉心: 'M20 3Q8 16 8 22a12 12 0 0 0 24 0Q32 16 20 3Zm0 14v11m-5.5-5.5h11M3 35q6-4 12 0t12 0 10 0',
    },
  },
  {
    title: '机动与恢复',
    color: '#78ecc0',
    paths: {
      轻靴: 'M13 5h13l-3 14 11 6 2 6H6L13 5ZM5 35h31M12 12h7m-9 6h7M3 9h4m-5 7h3',
      聚能: 'M20 3 34 14 20 37 6 14Zm-14 11h28M20 3l-6 11 6 23 6-23Z',
      回能: 'M5 17A15 15 0 0 1 33 12m1-8v10h-9M35 23A15 15 0 0 1 7 28m-1 8V26h9m8-16L13 22h6l-2 9 11-13h-7Z',
      汲取: 'M19 3Q6 16 6 24a13 13 0 0 0 26 0M13 23c0 7 9 10 13 4M36 4 18 22m1-10-1 10 10-1',
    },
  },
  {
    title: '战术装备',
    color: '#dfb4ff',
    paths: {
      烟雾弹:
        'M10 16h14v20H10Zm0 5h14m-14 9h14M14 16v-5h6v5m-2-5C17 4 24 1 28 6c6-1 10 6 5 10h-4m1 5q7 0 5 7',
      闪光弹:
        'M12 14h16v18H12Zm4 0V9h8v5m-2 3-5 7h6l-5 5M20 2v3M5 7l5 5M2 22h5m1 14 3-3m24-26-5 5m8 10h-5m-1 14-3-3',
      燃烧弹:
        'M13 3h10v4H13Zm2 4v7l-5 5v17h17v-9M10 22h8m-8 8h13M30 5c0 7-8 8-8 14a7 7 0 0 0 14 0q0-6-6-14Zm-1 12-1 4',
      拆弹工具: 'M14 15 4 35h6l10-15 10 15h6L26 15 31 4l-11 9L9 4Zm10 2a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
      防火服:
        'M13 4l-8 5-3 12 6 2 3-6v19h18V17l3 6 6-2-3-12-8-5q-7 8-14 0Zm7 9c0 5-5 6-5 12a5 5 0 0 0 10 0c0-4-2-7-5-12Z',
      破城: 'M5 36V6h7v6h5V6h6v6h5V6h7v30ZM5 18h10l-3 6 7-1-1 8 8-11-5 1 3-3h11',
      猎手: 'M35 20a15 15 0 1 0-30 0 15 15 0 1 0 30 0ZM20 2v7m0 22v7M2 20h7m22 0h7M12 13l4 10 4 5 4-5 4-10-8 5Z',
      攻城盾: 'M4 6h7v5h5V6h8v5h5V6h7v14q0 10-16 17Q4 30 4 20ZM4 17h32M12 17v7m16-7v7M7 24h26m-13 0v12',
    },
  },
];
export const shopSections = groups.map(({ title, color, paths }) => ({
  title,
  color,
  items: Object.entries(paths).map(([name, path]) => ({
    id: equipment.findIndex((item) => item.name === name),
    icon: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="${path}"/></svg>`,
  })),
}));
