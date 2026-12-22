import './changelog.css';

// 新公告放在最前，默认展开第一篇。内容按发布时确认的原文保存。
const releases = [
  {
    title: '更新公告 3 [12.22 更新 / 3]',
    notes: [
      '更新了角色图鉴。 上一期更新日志中提到的角色基础信息已经上传了。目前共收录了 25 组角色与超能力，大家可以在设置中查看具体的属性和技能介绍。更多的玩法等待大家自己去发掘。',
      '优化了选角界面。 现在选人的时候可以直接看到角色的生命值、普攻伤害、攻击距离、移动速度以及三个技能的简要介绍。点击立绘右下角的属性卡也可以直接进入对应角色的图鉴。',
      '更新了新手教程。 原本各个模式的选择题现在全部改为了实战教学。考虑到部分玩家可能看完了教程还是不知道怎么玩，现在还可以直接体验一局完整的游戏，过程中会根据实际战况给出相应的提示。同时支持保存学习进度，大家可以随时回来继续学习。',
      '更新了匹配机制。 现在快速匹配分为竞技匹配和休闲匹配。竞技匹配会记录个人战绩，休闲匹配则不会。考虑到各个模式的特殊性，卧底模式暂时只有休闲匹配，单挑模式只有竞技匹配。大家也可以放心地在休闲匹配中练习自己不熟悉的角色。',
      '完善了服务器的数据统计功能。 现在可以更加直观地了解到各个模式的游玩人数、游玩时长以及大家的活跃情况。后续也会参考这些数据对游戏进行相应的调整。',
      '明天我们将会给这些超能力进行角色对应。',
      '最后仍然希望大家多多贡献日活。',
    ],
  },
  {
    title: '更新公告 2 [12.22 更新 / 2]',
    notes: [
      '根据反应单挑与乱斗模式 AI 躲避过于强悍，削弱了各档 AI 的能力。例如普通模式 AI 的躲避率已经从 86% 降到了 18%。希望能给大家一个更好的游戏体验。也欢迎大家再次提出类似的建议，网站上已登录用户可以提交，也欢迎直接 QQ 私聊我或者在群里发。',
      '同时对其他模式 AI 太弱这一问题进行了加强。',
      '另外马上会上传一个目前角色模式的所有角色的一些基础信息。更多的等待大家自己去发掘。',
    ],
  },
  {
    title: '更新公告 1  [12.22 更新 / 1]',
    notes: [
      '更新了宣传视频。具体可以在 b 站上关注，搜索灵犀宇宙即可。群主的 QQ 空间也有发。',
      '更新了角色。原本的显示为超能力名称，现在显示的是角色名称，点击可以看到具体的超能力。',
      '优化了直连的稳定性。现在就算服务器不在线采用直连也有很好的稳定性。使用了国内节点协助建立直连。',
      '更新角色夏萝可，技能君临百兽。作为圣诞节的角色更新，这也是第一个有专属被动的角色，大家可以自行体验。',
      '更新了单挑模式。单挑模式去除掉了一些随机补给、剧情奖励和升级，使胜负更取决于操作。',
      '后面会有一个更新日志。欢迎大家查看。',
    ],
  },
] as const;

export function renderChangelog(root: HTMLElement) {
  for (const [index, release] of releases.entries()) {
    const entry = document.createElement('details');
    entry.open = index === 0;
    const title = document.createElement('summary');
    title.dataset.mode = 'changelog';
    title.textContent = release.title;
    const list = document.createElement('ol');
    for (const note of release.notes) {
      const item = document.createElement('li');
      const text = document.createElement('p');
      const lead = document.createElement('strong');
      const split = note.indexOf('。') + 1;
      lead.textContent = note.slice(0, split);
      text.append(lead, note.slice(split));
      item.append(text);
      list.append(item);
    }
    entry.append(title, list);
    root.append(entry);
  }
}
