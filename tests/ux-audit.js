// Đo trên DOM/CSS thật. Nền trong suốt được trộn theo chuỗi ancestor; không dùng bảng màu expected của sản phẩm.
const rgba = value => value?.match(/[\d.]+/g)?.map(Number);
const blend = (foreground, background) => {
  const alpha = foreground[3] ?? 1;
  return [0, 1, 2].map(index => foreground[index] * alpha + background[index] * (1 - alpha)).concat(1);
};
export function contrastRatio(first, second) {
  const luminance = color => color.slice(0, 3).map(v => v / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, index) => sum + v * [.2126, .7152, .0722][index], 0);
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
export function rendered(element) {
  if (!element || !element.getBoundingClientRect().width) return false;
  for (let node = element; node?.nodeType === 1; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  }
  return true;
}
function backgroundOf(element) {
  const ancestors = [];
  for (let node = element; node; node = node.parentElement) ancestors.unshift(node);
  return ancestors.reduce((background, node) => blend(rgba(getComputedStyle(node).backgroundColor), background), [255,255,255,1]);
}
export function auditFocus(element) {
  const ring = element.querySelector?.('.focus-ring');
  const background = backgroundOf(element.parentElement);
  const color = rgba(ring ? getComputedStyle(ring).stroke : getComputedStyle(element).outlineColor);
  return { color, background, ratio: contrastRatio(color, background) };
}
export function auditContrast() {
  const text = [], objects = [];
  const addText = (element, content) => {
    const style = getComputedStyle(element);
    let background = backgroundOf(element), foreground = rgba(style.color), scale = 1, source = 'ancestor backgrounds';
    if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
      foreground = rgba(style.fill);
      scale = Math.abs(element.getScreenCTM()?.a ?? 1);
      if (element.closest('.node-name')) {
        background = rgba(getComputedStyle(element.closest('[data-node]').querySelector('.node-body')).fill); source = 'node body fill';
      } else if (element.closest('.intersection')) {
        background = rgba(getComputedStyle(document.querySelector('.intersection .road')).fill); source = 'road under direction text';
      } else if (style.stroke !== 'none' && Number.parseFloat(style.strokeWidth) > 0) {
        background = rgba(style.stroke); source = 'opaque text halo';
      }
    }
    if (!foreground) return;
    const size = Number.parseFloat(style.fontSize) * scale;
    const threshold = size >= 24 || (Number.parseFloat(style.fontWeight) >= 700 && size >= 18.66) ? 3 : 4.5;
    const ratio = contrastRatio(blend(foreground, background), background);
    text.push({ text: content.trim().slice(0,100), foreground, background, backgroundSource: source, size, threshold, ratio, disabled: Boolean(element.closest(':disabled')) });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const element = node.parentElement;
    if (!node.textContent.trim() || !rendered(element) || element.closest('script,style,defs,title,desc')) continue;
    addText(element, node.textContent);
  }
  for (const input of document.querySelectorAll('input,textarea,select')) if (rendered(input)) addText(input, input.value || input.name);
  for (const element of document.querySelectorAll('button,input,textarea,select')) {
    if (!rendered(element)) continue;
    const style = getComputedStyle(element), background = backgroundOf(element.parentElement);
    objects.push({ name: element.textContent.trim() || element.name, kind:'control boundary', disabled:element.disabled,
      ratio:Math.max(contrastRatio(rgba(style.borderTopColor),background),contrastRatio(backgroundOf(element),background)),threshold:3 });
  }
  const graphBackground = backgroundOf(document.querySelector('.graph-scroll'));
  for (const element of document.querySelectorAll('.node-body,.selected-ring,.focus-ring,.graph-edges path,.start-arrow')) {
    if (!rendered(element)) continue;
    objects.push({name:element.getAttribute('class') || element.parentElement.dataset.edge,kind:'SVG stroke',ratio:contrastRatio(rgba(getComputedStyle(element).stroke),graphBackground),threshold:3});
  }
  for (const signal of document.querySelectorAll('[data-signal-axis]')) {
    const color = signal.dataset.output === 'flashingYellow' ? 'yellow' : signal.dataset.output;
    const bulb = signal.querySelector(`[data-bulb="${color}"]`);
    objects.push({name:signal.dataset.direction,kind:'active lamp',ratio:contrastRatio(rgba(getComputedStyle(bulb).fill),rgba(getComputedStyle(signal.querySelector('.signal-box')).fill)),threshold:3});
  }
  return {text,objects,textFailures:text.filter(row=>row.ratio<row.threshold),objectFailures:objects.filter(row=>row.ratio<row.threshold)};
}
export function auditLayout() {
  const controls = [...document.querySelectorAll('button,input,textarea,select,a')].filter(rendered);
  const box = element => {const r=element.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const clipped = [...document.querySelectorAll('button,input,textarea,select,label,h1,h2,h3,.stat,.badge')].filter(rendered)
    .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>({text:e.textContent||e.name,client:e.clientWidth,scroll:e.scrollWidth}));
  const overlap = [];
  for (let i=0;i<controls.length;i++) for(let j=i+1;j<controls.length;j++) {
    if (controls[i].contains(controls[j]) || controls[j].contains(controls[i])) continue;
    // Link inline có thể xuống nhiều dòng: đo từng fragment, không dùng hình bao có khoảng trắng.
    const intersects = [...controls[i].getClientRects()].some(a => [...controls[j].getClientRects()].some(b =>
      Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
    if (intersects) overlap.push([controls[i].textContent||controls[i].name,controls[j].textContent||controls[j].name]);
  }
  const outOfPage = controls.filter(e=>!e.classList.contains('skip')).filter(e=>{const r=box(e);return r.left < -1 || r.right > innerWidth+1;}).map(e=>e.textContent||e.name);
  const scrollRegions=[...document.querySelectorAll('.graph-scroll,.table-wrap')].map(e=>({name:e.getAttribute('aria-label'),width:e.clientWidth,scrollWidth:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight,overflowX:getComputedStyle(e).overflowX,overflowY:getComputedStyle(e).overflowY}));
  return {viewport:[innerWidth,innerHeight],pageWidth:document.documentElement.scrollWidth,clipped,overlap,outOfPage,scrollRegions,cssZoom:getComputedStyle(document.documentElement).zoom,visualScale:visualViewport.scale,dpr:devicePixelRatio};
}
