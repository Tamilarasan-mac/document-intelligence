(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const uid = (prefix = 'id') => `${prefix}-${(window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)}`;

  const appShell = $('#app-shell');
  const sidebar = $('#sidebar');
  const sidebarScrim = $('#sidebar-scrim');
  const sidebarCollapseBtn = $('#sidebar-collapse-btn');
  const mobileMenuBtn = $('#mobile-menu-btn');
  const navNewConversation = $('#nav-new-conversation');
  const navHistoryCount = $('#nav-history-count');
  const navLibraryCount = $('#nav-library-count');
  const topbarStatus = $('#topbar-status');
  const systemStatusLabel = $('#system-status-label');
  const statusSystem = $('#status-system');
  const statusPostgres = $('#status-postgres');
  const statusOllama = $('#status-ollama');

  const chatMessages = $('#chat-messages');
  const chatTextarea = $('#chat-textarea');
  const sendBtn = $('#send-btn');
  const stopBtn = $('#stop-btn');
  const composerUploadBtn = $('#composer-upload-btn');
  const modeAskBtn = $('#mode-ask-btn');
  const modeSearchBtn = $('#mode-search-btn');
  const modeIndicator = $('#mode-indicator');
  const clearChatBtn = $('#clear-chat-btn');
  const conversationTitle = $('#conversation-title');

  const dropzone = $('#dropzone');
  const dropzoneContent = $('.dropzone__content', dropzone);
  const fileInput = $('#file-input');
  const uploadLoader = $('#upload-loader');
  const uploadProgressText = $('#upload-progress-text');
  const uploadProgressPercent = $('#upload-progress-percent');
  const uploadProgressBar = $('#upload-progressbar');
  const uploadProgressFill = $('#upload-progress-fill');
  const uploadStatus = $('#upload-status');
  const uploadDocList = $('#upload-doc-list');
  const uploadDocCount = $('#upload-doc-count');
  const libraryList = $('#library-list');
  const libraryDocTotal = $('#library-doc-total');
  const libraryChunkTotal = $('#library-chunk-total');

  const historyList = $('#history-list');
  const historyClearBtn = $('#history-clear-btn');
  const searchForm = $('#search-form');
  const searchInput = $('#search-input');
  const searchSubmitBtn = $('#search-submit-btn');
  const searchStatus = $('#search-status');
  const searchResults = $('#search-results');

  const motionToggle = $('#settings-motion-toggle');
  const sidebarToggle = $('#settings-sidebar-toggle');
  const settingsClearHistory = $('#settings-clear-history');

  const toast = $('#toast');
  const sourceModal = $('#source-modal');
  const modalDocTitle = $('#modal-doc-title');
  const modalChunkId = $('#modal-chunk-id');
  const modalDocumentIdRow = $('#modal-document-id-row');
  const modalDocumentId = $('#modal-document-id');
  const modalChunkContent = $('#modal-chunk-content');
  const modalCloseBtn = $('#modal-close-btn');
  const modalCloseFooter = $('#modal-close-footer');
  const modalCopyBtn = $('#modal-copy-btn');

  const initialWelcomeMarkup = chatMessages.innerHTML.trim();
  const VIEW_NAMES = ['chat', 'history', 'library', 'search', 'upload', 'settings'];
  const VALID_EXTENSIONS = ['.pdf', '.docx', '.txt'];
  const MAX_FILE_SIZE = 10 * 1024 * 1024;

  const state = {
    currentMode: 'ask',
    isGenerating: false,
    abortController: null,
    currentRequest: null,
    isUploading: false,
    indexedDocs: [],
    conversations: [],
    activeConversationId: null,
    selectedView: 'chat',
    reduceMotion: false,
    sidebarCollapsed: false,
    lastSearchResults: [],
    lastSearchQuery: '',
    toastTimer: null,
    uploadStatusTimer: null,
    lastFocusedElement: null,
    modalSource: null
  };

  let canvasController = null;

  function init() {
    loadPreferences();
    createConversation();
    bindEvents();
    renderConversation();
    renderDocs();
    renderHistory();
    setMode('ask');
    updateSendStopButtons();
    updateSidebarToggleState();
    updateMotionToggleState();
    setSystemStatus('online');
    canvasController = initAtomicCanvas();
    switchView('chat', { closeDrawer: false });
  }

  function safeStorageGet(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }

  function safeStorageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  }

  function loadPreferences() {
    const storedMotion = safeStorageGet('di.reduceMotion');
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.reduceMotion = storedMotion === null ? Boolean(prefersReduced) : storedMotion === 'true';
    document.documentElement.classList.toggle('reduce-motion', state.reduceMotion);
    state.sidebarCollapsed = safeStorageGet('di.sidebarCollapsed') === 'true';
    appShell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function updateMotionToggleState() {
    motionToggle.setAttribute('aria-checked', String(state.reduceMotion));
  }

  function updateSidebarToggleState() {
    const collapsed = state.sidebarCollapsed;
    sidebarCollapseBtn.setAttribute('aria-expanded', String(!collapsed));
    sidebarCollapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    sidebarCollapseBtn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    sidebarToggle.setAttribute('aria-checked', String(collapsed));
  }

  function setSidebarCollapsed(collapsed, persist = true) {
    state.sidebarCollapsed = Boolean(collapsed);
    appShell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    if (persist) safeStorageSet('di.sidebarCollapsed', String(state.sidebarCollapsed));
    updateSidebarToggleState();
  }

  function setReducedMotion(enabled, persist = true) {
    state.reduceMotion = Boolean(enabled);
    document.documentElement.classList.toggle('reduce-motion', state.reduceMotion);
    if (persist) safeStorageSet('di.reduceMotion', String(state.reduceMotion));
    updateMotionToggleState();
    if (canvasController) canvasController.syncMotion();
  }

  function openMobileSidebar() {
    appShell.classList.add('sidebar-open');
    mobileMenuBtn.setAttribute('aria-expanded', 'true');
    mobileMenuBtn.setAttribute('aria-label', 'Close navigation');
    sidebarScrim.setAttribute('aria-hidden', 'false');
  }

  function closeMobileSidebar() {
    appShell.classList.remove('sidebar-open');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
    mobileMenuBtn.setAttribute('aria-label', 'Open navigation');
    sidebarScrim.setAttribute('aria-hidden', 'true');
  }

  function toggleMobileSidebar() {
    if (appShell.classList.contains('sidebar-open')) closeMobileSidebar();
    else openMobileSidebar();
  }

  function setSystemStatus(kind) {
    const map = {
      online: { value: 'ONLINE', label: 'SYSTEM ONLINE', cls: 'is-online' },
      fault: { value: 'DEGRADED', label: 'SYSTEM DEGRADED', cls: 'is-fault' },
      offline: { value: 'OFFLINE', label: 'SYSTEM OFFLINE', cls: 'is-offline' }
    };
    const config = map[kind] || map.online;
    statusSystem.textContent = config.value;
    statusSystem.className = `telemetry__value ${config.cls}`;
    topbarStatus.className = `topbar__status ${config.cls}`;
    systemStatusLabel.textContent = config.label;
  }

  function setDependencyStatus(element, value, cls) {
    element.textContent = value;
    element.className = `telemetry__value ${cls}`;
  }

  function markDependenciesActive() {
    setDependencyStatus(statusPostgres, 'ACTIVE', 'is-online');
    setDependencyStatus(statusOllama, 'ACTIVE', 'is-online');
    setSystemStatus('online');
  }

  function handleHttpFailure(status) {
    if (status >= 500) {
      setSystemStatus('fault');
      setDependencyStatus(statusPostgres, 'CHECK', 'is-fault');
      setDependencyStatus(statusOllama, 'CHECK', 'is-fault');
    } else {
      setSystemStatus('online');
    }
  }

  function handleNetworkFailure() {
    setSystemStatus('offline');
    setDependencyStatus(statusPostgres, 'OFFLINE', 'is-offline');
    setDependencyStatus(statusOllama, 'OFFLINE', 'is-offline');
  }

  function switchView(viewName, options = {}) {
    const target = VIEW_NAMES.includes(viewName) ? viewName : 'chat';
    const { closeDrawer = true } = options;
    state.selectedView = target;

    $$('[data-view-panel]').forEach(panel => {
      const isActive = panel.dataset.viewPanel === target;
      panel.classList.toggle('is-active', isActive);
      panel.hidden = !isActive;
    });

    $$('.nav-item[data-view]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.view === target);
    });
    navNewConversation.classList.toggle('is-active', target === 'chat');

    if (target === 'history') renderHistory();
    if (target === 'library') renderDocs();
    if (target === 'chat' && window.innerWidth > 760 && options.focusComposer) {
      requestAnimationFrame(() => chatTextarea.focus({ preventScroll: true }));
    }
    if (closeDrawer) closeMobileSidebar();
  }

  function setMode(mode) {
    state.currentMode = mode === 'search' ? 'search' : 'ask';
    const isAsk = state.currentMode === 'ask';
    modeAskBtn.classList.toggle('is-active', isAsk);
    modeSearchBtn.classList.toggle('is-active', !isAsk);
    modeAskBtn.setAttribute('aria-pressed', String(isAsk));
    modeSearchBtn.setAttribute('aria-pressed', String(!isAsk));
    modeIndicator.innerHTML = isAsk
      ? 'Mode: <strong>Ask AI (RAG)</strong>'
      : 'Mode: <strong>Direct Chunk Search (pgvector)</strong>';
    chatTextarea.placeholder = isAsk ? 'Ask your documents anything...' : 'Search semantic chunks...';
  }

  function autoResizeTextarea() {
    chatTextarea.style.height = 'auto';
    chatTextarea.style.height = `${Math.min(chatTextarea.scrollHeight, 180)}px`;
  }

  function updateSendStopButtons() {
    if (state.isGenerating) {
      sendBtn.classList.add('hidden');
      stopBtn.classList.remove('hidden');
    } else {
      stopBtn.classList.add('hidden');
      sendBtn.classList.remove('hidden');
      sendBtn.disabled = chatTextarea.value.trim().length === 0;
    }
  }

  function bindEvents() {
    sidebarCollapseBtn.addEventListener('click', () => setSidebarCollapsed(!state.sidebarCollapsed));
    mobileMenuBtn.addEventListener('click', toggleMobileSidebar);
    sidebarScrim.addEventListener('click', closeMobileSidebar);

    navNewConversation.addEventListener('click', startNewConversation);
    historyList.addEventListener('click', handleHistoryClick);

    document.addEventListener('click', (event) => {
      const viewButton = event.target.closest('button[data-view]');
      if (viewButton) switchView(viewButton.dataset.view);
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1180) closeMobileSidebar();
    });

    modeAskBtn.addEventListener('click', () => setMode('ask'));
    modeSearchBtn.addEventListener('click', () => setMode('search'));
    clearChatBtn.addEventListener('click', clearActiveConversation);

    chatTextarea.addEventListener('input', () => {
      autoResizeTextarea();
      updateSendStopButtons();
    });

    chatTextarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (!sendBtn.disabled && !state.isGenerating) startComposerQuery();
      }
    });

    sendBtn.addEventListener('click', () => {
      if (!sendBtn.disabled && !state.isGenerating) startComposerQuery();
    });

    stopBtn.addEventListener('click', () => abortGeneration(false));

    composerUploadBtn.addEventListener('click', () => {
      switchView('upload');
      fileInput.click();
    });

    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        switchView('chat', { focusComposer: false });
        chatTextarea.focus();
      }
      if (event.key === 'Escape') {
        if (sourceModal.classList.contains('is-open')) closeSourceModal();
        else if (appShell.classList.contains('sidebar-open')) closeMobileSidebar();
      }
    });

    motionToggle.addEventListener('click', () => {
      setReducedMotion(!state.reduceMotion);
      showToast(state.reduceMotion ? 'Reduced motion enabled' : 'Atomic motion enabled');
    });
    sidebarToggle.addEventListener('click', () => setSidebarCollapsed(!state.sidebarCollapsed));
    settingsClearHistory.addEventListener('click', clearAllHistory);
    historyClearBtn.addEventListener('click', clearAllHistory);

    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      runSemanticSearchView();
    });

    searchResults.addEventListener('click', handleSearchResultsClick);
    chatMessages.addEventListener('click', handleChatMessagesClick);

    modalCloseBtn.addEventListener('click', closeSourceModal);
    modalCloseFooter.addEventListener('click', closeSourceModal);
    sourceModal.addEventListener('click', (event) => {
      if (event.target === sourceModal) closeSourceModal();
    });
    modalCopyBtn.addEventListener('click', () => {
      if (state.modalSource && state.modalSource.content) copyToClipboard(state.modalSource.content);
    });

    bindUploadEvents();
  }

  function startComposerQuery() {
    const question = chatTextarea.value.trim();
    if (!question || state.isGenerating) return;
    chatTextarea.value = '';
    autoResizeTextarea();
    runQuery(question);
    updateSendStopButtons();
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard')).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    try {
      document.execCommand('copy');
      showToast('Copied to clipboard');
    } catch {
      showToast('Failed to copy');
    }
    helper.remove();
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function truncate(text, length) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > length ? `${clean.slice(0, length - 1).trimEnd()}…` : clean;
  }

  function makeTitle(text) {
    return truncate(text, 62) || 'New Conversation';
  }

  function formatTime(timestamp) {
    try {
      return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function fileExtension(filename) {
    const name = String(filename || '');
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot + 1).toUpperCase() : 'DOC';
  }

  function createConversation(activate = true) {
    const conversation = {
      id: uid('conv'),
      title: 'New Conversation',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: []
    };
    state.conversations.unshift(conversation);
    if (activate) state.activeConversationId = conversation.id;
    return conversation;
  }

  function getActiveConversation() {
    return state.conversations.find(conversation => conversation.id === state.activeConversationId) || null;
  }

  function abortGeneration(discard = false) {
    const request = state.currentRequest;
    if (!request) return;
    request.discard = discard;
    try { request.controller.abort(); } catch { /* ignore */ }
  }

  function startNewConversation() {
    abortGeneration(true);
    const current = getActiveConversation();
    if (!current || current.messages.length > 0) createConversation();
    switchView('chat');
    renderConversation();
    renderHistory();
  }

  function clearActiveConversation() {
    abortGeneration(true);
    const conversation = getActiveConversation();
    if (!conversation) return;
    conversation.messages = [];
    conversation.title = 'New Conversation';
    conversation.updatedAt = Date.now();
    renderConversation();
    renderHistory();
    showToast('Conversation cleared');
  }

  function clearAllHistory() {
    abortGeneration(true);
    state.conversations = [];
    createConversation();
    renderConversation();
    renderHistory();
    updateConversationMeta();
    showToast('Chat history cleared');
  }

  function openConversation(id) {
    const conversation = state.conversations.find(item => item.id === id);
    if (!conversation) return;
    abortGeneration(true);
    state.activeConversationId = conversation.id;
    switchView('chat');
    renderConversation();
    renderHistory();
  }

  function handleHistoryClick(event) {
    const item = event.target.closest('.history-item');
    if (!item) return;
    const id = item.getAttribute('data-conversation-id');
    if (id) openConversation(id);
  }

  function updateConversationMeta() {
    const conversation = getActiveConversation();
    conversationTitle.textContent = conversation ? conversation.title : 'New Conversation';
  }

  function renderConversation() {
    const conversation = getActiveConversation();
    chatMessages.innerHTML = '';
    if (!conversation || conversation.messages.length === 0) {
      chatMessages.innerHTML = initialWelcomeMarkup;
    } else {
      const fragment = document.createDocumentFragment();
      conversation.messages.forEach(message => fragment.appendChild(renderMessageElement(message)));
      chatMessages.appendChild(fragment);
    }
    updateConversationMeta();
    requestAnimationFrame(() => {
      if (conversation && conversation.messages.length > 0) scrollToBottom();
      else chatMessages.scrollTop = 0;
    });
  }

  function findMessageInActive(messageId) {
    const conversation = getActiveConversation();
    if (!conversation) return null;
    return conversation.messages.find(message => message.id === messageId) || null;
  }

  function appendMessageToConversation(conversation, message) {
    conversation.messages.push(message);
    conversation.updatedAt = Date.now();
    if (state.activeConversationId !== conversation.id) return;
    const welcome = chatMessages.querySelector('.welcome-card');
    if (welcome) welcome.remove();
    chatMessages.appendChild(renderMessageElement(message));
    scrollToBottom();
    updateConversationMeta();
    renderHistory();
  }

  function renderMessageElement(message) {
    const row = document.createElement('div');
    row.className = `message-row ${message.role}`;
    row.setAttribute('data-message-id', message.id);

    if (message.role === 'user') {
      row.innerHTML = `
        <div class="message-avatar" aria-hidden="true">YOU</div>
        <div class="message-body">
          <div class="message-meta"><strong>OPERATOR</strong><span>${escapeHtml(formatTime(message.createdAt || Date.now()))}</span></div>
          <div class="message-content">${escapeHtml(message.content || '')}</div>
          <div class="message-actions">
            <button type="button" class="msg-action-btn edit-btn" data-action="edit" title="Edit prompt"><svg class="icon"><use href="#icon-edit"></use></svg><span>Edit</span></button>
            <button type="button" class="msg-action-btn copy-btn" data-action="copy" title="Copy text"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy</span></button>
          </div>
        </div>`;
      return row;
    }

    const kind = message.kind || 'rag';
    let contentMarkup = '';
    let avatarMarkup = '<div class="message-avatar assistant-avatar" aria-hidden="true"><svg class="icon"><use href="#icon-dorsal"></use></svg></div>';
    let kindLabel = 'RAG SYNTHESIS';
    let sourcesMarkup = '';
    let actionsMarkup = '';

    if (kind === 'rag') {
      contentMarkup = `<div class="message-content">${renderMarkdown(message.content || 'No answer provided.')}</div>`;
      if (Array.isArray(message.sources) && message.sources.length > 0) {
        sourcesMarkup = `
          <div class="sources-container">
            <div class="sources-header"><svg class="icon"><use href="#icon-file"></use></svg><span>Retrieved sources (${message.sources.length})</span></div>
            <div class="sources-list">
              ${message.sources.map((source, index) => `
                <button type="button" class="source-badge" data-action="source" data-source-index="${index}" title="Inspect source chunk">
                  <svg class="icon"><use href="#icon-file"></use></svg><span>${escapeHtml(source.filename || 'Source')}</span>
                </button>`).join('')}
            </div>
          </div>`;
      }
      actionsMarkup = `
        <button type="button" class="msg-action-btn copy-btn" data-action="copy" title="Copy answer"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy</span></button>
        <button type="button" class="msg-action-btn retry-btn" data-action="retry" title="Regenerate response"><svg class="icon"><use href="#icon-retry"></use></svg><span>Retry</span></button>`;
    } else if (kind === 'search') {
      contentMarkup = `<div class="message-content message-content--search">${buildSearchResultsMarkup(message.results, message.query || message.question || '')}</div>`;
      actionsMarkup = `
        <button type="button" class="msg-action-btn copy-btn" data-action="copy" title="Copy results"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy</span></button>
        <button type="button" class="msg-action-btn retry-btn" data-action="retry" title="Retry search"><svg class="icon"><use href="#icon-retry"></use></svg><span>Retry</span></button>`;
    } else if (kind === 'error') {
      kindLabel = 'SIGNAL ERROR';
      avatarMarkup = '<div class="message-avatar assistant-avatar is-error" aria-hidden="true">!</div>';
      contentMarkup = `<div class="message-content is-error"><strong>Error:</strong> ${escapeHtml(message.content || 'Request failed')}</div>`;
      actionsMarkup = `
        <button type="button" class="msg-action-btn retry-btn" data-action="retry" title="Retry question"><svg class="icon"><use href="#icon-retry"></use></svg><span>Retry</span></button>
        <button type="button" class="msg-action-btn copy-btn" data-action="copy" title="Copy error"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy</span></button>`;
    } else if (kind === 'stopped') {
      kindLabel = 'TRANSMISSION STOPPED';
      contentMarkup = `<div class="message-content is-stopped"><em>Generation was stopped.</em></div>`;
      actionsMarkup = `
        <button type="button" class="msg-action-btn retry-btn" data-action="retry" title="Retry generation"><svg class="icon"><use href="#icon-retry"></use></svg><span>Retry</span></button>`;
    }

    row.innerHTML = `
      ${avatarMarkup}
      <div class="message-body">
        <div class="message-meta"><strong>ATOMIC CORE</strong><span>${kindLabel}</span></div>
        ${contentMarkup}
        ${sourcesMarkup}
        <div class="message-actions">${actionsMarkup}</div>
      </div>`;
    return row;
  }

  function renderMarkdown(text) {
    const raw = String(text || '');
    if (typeof marked === 'undefined') return `<p>${escapeHtml(raw)}</p>`;
    try {
      const parsed = marked.parse(raw, { breaks: true, gfm: true });
      const doc = new DOMParser().parseFromString(parsed, 'text/html');
      doc.querySelectorAll('script, style, iframe, object, embed, link, meta, form').forEach(node => node.remove());
      doc.querySelectorAll('*').forEach(element => {
        Array.from(element.attributes).forEach(attribute => {
          const name = attribute.name.toLowerCase();
          const value = attribute.value.trim();
          if (name.startsWith('on') || name === 'style' || name === 'srcdoc') element.removeAttribute(attribute.name);
          if ((name === 'href' || name === 'src') && !/^(https?:|mailto:|#|\/)/i.test(value)) element.removeAttribute(attribute.name);
        });
        if (element.tagName === 'A') {
          element.setAttribute('target', '_blank');
          element.setAttribute('rel', 'noopener noreferrer');
        }
      });
      return doc.body.innerHTML;
    } catch {
      return `<p>${escapeHtml(raw)}</p>`;
    }
  }

  function highlightText(text, query) {
    const raw = String(text || '');
    const terms = String(query || '').split(/\s+/).map(term => term.replace(/^[^\w]+|[^\w]+$/g, '')).filter(term => term.length >= 3).slice(0, 6);
    if (terms.length === 0) return escapeHtml(raw);
    const pattern = new RegExp(`(${terms.map(escapeRegex).join('|')})`, 'gi');
    return raw.split(pattern).map((part, index) => {
      if (index % 2 === 1) return `<mark class="energy-mark">${escapeHtml(part)}</mark>`;
      return escapeHtml(part);
    }).join('');
  }

  function getSimilarity(result) {
    if (!result || typeof result !== 'object') return null;
    const raw = result.similarity !== undefined ? result.similarity : result.score;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  }

  function buildSearchResultsMarkup(results, query) {
    if (!Array.isArray(results) || results.length === 0) {
      return '<p class="search-empty-message">No matching semantic chunks found for this query in the vector store.</p>';
    }
    const cards = results.map((result, index) => {
      const chunkId = result && result.chunkId ? result.chunkId : 'N/A';
      const source = result && result.source ? result.source : 'Unknown';
      const similarity = getSimilarity(result);
      const similarityMarkup = similarity !== null
        ? `<span class="chunk-chip">SIM <code>${escapeHtml(similarity.toFixed(3))}</code></span>`
        : '';
      return `
        <article class="search-result-card" data-result-index="${index}">
          <div class="search-result-meta">
            <div class="search-result-source"><svg class="icon"><use href="#icon-file"></use></svg><span>${escapeHtml(source)}</span></div>
            <div class="search-result-tags"><span class="chunk-chip">CHUNK <code>${escapeHtml(chunkId)}</code></span>${similarityMarkup}</div>
          </div>
          <p class="search-result-text">${highlightText(result && result.content ? result.content : '', query)}</p>
          <div class="search-result-actions">
            <button type="button" class="mini-btn search-card__toggle" data-action="toggle-result" aria-expanded="false">Expand</button>
            <button type="button" class="mini-btn search-card__copy" data-action="copy-result"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy chunk</span></button>
            <button type="button" class="mini-btn search-card__inspect" data-action="inspect-result"><svg class="icon"><use href="#icon-file"></use></svg><span>Inspect source</span></button>
          </div>
        </article>`;
    }).join('');
    return `
      <div class="search-results-intro"><strong>Found ${results.length} semantically relevant ${results.length === 1 ? 'chunk' : 'chunks'}</strong></div>
      <div class="search-card-list">${cards}</div>`;
  }

  function getCopyText(message) {
    if (!message) return '';
    if (message.kind === 'search') {
      return Array.isArray(message.results)
        ? message.results.map(result => `[${result.source || 'Unknown'}]: ${result.content || ''}`).join('\n\n')
        : '';
    }
    return message.content || '';
  }

  function toggleSearchCard(button) {
    const card = button.closest('.search-result-card');
    if (!card) return;
    const expanded = card.classList.toggle('is-expanded');
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Collapse' : 'Expand';
  }

  function handleChatMessagesClick(event) {
    const suggestion = event.target.closest('.suggestion-chip');
    if (suggestion) {
      const prompt = suggestion.getAttribute('data-prompt');
      if (prompt) {
        chatTextarea.value = prompt;
        autoResizeTextarea();
        updateSendStopButtons();
        startComposerQuery();
      }
      return;
    }

    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-action');
    const row = actionEl.closest('.message-row');
    const message = row ? findMessageInActive(row.getAttribute('data-message-id')) : null;

    if (action === 'source' && message) {
      const index = Number(actionEl.getAttribute('data-source-index'));
      const source = Array.isArray(message.sources) ? message.sources[index] : null;
      if (source) openSourceModal(source, actionEl);
      return;
    }
    if (action === 'edit' && row && message) { startInlineEdit(row, message); return; }
    if (action === 'copy' && message) { copyToClipboard(getCopyText(message)); return; }
    if (action === 'retry' && message) { retryMessage(message); return; }
    if (action === 'toggle-result') { toggleSearchCard(actionEl); return; }
    if (action === 'copy-result' && message) {
      const card = actionEl.closest('.search-result-card');
      const index = Number(card && card.getAttribute('data-result-index'));
      const result = Array.isArray(message.results) ? message.results[index] : null;
      if (result) copyToClipboard(result.content || '');
      return;
    }
    if (action === 'inspect-result' && message) {
      const card = actionEl.closest('.search-result-card');
      const index = Number(card && card.getAttribute('data-result-index'));
      const result = Array.isArray(message.results) ? message.results[index] : null;
      if (result) openSourceModal({ filename: result.source || 'Source Document', chunkId: result.chunkId, content: result.content || '' }, actionEl);
      return;
    }
    if (action === 'cancel-edit') { renderConversation(); return; }
    if (action === 'save-edit' && row && message) saveInlineEdit(row, message);
  }

  function startInlineEdit(row, message) {
    if (state.isGenerating) {
      showToast('Wait for the current response to finish');
      return;
    }
    const bodyEl = row.querySelector('.message-body');
    if (!bodyEl) return;
    const currentText = message.content || '';
    bodyEl.innerHTML = `
      <div class="inline-edit-container">
        <label class="sr-only" for="inline-edit-${escapeHtml(message.id)}">Edit prompt</label>
        <textarea id="inline-edit-${escapeHtml(message.id)}" class="inline-edit-textarea" rows="3">${escapeHtml(currentText)}</textarea>
        <div class="inline-edit-actions">
          <button type="button" class="btn-cancel-sm" data-action="cancel-edit">Cancel</button>
          <button type="button" class="btn-primary-sm" data-action="save-edit">Save &amp; Submit</button>
        </div>
      </div>`;
    const textarea = bodyEl.querySelector('.inline-edit-textarea');
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        const saveBtn = bodyEl.querySelector('[data-action="save-edit"]');
        if (saveBtn) saveBtn.click();
      }
    });
  }

  function saveInlineEdit(row, message) {
    const textarea = row.querySelector('.inline-edit-textarea');
    if (!textarea) return;
    const newPrompt = textarea.value.trim();
    if (!newPrompt) {
      showToast('Prompt cannot be empty');
      return;
    }
    const conversation = getActiveConversation();
    if (!conversation) return;
    const index = conversation.messages.findIndex(item => item.id === message.id);
    if (index < 0) return;
    message.content = newPrompt;
    conversation.messages = conversation.messages.slice(0, index + 1);
    if (index === 0) conversation.title = makeTitle(newPrompt);
    conversation.updatedAt = Date.now();
    renderConversation();
    renderHistory();
    runQuery(newPrompt, { appendUser: false });
  }

  function findPreviousUserQuestion(conversation, index) {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (conversation.messages[i] && conversation.messages[i].role === 'user') return conversation.messages[i].content;
    }
    return '';
  }

  function retryMessage(message) {
    if (state.isGenerating) {
      showToast('Wait for the current response to finish');
      return;
    }
    const conversation = getActiveConversation();
    if (!conversation) return;
    const index = conversation.messages.findIndex(item => item.id === message.id);
    if (index < 0) return;
    const question = message.question || findPreviousUserQuestion(conversation, index);
    if (!question) return;
    conversation.messages = conversation.messages.slice(0, index);
    conversation.updatedAt = Date.now();
    renderConversation();
    renderHistory();
    runQuery(question, { appendUser: false });
  }

  async function runQuery(question, options = {}) {
    const { appendUser = true } = options;
    if (!question || state.isGenerating) return;
    const conversation = getActiveConversation();
    if (!conversation) return;

    if (appendUser) {
      const wasEmpty = conversation.messages.length === 0;
      const userMessage = {
        id: uid('msg'),
        role: 'user',
        content: question,
        createdAt: Date.now()
      };
      conversation.messages.push(userMessage);
      conversation.updatedAt = Date.now();
      if (wasEmpty) conversation.title = makeTitle(question);
      const welcome = chatMessages.querySelector('.welcome-card');
      if (welcome) welcome.remove();
      chatMessages.appendChild(renderMessageElement(userMessage));
      updateConversationMeta();
      renderHistory();
      scrollToBottom();
    }

    state.isGenerating = true;
    updateSendStopButtons();
    const loadingId = appendTypingIndicator();
    scrollToBottom();

    const controller = new AbortController();
    const requestToken = { controller, discard: false, conversationId: conversation.id };
    state.currentRequest = requestToken;
    state.abortController = controller;
    const mode = state.currentMode;
    const endpoint = mode === 'ask' ? '/api/documents/ask' : '/api/documents/search';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ question }),
        signal: controller.signal
      });
      removeMessageElement(loadingId);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errorMessage = data && data.error ? data.error : `Request failed (${response.status})`;
        handleHttpFailure(response.status);
        appendMessageToConversation(conversation, {
          id: uid('msg'),
          role: 'assistant',
          kind: 'error',
          content: errorMessage,
          question,
          createdAt: Date.now()
        });
      } else {
        markDependenciesActive();
        if (mode === 'ask') {
          const answerText = data && typeof data.answer === 'string' ? data.answer : '';
          const sources = data && Array.isArray(data.sources) ? data.sources : [];
          appendMessageToConversation(conversation, {
            id: uid('msg'),
            role: 'assistant',
            kind: 'rag',
            content: answerText || 'No answer provided.',
            sources,
            question,
            createdAt: Date.now()
          });
        } else {
          const results = Array.isArray(data) ? data : [];
          appendMessageToConversation(conversation, {
            id: uid('msg'),
            role: 'assistant',
            kind: 'search',
            results,
            query: question,
            question,
            createdAt: Date.now()
          });
        }
      }
    } catch (error) {
      removeMessageElement(loadingId);
      if (error && error.name === 'AbortError') {
        if (!requestToken.discard) {
          appendMessageToConversation(conversation, {
            id: uid('msg'),
            role: 'assistant',
            kind: 'stopped',
            content: 'Generation was stopped.',
            question,
            createdAt: Date.now()
          });
        }
      } else {
        handleNetworkFailure();
        appendMessageToConversation(conversation, {
          id: uid('msg'),
          role: 'assistant',
          kind: 'error',
          content: `Network error connecting to backend: ${error && error.message ? error.message : 'unknown error'}`,
          question,
          createdAt: Date.now()
        });
      }
    } finally {
      if (state.currentRequest === requestToken) {
        state.currentRequest = null;
        state.abortController = null;
        state.isGenerating = false;
      }
      updateSendStopButtons();
      if (state.selectedView === 'chat') scrollToBottom();
    }
  }

  function appendTypingIndicator() {
    const id = uid('typing');
    const row = document.createElement('div');
    row.className = 'message-row assistant';
    row.id = id;
    row.innerHTML = `
      <div class="message-avatar assistant-avatar" aria-hidden="true"><svg class="icon"><use href="#icon-dorsal"></use></svg></div>
      <div class="message-body">
        <div class="message-meta"><strong>ATOMIC CORE</strong><span>PROCESSING</span></div>
        <div class="message-content">
          <div class="typing-shell">
            <span class="typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>
            <span class="typing-label">SCANNING ATOMIC CONTEXT</span>
          </div>
        </div>
      </div>`;
    chatMessages.appendChild(row);
    return id;
  }

  function removeMessageElement(id) {
    const element = document.getElementById(id);
    if (element) element.remove();
  }

  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function renderHistory() {
    const populated = state.conversations.filter(conversation => conversation.messages.length > 0);
    navHistoryCount.textContent = String(populated.length);
    navHistoryCount.hidden = populated.length === 0;
    if (populated.length === 0) {
      historyList.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-history"></use></svg></div>
          <h3>No transmissions yet</h3>
          <p>Start a conversation in the chat terminal to see your session history here.</p>
        </div>`;
      return;
    }
    historyList.innerHTML = populated.map(conversation => `
      <button type="button" class="history-item ${conversation.id === state.activeConversationId ? 'is-active' : ''}" data-conversation-id="${escapeHtml(conversation.id)}">
        <span class="history-item__main">
          <span class="history-item__title">${escapeHtml(conversation.title)}</span>
          <span class="history-item__meta">${conversation.messages.length} messages · ${escapeHtml(formatTime(conversation.updatedAt))}</span>
        </span>
        <span class="history-item__arrow" aria-hidden="true">OPEN →</span>
      </button>`).join('');
  }

  function bindUploadEvents() {
    dropzone.addEventListener('click', () => {
      if (!state.isUploading) fileInput.click();
    });
    dropzone.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && !state.isUploading) {
        event.preventDefault();
        fileInput.click();
      }
    });
    ['dragenter', 'dragover'].forEach(type => {
      dropzone.addEventListener(type, (event) => {
        event.preventDefault();
        if (!state.isUploading) dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'dragend'].forEach(type => {
      dropzone.addEventListener(type, () => dropzone.classList.remove('dragover'));
    });
    dropzone.addEventListener('drop', (event) => {
      event.preventDefault();
      dropzone.classList.remove('dragover');
      const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
      if (file) handleFileUpload(file);
    });
    fileInput.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0] ? event.target.files[0] : null;
      if (file) handleFileUpload(file);
      fileInput.value = '';
    });
  }

  function setUploadProgress(percent, text) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    uploadProgressFill.style.width = `${clamped}%`;
    uploadProgressBar.setAttribute('aria-valuenow', String(clamped));
    uploadProgressPercent.textContent = `${clamped}%`;
    if (text) uploadProgressText.textContent = text;
  }

  function showUploadStatus(message, type) {
    uploadStatus.textContent = message;
    uploadStatus.className = `status-banner ${type}`;
    uploadStatus.classList.remove('hidden');
    if (state.uploadStatusTimer) clearTimeout(state.uploadStatusTimer);
    state.uploadStatusTimer = setTimeout(() => uploadStatus.classList.add('hidden'), type === 'error' ? 9000 : 7000);
  }

  function uploadWithProgress(formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents/upload');
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
      });
      xhr.addEventListener('load', () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { data = {}; }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          const error = new Error(data && data.error ? data.error : `Upload failed with status ${xhr.status}`);
          error.status = xhr.status;
          reject(error);
        }
      });
      xhr.addEventListener('error', () => {
        const error = new Error('Network error uploading document');
        error.isNetwork = true;
        reject(error);
      });
      xhr.addEventListener('timeout', () => {
        const error = new Error('Upload timed out');
        error.isNetwork = true;
        reject(error);
      });
      xhr.send(formData);
    });
  }

  async function handleFileUpload(file) {
    if (state.isUploading) {
      showToast('An upload is already in progress');
      return;
    }
    const filename = file && file.name ? file.name : '';
    const lowerName = filename.toLowerCase();
    const validExtension = VALID_EXTENSIONS.some(extension => lowerName.endsWith(extension));
    if (!validExtension) {
      showUploadStatus('Invalid file extension. Only PDF, DOCX, and TXT files are supported.', 'error');
      showToast('Unsupported document type');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      showUploadStatus('File size exceeds the 10 MB limit.', 'error');
      showToast('File exceeds the 10 MB limit');
      return;
    }

    state.isUploading = true;
    dropzoneContent.classList.add('hidden');
    uploadLoader.classList.remove('hidden');
    uploadStatus.classList.add('hidden');
    setUploadProgress(0, 'Transmitting document...');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const data = await uploadWithProgress(formData, (fraction) => {
        const percent = Math.round(fraction * 100);
        setUploadProgress(percent, percent >= 100 ? 'Extracting and indexing knowledge...' : 'Transmitting document...');
      });
      setUploadProgress(100, 'Indexed');
      const documentRecord = {
        filename: data && data.filename ? data.filename : filename,
        chunks: data && Number.isFinite(Number(data.totalChunks)) ? Number(data.totalChunks) : 0,
        documentId: data && data.documentId ? data.documentId : ''
      };
      addIndexedDoc(documentRecord);
      markDependenciesActive();
      showUploadStatus(`"${documentRecord.filename}" indexed successfully (${documentRecord.chunks} chunks).`, 'success');
      showToast('Document indexed successfully');
    } catch (error) {
      if (error && error.isNetwork) handleNetworkFailure();
      else if (error && error.status) handleHttpFailure(error.status);
      showUploadStatus(error && error.message ? error.message : 'Upload failed', 'error');
      showToast('Document upload failed');
    } finally {
      state.isUploading = false;
      dropzoneContent.classList.remove('hidden');
      uploadLoader.classList.add('hidden');
      dropzone.classList.remove('dragover');
    }
  }

  function addIndexedDoc(documentRecord) {
    state.indexedDocs.unshift(documentRecord);
    renderDocs();
  }

  function renderDocs() {
    const documents = state.indexedDocs;
    const totalChunks = documents.reduce((total, documentRecord) => total + Number(documentRecord.chunks || 0), 0);
    navLibraryCount.textContent = String(documents.length);
    uploadDocCount.textContent = String(documents.length);
    libraryDocTotal.textContent = String(documents.length);
    libraryChunkTotal.textContent = String(totalChunks);

    if (documents.length === 0) {
      libraryList.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-library"></use></svg></div>
          <h3>No documents indexed in this session</h3>
          <p>Upload a PDF, DOCX, or TXT file to begin building the knowledge index.</p>
          <button type="button" class="ghost-btn" data-view="upload">Upload Documents</button>
        </div>`;
      uploadDocList.innerHTML = '<div class="empty-inline">No documents uploaded in this session.</div>';
      return;
    }

    libraryList.innerHTML = documents.map(documentRecord => {
      const filename = documentRecord.filename || 'Untitled document';
      const documentId = documentRecord.documentId || '';
      return `
        <article class="doc-card">
          <div class="doc-card__top">
            <div class="doc-card__icon" aria-hidden="true"><svg class="icon"><use href="#icon-file"></use></svg></div>
            <div>
              <div class="doc-card__name" title="${escapeHtml(filename)}">${escapeHtml(filename)}</div>
              <div class="doc-card__id">${documentId ? `ID ${escapeHtml(documentId)}` : `${fileExtension(filename)} DOCUMENT`}</div>
            </div>
          </div>
          <div class="doc-card__meta">
            <span class="doc-card__chunks">${Number(documentRecord.chunks || 0)} chunks</span>
            <span class="doc-card__status">INDEXED</span>
          </div>
        </article>`;
    }).join('');

    uploadDocList.innerHTML = documents.map(documentRecord => `
      <div class="upload-doc-row">
        <div class="upload-doc-row__main">
          <svg class="icon"><use href="#icon-file"></use></svg>
          <span class="upload-doc-row__name" title="${escapeHtml(documentRecord.filename || '')}">${escapeHtml(documentRecord.filename || 'Untitled document')}</span>
        </div>
        <span class="upload-doc-row__meta">${Number(documentRecord.chunks || 0)} chunks · INDEXED</span>
      </div>`).join('');
  }

  function setSearchStatus(message, type = '') {
    searchStatus.textContent = message;
    searchStatus.className = `search-status${type ? ` is-${type}` : ''}`;
  }

  function renderSearchViewResults(results, query) {
    searchResults.innerHTML = `
      <div class="search-results-toolbar">
        <span class="technical-label">RETRIEVAL COMPLETE</span>
        <button type="button" class="mini-btn" data-action="copy-all-results"><svg class="icon"><use href="#icon-copy"></use></svg><span>Copy all results</span></button>
      </div>
      ${buildSearchResultsMarkup(results, query)}`;
  }

  async function runSemanticSearchView() {
    const query = searchInput.value.trim();
    if (!query) {
      setSearchStatus('Enter a query to search the indexed knowledge base.', 'error');
      searchInput.focus();
      return;
    }
    if (searchSubmitBtn.disabled) return;
    searchSubmitBtn.disabled = true;
    searchResults.setAttribute('aria-busy', 'true');
    setSearchStatus('Scanning vector store...', '');
    searchResults.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-search"></use></svg></div>
        <h3>Scanning semantic index</h3>
        <p>Retrieving the closest document chunks for your query.</p>
      </div>`;

    try {
      const response = await fetch('/api/documents/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ question: query })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        handleHttpFailure(response.status);
        const message = data && data.error ? data.error : `Search failed (${response.status})`;
        setSearchStatus(message, 'error');
        searchResults.innerHTML = `
          <div class="empty-state">
            <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-search"></use></svg></div>
            <h3>Search could not complete</h3>
            <p>${escapeHtml(message)}</p>
          </div>`;
        return;
      }
      const results = Array.isArray(data) ? data : [];
      state.lastSearchResults = results;
      state.lastSearchQuery = query;
      markDependenciesActive();
      if (results.length === 0) {
        setSearchStatus('No matching semantic chunks found.', '');
        searchResults.innerHTML = `
          <div class="empty-state">
            <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-search"></use></svg></div>
            <h3>No matching chunks</h3>
            <p>The vector store returned no relevant passages for this query.</p>
          </div>`;
        return;
      }
      setSearchStatus('Semantic retrieval complete.', 'success');
      renderSearchViewResults(results, query);
    } catch (error) {
      handleNetworkFailure();
      const message = `Network error connecting to backend: ${error && error.message ? error.message : 'unknown error'}`;
      setSearchStatus(message, 'error');
      searchResults.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon" aria-hidden="true"><svg class="icon"><use href="#icon-search"></use></svg></div>
          <h3>Search could not complete</h3>
          <p>${escapeHtml(message)}</p>
        </div>`;
    } finally {
      searchSubmitBtn.disabled = false;
      searchResults.removeAttribute('aria-busy');
    }
  }

  function handleSearchResultsClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-action');
    if (action === 'copy-all-results') {
      const text = state.lastSearchResults.map(result => `[${result.source || 'Unknown'}]: ${result.content || ''}`).join('\n\n');
      if (text) copyToClipboard(text);
      return;
    }
    if (action === 'toggle-result') { toggleSearchCard(actionEl); return; }
    const card = actionEl.closest('.search-result-card');
    const index = Number(card && card.getAttribute('data-result-index'));
    const result = state.lastSearchResults[index];
    if (!result) return;
    if (action === 'copy-result') { copyToClipboard(result.content || ''); return; }
    if (action === 'inspect-result') {
      openSourceModal({ filename: result.source || 'Source Document', chunkId: result.chunkId, content: result.content || '' }, actionEl);
    }
  }

  function openSourceModal(source, trigger) {
    if (!source) return;
    state.modalSource = source;
    state.lastFocusedElement = trigger || document.activeElement;
    modalDocTitle.textContent = source.filename || source.source || 'Source Document';
    modalChunkId.textContent = source.chunkId || 'Unavailable';
    if (source.documentId) {
      modalDocumentId.textContent = source.documentId;
      modalDocumentIdRow.hidden = false;
    } else {
      modalDocumentId.textContent = '-';
      modalDocumentIdRow.hidden = true;
    }
    modalChunkContent.textContent = source.content || 'No content available.';
    sourceModal.classList.add('is-open');
    sourceModal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      if (sourceModal.classList.contains('is-open')) modalCloseBtn.focus({ preventScroll: true });
    });
  }

  function closeSourceModal() {
    sourceModal.classList.remove('is-open');
    sourceModal.setAttribute('aria-hidden', 'true');
    state.modalSource = null;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === 'function') {
      state.lastFocusedElement.focus({ preventScroll: true });
    }
    state.lastFocusedElement = null;
  }

  function initAtomicCanvas() {
    const canvas = $('#atomic-canvas');
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let width = 0;
    let height = 0;
    let nodes = [];
    let rafId = null;
    let running = false;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(82, Math.max(22, Math.round((width * height) / 22000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 1.4 + 0.45,
        vx: (Math.random() - 0.5) * 0.14,
        vy: (Math.random() - 0.5) * 0.14,
        alpha: Math.random() * 0.34 + 0.12,
        phase: Math.random() * Math.PI * 2
      }));
    }

    function draw(time = 0) {
      ctx.clearRect(0, 0, width, height);
      nodes.forEach(node => {
        if (!state.reduceMotion) {
          node.x += node.vx;
          node.y += node.vy;
          if (node.x < 0) node.x = width;
          if (node.x > width) node.x = 0;
          if (node.y < 0) node.y = height;
          if (node.y > height) node.y = 0;
        }
        const pulse = 0.6 + 0.4 * Math.sin((time / 2400) + node.phase);
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 217, 255, ${(node.alpha * pulse).toFixed(3)})`;
        ctx.shadowBlur = 8;
        ctx.shadowColor = 'rgba(0, 166, 255, 0.42)';
        ctx.fill();
      });
      ctx.shadowBlur = 0;
    }

    function frame(time) {
      draw(time);
      if (state.reduceMotion) {
        running = false;
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      running = false;
    }

    function start() {
      if (running) return;
      running = true;
      if (state.reduceMotion) {
        draw(0);
        running = false;
        return;
      }
      rafId = requestAnimationFrame(frame);
    }

    function syncMotion() {
      stop();
      start();
    }

    resize();
    start();
    window.addEventListener('resize', () => {
      resize();
      draw(0);
      if (!state.reduceMotion && !rafId) start();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else start();
    });

    return { syncMotion };
  }

  init();
})();
