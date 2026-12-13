window.__cr = function (sel, label) {
  const rgb = s => (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
  const bgOf = el => { while (el) { const cs = getComputedStyle(el); const c = rgb(cs.backgroundColor); if (c.length < 4 || c[3] > .5) return c; el = el.parentElement; } return [250, 250, 248]; };
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!el) return label + '=없음';
  const cs = getComputedStyle(el), f = rgb(cs.color), b = bgOf(el), a = lum(f), c = lum(b);
  return label + ' ' + ((Math.max(a, c) + .05) / (Math.min(a, c) + .05)).toFixed(1) + ':1 (' + cs.fontSize + ' ' + cs.fontWeight + ', 배경 ' + b.slice(0, 3).join(',') + ', 투명도 ' + cs.opacity + ')';
};
window.__tt = function (sel, label) { const r = [...document.querySelectorAll(sel)].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()); if (!r.length) return label + '=없음'; const h = r.map(x => Math.round(x.height)), w = r.map(x => Math.round(x.width)); return label + ' 높이 ' + Math.min(...h) + '~' + Math.max(...h) + 'px, 폭 ' + Math.min(...w) + '~' + Math.max(...w) + 'px (' + r.length + '개)'; };
window.__find = t => [...document.querySelectorAll('#view-hub *')].find(e => e.children.length === 0 && e.textContent.trim().startsWith(t));
