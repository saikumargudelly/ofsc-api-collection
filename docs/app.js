(() => {
  const STORAGE_KEY = 'ofsc_workbench_env_v1';
  const LAYOUT_KEY = 'ofsc_workbench_layout_v1';
  const CUSTOM_KEY = 'ofsc_workbench_custom_v1';
  const HISTORY_KEY = 'ofsc_workbench_history_v1';
  const MAX_HISTORY = 20;

  const state = {
    collection: null,
    requests: [],
    customItems: [],
    history: [],
    sidebarView: 'collection',
    activeReq: null,
    activeIsCustom: false,
    env: {
      baseUrl: 'https://your-instance.fs.ocs.oraclecloud.com',
      authMode: 'basic',
      username: '',
      password: '',
      bearerToken: '',
      proxyUrl: '',
      rememberLocal: false,
      vars: {}
    },
    layout: {
      sidebarWidth: 310,
      sidebarCollapsed: false,
      splitOrientation: 'vertical',
      requestSizePct: 50
    },
    pathParams: [],
    queryParams: [],
    headers: [],
    lastResponseText: '',
    codeLang: 'curl'
  };

  const $ = (id) => document.getElementById(id);

  // Event delegation for Collection Tree, History List, and KV Tables
  $('collectionTree').addEventListener('click', (e) => {
    const cloneBtn = e.target.closest('.hover-action-btn');
    if (cloneBtn) {
      e.stopPropagation();
      const idx = Number(cloneBtn.dataset.idx);
      const isCustom = cloneBtn.dataset.custom === '1';
      cloneToCustom(isCustom ? state.customItems[idx] : state.requests[idx]);
      return;
    }
    const reqEl = e.target.closest('.req-item');
    if (reqEl) {
      const idx = Number(reqEl.dataset.idx);
      const isCustom = reqEl.dataset.custom === '1';
      selectRequest(isCustom ? state.customItems[idx] : state.requests[idx], true);
    }
  });

  $('historyList').addEventListener('click', (e) => {
    const saveBtn = e.target.closest('.hover-action-btn');
    const row = e.target.closest('.history-row');
    if (!row) return;
    const h = state.history[Number(row.dataset.idx)];
    if (!h) return;
    if (saveBtn) {
      e.stopPropagation();
      cloneToCustom({
        name: h.name || h.path,
        request: { method: h.method, header: [], url: { raw: `{{base_url}}${h.path}` }, body: { mode: 'raw', raw: h.requestBody || '' } }
      });
    } else {
      loadHistoryEntry(h);
    }
  });

  function showToast(msg) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  function normalizeBaseUrl(raw) {
    const val = (raw || '').trim().replace(/\/+$/, '');
    if (!val) return '';
    if (/^https?:\/\//i.test(val)) return val;
    if (val.includes('.')) return `https://${val}`;
    return `https://${val}.fs.ocs.oraclecloud.com`;
  }

  function loadLayout() {
    try {
      const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}');
      Object.assign(state.layout, saved);
    } catch (_) {}
    applyLayout();
  }

  function saveLayout() {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(state.layout));
  }

  function applyLayout() {
    const sb = $('sidebarPane');
    sb.style.width = `${state.layout.sidebarWidth}px`;
    sb.classList.toggle('collapsed', state.layout.sidebarCollapsed);

    const ma = $('mainArea');
    const isHoriz = state.layout.splitOrientation === 'horizontal';
    ma.classList.toggle('split-horizontal', isHoriz);
    ma.classList.toggle('split-vertical', !isHoriz);
    $('toggleSplitBtn').textContent = isHoriz ? 'Split: Vertical' : 'Split: Horizontal';

    const rp = $('requestPane');
    if (isHoriz) {
      rp.style.width = `${state.layout.requestSizePct}%`;
      rp.style.height = '';
    } else {
      rp.style.height = `${state.layout.requestSizePct}%`;
      rp.style.width = '';
    }
  }

  function setupSplitters() {
    const sbSplitter = $('sidebarSplitter');
    sbSplitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      sbSplitter.classList.add('dragging');
      const onMove = (ev) => {
        const w = Math.max(200, Math.min(520, ev.clientX));
        state.layout.sidebarWidth = w;
        state.layout.sidebarCollapsed = false;
        applyLayout();
      };
      const onUp = () => {
        sbSplitter.classList.remove('dragging');
        saveLayout();
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    const paneSplitter = $('paneSplitter');
    paneSplitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      paneSplitter.classList.add('dragging');
      const maRect = $('mainArea').getBoundingClientRect();
      const onMove = (ev) => {
        const isHoriz = state.layout.splitOrientation === 'horizontal';
        const pct = isHoriz
          ? ((ev.clientX - maRect.left) / maRect.width) * 100
          : ((ev.clientY - maRect.top) / maRect.height) * 100;
        state.layout.requestSizePct = Math.max(25, Math.min(75, Math.round(pct)));
        applyLayout();
      };
      const onUp = () => {
        paneSplitter.classList.remove('dragging');
        saveLayout();
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function updateConnSummary() {
    const raw = (state.env.baseUrl || '').replace(/^https?:\/\//i, '');
    const host = raw ? raw.split('/')[0] : 'Not configured';
    const mode = state.env.authMode === 'bearer' ? 'Bearer' : 'Basic';
    $('connSummaryText').textContent = `${host} · ${mode}`;
  }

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
    $('envBearerToken').value = state.env.bearerToken || '';
    $('proxyUrlInput').value = state.env.proxyUrl || '';
    $('rememberLocalChk').checked = state.env.rememberLocal;
    setAuthMode(state.env.authMode || 'basic', false);
    updateProxyBadge();
    updateConnSummary();
    if (!state.env.baseUrl) $('connDrawer').classList.remove('hidden');
  }

  function saveEnv(normalizeUrl = false) {
    const rawBase = $('envBaseUrl').value;
    state.env.baseUrl = normalizeUrl ? normalizeBaseUrl(rawBase) : rawBase.trim().replace(/\/+$/, '');
    if (normalizeUrl && state.env.baseUrl) $('envBaseUrl').value = state.env.baseUrl;
    state.env.username = $('envUsername').value.trim();
    state.env.password = $('envPassword').value;
    state.env.bearerToken = $('envBearerToken').value.trim();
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
    updateConnSummary();
    renderUrlPreview();
  }

  function setAuthMode(mode, persist = true) {
    state.env.authMode = mode === 'bearer' ? 'bearer' : 'basic';
    $('authModeBasicBtn').classList.toggle('active', state.env.authMode === 'basic');
    $('authModeBearerBtn').classList.toggle('active', state.env.authMode === 'bearer');
    $('basicAuthFields').classList.toggle('hidden', state.env.authMode !== 'basic');
    $('bearerAuthFields').classList.toggle('hidden', state.env.authMode !== 'bearer');
    if (persist) saveEnv();
  }

  function getAuthHeader() {
    if (state.env.authMode === 'bearer') {
      return state.env.bearerToken ? `Bearer ${state.env.bearerToken}` : '';
    }
    if (state.env.username || state.env.password) {
      return 'Basic ' + btoa(`${state.env.username}:${state.env.password}`);
    }
    return '';
  }

  function updateProxyBadge() {
    $('proxyActiveBadge').classList.toggle('hidden', !state.env.proxyUrl);
  }

  function loadCustom() {
    try {
      state.customItems = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    } catch (_) {
      state.customItems = [];
    }
  }

  function saveCustom() {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(state.customItems));
  }

  function loadHistory() {
    try {
      state.history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch (_) {
      state.history = [];
    }
    $('historyCount').textContent = state.history.length;
  }

  function saveHistoryEntry(entry) {
    state.history.unshift(entry);
    if (state.history.length > MAX_HISTORY) state.history = state.history.slice(0, MAX_HISTORY);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
    } catch (_) {
      // Handle QuotaExceededError gracefully by trimming preview and oldest entries
      state.history = state.history.slice(0, 10).map((h) => ({ ...h, responsePreview: (h.responsePreview || '').slice(0, 500) }));
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history)); } catch (__) {}
    }
    $('historyCount').textContent = state.history.length;
    if (state.sidebarView === 'history') renderHistory($('searchInput').value);
  }

  function getRequestId(item) {
    if (item._customId) return `custom:${item._customId}`;
    const method = (item.request?.method || 'GET').toUpperCase();
    const rawUrl = typeof item.request?.url === 'string' ? item.request.url : (item.request?.url?.raw || '');
    return `${method}:${rawUrl.split('?')[0]}`;
  }

  async function loadCollection() {
    const candidates = [
      './ofsc.postman_collection.json',
      '../ofsc.postman_collection.json',
      'https://raw.githubusercontent.com/saikumargudelly/ofsc-api-collection/main/ofsc.postman_collection.json'
    ];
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
    $('collectionStats').textContent = `${state.requests.length + state.customItems.length} endpoints`;
    renderTree('');
    restoreFromHash();
  }

  function restoreFromHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#endpoint=')) return;
    const target = decodeURIComponent(hash.slice('#endpoint='.length));
    const match = state.customItems.find((r) => getRequestId(r) === target) || state.requests.find((r) => getRequestId(r) === target);
    if (match) selectRequest(match, false);
  }

  function createNewCustom() {
    const item = {
      _customId: `c_${Date.now()}`,
      name: 'Untitled Request',
      request: {
        method: 'GET',
        header: [],
        url: { raw: '{{base_url}}/' },
        body: { mode: 'raw', raw: '' }
      }
    };
    state.customItems.unshift(item);
    saveCustom();
    $('collectionStats').textContent = `${state.requests.length + state.customItems.length} endpoints`;
    setSidebarView('collection');
    selectRequest(item, true);
    showToast('Created custom endpoint');
  }

  function cloneToCustom(sourceItem) {
    if (!sourceItem) return;
    const cloned = JSON.parse(JSON.stringify(sourceItem));
    cloned._customId = `c_${Date.now()}`;
    cloned.name = `${sourceItem.name} (Copy)`;
    state.customItems.unshift(cloned);
    saveCustom();
    $('collectionStats').textContent = `${state.requests.length + state.customItems.length} endpoints`;
    setSidebarView('collection');
    selectRequest(cloned, true);
    showToast('Cloned to Custom');
  }

  function exportCustomCollection() {
    const exported = {
      info: {
        name: 'OFSC Custom Endpoints',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
      },
      item: state.customItems.map(({ _customId, ...rest }) => rest)
    };
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ofsc-custom.postman_collection.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported Custom collection');
  }

  function renderTree(filter) {
    const container = $('collectionTree');
    container.innerHTML = '';
    const q = filter.trim().toLowerCase();

    // Pinned Custom Folder
    if (state.customItems.length > 0) {
      const folderWrap = document.createElement('div');
      const headerRow = document.createElement('div');
      headerRow.className = 'folder-header-row';
      const header = document.createElement('div');
      header.className = 'folder-header';
      header.innerHTML = `<span>▾</span><span>Custom</span><span class="count-pill">${state.customItems.length}</span>`;
      const exportBtn = document.createElement('button');
      exportBtn.className = 'btn btn-ghost btn-sm';
      exportBtn.textContent = 'Export Custom';
      exportBtn.title = 'Export Custom as Postman v2.1 JSON';
      exportBtn.onclick = (e) => { e.stopPropagation(); exportCustomCollection(); };
      headerRow.appendChild(header);
      headerRow.appendChild(exportBtn);

      const children = document.createElement('div');
      children.className = 'folder-children';
      header.onclick = () => {
        children.classList.toggle('hidden');
        header.firstChild.textContent = children.classList.contains('hidden') ? '▸' : '▾';
      };

      let anyCustom = false;
      for (const item of state.customItems) {
        const method = (item.request.method || 'GET').toUpperCase();
        const rawUrl = typeof item.request.url === 'string' ? item.request.url : (item.request.url?.raw || '');
        if (q && !`${item.name} ${method} ${rawUrl}`.toLowerCase().includes(q)) continue;
        anyCustom = true;
        children.appendChild(buildReqRow(item, true));
      }
      if (anyCustom || !q) {
        folderWrap.appendChild(headerRow);
        folderWrap.appendChild(children);
        container.appendChild(folderWrap);
      }
    }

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
          parentEl.appendChild(buildReqRow(item, false));
          anyVisible = true;
        }
      }
      return anyVisible;
    };

    buildNode(state.collection?.item, container);
  }

  function buildReqRow(item, isCustom) {
    const method = (item.request.method || 'GET').toUpperCase();
    const idx = isCustom ? state.customItems.indexOf(item) : state.requests.indexOf(item);
    const wrap = document.createElement('div');
    wrap.className = 'req-item-row';
    wrap.innerHTML = `<div class="req-item${state.activeReq === item ? ' active' : ''}" data-idx="${idx}" data-custom="${isCustom ? '1' : '0'}"><span class="method-micro method-${method.toLowerCase()}">${method}</span><span class="req-item-name">${escapeHtml(item.name)}</span></div><button class="btn btn-ghost btn-sm hover-action-btn" data-idx="${idx}" data-custom="${isCustom ? '1' : '0'}" type="button">Clone</button>`;
    return wrap;
  }

  function formatRelativeTime(ts) {
    const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }

  function renderHistory(filter) {
    const list = $('historyList');
    list.innerHTML = '';
    const q = (filter || '').trim().toLowerCase();
    const items = state.history.filter((h) => !q || `${h.method} ${h.name} ${h.path} ${h.status}`.toLowerCase().includes(q));
    if (!items.length) {
      list.innerHTML = '<p class="empty-hint" style="padding:8px;">No matching history runs.</p>';
      return;
    }
    items.forEach((h) => {
      const idx = state.history.indexOf(h);
      const row = document.createElement('div');
      row.className = 'history-row';
      row.dataset.idx = idx;
      row.innerHTML = `
        <div class="history-main">
          <div class="history-top">
            <span class="method-micro method-${h.method.toLowerCase()}">${h.method}</span>
            <span class="history-path">${escapeHtml(h.path)}</span>
          </div>
          <div class="history-meta">
            <span>${escapeHtml(String(h.status))}</span>
            <span>${h.latencyMs} ms</span>
            <span>${formatRelativeTime(h.timestamp)}</span>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm hover-action-btn" type="button">Save to Custom</button>
      `;
      list.appendChild(row);
    });
  }

  function loadHistoryEntry(h) {
    const tempItem = {
      name: h.name || h.path,
      request: {
        method: h.method,
        header: [],
        url: { raw: `{{base_url}}${h.path}` },
        body: { mode: 'raw', raw: h.requestBody || '' }
      }
    };
    selectRequest(tempItem, false);
    state.lastResponseText = h.responsePreview || '';
    $('responseMeta').classList.remove('hidden');
    $('resStatusBadge').textContent = String(h.status);
    $('resStatusBadge').className = 'status-badge ' + (String(h.status).startsWith('2') ? 'status-ok' : 'status-err');
    $('resTime').textContent = `${h.latencyMs} ms`;
    $('resSize').textContent = 'snapshot';
    try {
      renderHighlightedJson(JSON.stringify(JSON.parse(state.lastResponseText), null, 2));
    } catch (_) {
      $('resBodyOutput').textContent = state.lastResponseText || '(empty response)';
    }
    $('copyResponseBtn').disabled = !state.lastResponseText;
    $('downloadResponseBtn').disabled = !state.lastResponseText;
  }

  function setSidebarView(view) {
    state.sidebarView = view;
    $('viewCollectionBtn').classList.toggle('active', view === 'collection');
    $('viewHistoryBtn').classList.toggle('active', view === 'history');
    $('collectionTree').classList.toggle('hidden', view !== 'collection');
    $('historyPanel').classList.toggle('hidden', view !== 'history');
    if (view === 'history') renderHistory($('searchInput').value);
    else renderTree($('searchInput').value);
  }

  function parseUrlParamsFromRaw(rawUrl) {
    const [pathPart, queryPart] = (rawUrl || '').split('?');
    const pathMatches = [...new Set([...pathPart.matchAll(/(?::([a-zA-Z0-9_]+)|\{\{([^}]+)\}\})/g)].map((m) => m[1] || m[2]).filter((k) => k !== 'base_url'))];
    state.pathParams = pathMatches.map((k) => {
      const existing = state.pathParams.find((p) => p.key === k);
      return { key: k, value: existing ? existing.value : (state.env.vars[k] || '') };
    });

    state.queryParams = [];
    if (queryPart) {
      for (const pair of queryPart.split('&')) {
        const [k, v = ''] = pair.split('=');
        if (k) state.queryParams.push({ enabled: true, key: decodeURIComponent(k), value: decodeURIComponent(v) });
      }
    }
  }

  function selectRequest(item, updateHash = true) {
    state.activeReq = item;
    state.activeIsCustom = Boolean(item._customId);
    if (updateHash) {
      history.replaceState(null, '', `#endpoint=${encodeURIComponent(getRequestId(item))}`);
    }
    if (state.sidebarView === 'collection') renderTree($('searchInput').value);

    const req = item.request;
    const method = (req.method || 'GET').toUpperCase();
    $('reqMethodBadge').className = `method-badge method-${method.toLowerCase()}`;
    $('reqMethodBadge').textContent = method;
    $('reqMethodBadge').classList.toggle('hidden', state.activeIsCustom);
    $('customMethodSelect').classList.toggle('hidden', !state.activeIsCustom);
    $('customMethodSelect').value = method;

    const rawUrl = typeof req.url === 'string' ? req.url : (req.url?.raw || '');
    $('reqUrlPreview').classList.toggle('hidden', state.activeIsCustom);
    $('customUrlInput').classList.toggle('hidden', !state.activeIsCustom);
    $('customUrlInput').value = rawUrl;

    $('reqName').textContent = item.name;
    $('customNameInput').value = item.name;
    $('customNameInput').classList.toggle('hidden', !state.activeIsCustom);
    $('reqName').classList.toggle('hidden', state.activeIsCustom);
    $('deleteCustomBtn').classList.toggle('hidden', !state.activeIsCustom);

    $('sendBtn').disabled = false;
    $('codeBtn').disabled = false;
    $('corsBanner').classList.add('hidden');

    const desc = typeof req.description === 'string' ? req.description : (req.description?.content || '');
    $('docsContent').textContent = desc.trim() || 'No documentation available for this endpoint.';

    parseUrlParamsFromRaw(rawUrl);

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

  function getEffectiveBase(useProxy = true) {
    if (useProxy && state.env.proxyUrl) return state.env.proxyUrl;
    return normalizeBaseUrl(state.env.baseUrl) || 'https://your-instance.fs.ocs.oraclecloud.com';
  }

  function buildPathOnly() {
    if (!state.activeReq) return '';
    const rawUrl = state.activeIsCustom
      ? $('customUrlInput').value
      : (typeof state.activeReq.request.url === 'string' ? state.activeReq.request.url : (state.activeReq.request.url?.raw || ''));
    let pathOnly = rawUrl.split('?')[0].replace(/\{\{base_url\}\}/g, '');
    pathOnly = pathOnly.replace(/\{\{([^}]+)\}\}/g, (_, k) => resolveVar(k) || `{{${k}}}`);
    pathOnly = pathOnly.replace(/:([a-zA-Z0-9_]+)/g, (_, k) => resolveVar(k) || `:${k}`);
    return pathOnly;
  }

  function buildTargetUrl(useProxy = true) {
    if (!state.activeReq) return '';
    const pathOnly = buildPathOnly();
    const qs = state.queryParams
      .filter((q) => q.enabled && q.key)
      .map((q) => `${encodeURIComponent(q.key)}=${encodeURIComponent(q.value)}`)
      .join('&');
    return `${getEffectiveBase(useProxy)}${pathOnly}${qs ? '?' + qs : ''}`;
  }

  function renderUrlPreview() {
    const el = $('reqUrlPreview');
    if (!state.activeReq) return;
    const rawUrl = typeof state.activeReq.request.url === 'string'
      ? state.activeReq.request.url
      : (state.activeReq.request.url?.raw || '');
    const qs = state.queryParams.filter((q) => q.enabled && q.key).map((q) => `${q.key}=${q.value}`).join('&');
    const display = rawUrl.split('?')[0] + (qs ? `?${qs}` : '');
    let html = escapeHtml(display).replace(/\{\{([^}]+)\}\}/g, (_, k) => {
      const val = resolveVar(k);
      const cls = val ? 'var-token' : 'var-token var-unset';
      const title = val ? `${k} = ${val}` : `${k} is unset`;
      return `<span class="${cls}" title="${escapeHtml(title)}">{{${escapeHtml(k)}}}</span>`;
    });
    html = html.replace(/(^|\/):([a-zA-Z0-9_]+)/g, (_, prefix, k) => {
      const val = resolveVar(k);
      const cls = val ? 'var-token' : 'var-token var-unset';
      const title = val ? `${k} = ${val}` : `${k} is unset`;
      return `${prefix}<span class="${cls}" title="${escapeHtml(title)}">:${escapeHtml(k)}</span>`;
    });
    el.innerHTML = html;
  }

  function renderHighlightedJson(text) {
    const out = $('resBodyOutput');
    if (!text) {
      out.textContent = '(empty response)';
      return;
    }
    const highlighted = escapeHtml(text).replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = 'json-num';
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? 'json-key' : 'json-str';
        } else if (/true|false/.test(match)) {
          cls = 'json-bool';
        } else if (/null/.test(match)) {
          cls = 'json-null';
        }
        return `<span class="${cls}">${match}</span>`;
      }
    );
    const lines = highlighted.split('\n');
    out.innerHTML = lines.map((line, i) => `<div class="json-line"><span class="json-ln">${i + 1}</span><span>${line}</span></div>`).join('');
  }

  function showCorsBanner() {
    const base = getEffectiveBase(false);
    $('npxCorsCmd').textContent = `npx local-cors-proxy --proxyUrl ${base} --port 8010`;
    $('corsOriginHint').textContent = window.location.origin;
    $('corsBanner').classList.remove('hidden');
  }

  async function testConnection() {
    saveEnv(true);
    const statusEl = $('testConnStatus');
    const dot = $('connStatusDot');
    statusEl.className = 'conn-status';
    statusEl.textContent = 'Testing...';
    statusEl.classList.remove('hidden');

    const headers = {};
    const auth = getAuthHeader();
    if (auth) headers['Authorization'] = auth;

    const t0 = performance.now();
    try {
      const res = await fetch(`${getEffectiveBase(true)}/rest/ofscMetadata/v1/properties?limit=1`, { method: 'GET', headers });
      const ms = Math.round(performance.now() - t0);
      statusEl.textContent = `${res.status} ${res.statusText} · ${ms} ms`;
      statusEl.className = `conn-status ${res.ok ? 'ok' : 'err'}`;
      dot.className = `status-dot ${res.ok ? 'ok' : 'err'}`;
      showToast(res.ok ? `Connected · ${ms}ms` : `Connection returned ${res.status}`);
    } catch (err) {
      statusEl.textContent = 'Network / CORS Error';
      statusEl.className = 'conn-status err';
      dot.className = 'status-dot err';
      if (err instanceof TypeError) showCorsBanner();
    }
  }

  async function fetchOAuthToken() {
    saveEnv(true);
    const cid = $('oauthClientId').value.trim();
    const csec = $('oauthClientSecret').value;
    const statusEl = $('oauthStatus');
    if (!cid || !csec) {
      statusEl.textContent = 'Enter Client ID and Client Secret.';
      return;
    }
    statusEl.textContent = 'Requesting token...';
    try {
      const res = await fetch(`${getEffectiveBase(true)}/rest/oauthTokenService/v2/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': 'Basic ' + btoa(`${cid}:${csec}`)
        },
        body: 'grant_type=client_credentials'
      });
      const data = await res.json();
      if (!res.ok || !data.access_token) {
        statusEl.textContent = `Error ${res.status}: ${data.error_description || data.title || 'Failed'}`;
        return;
      }
      $('envBearerToken').value = data.access_token;
      setAuthMode('bearer');
      saveEnv();
      statusEl.textContent = 'Token saved.';
      $('oauthPopover').classList.add('hidden');
      showToast('Bearer token saved');
    } catch (err) {
      statusEl.textContent = `Failed: ${err.message}`;
      if (err instanceof TypeError) showCorsBanner();
    }
  }

  async function sendRequest() {
    if (!state.activeReq) return;
    saveEnv(true);
    $('corsBanner').classList.add('hidden');
    $('responseProgress').classList.remove('hidden');
    $('sendBtn').disabled = true;
    $('sendBtn').textContent = 'Sending...';

    const method = (state.activeIsCustom ? $('customMethodSelect').value : (state.activeReq.request.method || 'GET')).toUpperCase();
    const url = buildTargetUrl(true);
    const pathOnly = buildPathOnly();
    const bodyText = $('jsonBodyInput').value;
    const headers = {};
    state.headers.filter((h) => h.enabled && h.key).forEach((h) => { headers[h.key] = h.value; });
    const auth = getAuthHeader();
    if (auth) headers['Authorization'] = auth;

    const opts = { method, headers };
    if (!['GET', 'HEAD'].includes(method) && bodyText.trim()) {
      opts.body = bodyText;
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
        renderHighlightedJson(state.lastResponseText);
      } catch (_) {
        state.lastResponseText = text;
        $('resBodyOutput').textContent = text || '(empty response)';
      }
      $('copyResponseBtn').disabled = false;
      $('downloadResponseBtn').disabled = false;

      const hdrLines = [];
      res.headers.forEach((v, k) => hdrLines.push(`${k}: ${v}`));
      $('resHeaderCount').textContent = hdrLines.length;
      $('resHeadersOutput').textContent = hdrLines.join('\n') || '(no headers exposed)';

      saveHistoryEntry({
        id: `h_${Date.now()}`,
        method,
        name: state.activeReq.name,
        path: pathOnly,
        requestBody: bodyText.slice(0, 4000),
        status: `${res.status} ${res.statusText}`,
        latencyMs: elapsed,
        timestamp: Date.now(),
        responsePreview: state.lastResponseText.slice(0, 16384)
      });
    } catch (err) {
      const elapsed = Math.round(performance.now() - t0);
      $('responseMeta').classList.add('hidden');
      $('resBodyOutput').textContent = `Request failed: ${err.message}`;
      saveHistoryEntry({
        id: `h_${Date.now()}`,
        method,
        name: state.activeReq.name,
        path: pathOnly,
        requestBody: bodyText.slice(0, 4000),
        status: 'CORS/ERR',
        latencyMs: elapsed,
        timestamp: Date.now(),
        responsePreview: err.message
      });
      if (err instanceof TypeError) showCorsBanner();
    } finally {
      $('responseProgress').classList.add('hidden');
      $('sendBtn').disabled = false;
      $('sendBtn').innerHTML = 'Send <kbd class="kbd-hint kbd-on-accent">⌘↵</kbd>';
    }
  }

  function generateSnippet(lang) {
    const method = (state.activeIsCustom ? $('customMethodSelect').value : (state.activeReq?.request?.method || 'GET')).toUpperCase();
    const url = buildTargetUrl(false);
    const body = $('jsonBodyInput').value.trim();
    const authHeader = getAuthHeader() || 'Basic <base64>';

    if (lang === 'curl') {
      let cmd = `curl -X ${method} "${url}" \\\n  -H "Authorization: ${authHeader}"`;
      state.headers.filter((h) => h.enabled && h.key).forEach((h) => {
        cmd += ` \\\n  -H "${h.key}: ${h.value}"`;
      });
      if (body && !['GET', 'HEAD'].includes(method)) cmd += ` \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
      return cmd;
    }
    if (lang === 'fetch') {
      const hdrs = { Authorization: authHeader };
      state.headers.filter((h) => h.enabled && h.key).forEach((h) => { hdrs[h.key] = h.value; });
      return `const res = await fetch("${url}", {\n  method: "${method}",\n  headers: ${JSON.stringify(hdrs, null, 2)}${body && !['GET', 'HEAD'].includes(method) ? `,\n  body: ${JSON.stringify(body)}` : ''}\n});\nconsole.log(await res.json());`;
    }
    const hdrsObj = Object.fromEntries(state.headers.filter((h) => h.enabled && h.key).map((h) => [h.key, h.value]));
    if (state.env.authMode === 'bearer') {
      hdrsObj['Authorization'] = authHeader;
      return `import requests\n\nres = requests.request(\n    "${method}",\n    "${url}",\n    headers=${JSON.stringify(hdrsObj)}${body && !['GET', 'HEAD'].includes(method) ? `,\n    data=${JSON.stringify(body)}` : ''}\n)\nprint(res.status_code, res.text)`;
    }
    return `import requests\n\nres = requests.request(\n    "${method}",\n    "${url}",\n    auth=("${state.env.username || 'user'}", "${state.env.password || 'pass'}"),\n    headers=${JSON.stringify(hdrsObj)}${body && !['GET', 'HEAD'].includes(method) ? `,\n    data=${JSON.stringify(body)}` : ''}\n)\nprint(res.status_code, res.text)`;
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
  $('connSummaryBtn').onclick = () => $('connDrawer').classList.toggle('hidden');
  $('toggleSidebarBtn').onclick = () => {
    state.layout.sidebarCollapsed = !state.layout.sidebarCollapsed;
    applyLayout();
    saveLayout();
  };
  $('toggleSplitBtn').onclick = () => {
    state.layout.splitOrientation = state.layout.splitOrientation === 'vertical' ? 'horizontal' : 'vertical';
    applyLayout();
    saveLayout();
  };

  $('viewCollectionBtn').onclick = () => setSidebarView('collection');
  $('viewHistoryBtn').onclick = () => setSidebarView('history');
  $('newCustomBtn').onclick = createNewCustom;
  $('clearHistoryBtn').onclick = () => {
    state.history = [];
    localStorage.removeItem(HISTORY_KEY);
    $('historyCount').textContent = '0';
    renderHistory($('searchInput').value);
    showToast('History cleared');
  };

  // Custom item live editing
  $('customMethodSelect').onchange = (e) => {
    if (!state.activeIsCustom) return;
    state.activeReq.request.method = e.target.value;
    saveCustom();
    renderTree($('searchInput').value);
  };
  $('customNameInput').oninput = (e) => {
    if (!state.activeIsCustom) return;
    state.activeReq.name = e.target.value || 'Untitled Request';
    saveCustom();
    renderTree($('searchInput').value);
  };
  $('customUrlInput').oninput = (e) => {
    if (!state.activeIsCustom) return;
    state.activeReq.request.url = { raw: e.target.value };
    parseUrlParamsFromRaw(e.target.value);
    renderParamTables();
    saveCustom();
  };
  $('deleteCustomBtn').onclick = () => {
    if (!state.activeIsCustom) return;
    state.customItems = state.customItems.filter((c) => c._customId !== state.activeReq._customId);
    saveCustom();
    $('collectionStats').textContent = `${state.requests.length + state.customItems.length} endpoints`;
    state.activeReq = null;
    state.activeIsCustom = false;
    $('sendBtn').disabled = true;
    $('codeBtn').disabled = true;
    $('deleteCustomBtn').classList.add('hidden');
    $('reqName').textContent = 'No endpoint selected';
    $('reqName').classList.remove('hidden');
    $('customNameInput').classList.add('hidden');
    renderTree($('searchInput').value);
    showToast('Deleted custom endpoint');
  };

  $('envBaseUrl').addEventListener('blur', () => saveEnv(true));
  ['envBaseUrl', 'envUsername', 'envPassword', 'envBearerToken', 'proxyUrlInput', 'rememberLocalChk'].forEach((id) => {
    $(id).addEventListener('input', () => saveEnv(false));
    $(id).addEventListener('change', () => saveEnv(false));
  });

  $('authModeBasicBtn').onclick = () => setAuthMode('basic');
  $('authModeBearerBtn').onclick = () => setAuthMode('bearer');

  const EYE_OPEN_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  $('togglePasswordBtn').onclick = () => {
    const inp = $('envPassword');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('togglePasswordBtn').innerHTML = show ? EYE_OFF_SVG : EYE_OPEN_SVG;
  };
  $('toggleBearerBtn').onclick = () => {
    const inp = $('envBearerToken');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('toggleBearerBtn').innerHTML = show ? EYE_OFF_SVG : EYE_OPEN_SVG;
  };
  $('clearEnvBtn').onclick = () => {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    $('envBaseUrl').value = '';
    $('envUsername').value = '';
    $('envPassword').value = '';
    $('envBearerToken').value = '';
    $('proxyUrlInput').value = '';
    $('testConnStatus').classList.add('hidden');
    $('connStatusDot').className = 'status-dot';
    saveEnv(false);
    showToast('Credentials cleared');
  };

  $('testConnBtn').onclick = testConnection;
  $('getTokenBtn').onclick = () => $('oauthPopover').classList.toggle('hidden');
  $('closeOauthBtn').onclick = () => $('oauthPopover').classList.add('hidden');
  $('fetchTokenBtn').onclick = fetchOAuthToken;

  $('settingsBtn').onclick = () => $('settingsPopover').classList.toggle('hidden');
  $('collapseAllBtn').onclick = () => {
    $('collectionTree').querySelectorAll('.folder-children').forEach((el) => el.classList.add('hidden'));
  };

  let searchTimer = null;
  $('searchInput').oninput = (e) => {
    clearTimeout(searchTimer);
    const val = e.target.value;
    searchTimer = setTimeout(() => {
      if (state.sidebarView === 'history') renderHistory(val);
      else renderTree(val);
    }, 80);
  };
  $('sendBtn').onclick = sendRequest;
  $('codeBtn').onclick = () => openCodeModal('curl');
  $('closeCodeModalBtn').onclick = () => $('codeModal').classList.add('hidden');
  $('copyCodeBtn').onclick = () => {
    navigator.clipboard.writeText($('codeSnippetOutput').textContent);
    showToast(`Copied ${state.codeLang}`);
  };
  $('copyResponseBtn').onclick = () => {
    navigator.clipboard.writeText(state.lastResponseText);
    showToast('Copied response');
  };
  $('downloadResponseBtn').onclick = () => {
    const blob = new Blob([state.lastResponseText], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ofsc-response.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Downloaded ofsc-response.json');
  };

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
  $('copyNpxBtn').onclick = () => {
    navigator.clipboard.writeText($('npxCorsCmd').textContent);
    showToast('Copied npx command');
  };
  $('setProxyRetryBtn').onclick = () => {
    $('proxyUrlInput').value = 'http://localhost:8010/proxy';
    saveEnv(false);
    sendRequest();
  };
  $('openCurlFromCorsBtn').onclick = () => openCodeModal('curl');
  $('openPythonFromCorsBtn').onclick = () => openCodeModal('python');

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('searchInput').focus();
    } else if (e.key === '/' && !isInput) {
      e.preventDefault();
      $('searchInput').focus();
    } else if (e.key === '[' && !isInput) {
      e.preventDefault();
      $('toggleSidebarBtn').click();
    } else if (e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      createNewCustom();
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.activeReq) {
      e.preventDefault();
      sendRequest();
    } else if (e.key === 'Escape') {
      $('settingsPopover').classList.add('hidden');
      $('oauthPopover').classList.add('hidden');
      $('codeModal').classList.add('hidden');
    }
  });

  loadLayout();
  setupSplitters();
  loadEnv();
  loadCustom();
  loadHistory();
  loadCollection();
})();
