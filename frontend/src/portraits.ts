import { routes } from '../../shared/routes';
import { validCard, type Card } from '../../shared/cards.ts';
import { endpoints } from './config.ts';
import { CAST, POWERS } from '../../shared/powers.ts';
// 双色版画风剪影，用同一张图绘制选手卡、战斗头像和必杀技横幅。
const inkLayers = [
  // 每项是头部剪影、亮色块、面部装饰，以及衣装。
  [
    'M153 228L106 200 137 201 75 129 152 160 115 69 185 122 183 40 223 99 281 18 278 83 372 42 332 108 389 93 324 166 314 210 268 231Z',
    'M133 103L199 150 172 141 199 174ZM206 81L228 123 259 70 224 157ZM277 105L342 63 301 122 323 112 265 164 282 120 247 141Z',
    '<g transform="rotate(-12 244 175)"><rect x="154" y="144" width="181" height="54" rx="15" fill="P" stroke="K" stroke-width="8"/><path d="M162 153h83l-16 34h-53zm93 0h71l-11 34h-55z" fill="K"/><path d="M172 158h45l-28 18h-9zm96 0h42l-29 18z"/><path d="M163 157h-15v27h15z"/></g>',
    'M98 260L201 331 196 309 261 377 299 320 369 277 308 360 364 329 290 417 150 355Z',
  ],
  [
    'M160 258Q79 286 24 200 92 244 119 174 143 59 216 92 259 35 316 86 355 117 332 208L398 342 244 323 215 279Q98 366 45 282 115 312 160 258Z',
    'M242 95Q316 38 326 131 300 95 242 95M213 116Q149 115 130 204 164 152 213 116M143 255Q99 271 64 238 101 252 143 231M338 250L378 313 345 299Z',
    '<path d="M142 177Q203 179 242 72 266 151 354 190L285 139 278 172 247 144 193 184Z" fill="K"/><circle cx="134" cy="143" r="66" fill="none" stroke="P" stroke-width="9"/><circle cx="134" cy="143" r="39" fill="K"/><path d="M118 141L147 128 132 158Z"/><path d="M195 209L216 278 183 245ZM315 197L332 251 314 240Z" />',
    'M82 338L205 289 195 330 251 402 310 326 313 300 358 319 287 418 236 436Z',
  ],
  [
    'M165 250L114 177 139 186 97 136 134 132 119 86 196 84 235 46 305 80 362 62 341 121 364 147 328 201 327 259 221 217Z',
    'M127 106L217 156 166 133 149 135ZM210 91L240 64 304 94 256 94 239 123ZM281 118L342 81 304 138 315 107Z',
    '<path d="M143 179L221 167 246 186 303 134 359 151 313 233 241 279Z" fill="K" stroke="P" stroke-width="5"/><path d="M164 185L216 178 233 195 193 203ZM257 188L305 151 344 157 304 187Z"/><path d="M195 212L232 205 236 252ZM264 197L304 190 256 255Z" fill="P"/><path d="M258 159L276 113 269 164 251 180Z" />',
    'M115 292L221 370 250 421 167 353ZM268 383L350 294 335 335 267 422Z',
  ],
  [
    'M149 267Q85 244 130 189 94 159 136 130 117 70 195 93 218 45 262 79 330 42 326 106 386 96 346 181 360 243 311 248L224 211Z',
    'M127 155Q128 115 180 133L161 105 213 133Q170 128 127 155M222 96Q253 62 283 97 260 85 222 96M271 141Q353 83 334 133L313 116Z',
    '<path d="M141 226C86 54 351 -12 348 198" fill="none" stroke="P" stroke-width="12"/><g stroke="K" stroke-width="8"><circle cx="147" cy="216" r="41" fill="P"/><circle cx="147" cy="216" r="29"/><circle cx="344" cy="194" r="26"/></g><path d="M124 214h10l6-18 10 39 6-20h14" fill="none" stroke="K" stroke-width="6"/><path d="M256 115l11 17 20-5-12 16 10 19-20-9-15 14 4-22-18-10 18-2Z" fill="P"/>',
    'M25 375L122 318 185 358 150 359 201 412 153 396 84 367ZM236 338L270 373 344 304 305 392Z',
  ],
  [
    'M161 254Q105 206 136 120L196 91Q134 18 223 30 284 5 289 69L328 112 343 194 272 216 196 212Z',
    'M189 71Q162 39 199 41L232 69 205 52ZM218 99L269 42 248 91 273 79 307 131 256 106 199 164ZM151 153L177 115 184 137Z',
    '<path d="M136 161Q250 104 328 131L342 160 226 162 151 199Z" fill="P" stroke="K" stroke-width="7"/><path d="M223 148L290 131 258 154ZM148 174L73 158 123 188 57 218 155 196Z"/><path d="M211 234L253 214 305 221 259 284Z" fill="K"/><path d="M213 241L245 224 232 246Z"/>',
    'M54 336L90 267 142 259 187 286 211 346 164 322 179 333 115 316 102 364ZM313 311L381 272 414 314 347 329 339 390 296 353Z',
  ],
  [
    'M138 237L29 153 126 166 46 84 168 133 163 72 212 108 323 71 310 102 372 116 296 206Z',
    'M73 110L188 151 186 116 231 137 299 99 256 146 297 141 229 184Z',
    '<path d="M59 133L337 151 315 184 214 208 141 177Z" fill="P" stroke="K" stroke-width="7"/><path d="M85 148L277 159 213 189 208 167ZM309 154L327 154 290 179Z" /><path d="M163 211L119 177 138 213 47 203 138 224Z" fill="P"/>',
    'M345 281L245 369 193 333 24 308 173 314 263 341ZM40 342L192 361 235 405Z',
  ],
  [
    'M118 334L95 271Q145 202 135 149 151 84 210 89 266 59 319 106 336 127 333 218 380 289 360 324 389 365 260 357Z',
    'M160 152Q164 87 239 110 182 111 160 152M253 104Q320 85 322 154L289 122ZM142 241L126 287 163 320Z',
    '<path d="M144 194L164 141 312 122 333 162 276 167 268 148 265 169 206 177 198 159 188 185Z" fill="K"/><path d="M121 112L184 145 341 86 190 148 125 148ZM143 145L71 254 154 163 164 284 173 156Z"/><circle cx="161" cy="142" r="15" fill="P"/><g fill="none" stroke="P" stroke-width="3"><path d="M55 157L390 285 120 340 425 144M58 279L408 212 71 384"/></g>',
    'M108 297Q220 322 300 414L188 377ZM239 331L318 286 256 351Z',
  ],
  [
    'M140 236L83 123 147 158 104 43 189 109 206 61 251 104 302 68 304 104 379 33 337 172 368 147 310 240Z',
    'M108 54L180 161 160 150ZM203 85L267 149 209 123ZM304 145L367 61 331 141 340 92Z',
    '<path d="M185 205L237 194 260 210 319 174 298 231 249 291Z" fill="K"/><path d="M200 209L226 264 242 249 250 276 265 242 280 249 304 201 264 222 249 242 228 222Z"/><path d="M248 98L264 135 254 175 240 133Z" fill="P"/>',
    'M43 239L192 322 253 402 116 306 124 329ZM270 367L319 295 433 214 365 303 381 299Z',
  ],
  [
    'M135 218L110 165 132 121 101 115 159 86 131 68 182 68Q132 0 218 13L248 46 240 62 301 48 281 71 363 87 332 103 357 159 318 206 314 155 215 137 158 183 167 238Z',
    'M120 125L205 93 311 97 340 119 210 114 142 151ZM134 134L1 44 33 96 1 91 153 164 9 180 53 198 20 223 158 163Z',
    '<path fill="K" d="M144 149L262 112 201 163 212 135 174 193 155 181ZM181 178L241 193 232 197ZM276 188L319 164 310 181Z"/><path fill="P" d="M211 251L278 241 261 281 247 288Z"/><path fill="K" d="M213 250L275 238 270 247Z M264 471L313 341 295 281 378 241 383 320 453 401 443 480Z"/><path d="M298 301L350 273 378 284 360 311 323 310 367 321 350 336 305 329ZM241 373H300V382H241ZM223 413H280V421H223Z"/><path fill="P" stroke="#111321" stroke-width="7" d="M330 315L313 267 318 211 344 196 366 201 389 192 435 230 425 286 390 338Z"/><path fill="K" d="M315 249L363 231 401 247 371 247 380 268 363 245ZM361 201L350 234 348 203ZM389 196L380 236 373 225ZM409 216L400 239 395 227ZM324 277L400 297 328 287ZM339 300L403 305 394 313Z"/>',
    'M116 278L219 320 269 351 243 358 145 327ZM272 346L318 315 283 361 246 480 235 480Z',
  ],
  [
    'M125 250L86 172 118 143 102 78 174 111 211 42 242 102 311 62 300 121 372 103 335 178 354 235 286 268Z',
    'M128 114L190 149 170 139ZM222 91L254 58 276 113 242 132ZM300 129L356 91 319 157Z',
    '<path d="M132 173L215 150 259 171 321 142 347 179 291 222 216 238 151 211Z" fill="P" stroke="K" stroke-width="7"/><path d="M162 184L215 169 239 187 199 202ZM270 183L318 163 300 197Z"/><path d="M205 235L251 223 276 239 241 269Z" fill="P"/><path d="M345 183L402 146 389 194 350 220Z" fill="K"/>',
    'M78 340L190 294 242 354 200 397 125 369ZM266 337L355 287 405 330 323 400Z',
  ],
  [
    'M114 245Q77 175 122 109L94 75 171 90Q229 21 316 80L377 57 351 115Q380 174 326 248L313 193 256 151 167 207 156 273Z',
    'M105 87L170 111 135 118ZM146 148Q221 54 303 88L247 91 218 134 216 107ZM328 103L365 70 337 117ZM125 161L139 233 116 201Z',
    '<path d="M158 161Q226 67 322 124L359 167 304 141 260 185 268 140 198 180 224 136 148 199Z" fill="K"/><path d="M186 235L222 209 262 227 303 202 317 222 269 286 241 294Z" fill="K"/><path d="M203 236L245 254 301 220 265 261 241 269Z"/><path d="M117 115L154 147 125 187 91 150Z M335 91L363 118 339 149 312 121Z" fill="P" stroke="K" stroke-width="6"/><path d="M122 127L140 148 124 172 106 149ZM339 104L350 119 339 135 326 120Z"/>',
    'M74 350L188 296 229 368 167 336 111 390ZM270 357L367 286 323 347 385 326 287 416 236 436ZM145 375L192 387 237 433 180 407Z',
  ],
  [
    'M99 337Q41 295 104 203L96 62 165 103Q198 42 279 73L356 42 349 132Q395 177 347 244L425 328 312 304 266 228 163 233 133 322 64 369Z',
    'M109 88L160 128 129 172ZM335 72L318 138 291 107ZM109 245L71 308 127 279ZM345 175L337 236 383 288 342 274Z',
    '<path fill="K" d="M122 185L160 110 212 85 292 86 349 173 281 132 251 173 215 133 168 196 175 154Z"/><path fill="P" stroke="K" stroke-width="6" d="M126 89L199 122 230 45 265 105 335 58 302 143 241 166 163 141Z"/><path fill="#12775c" d="M205 119L231 72 261 116 240 153ZM138 180L176 218 147 245 119 212ZM310 191L342 167 348 207 315 227Z"/><path fill="P" d="M149 199L165 218 143 223ZM325 204L339 178 340 196Z"/><path fill="K" d="M179 211L207 221 188 224ZM284 209L309 193 303 209Z"/>',
    'M85 329L97 291 157 315 146 274 246 350 324 264 319 312 392 282 364 340 409 316 305 400 259 428 109 342Z',
  ],
];
function printPortrait(index: number, color: string) {
  if (!inkLayers[index]) {
    const number = String(index + 1).padStart(2, '0');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">
      <rect width="480" height="480" fill="#15182c"/>
      <path d="M0 0H480L0 370Z M480 480H100L480 180Z" fill="${color}" opacity=".34"/>
      <circle cx="240" cy="179" r="118" fill="#111426" stroke="${color}" stroke-width="8"/>
      <text x="240" y="223" fill="${color}" font-family="sans-serif" font-weight="900" font-size="132" text-anchor="middle">${number}</text>
      <path d="M20 480L58 380L203 314H277L422 380L460 480" fill="${color}"/>
    </svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  const [hair, shine, details, coat] = inkLayers[index];
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="840" height="840">
  <defs><pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(26)"><circle cx="2" cy="2" r="1.2" fill="#101221"/></pattern></defs>
  <rect width="480" height="480" fill="#f5efdf"/><circle cx="242" cy="235" r="184" fill="${color}"/><circle cx="243" cy="232" r="194" fill="none" stroke="${color}" stroke-width="2"/>
  <path d="M0 129L200 0H0ZM0 175L325 0 0 220ZM480 389L332 480H480ZM338 408L480 155V480Z" fill="url(#dots)" opacity=".45"/>
  <path d="M0 338L477 85 416 128 467 114 63 351 142 287ZM33 236L115 184 78 215Z" fill="${color}"/>
  <g transform="rotate(-6 240 220)" fill="#111321">
  <path d="${hair}"/>
  <path d="M191 193Q206 273 156 294L125 274 68 262 87 311 3 388 -70 548H529L465 378 391 319 398 257 300 281 283 197Z"/>
  <path d="M137 193L168 165 171 142 263 108 326 142 316 212 301 241 254 293 198 266 166 225Z" fill="#f6f0db" stroke="#111321" stroke-width="6"/>
  <path d="M158 189L194 221 191 190 226 168 229 202 261 168 273 214 260 225 272 236 272 226 287 219 278 188 307 166 306 219 270 275 301 237 319 165 287 127 167 155Z" fill="${color}"/>
  <path d="M199 243L247 216 312 226 299 250 256 299 197 268ZM177 182L243 193 226 209 201 207ZM279 188L319 172 303 201 285 202Z"/>
  <path d="M195 191L220 197 227 202 207 201ZM294 191L308 183 300 195Z" fill="#fffdf3"/>
  <path d="M213 201L238 214 202 211ZM276 209L306 201 297 206ZM173 149L232 151 167 173Z" />
  <path d="${shine}" fill="${color}"/>
  <path d="M141 260L215 307 297 295 356 267 303 337 242 356 119 296Z" fill="${color}"/>
  <path d="M155 294L263 337 309 321 237 319ZM33 401L130 364 80 418 171 393 205 463 91 482Z" />
  <path d="${coat}" fill="${color}"/>
  <path d="M43 397L113 327 138 340 106 339ZM249 329L161 296 239 314 313 302ZM294 425L370 329 391 351 371 343ZM38 418L113 390 57 439ZM254 241L285 231 259 236Z" fill="#faf4e4"/>
  <g fill="${color}">${details.replace(/"P"/g, '"#faf4e4"').replace(/"K"/g, '"#111321"')}</g></g>
  <path d="M0 364L197 316 24 392 133 373 0 436ZM326 360L480 246V269Z" fill="#f6f0df"/>
  <path d="M0 407L264 345 0 436ZM364 356L480 292V328Z" fill="${color}"/>
  <path d="M0 399L127 322 0 356ZM460 387L347 458 480 429Z" fill="url(#dots)"/>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(body);
}

type Portrait = (typeof CAST)[number] & {
  image: HTMLImageElement;
  index: number;
  url: string;
  custom?: boolean;
  revision: number;
  zoom: number;
  cx: number;
  cy: number;
};
const players: Portrait[] = CAST.map((data, index) => {
  const url = printPortrait(index, data.color);
  const image = new Image();
  image.src = url;
  return { ...data, index, image, url, revision: 0, zoom: 1, cx: 50, cy: 50 };
});
function paintPortrait(
  c: CanvasRenderingContext2D,
  card: Portrait,
  x: number,
  y: number,
  w: number,
  h: number,
  closeUp = false,
) {
  const img = card.image;
  if (!img.naturalWidth) return;
  const cut = card.custom ? 1 : closeUp ? 0.59 : 1;
  const sx = card.custom ? card.cx / 100 : 0.49,
    sy = card.custom ? card.cy / 100 : closeUp ? 0.31 : 0.38;
  const scale = (Math.min(img.naturalWidth / w, img.naturalHeight / h) * cut) / card.zoom;
  c.drawImage(
    img,
    (img.naturalWidth - w * scale) * sx,
    (img.naturalHeight - h * scale) * sy,
    w * scale,
    h * scale,
    x,
    y,
    w,
    h,
  );
}
function fillCanvas(canvas: HTMLCanvasElement, card: Portrait, closeUp = false) {
  const render = () => paintPortrait(canvas.getContext('2d')!, card, 0, 0, canvas.width, canvas.height, closeUp);
  if (card.image.complete) render();
  else card.image.addEventListener('load', render, { once: true });
}
function cardLabel(p: number) {
  const c = players.find(v => v.p === p);
  return c ? [c.alias, c.ability].filter(Boolean).join(' · ') : POWERS[p].name;
}
async function applyCard(card: Card) {
  if (!validCard(card)) throw Error('角色资料无效');
  const target = players.find(v => v.p === card.p)!;
  if (target.revision >= card.revision) return;
  const image = new Image();
  image.src = card.image || target.url;
  await image.decode();
  if (target.revision >= card.revision) return;
  Object.assign(target, {
    image, custom: !!card.image, revision: card.revision,
    alias: card.alias || CAST[target.index].alias,
    ability: card.ability,
  });
  window.dispatchEvent(new Event('cards-updated'));
}
let since = 0, syncing = false;
async function syncCards() {
  if (!endpoints.profile || syncing || document.hidden) return;
  syncing = true;
  try {
    const response = await fetch(new URL(routes.cards + '?since=' + since, endpoints.profile), {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return;
    const { cards } = await response.json();
    if (!Array.isArray(cards) || cards.length > players.length) return;
    for (const card of cards) {
      if (!validCard(card) || card.revision <= since) return;
      await applyCard(card);
      since = card.revision;
    }
  } catch {
    // Keep the most recent working portraits during a network outage.
  } finally {
    syncing = false;
  }
}
export { players, fillCanvas, paintPortrait, syncCards, applyCard, cardLabel };
