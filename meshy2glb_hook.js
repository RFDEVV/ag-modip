// Meshy2GLB in-page hook (adapted from youssef02/meshy2glb v2.2)
// Runs in the page main world, not via Tampermonkey.
// Exposes window.__meshyGLBs and triggers auto-download.
// Also exposes window.__meshyHookStatus for polling.

(function () {
  if (window.__meshyDecryptorInjected) return;
  window.__meshyDecryptorInjected = true;

  window.__meshyGLBs = [];
  window.__meshyLastGLB = null;

  function isGLBBuffer(buf) {
    if (!buf || buf.byteLength < 4) return false;
    return new Uint32Array(buf.slice ? buf.slice(0, 4) : buf)[0] === 0x46546c67;
  }
  function isMeshyEncrypted(buf) {
    if (!buf || buf.byteLength < 8) return false;
    return new TextDecoder().decode(new Uint8Array(buf, 0, 8)).startsWith('MESHY.AI');
  }
  function looksLikeGLBUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return url.includes('.glb') || url.includes('misc/cdn-models');
  }

  function getModelFilename() {
    const title = document.querySelector('h1')?.textContent || '';
    const safeTitle = title
      .replace(/[<>:"/\\|?*\x00-\x1F-]+/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s-]+|[.\s-]+$/g, '');
    return safeTitle ? safeTitle + '.glb' : 'meshy_' + Date.now() + '.glb';
  }

  function captureGLB(blob, src) {
    const entry = { blob, src, time: Date.now(), filename: getModelFilename() };
    window.__meshyGLBs.push(entry);
    window.__meshyLastGLB = entry;
    console.log('[Meshy:CAPTURE] GLB captured! filename=' + entry.filename + ' size=' + blob.size + ' src=' + src);
  }

  // HOOK: Worker
  const _OrigWorker = window.Worker;
  window.Worker = function MeshyWorkerProxy(scriptURL, options) {
    const w = new _OrigWorker(scriptURL, options);
    const proto = Object.getPrototypeOf(w);
    const desc = Object.getOwnPropertyDescriptor(proto, 'onmessage');
    if (desc && desc.set) {
      Object.defineProperty(w, 'onmessage', {
        configurable: true,
        get() { return desc.get ? desc.get.call(w) : undefined; },
        set(fn) {
          desc.set.call(w, function (e) {
            spyWorkerMsg(e);
            return fn.call(this, e);
          });
        }
      });
    }
    const _origAEL = w.addEventListener.bind(w);
    w.addEventListener = function (type, listener, opts) {
      if (type === 'message') {
        return _origAEL(type, function (e) {
          spyWorkerMsg(e);
          return listener.call(this, e);
        }, opts);
      }
      return _origAEL(type, listener, opts);
    };
    return w;
  };
  window.Worker.prototype = _OrigWorker.prototype;
  Object.defineProperty(window.Worker, Symbol.hasInstance, {
    value: function (instance) { return instance instanceof _OrigWorker; }
  });

  function spyWorkerMsg(e) {
    const d = e.data;
    if (!d || !d.type) return;
    if (d.type === 'process' && d.success && d.data) {
      try {
        const copy = d.data.slice(0);
        captureGLB(new Blob([copy], { type: 'model/gltf-binary' }), 'worker');
      } catch (ex) {
        console.warn('[Meshy] capture error:', ex);
      }
    }
  }

  // HOOK: fetch
  const _origFetch = window.fetch;
  window.fetch = async function (input) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const hit = looksLikeGLBUrl(url);
    const p = _origFetch.apply(this, arguments);
    if (!hit) return p;
    return p.then(async (resp) => {
      try {
        const buf = await resp.clone().arrayBuffer();
        if (isGLBBuffer(buf)) captureGLB(new Blob([buf], { type: 'model/gltf-binary' }), 'fetch');
      } catch (ex) { /* noop */ }
      return resp;
    });
  };

  // HOOK: createObjectURL
  const _origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (blob) {
    const url = _origCreateObjectURL(blob);
    if (blob instanceof Blob || blob instanceof File) {
      if (blob.type === 'model/gltf-binary') {
        captureGLB(blob, 'createObjectURL');
      } else if (blob.size > 100000) {
        blob.arrayBuffer().then((buf) => {
          if (isGLBBuffer(buf)) captureGLB(new Blob([buf], { type: 'model/gltf-binary' }), 'createObjectURL-magic');
        }).catch(() => {});
      }
    }
    return url;
  };

  console.log('[Meshy:HOOK] in-page meshy2glb hook installed');
})();
