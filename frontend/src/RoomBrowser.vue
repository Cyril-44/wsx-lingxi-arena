<script setup lang="ts">
import { ref, watch } from 'vue';
import { pref, save } from './preferences';
import { capacity } from '../../shared/protocol';
import { arenas } from '../../shared/maps';
import { LEVELS } from '../../shared/powers';
import { directory, checkServer } from './directory';
import { navigation as nav, modeTitle } from './lobby';
import './room-browser.css';
const automatic=ref(pref('autoRTC','1')==='1');
watch(automatic,value=>save('autoRTC',value?'1':'0'));
</script>
<template>
  <section class="roomBrowser">
    <div class="roomsHeading">
      <h2>{{ nav.step === 'manual' ? '手动连接' : '公开房间' }}</h2>
      <button class="roomStatus" :class="{ available: directory.online }" @click="checkServer" title="重新检测">
        {{ directory.label }} <span aria-hidden="true">↻</span>
      </button>
    </div>
    <template v-if="nav.step === 'manual'">
      <div class="manualRoutes">
        <button data-action="online" :disabled="!directory.online">
          邀请码<small>输入 8 位房间码或粘贴链接</small>
        </button>
        <button data-action="direct">WebRTC 好友直连<small>粘贴房主邀请，生成回执</small></button>
      </div>
    </template>
    <template v-else>
      <div class="publicCards" v-if="directory.online && directory.rooms.length">
        <button
          v-for="r in directory.rooms"
          :key="r.code"
          :data-code="r.code"
          :data-mode="r.mode"
          :data-players="r.players"
          :data-capacity="capacity(r)"
          :data-quick="r.quick"
          data-action="publicJoin"
        >
          <span>{{ r.quick ? (r.casual ? '休闲匹配' : '竞技匹配') : '公开房间' }} · {{ r.code }}</span>
          <strong>{{ modeTitle(r.mode, r.size) }}</strong>
          <span>{{ arenas[r.map].name }} · {{ LEVELS[r.level].name }}</span>
          <footer>
            <b>{{ r.players }} / {{ capacity(r) }} 人</b
            >{{ r.quick ? '至少 ' + r.minimum + ' 人' : '等待开战' }} <i>加入 ↗</i>
          </footer>
        </button>
      </div>
      <div v-else class="emptyRooms" aria-live="polite">
        <svg><use href="#people" /></svg>
        <strong>{{
          directory.online
            ? '暂无可加入的公开房间'
            : directory.status === 'checking'
              ? '正在查找房间…'
              : '好友直连可用'
        }}</strong>
        <span>{{
          directory.online
            ? '发起快速匹配，或创建房间邀请好友。'
            : '通过 WebRTC 创建私密房间，或在手动连接中接受邀请。'
        }}</span>
      </div>
      <div class="roomActions">
        <button
          class="primary"
          data-action="browseQuick"
          :disabled="!directory.online"
          @click="nav.configure('quick')"
        >
          快速匹配
        </button>
        <button class="secondary" data-action="manual" @click="nav.step = 'manual'">手动连接</button>
        <button class="secondary" data-action="host" @click="nav.configure('host')">创建服务器</button>
      </div>
    </template>
    <label v-if="directory.online" class="autoRoute">
      <input type="checkbox" v-model="automatic"> 服务器繁忙时自动直连。对方可能看到网络地址，房主退出会结束对局，战绩同步但不计正式统计。
    </label>
  </section>
</template>
