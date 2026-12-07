(() => {
  const STORAGE_KEY = 'ofsc_workbench_env_v1';
  const state = {
    collection: null,
    requests: [],
    activeReq: null,
    env: {
      baseUrl: 'https://your-instance.ofsc.oracle.com',
      username: '',
      password: '',
      proxyUrl: '',
      rememberLocal: false,
      vars: {}
    },
    pathParams: [],
    queryParams: [],
    headers: [],
    lastResponseText: '',
    codeLang: 'curl'
  };

  const $ = (id) => document.getElementById(id);

  function loadEnv() {
    const localRaw = localStorage.getItem(STORAGE_KEY);
    const sessionRaw = sessionStorage.getItem(STORAGE_KEY);
    const raw = localRaw || sessionRaw;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        Object.assign(state.env, parsed);
        state.env.rememberLocal = Boolean(localRaw);
      } catch (_) {}
    }
    $('envBaseUrl').value = state.env.baseUrl || '';
    $('envUsername').value = state.env.username || '';
    $('envPassword').value = state.env.password || '';
    $('proxyUrlInput').value = state.env.proxyUrl || '';
    $('rememberLocalChk').checked = state.env.rememberLocal;
    updateProxyBadge();
  }

  function saveEnv() {
    state.env.baseUrl = $('envBaseUrl').value.trim().replace(/\/+$/, '');
    state.env.username = $('envUsername').value.trim();
    state.env.password = $('envPassword').value;
    state.env.proxyUrl = $('proxyUrlInput').value.trim().replace(/\/+$/, '');
    state.env.rememberLocal = $('rememberLocalChk').checked;

    const payload = JSON.stringify(state.env);
    if (state.env.rememberLocal) {
      localStorage.setItem(STORAGE_KEY, payload);
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(STORAGE_KEY, payload);
      localStorage.removeItem(STORAGE_KEY);
    }
    updateProxyBadge();
    renderUrlPreview();
  }

  function updateProxyBadge() {
    $('proxyActiveBadge').classList.toggle('hidden', !state.env.proxyUrl);
  }

  async function loadCollection() {
    const candidates = ['./ofsc.postman_collection.json', '../ofsc.postman_collection.json'];
    for (const url of candidates) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          state.collection = await res.json();
          break;
        }
      } catch (_) {}
    }
    if (!state.collection) {
      $('collectionStats').textContent = 'Failed to load ofsc.postman_collection.json';
      return;
    }

    (state.collection.variable || []).forEach((v) => {
      if (v.key && v.key !== 'base_url') state.env.vars[v.key] = v.value || '';
    });

    const infoName = state.collection.info?.name || 'OFSC REST API';
    const verMatch = infoName.match(/\b(2[0-9][A-D])\b/i);
    if (verMatch) $('versionBadge').textContent = verMatch[1].toUpperCase();

    state.requests = [];
    const countReqs = (items) => {
      for (const it of items || []) {
        if (it.request) state.requests.push(it);
        if (it.item) countReqs(it.item);
      }
    };
    countReqs(state.collection.item);
    $('collectionStats').textContent = `${state.requests.length} requests loaded`;
    renderTree('');
  }

  function renderTree(filter) {
    const container = $('collectionTree');
    container.innerHTML = '';
    const q = filter.trim().toLowerCase();

    const buildNode = (items, parentEl) => {
      let anyVisible = false;
      for (const item of items || []) {
        if (item.item) {
          const folderWrap = document.createElement('div');
          const header = document.createElement('div');
          header.className = 'folder-header';
          header.innerHTML = `<span>▸</span><span>${escapeHtml(item.name)}</span>`;
          const children = document.createElement('div');
          children.className = 'folder-children' + (q ? '' : ' hidden');
          header.onclick = () => {
            children.classList.toggle('hidden');
            header.firstChild.textContent = children.classList.contains('hidden') ? '▸' : '▾';
          };
          if (q) header.firstChild.textContent = '▾';
          const childVisible = buildNode(item.item, children);
          if (childVisible || !q) {
            folderWrap.appendChild(header);
            folderWrap.appendChild(children);
            parentEl.appendChild(folderWrap);
            anyVisible = true;
          }
        } else if (item.request) {
          const method = (item.request.method || 'GET').toUpperCase();
          const rawUrl = typeof item.request.url === 'string' ? item.request.url : (item.request.url?.raw || '');
          const hay = `${item.name} ${method} ${rawUrl}`.toLowerCase();
          if (q && !hay.includes(q)) continue;
          const row = document.createElement('div');
          row.className = 'req-item' + (state.activeReq === item ? ' active' : '');
          row.innerHTML = `<span class="method-badge method-${method}">${method}</span><span class="req-item-name">${escapeHtml(item.name)}</span>`;
          row.onclick = () => selectRequest(item);
          parentEl.appendChild(row);
          anyVisible = true;
        }
      }
      return anyVisible;
    };

    buildNode(state.collection?.item, container);
  }

  function selectRequest(item) {
    state.activeReq = item;
    renderTree($('searchInput').value);

    const req = item.request;
    const method = (req.method || 'GET').toUpperCase();
    $('reqMethodBadge').className = `method-badge method-${method}`;
    $('reqMethodBadge').textContent = method;
    $('reqName').textContent = item.name;
    $('sendBtn').disabled = false;
    $('codeBtn').disabled = false;
    $('corsBanner').classList.add('hidden');

    const rawUrl = typeof req.url === 'string' ? req.url : (req.url?.raw || '');
    const [pathPart, queryPart] = rawUrl.split('?');

    // Path params (:param or {{param}} excluding {{base_url}})
    const pathMatches = [...new Set([...pathPart.matchAll(/(?::([a-zA-Z0-9_]+)|\{\{([^}]+)\}\})/g)].map((m) => m[1] || m[2]).filter((k) => k !== 'base_url'))];
    state.pathParams = pathMatches.map((k) => ({ key: k, value: state.env.vars[k] || '' }));

    // Query params
    state.queryParams = [];
    if (queryPart) {
      for (const pair of queryPart.split('&')) {
        const [k, v = ''] = pair.split('=');
        if (k) state.queryParams.push({ enabled: true, key: decodeURIComponent(k), value: decodeURIComponent(v) });
      }
    }

    // Headers
    state.headers = (req.header || []).map((h) => ({ enabled: !h.disabled, key: h.key, value: h.value || '' }));
    if (!state.headers.some((h) => h.key.toLowerCase() === 'content-type') && ['POST', 'PUT', 'PATCH'].includes(method)) {
      state.headers.push({ enabled: true, key: 'Content-Type', value: 'application/json' });
    }

    $('jsonBodyInput').value = req.body?.raw || '';
    renderParamTables();
    renderUrlPreview();
  }

  function renderParamTables() {
    $('pathCount').textContent = state.pathParams.length;
    $('queryCount').textContent = state.queryParams.filter((q) => q.enabled).length;
    $('headerCount').textContent = state.headers.filter((h) => h.enabled).length;

    const pathWrap = $('pathParamsContainer');
    if (!state.pathParams.length) {
      pathWrap.innerHTML = '<p class="empty-hint">No path parameters detected.</p>';
    } else {
      pathWrap.innerHTML = '<table class="kv-table"><thead><tr><th>Parameter</th><th>Value</th></tr></thead><tbody></tbody></table>';
      const tbody = pathWrap.querySelector('tbody');
      state.pathParams.forEach((p) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><code>${escapeHtml(p.key)}</code></td><td><input type="text" value="${escapeHtml(p.value)}" placeholder="Enter ${escapeHtml(p.key)}" /></td>`;
        tr.querySelector('input').oninput = (e) => {
          p.value = e.target.value;
          renderUrlPreview();
        };
        tbody.appendChild(tr);
      });
    }

    renderKvTable('queryParamsContainer', state.queryParams, () => renderUrlPreview());
    renderKvTable('headersContainer', state.headers, () => {});
  }

  function renderKvTable(containerId, list, onChange) {
    const wrap = $(containerId);
    wrap.innerHTML = '<table class="kv-table"><thead><tr><th style="width:28px"></th><th>Key</th><th>Value</th></tr></thead><tbody></tbody></table>';
    const tbody = wrap.querySelector('tbody');
    list.forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><input type="checkbox" ${row.enabled ? 'checked' : ''} /></td><td><input type="text" value="${escapeHtml(row.key)}" /></td><td><input type="text" value="${escapeHtml(row.value)}" /></td>`;
      const [chk, kIn, vIn] = tr.querySelectorAll('input');
      chk.onchange = () => { row.enabled = chk.checked; onChange(); };
      kIn.oninput = () => { row.key = kIn.value; onChange(); };
      vIn.oninput = () => { row.value = vIn.value; onChange(); };
      tbody.appendChild(tr);
    });
  }

  function resolveVar(name) {
    if (name === 'base_url') return state.env.baseUrl || '';
    const pp = state.pathParams.find((p) => p.key === name);
    if (pp && pp.value) return pp.value;
    return state.env.vars[name] || '';
  }

  function buildTargetUrl(useProxy = true) {
    if (!state.activeReq) return '';
    const rawUrl = typeof state.activeReq.request.url === 'string'
      ? state.activeReq.request.url
      : (state.activeReq.request.url?.raw || '');
    let pathOnly = rawUrl.split('?')[0].replace(/\{\{base_url\}\}/g, '');
    pathOnly = pathOnly.replace(/\{\{([^}]+)\}\}/g, (_, k) => resolveVar(k) || `{{${k}}}`);
    pathOnly = pathOnly.replace(/:([a-zA-Z0-9_]+)/g, (_, k) => resolveVar(k) || `:${k}`);

    const qs = state.queryParams
      .filter((q) => q.enabled && q.key)
      .map((q) => `${encodeURIComponent(q.key)}=${encodeURIComponent(q.value)}`)
      .join('&');

    const base = (useProxy && state.env.proxyUrl) ? state.env.proxyUrl : (state.env.baseUrl || 'https://your-instance.ofsc.oracle.com');
    return `${base}${pathOnly}${qs ? '?' + qs : ''}`;
  }

  function renderUrlPreview() {
    const el = $('reqUrlPreview');
    if (!state.activeReq) return;
    const rawUrl = typeof state.activeReq.request.url === 'string'
      ? state.activeReq.request.url
      : (state.activeReq.request.url?.raw || '');
    const qs = state.queryParams.filter((q) => q.enabled && q.key).map((q) => `${q.key}=${q.value}`).join('&');
    const display = rawUrl.split('?')[0] + (qs ? `?${qs}` : '');
    el.innerHTML = escapeHtml(display).replace(/\{\{([^}]+)\}\}/g, (_, k) => {
      const val = resolveVar(k);
      const cls = val ? 'var-token' : 'var-token var-unset';
      const title = val ? `${k} = ${val}` : `${k} is unset`;
      return `<span class="${cls}" title="${escapeHtml(title)}">{{${escapeHtml(k)}}}</span>`;
    });
  }

  async function sendRequest() {
    if (!state.activeReq) return;
    $('corsBanner').classList.add('hidden');
    $('sendBtn').disabled = true;
    $('sendBtn').textContent = 'Sending...';

    const method = (state.activeReq.request.method || 'GET').toUpperCase();
    const url = buildTargetUrl(true);
    const headers = {};
    state.headers.filter((h) => h.enabled && h.key).forEach((h) => { headers[h.key] = h.value; });
    if (state.env.username || state.env.password) {
      headers['Authorization'] = 'Basic ' + btoa(`${state.env.username}:${state.env.password}`);
    }

    const opts = { method, headers };
    if (!['GET', 'HEAD'].includes(method) && $('jsonBodyInput').value.trim()) {
      opts.body = $('jsonBodyInput').value;
    }

    const t0 = performance.now();
    try {
      const res = await fetch(url, opts);
      const elapsed = Math.round(performance.now() - t0);
      const text = await res.text();
      const kb = (new Blob([text]).size / 1024).toFixed(2);

      $('responseMeta').classList.remove('hidden');
      const badge = $('resStatusBadge');
      badge.textContent = `${res.status} ${res.statusText}`;
      badge.className = 'status-badge ' + (res.ok ? 'status-ok' : 'status-err');
      $('resTime').textContent = `${elapsed} ms`;
      $('resSize').textContent = `${kb} KB`;

      try {
        state.lastResponseText = JSON.stringify(JSON.parse(text), null, 2);
      } catch (_) {
        state.lastResponseText = text;
      }
      $('resBodyOutput').textContent = state.lastResponseText || '(empty response)';
      $('copyResponseBtn').disabled = false;

      const hdrLines = [];
      res.headers.forEach((v, k) => hdrLines.push(`${k}: ${v}`));
      $('resHeaderCount').textContent = hdrLines.length;
      $('resHeadersOutput').textContent = hdrLines.join('\n') || '(no headers exposed)';
    } catch (err) {
      $('responseMeta').classList.add('hidden');
      $('resBodyOutput').textContent = `Request failed: ${err.message}`;
      if (err instanceof TypeError) {
        const base = state.env.baseUrl || 'https://your-instance.ofsc.oracle.com';
        $('npxCorsCmd').textContent = `npx local-cors-proxy --proxyUrl ${base} --port 8010`;
        $('corsBanner').classList.remove('hidden');
      }
    } finally {
      $('sendBtn').disabled = false;
      $('sendBtn').textContent = 'Send';
    }
  }

  function generateSnippet(lang) {
    const method = (state.activeReq?.request?.method || 'GET').toUpperCase();
    const url = buildTargetUrl(false);
    const body = $('jsonBodyInput').value.trim();
    const authB64 = btoa(`${state.env.username || 'user'}:${state.env.password || 'pass'}`);

    if (lang === 'curl') {
      let cmd = `curl -X ${method} "${url}" \\\n  -H "Authorization: Basic ${authB64}"`;
      state.headers.filter((h) => h.enabled && h.key).forEach((h) => {
        cmd += ` \\\n  -H "${h.key}: ${h.value}"`;
      });
      if (body && !['GET', 'HEAD'].includes(method)) cmd += ` \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
      return cmd;
    }
    if (lang === 'fetch') {
      const hdrs = { Authorization: `Basic ${authB64}` };
      state.headers.filter((h) => h.enabled && h.key).forEach((h) => { hdrs[h.key] = h.value; });
      return `const res = await fetch("${url}", {\n  method: "${method}",\n  headers: ${JSON.stringify(hdrs, null, 2)}${body && !['GET', 'HEAD'].includes(method) ? `,\n  body: ${JSON.stringify(body)}` : ''}\n});\nconsole.log(await res.json());`;
    }
    return `import requests\n\nres = requests.request(\n    "${method}",\n    "${url}",\n    auth=("${state.env.username || 'user'}", "${state.env.password || 'pass'}"),\n    headers=${JSON.stringify(Object.fromEntries(state.headers.filter((h) => h.enabled && h.key).map((h) => [h.key, h.value])))}${body && !['GET', 'HEAD'].includes(method) ? `,\n    data=${JSON.stringify(body)}` : ''}\n)\nprint(res.status_code, res.text)`;
  }

  function openCodeModal(lang = 'curl') {
    state.codeLang = lang;
    document.querySelectorAll('.code-tab').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
    $('codeSnippetOutput').textContent = generateSnippet(lang);
    $('codeModal').classList.remove('hidden');
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Event bindings
  ['envBaseUrl', 'envUsername', 'envPassword', 'proxyUrlInput', 'rememberLocalChk'].forEach((id) => {
    $(id).addEventListener('input', saveEnv);
    $(id).addEventListener('change', saveEnv);
  });

  $('togglePasswordBtn').onclick = () => {
    const inp = $('envPassword');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  };
  $('clearEnvBtn').onclick = () => {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    $('envBaseUrl').value = '';
    $('envUsername').value = '';
    $('envPassword').value = '';
    $('proxyUrlInput').value = '';
    saveEnv();
  };

  $('settingsBtn').onclick = () => $('settingsPopover').classList.toggle('hidden');
  $('closeSettingsBtn').onclick = () => $('settingsPopover').classList.add('hidden');
  $('saveSettingsBtn').onclick = () => { saveEnv(); $('settingsPopover').classList.add('hidden'); };
  $('resetProxyBtn').onclick = () => { $('proxyUrlInput').value = ''; saveEnv(); };

  $('searchInput').oninput = (e) => renderTree(e.target.value);
  $('sendBtn').onclick = sendRequest;
  $('codeBtn').onclick = () => openCodeModal('curl');
  $('closeCodeModalBtn').onclick = () => $('codeModal').classList.add('hidden');
  $('copyCodeBtn').onclick = () => navigator.clipboard.writeText($('codeSnippetOutput').textContent);
  $('copyResponseBtn').onclick = () => navigator.clipboard.writeText(state.lastResponseText);

  $('prettifyBtn').onclick = () => {
    try { $('jsonBodyInput').value = JSON.stringify(JSON.parse($('jsonBodyInput').value), null, 2); } catch (_) {}
  };
  $('addQueryBtn').onclick = () => { state.queryParams.push({ enabled: true, key: '', value: '' }); renderParamTables(); };
  $('addHeaderBtn').onclick = () => { state.headers.push({ enabled: true, key: '', value: '' }); renderParamTables(); };

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`panel-${btn.dataset.tab}`).classList.add('active');
    };
  });
  document.querySelectorAll('.res-tab').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.res-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      $('resBodyOutput').classList.toggle('hidden', btn.dataset.resTab !== 'resBody');
      $('resHeadersOutput').classList.toggle('hidden', btn.dataset.resTab !== 'resHeaders');
    };
  });
  document.querySelectorAll('.code-tab').forEach((btn) => {
    btn.onclick = () => openCodeModal(btn.dataset.lang);
  });

  $('closeCorsBtn').onclick = () => $('corsBanner').classList.add('hidden');
  $('copyNpxBtn').onclick = () => navigator.clipboard.writeText($('npxCorsCmd').textContent);
  $('setProxyRetryBtn').onclick = () => {
    $('proxyUrlInput').value = 'http://localhost:8010/proxy';
    saveEnv();
    sendRequest();
  };
  $('openCurlFromCorsBtn').onclick = () => openCodeModal('curl');
  $('openPythonFromCorsBtn').onclick = () => openCodeModal('python');

  loadEnv();
  loadCollection();
})();
