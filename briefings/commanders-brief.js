// ---- The briefing's window: the 30 days up to the newest date in the feed ----
const cbWindow = (feed) => {
  const rows = (Array.isArray(feed) ? feed : []).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)));
  const end = rows.reduce((m, r) => (r.date > m ? r.date : m), '');
  if (!end) return {end: '', start: '', inc: [], reg: []};
  const start = new Date(Date.parse(end + 'T00:00:00Z') - 29 * 864e5).toISOString().slice(0, 10);
  const inW = rows.filter((r) => r.date >= start && r.date <= end);
  return {end, start, inc: inW.filter((r) => r.category === 'Incident'), reg: inW.filter((r) => r.category !== 'Incident')};
};
const cbDay = (iso) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-SG', {day: 'numeric', month: 'short', timeZone: 'UTC'}) : '');
const cbName = (e) => String(e ?? '').replace(/\s*\(.*$/, '').replace(/\s+–\s+.*$/, '').trim();
const cbSay = (v) => (v >= 1e6 ? +(v / 1e6).toPrecision(2) + ' million' : d3.format(',')(+(+v).toPrecision(2)));
const CB_KINDS = [ // data types, as the feed's data_exposed words them
  ['Identity (NRIC, passport)', /NRIC|passport|travel document|Identity/i],
  ['Contact details', /Contact/i],
  ['Financial or account', /Financial|account|card|payment/i],
  ['Booking or order details', /Booking|Order|travel/i],
  ["Children's or health data", /Children|Health/i],
  ['Not disclosed', /Not disclosed|unspecified/i]];
const CB_ACTS = [['ransomware', /Ransomware/i], ['detection', /Detection/i], ['nric', /NRIC|Data minimisation/i], ['access', /Identity & access|Third-party/i]];
// The cyber tension index: five factors of up to 20 points each, scored against fixed reference points the briefing team chose.
const CB_FULL = {confirmed: 15, people: 1e6, claims: 10, alerts: 20}; // what scores the full 20
const CB_SENSITIVE = /NRIC|passport|Identity|Financial|account|Health|Children/i;
const cbTension = (inc, reg) => {
  const pts = (x) => Math.round(20 * Math.max(0, Math.min(1, x)));
  const confirmed = inc.filter((r) => /^Confirmed/i.test(r.status)).length;
  const maxP = d3.max(inc, (r) => +r.affected || 0) || 0;
  const sensitive = inc.filter((r) => CB_SENSITIVE.test(r.data_exposed || '')).length;
  const claims = inc.filter((r) => /Ransomware/i.test((r.type || '') + ' ' + (r.vector || ''))).length;
  const alerts = reg.filter((r) => /^CSA/.test(r.entity) && r.type === 'Alert').length;
  return [
    {factor: 'Confirmed incidents', points: pts(confirmed / CB_FULL.confirmed), basis: confirmed + ' confirmed'},
    {factor: 'Largest exposure', points: maxP > 1 ? pts(Math.log10(maxP) / Math.log10(CB_FULL.people)) : 0, basis: maxP ? d3.format(',')(maxP) + ' people' : 'none given'},
    {factor: 'Sensitive data', points: pts(inc.length ? sensitive / inc.length : 0), basis: sensitive + ' of ' + inc.length + ' incidents'},
    {factor: 'Ransomware pressure', points: pts(claims / CB_FULL.claims), basis: claims + ' ransomware incidents'},
    {factor: 'Advisory tempo', points: pts(alerts / CB_FULL.alerts), basis: alerts + ' CSA alerts'}];
};
const cbLevel = (index) => (index >= 70 ? 'high' : index >= 40 ? 'elevated' : 'guarded');
const cbHash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>>= 0; };

dash.calc('win', {inputs: ['feed'], title: 'Brief summary, last 30 days', description: 'Counts and headline facts for the 30 days up to the newest item in the feed.',
  fn: (feed) => {
    const {end, start, inc, reg} = cbWindow(feed);
    const confirmed = inc.filter((r) => /^Confirmed/i.test(r.status)).length;
    const sec = d3.rollups(inc, (v) => v.length, (r) => r.sector || 'Unknown').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const sized = inc.filter((r) => +r.affected > 0).sort((a, b) => b.affected - a.affected);
    const days = inc.map((r) => r.days_to_disclose).filter((d) => d != null && d !== '' && Number.isFinite(+d)).map(Number);
    const kinds = CB_KINDS.map(([k, re]) => [k, inc.filter((r) => re.test(r.data_exposed || '')).length]);
    const known = kinds.filter(([k]) => k !== 'Not disclosed').sort((a, b) => b[1] - a[1]);
    const csa = reg.filter((r) => /^CSA/.test(r.entity)).length;
    const maxP = sized.length ? +sized[0].affected : 0;
    const index = d3.sum(cbTension(inc, reg), (f) => f.points), level = cbLevel(index);
    return [{start: cbDay(start), end: cbDay(end), incidents: inc.length, confirmed, claimed: inc.length - confirmed,
      index, level, level_up: level.toUpperCase(),
      top_sector: (sec[0]?.[0] ?? '').replace(' / ', ' and '), top_n: sec[0]?.[1] ?? 0, second_sector: (sec[1]?.[0] ?? '').replace(' / ', ' and '), second_n: sec[1]?.[1] ?? 0,
      biggest: sized.length ? cbName(sized[0].entity) : 'none disclosed', biggest_said: maxP ? cbSay(maxP) : '', with_count: sized.length,
      n_identity: kinds[0][1], n_unknown: kinds[kinds.length - 1][1], top_exposed: known[0]?.[0] ?? '', top_exposed_said: (known[0]?.[0] ?? '').toLowerCase().replace(/\s*\(.*\)/, ''), top_exposed_n: known[0]?.[1] ?? 0,
      median_days: days.length ? d3.median(days) : null, max_days: days.length ? d3.max(days) : null,
      csa, other_reg: reg.length - csa, reg_total: reg.length}];
  }});
dash.calc('sectors', {inputs: ['feed'], title: 'Incidents by sector, last 30 days', description: 'Top seven sectors; the rest grouped as Other.',
  fn: (feed) => {
    const s = d3.rollups(cbWindow(feed).inc, (v) => v.length, (r) => r.sector || 'Unknown').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const top = s.slice(0, 7).map(([sector, n]) => ({sector, n})), rest = d3.sum(s.slice(7), (d) => d[1]);
    return rest ? [...top, {sector: 'Other sectors', n: rest}] : top;
  }});
dash.calc('scale', {inputs: ['feed'], title: 'People affected, largest incidents', description: 'Incidents in the last 30 days that gave a number of people affected, largest first.',
  fn: (feed) => cbWindow(feed).inc.filter((r) => +r.affected > 0).sort((a, b) => b.affected - a.affected).slice(0, 7)
    .map((r) => ({entity: cbName(r.entity), affected: +r.affected}))});
dash.calc('exposed', {inputs: ['feed'], title: 'Incidents by data exposed', description: 'One incident can count under several types.',
  fn: (feed) => { const inc = cbWindow(feed).inc;
    const all = CB_KINDS.map(([kind, re]) => ({kind, n: inc.filter((r) => re.test(r.data_exposed || '')).length})).filter((d) => d.n > 0);
    return [...all.filter((d) => d.kind !== 'Not disclosed').sort((a, b) => b.n - a.n), ...all.filter((d) => d.kind === 'Not disclosed')]; }});
dash.calc('speed', {inputs: ['feed'], title: 'Days from detection to public disclosure', description: 'Incidents in the last 30 days with both dates known, slowest first.',
  fn: (feed) => cbWindow(feed).inc.filter((r) => r.days_to_disclose != null && r.days_to_disclose !== '' && Number.isFinite(+r.days_to_disclose))
    .sort((a, b) => b.days_to_disclose - a.days_to_disclose).slice(0, 8).map((r) => ({entity: cbName(r.entity), days: +r.days_to_disclose}))});
dash.calc('regs', {inputs: ['feed'], title: 'Regulator publications, last 30 days', description: 'CSA/SingCERT alerts and advisories, PDPC, MAS and other agencies.',
  fn: (feed) => { const reg = cbWindow(feed).reg;
    const n = (f) => reg.filter(f).length;
    return [{body: 'CSA / SingCERT alerts', n: n((r) => /^CSA/.test(r.entity) && r.type === 'Alert')},
      {body: 'CSA advisories and disclosures', n: n((r) => /^CSA/.test(r.entity) && r.type !== 'Alert')},
      {body: 'PDPC decisions and statements', n: n((r) => /^PDPC/.test(r.entity))},
      {body: 'MAS', n: n((r) => /^MAS/.test(r.entity))},
      {body: 'Other agencies', n: n((r) => !/^(CSA|PDPC|MAS)/.test(r.entity))}]; }});
dash.calc('acts', {inputs: ['feed'], title: 'Incidents behind each decision', description: 'Incidents in the last 30 days whose control areas point to each decision, and their share of all incidents.',
  fn: (feed) => { const inc = cbWindow(feed).inc;
    return CB_ACTS.map(([key, re]) => { const n = inc.filter((r) => re.test(r.control_areas || '')).length; return {key, n, share: inc.length ? +(n / inc.length).toFixed(3) : 0}; }); }});

dash.calc('tension', {inputs: ['feed'], title: 'Cyber tension index factors', description: 'Five factors of up to 20 points each, for the last 30 days of the feed.',
  fn: (feed) => { const {inc, reg} = cbWindow(feed); return cbTension(inc, reg); }});
dash.calc('pins', {inputs: ['feed', 'districts'], title: 'Incidents on the map', description: 'Incidents in the last 30 days, newest first, each placed near the district typical of its sector.',
  fn: (feed, districts) => {
    const at = new Map(districts.map((d) => [d.sector, d])), fallback = at.get('Unknown') ?? {district: 'Downtown Core', lat: 1.2873, lon: 103.8545};
    return cbWindow(feed).inc.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.source_tier ?? 9) - (b.source_tier ?? 9))).map((r) => {
      const d = at.get(r.sector) ?? fallback, h = cbHash(r.id), ang = (h % 360) * Math.PI / 180, rad = 0.004 + ((h >> 9) % 8) * 0.0022;
      const claimed = /^Claimed/i.test(r.status || '');
      return {id: r.id, entity: cbName(r.entity), said: cbName(r.entity) + (claimed ? (/ransomware/i.test(r.type || '') ? ', an unverified ransomware claim' : ', an unverified claim') : ''), day: cbDay(r.date), sector: r.sector, district: d.district,
        lat: +(+d.lat + rad * Math.sin(ang)).toFixed(4), lon: +(+d.lon + rad * Math.cos(ang)).toFixed(4),
        type: r.type, confirmed: /^Confirmed/i.test(r.status) ? 'yes' : 'no', affected: +r.affected || null,
        identity: /NRIC|passport|Identity/i.test(r.data_exposed || '') ? 'yes' : 'no',
        dated: r.days_to_disclose != null && r.days_to_disclose !== '' ? 'yes' : 'no'};
    });
  }});
dash.calc('intel', {inputs: ['feed'], title: 'Intel feed', description: 'The twelve newest items in the feed, incidents and regulator publications.',
  fn: (feed) => [...feed].filter((r) => r.date).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 12).map((r) => ({
    day: cbDay(r.date), entity: cbName(r.entity), kind: r.type, cat: r.category === 'Incident' ? 'incident' : 'regulator',
    tier: r.source_tier_label || '', url: /^https?:\/\//.test(r.url || '') ? r.url : ''}))});
const CB_TERMS = [['Ransomware', /ransomware/i], ['NRIC', /NRIC/], ['Customer data', /customer/i], ['Vulnerability', /vulnerab|CVE-/i], ['Patch', /patch/i],
  ['Vendor / third party', /third[- ]party|vendor|supplier/i], ['Credentials', /credential|password/i], ['PDPC', /PDPC/], ['MAS', /\bMAS\b/], ['AI', /\bAI\b|artificial intelligence/i],
  ['Leak site', /leak site/i], ['Healthcare', /health|patient|clinic/i], ['Scam', /scam|impersonat/i], ['Phishing', /phish/i]];
dash.calc('keywords', {inputs: ['feed'], title: 'Keywords, last 30 days', description: 'Items in the last 30 days that mention each term.',
  fn: (feed) => { const {inc, reg} = cbWindow(feed), all = [...inc, ...reg];
    return CB_TERMS.map(([term, re]) => ({term, n: all.filter((r) => re.test([r.summary, r.type, r.data_exposed, r.control_areas].join(' '))).length}))
      .filter((d) => d.n > 0).sort((a, b) => b.n - a.n); }});

const root = document.querySelector('#dash-root'), vs = root.querySelector('.vs'), stage = vs.querySelector('.vs-stage');
const [chs, caps, mks] = ['.vs-ch', '.vs-cap', '.vs-mk'].map((q) => [...vs.querySelectorAll(q)]);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const write = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
const says = (i) => [...(caps[i]?.querySelectorAll('.vs-s:not([hidden])') ?? [])];
const called = (i) => ['.vs-label', 'h1, h2, h3'].map((q) => chs[i]?.querySelector(q)).map((el) => (el ? words(el).split(' · ')[0] : '')).find(Boolean) ?? String(i + 1);
const fmt = {'scale.affected': d3.format(','), 'win.median_days': (v) => String(+(+v).toFixed(1))};
let said = [], durs = [], rate = [], clips = [], cur = 0, t = Infinity, playing = false, begun = false, raf = 0, last = 0, heard = null, was = null, pace = 1;
const phase = () => root.getAttribute('data-dash-read-phase');
const paced = (at) => (phase() ? at * pace : at);
const cue = (i, word) => paced(Math.max(0, said[i].indexOf(word)) / (rate[i] || 15));
const moved = (t, from, len = 0.6) => d3.easeCubicOut(Math.max(0, Math.min(1, (t - from) / len)));
const places = (v) => { const [m, e = 0] = String(v).split('e'); return Math.min(100, Math.max(0, (m.split('.')[1] ?? '').length - e)) || 0; };
const shown = (s) => (String(s).match(/\.(\d+)/)?.[1] ?? '').length;
const count = (real, copy, p, value, f) => {
  real.style.opacity = p < 1 ? 0 : 1; copy.style.opacity = p > 0 && p < 1 ? 1 : 0;
  if (p >= 1) return;
  let s = f(value * p);
  if (shown(s) > shown(f(value))) s = f(+(value * p).toFixed(places(value)));
  write(copy, s);
};

// ---- Drawings ----
const okRows = (id) => { const d = dash.data(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : null; };
const mark = (tag, source, field, row, cls) => { const e = document.createElement(tag); if (cls) e.className = cls;
  Object.assign(e.dataset, {source, field, row: String(row)}); fig(e); return e; };
const div = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text != null) e.textContent = text; return e; };
function tipFor(el) { // a tooltip kept inside its drawing
  const tip = div('cb-tip'); el.append(tip);
  return (row, text) => {
    row.onpointerenter = row.onpointermove = (e) => { write(tip, text); const b = el.getBoundingClientRect();
      tip.style.left = Math.min(b.width - tip.offsetWidth - 4, e.clientX - b.left + 12) + 'px'; tip.style.top = (e.clientY - b.top - 34) + 'px'; tip.classList.add('is-on'); };
    row.onpointerleave = () => tip.classList.remove('is-on');
  };
}
function bars(el, src, lab, val, unit) {
  const rows = okRows(src);
  if (!rows || !rows.length) return el.replaceChildren('—');
  const max = d3.max(rows, (r) => +r[val]) || 1;
  el.replaceChildren(); el.style.setProperty('--n', rows.length);
  const tip = tipFor(el);
  rows.forEach((r, i) => {
    const row = div('cb-row' + (i === 0 ? ' is-acc' : '')), track = div('cb-track'), bar = div('cb-bar');
    bar.dataset.share = String(0.62 * (+r[val] / max));
    track.append(bar, mark('span', src, val, i, 'cb-val'));
    row.append(div('cb-lab', r[lab]), track); el.insertBefore(row, el.lastChild);
    tip(row, r[lab] + ': ' + d3.format(',')(+r[val]) + ' ' + unit);
  });
}
dash.draw('sectors', (el) => bars(el, 'sectors', 'sector', 'n', 'incidents'));
dash.draw('scale', (el) => bars(el, 'scale', 'entity', 'affected', 'people affected'));
dash.draw('exposed', (el) => bars(el, 'exposed', 'kind', 'n', 'incidents'));
dash.draw('units', (el) => {
  const w = okRows('win')?.[0];
  if (!w || !w.incidents) return el.replaceChildren('—');
  const n = w.incidents, cols = Math.min(n, Math.max(5, Math.ceil(Math.sqrt(n * 2.4)))), grid = div('cb-grid');
  grid.style.setProperty('--cols', cols); grid.style.setProperty('--rows', Math.ceil(n / cols));
  for (let j = 0; j < n; j++) grid.append(div('cb-sq ' + (j < w.confirmed ? 'is-c' : 'is-u')));
  const leg = div('cb-leg'), a = div('is-c'), b = div('is-u');
  const ba = mark('b', 'win', 'confirmed', 0), bb = mark('b', 'win', 'claimed', 0);
  a.append(ba, 'confirmed'); b.append(bb, 'claimed, unverified'); leg.append(a, b);
  el.replaceChildren(grid, leg);
  const tip = tipFor(el); [...grid.children].forEach((sq, j) => tip(sq, j < w.confirmed ? 'Confirmed incident' : 'Ransomware claim, unverified'));
});
const CB_PDPA_DAYS = 3; // the PDPA's notification window, for reference
dash.draw('speed', (el) => {
  const rows = okRows('speed');
  if (!rows || !rows.length) return el.replaceChildren('—');
  const max = Math.max(CB_PDPA_DAYS, d3.max(rows, (r) => r.days)) * 1.12;
  el.replaceChildren(); el.style.setProperty('--n', rows.length);
  const tip = tipFor(el);
  rows.forEach((r, i) => {
    const row = div('cb-row' + (r.days > CB_PDPA_DAYS ? ' is-late' : '')), track = div('cb-track'), stem = div('cb-stem'), dot = div('cb-dot');
    const val = mark('span', 'speed', 'days', i, 'cb-val');
    for (const e of [stem, dot, val]) e.dataset.share = String(r.days / max);
    track.append(stem, dot, val);
    const rule = div('cb-rule'); rule.style.left = (CB_PDPA_DAYS / max) * 100 + '%';
    if (i === 0) rule.append(Object.assign(document.createElement('span'), {textContent: '3-day PDPA window'}));
    track.append(rule);
    row.append(div('cb-lab', r.entity), track); el.insertBefore(row, el.lastChild);
    tip(row, r.entity + ': ' + r.days + ' days, detection to disclosure');
  });
});
dash.draw('regs', (el) => {
  const rows = okRows('regs');
  if (!rows || !rows.length) return el.replaceChildren('—');
  const top = d3.maxIndex(rows, (r) => r.n);
  el.replaceChildren(...rows.map((r, i) => { const tile = div('cb-tile' + (i === top ? ' is-acc' : '')); tile.title = r.body + ': ' + r.n;
    tile.append(mark('b', 'regs', 'n', i), Object.assign(document.createElement('span'), {textContent: r.body})); return tile; }));
});
dash.draw('meter', (el) => {
  const r = okRows('acts')?.[+el.dataset.row];
  const b = el.firstElementChild?.tagName === 'B' ? el.firstElementChild : document.createElement('b');
  b.dataset.share = String(r ? r.share : 0); if (b.parentNode !== el) el.replaceChildren(b);
});


// ---- The map: one shared map behind every chapter; scenes move its camera ----
let M = null; // what the map drawing made: projection, size, camera group, pins
const CB_BOX = {type: 'MultiPoint', coordinates: [[96, -6], [121, 16]]};
dash.draw('map', (el) => {
  const geo = okRows('geo'), pins = okRows('pins') ?? [], dist = okRows('districts') ?? [];
  if (!geo) { M = null; return el.replaceChildren('—'); }
  const w = Math.max(320, el.clientWidth || 800), h = Math.max(240, el.clientHeight || 450);
  const proj = d3.geoMercator().fitExtent([[0, 0], [w, h]], CB_BOX), path = d3.geoPath(proj);
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('class', 'cb-svg').attr('viewBox', `0 0 ${w} ${h}`).attr('aria-hidden', 'true');
  svg.append('rect').attr('class', 'cb-sea').attr('width', w).attr('height', h);
  const cam = svg.append('g').attr('class', 'cb-cam');
  cam.append('path').attr('class', 'cb-grid').attr('d', path(d3.geoGraticule().extent([[90, -15], [130, 25]]).step([2, 2])()));
  cam.append('path').attr('class', 'cb-grid cb-fine').attr('d', path(d3.geoGraticule().extent([[103.4, 1.0], [104.4, 1.7]]).step([0.05, 0.05])()));
  const shape = (r) => { try { return JSON.parse(r.shape); } catch { return null; } };
  for (const layer of ['region', 'coast', 'singapore'])
    cam.append('g').attr('class', 'cb-' + layer).selectAll('path').data(geo.filter((r) => r.detail === layer)).join('path')
      .attr('d', (r) => { const g = shape(r); return g ? path({type: 'Feature', geometry: g}) : null; });
  const place = (lon, lat) => `translate(${proj([lon, lat]).join(',')})`;
  const sg = cam.append('g').attr('class', 'cb-sgmark').attr('transform', place(103.82, 1.352)).append('g').attr('class', 'cb-ctr');
  sg.append('circle').attr('class', 'cb-ring').attr('r', 10); sg.append('circle').attr('class', 'cb-core').attr('r', 4);
  sg.append('text').attr('x', 10).attr('y', -10).text('SINGAPORE');
  const n = d3.rollup(pins, (v) => v.length, (p) => p.district), kept = []; // label the busiest districts, skipping any that would crowd a neighbour at Singapore zoom
  for (const d of [...dist].filter((d, i, a) => n.has(d.district) && a.findIndex((e) => e.district === d.district) === i).sort((a, b) => n.get(b.district) - n.get(a.district))) {
    const [x, y] = proj([+d.lon, +d.lat]); if (kept.every((e) => Math.hypot(e.x - x, e.y - y) * CB_V.sg.k > 90)) kept.push({...d, x, y}); }
  const labs = cam.append('g').attr('class', 'cb-districts').selectAll('g').data(kept)
    .join('g').attr('transform', (d) => place(+d.lon, +d.lat)).append('g').attr('class', 'cb-ctr');
  labs.append('text').attr('y', 22).attr('text-anchor', 'middle').text((d) => d.district.toUpperCase());
  const maxA = d3.max(pins, (p) => p.affected) || 1, size = d3.scaleSqrt().domain([0, maxA]).range([1, 3]);
  const pg = cam.append('g').attr('class', 'cb-pins').selectAll('g').data(pins).join('g')
    .attr('class', (p) => 'cb-pin ' + (p.confirmed === 'yes' ? 'is-c' : 'is-u')).attr('transform', (p) => place(p.lon, p.lat));
  const ctr = pg.append('g').attr('class', 'cb-ctr');
  ctr.append('circle').attr('class', 'cb-ring').attr('r', 9); ctr.append('circle').attr('class', 'cb-core').attr('r', 5);
  ctr.append('title').text((p) => `${p.entity} · ${p.type} · ${p.day}${p.affected ? ' · ' + d3.format(',')(p.affected) + ' affected' : ''}`);
  M = {proj, w, h, svg: svg.node(), cam: cam.node(), pins, pinEls: pg.nodes(), sizes: pins.map((p) => (p.affected ? size(p.affected) : 1))};
});
dash.draw('hud', () => {}); // the camera readout, written by the scenes
const CB_V = {region: {lon: 107, lat: 5, k: 1}, sea: {lon: 104.6, lat: 2.6, k: 2.8}, sg: {lon: 103.84, lat: 1.335, k: 40}, near: {lon: 103.85, lat: 1.36, k: 9}, wide: {lon: 103.86, lat: 1.36, k: 22}};
const lerpV = (a, b, p) => ({lon: a.lon + (b.lon - a.lon) * p, lat: a.lat + (b.lat - a.lat) * p, k: a.k * Math.pow(b.k / a.k, p)});
let camNow = CB_V.sea;
function aim(v, t) { // points the camera, from a scene
  camNow = v; if (!M || !M.cam.isConnected) return;
  const wide = M.w > M.h * 1.2, fx = wide ? M.w * 0.33 : M.w / 2, fy = wide ? M.h * 0.6 : M.h * 0.4, [x, y] = M.proj([v.lon, v.lat]);
  M.cam.style.transform = `translate(${fx}px,${fy}px) scale(${v.k}) translate(${-x}px,${-y}px)`;
  const s = M.svg.style, near = Math.max(0, Math.min(1, (v.k - 3) / 7));
  s.setProperty('--ik', String(1 / v.k)); s.setProperty('--near', near.toFixed(3));
  const f = t === Infinity ? 0.35 : (t * 0.7) % 1; s.setProperty('--pulse', (1 + 1.6 * f).toFixed(3)); s.setProperty('--pulse-o', (0.9 * (1 - f)).toFixed(3));
  write(vs.querySelector('.cb-hud'), `${v.lat.toFixed(3)}°N  ${v.lon.toFixed(3)}°E  ·  ZOOM ${v.k < 10 ? v.k.toFixed(1) : Math.round(v.k)}×`);
}
const fly = (t, from, to, at = 0, len = 1.8) => aim(lerpV(from, to, moved(t, at, len)), t);
function setPins(fn) { if (!M) return; M.pinEls.forEach((el, j) => { const o = fn(M.pins[j], j, M.sizes[j]) ?? {};
  el.style.opacity = o.o ?? 1; el.classList.toggle('is-hot', !!o.hot); el.classList.toggle('is-dim', !!o.dim); el.style.setProperty('--s', String(o.s ?? 1)); }); }

dash.draw('latest', (el) => {
  const rows = okRows('pins');
  if (!rows || !rows.length) return el.replaceChildren('—');
  el.replaceChildren(...rows.slice(0, 4).map((r, j) => { const li = document.createElement('li');
    const meta = div('cb-lmeta', `${r.day} · ${r.district}`), what = div('cb-lwhat', `${r.type}${r.confirmed === 'yes' ? '' : ' · unverified'}`);
    li.append(meta, mark('b', 'pins', 'entity', j), what); return li; }));
});
dash.draw('factors', (el) => {
  const rows = okRows('tension');
  if (!rows || !rows.length) return el.replaceChildren('—');
  el.replaceChildren(...rows.map((r, i) => { const row = div('cb-frow'), bar = div('cb-fbar'), fill = document.createElement('i');
    fill.style.width = (r.points / 20) * 100 + '%'; bar.append(fill); row.title = r.basis;
    row.append(div('cb-flab', r.factor), bar, mark('b', 'tension', 'points', i)); return row; }));
});
dash.draw('intel', (el) => {
  const rows = okRows('intel');
  if (!rows || !rows.length) return el.replaceChildren();
  el.replaceChildren(...rows.map((r, i) => { const li = document.createElement('li'); li.className = 'is-' + r.cat;
    const top = div('cb-imeta', `${r.day} · ${r.kind}`), name = mark('b', 'intel', 'entity', i);
    li.append(top);
    if (r.url && /^https?:\/\//.test(r.url)) { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.append(name); li.append(a); } else li.append(name);
    li.append(div('cb-itier', r.tier)); return li; }));
});
dash.draw('keywords', (el) => {
  const rows = okRows('keywords');
  if (!rows || !rows.length) return el.replaceChildren();
  const max = d3.max(rows, (r) => r.n) || 1;
  el.replaceChildren(...rows.map((r, i) => { const li = document.createElement('li'); li.style.setProperty('--w', String(0.35 + 0.65 * r.n / max));
    li.append(Object.assign(document.createElement('span'), {textContent: r.term}), mark('b', 'keywords', 'n', i)); return li; }));
});

// ---- Scenes: each chapter moves the map's camera and pins, then builds its card ----
const grow = (ch, i, word, t, gap = 0.08) => { const at = cue(i, word);
  ch.querySelectorAll('.cb-row').forEach((row, j) => { const p = moved(t, at + j * gap);
    for (const b of row.querySelectorAll('.cb-bar')) b.style.width = (+b.dataset.share * p * 100) + '%';
    for (const v of row.querySelectorAll('.cb-val')) v.style.opacity = moved(t, at + j * gap + 0.45, 0.3); }); };
const norm = (s) => String(s ?? '').replace(' / ', ' and ');
const latestViews = () => (M ? M.pins.slice(0, 4).map((p) => ({lon: p.lon, lat: p.lat, k: 60})) : []);
const scenes = [
  (t) => { const ch = chs[0], real = ch.querySelector('.cb-real'), copy = ch.querySelector('.cb-copy'), w = okRows('win')?.[0];
    fly(t, CB_V.region, CB_V.sea, 0, Math.max(2, cue(0, 'The cyber') + 1)); setPins(() => ({o: 0}));
    if (real && copy && w) count(real, copy, moved(t, cue(0, 'The cyber'), 1.4), w.index, (v) => String(Math.round(v)));
    for (const e of ch.querySelectorAll('.cb-unit, .cb-roster')) e.style.opacity = moved(t, cue(0, 'We logged') + 0.3); },
  (t) => { const ch = chs[1], at = cue(1, 'Of the'), c = cue(1, 'confirmed'), u = cue(1, 'The other');
    fly(t, CB_V.sea, CB_V.sg, 0, 1.8);
    setPins((p, j) => ({o: moved(t, at + j * 0.05, 0.3), hot: p.confirmed === 'yes' ? t >= c : false, dim: p.confirmed !== 'yes' && t < u}));
    ch.querySelectorAll('.cb-sq').forEach((sq, j) => { sq.style.opacity = 0.25 + 0.75 * moved(t, at + j * 0.03, 0.3);
      sq.classList.toggle('is-lit', t >= (sq.classList.contains('is-c') ? c : u)); });
    const legs = ch.querySelectorAll('.cb-leg > div'); if (legs[0]) legs[0].style.opacity = moved(t, c); if (legs[1]) legs[1].style.opacity = moved(t, u); },
  (t) => { const ch = chs[2], views = latestViews(), names = M ? M.pins.slice(0, 4).map((p) => p.entity) : [];
    let v = CB_V.sg, cur2 = -1;
    views.forEach((to, j) => { const at = Math.max(0, cue(2, names[j]) - 0.4); if (t >= at) { v = lerpV(v, to, moved(t, at, 1.4)); cur2 = j; } });
    if (t === Infinity) { v = views[views.length - 1] ?? CB_V.sg; cur2 = views.length - 1; }
    aim(v, t); setPins((p, j) => ({hot: j === cur2, dim: j !== cur2, s: j === cur2 ? 1.6 : 1}));
    ch.querySelectorAll('.cb-latest > li').forEach((li, j) => { li.classList.toggle('is-on', j === cur2); li.style.opacity = j <= Math.max(cur2, 0) || t === Infinity ? 1 : 0.35; }); },
  (t) => { const top = norm(okRows('win')?.[0]?.top_sector), at = cue(3, 'took the most');
    const lv = latestViews(), from = lv[lv.length - 1] ?? CB_V.sg; fly(t, from, CB_V.sg, 0, 1.6);
    setPins((p) => { const hit = norm(p.sector) === top; return {hot: hit && t >= at, dim: !hit && t >= at}; });
    grow(chs[3], 3, 'took the most', t); },
  (t) => { const at = cue(4, 'largest exposure'); fly(t, CB_V.sg, CB_V.sg); const p = moved(t, at, 1);
    setPins((pin, j, size) => ({hot: !!pin.affected && t >= at, dim: !pin.affected && t >= at, s: 1 + (size - 1) * p}));
    grow(chs[4], 4, 'largest exposure', t); },
  (t) => { const at = cue(5, 'Identity data'); fly(t, CB_V.sg, CB_V.sg);
    setPins((p) => ({hot: p.identity === 'yes' && t >= at, dim: p.identity !== 'yes' && t >= at}));
    grow(chs[5], 5, 'most common loss', t); },
  (t) => { const ch = chs[6], at = cue(6, 'median'); fly(t, CB_V.sg, CB_V.sg);
    setPins((p) => ({hot: p.dated === 'yes' && t >= at, dim: p.dated !== 'yes' && t >= at}));
    ch.querySelectorAll('.cb-row').forEach((row, j) => { const p = moved(t, at + j * 0.1, 0.8);
      for (const e of row.querySelectorAll('.cb-stem')) e.style.width = +e.dataset.share * p * 100 + '%';
      for (const e of row.querySelectorAll('.cb-dot, .cb-val')) { e.style.left = +e.dataset.share * p * 100 + '%'; e.style.opacity = p > 0 ? 1 : 0; } });
    for (const r of ch.querySelectorAll('.cb-rule')) r.style.opacity = 0.85 * moved(t, cue(6, 'For comparison')); },
  (t) => { const ch = chs[7], at = cue(7, 'CSA and'), o = cue(7, 'PDPC, MAS'); fly(t, CB_V.sg, CB_V.near, 0, 1.6);
    setPins(() => ({dim: true}));
    ch.querySelectorAll('.cb-tile').forEach((tile, j) => { const p = moved(t, (j < 2 ? at : o) + (j % 2) * 0.15);
      tile.style.opacity = p; tile.style.transform = `translateY(${(1 - p) * 12}px)`; }); },
  (t) => { const ch = chs[8], cues = ['First', 'Second', 'Third', 'Fourth'].map((w) => cue(8, w)); fly(t, CB_V.near, CB_V.wide, 0, 1.6);
    setPins((p) => ({hot: p.confirmed === 'yes'}));
    ch.querySelectorAll('.cb-acts > li').forEach((li, j) => { const p = moved(t, cues[j] ?? 0); li.style.opacity = 0.2 + 0.8 * p;
      for (const b of li.querySelectorAll('.cb-meter > b')) b.style.width = +b.dataset.share * moved(t, (cues[j] ?? 0) + 0.3, 0.8) * 100 + '%'; }); },
];

function fig(el) {
  const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const {source, field, where, row: n} = el.dataset, d = dash.data(source), rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  const row = where == null ? rows[+(n ?? 0)] : rows.find((r) => where.split('&').every((p) => {
    const i = p.indexOf('='); return i > 0 && String(r[dec(p.slice(0, i)).trim()] ?? '') === dec(p.slice(i + 1)); }));
  const v = row?.[field];
  write(el, v == null || v === '' ? '—' : (fmt[source + '.' + field] ?? String)(v));
}
dash.draw('fig', fig);
for (const name of ['runs', 'now', 'copy']) dash.draw(name, () => {});
const due = new Map();
// The recorded voice: one clip per chapter, used only while its text is exactly the caption on screen.
const CB_CLIP = /^\/briefings\/media\/commanders-brief\/[0-9a-f]{16,64}\.mp4$/;
const voiced = () => { const rows = okRows('narration') ?? [];
  return said.map((s, i) => rows.find((r) => +r.chapter === i && r.text === s && CB_CLIP.test(r.url || '') && +r.dur > 0) ?? null); };
function timing() {
  said = chs.map((_, i) => says(i).map(words).join(' ')); clips = voiced();
  rate = said.map((s, i) => (clips[i] ? Math.max(5, s.length / +clips[i].dur) : 15)); // characters a second: the voice's pace, or reading pace
  durs = said.map((s, i) => (clips[i] ? +clips[i].dur + 0.8 : s.length / 15 + 1));
  chs.forEach((_, i) => { let at = 0; for (const s of says(i)) { const w = words(s), j = said[i].indexOf(w, at); due.set(s, (j < 0 ? at : j) / rate[i]); if (j >= 0) at = j + w.length; } });
  write(vs.querySelector('.vs-runs'), String(Math.round(d3.sum(durs) / 5) * 5));
}
function draw(i, t) {
  scenes[i]?.(still.matches || t >= paced(durs[i]) ? Infinity : t);
  const ss = says(i), k = begun ? ss.findLastIndex((s) => t >= paced(due.get(s))) : 0;
  ss.forEach((s, j) => s.classList.toggle('vs-on', j === Math.max(0, k)));
}
function frame() {
  draw(cur, t);
  mks.forEach((m, j) => { for (const bar of m.children) bar.style.width = (j < cur ? 1 : j > cur ? 0 : t === Infinity ? +begun : Math.min(1, t / paced(durs[cur]))) * 100 + '%'; });
}
function show(i, from) {
  if (i !== cur) { draw(cur, Infinity); if (!phase()) write(vs.querySelector('.vs-now'), called(i)); }
  [cur, t] = [i, from];
  speak(); const next = clips[i + 1]; if (next) fetch(next.url).catch(() => {}); // warm the next chapter's clip
  for (const set of [chs, caps]) set.forEach((el, j) => el.classList.toggle('vs-on', j === i));
  chs.forEach((ch, j) => ch.setAttribute('aria-hidden', String(j !== i)));
  for (const set of [mks, caps]) set.forEach((el, j) => (j === i ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current')));
  mks.forEach((m, j) => m.getAttribute('aria-label') === called(j) || m.setAttribute('aria-label', called(j)));
  frame();
}
function tick(now) {
  raf = 0;
  if (!vs.isConnected || (phase() ? phase() !== 'playing' : !playing)) return;
  t = hearing() ? voice.currentTime : t + (last ? Math.min(0.1, (now - last) / 1000) : 0); last = now; speak();
  if (phase() || t < durs[cur]) frame();
  else if (cur < chs.length - 1) show(cur + 1, 0);
  else return play(false);
  raf = requestAnimationFrame(tick);
}
const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
function look() { const on = phase() ? /starting|playing/.test(phase()) : playing; vs.classList.toggle('vs-playing', on); vs.querySelector('.vs-controls .vs-toggle')?.setAttribute('aria-label', on ? 'Pause' : 'Play'); }
function play(on) { playing = on; begun ||= on; look(); frame(); speak(); if (on) kick(); }
const voice = new Audio(); voice.preload = 'auto';
let voiceOn = true;
const hearing = () => !!clips[cur] && voice.dataset.url === clips[cur].url && !voice.paused && !voice.ended && !voice.seeking && voice.readyState >= 3;
voice.onloadedmetadata = () => { if (t > 0.25 && t < voice.duration) voice.currentTime = t; }; // a clip picked up mid-chapter starts where the scene is
function speak() { // keeps the voice on the chapter and moment on screen; the scenes follow its clock while it plays
  const c = clips[cur];
  if (!(playing && voiceOn && c && t < +c.dur)) { if (!voice.paused) voice.pause(); return; }
  if (voice.dataset.url !== c.url) { voice.dataset.url = c.url; voice.src = c.url; }
  else if (voice.readyState >= 1 && Math.abs(voice.currentTime - t) > 0.35) voice.currentTime = t;
  if (voice.paused) voice.play().catch(() => {});
}
const from = (i) => (show(Math.max(0, Math.min(chs.length - 1, i)), 0), phase() || play(true));
const on = (q, f) => { const b = vs.querySelector('.vs-controls ' + q); if (b) b.onclick = f; };
on('.vs-toggle', () => phase() || (playing ? play(false) : t < durs[cur] ? play(true) : from(cur === chs.length - 1 ? 0 : cur)));
on('.vs-back', () => from(cur - 1));
on('.vs-next', () => from(cur + 1));
mks.forEach((m, j) => (m.onclick = () => from(j)));
on('.vs-sound', (e) => { voiceOn = !voiceOn; e.currentTarget.setAttribute('aria-pressed', String(voiceOn)); speak(); });
on('.vs-cc', (e) => e.currentTarget.setAttribute('aria-pressed', String(!vs.classList.toggle('vs-hush'))));
stage.onpointermove = stage.onpointerdown = (e) => {
  const m = e.pointerType === 'mouse', move = e.type === 'pointermove', l = stage.classList;
  if (move && Math.abs(e.clientX - stage.x) + Math.abs(e.clientY - stage.y) < 4) return;
  [stage.x, stage.y] = [e.clientX, e.clientY];
  l.toggle('vs-idle', false); l.toggle('vs-touch', !m); l.toggle('vs-held', move && !!e.target.closest('.vs-controls'));
  clearTimeout(stage.idle); if (m) stage.idle = setTimeout(() => l.add('vs-idle'), 3000);
};
still.onchange = () => (vs.isConnected ? frame() : (still.onchange = null));

const mo = new MutationObserver(() => {
  if (!vs.isConnected) return mo.disconnect();
  const now = vs.querySelector('[data-dash-read-now]'), p = phase(), again = p === 'starting' && was !== 'starting';
  const through = heard && p === 'playing' && was === 'playing';
  const before = was; was = p;
  if (!p) { if (heard) t /= pace; heard = null; if (before) play(/starting|playing/.test(before)); return; }
  playing = false; begun = true; look();
  write(vs.querySelector('.vs-now'), '');
  if (now && (now !== heard || again)) {
    if (through) pace = Math.max(0.5, Math.min(1.5, t / (durs[cur] - 1) || 1));
    const i = caps.indexOf((heard = now));
    if (i >= 0) show(i, 0);
  }
  if (p === 'ended') show(cur, Infinity);
  kick();
});
mo.observe(root, {subtree: true, attributes: true, attributeFilter: ['data-dash-read-phase', 'data-dash-read-now']});

let paper = false;
function seat() {
  const top = vs.querySelector('.vs-in').getBoundingClientRect().top;
  chs.forEach((ch, i) => { const row = ch.querySelector('.vs-say, .vs-draw'); if (row && caps[i]) caps[i].style.top = row.getBoundingClientRect().top - top + 'px'; });
  if (durs.length) frame();
  if (paper && durs.length) scenes.forEach((scene) => scene(Infinity));
}

let box = vs.parentElement;
while (box.parentElement && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
const fit = () => vs.style.setProperty('--room', Math.max(240, box.getBoundingClientRect().bottom - box.scrollTop - vs.getBoundingClientRect().top
  - parseFloat(getComputedStyle(root).paddingBottom) - parseFloat(getComputedStyle(box).paddingBottom)) + 'px');
const ro = new ResizeObserver(() => (vs.isConnected ? (fit(), seat()) : ro.disconnect())); for (const el of [box, stage, ...vs.querySelectorAll('.vs-draw')]) ro.observe(el);
document.fonts.ready.then(() => vs.isConnected && seat());
addEventListener('beforeprint', () => vs.isConnected && (paper = true, play(false), show(cur, Infinity), seat()));
addEventListener('afterprint', () => (paper = false));

dash.onData(fit);
dash.draw('settle', () => { timing(); show(cur, t); seat(); });
