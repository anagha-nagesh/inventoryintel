/* Costume Inventory Intelligence Lab: data core.
   Pure functions only (no DOM). Loaded by the page and by the node test script. */
(function (root) {
  'use strict';

  /* ---------- field definitions ---------- */
  const STD = [
    { key: 'id', label: 'Item ID', aliases: ['itemid', 'recordid', 'sku', 'inventoryid', 'id', 'itemnumber', 'itemno', 'assetid', 'tagnumber', 'costumeid', 'pieceid', 'piecenumber'] },
    { key: 'category', label: 'Category', aliases: ['category', 'itemtype', 'classification', 'itemcategory', 'garmenttype', 'costumetype', 'type'] },
    { key: 'size', label: 'Size', aliases: ['size', 'garmentsize', 'itemsize'] },
    { key: 'color', label: 'Color', aliases: ['color', 'colour', 'primarycolor', 'primarycolour'] },
    { key: 'condition', label: 'Condition', aliases: ['condition', 'itemcondition'] },
    { key: 'location', label: 'Location', aliases: ['location', 'storagelocation', 'racklocation', 'storagearea', 'locationcode', 'shelflocation'] }
  ];
  const PARTS = [
    { key: 'p1', label: 'Building', aliases: ['building', 'bldg'] },
    { key: 'p2', label: 'Room', aliases: ['room', 'roomnumber'] },
    { key: 'p3', label: 'Rack', aliases: ['rack', 'racknumber', 'rackid'] },
    { key: 'p4', label: 'Section', aliases: ['section', 'shelf', 'bin', 'shelfnumber'] }
  ];
  const FKEYS = STD.map(f => f.key);
  const LABEL = {}; STD.concat(PARTS).forEach(f => { LABEL[f.key] = f.label; });
  const GROUPED = ['category', 'size', 'color', 'condition', 'location'];
  const DESC_FIELDS = ['id', 'category', 'size', 'color', 'condition'];

  const PLACEHOLDERS = new Set(['n/a', 'na', 'none', 'null', 'tbd', 'tba', 'unknown', '?', '??', '-', '--', 'undefined', 'nan', 'not sure', 'unsure', 'missing']);
  const AMBIG_RE = /\?|\b(misc|miscellaneous|various|somewhere|unsorted|tbd|unknown|check|maybe|approx|approximately|around|near|multiple|other|elsewhere|unclear|see)\b|\bor\b/i;
  const SENSITIVE_RE = /(performer|actor|actress|\bcast\b|borrow|renter|rented\s*(to|by)|checked[\s_-]*out|check[\s_-]*out|assigned|contact|e-?mail|phone|student|(first|last|full|person|user|customer|staff|employee|designer|director)[\s_-]*name|\bnotes?\b|comment|remark|measurement|address|\bssn\b|\bdob\b|birth)/i;

  /* ---------- small helpers ---------- */
  const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const isPlaceholder = s => PLACEHOLDERS.has(s.toLowerCase());
  const usable = s => s !== '' && !isPlaceholder(s);
  const normH = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const keyOf = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

  /* ---------- CSV parsing ---------- */
  function parseCSV(text) {
    if (typeof text !== 'string') return { error: 'invalid', message: 'The file could not be read as text.' };
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (!text.trim()) return { error: 'empty', message: 'The file is empty. Export a grid view from Airtable as CSV and try again.' };
    if (text.indexOf('\u0000') !== -1) return { error: 'binary', message: 'This does not look like a CSV text file. Export from Airtable with "Download CSV" and try again.' };

    // delimiter: count candidates in the first line, outside quotes
    let q = false, counts = { ',': 0, ';': 0, '\t': 0 };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') q = !q;
      else if (!q && (c === '\n' || c === '\r')) break;
      else if (!q && counts[c] !== undefined) counts[c]++;
    }
    let d = ',';
    if (counts[';'] > counts[d]) d = ';';
    if (counts['\t'] > counts[d]) d = '\t';

    const rows = []; let row = [], field = '', inQ = false;
    const n = text.length;
    for (let i = 0; i < n; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"' && field === '') inQ = true;
      else if (c === d) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); field = ''; rows.push(row); row = []; }
      else field += c;
    }
    const unterminated = inQ;
    if (field !== '' || row.length) { row.push(field); rows.push(row); }

    const nonEmpty = rows.filter(r => r.some(c => String(c).trim() !== ''));
    const skippedEmpty = rows.length - nonEmpty.length;
    if (!nonEmpty.length) return { error: 'empty', message: 'The file has no readable rows.' };
    const hdrRaw = nonEmpty[0];
    const seen = {};
    const headers = hdrRaw.map((h, i) => {
      let name = clean(h) || ('Column ' + (i + 1));
      if (seen[name]) { seen[name]++; name = name + ' (' + seen[name] + ')'; } else seen[name] = 1;
      return name;
    });
    const body = nonEmpty.slice(1);
    if (!body.length) return { error: 'noRows', message: 'The file has column headers but no records.', headers };
    if (headers.length < 2 && body.length > 0 && String(hdrRaw[0]).length > 120) return { error: 'invalid', message: 'The first row does not look like a header row. Check that the file is a CSV export.' };
    let ragged = 0;
    const data = body.map(r => {
      if (r.length !== headers.length) ragged++;
      const out = new Array(headers.length);
      for (let i = 0; i < headers.length; i++) out[i] = r[i] == null ? '' : r[i];
      return out;
    });
    return { headers, rows: data, delimiter: d, skippedEmpty, ragged, unterminated };
  }

  /* ---------- column mapping ---------- */
  function excludedHeaders(headers) { return headers.filter(h => SENSITIVE_RE.test(h)); }

  function autoMap(headers) {
    const excluded = new Set(excludedHeaders(headers));
    const map = {}; const used = new Set();
    const all = STD.concat(PARTS);
    all.forEach(f => { map[f.key] = ''; });
    for (const f of all) for (const al of f.aliases) {
      const h = headers.find(h => !used.has(h) && !excluded.has(h) && normH(h) === al);
      if (h) { map[f.key] = h; used.add(h); break; }
    }
    for (const f of STD) if (!map[f.key]) for (const al of f.aliases) {
      if (al.length < 5) continue;
      const h = headers.find(h => !used.has(h) && !excluded.has(h) && normH(h).includes(al));
      if (h) { map[f.key] = h; used.add(h); break; }
    }
    return map;
  }

  /* ---------- location parsing ---------- */
  const DELIMS = ['→', '>', '|', '::', '/', '–', '-', ',', ';'];
  function splitLoc(v, delim) { return v.split(delim).map(clean).filter(Boolean); }
  function detectDelimiter(values) {
    if (values.length < 3) return null;
    for (const dl of DELIMS) {
      let multi = 0;
      for (const v of values) if (splitLoc(v, dl).length >= 2) multi++;
      if (multi / values.length >= 0.6) return dl;
    }
    return null;
  }
  const mode = arr => { const m = {}; let best = null, bc = 0; arr.forEach(x => { m[x] = (m[x] || 0) + 1; if (m[x] > bc) { bc = m[x]; best = x; } }); return best; };

  /* ---------- dataset construction ---------- */
  function buildDataset(parsed, mapping, cfg) {
    cfg = cfg || {};
    const H = parsed.headers;
    const idx = {};
    STD.concat(PARTS).forEach(f => { idx[f.key] = mapping[f.key] ? H.indexOf(mapping[f.key]) : -1; });
    const partCols = PARTS.filter(p => idx[p.key] >= 0);
    const present = {};
    STD.forEach(f => { present[f.key] = idx[f.key] >= 0; });
    const locMode = present.location ? 'single' : (partCols.length ? 'parts' : 'none');
    present.location = locMode !== 'none';

    const recs = parsed.rows.map((row, i) => {
      const r = { i, v: {}, s: {}, raw: {}, k: {}, inc: {}, parts: [], flags: [] };
      STD.forEach(f => {
        if (f.key === 'location' && locMode !== 'single') return;
        if (idx[f.key] < 0) { r.v[f.key] = ''; r.s[f.key] = 'absent'; r.raw[f.key] = ''; return; }
        const raw = String(row[idx[f.key]] == null ? '' : row[idx[f.key]]);
        const v = clean(raw);
        r.raw[f.key] = raw; r.v[f.key] = v;
        r.s[f.key] = v === '' ? 'blank' : isPlaceholder(v) ? 'placeholder' : 'ok';
      });
      if (locMode === 'parts') {
        r.parts = partCols.map(p => { const c = clean(row[idx[p.key]]); return usable(c) ? c : ''; });
        const joined = r.parts.filter(Boolean).join(' → ');
        r.raw.location = joined; r.v.location = joined;
        r.s.location = joined === '' ? 'blank' : 'ok';
      } else if (locMode === 'none') {
        r.v.location = ''; r.s.location = 'absent'; r.raw.location = '';
      }
      return r;
    });

    // location hierarchy
    const hier = { structured: false, mode: locMode, delimiter: null, depth: 1, names: [], delimMode: cfg.delimMode || 'auto', detected: null };
    if (locMode === 'single') {
      const vals = recs.filter(r => r.s.location === 'ok').map(r => r.v.location);
      hier.detected = detectDelimiter(vals);
      let dl = null;
      if (hier.delimMode === 'auto') dl = hier.detected;
      else if (hier.delimMode !== 'none') dl = hier.delimMode;
      if (dl) {
        const counts = vals.map(v => splitLoc(v, dl).length);
        const depth = mode(counts);
        if (depth >= 2) { hier.structured = true; hier.delimiter = dl; hier.depth = depth; }
      }
      if (hier.structured) recs.forEach(r => { r.parts = r.s.location === 'ok' ? splitLoc(r.v.location, hier.delimiter) : []; });
    } else if (locMode === 'parts') {
      hier.structured = partCols.length >= 2; hier.depth = partCols.length;
      hier.names = partCols.map(p => p.label);
    }
    if (hier.structured && locMode === 'single') {
      hier.names = Array.from({ length: hier.depth }, (_, i) => (cfg.levelNames && cfg.levelNames[i]) || ('Level ' + (i + 1)));
    }

    // per-record location status and derived flags
    recs.forEach(r => {
      r.locAmb = false; r.locPartial = false;
      if (!present.location) { r.locStatus = 'absent'; return; }
      if (r.s.location !== 'ok') { r.locStatus = 'missing'; return; }
      r.locAmb = AMBIG_RE.test(r.v.location);
      if (hier.structured) {
        const filled = r.parts.filter(Boolean).length;
        r.locPartial = !r.locAmb && filled > 0 && filled < hier.depth;
      }
      r.locStatus = r.locAmb ? 'ambiguous' : r.locPartial ? 'partial' : 'complete';
    });

    // duplicate IDs
    const idCount = {};
    if (present.id) recs.forEach(r => { if (r.s.id === 'ok') { const k = r.v.id.toLowerCase(); idCount[k] = (idCount[k] || 0) + 1; } });
    recs.forEach(r => {
      r.dup = present.id && r.s.id === 'ok' && idCount[r.v.id.toLowerCase()] > 1;
      r.dupCount = r.dup ? idCount[r.v.id.toLowerCase()] : 0;
    });
    const dupGroups = Object.keys(idCount).filter(k => idCount[k] > 1).length;

    // description completeness
    const descPresent = DESC_FIELDS.filter(f => present[f]);
    recs.forEach(r => {
      r.descMissing = descPresent.filter(f => r.s[f] !== 'ok').map(f => LABEL[f]);
      r.descInc = r.descMissing.length > 0;
      r.identifiable = (present.id && r.s.id === 'ok') || (present.category && r.s.category === 'ok');
    });

    // value normalisation and variant detection
    const variants = []; const labels = {};
    GROUPED.forEach(f => {
      labels[f] = {};
      if (!present[f]) return;
      const g = {};
      recs.forEach(r => {
        if (r.s[f] !== 'ok') { r.k[f] = ''; return; }
        const sp = r.v[f]; const k = keyOf(sp) || sp.toLowerCase();
        r.k[f] = k;
        (g[k] = g[k] || {})[sp] = (g[k][sp] || 0) + 1;
      });
      Object.keys(g).forEach(k => {
        const sp = Object.keys(g[k]).sort((a, b) => g[k][b] - g[k][a] || a.localeCompare(b));
        labels[f][k] = sp[0];
        if (sp.length > 1) variants.push({ field: f, key: k, canonical: sp[0], spellings: sp.map(s => ({ value: s, count: g[k][s] })) });
      });
      recs.forEach(r => {
        if (r.s[f] !== 'ok') return;
        const canon = labels[f][r.k[f]];
        r.inc[f] = r.v[f] !== canon || clean(r.raw[f]) !== String(r.raw[f]).trim() || /\s{2,}/.test(r.raw[f]);
      });
    });
    recs.forEach(r => { r.incAny = GROUPED.some(f => r.inc[f]); });

    const excluded = excludedHeaders(H);
    const mapped = new Set(Object.values(mapping).filter(Boolean));
    const unrecognized = H.filter(h => !mapped.has(h) && !excluded.includes(h));
    const ds = {
      headers: H, mapping, present, locMode, hier, records: recs, variants, labels, dupGroups,
      excluded, unrecognized,
      report: { rowsRead: parsed.rows.length + 1, imported: recs.length, skippedEmpty: parsed.skippedEmpty || 0, ragged: parsed.ragged || 0, unterminated: !!parsed.unterminated, delimiter: parsed.delimiter },
      partLabels: partCols.map(p => p.label)
    };
    return ds;
  }

  /* ---------- issue catalogue ---------- */
  const ISSUES = [];
  FKEYS.forEach(f => ISSUES.push({ code: 'miss_' + f, field: f, group: 'Missing values', label: 'Missing ' + LABEL[f].toLowerCase(), test: r => r.s[f] === 'blank' || r.s[f] === 'placeholder' }));
  ISSUES.push({ code: 'dup_id', field: 'id', group: 'Identification', label: 'Duplicate item ID', test: r => r.dup });
  ISSUES.push({ code: 'inconsistent', field: null, group: 'Consistency', label: 'Inconsistent formatting', test: r => r.incAny });
  ISSUES.push({ code: 'loc_amb', field: 'location', group: 'Location', label: 'Ambiguous location description', test: r => r.locAmb });
  ISSUES.push({ code: 'loc_partial', field: 'location', group: 'Location', label: 'Incomplete location hierarchy', test: r => r.locPartial, needsHier: true });
  const issueMap = {}; ISSUES.forEach(i => { issueMap[i.code] = i; });

  function issueAvailable(ds, iss) {
    if (iss.needsHier) return ds.hier.structured;
    if (iss.field) return ds.present[iss.field];
    return FKEYS.some(f => ds.present[f]);
  }
  function recIssues(ds, r) {
    return ISSUES.filter(i => issueAvailable(ds, i) && i.test(r));
  }

  /* ---------- statistics on a record subset ---------- */
  function subsetStats(ds, recs, required) {
    const n = recs.length;
    const out = { n, fields: {}, loc: { complete: 0, partial: 0, ambiguous: 0, missing: 0 }, dupRecs: 0, dupGroups: 0, descInc: 0, incAny: 0, anyIssue: 0, completeAll: 0, requiredUsed: [] };
    FKEYS.forEach(f => {
      if (!ds.present[f]) { out.fields[f] = { present: false }; return; }
      let blank = 0, ph = 0, ok = 0, inc = 0; const set = new Set();
      recs.forEach(r => {
        const s = r.s[f];
        if (s === 'blank') blank++; else if (s === 'placeholder') ph++; else if (s === 'ok') { ok++; set.add(GROUPED.includes(f) ? r.k[f] : r.v[f]); }
        if (r.inc[f]) inc++;
      });
      out.fields[f] = { present: true, blank, placeholder: ph, usable: ok, missing: blank + ph, inconsistent: inc, distinct: set.size };
    });
    const dg = new Set();
    recs.forEach(r => {
      if (ds.present.location) out.loc[r.locStatus === 'absent' ? 'missing' : r.locStatus]++;
      if (r.dup) { out.dupRecs++; dg.add(r.v.id.toLowerCase()); }
      if (r.descInc) out.descInc++;
      if (r.incAny) out.incAny++;
      if (recIssues(ds, r).length) out.anyIssue++;
    });
    out.dupGroups = dg.size;
    const req = (required || FKEYS).filter(f => ds.present[f]);
    out.requiredUsed = req;
    if (req.length) recs.forEach(r => { if (req.every(f => r.s[f] === 'ok')) out.completeAll++; });
    else out.completeAll = null;
    // any mapped standard field missing
    const mappedF = FKEYS.filter(f => ds.present[f]);
    out.anyMissing = mappedF.length ? recs.filter(r => mappedF.some(f => r.s[f] !== 'ok')).length : null;
    return out;
  }

  /* ---------- filtering ---------- */
  function filterRecords(ds, f) {
    return ds.records.filter(r => {
      for (const k of GROUPED) {
        if (f[k]) { if (r.k[k] !== f[k]) return false; }
      }
      switch (f.complete) {
        case 'complete': return recIssues(ds, r).length === 0;
        case 'incomplete': return recIssues(ds, r).length > 0;
        case 'missingloc': return r.locStatus === 'missing';
        case 'dup': return r.dup;
        case 'ambloc': return r.locAmb || r.locPartial;
        default: return true;
      }
    });
  }

  /* ---------- location levels ---------- */
  function locationKey(ds, r, level) {
    if (r.locStatus === 'missing' || r.locStatus === 'absent') return null;
    if (level === 0 || !ds.hier.structured) return r.k.location;
    const p = r.parts.slice(0, level).filter(Boolean);
    if (p.length < level) return null; // cannot place at this level
    return p.join(' › ');
  }
  function locationCounts(ds, recs, level) {
    const c = {}; let unplaced = 0;
    recs.forEach(r => {
      const k = locationKey(ds, r, level);
      if (k == null) { unplaced++; return; }
      if (!c[k]) c[k] = { key: k, label: level === 0 || !ds.hier.structured ? ds.labels.location[k] : k, n: 0 };
      c[k].n++;
    });
    return { list: Object.values(c).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)), unplaced };
  }

  /* ---------- value distributions ---------- */
  const SIZE_RANK = { xxxs: 0, xxs: 1, xs: 2, s: 3, sm: 3, small: 3, m: 4, md: 4, medium: 4, l: 5, lg: 5, large: 5, xl: 6, xxl: 7, '2xl': 7, xxxl: 8, '3xl': 8 };
  function distribution(ds, recs, f) {
    const c = {};
    recs.forEach(r => { if (r.s[f] === 'ok') { const k = r.k[f]; c[k] = (c[k] || 0) + 1; } });
    let list = Object.keys(c).map(k => ({ key: k, label: ds.labels[f][k], value: c[k] }));
    if (f === 'size') {
      const rank = l => SIZE_RANK[l.toLowerCase().replace(/[^a-z0-9]/g, '')];
      const allRank = list.length && list.every(x => rank(x.label) !== undefined);
      const allNum = list.length && list.every(x => /^\d+(\.\d+)?$/.test(x.label));
      if (allRank) list.sort((a, b) => rank(a.label) - rank(b.label));
      else if (allNum) list.sort((a, b) => parseFloat(a.label) - parseFloat(b.label));
      else list.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
    } else list.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
    return { list, missing: recs.filter(r => r.s[f] !== 'ok').length };
  }

  /* ---------- retrieval model ---------- */
  const DEFAULT_ASSUMP = { search: 30, travel: 90, incLoc: 120, ambig: 180, incDesc: 20 };
  const DEFAULT_SCEN = { fixMissing: { on: true, rate: 60 }, fixStd: { on: true, rate: 75 }, fixDup: { on: true, rate: 100 }, fixDesc: { on: true, rate: 50 } };

  function stateOf(ds, r) {
    const miss = ds.present.location && r.locStatus === 'missing';
    return { locMissing: miss, locPartial: !miss && r.locPartial, locAmb: !miss && r.locAmb, dup: r.dup, descInc: r.descInc, ident: r.identifiable, noLocField: !ds.present.location };
  }
  function estimate(st, a) {
    if (st.noLocField || st.locMissing || !st.ident) return null;
    return a.search + a.travel + (st.locPartial ? a.incLoc : 0) + (st.locAmb ? a.ambig : 0) + (st.dup ? a.ambig : 0) + (st.descInc ? a.incDesc : 0);
  }
  function breakdown(st, a) {
    const steps = [
      { n: 1, name: 'Search inventory records', sec: a.search, note: 'Base database search time (assumption).' },
      { n: 2, name: 'Identify the matching item', sec: (st.dup ? a.ambig : 0) + (st.descInc ? a.incDesc : 0), note: st.dup ? 'Duplicate item ID: more than one record shares this ID.' : (st.descInc ? 'Incomplete item description slows confirmation.' : 'Unique ID and complete description.') },
      { n: 3, name: 'Retrieve the recorded location', sec: (st.locPartial ? a.incLoc : 0) + (st.locAmb ? a.ambig : 0), note: st.locAmb ? 'Location text is ambiguous.' : st.locPartial ? 'Location hierarchy is incomplete.' : 'Location is complete.' },
      { n: 4, name: 'Evaluate location completeness', sec: 0, note: 'Rule-based check, no modeled time.' },
      { n: 5, name: 'Travel to storage area and retrieve', sec: a.travel, note: 'Average travel time between storage areas (assumption).' }
    ];
    if (st.noLocField || st.locMissing || !st.ident) { steps[4].sec = null; steps[2].sec = null; }
    return steps;
  }
  function evenSelect(k, pct) { return Math.floor((k + 1) * pct / 100) > Math.floor(k * pct / 100); }

  function scenarioB(ds, scen) {
    const states = ds.records.map(r => stateOf(ds, r));
    const cnt = { m: 0, s: 0, d: 0, c: 0 };
    const touched = new Set();
    let fixedMissing = 0, fixedStd = 0, fixedDup = 0, fixedDesc = 0;
    states.forEach((st, i) => {
      if (st.locMissing) { const k = cnt.m++; if (scen.fixMissing.on && evenSelect(k, scen.fixMissing.rate)) { st.locMissing = false; st.locPartial = false; st.locAmb = false; fixedMissing++; touched.add(i); } }
      else if (st.locPartial || st.locAmb) { const k = cnt.s++; if (scen.fixStd.on && evenSelect(k, scen.fixStd.rate)) { st.locPartial = false; st.locAmb = false; fixedStd++; touched.add(i); } }
      if (st.dup) { const k = cnt.d++; if (scen.fixDup.on && evenSelect(k, scen.fixDup.rate)) { st.dup = false; fixedDup++; touched.add(i); } }
      if (st.descInc) { const k = cnt.c++; if (scen.fixDesc.on && evenSelect(k, scen.fixDesc.rate)) { st.descInc = false; fixedDesc++; touched.add(i); } }
    });
    return { states, corrections: touched.size, fixed: { missing: fixedMissing, std: fixedStd, dup: fixedDup, desc: fixedDesc } };
  }
  function scenarioStats(states, a) {
    const times = []; let eligible = 0, complete = 0, ambig = 0, partial = 0, missing = 0, invest = 0;
    states.forEach(st => {
      const t = estimate(st, a);
      if (t != null) { times.push(t); eligible++; }
      if (st.locMissing) missing++;
      else if (!st.noLocField) { if (st.locAmb) ambig++; else if (st.locPartial) partial++; else complete++; }
      if (st.locMissing || st.locPartial || st.locAmb || st.dup || st.descInc) invest++;
    });
    return { n: states.length, eligible, complete, ambiguous: ambig, partial, missing, invest, times, mean: mean(times), median: median(times), total: times.reduce((x, y) => x + y, 0) };
  }
  function histogram(timesA, timesB, bins) {
    const all = timesA.concat(timesB);
    if (!all.length) return null;
    let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (lo === hi) { lo = Math.max(0, lo - 5); hi = hi + 5; }
    const span = hi - lo; const w = Math.max(1, Math.ceil(span / bins / 5) * 5);
    const start = Math.floor(lo / w) * w; const nb = Math.max(1, Math.ceil((hi - start + 1e-9) / w));
    const A = new Array(nb).fill(0), B = new Array(nb).fill(0);
    const put = (arr, t) => { let b = Math.floor((t - start) / w); if (b >= nb) b = nb - 1; arr[b]++; };
    timesA.forEach(t => put(A, t)); timesB.forEach(t => put(B, t));
    return { start, w, nb, A, B };
  }

  /* ---------- insights ---------- */
  function insights(ds, recs, st) {
    const out = []; const n = st.n; if (!n) return out;
    const p = (a, b) => (100 * a / b).toFixed(1) + '%';
    if (ds.present.location && st.loc.missing > 0 && st.loc.missing / n >= 0.05) {
      out.push({ id: 'missloc', text: p(st.loc.missing, n) + ' of records (' + st.loc.missing + ' of ' + n + ') have no usable location, so they cannot be included in retrieval simulation.', metric: 'Missing location: ' + st.loc.missing + ' / ' + n, issue: 'miss_location' });
    }
    if (ds.present.location) {
      const lc = locationCounts(ds, recs, 0);
      const placed = lc.list.reduce((s, x) => s + x.n, 0);
      if (lc.list.length >= 4 && placed > 0) {
        const top3 = lc.list.slice(0, 3).reduce((s, x) => s + x.n, 0);
        if (top3 / placed >= 0.5) out.push({ id: 'conc', text: 'Inventory is concentrated: the 3 busiest recorded locations hold ' + p(top3, placed) + ' of records that have a location (' + top3 + ' of ' + placed + ').', metric: 'Top locations: ' + lc.list.slice(0, 3).map(x => x.label + ' (' + x.n + ')').join('; ') });
      }
      if (lc.list.length >= 5) {
        const singles = lc.list.filter(x => x.n === 1).length;
        if (singles / lc.list.length >= 0.2) out.push({ id: 'singles', text: singles + ' of ' + lc.list.length + ' recorded location values hold exactly one record. Check whether these are real single-item locations or spelling variants of other locations.', metric: 'Single-record locations: ' + singles + ' / ' + lc.list.length });
      }
    }
    if (ds.present.category) {
      const d = distribution(ds, recs, 'category');
      const tot = d.list.reduce((s, x) => s + x.value, 0);
      if (d.list.length >= 2 && tot && d.list[0].value / tot >= 0.3) out.push({ id: 'topcat', text: 'One category, ' + d.list[0].label + ', accounts for ' + p(d.list[0].value, tot) + ' of records that have a category (' + d.list[0].value + ' of ' + tot + ').', metric: d.list[0].label + ': ' + d.list[0].value + ' / ' + tot });
    }
    if (ds.present.id && st.dupRecs > 0) out.push({ id: 'dup', text: st.dupRecs + ' records share ' + st.dupGroups + ' duplicated item ID' + (st.dupGroups === 1 ? '' : 's') + ' and should be reviewed, since an ID that points to more than one record cannot identify a single item.', metric: 'Records with duplicate IDs: ' + st.dupRecs, issue: 'dup_id' });
    if (ds.present.location && st.loc.ambiguous > 0) out.push({ id: 'amb', text: st.loc.ambiguous + ' records have location text that reads as ambiguous (for example it contains a question mark, "or", or words such as "misc" or "somewhere").', metric: 'Ambiguous locations: ' + st.loc.ambiguous, issue: 'loc_amb' });
    if (ds.hier.structured && st.loc.partial > 0) out.push({ id: 'partial', text: st.loc.partial + ' records stop before the full ' + ds.hier.depth + '-level location structure used by most records.', metric: 'Incomplete hierarchy: ' + st.loc.partial, issue: 'loc_partial' });
    if (ds.variants.length) {
      const vs = ds.variants.slice(0, 2).map(v => v.spellings.map(s => '"' + s.value + '"').join(' / ')).join('; ');
      out.push({ id: 'var', text: ds.variants.length + ' value group' + (ds.variants.length === 1 ? '' : 's') + ' appear under more than one spelling or capitalization (e.g. ' + vs + '). Charts group these together, but the source records are inconsistent.', metric: 'Records affected: ' + st.incAny, issue: 'inconsistent' });
    }
    ['category', 'size', 'color', 'condition'].forEach(f => {
      const fs = st.fields[f];
      if (fs.present && fs.missing / n >= 0.1) out.push({ id: 'miss_' + f, text: p(fs.missing, n) + ' of records are missing ' + LABEL[f].toLowerCase() + ' (' + fs.missing + ' of ' + n + ').', metric: 'Missing ' + LABEL[f].toLowerCase() + ': ' + fs.missing, issue: 'miss_' + f });
    });
    return out;
  }

  /* ---------- CSV output ---------- */
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+@]/.test(s) || (/^-/.test(s) && !/^-?\d+(\.\d+)?$/.test(s))) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(headers, rows) {
    return [headers.map(csvCell).join(',')].concat(rows.map(r => r.map(csvCell).join(','))).join('\r\n') + '\r\n';
  }

  /* ---------- synthetic demonstration data ---------- */
  function demoParsed() {
    let s = 20240611;
    const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const wpick = pairs => { let t = pairs.reduce((a, p) => a + p[1], 0), x = rnd() * t; for (const p of pairs) { x -= p[1]; if (x <= 0) return p[0]; } return pairs[0][0]; };
    const cats = [['Dress', 18], ['Coat', 12], ['Trousers', 14], ['Waistcoat', 8], ['Shirt', 12], ['Hat', 8], ['Shoes', 10], ['Gloves', 4], ['Corset', 6], ['Cape', 4]];
    const home = { Dress: ['Bldg 1', 'Room 101', ['R01', 'R02', 'R03']], Coat: ['Bldg 1', 'Room 101', ['R04', 'R05']], Trousers: ['Bldg 1', 'Room 102', ['R06', 'R07']], Waistcoat: ['Bldg 1', 'Room 102', ['R08']], Shirt: ['Bldg 1', 'Room 102', ['R09', 'R10']], Hat: ['Bldg 2', 'Room 201', ['R11']], Shoes: ['Bldg 2', 'Room 201', ['R12', 'R13']], Gloves: ['Bldg 2', 'Room 201', ['R14']], Corset: ['Bldg 1', 'Room 101', ['R03']], Cape: ['Bldg 2', 'Room 202', ['R15']] };
    const sizesL = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
    const colors = [['Black', 22], ['Ivory', 12], ['Navy', 12], ['Burgundy', 9], ['Green', 8], ['Grey', 10], ['Brown', 11], ['Gold', 5], ['White', 8], ['Blue', 3]];
    const conds = [['Excellent', 30], ['Good', 40], ['Fair', 20], ['Needs repair', 10]];
    const ambLoc = ['Rack 4 or 5?', 'Misc storage', 'Somewhere in back room', 'Bldg 1 > Room 101 > Rack ?', 'Bldg 2 > Room 201 > R11 or R12'];
    const rows = []; const ids = [];
    for (let i = 1; i <= 260; i++) {
      const cat = wpick(cats);
      let size = cat === 'Shoes' ? String(5 + Math.floor(rnd() * 8)) : pick(sizesL);
      let color = wpick(colors), cond = wpick(conds);
      const h = home[cat]; const sec = pick(['A', 'B', 'C', 'D']);
      let loc = h[0] + ' > ' + h[1] + ' > ' + pick(h[2]) + ' > Section ' + sec;
      let id = 'DEMO-' + String(i).padStart(4, '0');
      let c = cat;
      let r = rnd();
      if (r < 0.05) loc = ''; else if (r < 0.08) loc = 'N/A'; else if (r < 0.13) loc = h[0] + ' > ' + h[1]; else if (r < 0.17) loc = pick(ambLoc);
      if (rnd() < 0.03 && ids.length) id = pick(ids);
      if (rnd() < 0.06) cond = ''; if (rnd() < 0.04) size = ''; if (rnd() < 0.03) color = ''; if (rnd() < 0.02) c = '';
      if (color) { const q = rnd(); if (q < 0.10) color = color.toLowerCase(); else if (q < 0.13) color = color.toUpperCase() + ' '; }
      if (cond && rnd() < 0.08) cond = cond.toLowerCase();
      ids.push(id);
      rows.push([id, c, size, color, cond, loc, rnd() < 0.05 ? 'Synthetic placeholder note' : '']);
    }
    return { headers: ['Item ID', 'Category', 'Size', 'Color', 'Condition', 'Storage Location', 'Notes'], rows, delimiter: ',', skippedEmpty: 0, ragged: 0, unterminated: false };
  }

  const api = { STD, PARTS, FKEYS, LABEL, GROUPED, ISSUES, issueMap, issueAvailable, recIssues, parseCSV, autoMap, excludedHeaders, buildDataset, subsetStats, filterRecords, locationCounts, locationKey, distribution, DEFAULT_ASSUMP, DEFAULT_SCEN, stateOf, estimate, breakdown, scenarioB, scenarioStats, histogram, insights, toCSV, demoParsed, median, mean, clean, DELIMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
