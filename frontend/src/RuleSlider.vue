<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  label: string;
  options: { value: number; text: string }[];
}>();
const selected = defineModel<number>({ required: true });
const index = computed(() => props.options.findIndex((option) => option.value === selected.value));
const offset = ref(0);
const rail = ref<HTMLElement>();
let gesture: { id: number; x: number; y: number; step: number } | undefined;

function select(i: number) {
  if (!props.options[i] || i === index.value) return;
  // Keep arrow keys usable when the clicked button becomes disabled.
  rail.value?.focus({ preventScroll: true });
  selected.value = props.options[i].value;
}

function start(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || gesture) return;
  const row = e.currentTarget as HTMLElement;
  const step = rail.value!.getBoundingClientRect().width / 3;
  // Chrome can suppress the click after a swipe. Handle pointer taps and drags together.
  row.setPointerCapture(e.pointerId);
  gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, step };
}

function move(e: PointerEvent) {
  if (gesture?.id !== e.pointerId) return;
  const dx = (e.clientX - gesture.x) / gesture.step;
  const atEdge = !props.options[index.value - Math.sign(dx)];
  offset.value = Math.max(-1, Math.min(1, dx)) * (atEdge ? 0.16 : 1);
}

function finish(e: PointerEvent) {
  if (gesture?.id !== e.pointerId) return;
  const { x, y, step } = gesture;
  gesture = undefined;
  offset.value = 0;
  if (e.type !== 'pointerup') return;

  const dx = e.clientX - x;
  if (Math.abs(dx) > Math.max(0.23 * step, Math.abs(e.clientY - y))) {
    select(index.value - Math.sign(dx));
  } else if (Math.hypot(dx, e.clientY - y) < 7) {
    const { left } = rail.value!.getBoundingClientRect();
    if (x < left + step) select(index.value - 1);
    else if (x > left + 2 * step) select(index.value + 1);
  }
}
</script>

<template>
  <div
    class="ruleSlider"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="finish"
    @lostpointercapture="finish"
    @keydown.left.prevent="select(index - 1)"
    @keydown.right.prevent="select(index + 1)"
    @keydown.down.prevent="select(index - 1)"
    @keydown.up.prevent="select(index + 1)"
    @keydown.home.prevent="select(0)"
    @keydown.end.prevent="select(options.length - 1)"
  >
    <button
      :aria-label="'上一项，' + label"
      :disabled="index === 0"
      @click.stop="!$event.detail && select(index - 1)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
    </button>
    <div
      ref="rail"
      class="track"
      role="slider"
      tabindex="0"
      :aria-label="label"
      :aria-valuemin="1"
      :aria-valuemax="options.length"
      :aria-valuenow="index + 1"
      :aria-valuetext="options[index].text"
      :class="{ dragging: offset !== 0 }"
    >
      <span
        v-for="(option, i) in options"
        :key="option.value"
        :class="{ current: index === i }"
        :style="{ transform: 'translateX(' + (i - index + offset) * 100 + '%)' }"
      >
        {{ option.text }}
      </span>
    </div>
    <button
      :aria-label="'下一项，' + label"
      :disabled="index === options.length - 1"
      @click.stop="!$event.detail && select(index + 1)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
    </button>
  </div>
</template>

<style scoped>
.ruleSlider {
  display: grid;
  touch-action: pan-y pinch-zoom;
  grid-template-columns: min(12%, 3em) 1fr min(12%, 3em);
  max-width: 27em;
  margin: auto;
  height: max(40px, 2.65em);
  background: linear-gradient(90deg, transparent, #a9b7f412 36% 64%, transparent);
}
button {
  color: var(--accent);
}
button svg {
  stroke-width: 3;
}
button:disabled {
  color: #878ea8;
  opacity: 0.38;
}
.track {
  cursor: grab;
  position: relative;
  overflow: clip;
  mask-image: linear-gradient(90deg, transparent, black 14% 86%, transparent);
}
.ruleSlider:has(.track:focus-visible) {
  outline: 2px solid white;
  outline-offset: 3px;
}
.track:focus-visible {
  outline: none;
}
.track span {
  position: absolute;
  inset: 0 auto 0 calc(100% / 3);
  width: calc(100% / 3);
  display: grid;
  place-items: center;
  font-weight: 900;
  color: #a8afc2;
  opacity: 0.62;
  transition:
    transform 190ms ease-out,
    opacity 150ms,
    color 150ms;
}
.track span::before {
  content: '';
  position: absolute;
  inset: 1px 3%;
  z-index: -1;
  background: var(--accent);
  clip-path: polygon(8% 0, 100% 0, 92% 100%, 0 100%);
  opacity: 0;
  transition: opacity 150ms;
}
.track .current {
  opacity: 1;
  color: var(--ink);
  font-size: 1.13em;
}
.track .current::before {
  opacity: 1;
}
.dragging {
  cursor: grabbing;
}
.dragging span {
  transition: none;
}
@media (max-height: 550px) and (orientation: landscape) {
  .ruleSlider {
    height: 32px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .track span,
  .track span::before {
    transition: none;
  }
}
</style>
