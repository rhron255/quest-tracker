// The local web side view: one static page, live over server-sent events.
// All entry text is rendered with textContent (never innerHTML).

export const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claim ledger</title>
<style>
  :root { color-scheme: light dark; --bg:#fafaf9; --fg:#1c1917; --muted:#78716c; --line:#e7e5e4; --card:#fff;
    --open:#2563eb; --confirmed:#15803d; --refuted:#b91c1c; --stale:#b45309; --retracted:#a8a29e; --crit:#b91c1c; --flash:#fef3c7; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1c1917; --fg:#f5f5f4; --muted:#a8a29e; --line:#44403c; --card:#292524;
    --open:#60a5fa; --confirmed:#4ade80; --refuted:#f87171; --stale:#fbbf24; --retracted:#78716c; --crit:#f87171; --flash:#422006; } }
  * { box-sizing: border-box; }
  body { margin:0; font: 14px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; background:var(--bg); color:var(--fg); }
  header { position:sticky; top:0; background:var(--bg); border-bottom:1px solid var(--line); padding:10px 16px; display:flex; gap:12px; align-items:center; flex-wrap:wrap; z-index:2; }
  h1 { font-size:15px; margin:0; font-weight:650; }
  .summary { color:var(--muted); font-size:13px; }
  .live { width:8px; height:8px; border-radius:50%; background:var(--retracted); display:inline-block; }
  .live.on { background:var(--confirmed); }
  select, input, button, textarea { font:inherit; color:inherit; }
  select, input[type=search] { background:var(--card); border:1px solid var(--line); border-radius:6px; padding:4px 8px; }
  main { max-width:980px; margin:0 auto; padding:12px 16px 80px; }
  .chips { display:flex; gap:6px; flex-wrap:wrap; }
  .chip { border:1px solid var(--line); background:var(--card); border-radius:999px; padding:2px 10px; cursor:pointer; font-size:12px; }
  .chip[aria-pressed=true] { border-color:var(--fg); }
  h2 { font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin:20px 0 6px; }
  .entry { background:var(--card); border:1px solid var(--line); border-left:4px solid var(--open); border-radius:8px; padding:8px 10px; margin:6px 0; display:grid; grid-template-columns: 52px 1fr auto; gap:4px 10px; align-items:start; }
  .entry.flash { background:var(--flash); }
  .entry[data-status=confirmed] { border-left-color:var(--confirmed); }
  .entry[data-status=refuted] { border-left-color:var(--refuted); }
  .entry[data-status=stale] { border-left-color:var(--stale); }
  .entry[data-status=retracted] { border-left-color:var(--retracted); opacity:.6; }
  .id { font: 600 13px ui-monospace, SFMono-Regular, Menlo, monospace; }
  .text { word-break: break-word; }
  .entry[data-status=refuted] .text, .entry[data-status=retracted] .text { text-decoration: line-through; text-decoration-thickness: 1px; }
  .meta { grid-column: 2 / 4; color:var(--muted); font-size:12px; display:flex; gap:10px; flex-wrap:wrap; }
  .badge { font-size:11px; padding:0 6px; border-radius:4px; border:1px solid currentColor; }
  .b-open { color:var(--open) } .b-confirmed { color:var(--confirmed) } .b-refuted { color:var(--refuted) } .b-stale { color:var(--stale) } .b-retracted { color:var(--retracted) } .b-crit { color:var(--crit) }
  .note { grid-column: 2 / 4; font-size:13px; border-left:2px solid var(--line); padding-left:8px; }
  .actions { display:flex; gap:4px; }
  .actions button { border:1px solid var(--line); background:transparent; border-radius:6px; padding:2px 8px; cursor:pointer; font-size:12px; }
  .actions button:hover { border-color:var(--fg); }
  .actions .t { color:var(--confirmed) } .actions .f { color:var(--refuted) }
  .unseen { color:var(--stale); font-size:11px; }
  form.add { display:flex; gap:6px; margin-top:16px; }
  form.add input { flex:1; background:var(--card); border:1px solid var(--line); border-radius:6px; padding:6px 8px; }
  form.add button, form.add select { border:1px solid var(--line); background:var(--card); border-radius:6px; padding:4px 10px; }
  .toast { position:fixed; bottom:16px; left:50%; transform:translateX(-50%); background:var(--fg); color:var(--bg); padding:6px 12px; border-radius:6px; font-size:13px; opacity:0; transition:opacity .2s; }
  .toast.show { opacity:1; }
  .empty { color:var(--muted); padding:24px 0; }
  kbd { font: 11px ui-monospace, monospace; border:1px solid var(--line); border-radius:3px; padding:0 4px; }
</style>
</head>
<body>
<header>
  <span class="live" id="live" title="live updates"></span>
  <h1>Claim ledger</h1>
  <select id="project" aria-label="Project"></select>
  <span class="summary" id="summary"></span>
  <span style="flex:1"></span>
  <input type="search" id="q" placeholder="Filter  /" aria-label="Filter">
  <div class="chips" id="chips"></div>
</header>
<main>
  <div id="list"></div>
  <form class="add" id="add">
    <select id="addKind" aria-label="Kind"><option value="fact">fact</option><option value="assumption">assumption</option></select>
    <input id="addText" maxlength="280" placeholder="Tell the agent something it should know (as a fact)…" aria-label="New entry">
    <button>Add</button>
  </form>
  <p class="summary">Your changes reach the agent on its next tool call. <kbd>/</kbd> filter.</p>
</main>
<div class="toast" id="toast"></div>
<script>
const $ = (s) => document.querySelector(s);
const STATUSES = ['open','stale','refuted','confirmed','retracted'];
let project = new URLSearchParams(location.search).get('project') || '';
let data = null, lastSeq = -1, show = new Set(['open','stale','refuted','confirmed']);
const prevStatus = new Map();

async function api(path, body) {
  const url = path + (path.includes('?') ? '&' : '?') + 'project=' + encodeURIComponent(project);
  const r = await fetch(url, body ? { method:'POST', headers:{'content-type':'application/json','x-ledger':'1'}, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg) { const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toast.t); toast.t=setTimeout(()=>t.classList.remove('show'), 2600); }
async function act(id, body) { try { const r = await api('/api/entries/'+id, body); toast(r.message || 'Saved'); await load(); } catch (e) { toast(e.message); } }

function el(tag, cls, text) { const e=document.createElement(tag); if (cls) e.className=cls; if (text!=null) e.textContent=text; return e; }
function btn(label, cls, title, fn) { const b=el('button', cls, label); b.title=title; b.onclick=fn; return b; }

function render() {
  if (!data) return;
  $('#summary').textContent = data.summary;
  const q = $('#q').value.toLowerCase();
  const list = $('#list'); list.replaceChildren();
  const groups = { assumption:'Assumptions', fact:'Facts', claim:'Claims' };
  let any = false;
  for (const kind of ['assumption','claim','fact']) {
    const items = data.entries.filter(e => e.kind===kind && show.has(e.status) && (!q || (e.id+' '+e.text+' '+(e.human_note||'')).toLowerCase().includes(q)));
    if (!items.length) continue;
    any = true;
    list.append(el('h2', null, groups[kind] + ' (' + items.length + ')'));
    for (const e of items) {
      const row = el('div', 'entry'); row.dataset.status = e.status;
      if (prevStatus.has(e.id) && prevStatus.get(e.id) !== e.status) { row.classList.add('flash'); setTimeout(()=>row.classList.remove('flash'), 1800); }
      row.append(el('span','id',e.id));
      row.append(el('span','text',e.text));
      const a = el('span','actions');
      if (e.status !== 'confirmed') a.append(btn('✓ true','t','Confirm (c)',()=>act(e.id,{status:'confirmed'})));
      if (e.status !== 'refuted') a.append(btn('✗ false','f','Mark false (f)',()=>{ const n=prompt('Mark '+e.id+' false. Optional note for the agent (what is true instead?):',''); if(n===null) return; act(e.id, n ? {note:n, status:'refuted'} : {status:'refuted'}); }));
      a.append(btn('note','', 'Add a note (n)', ()=>{ const n=prompt('Note on '+e.id+' for the agent:', e.human_note||''); if(n!==null) act(e.id,{note:n}); }));
      if (e.status !== 'retracted') a.append(btn('retract','', 'Retract (x)', ()=>act(e.id,{status:'retracted'})));
      row.append(a);
      const meta = el('div','meta');
      let label = e.status; if (e.status==='stale' && e.stale_cause) label += ' ← ' + e.stale_cause;
      if (e.status_by==='human' && e.status!=='stale') label += ' by ' + (e.status_by_name||'human');
      meta.append(el('span','badge b-'+e.status,label));
      if (e.importance==='critical') meta.append(el('span','badge b-crit','critical'));
      if (e.source) meta.append(el('span',null,'source: ' + (e.source.type==='file'||e.source.type==='url' ? '' : e.source.type+' ') + e.source.ref));
      if (e.depends_on.length) meta.append(el('span',null,'depends on ' + e.depends_on.join(', ')));
      if (e.evidence) meta.append(el('span',null,'evidence: ' + e.evidence));
      meta.append(el('span',null, e.created_by.actor + (e.scope.branch ? ' · ' + e.scope.branch : '') + ' · ' + new Date(e.updated_at).toLocaleTimeString()));
      if (data.pending.includes(e.id)) meta.append(el('span','unseen','not yet seen by the agent'));
      row.append(meta);
      if (e.human_note) row.append(el('div','note','note: ' + e.human_note));
      list.append(row);
    }
  }
  if (!any) list.append(el('div','empty', data.entries.length ? 'Nothing matches the filter.' : 'No entries yet. The agent logs assumptions and facts here as it works.'));
  for (const e of data.entries) prevStatus.set(e.id, e.status);
}
async function load() { data = await api('/api/state'); lastSeq = data.seq; render(); }

async function init() {
  const p = await api('/api/projects');
  if (!project) project = p.default;
  const sel = $('#project'); sel.replaceChildren();
  for (const x of p.projects) { const o=el('option',null,x.label + ' (' + x.entries + ')'); o.value=x.project; o.title=x.project; sel.append(o); }
  if (project && !p.projects.some(x=>x.project===project)) { const o=el('option',null,project); o.value=project; sel.append(o); }
  sel.value = project;
  sel.onchange = () => { project = sel.value; history.replaceState(null,'','?project='+encodeURIComponent(project)); prevStatus.clear(); connect(); load(); };
  const chips = $('#chips'); chips.replaceChildren();
  for (const s of STATUSES) { const c=el('button','chip',s); c.setAttribute('aria-pressed', show.has(s)); c.onclick=()=>{ show.has(s)?show.delete(s):show.add(s); c.setAttribute('aria-pressed', show.has(s)); render(); }; chips.append(c); }
  connect(); await load();
}
let es;
function connect() {
  if (es) es.close();
  es = new EventSource('/api/stream?project=' + encodeURIComponent(project));
  es.addEventListener('change', (ev) => { $('#live').classList.add('on'); if (Number(ev.data) !== lastSeq) load(); });
  es.onerror = () => $('#live').classList.remove('on');
}
$('#q').oninput = render;
document.addEventListener('keydown', (e) => { if (e.key==='/' && document.activeElement.tagName!=='INPUT') { e.preventDefault(); $('#q').focus(); } });
$('#add').onsubmit = async (e) => { e.preventDefault(); const t=$('#addText').value.trim(); if(!t) return; try { const r=await api('/api/entries',{kind:$('#addKind').value,text:t}); toast(r.message); $('#addText').value=''; await load(); } catch(err){ toast(err.message); } };
init().catch(e => toast(e.message));
</script>
</body>
</html>`;
