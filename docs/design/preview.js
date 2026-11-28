// Tiny renderer so the design screens open in a normal browser. Design reference only — not app code.
(function(){
  window.DCLogic = class { constructor(props){ this.props = props||{}; this.state = this.state||{}; } setState(s){ Object.assign(this.state, typeof s==='function'?s(this.state):s); } forceUpdate(){} };
  function look(path, scope){
    path = path.trim();
    if (path==='true') return true; if (path==='false') return false;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^['"].*['"]$/.test(path)) return path.slice(1,-1);
    let v = scope; for (const k of path.split('.')) { if (v==null) return undefined; v = v[k]; } return v;
  }
  const H = /\{\{\s*([^}]+?)\s*\}\}/g;
  function interp(s, scope){ return s.replace(H, (_,p)=>{ const v=look(p,scope); return v==null?'':String(v); }); }
  function expand(node, scope, out){
    if (node.nodeType===3){ out.appendChild(document.createTextNode(interp(node.nodeValue, scope))); return; }
    if (node.nodeType!==1) return;
    const tag = node.tagName.toLowerCase();
    if (tag==='sc-for'){ const list = look(node.getAttribute('list').replace(/^\{\{|\}\}$/g,''), scope)||[]; const as=node.getAttribute('as')||'item';
      list.forEach((it,i)=>{ const sc=Object.assign(Object.create(scope),{[as]:it,$index:i}); node.childNodes.forEach(c=>expand(c,sc,out)); }); return; }
    if (tag==='sc-if'){ if (look(node.getAttribute('value').replace(/^\{\{|\}\}$/g,''), scope)) node.childNodes.forEach(c=>expand(c,scope,out)); return; }
    if (tag==='helmet'){ node.childNodes.forEach(c=>{ if(c.nodeType===1) document.head.appendChild(c.cloneNode(true)); }); return; }
    const el = document.createElementNS(node.namespaceURI, node.localName);
    for (const a of node.attributes){
      if (/^on[A-Z]/.test(a.name) || /^hint-/.test(a.name)) continue;
      const m = a.value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
      if (m){ const v=look(m[1],scope); if (typeof v==='function'||v==null||v===false) continue; el.setAttribute(a.name, String(v)); }
      else el.setAttribute(a.name, interp(a.value, scope));
    }
    if (tag==='input' && node.hasAttribute('value')) el.value = el.getAttribute('value');
    const src = tag==='template'? node.content : node;
    src.childNodes.forEach(c=>expand(c,scope,el));
    if (tag==='textarea') el.value = el.textContent;
    out.appendChild(el);
  }
  document.addEventListener('DOMContentLoaded', ()=>{
    const x = document.querySelector('x-dc'); const sc = document.querySelector('script[data-dc-script]');
    const decl = JSON.parse(sc.getAttribute('data-props')||'{}');
    const props = {}; for (const k in decl) if (k[0]!=='$' && 'default' in decl[k]) props[k]=decl[k].default;
    Object.assign(props, window.__props||{});
    const C = new Function('DCLogic', sc.textContent + '\nreturn Component;')(window.DCLogic);
    const inst = new C(props); inst.props = props;
    const vals = inst.renderVals();
    const root = document.createElement('div'); root.id='dc-root';
    x.childNodes.forEach(c=>expand(c, vals, root));
    x.replaceWith(root);
    window.__done = true;
  });
})();
