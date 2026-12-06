import { DFA, getTrafficLightOutput, checkAcceptance } from './automata.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let instanceCount = 0;
const meanings = Object.freeze({
  q0: 'Pha ưu tiên Bắc–Nam', q1: 'Pha cảnh báo Bắc–Nam',
  q2: 'Pha ưu tiên Đông–Tây', q3: 'Pha cảnh báo Đông–Tây',
  q4: 'Night · cảnh báo ban đêm', q5: 'Emergency · dừng khẩn cấp',
});
const colorNames = Object.freeze({ green: 'Xanh', yellow: 'Vàng', red: 'Đỏ', flashingYellow: 'Vàng nhấp nháy · cảnh báo' });

export const tupleKey = ({ from, input, to }) => `${from}/${input}/${to}`;

// Sinh duy nhất từ model; các bản ghi này chỉ phục vụ vẽ, không điều khiển DFA.
export function buildTransitionTuples(model = DFA) {
  return model.states.flatMap(from => model.alphabet.map(input =>
    Object.freeze({ from, input, to: model.transitions[from][input] })));
}

export function filterTransitions(tuples, mode, start = DFA.start) {
  if (!['complete', 'simplified'].includes(mode)) throw new RangeError('Chế độ đồ thị không hợp lệ.');
  // Rút gọn: giữ t, r và các đường vào Night/Emergency từ trạng thái bắt đầu.
  return mode === 'complete' ? tuples.slice() : tuples.filter(edge =>
    edge.input === 't' || edge.input === 'r' || edge.from === start);
}

export function groupTransitions(tuples) {
  const groups = new Map();
  for (const tuple of tuples) {
    const key = `${tuple.from}/${tuple.to}`;
    if (!groups.has(key)) groups.set(key, { from: tuple.from, to: tuple.to, tuples: [] });
    groups.get(key).tuples.push(tuple);
  }
  return [...groups.values()];
}

export function getModelStatistics(model = DFA) {
  return { states: model.states.length, symbols: model.alphabet.length,
    transitions: buildTransitionTuples(model).length, accepting: model.accept.length };
}

export function createGraphRenderer(root, { onViewChange = () => {} } = {}) {
  const document = root.ownerDocument;
  const prefix = `dfa-graph-${++instanceCount}`;
  const tuples = buildTransitionTuples();
  const host = root.querySelector('[data-graph-canvas]');
  const info = root.querySelector('[data-selected-info]');
  const controls = [...root.querySelectorAll('[data-graph-mode]')];
  const cleanups = [];
  let mode = 'complete';
  let selected = DFA.start;
  let lastSnapshot = null;
  let lastState = null;
  let lastTransitionId = -1;
  let visible = [];
  const nodes = new Map();
  const positions = new Map(DFA.states.map((state, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 3;
    return [state, { x: 360 + 245 * Math.cos(angle), y: 310 + 230 * Math.sin(angle) }];
  }));
  function svgElement(tag, attributes = {}, text = null) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    if (text !== null) element.textContent = text;
    return element;
  }
  function listen(element, event, callback) {
    element.addEventListener(event, callback);
    cleanups.push(() => element.removeEventListener(event, callback));
  }
  const svg = svgElement('svg', { viewBox: '0 -35 720 690', class: 'dfa-graph', role: 'group', 'font-family': 'system-ui, sans-serif', 'aria-labelledby': `${prefix}-title ${prefix}-desc` });
  svg.append(svgElement('title', { id: `${prefix}-title` }, 'Đồ thị DFA tương tác'),
    svgElement('desc', { id: `${prefix}-desc` }, 'Tab đến node để xem thông tin; không thay đổi trạng thái mô phỏng. Active có nhãn chữ, Selected có vòng nét đứt.'));
  const defs = svgElement('defs');
  for (const [name, color] of [['arrow', '#526b7e'], ['last', '#a34508']]) {
    const marker = svgElement('marker', { id: `${prefix}-${name}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto', markerUnits: 'userSpaceOnUse' });
    marker.append(svgElement('path', { d: 'M0 0L10 5L0 10Z', fill: color })); defs.append(marker);
  }
  svg.append(defs);
  const edgeLayer = svgElement('g', { class: 'graph-edges' }); svg.append(edgeLayer);
  const startPosition = positions.get(DFA.start);
  // Presentation attributes là lớp dự phòng nếu stylesheet không nạp; không dùng hidden của HTML cho SVG.
  svg.append(svgElement('path', { d: `M${startPosition.x - 100} ${startPosition.y}H${startPosition.x - 35}`, class: 'start-arrow', fill: 'none', stroke: '#526b7e', 'stroke-width': 1.6, 'data-start-target': DFA.start, 'marker-end': `url(#${prefix}-arrow)` }),
    svgElement('text', { x: startPosition.x - 105, y: startPosition.y - 10, class: 'start-label', fill: '#405e71', 'font-size': 13 }, 'Start'));
  for (const state of DFA.states) {
    const { x, y } = positions.get(state);
    const node = svgElement('g', { transform: `translate(${x} ${y})`, 'data-node': state, role: 'button', tabindex: 0, 'aria-label': `${state}: ${meanings[state]}. Xem thông tin`, 'aria-pressed': 'false' });
    node.append(svgElement('circle', { r: 46, class: 'focus-ring', fill: 'none', stroke: '#175f70', 'stroke-width': 2, visibility: 'hidden' }),
      svgElement('circle', { r: 41, class: 'selected-ring', fill: 'none', stroke: '#a34508', 'stroke-width': 2, 'stroke-dasharray': '5 4', visibility: 'hidden' }),
      svgElement('circle', { r: 32, class: 'node-body', fill: '#fff', stroke: '#526b7e', 'stroke-width': 2 }));
    if (DFA.accept.includes(state)) node.append(svgElement('circle', { r: 25, class: 'accept-ring', fill: 'none', stroke: '#526b7e', 'stroke-width': 1.5, 'data-accept-ring': state }));
    node.append(svgElement('text', { class: 'node-name', y: 6, 'text-anchor': 'middle', fill: '#172b40', 'font-size': 19, 'font-weight': 750 }, state),
      svgElement('text', { class: 'active-caption', y: 62, 'text-anchor': 'middle', fill: '#175f70', 'font-size': 14, visibility: 'hidden' }, 'Active'));
    listen(node, 'click', () => select(state));
    listen(node, 'focus', () => select(state));
    listen(node, 'keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(state); }
    });
    nodes.set(state, node); svg.append(node);
  }
  host.replaceChildren(svg);

  // Đường cong được tính theo vị trí, không có danh sách cạnh viết tay.
  function geometry(from, to) {
    const a = positions.get(from), b = positions.get(to);
    if (from === to) {
      const dx = (a.x - 360) / 245, dy = (a.y - 310) / 230;
      const px = -dy, py = dx;
      const point = (out, side) => `${a.x + dx * out + px * side} ${a.y + dy * out + py * side}`;
      return { d: `M${point(24, -21)}C${point(103, -62)} ${point(103, 62)} ${point(24, 21)}`, x: a.x + dx * 93, y: a.y + dy * 93 };
    }
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const bend = length > 420 ? 86 : 38;
    const cx = (a.x + b.x) / 2 - dy / length * bend;
    const cy = (a.y + b.y) / 2 + dx / length * bend;
    const trim = (p, other, radius) => {
      const distance = Math.hypot(other.x - p.x, other.y - p.y);
      return { x: p.x + (other.x - p.x) / distance * radius, y: p.y + (other.y - p.y) / distance * radius };
    };
    const start = trim(a, { x: cx, y: cy }, 34), end = trim(b, { x: cx, y: cy }, 36);
    // Đặt nhãn gần phía nguồn hơn để giảm giao nhau tại tâm giữa các dây cung.
    const t = .36, u = 1 - t;
    return { d: `M${start.x} ${start.y}Q${cx} ${cy} ${end.x} ${end.y}`,
      x: u * u * start.x + 2 * u * t * cx + t * t * end.x,
      y: u * u * start.y + 2 * u * t * cy + t * t * end.y };
  }
  function drawEdges() {
    visible = filterTransitions(tuples, mode);
    const fragment = document.createDocumentFragment();
    for (const group of groupTransitions(visible)) {
      const { d, x, y } = geometry(group.from, group.to);
      const element = svgElement('g', { 'data-edge': `${group.from}/${group.to}`, 'data-loop': group.from === group.to });
      const path = svgElement('path', { d, fill: 'none', stroke: '#526b7e', 'stroke-width': 1.6, 'marker-end': `url(#${prefix}-arrow)` });
      const label = svgElement('text', { x, y: y - 6, 'text-anchor': 'middle', class: 'edge-label', fill: '#273f52', 'font-size': 15, 'paint-order': 'stroke', stroke: '#fbfdfe', 'stroke-width': 6, 'stroke-linejoin': 'round' });
      group.tuples.forEach((tuple, index) => {
        if (index) label.append(document.createTextNode(', '));
        label.append(svgElement('tspan', { 'data-tuple': tupleKey(tuple), 'data-from': tuple.from, 'data-input': tuple.input, 'data-to': tuple.to }, tuple.input));
      });
      element.append(svgElement('title', {}, group.tuples.map(t => `δ(${t.from}, ${t.input}) = ${t.to}`).join('; ')), path, label);
      fragment.append(element);
    }
    edgeLayer.replaceChildren(fragment);
    placeLabels();
    root.dataset.graphView = mode;
    root.querySelector('[data-graph-description]').textContent = mode === 'complete'
      ? `Complete View · đầy đủ ${tuples.length} phép chuyển; nhãn cùng nguồn–đích được gộp.`
      : `Simplified View · đồ thị rút gọn, ${visible.length}/${tuples.length} phép chuyển. Giữ t, r và n/e từ ${DFA.start}; không biểu diễn toàn bộ δ.`;
    for (const control of controls) control.setAttribute('aria-pressed', String(control.dataset.graphMode === mode));
  }
  function placeLabels() {
    // Chọn vị trí dọc cạnh theo kích thước chữ thật; không thay đổi tuple hoặc đường chuyển.
    const reserved = [...positions.values()].flatMap(({ x, y }) => [
      { x: x - 46, y: y - 46, width: 92, height: 92 },
      { x: x - 25, y: y + 48, width: 50, height: 20 },
    ]);
    const boxOf = label => {
      const box = label.getBBox();
      return { x: box.x - 4, y: box.y - 4, width: box.width + 8, height: box.height + 8 };
    };
    const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    reserved.push(boxOf(svg.querySelector('.start-label')));
    for (const edge of edgeLayer.children) if (edge.dataset.loop === 'true') reserved.push(boxOf(edge.querySelector('text')));
    for (const edge of edgeLayer.children) {
      if (edge.dataset.loop === 'true') continue;
      const path = edge.querySelector('path'), label = edge.querySelector('text');
      const length = path.getTotalLength();
      let best = null;
      for (const fraction of [.36, .5, .22, .64, .78]) {
        const point = path.getPointAtLength(length * fraction);
        label.setAttribute('x', point.x); label.setAttribute('y', point.y - 8);
        const box = boxOf(label), collisions = reserved.filter(other => overlaps(box, other)).length;
        if (!best || collisions < best.collisions) best = { x: point.x, y: point.y - 8, box, collisions };
        if (!collisions) break;
      }
      label.setAttribute('x', best.x); label.setAttribute('y', best.y);
      reserved.push(best.box);
    }
  }
  function select(state) {
    selected = state;
    for (const [name, node] of nodes) {
      node.dataset.selected = String(name === selected);
      node.setAttribute('aria-pressed', String(name === selected));
      node.querySelector('.selected-ring').setAttribute('visibility', name === selected ? 'visible' : 'hidden');
    }
    const output = getTrafficLightOutput(state);
    info.dataset.selectedState = state;
    const values = { state, meaning: meanings[state], northSouth: colorNames[output.northSouth], eastWest: colorNames[output.eastWest], accepting: checkAcceptance(state) ? 'Có · thuộc F' : 'Không · ngoài F' };
    for (const element of info.querySelectorAll('[data-selected]')) element.textContent = values[element.dataset.selected];
    const list = info.querySelector('[data-outgoing]');
    list.replaceChildren(...tuples.filter(t => t.from === state).map(tuple => {
      const item = document.createElement('li'); item.textContent = `δ(${tuple.from}, ${tuple.input}) = ${tuple.to}`; return item;
    }));
    root.querySelector('[data-selection-summary]').textContent = `Selected: ${state} · chỉ xem thông tin`;
    onViewChange();
  }
  function highlight(snapshot) {
    for (const [state, node] of nodes) {
      const active = state === snapshot.currentState;
      node.dataset.active = String(active);
      node.querySelector('.active-caption').setAttribute('visibility', active ? 'visible' : 'hidden');
      const body = node.querySelector('.node-body');
      body.setAttribute('fill', active ? '#d4edf1' : '#fff');
      body.setAttribute('stroke', active ? '#175f70' : '#526b7e');
      body.setAttribute('stroke-width', active ? '4' : '2');
    }
    const event = (snapshot.lastTransition ?? snapshot.transitionLog.at(-1));
    const key = event ? tupleKey(event) : null;
    for (const edge of edgeLayer.children) {
      let active = false;
      for (const label of edge.querySelectorAll('[data-tuple]')) {
        const last = label.dataset.tuple === key; label.dataset.last = String(last); active ||= last;
        label.setAttribute('fill', last ? '#9b3c05' : '#273f52');
        label.setAttribute('text-decoration', last ? 'underline' : 'none');
      }
      edge.dataset.last = String(active);
      edge.querySelector('path').setAttribute('marker-end', `url(#${prefix}-${active ? 'last' : 'arrow'})`);
      edge.querySelector('path').setAttribute('stroke', active ? '#a34508' : '#526b7e');
      edge.querySelector('path').setAttribute('stroke-width', active ? '3.5' : '1.6');
    }
    root.querySelector('[data-last-expression]').textContent = event?.expression ?? 'Chưa có phép chuyển';
    const hidden = Boolean(event && !visible.some(tuple => tupleKey(tuple) === key));
    root.querySelector('[data-hidden-transition]').hidden = !hidden;
    root.querySelector('[data-active-summary]').textContent = `Active: ${snapshot.currentState}`;
  }
  function render(snapshot) {
    lastSnapshot = snapshot;
    if (lastState !== snapshot.currentState || lastTransitionId !== snapshot.transitionId) {
      highlight(snapshot); lastState = snapshot.currentState; lastTransitionId = snapshot.transitionId;
    }
    root.dataset.revision = String(snapshot.revision);
    root.dataset.transitionId = String(snapshot.transitionId);
  }
  for (const control of controls) listen(control, 'click', () => {
    mode = control.dataset.graphMode; drawEdges();
    if (lastSnapshot) highlight(lastSnapshot);
    onViewChange();
  });
  drawEdges(); select(selected);
  return Object.freeze({ render, dispose() { for (const cleanup of cleanups) cleanup(); host.replaceChildren(); } });
}
