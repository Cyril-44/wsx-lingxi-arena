<script setup lang="ts">
const web = location.protocol !== 'file:';
import { factions } from '../../shared/freight';
import Horizon from './Horizon.vue';
import './entry.css';
import { modeNames } from '../../shared/modes';
import { navigation as nav, preferences as prefs, modeTitle } from './lobby';
const hints = { solo: '八人混战', bomb: '攻防拆弹', tower: '摧毁敌塔', spy: '找出卧底', freight: '三方争夺' };
</script>
<template>
  <div id="art" :hidden="nav.step !== 'ready'"><div id="splash"></div></div>
  <header class="entryBar">
    <div v-if="nav.step === 'home'" class="brand">
      <svg><use href="#mark" /></svg>灵犀宇宙
    </div>
    <button v-else class="previous" data-action="previous" @click="nav.back()">
      <svg><use href="#arrow" /></svg>{{ nav.step === 'ready' ? '重选模式' : '返回首页' }}
    </button>
    <div class="entryTools">
      <button :hidden="nav.step !== 'ready'" data-action="mode" id="modeBtn">自由模式</button>
      <button id="accountBtn" data-action="accounts">注册 / 登录</button>
      <button data-action="sound" aria-label="音效">
        <svg><use href="#sound" /></svg>
      </button>
      <button data-action="full" aria-label="全屏">
        <svg><use href="#full" /></svg>
      </button>
      <button v-if="web" data-action="advanced" aria-label="高级设置" title="高级设置">⚙</button>
    </div>
  </header>
  <section class="entry" :hidden="nav.step === 'ready'">
    <Horizon />
    <div class="startMenu" :hidden="nav.step !== 'home'">
      <h1><span>超能力</span><span>大作战</span></h1>
      <button class="gateway" data-action="single" @click="nav.enter(false)">
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="7" r="4" />
          <path d="M4 21v-2a8 6 0 0 1 16 0v2z" />
        </svg>
        单人游戏<small>SINGLE PLAYER</small><svg><use href="#arrow" /></svg>
      </button>
      <button class="gateway" data-action="multi" @click="nav.enter(true)">
        <svg><use href="#people" /></svg>多人游戏<small>MULTIPLAYER</small><svg><use href="#arrow" /></svg>
      </button>
    </div>
    <div class="modeMenu" :hidden="nav.step !== 'modes'">
      <strong>{{ nav.multi ? '多人游戏' : '单人游戏' }}</strong>
      <div id="formats" role="group" aria-label="对战模式">
        <button
          v-for="(label, id, i) in modeNames"
          :key="id"
          :data-format="id"
          @click="
            prefs.mode = id;
            nav.step = 'ready';
          "
        >
          <i>0{{ i + 1 }}</i
          >{{ label }}<small>{{ hints[id] }}</small
          ><svg><use href="#arrow" /></svg>
        </button>
      </div>
    </div>
    <footer class="entryLinks">
      <button data-action="tutorial0">新手教程</button>
      <button data-action="help">操作说明</button>
      <button data-action="localHistory">本机战绩</button>
      <button data-action="notice">公告</button>
      <button data-action="bindings">键位</button>
      <button data-action="monochrome" aria-pressed="false">工作台主题</button>
    </footer>
  </section>
  <section class="poster" :hidden="nav.step !== 'ready'">
    <h1><span>超能力</span><span>大作战</span></h1>
    <div id="identity">
      <span id="profileIndex"></span>
      <div id="callSign"></div>
      <div id="signature"></div>
    </div>
    <div class="mode">
      <svg><use href="#swords" /></svg><span id="modeName">{{ modeTitle(prefs.mode, prefs.size) }}</span
      ><b></b><svg><use href="#people" /></svg
      ><span id="modePeople"
        >1 玩家 +
        {{ prefs.mode === 'solo' ? 7 : prefs.mode === 'spy' ? prefs.size - 1 : prefs.size * 2 - 1 }} AI</span
      >
    </div>
  </section>
  <section class="setup" :hidden="nav.step !== 'ready'">
    <h2>
      <span id="pickTitle">选择出战角色</span><button id="changePage" data-action="roster" hidden></button>
    </h2>
    <div id="powers"></div>
    <div id="detail" aria-live="polite"></div>
    <div class="rules">
      <div
        id="sizes"
        role="group"
        aria-label="每队人数"
        :hidden="['solo', 'spy', 'freight'].includes(prefs.mode)"
      >
        <button
          v-for="n in [3, 5]"
          :key="n"
          :data-size="n"
          :aria-pressed="n === prefs.team"
          @click="prefs.team = n"
        >
          {{ n }}v{{ n }}
        </button>
      </div>
      <select
        v-if="prefs.mode === 'freight'"
        id="freightTeam"
        v-model.number="prefs.firstSide"
        aria-label="单机或建房阵营"
        title="单机或建房时选择阵营，匹配自动分配"
      >
        <option v-for="(name, id) in factions" :key="id" :value="id">{{ name }}</option>
      </select>
      <select
        id="spySize"
        v-model.number="prefs.spy"
        aria-label="卧底模式总人数"
        :hidden="prefs.mode !== 'spy'"
      >
        <option v-for="n in [5, 6, 7, 8, 9, 10]" :key="n" :value="n">{{ n }} 人</option>
      </select>
      <span id="soloSize" :hidden="prefs.mode !== 'solo'">8 人</span>
    </div>
    <h2 class="small">
      对战难度
      <button id="mapPick" data-action="maps" title="选择地图">随机地图</button>
      <button id="presence" data-action="presence" title="本服在线人数设置">在线人数</button>
    </h2>
    <div id="levels"></div>
    <div class="launch">
      <button :hidden="nav.multi" data-action="start" class="primary">
        开始对战 <svg><use href="#arrow" /></svg>
      </button>
      <button :hidden="!nav.multi" data-action="quick" class="secondary">
        <svg><use href="#people" /></svg>快速匹配
      </button>
      <button :hidden="!nav.multi" data-action="online" class="secondary">服务器房间</button>
      <button :hidden="!nav.multi" data-action="direct" class="secondary">好友直连</button>
    </div>
  </section>
  <button id="returnGame" data-action="returnGame" hidden>返回房间</button>
</template>
