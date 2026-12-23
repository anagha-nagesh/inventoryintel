/* Costume Inventory Intelligence Lab: interface.
   Imported data lives only in this browser tab. Nothing is sent anywhere. */
(function () {
  'use strict';
  const C = window.Core, CH = window.Charts;
  const esc = CH.esc, fmt = CH.fmt;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
  const NA = 'Not available in imported dataset.';
  const DEMO_LABEL = 'DEMONSTRATION DATA — NOT ACTUAL MASON GROSS INVENTORY';
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------- state ---------- */
  const S = {
    source: 'none', demo: null, upload: null,
    sim: { a: clone(C.DEFAULT_ASSUMP), scen: clone(C.DEFAULT_SCEN), q: '', qf: 'all', sel: null, step: -1, timer: null },
    an: { f: { category: '', size: '', color: '', condition: '', location: '', complete: 'all' }, level: 0, req: null, inspect: null, report: false, showAll: {} },
    impError: null
  };
  const getDS = () => S.source === 'demo' ? S.demo.ds : (S.source === 'upload' && S.upload ? S.upload.ds : null);
  const getParsed = () => S.source === 'demo' ? S.demo.parsed : (S.source === 'upload' && S.upload ? S.upload.parsed : null);

  function resetViews() {
    clearInterval(S.sim.timer);
    S.sim.sel = null; S.sim.step = -1; S.sim.q = ''; S.sim.qf = 'all';
    S.an.f = { category: '', size: '', color: '', condition: '', location: '', complete: 'all' };
    S.an.level = 0; S.an.inspect = null; S.an.report = false; S.an.showAll = {};
    const ds = getDS();
    S.an.req = {}; C.FKEYS.forEach(f => { S.an.req[f] = !!(ds && ds.present[f]); });
  }
  function useDemo() {
    if (!S.demo) { const parsed = C.demoParsed(); const mapping = C.autoMap(parsed.headers); S.demo = { parsed, mapping, cfg: { delimMode: 'auto', levelNames: [] }, ds: null }; S.demo.ds = C.buildDataset(parsed, mapping, S.demo.cfg); }
    S.source = 'demo'; resetViews();
  }
  function useUpload() { if (S.upload) { S.source = 'upload'; resetViews(); } }
  function unload() { S.source = 'none'; resetViews(); }
  const curU = () => S.source === 'demo' ? S.demo : S.upload;
  function rebuildCur() { const u = curU(); u.ds = C.buildDataset(u.parsed, u.mapping, u.cfg); resetViews(); }

  /* ---------- file saving ---------- */
  let DL = null;
  try { if (window.claude && claude.use) claude.use('downloads').then(d => { DL = d; }).catch(() => { DL = null; }); } catch (e) { DL = null; }
  let toastT = null;
  function toast(msg) {
    let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3800);
  }
  async function saveCSV(name, headers, rows) {
    const text = C.toCSV(headers, rows);
    if (DL) {
      try { await DL.save({ filename: name, data: text }); toast('Saved ' + name); return; }
      catch (e) { if (e && e.code === 'declined') { toast('Download cancelled.'); return; } }
    } else if (!window.claude) {
      try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); toast('Saved ' + name); return; } catch (e) { /* fall through */ }
    }
    try { await navigator.clipboard.writeText(text); toast('Downloads are not available here, so the CSV was copied to your clipboard.'); }
    catch (e) { toast('Downloads and clipboard are not available in this view.'); }
  }
  const stamp = () => new Date().toISOString().slice(0, 10);

  /* ---------- value display ---------- */
  function cell(ds, r, f) {
    if (!ds.present[f]) return '<span class="na">—</span>';
    if (r.s[f] === 'ok') return esc(r.v[f]);
    if (r.s[f] === 'placeholder') return '<span class="na">' + esc(r.v[f]) + ' (placeholder)</span>';
    return '<span class="na">missing</span>';
  }
  function statusPills(r, ds) {
    let h = '';
    if (ds.present.location) {
      const m = { complete: ['ok', 'Complete location'], partial: ['warn', 'Partial location'], ambiguous: ['bad', 'Ambiguous location'], missing: ['bad', 'No location'] }[r.locStatus];
      if (m) h += '<span class="pill ' + m[0] + '">' + m[1] + '</span> ';
    }
    if (r.dup) h += '<span class="pill bad">Duplicate ID</span>';
    return h;
  }
  const metric = (k, v, s, na) => '<div class="metric"><div class="k">' + esc(k) + '</div>' + (na ? '<div class="v na">' + NA + '</div>' : '<div class="v">' + v + '</div>') + '<div class="s">' + (s || '&nbsp;') + '</div></div>';
  const modeled = '<span class="modeled">Modeled</span>';
  const hypo = '<span class="modeled">Hypothetical</span>';
  const fig = (title, unit, expl, body) => '<figure class="fig"><figcaption><h4>' + title + '</h4><span class="unit">' + unit + '</span></figcaption><div class="chartbox">' + body + '</div><p class="expl">' + expl + '</p></figure>';
  const noData = who => '<div class="drop"><h3>No dataset loaded</h3><p>' + (who || 'This page') + ' works on inventory records. Import an Airtable CSV export, or open the labeled demonstration dataset to explore.</p><div class="btnrow"><a class="btn primary" href="#import">Import a CSV</a><button class="btn" data-act="useDemo">Explore demonstration data</button></div></div>';
  const head = (eyebrow, title, lede) => '<header class="pagehead"><div class="eyebrow">' + eyebrow + '</div><h1>' + title + '</h1>' + (lede ? '<p class="lede">' + lede + '</p>' : '') + '</header>';

  /* ---------- shell ---------- */
  const PAGES = [
    { id: 'overview', no: '01', name: 'Overview' },
    { id: 'import', no: '02', name: 'Data Import' },
    { id: 'simulator', no: '03', name: 'Item Retrieval Simulator', core: true },
    { id: 'analytics', no: '04', name: 'Inventory Analytics', core: true },
    { id: 'research', no: '05', name: 'Research & Methodology' }
  ];
  function route() { const h = (location.hash || '').replace('#', ''); return PAGES.some(p => p.id === h) ? h : 'overview'; }
  function renderShell() {
    const cur = route();
    $('#nav').innerHTML = PAGES.map(p => '<a href="#' + p.id + '"' + (p.id === cur ? ' aria-current="page"' : '') + '><span class="no">' + p.no + '</span><span>' + esc(p.name) + '</span>' + (p.core ? '<span class="core">Core</span>' : '') + '</a>').join('');
    const hasUp = !!S.upload;
    $('#dsbox').innerHTML = '<div class="lab">Dataset in use</div><div class="seg" role="group" aria-label="Choose dataset"><button data-act="useDemo" aria-pressed="' + (S.source === 'demo') + '">Demonstration</button><button data-act="useUpload" aria-pressed="' + (S.source === 'upload') + '"' + (hasUp ? '' : ' disabled title="Import a CSV first"') + '>Uploaded</button></div><p class="small muted" style="margin:8px 0 0">' +
      (S.source === 'none' ? 'Nothing loaded.' : S.source === 'demo' ? 'Synthetic records only.' : esc(S.upload.name)) + '</p>' + (S.source !== 'none' ? '<button class="btn sm quiet" style="margin-top:8px" data-act="unload">Unload dataset</button>' : '');
  }
  function bannerHTML() {
    if (S.source === 'demo') return '<div class="banner demo" role="note">' + DEMO_LABEL + '</div>';
    if (S.source === 'upload') return '<div class="banner upl" role="note">Uploaded file: <b>' + esc(S.upload.name) + '</b> · held in this browser tab only · not connected to Airtable</div>';
    return '<div class="banner none"></div>';
  }
  const foot = '<div class="foot">An independent portfolio project. It is not affiliated with, or officially connected to, Mason Gross School of the Arts or Airtable. Airtable remains the source of truth for inventory records.</div>';

  function render() {
    renderShell();
    const p = route(); const ds = getDS();
    const main = $('#main');
    main.innerHTML = bannerHTML() + ({ overview: pOverview, import: pImport, simulator: pSimulator, analytics: pAnalytics, research: pResearch }[p])(ds) + foot;
    ({ overview: null, import: aImport, simulator: aSimulator, analytics: aAnalytics, research: null }[p] || function () { })(ds);
  }

  /* ---------- 01 overview ---------- */
  const WORKFLOW = [
    ['Import existing inventory data', 'Upload a CSV exported from your Airtable base. Records stay in this browser tab.'],
    ['Analyze structure and completeness', 'Map columns, then check which fields exist, which have gaps and which are inconsistent.'],
    ['Simulate inventory retrieval', 'Pick an item and model its retrieval using assumptions you control.'],
    ['Identify patterns and opportunities', 'Read distributions, location concentration and data-quality issues, each tied to its records.']
  ];
  function pOverview(ds) {
    let right, metrics = '';
    if (!ds) {
      right = '<div class="drop" id="dropzone"><h3>No inventory loaded yet</h3><p>Figures on this page appear only after you load records. Nothing is estimated in advance, and no sample numbers are shown as real.</p><ol class="small" style="padding-left:1.2em;margin:0 0 16px"><li>Open <b>Data Import</b> and choose a CSV exported from Airtable.</li><li>Confirm how its columns map to Item ID, Category, Size, Color, Condition and Location.</li><li>Return here for the summary, then use the simulator and analytics.</li></ol><div class="btnrow"><a class="btn primary" href="#import">Import an Airtable CSV</a><button class="btn" data-act="useDemo">Explore demonstration data</button></div></div>';
    } else {
      const st = C.subsetStats(ds, ds.records);
      const f = st.fields;
      right = '<div class="panel"><div class="lbl">Dataset in view</div><p style="margin:6px 0 10px;font-family:var(--font-display);font-size:22px">' + (S.source === 'demo' ? 'Demonstration dataset' : esc(S.upload.name)) + '</p><p class="small muted">' + (S.source === 'demo' ? 'Synthetic records generated for this project. Replace with an Airtable export on the Data Import page.' : 'Imported from your CSV and analyzed in this browser only.') + '</p><div class="btnrow"><a class="btn sm" href="#simulator">Open simulator</a><a class="btn sm" href="#analytics">Open analytics</a></div></div>';
      metrics = '<section class="section"><div class="metrics">' +
        metric('Total inventory records imported', fmt(st.n), 'rows read as records') +
        metric('Records with complete location information', ds.present.location ? fmt(st.loc.complete) : '', ds.present.location ? pct(st.loc.complete, st.n) + ' of records' : '', !ds.present.location) +
        metric('Records with missing or incomplete fields', st.anyMissing == null ? '' : fmt(st.anyMissing), st.anyMissing == null ? '' : pct(st.anyMissing, st.n) + ' lack a value in a mapped field', st.anyMissing == null) +
        metric('Distinct inventory categories', f.category.present ? fmt(f.category.distinct) : '', 'capitalization variants merged', !f.category.present) +
        metric('Distinct storage locations', f.location.present ? fmt(f.location.distinct) : '', 'as recorded', !f.location.present) +
        '</div><p class="tablenote">Complete location means a location is present, reads as unambiguous, and (where a hierarchy was detected) includes every level. Missing or incomplete counts a record once if any mapped field is blank or holds a placeholder such as N/A.</p></section>';
    }
    return head('From inventory visibility to retrieval efficiency', 'The Costume Inventory Intelligence Lab', 'Turning structured inventory data into smarter retrieval decisions.') +
      '<section class="hero"><div><p class="desc">This project explores how standardized inventory classification and location-tracking data can support retrieval efficiency, inventory visibility, and operational decision-making in costume and apparel environments.</p><p class="muted">Two tools sit on top of inventory records the shop already keeps in Airtable: an <a href="#simulator">Item Retrieval Simulator</a> and an <a href="#analytics">Inventory Analytics dashboard</a>. Airtable stays the source of truth; this project reads an export and never writes back.</p></div><div>' + right + '</div></section>' + metrics +
      '<section class="section"><div class="sechead"><span class="letter">Workflow</span></div><ol class="steps">' + WORKFLOW.map(w => '<li><b>' + w[0] + '</b><span>' + w[1] + '</span></li>').join('') + '</ol></section>' +
      '<section class="section"><h2>Why this project matters</h2><p style="max-width:62ch">Inventory data can support more than cataloging. When item IDs, classifications and locations are recorded consistently, an organization can also learn how efficiently inventory can be located, retrieved and managed: where records are incomplete, where items cluster, and which gaps would slow a person looking for a garment.</p><div class="btnrow"><a class="btn" href="#research">Read the research and methodology</a></div></section>';
  }

  /* ---------- 02 import ---------- */
  function pImport(ds) {
    let h = head('Page 02', 'Data Import', 'Bring in an Airtable export. Map it. See what it can and cannot support.');
    h += '<section class="section"><div class="cols two"><div><div class="drop" id="dropzone"><h3>' + (S.upload ? 'Replace the uploaded file' : 'Upload a CSV from Airtable') + '</h3><p class="small muted">In Airtable, open the grid view, choose the view menu, then Download CSV. Drag the file here or choose it below. The file is read in this browser and is not sent to any service.</p>' +
      '<div class="field"><label for="file">CSV file</label><input type="file" id="file" accept=".csv,text/csv,.txt"></div>' +
      (S.impError ? '<div class="notice" role="alert" style="margin:14px 0 0"><strong>That file could not be imported.</strong> ' + esc(S.impError) + '</div>' : '') +
      '</div></div><div><div class="panel"><div class="lbl">Or explore without a file</div><p class="small" style="margin:8px 0 12px">The demonstration dataset is synthetic and carries a visible label on every page. It is never combined with uploaded records.</p><div class="btnrow"><button class="btn" data-act="useDemo">Use demonstration data</button>' + (S.upload ? '<button class="btn" data-act="useUpload">Switch to uploaded file</button>' : '') + '</div></div><p class="small muted" style="margin-top:14px">Privacy: columns that look personal, such as performer, borrower, contact or notes columns, are excluded on import and never displayed. No Airtable credentials or API connection are needed.</p></div></div></section>';
    if (!ds) return h + '<section class="section"><p class="muted">Once a file or the demonstration data is loaded, the column mapping, preview and data-quality summary appear here.</p></section>';
    const demo = S.source === 'demo';
    const u = demo ? S.demo : S.upload;
    h += '<section class="section" id="mapSec"><div class="sechead"><span class="letter">A</span><h2>Column mapping</h2></div><p class="intro">Each standard field is matched to a column automatically. Change any match if the guess is wrong, or map a field to nothing if your base does not track it.' + (demo ? ' (Demonstration columns are fixed.)' : '') + '</p>' +
      '<div class="panel">' + C.STD.map(f => {
        const val = u.mapping[f.key] || ''; const auto = C.autoMap(u.parsed.headers)[f.key] || '';
        const tag = !val ? '<span class="tag">not mapped</span>' : val === auto ? '<span class="tag">auto-matched</span>' : '<span class="tag">manual</span>';
        return '<div class="maprow"><label for="map_' + f.key + '"><b>' + f.label + '</b></label><select id="map_' + f.key + '" data-act="map" data-k="' + f.key + '"' + (demo ? ' disabled' : '') + '><option value="">— not mapped —</option>' + u.parsed.headers.filter(x => !ds.excluded.includes(x)).map(x => '<option value="' + esc(x) + '"' + (x === val ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' + tag + '</div>';
      }).join('') + '</div>';
    if (!demo) {
      h += '<details style="margin-top:12px"' + (C.PARTS.some(p => u.mapping[p.key]) ? ' open' : '') + '><summary class="small" style="cursor:pointer">Location split across several columns? Map the components here <span class="muted">(used only when no single Location column is mapped)</span></summary><div class="panel" style="margin-top:8px">' +
        C.PARTS.map(f => '<div class="maprow"><label for="map_' + f.key + '"><b>' + f.label + '</b></label><select id="map_' + f.key + '" data-act="map" data-k="' + f.key + '"><option value="">— not mapped —</option>' + u.parsed.headers.filter(x => !ds.excluded.includes(x)).map(x => '<option value="' + esc(x) + '"' + (x === u.mapping[f.key] ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select><span class="tag">' + (u.mapping[f.key] ? 'mapped' : 'optional') + '</span></div>').join('') + '</div></details>';
    }
    h += '<div class="cols" style="margin-top:22px"><div><h4>Columns left out</h4>' +
      '<p class="small muted" style="margin:4px 0">Excluded for privacy (never read or displayed):</p><div class="chips">' + (ds.excluded.length ? ds.excluded.map(x => '<span class="chip priv">' + esc(x) + '</span>').join('') : '<span class="small muted">None detected.</span>') + '</div>' +
      '<p class="small muted" style="margin:12px 0 4px">Unrecognized columns (ignored):</p><div class="chips">' + (ds.unrecognized.length ? ds.unrecognized.map(x => '<span class="chip">' + esc(x) + '</span>').join('') : '<span class="small muted">None.</span>') + '</div></div>';
    // location interpretation
    h += '<div><h4>How location is interpreted</h4>';
    if (ds.locMode === 'none') h += '<p class="small muted">No location column is mapped, so location features are unavailable.</p>';
    else if (ds.locMode === 'parts') h += '<p class="small">Location is built from the separate columns you mapped: <b>' + ds.partLabels.map(esc).join(' → ') + '</b>. Records missing some components are flagged as incomplete.</p>';
    else {
      h += '<div class="field"><label for="delim">Separator inside the location text</label><select id="delim" data-act="delim"><option value="auto"' + (ds.hier.delimMode === 'auto' ? ' selected' : '') + '>Auto-detect' + (ds.hier.detected ? ' (found “' + esc(ds.hier.detected) + '”)' : ' (none found)') + '</option><option value="none"' + (ds.hier.delimMode === 'none' ? ' selected' : '') + '>None: treat as one text value</option>' + C.DELIMS.map(d => '<option value="' + esc(d) + '"' + (ds.hier.delimMode === d ? ' selected' : '') + '>' + esc(d) + '</option>').join('') + '</select></div>';
      if (ds.hier.structured) {
        h += '<p class="small muted" style="margin:10px 0 4px">Most records split into <b>' + ds.hier.depth + '</b> levels. Name them if you know what they mean; otherwise they stay generic.</p><div class="btnrow">' + ds.hier.names.map((n, i) => '<div class="field" style="width:120px"><label for="lvl' + i + '">Level ' + (i + 1) + '</label><input type="text" id="lvl' + i + '" data-act="lvl" data-i="' + i + '" value="' + esc(n) + '"></div>').join('') + '</div>' + (ds.hier.depth <= 4 ? '<button class="btn sm quiet" style="margin-top:10px" data-act="lvlPreset">Use Building / Room / Rack / Section</button>' : '');
      } else h += '<p class="small muted" style="margin-top:10px">No consistent hierarchy was found, so location values are analyzed as written and no structure is assumed.</p>';
    }
    h += '</div></div></section>';

    // report + preview
    const r = ds.report;
    h += '<section class="section"><div class="sechead"><span class="letter">B</span><h2>Import report</h2></div><div class="metrics">' +
      metric('Rows read', fmt(r.rowsRead - 1), 'data rows below the header') + metric('Records imported', fmt(r.imported), 'all non-empty rows') + metric('Blank rows skipped', fmt(r.skippedEmpty), '') + metric('Rows with a different column count', fmt(r.ragged), r.ragged ? 'padded or trimmed to fit' : 'none') + '</div>' +
      (r.unterminated ? '<div class="notice" style="margin-top:14px"><strong>Unclosed quotation mark.</strong> The file ends inside a quoted value, so the last record may be cut off. Check the export.</div>' : '') +
      '<h4 style="margin:24px 0 8px">Preview</h4>' + previewTable(u.parsed, ds) + '</section>';

    // data quality
    const st = C.subsetStats(ds, ds.records);
    const f = st.fields;
    const row = (label, ok, val, sub) => '<tr><td>' + label + '</td><td class="num">' + (ok ? val : '<span class="na">Field not in uploaded file</span>') + '</td><td class="num">' + (ok ? sub : '') + '</td></tr>';
    h += '<section class="section"><div class="sechead"><span class="letter">C</span><h2>Data-quality summary</h2></div><p class="intro">Three different situations are kept apart: a field that is not in the file, a field that exists but has blank or placeholder values, and values that are present but inconsistent.</p><div class="cols two"><div class="tablewrap"><table><thead><tr><th>Measure</th><th class="num">Records</th><th class="num">Share</th></tr></thead><tbody>' +
      row('Total records imported', true, fmt(st.n), '100%') +
      row('Records with an item ID', ds.present.id, fmt(f.id.usable), pct(f.id.usable, st.n)) +
      row('Records with location information', ds.present.location, fmt(st.n - f.location.missing), pct(st.n - f.location.missing, st.n)) +
      row('Records missing a location', ds.present.location, fmt(f.location.missing), pct(f.location.missing, st.n)) +
      row('Records missing a category', ds.present.category, fmt(f.category.missing), pct(f.category.missing, st.n)) +
      row('Records missing condition information', ds.present.condition, fmt(f.condition.missing), pct(f.condition.missing, st.n)) +
      row('Records sharing a duplicated item ID', ds.present.id, fmt(st.dupRecs), pct(st.dupRecs, st.n) + ' (' + st.dupGroups + ' IDs)') +
      '</tbody></table></div><div class="tablewrap"><table><thead><tr><th>Field</th><th>In file</th><th class="num">Blank</th><th class="num">Placeholder</th><th class="num">Inconsistent</th></tr></thead><tbody>' +
      C.STD.map(x => { const q = f[x.key]; return q.present ? '<tr><td>' + x.label + '</td><td><span class="pill ok">Yes</span></td><td class="num">' + fmt(q.blank) + '</td><td class="num">' + fmt(q.placeholder) + '</td><td class="num">' + fmt(q.inconsistent) + '</td></tr>' : '<tr><td>' + x.label + '</td><td><span class="pill bad">Not in file</span></td><td class="num na">n/a</td><td class="num na">n/a</td><td class="num na">n/a</td></tr>'; }).join('') +
      '</tbody></table></div></div><p class="tablenote">Placeholder = text such as N/A, TBD or unknown, treated as missing. Inconsistent = the same value written with different capitalization, spacing or punctuation. Source rows are never edited.</p>';
    // feature impact
    const impact = [];
    if (!ds.present.location) impact.push('<b>Item Retrieval Simulator:</b> cannot estimate anything without a location field. Search and item details still work.', '<b>Location analytics:</b> unavailable.');
    if (!ds.present.id) impact.push('<b>Duplicate-ID checks:</b> unavailable, and items are identified by category only.');
    if (!ds.present.id && !ds.present.category) impact.push('<b>Retrieval eligibility:</b> no record can be identified without an item ID or a category, so none is eligible for simulation.');
    ['category', 'size', 'color', 'condition'].forEach(k => { if (!ds.present[k]) impact.push('<b>' + C.LABEL[k] + ' charts, filters and completeness checks:</b> unavailable.'); });
    if (ds.present.location && !ds.hier.structured) impact.push('<b>Location levels:</b> no hierarchy detected, so location is analyzed as written.');
    h += '<h4 style="margin:24px 0 8px">What the missing pieces affect</h4>' + (impact.length ? '<ul class="small" style="margin:0;padding-left:1.2em">' + impact.map(x => '<li>' + x + '</li>').join('') + '</ul>' : '<p class="small muted">All six standard fields are mapped, so every feature is available. Gaps in individual records are reported above and in the analytics page.</p>') + '</section>';
    return h;
  }
  function previewTable(parsed, ds) {
    const cols = parsed.headers.map((x, i) => i).filter(i => !ds.excluded.includes(parsed.headers[i])).slice(0, 10);
    return '<div class="tablewrap"><table><thead><tr>' + cols.map(i => '<th>' + esc(parsed.headers[i]) + '</th>').join('') + '</tr></thead><tbody>' + parsed.rows.slice(0, 8).map(r => '<tr>' + cols.map(i => '<td>' + (String(r[i]).trim() === '' ? '<span class="na">blank</span>' : esc(r[i])) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div><p class="tablenote">Showing the first ' + Math.min(8, parsed.rows.length) + ' of ' + fmt(parsed.rows.length) + ' records' + (cols.length < parsed.headers.length - ds.excluded.length ? ' and the first 10 columns' : '') + '. Excluded columns are not shown.</p>';
  }
  function aImport() {
    const dz = $('#dropzone'); if (!dz) return;
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  }
  function readFile(file) {
    if (!file) return;
    const rd = new FileReader();
    rd.onerror = () => { S.impError = 'The browser could not read this file.'; render(); };
    rd.onload = () => {
      const p = C.parseCSV(String(rd.result));
      if (p.error) { S.impError = p.message; render(); return; }
      S.impError = null;
      const mapping = C.autoMap(p.headers);
      S.upload = { name: file.name, parsed: p, mapping, cfg: { delimMode: 'auto', levelNames: [] }, ds: null };
      S.upload.ds = C.buildDataset(p, mapping, S.upload.cfg);
      S.source = 'upload'; resetViews();
      if (location.hash !== '#import') location.hash = '#import'; else render();
      toast('Imported ' + fmt(S.upload.ds.records.length) + ' records from ' + file.name);
    };
    rd.readAsText(file);
  }

  /* ---------- 03 simulator ---------- */
  const SLIDERS = [
    ['search', 'Time to search the inventory database', 'seconds per lookup', 5, 180, 5],
    ['travel', 'Travel time between storage areas', 'seconds, to reach the storage area', 10, 900, 10],
    ['incLoc', 'Extra time for an incomplete location', 'added when part of the location hierarchy is missing', 0, 900, 10],
    ['ambig', 'Extra time for an ambiguous or duplicate record', 'added once per duplicate ID and once per ambiguous location', 0, 900, 10],
    ['incDesc', 'Extra time for an incomplete item description', 'added when ID, category, size, color or condition is missing', 0, 300, 5]
  ];
  const SCENS = [
    ['fixMissing', 'Fill missing location fields', 'Records with no usable location receive a complete one.'],
    ['fixStd', 'Standardize location descriptions', 'Partial and ambiguous locations are rewritten as complete, standard locations.'],
    ['fixDup', 'Resolve duplicate item IDs', 'Duplicated IDs are made unique.'],
    ['fixDesc', 'Improve classification consistency', 'Missing ID, category, size, color or condition values are filled in.']
  ];
  function pSimulator(ds) {
    let h = head('Page 03 · Core feature', 'Item Retrieval Simulator', 'Search a record, read its location, and model what it takes to find the item.');
    h += '<div class="notice neutral"><strong>This is a simulation.</strong> The app reads recorded data. It does not observe employees. Every time shown here is built from assumptions you set, and is labeled <span class="modeled" style="margin-left:2px">Modeled</span>. It does not describe actual retrieval at Mason Gross or anywhere else.</div>';
    if (!ds) return h + noData('The simulator');
    if (!ds.present.location) h += '<div class="notice"><strong>No location field is mapped.</strong> Insufficient data to estimate retrieval for any record. You can still search records; map a location column on the Data Import page to enable the model.</div>';
    h += '<section class="section"><div class="sechead"><span class="letter">A</span><h2>Item search</h2></div><div class="btnrow" style="align-items:end;margin-bottom:14px"><div class="field" style="flex:1 1 260px"><label for="simQ">Search text (partial matches work)</label><input type="search" id="simQ" data-act="q" placeholder="e.g. a category, color or part of a location" autocomplete="off"></div><div class="field" style="flex:0 1 200px"><label for="simQF">Search in</label><select id="simQF" data-act="qf"><option value="all">All fields</option>' + C.STD.map(f => '<option value="' + f.key + '"' + (ds.present[f.key] ? '' : ' disabled') + '>' + f.label + (ds.present[f.key] ? '' : ' (not in dataset)') + '</option>').join('') + '</select></div><button class="btn quiet" data-act="clearSearch">Clear</button></div><div id="simResults"></div></section>';
    h += '<section class="section"><div class="sechead"><span class="letter">B</span><h2>Retrieval panel</h2></div><div id="simB"></div></section>';
    h += '<section class="section"><div class="sechead"><span class="letter">C · D</span><h2>Retrieval simulation and assumptions</h2></div><div class="cols two"><div><h3 style="font-size:20px;margin-bottom:10px">Simulate a retrieval request</h3><div id="simC"></div></div><div><h3 style="font-size:20px;margin-bottom:2px">Modeling assumptions</h3><p class="small muted" style="margin-bottom:4px">User-defined placeholders, not measurements. Defaults are arbitrary starting points.</p>' +
      SLIDERS.map(s => '<div class="slider"><div class="top"><label for="sl_' + s[0] + '">' + s[1] + '</label><span><input type="number" class="numin" style="width:84px;padding:3px 6px" id="nm_' + s[0] + '" data-act="assump" data-k="' + s[0] + '" min="' + s[3] + '" max="' + s[4] + '" step="' + s[5] + '" value="' + S.sim.a[s[0]] + '" aria-label="' + s[1] + ' in seconds"> <span class="small muted">s</span></span></div><input type="range" id="sl_' + s[0] + '" data-act="assump" data-k="' + s[0] + '" min="' + s[3] + '" max="' + s[4] + '" step="' + s[5] + '" value="' + S.sim.a[s[0]] + '"><div class="hint">' + s[2] + '</div></div>').join('') +
      '<div class="btnrow" style="margin-top:14px"><button class="btn sm quiet" data-act="resetAssump">Reset assumptions</button><button class="btn sm quiet" data-act="resetSim">Reset simulator</button></div></div></div></section>';
    h += '<section class="section"><div class="sechead"><span class="letter">E</span><h2>Scenario comparison</h2></div><p class="intro">Scenario A uses your records as they are. Scenario B asks what would change if the data were improved. B is computed in memory only; your uploaded records are never modified.</p><div class="cols two"><div><h3 style="font-size:20px;margin-bottom:6px">Scenario B: improved data conditions ' + hypo + '</h3><p class="small muted">Not every gap can be fixed for free. Set how many affected records get corrected; each correction would take real work in Airtable.</p>' +
      SCENS.map(s => '<div class="scen"><label class="chk"><input type="checkbox" id="sc_' + s[0] + '" data-act="scenOn" data-k="' + s[0] + '"' + (S.sim.scen[s[0]].on ? ' checked' : '') + '><span><b>' + s[1] + '</b><br><span class="small muted">' + s[2] + '</span></span></label><div class="slider" style="border:0;padding:8px 0 0 24px"><div class="top"><label for="sr_' + s[0] + '" class="small muted">Share of affected records corrected</label><output id="so_' + s[0] + '">' + S.sim.scen[s[0]].rate + '%</output></div><input type="range" id="sr_' + s[0] + '" data-act="scenRate" data-k="' + s[0] + '" min="0" max="100" step="5" value="' + S.sim.scen[s[0]].rate + '"></div></div>').join('') +
      '<div class="btnrow" style="margin-top:14px"><button class="btn sm quiet" data-act="resetScen">Reset scenario</button></div></div><div id="simE"></div></div></section>';
    h += '<section class="section"><div class="sechead"><span class="letter">F</span><h2>Simulator visualizations</h2></div><div class="grid2" id="simF"></div></section>';
    return h;
  }
  function aSimulator(ds) {
    if (!ds) return;
    $('#simQ').value = S.sim.q; $('#simQF').value = S.sim.qf;
    simResults(); simB(); simC(); simE(); simF();
  }
  function searchRecs(ds) {
    const q = S.sim.q.trim().toLowerCase(); if (!q) return ds.records;
    const keys = S.sim.qf === 'all' ? C.FKEYS.filter(k => ds.present[k]) : [S.sim.qf];
    return ds.records.filter(r => keys.some(k => ds.present[k] && r.v[k].toLowerCase().includes(q)));
  }
  function simResults() {
    const ds = getDS(); const el = $('#simResults'); if (!el) return;
    const res = searchRecs(ds); const shown = res.slice(0, 50);
    el.innerHTML = '<p class="small muted" style="margin:0 0 8px">' + (S.sim.q.trim() ? fmt(res.length) + ' matching record' + (res.length === 1 ? '' : 's') : fmt(res.length) + ' records') + (res.length > shown.length ? ', showing the first ' + shown.length : '') + '. Select a row to open its retrieval panel.</p>' +
      (res.length ? '<div class="tablewrap" style="max-height:420px;overflow-y:auto"><table><thead><tr>' + C.STD.map(f => '<th>' + (f.key === 'location' ? 'Recorded location' : f.label) + '</th>').join('') + '<th>Status</th></tr></thead><tbody>' +
        shown.map(r => '<tr class="click' + (S.sim.sel === r.i ? ' sel' : '') + '" tabindex="0" data-act="selItem" data-i="' + r.i + '">' + C.STD.map(f => '<td>' + cell(ds, r, f.key) + '</td>').join('') + '<td>' + statusPills(r, ds) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="notice neutral">No records match “' + esc(S.sim.q) + '”. Try fewer letters or search in all fields.</div>');
  }
  function complications(ds, r) {
    const out = [];
    if (!ds.present.location) out.push('No location field in this dataset');
    else if (r.locStatus === 'missing') out.push('Missing location information');
    if (r.locAmb) out.push('Ambiguous location description: “' + r.v.location + '”');
    if (r.locPartial) out.push('Incomplete location: ' + r.parts.filter(Boolean).length + ' of ' + ds.hier.depth + ' levels recorded');
    if (r.dup) out.push('Duplicate item ID: ' + r.dupCount + ' records share “' + r.v.id + '”');
    if (ds.present.id && r.s.id !== 'ok') out.push('No item ID recorded');
    const miss = r.descMissing.filter(x => x !== 'Item ID');
    if (miss.length) out.push('Incomplete item description: missing ' + miss.join(', ').toLowerCase());
    if (!r.identifiable) out.push('Item cannot be identified: no usable item ID or category');
    const n = searchRecs(ds).length;
    if (S.sim.q.trim() && n > 1) out.push('Multiple matching records: your current search returns ' + fmt(n) + ', so confirm the right one by item ID');
    return out;
  }
  function simB() {
    const ds = getDS(); const el = $('#simB'); if (!el) return;
    if (S.sim.sel == null) { el.innerHTML = '<p class="muted">No item selected. Choose a record in section A.</p>'; return; }
    const r = ds.records[S.sim.sel]; const st = C.stateOf(ds, r);
    const enough = !st.noLocField && !st.locMissing && r.identifiable;
    let loc;
    if (!ds.present.location) loc = '<p class="na">No location field in this dataset.</p>';
    else if (r.locStatus === 'missing') loc = '<p class="na">No location recorded for this item.</p>';
    else if (ds.hier.structured) loc = '<div class="loc-levels">' + ds.hier.names.map((n, i) => '<div class="loc-level"><div class="n">' + esc(n) + '</div><div class="val">' + (r.parts[i] ? esc(r.parts[i]) : '<span class="na">not recorded</span>') + '</div></div>').join('') + '</div><p class="small muted" style="margin:0">Recorded as: ' + esc(r.v.location) + '</p>';
    else loc = '<p style="font-size:17px;margin:0 0 4px"><b>' + esc(r.v.location) + '</b></p><p class="small muted">Stored as one text value and shown exactly as provided. Set an interpretation on the <a href="#import">Data Import</a> page if it has levels.</p>';
    const checks = [
      ['Location field present in dataset', ds.present.location],
      ['Location recorded for this item', ds.present.location && r.locStatus !== 'missing'],
      ['Location complete and unambiguous', ds.present.location && r.locStatus === 'complete'],
      ['Item identifiable (ID or category)', r.identifiable]
    ];
    el.innerHTML = '<div class="cols two"><div><h3 style="font-size:20px;margin-bottom:8px">Selected item</h3><div class="tablewrap"><table><tbody>' + C.STD.map(f => '<tr><td class="muted" style="width:38%">' + (f.key === 'location' ? 'Recorded location' : f.label) + '</td><td>' + cell(ds, r, f.key) + '</td></tr>').join('') + '</tbody></table></div></div><div><h3 style="font-size:20px;margin-bottom:8px">Recorded storage location</h3>' + loc +
      '<ul style="list-style:none;padding:0;margin:14px 0 0">' + checks.map(c => '<li style="padding:4px 0;font-size:14px"><span class="pill ' + (c[1] ? 'ok' : 'bad') + '" style="min-width:34px;text-align:center">' + (c[1] ? 'Yes' : 'No') + '</span> ' + c[0] + '</li>').join('') + '</ul>' +
      '<p style="margin:12px 0 0;font-weight:500">' + (enough ? 'Enough information to support a retrieval workflow.' : 'Not enough information to support a retrieval workflow.') + '</p></div></div>';
  }
  function simC() {
    const ds = getDS(); const el = $('#simC'); if (!el) return;
    if (S.sim.sel == null) { el.innerHTML = '<p class="muted">Select an item in section A, then run the simulation.</p>'; return; }
    const r = ds.records[S.sim.sel]; const st = C.stateOf(ds, r); const a = S.sim.a;
    const steps = C.breakdown(st, a); const est = C.estimate(st, a); const k = S.sim.step;
    const comp = complications(ds, r);
    let h = '<button class="btn primary" data-act="runSim">' + (k >= 0 ? 'Run again' : 'Run retrieval simulation') + '</button>' +
      '<h4 style="margin:18px 0 6px">Potential complications</h4>' + (comp.length ? '<ul class="small" style="margin:0 0 8px;padding-left:1.2em">' + comp.map(c => '<li>' + esc(c) + '</li>').join('') + '</ul>' : '<p class="small muted">None found for this record.</p>') +
      '<ol class="runsteps">' + steps.map((s, i) => '<li class="' + (k > i || (k >= 5) ? 'done' : '') + '"><div><b>' + s.name + '</b><div class="why">' + esc(s.sec == null ? (st.noLocField ? 'No location field in dataset.' : st.locMissing ? 'No location recorded for this item.' : 'Item cannot be identified.') : s.note) + '</div></div><div class="t">' + (s.sec == null ? '<span class="na">Insufficient data</span>' : s.n === 4 ? '—' : fmt(s.sec) + ' s') + '</div></li>').join('') + '</ol>';
    if (k >= 5) {
      if (est == null) h += '<div class="total"><span>Insufficient data to estimate</span></div><p class="small muted">The model needs a recorded location and an identifiable item. It will not guess.</p>';
      else {
        const base = a.search + a.travel; const parts = [];
        if (st.dup) parts.push(['duplicate item ID', a.ambig]); if (st.locAmb) parts.push(['ambiguous location', a.ambig]); if (st.locPartial) parts.push(['incomplete location', a.incLoc]); if (st.descInc) parts.push(['incomplete description', a.incDesc]);
        h += '<div class="total"><span>' + fmt(est) + ' s ' + modeled + '</span></div>' +
          '<p class="small" style="margin-top:10px">' + (parts.length ? 'A complete, standardized record would model at <b>' + fmt(base) + ' s</b>. This record adds <b>' + fmt(est - base) + ' s</b> because of its ' + parts.map(p => p[0] + ' (+' + fmt(p[1]) + ' s)').join(', ') + '. Clear data removes those extra steps; a person would no longer have to resolve or investigate them.' : 'This record has a complete, unambiguous location and a unique, complete description, so it models at the base time of <b>' + fmt(base) + ' s</b> (search plus travel).') + '</p><p class="small muted">These seconds come from the assumptions in section D. They are not measured employee performance.</p>';
      }
    }
    el.innerHTML = h;
  }
  function simScenario() {
    const ds = getDS(); const a = S.sim.a;
    const A = ds.records.map(r => C.stateOf(ds, r)); const SA = C.scenarioStats(A, a);
    const Bres = C.scenarioB(ds, S.sim.scen); const SB = C.scenarioStats(Bres.states, a);
    return { SA, SB, Bres };
  }
  function simE() {
    const ds = getDS(); const el = $('#simE'); if (!el) return;
    if (!ds.present.location) { el.innerHTML = '<div class="notice neutral">Scenario comparison needs a location field. Insufficient data to estimate.</div>'; return; }
    const { SA, SB, Bres } = simScenario(); const n = SA.n;
    const dif = (b, a, unit, inv) => { if (b == null || a == null) return '<span class="na">n/a</span>'; const d = b - a; if (Math.abs(d) < 1e-9) return '0' + (unit || ''); return (d > 0 ? '+' : '−') + fmt(Math.abs(d)) + (unit || ''); };
    const row = (l, a, b, d, bold) => '<tr><td>' + l + '</td><td class="num">' + a + '</td><td class="num">' + b + '</td><td class="num">' + d + '</td></tr>';
    const cnt = (x) => fmt(x) + ' <span class="muted small">(' + pct(x, n) + ')</span>';
    const tm = v => v == null ? '<span class="na">Insufficient data to estimate</span>' : fmt(v) + ' s';
    el.innerHTML = '<div class="tablewrap"><table><thead><tr><th>Measure (' + fmt(n) + ' records)</th><th class="num">A: Current data</th><th class="num">B: Improved ' + '</th><th class="num">Change</th></tr></thead><tbody>' +
      row('Records eligible for retrieval simulation', cnt(SA.eligible), cnt(SB.eligible), dif(SB.eligible, SA.eligible)) +
      row('Records with complete locations', cnt(SA.complete), cnt(SB.complete), dif(SB.complete, SA.complete)) +
      row('Records with ambiguous or partial locations', cnt(SA.ambiguous + SA.partial), cnt(SB.ambiguous + SB.partial), dif(SB.ambiguous + SB.partial, SA.ambiguous + SA.partial)) +
      row('Records with no location', cnt(SA.missing), cnt(SB.missing), dif(SB.missing, SA.missing)) +
      row('Modeled retrieval time, mean ' + modeled, tm(SA.mean), tm(SB.mean), dif(SB.mean, SA.mean, ' s')) +
      row('Modeled retrieval time, median ' + modeled, tm(SA.median), tm(SB.median), dif(SB.median, SA.median, ' s')) +
      row('Records requiring additional investigation', cnt(SA.invest), cnt(SB.invest), dif(SB.invest, SA.invest)) +
      '</tbody></table></div>' +
      '<div class="notice" style="margin-top:14px"><strong>Scenario B is hypothetical.</strong> Reaching it would take about <b>' + fmt(Bres.corrections) + '</b> record corrections (' + pct(Bres.corrections, n) + ' of records): ' + fmt(Bres.fixed.missing) + ' locations filled, ' + fmt(Bres.fixed.std) + ' locations standardized, ' + fmt(Bres.fixed.dup) + ' duplicate IDs resolved, ' + fmt(Bres.fixed.desc) + ' descriptions completed. That work is not priced into the modeled times. Records still needing investigation in B remain unresolved by assumption.</div>' +
      '<p class="tablenote">B averages over more records than A when filled-in locations make more records estimable, so its mean reflects a different set of records. Records with no location are excluded from both averages; they are never given an invented time.</p>' +
      '<div class="btnrow" style="margin-top:12px"><button class="btn sm" data-act="exportSim">Export simulation results (CSV)</button></div>';
  }
  function simF() {
    const ds = getDS(); const el = $('#simF'); if (!el) return;
    const a = S.sim.a;
    // workflow
    let wf;
    if (S.sim.sel == null) wf = CH.workflow(['Search inventory records', 'Identify matching item', 'Retrieve recorded location', 'Evaluate location completeness', 'Estimate retrieval'].map(n => ({ name: n, status: 'idle', label: '' })), { aria: 'Retrieval workflow, no item selected' });
    else {
      const r = ds.records[S.sim.sel]; const st = C.stateOf(ds, r); const b = C.breakdown(st, a);
      const blocked = st.noLocField || st.locMissing || !st.ident;
      const secs = x => x == null ? 'insufficient data' : fmt(x) + ' s';
      wf = CH.workflow([
        { name: 'Search inventory records', status: 'ok', label: secs(b[0].sec) },
        { name: 'Identify matching item', status: !r.identifiable ? 'block' : (st.dup || st.descInc) ? 'warn' : 'ok', label: secs(b[1].sec) },
        { name: 'Retrieve recorded location', status: blocked ? 'block' : (st.locAmb || st.locPartial) ? 'warn' : 'ok', label: secs(b[2].sec) },
        { name: 'Evaluate location completeness', status: blocked ? 'block' : r.locStatus === 'complete' ? 'ok' : 'warn', label: 'rule check' },
        { name: 'Estimate retrieval', status: blocked ? 'block' : 'ok', label: secs(b[4].sec) }
      ], { aria: 'Retrieval workflow for the selected item' });
    }
    let h = '<div style="grid-column:1/-1">' + fig('Retrieval workflow for the selected item', 'steps and modeled seconds', 'Green steps pass, outlined steps carry a complication, and dashed steps cannot be completed from the recorded data. Seconds are modeled from section D.', wf) + '</div>';
    if (ds.present.location) {
      const { SA, SB } = simScenario(); const n = SA.n;
      const segs = s => [{ label: 'Complete', value: s.complete, fill: 'var(--sage)', light: true }, { label: 'Partial', value: s.partial, fill: 'var(--taupe)', light: true }, { label: 'Ambiguous', value: s.ambiguous, fill: 'var(--olive)' }, { label: 'No location', value: s.missing, fill: 'var(--burgundy)' }];
      h += fig('Location completeness, A versus B', 'percent of records', 'Share of records by location status. Scenario B is hypothetical and depends on the correction rates you chose.',
        '<p class="small" style="margin:0 0 4px"><b>A</b> Current data</p>' + CH.stack(segs(SA), { aria: 'Scenario A location status' }) + '<p class="small" style="margin:14px 0 4px"><b>B</b> Improved data ' + hypo + '</p>' + CH.stack(segs(SB), { aria: 'Scenario B location status' }) + CH.legend(segs(SA).map((s, i) => ({ label: s.label, value: s.value, fill: s.fill })), n));
      h += fig('Modeled retrieval time, A versus B', 'seconds per record ' + '(mean and median)', 'Averages over records that have enough data to estimate. Lower means less modeled time spent searching, resolving and investigating.',
        CH.grouped([{ label: 'Mean', a: SA.mean, b: SB.mean }, { label: 'Median', a: SA.median, b: SB.median }], { unit: 's', aria: 'Mean and median modeled time' }) + '<ul class="legend"><li><span class="sw" style="background:var(--olive)"></span>Scenario A: current</li><li><span class="sw" style="background:var(--burgundy)"></span>Scenario B: improved (hypothetical)</li></ul>');
      const hist = C.histogram(SA.times, SB.times, 10);
      h += '<div style="grid-column:1/-1">' + fig('Distribution of modeled retrieval times', 'records per time bin', 'Each bar counts records whose modeled time falls in that range. Time clusters because the model adds fixed amounts for each complication. Records with no location are not shown.',
        (hist ? CH.histo(hist, { aria: 'Distribution of modeled retrieval times, scenario A and B' }) : '<p class="na">Insufficient data to estimate.</p>') + '<ul class="legend"><li><span class="sw" style="background:var(--olive)"></span>Scenario A: current (' + fmt(SA.times.length) + ' records)</li><li><span class="sw" style="background:var(--burgundy)"></span>Scenario B: improved, hypothetical (' + fmt(SB.times.length) + ' records)</li></ul>') + '</div>';
    }
    el.innerHTML = h;
  }
  function exportSim() {
    const ds = getDS(); const a = S.sim.a; const Bres = C.scenarioB(ds, S.sim.scen);
    const rows = ds.records.map((r, i) => {
      const sa = C.stateOf(ds, r), sb = Bres.states[i]; const ta = C.estimate(sa, a), tb = C.estimate(sb, a);
      return [ds.present.id ? r.raw.id : '', ds.present.category ? r.raw.category : '', ds.present.location ? r.v.location : '', ds.present.location ? r.locStatus : 'no location field', C.recIssues(ds, r).map(x => x.label).join('; '), ta == null ? 'Insufficient data to estimate' : ta, tb == null ? 'Insufficient data to estimate' : tb, a.search, a.travel, a.incLoc, a.ambig, a.incDesc];
    });
    saveCSV('retrieval-simulation-' + stamp() + '.csv', ['Item ID', 'Category', 'Location as recorded', 'Location status', 'Data issues', 'MODELED seconds, Scenario A (current data)', 'MODELED seconds, Scenario B (HYPOTHETICAL improved data)', 'Assumption: search s', 'Assumption: travel s', 'Assumption: incomplete location s', 'Assumption: ambiguous/duplicate s', 'Assumption: incomplete description s'], rows);
  }

  /* ---------- 04 analytics ---------- */
  function pAnalytics(ds) {
    let h = head('Page 04 · Core feature', 'Inventory Analytics', 'How the inventory is composed, where it is recorded, and how complete the records are.');
    if (!ds) return h + noData('The dashboard');
    const opts = f => ds.present[f] ? Object.keys(ds.labels[f]).sort((x, y) => ds.labels[f][x].localeCompare(ds.labels[f][y], undefined, { numeric: true })).map(k => '<option value="' + esc(k) + '">' + esc(ds.labels[f][k]) + '</option>').join('') : '';
    const sel = (f, label) => '<div class="field"><label for="f_' + f + '">' + label + '</label><select id="f_' + f + '" data-act="filter" data-k="' + f + '"' + (ds.present[f] ? '' : ' disabled') + '><option value="">' + (ds.present[f] ? 'All' : 'Not in dataset') + '</option>' + opts(f) + '</select></div>';
    h += '<div class="filters" role="group" aria-label="Filters">' + sel('category', 'Category') + sel('size', 'Size') + sel('color', 'Color') + sel('condition', 'Condition') + sel('location', 'Location') +
      '<div class="field"><label for="f_complete">Data completeness</label><select id="f_complete" data-act="filter" data-k="complete"><option value="all">All records</option><option value="complete">No data issues</option><option value="incomplete">Any data issue</option><option value="missingloc"' + (ds.present.location ? '' : ' disabled') + '>Missing location</option><option value="ambloc"' + (ds.present.location ? '' : ' disabled') + '>Ambiguous or partial location</option><option value="dup"' + (ds.present.id ? '' : ' disabled') + '>Duplicate item ID</option></select></div><button class="btn quiet" data-act="resetFilters">Reset filters</button></div><p class="small muted" id="anCount" style="margin:-14px 0 24px"></p><div id="anOut"></div>';
    return h;
  }
  function aAnalytics(ds) { if (!ds) return; syncFilterUI(); anOut(); }
  function syncFilterUI() { Object.keys(S.an.f).forEach(k => { const el = $('#f_' + k); if (el) el.value = S.an.f[k]; }); }
  function topN(list, n, field, f, keyAct) {
    let items = list.slice(0, n).map(x => ({ label: x.label, value: x.value, key: x.key, active: S.an.f[field] === x.key }));
    const rest = list.slice(n);
    if (rest.length) items.push({ label: 'Other (' + rest.length + ' values)', value: rest.reduce((s, x) => s + x.value, 0), key: '', fill: 'var(--taupe)' });
    return items;
  }
  function anOut() {
    const ds = getDS(); const out = $('#anOut'); if (!out) return;
    const recs = C.filterRecords(ds, S.an.f); const req = C.FKEYS.filter(f => S.an.req[f]);
    const st = C.subsetStats(ds, recs, req); const f = st.fields; const n = st.n;
    $('#anCount').textContent = 'Showing ' + fmt(n) + ' of ' + fmt(ds.records.length) + ' records' + (n === ds.records.length ? '' : ' after filters') + '. Filters update every figure below.';
    if (!n) { out.innerHTML = '<div class="notice neutral">No records match these filters. Reset them to continue.</div>'; return; }
    let h = '';
    // A
    h += '<section class="section"><div class="sechead"><span class="letter">A</span><h2>Inventory overview</h2></div><div class="metrics">' +
      metric('Total records', fmt(n), 'in current view') +
      metric('Distinct categories', f.category.present ? fmt(f.category.distinct) : '', '', !f.category.present) +
      metric('Distinct sizes', f.size.present ? fmt(f.size.distinct) : '', '', !f.size.present) +
      metric('Distinct colors', f.color.present ? fmt(f.color.distinct) : '', '', !f.color.present) +
      metric('Distinct locations', f.location.present ? fmt(f.location.distinct) : '', 'as recorded', !f.location.present) +
      metric('Records with complete location', ds.present.location ? pct(st.loc.complete, n) : '', ds.present.location ? fmt(st.loc.complete) + ' of ' + fmt(n) : '', !ds.present.location) +
      metric('Records missing a value in a required field', st.completeAll == null ? '' : pct(n - st.completeAll, n), st.completeAll == null ? '' : fmt(n - st.completeAll) + ' of ' + fmt(n) + ' (fields chosen in D)', st.completeAll == null) + '</div></section>';
    // B
    const dist = k => C.distribution(ds, recs, k);
    const comp = (k, title, kind) => {
      if (!ds.present[k]) return '<div class="panel"><h4>' + title + '</h4><p class="na" style="margin-top:8px">' + NA + '</p></div>';
      const d = dist(k); const all = S.an.showAll[k]; const limit = all ? 999 : 12;
      const items = k === 'size' || k === 'condition' ? d.list.map(x => ({ label: x.label, value: x.value, key: x.key, active: S.an.f[k] === x.key })) : topN(d.list, limit, k);
      const more = d.list.length > 12 && k !== 'size' && k !== 'condition';
      const body = !items.length ? '<p class="na">No usable values in this view.</p>' : kind === 'v' ? CH.vbar(items, { field: k, unit: 'records', aria: title }) : CH.hbar(items, { field: k, unit: 'records', aria: title });
      return fig(title, 'number of records', (d.missing ? fmt(d.missing) + ' record' + (d.missing === 1 ? ' has' : 's have') + ' no usable ' + C.LABEL[k].toLowerCase() + ' and are not drawn. ' : '') + 'Values differing only in capitalization or spacing are grouped. Select a bar to filter the page to it.' + (more ? ' <button class="btn sm quiet" data-act="toggleAll" data-k="' + k + '">' + (all ? 'Show top 12' : 'Show all ' + d.list.length) + '</button>' : ''), body);
    };
    h += '<section class="section"><div class="sechead"><span class="letter">B</span><h2>Inventory composition</h2></div><div class="grid2">' + comp('category', 'Inventory by category', 'h') + comp('size', 'Inventory by size', 'v') + comp('color', 'Inventory by color', 'h') + comp('condition', 'Inventory by condition', 'v') + '</div></section>';
    // C
    h += '<section class="section"><div class="sechead"><span class="letter">C</span><h2>Location analytics</h2></div>';
    if (!ds.present.location) h += '<div class="panel"><p class="na">' + NA + '</p></div>';
    else {
      const lvl = ds.hier.structured ? S.an.level : 0;
      const lc = C.locationCounts(ds, recs, lvl);
      const placed = lc.list.reduce((s, x) => s + x.n, 0);
      h += (ds.hier.structured ? '<div class="field" style="max-width:300px;margin-bottom:14px"><label for="anLevel">Analyze at level</label><select id="anLevel" data-act="level"><option value="0">Full location</option>' + ds.hier.names.map((nm, i) => '<option value="' + (i + 1) + '"' + (lvl === i + 1 ? ' selected' : '') + '>Up to ' + esc(nm) + ' (level ' + (i + 1) + ')</option>').join('') + '</select></div>' : '<div class="notice neutral"><strong>No location hierarchy detected.</strong> Values are analyzed exactly as recorded and nothing is inferred. If your locations do have levels, set the separator on the Data Import page.</div>') +
        '<div class="metrics" style="margin-bottom:22px">' + metric('Distinct locations', fmt(lc.list.length), lvl ? 'at this level' : 'as recorded') + metric('Records placed', fmt(placed), pct(placed, n)) + metric('Without a usable location', fmt(lc.unplaced), pct(lc.unplaced, n) + (lvl ? ' (missing, or too incomplete for this level)' : '')) + metric('Largest location', lc.list.length ? fmt(lc.list[0].n) : '—', lc.list.length ? esc(lc.list[0].label) : '') + '</div><div class="grid2">';
      const topItems = lc.list.slice(0, 12).map(x => ({ label: x.label, value: x.n, key: x.key, active: lvl === 0 && S.an.f.location === x.key }));
      h += (lc.list.length ? fig('Locations holding the most records', 'number of records', 'The ' + Math.min(12, lc.list.length) + ' largest of ' + lc.list.length + ' locations at this level' + (lvl === 0 ? '. Select a bar to filter.' : '. Filtering by a coarser level is not offered.'), CH.hbar(topItems, { labelW: 230, field: lvl === 0 ? 'location' : null, unit: 'records', aria: 'Locations with the most records' })) : '<p class="na">No placed records at this level.</p>');
      const low = lc.list.slice().sort((a, b) => a.n - b.n || a.label.localeCompare(b.label)).slice(0, 10);
      h += '<div><h4 style="margin-bottom:8px">Locations with relatively few records</h4><div class="tablewrap"><table><thead><tr><th>Location</th><th class="num">Records</th></tr></thead><tbody>' + low.map(x => '<tr><td>' + esc(x.label) + '</td><td class="num">' + fmt(x.n) + '</td></tr>').join('') + '</tbody></table></div><p class="tablenote">The ten smallest. A low count can be legitimate, or a typo that split one location in two; check before drawing conclusions.</p></div></div>';
    }
    h += '</section>';
    // D data quality
    const dqRows = C.ISSUES.map(i => {
      if (!C.issueAvailable(ds, i)) return { i, na: true };
      const cnt = recs.filter(i.test).length; return { i, cnt };
    });
    const fieldBars = C.FKEYS.filter(k => ds.present[k]).map(k => ({ label: C.LABEL[k], value: Math.round(1000 * f[k].usable / n) / 10, key: k, fill: 'var(--olive)' }));
    h += '<section class="section"><div class="sechead"><span class="letter">D</span><h2>Data quality</h2></div>' +
      '<div class="cols two"><div><div class="metrics" style="grid-template-columns:1fr;border-bottom:0"><div class="metric" style="border:0"><div class="k">Data completeness score</div>' + (st.completeAll == null ? '<div class="v na">Choose at least one required field.</div>' : '<div class="v">' + pct(st.completeAll, n) + '</div><div class="s">' + fmt(st.completeAll) + ' of ' + fmt(n) + ' records</div>') + '</div></div>' +
      '<p class="small"><b>How it is calculated.</b> Score = records where every required field holds a usable value ÷ records in the current view. Blank cells and placeholders such as N/A count as missing. Capitalization or spelling inconsistencies do not lower the score; they are reported separately. Required fields:</p><div class="btnrow" style="gap:6px 16px">' + C.FKEYS.map(k => '<label class="chk small"><input type="checkbox" data-act="req" data-k="' + k + '"' + (S.an.req[k] ? ' checked' : '') + (ds.present[k] ? '' : ' disabled') + '>' + C.LABEL[k] + (ds.present[k] ? '' : ' <span class="muted">(not in dataset)</span>') + '</label>').join('') + '</div></div>' +
      '<div>' + fig('Share of records with a usable value, by field', 'percent of records in view', 'Each bar is the percentage of records with a usable value in that field. Fields absent from the dataset are not shown.', CH.hbar(fieldBars, { unit: '%', labelW: 110, max: 100, aria: 'Field completeness' })) + '</div></div>' +
      '<h4 style="margin:26px 0 8px">Issues in the current view</h4><div class="tablewrap"><table><thead><tr><th>Issue</th><th class="num">Records</th><th class="num">Share</th><th></th></tr></thead><tbody>' +
      dqRows.map(x => x.na ? '<tr><td>' + esc(x.i.label) + '</td><td colspan="2"><span class="na">' + (x.i.needsHier ? 'No location hierarchy detected' : 'Field not in dataset') + '</span></td><td></td></tr>' : '<tr><td>' + esc(x.i.label) + '</td><td class="num">' + fmt(x.cnt) + '</td><td class="num">' + pct(x.cnt, n) + '</td><td class="num">' + (x.cnt ? '<button class="btn sm quiet" data-act="inspect" data-k="' + x.i.code + '">Inspect records</button>' : '<span class="pill ok">Clear</span>') + '</td></tr>').join('') + '</tbody></table></div>';
    if (ds.variants.length) h += '<p class="tablenote">Inconsistent formatting groups, e.g. ' + ds.variants.slice(0, 4).map(v => esc(C.LABEL[v.field]) + ': ' + v.spellings.map(s => '“' + esc(s.value) + '” ×' + s.count).join(', ')).join(' · ') + (ds.variants.length > 4 ? ' · and ' + (ds.variants.length - 4) + ' more' : '') + '.</p>';
    if (S.an.inspect) h += inspectHTML(ds, recs);
    h += '</section>';
    // E insights
    const ins = C.insights(ds, recs, st);
    h += '<section class="section"><div class="sechead"><span class="letter">E</span><h2>Operational insights</h2></div><p class="intro">Each statement below is generated only when the loaded records support it, and is shown with the figure behind it. Thresholds: missing location 5% or more; top three locations at least half of placed records; one category at least 30%; any duplicate ID or ambiguous location; a field 10% or more missing.</p>' +
      (ins.length ? ins.map(x => '<div class="insight"><div><p>' + esc(x.text) + '</p><div class="m">Supporting figure: ' + esc(x.metric) + '</div></div>' + (x.issue && C.issueMap[x.issue.replace('miss_location', 'miss_location')] ? '<button class="btn sm quiet" data-act="inspect" data-k="' + x.issue + '">Inspect records</button>' : '') + '</div>').join('') : '<p class="muted">No insight passed its threshold in this view, so none is shown.</p>') + '</section>';
    // G exports
    h += '<section class="section"><div class="sechead"><span class="letter">G</span><h2>Exportable findings</h2></div><div class="btnrow"><button class="btn" data-act="exportRecords">Filtered records (CSV)</button><button class="btn" data-act="exportDQ">Data-quality report (CSV)</button><button class="btn" data-act="exportSummary">Analytics summary (CSV)</button><button class="btn" data-act="exportSim">Retrieval simulation results (CSV)</button><button class="btn quiet" data-act="toggleReport">' + (S.an.report ? 'Hide' : 'Show') + ' printable report</button></div><p class="tablenote">Exports contain only the mapped inventory fields. Excluded private columns are never exported. Spreadsheet formulas in cells are neutralized.</p>' + (S.an.report ? reportHTML(ds, recs, st, ins) : '') + '</section>';
    out.innerHTML = h;
  }
  function inspectHTML(ds, recs) {
    const iss = C.issueMap[S.an.inspect]; if (!iss) return '';
    const rows = recs.filter(iss.test); const shown = rows.slice(0, 100);
    return '<div class="panel" style="margin-top:22px"><div class="btnrow" style="justify-content:space-between"><h4>' + esc(iss.label) + ': ' + fmt(rows.length) + ' record' + (rows.length === 1 ? '' : 's') + '</h4><div class="btnrow"><button class="btn sm" data-act="exportIssue">Export these records (CSV)</button><button class="btn sm quiet" data-act="closeInspect">Close</button></div></div><div class="tablewrap" style="margin-top:10px;max-height:380px;overflow-y:auto"><table><thead><tr>' + C.STD.map(f => '<th>' + f.label + '</th>').join('') + '<th>What to check</th></tr></thead><tbody>' + shown.map(r => '<tr>' + C.STD.map(f => '<td>' + cell(ds, r, f.key) + '</td>').join('') + '<td class="small">' + esc(whatToCheck(ds, r, iss)) + '</td></tr>').join('') + '</tbody></table></div><p class="tablenote">' + (rows.length > shown.length ? 'Showing the first 100 of ' + fmt(rows.length) + '. The export contains all of them. ' : '') + 'Fix these in Airtable, then re-export; this app does not edit records.</p></div>';
  }
  function whatToCheck(ds, r, iss) {
    switch (iss.code) {
      case 'dup_id': return 'ID “' + r.v.id + '” appears on ' + r.dupCount + ' records';
      case 'inconsistent': return C.GROUPED.filter(f => r.inc[f]).map(f => C.LABEL[f] + ' “' + r.raw[f].trim() + '” vs “' + ds.labels[f][r.k[f]] + '”').join('; ');
      case 'loc_amb': return 'Location text “' + r.v.location + '” is unclear';
      case 'loc_partial': return 'Only ' + r.parts.filter(Boolean).length + ' of ' + ds.hier.depth + ' location levels recorded';
      default: return iss.field ? C.LABEL[iss.field] + (r.s[iss.field] === 'placeholder' ? ' holds placeholder “' + r.v[iss.field] + '”' : ' is blank') : '';
    }
  }
  function reportHTML(ds, recs, st, ins) {
    const f = st.fields;
    return '<div class="panel" style="margin-top:18px" id="report"><h3 style="margin-bottom:4px">Inventory analytics summary</h3><p class="small muted">' + (S.source === 'demo' ? DEMO_LABEL + '. ' : 'Source: uploaded file “' + esc(S.upload.name) + '”. ') + 'Generated ' + stamp() + '. ' + fmt(st.n) + ' of ' + fmt(ds.records.length) + ' records in view.</p>' +
      '<div class="tablewrap"><table><tbody>' + [['Distinct categories', f.category.present ? f.category.distinct : NA], ['Distinct sizes', f.size.present ? f.size.distinct : NA], ['Distinct colors', f.color.present ? f.color.distinct : NA], ['Distinct locations', f.location.present ? f.location.distinct : NA], ['Records with complete location', ds.present.location ? fmt(st.loc.complete) + ' (' + pct(st.loc.complete, st.n) + ')' : NA], ['Data completeness score', st.completeAll == null ? NA : pct(st.completeAll, st.n) + ' (required: ' + st.requiredUsed.map(k => C.LABEL[k]).join(', ') + ')'], ['Duplicate-ID records', ds.present.id ? fmt(st.dupRecs) : NA]].map(r => '<tr><td>' + r[0] + '</td><td class="num">' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table></div>' +
      '<h4 style="margin:14px 0 6px">Insights</h4>' + (ins.length ? '<ul class="small">' + ins.map(x => '<li>' + esc(x.text) + ' <span class="muted">(' + esc(x.metric) + ')</span></li>').join('') + '</ul>' : '<p class="small muted">None passed threshold.</p>') +
      '<p class="small muted">Counts describe the loaded records only. Any retrieval times elsewhere in this project are modeled from user-set assumptions, not observed.</p><div class="btnrow nocopy"><button class="btn sm" data-act="printReport">Print or save as PDF</button></div></div>';
  }
  function exportRecords() {
    const ds = getDS(); const recs = C.filterRecords(ds, S.an.f); const fs = C.FKEYS.filter(k => ds.present[k]);
    saveCSV('filtered-inventory-' + stamp() + '.csv', fs.map(k => C.LABEL[k]).concat(['Location status', 'Data issues']), recs.map(r => fs.map(k => r.raw[k]).concat([ds.present.location ? r.locStatus : '', C.recIssues(ds, r).map(x => x.label).join('; ')])));
  }
  function exportIssue() {
    const ds = getDS(); const iss = C.issueMap[S.an.inspect]; const recs = C.filterRecords(ds, S.an.f).filter(iss.test); const fs = C.FKEYS.filter(k => ds.present[k]);
    saveCSV('issue-' + iss.code + '-' + stamp() + '.csv', fs.map(k => C.LABEL[k]).concat(['What to check']), recs.map(r => fs.map(k => r.raw[k]).concat([whatToCheck(ds, r, iss)])));
  }
  function exportDQ() {
    const ds = getDS(); const recs = C.filterRecords(ds, S.an.f); const st = C.subsetStats(ds, recs, C.FKEYS.filter(f => S.an.req[f])); const rows = [];
    C.ISSUES.forEach(i => { if (!C.issueAvailable(ds, i)) rows.push([i.label, 'Field not in dataset', '', '']); else { const c = recs.filter(i.test).length; rows.push([i.label, 'Evaluated', c, st.n ? (100 * c / st.n).toFixed(1) + '%' : '']); } });
    rows.push(['Completeness score (required: ' + st.requiredUsed.map(k => C.LABEL[k]).join('; ') + ')', 'Records with every required field usable ÷ records in view', st.completeAll == null ? '' : st.completeAll, st.completeAll == null || !st.n ? '' : (100 * st.completeAll / st.n).toFixed(1) + '%']);
    ds.variants.forEach(v => rows.push(['Variant group: ' + C.LABEL[v.field], v.spellings.map(s => s.value + ' x' + s.count).join(' | '), '', '']));
    saveCSV('data-quality-report-' + stamp() + '.csv', ['Issue', 'Status or detail', 'Records affected', 'Share of records in view'], rows);
  }
  function exportSummary() {
    const ds = getDS(); const recs = C.filterRecords(ds, S.an.f); const st = C.subsetStats(ds, recs, C.FKEYS.filter(f => S.an.req[f])); const rows = [];
    rows.push(['Overview', 'Records in view', st.n], ['Overview', 'Records in dataset', ds.records.length]);
    C.FKEYS.forEach(k => rows.push(['Overview', 'Distinct ' + C.LABEL[k].toLowerCase() + ' values', st.fields[k].present ? st.fields[k].distinct : 'Not available in imported dataset']));
    ['category', 'size', 'color', 'condition'].forEach(k => { if (ds.present[k]) C.distribution(ds, recs, k).list.forEach(x => rows.push(['By ' + C.LABEL[k].toLowerCase(), x.label, x.value])); });
    if (ds.present.location) C.locationCounts(ds, recs, 0).list.forEach(x => rows.push(['By location', x.label, x.n]));
    rows.push(['Data quality', 'Completeness score (%)', st.completeAll == null ? '' : (100 * st.completeAll / st.n).toFixed(1)]);
    saveCSV('analytics-summary-' + stamp() + '.csv', ['Section', 'Measure', 'Value'], rows);
  }

  /* ---------- 05 research ---------- */
  function pResearch(ds) { return window.Research.render(ds, { S, C, fmt, pct, esc, simScenario: ds && ds.present.location ? simScenario : null, DEMO_LABEL, head }); }

  /* ---------- events ---------- */
  function setFilter(k, v) { S.an.f[k] = v; syncFilterUI(); anOut(); }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act; const ds = getDS();
    switch (act) {
      case 'useDemo': useDemo(); render(); break;
      case 'useUpload': useUpload(); render(); break;
      case 'unload': unload(); render(); break;
      case 'selItem': S.sim.sel = +t.dataset.i; S.sim.step = -1; clearInterval(S.sim.timer); simResults(); simB(); simC(); simF(); break;
      case 'clearSearch': S.sim.q = ''; S.sim.qf = 'all'; $('#simQ').value = ''; $('#simQF').value = 'all'; simResults(); simC(); break;
      case 'runSim': runSim(); break;
      case 'resetAssump': S.sim.a = clone(C.DEFAULT_ASSUMP); SLIDERS.forEach(s => { $('#sl_' + s[0]).value = S.sim.a[s[0]]; $('#nm_' + s[0]).value = S.sim.a[s[0]]; }); simC(); simE(); simF(); break;
      case 'resetScen': S.sim.scen = clone(C.DEFAULT_SCEN); SCENS.forEach(s => { $('#sc_' + s[0]).checked = S.sim.scen[s[0]].on; $('#sr_' + s[0]).value = S.sim.scen[s[0]].rate; $('#so_' + s[0]).textContent = S.sim.scen[s[0]].rate + '%'; }); simE(); simF(); break;
      case 'resetSim': clearInterval(S.sim.timer); S.sim.sel = null; S.sim.step = -1; S.sim.q = ''; S.sim.qf = 'all'; S.sim.a = clone(C.DEFAULT_ASSUMP); S.sim.scen = clone(C.DEFAULT_SCEN); render(); break;
      case 'exportSim': exportSim(); break;
      case 'chartFilter': if (t.dataset.key !== '') setFilter(t.dataset.field, S.an.f[t.dataset.field] === t.dataset.key ? '' : t.dataset.key); break;
      case 'resetFilters': S.an.f = { category: '', size: '', color: '', condition: '', location: '', complete: 'all' }; S.an.level = 0; syncFilterUI(); anOut(); break;
      case 'toggleAll': S.an.showAll[t.dataset.k] = !S.an.showAll[t.dataset.k]; anOut(); break;
      case 'inspect': S.an.inspect = t.dataset.k; anOut(); setTimeout(() => { const p = $('#anOut .panel'); const ps = $$('#anOut .panel'); const last = ps.find(x => x.querySelector('[data-act="closeInspect"]')); if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 30); break;
      case 'closeInspect': S.an.inspect = null; anOut(); break;
      case 'exportRecords': exportRecords(); break;
      case 'exportIssue': exportIssue(); break;
      case 'exportDQ': exportDQ(); break;
      case 'exportSummary': exportSummary(); break;
      case 'toggleReport': S.an.report = !S.an.report; anOut(); break;
      case 'printReport': try { window.print(); } catch (x) { toast('Use your browser’s Print command (Ctrl or Cmd + P) to print or save as PDF.'); } break;
      case 'lvlPreset': { const names = ['Building', 'Room', 'Rack', 'Section']; ds.hier.names = ds.hier.names.map((x, i) => names[i] || x); curU().cfg.levelNames = ds.hier.names.slice(); render(); break; }
    }
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-act="selItem"],[data-act="chartFilter"]')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('input', e => {
    const t = e.target; const act = t.dataset && t.dataset.act; if (!act) return;
    if (act === 'q') { S.sim.q = t.value; S.sim.sel = S.sim.sel; simResults(); simC(); }
    else if (act === 'assump') {
      const k = t.dataset.k; let v = parseFloat(t.value); if (!isFinite(v)) return;
      const lim = SLIDERS.find(s => s[0] === k); v = Math.max(lim[3], Math.min(lim[4], v)); S.sim.a[k] = v;
      if (t.type === 'range') $('#nm_' + k).value = v; else $('#sl_' + k).value = v;
      simC(); simE(); simF();
    } else if (act === 'scenRate') { const k = t.dataset.k; S.sim.scen[k].rate = +t.value; $('#so_' + k).textContent = t.value + '%'; simE(); simF(); }
    else if (act === 'lvl') { const ds = getDS(); ds.hier.names[+t.dataset.i] = t.value.trim() || ('Level ' + (+t.dataset.i + 1)); curU().cfg.levelNames = ds.hier.names.slice(); }
  });
  document.addEventListener('change', e => {
    const t = e.target; const act = t.dataset && t.dataset.act;
    if (t.id === 'file') { S.impError = null; readFile(t.files && t.files[0]); return; }
    if (!act) return;
    if (act === 'qf') { S.sim.qf = t.value; simResults(); simC(); }
    else if (act === 'scenOn') { S.sim.scen[t.dataset.k].on = t.checked; simE(); simF(); }
    else if (act === 'filter') { S.an.f[t.dataset.k] = t.value; anOut(); }
    else if (act === 'level') { S.an.level = +t.value; anOut(); }
    else if (act === 'req') { S.an.req[t.dataset.k] = t.checked; anOut(); }
    else if (act === 'map') { S.upload.mapping[t.dataset.k] = t.value; rebuildCur(); render(); }
    else if (act === 'delim') { const u = curU(); u.cfg.delimMode = t.value; u.cfg.levelNames = []; rebuildCur(); render(); }
  });
  function runSim() {
    if (S.sim.sel == null) return; clearInterval(S.sim.timer);
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { S.sim.step = 5; simC(); simF(); return; }
    S.sim.step = 0; simC();
    S.sim.timer = setInterval(() => { S.sim.step++; simC(); if (S.sim.step >= 5) clearInterval(S.sim.timer); }, 420);
  }
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) { S.impError = null; readFile(f); } });
useDemo();
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  document.addEventListener('DOMContentLoaded', render);
  if (document.readyState !== 'loading') render();
})();