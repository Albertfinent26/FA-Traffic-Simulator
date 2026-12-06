export function filterLog(records, input = '', target = '') {
  return records.filter(row=>(!input||row.input===input)&&(!target||row.to===target));
}
export function logText(records) {
  return ['ID\tTimestamp ISO\tSource\tFrom\tInput\tTo\tDelta',...records.map(e=>[e.id,e.timestampISO,e.source,e.from,e.input,e.to,e.expression].join('\t'))].join('\n');
}
export function mountLogControls(root, simulator, refresh, { writeText = text => root.ownerDocument.defaultView.navigator.clipboard.writeText(text) } = {}) {
  const input=root.querySelector('[data-log-filter-input]'),target=root.querySelector('[data-log-filter-target]');
  const notice=root.querySelector('[data-log-notice]'),fallback=root.querySelector('[data-log-fallback]');let disposed=false;
  const change=()=>refresh();const clear=()=>{simulator.clearLog();notice.textContent='Đã xóa nhật ký; trạng thái, timer và bộ đếm không đổi.';};
  const copy=async()=>{const text=logText(filterLog(simulator.getSnapshot().transitionLog,input.value,target.value));try{await writeText(text);if(!disposed){notice.textContent='Đã sao chép đúng các bản ghi đang xem.';fallback.parentElement.hidden=true;}}catch{if(!disposed){fallback.value=text;fallback.parentElement.hidden=false;fallback.focus();fallback.select();notice.textContent='Clipboard bị từ chối. Văn bản đã được chọn bên dưới; dùng ⌘C (macOS) hoặc Ctrl+C để sao chép.';}}};
  input.addEventListener('change',change);target.addEventListener('change',change);root.querySelector('[data-log-clear]').addEventListener('click',clear);root.querySelector('[data-log-copy]').addEventListener('click',copy);
  return ()=>{disposed=true;input.removeEventListener('change',change);target.removeEventListener('change',change);root.querySelector('[data-log-clear]').removeEventListener('click',clear);root.querySelector('[data-log-copy]').removeEventListener('click',copy);};
}
