/** Rotas Boss — memória na sua planilha Google.
 *  1) Crie uma planilha em sheets.new  2) Extensões > Apps Script  3) Cole este código
 *  4) Troque SENHA abaixo  5) Implantar > Nova implantação > App da Web
 *     Executar como: Eu · Quem pode acessar: Qualquer pessoa  6) Copie o link /exec para o app (Ajustes). */
const SENHA = 'troque-esta-senha';

const ABAS = {
  Enderecos: ['chave','rua','numero','complemento','tipo','bairro','cep','cidade','lat','lng','lat_entrega','lng_entrega','lado','observacao','entregas','ultima','recebedor','documento','perigo'],
  Entregas: ['data','hora','plataforma','codigo','ordem','endereco','bairro','status','motivo','lat','lng'],
  Geocache: ['chave','consulta','lat','lng','data'],
  Status: ['data','codigo','status','motivo','ts','quem'],
  RotaHoje: []
};
function aba_(nome){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nome);
  if (!sh) { sh = ss.insertSheet(nome); if (ABAS[nome].length) { sh.appendRow(ABAS[nome]); sh.setFrozenRows(1); } }
  return sh;
}
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet(){ return out_({ ok:true, app:'Rotas Boss' }); }
function doPost(e){
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    if (req.token !== SENHA) return out_({ ok:false, error:'senha errada' });
    const d = req.data;
    switch (req.action) {
      case 'ping': Object.keys(ABAS).forEach(n => { const sh = aba_(n); if (ABAS[n].length) sh.getRange(1, 1, 1, ABAS[n].length).setValues([ABAS[n]]); }); try { const ss = SpreadsheetApp.getActiveSpreadsheet(); if (/sem t[íi]tulo|untitled/i.test(ss.getName())) ss.rename('Rotas Boss - Memória'); } catch (x) {} return out_({ ok:true });
      case 'learn': return out_({ ok:true, n: upsert_(d) });
      case 'log': { const sh = aba_('Entregas'); const rows = d.map(r => ABAS.Entregas.map(c => r[c] ?? '')); if (rows.length) sh.getRange(sh.getLastRow()+1, 1, rows.length, rows[0].length).setValues(rows); return out_({ ok:true }); }
      case 'geocode': return out_({ ok:true, data: geocode_(d) });
      case 'putDay': { const sh = aba_('RotaHoje'); const txt = JSON.stringify(d); const parts = []; for (let i = 0; i < txt.length; i += 45000) parts.push([txt.slice(i, i + 45000)]); sh.clear(); sh.getRange(1, 1, parts.length, 1).setValues(parts); sh.getRange(1, 2).setValue(new Date()); return out_({ ok:true }); }
      case 'mark': { const sh = aba_('Status'); const rows = d.map(x => ABAS.Status.map(k => x[k] ?? '')); if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows); return out_({ ok:true }); }
      case 'marks': { const v = aba_('Status').getDataRange().getValues(); v.shift(); const day = String(d && d.data || ''); return out_({ ok:true, data: v.filter(r => !day || String(r[0]) === day || (r[0] instanceof Date && Utilities.formatDate(r[0], 'America/Sao_Paulo', 'yyyy-MM-dd') === day)).map(r => ({ codigo:String(r[1]), status:r[2], motivo:r[3], ts:+r[4], quem:r[5] })) }); }
      case 'getDay': { const sh = aba_('RotaHoje'); const n = sh.getLastRow(); if (!n) return out_({ ok:true, data:null }); const txt = sh.getRange(1, 1, n, 1).getValues().map(r => r[0]).join(''); return out_({ ok:true, data: txt ? JSON.parse(txt) : null }); }
      case 'pull': { const v = aba_('Enderecos').getDataRange().getValues(); const h = v.shift(); return out_({ ok:true, data: v.map(r => Object.fromEntries(h.map((c,i) => [c, r[i]]))) }); }
    }
    return out_({ ok:false, error:'ação desconhecida' });
  } catch (err) { return out_({ ok:false, error:String(err) }); }
  finally { lock.releaseLock(); }
}
function upsert_(rows){
  const sh = aba_('Enderecos'), cols = ABAS.Enderecos, v = sh.getDataRange().getValues(), idx = {};
  for (let i = 1; i < v.length; i++) idx[v[i][0]] = i + 1;
  let n = 0;
  rows.forEach(r => {
    const old = idx[r.chave] ? sh.getRange(idx[r.chave], 1, 1, cols.length).getValues()[0] : null;
    const line = cols.map((c,i) => (r[c] === '' || r[c] == null) && old ? old[i] : (r[c] ?? ''));
    if (old) sh.getRange(idx[r.chave], 1, 1, cols.length).setValues([line]);
    else { sh.appendRow(line); idx[r.chave] = sh.getLastRow(); }
    n++;
  });
  return n;
}
function geocode_(list){
  const sh = aba_('Geocache'), v = sh.getDataRange().getValues(), cache = {}, res = {};
  for (let i = 1; i < v.length; i++) cache[v[i][0]] = [v[i][2], v[i][3]];
  const g = Maps.newGeocoder().setRegion('br').setLanguage('pt-BR');
  list.slice(0, 150).forEach(it => {
    if (cache[it.key]) { res[it.key] = { lat:+cache[it.key][0], lng:+cache[it.key][1] }; return; }
    const r = g.geocode(it.q);
    if (r.status === 'OK' && r.results.length) { const l = r.results[0].geometry.location; res[it.key] = { lat:l.lat, lng:l.lng }; sh.appendRow([it.key, it.q, l.lat, l.lng, new Date()]); }
    Utilities.sleep(120);
  });
  return res;
}
