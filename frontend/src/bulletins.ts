type Bulletin = {
  title: string;
  body: string;
  action?: 'group' | 'presence' | 'account' | 'changelog';
};

// 旧到新排序，启动时先展示群公告，再展示最后一则，序号由当前顺序生成。
export function bulletins(now = Date.now()): Bulletin[] {
  const weekend = now < Date.parse('2026-12-27T22:00:00+08:00');
  const festival = now < Date.parse('2027-01-04T00:00:00+08:00');
  return [
    {
      title: '欢迎加入<br>内测 QQ 群',
      body: '<p>我们会在 QQ 群里分享游戏的最新动态，欢迎大家加入！</p>',
      action: 'group',
    },
    {
      title: '查看<br>在线人数',
      body: '<p><strong>玩游戏时，请大家尽量保持在线，让其他人知道现在有多少人一起玩。</strong></p>' +
        '<p>默认在线。可在「设置 → 常规」切换为隐身，退出公开人数统计。</p>',
      action: 'presence',
    },
    {
      title: '快速匹配',
      body: '<p><strong>游客不能进行快速匹配。</strong></p>',
      action: 'account',
    },
    {
      title: festival ? '双旦更新<br>零点列车' : '版本更新<br>金币争夺战',
      body: (festival ? '<p><strong>12 月 25 日至 1 月 3 日</strong>，来「零点列车」完成节日任务，收集星雪结晶，解锁永久装扮！</p>' : '') +
        '<p>第七个模式「金币争夺战」上线了！和队友一起在雪夜钟城收集金币，运回己方车站得分。角色熟练度、排位和宿敌系统也已开放。</p>' +
        (weekend ? '<p><strong>周末约战</strong>　12 月 25 日至 27 日，每晚 20:00–22:00（北京时间），一起来匹配吧！</p>' : ''),
      action: 'changelog',
    },
  ];
}
