<script setup lang="ts">
import {phase} from '../../shared/festival';
import RoomBrowser from './RoomBrowser.vue';
import { statusPage } from './config';
import { directory } from './directory';
import { factions } from '../../shared/freight';
import Horizon from './Horizon.vue';
import RuleSlider from './RuleSlider.vue';
import './entry.css';
import './roster.css';
import { LEVELS } from '../../shared/powers';
import { capacity, quickLevel } from '../../shared/protocol';
import { modeNames, allowsQueue } from '../../shared/modes';
import { navigation as nav, preferences as prefs, modeTitle } from './lobby';
const policies = {private:'私密房间',public:'公开房间',direct:'WebRTC 直连'};
const teams = [3, 5].map((value) => ({ value, text: value + 'v' + value }));
const totals = [5, 6, 7, 8, 9, 10].map((value) => ({ value, text: value + ' 人' }));
const sides = factions.map((text, value) => ({ value, text }));
const hints = { gift:'4v4 · 不计排位', solo: '八人混战', bomb: '攻防拆弹', tower: '摧毁敌塔', spy: '找出卧底', freight: '三方争夺', duel: '一对一决胜' };
</script>
<template>
  <div id="art" :hidden="nav.step !== 'ready'"><div id="splash"></div></div>
  <header class="entryBar">
    <div v-if="nav.step === 'home'" class="brand">
      <svg><use href="#mark" /></svg>灵犀宇宙
    </div>
    <button v-else class="previous" data-action="previous" @click="nav.back()">
      <svg><use href="#arrow" /></svg>{{ nav.step === 'ready' ? '重选模式' : nav.backToRooms ? '公开房间' : '返回主页面' }}
    </button>
    <div class="entryTools">

      <button :disabled="nav.multi && nav.step !== 'home' && directory.status==='offline'" id="accountBtn"  data-action="accounts">注册 / 登录</button>
      <button data-action="sound" aria-label="音效">
        <svg><use href="#sound" /></svg>
      </button>
      <button data-action="full" aria-label="全屏">
        <svg><use href="#full" /></svg>
      </button>
      <button data-action="help" aria-label="帮助" title="帮助"><svg><use href="#help" /></svg></button>
      <button data-action="settings" aria-label="设置" title="设置">⚙</button>
    </div>
  </header>
  <section class="entry" :hidden="nav.step === 'ready'">
    <Horizon />
    <RoomBrowser v-if="nav.step === 'servers' || nav.step === 'manual'" />
    <div class="startMenu" :hidden="nav.step !== 'home'">
      <h1><span>超能力</span><span>大作战</span></h1>
      <button class="gateway ranked" data-action="competitive" @click="nav.configure('quick')">
        <svg><use href="#swords" /></svg>竞技<small>快速匹配 · 计入战绩</small><svg><use href="#arrow" /></svg>
      </button>
      <button class="gateway" data-action="casual" @click="nav.configure('quick', true)">
        <svg><use href="#people" /></svg>休闲<small>快速匹配 · 不计战绩</small><svg><use href="#arrow" /></svg>
      </button>
      <button class="gateway" data-action="single" @click="nav.enter(false)">
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="7" r="4" />
          <path d="M4 21v-2a8 6 0 0 1 16 0v2z" />
        </svg>
        练习<small>单人 · 对战 AI</small><svg><use href="#arrow" /></svg>
      </button>
      <button class="roomsLink" data-action="multi" @click="nav.enter(true)">
        <b>联机房间</b><small>浏览 · 创建 · 好友直连</small><svg><use href="#arrow" /></svg>
      </button>
      <button class="festLink" data-action="festival" aria-haspopup="dialog"><b>✦ 零点列车 · 商店</b><small id="festTime">双旦限定</small></button>
    </div>
    <div class="modeMenu" :hidden="nav.step !== 'modes'">
      <div class="queueTypes" v-if="nav.multi && nav.intent==='quick'" role="group" aria-label="匹配类型">
        <button id="competitive" :aria-pressed="!nav.casual" @click="nav.configure('quick')">竞技匹配<small>计入战绩</small></button>
        <button id="casual" :aria-pressed="nav.casual" @click="nav.configure('quick', true)">休闲匹配<small>不计战绩</small></button>
      </div>
      <strong v-else>{{ !nav.multi ? '单人练习' : '创建服务器' }}</strong>
      <div id="formats" role="group" aria-label="对战模式">
        <button
          v-for="(label, id, i) in modeNames"
          :key="id"
          :hidden="nav.multi && nav.intent==='quick' && !allowsQueue(id,nav.casual)"
          :data-format="id"
          @click="
            prefs.mode = id;
            nav.step = 'ready';
          "
        >
          <i>0{{ i + 1 }}</i
          >{{ id==='gift' && phase(Date.now()) ? '礼物争夺战' : label }}<small>{{ hints[id] }}</small
          ><svg><use href="#arrow" /></svg>
        </button>
      </div>
    </div>
    <footer class="entryLinks" :hidden="nav.step !== 'home'">
      <button data-action="tutorialPracticeStart">新手教程</button>
      <button data-action="profileHistory" aria-haspopup="dialog">个人战绩</button>
      <button data-action="suggestions" aria-haspopup="dialog">玩家建议</button>
      <button data-action="notice">公告</button>
      <button data-action="changelog">更新日志</button>
      <a class="statusLink" :href="statusPage" target="_blank" rel="noopener noreferrer">服务状态 ↗</a>
    </footer>
  </section>
  <section class="poster" :hidden="nav.step !== 'ready'">
    <h1><span>超能力</span><span>大作战</span></h1>
    <div id="identity">
      <span id="profileIndex"></span>
      <div id="callSign"></div>
      <div id="signature"></div>
    </div>
    <button id="detail" data-action="moves" aria-live="polite" aria-haspopup="dialog">
      <span class="summaryHeading"><span id="skillType"></span><span>角色图鉴 ↗</span></span>
      <span id="selectedStats"></span>
      <span class="skills"></span>
    </button>
    <div class="mode">
      <svg><use href="#swords" /></svg><span id="modeName">{{ modeTitle(prefs.mode, prefs.size) }}</span
      ><b></b><svg><use href="#people" /></svg
      ><span id="modePeople"
        >{{ nav.multi ? '共 ' + capacity(prefs) + ' 席' : '1 玩家 + ' + (capacity(prefs) - 1) + ' AI' }}</span
      >
    </div>
  </section>
  <section class="setup" :hidden="nav.step !== 'ready'">
    <h2>
      <span id="pickTitle">选择出战角色</span><button id="changePage" hidden></button>
    </h2>
    <div id="powers"></div>

    <div class="rules">
      <span v-if="prefs.mode==='gift'">4v4 · 5 分钟 · 不计排位</span>
      <span v-else-if="prefs.mode === 'solo' || prefs.mode === 'duel'" id="soloSize">
        {{ prefs.mode === 'duel' ? '1v1 · 一局定胜负' : '8 人' }}
      </span>
      <RuleSlider
        v-else-if="prefs.mode === 'spy'"
        v-model="prefs.spy"
        label="卧底模式总人数"
        :options="totals"
      />
      <RuleSlider
        v-else-if="prefs.mode === 'freight'"
        v-model="prefs.firstSide"
        label="单机或建房阵营"
        title="单机或建房时选择阵营，匹配自动分配"
        :options="sides"
      />
      <RuleSlider v-else v-model="prefs.team" label="每队人数" :options="teams" />
    </div>
    <h2 class="small">
      {{ nav.multi && nav.intent === 'quick' ? 'AI 难度 · ' + LEVELS[quickLevel].name : 'AI 难度' }}
      <button id="mapPick" data-action="maps" title="选择地图">随机地图</button>
      <button :disabled="nav.multi && !directory.online" id="presence" data-action="presence" title="本服在线人数设置">在线人数</button>
    </h2>
    <div id="levels" :hidden="nav.multi && nav.intent === 'quick'"></div>
    <div v-if="nav.multi && nav.intent==='host'" class="hostPolicy" role="group" aria-label="房间类型">
      <button v-for="(name,id) in policies" :key="id" :data-policy="id"
        :disabled="id !== 'direct' && !directory.online" :aria-pressed="nav.hosting===id"
        @click="nav.hosting=id">{{name}}</button>
    </div>
    <template v-if="nav.multi && prefs.mode !== 'spy' && directory.online">
      <label v-if="nav.intent==='quick' && nav.casual" class="autoRoute">
        <input type="checkbox" v-model="nav.rtcOptIn"> 允许创建/加入 RTC 直连房间
      </label>
      <label v-if="nav.intent==='host' && nav.hosting!=='direct'" class="autoRoute">
        <input id="assistHost" type="checkbox" v-model="nav.assisted"> 使用服务器辅助 RTC 直连
      </label>
    </template>
    <div class="launch">
      <button v-if="!nav.multi" data-action="start" class="primary">
        开始对战 <svg><use href="#arrow" /></svg>
      </button>
      <button v-else-if="nav.intent === 'quick'" data-action="quick" class="primary" :disabled="!directory.online">{{prefs.mode==='gift'?'钟城匹配 · 不计排位':nav.casual ? '休闲匹配' : '竞技匹配'}}</button>
      <button v-else-if="nav.hosting==='direct'" data-action="prepareDirect" class="primary">创建私密直连房间</button>
      <button v-else data-action="create" class="primary" :disabled="!directory.online">创建{{policies[nav.hosting]}}</button>
    </div>
  </section>
  <button id="returnGame" data-action="returnGame" hidden>返回房间</button>
</template>
