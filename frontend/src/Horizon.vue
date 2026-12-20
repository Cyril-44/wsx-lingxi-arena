<script setup lang="ts">
// Fixed skyline so the scenery stays in place when navigating the lobby.
function skyline(step: number, base: number) {
  return Array.from({ length: Math.ceil(1600 / step) }, (_, i) => ({
    x: i * step,
    y: Math.round(base - 90 * Math.sin(i * 37) ** 2 - Math.min(270, Math.abs(i * step - 1100) * 0.48)),
    width: step + ((i * 11) % step),
  }));
}
const distant = skyline(24, 655);
const near = skyline(51, 765);
</script>
<template>
  <svg class="horizon" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stop-color="#111440" />
        <stop offset=".31" stop-color="#6151ae" />
        <stop offset=".57" stop-color="#fa839e" />
        <stop offset=".74" stop-color="#ffcc91" />
        <stop offset="1" stop-color="#301f64" />
      </linearGradient>
      <linearGradient id="moon" x2="0" y2="1">
        <stop stop-color="#fffadc" />
        <stop offset="1" stop-color="#ffad86" />
      </linearGradient>
      <linearGradient id="veil">
        <stop stop-color="#07091e" />
        <stop offset=".29" stop-color="#100f32" stop-opacity=".88" />
        <stop offset=".65" stop-color="#16112d" stop-opacity="0" />
      </linearGradient>
      <pattern id="lights" width="33" height="52" patternUnits="userSpaceOnUse">
        <path fill="#8174ff" d="M1 2h3v5H1zM8 2h3v5H8zM15 2h3v5h-3zM1 12h3v5H1zM22 32h3v5h-3z" />
        <path fill="#ff967d" d="M8 32h3v5H8zM15 32h3v5h-3zM1 42h3v5H1z" />
      </pattern>
    </defs>
    <path fill="url(#dusk)" d="M0 0h1600v900H0z" />
    <g fill="#fff3e2">
      <circle
        v-for="n in 142"
        :key="n"
        :cx="(n * 163) % 1600"
        :cy="(n * n * 47) % 372"
        :r="0.5 + (n % 5) / 4"
      />
    </g>
    <path
      fill="#ffdcf4"
      d="M720 226L1028 33 725 227l-18 9zm660-64 188-110-180 108zM806 72l3 12 10 2-10 2-3 12-2-12-11-2 11-2z"
    />
    <g transform="translate(1110 385)" stroke="#ffe0bd" stroke-width="1">
      <circle r="299" opacity=".22" />
      <circle r="258" opacity=".5" />
      <circle r="240" stroke-width="4" stroke-dasharray="2 19" opacity=".4" />
      <circle r="215" fill="url(#moon)" stroke-width="12" stroke-opacity=".14" />
      <ellipse rx="600" ry="95" transform="rotate(-18)" opacity=".52" />
    </g>
    <path
      fill="#ffb6ab"
      opacity=".8"
      d="M1600 233l-150 44-34-4-138 54-96 18 146-11 272-62zM625 370l201 28 35-4 89 24 114 16-381-16zM1210 471l145-35 176-21-112 28z"
    />
    <path
      fill="#433278"
      opacity=".75"
      d="M1600 183l-143 64-39-2-158 70 340-79zM0 60l860 242-253-41 227 68-834-75z"
    />
    <g fill="#87457b" opacity=".68">
      <rect v-for="b in distant" :key="b.x" :x="b.x" :y="b.y" :width="b.width" height="400" />
    </g>
    <path fill="#392962" d="M1345 710V452h12v-54l14-22 4-112 4 112 14 22v54h13v258zM740 690V343l40-37v384z" />
    <path stroke="#ff9376" stroke-width="4" d="M1350 455v143m14-178h22m-22 12h22M747 346v245" />
    <g v-for="(b, i) in near" :key="b.x" :transform="'translate(' + b.x + ' ' + b.y + ')'">
      <path :fill="i % 2 ? '#211943' : '#342561'" :d="'M0 0h' + b.width + 'v440H0z'" />
      <path fill="#151634" d="M9 0v-13h16V0h4v-42h2V0z" />
      <rect
        :width="b.width - 8"
        height="360"
        x="4"
        y="8"
        fill="url(#lights)"
        :opacity="0.17 + (i % 4) * 0.14"
      />
      <path stroke="#f08baf" stroke-width="2" :d="'M0 0h' + b.width" />
    </g>
    <path fill="#0b0c23" d="M0 810l745-26 223-67 361 8 271 86v89H0z" />
    <path fill="#504282" d="M670 811l298-94 361 8 151 47-427-20z" />
    <path fill="#fa9388" d="M760 782l208-65 361 8-319 2z" />
    <path fill="#211d41" d="M806 786l259-48 246 7 87 20-251-8z" />
    <!-- Rooftop lookout -->
    <g fill="#101027">
      <path
        d="M1084 441l-8-20 4-13-11-9 14-2-11-13 19 3 8-19 4 9 23-12-5 11 18-3-6 12 15 5-10 7 7 16-8-2-8 30 19 13 24 54 13 47-6 24-11 6-4-19-22-49 2 43 31 68-30-6 9 60 19 38 13 5 2 9h-47l-8-29-15-36-20-63-9 51-20 60 1 14h-48l4-9 17-8 14-68 1-52-41 21 36-73 6-44-26 59-1 22-12-6-4-23 26-94z"
      />
      <path
        fill="#383064"
        d="M1042 500l12-39 33-13 25 33 21-29 18 12-19 3-22 30-34-27zm27 5-3 49 40-5-31-7zm18 86-19 63-19 54 9-55 2-50zm63 39-3 39 15 42-23-40z"
      />
      <path
        fill="#ffae79"
        d="M1072 386l19 1 8-19-4 22-10 2 2 16zm5 60-26 14-21 58 26-53zm61-1 14 9 26 76-28-71z"
      />
      <path
        fill="#ff493e"
        d="M1070 428l36 7 32-9-2 7c89 9 105-76 221-44l-35 2 53 19c-96-26-147 69-243 37l-21 14-36-17z"
      />
      <path fill="#ff9464" d="M1070 428l36 7 32-9-34 17zm80 7c84-3 93-68 207-46-103-10-123 53-207 46z" />
      <path fill="#c2284c" d="M1132 447q90 1 137-31-75 57-137 31z" />
    </g>
    <path fill="url(#veil)" d="M0 0h1600v900H0z" />
  </svg>
</template>
