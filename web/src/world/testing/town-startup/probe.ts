/** Installed before the real entry. No production marks or renderer substitutes. */
export const startupProbe = `(() => {
  const requests = [], rpcs = [], errors = [];
  let firstDraw = null, firstFrame = null, interactive = null, before = null;
  const nativeFetch = window.fetch.bind(window), raf = window.requestAnimationFrame.bind(window);
  window.addEventListener('error', e => errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  window.fetch = (input, init) => {
    requests.push({path: new URL(typeof input === 'string' ? input : input.url || input, location.href).pathname, at: performance.now()});
    return nativeFetch(input, init);
  };
  const NativeWS = window.WebSocket;
  window.WebSocket = class extends NativeWS {
    send(data) { try { const m = JSON.parse(data); if(m.method)rpcs.push({method:m.method, at:performance.now()}); }catch{} return super.send(data); }
  };
  function inspect() {
    if(firstFrame === null)return;
    const sign = document.querySelector('.town-center-sign');
    if(!sign)return;
    if(!document.querySelector('.town-center-ring')) { sign.click(); return; }
    if(interactive !== null)return;
    raf(() => {
      if(interactive !== null)return;
      interactive = performance.now(); observer.disconnect();
      const resources = performance.getEntriesByType('resource').map(e => ({path:new URL(e.name).pathname, start:e.startTime, bytes:e.decodedBodySize}));
      nativeFetch('/__startup_result', {method:'POST', body:JSON.stringify({firstDraw, firstFrame, interactive, before,
        resources, requests, rpcs, errors,
        hiddenSidebarNodes:document.querySelector('.sidebar-content')?.childElementCount || 0,
        terminals:document.querySelectorAll('.xterm').length})});
    });
  }
  const observer = new MutationObserver(inspect);
  observer.observe(document, {subtree:true, childList:true, attributes:true});
  for(const kind of ['WebGLRenderingContext','WebGL2RenderingContext']) {
    const proto = window[kind]?.prototype; if(!proto)continue;
    const draw = proto.drawElements;
    proto.drawElements = function(...args) {
      const value = draw.apply(this,args);
      if(firstDraw === null && this.canvas.closest('.town-canvas-host')) {
        firstDraw = performance.now();
        before = {requests:requests.slice(), rpcs:rpcs.slice()};
        raf(() => { firstFrame = performance.now(); nativeFetch('/__startup_painted'); inspect(); });
      }
      return value;
    };
  }
})();`;
