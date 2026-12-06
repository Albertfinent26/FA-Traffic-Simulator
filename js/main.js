import { createSimulator } from './simulator.js';
import { createTrafficRenderer } from './traffic.js';
import { createGraphRenderer, getModelStatistics } from './graph.js';
import { createTableRenderer } from './table.js';
import { verifySnapshotDOM } from './consistency.js';
import { mountValidator } from './validator-ui.js';
import { createStorage } from './storage.js';
import { mountHistory } from './history.js';
import { filterLog, mountLogControls } from './log.js';
import { mountTestDashboard } from './test-dashboard.js';

// Hai root riêng: renderer/selector của phiên này không nhìn thấy DOM phiên kia.
export function mountDashboard(root, { simulation = {}, validation = {}, storage = createStorage({getStorage:()=>null}), dashboard = {} } = {}) {
  const loaded = storage.loadConfiguration(), status = root.querySelector('[data-storage-status]');
  status.textContent = loaded.message;
  const live = mountSimulation(root.querySelector('#simulation-app'), {
    ...simulation, simulator: simulation.simulator ?? createSimulator({initialConfiguration:loaded.value}),
    onConfiguration: configuration => { status.textContent = storage.saveConfiguration(configuration).message; },
  });
  const recognition = mountValidator(root.querySelector('#validator-app'), validation);
  const history = mountHistory(root.querySelector('#validator-app'), recognition.validator, storage);
  const testing = mountTestDashboard(root.querySelector('#testing-dashboard'), dashboard);
  const links = [...root.querySelectorAll('[data-nav], [data-validator-link], [data-section-link]')];
  const cleanups = [];
  for (const link of [...links, ...root.querySelectorAll('[data-start-link]')]) {
    const navigate = event => {
      if (link.hasAttribute('data-validator-link') || link.hasAttribute('data-section-link')) {
        event.preventDefault();
        const target = root.querySelector(link.getAttribute('href'));
        target.scrollIntoView({ block: 'start', behavior: 'instant' }); target.focus({ preventScroll: true });
      }
      for (const item of links) {
        const href = link.getAttribute('href');
        const activeHref = item.hasAttribute('data-primary-nav') && ['#visualization','#transition-table','#transition-log'].includes(href) ? '#simulation' : href;
        if (item.getAttribute('href') === activeHref) item.setAttribute('aria-current', 'location'); else item.removeAttribute('aria-current');
      }
    };
    link.addEventListener('click', navigate); cleanups.push(() => link.removeEventListener('click', navigate));
  }
  let disposed = false;
  return Object.freeze({ simulator: live.simulator, validator: recognition.validator, history, testing,
    handleVisibility(hidden) { live.simulator.handleVisibility(hidden); recognition.validator.handleVisibility(hidden); },
    refresh() { if (!disposed) { live.refresh(); recognition.refresh(); } },
    dispose() { if (disposed) return; disposed = true; cleanups.forEach(cleanup => cleanup()); history.dispose(); testing.dispose(); live.dispose(); recognition.dispose(); },
  });
}

export function bindVisibility(simulator, target) {
  const onVisibility = () => simulator.handleVisibility(target.visibilityState === 'hidden');
  target.addEventListener('visibilitychange', onVisibility);
  return () => target.removeEventListener('visibilitychange', onVisibility);
}

export function mountSimulation(root, { simulator = createSimulator(), visibilityTarget = root.ownerDocument, onConfiguration = () => {}, clipboard = {} } = {}) {
  const document = root.ownerDocument;
  const renderer = createTrafficRenderer(root);
  let renderedSnapshot = null;
  const graph = createGraphRenderer(root.querySelector('[data-view="graph"]'), { onViewChange: () => {
    if (renderedSnapshot) showVerification(renderedSnapshot);
  } });
  const table = createTableRenderer(root.querySelector('[data-view="table"]'));
  const statistics = getModelStatistics();
  for (const element of root.querySelectorAll('[data-model-stat]')) element.textContent = String(statistics[element.dataset.modelStat]);
  const buttons = [...root.querySelectorAll('[data-command]')];
  const form = root.querySelector('[data-configuration]');
  const fields = [...form.querySelectorAll('input')];
  const message = root.querySelector('[data-message]');
  const logBody = root.querySelector('[data-log-body]');
  const cleanups = [];
  let lastLogId = -1;
  let lastLog = null, lastFilter = null;
  let lastConfiguration = null;
  const viewChecks = new Map();
  function showVerification(snapshot) {
    const result = verifySnapshotDOM(root, snapshot);
    const status = root.querySelector('[data-dom-consistency]');
    status.textContent = `${result.status} · revision ${result.checkedRevision} · transition ${result.transitionId}`;
    status.dataset.status = result.status;
    root.querySelector('[data-consistency-details]').textContent = result.failures.join('; ');
    return result;
  }
  function listen(target, event, listener) {
    target.addEventListener(event, listener);
    cleanups.push(() => target.removeEventListener(event, listener));
  }
  function clearErrors() {
    for (const field of fields) {
      field.removeAttribute('aria-invalid');
      root.querySelector(`[data-error="${field.name}"]`).textContent = '';
    }
  }
  function render(snapshot) {
    renderedSnapshot = snapshot;
    renderer.render(snapshot);
    graph.render(snapshot);
    table.render(snapshot);
    const values = {
      currentState: snapshot.currentState, previousState: snapshot.previousState ?? '—', lastInput: snapshot.lastInput ?? '—',
      mode: snapshot.mode, runStatus: snapshot.runStatus,
      remaining: snapshot.timer.displaySeconds === null ? '—' : `${snapshot.timer.displaySeconds}`,
      acceptance: snapshot.acceptance ? 'Accepted · thuộc F' : 'Not accepting · ngoài F',
      safety: snapshot.safety.safe ? 'Đạt bất biến màu đèn' : 'Vi phạm bất biến màu đèn',
      transitions: snapshot.transitionCount, cycles: snapshot.completedCycles,
    };
    for (const element of root.querySelectorAll('[data-value]')) element.textContent = String(values[element.dataset.value]);
    for (const button of buttons) {
      const command = button.dataset.command;
      button.disabled = command === 'start' ? !['idle','paused'].includes(snapshot.runStatus)
        : command === 'pause' ? snapshot.runStatus !== 'running'
        : command === 'resume' ? snapshot.runStatus !== 'paused' : false;
    }
    root.querySelector('[data-timer-note]').textContent = snapshot.runStatus === 'suspended'
      ? 'Night/Emergency không chạy timer pha. Dùng Reset để về q0; Start/Resume tạm vô hiệu.'
      : 'Tốc độ 1×. Tab bị ẩn sẽ Pause; khi trở lại, bấm Resume để tiếp tục.';
    if (lastConfiguration !== snapshot.configuration) {
      for (const field of fields) field.value = String(snapshot.configuration[field.name]);
      lastConfiguration = snapshot.configuration;
    }
    // Log chỉ dựng lại khi có phép chuyển, không theo 10 tick/giây.
    const filterInput = root.querySelector('[data-log-filter-input]')?.value ?? '', filterTarget = root.querySelector('[data-log-filter-target]')?.value ?? '';
    const filterKey = filterInput + '/' + filterTarget;
    if (lastLogId !== snapshot.transitionId || lastLog !== snapshot.transitionLog || lastFilter !== filterKey) {
      const fragment = document.createDocumentFragment();
      const visible = filterLog(snapshot.transitionLog,filterInput,filterTarget);
      for (const event of [...visible].reverse()) {
        const row = document.createElement('tr');
        row.dataset.eventId = String(event.id); row.dataset.eventRevision = String(event.revision);
        for (const value of [event.id, event.timestampISO, event.source, event.from, event.input, event.to, event.expression, event.revision]) {
          const cell = document.createElement('td'); cell.textContent = String(value); row.append(cell);
        }
        const viewCell = document.createElement('td'); viewCell.dataset.viewCheck = String(event.id);
        const check = viewChecks.get(event.id);
        viewCell.textContent = check ? `${check.status} @ ${check.checkedRevision}` : 'Not Checked';
        const controllerCell = document.createElement('td'); controllerCell.textContent = event.consistency.status;
        row.append(viewCell, controllerCell);
        fragment.append(row);
      }
      logBody.replaceChildren(fragment);
      root.querySelector('[data-log-empty]').hidden = visible.length > 0;
      root.querySelector('[data-log-count]').textContent = `${visible.length}/${snapshot.transitionLog.length} bản ghi đang xem · tối đa 500 · ID ${visible.at(-1)?.id ?? '—'} → ${visible[0]?.id ?? '—'}`;
      lastLogId = snapshot.transitionId; lastLog = snapshot.transitionLog; lastFilter = filterKey;
    }
    for (const view of root.querySelectorAll('[data-view="traffic"], [data-view="info"], [data-view="log"]')) {
      view.dataset.revision = String(snapshot.revision); view.dataset.transitionId = String(snapshot.transitionId);
    }
    const result = showVerification(snapshot);
    const event = snapshot.transitionLog.at(-1);
    // Không gán kiểm tra ở tick mới cho revision cũ của sự kiện.
    if (event && event.revision === snapshot.revision && !viewChecks.has(event.id)) {
      viewChecks.set(event.id, result);
      const cell = root.querySelector(`[data-view-check="${event.id}"]`);
      if (cell) cell.textContent = `${result.status} @ ${result.checkedRevision}`;
      const retained = new Set(snapshot.transitionLog.map(item => item.id));
      for (const id of viewChecks.keys()) if (!retained.has(id)) viewChecks.delete(id);
    }
  }
  const navigation = [...root.querySelectorAll('[data-nav]')];
  for (const link of root.querySelectorAll('[data-nav], [data-start-link]')) listen(link, 'click', event => {
    const target = root.querySelector(link.getAttribute('href'));
    if (!target) return;
    event.preventDefault();
    for (const item of navigation) {
      if (item.getAttribute('href') === link.getAttribute('href')) item.setAttribute('aria-current', 'location');
      else item.removeAttribute('aria-current');
    }
    target.scrollIntoView({ block: 'start', behavior: 'instant' }); target.focus({ preventScroll: true });
  });
  for (const button of buttons) listen(button, 'click', () => {
    try {
      simulator[button.dataset.command]();
      message.textContent = `Đã thực hiện ${button.textContent.trim()}.`;
    } catch (error) { message.textContent = `Không thực hiện được: ${error.message}`; }
  });
  listen(form, 'submit', event => {
    event.preventDefault(); clearErrors();
    const configuration = Object.fromEntries(fields.map(field => [field.name, field.value.trim() === '' ? NaN : Number(field.value)]));
    const result = simulator.applyConfiguration(configuration);
    if (result.valid) { onConfiguration(result.configuration); message.textContent = 'Đã áp dụng toàn bộ thời lượng. Pha thường được nạp lại và Pause.'; }
    else {
      for (const field of fields) if (result.errors[field.name]) {
        field.setAttribute('aria-invalid', 'true');
        root.querySelector(`[data-error="${field.name}"]`).textContent = result.errors[field.name];
      }
      message.textContent = 'Cấu hình chưa được áp dụng. Hãy sửa các trường có lỗi.';
      fields.find(field => result.errors[field.name])?.focus();
    }
  });
  listen(root.querySelector('[data-defaults]'), 'click', () => {
    clearErrors(); simulator.restoreDefaults(); onConfiguration(simulator.getSnapshot().configuration); message.textContent = 'Đã khôi phục thời lượng 30/5/30/5 giây; giữ trạng thái DFA.';
  });
  cleanups.push(mountLogControls(root, simulator, () => render(simulator.getSnapshot()), clipboard));
  cleanups.push(bindVisibility(simulator, visibilityTarget));
  cleanups.push(simulator.subscribe(render));
  let disposed = false;
  return Object.freeze({ simulator, refresh() {
    if (!disposed) render(simulator.getSnapshot());
  }, dispose() {
    if (disposed) return;
    disposed = true;
    for (const cleanup of cleanups) cleanup();
    renderer.dispose(); graph.dispose(); table.dispose(); viewChecks.clear(); simulator.dispose();
  } });
}
