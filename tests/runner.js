import { createSystemTests } from './system.test.js';
import { createPhase6Tests, verifyPhase6Navigation } from './phase6.test.js';
import * as runner from '../js/testing.js';
import { createAutomataTests } from './automata.test.js';
import { createTimerTests } from './timer.test.js';
import { createSimulatorTests } from './simulator.test.js';
import { createIntegrationTests, verifyF16Countdown } from './integration.test.js';
import { createVisualizationTests } from './visualization.test.js';
import { prepareSimulationFixture } from './dom-fixture.js';
import { createPageLifecycleTests } from './page-lifecycle.test.js';
import { createValidatorTests } from './validator.test.js';

// Document riêng nạp cả HTML và CSS sản phẩm, không chỉ sao chép phần main.
let createRoot = null;
let templateError = null;
let createDashboardRoot = null;
try {
  createRoot = await prepareSimulationFixture();
  createDashboardRoot = await prepareSimulationFixture({ selector: '#dashboard' });
} catch (error) { templateError = error.message; }

const cases = [
  ...createAutomataTests(runner).map(test => ({ ...test, phase: 2, group: `Phase 2 · ${test.group}` })),
  ...createTimerTests(),
  ...createSimulatorTests({ verifyF16DOM: c => verifyF16Countdown(c, { createRoot }) }),
  ...createIntegrationTests({ createRoot }),
  ...createVisualizationTests({ createRoot, verifyNavigation: c => verifyPhase6Navigation(c, createDashboardRoot) }),
  ...createPageLifecycleTests({ createRoot }),
  ...createValidatorTests({ createRoot: createDashboardRoot }),
  ...createPhase6Tests({ createRoot: createDashboardRoot }),
  ...createSystemTests({ createRoot: createDashboardRoot }),
];
let currentResults = runner.createTestRun(cases);
const runButton = document.querySelector('#run');
const clearButton = document.querySelector('#clear');
const message = document.querySelector('#message');
const resultBody = document.querySelector('#results');
const environment = document.querySelector('#environment');

function format(value) {
  return value === undefined ? 'undefined' : JSON.stringify(value, null, 2);
}
function appendValue(cell, value, label) {
  const text = format(value);
  const pre = document.createElement('pre');
  pre.textContent = text;
  if (text.length > 160 || label) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label || 'Xem dữ liệu';
    details.append(summary, pre);
    cell.append(details);
  } else cell.append(pre);
}
function render(results) {
  const totals = runner.summarizeResults(results);
  const summary = document.querySelector('#summary');
  summary.replaceChildren();
  for (const [label, value] of [
    ['Total Tests', totals.total], ['Executed', totals.executed], ['Passed', totals.passed],
    ['Failed', totals.failed], ['Not Run', totals.notRun],
    ['Pass Rate', totals.passRate === null ? '—' : `${totals.passRate.toFixed(1)}%`],
  ]) {
    const item = document.createElement('span');
    item.textContent = `${label}: ${value}`;
    summary.append(item);
  }
  document.querySelector('#groups').textContent = [...new Set(results.map(result => result.group))].map(group => {
    const counts = runner.summarizeResults(results.filter(result => result.group === group));
    return `${group}: ${counts.passed}/${counts.total} Pass, ${counts.failed} Fail, ${counts.notRun} Not Run`;
  }).join(' · ');
  const fragment = document.createDocumentFragment();
  for (const result of results) {
    const row = document.createElement('tr');
    row.id = result.id;
    for (const value of [result.id, `${result.group} · ${result.description}`, result.input, result.expected]) {
      const cell = document.createElement('td');
      appendValue(cell, value);
      row.append(cell);
    }
    const actualCell = document.createElement('td');
    if (result.actual === null) actualCell.textContent = 'Not Run';
    else {
      const passed = result.actual.filter(item => item.pass).length;
      appendValue(actualCell, result.actual, `${passed}/${result.actual.length} assertions đạt — chi tiết`);
      if (result.error) {
        const error = document.createElement('p');
        error.className = result.status === 'Fail' ? 'fail' : 'not-run';
        error.textContent = result.error;
        actualCell.append(error);
      }
    }
    const statusCell = document.createElement('td');
    statusCell.textContent = result.status;
    statusCell.className = { Pass: 'pass', Fail: 'fail', 'Not Run': 'not-run' }[result.status];
    row.append(actualCell, statusCell);
    fragment.append(row);
  }
  resultBody.replaceChildren(fragment);
  document.querySelector('[data-test-results]').textContent = JSON.stringify({ summary: totals, results });
}
function resetResults() {
  currentResults = runner.createTestRun(cases);
  render(currentResults);
  message.textContent = 'Chưa chạy ca nào. Bấm Run All để lấy kết quả thực tế.';
  environment.textContent = `Môi trường: ${navigator.userAgent}`;
}
function runSelected(phase = null) {
  const controls = [...document.querySelectorAll('.controls button')];
  controls.forEach(button => { button.disabled = true; });
  try {
    const selected = cases.filter(test => phase === null || test.phase === phase);
    const pending = runner.createTestRun(selected);
    currentResults = currentResults.map(result => pending.find(item => item.id === result.id) || result);
    render(currentResults);
    const results = runner.runAllTests(selected);
    currentResults = currentResults.map(result => results.find(item => item.id === result.id) || result);
    render(currentResults);
    message.textContent = 'Đã chạy nhóm đã chọn. Not Run có thể gồm ca mới đạt phần logic; mở chi tiết để xem phần còn thiếu.'
      + (templateError ? ` Không nạp được HTML cho test DOM: ${templateError}` : '');
    environment.textContent = `Lượt chạy: ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (Asia/Ho_Chi_Minh) · ${navigator.userAgent}`;
  } catch (error) {
    message.textContent = `Runner gặp lỗi: ${error.message}. Không có kết luận thành công cho lượt này.`;
  } finally { controls.forEach(button => { button.disabled = false; }); }
}
runButton.addEventListener('click', () => runSelected());
document.querySelector('#run-phase2').addEventListener('click', () => runSelected(2));
document.querySelector('#run-phase3').addEventListener('click', () => runSelected(3));
document.querySelector('#run-phase4').addEventListener('click', () => runSelected(4));
document.querySelector('#run-phase5').addEventListener('click', () => runSelected(5));
clearButton.addEventListener('click', resetResults);
resetResults();
runButton.disabled = false;
clearButton.disabled = false;
document.querySelector('#run-phase2').disabled = false;
document.querySelector('#run-phase3').disabled = false;
document.querySelector('#run-phase4').disabled = false;
document.querySelector('#run-phase5').disabled = false;
// URL tường minh chạy cùng suite trong headless; kết quả vẫn lấy từ assertion thực.
if (new URLSearchParams(location.search).get('run') === 'all') runSelected();

document.querySelector('#run-phase6').addEventListener('click', () => runSelected(6));
document.querySelector('#run-phase6').disabled = false;
