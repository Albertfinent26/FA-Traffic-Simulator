// Kiểm tra presentation thực tế sau render; palette ở đây không phải bảng δ hoặc λ.
// Không dùng kết quả này để điều khiển simulator hoặc suy ra an toàn giao thông.
export function checkRenderedStyles(root, snapshot) {
  const failures = [];
  const expect = (condition, message) => { if (!condition) failures.push(message); };
  const all = selector => [...root.querySelectorAll(selector)];
  const document = root.ownerDocument;
  const styles = new Map();
  const styleOf = element => {
    if (!element) return null;
    if (!styles.has(element)) styles.set(element, document.defaultView.getComputedStyle(element));
    return styles.get(element);
  };
  const visible = element => {
    if (!element) return false;
    for (let node = element; node?.nodeType === 1; node = node.parentElement) {
      const style = styleOf(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    }
    return true;
  };
  const contrast = (first, second) => {
    const luminance = color => {
      const channels = color?.match(/[\d.]+/g)?.map(Number);
      if (!channels || channels.length < 3 || (channels.length === 4 && channels[3] !== 1)) return NaN;
      return channels.slice(0, 3).reduce((sum, channel, index) => {
        const value = channel / 255;
        return sum + (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4) * [.2126,.7152,.0722][index];
      }, 0);
    };
    const a = luminance(first), b = luminance(second);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  };
  for (const name of ['style', 'traffic', 'responsive']) {
    const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(element => new URL(element.href).pathname.endsWith(`/css/${name}.css`));
    let loaded = false;
    try { loaded = Boolean(link && !link.disabled && link.sheet && !link.sheet.disabled && link.sheet.cssRules.length); } catch { /* CSS không đọc được thì chưa xác minh. */ }
    expect(loaded, `CSS ${name}: chưa nạp/không kiểm tra được`);
  }
  for (const name of ['graph', 'table']) {
    expect(styleOf(root.querySelector(`[data-view="${name}"]`))?.getPropertyValue('--dfa-style-version').trim() === '2', `${name}: thiếu CSS Phase 4`);
  }
  const graph = root.querySelector('.dfa-graph');
  expect(visible(graph), 'Graph: bị ẩn');
  for (const node of all('[data-node]')) {
    const body = styleOf(node.querySelector('.node-body')), name = node.querySelector('.node-name');
    const active = node.dataset.node === snapshot.currentState;
    expect(visible(name) && contrast(styleOf(name)?.fill, body?.fill) >= 4.5, `Graph ${node.dataset.node}: tên không đọc được`);
    expect(body?.fill === (active ? 'rgb(212, 237, 241)' : 'rgb(255, 255, 255)') &&
      Number.parseFloat(body?.strokeWidth) > 0 && contrast(body?.stroke, body?.fill) >= 3, `Graph ${node.dataset.node}: sai nền/viền`);
  }
  const activeLabels = all('.active-caption').filter(visible);
  expect(activeLabels.length === 1 && activeLabels[0].parentElement.dataset.node === snapshot.currentState, 'Graph: nhãn Active hiển thị sai');
  const selectedRings = all('.selected-ring').filter(visible);
  const selected = root.querySelector('[data-selected-info]')?.dataset.selectedState;
  expect(selectedRings.length === 1 && selectedRings[0].parentElement.dataset.node === selected &&
    styleOf(selectedRings[0]).strokeDasharray !== 'none', 'Graph: Selected hiển thị sai');
  const accept = styleOf(root.querySelector('.accept-ring'));
  expect(accept?.fill === 'none' && accept?.stroke !== 'none' && Number.parseFloat(accept?.strokeWidth) > 0, 'Graph: vòng chấp nhận không đọc được');
  for (const path of all('.graph-edges path, .start-arrow')) {
    const last = path.parentElement.dataset.last === 'true';
    const stroke = last ? 'rgb(163, 69, 8)' : 'rgb(82, 107, 126)';
    const style = styleOf(path);
    expect(visible(path) && style.fill === 'none' && style.stroke === stroke && Number.parseFloat(style.strokeWidth) === (last ? 3.5 : 1.6), 'Graph: fill/stroke/highlight cạnh sai');
    const markerId = style.markerEnd.match(/#([^"')]+)["']?\)/)?.[1];
    const marker = markerId ? document.getElementById(markerId) : null;
    expect(marker?.closest('svg') === graph && visible(marker?.querySelector('path')) && styleOf(marker?.querySelector('path'))?.fill === stroke &&
      Number(marker?.getAttribute('markerWidth')) > 0 && Number(marker?.getAttribute('markerHeight')) > 0, 'Graph: marker thiếu hoặc sai màu');
  }
  for (const label of all('.edge-label, .start-label, .active-caption')) {
    expect(contrast(styleOf(label).fill, 'rgb(251, 253, 254)') >= 4.5, 'Graph: màu chữ thiếu tương phản');
    if (!label.classList.contains('active-caption')) expect(visible(label), 'Graph: nhãn cạnh/Start bị ẩn');
  }
  for (const label of all('[data-tuple][data-last="true"]')) {
    expect(styleOf(label).fill === 'rgb(155, 60, 5)' && styleOf(label).textDecorationLine.includes('underline'), 'Graph: nhãn chuyển không highlight');
  }
  const rowLabels = all('.row-active-label').filter(visible);
  expect(rowLabels.length === 1 && rowLabels[0].closest('[data-state-row]').dataset.stateRow === snapshot.currentState, 'Table: Active không hiển thị đúng');
  expect(styleOf(root.querySelector(`[data-state-row="${snapshot.currentState}"] th`))?.backgroundColor === 'rgb(224, 241, 243)', 'Table: current row không highlight');
  const event = (snapshot.lastTransition ?? snapshot.transitionLog.at(-1)), stars = all('.last-cell-label').filter(visible);
  expect(event ? stars.length === 1 && stars[0].closest('[data-cell]').dataset.cell === `${event.from}/${event.input}` : stars.length === 0, 'Table: dấu ô cuối hiển thị sai');
  if (event) {
    const cell = styleOf(root.querySelector(`[data-cell="${event.from}/${event.input}"]`));
    expect(cell?.backgroundColor === 'rgb(255, 240, 220)' && cell?.boxShadow.includes('inset'), 'Table: ô cuối không highlight');
  }
  const palette = { red: 'rgb(255, 100, 100)', yellow: 'rgb(255, 204, 82)', green: 'rgb(72, 220, 176)' };
  const inactive = 'rgb(53, 69, 82)';
  for (const signal of all('[data-signal-axis]')) {
    const output = snapshot.output[signal.dataset.signalAxis];
    for (const bulb of signal.querySelectorAll('[data-bulb]')) {
      const style = styleOf(bulb), color = bulb.dataset.bulb;
      let correct;
      if (output === 'flashingYellow' && color === 'yellow') {
        const reduced = document.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
        correct = style.animationName === (reduced ? 'none' : 'warning-blink') &&
          (style.fill === palette.yellow || (!reduced && style.fill === inactive));
      } else correct = style.fill === (color === output ? palette[color] : inactive) && style.animationName === 'none';
      expect(visible(bulb) && correct, `Đèn ${signal.dataset.signalAxis}/${color}: computed fill/blink sai`);
    }
  }
  return failures;
}
