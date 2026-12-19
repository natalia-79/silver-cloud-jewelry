/* Silver Cloud — live jewelry renderer for the Bespoke Custom Studio. Generated from tools/gen-art.mjs */
(function () {
// Generates art-directed SVG jewelry illustrations for Silver Cloud.

const METALS = {
  platinum: { hi: "#FFFFFF", light: "#EEF2F6", mid: "#C3CCD6", dark: "#7C8794", deep: "#4C5560" },
  champagne: { hi: "#FFF6DF", light: "#F1DCAE", mid: "#C5A46D", dark: "#8E6E38", deep: "#5C4520" },
  sterling: { hi: "#FFFFFF", light: "#E6EAEF", mid: "#B9C1CB", dark: "#737D89", deep: "#454D57" },
  white: { hi: "#FFFFFF", light: "#F3F5F7", mid: "#D3D9E0", dark: "#8E98A4", deep: "#59626C" },
};
const GEMS = {
  diamond: { hi: "#FFFFFF", light: "#EAF2FA", mid: "#BCD0E3", dark: "#6E8AA6", deep: "#34506B", glow: "#DCEBFA" },
  moonstone: { hi: "#FFFFFF", light: "#E6F0FF", mid: "#AFC8EE", dark: "#6F8DBE", deep: "#3B5480", glow: "#CFE0FF" },
  sapphire: { hi: "#9DBBFF", light: "#4D74D6", mid: "#2347A0", dark: "#122A66", deep: "#08163A", glow: "#5C86E8" },
  pearl: { hi: "#FFFFFF", light: "#FBF6EE", mid: "#E9DCCB", dark: "#C3AE97", deep: "#8C7966", glow: "#FFF4E4" },
  emerald: { hi: "#A9F0CF", light: "#3FBF86", mid: "#15855A", dark: "#0A5238", deep: "#04281C", glow: "#4ED39A" },
};

let uid = 0;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const f = (n) => Number(n).toFixed(1);

function defs(id, metal, gem, bg = "velvet") {
  const m = METALS[metal] || METALS.platinum, g = GEMS[gem] || GEMS.diamond;
  const bgs = {
    velvet: '<radialGradient id="bg' + id + '" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#2A2C36"/><stop offset="0.45" stop-color="#15161D"/><stop offset="1" stop-color="#07080B"/></radialGradient>',
    ivory: '<radialGradient id="bg' + id + '" cx="50%" cy="35%" r="80%"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.55" stop-color="#F4F0E9"/><stop offset="1" stop-color="#E2DCD1"/></radialGradient>',
    mist: '<radialGradient id="bg' + id + '" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="#F8F9FB"/><stop offset="0.6" stop-color="#EAECEF"/><stop offset="1" stop-color="#D3D8DF"/></radialGradient>',
    night: '<linearGradient id="bg' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B0C10"/><stop offset="0.5" stop-color="#171925"/><stop offset="1" stop-color="#08090D"/></linearGradient>',
  };
  return '<defs>' + (bgs[bg] || bgs.velvet) +
'<linearGradient id="metal' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + m.dark + '"/><stop offset="0.18" stop-color="' + m.hi + '"/><stop offset="0.36" stop-color="' + m.mid + '"/><stop offset="0.55" stop-color="' + m.light + '"/><stop offset="0.72" stop-color="' + m.dark + '"/><stop offset="0.88" stop-color="' + m.light + '"/><stop offset="1" stop-color="' + m.deep + '"/></linearGradient>' +
'<linearGradient id="metalV' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + m.hi + '"/><stop offset="0.3" stop-color="' + m.mid + '"/><stop offset="0.6" stop-color="' + m.light + '"/><stop offset="1" stop-color="' + m.deep + '"/></linearGradient>' +
'<linearGradient id="metalH' + id + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + m.deep + '"/><stop offset="0.2" stop-color="' + m.light + '"/><stop offset="0.45" stop-color="' + m.mid + '"/><stop offset="0.6" stop-color="' + m.hi + '"/><stop offset="0.8" stop-color="' + m.dark + '"/><stop offset="1" stop-color="' + m.deep + '"/></linearGradient>' +
'<linearGradient id="edge' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + m.mid + '"/><stop offset="1" stop-color="' + m.deep + '"/></linearGradient>' +
'<radialGradient id="gem' + id + '" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="' + g.hi + '"/><stop offset="0.35" stop-color="' + g.light + '"/><stop offset="0.7" stop-color="' + g.mid + '"/><stop offset="1" stop-color="' + g.dark + '"/></radialGradient>' +
'<linearGradient id="gemSide' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + g.light + '"/><stop offset="0.5" stop-color="' + g.mid + '"/><stop offset="1" stop-color="' + g.deep + '"/></linearGradient>' +
'<radialGradient id="halo' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="' + g.glow + '" stop-opacity="0.5"/><stop offset="1" stop-color="' + g.glow + '" stop-opacity="0"/></radialGradient>' +
'<radialGradient id="spot' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#C5A46D" stop-opacity="0.2"/><stop offset="1" stop-color="#C5A46D" stop-opacity="0"/></radialGradient>' +
'<radialGradient id="shadow' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity="0.6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
'<linearGradient id="shine' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0.46" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.45"/><stop offset="0.54" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
'<filter id="soft' + id + '" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>' +
'<filter id="blur2' + id + '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6"/></filter>' +
'<pattern id="grain' + id + '" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.5" fill="#fff" opacity="0.035"/><circle cx="3" cy="3" r="0.5" fill="#000" opacity="0.05"/></pattern>' +
'</defs>';
}

function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

function backdrop(id, w, h, bg, seed = 7) {
  const r = rng(seed);
  const dark = bg === "velvet" || bg === "night";
  let stars = "";
  for (let i = 0; i < 50; i++) {
    const x = f(r() * w), y = f(r() * h), s = (0.6 + r() * 1.6).toFixed(2);
    stars += '<circle cx="' + x + '" cy="' + y + '" r="' + s + '" fill="' + (dark ? "#E9E2D2" : "#C5A46D") + '" opacity="' + (0.08 + r() * (dark ? 0.35 : 0.25)).toFixed(2) + '"/>';
  }
  const cloud = dark ? "#C9D0DA" : "#FFFFFF";
  const clouds = '<g opacity="' + (dark ? 0.08 : 0.6) + '" filter="url(#soft' + id + ')">' +
    '<ellipse cx="' + f(w * 0.18) + '" cy="' + f(h * 0.8) + '" rx="' + f(w * 0.22) + '" ry="' + f(h * 0.06) + '" fill="' + cloud + '"/>' +
    '<ellipse cx="' + f(w * 0.3) + '" cy="' + f(h * 0.76) + '" rx="' + f(w * 0.12) + '" ry="' + f(h * 0.05) + '" fill="' + cloud + '"/>' +
    '<ellipse cx="' + f(w * 0.82) + '" cy="' + f(h * 0.2) + '" rx="' + f(w * 0.2) + '" ry="' + f(h * 0.055) + '" fill="' + cloud + '"/>' +
    '<ellipse cx="' + f(w * 0.72) + '" cy="' + f(h * 0.17) + '" rx="' + f(w * 0.1) + '" ry="' + f(h * 0.045) + '" fill="' + cloud + '"/></g>';
  const mx = w * 0.88, my = h * 0.11, mr = w * 0.04;
  const crescent = '<path d="M ' + f(mx) + ' ' + f(my - mr) + ' a ' + f(mr) + ' ' + f(mr) + ' 0 1 0 ' + f(mr * 0.6) + ' ' + f(mr * 1.8) + ' a ' + f(mr * 0.8) + ' ' + f(mr * 0.8) + ' 0 1 1 ' + f(-mr * 0.6) + ' ' + f(-mr * 1.8) + ' z" fill="#C5A46D" opacity="0.4"/>';
  return '<rect width="' + w + '" height="' + h + '" fill="url(#bg' + id + ')"/>' +
    '<ellipse cx="' + f(w / 2) + '" cy="' + f(h * 0.45) + '" rx="' + f(w * 0.45) + '" ry="' + f(h * 0.4) + '" fill="url(#spot' + id + ')"/>' +
    clouds + stars + crescent + '<rect width="' + w + '" height="' + h + '" fill="url(#grain' + id + ')"/>';
}

function sparkle(x, y, s, o = 0.9, color = "#FFFFFF") {
  const k = s * 0.14;
  return '<path d="M' + f(x) + ' ' + f(y - s) + ' Q' + f(x + k) + ' ' + f(y - k) + ' ' + f(x + s) + ' ' + f(y) + ' Q' + f(x + k) + ' ' + f(y + k) + ' ' + f(x) + ' ' + f(y + s) + ' Q' + f(x - k) + ' ' + f(y + k) + ' ' + f(x - s) + ' ' + f(y) + ' Q' + f(x - k) + ' ' + f(y - k) + ' ' + f(x) + ' ' + f(y - s) + ' Z" fill="' + color + '" opacity="' + o + '"/>';
}

function pearl(id, cx, cy, r) {
  return '<g><circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r * 1.8) + '" fill="url(#halo' + id + ')"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="url(#gem' + id + ')"/>' +
    '<ellipse cx="' + f(cx - r * 0.32) + '" cy="' + f(cy - r * 0.36) + '" rx="' + f(r * 0.34) + '" ry="' + f(r * 0.22) + '" transform="rotate(-35 ' + f(cx - r * 0.32) + ' ' + f(cy - r * 0.36) + ')" fill="#fff" opacity="0.85" filter="url(#blur2' + id + ')"/>' +
    '<path d="M ' + f(cx - r * 0.85) + ' ' + f(cy + r * 0.2) + ' A ' + f(r * 0.9) + ' ' + f(r * 0.9) + ' 0 0 0 ' + f(cx + r * 0.6) + ' ' + f(cy + r * 0.72) + '" fill="none" stroke="#E7C9D8" stroke-width="' + f(r * 0.12) + '" opacity="0.4" filter="url(#blur2' + id + ')"/>' +
    '<path d="M ' + f(cx - r * 0.2) + ' ' + f(cy + r * 0.85) + ' A ' + f(r * 0.9) + ' ' + f(r * 0.9) + ' 0 0 0 ' + f(cx + r * 0.85) + ' ' + f(cy - r * 0.1) + '" fill="none" stroke="#CFE0FF" stroke-width="' + f(r * 0.1) + '" opacity="0.45" filter="url(#blur2' + id + ')"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="1"/></g>';
}

function roundBrilliant(id, cx, cy, r, gem) {
  const g = GEMS[gem] || GEMS.diamond;
  if (gem === "pearl") return pearl(id, cx, cy, r);
  let facets = "";
  const n = 8, tbl = r * 0.5;
  const shades = [0.1, 0.34, 0.04, 0.42, 0.16, 0.46, 0.06, 0.26];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 - Math.PI / n, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - Math.PI / n;
    const am = (a0 + a1) / 2;
    const p = (a, rad) => f(cx + Math.cos(a) * rad) + " " + f(cy + Math.sin(a) * rad);
    facets += '<polygon points="' + p(a0, r) + " " + p(a1, r) + " " + p(am, tbl) + '" fill="' + (i % 2 ? "#fff" : g.deep) + '" opacity="' + shades[i] + '"/>';
    facets += '<polygon points="' + p(a0, r) + " " + p(am, tbl) + " " + p(((i - 0.0) / n) * Math.PI * 2 - Math.PI / 2 - Math.PI / n, tbl) + '" fill="' + (i % 2 ? g.deep : "#fff") + '" opacity="' + (shades[(i + 3) % 8] * 0.7).toFixed(2) + '"/>';
  }
  const tp = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2; tp.push(f(cx + Math.cos(a) * tbl) + " " + f(cy + Math.sin(a) * tbl)); }
  return '<g><circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r * 1.9) + '" fill="url(#halo' + id + ')"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="url(#gem' + id + ')"/>' + facets +
    '<polygon points="' + tp.join(" ") + '" fill="' + g.light + '" opacity="0.5"/>' +
    '<polygon points="' + tp.join(" ") + '" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="1"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="url(#shine' + id + ')"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="none" stroke="' + g.hi + '" stroke-opacity="0.75" stroke-width="' + Math.max(1, r * 0.04).toFixed(2) + '"/>' +
    sparkle(cx - r * 0.32, cy - r * 0.36, r * 0.4) + sparkle(cx + r * 0.42, cy + r * 0.34, r * 0.16, 0.7) + '</g>';
}

function brilliantProfile(id, cx, top, w, gem) {
  const g = GEMS[gem] || GEMS.diamond;
  if (gem === "pearl") {
    return pearl(id, cx, top + w * 0.42, w * 0.44) + '<path d="M ' + f(cx - w * 0.22) + ' ' + f(top + w * 0.8) + ' L ' + f(cx - w * 0.3) + ' ' + f(top + w * 1.02) + ' M ' + f(cx + w * 0.22) + ' ' + f(top + w * 0.8) + ' L ' + f(cx + w * 0.3) + ' ' + f(top + w * 1.02) + '" stroke="url(#metal' + id + ')" stroke-width="6" stroke-linecap="round"/>';
  }
  const hw = w / 2, ch = w * 0.22, girdle = w * 0.06, pav = w * 0.5, tw = w * 0.56;
  const y0 = top, y1 = top + ch, y2 = y1 + girdle, y3 = y2 + pav;
  const crown = f(cx - tw / 2) + ' ' + f(y0) + ' ' + f(cx + tw / 2) + ' ' + f(y0) + ' ' + f(cx + hw) + ' ' + f(y1) + ' ' + f(cx + hw) + ' ' + f(y2) + ' ' + f(cx - hw) + ' ' + f(y2) + ' ' + f(cx - hw) + ' ' + f(y1);
  return '<g><ellipse cx="' + f(cx) + '" cy="' + f((y0 + y3) / 2) + '" rx="' + f(w * 1.05) + '" ry="' + f(w * 0.85) + '" fill="url(#halo' + id + ')"/>' +
    '<polygon points="' + f(cx - hw) + ' ' + f(y2) + ' ' + f(cx + hw) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="url(#gemSide' + id + ')"/>' +
    '<polygon points="' + f(cx - hw) + ' ' + f(y2) + ' ' + f(cx - hw * 0.55) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="' + g.deep + '" opacity="0.35"/>' +
    '<polygon points="' + f(cx - hw * 0.2) + ' ' + f(y2) + ' ' + f(cx + hw * 0.1) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="#fff" opacity="0.3"/>' +
    '<polygon points="' + f(cx + hw * 0.5) + ' ' + f(y2) + ' ' + f(cx + hw) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="' + g.deep + '" opacity="0.3"/>' +
    '<polygon points="' + f(cx + hw * 0.14) + ' ' + f(y2) + ' ' + f(cx + hw * 0.42) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="#fff" opacity="0.2"/>' +
    '<polygon points="' + crown + '" fill="url(#gem' + id + ')"/>' +
    '<polygon points="' + f(cx - tw / 2) + ' ' + f(y0) + ' ' + f(cx - hw) + ' ' + f(y1) + ' ' + f(cx - hw * 0.4) + ' ' + f(y1) + '" fill="' + g.deep + '" opacity="0.28"/>' +
    '<polygon points="' + f(cx + tw / 2) + ' ' + f(y0) + ' ' + f(cx + hw) + ' ' + f(y1) + ' ' + f(cx + hw * 0.3) + ' ' + f(y1) + '" fill="#fff" opacity="0.38"/>' +
    '<polygon points="' + f(cx - tw * 0.1) + ' ' + f(y0) + ' ' + f(cx + tw * 0.18) + ' ' + f(y0) + ' ' + f(cx + hw * 0.05) + ' ' + f(y1) + ' ' + f(cx - hw * 0.2) + ' ' + f(y1) + '" fill="#fff" opacity="0.3"/>' +
    '<rect x="' + f(cx - hw) + '" y="' + f(y1) + '" width="' + f(w) + '" height="' + f(girdle) + '" fill="' + g.hi + '" opacity="0.6"/>' +
    '<polygon points="' + crown + '" fill="none" stroke="' + g.hi + '" stroke-opacity="0.65" stroke-width="1.2"/>' +
    '<polygon points="' + f(cx - hw) + ' ' + f(y2) + ' ' + f(cx + hw) + ' ' + f(y2) + ' ' + f(cx) + ' ' + f(y3) + '" fill="none" stroke="' + g.hi + '" stroke-opacity="0.4" stroke-width="1"/>' +
    sparkle(cx - tw * 0.28, y0 + ch * 0.45, w * 0.15) + '</g>';
}

function melee(id, cx, cy, r, gem = "diamond") {
  if (gem === "pearl") return pearl(id, cx, cy, r);
  return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="url(#gem' + id + ')"/>' +
    '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="none" stroke="url(#metal' + id + ')" stroke-width="' + Math.max(1, r * 0.35).toFixed(2) + '"/>' +
    '<circle cx="' + f(cx - r * 0.3) + '" cy="' + f(cy - r * 0.3) + '" r="' + f(r * 0.28) + '" fill="#fff" opacity="0.9"/>';
}

function paveRing(id, cx, cy, rad, count, r) {
  let out = "";
  for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2; out += melee(id, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, r); }
  return out;
}

// Crescent moon path
function crescentPath(cx, cy, R, k, rotDeg = 0) {
  const d = R * k, ri = R * 0.86;
  const a = (R * R - ri * ri + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, R * R - a * a));
  const rot = rotDeg * Math.PI / 180;
  const P = (x, y) => { const c = Math.cos(rot), s = Math.sin(rot); return f(cx + x * c - y * s) + ' ' + f(cy + x * s + y * c); };
  return 'M ' + P(a, -h) + ' A ' + f(R) + ' ' + f(R) + ' 0 1 0 ' + P(a, h) + ' A ' + f(ri) + ' ' + f(ri) + ' 0 1 1 ' + P(a, -h) + ' Z';
}

function ring(id, o) {
  const gem = o.gem;
  const cx = 400, cy = 545, top = cy - 200;
  let out = '<ellipse cx="' + cx + '" cy="' + (cy + 222) + '" rx="230" ry="26" fill="url(#shadow' + id + ')"/>';
  out += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="170" ry="200" fill="none" stroke="url(#edge' + id + ')" stroke-width="32"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="170" ry="200" fill="none" stroke="url(#metal' + id + ')" stroke-width="25"/>' +
    '<path d="M ' + (cx - 150) + ' ' + (cy + 95) + ' A 170 200 0 0 0 ' + (cx - 60) + ' ' + (cy + 190) + '" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="153" ry="183" fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="1.5"/>';
  if (o.pave) {
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + side * (0.3 + i * 0.1);
      out += melee(id, cx + Math.cos(a) * 170, cy + Math.sin(a) * 200, 7.5);
    }
  }
  let HALO_RING = null;
  if (o.halo) {
    HALO_RING = [cx, top - 40];
    out += '<circle cx="' + cx + '" cy="' + (top - 40) + '" r="104" fill="url(#edge' + id + ')"/><circle cx="' + cx + '" cy="' + (top - 40) + '" r="100" fill="url(#metalV' + id + ')"/>';
  }
  if (o.three) {
    const side = gem === "sapphire" ? "diamond" : "sapphire";
    out += '<path d="M ' + (cx - 120) + ' ' + (top + 6) + ' L ' + (cx - 110) + ' ' + (top - 30) + ' M ' + (cx + 120) + ' ' + (top + 6) + ' L ' + (cx + 110) + ' ' + (top - 30) + '" stroke="url(#metal' + id + ')" stroke-width="10"/>';
    out += roundBrilliant(id, cx - 112, top - 34, 38, o.sideGem || side) + roundBrilliant(id, cx + 112, top - 34, 38, o.sideGem || side);
  }
  if (o.baguette) {
    const g = GEMS[gem];
    out += '<rect x="' + (cx - 64) + '" y="' + (top - 96) + '" width="128" height="104" rx="5" fill="url(#metalV' + id + ')"/>' +
      '<rect x="' + (cx - 52) + '" y="' + (top - 84) + '" width="104" height="80" fill="url(#gem' + id + ')"/>' +
      '<polygon points="' + (cx - 52) + ' ' + (top - 84) + ' ' + (cx + 52) + ' ' + (top - 84) + ' ' + (cx + 36) + ' ' + (top - 68) + ' ' + (cx - 36) + ' ' + (top - 68) + '" fill="#fff" opacity="0.35"/>' +
      '<polygon points="' + (cx + 36) + ' ' + (top - 68) + ' ' + (cx + 52) + ' ' + (top - 84) + ' ' + (cx + 52) + ' ' + (top - 4) + ' ' + (cx + 36) + ' ' + (top - 20) + '" fill="' + g.deep + '" opacity="0.45"/>' +
      '<polygon points="' + (cx - 36) + ' ' + (top - 20) + ' ' + (cx + 36) + ' ' + (top - 20) + ' ' + (cx + 52) + ' ' + (top - 4) + ' ' + (cx - 52) + ' ' + (top - 4) + '" fill="' + g.deep + '" opacity="0.3"/>' +
      '<polygon points="' + (cx - 52) + ' ' + (top - 84) + ' ' + (cx - 36) + ' ' + (top - 68) + ' ' + (cx - 36) + ' ' + (top - 20) + ' ' + (cx - 52) + ' ' + (top - 4) + '" fill="#fff" opacity="0.18"/>' +
      '<rect x="' + (cx - 36) + '" y="' + (top - 68) + '" width="72" height="48" fill="none" stroke="#fff" stroke-opacity="0.45"/>' +
      sparkle(cx - 18, top - 54, 20);
  } else if (o.crescent) {
    out += '<path d="M ' + (cx - 50) + ' ' + (top + 14) + ' L ' + (cx - 30) + ' ' + (top - 30) + ' L ' + (cx + 30) + ' ' + (top - 30) + ' L ' + (cx + 50) + ' ' + (top + 14) + ' Z" fill="url(#metalV' + id + ')"/>';
    const R = 92, my = top - 96;
    out += '<circle cx="' + cx + '" cy="' + my + '" r="' + (R + 26) + '" fill="url(#halo' + id + ')"/>';
    out += '<path d="' + crescentPath(cx + 34, my, R, 0.66, -28) + '" fill="url(#metalH' + id + ')" stroke="url(#edge' + id + ')" stroke-width="2.5"/>';
    out += '<path d="' + crescentPath(cx + 34, my, R - 8, 0.66, -28) + '" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="2"/>';
    for (let i = 0; i < 5; i++) { const a = Math.PI * (0.7 + i * 0.15) - 28 * Math.PI / 180; out += melee(id, cx + 34 + Math.cos(a) * (R - 20), my + Math.sin(a) * (R - 20), 4.5, "diamond"); }
    out += roundBrilliant(id, cx + 52, my + 6, 36, gem);
  } else {
    out += '<path d="M ' + (cx - 62) + ' ' + (top + 12) + ' L ' + (cx - 46) + ' ' + (top - 44) + ' L ' + (cx + 46) + ' ' + (top - 44) + ' L ' + (cx + 62) + ' ' + (top + 12) + ' Z" fill="url(#metalV' + id + ')"/>';
    out += brilliantProfile(id, cx, top - 118, o.three ? 132 : 156, gem);
    if (gem !== "pearl") out += '<circle cx="' + (cx - 74) + '" cy="' + (top - 86) + '" r="6.5" fill="url(#metalH' + id + ')"/><circle cx="' + (cx + 74) + '" cy="' + (top - 86) + '" r="6.5" fill="url(#metalH' + id + ')"/>';
  }
  if (HALO_RING) out += paveRing(id, HALO_RING[0], HALO_RING[1], 85, 18, 9);
  return out + sparkle(cx + 130, top - 120, 15, 0.85, "#F1DCAE") + sparkle(cx - 160, top + 40, 9, 0.6);
}

function chainD(cx, top, w, h) {
  return 'M ' + (cx - w) + ' ' + top + ' C ' + (cx - w) + ' ' + f(top + h * 0.9) + ', ' + f(cx - w * 0.55) + ' ' + (top + h) + ', ' + cx + ' ' + (top + h) + ' C ' + f(cx + w * 0.55) + ' ' + (top + h) + ', ' + (cx + w) + ' ' + f(top + h * 0.9) + ', ' + (cx + w) + ' ' + top;
}
function chainLinks(id, d, r = 5) {
  return '<path d="' + d + '" fill="none" stroke="url(#edge' + id + ')" stroke-width="' + f(r * 2.2) + '"/>' +
    '<path d="' + d + '" fill="none" stroke="url(#metalH' + id + ')" stroke-width="' + f(r * 1.5) + '" stroke-dasharray="' + f(r * 2.6) + ' ' + f(r * 0.9) + '" stroke-linecap="round"/>';
}
function bezChain(cx, top, w, h, t) {
  const bez = (p0, p1, p2, p3, u) => { const v = 1 - u; return [
    v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
    v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]]; };
  if (t <= 0.5) return bez([cx - w, top], [cx - w, top + h * 0.9], [cx - w * 0.55, top + h], [cx, top + h], t * 2);
  return bez([cx, top + h], [cx + w * 0.55, top + h], [cx + w, top + h * 0.9], [cx + w, top], (t - 0.5) * 2);
}

function necklace(id, o) {
  const gem = o.gem, cx = 400;
  let out = "";
  if (o.riviere) {
    out += chainLinks(id, chainD(cx, 140, 260, 470), 4);
    for (let i = 0; i < 19; i++) {
      const t = i / 18; const [x, y] = bezChain(cx, 140, 260, 470, t);
      out += roundBrilliant(id, x, y + 6, 9 + 17 * Math.pow(Math.sin(Math.PI * t), 1.4), gem);
    }
    return out + sparkle(cx + 200, 300, 14, 0.8, "#F1DCAE");
  }
  out += chainLinks(id, chainD(cx, 110, 250, 440), 5);
  if (o.station) {
    for (let i = 0; i <= 10; i++) {
      const t = i / 10; if (i === 5) continue;
      const [x, y] = bezChain(cx, 110, 250, 440, t);
      out += melee(id, x, y, 9, i % 2 ? gem : "diamond");
    }
  }
  const py = 552;
  out += '<circle cx="' + cx + '" cy="540" r="13" fill="none" stroke="url(#metal' + id + ')" stroke-width="6"/>';
  if (o.halo) {
    out += '<circle cx="' + cx + '" cy="' + (py + 70) + '" r="100" fill="url(#edge' + id + ')"/><circle cx="' + cx + '" cy="' + (py + 70) + '" r="96" fill="url(#metalV' + id + ')"/>';
    out += roundBrilliant(id, cx, py + 70, 58, gem);
    out += paveRing(id, cx, py + 70, 81, 16, 9);
  } else if (o.crescent) {
    const R = 104, my = py + 96;
    out += '<circle cx="' + cx + '" cy="' + my + '" r="' + (R + 24) + '" fill="url(#halo' + id + ')"/>';
    out += '<path d="' + crescentPath(cx + 36, my, R, 0.64, -20) + '" fill="url(#metalH' + id + ')" stroke="url(#edge' + id + ')" stroke-width="2.5"/>';
    out += '<path d="' + crescentPath(cx + 36, my, R - 9, 0.64, -20) + '" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="2"/>';
    for (let i = 0; i < 6; i++) { const a = Math.PI * (0.68 + i * 0.13) - 20 * Math.PI / 180; out += melee(id, cx + 36 + Math.cos(a) * (R - 22), my + Math.sin(a) * (R - 22), 5, "diamond"); }
    out += '<path d="M ' + (cx + 58) + ' ' + (my + 50) + ' L ' + (cx + 58) + ' ' + (my + 78) + '" stroke="url(#metal' + id + ')" stroke-width="4"/>';
    out += roundBrilliant(id, cx + 58, my + 100, 24, gem);
  } else if (o.drop) {
    const g = GEMS[gem];
    out += '<path d="M ' + cx + ' ' + (py + 8) + ' C ' + (cx - 64) + ' ' + (py + 72) + ', ' + (cx - 62) + ' ' + (py + 156) + ', ' + cx + ' ' + (py + 188) + ' C ' + (cx + 62) + ' ' + (py + 156) + ', ' + (cx + 64) + ' ' + (py + 72) + ', ' + cx + ' ' + (py + 8) + ' Z" fill="url(#metalV' + id + ')"/>';
    out += '<path d="M ' + cx + ' ' + (py + 24) + ' C ' + (cx - 48) + ' ' + (py + 78) + ', ' + (cx - 46) + ' ' + (py + 148) + ', ' + cx + ' ' + (py + 172) + ' C ' + (cx + 46) + ' ' + (py + 148) + ', ' + (cx + 48) + ' ' + (py + 78) + ', ' + cx + ' ' + (py + 24) + ' Z" fill="url(#gem' + id + ')"/>';
    out += '<path d="M ' + cx + ' ' + (py + 30) + ' L ' + (cx - 22) + ' ' + (py + 104) + ' L ' + cx + ' ' + (py + 166) + ' L ' + (cx + 12) + ' ' + (py + 100) + ' Z" fill="#fff" opacity="0.28"/>';
    out += '<path d="M ' + cx + ' ' + (py + 30) + ' L ' + (cx + 30) + ' ' + (py + 104) + ' L ' + cx + ' ' + (py + 166) + ' Z" fill="' + g.deep + '" opacity="0.3"/>';
    out += sparkle(cx - 8, py + 72, 18);
  } else {
    out += '<path d="M ' + (cx - 44) + ' ' + (py + 4) + ' L ' + (cx - 56) + ' ' + (py + 30) + ' M ' + (cx + 44) + ' ' + (py + 4) + ' L ' + (cx + 56) + ' ' + (py + 30) + '" stroke="url(#metal' + id + ')" stroke-width="7" stroke-linecap="round"/>';
    out += roundBrilliant(id, cx, py + 62, 64, gem);
  }
  return out + sparkle(cx + 150, py - 30, 12, 0.7, "#F1DCAE");
}

function earrings(id, o) {
  const gem = o.gem;
  let out = "";
  for (const cx of [255, 545]) {
    out += '<path d="M ' + cx + ' 160 C ' + (cx + 42) + ' 158, ' + (cx + 46) + ' 214, ' + (cx + 4) + ' 232" fill="none" stroke="url(#metal' + id + ')" stroke-width="7" stroke-linecap="round"/>';
    if (o.stud) {
      out += '<path d="M ' + (cx + 4) + ' 232 L ' + cx + ' 262" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += '<circle cx="' + cx + '" cy="340" r="82" fill="none" stroke="url(#metal' + id + ')" stroke-width="3" opacity="0.55"/>';
      out += roundBrilliant(id, cx, 340, 68, gem);
    } else if (o.drop) {
      const g = GEMS[gem];
      out += '<path d="M ' + (cx + 4) + ' 232 L ' + cx + ' 336" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += melee(id, cx, 350, 13) + '<path d="M ' + cx + ' 362 L ' + cx + ' 400" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += '<path d="M ' + cx + ' 398 C ' + (cx - 72) + ' 470, ' + (cx - 68) + ' 604, ' + cx + ' 646 C ' + (cx + 68) + ' 604, ' + (cx + 72) + ' 470, ' + cx + ' 398 Z" fill="url(#metalV' + id + ')"/>';
      out += '<path d="M ' + cx + ' 416 C ' + (cx - 54) + ' 480, ' + (cx - 50) + ' 592, ' + cx + ' 626 C ' + (cx + 50) + ' 592, ' + (cx + 54) + ' 480, ' + cx + ' 416 Z" fill="url(#gem' + id + ')"/>';
      out += '<path d="M ' + cx + ' 422 L ' + (cx - 24) + ' 520 L ' + cx + ' 620 L ' + (cx + 14) + ' 520 Z" fill="#fff" opacity="0.28"/>';
      out += '<path d="M ' + cx + ' 422 L ' + (cx + 34) + ' 520 L ' + cx + ' 620 Z" fill="' + g.deep + '" opacity="0.3"/>' + sparkle(cx - 10, 482, 18);
    } else if (o.chandelier) {
      out += '<path d="M ' + (cx + 4) + ' 232 L ' + cx + ' 294" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += roundBrilliant(id, cx, 318, 26, gem);
      out += '<path d="M ' + (cx - 64) + ' 372 Q ' + cx + ' 420 ' + (cx + 64) + ' 372" fill="none" stroke="url(#metal' + id + ')" stroke-width="6"/>';
      out += '<path d="M ' + cx + ' 344 L ' + cx + ' 404" stroke="url(#metal' + id + ')" stroke-width="4"/>';
      for (const dx of [-64, 64]) {
        out += '<path d="M ' + (cx + dx) + ' 376 L ' + (cx + dx) + ' 444" stroke="url(#metal' + id + ')" stroke-width="4"/>';
        out += roundBrilliant(id, cx + dx, 470, 26, "diamond");
      }
      out += '<path d="M ' + cx + ' 404 L ' + cx + ' 512" stroke="url(#metal' + id + ')" stroke-width="4"/>';
      out += brilliantProfile(id, cx, 512, 92, gem);
    } else if (o.pearlDrop) {
      out += '<path d="M ' + (cx + 4) + ' 232 L ' + cx + ' 304" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += melee(id, cx, 320, 11) + '<path d="M ' + cx + ' 332 L ' + cx + ' 414" stroke="url(#metal' + id + ')" stroke-width="4"/>';
      out += roundBrilliant(id, cx, 446, 30, "diamond");
      out += '<path d="M ' + cx + ' 478 L ' + cx + ' 520" stroke="url(#metal' + id + ')" stroke-width="4"/>';
      out += pearl(id, cx, 590, 68);
    } else {
      out += '<path d="M ' + (cx + 4) + ' 232 L ' + cx + ' 356" stroke="url(#metal' + id + ')" stroke-width="5"/>';
      out += roundBrilliant(id, cx, 420, 58, gem);
    }
  }
  return out + sparkle(400, 210, 13, 0.75, "#F1DCAE");
}

function bracelet(id, o) {
  const gem = o.gem, cx = 400, cy = 420;
  let out = '<ellipse cx="' + cx + '" cy="' + (cy + 240) + '" rx="270" ry="24" fill="url(#shadow' + id + ')"/>';
  if (o.tennis) {
    out += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="270" ry="190" fill="none" stroke="url(#edge' + id + ')" stroke-width="46"/>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="270" ry="190" fill="none" stroke="url(#metalH' + id + ')" stroke-width="38"/>';
    for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; out += roundBrilliant(id, cx + Math.cos(a) * 270, cy + Math.sin(a) * 190, 17, gem); }
  } else if (o.cuff) {
    const d = 'M ' + (cx - 250) + ' ' + (cy + 150) + ' C ' + (cx - 330) + ' ' + (cy - 120) + ', ' + (cx - 120) + ' ' + (cy - 230) + ', ' + cx + ' ' + (cy - 220) + ' C ' + (cx + 120) + ' ' + (cy - 230) + ', ' + (cx + 330) + ' ' + (cy - 120) + ', ' + (cx + 250) + ' ' + (cy + 150);
    out += '<path d="' + d + '" fill="none" stroke="url(#edge' + id + ')" stroke-width="78" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="url(#metalH' + id + ')" stroke-width="68" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="3" transform="translate(0 -20)"/>';
    out += '<circle cx="' + cx + '" cy="' + (cy - 214) + '" r="70" fill="url(#metalV' + id + ')" stroke="url(#edge' + id + ')" stroke-width="2"/><path d="' + crescentPath(cx + 18, cy - 214, 54, 0.62, -20) + '" fill="url(#gem' + id + ')" stroke="#fff" stroke-opacity="0.5" stroke-width="2"/>';
    for (const [dx, dy, s] of [[-150, 6, 12], [-92, 16, 8], [100, 16, 9], [160, 4, 13]]) out += sparkle(cx + dx, cy - 220 + dy, s, 0.95);
    out += roundBrilliant(id, cx - 250, cy + 150, 22, gem) + roundBrilliant(id, cx + 250, cy + 150, 22, gem);
  } else if (o.charm) {
    const d = 'M ' + (cx - 270) + ' ' + cy + ' A 270 180 0 1 0 ' + (cx + 270) + ' ' + cy + ' A 270 180 0 1 0 ' + (cx - 270) + ' ' + cy;
    out += chainLinks(id, d, 6);
    [[-200, 108], [-108, 164], [0, 180], [108, 164], [200, 108]].forEach(([dx, dy], i) => {
      const x = cx + dx, y = cy + dy;
      out += '<circle cx="' + x + '" cy="' + (y + 2) + '" r="7" fill="none" stroke="url(#metal' + id + ')" stroke-width="3"/>';
      if (i % 2 === 0) out += '<path d="M ' + (x + 12) + ' ' + (y + 14) + ' a 30 30 0 1 0 0 58 a 23 23 0 1 1 0 -58 z" fill="url(#metalV' + id + ')" stroke="url(#edge' + id + ')" stroke-width="1.5"/>';
      else out += sparkle(x, y + 42, 30, 1, "url(#metalV" + id + ")") + sparkle(x - 4, y + 38, 8, 0.8);
    });
  } else {
    out += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="270" ry="180" fill="none" stroke="url(#edge' + id + ')" stroke-width="42"/>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="270" ry="180" fill="none" stroke="url(#metal' + id + ')" stroke-width="33"/>' +
      '<path d="M ' + (cx - 230) + ' ' + (cy - 90) + ' A 270 180 0 0 1 ' + (cx - 60) + ' ' + (cy - 174) + '" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="3.5" stroke-linecap="round"/>';
    for (let i = -3; i <= 3; i++) out += melee(id, cx + i * 30, cy + 180 - Math.abs(i) * 1.2, 10, i === 0 ? gem : "diamond");
  }
  return out + sparkle(cx + 300, cy - 200, 14, 0.8, "#F1DCAE");
}

const RENDER = { ring, necklace, earrings, bracelet };

function pieceSVG(p, opts = {}) {
  const id = "a" + (++uid) + (opts.suffix || "");
  const w = opts.w || 800, h = opts.h || 800;
  const bg = opts.bg || p.bg || "velvet";
  const metal = opts.metal || p.metal;
  const gem = opts.gem || p.gem;
  const body = RENDER[p.type](id, { ...(p.art || {}), gem });
  const scale = opts.scale || 1;
  const inner = scale === 1 ? body : '<g transform="translate(' + w / 2 + ' ' + h / 2 + ') scale(' + scale + ') translate(' + (-w / 2) + ' ' + (-h / 2) + ')">' + body + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + esc(opts.label || p.name) + '">' + defs(id, metal, gem, bg) + backdrop(id, w, h, bg, p.seed || 11) + inner + '</svg>';
}
const STUDIO = {
  ring: { type: "ring", art: { pave: true } },
  pendant: { type: "necklace", art: { halo: true } },
  cuff: { type: "bracelet", art: { cuff: true } },
  earrings: { type: "earrings", art: { drop: true } }
};
window.SCArt = { render(silhouette, metal, gem, opts) { const s = STUDIO[silhouette] || STUDIO.ring; return pieceSVG({ type: s.type, art: s.art, metal, gem, name: (opts && opts.label) || "Bespoke creation", bg: (opts && opts.bg) || "velvet", seed: 64 }, { suffix: "s" + Math.floor(Math.random() * 1e6) }); } };
})();
