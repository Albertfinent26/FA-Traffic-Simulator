const colorNames = Object.freeze({ red: 'Đỏ', yellow: 'Vàng', green: 'Xanh', flashingYellow: 'Vàng nhấp nháy · cảnh báo' });

// Renderer chỉ nhận λ trong snapshot; không ánh xạ q sang màu hoặc tính δ.
export function createTrafficRenderer(root) {
  const signals = [...root.querySelectorAll('[data-signal-axis]')];
  const labels = [...root.querySelectorAll('[data-output-label]')];
  return Object.freeze({
    render(snapshot) {
      for (const signal of signals) {
        const output = snapshot.output[signal.dataset.signalAxis];
        // Không khởi động lại animation sau mỗi timer tick.
        if (signal.dataset.output !== output) signal.dataset.output = output;
        signal.setAttribute('aria-label', `${signal.dataset.direction}: ${colorNames[output]}`);
      }
      for (const label of labels) label.textContent = colorNames[snapshot.output[label.dataset.outputLabel]];
      root.dataset.revision = String(snapshot.revision);
      root.querySelector('[data-reduced-motion-note]').hidden = snapshot.output.northSouth !== 'flashingYellow';
    },
    dispose() {
      for (const signal of signals) signal.removeAttribute('data-output');
    },
  });
}
