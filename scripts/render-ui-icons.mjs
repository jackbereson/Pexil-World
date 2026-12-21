// Render the game's original beveled HUD treatment over Lucide icon geometry.
import * as lucide from "lucide";
import { chromium } from "playwright-core";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../public/ui-icons/", import.meta.url));
await mkdir(output, { recursive: true });
await copyFile(
  new URL("../node_modules/lucide/LICENSE", import.meta.url),
  output + "LICENSE.txt",
);

const colors = {
  map: ["#64e9ed", "#d2ffff"],
  zoning: ["#8be79e", "#edffd8"],
  transport: ["#c78df5", "#f6e2ff"],
  utilities: ["#fac05a", "#fff4bf"],
  services: ["#ffae8b", "#fff2dc"],
  safety: ["#ff797e", "#ffe2c9"],
  manage: ["#aaafff", "#eff0ff"],
  neutral: ["#85c9ea", "#e6f6ff"],
};
const icons = {
  map: ["Radar", "map"],
  zoning: ["Grid3X3", "zoning"],
  transport: ["Route", "transport"],
  utilities: ["Zap", "utilities"],
  services: ["Cross", "services"],
  safety: ["ShieldAlert", "safety"],
  events: ["BellRing", "safety"],
  "fire-alert": ["Flame", "safety"],
  "industrial-explosion": ["Bomb", "safety"],
  "light-rain": ["CloudRain", "map"],
  "heavy-rain": ["CloudRainWind", "map"],
  thunderstorm: ["CloudLightning", "utilities"],
  fog: ["CloudFog", "neutral"],
  "high-winds": ["Wind", "neutral"],
  "heat-wave": ["ThermometerSun", "safety"],
  "cold-spell": ["ThermometerSnowflake", "map"],
  "snow-ice": ["Snowflake", "map"],
  drought: ["Droplets", "safety"],
  smog: ["CloudFog", "safety"],
  "structural-risk": ["Building2", "safety"],
  "transit-disruption": ["BusFront", "safety"],
  festival: ["PartyPopper", "zoning"],
  concert: ["Music", "transport"],
  "sports-tournament": ["Trophy", "utilities"],
  petition: ["FileText", "manage"],
  "life-support-alert": ["HeartPulse", "safety"],
  ecology: ["Leaf", "zoning"],
  "dust-storm": ["CloudFog", "utilities"],
  "thermal-extremes": ["Thermometer", "safety"],
  "marine-storm": ["Waves", "transport"],
  earthquake: ["Activity", "safety"],
  landslide: ["Mountain", "safety"],
  manage: ["Cpu", "manage"],
  layers: ["Layers", "map"],
  terrain: ["Mountain", "map"],
  grade: ["MoveVertical", "map"],
  paint: ["Grid2X2", "zoning"],
  road: ["Route", "transport"],
  bus: ["BusFront", "transport"],
  traffic: ["ChartNoAxesColumn", "transport"],
  water: ["Droplet", "utilities"],
  network: ["Network", "utilities"],
  "service-report": ["ClipboardList", "services"],
  repair: ["Wrench", "safety"],
  recovery: ["Waves", "safety"],
  construction: ["ClipboardList", "manage"],
  logistics: ["Package", "manage"],
  finance: ["Wallet", "manage"],
  goals: ["Target", "zoning"],
  home: ["House", "zoning"],
  jobs: ["BriefcaseBusiness", "manage"],
  education: ["GraduationCap", "services"],
  health: ["HeartPulse", "services"],
  satisfaction: ["Smile", "zoning"],
  bridge: ["Bridge", "transport"],
  gauge: ["Gauge", "utilities"],
  research: ["FlaskConical", "manage"],
  waste: ["Trash2", "utilities"],
  recycle: ["Recycle", "zoning"],
  noise: ["Volume2", "safety"],
  calendar: ["CalendarDays", "neutral"],
  clock: ["Clock3", "neutral"],
  factory: ["Factory", "manage"],
  vacant: ["SquareDashed", "map"],
  debt: ["CreditCard", "safety"],
  income: ["ArrowDownToLine", "zoning"],
  expenses: ["ArrowUpFromLine", "services"],
  cashflow: ["ChartNoAxesCombined", "manage"],
  forecast: ["ChartLine", "map"],
  corridor: ["ArrowUpRight", "transport"],
  launch: ["Rocket", "transport"],
  "undo-2": ["Undo2", "neutral"],
  "folder-open": ["FolderOpen", "neutral"],
  save: ["Save", "neutral"],
  maximize: ["Maximize", "neutral"],
  minimize: ["Minimize", "neutral"],
  download: ["Download", "neutral"],
  dices: ["Dices", "neutral"],
  "refresh-cw": ["RefreshCw", "neutral"],
  "sliders-horizontal": ["SlidersHorizontal", "neutral"],
  sun: ["Sun", "utilities"],
  sunset: ["Sunset", "services"],
  moon: ["Moon", "manage"],
  minus: ["Minus", "neutral"],
  plus: ["Plus", "neutral"],
  scan: ["Scan", "map"],
  x: ["X", "safety"],
  play: ["Play", "zoning"],
  pause: ["Pause", "neutral"],
  "skip-day": ["SkipForward", "neutral"],
  region: ["Globe", "map"],
  city: ["Building2", "map"],
  treasury: ["Coins", "utilities"],
  staff: ["Users", "manage"],
};

function svg(name, theme) {
  const [accent, highlight] = colors[theme];
  const geometry = lucide[name];
  if (!geometry) throw new Error("Missing icon " + name);
  const glyph = geometry
    .map(
      ([tag, attrs]) =>
        "<" +
        tag +
        " " +
        Object.entries(attrs)
          .map(([key, value]) => key + '="' + value + '"')
          .join(" ") +
        "/>",
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
    <defs>
      <linearGradient id="metal" x1="0" y1="0" x2=".8" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="#718397"/><stop offset=".25" stop-color="#263a4b"/>
        <stop offset=".65" stop-color="#101924"/><stop offset="1" stop-color="#354754"/>
      </linearGradient>
      <radialGradient id="panel" cx=".5" cy=".34" r=".7">
        <stop stop-color="${accent}" stop-opacity=".36"/><stop offset=".65" stop-color="#152431"/><stop offset="1" stop-color="#0b121c"/>
      </radialGradient>
      <linearGradient id="glyph" x1="0" y1="0" x2="10" y2="24" gradientUnits="userSpaceOnUse">
        <stop stop-color="${highlight}"/><stop offset=".5" stop-color="${accent}"/><stop offset="1" stop-color="#91aebd"/>
      </linearGradient>
      <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation=".75"/>
      </filter>
    </defs>
    <path d="M33 7H95L121 33V95L95 121H33L7 95V33Z" fill="#080f19" stroke="#0a111b" stroke-width="5"/>
    <path d="M33 8H95L120 33V95L95 120H33L8 95V33Z" fill="url(#metal)" stroke="${accent}" stroke-opacity=".7" stroke-width="2"/>
    <path d="M37 16H91L112 37V91L91 112H37L16 91V37Z" fill="url(#panel)" stroke="#14212b" stroke-width="3"/>
    <path d="M37 16H91M16 37V62M112 65V91M91 112H37" stroke="${accent}" stroke-opacity=".65" fill="none" stroke-width="2"/>
    <path d="M14 34L34 14H48M80 114H94L114 94" stroke="${highlight}" stroke-opacity=".9" fill="none" stroke-width="3"/>
    <path d="M23 85V96L32 105H43M105 43V32L96 23H85" stroke="${accent}" stroke-opacity=".48" fill="none" stroke-width="2"/>
    <path d="M31 64H97M64 31V97" stroke="${accent}" stroke-opacity=".09" fill="none"/>
    <g transform="translate(27 27) scale(3.0833)" fill="none" stroke="${accent}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" opacity=".45" filter="url(#glow)">${glyph}</g>
    <g transform="translate(27 28) scale(3.0833)" fill="none" stroke="#050d16" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
    <g transform="translate(27 27) scale(3.0833)" fill="none" stroke="url(#glyph)" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
  </svg>`;
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 128, height: 128 } });
  const requested = new Set(process.argv.slice(2));
  for (const [file, [name, theme]] of Object.entries(icons)) {
    if (requested.size && !requested.has(file)) continue;
    await page.setContent(
      "<style>html,body{margin:0;background:transparent}</style>" +
        svg(name, theme),
    );
    await page.screenshot({
      path: output + file + ".png",
      omitBackground: true,
    });
  }
} finally {
  await browser.close();
}
