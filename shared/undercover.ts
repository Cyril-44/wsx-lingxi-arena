import * as sim from './simulation/math.ts';
import { tryCombatSkill } from './bot-combat.ts';
import type { Battle, Point, Fighter, Entity } from './battle.ts';
import { clearPack } from './beasts.ts';
import { CHARLOTTE, basicRange, basicInterval } from './powers.ts';
import { dismiss, UDON } from './doubles.ts';
import type { Input } from './protocol.ts';
// 服务端维护 secret，向每个席位单独发送 brief。caseFile 只含全场公开的信息。
const undercover = (() => {
  const skills = ['偷梁换柱', '信号干扰', '断电', '伪造证据', '封锁', '虚假警报'];
  // 按开局人数固定，倒地、退房和投票不改变本局规则。调包由整队共用，其余破坏独立计时。
  const rooms: Record<number, { spies: number; real: number; fake: number; swap: number }> = {
    5: { spies: 1, real: 5, fake: 2, swap: 37 },
    6: { spies: 1, real: 5, fake: 2, swap: 30 },
    7: { spies: 2, real: 5, fake: 3, swap: 48 },
    8: { spies: 2, real: 5, fake: 3, swap: 43 },
    9: { spies: 2, real: 5, fake: 3, swap: 43 },
    10: { spies: 3, real: 4, fake: 3, swap: 44 },
  };
  const sizes = Object.keys(rooms).map(Number);
  const delays = [0, 45, 50, 42, 35, 50];
  const soloAttack = 15,
    soloDefense = 10;
  const events = ['全城停电', '紧急快递', '能力失控', '身份调查', '神秘入侵'];
  const dist = (a: Point, b: Point) => sim.hypot(a.x - b.x, a.y - b.y);
  const choose = <T>(b:Battle, a: T[]): T => a[Math.floor(b.rng.next() * a.length)];
  const spot = (p: Point) => ({ x: p.x, y: p.y });
  const tag = (id: number) => 'P' + (id + 1);
  const alive = (b: Battle) => b.fighters.filter((f: Fighter) => !f.dead);
  const spy = (b: Battle, id: number) => b.secret!.spies.includes(id);
  function combatScale(b: Battle, attacker: Fighter, victim: Fighter) {
    if (b.secret?.spies.length !== 1 || attacker.id === victim.id) return 1;
    if (spy(b, attacker.id)) return 1 + soloAttack / 100;
    if (spy(b, victim.id)) return 1 - soloDefense / 100;
    return 1;
  }
  function note(b: Battle, msg: string) {
    const c = b.caseFile!;
    c.feed.unshift(msg);
    c.feed.length = Math.min(c.feed.length, 6);
    c.last = b.time;
  }
  function log(b: Battle, msg: string) {
    b.secret!.log.push(Math.floor(b.time) + '秒　' + msg);
  }
  function tell(b: Battle, id: number, text: string) {
    b.secret!.tips[id] = { text, until: b.time + 6 };
  }
  function brief(b: Battle, id: number) {
    if (!b.secret) return b.personal;
    const s = b.secret!,
      agent = spy(b, id);
    return {
      agent,
      partners: agent || b.rank ? s.spies : [],
      cds: agent ? s.cds[id] : [],
      tip: s.tips[id],
      vote: s.votes[id],
      intel: s.intel[id],
      altered: agent && s.fake,
      log: b.rank ? s.log : undefined,
    };
  }
  function sites(map: number, stations: Point[], center: Point) {
    const nodes = stations.map(spot);
    for (let i = 0; i < 4; i++) {
      const a = ((i * 2 + 1) * Math.PI) / 4 + ((map % 3) - 1) * 0.16;
      nodes.push({ x: Math.round(center.x + 1370 * sim.cos(a)), y: Math.round(center.y + 1370 * sim.sin(a)) });
    }
    return nodes;
  }
  function init(b: Battle, center: Point, client: boolean) {
    const n = b.fighters.length,
      nodes = sites(b.map, b.stations, center);
    const meeting = spot(center);
    const spawn = b.fighters.map((_, i) => {
      const a = (i / n) * 2 * Math.PI + b.map * 0.4;
      return { x: Math.round(center.x + 820 * sim.cos(a)), y: Math.round(center.y + 820 * sim.sin(a)) };
    });
    // 清出站点周围的可走区域，保留原地图街巷和掩体。
    b.blocks = b.blocks.filter(
      (o) =>
        ![...nodes, meeting, ...spawn].some(
          (p) => Math.abs(o.x - p.x) < o.w / 2 + 115 && Math.abs(o.y - p.y) < o.h / 2 + 115,
        ),
    );
    b.fighters.forEach((f, i) =>
      Object.assign(f, spawn[i], { name: tag(i) + '·' + (f.profile?.ability || f.name.replace(/^.*·/, '')) }),
    );
    b.delivery.done = true;
    b.storyEnabled = false;
    b.timer = 720;
    b.radius = 4000;
    b.caseFile = {
      nodes,
      meeting,
      serial: 0,
      down: {},
      bodies: [],
      feed: [],
      last: 0,
      lock: 0,
      jam: 0,
      black: 0,
      event: '',
      until: 0,
      next: 48,
      alert: null,
      poll: null,
      called: [],
      monsters: [],
      progress: Array(n).fill(0),
    };
    if (client) return;
    const ids = b.fighters.map((f) => f.id),
      spies = [];
    while (spies.length < rooms[n].spies)
      spies.push(ids.splice(Math.floor(b.rng.next() * ids.length), 1)[0]);
    b.secret = {
      spies,
      cds: b.fighters.map(() => skills.map(() => 0)),
      tips: {},
      votes: {},
      intel: {},
      investigated: {},
      log: [],
      suspicion: Array(n).fill(0),
      release: {},
      anger: {},
      think: {},
      nextAttack: {},
      nextTrick: {},
      nextShoot: {},
      held: {},
      scanned: [],
    };
    parcel(b);
    note(b, '中央紫色站可验货、开会');
  }
  function parcel(b: Battle) {
    const c = b.caseFile!;
    const from = choose<Point>(b, c.nodes.filter((p: Point) => p !== c.to && (!c.to || dist(p, c.to) > 600)));
    c.to = choose<Point>(b, c.nodes.filter((p: Point) => dist(p, from) > 1650));
    c.pack = { ...spot(from), owner: null, checked: false };
    c.serial++;
    b.secret!.fake = false;
  }
  function end(b: Battle, side: number, reason: string) {
    b.winner = side;
    b.reason = reason;
    for (const f of b.fighters) f.rank = Number(spy(b, f.id)) === side ? 1 : 2;
    b.rank = b.me.rank;
    log(b, reason);
  }
  function check(b: Battle) {
    if (b.rank) return;
    const c = b.caseFile!;
    const rules = rooms[b.size];
    if (b.score[0] >= rules.real) return end(b, 0, '真件全部送达');
    if (b.score[1] >= rules.fake) return end(b, 1, rules.fake + ' 件假件流入目的地');
    if (b.timer <= 0) return end(b, 1, '配送超时');
    const live = alive(b),
      agents = live.filter((f) => spy(b, f.id)).length;
    if (!live.length && Object.keys(c.down).length) return;
    const left = b.fighters.filter((f) => !f.dead || c.down[f.id]);
    const undercoverLeft = left.filter((f) => spy(b, f.id)).length;
    if (!undercoverLeft) end(b, 0, '卧底已全部出局');
    else if (agents && agents >= left.length - undercoverLeft) end(b, 1, '卧底人数追平快递员');
  }
  function monitored(b: Battle, p: Point) {
    return b.caseFile!.black <= b.time && dist(p, b.caseFile!.meeting) < 350;
  }
  function hit(b: Battle, v: Fighter, f: Fighter | null) {
    if (!f || f.id == null || v.id === f.id) return;
    const s = b.secret!;
    if (v.hp < v.max * 0.8) s.anger[v.id] = { id: f.id, until: b.time + 3 };
    if (monitored(b, v) && b.time >= (s.camera || 0)) {
      s.camera = b.time + 4;
      note(b, '监控 · ' + tag(f.id) + ' 攻击了 ' + tag(v.id));
      s.suspicion[f.id] += 0.6;
    }
  }
  function down(b: Battle, v: Fighter, f: Fighter | null) {
    const c = b.caseFile!;
    dismiss(b, v);
    clearPack(b, v);
    v.dead = true;
    v.interact = false;
    v.windup = null;
    v.hp = 0;
    c.down[v.id] = { until: b.time + 15, ...spot(v) };
    b.secret!.held[v.id] = null;
    c.progress[v.id] = 0;
    if (c.pack.owner === v.id) Object.assign(c.pack, spot(v), { owner: null });
    const by = f?.id != null ? tag(f.id) : '野怪';
    const seen =
      f &&
      (monitored(b, v) ||
        alive(b).some((o) => o !== f && dist(o, v) < 360 && b.visible(v, o) && b.clearLine(o, v)));
    if (seen) b.secret!.suspicion[f.id] += 3;
    note(b, (seen ? '目击 · ' + by + ' 击倒了 ' : '') + tag(v.id) + (seen ? '' : ' 倒地') + ' · 15 秒内可救援');
    log(b, by + ' 击倒 ' + tag(v.id));
    if (f) f.kills++;
  }
  function eliminate(b: Battle, f: Fighter, vote = false) {
    const c = b.caseFile!;
    delete c.down[f.id];
    dismiss(b, f);
    clearPack(b, f);
    f.dead = true;
    f.hp = 0;
    f.deaths++;
    f.eliminatedAt = b.time;
    if (c.pack.owner === f.id) Object.assign(c.pack, spot(f), { owner: null });
    if (!vote) c.bodies.push({ ...spot(f), id: f.id });
    const msg = tag(f.id) + (vote ? ' 被投票驱逐' : ' 未能获救');
    note(b, msg);
    log(b, msg);
  }
  function task(b: Battle, f: Fighter): [string, number, number?] | null {
    const c = b.caseFile!,
      q = c.pack;
    if (!q || f.owner != null || f.dead || c.poll) return null;
    const near = (p: Point, r = 105) => dist(f, p) < r && b.clearLine(f, p);
    for (const [id, p] of Object.entries<Point & { until: number }>(c.down))
      if (near(p)) return ['救援 ' + tag(+id), 2, +id];
    if (q.owner == null && near(q)) return ['取件', 0.55];
    if (q.owner === f.id && near(c.to)) return ['交付', 1];
    if (q.owner === f.id && !q.checked && near(c.meeting, 160)) return ['验货', 1.2];
    if (c.event === '身份调查' && near(c.meeting, 160)) return ['调查', 1];
    if (b.time >= c.lock) {
      const body = c.bodies.find((p: Point) => near(p));
      if (body) return ['报告遗体', 0.7, body.id];
      if (near(c.meeting, 160) && !c.called.includes(f.id)) return ['紧急会议', 1];
    }
    return null;
  }
  function meet(b: Battle, f: Fighter, report: number | undefined) {
    const c = b.caseFile!,
      s = b.secret!;
    if (report != null) c.bodies = c.bodies.filter((o: Entity) => o.id !== report);
    else c.called.push(f.id);
    c.poll = { by: f.id, report: report ?? null, left: 45, phase: 'talk', ready: [], count: 0 };
    s.votes = {};
    s.held = {};
    c.progress.fill(0);
    log(b, tag(f.id) + ' 召集会议');
  }
  // 只用本人调查结果、亲历攻击和公开线索判断。卧底知道同伴，快递员不读身份表。
  function evidence(b: Battle, me: Fighter, other: Fighter) {
    const s = b.secret!;
    const known = s.investigated[me.id]?.[other.id];
    if (known !== undefined) return known ? 10 : -10;
    const danger = s.anger[me.id];
    return s.suspicion[other.id] + (danger?.id === other.id && danger.until > b.time ? 1.6 : 0);
  }
  function meetingStep(b: Battle, dt: number, input: Partial<Input>, remote: Record<number, Partial<Input>>) {
    const c = b.caseFile!,
      s = b.secret!,
      m = c.poll,
      players = alive(b);
    m.left -= dt;
    for (const f of players) {
      const keys = (f.id ? remote[f.id] : input)?.keys || [];
      if (m.phase === 'talk') {
        if (f.human && keys.includes('skipTalk') && !m.ready.includes(f.id)) m.ready.push(f.id);
      } else if (s.votes[f.id] == null) {
        if (!f.human && m.left < 12) {
          const suspects = players.filter((o) => o !== f && (!spy(b, f.id) || !spy(b, o.id)));
          suspects.sort((a, d) => evidence(b, f, d) - evidence(b, f, a) || d.kills - a.kills);
          const pick = suspects[0];
          s.votes[f.id] = pick && (spy(b, f.id) || evidence(b, f, pick) >= 1.5) ? pick.id : -1;
        } else if (f.human) {
          const key = keys.find((k) => /^vote[0-9]$|^abstain$/.test(k));
          if (key === 'abstain') s.votes[f.id] = -1;
          else if (key && players.some((o) => o.id === +key[4] && o !== f)) s.votes[f.id] = +key[4];
        }
      }
    }
    if (m.phase === 'talk') {
      if (m.left <= 0 || players.every((f) => !f.human || m.ready.includes(f.id)))
        Object.assign(m, { phase: 'vote', left: 15 });
      return;
    }
    m.count = Object.keys(s.votes).length;
    if (m.left > 0 && m.count < players.length) return;
    const tally: Record<string, number> = {};
    for (const id of Object.values<number>(s.votes)) tally[id] = (tally[id] || 0) + 1;
    const top = Object.keys(tally).sort((a, d) => tally[d] - tally[a]);
    if (+top[0] >= 0 && tally[top[0]] !== tally[top[1]]) eliminate(b, b.fighters[+top[0]], true);
    else note(b, '会议结束 · 无人被驱逐');
    c.poll = null;
    c.lock = b.time + 30;
    s.votes = {};
    s.suspicion = s.suspicion.map((n: number) => n * 0.4);
    check(b);
  }
  function interact(b: Battle, f: Fighter, dt: number) {
    const s = b.secret!,
      c = b.caseFile!,
      q = c.pack,
      a = task(b, f);
    if (!f.interact) delete s.release[f.id];
    if (!a || !f.interact || s.release[f.id] || f.stun || f.windup || (f.lastHurt ?? -10) > b.time - 0.25) {
      c.progress[f.id] = 0;
      s.held[f.id] = null;
      return;
    }
    const [name, seconds, id] = a;
    if (s.held[f.id] !== name) c.progress[f.id] = 0;
    s.held[f.id] = name;
    c.progress[f.id] += dt / seconds;
    if (c.progress[f.id] < 1) return;
    c.progress[f.id] = 0;
    if (f.human) s.release[f.id] = true;
    const who = tag(f.id);
    if (id != null && c.down[id]) {
      const v = b.fighters[+id];
      delete c.down[id];
      Object.assign(v, { dead: false, hp: v.max * 0.5, ghost: 2, burn: 0, stun: 0, root: 0, interact: false });
      note(b, who + ' 救起 ' + tag(id));
      log(b, who + ' 救起 ' + tag(id));
      f.assists++;
    } else if (name === '取件') {
      q.owner = f.id;
      note(b, '已取件 · 可经中央站验货');
    } else if (name === '验货') {
      q.checked = true;
      note(b, s.fake ? '验出假件 · 已换回真件' : '验货完毕 · 真件');
      s.fake = false;
    } else if (name === '交付') {
      const value = !s.fake && c.urgent === c.serial ? 2 : 1;
      b.score[+s.fake] += value;
      // 只计阵营分，个人目标分也会随快照发送，不能用它标记送件人。
      const msg = (s.fake ? '假件已送达' : '真件已送达') + ' +' + value;
      note(b, msg);
      log(b, msg);
      parcel(b);
      check(b);
    } else if (name === '调查') {
      if (s.scanned.includes(f.id)) return tell(b, f.id, '本次已调查');
      s.scanned.push(f.id);
      const target = choose(b, alive(b).filter((o) => o !== f));
      if (target) {
        (s.investigated[f.id] ??= {})[target.id] = spy(b, target.id);
        s.intel[f.id] = tag(target.id) + ' 是' + (spy(b, target.id) ? '卧底' : '快递员');
      }
    } else meet(b, f, id);
  }
  function sabotage(b: Battle, f: Fighter, i: number, aim: Point | null | undefined) {
    const c = b.caseFile!,
      s = b.secret!,
      q = c.pack;
    if (!spy(b, f.id) || f.dead || f.stun || f.windup || c.poll || !(s.cds[f.id][i] <= b.time)) return;
    const pos = aim && Number.isFinite(aim.x + aim.y) ? aim : f;
    const a = sim.atan2(pos.y - f.y, pos.x - f.x);
    const p = { x: f.x + sim.cos(a) * 145, y: f.y + sim.sin(a) * 145 };
    let detail = '';
    if (i === 0) {
      const holder = b.fighters[q.owner] || q;
      if (s.fake || q.checked || dist(f, holder) > 135 || !b.clearLine(f, holder))
        return tell(b, f.id, '靠近未验包裹才能调包');
      s.fake = true;
    } else if (i === 1) c.jam = b.time + 10;
    else if (i === 2) c.black = b.time + 9;
    else if (i === 3) {
      const target = alive(b)
        .filter((o) => o !== f)
        .sort((a, d) => dist(a, pos) - dist(d, pos))[0];
      if (!target) return;
      // 现场痕迹可以伪造，单条线索不足以驱逐一人。
      s.suspicion[target.id] += 0.8;
      note(b, '现场痕迹 · ' + tag(target.id) + ' 曾靠近包裹');
      detail = ' → ' + tag(target.id);
    } else if (i === 4) {
      const wide = Math.abs(sim.sin(a)) > 0.7;
      const wall = {
        ...p,
        w: wide ? 260 : 38,
        h: wide ? 38 : 260,
        type: 'ice',
        hp: 190,
        max: 190,
        life: 9,
        flash: 0,
        style: 0,
      };
      if (
        [...alive(b), c.meeting, q, c.to].some(
          (o) => Math.abs(o.x - p.x) < wall.w / 2 + 24 && Math.abs(o.y - p.y) < wall.h / 2 + 24,
        )
      )
        return tell(b, f.id, '这里无法封锁，请调整朝向');
      b.blocks.push(wall);
      b.grid = null;
    } else if (i === 5)
      c.alert = { ...choose<Point>(b, c.nodes.filter((o: Entity) => dist(o, q) > 500)), until: b.time + 16 };
    else return;
    if (i === 0) {
      for (const id of s.spies) s.cds[id][0] = b.time + rooms[b.size].swap;
    } else s.cds[f.id][i] = b.time + delays[i];
    tell(b, f.id, skills[i] + '成功');
    log(b, tag(f.id) + ' 使用' + skills[i] + detail);
    if (monitored(b, f) && i !== 2) {
      note(b, '监控 · ' + tag(f.id) + ' 操作异常');
      s.suspicion[f.id] += 2;
    }
  }
  function bot(b: Battle, f: Fighter) {
    const s = b.secret!,
      c = b.caseFile!,
      q = c.pack,
      t = b.time,
      id = f.id;
    if (s.think[id] > t) return;
    s.think[id] = t + Math.max(0.12, b.ai.think * 0.7);
    const agent = spy(b, id),
      holding = q.owner === id;
    const urgent = c.urgent === c.serial;
    const atRisk = b.score[1] + 1 >= rooms[b.size].fake;
    const checkFirst = !agent && !q.checked &&
      (atRisk || urgent || rooms[b.size].spies === 1 || dist(f, c.meeting) + dist(c.meeting, c.to) < dist(f, c.to) * 1.55);
    let goal = holding ? (checkFirst ? c.meeting : c.to) : q;
    const nearest = <T extends Point>(list: T[]) => list.sort((a, d) => dist(f, a) - dist(f, d))[0];
    const live = alive(b);
    const aid = nearest(Object.entries<Entity>(c.down)
      .filter(([key, p]) => (!agent || spy(b, +key)) && p.until - t > 2 + dist(f, p) / 290)
      .map(([, p]) => p)
      .filter((p) => dist(f, p) < 700 && !live.some(o => o !== f && dist(o, p) + 85 < dist(f, p))));
    // 一人靠近接应，其余提前探路，避免全部挤在投递员身上。
    if (!agent && !holding && q.owner != null && q.checked && dist(q, c.to) > 440 &&
        live.some(o => o.id !== q.owner && dist(o, q) + 80 < dist(f, q))) {
      const k = Math.min(0.65, 490 / dist(q, c.to));
      goal = { x: q.x + (c.to.x - q.x) * k, y: q.y + (c.to.y - q.y) * k };
    }
    // 证据属于席位，瞄准时只认视野中同名的角色，不能根据内部编号锁定真身。
    const visible = b.targets(f);
    const seat = (v: Fighter): Fighter => b.fighters[v.owner ?? v.id];
    const danger = s.anger[id];
    let target: Entity | null = danger?.until > t ? nearest(visible.filter(o => seat(o).id === danger.id)) : null;
    if (target?.dead || (agent && target && spy(b, target.owner ?? target.id))) target = null;
    if (!agent && !target)
      target = nearest(visible.filter((o) => evidence(b, f, seat(o)) >= 3 && dist(f, o) < 440));
    if (
      agent &&
      !holding &&
      !target &&
      t > (b.size <= 7 ? 48 : 30) &&
      (c.black > t || q.checked || (s.fake === false && dist(f, q) > 500))
    ) {
      target = nearest(
        visible.filter(
          (o) =>
            !spy(b, seat(o).id) &&
            dist(f, o) < 380 &&
            b.visible(o, f) && b.clearLine(f, o) &&
            (c.black > t || live.filter((v) => dist(o, v) < 430).length < 3),
        ),
      );
    }
    if (agent) {
      const cds = s.cds[id];
      if (!q.checked && !s.fake && cds[0] <= t && dist(f, q) < 135 && b.clearLine(f, q)) {
        if (monitored(b, f) && cds[2] <= t) sabotage(b, f, 2, q);
        if (!monitored(b, f) || dist(q, c.to) < 240) sabotage(b, f, 0, q);
      }
      if (t > (s.nextTrick[id] ?? 18 + id) && !monitored(b, f)) {
        const options = [1, 2, 3, 4, 5].filter(i => cds[i] <= t &&
          (i !== 1 || c.jam <= t) && (i !== 2 || c.black <= t) &&
          (i !== 4 || (q.checked && !holding && dist(f, q) < 400)) && (i !== 5 || !c.alert));
        if (options.length) {
          const skill = choose(b, options);
          const suspect = live.filter(o => !spy(b, o.id)).sort((a, d) => s.suspicion[d.id] - s.suspicion[a.id])[0];
          sabotage(b, f, skill, skill === 3 ? suspect : goal);
        }
        s.nextTrick[id] = t + 14 + b.rng.next('bot') * 18;
      }
    }
    if (
      !agent &&
      !holding &&
      !target &&
      t > 28 &&
      t >= c.lock &&
      !c.called.includes(id) &&
      live.some(o => o !== f && evidence(b, f, o) >= 2) &&
      (id % 3 === 0 || live.some(o => evidence(b, f, o) === 10))
    )
      goal = c.meeting;
    const investigate = !agent && !holding && c.event === '身份调查' &&
      !s.scanned.includes(id) && dist(f, c.meeting) < 620;
    if (investigate) goal = c.meeting;
    if (!agent && !holding && c.alert && id % 2 && q.owner == null && dist(f, c.alert) < dist(f, q))
      goal = c.alert;
    if (!holding && !target && !agent && c.bodies.length && t >= c.lock && dist(f, c.bodies[0]) < 510)
      goal = c.bodies[0];
    if (aid && !holding && (!target || (!agent && dist(f, aid) < 320))) {
      target = null;
      goal = aid;
    }
    const a = task(b, f);
    const use =
      a &&
      (a[0] === '取件' ||
        a[0] === '交付' ||
        (a[0] === '调查' && investigate) ||
        (a[0].startsWith('救援') && (agent ? spy(b, a[2]!) || holding : true)) ||
        (!agent &&
          (a[0] === '验货' ||
            (a[0] === '紧急会议' && goal === c.meeting) ||
            a[0] === '报告遗体')));
    f.interact = !!use;
    if (use) {
      f.mx = f.my = 0;
      return;
    }
    if (!target && f.p === UDON && !f.cd[0] && f.energy >= 40 &&
        (dist(f, goal) < 480 || (agent && dist(f, c.meeting) < 450))) b.cast(f, 0, goal);
    if (target && !holding && dist(f, target) < 590) goal = target;
    if (!target) target = nearest(c.monsters.filter((o: Entity) => o.hp && dist(o, f) < 320));
    if (target && dist(f, target) < Math.max(455, basicRange(f.p)) && b.visible(target, f) && b.clearLine(f, target)) {
      f.aim = target.neutral ? spot(target) : spot(b.intercept(f, target as Fighter));
      const dir = sim.atan2(f.aim.y - f.y, f.aim.x - f.x);
      f.angle = dir;
      if (!(s.nextShoot[id] > t) && dist(f, target) <= basicRange(f.p)) {
        b.fire(f, dir + ((b.rng.next('bot') - 0.5) * b.ai.error) / 180);
        s.nextShoot[id] = t + basicInterval(f.p) / 0.3 * (0.63 - 0.21 * b.combatAI.offense) / b.ai.rate;
      }
      if (!(s.nextAttack[id] > t) && !target.neutral) {
        const used = tryCombatSkill(b, f, f.aim);
        s.nextAttack[id] = t + (used ? 3 - b.combatAI.offense : 0.5) / b.ai.rate;
      }
    }
    const evade = target && !holding ? b.evade(f, goal) : null;
    const point = evade || b.waypoint(f, goal) || goal;
    const ang = sim.atan2(point.y - f.y, point.x - f.x);
    const stop = goal === q && q.owner != null ? (agent ? 88 : 150 + id * 12) : 35;
    const move = evade || dist(f, goal) > stop ? 0.88 : 0;
    f.mx = sim.cos(ang) * move;
    f.my = sim.sin(ang) * move;
    f.sprint = !!move && dist(f, goal) > 650 && f.energy > 55;
  }
  function eventStep(b: Battle, dt: number) {
    const c = b.caseFile!,
      t = b.time;
    if (c.alert && t >= c.alert.until) c.alert = null;
    if (c.event && t >= c.until) {
      c.event = '';
      c.monsters = [];
    }
    if (t >= c.next) {
      c.event = choose(b, events);
      c.next = t + 54 + b.rng.next() * 18;
      c.until = t + 20;
      note(b, '突发事件 · ' + c.event);
      if (c.event === '全城停电') c.black = t + 12;
      if (c.event === '紧急快递') c.urgent = c.serial;
      if (c.event === '身份调查') b.secret!.scanned = [];
      if (c.event === '神秘入侵')
        c.monsters = [c.meeting, c.to].map((p) => ({
          ...spot(p),
          r: 26,
          hp: 130,
          max: 130,
          team: -1,
          neutral: true,
          next: t + 1,
        }));
    }
    for (const u of c.monsters)
      if (u.hp > 0 && u.next <= t) {
        u.next = t + 1.5;
        const target = alive(b).find((f) => f.p !== CHARLOTTE && dist(u, f) < 290 && b.clearLine(u, f));
        if (target) {
          b.effect('line', u, '#ed89ff', 6, 0.22, { to: spot(target) });
          b.hit(target, null, 13, 0, u);
        }
      }
    if (c.event === '能力失控') for (const f of alive(b)) f.cd = f.cd.map((n) => Math.max(0, n - dt));
  }
  function tick(b: Battle, dt: number, input: Partial<Input>, remote: Record<number, Partial<Input>>) {
    const c = b.caseFile!;
    b.timer = Math.max(0, 720 - b.time);
    for (const [id, p] of Object.entries<Point & { until: number }>(c.down))
      if (p.until <= b.time) eliminate(b, b.fighters[+id]);
    check(b);
    if (b.rank) return;
    eventStep(b, dt);
    if (c.pack.owner != null) Object.assign(c.pack, spot(b.fighters[c.pack.owner]));
    for (const f of alive(b)) {
      const orders = f.id ? remote[f.id] : input;
      if (f.human)
        for (const key of orders?.keys || []) {
          if (/^trick[0-5]$/.test(key)) sabotage(b, f, +key[5], orders.casts?.[key] || f.aim);
        }
      interact(b, f, dt);
      if (c.poll || b.rank) break;
    }
  }
  return {
    sizes, rooms, soloAttack, soloDefense, combatScale, skills, sites, init, brief, bot, task, tick, hit, down,
    meetingStep, sabotage, check,
  };
})();
export { undercover };
