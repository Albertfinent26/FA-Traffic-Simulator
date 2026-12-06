// HTML và stylesheet thật trong document riêng: CSS của runner không lọt vào fixture.
export async function prepareSimulationFixture({ selector = '#simulation-app' } = {}) {
  const url = new URL('../index.html', import.meta.url);
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`index.html: HTTP ${response.status}`);
  const source = new DOMParser().parseFromString(await response.text(), 'text/html');
  const template = source.querySelector(selector);
  if (!template) throw new Error(`Không tìm thấy ${selector}.`);
  // Chỉ bỏ bootstrap: từng test tự mount renderer thật với simulator/fake clock riêng.
  source.querySelectorAll('script').forEach(script => script.remove());
  const base = source.createElement('base'); base.href = url.href;
  source.head.prepend(base);
  source.body.replaceChildren();
  const frame = document.createElement('iframe');
  frame.title = 'Fixture kiểm thử HTML/CSS thật';
  frame.tabIndex = -1;
  frame.style.cssText = 'position:absolute;left:-20000px;top:0;width:1366px;height:900px;border:0';
  await new Promise((resolve, reject) => {
    frame.onload = resolve;
    frame.onerror = () => reject(new Error('Không nạp được document fixture.'));
    frame.srcdoc = '<!doctype html>' + source.documentElement.outerHTML;
    document.body.append(frame);
  });
  const fixtureDocument = frame.contentDocument;
  return function createRoot() {
    const root = fixtureDocument.importNode(template, true);
    fixtureDocument.body.append(root);
    return root;
  };
}
