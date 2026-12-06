// BFCache giữ nguyên document và các closure: không tháo renderer hoặc tạo phiên mới.
export function bindPageLifecycle(app, target) {
  let disposed = false;
  function onHide(event) {
    if (event.persisted) {
      if (app.handleVisibility) app.handleVisibility(true);
      else app.simulator.handleVisibility(true);
    }
    else dispose();
  }
  function onShow(event) {
    // Chỉ đọc/render lại cùng snapshot; tuyệt đối không Resume, Reset hoặc mount lại.
    if (event.persisted) app.refresh();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    target.removeEventListener('pagehide', onHide);
    target.removeEventListener('pageshow', onShow);
    app.dispose();
  }
  target.addEventListener('pagehide', onHide);
  target.addEventListener('pageshow', onShow);
  return dispose;
}
