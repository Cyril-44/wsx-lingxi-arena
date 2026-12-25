import './victory.css';

// Only the result dialog owns the effect. Replacing dialog content also clears it on rematch.
export function celebrate(dialog: HTMLDialogElement) {
  const title = dialog.querySelector('#menuTitle');
  if (!title || title.classList.contains('winnerTitle')) return;
  title.classList.add('winnerTitle');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const banner = document.createElement('div');
  banner.className = 'victorySeal';
  banner.setAttribute('aria-hidden', 'true');
  banner.innerHTML = `<svg viewBox="-240 -110 480 220" fill="none">
    <defs>
      <linearGradient id="cupLight" x2="0" y2="1">
        <stop stop-color="#fffce4"/><stop offset=".46" stop-color="#ffdf78"/><stop offset="1" stop-color="#ef9339"/>
      </linearGradient>
      <g id="victoryWing" fill="url(#cupLight)">
        <path d="M53 -20 L199 -37 168 -20 51 -6Z"/>
        <path d="M49 -1 L145 -12 123 3 42 12Z"/>
        <path d="M37 17 L104 9 84 23 32 28Z"/>
      </g>
    </defs>
    <circle class="victoryRing" r="66" stroke="#ffdc7b" stroke-width="2"/>
    <g class="victoryWings"><use href="#victoryWing"/><use href="#victoryWing" transform="scale(-1 1)"/></g>
    <g class="victoryCup">
      <path d="M-26 -29H-44Q-44 5 -17 4 M26 -29H44Q44 5 17 4" stroke="#ffdc7b" stroke-width="6"/>
      <path d="M-30 -38H30Q29 4 5 14V27L20 33V39H-20V33L-5 27V14Q-29 4 -30 -38Z" fill="url(#cupLight)"/>
      <path fill="#77471e" d="M0 -29 4 -19 15 -18 7 -11 9 0 0 -6 -9 0 -7 -11 -15 -18 -4 -19Z"/>
    </g>
    <g class="victorySparks" fill="#fff5ae">
      <path id="spark" d="M0 -10 2 -2 9 0 2 2 0 10 -2 2 -9 0 -2 -2Z" transform="translate(0 -80)"/>
      <use href="#spark" x="86" y="32"/><use href="#spark" x="-86" y="32"/>
      <use href="#spark" x="136" y="94"/><use href="#spark" x="-136" y="94"/>
    </g>
  </svg><strong>胜 利</strong>`;
  dialog.append(banner);
  const remove = () => banner.remove();
  banner.onanimationend = e => { if (e.target === banner) remove(); };
  window.setTimeout(remove, 2200);
}
