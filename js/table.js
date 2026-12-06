import { DFA } from './automata.js';

export function createTableRenderer(root) {
  const document = root.ownerDocument;
  const table = document.createElement('table');
  table.className = 'transition-table';
  const caption = document.createElement('caption');
  caption.textContent = '→ bắt đầu · ◎ chấp nhận · Active là hàng hiện hành · ★ là ô chuyển vừa dùng. Tab đến ô để đọc δ.';
  const head = document.createElement('thead'), heading = document.createElement('tr');
  for (const text of ['δ', ...DFA.alphabet]) {
    const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = text; heading.append(cell);
  }
  head.append(heading);
  const body = document.createElement('tbody');
  const cleanups = [];
  const rows = new Map(), cells = new Map();
  for (const state of DFA.states) {
    const row = document.createElement('tr'); row.dataset.stateRow = state;
    const title = document.createElement('th'); title.scope = 'row';
    title.textContent = `${state === DFA.start ? '→ ' : ''}${DFA.accept.includes(state) ? '◎ ' : ''}${state}`;
    const activeLabel = document.createElement('span'); activeLabel.className = 'row-active-label'; activeLabel.textContent = ' · Active'; activeLabel.hidden = true; title.append(activeLabel); row.append(title);
    for (const input of DFA.alphabet) {
      const to = DFA.transitions[state][input];
      const cell = document.createElement('td');
      cell.dataset.cell = `${state}/${input}`; cell.dataset.from = state; cell.dataset.input = input; cell.dataset.to = to;
      cell.tabIndex = 0; cell.title = `δ(${state}, ${input}) = ${to}`; cell.setAttribute('aria-label', cell.title);
      const target = document.createElement('span'); target.dataset.target = ''; target.textContent = to;
      const star = document.createElement('span'); star.className = 'last-cell-label'; star.textContent = ' ★'; star.setAttribute('aria-hidden', 'true');
      star.hidden = true;
      cell.append(target, star);
      const describe = () => { root.querySelector('[data-cell-description]').textContent = cell.title; };
      for (const type of ['focus', 'mouseenter']) {
        cell.addEventListener(type, describe); cleanups.push(() => cell.removeEventListener(type, describe));
      }
      cells.set(`${state}/${input}`, cell); row.append(cell);
    }
    rows.set(state, row); body.append(row);
  }
  table.append(caption, head, body); root.querySelector('[data-table-host]').replaceChildren(table);
  let lastState = null, lastTransitionId = -1;
  return Object.freeze({
    render(snapshot) {
      if (lastState !== snapshot.currentState) {
        for (const [state, row] of rows) {
          row.dataset.active = String(state === snapshot.currentState);
          row.querySelector('.row-active-label').hidden = state !== snapshot.currentState;
        }
        lastState = snapshot.currentState;
      }
      if (lastTransitionId !== snapshot.transitionId) {
        const event = (snapshot.lastTransition ?? snapshot.transitionLog.at(-1));
        for (const [key, cell] of cells) {
          const last = Boolean(event && key === `${event.from}/${event.input}`);
          cell.dataset.last = String(last);
          cell.querySelector('.last-cell-label').hidden = !last;
        }
        lastTransitionId = snapshot.transitionId;
      }
      root.dataset.revision = String(snapshot.revision); root.dataset.transitionId = String(snapshot.transitionId);
    },
    dispose() { for (const cleanup of cleanups) cleanup(); table.remove(); },
  });
}
