/* Hand-drawn SVG charts. All strings are escaped; colors come from CSS tokens. */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  function niceMax(m) {
    if (m <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(m))); const f = m / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  /* horizontal bars: items [{label,value,key,active}] */
  function hbar(items, o) {
    o = o || {};
    const W = 640, lw = o.labelW || 190, rh = 27, pad = 6, bw = W - lw - 64;
    const max = o.max || Math.max.apply(null, [1].concat(items.map(i => i.value)));
    let g = '';
    items.forEach((it, i) => {
      const y = pad + i * rh; const w = it.value > 0 ? Math.max(2, it.value / max * bw) : 0;
      const attrs = o.field ? ' class="bar-hit" data-act="chartFilter" data-field="' + esc(o.field) + '" data-key="' + esc(it.key) + '" tabindex="0" role="button" aria-label="Filter to ' + esc(it.label) + '"' : '';
      g += '<g' + attrs + '><title>' + esc(it.label) + ': ' + fmt(it.value) + ' ' + esc(o.unit || '') + '</title>' +
        '<rect x="0" y="' + y + '" width="' + W + '" height="' + rh + '" fill="transparent"/>' +
        '<text x="' + (lw - 8) + '" y="' + (y + rh / 2 + 4) + '" text-anchor="end" class="ct">' + esc(trunc(it.label, lw > 200 ? 38 : 27)) + '</text>' +
        '<rect x="' + lw + '" y="' + (y + 5) + '" width="' + w + '" height="' + (rh - 10) + '" rx="1.5" fill="' + (it.active ? 'var(--burgundy)' : (it.fill || 'var(--olive)')) + '"/>' +
        '<text x="' + (lw + w + 6) + '" y="' + (y + rh / 2 + 4) + '" class="ct ctv">' + fmt(it.value) + '</text></g>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + (items.length * rh + pad * 2) + '" role="img" aria-label="' + esc(o.aria || 'Bar chart') + '">' + g + '</svg>';
  }

  /* vertical columns */
  function vbar(items, o) {
    o = o || {};
    const W = 640, H = 250, ml = 44, mb = 54, mt = 14, mr = 8;
    const max = niceMax(Math.max.apply(null, [1].concat(items.map(i => i.value))));
    const iw = (W - ml - mr) / Math.max(1, items.length); const bw = Math.min(46, iw * 0.66);
    let g = '';
    [0, 0.5, 1].forEach(t => {
      const y = mt + (H - mt - mb) * (1 - t);
      g += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y + '" y2="' + y + '"/><text class="cs" x="' + (ml - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmt(max * t) + '</text>';
    });
    const rot = items.length > 8;
    items.forEach((it, i) => {
      const x = ml + i * iw + (iw - bw) / 2; const h = it.value / max * (H - mt - mb); const y = H - mb - h;
      const attrs = o.field ? ' class="bar-hit" data-act="chartFilter" data-field="' + esc(o.field) + '" data-key="' + esc(it.key) + '" tabindex="0" role="button" aria-label="Filter to ' + esc(it.label) + '"' : '';
      const lx = x + bw / 2, ly = H - mb + 16;
      g += '<g' + attrs + '><title>' + esc(it.label) + ': ' + fmt(it.value) + ' ' + esc(o.unit || '') + '</title>' +
        '<rect x="' + (ml + i * iw) + '" y="' + mt + '" width="' + iw + '" height="' + (H - mt - mb + 40) + '" fill="transparent"/>' +
        '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + Math.max(h, it.value > 0 ? 2 : 0) + '" rx="1.5" fill="' + (it.active ? 'var(--burgundy)' : 'var(--olive)') + '"/>' +
        '<text class="cs" x="' + lx + '" y="' + (y - 5) + '" text-anchor="middle">' + fmt(it.value) + '</text>' +
        '<text class="cs" ' + (rot ? 'transform="rotate(-35 ' + lx + ' ' + ly + ')" text-anchor="end"' : 'text-anchor="middle"') + ' x="' + lx + '" y="' + ly + '">' + esc(trunc(it.label, rot ? 14 : 10)) + '</text></g>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Column chart') + '">' + g + '</svg>';
  }

  /* one 100% stacked bar: segs [{label,value,fill}] */
  function stack(segs, o) {
    o = o || {};
    const W = 640, H = 36; const tot = segs.reduce((s, x) => s + x.value, 0) || 1;
    let x = 0, g = '';
    segs.forEach(s => {
      const w = s.value / tot * W; if (w <= 0) return;
      g += '<rect x="' + x + '" y="0" width="' + w + '" height="' + H + '" fill="' + s.fill + '"><title>' + esc(s.label) + ': ' + fmt(s.value) + ' (' + (100 * s.value / tot).toFixed(1) + '%)</title></rect>';
      if (w > 38) g += '<text x="' + (x + w / 2) + '" y="' + (H / 2 + 4) + '" text-anchor="middle" class="ct" style="fill:' + (s.light ? 'var(--espresso)' : 'var(--ivory)') + '">' + (100 * s.value / tot).toFixed(0) + '%</text>';
      x += w;
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Stacked bar') + '">' + g + '</svg>';
  }
  function legend(segs, tot) {
    return '<ul class="legend">' + segs.map(s => '<li><span class="sw" style="background:' + s.fill + '"></span>' + esc(s.label) + ' <span class="muted num">' + fmt(s.value) + (tot ? ' (' + (100 * s.value / tot).toFixed(1) + '%)' : '') + '</span></li>').join('') + '</ul>';
  }

  /* grouped columns: cats [{label, a, b}] with series A / B */
  function grouped(cats, o) {
    o = o || {};
    const W = 640, H = 240, ml = 52, mb = 40, mt = 18, mr = 8;
    const max = niceMax(Math.max.apply(null, [1].concat(cats.map(c => Math.max(c.a || 0, c.b || 0)))));
    const iw = (W - ml - mr) / cats.length; const bw = Math.min(54, iw * 0.3);
    let g = '';
    [0, 0.5, 1].forEach(t => { const y = mt + (H - mt - mb) * (1 - t); g += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y + '" y2="' + y + '"/><text class="cs" x="' + (ml - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmt(max * t) + '</text>'; });
    cats.forEach((c, i) => {
      const cx = ml + i * iw + iw / 2;
      [['a', cx - bw - 2, 'var(--olive)', 'Scenario A'], ['b', cx + 2, 'var(--burgundy)', 'Scenario B']].forEach(s => {
        const v = c[s[0]]; if (v == null) { g += '<text class="cs" x="' + (s[1] + bw / 2) + '" y="' + (H - mb - 6) + '" text-anchor="middle">n/a</text>'; return; }
        const h = v / max * (H - mt - mb); const y = H - mb - h;
        g += '<g><title>' + esc(c.label) + ', ' + s[3] + ': ' + fmt(v) + ' ' + esc(o.unit || '') + '</title><rect x="' + s[1] + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="1.5" fill="' + s[2] + '"/><text class="cs" x="' + (s[1] + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle">' + fmt(v) + '</text></g>';
      });
      g += '<text class="cs" x="' + cx + '" y="' + (H - mb + 18) + '" text-anchor="middle">' + esc(c.label) + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Grouped column chart') + '">' + g + '</svg>';
  }

  /* histogram with A and B series; h from Core.histogram */
  function histo(h, o) {
    o = o || {};
    const W = 640, H = 250, ml = 44, mb = 52, mt = 14, mr = 8;
    const max = niceMax(Math.max.apply(null, [1].concat(h.A, h.B)));
    const iw = (W - ml - mr) / h.nb; const bw = Math.min(26, iw * 0.4);
    let g = '';
    [0, 0.5, 1].forEach(t => { const y = mt + (H - mt - mb) * (1 - t); g += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y + '" y2="' + y + '"/><text class="cs" x="' + (ml - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmt(max * t) + '</text>'; });
    const every = h.nb > 12 ? 2 : 1;
    for (let i = 0; i < h.nb; i++) {
      const cx = ml + i * iw + iw / 2; const lo = h.start + i * h.w, hi = lo + h.w;
      [[h.A[i], cx - bw - 1, 'var(--olive)', 'A'], [h.B[i], cx + 1, 'var(--burgundy)', 'B']].forEach(s => {
        const ht = s[0] / max * (H - mt - mb);
        g += '<rect x="' + s[1] + '" y="' + (H - mb - ht) + '" width="' + bw + '" height="' + ht + '" fill="' + s[2] + '"><title>Scenario ' + s[3] + ', ' + lo + ' to under ' + hi + ' s: ' + s[0] + ' records</title></rect>';
      });
      if (i % every === 0) g += '<text class="cs" x="' + cx + '" y="' + (H - mb + 15) + '" text-anchor="middle">' + lo + '</text>';
    }
    g += '<text class="cs" x="' + ((ml + W - mr) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">Modeled retrieval time per record, seconds (bin start; bin width ' + h.w + ' s)</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Histogram') + '">' + g + '</svg>';
  }

  /* workflow diagram: steps [{name, status:'ok'|'warn'|'block'|'idle', sec}] */
  function workflow(steps, o) {
    const W = 760, bw = 132, bh = 66, gap = (W - bw * steps.length) / (steps.length - 1), y = 14;
    let g = '<defs><marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="var(--ink-2)"/></marker></defs>';
    steps.forEach((s, i) => {
      const x = i * (bw + gap);
      const fill = s.status === 'ok' ? 'var(--sage)' : s.status === 'warn' ? 'var(--ivory)' : s.status === 'block' ? 'var(--ivory)' : 'var(--ivory)';
      const stroke = s.status === 'warn' ? 'var(--olive)' : s.status === 'block' ? 'var(--burgundy)' : 'var(--taupe)';
      const dash = s.status === 'block' ? ' stroke-dasharray="5 3"' : '';
      if (i) g += '<line x1="' + (x - gap + 2) + '" y1="' + (y + bh / 2) + '" x2="' + (x - 3) + '" y2="' + (y + bh / 2) + '" stroke="var(--ink-2)" stroke-width="1.2" marker-end="url(#arr)"/>';
      g += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="3" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (s.status === 'idle' ? 1 : 1.6) + '"' + dash + '/>';
      g += '<text class="cs" x="' + (x + 10) + '" y="' + (y + 17) + '">STEP ' + (i + 1) + '</text>';
      const words = s.name.split(' '); let l1 = '', l2 = '';
      words.forEach(w => { if ((l1 + ' ' + w).trim().length <= 17 && !l2) l1 = (l1 + ' ' + w).trim(); else l2 = (l2 + ' ' + w).trim(); });
      g += '<text class="ct" x="' + (x + 10) + '" y="' + (y + 35) + '" style="font-size:12px">' + esc(l1) + '</text>';
      if (l2) g += '<text class="ct" x="' + (x + 10) + '" y="' + (y + 50) + '" style="font-size:12px">' + esc(trunc(l2, 18)) + '</text>';
      g += '<text class="cs" x="' + (x + bw / 2) + '" y="' + (y + bh + 18) + '" text-anchor="middle">' + esc(s.label || '') + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + (bh + 34) + '" role="img" aria-label="' + esc(o && o.aria || 'Retrieval workflow') + '">' + g + '</svg>';
  }

  root.Charts = { esc, fmt, hbar, vbar, stack, legend, grouped, histo, workflow };
})(window);
