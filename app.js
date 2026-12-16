/* Rotas Boss — roteirizador pessoal de entregas (Shopee, Amazon, Mercado Livre, Shein…)
   Tudo roda no celular. Dados ficam no aparelho e, se configurado, na sua planilha Google. */
'use strict';
(() => {
const VERSION = '2.0.1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const hhmm = t => { t = Math.round(t); return `${Math.floor(t/60)%24}:${String(((t%60)+60)%60).padStart(2,'0')}`; };
const ic = (n, c='') => `<svg class="i ${c}"><use href="#i-${n}"/></svg>`;
const toast = (m, ms=2600) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, ms); };

/* ---------- armazenamento ---------- */
const K = 'rotasboss:';
const load = (k, d) => { try { const v = localStorage.getItem(K+k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(K+k, JSON.stringify(v)); } catch (e) { toast('Memória do celular cheia'); } };
const S = Object.assign({ who:'Kevin', home:null, start:'08:30', speed:20, svc:2, commute:25, walk:150, side:false, gUrl:'', gTok:'' }, load('settings', {}));
let DAY = load('day', null);            // {date, pkgs:[], order:[keys], pins:{}, builtAt}
let LEARN = load('learn', {});          // key -> {lat,lng,dlat,dlng,note,n,last,type}
let LOG = load('log', []);              // entregas
let CHAT = load('chat', []);
let QUEUE = load('queue', []);          // envios pendentes p/ Sheets
let pushT = null;
function pushDay(){ if (!S.gUrl || S.viewer || !DAY) return; clearTimeout(pushT); pushT = setTimeout(() => { gas('putDay', { DAY, home: S.home, at: Date.now() }).catch(() => {}); }, 2500); }
const saveAll = () => { pushDay(); save('settings', S); save('day', DAY); save('learn', LEARN); save('log', LOG.slice(-5000)); save('chat', CHAT.slice(-120)); save('queue', QUEUE); };

for (const k in LEARN) { const L = LEARN[k]; if (L && L.dlat != null && (L.lat == null || !L.dok || Math.abs(L.dlat - L.lat) > 0.0006 || Math.abs(L.dlng - L.lng) > 0.0006)) { delete L.dlat; delete L.dlng; delete L.dok; } }
/* ---------- plataformas, mercadorias ---------- */
const PLAT = { shopee:['Shopee','#ee4d2d'], amazon:['Amazon','#232f3e'], ml:['Mercado Livre','#2d3277'], shein:['Shein','#111'], outra:['Outra','#6b7280'] };
const CARGO = [['grande','[[i:box]] Caixa grande','#e5484d'],['media','[[i:box]] Caixa média','#f76b15'],['pequena','[[i:box]] Pequena','#30a46c'],['envelope','[[i:mail]] Envelope/saco','#3e63dd'],['fragil','[[i:alert]] Frágil','#8e4ec6'],['pesado','[[i:weight]] Pesado','#8d5a2b']];
const SPOT = [['frente','Porta-malas · perto da tampa'],['meio','Porta-malas · meio'],['fundo','Porta-malas · fundo'],['banco','Banco de trás'],['frontal','Banco da frente']];

/* ---------- texto/endereço ---------- */
const fold = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const ABBR = [[/^(r|r\.)\s/,'rua '],[/^(av|av\.)\s/,'avenida '],[/^(pca|pc|pç|p\.|praca)\s/,'praca '],[/^(trav|tv)\.?\s/,'travessa '],[/^(al)\.?\s/,'alameda '],[/^(rod)\.?\s/,'rodovia '],[/^(estr)\.?\s/,'estrada ']];
const NUMW = [['vinte e dois','22'],['vinte e um','21'],['quinze','15'],['treze','13'],['doze','12'],['onze','11'],['nove','9'],['sete','7'],['xv','15'],['primeiro','1']];
function normStreet(s){ let x = fold(s).replace(/(\d)\.(?=\S)/g,'$1').replace(/\bp\.\s*/,'praca ').replace(/[.,;]+/g,' ').replace(/\s+/g,' ').trim(); for (const [r,v] of ABBR) x = x.replace(r,v); for (const [w,n] of NUMW) x = x.replace(new RegExp('\\b' + w + '\\b(?= de )'), n); x = x.replace(/\b(doutor|dr)\b/g,'dr').replace(/\b(professor|prof)\b/g,'prof'); return x; }
function parseAddr(full){
  const raw = String(full||'').trim();
  const m = raw.match(/^(.+?)[,\s]+(n[º°o.]?\s*)?(\d{1,6}[a-zA-Z]?|s\/?n)\b(?!\s+de\b)[\s,\-]*(.*)$/i);
  let street = raw, num = '', compl = '';
  if (m) { street = m[1].replace(/[,\s]+$/,''); num = m[3].toUpperCase(); compl = m[4].replace(/^[,\s\-]+/,''); const sl = street.match(/^(.+?)\s*\/\s*(.+)$/); if (sl) { street = sl[1]; compl = [sl[2], compl].filter(Boolean).join(', '); } }
  compl = compl.replace(/,?\s*(centro|bairro)?\s*,?\s*(s[aã]o vicente|santos|praia grande|guaruj[aá]|cubat[aã]o)\b.*$/i,'').trim();
  return { street, num, compl };
}
function kindOf(txt){
  const t = fold(txt);
  if (/\b(sala|sl|conj|cj|loja|lj|posto|escritorio|comercial|clinica|consultorio|empresa|galpao)\b/.test(t)) return 'comercial';
  if (/\b(ap|apt|apto|apartamento|bloco|bl|edificio|ed|cobertura|torre)\b/.test(t)) return 'apto';
  if (/\bcasa\b|fundos/.test(t)) return 'casa';
  return '';
}
function parseWindows(txt){
  const out = []; const re = /(\d{1,2})(?:[:h](\d{2}))?\s*h?\s*(?:-|–|às|as|a|ate|até)\s*(\d{1,2})(?:[:h](\d{2}))?\s*h/gi; let m;
  while ((m = re.exec(txt||''))) { const a = +m[1]*60 + +(m[2]||0), b = +m[3]*60 + +(m[4]||0); if (b > a && b <= 24*60) out.push([a,b]); }
  return out;
}
const keyOf = p => `${normStreet(p.street).replace(/^(rua|avenida|praca|travessa|alameda|rodovia|estrada) /,'')}|${fold(p.num)}|${fold(p.city)}`;
const isAvenue = st => /^(avenida|rodovia|estrada)\b/.test(normStreet(st));

/* ---------- distância ---------- */
const hav = (a,b) => { const R=6371000, r=Math.PI/180, dp=(b.lat-a.lat)*r, dl=(b.lng-a.lng)*r; const x=Math.sin(dp/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dl/2)**2; return 2*R*Math.asin(Math.sqrt(x)); };
const driveMin = (a,b) => hav(a,b)*1.35/1000/S.speed*60;
const walkM = (a,b) => hav(a,b)*1.3;

/* ---------- leitura de planilhas ---------- */
const FIELDS = [
  ['tn','Código do pacote',/(spx tn|tracking|rastreio|codigo( de)? (rastreio|pacote|envio)|numero do pacote|package|shipment id|^tn$|awb|etiqueta|^id do pacote)/],
  ['seq','Ordem / sequência',/^(sequence|sequencia|ordem|order|seq|n[ºo] ?ordem)/],
  ['addr','Endereço',/(destination address|endereco|address|logradouro|^rua$|destino)/],
  ['num','Número',/^(numero|n[ºo°]|number|num)$/],
  ['compl','Complemento',/(complemento|complement|apto|referencia)/],
  ['bairro','Bairro',/(bairro|neighbou?rhood|district)/],
  ['city','Cidade',/(^city$|cidade|municipio)/],
  ['cep','CEP',/(zip|cep|postal)/],
  ['lat','Latitude',/^(lat|latitude)/],
  ['lng','Longitude',/^(lng|lon|long|longitude)/],
  ['name','Destinatário',/(destinatario|cliente|recipient|^nome|name|comprador|buyer)/],
  ['phone','Telefone',/(telefone|phone|celular|fone|whats)/],
  ['notes','Observação',/(obs|nota|note|instruc|instruction)/]
];
function detectCols(head){
  const h = head.map(c => fold(c).trim()), map = {};
  for (const [f,,re] of FIELDS) { const i = h.findIndex((c,j) => re.test(c) && !Object.values(map).includes(j)); if (i >= 0) map[f] = i; }
  return map;
}
function detectPlat(name, head){
  const n = fold(name), h = fold(head.join(' '));
  if (/spx tn|at id/.test(h) || /shopee|spx/.test(n)) return 'shopee';
  if (/amazon|amzl|tba/.test(n+h)) return 'amazon';
  if (/mercado|meli|\bml\b|flex/.test(n)) return 'ml';
  if (/shein/.test(n+h)) return 'shein';
  return 'outra';
}
function rowsFromFile(file){
  return file.arrayBuffer().then(buf => {
    const wb = XLSX.read(buf, { type:'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header:1, raw:true, defval:'' }).filter(r => r.some(c => String(c).trim() !== ''));
    let hi = rows.findIndex(r => r.filter(c => typeof c === 'string' && c.trim()).length >= 3);
    if (hi < 0) hi = 0;
    return { head: rows[hi].map(String), body: rows.slice(hi+1) };
  });
}
let SRC = '';
function toPkgs(body, map, plat){
  const pk = [], g = (r,f) => map[f] != null ? r[map[f]] : '';
  body.forEach((r, i) => {
    const addrTxt = String(g(r,'addr')||'').trim(); if (!addrTxt) return;
    const pa = parseAddr(addrTxt);
    const num = String(g(r,'num')||'').trim() || pa.num;
    const compl = [pa.compl, String(g(r,'compl')||'').trim()].filter(Boolean).join(', ');
    const lat = parseFloat(String(g(r,'lat')).replace(',','.')), lng = parseFloat(String(g(r,'lng')).replace(',','.'));
    const notes = String(g(r,'notes')||'').trim();
    const p = { id: String(g(r,'tn')||'').trim() || `${plat}-${Date.now().toString(36)}-${i}`, plat, src: SRC, row: i,
      seq: String(g(r,'seq')??'').trim(), full: addrTxt, street: pa.street, num, compl,
      bairro: String(g(r,'bairro')||'').trim(), city: String(g(r,'city')||'').trim(), cep: String(g(r,'cep')||'').trim(),
      name: String(g(r,'name')||'').trim(), phone: String(g(r,'phone')||'').trim(), notes,
      lat: isFinite(lat) && Math.abs(lat) > 0.1 ? lat : null, lng: isFinite(lng) && Math.abs(lng) > 0.1 ? lng : null,
      win: parseWindows(addrTxt+' '+notes), kind: kindOf(addrTxt+' '+compl), status:'pend', cargo:null, spot:null };
    if (p.seq === '-' ) p.seq = '';
    p.key = keyOf(p);
    pk.push(p);
  });
  return pk;
}
/* ---------- PDF ---------- */
function loadScript(src){ return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); }); }
async function pdfCells(file){
  await loadScript('vendor/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; const cells = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n), tc = await pg.getTextContent();
    const items = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ x: it.transform[4], y: it.transform[5], w: it.width || 0, s: it.str }));
    items.sort((a,b) => b.y - a.y || a.x - b.x);
    for (const it of items) {
      const c = cells.find(c => c.page === n && Math.abs(c.y - it.y) < 2.5 && it.x - c.xe < 8 && it.x >= c.x - 1);
      if (c) { c.s += (it.x - c.xe > 1.5 ? ' ' : '') + it.s; c.xe = it.x + it.w; }
      else cells.push({ page: n, y: it.y, x: it.x, xe: it.x + it.w, s: it.s });
    }
  }
  cells.sort((a,b) => a.page - b.page || b.y - a.y || a.x - b.x);
  return cells;
}
function linesFromCells(cells){ const out = []; let cur = null; for (const c of cells) { if (cur && cur.page === c.page && Math.abs(cur.y - c.y) < 2.5) cur.s += '  ' + c.s; else out.push(cur = { page: c.page, y: c.y, s: c.s }); } return out.map(l => l.s.replace(/\s+/g, ' ').trim()); }
/* junta pedaços quebrados no fim da linha: "Pedr"+"o" = "Pedro", "35"+"7" = "357" */
function smartJoin(parts){ return parts.reduce((a, b) => { if (!a) return b; const L = a.slice(-1), F = b[0];
  const glue = (/[A-Za-zÀ-ÿ]/.test(L) && /[a-zà-ÿ]/.test(F)) || (/\d/.test(L) && /\d/.test(F)) || (/[A-ZÀ-Þ]/.test(L) && /[A-ZÀ-Þ]/.test(F) && !/\s[A-ZÀ-Þ]$/.test(a));
  return a + (glue ? '' : ' ') + b; }, '').replace(/\s+/g, ' '); }
async function pdfLines(file){ return linesFromCells(await pdfCells(file)); }
/* PDF exportado do Spoke/Circuit: coluna de notas "AT…; ordem; parada; código; endereço; bairro;" */
function spokeRecords(cells){
  const notes = cells.filter(c => /^AT[0-9A-Z]{6,};/.test(c.s)); if (notes.length < 2) return null;
  const xs = notes.map(c => Math.round(c.x)).sort((a,b) => a - b), X = xs[Math.floor(xs.length / 2)];
  const col = cells.filter(c => Math.abs(c.x - X) < 6).map(c => c.s.trim());
  const txt = smartJoin(col), out = [], re = /(AT[0-9A-Z]{6,});\s*([^;]*);\s*([^;]*);\s*([A-Z]{2}[0-9A-Z]{8,}|[^;]{6,30});\s*([^;]+);\s*([^;]*);/g; let m;
  while ((m = re.exec(txt))) out.push({ seq: m[2].trim() === '-' ? '' : m[2].trim(), stop: m[3].trim(), tn: m[4].replace(/\s/g, ''), addr: m[5].trim(), bairro: m[6].trim() });
  return out.length ? out : null;
}
function homeFromPdf(lines){ for (const l of lines.slice(-6)) { const m = l.match(/^(.*?\d{5}-?\d{3})\s+\d{1,2}:\d{2}\s+Destino/i); if (m) return m[1]; } return ''; }
const RE_TN = /\b(BR[0-9A-Z]{11,15}|SPX[0-9A-Z]{8,}|TBA\d{9,}|MEL\d{6,}|[A-Z]{2}\d{9}[A-Z]{2}|\d{12,16})\b/;
const RE_ST = /\b(rua|r\.|av\.?|avenida|pra[cç]a|p[cç]a\.?|travessa|tv\.?|alameda|al\.|estrada|estr\.?|rodovia|rod\.?|largo|viela|beco|via|servid[aã]o)\s+[^,]{2,}?,?\s*(n[º°o.]?\s*)?\d{1,6}/i;
const RE_CEP = /\b\d{5}-?\d{3}\b/;
function pdfToPkgs(lines, plat){
  const out = []; let cur = null;
  const push = () => { if (cur && cur.addr) out.push(cur); cur = null; };
  lines.forEach((ln, i) => {
    const st = ln.match(RE_ST);
    if (st) { push(); const before = ln.slice(0, st.index).trim(), prev = lines[i-1] || '', lead = before.match(/^#?\s*(\d{1,4})\b/) || ln.match(/^#?\s*(\d{1,4})\s/) || prev.match(/\b(?:parada|ordem|seq(?:u[eê]ncia)?|stop|#)\s*:?\s*(\d{1,4})\b/i);
      cur = { addr: ln.slice(st.index).replace(RE_TN, '').replace(RE_CEP, '').replace(/\s+/g, ' ').trim(), seq: lead ? lead[1] : '', tn: '', cep: '', bairro: '' };
      const t = ln.match(RE_TN) || (lines[i-1] || '').match(RE_TN); if (t) cur.tn = t[1];
      const c = ln.match(RE_CEP); if (c) cur.cep = c[0];
      return; }
    if (!cur) return;
    const t = ln.match(RE_TN); if (t && !cur.tn) cur.tn = t[1];
    const c = ln.match(RE_CEP); if (c && !cur.cep) cur.cep = c[0];
    if (!cur.compl && /\b(ap|apto|apartamento|bloco|sala|loja|casa|fundos|cj|conj)\b/i.test(ln) && ln.length < 60 && !RE_TN.test(ln)) cur.addr += ', ' + ln;
  });
  push();
  return out.map((o, i) => { const pa = parseAddr(o.addr); pa.compl = pa.compl.replace(/\s+(centro|biquinha|itarar[eé]|gonzaguinha|vila [a-zà-ú]+|jardim [a-zà-ú ]+|parque [a-zà-ú ]+)$/i, m => { o.bairro = o.bairro || m.trim(); return ''; }).trim(); const p = { id: o.tn || `${plat}-pdf-${Date.now().toString(36)}-${i}`, plat, src: SRC, row: i, seq: o.seq, full: o.addr, street: pa.street, num: pa.num, compl: pa.compl, bairro: o.bairro, city: '', cep: o.cep, name: '', phone: '', notes: '', lat: null, lng: null, win: parseWindows(o.addr), kind: kindOf(o.addr), status: 'pend', cargo: null, spot: null }; p.key = keyOf(p); return p; });
}
async function onPdf(f){
  say(`<p>[[i:loader]] Lendo o PDF…</p>`);
  try {
    const cells = await pdfCells(f), lines = linesFromCells(cells); let plat = detectPlat(f.name, lines.slice(0, 30)); if (plat === 'outra' && lines.some(l => /\bBR\d{10,}/.test(l))) plat = 'shopee';
    SRC = 'f' + Date.now().toString(36);
    const rec = spokeRecords(cells);
    const pk = rec ? rec.map((o, i) => { const pa = parseAddr(o.addr); const p = { id: o.tn || `${plat}-pdf-${i}`, plat, src: SRC, row: i, ref: i + 1, seq: o.seq, full: o.addr, street: pa.street, num: pa.num, compl: pa.compl, bairro: o.bairro, city: 'São Vicente', cep: '', name: '', phone: '', notes: '', lat: null, lng: null, win: parseWindows(o.addr), kind: kindOf(o.addr), status: 'pend', cargo: null, spot: null }; if (/s[aã]o vicente/i.test(lines.join(' ')) === false) p.city = ''; p.key = keyOf(p); return p; }) : pdfToPkgs(lines, plat);
    if (rec && !S.home) { const h = homeFromPdf(lines); if (h) { const hp = { street: h, num: '', city: '', key: 'casa', lat: null }; await geocodeMissing([hp]); if (hp.lat != null) { S.home = { lat: hp.lat, lng: hp.lng, label: h }; saveAll(); } } }
    CHAT.pop();
    if (!pk.length) return say('<p>Não encontrei endereços nesse PDF. Se for uma imagem escaneada, mande a planilha em Excel/CSV ou me envie o PDF no chat do Claude para eu ajustar o leitor.</p>');
    startDayIfNeeded(); const ids = new Set(DAY.pkgs.map(p => p.id)); const novos = pk.filter(p => !ids.has(p.id));
    DAY.pkgs.push(...novos); DAY.files = DAY.files || []; DAY.files.push({ bid: SRC, name: f.name, plat, at: Date.now() });
    say(`<p>[[i:loader]] Procurando ${novos.length} endereços no mapa…</p>`);
    const sem = await geocodeMissing(novos); learnFrom(novos); saveAll(); CHAT.pop();
    const comSeq = novos.filter(p => p.seq).length;
    say(`<p><span class="plat" style="background:${PLAT[plat][1]}">${PLAT[plat][0]}</span> PDF lido: <b>${novos.length} pacotes</b> em <b>${new Set(novos.map(p => p.key)).size} endereços</b>${comSeq ? `, ${comSeq} com número de ordem` : ''}.</p>${sem ? `<p>[[i:alert]] ${sem} endereços não encontrados no mapa — ficam no fim.</p>` : ''}<p class="meta">Confira: ${novos.slice(0, 3).map(p => esc((p.seq ? p.seq + ' · ' : '') + p.street + ', ' + p.num)).join(' / ')}…</p>`, 'bot',
      [['build','[[i:map]] Montar rota','sig'], [`del:${SRC}`, '[[i:trash]] Excluir este PDF', 'ghost']]);
  } catch (e) { CHAT.pop(); say(`<p>Não consegui ler esse PDF (${esc(e.message || e)}).</p>`); }
}
function linesToPkgs(text){
  return text.split(/\n+/).map(l => l.trim()).filter(l => /\d/.test(l) && l.length > 6).map((l,i) => {
    const pa = parseAddr(l); const p = { id:`txt-${Date.now().toString(36)}-${i}`, plat:'outra', src: SRC, seq:'', full:l, street:pa.street, num:pa.num, compl:pa.compl, bairro:'', city:'', cep:'', name:'', phone:'', notes:'', lat:null, lng:null, win:parseWindows(l), kind:kindOf(l), status:'pend', cargo:null, spot:null };
    p.key = keyOf(p); return p;
  });
}

/* ---------- geocodificação ---------- */
async function geocodeMissing(pkgs){
  const miss = pkgs.filter(p => p.lat == null);
  for (const p of miss) { const L = LEARN[p.key]; if (L && L.lat != null) { p.lat = L.lat; p.lng = L.lng; } }
  let left = pkgs.filter(p => p.lat == null); if (!left.length) return 0;
  const q = p => [p.street, p.num, p.bairro, p.city || cityGuess(), p.cep, 'Brasil'].filter(Boolean).join(', ');
  if (S.gUrl) {
    const uniq = [...new Map(left.map(p => [p.key, { key:p.key, q:q(p) }])).values()];
    for (let i = 0; i < uniq.length; i += 80) {
      try { const r = await gas('geocode', uniq.slice(i, i + 80));
        if (r && r.ok) for (const p of left) { const g = r.data[p.key]; if (g) { p.lat = g.lat; p.lng = g.lng; } } } catch {} }
    left = pkgs.filter(p => p.lat == null);
  }
  const seenK = new Map();
  for (const p of left.slice(0, 200)) {
    if (seenK.has(p.key)) { const g = seenK.get(p.key); if (g) { p.lat = g.lat; p.lng = g.lng; } continue; }
    try { const u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=' + encodeURIComponent(q(p));
      const j = await (await fetch(u, { headers:{ 'Accept-Language':'pt-BR' } })).json();
      if (j[0]) { p.lat = +j[0].lat; p.lng = +j[0].lon; } seenK.set(p.key, j[0] ? { lat:p.lat, lng:p.lng } : null);
    } catch {}
    await new Promise(r => setTimeout(r, 1100));
  }
  return pkgs.filter(p => p.lat == null).length;
}
const cityGuess = () => { const c = (DAY?.pkgs||[]).map(p => p.city).filter(Boolean); return c[0] || ''; };

/* ---------- otimização ---------- */
function groupStops(pkgs){
  const m = new Map();
  for (const p of pkgs) { if (p.lat == null) continue; let s = m.get(p.key); if (!s) { s = { key:p.key, street:p.street, num:p.num, bairro:p.bairro, city:p.city, lat:p.lat, lng:p.lng, pk:[] }; m.set(p.key, s); } s.pk.push(p); }
  for (const s of m.values()) {
    const L = LEARN[s.key]; if (L && L.dlat != null && L.dok && hav({ lat:L.dlat, lng:L.dlng }, s) <= 60) { s.plat = L.dlat; s.plng = L.dlng; }
    s.win = s.pk.flatMap(p => p.win); s.comm = s.pk.some(p => p.kind === 'comercial');
    s.svc = S.svc + Math.max(0, s.pk.length - 1) * 0.7 + (s.pk.some(p => p.kind === 'apto') ? 1 : 0);
    s.sideNum = parseInt(s.num, 10); s.side = isFinite(s.sideNum) ? (s.sideNum % 2 ? 'ímpar' : 'par') : '';
    s.nstreet = normStreet(s.street); s.av = isAvenue(s.street);
  }
  const out = [];
  for (const s of m.values()) { const t = out.find(o => o.num && fold(o.num) === fold(s.num) && hav(o, s) <= 20); if (t) { t.pk.push(...s.pk); t.win.push(...s.win); t.comm = t.comm || s.comm; t.svc += s.pk.length * 0.7; for (const p of s.pk) p.key = t.key; } else out.push(s); }
  return out;
}
function startMin(){ const [h,m] = S.start.split(':').map(Number); return h*60 + m; }
function simulate(order, st, from, t0){
  let t = t0, prev = from, late = 0, wait = 0, re = 0, flip = 0; const seen = new Set(); let lastSt = null, lastSide = null;
  for (const i of order) {
    const s = st[i];
    t += prev ? driveMin(prev, s) : S.commute;
    const wins = s.win.length ? s.win : (s.comm ? [[8*60+30, 18*60]] : null);
    if (wins) { let best = Infinity, arr = t;
      for (const [a,b] of wins) { if (t >= a && t <= b) { best = 0; break; } if (t < a && a - t < best) { best = a - t; arr = a; } else if (t > b) best = Math.min(best, (t - b) * 4); }
      if (best && arr > t && arr - t <= 40) { wait += arr - t; t = arr; } else late += (s.win.length ? 1 : 0.25) * best; }
    s._eta = t; t += s.svc;
    if (s.nstreet !== lastSt) { if (seen.has(s.nstreet)) re++; seen.add(s.nstreet); lastSide = null; }
    else if (S.side && s.av && lastSide && s.side && s.side !== lastSide) flip++;
    lastSt = s.nstreet; lastSide = s.side || lastSide; prev = s;
  }
  const back = prev && S.home ? driveMin(prev, S.home) : 0;
  return { end: t + back, cost: (t + back - t0) + late * 6 + re * 1.6 + flip * 0.8 + wait * 0.2, late, re };
}
function optimize(st, from, t0, pins, init){
  const n = st.length; if (n < 2) return [...Array(n).keys()];
  const first = [], last = [], mid = [];
  st.forEach((s,i) => (pins[s.key] === 'first' ? first : pins[s.key] === 'last' ? last : mid).push(i));
  const cost = o => simulate([...first, ...o, ...last], st, from, t0).cost;
  let cur = [];
  if (init) { const ms = new Set(mid); cur = init.filter(i => ms.has(i)); }
  else { // vizinho mais próximo
    let left = new Set(mid), p = first.length ? st[first[first.length-1]] : from;
    while (left.size) { let bi = -1, bd = Infinity; for (const i of left) { const d = p ? hav(p, st[i]) : 0; if (d < bd) { bd = d; bi = i; } } cur.push(bi); left.delete(bi); p = st[bi]; } }
  let cc = cost(cur), best = cur.slice(), bc = cc;
  const m = cur.length; if (m < 3) return [...first, ...cur, ...last];
  const iters = init ? 0 : Math.min(60000, 4000 + m * m * 6);
  let T = 3;
  for (let it = 0; it < iters; it++) {
    const s = cur.slice(); let i = Math.floor(Math.random()*m), k = Math.floor(Math.random()*m); if (i === k) continue; if (i > k) [i,k] = [k,i];
    const r = Math.random();
    if (r < 0.55) { s.splice(i, k-i+1, ...s.slice(i, k+1).reverse()); }
    else { const L = 1 + Math.floor(Math.random()*3); const seg = s.splice(i, L); const j = Math.floor(Math.random()*(s.length+1)); s.splice(j, 0, ...seg); }
    const c = cost(s);
    if (c < cc || Math.random() < Math.exp((cc - c) / T)) { cur = s; cc = c; if (c < bc) { bc = c; best = s.slice(); } }
    T = Math.max(0.02, 3 * (1 - it / iters));
  }
  // varredura final 2-opt
  let imp = true;
  while (imp) { imp = false;
    for (let i = 0; i < m - 1; i++) for (let k = i + 1; k < m; k++) { const s = best.slice(); s.splice(i, k-i+1, ...s.slice(i, k+1).reverse()); const c = cost(s); if (c < bc - 0.01) { best = s; bc = c; imp = true; } }
    for (let i = 0; i < m; i++) for (let j = 0; j <= m; j++) { if (j === i || j === i + 1) continue; const s = best.slice(); const [x] = s.splice(i, 1); s.splice(j > i ? j - 1 : j, 0, x); const c = cost(s); if (c < bc - 0.01) { best = s; bc = c; imp = true; } } }
  return [...first, ...best, ...last];
}
/* agrupa paradas consecutivas em "estaciona e entrega a pé" */
function walkPlan(seq){
  const n = seq.length, MW = S.walk, best = Array(n+1).fill(Infinity), cut = Array(n+1).fill(0), park = Array(n+1).fill(0); best[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0 && j - i <= 8; i--) {
    const seg = seq.slice(i, j); let bp = -1, bw = Infinity;
    for (const c of seg) { const mx = Math.max(...seg.map(x => walkM(c, x))); if (mx <= MW || seg.length === 1) { const w = seg.reduce((a,x) => a + 2*walkM(c,x)/1.2/60, 0); if (w < bw) { bw = w; bp = seg.indexOf(c); } } }
    if (bp < 0) continue;
    const c = best[i] + 3 + bw; if (c < best[j]) { best[j] = c; cut[j] = i; park[j] = bp; }
  }
  const out = []; let j = n; while (j > 0) { const i = cut[j], seg = seq.slice(i, j), pk = seg[park[j]]; out.unshift({ park: pk, addrs: [pk, ...seg.filter(x => x !== pk)] }); j = i; }
  return out;
}
function timeline(plan, t0){
  let t = t0, prev = S.home;
  plan.forEach((c, k) => { c.n = k + 1; t += prev ? driveMin(prev, c.park) : S.commute; t += 1.5; c.eta = t;
    c.addrs.forEach(a => { a.walk = a === c.park ? 0 : walkM(c.park, a); t += 2*a.walk/1.2/60; a.eta = t; t += a.svc; }); prev = c.park; });
  return t + (prev && S.home ? driveMin(prev, S.home) : S.commute);
}
let PLAN = null, STOPS = null, ENDT = 0;
function build(fromGps){
  if (!DAY || !DAY.pkgs.length) return null;
  const pend = DAY.pkgs.filter(p => p.status === 'pend');
  const all = groupStops(DAY.pkgs);
  const st = all.filter(s => s.pk.some(p => p.status === 'pend'));
  const doneSt = all.filter(s => !s.pk.some(p => p.status === 'pend'));
  const from = fromGps || S.home;
  const now = new Date(), t0 = fromGps ? now.getHours()*60 + now.getMinutes() : startMin();
  const pins = DAY.pins || {};
  const appOrd = optimize(st, from, t0, pins);
  // ordem da planilha: Ordem/Sequência quando existe, senão a ordem das linhas
  const rank = s => Math.min(...s.pk.map(p => { if (p.ref != null) return p.ref; const n = parseFloat(p.seq); return isFinite(n) ? n : 1e6 + (p.row || 0); }));
  const refOrd = st.map((s,i) => i).sort((a,b) => rank(st[a]) - rank(st[b]));
  const adjOrd = optimize(st, from, t0, pins, refOrd);
  const km = o => { let d = 0, prev = from; o.forEach(i => { if (prev) d += hav(prev, st[i]); prev = st[i]; }); if (prev && S.home) d += hav(prev, S.home); return d * 1.35 / 1000; };
  const met = o => { const r = simulate(o, st, from, t0); return { km: +km(o).toFixed(1), end: Math.round(r.end), re: r.re, late: Math.round(r.late), cost: r.cost }; };
  const hasRef = st.some(s => s.pk.some(p => p.ref != null || isFinite(parseFloat(p.seq))));
  DAY.cmp = { hasRef, ref: met(refOrd), adj: met(adjOrd), app: met(appOrd) };
  const orders = { ref: refOrd, adj: adjOrd, app: appOrd };
  let mode = DAY.mode || 'best';
  if (mode === 'best') mode = DAY.cmp.app.cost <= DAY.cmp.adj.cost ? 'app' : 'adj';
  DAY.used = mode;
  const seq = orders[mode].map(i => st[i]);
  DAY.order = [...doneSt.map(s => s.key), ...seq.map(s => s.key)]; DAY.builtAt = Date.now(); DAY.t0 = t0; DAY.fromGps = fromGps || null;
  saveAll(); render(); return { stops: seq.length, pk: pend.length };
}
function currentPlan(){
  if (!DAY || !DAY.order) return null;
  const all = groupStops(DAY.pkgs), by = new Map(all.map(s => [s.key, s]));
  const seq = DAY.order.map(k => by.get(k)).filter(Boolean);
  for (const s of all) if (!DAY.order.includes(s.key)) seq.push(s);
  PLAN = walkPlan(seq); STOPS = all; ENDT = timeline(PLAN, DAY.t0 ?? startMin());
  return PLAN;
}

/* ---------- Google Sheets (Apps Script) ---------- */
async function gas(action, data){
  if (!S.gUrl) return null;
  const r = await fetch(S.gUrl, { method:'POST', headers:{ 'Content-Type':'text/plain;charset=utf-8' }, body: JSON.stringify({ token:S.gTok, action, data }) });
  return r.json();
}
function enqueue(action, data){ if (!S.gUrl) return; QUEUE.push({ action, data }); save('queue', QUEUE); flush(); }
let flushing = false;
async function flush(){
  if (flushing || !S.gUrl || !QUEUE.length || !navigator.onLine) return syncPill();
  flushing = true;
  try { while (QUEUE.length) { const job = QUEUE[0]; const r = await gas(job.action, job.data); if (!r || !r.ok) throw new Error(r && r.error || 'falhou'); QUEUE.shift(); save('queue', QUEUE); } }
  catch (e) { /* tenta depois */ }
  flushing = false; syncPill();
}
function syncPill(){ const p = $('#sync'); if (!S.gUrl) { p.className = 'pill'; p.textContent = '[[i:cloud]] off'; return; } p.className = 'pill ' + (QUEUE.length ? 'warn' : 'ok'); p.textContent = QUEUE.length ? `[[i:cloud]] ${QUEUE.length}` : '[[i:cloud]] ok'; }
window.addEventListener('online', flush);

/* ---------- chat ---------- */
function say(html, from='bot', acts){ CHAT.push({ from, html, acts: acts||null, ts: Date.now() }); save('chat', CHAT.slice(-120)); drawChat(); }
function drawChat(){
  const box = $('#msgs');
  box.innerHTML = CHAT.map((m, i) => `<div class="m ${m.from}">${m.html}${m.acts && i === CHAT.length - 1 ? `<div class="acts">${m.acts.map(a => `<button class="btn sm ${a[2]||''}" data-act="${esc(a[0])}">${esc(a[1])}</button>`).join('')}</div>` : ''}<small class="t">${new Date(m.ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</small></div>`).join('');
  requestAnimationFrame(() => box.lastElementChild && box.lastElementChild.scrollIntoView({ block:'end' }));
}
const PENDING = { files: [] };
async function onFiles(files){
  for (const f of files) {
    say(`<p>[[i:clip]] ${esc(f.name)}</p>`, 'me');
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { await onPdf(f); continue; }
    try {
      const { head, body } = await rowsFromFile(f);
      const map = detectCols(head), plat = detectPlat(f.name, head);
      PENDING.files.push({ name:f.name, head, body, map, plat });
      if (map.addr == null) { askMapping(PENDING.files.length - 1); continue; }
      await commitFile(PENDING.files.length - 1);
    } catch (e) { say(`<p>Não consegui ler esse arquivo (${esc(e.message)}). Mande em .xlsx ou .csv.</p>`); }
  }
}
function askMapping(fi){
  const F = PENDING.files[fi];
  const opts = i => `<option value="">—</option>` + F.head.map((h,j) => `<option value="${j}"${F.map[i] === j ? ' selected' : ''}>${esc(h)}</option>`).join('');
  say(`<p>Não reconheci todas as colunas de <b>${esc(F.name)}</b>. Me diga qual é qual:</p>
  <table class="map-tbl" data-fi="${fi}">${FIELDS.filter(f => ['tn','seq','addr','num','compl','bairro','city','cep','lat','lng','name','notes'].includes(f[0])).map(([f,l]) => `<tr><td>${esc(l)}</td><td><select data-f="${f}">${opts(f)}</select></td></tr>`).join('')}
  <tr><td>Plataforma</td><td><select data-f="plat">${Object.entries(PLAT).map(([k,v]) => `<option value="${k}"${F.plat === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></td></tr></table>`, 'bot', [[`map:${fi}`, 'Confirmar colunas', 'sig']]);
}
async function commitFile(fi){
  const F = PENDING.files[fi];
  F.bid = F.bid || 'f' + Date.now().toString(36); SRC = F.bid;
  const pk = toPkgs(F.body, F.map, F.plat);
  if (!pk.length) { say('<p>Não achei endereços nessa planilha.</p>'); return; }
  startDayIfNeeded();
  const ids = new Set(DAY.pkgs.map(p => p.id)); const novos = pk.filter(p => !ids.has(p.id));
  DAY.pkgs.push(...novos);
  DAY.files = (DAY.files || []).filter(x => x.bid !== F.bid); DAY.files.push({ bid:F.bid, name:F.name, plat:F.plat, at:Date.now() });
  say(`<p>[[i:loader]] Lendo ${novos.length} pacotes…</p>`);
  const sem = await geocodeMissing(novos);
  learnFrom(novos);
  saveAll();
  const keys = new Set(novos.map(p => p.key)), win = novos.filter(p => p.win.length).length, com = novos.filter(p => p.kind === 'comercial').length;
  const same = [...groupStops(novos)].filter(s => s.pk.length > 1);
  CHAT.pop();
  say(`<p><span class="plat" style="background:${PLAT[F.plat][1]}">${PLAT[F.plat][0]}</span> <b>${novos.length} pacotes</b> em <b>${keys.size} endereços</b>${pk.length - novos.length ? ` (${pk.length - novos.length} repetidos ignorados)` : ''}.</p>
  ${same.length ? `<p>[[i:users]] ${same.length} endereços com mais de 1 pacote.</p>` : ''}${win ? `<p>[[i:clock]] ${win} com janela de horário.</p>` : ''}${com ? `<p>[[i:building]] ${com} comerciais (horário comercial).</p>` : ''}${sem ? `<p>[[i:alert]] ${sem} sem localização — ficam no fim da lista.</p>` : ''}
  <p>Total do dia: <b>${DAY.pkgs.length} pacotes</b>. Mande outra planilha (Amazon, Mercado Livre, Shein…) ou monte a rota.</p>`, 'bot',
  [['build','[[i:map]] Montar rota','sig'], [`map:${fi}`, 'Ajustar colunas', 'ghost'], [`del:${F.bid}`, '[[i:trash]] Excluir esta planilha', 'ghost']]);
}
function startDayIfNeeded(){ if (!DAY || DAY.date !== today()) DAY = { date: today(), pkgs: [], order: null, pins: {}, kv: 2 }; }
async function onText(t){
  say(`<p>${esc(t).replace(/\n/g,'<br>')}</p>`, 'me');
  const c = fold(t).trim();
  if (/^(ajuda|help|\?)$/.test(c)) return help();
  if (/^(rota|montar|otimiza)/.test(c)) return doBuild();
  if (/^(semana|resumo)/.test(c)) { go('semana'); return say('<p>Abri o resumo da semana.</p>'); }
  if (/^(carga|carregar)/.test(c)) { go('carga'); return; }
  const cfgM = t.match(/#cfg=([A-Za-z0-9+\/=]+)/);
  if (cfgM) { try { const cc = JSON.parse(decodeURIComponent(escape(atob(cfgM[1])))); if (cc.u) S.gUrl = cc.u; if (cc.t) S.gTok = cc.t; S.viewer = !!cc.v; if (cc.w) S.who = cc.w; save('settings', S); syncPill(); pushDay(); quick(); return say(cc.v ? '<p>[[i:map]] Pronto! Este celular agora mostra a rota do Kevin. Feche e abra o app.</p>' : '<p>[[i:cloud]] Memória Google ligada neste app! Agora o Compartilhar funciona.</p>'); } catch { return say('<p>Esse link de configuração está incompleto. Copie ele inteiro.</p>'); } }
  if (/^(pdf|imprimir|impress)/.test(c)) return printRoute();
  if (/^(compartilhar|mae|mãe|enviar link)/.test(c)) return shareRoute();
  if (/^(excluir|apagar|deletar|remover)/.test(c)) return listFiles();
  if (/^(limpar|novo dia|dia novo)/.test(c)) return newDay();
  if (/^casa\b/.test(c)) { const a = t.replace(/^casa[:\s]*/i,''); if (a.length > 6) return setHomeAddr(a); return setHomeGps(); }
  const pk = linesToPkgs(t);
  if (pk.length) { startDayIfNeeded(); const bid = 'f' + Date.now().toString(36); pk.forEach(p => p.src = bid); DAY.files = DAY.files || []; DAY.files.push({ bid, name:'Endereços digitados', plat:'outra', at:Date.now() }); DAY.pkgs.push(...pk); say(`<p>[[i:loader]] Procurando ${pk.length} endereço(s)…</p>`); const sem = await geocodeMissing(pk); saveAll(); CHAT.pop();
    return say(`<p>Adicionei <b>${pk.length}</b> endereço(s)${sem ? `, ${sem} sem localização` : ''}. Total: ${DAY.pkgs.length} pacotes.</p>`, 'bot', [['build','[[i:map]] Montar rota','sig']]); }
  say('<p>Não entendi. Mande a planilha pelo [[i:clip]], cole endereços (um por linha) ou escreva <b>ajuda</b>.</p>');
}
function quick(){ const q = $('#quick'); if (!q) return; q.innerHTML = (S.gUrl ? '' : '<button type="button" class="qk warn" data-q="cfg">[[i:cloud]] Ligar Google (colar link)</button>') + [['build','[[i:map]] Montar rota'],['pdf','[[i:copy]] PDF / Imprimir'],['share','[[i:users]] Compartilhar'],['carga','[[i:scan]] Escanear'],['del','[[i:trash]] Excluir planilha']].map(([k,l]) => `<button type="button" class="qk" data-q="${k}">${l}</button>`).join(''); }
document.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; const k = b.dataset.q;
  if (k === 'cfg') return pasteCfg();
  if (k === 'build') return doBuild(); if (k === 'pdf') { say('<p>[[i:copy]] PDF / Imprimir</p>', 'me'); return printRoute(); } if (k === 'share') return shareRoute(); if (k === 'carga') return go('carga'); if (k === 'del') return listFiles(); });
async function pasteCfg(){
  let t = '';
  try { t = await navigator.clipboard.readText(); } catch {}
  if (!/#cfg=/.test(t)) return say('<p>[[i:cloud]] Copie o link grande que o Claude te mandou (o que tem <b>#cfg=</b>) e toque de novo em <b>Ligar Google</b>. Ou cole o link aqui na caixa de mensagem e envie.</p>');
  onText(t);
}
function help(){ say(`<p><b>Como usar</b></p><p>[[i:clip]] Mande as planilhas do dia (Shopee, Amazon, Mercado Livre, Shein…). Pode mandar várias.</p><p>[[i:note]] Ou cole endereços, um por linha.</p><p>[[i:map]] <b>rota</b> monta o circuito saindo de casa.</p><p>[[i:box]] <b>carga</b> abre o leitor de etiquetas.</p><p>[[i:home]] <b>casa</b> salva sua casa pelo GPS (ou "casa Rua X, 10").</p><p>[[i:chart]] <b>semana</b> mostra o resumo para a nota fiscal.</p>`); }
async function doBuild(){
  if (!DAY || !DAY.pkgs.length) return say('<p>Ainda não tenho pacotes de hoje. Mande a planilha pelo [[i:clip]].</p>');
  if (!S.home) say('<p>[[i:home]] Sua casa ainda não está salva — vou começar pela primeira entrega. Salve em Ajustes ou escreva <b>casa</b>.</p>');
  say('<p>[[i:loader]] Montando o circuito…</p>');
  await new Promise(r => setTimeout(r, 30));
  const r = build(); currentPlan(); CHAT.pop();
  const km = PLAN.reduce((a,c,i) => a + (i ? hav(PLAN[i-1].park, c.park) : 0), 0) * 1.35 / 1000;
  const C = DAY.cmp, lbl = { ref:'Ordem da planilha', adj:'Planilha ajustada', app:'Rota do app' };
  const dt = k => Math.round(C[k].end - C.ref.end);
  const line = k => `<tr${DAY.used === k ? ' class="on"' : ''}><td>${DAY.used === k ? '[[i:check]] ' : ''}${lbl[k]}</td><td class="n">${C[k].km}</td><td class="n">${C[k].re}</td><td class="n">${k === 'ref' ? '—' : (dt(k) <= 0 ? dt(k) : '+' + dt(k)) + ' min'}</td></tr>`;
  const ganho = -dt(DAY.used);
  say(`<p>[[i:check]] Rota pronta: <b>${PLAN.length} paradas de carro</b> para <b>${r.pk} pacotes</b>. Saindo ${hhmm(DAY.t0)}, termina em casa por volta de <b>${hhmm(ENDT)}</b>.</p>
  <p>[[i:chart]] <b>Comparação</b> ${C.hasRef ? 'com a Ordem da sua planilha' : 'com a ordem das linhas da planilha'}:</p>
  <table class="cmp"><tr><th></th><th class="n">km</th><th class="n">volta na rua</th><th class="n">tempo</th></tr>${line('ref')}${line('adj')}${line('app')}</table>
  ${DAY.used === 'ref' ? '<p>Você escolheu seguir a ordem da planilha.</p>' : ganho > 0 ? `<p>Com <b>${lbl[DAY.used]}</b> você economiza <b>~${ganho} min</b> e ${Math.max(0, C.ref.re - C[DAY.used].re)} voltas na mesma rua.</p>` : '<p>A ordem da sua planilha já estava ótima.</p>'}`, 'bot',
    [['open:rota','Abrir rota','sig'], ['pdf','[[i:copy]] PDF / Imprimir',''], ['open:carga','[[i:box]] Separar pacotes',''], ['use:ref','Usar ordem da planilha','ghost'], ['use:adj','Planilha ajustada','ghost'], ['use:app','Rota do app','ghost'], ['use:best','Melhor automático','ghost']]);
}
function filesOfDay(){
  if (!DAY) return [];
  const list = (DAY.files || []).map(f => ({ ...f, n: DAY.pkgs.filter(p => p.src === f.bid).length })).filter(f => f.n);
  const orf = DAY.pkgs.filter(p => !p.src || !(DAY.files || []).some(f => f.bid === p.src));
  const byPlat = groupBy(orf, p => p.plat);
  byPlat.forEach(g => list.push({ bid: 'old:' + g[0].plat, name: 'Planilha ' + PLAT[g[0].plat][0] + ' (importada antes)', plat: g[0].plat, n: g.length }));
  return list;
}
function deleteFile(bid){
  if (!DAY) return 0;
  const match = p => bid.startsWith('old:') ? ((!p.src || !(DAY.files || []).some(f => f.bid === p.src)) && p.plat === bid.slice(4)) : p.src === bid;
  const gone = DAY.pkgs.filter(match), ids = new Set(gone.map(p => p.id));
  DAY.pkgs = DAY.pkgs.filter(p => !match(p)); DAY.files = (DAY.files || []).filter(f => f.bid !== bid);
  LOG = LOG.filter(x => !(x.d === DAY.date && ids.has(x.tn)));
  if (DAY.order) { if (DAY.pkgs.length) build(); else DAY.order = null; }
  saveAll(); render(); return gone.length;
}
function listFiles(){
  const fs = filesOfDay(); if (!fs.length) return say('<p>Não há planilhas na rota de hoje.</p>');
  say('<p>Qual planilha você quer excluir?</p>' + fs.map(f => `<p><span class="plat" style="background:${PLAT[f.plat][1]}">${PLAT[f.plat][0]}</span> ${esc(f.name)} · ${f.n} pacotes</p>`).join(''), 'bot', [...fs.map(f => [`del:${f.bid}`, '[[i:trash]] ' + f.name.slice(0, 28), 'ghost']), ['newday', 'Apagar tudo do dia', 'bad']]);
}
function askDelete(bid){
  const f = filesOfDay().find(x => x.bid === bid); if (!f) return say('<p>Essa planilha já foi excluída.</p>');
  say(`<p>[[i:trash]] Excluir <b>${esc(f.name)}</b> (${f.n} pacotes) da rota de hoje? Isso não pode ser desfeito.</p>`, 'bot', [[`delok:${bid}`, 'Sim, excluir', 'bad'], ['delno', 'Cancelar', 'ghost']]);
}
function newDay(){ DAY = { date: today(), pkgs: [], order: null, pins: {}, kv: 2 }; saveAll(); render(); say('<p>[[i:trash]] Dia limpo. Mande as planilhas de hoje.</p>'); }

/* ---------- casa ---------- */
function gps(){ return new Promise((res, rej) => { if (!navigator.geolocation) return rej(new Error('sem GPS')); navigator.geolocation.getCurrentPosition(p => res({ lat:p.coords.latitude, lng:p.coords.longitude, acc:p.coords.accuracy }), e => rej(e), { enableHighAccuracy:true, timeout:15000, maximumAge:20000 }); }); }
async function setHomeGps(){ try { const g = await gps(); S.home = { ...g, label:'Minha casa (GPS)' }; saveAll(); render(); say('<p>[[i:home]] Casa salva pela sua localização.</p>'); } catch { say('<p>Não consegui o GPS. Permita a localização ou escreva <b>casa Rua X, 123, Cidade</b>.</p>'); } }
async function setHomeAddr(a){ const p = linesToPkgs(a)[0] || { street:a, num:'', city:'', key:'casa' }; p.lat = null; await geocodeMissing([p]); if (p.lat == null) return say('<p>Não achei esse endereço. Tente com cidade e CEP.</p>'); S.home = { lat:p.lat, lng:p.lng, label:a }; saveAll(); render(); say(`<p>[[i:home]] Casa salva: ${esc(a)}</p>`); }

/* ---------- aprendizado ---------- */
function learnFrom(pkgs){
  const rows = [];
  for (const p of pkgs) { if (p.lat == null) continue; const L = LEARN[p.key] || (LEARN[p.key] = { n:0 }); if (L.lat == null) { L.lat = p.lat; L.lng = p.lng; }
    L.type = L.type || p.kind; rows.push(addrRow(p, L)); }
  if (rows.length) enqueue('learn', rows);
}
function addrRow(p, L){ return { chave:p.key, rua:p.street, numero:p.num, complemento:p.compl, tipo:p.kind || L.type || '', bairro:p.bairro, cep:p.cep, cidade:p.city, lat:L.lat, lng:L.lng, lat_entrega:L.dlat ?? '', lng_entrega:L.dlng ?? '', lado:(parseInt(p.num,10) % 2 ? 'ímpar' : isFinite(parseInt(p.num,10)) ? 'par' : ''), observacao:L.note || '', entregas:L.n || 0, ultima:L.last || '', recebedor:L.rec || '', documento:L.doc || '', perigo:L.risk ? (L.risk.lvl + (L.risk.note ? ': ' + L.risk.note : '')) : '' }; }
async function markPkgs(key, status, reason){
  const ps = DAY.pkgs.filter(p => p.key === key && (status === 'pend' || p.status === 'pend' || p.status !== status));
  const ts = Date.now(); let pos = null;
  if (status === 'ok') { try { pos = await gps(); } catch {} }
  for (const p of ps) { p.status = status; p.reason = reason || ''; p.ts = ts; }
  if (status !== 'pend') {
    const L = LEARN[key] || (LEARN[key] = { n:0 });
    if (status === 'ok') { L.n = (L.n||0) + 1; L.last = new Date(ts).toISOString(); const lote = ts - (markPkgs.last || 0) < 20000; markPkgs.last = ts; if (pos && !lote && (pos.acc || 99) <= 35 && ps[0].lat != null && hav(pos, ps[0]) <= 60) { L.dlat = pos.lat; L.dlng = pos.lng; L.dok = 1; } }
    for (const p of ps) LOG.push({ d: today(), h: new Date(ts).toTimeString().slice(0,5), plat: p.plat, tn: p.id, seq: p.seq, addr: p.full, bairro: p.bairro, st: status, why: reason || '' });
    enqueue('log', ps.map(p => ({ data: today(), hora: new Date(ts).toTimeString().slice(0,5), plataforma: PLAT[p.plat][0], codigo: p.id, ordem: p.seq, endereco: p.full, bairro: p.bairro, status: status === 'ok' ? 'entregue' : 'não entregue', motivo: reason || '', lat: pos?.lat ?? '', lng: pos?.lng ?? '' })));
    if (ps[0]) enqueue('learn', [addrRow(ps[0], L)]);
  }
  enqueue('mark', ps.map(p => ({ data: today(), codigo: p.id, status, motivo: reason || '', ts, quem: S.who })));
  for (const p of ps) p.by = S.who;
  saveAll(); render();
}

/* ---------- risco, recebedor, a pé ---------- */
const riskOf = a => { const L = LEARN[a.key] || {}, R = LEARN['rua:' + normStreet(a.street)] || {}; return L.risk || R.risk || null; };
const riskTag = rk => rk ? `<span class="tag risk${rk.lvl === 'perigoso' ? ' hi' : ''}">[[i:alert]] ${rk.lvl === 'perigoso' ? 'Perigoso' : 'Atenção'}${rk.note ? ': ' + esc(rk.note) : ''}${rk.scope === 'rua' ? ' (rua toda)' : ''}</span>` : '';
const ckey = (a, p) => a.key + '|' + fold(p.compl || '');
const walkUrl = (c, a) => `https://www.google.com/maps/dir/?api=1&origin=${c.park.plat ?? c.park.lat},${c.park.plng ?? c.park.lng}&destination=${a.lat},${a.lng}&travelmode=walking`;
/* ---------- desenho: rota ---------- */
const wz = s => `https://waze.com/ul?ll=${s.plat ?? s.lat}%2C${s.plng ?? s.lng}&navigate=yes`;
function cargoBadge(p){ const c = CARGO.find(x => x[0] === p.cargo); return c ? `<span class="tag"><span class="dot" style="background:${c[2]}"></span> ${esc(c[1])}${p.spot ? ' · ' + esc((SPOT.find(s => s[0] === p.spot)||[])[1]||'') : ''}</span>` : ''; }
function renderRota(){
  const box = $('#stops'), k = $('#kpis');
  $('#walkSeg').innerHTML = [0,100,150,250].map(w => `<button data-walk="${w}" aria-pressed="${S.walk === w}">${w ? w + ' m a pé' : 'só carro'}</button>`).join('');
  if (!currentPlan()) { k.innerHTML = '<div style="grid-column:1/-1">Sem rota ainda. Mande a planilha no Chat.</div>'; box.innerHTML = ''; $('#gm').innerHTML = ''; return; }
  const tot = DAY.pkgs.length, ok = DAY.pkgs.filter(p => p.status === 'ok').length, bad = DAY.pkgs.filter(p => p.status === 'fail').length;
  k.innerHTML = `<div><b>${PLAN.length}</b><span>paradas</span></div><div><b>${tot}</b><span>pacotes</span></div><div><b>${ok}</b><span>entregues</span></div><div><b>${hhmm(ENDT)}</b><span>fim ~</span></div><div class="prog"><i style="width:${(ok+bad)/tot*100}%"></i></div>`;
  let first = true;
  box.innerHTML = PLAN.map(c => {
    const pend = c.addrs.some(a => a.pk.some(p => p.status === 'pend')); const next = pend && first; if (next) first = false;
    const np = c.addrs.reduce((a,x) => a + x.pk.length, 0);
    return `<section class="stop${next ? ' next' : ''}${pend ? '' : ' done'}" id="c${c.n}"><div class="sh"><div class="car"><div><small>carro</small>${c.n}</div></div>
    <h3>${esc(c.park.street)}, ${esc(c.park.num)}</h3><div class="meta">~<b>${hhmm(c.eta)}</b> · ${esc(c.park.bairro)} · <b>${np} pacote${np > 1 ? 's' : ''}</b>${c.addrs.length > 1 ? ` · ${c.addrs.length} endereços a pé` : ''}</div>
    ${c.addrs.some(riskOf) ? `<div class="riskbar">[[i:alert]] Atenção nesta parada: ${c.addrs.filter(riskOf).map(a => esc(a.street) + ', ' + esc(a.num)).join(' · ')}</div>` : ''}
    <div class="row"><a class="btn wz" href="${wz(c.park)}" target="_blank" rel="noopener">[[i:car]] Ir de carro (Waze)</a></div></div>
    ${c.addrs.map(a => { const st = a.pk.every(p => p.status === 'ok') ? 'ok' : a.pk.some(p => p.status === 'fail') ? 'fail' : ''; const L = LEARN[a.key] || {};
      const clients = groupBy(a.pk, p => fold(p.compl) + '|' + fold(p.name));
      return `<div class="ad ${st}" id="a-${cssId(a.key)}"><h4>${esc(a.street)}, ${esc(a.num)}</h4>
      ${a.walk >= 15 ? `<div class="walkbox">[[i:walk]] <div><b>A pé ${Math.round(a.walk/10)*10} m</b> (~${Math.max(1, Math.round(a.walk/1.2/60))} min)${normStreet(a.street) !== normStreet(c.park.street) ? ` · outra rua: saia da <b>${esc(c.park.street)}</b> e vá até a <b>${esc(a.street)}</b>` : ' · mesma rua do carro'}</div><a class="btn sm" href="${walkUrl(c, a)}" target="_blank" rel="noopener">[[i:walk]] Maps a pé</a></div>` : ''}
      <div class="tags">${riskTag(riskOf(a))}${a.walk >= 15 ? '' : `<span class="tag">[[i:car]] no carro</span>`}<span class="tag">~${hhmm(a.eta)}</span>${a.side ? `<span class="tag">lado ${a.side}</span>` : ''}${a.win.length ? `<span class="tag warn">[[i:clock]] ${a.win.map(w => hhmm(w[0]) + '–' + hhmm(w[1])).join(' / ')}</span>` : ''}${a.comm ? '<span class="tag warn">[[i:building]] comercial</span>' : ''}${L.n ? `<span class="tag">[[i:check]] ${L.n}x aqui</span>` : ''}${(DAY.pins||{})[a.key] ? `<span class="tag">[[i:pin]] ${DAY.pins[a.key] === 'first' ? 'primeiro' : 'último'}</span>` : ''}</div>
      ${L.note ? `<div class="note">[[i:note]] ${esc(L.note)}</div>` : ''}
      ${clients.map(g => { const R = LEARN[ckey(a, g[0])] || {}; return `<div class="pk">${g.length > 1 ? `<span class="tag warn">[[i:users]] ${g.length} do mesmo cliente</span>` : ''}${g[0].name ? `<b>${esc(g[0].name)}</b>` : ''} <span class="meta">${esc(g[0].compl)}</span></div>${R.rec || R.doc ? `<div class="recv">[[i:users]] Recebe: <b>${esc(R.rec || '')}</b>${R.doc ? ` · doc ${esc(R.doc)}` : ''} <button class="lnk" data-rec="${esc(ckey(a, g[0]))}">editar</button></div>` : `<div class="recv mut"><button class="lnk" data-rec="${esc(ckey(a, g[0]))}">+ quem recebe (nome e documento)</button></div>`}${g.map(p => `<div class="pk"><span class="plat" style="background:${PLAT[p.plat][1]}">${PLAT[p.plat][0]}</span>${p.seq ? `<span class="ordem">${esc(p.seq)}</span>` : ''}<span class="tn">${esc(p.id)}</span>${cargoBadge(p)}${p.status === 'fail' ? `<span class="tag warn">[[i:x]] ${esc(p.reason)}</span>` : ''}${p.by && p.status !== 'pend' ? `<span class="tag">por ${esc(p.by)}</span>` : ''}</div>`).join('')}`; }).join('')}
      <div class="row">${st === 'ok' ? `<button class="btn sm ghost" data-undo="${esc(a.key)}">Desfazer</button>` : `<button class="btn ok" data-ok="${esc(a.key)}">[[i:check]] Entregue</button><button class="btn bad sm" data-fail="${esc(a.key)}">[[i:x]] Não entregue</button>`}<button class="btn sm ghost" data-more="${esc(a.key)}">[[i:more]]</button></div></div>`; }).join('')}
    </section>`; }).join('') + (S.home ? `<div class="home"><b>Volta para casa · ~${hhmm(ENDT)}</b><a class="btn wz" href="https://waze.com/ul?ll=${S.home.lat}%2C${S.home.lng}&navigate=yes" target="_blank" rel="noopener">[[i:nav]] Waze casa</a></div>` : '');
  const pts = PLAN.filter(c => c.addrs.some(a => a.pk.some(p => p.status === 'pend'))).map(c => `${c.park.plat ?? c.park.lat},${c.park.plng ?? c.park.lng}`);
  let gl = ''; for (let i = 0; i < pts.length; i += 4) { const ch = pts.slice(i, i + 4), d = ch.pop(); gl += `<a class="btn ghost" href="https://www.google.com/maps/dir/?api=1&destination=${d}${ch.length ? '&waypoints=' + encodeURIComponent(ch.join('|')) : ''}&travelmode=driving" target="_blank" rel="noopener">Maps ${i+1}–${Math.min(i+4, pts.length)}</a>`; }
  $('#gm').innerHTML = gl;
  if (!S.viewer && S.gUrl && !$('#shareBtn')) $('.tools').insertAdjacentHTML('beforeend', '<button class="btn" id="shareBtn" data-share="1">[[i:users]] Compartilhar rota</button>');
}
const groupBy = (arr, f) => { const m = new Map(); arr.forEach(x => { const k = f(x); (m.get(k) || m.set(k, []).get(k)).push(x); }); return [...m.values()]; };
const cssId = k => k.replace(/[^a-z0-9]/gi, '_');

/* ---------- carga ---------- */
let scanner = null, HIT = null;
function findPkg(q){
  const v = String(q||'').trim(); if (!v || !DAY) return [];
  const u = v.toUpperCase();
  let r = DAY.pkgs.filter(p => p.id && u.includes(p.id.toUpperCase()));
  if (!r.length && /^\d{1,4}$/.test(v)) r = DAY.pkgs.filter(p => String(p.seq) === v);
  if (!r.length && u.length >= 4) r = DAY.pkgs.filter(p => p.id.toUpperCase().includes(u));
  return r;
}
function stopOf(p){ if (!PLAN) currentPlan(); if (!PLAN) return null; for (const c of PLAN) for (const a of c.addrs) if (a.pk.includes(p)) return c; return null; }
/* montes de separação: grupos de paradas seguidas, carregados do último para o primeiro */
const PILE_COL = ['#16a34a','#2563eb','#d97706','#9333ea','#db2777','#0891b2'];
function piles(){
  if (!currentPlan() || !PLAN.length) return [];
  const tot = PLAN.reduce((a,c) => a + c.addrs.reduce((x,y) => x + y.pk.length, 0), 0);
  const K = Math.min(6, Math.max(2, Math.round(tot / 15))), per = tot / K; const out = []; let acc = 0, cur = null;
  PLAN.forEach(c => { const n = c.addrs.reduce((x,y) => x + y.pk.length, 0);
    if (!cur || (acc >= per * out.length && out.length < K)) { cur = { L: String.fromCharCode(65 + out.length), col: PILE_COL[out.length], stops: [] }; out.push(cur); }
    cur.stops.push(c); acc += n; });
  const spots = ['frontal','banco','frente','meio','fundo','fundo'];
  out.forEach((p, i) => { p.i = i; p.from = p.stops[0].n; p.to = p.stops[p.stops.length-1].n; p.pk = p.stops.flatMap(c => c.addrs.flatMap(a => a.pk)); p.spot = spots[Math.round(i / Math.max(1, out.length - 1) * 4)]; });
  return out;
}
const pileOf = (c, P) => c ? (P || piles()).find(p => p.stops.some(x => x.n === c.n)) : null;
function suggestSpot(c){ const p = pileOf(c); return p ? p.spot : 'meio'; }
const ordemTxt = p => p.seq ? String(p.seq) : (typeof MAIS_PLUS === 'object' && MAIS_PLUS[p.id]) || '—';
const MAIS_PLUS = {};
/* onde colocar no carro: pelo momento da entrega e pelo tipo */
function advice(p, c){
  if (!c || !PLAN || !PLAN.length) return null;
  const f = c.n / PLAN.length, fase = f <= 0.34 ? 'começo' : f <= 0.67 ? 'meio' : 'fim';
  const t = p.cargo || '', grande = /grande|media|pesado/.test(t), peq = /pequena|envelope/.test(t), fragil = t === 'fragil';
  let spot, onde;
  if (grande) { spot = fase === 'começo' ? 'frente' : fase === 'meio' ? 'meio' : 'fundo'; onde = fase === 'começo' ? 'no porta-malas, perto da tampa (sai primeiro)' : fase === 'meio' ? 'no meio do porta-malas' : 'no fundo do porta-malas, encostada no banco'; }
  else if (peq) { spot = fase === 'começo' ? 'frontal' : fase === 'meio' ? 'banco' : 'meio'; onde = fase === 'começo' ? 'no banco da frente, à mão' : fase === 'meio' ? 'no banco de trás' : 'no porta-malas, em cima das caixas do fim'; }
  else if (fragil) { spot = fase === 'começo' ? 'frontal' : 'banco'; onde = fase === 'começo' ? 'no banco da frente, sozinha' : 'no banco de trás, nunca embaixo de caixas'; }
  else { spot = fase === 'começo' ? 'banco' : fase === 'meio' ? 'meio' : 'fundo'; onde = fase === 'começo' ? 'por cima, à mão' : fase === 'meio' ? 'no meio do carro' : 'no fundo do porta-malas'; }
  const quando = fase === 'começo' ? 'no COMEÇO da rota' : fase === 'meio' ? 'no MEIO do caminho' : 'no FIM da rota';
  const tipo = { grande:'Essa caixa grande', media:'Essa caixa média', pequena:'Essa caixa pequena', envelope:'Esse envelope', fragil:'Esse pacote frágil', pesado:'Esse pacote pesado' }[t] || 'Esse pacote';
  return { spot, fase, txt: `Kevin, a <b>Ordem ${esc(ordemTxt(p))}</b> (${esc(p.street)}, ${esc(p.num)}) é entregue <b>${quando}</b> — parada ${c.n} de ${PLAN.length}, por volta de ${hhmm(c.eta)}. ${tipo} vai <b>${onde}</b>.` };
}
function showHit(list, raw){
  const box = $('#hit');
  if (!list.length) { if (navigator.vibrate) navigator.vibrate([80,60,80]); box.innerHTML = `<div class="hitbox bad"><div class="meta">FORA DA ROTA</div><p><b>Este pacote não está na rota de hoje.</b></p><p class="tn">${esc(raw || '')}</p><p class="mut">Deixe separado e confira com a plataforma.</p></div>`; return; }
  const p = list[0]; HIT = p; const P = piles(), c = stopOf(p), pl = pileOf(c, P);
  const first = !p.scanned; p.scanned = p.scanned || Date.now(); const adv = advice(p, c); if (!p.spotManual) p.spot = adv ? adv.spot : (pl ? pl.spot : 'meio');
  const same = DAY.pkgs.filter(x => x.key === p.key), cli = same.filter(x => fold(x.compl) === fold(p.compl));
  const falta = same.filter(x => !x.scanned);
  const row = x => `<div class="pk">${x.scanned ? '[[i:check]]' : '[[i:clock]]'} <span class="ordem">${esc(ordemTxt(x))}</span> <span class="meta">${esc(x.compl || '—')}</span> <span class="tn">${esc(x.id.slice(-6))}</span></div>`;
  if (navigator.vibrate) navigator.vibrate(first ? 60 : [30,40,30]);
  box.innerHTML = `<div class="hitbox" style="border-color:${pl ? pl.col : 'var(--acc)'}">
  <div class="pile" style="background:${pl ? pl.col : 'var(--acc)'}"><div><small>ORDEM</small><span class="big">${esc(ordemTxt(p))}</span></div><div class="pile-r"><div><small>MONTE</small>${pl ? pl.L : '—'}</div><div><small>PARADA</small>${c ? c.n : '—'}</div></div></div>
  ${first ? '' : '<p class="tag warn">[[i:alert]] Já escaneado antes</p>'}
  <p><b>${esc(p.street)}, ${esc(p.num)}</b> ${esc(p.compl)}<br><span class="meta">${esc(p.bairro)} · <span class="plat" style="background:${PLAT[p.plat][1]}">${PLAT[p.plat][0]}</span> <span class="tn">${esc(p.id)}</span></span></p>
  ${same.length > 1 ? `<div class="junto">${cli.length > 1 ? `<b>[[i:users]] Mesmo cliente (${esc(p.compl || 'sem complemento')}): junte ${cli.length} pacotes</b>${cli.filter(x => x !== p).map(row).join('')}` : ''}${same.length > cli.length ? `<b class="sub2">[[i:building]] Mesmo prédio, outro cliente</b>${same.filter(x => !cli.includes(x)).map(row).join('')}` : ''}${falta.length ? `<p class="meta">Faltam escanear ${falta.length} deste endereço: Ordem ${falta.map(x => esc(ordemTxt(x))).join(', ')}.</p>` : '<p class="meta">[[i:check]] Endereço completo. Prenda juntos com elástico.</p>'}</div>` : ''}
  ${!c ? '<div class="advice fase-c">[[i:alert]] <span>Este endereço não foi achado no mapa, então ainda não tem lugar na rota. Deixe por cima e confira o endereço.</span></div>' : ''}
  ${adv ? `<div class="advice fase-${adv.fase === 'começo' ? 'a' : adv.fase === 'meio' ? 'b' : 'c'}">[[i:car]] <span>${adv.txt}</span></div>` : ''}
  <div class="meta" style="margin-top:8px">Tipo da mercadoria</div><div class="chips">${CARGO.map(([k,l,col]) => `<button class="chip" data-cargo="${k}" aria-pressed="${p.cargo === k}"><span class="dot" style="background:${col}"></span>${esc(l)}</button>`).join('')}</div>
  <div class="meta" style="margin-top:8px">Lugar no carro ${p.spotManual ? '(você escolheu)' : '(automático)'}</div><div class="chips">${SPOT.map(([k,l]) => `<button class="chip" data-spot="${k}" aria-pressed="${p.spot === k}">${esc(l)}</button>`).join('')}</div></div>`;
  saveAll(); renderMala();
}
function renderMala(){
  const box = $('#mala'); if (!DAY || !DAY.pkgs.length) { box.innerHTML = '<p class="mut">Sem pacotes hoje.</p>'; return; }
  const P = piles(); if (!P.length) { box.innerHTML = '<p class="mut">Monte a rota primeiro (aba Chat → Montar rota).</p>'; return; }
  const pend = DAY.pkgs.filter(p => p.status === 'pend'), sc = pend.filter(p => p.scanned).length;
  const spotName = k => (SPOT.find(s => s[0] === k) || [])[1];
  box.innerHTML = `<div class="sepbar"><b>${sc}/${pend.length}</b> escaneados<div class="prog2"><i style="width:${pend.length ? sc/pend.length*100 : 0}%"></i></div></div>
  <h3 class="sub">Montes no chão</h3>
  ${P.map(p => { const pp = p.pk.filter(x => x.status === 'pend'), ok = pp.filter(x => x.scanned).length, miss = pp.filter(x => !x.scanned); const big = pp.filter(x => x.cargo);
    return `<details class="pilecard"><summary><span class="pl" style="background:${p.col}">${p.L}</span><div style="flex:1"><b>Paradas ${p.from}–${p.to}</b><br><span class="meta">${ok}/${pp.length} escaneados${big.length ? ` · ${big.length} marcados` : ''}</span></div>${miss.length ? `<span class="tag warn">faltam ${miss.length}</span>` : '<span class="tag okt">[[i:check]] ok</span>'}</summary>
    ${pp.map(x => { const cg = CARGO.find(k => k[0] === x.cargo); return `<div class="mala-i">${x.scanned ? '[[i:check]]' : '[[i:clock]]'}<span class="ordem">${esc(ordemTxt(x))}</span><span class="meta">parada ${stopOf(x).n} · ${esc(x.street)}, ${esc(x.num)} ${esc(x.compl)}</span>${cg ? `<span class="dot" style="background:${cg[2]}"></span>` : ''}</div>`; }).join('')}</details>`; }).join('')}
  <h3 class="sub">Ordem para colocar no carro</h3>
  <ol class="load">${[...P].reverse().map(p => `<li><span class="pl" style="background:${p.col}">${p.L}</span><div><b>Monte ${p.L}</b> → ${esc(spotName(p.spot))}<br><span class="meta">paradas ${p.from}–${p.to} · ${p.pk.filter(x => x.status === 'pend').length} pacotes</span></div></li>`).join('')}</ol>
  <p class="mut">O último monte (as últimas paradas) entra primeiro, lá no fundo. O monte A fica por cima, à mão.</p>`;
}
async function startScan(){
  const el = $('#reader');
  if (scanner) { try { await scanner.stop(); } catch {} scanner = null; el.hidden = true; $('#scanBtn').textContent = '[[i:camera]] Escanear etiqueta'; return; }
  el.hidden = false; $('#scanBtn').textContent = '[[i:stop]] Parar câmera';
  scanner = new Html5Qrcode('reader', { verbose:false });
  let last = '', lastT = 0;
  try {
    await scanner.start({ facingMode:'environment' }, { fps:10, qrbox:{ width:260, height:160 } }, txt => {
      const n = Date.now(); if (txt === last && n - lastT < 2500) return; last = txt; lastT = n;
      showHit(findPkg(txt), txt);
    });
  } catch (e) { el.hidden = true; scanner = null; $('#scanBtn').textContent = '[[i:camera]] Escanear etiqueta'; toast('Não consegui abrir a câmera. Permita o acesso.'); }
}

/* ---------- semana ---------- */
function renderSemana(){
  const box = $('#semana'); const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`); }
  const rows = days.map(d => { const L = LOG.filter(x => x.d === d); const by = {}; L.forEach(x => { by[x.plat] = by[x.plat] || { ok:0, fail:0 }; by[x.plat][x.st === 'ok' ? 'ok' : 'fail']++; }); return { d, by, ok: L.filter(x => x.st === 'ok').length, fail: L.filter(x => x.st !== 'ok').length }; });
  const plats = [...new Set(LOG.filter(x => days.includes(x.d)).map(x => x.plat))];
  const tot = rows.reduce((a,r) => a + r.ok, 0);
  const wd = d => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday:'short', day:'2-digit', month:'2-digit' });
  const txt = `Resumo de entregas ${wd(days[0])} a ${wd(days[6])}\n` + rows.filter(r => r.ok || r.fail).map(r => `${wd(r.d)}: ${r.ok} entregues${r.fail ? `, ${r.fail} não entregues` : ''}`).join('\n') + `\nTotal: ${tot} entregues` + plats.map(p => `\n${PLAT[p][0]}: ${rows.reduce((a,r) => a + (r.by[p]?.ok || 0), 0)}`).join('');
  box.innerHTML = `<div class="card"><h2>Últimos 7 dias</h2><p class="mut">Use para conferir com o app da plataforma antes de emitir a nota.</p>
  <table><thead><tr><th>Dia</th>${plats.map(p => `<th class="n">${PLAT[p][0]}</th>`).join('')}<th class="n">Entregues</th><th class="n">Falhas</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${wd(r.d)}</td>${plats.map(p => `<td class="n">${r.by[p]?.ok || 0}</td>`).join('')}<td class="n"><b>${r.ok}</b></td><td class="n">${r.fail || ''}</td></tr>`).join('')}
  <tr><td><b>Total</b></td>${plats.map(p => `<td class="n"><b>${rows.reduce((a,r) => a + (r.by[p]?.ok || 0), 0)}</b></td>`).join('')}<td class="n"><b>${tot}</b></td><td></td></tr></tbody></table>
  <div class="row"><button class="btn sig" id="copyWeek">Copiar resumo</button></div></div>`;
  $('#copyWeek').onclick = () => navigator.clipboard.writeText(txt).then(() => toast('Resumo copiado'), () => toast('Não consegui copiar'));
}

/* ---------- ajustes ---------- */
function renderFiles(){
  const box = $('#files'); if (!box) return; const fs = filesOfDay();
  box.innerHTML = fs.length ? fs.map(f => `<div class="mala-i"><span class="plat" style="background:${PLAT[f.plat][1]}">${PLAT[f.plat][0]}</span><div style="flex:1"><b>${esc(f.name)}</b><br><span class="meta">${f.n} pacotes</span></div><button class="btn sm bad" data-delf="${esc(f.bid)}">[[i:trash]] Excluir</button></div>`).join('') : '<p class="mut">Nenhuma planilha hoje.</p>';
}
function renderAj(){
  renderFiles();
  $('#homeTxt').textContent = S.home ? `${S.home.label} (${S.home.lat.toFixed(5)}, ${S.home.lng.toFixed(5)})` : 'Não definida';
  $('#sTime').value = S.start; $('#sSpeed').value = S.speed; $('#sSvc').value = S.svc; $('#sCommute').value = S.commute; $('#sSide').checked = S.side;
  $('#gUrl').value = S.gUrl; $('#gTok').value = S.gTok; $('#ver').textContent = `Versão ${VERSION} · ${Object.keys(LEARN).length} endereços na memória`;
}

/* ---------- navegação ---------- */
let VIEW = 'chat';
function go(v){ VIEW = v; document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v)); document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); render(); window.scrollTo(0, 0); }
function render(){
  if (!DAY || !DAY.pkgs.length) $('#sub').textContent = `v${VERSION} · Google ${S.gUrl ? 'ligado' : 'desligado'}`; else $('#sub').textContent = DAY && DAY.pkgs.length ? `${DAY.pkgs.filter(p => p.status !== 'pend').length}/${DAY.pkgs.length} pacotes hoje` : 'sua rota do dia';
  if (VIEW === 'rota') renderRota(); if (VIEW === 'carga') { currentPlan(); renderMala(); } if (VIEW === 'semana') renderSemana(); if (VIEW === 'aj') renderAj(); syncPill();
}

/* ---------- eventos ---------- */
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.v); });
$('#file').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); });
const txt = $('#txt');
txt.addEventListener('input', () => { txt.style.height = 'auto'; txt.style.height = Math.min(140, txt.scrollHeight) + 'px'; });
$('#composer').addEventListener('submit', e => { e.preventDefault(); const t = txt.value.trim(); if (!t) return; txt.value = ''; txt.style.height = 'auto'; onText(t); });
txt.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); $('#composer').requestSubmit(); } });
$('#v-chat').addEventListener('dragover', e => e.preventDefault());
$('#v-chat').addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) onFiles(f); });
$('#msgs').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act;
  if (a === 'build') return doBuild();
  if (a === 'pdf') return printRoute();
  if (a === 'pdfshare') { const f = LASTPDF; if (!f) return printRoute(); try { await navigator.share({ files:[f], title:'Rota do dia' }); } catch (e) { if (!e || e.name !== 'AbortError') { const u = URL.createObjectURL(f); window.open(u, '_blank') || (location.href = u); } } return; }
  if (a === 'newday') return newDay();
  if (a.startsWith('use:')) { DAY.mode = a.slice(4); saveAll(); CHAT.splice(-1); return doBuild(); }
  if (a.startsWith('del:')) return askDelete(a.slice(4));
  if (a.startsWith('delok:')) { const n = deleteFile(a.slice(6)); return say(`<p>[[i:check]] Excluí ${n} pacotes. Agora o dia tem ${DAY ? DAY.pkgs.length : 0} pacotes.</p>`, 'bot', DAY && DAY.pkgs.length ? [['build','[[i:map]] Refazer rota','sig']] : null); }
  if (a === 'delno') return say('<p>Ok, não excluí nada.</p>');
  if (a === 'dellist') return listFiles();
  if (a === 'gm') { go('rota'); return; }
  if (a.startsWith('open:')) return go(a.slice(5));
  if (a.startsWith('map:')) { const fi = +a.slice(4); const tbl = b.closest('.m').querySelector('.map-tbl');
    if (!tbl) return askMapping(fi);
    const F = PENDING.files[fi]; F.map = {}; tbl.querySelectorAll('select').forEach(s => { if (s.dataset.f === 'plat') F.plat = s.value; else if (s.value !== '') F.map[s.dataset.f] = +s.value; });
    if (F.map.addr == null) return toast('Escolha a coluna do endereço');
    if (DAY) { const ids = new Set(toPkgs(F.body, F.map, F.plat).map(p => p.id)); DAY.pkgs = DAY.pkgs.filter(p => !ids.has(p.id)); }
    return commitFile(fi); }
});
$('#stops').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.ok) return markPkgs(t.dataset.ok, 'ok');
  if (t.dataset.undo) return markPkgs(t.dataset.undo, 'pend');
  if (t.dataset.fail) { const box = t.parentElement; box.innerHTML = ['Ausente','Endereço não encontrado','Recusado','Fechado','Outro'].map(r => `<button class="btn sm bad" data-why="${esc(t.dataset.fail)}" data-r="${r}">${r}</button>`).join('') + `<button class="btn sm ghost" data-cancel="1">Cancelar</button>`; return; }
  if (t.dataset.why) return markPkgs(t.dataset.why, 'fail', t.dataset.r);
  if (t.dataset.cancel) return render();
  if (t.dataset.more) { const k = t.dataset.more, box = t.parentElement; const L = LEARN[k] || {};
    box.innerHTML = `<input class="inp" data-note="${esc(k)}" placeholder="Nota fixa deste endereço (portão, interfone, lado…)" value="${esc(L.note || '')}"><button class="btn sm" data-savenote="${esc(k)}">Salvar nota</button><div class="riskset"><span class="meta">Segurança:</span><button class="btn sm ghost" data-risk="${esc(k)}" data-l="">Normal</button><button class="btn sm ghost" data-risk="${esc(k)}" data-l="atenção">Atenção</button><button class="btn sm bad" data-risk="${esc(k)}" data-l="perigoso">Perigoso</button><label class="chk"><input type="checkbox" id="riskRua"> vale para a rua toda</label></div><button class="btn sm ghost" data-pin="${esc(k)}" data-p="first">[[i:pin]] Fazer primeiro</button><button class="btn sm ghost" data-pin="${esc(k)}" data-p="last">Deixar por último</button><button class="btn sm ghost" data-pin="${esc(k)}" data-p="">Automático</button><button class="btn sm ghost" data-cancel="1">Fechar</button>`; return; }
  if (t.dataset.risk != null && t.dataset.l != null) { const k = t.dataset.risk, lvl = t.dataset.l, p = DAY.pkgs.find(p => p.key === k); const note = (t.closest('.row').querySelector('input[data-note]') || {}).value || ''; const rua = (t.closest('.row').querySelector('#riskRua') || {}).checked;
    const tk = rua && p ? 'rua:' + normStreet(p.street) : k; const L = LEARN[tk] || (LEARN[tk] = { n:0 }); L.risk = lvl ? { lvl, note: note.trim(), scope: rua ? 'rua' : 'end' } : null; if (!lvl && rua) { const A = LEARN[k]; if (A) A.risk = null; }
    if (p) enqueue('learn', [{ ...addrRow(p, LEARN[k] || {}), chave: tk, perigo: lvl ? lvl + (note ? ': ' + note : '') : '' }]); saveAll(); toast(lvl ? 'Marcado: ' + lvl : 'Marcado como normal'); return render(); }
  if (t.dataset.rec) { const k = t.dataset.rec, R = LEARN[k] || {}; const box = t.closest('.recv'); box.classList.remove('mut'); box.innerHTML = `<input class="inp" id="recN" placeholder="Nome de quem recebe" value="${esc(R.rec || '')}"><input class="inp" id="recD" placeholder="Documento (RG/CPF)" value="${esc(R.doc || '')}" inputmode="text"><button class="btn sm sig" data-recsave="${esc(k)}">Salvar</button>`; return; }
  if (t.dataset.recsave) { const k = t.dataset.recsave, box = t.closest('.recv'); const L = LEARN[k] || (LEARN[k] = { n:0 }); L.rec = box.querySelector('#recN').value.trim(); L.doc = box.querySelector('#recD').value.trim(); const ak = k.split('|').slice(0, 3).join('|'); const p = DAY.pkgs.find(p => p.key === ak);
    if (p) enqueue('learn', [{ ...addrRow(p, L), chave: k, complemento: p.compl }]); saveAll(); toast('Salvo — da próxima vez já aparece'); return render(); }
  if (t.dataset.savenote) { const k = t.dataset.savenote, v = t.parentElement.querySelector('input').value.trim(); const L = LEARN[k] || (LEARN[k] = { n:0 }); L.note = v; const p = DAY.pkgs.find(p => p.key === k); if (p) enqueue('learn', [addrRow(p, L)]); saveAll(); toast('Nota salva'); return render(); }
  if (t.dataset.pin != null && t.dataset.p != null) { DAY.pins = DAY.pins || {}; if (t.dataset.p) DAY.pins[t.dataset.pin] = t.dataset.p; else delete DAY.pins[t.dataset.pin]; build(); toast('Rota refeita'); return; }
});
$('#walkSeg').addEventListener('click', e => { const b = e.target.closest('[data-walk]'); if (b) { S.walk = +b.dataset.walk; saveAll(); render(); } });
$('#reopt').addEventListener('click', async () => { toast('Pegando sua localização…'); try { const g = await gps(); build(g); toast('Rota refeita a partir daqui'); } catch { build(); toast('Sem GPS — refiz a partir de casa'); } });
$('#scanBtn').addEventListener('click', startScan);
$('#manualGo').addEventListener('click', () => showHit(findPkg($('#manual').value), $('#manual').value));
$('#manual').addEventListener('keydown', e => { if (e.key === 'Enter') showHit(findPkg($('#manual').value), $('#manual').value); });
$('#hit').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b || !HIT) return; if (b.dataset.cargo) HIT.cargo = b.dataset.cargo; if (b.dataset.spot) { HIT.spot = b.dataset.spot; HIT.spotSet = true; HIT.spotManual = true; } const same = DAY.pkgs.filter(x => x.id === HIT.id); same.forEach(x => { x.cargo = HIT.cargo; x.spot = HIT.spot; x.spotManual = HIT.spotManual; }); saveAll(); showHit([HIT]); });
$('#homeGps').addEventListener('click', setHomeGps);
$('#homeFind').addEventListener('click', () => { const a = $('#homeAddr').value.trim(); if (a) setHomeAddr(a); });
['sTime','sSpeed','sSvc','sCommute','sSide'].forEach(id => $('#' + id).addEventListener('change', () => { S.start = $('#sTime').value || '08:30'; S.speed = Math.max(8, +$('#sSpeed').value || 20); S.svc = Math.max(1, +$('#sSvc').value || 2); S.commute = Math.max(0, +$('#sCommute').value || 0); S.side = $('#sSide').checked; saveAll(); toast('Salvo'); }));
$('#gTest').addEventListener('click', async () => { S.gUrl = $('#gUrl').value.trim(); S.gTok = $('#gTok').value.trim(); saveAll(); $('#gMsg').textContent = 'Testando…';
  try { const r = await gas('ping', {}); $('#gMsg').textContent = r && r.ok ? '[[i:check]] Conectado à sua planilha Google.' : '[[i:x]] ' + (r && r.error || 'Resposta inválida'); if (r && r.ok) { learnFrom(DAY ? DAY.pkgs : []); flush(); } }
  catch (e) { $('#gMsg').textContent = '[[i:x]] Não conectou. Confira o link e se a implantação está como "Qualquer pessoa".'; } syncPill(); });
$('#gPull').addEventListener('click', async () => { try { const r = await gas('pull', {}); if (!r || !r.ok) throw 0; let n = 0; for (const row of r.data) { if (!row.chave) continue; const L = LEARN[row.chave] || (LEARN[row.chave] = {}); Object.assign(L, { lat: +row.lat || L.lat, lng: +row.lng || L.lng, dlat: row.lat_entrega !== '' ? +row.lat_entrega : L.dlat, dlng: row.lng_entrega !== '' ? +row.lng_entrega : L.dlng, note: row.observacao || L.note, n: +row.entregas || L.n || 0, type: row.tipo || L.type }); n++; } saveAll(); $('#gMsg').textContent = `[[i:check]] ${n} endereços baixados.`; } catch { $('#gMsg').textContent = '[[i:x]] Não consegui baixar.'; } });
$('#bkOut').addEventListener('click', () => navigator.clipboard.writeText(JSON.stringify({ S, LEARN, LOG })).then(() => toast('Backup copiado'), () => toast('Não consegui copiar')));
document.addEventListener('click', e => { const b = e.target.closest('[data-delf]'); if (!b) return;
  if (b.dataset.sure) { const n = deleteFile(b.dataset.delf); toast(`Excluí ${n} pacotes`); renderFiles(); return; }
  b.dataset.sure = '1'; b.innerHTML = '[[i:alert]] Toque de novo para confirmar'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.innerHTML = '[[i:trash]] Excluir'; } }, 4000); });
$('#newDay').addEventListener('click', () => { newDay(); go('chat'); });

/* ---------- ícones: troca [[i:nome]] por SVG ---------- */
const ICRE = /\[\[i:([a-z]+)\]\]/;
function iconize(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => ICRE.test(n.nodeValue) ? 1 : 3 }); const list = [];
  while (w.nextNode()) list.push(w.currentNode);
  for (const t of list) { const frag = document.createDocumentFragment(); t.nodeValue.split(/(\[\[i:[a-z]+\]\])/).forEach(part => { const m = part.match(/^\[\[i:([a-z]+)\]\]$/); if (m) { const tpl = document.createElement('template'); tpl.innerHTML = ic(m[1]); frag.appendChild(tpl.content); } else if (part) frag.appendChild(document.createTextNode(part)); }); t.replaceWith(frag); }
}
new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') { if (ICRE.test(m.target.nodeValue) && m.target.parentNode) iconize(m.target.parentNode); } else m.addedNodes.forEach(n => { if (n.nodeType === 1) iconize(n); else if (n.nodeType === 3 && ICRE.test(n.nodeValue) && n.parentNode) iconize(n.parentNode); }); } }).observe(document.body, { childList:true, subtree:true, characterData:true });

/* ---------- início ---------- */
if (DAY && DAY.pkgs && DAY.kv !== 2) { DAY.pkgs.forEach(p => { if (!p.full) return; const pa = parseAddr(p.full); if (pa.num) { p.street = pa.street; p.num = pa.num; p.compl = pa.compl || p.compl; } p.key = keyOf(p); }); DAY.kv = 2; }
save('day', DAY);

if (location.hash.startsWith('#cfg=')) { try { const c = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(5))))); if (c.u) S.gUrl = c.u; if (c.t) S.gTok = c.t; S.viewer = !!c.v; if (c.w) S.who = c.w; save('settings', S); toast(S.viewer ? '[[i:map]] Rota do Kevin ligada neste celular' : '[[i:cloud]] Memória Google ligada neste celular', 4000); } catch {} history.replaceState(null, '', location.pathname); }
if (DAY && DAY.date !== today() && DAY.pkgs.some(p => p.status === 'pend')) say(`<p>Bom dia! Ficaram ${DAY.pkgs.filter(p => p.status === 'pend').length} pacotes de ${esc(DAY.date)} sem baixa. Quer continuar com eles ou começar do zero?</p>`, 'bot', [['open:rota','Continuar','sig'], ['newday','Começar dia novo','ghost']]);
if (!CHAT.length) say(`<p>Olá, Kevin! Eu monto sua rota.</p><p>[[i:clip]] Mande as planilhas do dia (Shopee, Amazon, Mercado Livre, Shein…) ou cole os endereços aqui.</p>${S.home ? '' : '<p>[[i:home]] Primeiro, escreva <b>casa</b> quando estiver em casa, para eu salvar o início e o fim da rota.</p>'}`);
quick(); drawChat(); render(); flush();
let syncing = false;
async function syncMarks(){
  if (!S.gUrl || !DAY || syncing) return; syncing = true;
  try { const r = await gas('marks', { data: DAY.date }); if (r && r.ok) { let ch = false; const by = new Map(DAY.pkgs.map(p => [p.id, p]));
    for (const m of r.data.sort((a,b) => a.ts - b.ts)) { const p = by.get(m.codigo); if (p && m.ts > (p.ts || 0)) { p.status = m.status; p.reason = m.motivo || ''; p.ts = m.ts; p.by = m.quem; ch = true; } }
    if (ch) { save('day', DAY); render(); } } } catch {}
  syncing = false;
}
async function pullDay(){
  if (!S.viewer || !S.gUrl) return;
  try { const r = await gas('getDay', {}); if (r && r.ok && r.data && r.data.DAY && (!DAY || DAY.date !== r.data.DAY.date || (r.data.at || 0) > (DAY.syncAt || 0) || r.data.DAY.pkgs.length !== DAY.pkgs.length)) { const old = new Map((DAY ? DAY.pkgs : []).map(p => [p.id, p])); DAY = r.data.DAY; DAY.syncAt = r.data.at; DAY.pkgs.forEach(p => { const o = old.get(p.id); if (o && (o.ts || 0) > (p.ts || 0)) { p.status = o.status; p.reason = o.reason; p.ts = o.ts; p.by = o.by; } }); if (r.data.home) S.home = r.data.home; save('day', DAY); $('#sub').textContent = 'rota do Kevin · ' + new Date(r.data.at).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }); render(); } } catch {}
}
let LASTPDF = null;
function buildPdf(){
  const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit:'mm', format:'a4' });
  const P = piles(); const clean = t => String(t || '').replace(/\[\[i:[a-z]+\]\]\s*/g, '');
  const body = PLAN.flatMap(c => { const pl = pileOf(c, P); return c.addrs.flatMap(a => a.pk.map(p => { const cg = CARGO.find(x => x[0] === p.cargo); const adv = advice(p, c);
    return [String(c.n), ordemTxt(p), `${p.street}, ${p.num}${p.compl ? ' - ' + p.compl : ''}\n${p.bairro}${a.walk >= 15 ? ' · a pé ' + Math.round(a.walk/10)*10 + ' m' : ''}${a.win.length ? ' · horário ' + a.win.map(w => hhmm(w[0]) + '-' + hhmm(w[1])).join('/') : ''}\n${p.id}`, hhmm(a.eta), pl ? pl.L : '', (cg ? clean(cg[1]) + '\n' : '') + (adv ? adv.fase : ''), p.status === 'ok' ? 'OK' : '']; })); });
  const d = new Date(), tot = body.length;
  doc.setFontSize(15); doc.text(`Rota do dia - ${d.toLocaleDateString('pt-BR')}`, 10, 12);
  doc.setFontSize(9); doc.text(`${PLAN.length} paradas de carro · ${tot} pacotes · saída ${hhmm(DAY.t0)} · volta ~${hhmm(ENDT)}`, 10, 18);
  doc.autoTable({ startY: 22, head: [['Parada','Ordem','Endereço','Hora','Monte','Carga','Feito']], body, theme:'grid', styles:{ fontSize:8, cellPadding:1.5, valign:'top' }, headStyles:{ fillColor:[255,90,31] },
    columnStyles:{ 0:{ halign:'center', cellWidth:13 }, 1:{ halign:'center', cellWidth:14, fontStyle:'bold', fontSize:11 }, 3:{ halign:'center', cellWidth:12 }, 4:{ halign:'center', cellWidth:13 }, 5:{ cellWidth:26 }, 6:{ cellWidth:12 } }, margin:{ left:8, right:8 } });
  let y = doc.lastAutoTable.finalY + 8; if (y > 270) { doc.addPage(); y = 15; }
  doc.setFontSize(11); doc.text('Ordem para carregar o carro', 10, y); doc.setFontSize(9);
  [...P].reverse().forEach((p, i) => doc.text(`${i+1}. Monte ${p.L} (paradas ${p.from}-${p.to}) -> ${(SPOT.find(x => x[0] === p.spot) || [])[1] || ''}`, 12, y + 6 + i * 5));
  return new File([doc.output('blob')], `rota-${today()}.pdf`, { type:'application/pdf' });
}
async function printRoute(){
  if (!currentPlan() || !PLAN.length) { toast('Monte a rota primeiro'); return say('<p>Para gerar o PDF, primeiro mande a planilha e toque em <b>Montar rota</b>.</p>'); }
  let f; try { f = buildPdf(); } catch (e) { return say(`<p>Não consegui gerar o PDF (${esc(e.message)}).</p>`); }
  LASTPDF = f;
  try { if (navigator.canShare && navigator.canShare({ files:[f] })) { await navigator.share({ files:[f], title:'Rota do dia' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(f);
  say(`<p>[[i:copy]] PDF da rota pronto: <b>${f.name}</b> (${PLAN.length} paradas).</p><p>Toque no botão laranja para <b>enviar pelo WhatsApp, salvar em Arquivos ou imprimir</b>.</p><p class="meta">Se não abrir, use: <a href="${url}" target="_blank" rel="noopener" download="${f.name}">baixar arquivo</a></p>`, 'bot', [['pdfshare','[[i:send]] Enviar / imprimir PDF','sig']]);
}
document.addEventListener('click', e => { if (e.target.closest('[data-print]')) printRoute(); });
function shareLink(){ const cfg = btoa(unescape(encodeURIComponent(JSON.stringify({ u: S.gUrl, t: S.gTok, v: 1, w: 'Ajudante' })))); return location.origin + location.pathname + '#cfg=' + cfg; }
async function shareRoute(){
  if (!S.gUrl) { say('<p>[[i:users]] Vou gerar o <b>PDF da rota</b> para você mandar para sua mãe pelo WhatsApp.</p>'); return printRoute(); }
  pushDay(); const url = shareLink(), txt = 'Rota do dia do Kevin — abra no Chrome e entregue junto comigo:';
  try { if (navigator.share) { await navigator.share({ title: 'Rota do Kevin', text: txt, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  navigator.clipboard.writeText(txt + ' ' + url).then(() => toast('Link copiado — mande pelo WhatsApp'), () => prompt && toast('Não consegui copiar'));
}
document.addEventListener('click', e => { if (e.target.closest('[data-share]')) shareRoute(); });
if (!S.viewer && DAY && DAY.pkgs && DAY.pkgs.length) pushDay();
if (S.gUrl) { syncMarks(); setInterval(syncMarks, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) syncMarks(); }); }
if (S.viewer) {
  document.body.classList.add('viewer');
  if (!CHAT.some(m => /Você está na rota do Kevin/.test(m.html))) say('<p>[[i:map]] Você está na rota do Kevin, junto com ele. Tudo que um marcar como <b>Entregue</b> aparece no celular do outro em até 20 segundos. Abra a aba <b>Rota</b>.</p>');
  pullDay(); setInterval(pullDay, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) pullDay(); });
  go('rota');
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update(); }); r.update(); r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { toast('Atualizando o app…', 2000); setTimeout(() => location.reload(), 800); } }); }); });
window.__rb = { build, currentPlan, get PLAN(){ return PLAN; }, get DAY(){ return DAY; }, S, findPkg, onFiles, onText };
})();
