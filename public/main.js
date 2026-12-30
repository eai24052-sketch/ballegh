import { $, el, svg, api, attempt, onForm, toast, calm } from './core.js';

const map = $('.map'), view = $('.view');
let data, point = null, draft;

// ---- The city: a fixed plan, so a report always lands on the same street ----
const roads = ['M-20 215H1020', 'M-20 340H1020', 'M-20 470H1020', 'M120 -20V660', 'M270 -20V660', 'M400 -20V660', 'M590 -20V660', 'M740 -20V660', 'M880 -20V660', 'M-20 80Q300 40 500 90T1020 60', 'M270 580H1020'];
const river = 'M470 -40C560 90 430 190 490 300S560 470 470 680';
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function city() {
  const blocks = [], trees = [];
  const xs = [-10, 120, 270, 400, 590, 740, 880, 1010], ys = [-10, 80, 215, 340, 470, 580, 650];
  const parks = new Set(['5-2', '0-3', '4-4', '2-1']);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    if (i === 3) continue; // the river runs here
    const x = xs[i] + 14, y = ys[j] + 14, w = xs[i + 1] - xs[i] - 28, h = ys[j + 1] - ys[j] - 28;
    if (parks.has(`${i}-${j}`)) {
      blocks.push(svg('rect', { class: 'park', x, y, width: w, height: h, rx: 14 }));
      for (let k = 0; k < 12; k++) trees.push(svg('circle', { class: 'tree', cx: x + 10 + random() * (w - 20), cy: y + 10 + random() * (h - 20), r: 4 + random() * 5 }));
      continue;
    }
    const cols = Math.max(1, Math.round(w / 40)), rows = Math.max(1, Math.round(h / 36));
    for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
      if (random() < .1) continue;
      const bx = x + (a * w) / cols + 2, by = y + (b * h) / rows + 2, bw = w / cols - 5 - random() * 6, bh = h / rows - 5 - random() * 6, tall = random() > .55;
      blocks.push(svg('rect', { class: 'shade', x: bx + (tall ? 5 : 2), y: by + (tall ? 5 : 2), width: bw, height: bh, rx: 2 }), svg('rect', { class: 'block' + (tall ? ' tall' : ''), x: bx, y: by, width: bw, height: bh, rx: 2 }));
    }
  }
  const cars = calm ? [] : [[roads[0], 26, '#F2B705'], [roads[2], 22, '#0B63B5'], [roads[5], 19, '#C93A00'], [roads[7], 24, '#14304A'], [roads[9], 21, '#1D7A3E'], [roads[10], 17, '#7B4BB7']]
    .map(([d, t, fill], i) => svg('rect', { class: 'car', x: -6, y: i % 2 ? 1 : -6, width: 12, height: 6, rx: 2, fill, style: { 'offset-path': `path("${d}")`, '--t': t + 's' } }));
  map.replaceChildren(svg('path', { class: 'river', d: river }), svg('path', { class: 'shine', d: river }), svg('path', { class: 'shine', d: river, transform: 'translate(16 30)' }),
    ...blocks, ...trees, ...roads.map(d => svg('path', { class: 'road', d })), ...roads.map(d => svg('path', { class: 'road top', d })), ...roads.map(d => svg('path', { class: 'dash', d })),
    ...cars, svg('g', { class: 'pins' }));
}

const SHAPE = 'M0 0C-14 -16 -17 -22 -17 -29A17 17 0 0 1 17 -29C17 -22 14 -16 0 0Z';
function pin(x, y, cls, text, props = {}) {
  const t = svg('text', { y: -24 });
  t.textContent = text;
  return svg('g', { class: 'pin ' + cls, transform: `translate(${x} ${y})`, ...props }, svg('circle', { class: 'ring', r: 16 }), svg('g', { class: 'drop' }, svg('g', { class: 'body' }, svg('path', { d: SHAPE }), t)));
}
function drawPins(selected) {
  $('.pins', map).replaceChildren(...[...data.reports].sort((a, b) => a.y - b.y).map((r, i) => {
    const open = e => { e.stopPropagation(); show(r); };
    return pin(r.x, r.y, r.status + (r.id === selected ? ' on' : ''), r.status === 'fixed' ? '✓' : r.votes || '', {
      tabindex: 0, role: 'button', 'aria-label': `${data.kinds[r.kind]}، ${data.statuses[r.status]}`, style: { '--i': selected === undefined ? i : 0 },
      onclick: open, onkeydown: e => { if (e.key === 'Enter') open(e); } });
  }));
}

function home() {
  point = null; draft?.remove();
  const count = s => data.reports.filter(r => r.status === s).length;
  view.replaceChildren(el('ul', { class: 'legend' },
    [['received', 'تنتظر فرقة'], ['assigned', 'الفرقة في الطريق'], ['fixed', 'أُصلحت']].map(([s, t]) => el('li', { class: s }, el('i'), `${count(s)} ${t}`))),
  el('p', {}, 'الرقم على العلامة هو عدد من أكدوا البلاغ.'));
}

function show(r) {
  point = null; draft?.remove(); drawPins(r.id);
  const order = ['received', 'assigned', 'fixed'], at = order.indexOf(r.status), days = Math.floor((Date.now() - r.created_at) / 864e5);
  view.replaceChildren(el('h2', {}, data.kinds[r.kind]),
    el('p', {}, `${days ? `منذ ${days} يوم` : 'اليوم'}، أكده ${r.votes} من السكان${r.mine ? '، وهذا بلاغك' : ''}.`),
    el('ol', { class: 'steps' }, order.map((s, i) => el('li', { class: i <= at ? 'past' : '' }, data.statuses[s]))),
    el('div', {}, r.status !== 'fixed' && el('button', { class: 'btn', onclick: () => vote(r.id) }, 'أنا أيضاً رأيتها'), el('button', { class: 'plain', onclick: () => { drawPins(null); home(); } }, 'رجوع')));
}
const vote = id => attempt(async () => { await api(`/reports/${id}/vote`, {}); toast('سُجّل تأكيدك'); await load(); show(data.reports.find(r => r.id === id)); });

function compose() {
  const form = el('form', { class: 'view' }, el('h2', {}, 'ما المشكلة هنا؟'),
    el('fieldset', { class: 'kinds' }, el('legend', { class: 'sr' }, 'نوع المشكلة'), Object.entries(data.kinds).map(([id, name], i) => el('label', {}, el('input', { type: 'radio', name: 'kind', value: id, checked: i === 0 }), name))),
    el('label', { class: 'field' }, el('span', {}, 'وصف يساعد الفرقة (اختياري)'), el('textarea', { name: 'note', rows: 2, maxlength: 300 })),
    el('div', {}, el('button', { class: 'btn' }, 'أرسل البلاغ'), el('button', { type: 'button', class: 'plain', onclick: home }, 'ألغِ')));
  const send = async (values, force) => {
    try {
      const r = await api('/reports', { ...values, ...point, force });
      await load(); draft?.remove();
      view.replaceChildren(el('h2', {}, 'وصل بلاغك'), el('p', {}, 'احتفظ برمز المتابعة: ', el('b', { dir: 'ltr' }, r.code)), el('button', { class: 'plain', onclick: home }, 'رجوع'));
    } catch (error) {
      if (!error.data?.duplicate) throw error;
      const same = data.reports.find(x => x.id === error.data.duplicate);
      view.replaceChildren(el('h2', {}, 'سبقك أحد السكان'), el('p', {}, 'يوجد بلاغ مشابه قريب جداً. تأكيدك يرفع أولويته.'),
        el('div', {}, el('button', { class: 'btn', onclick: () => vote(same.id) }, 'أكّد البلاغ الموجود'), el('button', { class: 'plain', onclick: () => attempt(() => send(values, true)) }, 'مشكلتي مختلفة، أرسلها')));
    }
  };
  onForm(form, values => send(values, false));
  view.replaceChildren(form);
}

map.addEventListener('click', event => {
  if (!data) return;
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.getScreenCTM().inverse());
  point = { x: Math.round(Math.min(1000, Math.max(0, p.x))), y: Math.round(Math.min(640, Math.max(0, p.y))) };
  draft?.remove();
  map.append(draft = pin(point.x, point.y, 'draft on', '؟'));
  compose();
});
async function load() { data = await api('/reports'); drawPins(null); }

onForm($('#track'), async ({ code }) => {
  const r = await api('/track/' + encodeURIComponent(code.trim()));
  const found = data.reports.find(x => x.id === r.id);
  found ? show(found) : toast(`${r.kind}: ${r.label}`);
});
city();
attempt(async () => { data = await api('/reports'); drawPins(); home(); });
