import { writeFileSync } from 'node:fs';
import { defs, backdrop, ring, necklace, earrings, bracelet, sparkle, crescentPath, roundBrilliant, pearl } from './gen-art.mjs';
const dir = new URL('../assets/images/', import.meta.url).pathname;
const save = (n, s) => writeFileSync(dir + n, s);

// Hero: wide editorial composition, ring + necklace + earrings on velvet with a large moon
{
  const id = 'hero', w = 1400, h = 1600;
  const moon = '<circle cx="560" cy="380" r="330" fill="url(#moon' + id + ')"/><circle cx="560" cy="380" r="330" fill="none" stroke="#F1DCAE" stroke-opacity="0.25" stroke-width="2"/>' +
    '<circle cx="900" cy="340" r="46" fill="#0B0C10" opacity="0.08"/><circle cx="1060" cy="520" r="70" fill="#0B0C10" opacity="0.06"/><circle cx="1010" cy="300" r="26" fill="#0B0C10" opacity="0.07"/>' +
    '<circle cx="560" cy="380" r="390" fill="none" stroke="#C5A46D" stroke-opacity="0.18" stroke-width="1.5" stroke-dasharray="2 14"/>';
  const moonGrad = '<radialGradient id="moon' + id + '" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#FFF9EC"/><stop offset="0.55" stop-color="#E9DDBF"/><stop offset="1" stop-color="#B9A47A"/></radialGradient>' +
    '<radialGradient id="moonglow' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#F1DCAE" stop-opacity="0.35"/><stop offset="1" stop-color="#F1DCAE" stop-opacity="0"/></radialGradient>';
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Silver Cloud high jewelry: a diamond solitaire, a halo pendant and drop earrings beneath a full moon">';
  s += defs(id, 'platinum', 'diamond', 'night').replace('</defs>', moonGrad + '</defs>');
  s += backdrop(id, w, h, 'night', 5);
  s += '<circle cx="560" cy="380" r="600" fill="url(#moonglow' + id + ')"/>' + moon;
  // clouds drifting across the moon
  s += '<g opacity="0.55"><ellipse cx="820" cy="640" rx="300" ry="70" fill="#1B1D27"/><ellipse cx="1040" cy="690" rx="360" ry="80" fill="#14161E"/><ellipse cx="1180" cy="600" rx="200" ry="60" fill="#1E202B"/></g>';
  s += '<g opacity="0.18" filter="url(#soft' + id + ')"><ellipse cx="760" cy="700" rx="380" ry="60" fill="#C9D0DA"/><ellipse cx="1120" cy="760" rx="300" ry="50" fill="#C9D0DA"/></g>';
  // pieces
  s += '<g transform="translate(420 40) scale(1.25)">' + necklace(id + 'n', { gem: 'moonstone', halo: true }) + '</g>';
  s += '<defs>' + defs(id + 'g', 'champagne', 'sapphire', 'night').slice(6, -7) + defs(id + 'e', 'white', 'emerald', 'night').slice(6, -7) + defs(id + 'n', 'platinum', 'moonstone', 'night').slice(6, -7) + '</defs>';
  s += '<g transform="translate(-120 560) scale(1.15)">' + ring(id + 'g', { gem: 'diamond', pave: true }) + '</g>';
  s += '<g transform="translate(700 560) scale(0.85)">' + earrings(id + 'e', { gem: 'emerald', drop: true }) + '</g>';
  s += sparkle(300, 300, 26, 0.8, '#F1DCAE') + sparkle(1240, 980, 20, 0.7) + sparkle(180, 1180, 16, 0.6, '#F1DCAE') + sparkle(660, 180, 14, 0.7);
  // pedestal
  s += '<ellipse cx="700" cy="1500" rx="620" ry="60" fill="#050507" opacity="0.6"/>';
  s += '</svg>';
  save('hero-maison.svg', s);
}

// Lookbook panels
function panel(name, label, metal, gem, bg, body, seed) {
  const id = 'lb' + seed, w = 900, h = 1200;
  save(name, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + label + '">' + defs(id, metal, gem, bg) + backdrop(id, w, h, bg, seed) + '<g transform="translate(50 200)">' + body(id) + '</g></svg>');
}
panel('lookbook-craft.svg', 'Master jeweller setting a diamond in platinum', 'platinum', 'diamond', 'velvet', (id) => ring(id, { gem: 'diamond', halo: false, pave: true }), 101);
panel('lookbook-stones.svg', 'Ceylon sapphires selected for the atelier', 'white', 'sapphire', 'night', (id) => necklace(id, { gem: 'sapphire', drop: true }), 102);
panel('lookbook-coffret.svg', 'Velvet-lined Silver Cloud presentation coffret', 'champagne', 'moonstone', 'ivory', (id) => {
  let o = '';
  // open coffret
  o += '<ellipse cx="400" cy="760" rx="330" ry="40" fill="url(#shadow' + id + ')"/>';
  o += '<path d="M 90 330 L 710 330 L 740 420 L 60 420 Z" fill="#1A1B22"/>';
  o += '<path d="M 110 346 L 690 346 L 712 406 L 88 406 Z" fill="#2A2130"/>';
  o += '<path d="M 120 352 L 680 352 L 694 400 L 106 400 Z" fill="#33283A"/>';
  o += '<g transform="translate(400 376) scale(0.42) translate(-400 -560)">' + necklace(id, { gem: 'moonstone', crescent: true }) + '</g>';
  o += '<path d="M 60 420 L 740 420 L 720 740 L 80 740 Z" fill="#121319"/>';
  o += '<path d="M 80 440 L 720 440 L 704 720 L 96 720 Z" fill="#241C2B"/>';
  o += '<path d="M 60 420 L 740 420 L 740 436 L 60 436 Z" fill="#C5A46D" opacity="0.8"/>';
  o += '<rect x="330" y="556" width="140" height="44" rx="4" fill="none" stroke="#C5A46D" stroke-width="2" opacity="0.8"/>';
  o += '<text x="400" y="586" text-anchor="middle" font-family="Cormorant Garamond, Georgia, serif" font-size="24" letter-spacing="6" fill="#C5A46D">SILVER CLOUD</text>';
  return o;
}, 103);

// Occasion tiles (square)
const occ = [
  ['engagement', 'platinum', 'diamond', 'velvet', (id) => ring(id, { gem: 'diamond', pave: true })],
  ['anniversary', 'champagne', 'sapphire', 'night', (id) => ring(id, { gem: 'diamond', three: true })],
  ['milestone', 'white', 'moonstone', 'night', (id) => necklace(id, { gem: 'moonstone', halo: true })],
  ['heirloom', 'sterling', 'moonstone', 'velvet', (id) => bracelet(id, { gem: 'moonstone', cuff: true })],
  ['bridal', 'platinum', 'pearl', 'ivory', (id) => earrings(id, { gem: 'pearl', pearlDrop: true })],
  ['vault', 'platinum', 'diamond', 'night', (id) => necklace(id, { gem: 'diamond', riviere: true })],
];
occ.forEach(([k, m, g, bg, body], i) => {
  const id = 'oc' + i;
  save('occasion-' + k + '.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800" role="img" aria-label="' + k + ' jewelry">' + defs(id, m, g, bg) + backdrop(id, 800, 800, bg, 200 + i * 7) + body(id) + '</svg>');
});

// Logo mark + favicon
const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F1DCAE"/><stop offset="0.5" stop-color="#C5A46D"/><stop offset="1" stop-color="#8E6E38"/></linearGradient></defs><path d="' + crescentPath(34, 30, 22, 0.62, -25) + '" fill="url(#lg)"/><path d="M14 50 Q18 42 26 43 Q29 36 38 38 Q44 34 49 40 Q57 40 56 47 Q56 52 50 52 L18 52 Q13 52 14 50 Z" fill="#C9D0DA" opacity="0.9"/><path d="M50 14 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6z" fill="#F1DCAE"/></svg>';
save('logo-mark.svg', logo);
save('../favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0B0C10"/>' + logo.replace(/^<svg[^>]*>/, '').replace('</svg>', '') + '</svg>');
console.log('editorial ok');
