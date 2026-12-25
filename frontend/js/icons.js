// Outlines drawn on a 24 px grid. Lucide shapes (ISC licence), simplified where the mockups are simpler.
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = {
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  hexagon: 'M12 2l8.500 4.800v10.400L12 22l-8.500-4.800V6.800z',
  movements: 'M7 3 3 7l4 4M3 7h18M17 13l4 4-4 4M21 17H3',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 6v6l4 2',
  warning: 'M12 3 2 20.500h20zM12 9.500v5M12 17.500v.01',
  cart: 'M2 4h3l3 12h12l2-9H6',
  swap: 'M3 8h18l-5-5M21 16H3l5 5',
  truck: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.650a1 1 0 0 0-.220-.624l-3.480-4.350A1 1 0 0 0 17.520 8H14M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M7 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  chart: 'M3 2v19h19M8 17v-4M13 17V5M18 17V9',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.100a4 4 0 0 1 0 7.800M22 21v-2a4 4 0 0 0-3-3.870M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  logout: 'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16M21 21l-4.300-4.300',
  bell: 'M18 20V9A6 6 0 0 0 6 9v11M3 20.500h18',
  chevron: 'm6 9 6 6 6-6',
  tiny: 'm3 6 9 14 9-14',
  alert: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 7v6M12 16.500v.01',
  check: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M8 12l2.700 2.700L16 9.300',
  box: 'M21 16V8a2 2 0 0 0-1-1.730l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.730l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16M3.300 7l8.700 5 8.700-5M12 22V12',
  menu: 'M4 6h16M4 12h16M4 18h16',
  right: 'M4 12h16M14 6l6 6-6 6',
  left: 'M20 12H4M10 6l-6 6 6 6',
};
export function icon(name, size = 18, cls = '') {
  const svg = document.createElementNS(NS, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': size < 12 ? 3 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'aria-hidden': 'true', class: cls };
  for (const [k, v] of Object.entries(attrs)) if (v !== '') svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}
