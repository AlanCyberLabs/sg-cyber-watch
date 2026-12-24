const orDay = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-SG', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'}) : '');
const orWords = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const OR_CLOSE = 'Copy sir, monitoring all sectors.'; // the fixed closing line, as written in the page

dash.calc('board', {inputs: ['script'], title: 'Briefing items', description: 'One row per item: its title, confidence and sources.',
  fn: (script) => d3.groups(script, (r) => +r.item).sort((a, b) => a[0] - b[0]).map(([item, rows]) => ({
    item, title: rows[0].item_title, confidence: rows[0].confidence, sources: rows[0].sources,
    url: /^https?:\/\//.test(rows[0].url || '') ? rows[0].url : ''}))});
const OR_CLIP = /^\/briefings\/media\/ops-room\/[0-9a-f]{16,64}\.(mp4|jpg)$/;
const orKey = (speaker, text) => String(speaker).toUpperCase() + '|' + String(text ?? '').replace(/\s+/g, ' ').trim();
const orSpoken = (script) => [...script].sort((a, b) => a.item - b.item || a.seq - b.seq).map((r) => ({speaker: r.speaker, text: r.line}))
  .concat({speaker: 'OFFICER', text: OR_CLOSE}); // every line in the order it is read, closing line last
dash.calc('info', {inputs: ['script', 'feed', 'narration'], title: 'Briefing facts', description: 'Date, size and run time of the script, whether the dashboard feed has moved on since it was written, and how many lines have a recorded voice.',
  fn: (script, feed, narration) => {
    const clips = new Set(narration.filter((r) => OR_CLIP.test(r.url || '')).map((r) => orKey(r.speaker, r.text)));
    const lines = orSpoken(script), voiced = lines.filter((l) => clips.has(orKey(l.speaker, l.text))).length;
    const r0 = script[0] ?? {}, words = d3.sum(script, (r) => orWords(r.line)) + orWords(OR_CLOSE);
    const newest = feed.reduce((m, r) => (r.date && r.date > m ? r.date : m), '');
    const gen = r0.generated_at ? new Date(r0.generated_at) : null;
    const behind = newest && r0.feed_newest && newest > r0.feed_newest;
    return [{date_said: orDay(r0.briefing_date), items: new Set(script.map((r) => r.item)).size, words,
      minutes: Math.max(1, Math.round(words / 160 * 2) / 2),
      generated: gen ? gen.toLocaleString('en-SG', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Singapore'}) + ' SGT' : '',
      script_newest: orDay(r0.feed_newest), feed_newest: orDay(newest),
      in_sync: behind ? 'no' : 'yes', status: behind ? 'Script due: dashboard has newer items' : 'In step with the dashboard',
      voice: voiced === lines.length ? 'ready, all ' + lines.length + ' lines' : voiced ? 'updating: ' + voiced + ' of ' + lines.length + ' lines recorded' : 'updating'}];
  }});

function fig(el) {
  const {source, field, row: n} = el.dataset, d = dash.data(source), rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  const v = rows[+(n ?? 0)]?.[field];
  const s = v == null || v === '' ? '—' : String(v);
  if (el.textContent !== s) el.textContent = s;
}
dash.draw('fig', fig);
dash.draw('lines', (el) => {
  const d = dash.data('script'), item = +el.dataset.item;
  if (d.status !== 'ok') return el.replaceChildren('—');
  const all = d.data, rows = all.map((r, i) => [r, i]).filter(([r]) => +r.item === item).sort((a, b) => a[0].seq - b[0].seq);
  el.replaceChildren(...rows.map(([r, i]) => {
    const p = document.createElement('p'), who = document.createElement('b'), say = document.createElement('span');
    const sir = String(r.speaker).toUpperCase() === 'SIR';
    p.className = 'or-line ' + (sir ? 'is-sir' : 'is-officer') + (sir && r.seq > 2 ? ' is-directive' : '');
    who.className = 'or-who'; who.textContent = (sir ? 'SIR' : 'OFFICER') + ':';
    Object.assign(say.dataset, {source: 'script', field: 'line', row: String(i)}); say.textContent = r.line;
    p.append(who, ' ', say); return p;
  }));
});
dash.draw('board', (el) => {
  const d = dash.data('board');
  if (d.status !== 'ok' || !d.data) return el.replaceChildren();
  el.replaceChildren(...d.data.map((r, i) => {
    const li = document.createElement('li'), kind = /claim/i.test(r.confidence) ? 'claimed' : /official/i.test(r.confidence) ? 'official' : 'confirmed';
    li.className = 'is-' + kind;
    const t = document.createElement('b'); Object.assign(t.dataset, {source: 'board', field: 'title', row: String(i)}); t.textContent = r.title;
    const c = document.createElement('span'); c.className = 'or-chip'; Object.assign(c.dataset, {source: 'board', field: 'confidence', row: String(i)}); c.textContent = r.confidence;
    const s = document.createElement('p'); s.className = 'or-src'; s.textContent = r.sources;
    li.append(t, c, s);
    if (r.url) { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open source'; li.append(a); }
    return li;
  }));
});
dash.calc('vinfo', {inputs: ['video', 'script'], title: 'Video briefing', description: 'Length of the rendered video and whether it shows the current script.',
  fn: (video, script) => {
    const v = video[0], r0 = script[0] ?? {};
    if (!v) return [{length: '', status: 'The video is being rendered.'}];
    const s = Math.round(+v.seconds || 0), when = (iso) => (iso ? new Date(iso).toLocaleString('en-SG', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Singapore'}) + ' SGT' : '');
    const current = v.script_generated_at && v.script_generated_at === r0.generated_at;
    return [{length: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'),
      status: current ? 'Matches the script on this page. Made ' + when(v.made_at) + '.' : 'Shows the script of ' + when(v.script_generated_at) + '. The video for the newer script is being rendered.'}];
  }});
dash.draw('video', (el) => {
  const d = dash.data('video'), r = d.status === 'ok' ? d.data?.[0] : null;
  if (!r || !OR_CLIP.test(r.url || '')) return el.replaceChildren(Object.assign(document.createElement('p'), {className: 'or-note', textContent: 'Video not ready yet.'}));
  if (el.querySelector('video')?.dataset.url === r.url) return; // same video: leave it playing
  const v = document.createElement('video');
  Object.assign(v, {src: r.url, controls: true, playsInline: true, preload: 'none'}); v.dataset.url = r.url;
  v.setAttribute('aria-label', 'Ops room briefing video, ' + (r.briefing_date || ''));
  if (OR_CLIP.test(r.poster || '')) v.poster = r.poster;
  v.onplay = () => orStop(false); // one voice at a time: the video stops the read-aloud
  const row = document.createElement('div'), link = document.createElement('a'); row.className = 'or-dlrow';
  Object.assign(link, {className: 'or-dl', href: r.url + '?download=1', textContent: 'Download video' + (r.bytes ? ' (' + Math.round(r.bytes / 1e6) + ' MB)' : '')});
  row.append(link); el.replaceChildren(v, row);
});

// Outside the drawings: only show or hide. Item slots the script doesn't fill are hidden, and the stale note shows when the feed has moved on.
dash.onData(() => {
  const s = dash.data('script'), items = s.status === 'ok' ? new Set(s.data.map((r) => +r.item)) : null;
  for (const a of document.querySelectorAll('#dash-root .or-item[data-item]')) a.hidden = !!items && !items.has(+a.dataset.item);
  const info = dash.data('info'), note = document.querySelector('#dash-root .or-stale');
  if (note) note.hidden = !(info.status === 'ok' && info.data?.[0]?.in_sync === 'no');
});

// ---- Recorded voice. The page plays its own narration track (Kokoro open-source voices, made when the script is written),
// line by line in script order. A line whose clip doesn't match its current text is skipped. Outside the drawings this only
// sets classes, hidden and aria on what the drawings made.
const orBtn = document.querySelector('#dash-root #or-play'), orRead = document.querySelector('#dash-root .or-read');
const orAudio = new Audio(); orAudio.preload = 'auto';
let orList = [], orSig = '', orAt = 0, orOn = false;
function orBuild() {
  const s = dash.data('script'), n = dash.data('narration');
  if (s.status !== 'ok') return [];
  const clips = new Map((n.status === 'ok' ? n.data : []).filter((r) => OR_CLIP.test(r.url || '')).map((r) => [orKey(r.speaker, r.text), r.url]));
  const rowOf = new Map(s.data.map((r, i) => [r, i]));
  return [...s.data].sort((a, b) => a.item - b.item || a.seq - b.seq).map((r) => ({row: rowOf.get(r), key: orKey(r.speaker, r.line)}))
    .concat({row: -1, key: orKey('OFFICER', OR_CLOSE)}).map((l) => ({...l, url: clips.get(l.key)}));
}
const orLine = (l) => (l.row < 0 ? orRead?.querySelector('.or-close .or-line') : orRead?.querySelector(`span[data-source="script"][data-row="${l.row}"]`)?.closest('.or-line'));
function orMark(l) {
  for (const e of orRead?.querySelectorAll('.is-speaking, .is-now') ?? []) e.classList.remove('is-speaking', 'is-now');
  const p = l && orLine(l); if (!p) return;
  p.classList.add('is-speaking'); p.closest('.or-item')?.classList.add('is-now');
  p.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}
function orLook() {
  if (!orBtn) return;
  orBtn.disabled = !orList.some((l) => l.url);
  orBtn.setAttribute('aria-pressed', String(orOn));
  orBtn.setAttribute('aria-label', orOn ? 'Pause the briefing' : 'Play the briefing aloud');
  orBtn.classList.toggle('is-on', orOn);
  if (orOn) for (const v of document.querySelectorAll('#dash-root .or-video video')) v.pause(); // and the read-aloud stops the video
  document.querySelector('#dash-root .or-app')?.classList.toggle('or-speaking', orOn);
}
function orGo(i) { // plays line i, skipping lines with no recording
  while (i < orList.length && !orList[i].url) i++;
  orAt = i;
  if (i >= orList.length) return orStop(true);
  orOn = true; orLook(); orMark(orList[i]);
  if (orAudio.dataset.url !== orList[i].url) { orAudio.dataset.url = orList[i].url; orAudio.src = orList[i].url; }
  else orAudio.currentTime = 0;
  orAudio.play().catch(() => orStop(false));
  const next = orList.slice(i + 1).find((l) => l.url); if (next) fetch(next.url).catch(() => {}); // warm the next clip
}
function orStop(done) { orOn = false; orAudio.pause(); if (done) { orAt = 0; orMark(null); } orLook(); }
orAudio.onended = () => orOn && orGo(orAt + 1);
orAudio.onerror = () => orOn && orGo(orAt + 1);
if (orBtn) orBtn.onclick = () => {
  if (orOn) return orStop(false);
  if (orAudio.dataset.url && orAudio.currentTime > 0 && !orAudio.ended && orList[orAt]?.url === orAudio.dataset.url) {
    orOn = true; orLook(); orMark(orList[orAt]); orAudio.play().catch(() => orStop(false)); return; }
  orGo(orAt);
};
if (orRead) orRead.onclick = (e) => { // click a line to hear it, and the rest from there
  const p = e.target.closest('.or-line'); if (!p) return;
  const i = orList.findIndex((l) => orLine(l) === p); if (i >= 0 && orList[i].url) orGo(i);
};
dash.onData(() => {
  const list = orBuild(), sig = list.map((l) => l.key + '>' + (l.url ?? '')).join('\n');
  if (sig !== orSig) { if (orOn || orAt) orStop(true); orList = list; orSig = sig; }
  orLook();
});
