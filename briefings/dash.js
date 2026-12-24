// Small runtime for the two briefing pages (ops-room.html, commanders-brief.html).
// It loads the page's data.json, works out the figures and redraws. No third-party code.
// `d3` below holds only the few helpers the pages use, under the names they were written with.
const d3 = (() => {
  const nums = (a, f = (x) => x) => a.map((x) => f(x)).filter((v) => v != null && !Number.isNaN(+v)).map(Number);
  const groups = (a, key) => { const m = new Map(); for (const x of a) { const k = key(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return [...m]; };
  const rollups = (a, reduce, key) => groups(a, key).map(([k, v]) => [k, reduce(v)]);
  // Web Mercator, enough for the map: straight lines between points, no clipping.
  const merc = ([lon, lat]) => [lon * Math.PI / 180, Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
  const geoMercator = () => {
    let k = 1, tx = 0, ty = 0;
    const p = (c) => { const [x, y] = merc(c); return [x * k + tx, ty - y * k]; };
    p.fitExtent = ([[x0, y0], [x1, y1]], {coordinates}) => {
      const pts = coordinates.map(merc), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const [ax, bx, ay, by] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      k = Math.min((x1 - x0) / (bx - ax), (y1 - y0) / (by - ay));
      tx = (x0 + x1) / 2 - k * (ax + bx) / 2; ty = (y0 + y1) / 2 + k * (ay + by) / 2;
      return p;
    };
    return p;
  };
  const geoPath = (proj) => (o) => {
    const line = (c) => 'M' + c.map((q) => proj(q).map((v) => v.toFixed(3)).join(',')).join('L');
    const ring = (c) => line(c.slice(0, -1)) + 'Z';
    const g = o?.type === 'Feature' ? o.geometry : o;
    switch (g?.type) {
      case 'Polygon': return g.coordinates.map(ring).join('');
      case 'MultiPolygon': return g.coordinates.flat().map(ring).join('');
      case 'LineString': return line(g.coordinates);
      case 'MultiLineString': return g.coordinates.map(line).join('');
      case 'GeometryCollection': return g.geometries.map(geoPath(proj)).join('');
      default: return null;
    }
  };
  const geoGraticule = () => {
    let e = [[-180, -80], [180, 80]], s = [10, 10];
    const make = () => {
      const [[x0, y0], [x1, y1]] = e, lines = [], at = (a, step) => Math.ceil(a / step - 1e-9) * step;
      for (let x = at(x0, s[0]); x <= x1 + 1e-9; x += s[0]) lines.push([[x, y0], [x, y1]]);
      for (let y = at(y0, s[1]); y <= y1 + 1e-9; y += s[1]) lines.push([[x0, y], [x1, y]]);
      return {type: 'MultiLineString', coordinates: lines};
    };
    make.extent = (v) => (e = v, make); make.step = (v) => (s = v, make);
    return make;
  };
  // A small stand-in for d3 selections: each entry is an element with its datum.
  const NS = 'http://www.w3.org/2000/svg';
  const sel = (items) => {
    const val = (v, it, i) => (typeof v === 'function' ? v(it.d, i) : v);
    const api = {
      node: () => items[0]?.el ?? null, nodes: () => items.map((it) => it.el),
      attr: (name, v) => { items.forEach((it, i) => { const s = val(v, it, i); s == null ? it.el.removeAttribute(name) : it.el.setAttribute(name, s); }); return api; },
      text: (v) => { items.forEach((it, i) => { it.el.textContent = val(v, it, i); }); return api; },
      append: (tag) => sel(items.map((it) => ({el: it.el.appendChild(document.createElementNS(NS, tag)), d: it.d}))),
      selectAll: () => ({data: (rows) => ({join: (tag) => sel(rows.map((d) => ({el: items[0].el.appendChild(document.createElementNS(NS, tag)), d})))})}),
    };
    return api;
  };
  const scaleSqrt = () => {
    let [a, b] = [0, 1], [r0, r1] = [0, 1];
    const f = (v) => r0 + (r1 - r0) * (Math.sqrt(v) - Math.sqrt(a)) / (Math.sqrt(b) - Math.sqrt(a));
    f.domain = (v) => ([a, b] = v, f); f.range = (v) => ([r0, r1] = v, f);
    return f;
  };
  return {
    groups, rollups, rollup: (a, reduce, key) => new Map(rollups(a, reduce, key)),
    sum: (a, f) => nums(a, f).reduce((x, y) => x + y, 0),
    max: (a, f) => { const v = nums(a, f); return v.length ? Math.max(...v) : undefined; },
    maxIndex: (a, f) => { const v = a.map((x) => +f(x)); return v.indexOf(Math.max(...v)); },
    median: (a) => { const v = nums(a).sort((x, y) => x - y), n = v.length; return n ? (v[(n - 1) >> 1] + v[n >> 1]) / 2 : undefined; },
    format: () => (v) => Number(v).toLocaleString('en-US', {maximumFractionDigits: 0}), // only ',' is used
    easeCubicOut: (t) => 1 - Math.pow(1 - t, 3),
    scaleSqrt, geoMercator, geoPath, geoGraticule, select: (el) => sel([{el}]),
  };
})();

const dash = (() => {
  const root = document.querySelector('#dash-root'), store = new Map(), calcs = new Map(), draws = new Map(), after = [];
  let ready = false;
  const data = (id) => {
    if (!ready) return {status: 'loading', data: null};
    if (!store.has(id)) {
      const c = calcs.get(id);
      if (!c) return {status: 'missing', data: null};
      const inputs = c.inputs.map((i) => data(i));
      if (inputs.some((d) => d.status !== 'ok')) return {status: 'error', data: null};
      store.set(id, c.fn(...inputs.map((d) => d.data)));
    }
    return {status: 'ok', data: store.get(id)};
  };
  const run = (names) => { for (const el of root.querySelectorAll('[data-draw]')) if (!names || names.includes(el.dataset.draw)) draws.get(el.dataset.draw)?.(el); };
  addEventListener('DOMContentLoaded', async () => {
    try {
      const res = await fetch(root.dataset.src, {credentials: 'omit'});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      for (const [id, rows] of Object.entries(await res.json())) store.set(id, rows);
      ready = true;
    } catch (e) {
      console.error('briefing data:', e);
      document.querySelector('#load-error').hidden = false;
      return;
    }
    run(); after.forEach((f) => f());
    const map = root.querySelector('[data-draw="map"]'); // the map is drawn to size, so draw it again when its box changes
    if (map) { let w = map.clientWidth, h = map.clientHeight, timer;
      new ResizeObserver(() => { if (map.clientWidth === w && map.clientHeight === h) return;
        [w, h] = [map.clientWidth, map.clientHeight]; clearTimeout(timer); timer = setTimeout(() => run(['map', 'settle']), 120); }).observe(map); }
  });
  return {data, calc: (id, c) => calcs.set(id, c), draw: (name, f) => draws.set(name, f), onData: (f) => after.push(f)};
})();
