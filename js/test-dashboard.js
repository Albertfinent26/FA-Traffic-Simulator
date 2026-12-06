import * as testing from './testing.js';
import { createAutomataTests } from '../tests/automata.test.js';
import { createSimulatorTests } from '../tests/simulator.test.js';

const dashboardCases = () => [...createAutomataTests(testing),
  ...createSimulatorTests().filter(test => ['F04','F05','F07','F26','Z06'].includes(test.id))];

// JSON không biểu diễn undefined/NaN/Infinity; ghi kiểu tường minh để không mất dữ liệu kiểm thử.
function serialize(value) {
  return JSON.parse(JSON.stringify(value, (_key, item) => {
    if (item === undefined) return { type: 'undefined' };
    if (typeof item === 'number' && !Number.isFinite(item)) return { type: 'number', value: String(item) };
    return item;
  }));
}

// Suite dùng hàm thật và oracle độc lập. Không đọc artifact hay điều khiển hai phiên đang chạy.
export function createDashboardRun({
  cases = dashboardCases(),
  now = () => new Date().toISOString(),
  environment = () => ({ userAgent: globalThis.navigator?.userAgent ?? 'JavaScript' }),
} = {}) {
  let results = testing.createTestRun(cases);
  let timestamp = null;
  const snapshot = () => serialize({
    schemaVersion: 1, timestamp, environment: environment(),
    summary: testing.summarizeResults(results), results,
  });
  return Object.freeze({
    run(group = 'all') {
      const prefixes = { transitions: ['T'], strings: ['S'], properties: ['P'] };
      if (group !== 'all' && !prefixes[group]) throw new RangeError('Nhóm kiểm thử không hợp lệ');
      const selected = cases.filter(test => group === 'all' || prefixes[group].some(prefix => test.id.startsWith(prefix)));
      const executed = testing.runAllTests(selected);
      results = results.map(row => executed.find(test => test.id === row.id) ?? row);
      timestamp = now();
      return snapshot();
    },
    snapshot,
    reset() { results = testing.createTestRun(cases); timestamp = null; return snapshot(); },
  });
}

export function downloadJSON(data, document, {
  createURL = blob => URL.createObjectURL(blob),
  revokeURL = url => URL.revokeObjectURL(url),
  schedule = callback => setTimeout(callback, 1000),
} = {}) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
  const url = createURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = 'fa-traffic-tests.json';
  document.body.append(link);
  try { link.click(); }
  finally { link.remove(); schedule(() => revokeURL(url)); }
}

export function mountTestDashboard(root, {
  run = createDashboardRun(), download = data => downloadJSON(data, root.ownerDocument),
} = {}) {
  const document = root.ownerDocument, cleanups = [];
  const labels = { total: 'Total Tests', executed: 'Executed', passed: 'Passed', failed: 'Failed', notRun: 'Not Run', passRate: 'Pass Rate' };
  function render() {
    const data = run.snapshot(), summary = root.querySelector('[data-dashboard-summary]');
    summary.replaceChildren();
    for (const [key, value] of Object.entries(data.summary)) {
      const span = document.createElement('span');
      const text = key === 'passRate' ? (value === null ? '—' : value.toFixed(1) + '%') : value;
      span.textContent = `${labels[key]}: ${text}`;
      summary.append(span);
    }
    const body = root.querySelector('[data-dashboard-results]');
    body.replaceChildren(...data.results.map(result => {
      const row = document.createElement('tr');
      row.dataset.testId = result.id;
      for (const value of [result.id, result.description, result.input, result.expected, result.actual, result.status]) {
        const td = document.createElement('td');
        const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
        if (text?.length > 100) {
          const details = document.createElement('details'), title = document.createElement('summary'), pre = document.createElement('pre');
          title.textContent = 'Xem chi tiết';
          pre.textContent = text.slice(0, 12000) + (text.length > 12000 ? '\n… Xem đầy đủ trong JSON export.' : '');
          details.append(title, pre); td.append(details);
        } else td.textContent = text ?? 'Not Run';
        row.append(td);
      }
      if (result.error) {
        const error = document.createElement('p'); error.textContent = result.error; row.children[4].append(error);
      }
      return row;
    }));
    root.querySelector('[data-dashboard-time]').textContent = data.timestamp
      ? `Lượt chạy: ${data.timestamp}` : 'Chưa thực thi. Các ca chưa chạy được giữ Not Run.';
  }
  function listen(selector, callback) {
    const element = root.querySelector(selector);
    element.addEventListener('click', callback);
    cleanups.push(() => element.removeEventListener('click', callback));
  }
  for (const button of root.querySelectorAll('[data-dashboard-run]')) {
    listen(`[data-dashboard-run="${button.dataset.dashboardRun}"]`, () => { run.run(button.dataset.dashboardRun); render(); });
  }
  listen('[data-dashboard-reset]', () => { run.reset(); render(); });
  listen('[data-dashboard-export]', () => {
    const notice = root.querySelector('[data-dashboard-notice]');
    try { download(run.snapshot()); notice.textContent = 'Đã yêu cầu tải JSON cục bộ của lượt hiện hành.'; }
    catch (error) { notice.textContent = `Không xuất được: ${error.message}`; }
  });
  render();
  return { run, dispose() { cleanups.forEach(cleanup => cleanup()); } };
}
