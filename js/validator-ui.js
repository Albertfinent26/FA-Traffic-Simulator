import { createValidator, INPUT_LIMIT } from './validator.js';
import { createGraphRenderer } from './graph.js';
import { createTableRenderer } from './table.js';
import { getTrafficLightOutput, checkSafety } from './automata.js';
import { checkRenderedStyles } from './visual-consistency.js';

// Đối chiếu DOM thật trong đúng root nhận dạng; không đọc hoặc điều khiển live session.
export function verifyValidationDOM(root, snapshot, validator) {
  const failures = [];
  const expect = (condition, text) => { if (!condition) failures.push(text); };
  for (const name of ['graph', 'table']) {
    const view = root.querySelector(`[data-view=${name}]`);
    expect(view.dataset.revision === String(snapshot.revision), `${name}: stale revision`);
    expect(view.dataset.transitionId === String(snapshot.transitionId), `${name}: stale transitionId`);
  }
  expect(root.querySelector('[data-validation-value=current]').textContent === snapshot.currentState, 'Sai current state');
  expect(root.querySelector('[data-validation-value=cursor]').textContent === `${snapshot.cursor}/${snapshot.length ?? '—'}`, 'Sai cursor');
  expect(root.querySelectorAll('[data-node][data-active=true]').length === 1 && root.querySelector('[data-node][data-active=true]')?.dataset.node === snapshot.currentState, 'Sai active node');
  expect(root.querySelector('[data-state-row][data-active=true]')?.dataset.stateRow === snapshot.currentState, 'Sai active row');
  const last = snapshot.lastTransition;
  expect(root.querySelector('[data-last-expression]').textContent === (last?.expression ?? 'Chưa có phép chuyển'), 'Sai δ');
  expect(root.querySelectorAll('[data-cell][data-last=true]').length === (last ? 1 : 0), 'Sai số ô cuối');
  if (last) expect(root.querySelector('[data-cell][data-last=true]')?.dataset.cell === `${last.from}/${last.symbol}`, 'Sai ô cuối');
  const key = last ? `${last.from}/${last.symbol}/${last.to}` : null;
  const shown = key && root.querySelector(`[data-tuple="${key}"]`);
  const highlighted = [...root.querySelectorAll('[data-tuple][data-last=true]')].map(e => e.dataset.tuple);
  expect(JSON.stringify(highlighted) === JSON.stringify(shown ? [key] : []), 'Sai cạnh cuối');
  expect(root.querySelector('[data-hidden-transition]').hidden === !Boolean(key && !shown), 'Sai thông báo cạnh ẩn');
  const body = root.querySelector('[data-validation-trace]');
  expect(body.dataset.revision === String(snapshot.revision), 'Trace stale revision');
  expect(body.children.length <= 100, 'Trace vượt giới hạn trang');
  // Đọc dữ liệu của trang hiện hành từ owner, không chỉ tin revision hoặc data attributes.
  if (!validator) expect(false, 'Chưa đối chiếu dữ liệu trace/path');
  else {
    const pageIndex = name => {
      const index = Number(root.querySelector(`[data-page-label=${name}]`).dataset.pageIndex);
      expect(Number.isInteger(index) && index >= 0, `Sai trang ${name}`);
      return Number.isInteger(index) && index >= 0 ? index : 0;
    };
    const trace = validator.getTracePage(pageIndex('trace'));
    const actual = [...body.children].map(row => [...row.children].map(cell => cell.textContent));
    const expected = trace.items.map(step => {
      const output = getTrafficLightOutput(step.to);
      return [`${step.stepNumber === snapshot.cursor ? '▶ ' : ''}${step.stepNumber}`, step.from, step.symbol, step.to, step.expression, output.northSouth, output.eastWest, checkSafety(output).safe ? 'Đạt' : 'Vi phạm'];
    });
    expect(JSON.stringify(actual) === JSON.stringify(expected), 'Sai nội dung trace');
    const path = validator.getPathPage(pageIndex('path'));
    const expectedPath = path.items.length ? path.items.map((state, i) => `[${path.start + i}] ${state}`).join(' → ') : 'Chưa có đường đi.';
    expect(root.querySelector('[data-validation-path]').textContent === expectedPath, 'Sai nội dung path');
  }
  failures.push(...checkRenderedStyles(root, snapshot));
  return { status: failures.length ? 'Inconsistent' : 'Consistent', failures };
}

export function mountValidator(root, { validator = createValidator(), visibilityTarget = root.ownerDocument } = {}) {
  const document = root.ownerDocument, cleanups = [], pages = { trace: 0, path: 0, errors: 0 };
  const input = root.querySelector('[data-validation-input]');
  let snapshot = null, lastSession = -1, lastCursor = 0, announcement = '';
  const showCheck = () => {
    if (!snapshot) return;
    const result = verifyValidationDOM(root, snapshot, validator), field = root.querySelector('[data-validation-consistency]');
    field.textContent = `${result.status} · revision ${snapshot.revision}${result.failures.length ? ': ' + result.failures.join('; ') : ''}`;
    field.dataset.status = result.status;
  };
  const graph = createGraphRenderer(root.querySelector('[data-view=graph]'), { onViewChange: showCheck });
  const table = createTableRenderer(root.querySelector('[data-view=table]'));
  function listen(element, event, callback) { element.addEventListener(event, callback); cleanups.push(() => element.removeEventListener(event, callback)); }
  function pagination(name, page) {
    pages[name] = page.index;
    root.querySelector(`[data-page-label=${name}]`).dataset.pageIndex = String(page.index);
    root.querySelector(`[data-page-label=${name}]`).textContent = `Trang ${page.index + 1}/${page.count} · ${page.total} ${name === 'path' ? 'trạng thái' : name === 'errors' ? 'lỗi' : 'bước'}`;
    for (const button of root.querySelectorAll(`[data-page^="${name}:"]`)) button.disabled = button.dataset.page.endsWith(':next') ? page.index + 1 >= page.count : page.index === 0;
  }
  function render(next) {
    if (next.sessionId !== lastSession) { pages.trace = pages.path = pages.errors = 0; lastSession = next.sessionId; }
    else if (next.cursor !== lastCursor) { pages.trace = Math.max(0, Math.floor((next.cursor - 1) / 100)); pages.path = Math.floor(next.cursor / 100); }
    lastCursor = next.cursor; snapshot = next;
    if (input.value !== next.input) input.value = typeof next.input === 'string' ? next.input : '';
    input.setAttribute('aria-invalid', String(next.status === 'invalid' || next.overLimit));
    const phase = { draft: 'Chưa kiểm tra', ready: 'Sẵn sàng · chưa kết luận', running: 'Đang xử lý · Auto', paused: 'Tạm dừng · chưa kết luận', complete: next.result, invalid: 'Invalid Input', limit: 'Vượt giới hạn giao diện' }[next.status];
    const values = { result: phase, validity: next.inputValidity === null ? 'Chưa kiểm tra' : next.inputValidity ? 'Hợp lệ theo Σ' : 'Không hợp lệ theo Σ', length: next.length ?? '—', initial: 'q0', current: next.currentState, final: next.finalState ?? '—', acceptance: next.acceptance === null ? 'Chưa kết luận' : String(next.acceptance), cursor: `${next.cursor}/${next.length ?? '—'}`, symbol: next.lastTransition?.symbol ?? '—', transitions: next.traceLength, safety: next.modelSafety === null ? 'Chưa kiểm tra đường đi' : next.modelSafety ? 'Đạt bất biến màu đèn' : 'Vi phạm bất biến màu đèn', revision: `${next.sessionId} / ${next.revision}` };
    for (const element of root.querySelectorAll('[data-validation-value]')) element.textContent = String(values[element.dataset.validationValue]);
    root.querySelector('[data-validation-explanation]').textContent = next.status === 'complete'
      ? `Đã đọc hết ${next.length} ký hiệu. δ*(q0,w) = ${next.finalState}; ${next.finalState} ${next.acceptance ? 'thuộc' : 'không thuộc'} F = {q0}.`
      : next.status === 'invalid' || next.overLimit ? 'Không nhận dạng và không tạo partial trace. Sửa input rồi kiểm tra lại.'
      : 'Chỉ kết luận Accepted hoặc Rejected khi đọc hết chuỗi, kể cả khi đi ngang q0.';
    root.querySelector('[data-validation-error-summary]').textContent = [next.overLimit ? `Vượt ${INPUT_LIMIT} ký hiệu: hiện có ${next.length}. Không cắt input; đây là lỗi giới hạn UI, không phải Rejected.` : '', next.errorCount ? `${next.errorCount} ký hiệu không hợp lệ; vị trí theo Unicode code point từ 1.` : ''].filter(Boolean).join(' ');
    const errors = validator.getErrorPage(pages.errors); pagination('errors', errors);
    root.querySelector('[data-validation-errors]').replaceChildren(...errors.items.map(error => { const li = document.createElement('li'); li.textContent = error.code === 'INVALID_TYPE' ? 'INVALID_TYPE: cần chuỗi.' : `Vị trí ${error.position}: ${JSON.stringify(error.symbol)} · ${error.code}`; return li; }));
    root.querySelector('[data-page="errors:first"]').parentElement.hidden = !next.errorCount;
    const path = validator.getPathPage(pages.path); pagination('path', path);
    root.querySelector('[data-validation-path]').textContent = path.items.length ? path.items.map((state, i) => `[${path.start + i}] ${state}`).join(' → ') : 'Chưa có đường đi.';
    const trace = validator.getTracePage(pages.trace); pagination('trace', trace);
    const fragment = document.createDocumentFragment();
    for (const step of trace.items) {
      const row = document.createElement('tr'); row.dataset.step = String(step.stepNumber); row.dataset.current = String(step.stepNumber === next.cursor);
      if (step.stepNumber === next.cursor) row.setAttribute('aria-current', 'step');
      const output = getTrafficLightOutput(step.to);
      for (const value of [`${step.stepNumber === next.cursor ? '▶ ' : ''}${step.stepNumber}`, step.from, step.symbol, step.to, step.expression, output.northSouth, output.eastWest, checkSafety(output).safe ? 'Đạt' : 'Vi phạm']) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); }
      fragment.append(row);
    }
    const body = root.querySelector('[data-validation-trace]'); body.replaceChildren(fragment); body.dataset.revision = String(next.revision);
    root.querySelector('[data-validation-trace-count]').textContent = `${next.traceLength} bước · ${next.pathLength} trạng thái`;
    for (const button of root.querySelectorAll('[data-validation-command]')) {
      button.disabled = button.dataset.validationCommand === 'pause' ? next.status !== 'running'
        : ['step','auto'].includes(button.dataset.validationCommand) ? ['complete','invalid','limit'].includes(next.status) || (button.dataset.validationCommand === 'auto' && next.status === 'running') : false;
    }
    graph.render(next); table.render(next); showCheck();
    // Không ghi live region mỗi bước Auto: chỉ thông báo thay đổi trạng thái phiên/kết quả cuối.
    const message = next.status === 'complete' ? `${next.result}. ${next.length} ký hiệu, kết thúc tại ${next.finalState}.` : phase;
    if (message !== announcement) { root.querySelector('[data-validation-announcement]').textContent = message; announcement = message; }
  }
  listen(input, 'input', () => validator.setInput(input.value));
  listen(root.querySelector('[data-validation-form]'), 'submit', event => { event.preventDefault(); validator.validate(); });
  for (const button of root.querySelectorAll('[data-validation-command]')) listen(button, 'click', () => validator[button.dataset.validationCommand]());
  listen(root.querySelector('[data-validation-clear]'), 'click', () => { validator.setInput(''); input.focus(); });
  for (const button of root.querySelectorAll('[data-validation-example]')) listen(button, 'click', () => { validator.setInput(button.dataset.validationExample); input.focus(); });
  for (const button of root.querySelectorAll('[data-page]')) listen(button, 'click', () => { const [name, action] = button.dataset.page.split(':'); pages[name] = action === 'first' ? 0 : Math.max(0, pages[name] + (action === 'next' ? 1 : -1)); render(validator.getSnapshot()); });
  listen(visibilityTarget, 'visibilitychange', () => validator.handleVisibility(visibilityTarget.visibilityState === 'hidden'));
  cleanups.push(validator.subscribe(render));
  let disposed = false;
  return Object.freeze({ validator, refresh() { if (!disposed) render(validator.getSnapshot()); }, dispose() { if (disposed) return; disposed = true; for (const cleanup of cleanups) cleanup(); graph.dispose(); table.dispose(); validator.dispose(); } });
}
