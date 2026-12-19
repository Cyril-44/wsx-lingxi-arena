'use strict';
// 战斗世界用像素和秒作单位。模拟与画面分离，支持无界面的回归测试。
const WORLD = 2160,
  HALF = WORLD / 2,
  CENTER = { x: HALF, y: HALF };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const polar = (a, r) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
const offset = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
const closest = (p, objects, limit = Infinity) => {
  let found = null;
  for (const o of objects) {
    const d = distance(p, o);
    if (d < limit) {
      limit = d;
      found = o;
    }
  }
  return found;
};
const touchRect = (p, b, r) =>
  b.hp > 0 && Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.y - b.y) < b.h / 2 + r;
const timers = [
  'fury',
  'attack',
  'dash',
  'ghost',
  'boost',
  'rapid',
  'block',
  'root',
  'stun',
  'slow',
  'burn',
  'absorb',
  'over',
  'awake',
  'flash',
  'invis',
  'regenTime',
  'scan',
  'counter',
  'rapidAim',
  'reload',
  'trail',
  'cut',
  'wait',
];

// 同一玩法下，真人和 AI 使用完全相同的基础生命。
const baseHealth = (p, mode) => POWERS[p].health?.[mode] ?? 180;
function fighter(id, p, pos, mode) {
  let f = {
    ...pos,
    id,
    p,
    name: id ? 'AI·' + POWERS[p].name : '你',
    color: POWERS[p].color,
    angle: angle(pos, CENTER),
    hp: baseHealth(p, mode),
    max: baseHealth(p, mode),
    energy: 100,
    charge: 0,
    kills: 0,
    total: 0,
    dead: false,
    stock: 0,
    vx: 0,
    vy: 0,
    kx: 0,
    ky: 0,
    cd: [0, 0, 0],
    dmg: 1,
    cooling: 1,
    regen: 1,
    level: 0,
    think: 0.5 + Math.random(),
    direction: Math.random() > 0.5 ? 1 : -1,
    mx: 0,
    my: 0,
    aim: CENTER,
    nextShot: 0,
    nextSkill: 0,
    history: [],
    last: pos,
    stuck: 0,
    combo: 0,
  };
  for (const k of timers) f[k] = 0;
  return f;
}
class Battle {
  constructor(power, level, play = () => {}, cast = null, config = {}) {
    this.time = 0;
    this.level = level;
    this.ai = LEVELS[level];
    this.play = play;
    this.radius = 1500;
    this.rank = null;
    this.upgrade = false;
    this.blocks = [];
    this.items = [];
    this.shots = [];
    this.fields = [];
    this.fx = [];
    this.news = [];
    this.shake = 0;
    this.notice = '';
    this.noticeTime = 0;
    this.mode = config.mode || 'solo';
    this.size = config.size === 5 ? 5 : 3;
    this.online = !!config.online;
    this.teamGame = this.mode !== 'solo';
    this.score = [0, 0];
    this.winner = null;
    if (!this.teamGame) this.makeCity();
    this.castList = cast;
    const reserved = new Set([power, ...(config.seats || []).map((s) => s?.p)]);
    const defaults = cast ? cast.map((entry) => entry.p) : POWERS.slice(0, 18).map((_, i) => i);
    const roles = defaults.filter((i) => !reserved.has(i));
    // 联机 5v5 可能超过八个角色，补位时从未被选择的其他能力中抽取。
    const extras = POWERS.map((_, i) => i).filter((i) => !reserved.has(i) && !roles.includes(i));
    this.fighters = Array.from({ length: this.teamGame ? 2 * this.size : 8 }, (_, i) => {
      const pos = offset(CENTER, Math.PI / 2 + (i * Math.PI) / 4, i % 2 ? 648 * Math.SQRT2 : 648);
      const choice = config.seats?.[i];
      let ability = i ? choice?.p : power;
      if (ability == null) {
        const pool = roles.length ? roles : this.online ? extras : [...defaults];
        ability = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      }
      const p = fighter(i, ability, pos, this.mode);
      p.team = this.teamGame ? i % 2 : i;
      p.human = !i || !!choice;
      p.deaths = 0;
      if (cast?.some((entry) => entry.p === ability)) {
        p.profile = cast.find((entry) => entry.p === p.p);
        p.name = p.profile.alias || p.profile.ability;
        p.color = p.profile.color;
      }
      if (this.online) {
        p.name =
          (p.human ? 'P' + (i + 1) : 'AI') +
          '·' +
          (cast?.find((q) => q.p === ability)?.ability || POWERS[ability].name);
      }
      this.free(p);
      return p;
    });
    this.me = this.fighters[0];
    if (this.teamGame) this.initTeams();
  }
  // 队伍按席位交错排列。角色阵营固定，爆破每回合轮换攻守。
  initTeams() {
    this.round = (this.round || 0) + 1;
    this.attacking = (this.round - 1) % 2;
    this.blocks = [];
    this.fields = [];
    this.shots = [];
    this.fx = [];
    this.items = [];
    this.news = [];
    this.radius = 4000;
    this.pauseRound = 0;
    this.fastForward = false;
    this.noticeTime = 0;
    this.special = null;
    for (let f of this.fighters) this.revive(f, true);
    const cover = (x, y, w, h, type = 'building') => {
      const hp = type === 'box' ? 32 : 145;
      this.blocks.push({ x, y, w, h, type, hp, max: hp, style: this.blocks.length % 5, flash: 0 });
    };
    if (this.mode === 'bomb') {
      this.timer = 85;
      this.sites = [
        { x: 1390, y: 636, label: 'A' },
        { x: 1390, y: 1524, label: 'B' },
      ];
      this.bomb = { owner: this.attacking, site: -1, x: 0, y: 0 };
      for (const y of [636, 1524]) {
        for (const x of [690, 1130, 1670]) {
          cover(x, y - 184, 130, 116);
          cover(x, y + 184, 130, 116);
          cover(x + 99, y + 168, 50, 50, 'box');
        }
        this.drop({ x: 920, y }, 'energy');
      }
      for (const x of [620, 1050, 1490]) cover(x, HALF, 165, 180);
      this.drop({ x: 1280, y: HALF }, 'hp');
    } else {
      for (const y of [766, 1394]) {
        for (const x of [500, 920, 1240, 1660]) cover(x, y, 134, 100);
        for (const x of [720, 1440]) cover(x, y, 55, 55, 'box');
        this.drop({ x: HALF, y }, 'hp');
      }
      this.wave = 0;
      this.towers = [];
      this.minions = [];
      for (const team of [0, 1]) {
        for (const [x, hp, core] of [
          [742, 670, false],
          [431, 810, false],
          [145, 1150, true],
        ]) {
          this.towers.push({
            team,
            x: team ? WORLD - x : x,
            y: HALF,
            hp,
            max: hp,
            r: core ? 53 : 41,
            core,
            reload: 0,
          });
        }
      }
    }
  }
  revive(f, round = false) {
    const team = f.team,
      side = this.mode === 'bomb' ? team ^ this.attacking : team;
    const pos = { x: side ? WORLD - 254 : 254, y: HALF + (Math.floor(f.id / 2) - (this.size - 1) / 2) * 94 };
    const saved = {
      team,
      human: f.human,
      name: f.name,
      color: f.color,
      profile: f.profile,
      kills: f.kills,
      total: f.total,
      deaths: f.deaths || 0,
    };
    Object.assign(f, fighter(f.id, f.p, pos, this.mode), saved, {
      ghost: round ? 0 : 1.6,
      action: 0,
      interact: false,
      respawn: 0,
      shooting: false,
      sprint: false,
    });
  }
  endRound(team, reason) {
    if (this.pauseRound || this.winner != null) return;
    this.score[team]++;
    this.reason = reason;
    if (this.mode === 'tower' || this.score[team] === 2) {
      this.winner = team;
      this.rank = team === this.me.team ? 1 : 2;
    } else {
      this.pauseRound = 3.2;
      this.roundWinner = team;
    }
  }
  bombOrder(f) {
    const b = this.bomb;
    if (b.site >= 0) return b;
    if (b.owner == null) return b;
    if (f.team === this.attacking) {
      const carrier = this.fighters[b.owner];
      if (!carrier.human) return this.sites[this.round % 2 === 1 ? 0 : 1];
      return closest(carrier, this.sites);
    }
    const seen = this.fighters[b.owner];
    return distance(seen, closest(seen, this.sites)) < 400
      ? closest(seen, this.sites)
      : this.sites[Math.floor(f.id / 2) % 2];
  }
  bombAction(f) {
    if (!f || f.dead || this.mode !== 'bomb' || this.pauseRound) return null;
    const b = this.bomb;
    if (b.site >= 0)
      return f.team !== this.attacking && distance(f, b) <= 88 ? { duration: 3, name: '拆除' } : null;
    if (b.owner === f.id) {
      const site = this.sites.findIndex((p) => distance(f, p) <= 108);
      if (site !== -1) return { duration: 2, name: '安放', site };
    }
    return null;
  }
  tickBomb(dt) {
    this.timer = Math.max(0, this.timer - dt);
    const b = this.bomb,
      atk = this.attacking,
      def = 1 - atk;
    const alive = (team) => this.fighters.filter((f) => !f.dead && f.team === team);
    if (!alive(def).length) return this.endRound(atk, '守方全灭');
    if (b.site < 0 && !alive(atk).length) return this.endRound(def, '攻方全灭');
    if (!this.timer) return b.site >= 0 ? this.endRound(atk, '引爆成功') : this.endRound(def, '守住据点');
    if (b.owner != null) {
      const f = this.fighters[b.owner];
      b.x = f.x;
      b.y = f.y;
      if (f.dead) b.owner = null;
    }
    if (b.owner == null && b.site < 0) {
      const f = closest(b, alive(atk), 65);
      if (f) {
        b.owner = f.id;
        this.text(f, '已拾取装置', '#ffd678');
      }
    }
    for (const f of this.fighters) {
      const task = this.bombAction(f);
      if (!task || f.stun || !f.interact || Math.hypot(f.mx, f.my) > 0.12) {
        f.action = 0;
        continue;
      }
      f.action += dt;
      if (f.action < task.duration) continue;
      f.action = 0;
      if (b.site >= 0) return this.endRound(def, '拆除成功');
      Object.assign(b, this.sites[task.site], { site: task.site, owner: null });
      this.timer = 30;
      this.ring(b, '#ff656f', 130);
      this.play('start');
      break;
    }
  }
  front(team) {
    return this.towers.find((v) => v.team === team && v.hp > 0);
  }
  units(f) {
    return this.mode === 'tower'
      ? [...this.minions, ...this.towers].filter((u) => u.team !== f.team && u.hp > 0)
      : [];
  }
  autoAim(f) {
    const foe = closest(f, this.targets(f), 520);
    return foe || closest(f, this.units(f)) || closest(f, this.targets(f)) || CENTER;
  }
  damageUnit(u, amount, source) {
    if (!u.hp || u.team === source.team) return;
    if (!u.minion && this.front(u.team) !== u) return;
    // 没有兵线时塔的护甲大幅提高，远处的流弹不能无伤拆塔。
    if (!u.minion && !source.minion) {
      if (distance(source, u) > 490) return;
      const covered = this.minions.some((m) => m.team !== u.team && m.hp && distance(u, m) < 380);
      amount *= covered ? 0.88 : 0.18;
    }
    // 狂化的攻击加成也作用于兵线和建筑。
    amount *= (source.dmg || 1) * (source.fury ? 1.42 : 1);
    u.hp = Math.max(0, u.hp - amount);
    if (!u.hp) {
      this.effect('burst', u, u.team ? '#ff727c' : '#6cdafa', u.r * 2, 0.45);
      if (!u.minion) {
        this.play('kill');
        this.hint((u.team === this.me.team ? '我方' : '敌方') + (u.core ? '核心' : '防御塔') + '被摧毁');
        if (u.core) this.endRound(source.team, '摧毁核心');
      }
    }
  }
  turretHit(v, u, amount) {
    this.effect('line', u, u.team ? '#ff697d' : '#5cdbff', u.minion ? 2 : 6, 0.22, {
      to: { x: v.x, y: v.y },
    });
    if (v.minion || v.core !== undefined) this.damageUnit(v, amount, u);
    else if (!v.ghost) this.hit(v, null, amount * (v.block ? 0.36 : v.fury ? 0.64 : 1), 0, u);
  }
  tickTower(dt) {
    if (this.time >= 210) {
      const fronts = [this.front(0), this.front(1)].filter(Boolean).sort((a, b) => a.hp - b.hp);
      for (const u of fronts) {
        if (this.winner != null) return;
        // 核心至少保留一点生命，需要由选手或兵线完成最后一击。
        this.damageUnit(u, u.core ? Math.min(dt * 33, Math.max(0, u.hp - 1)) : dt * 33, {
          team: 1 - u.team,
          minion: true,
        });
      }
    }
    this.wave -= dt;
    if (this.wave <= 0) {
      this.wave = this.time >= 90 ? 7 : 9;
      const hp = Math.min(315, 105 + Math.floor(Math.max(0, this.time - 65) / 22) * 42);
      for (const team of [0, 1])
        for (const j of [-1, 0, 1]) {
          this.minions.push({
            x: team ? 1940 : 220,
            y: HALF + 56 * j,
            team,
            minion: true,
            r: 15,
            max: hp,
            hp,
            dmg: 1 + (hp - 105) / 210,
            reload: 0,
          });
        }
    }
    for (const f of this.fighters) {
      if (f.dead) {
        if ((f.respawn -= dt) <= 0) this.revive(f);
        continue;
      }
      if (distance(f, this.towers[2 + f.team * 3]) < 172) f.hp = Math.min(f.max, f.hp + dt * 28);
    }
    for (const u of [...this.towers, ...this.minions]) {
      if (!u.hp) continue;
      u.reload -= dt;
      const range = u.minion ? 144 : 362;
      const target =
        closest(
          u,
          this.minions.filter((v) => v.hp && v.team !== u.team),
          range,
        ) ||
        closest(
          u,
          this.fighters.filter((v) => !v.dead && v.team !== u.team && (!v.invis || distance(v, u) < 80)),
          range,
        ) ||
        (u.minion &&
          closest(
            u,
            this.towers.filter((v) => v.hp && v.team !== u.team),
            range,
          ));
      if (!target) {
        if (u.minion) u.x += (u.team ? -1 : 1) * dt * 91;
        continue;
      }
      if (u.reload <= 0) {
        u.reload = u.minion ? 0.95 : 0.83;
        this.turretHit(target, u, u.minion ? (target.core !== undefined ? 25 : 12) : 38);
      }
    }
    this.minions = this.minions.filter((v) => v.hp);
  }
  guide(f) {
    if (this.mode === 'bomb') {
      if (this.bomb.owner === f.id) return closest(f, this.sites);
      if (f.team !== this.attacking && this.bomb.site < 0) return closest(f, this.sites);
      return this.bombOrder(f);
    }
    if (this.mode === 'tower') return this.front(1 - f.team);
  }
  teamAI(f) {
    const target = this.mode === 'bomb' ? this.bombOrder(f) : this.guide(f);
    if (!target) return;
    const d = distance(f, target),
      foe = closest(f, this.targets(f), 410);
    let goal = target;
    const task = this.bombAction(f);
    f.interact = !!task;
    if (this.mode === 'tower') {
      const sign = f.team ? -1 : 1;
      const lane = HALF + (Math.floor(f.id / 2) - (this.size - 1) / 2) * 88;
      const escort = this.minions
        .filter((m) => m.team === f.team && m.hp)
        .sort((a, b) => sign * (b.x - a.x))[0];
      // 近战跟随兵线接敌，进塔前仍需己方小兵吸引火力。
      const melee = [4, 5, 10, 15, 20].includes(f.p);
      const covered = escort && distance(escort, target) < 358;
      let x = target.x - sign * (covered ? (melee ? 135 : 243) : 390);
      const rush = target.core && this.time >= 210;
      if (f.p === 20 && covered && !f.fury && !f.cd[2] && f.energy >= 40 && distance(f, target) < 180)
        this.cast(f, 2, target);
      if (!rush && escort && sign * (x - escort.x) > 0) x = escort.x - sign * (melee ? 12 : 75);
      if (melee && foe && distance(foe, target) > 370 && distance(f, foe) < 305) {
        x = foe.x - sign * 65;
      }
      goal = { x, y: melee && foe ? foe.y : lane };
      const u =
        distance(f, target) < 478 &&
        (rush || this.minions.some((m) => m.team === f.team && distance(m, target) < 358))
          ? target
          : closest(f, this.units(f), 510);
      if (u && (u === target || !foe || distance(f, foe) > 330)) {
        f.aim = u;
        f.angle = angle(f, u);
        f.shooting = true;
        if (this.time >= f.nextShot) this.botShot(f);
      }
    } else if (!task && d < 152 && foe && this.bomb.site < 0 && f.id !== this.bomb.owner) return;
    if (task || distance(f, goal) < (this.mode === 'bomb' ? 42 : 28)) {
      f.mx = f.my = 0;
      return;
    }
    const heading = angle(f, goal),
      speed = 0.65 + this.ai.rate * 0.24;
    f.mx = Math.cos(heading) * speed;
    f.my = Math.sin(heading) * speed;
    const block = this.blocks.find((b) => touchRect(offset(f, heading, 32), b, 17));
    if (block) {
      f.angle = angle(f, block);
      if (this.time >= f.nextShot) this.botShot(f);
    }
  }

  makeCity() {
    const add = (x, y, w, h, type, hp, style = 0) =>
      this.blocks.push({ x, y, w, h, type, hp, max: hp, style, flash: 0 });
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++) {
        const x = i * 432 + 216,
          y = j * 432 + 216,
          style = (i * 3 + j * 2) % 5;
        if (i === 2 && j === 2) continue;
        if ((i + j) % 2 === 0) {
          add(x - 53, y - 33, 146, 176, 'building', 120, style);
          add(x + 84, y + 62, 56, 56, 'box', 32);
          add(x + 85, y - 85, 58, 98, 'car', 54, style);
        } else {
          add(x + 38, y + 54, 166, 96, 'building', 105, style);
          add(x - 96, y - 58, 54, 54, 'box', 32);
          add(x - 96, y + 7, 54, 54, 'box', 32);
          add(x + 60, y - 86, 106, 54, 'car', 54, style);
        }
      }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const p = offset(CENTER, a, 235);
      add(p.x, p.y, 56, 56, 'box', 32);
      this.drop(offset(CENTER, a + Math.PI / 8, 550), i % 2 ? 'energy' : 'hp');
    }
    this.drop(CENTER, 'hp');
  }
  free(f) {
    // 从障碍内部沿最短轴推出，保留贴墙滑行。
    for (const b of this.blocks) {
      if (!touchRect(f, b, 17)) continue;
      let dx = f.x - b.x,
        dy = f.y - b.y,
        px = b.w / 2 + 17 - Math.abs(dx),
        py = b.h / 2 + 17 - Math.abs(dy);
      if (px < py) f.x += Math.sign(dx || 1) * px;
      else f.y += Math.sign(dy || 1) * py;
    }
    f.x = clamp(f.x, 20, WORLD - 20);
    f.y = clamp(f.y, 20, WORLD - 20);
  }
  drop(p, kind) {
    const obj = { x: p.x, y: p.y, kind };
    this.free(obj);
    this.items.push(obj);
  }
  visible(v, f) {
    return v.team === f.team || !v.invis || f.scan || distance(v, f) < 83;
  }
  targets(f) {
    return this.enemies(f).filter((v) => this.visible(v, f));
  }
  enemies(f) {
    return this.fighters.filter((o) => o.team !== f.team && !o.dead);
  }
  effect(type, p, color, r = 0, life = 0.34, extra = {}) {
    this.fx.push({ type, x: p.x, y: p.y, color, r, d: life, life, ...extra });
  }
  ring(p, color, r) {
    this.effect('ring', p, color, r);
  }
  text(p, msg, color = '#fff') {
    this.effect('text', p, color, 0, 0.73, { msg, dx: Math.random() * 24 - 12 });
  }
  hint(t, d = 1.25) {
    this.notice = t;
    this.noticeTime = d;
  }
  tremor(f, n) {
    if (distance(f, this.me) < 460) this.shake = Math.max(this.shake, n);
  }
  smash(b, amount, owner) {
    if (!b.hp) return;
    b.flash = 0.09;
    b.hp = Math.max(0, b.hp - amount);
    if (b.hp) return;
    this.effect('burst', b, '#c6ccff', b.w * 0.84, 0.45);
    this.tremor(b, 4);
    if (b.type === 'car') {
      this.ring(b, '#ff933f', 132);
      this.zone(owner, b, 132, 2, 'fire', 6);
    }
    if (b.type !== 'ice' && (b.type === 'box' || Math.random() < 0.42))
      this.drop(b, Math.random() < 0.54 ? 'hp' : 'energy');
  }
  heal(f, n) {
    const amount = Math.min(n, f.max - f.hp);
    if (amount > 0 && !f.dead) {
      f.hp += amount;
      if (amount > 3) this.text(f, '+' + Math.round(amount), '#79ffc2');
    }
  }
  hit(v, f, amount, knock = 0, from = f) {
    if (v.dead || (f && (v.team === f.team || v.ghost > 0))) return false;

    if (f) {
      amount *= 0.69 * f.dmg * (f.awake ? 1.26 : 1) * (!f.human && v.human ? this.ai.damage : 1);
      amount *= v.block ? 0.36 : v.fury ? 0.64 : 1;
      if (f.fury) amount *= 1.42;
      if (v.block && distance(v, f) < 160) {
        f.kx += Math.cos(angle(v, f)) * 280;
        f.ky += Math.sin(angle(v, f)) * 280;
      }
      if (knock) {
        let a = angle(from, v);
        v.kx += Math.cos(a) * knock;
        v.ky += Math.sin(a) * knock;
      }
      f.total += Math.min(amount, v.hp);
      f.charge = clamp(f.charge + amount * 0.27, 0, 100);
      if (v === this.me || f === this.me || amount > 8)
        this.text(v, Math.max(1, Math.round(amount)), v.id ? '#fff6b6' : '#ff8984');
    }
    v.hp = Math.max(0, v.hp - amount);
    v.flash = 0.085;
    v.charge = clamp(v.charge + amount * 0.18, 0, 100);
    if (v === this.me && amount >= 7) {
      this.tremor(v, 4);
      this.play('hit');
    }
    if (v.hp > 0) return true;
    v.dead = true;
    v.deaths++;
    v.respawn = 6;
    v.action = 0;
    v.rank = this.fighters.filter((o) => !o.dead).length + 1;
    this.effect('burst', v, v.color, 95, 0.5);
    this.ring(v, v.color, 100);
    this.drop(v, 'hp');
    this.news.unshift({
      time: this.time,
      label: (f ? f.name : from?.minion ? '兵线' : from ? '防御塔' : '风暴') + '  ×  ' + v.name,
      color: f ? f.color : '#f87d9b',
    });
    if (f) {
      f.kills++;
      f.charge = Math.min(100, f.charge + 12);
      if (!f.dead) this.heal(f, 16);
      if (f === this.me) {
        this.play('kill');
        this.hint('击败 ' + v.name + '  +16 生命');
      }
    }
    return true;
  }
  zone(f, p, r, life, type, dmg) {
    const colors = {
      mind: 18,
      web: 19,
      wind: 8,
      ice: 9,
      turret: 13,
      smoke: 15,
      shadow: 17,
      heavy: 0,
      gravity: 0,
      fire: 1,
      storm: 2,
      thorn: 3,
      void: 6,
    };
    const z = {
      x: p.x,
      y: p.y,
      r,
      d: life,
      life,
      type,
      dmg,
      f,
      tick: 0.1,
      color: this.castList?.find((o) => o.p === colors[type])?.color || POWERS[colors[type]].color,
    };
    this.fields.push(z);
    this.ring(p, z.color, r);
    return z;
  }
  blast(f, center, r, amount, force, color, smash = amount) {
    this.ring(center, color, r);
    this.tremor(center, 6);
    for (const v of this.enemies(f)) if (distance(center, v) < r + 15) this.hit(v, f, amount, force, center);
    for (const u of this.units(f)) if (distance(center, u) < r + u.r) this.damageUnit(u, amount, f);
    for (const b of this.blocks) if (b.hp && distance(center, b) < r + b.w * 0.4) this.smash(b, smash, f);
  }
  shoot(f, a, damage = 12, speed = 570, type = 'bolt', color = f.color) {
    const vel = polar(a, speed);
    this.shots.push({
      ...offset(f, a, 18),
      vx: vel.x,
      vy: vel.y,
      damage,
      f,
      type,
      color,
      life: 710 / speed,
      r: type === 'bolt' ? 6 : type === 'nova' ? 12 : 9,
    });
  }
  spend(f, cost) {
    if (f.energy < cost) {
      if (!f.over) {
        f.over = 2.4;
        this.text(f, '过载', '#ff6666');
        if (f === this.me) this.hint('体力不足 · 过载 2.4 秒');
      }
      return false;
    }
    f.energy -= cost;
    f.wait = 0.48;
    return true;
  }
  dodge(f, a) {
    if (f.dash || f.root || f.over || f.stun || !this.spend(f, 12)) return;
    f.dash = 2.1;
    f.ghost = 0.3;
    this.lunge(f, a, 120, 0, f.color);
  }
  lunge(f, a, length, damage, color, knock = 0) {
    if (f.root) return;
    const start = { x: f.x, y: f.y },
      victims = new Set();
    for (let t = 0; t < length; t += 9) {
      let next = offset(f, a, Math.min(9, length - t));
      const b = this.blocks.find((b) => touchRect(next, b, 16));
      if (b) {
        if (damage) this.smash(b, damage * 2, f);
        if (b.hp) break;
      }
      if (damage)
        for (const u of this.units(f))
          if (!victims.has(u) && distance(next, u) < u.r + 34) {
            victims.add(u);
            this.damageUnit(u, damage, f);
          }
      f.x = next.x;
      f.y = next.y;
      if (damage)
        for (let v of this.enemies(f))
          if (!victims.has(v) && distance(f, v) < 52) {
            victims.add(v);
            this.hit(v, f, damage, knock, start);
          }
    }
    this.free(f);
    f.ghost = 0.22;
    this.effect('line', start, color, 24, 0.28, { to: { x: f.x, y: f.y } });
    return start;
  }
  fire(f, a) {
    if (f.attack || f.dead || f.stun) return;
    f.attack = (f.rapid ? 0.145 : 0.3) * (f.awake ? 0.74 : 1);
    this.shoot(f, a, f.p === 5 ? 14 : 12);
    if (f === this.me) this.play('shot');
  }
  awaken(f) {
    if (f.charge < 100 || f.awake || f.dead || f.stun) return;
    f.charge = 0;
    f.awake = 8;
    f.energy = 100;
    f.over = 0;
    f.cd.fill(0);
    this.ring(f, '#eaff54', 150);
    this.text(f, '觉醒！', '#eaff54');
    if (f === this.me) this.play('start');
  }
  aimInfo(f, aim) {
    const a = angle(f, aim);
    return {
      a,
      point: offset(f, a, Math.min(435, distance(f, aim))),
      target: closest(
        aim,
        this.targets(f).filter((v) => distance(f, v) <= 600),
      ),
    };
  }
  cast(f, i, aim) {
    if (f.dead || f.cd[i] || f.stun || f.over) return false;
    const { target, point, a } = this.aimInfo(f, aim);
    let p = f.p;
    if (p === 7) {
      if (!target) {
        if (f === this.me) this.hint('复制需要靠近对手');
        return false;
      }
      p = target.p === 7 ? 0 : target.p;
    }
    const code = p * 3 + i,
      skill = POWERS[f.p].skills[i];
    if (f.root && [4, 7, 12, 15, 30, 45, 58].includes(code)) return false;
    if ([42, 44, 51, 52, 57].includes(code) && !target) {
      if (f === this.me) this.hint('请靠近可见的对手');
      return false;
    }
    const supply =
      code === 43 &&
      closest(
        aim,
        this.items.filter((o) => distance(o, f) < 700),
      );
    if (code === 43 && !supply) {
      if (f === this.me) this.hint('附近没有可交换的补给');
      return false;
    }
    if (!this.spend(f, skill[2] * (f.awake ? 0.65 : 1))) return false;
    f.cd[i] = skill[3] * f.cooling * (f.awake ? 0.65 : 1);

    const c = this.castList?.find((o) => o.p === p)?.color || POWERS[p].color;
    if (i === 2) f.ultTime = this.time;
    if (f.profile && i === 2 && f.id === 0) {
      this.special = { profile: f.profile, title: f.profile.ability, time: this.time };
    }
    if (f === this.me) this.play('skill');
    if (f.p === 7) {
      this.effect('line', f, c, 4, 0.2, { to: target });
      this.text(f, '复制 · ' + POWERS[p].skills[i][0], c);
    }
    switch (code) {
      case 0:
        this.zone(f, point, 126, 2, 'heavy', 6);
        break;
      case 1:
        this.blast(f, f, 192, 23, 860, c);
        f.boost = 2;
        break;
      case 2:
        this.zone(f, point, 186, 2.7, 'gravity', 5);
        break;
      case 3:
        this.shoot(f, a, 53, 770, 'nova', c);
        break;
      case 4: {
        const start = this.lunge(f, a, 206, 26, c);
        for (let j = 0; j <= 3; j++)
          this.zone(f, offset(start, a, (distance(f, start) * j) / 3), 53, 2, 'fire', 4);
        break;
      }
      case 5:
        this.zone(f, point, 159, 4, 'fire', 13);
        break;
      case 6: {
        let t = closest(
          aim,
          this.enemies(f).filter((v) => distance(f, v) < 410),
          142,
        );
        if (!t) {
          this.shoot(f, a, 24, 820, 'spark', c);
          break;
        }
        const struck = new Set();
        let prev = f;
        while (t && struck.size < 3) {
          this.effect('lightning', prev, c, 5, 0.27, { to: t });
          this.hit(t, f, 32 - struck.size * 4);
          struck.add(t);
          prev = t;
          t = closest(
            prev,
            this.enemies(f).filter((v) => !struck.has(v)),
            218,
          );
        }
        break;
      }
      case 7:
        this.lunge(f, a, Math.min(distance(f, aim), 220), 0, c);
        this.blast(f, f, 107, 21, 190, c);
        break;
      case 8:
        this.zone(f, point, 150, 3.3, 'storm', 11);
        break;
      case 9:
        this.shoot(f, a, 31, 680, 'seed', c);
        break;
      case 10:
        this.heal(f, 38);
        f.boost = 2.5;
        this.ring(f, c, 98);
        break;
      case 11:
        this.zone(f, point, 168, 4.2, 'thorn', 8);
        break;
      case 12:
        this.lunge(f, a, 255, 36, c, 230);
        f.ghost = 0.34;
        break;
      case 13:
        f.boost = f.rapid = 3.4;
        f.ghost = 0.28;
        this.ring(f, c, 97);
        break;
      case 14:
        f.combo = 5;
        f.ghost = 0.4;
        f.cut = 0;
        this.ring(f, c, 290);
        break;
      case 15:
        this.lunge(f, a, 155, 36, c, 910);
        this.blast(f, f, 74, 9, 270, c, 105);
        break;
      case 16:
        f.block = 3.4;
        this.blast(f, f, 129, 17, 460, c);
        break;
      case 17:
        this.blast(f, f, 233, 56, 810, c, 175);
        break;
      case 18:
        f.absorb = 1.95;
        this.ring(f, c, 114);
        break;
      case 19: {
        const n = 3 + f.stock;
        for (let j = 0; j < n; j++) this.shoot(f, a + (j - (n - 1) / 2) * 0.125, 14, 575, 'return', c);
        f.stock = 0;
        break;
      }
      case 20:
        this.zone(f, point, 176, 3, 'void', 5);
        break;
      case 24:
        this.shoot(f, a, 39, 800, 'gust', c);
        for (const b of this.shots)
          if (b.f.team !== f.team && distance(b, f) < 205) {
            const wind = polar(a, 720);
            b.vx += wind.x;
            b.vy += wind.y;
          }
        this.ring(f, c, 205);
        break;
      case 25:
        f.boost = 3;
        f.ghost = 0.58;
        this.ring(f, c, 102);
        break;
      case 26:
        this.zone(f, point, 164, 3.6, 'wind', 9);
        break;
      case 27:
        this.shoot(f, a, 38, 780, 'frost', c);
        break;
      case 28: {
        const o = offset(f, a, clamp(distance(f, point), 102, 284)),
          vertical = Math.abs(Math.cos(a)) > 0.707;
        const wall = {
          ...o,
          w: vertical ? 28 : 158,
          h: vertical ? 158 : 28,
          hp: 76,
          max: 76,
          flash: 0,
          type: 'ice',
          life: 5,
        };
        if (
          this.blocks.some((b) => touchRect(wall, b, Math.max(wall.w, wall.h) * 0.5)) ||
          this.fighters.some((v) => touchRect(v, wall, 19))
        ) {
          this.blast(f, f, 137, 19, 310, c);
          f.block = 2;
        } else this.blocks.push(wall);
        break;
      }
      case 29:
        this.zone(f, point, 154, 4, 'ice', 11);
        break;
      case 30:
        this.lunge(f, a, 170, 29, c, 500);
        f.block = 0.8;
        break;
      case 31:
        f.counter = 1.8;
        this.ring(f, c, 96);
        break;
      case 32:
        f.block = 3.4;
        this.blast(f, f, 205, 39, 820, c);
        break;
      case 33: {
        const t = target || aim,
          lead = distance(f, t) / 980;
        this.shoot(
          f,
          angle(f, { x: t.x + (t.vx || 0) * lead, y: t.y + (t.vy || 0) * lead }),
          37,
          980,
          'aim',
          c,
        );
        break;
      }
      case 34:
        f.scan = 6;
        f.ghost = 0.85;
        f.boost = 2;
        this.ring(f, c, 320);
        break;
      case 35:
        f.rapidAim = 4;
        f.scan = 5;
        f.reload = 0;
        this.ring(f, c, 155);
        break;
      case 36:
        this.shoot(f, a, 29, 710, 'leech', c);
        break;
      case 37:
        f.regenTime = 5;
        this.ring(f, c, 82);
        break;
      case 38:
        f.root = f.slow = f.burn = 0;
        this.heal(f, 55);
        this.blast(f, f, 165, 27, 300, c);
        break;
      case 39:
        for (let n = -2; n <= 2; n++) this.shoot(f, a + n * 0.145, 14, 670, 'pellet', c);
        break;
      case 40: {
        const turret = this.zone(f, point, 28, 5, 'turret', 0);
        this.free(turret);
        break;
      }
      case 41:
        this.blast(f, f, 200, 37, 250, c, 170);
        for (let j = 0; j < 24; j++) this.shoot(f, a + (j * Math.PI) / 12, 21, 585, 'pellet', c);
        break;
      case 42:
      case 43: {
        const t = code === 43 ? supply : target;
        this.effect('lightning', f, c, 6, 0.38, { to: { x: t.x, y: t.y } });
        [t.x, f.x] = [f.x, t.x];
        [t.y, f.y] = [f.y, t.y];
        if (code === 42) {
          this.hit(t, f, 25);
          t.slow = 1;
        }
        f.ghost = 0.33;
        this.ring(f, c, 82);
        break;
      }
      case 44:
        for (const v of this.enemies(f))
          if (distance(v, target) < 225) {
            this.effect('line', v, c, 8, 0.4, { to: point });
            const q = offset(point, angle(point, v), 38);
            v.x = q.x;
            v.y = q.y;
            this.free(v);
            v.root = 0.65;
          }
        this.blast(f, point, 152, 46, 240, c);
        break;
      case 45:
        this.lunge(f, a, 188, 27, c);
        f.invis = 1;
        break;
      case 46:
        f.boost = f.invis = 2.8;
        this.ring(f, c, 54);
        break;
      case 47:
        this.zone(f, point, 164, 3.6, 'smoke', 7);
        f.invis = 2;
        break;
      case 48:
      case 50: {
        const then = f.history[0];
        if (then) {
          this.effect('line', f, c, 14, 0.36, { to: then });
          f.x = then.x;
          f.y = then.y;
          this.free(f);
          this.heal(f, Math.max(0, then.hp - f.hp));
        }
        f.ghost = 0.5;
        f.root = 0;
        this.ring(f, c, 75);
        if (code === 50) {
          f.slow = f.cd[0] = f.cd[1] = 0;
          this.heal(f, 32);
          this.blast(f, f, 145, 24, 230, c);
        }
        break;
      }
      case 49:
        for (const v of this.enemies(f)) if (distance(v, point) < 148) v.stun = 0.86;
        this.blast(f, point, 150, 18, 0, c);
        break;
      case 51:
        target.root = 0.75;
        this.hit(target, f, 19);
        this.effect('line', f, c, 6, 0.33, { to: target });
        break;
      case 52: {
        const pos = offset(target, target.angle + Math.PI, 45);
        this.effect('line', f, c, 12, 0.25, { to: pos });
        f.x = pos.x;
        f.y = pos.y;
        this.free(f);
        f.ghost = 0.36;
        this.hit(target, f, 27);
        break;
      }
      case 54: {
        for (const b of this.shots)
          if (b.f.team !== f.team && distance(b, f) < 225) {
            const vel = polar(a, 660);
            b.vx = vel.x;
            b.vy = vel.y;
            b.f = f;
            b.color = c;
          }
        this.blast(f, f, 225, 26, 700, c);
        break;
      }
      case 55: {
        const item = closest(f, this.items, 370);
        if (!item) {
          this.heal(f, 16);
          this.text(f, '凝神', c);
        } else {
          this.effect('line', item, c, 4, 0.32, { to: f });
          item.x = f.x;
          item.y = f.y;
        }
        this.ring(f, c, 370);
        break;
      }
      case 56:
        this.zone(f, point, 148, 2.7, 'mind', 8);
        break;
      case 57: {
        this.effect('line', f, c, 4, 0.39, { to: target });
        if (this.hit(target, f, 25, -745, f)) target.slow = 0.9;
        break;
      }
      case 58: {
        const dest = offset(f, a, Math.min(242, distance(f, aim)));
        this.effect('line', f, c, 5, 0.4, { to: dest });
        this.lunge(f, a, distance(f, dest), 24, c);
        f.ghost = 0.35;
        f.boost = 1.35;
        break;
      }
      case 59:
        this.zone(f, point, 176, 3.4, 'web', 8);
        break;
      case 60:
        this.blast(f, f, 164, 38, 345, c, 80);
        break;
      case 61:
        f.block = 2.85;
        f.boost = 2.7;
        this.ring(f, c, 81);
        break;
      case 62:
        f.fury = 5.5;
        f.rapid = 2.1;
        this.blast(f, f, 180, 18, 240, c);
        break;
      case 53:
        this.zone(f, point, 158, 3, 'shadow', 6);
        break;
    }
    return true;
  }
  takeShot(f, b) {
    b.life = 0;
    if (f.stock < 6) {
      f.stock++;
      this.heal(f, 3);
    }
    this.effect('ring', b, '#fe96ef', 32, 0.2);
  }
  moveShots(dt) {
    for (const b of this.shots) {
      b.life -= dt;
      if (b.life <= 0) continue;
      let suspended = false;
      for (const z of this.fields) {
        if (distance(z, b) > z.r) continue;
        if (z.type === 'mind' && b.f.team !== z.f.team) {
          suspended = true;
          continue;
        }
        if (z.type === 'void' && b.f.team !== z.f.team) {
          this.takeShot(z.f, b);
          break;
        }
        if (z.type === 'gravity' && (z.f === b.f || b.f.team !== z.f.team)) {
          const pull = polar(angle(b, z), dt * 1430);
          b.vx += pull.x;
          b.vy += pull.y;
        }
      }
      if (b.life <= 0) continue;
      if (suspended) {
        b.life += dt;
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const catcher = this.fighters.find(
        (v) => !v.dead && v.team !== b.f.team && v.absorb && distance(b, v) < 100,
      );
      if (catcher) {
        this.takeShot(catcher, b);
        continue;
      }
      const reflector = this.fighters.find(
        (v) => !v.dead && v.team !== b.f.team && v.counter && distance(b, v) < 64,
      );
      if (reflector) {
        const vel = polar(angle(b, b.f), 650);
        b.f = reflector;
        b.color = reflector.color;
        b.vx = vel.x;
        b.vy = vel.y;
        this.ring(reflector, b.color, 60);
        continue;
      }
      const wall = this.blocks.find((o) => touchRect(b, o, b.r));
      const victim =
        !wall &&
        this.fighters.find((o) => !o.dead && b.f.team !== o.team && distance(o, b) < 19 + b.r && !o.ghost);
      const unit = !wall && !victim && this.units(b.f).find((u) => distance(u, b) < u.r + b.r);
      if (!wall && !victim && !unit && b.x > 0 && b.x < WORLD && b.y > 0 && b.y < WORLD) continue;
      b.life = 0;
      this.effect('burst', b, b.color, 25, 0.19);
      if (b.type === 'nova') {
        this.blast(b.f, b, 86, b.damage, 190, b.color);
        this.zone(b.f, b, 68, 1.5, 'fire', 4);
      } else if (wall) this.smash(wall, b.damage, b.f);
      else if (unit) this.damageUnit(unit, b.damage, b.f);
      else if (victim && this.hit(victim, b.f, b.damage)) {
        if (b.type === 'seed') victim.root = 1.25;
        if (b.type === 'leech') this.heal(b.f, 13);
        if (b.type === 'gust') {
          victim.kx = b.vx * 1.2;
          victim.ky = b.vy * 1.2;
        }
        if (b.type === 'frost') {
          victim.stun = 0.62;
          victim.slow = 1.15;
        }
        if (b.type === 'spark') victim.stun = 0.27;
      }
    }
    this.shots = this.shots.filter((b) => b.life > 0);
  }
  tickZones(dt) {
    for (const z of this.fields) {
      z.life -= dt;
      z.tick -= dt;
      if (z.life <= 0) continue;
      if (z.type === 'gravity' || z.type === 'wind') {
        for (const v of this.enemies(z.f))
          if (distance(z, v) < z.r && distance(z, v) > 6) {
            const force = polar(angle(v, z), dt * 1630);
            v.kx += force.x;
            v.ky += force.y;
          }
      }
      if (z.tick > 0) continue;
      z.tick = z.type === 'storm' ? 0.63 : 0.43;
      if (z.type === 'turret') {
        const t = closest(z, this.targets(z.f), 320);
        if (t) {
          this.effect('line', z, z.color, 3, 0.18, { to: t });
          this.hit(t, z.f, 6);
        }
        continue;
      }
      if (
        z.type === 'wind' &&
        !z.lit &&
        this.fields.some((o) => o.type === 'fire' && distance(z, o) < z.r + o.r)
      ) {
        z.lit = true;
        z.dmg = 11;
        z.color = '#ff8356';
        this.text(z, '火龙卷！', z.color);
      }
      if (z.type === 'fire' || z.lit) {
        for (const bush of this.fields)
          if (bush.life > 0 && bush.type === 'thorn' && distance(bush, z) < z.r + bush.r) {
            bush.life = 0;
            this.blast(z.f, bush, bush.r, 18, 80, '#ff8844');
            this.text(bush, '引燃！', '#ff9c47');
          }
      }
      let drained = false;
      for (const v of this.enemies(z.f)) {
        if (distance(z, v) > z.r + 10 || v.ghost) continue;
        if (z.type === 'heavy' || z.type === 'thorn') v.slow = 0.56;
        if (z.type === 'mind') v.stun = 0.25;
        if (z.type === 'web') v.root = 0.3;
        if (z.type === 'shadow') v.root = 0.32;
        if (z.type === 'ice') {
          if (v.p === 4) v.boost = 0.8;
          else {
            v.slow = 0.65;
            if (Math.floor(z.life * 2) % 3 === 0) v.stun = 0.24;
          }
        }
        if (z.type === 'fire') {
          if (v.burn) continue;
          v.burn = 0.32;
        }
        if (z.type === 'storm') {
          this.effect('lightning', { x: v.x + 38, y: v.y - 170 }, z.color, 5, 0.25, { to: v });
          v.stun = 0.19;
        }
        if (z.type === 'void' && !drained) {
          this.heal(z.f, 2);
          drained = true;
        }
        this.hit(v, z.f, z.dmg);
      }
      for (const u of this.units(z.f)) if (distance(z, u) < z.r + u.r) this.damageUnit(u, z.dmg * 0.8, z.f);
      for (const b of this.blocks) if (b.hp && distance(z, b) < z.r + b.w * 0.32) this.smash(b, z.dmg, z.f);
    }
    this.fields = this.fields.filter((z) => z.life > 0);
  }
  // AI 仅在决策时采样目标位置。难度改变瞄准误差、提前量与应对危险的频率。
  decide(f, dt) {
    const a = this.ai;
    f.think -= dt;
    if (f.think > 0) {
      if (f.shooting && this.time > f.nextShot) this.botShot(f);
      return;
    }
    f.think = a.think * (0.75 + Math.random() * 0.45);
    const v = closest(f, this.targets(f));
    if (!v) {
      f.shooting = false;
      f.mx = (HALF - f.x) / WORLD;
      f.my = (HALF - f.y) / WORLD;
      return;
    }
    const d = distance(f, v),
      dir = angle(f, v),
      error = a.error * Math.min(1, 0.32 + d / 340);
    const moving = polar(Math.random() * Math.PI * 2, error * Math.sqrt(Math.random()));
    f.aim = { x: v.x + moving.x + (v.vx * a.lead * d) / 570, y: v.y + moving.y + (v.vy * a.lead * d) / 570 };
    f.angle = angle(f, f.aim);
    const urgent = distance(f, CENTER) > this.radius - 75;
    const loot = closest(
      f,
      this.items.filter(
        (p) => (p.kind === 'hp' ? f.hp < f.max - 25 : f.energy < 55) && distance(p, CENTER) < this.radius,
      ),
      a.loot,
    );
    if (Math.random() < 0.16) f.direction *= -1;
    const ideal = f.p === 4 ? 140 : [5, 20].includes(f.p) ? 115 : [10, 15].includes(f.p) ? 74 : 255;
    let heading = dir;
    if (d < ideal - 54) heading = dir + Math.PI * 0.81 * f.direction;
    else if (d < ideal + 72) heading = dir + (Math.PI / 2) * f.direction;
    else if (d > 610) heading = angle(f, CENTER) + f.direction * 0.31;
    if (loot) heading = angle(f, loot);
    const hazard = this.fields.find((z) => z.f.team !== f.team && distance(f, z) < z.r + 20);
    if (hazard && Math.random() < a.dodge + 0.13) heading = angle(hazard, f);
    if (urgent) heading = angle(f, CENTER);
    f.stuck = distance(f, f.last) < 8 ? f.stuck + 1 : 0;
    f.last = { x: f.x, y: f.y };
    const ahead = offset(f, heading, 42);
    const obstacle = this.blocks.find((b) => touchRect(ahead, b, 20));
    f.shooting = d < 590;
    if (obstacle) {
      if (urgent || f.stuck || d > 410) {
        f.angle = angle(f, obstacle);
        f.shooting = true;
      }
      heading += f.direction * 1.22;
    }
    const speed = 0.66 + 0.25 * a.rate;
    f.mx = Math.cos(heading) * speed;
    f.my = Math.sin(heading) * speed;
    if (f.charge >= 100 && d < 410) this.awaken(f);
    if (f.shooting && this.time >= f.nextShot) this.botShot(f);
    if (!f.dash && f.energy > 29 && Math.random() < a.dodge) {
      const incoming = this.shots.find(
        (b) => b.f.team !== f.team && distance(f, b) < 168 && (f.x - b.x) * b.vx + (f.y - b.y) * b.vy > 0,
      );
      if (hazard || incoming)
        this.dodge(f, hazard ? heading : Math.atan2(incoming.vy, incoming.vx) + (f.direction * Math.PI) / 2);
    }
    if (
      this.mode === 'tower' &&
      [4, 5, 20].includes(f.p) &&
      d > 220 &&
      !f.cd[0] &&
      f.energy >= 16 &&
      !f.over &&
      this.time >= f.nextSkill
    ) {
      const unit = closest(f, this.units(f), f.p === 4 ? 245 : 160);
      if (unit && this.cast(f, 0, unit)) {
        f.nextSkill = this.time + 1 / a.rate;
        return;
      }
    }
    if (this.time < f.nextSkill || f.energy < 18 || d > 480) return;
    const order = [2, 0, 1];
    if (Math.random() > 0.55) order.reverse();
    for (const i of order) {
      const ranges = [
        [460, 170, 460],
        [470, 215, 440],
        [425, 260, 445],
        [445, 480, 440],
        [247, 470, 282],
        [170, 185, 237],
        [410, 410, 450],
        [445, 250, 435],
        [450, 360, 430],
        [420, 300, 430],
        [160, 400, 200],
        [465, 340, 425],
        [460, 460, 250],
        [390, 440, 245],
        [440, 320, 420],
        [186, 410, 410],
        [310, 425, 320],
        [430, 380, 420],
        [225, 370, 440],
        [420, 330, 425],
        [163, 335, 210],
      ];
      if (d > ranges[f.p][i] || f.cd[i] || f.energy < POWERS[f.p].skills[i][2]) continue;
      if (((f.p === 3 && i === 1) || (f.p === 12 && i > 0) || (f.p === 16 && i !== 1)) && f.hp > f.max - 19)
        continue;
      if (this.cast(f, i, f.aim)) {
        f.nextSkill = this.time + (1 + Math.random() * 0.75) / a.rate;
        break;
      }
    }
  }
  botShot(f) {
    this.fire(f, f.angle);
    f.nextShot = this.time + (f.rapid ? 0.16 : 0.34) / this.ai.rate;
  }
  walk(f, dt) {
    if (f.p === 16 || f.p === 7) {
      const last = f.history[f.history.length - 1];
      if (!last || this.time - last.time > 0.09)
        f.history.push({ time: this.time, x: f.x, y: f.y, hp: f.hp });
      while (f.history[0] && this.time - f.history[0].time > 3) f.history.shift();
    }
    if (f.regenTime) this.heal(f, dt * 9);
    if (f.rapidAim && !f.reload) {
      const victim = closest(f, this.targets(f), 520);
      if (victim) {
        this.shoot(f, angle(f, victim), 13, 820, 'aim', '#fcd18a');
        f.reload = 0.38;
      }
    }
    if (f.combo && !f.cut) {
      const v = closest(f, this.enemies(f), 300);
      if (v) {
        this.effect('line', f, '#60e6ff', 11, 0.2, { to: v });
        this.hit(v, f, 12);
        const next = closest(
          f,
          this.enemies(f).filter((o) => o !== v),
          300,
        );
        if (next) {
          this.effect('line', f, '#60e6ff', 7, 0.15, { to: next });
          this.hit(next, f, 9);
        }
        f.combo--;
        f.cut = 0.15;
      } else f.combo = 0;
    }
    let speed =
      198 * (f.p === 4 ? 1.16 : 1) * (f.boost ? 1.55 : 1) * (f.slow ? 0.43 : 1) * (f.awake ? 1.18 : 1);
    if (f.root || f.stun) speed = 0;
    if (f.sprint && f.energy > 2 && !f.over && speed && (f.mx || f.my)) {
      f.energy -= dt * 14;
      speed *= 1.42;
      f.wait = 0.38;
    }
    f.vx = f.mx * speed;
    f.vy = f.my * speed;
    f.x += (f.vx + f.kx) * dt;
    f.y += (f.vy + f.ky) * dt;
    f.kx *= Math.exp(-6 * dt);
    f.ky *= Math.exp(-6 * dt);
    this.free(f);
    if ((f.boost || f.sprint || f.awake) && !f.trail) {
      this.effect('ring', f, f.color, 24, 0.23);
      f.trail = 0.1;
    }
    for (let j = this.items.length - 1; j >= 0; j--) {
      const item = this.items[j];
      if (distance(f, item) > 40) continue;
      if (item.kind === 'hp') {
        if (f.hp >= f.max) continue;
        this.heal(f, 36);
      } else {
        if (f.energy > 95 && f.charge > 92) continue;
        f.charge = Math.min(100, f.charge + 12);
        f.energy = Math.min(100, f.energy + 45);
        this.text(f, '补给', '#76d7ff');
      }
      this.items.splice(j, 1);
      if (!f.id) this.play('item');
    }
    if (distance(f, CENTER) > this.radius) this.hit(f, null, dt * (this.time > 175 ? 38 : 11));
  }
  evolve(f, i) {
    if (i === 0) f.dmg *= 1.16;
    if (i === 1) {
      f.max += 35;
      this.heal(f, 60);
    }
    if (i === 2) {
      f.cooling *= 0.82;
      f.regen *= 1.3;
    }
    f.level++;
    if (f === this.me) {
      this.upgrade = false;
      this.hint('进化成功 · ' + UPGRADES[i].name);
    }
  }
  control(f, input) {
    let { mx = 0, my = 0, attack = false, aim, keys = [], sprint = false } = input;
    let length = Math.max(1, Math.hypot(mx, my));
    f.mx = mx / length;
    f.my = my / length;
    f.sprint = sprint;
    f.interact = !!input.interact;
    f.aim = aim || this.autoAim(f);
    f.angle = angle(f, f.aim);
    if (attack) this.fire(f, f.angle);
    for (const key of keys) {
      if (key === ' ') this.dodge(f, mx || my ? Math.atan2(my, mx) : f.angle);
      if (key === 't') this.awaken(f);
      const index = ['q', 'e', 'r'].indexOf(key);
      if (index !== -1) this.cast(f, index, input.casts?.[key] || f.aim);
    }
  }
  step(dt, input = {}, remote = {}) {
    this.tick(dt, input, remote);
    // 真人全部出局后分帧模拟 AI 残局，保留拆弹、缩圈与最终排名。
    if (this.rank || this.pauseRound || this.mode === 'tower' || this.upgrade) return;
    if (!this.me.dead || this.fighters.some((f) => f.human && !f.dead) || !this.fighters.some((f) => f.human))
      return;
    this.fastForward = true;
    for (let i = 0; i < 90 && !this.rank && !this.pauseRound; i++) this.tick(1 / 30, {}, {});
  }
  tick(dt, input, remote) {
    if (this.rank || this.upgrade) return;
    if (this.pauseRound > 0) {
      this.pauseRound -= dt;
      if (this.pauseRound <= 0) this.initTeams();
      return;
    }
    this.time += dt;
    if (!this.teamGame) this.radius = clamp(1500 - (this.time - 20) * 8.7, 0, 1500);
    this.shake = Math.max(0, this.shake - 38 * dt);
    this.noticeTime -= dt;
    this.blocks = this.blocks.filter((b) => b.type !== 'ice' || ((b.life -= dt) > 0 && b.hp));
    for (const b of this.blocks) b.flash = Math.max(0, b.flash - dt);
    for (const e of this.fx) e.life -= dt;
    this.fx = this.fx.filter((e) => e.life > 0);
    this.news = this.news.filter((n) => this.time - n.time < 4).slice(0, 3);
    for (const f of this.fighters) {
      if (f.dead) continue;
      for (const k of timers) f[k] = Math.max(0, f[k] - dt);
      for (let i = 0; i < 3; i++) f.cd[i] = Math.max(0, f.cd[i] - dt);
      if (!f.wait) f.energy = Math.min(100, f.energy + dt * 10 * f.regen);
      if (!f.awake) f.charge = Math.min(100, f.charge + dt * 0.95);
      if (f.human) this.control(f, f.id ? remote[f.id] || {} : input);
      else {
        this.decide(f, dt);
        if (this.teamGame) this.teamAI(f);
      }
      if (f.dead) continue;
      this.walk(f, dt);
    }
    this.tickZones(dt);
    this.moveShots(dt);
    if (this.mode === 'bomb') return this.tickBomb(dt);
    if (this.mode === 'tower') return this.tickTower(dt);
    if (this.online) {
      const lives = this.fighters.filter((f) => !f.dead);
      if (lives.length <= 1) {
        if (lives.length) lives[0].rank = 1;
        this.rank = this.me.rank || 1;
        this.winner = lives[0]?.id ?? -1;
      }
    } else if (this.me.dead) {
      this.rank = this.me.rank;
      return;
    }
    if (!this.online && this.enemies(this.me).length === 0) {
      this.rank = 1;
      return;
    }
    for (const f of this.fighters) {
      if (!f.dead && f.level < 2 && f.total + this.time * 2 >= [130, 370][f.level]) {
        if (f.id || this.online) this.evolve(f, Math.floor(Math.random() * 3));
        else this.upgrade = true;
      }
    }
  }
}
if (typeof module !== 'undefined') module.exports = { Battle, distance, CENTER };
