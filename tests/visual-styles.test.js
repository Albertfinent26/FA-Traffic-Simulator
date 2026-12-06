import { withSimulationDOM } from './integration.test.js';
import { verifySnapshotDOM } from '../js/consistency.js';
import { transitionFixtures, outputFixtures, reachabilityWitnesses } from './fixtures.js';

const styleOf = element => element.ownerDocument.defaultView.getComputedStyle(element);
const visible = element => {
  for (let node = element; node?.nodeType === 1; node = node.parentElement) {
    const style = styleOf(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  }
  return element.getBoundingClientRect().width > 0;
};
// Oracle tương phản độc lập: độ chói tuyến tính của màu RGB do trình duyệt tính.
function contrast(first, second) {
  const luminance = color => {
    const rgb = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    if (!rgb || rgb.length !== 3) return NaN;
    return rgb.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
function inspectVisualState(c, root, state, event, label) {
  const all = selector => [...root.querySelectorAll(selector)];
  c.equal(all('.active-caption').filter(visible).map(node => node.parentElement.dataset.node), [state], `${label}: đúng một Active nhìn thấy`);
  c.equal(all('.row-active-label').filter(visible).map(node => node.closest('[data-state-row]').dataset.stateRow), [state], `${label}: hàng Active nhìn thấy`);
  c.equal(all('.last-cell-label').filter(visible).map(node => node.closest('[data-cell]').dataset.cell), event ? [`${event.from}/${event.input}`] : [], `${label}: ô cuối nhìn thấy`);
  const activeBody = root.querySelector(`[data-node="${state}"] .node-body`);
  c.equal(styleOf(activeBody).fill, 'rgb(212, 237, 241)', `${label}: màu nền node Active`);
  c.equal(styleOf(root.querySelector(`[data-state-row="${state}"] th`)).backgroundColor, 'rgb(224, 241, 243)', `${label}: màu hàng Active`);
  const palette = { red: 'rgb(255, 100, 100)', yellow: 'rgb(255, 204, 82)', green: 'rgb(72, 220, 176)' };
  const output = outputFixtures.find(([, name]) => name === state)[2];
  for (const axis of ['northSouth', 'eastWest']) {
    const color = output[axis];
    const signals = all(`[data-signal-axis="${axis}"]`);
    c.equal(signals.map(signal => [...signal.querySelectorAll('[data-bulb]')].map(bulb => {
      const computed = styleOf(bulb);
      if (color === 'flashingYellow' && bulb.dataset.bulb === 'yellow') {
        const reduced = root.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
        return computed.animationName === (reduced ? 'none' : 'warning-blink') &&
          [palette.yellow, ...(reduced ? [] : ['rgb(53, 69, 82)'])].includes(computed.fill);
      }
      return computed.fill === (bulb.dataset.bulb === color ? palette[color] : 'rgb(53, 69, 82)') && computed.animationName === 'none';
    })), [[true,true,true],[true,true,true]], `${label}: computed fill/blink đèn ${axis}`);
  }
  if (event) {
    const cell = root.querySelector(`[data-cell="${event.from}/${event.input}"]`);
    c.equal([styleOf(cell).backgroundColor, styleOf(cell).boxShadow.includes('inset')], ['rgb(255, 240, 220)', true], `${label}: highlight ô cuối`);
    const tuple = root.querySelector(`[data-tuple="${event.from}/${event.input}/${event.to}"]`);
    if (tuple) {
      const path = tuple.closest('[data-edge]').querySelector('path');
      c.equal([styleOf(path).fill, styleOf(path).stroke, styleOf(path).strokeWidth, styleOf(tuple).fill],
        ['none','rgb(163, 69, 8)','3.5px','rgb(155, 60, 5)'], `${label}: cạnh/nhãn cuối thực sự highlight`);
      const markerId = path.getAttribute('marker-end').match(/#([^)]*)/)[1];
      c.equal(styleOf(root.ownerDocument.getElementById(markerId).firstElementChild).fill, 'rgb(163, 69, 8)', `${label}: marker cuối cùng`);
    }
  }
}

export function createVisualStyleTests({ createRoot = null } = {}) {
  const test = (id, description, input, expected, execute) => ({ id, phase: 4, group: 'Phase 4 · Bổ sung',
    requirementIds: ['FR-016','FR-019','FR-020','NFR-008'], description, input, expected,
    execute: c => withSimulationDOM(c, createRoot, execute) });
  return [
    test('Y07', 'Computed styles: stylesheet, node, text, path, marker, Active/Selected',
      'HTML + 3 CSS thật; Complete/Simplified; chọn q5 khi live q0',
      'CSS rules đã nạp; 24 tuple; path fill none; text contrast ≥4.5; stroke contrast ≥3; một Active; Selected riêng', (c, root, simulator) => {
        const document = root.ownerDocument;
        const links = [...document.querySelectorAll('link[rel="stylesheet"]')];
        c.equal(links.map(link => new URL(link.href).pathname).sort(), ['../css/responsive.css','../css/style.css','../css/traffic.css'].map(path => new URL(path, import.meta.url).pathname), 'Đúng ba stylesheet sản phẩm');
        c.equal(links.map(link => Boolean(link.sheet?.cssRules.length)), [true,true,true], 'Stylesheet tải và parse thành công');
        c.equal(root.querySelectorAll('[data-tuple]').length, 24, 'Không bỏ tuple Complete');
        for (const node of root.querySelectorAll('[data-node]')) {
          const body = styleOf(node.querySelector('.node-body')), name = node.querySelector('.node-name');
          c.equal([node.namespaceURI, visible(name), name.textContent], ['http://www.w3.org/2000/svg',true,node.dataset.node], 'SVG namespace và tên đọc được');
          c.equal(contrast(styleOf(name).fill, body.fill) >= 4.5, true, `${node.dataset.node}: contrast tên/nền ≥4.5`);
          c.equal(contrast(body.stroke, body.fill) >= 3, true, `${node.dataset.node}: contrast viền/nền ≥3`);
        }
        for (const path of root.querySelectorAll('.graph-edges path, .start-arrow')) {
          const style = styleOf(path);
          c.equal([style.fill, style.stroke !== 'none', Number.parseFloat(style.strokeWidth) >= 1 && Number.parseFloat(style.strokeWidth) <= 4], ['none',true,true], 'Path không tô kín, có viền hợp lý');
          const marker = document.getElementById(path.getAttribute('marker-end').match(/#([^)]*)/)[1]);
          c.equal([marker.namespaceURI, styleOf(marker.firstElementChild).fill, Number(marker.getAttribute('markerWidth')) > 0], ['http://www.w3.org/2000/svg','rgb(82, 107, 126)',true], 'Marker thật có màu và kích thước');
        }
        const ring = styleOf(root.querySelector('.accept-ring'));
        c.equal([ring.fill, ring.stroke, Number.parseFloat(ring.strokeWidth) > 0], ['none','rgb(82, 107, 126)',true], 'q0 vòng kép không tô kín');
        for (const label of root.querySelectorAll('.edge-label, .start-label, .active-caption')) {
          c.equal(contrast(styleOf(label).fill, 'rgb(251, 253, 254)') >= 4.5, true, 'Contrast nhãn trên nền graph ≥4.5');
        }
        inspectVisualState(c, root, 'q0', null, 'Khởi tạo');
        const before = simulator.getSnapshot();
        const selected = root.querySelector('[data-node="q5"]'); selected.focus();
        selected.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
        c.equal([...root.querySelectorAll('.selected-ring')].filter(visible).map(r => r.parentElement.dataset.node), ['q5'], 'Một Selected q5 độc lập Active q0');
        c.equal(styleOf(selected.querySelector('.selected-ring')).strokeDasharray, '5px, 4px', 'Selected có vòng nét đứt');
        root.querySelector('[data-node="q2"]').dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
        c.equal([...root.querySelectorAll('.selected-ring')].filter(visible).map(r => r.parentElement.dataset.node), ['q2'], 'Focus cũ không tạo Selected thứ hai');
        for (const mode of ['simplified','complete']) {
          root.querySelector(`[data-graph-mode="${mode}"]`).click();
          inspectVisualState(c, root, 'q0', null, mode);
          c.equal([...root.querySelectorAll('.graph-edges path')].every(p => styleOf(p).fill === 'none'), true, `${mode}: không fill kín`);
          const labels = [...root.querySelectorAll('.edge-label')];
          const overlaps = [];
          for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
            const a = labels[i].getBoundingClientRect(), b = labels[j].getBoundingClientRect();
            if (Math.min(a.right,b.right) > Math.max(a.left,b.left) && Math.min(a.bottom,b.bottom) > Math.max(a.top,b.top)) {
              overlaps.push([labels[i].parentElement.dataset.edge,labels[j].parentElement.dataset.edge]);
            }
          }
          c.equal(overlaps, [], `${mode}: bounding box nhãn cạnh không đè nhau`);
        }
        c.equal(simulator.getSnapshot(), before, 'Chọn node/đổi view không đổi phiên');
      }),
    test('Y08', 'Phát hiện CSS thiếu và DOM nhìn sai dù metadata đúng',
      'Tắt style.css; override fill/visibility/highlight/marker/đèn; giữ revision/id',
      'Mỗi sai lệch trả Inconsistent; khôi phục trả Consistent', (c, root, simulator) => {
        simulator.next();
        const document = root.ownerDocument, snapshot = simulator.getSnapshot();
        const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => new URL(l.href).pathname === new URL('../css/style.css', import.meta.url).pathname);
        // Vô hiệu CSSOM đã nạp: toggle link.disabled có thể khởi động tải lại bất đồng bộ sau BFCache.
        const sheet = link.sheet;
        try {
          sheet.disabled = true;
          c.equal(verifySnapshotDOM(root, snapshot).status, 'Inconsistent', 'Không kết luận đồng bộ khi thiếu stylesheet');
          c.equal([...root.querySelectorAll('.graph-edges path')].every(path => styleOf(path).fill === 'none'), true, 'SVG dự phòng: không fill kín khi mất CSS');
          c.equal([...root.querySelectorAll('.active-caption')].filter(visible).map(label => label.parentElement.dataset.node), ['q1'], 'SVG dự phòng: chỉ một Active');
          c.equal([...root.querySelectorAll('.node-name')].every(label => contrast(styleOf(label).fill, styleOf(label.parentElement.querySelector('.node-body')).fill) >= 4.5), true, 'SVG dự phòng: sáu tên đọc được');
        }
        finally { sheet.disabled = false; }
        const rules = [
          '.graph-edges path {fill:black!important}',
          '.edge-label {visibility:hidden!important}',
          '.node-name {fill:#d4edf1!important}',
          '.active-caption {visibility:visible!important}',
          '.active-caption {display:none!important}',
          '.selected-ring {visibility:visible!important}',
          '[data-edge][data-last="true"] path {stroke:#526b7e!important;stroke-width:1.6px!important}',
          '.transition-table [data-active="true"] > * {background:white!important}',
          '[data-cell][data-last="true"] {background:white!important;box-shadow:none!important}',
          '.dfa-graph marker path {fill:transparent!important}',
          '.intersection [data-bulb] {fill:black!important}',
        ];
        for (const rule of rules) {
          const override = document.createElement('style'); override.textContent = rule; document.head.append(override);
          try { c.equal(verifySnapshotDOM(root, snapshot).status, 'Inconsistent', rule); }
          finally { override.remove(); }
          c.equal(verifySnapshotDOM(root, snapshot).status, 'Consistent', 'Khôi phục CSS đúng');
        }
      }),
    test('Y09', '24 chuyển qua nút thật và computed styles; automatic, self-loop, view, selection',
      '24 fixtures; nút t/n/e/r; automatic trễ100s; q4/t; Simplified ẩn q1/n; 100 nút tner',
      'Màu đèn/node/edge/table/Active, log/revision/id đúng; một automatic; không lost/duplicate; view/selection không sửa session', (c, root, simulator, clock) => {
        const buttons = { t:'next', n:'night', e:'emergency', r:'reset' };
        const click = symbol => root.querySelector(`[data-command="${buttons[symbol]}"]`).click();
        for (const [id, from, input, to] of transitionFixtures) {
          click('r'); for (const symbol of reachabilityWitnesses[from]) click(symbol);
          click(input); const snapshot = simulator.getSnapshot();
          c.equal(snapshot.currentState, to, `${id}: đích oracle`);
          inspectVisualState(c, root, to, {from,input,to}, id);
          c.equal(verifySnapshotDOM(root, snapshot), {status:'Consistent', checkedRevision:snapshot.revision,transitionId:snapshot.transitionId,failures:[]}, `${id}: DOM thực, log, revision, ID`);
        }
        click('r'); root.querySelector('[data-command="start"]').click();
        const count = simulator.getSnapshot().transitionCount;
        clock.elapse(100000); clock.runNextLate();
        c.equal([simulator.getSnapshot().currentState,simulator.getSnapshot().transitionCount-count,clock.activeCount()], ['q1',1,1], 'Automatic trễ dài chỉ một chuyển');
        inspectVisualState(c,root,'q1',{from:'q0',input:'t',to:'q1'},'Automatic');
        click('n'); root.querySelector('[data-graph-mode="simplified"]').click();
        const before = simulator.getSnapshot();
        root.querySelector('[data-node="q5"]').dispatchEvent(new root.ownerDocument.defaultView.MouseEvent('click', {bubbles:true}));
        inspectVisualState(c,root,'q4',{from:'q1',input:'n',to:'q4'},'Cạnh ẩn');
        c.equal(visible(root.querySelector('[data-hidden-transition]')),true,'Thông báo cạnh ẩn thực sự hiển thị');
        c.equal(simulator.getSnapshot(),before,'View và Selected không đổi phiên');
        click('t'); inspectVisualState(c,root,'q4',{from:'q4',input:'t',to:'q4'},'Self-loop');
        root.querySelector('[data-graph-mode="complete"]').click(); click('r');
        const startId=simulator.getSnapshot().transitionId;
        for (const symbol of 'tner'.repeat(25)) click(symbol);
        c.equal(simulator.getSnapshot().transitionLog.slice(-100).map(e=>e.id),Array.from({length:100},(_,i)=>startId+i+1),'100 nút: không mất/nhân ID');
        inspectVisualState(c,root,'q0',{from:'q5',input:'r',to:'q0'},'100 nút');
        c.equal(verifySnapshotDOM(root,simulator.getSnapshot()).status,'Consistent','DOM cuối chuỗi 100 nút');
      }),
  ];
}
