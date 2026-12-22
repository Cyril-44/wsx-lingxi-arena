type Bulletin = {
  title: string;
  body: string;
  action?: 'group' | 'presence' | 'account' | 'changelog';
};

// 旧到新排序，启动时展示最后一则，序号由当前顺序生成。
export function bulletins(interact: string): Bulletin[] {
  return [
    {
      title: '欢迎加入<br>内测 QQ 群',
      body: '<p>我们会在 QQ 群里分享游戏的最新动态，欢迎大家加入！</p>',
      action: 'group',
    },
    {
      title: '查看<br>在线人数',
      body: '<p><strong>玩游戏时，请大家尽量保持在线，让其他人知道现在有多少人一起玩。</strong></p>' +
        '<p>点「在线人数」可以开启或关闭在线状态。只统计已开启的玩家，其他人看不到你的昵称。</p>',
      action: 'presence',
    },
    {
      title: '卧底模式<br>绝密快递',
      body: '<p><strong>5–10 人匿名送件。你身边的护送者，也可能刚刚调换了包裹。</strong></p>' +
        '<p>快递员要在 12 分钟内送够真件或淘汰全部卧底。卧底可以靠送够假件、人数追平或拖到超时获胜。</p>' +
        '<p>按住 ' + interact + ' 取件、验货和救援，到中央站开会投票。倒地后只有 15 秒可以获救！</p>',
    },
    {
      title: '亡命快递<br>双线争夺',
      body: '<p><strong>4 名快递员、4 名盗贼、2 名灰色超市店员。</strong></p>' +
        '<p>快递员沿箭头送货，盗贼从背后贴近，停火并长按 ' + interact + ' 偷盗。谁先送达或销赃 5 件，谁就赢。</p>' +
        '<p>店员靠交易或采样集齐 3 份货样，守住运输车 30 秒就能撤离。</p>',
    },
    {
      title: '快速匹配',
      body: '<p><strong>游客不能进行快速匹配。</strong></p>',
      action: 'account',
    },
    {
      title: '更新日志<br>上线了',
      body: '<p>点主页面下方的「更新日志」，就能查看每次更新的内容。</p>',
      action: 'changelog',
    },
    {
      title: '单挑模式<br>一对一决胜',
      body: '<p><strong>第六个模式「单挑」上线了！双方各一条命，一局定胜负。</strong></p>' +
        '<p>单挑去掉了随机补给、剧情奖励和升级，让胜负更取决于操作。</p>',
    },
    {
      title: '夏萝可<br>君临百兽',
      body: '<p><strong>圣诞节新角色夏萝可来了！</strong>她是第一个拥有专属被动的角色。</p>' +
        '<p>用苍鹰猎眼标记对手，派狼王追击，再用万兽奔腾把对手撞向墙壁。欢迎大家体验！</p>',
    },
    {
      title: 'AI 难度调整',
      body: '<p><strong>单挑和乱斗的 AI 更容易打中了！</strong>我们降低了 AI 的躲避能力，同时加强了其他模式 AI 的战斗力。</p>' +
        '<p>欢迎登录网站提交建议，也可以 QQ 私聊或在群里反馈。</p>',
      action: 'changelog',
    },
  ];
}
