/**
 * Procedural SVG icons. Each recipe is a few primitives in a 48×48 box; the frame is a glossy amber-glass droplet
 * tinted with the item's colour so icons read as "things suspended in resin".
 */
const P: Record<string, string> = {
  drop: '<path d="M24 8 C30 18 35 24 35 30 A11 11 0 0 1 13 30 C13 24 18 18 24 8Z"/>',
  lash: '<path d="M10 36 C16 10 34 10 38 20" fill="none" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="20" r="4"/>',
  orbit: '<circle cx="24" cy="24" r="5"/><circle cx="24" cy="24" r="14" fill="none" stroke-width="2.5" stroke-dasharray="4 4"/><circle cx="38" cy="24" r="4"/><circle cx="17" cy="12" r="3.5"/>',
  beam: '<path d="M8 30 L40 14 L42 20 L10 36Z"/><circle cx="10" cy="33" r="5"/>',
  trail: '<ellipse cx="18" cy="34" rx="11" ry="5"/><ellipse cx="32" cy="27" rx="8" ry="4" opacity=".7"/><ellipse cx="38" cy="19" rx="5" ry="3" opacity=".45"/>',
  homing: '<path d="M12 36 C14 18 26 14 34 14" fill="none" stroke-width="3" stroke-dasharray="3 3"/><path d="M30 8 L42 14 L30 20Z"/>',
  spines: '<path d="M24 6 L27 24 L24 42 L21 24Z"/><path d="M6 24 L24 21 L42 24 L24 27Z"/><path d="M11 11 L26 22 L37 37 L22 26Z" opacity=".6"/>',
  static: '<path d="M27 6 L14 26 L23 26 L19 42 L34 20 L25 20Z"/>',
  bolt: '<path d="M27 6 L14 26 L23 26 L19 42 L34 20 L25 20Z"/>',
  well: '<path d="M24 24 m-14 0 a14 14 0 1 0 28 0 a10 10 0 1 0 -20 0 a6 6 0 1 0 12 0" fill="none" stroke-width="3.5"/>',
  mimic: '<circle cx="18" cy="26" r="9"/><circle cx="32" cy="22" r="7" opacity=".75"/><circle cx="15" cy="24" r="1.8" fill="#000"/><circle cx="21" cy="24" r="1.8" fill="#000"/>',
  pulse: '<circle cx="24" cy="24" r="6"/><circle cx="24" cy="24" r="12" fill="none" stroke-width="3"/><circle cx="24" cy="24" r="18" fill="none" stroke-width="2" opacity=".6"/>',
  bomb: '<circle cx="22" cy="28" r="12"/><path d="M30 18 L36 10" stroke-width="3" fill="none"/><circle cx="37" cy="9" r="3"/>',
  arrow: '<path d="M8 24 L32 24" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M28 14 L42 24 L28 34Z"/>',
  bloat: '<circle cx="24" cy="26" r="15"/><circle cx="19" cy="22" r="3" fill="#000"/><circle cx="29" cy="22" r="3" fill="#000"/>',
  clock: '<circle cx="24" cy="24" r="15" fill="none" stroke-width="4"/><path d="M24 14 L24 24 L32 28" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  crystal: '<path d="M24 6 L32 18 L28 42 L20 42 L16 18Z"/>',
  echo: '<circle cx="16" cy="24" r="7"/><circle cx="28" cy="24" r="6" opacity=".6"/><circle cx="37" cy="24" r="4" opacity=".35"/>',
  egg: '<ellipse cx="24" cy="26" rx="11" ry="15"/>',
  eggs: '<ellipse cx="17" cy="28" rx="8" ry="11"/><ellipse cx="31" cy="26" rx="8" ry="11" opacity=".75"/>',
  eye: '<path d="M6 24 Q24 6 42 24 Q24 42 6 24Z"/><circle cx="24" cy="24" r="6" fill="#000"/>',
  fang: '<path d="M14 10 L22 10 L18 38Z"/><path d="M26 10 L34 10 L30 34Z"/>',
  flame: '<path d="M24 6 C34 18 36 26 32 34 A9 9 0 0 1 16 34 C12 26 18 22 20 14 C22 20 26 20 24 6Z"/>',
  heart: '<path d="M24 40 C8 28 8 14 17 12 C21 11 24 15 24 17 C24 15 27 11 31 12 C40 14 40 28 24 40Z"/>',
  hollow: '<circle cx="24" cy="24" r="15" fill="none" stroke-width="6"/>',
  hourglass: '<path d="M14 8 L34 8 L26 24 L34 40 L14 40 L22 24Z"/>',
  magnet: '<path d="M12 10 L12 26 A12 12 0 0 0 36 26 L36 10 L28 10 L28 26 A4 4 0 0 1 20 26 L20 10Z"/>',
  mouth: '<path d="M8 22 Q24 40 40 22 Q24 28 8 22Z"/><path d="M14 24 L16 29 L18 25 M22 26 L24 31 L26 26 M30 25 L32 29 L34 24" fill="#fff" stroke="none"/>',
  pill: '<g transform="rotate(-40 24 24)"><rect x="8" y="16" width="32" height="16" rx="8"/><rect x="24" y="16" width="16" height="16" rx="8" fill="#fff" opacity=".85"/><rect x="24" y="16" width="8" height="16" fill="#fff" opacity=".85"/></g>',
  plus: '<path d="M20 8 H28 V20 H40 V28 H28 V40 H20 V28 H8 V20 H20Z"/>',
  recall: '<circle cx="24" cy="24" r="6"/><path d="M8 8 L18 18 M40 8 L30 18 M8 40 L18 30 M40 40 L30 30" stroke-width="4" stroke-linecap="round"/>',
  ring: '<circle cx="24" cy="24" r="14" fill="none" stroke-width="6"/>',
  shield: '<path d="M24 6 L38 12 C38 28 32 36 24 42 C16 36 10 28 10 12Z"/>',
  skull: '<path d="M24 8 C34 8 38 16 38 22 C38 28 34 30 32 32 L32 38 L16 38 L16 32 C14 30 10 28 10 22 C10 16 14 8 24 8Z"/><circle cx="19" cy="22" r="4" fill="#000"/><circle cx="29" cy="22" r="4" fill="#000"/>',
  snow: '<path d="M24 6 V42 M8 15 L40 33 M8 33 L40 15" stroke-width="4" stroke-linecap="round"/>',
  split: '<circle cx="16" cy="28" r="9"/><circle cx="32" cy="20" r="7"/><circle cx="34" cy="34" r="4"/>',
  sun: '<circle cx="24" cy="24" r="9"/><path d="M24 4 V10 M24 38 V44 M4 24 H10 M38 24 H44 M10 10 L14 14 M34 34 L38 38 M10 38 L14 34 M34 14 L38 10" stroke-width="3.5" stroke-linecap="round"/>',
  thorn: '<path d="M8 40 L24 8 L40 40 L30 30 L24 38 L18 30Z"/>',
  twin: '<circle cx="17" cy="24" r="9"/><circle cx="31" cy="24" r="9" opacity=".7"/>',
  weight: '<path d="M12 40 L16 18 L32 18 L36 40Z"/><circle cx="24" cy="13" r="5" fill="none" stroke-width="3"/>',
  wing: '<path d="M8 32 C14 10 30 8 42 10 C34 16 30 22 28 32Z"/>',
};

export function iconSvg(id: string, color: number, size = 48): string {
  const hex = '#' + color.toString(16).padStart(6, '0');
  const body = P[id] ?? '<circle cx="24" cy="24" r="10"/>';
  const gid = 'g' + id + color.toString(16);
  return `<svg class="icon" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
    <defs><radialGradient id="${gid}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff6dc" stop-opacity=".9"/><stop offset=".35" stop-color="${hex}" stop-opacity=".55"/><stop offset="1" stop-color="#2a1404" stop-opacity=".85"/></radialGradient></defs>
    <circle cx="24" cy="24" r="22.5" fill="url(#${gid})" stroke="${hex}" stroke-opacity=".9" stroke-width="1.5"/>
    <g transform="translate(24 24) scale(.62) translate(-24 -24)" fill="#fff8ea" stroke="#fff8ea">${body}</g>
    <ellipse cx="17" cy="12" rx="8" ry="4" fill="#fff" opacity=".35"/>
  </svg>`;
}
