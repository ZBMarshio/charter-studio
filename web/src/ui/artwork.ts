// Small, self-contained line drawings. No icon font, external image or network request.
const strokes = {
  reset: 'M3 11a9 9 0 1 1 2.5 7M3 4v7h7',
  fold: 'M14 4v16m-7-11 3 3-3 3',
  expand: 'M14 4v16m-4-11-3 3 3 3',
  control: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
  stage: 'M3 5h18v12H3zM8 21h8m-4-4v4',
  pivot: 'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  pose: 'M5 21v-1c0-3 3-5 7-5s7 2 7 5v1M16.5 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0',
  eyes: 'M1.5 12s4-7 10.5-7 10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  mouth: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 14q4 5 8 0M9 9v1m6-1v1',
  extras: 'M4 11 3 3l6 3q3-1 6 0l6-3-1 8q4 10-8 10T4 11ZM8 12v1m8-1v1m-5 3h2',
  chevron: 'm6 9 6 6 6-6',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM15.5 14a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  backdrop: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.01',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  copy: 'M8 8h12v13H8zM4 16V3h12',
  download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  check: 'm5 12 4 4L19 6',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  spark: 'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
} as const;

export type Icon = keyof typeof strokes;

function drawing(contents: string, box: string, className: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  // Only the static artwork below goes through this path. Rig text uses textContent.
  svg.innerHTML = contents;
  return svg;
}

export function icon(key: Icon): SVGSVGElement {
  const frame = key === 'fold' || key === 'expand'
    ? '<rect x="2.5" y="4" width="19" height="16" rx="3"/>' : '';
  return drawing(`${frame}<path d="${strokes[key]}"/>`, '0 0 24 24', 'sp-icon');
}

export function emblem(): SVGSVGElement {
  return drawing(`
    <path fill="#6382D6" d="M13 1Q14 12 24 14Q14 16 13 27Q11 16 1 14Q11 12 13 1Z"/>
    <path fill="#fff" d="m13 10 3 4-3 4-3-4z"/>
    <path fill="#E09F35" d="M23 0q.8 5 5 5-4.2.5-5 5-.7-4.5-5-5 4.3 0 5-5"/>
    <circle fill="#3CB0E5" cx="4" cy="23" r="2.2"/>`, '0 0 28 28', 'sp-emblem');
}

// Each preset gets a different silhouette or expression, with the same two eye colors.
export function expression(id: string): SVGSVGElement {
  const shy = id === 'shy_airplane';
  const smile = id === 'fang_smile' || id === 'happy_tail_wag';
  const wink = id === 'wink_tease';
  const glare = id === 'tsundere_glare';
  const smug = id === 'smug_giggle';
  const star = id === 'star_eyes';
  const heart = id === 'heart_eyes';
  const sweat = id === 'sweat_awkward';
  const gloom = id === 'speechless_gloom';
  const shades = id === 'cool_sunglasses';
  const flatEars = shy || gloom;
  const ears = flatEars
    ? 'M9 14 1 17Q1 7 12 9M29 9Q39 7 39 17L31 14'
    : 'M5 15 5 3Q5 0 15 8M25 8Q35 0 35 3L35 15';
  const eye = (x: number, color: string) => `
    <ellipse cx="${x}" cy="18" rx="2.4" ry="3.5" fill="${color}" stroke="#384869" stroke-width="1"/>
    <circle fill="white" cx="${x - .65}" cy="16.6" r=".9"/>`;
  const starEye = (x: number, color: string) => `
    ${eye(x, color)}
    <path fill="#FFFDF5" stroke="none" d="M${x} 15.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>`;
  const heartEye = (x: number, color: string) => `
    ${eye(x, color)}
    <path fill="#FF79A8" stroke="none" d="M${x} 20.1c-1.8-1.2-2.2-2.6-1.2-3.3.7-.5 1.2.1 1.2.5 0-.4.5-1 1.2-.5 1 .7.6 2.1-1.2 3.3z"/>`;
  const eyes = shades
    ? '<path fill="#10121A" stroke="none" d="M6.5 14.8h27v2.1h-2.2v1.8h-1.8v1.8h-6.6v-1.8h-1.8v-1.8h-2.2v1.8h-1.8v1.8h-6.6v-1.8H8.7v-1.8H6.5z"/><path fill="#FFFFFF" stroke="none" d="M10.8 16.5h2v1.4h-2zm1.8 1.4h1.6v1.4h-1.6zm12.6-1.4h2v1.4h-2zm1.8 1.4h1.6v1.4h-1.6z"/>'
    : smile ? '<path d="M10 18q3-6 6 0m8 0q3-6 6 0"/>'
    : shy ? '<path d="m10 16 6 2-6 2m20-4-6 2 6 2"/>'
    : gloom ? '<path d="M9.5 17.8h7m7 0h7"/><ellipse cx="13" cy="19.2" rx="1.8" ry="1.6" fill="#E09F35" stroke="#384869" stroke-width=".9"/><ellipse cx="27" cy="19.2" rx="1.8" ry="1.6" fill="#3CB0E5" stroke="#384869" stroke-width=".9"/>'
    : smug ? '<path d="M9.5 16.5q3.5 1.2 7 0m7 0q3.5 1.2 7 0"/><ellipse cx="12" cy="19" rx="2" ry="2.2" fill="#E09F35" stroke="#384869" stroke-width=".9"/><ellipse cx="26" cy="19" rx="2" ry="2.2" fill="#3CB0E5" stroke="#384869" stroke-width=".9"/>'
    : star ? starEye(13, '#E09F35') + starEye(27, '#3CB0E5')
    : heart ? heartEye(13, '#E09F35') + heartEye(27, '#3CB0E5')
    : (wink ? '<path d="m10 16 6 2-6 2"/>' : eye(glare || sweat ? 15 : 13, '#E09F35'))
      + eye(glare || sweat ? 29 : 27, '#3CB0E5')
      + (glare ? '<path d="m10 13 7 2m6 0 7-2"/>' : '');
  const fx = sweat
    ? '<path fill="#A6DBFF" stroke="#4F79B8" stroke-width="1.1" d="M31 7.5c1.8 2.8 2.5 4.4 2.5 5.4a2.5 2.5 0 0 1-5 0c0-1 .7-2.6 2.5-5.4Z"/>'
    : gloom
    ? '<path stroke="#35406B" stroke-width="1.25" d="M11 8v6.5M14.5 7.5v7.5M25.5 7.5v7.5M29 8v6.5"/>'
    : '';
  const mouth = smile || wink || star
    ? '<path fill="#F4A5AD" d="M16 21h8q-4 10-8 0Z"/><path fill="white" stroke="none" d="m20 21.6 1.4 2.8 1.4-2.8z"/>'
    : smug ? '<path d="M16 22.5q4 2.8 8-1"/>'
    : glare || shy || sweat || gloom ? '<path d="M18 23q2-2 4 0"/>' : '<path d="M16 21q2 3 4 0 2 3 4 0"/>';
  return drawing(`
    <g fill="#E1E9FC" stroke="#384869" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">
      <path d="${ears}"/>
      ${flatEars ? '' : '<path fill="#F6BEC6" stroke="none" d="M7 6v7l6-4zm26 0v7l-6-4z"/>'}
      <path fill="#F9FBFF" d="M6 13Q11 6 20 7Q29 6 34 13C42 24 31 29 20 29S-2 24 6 13Z"/>
      <path fill="#D8E4FE" stroke="none" d="M10 11q8-6 17-2l-6 4v-3l-5 3v-3z"/>
      <path stroke="${shy || heart ? '#F19CA9' : '#F7C4CA'}" stroke-width="${shy || heart ? 4 : 2.4}" d="M7 22h4m18 0h4"/>
      <g fill="none">${eyes}${mouth}${fx}</g>
    </g>`, '0 0 40 32', 'sp-face');
}

export function framing(index: number): SVGSVGElement {
  const portraits = [
    'M18 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10 18l1-4q4.5-4 9 0l1 4m-8-2v7m5-7v7',
    'M19 10a4 4 0 1 1-8 0 4 4 0 1 1 8 0M8 22q0-6 7-6t7 6',
    'M22 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 24q8-6 16 0',
  ];
  return drawing(`<path d="M3 9V4h5m14 0h5v5M3 19v5h5m14 0h5v-5${portraits[index]}"/>`,
    '0 0 30 28', 'sp-icon sp-framing');
}
