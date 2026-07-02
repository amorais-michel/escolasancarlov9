/**
 * PAINEL DE ACESSIBILIDADE — Escola SanCarlo v10.1
 *
 * Bugs corrigidos:
 * 1. VLibras: inicialização correta com elemento DOM pronto antes do script
 * 2. Botão: pointer-events bem controlados; painel usa visibility em vez de só opacity
 * 3. Filtros de cor: aplicados num <div> wrapper fixo, nunca no body,
 *    evitando stacking context que fecha modais/fixed elements
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'sancarlo_acc_v2';

  const defaults = {
    fontPrint: false,
    fontSize: 0,
    highContrast: false,
    screenReaderMode: false,
    noAnim: false,
    spacing: false,
    underlineLinks: false,
    bigCursor: false,
    colorFilter: 'none',
    ttsEnabled: false,
    readingMask: false,
    focusGuide: false,
    adhdMode: false,
    saturation: 100,
    textContrast: false,
    vlibrasActive: false,
  };

  function loadPrefs() {
    try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')); }
    catch { return { ...defaults }; }
  }
  function savePrefs(p) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch {}
  }

  // ── Filtros de cor e saturação — aplicados no <html> ─────────────────────
  // O painel e o botão usam will-change:transform no CSS, criando stacking
  // context próprio e escapando do filter do <html> (ver accessibility.css).
  const FILTER_MAP = {
    protanopia:    'url(#f-protanopia)',
    deuteranopia:  'url(#f-deuteranopia)',
    tritanopia:    'url(#f-tritanopia)',
    achromatopsia: 'grayscale(100%)',
  };

  // Injeta os filtros SVG necessários para protanopia/deuteranopia/tritanopia
  function ensureSVGFilters() {
    if (document.getElementById('acc-svg-filters')) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'acc-svg-filters';
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;';
    svg.innerHTML = `<defs>
      <filter id="f-protanopia">
        <feColorMatrix type="matrix" values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"/>
      </filter>
      <filter id="f-deuteranopia">
        <feColorMatrix type="matrix" values="0.625 0.375 0 0 0  0.700 0.300 0 0 0  0 0.300 0.700 0 0  0 0 0 1 0"/>
      </filter>
      <filter id="f-tritanopia">
        <feColorMatrix type="matrix" values="0.950 0.050 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"/>
      </filter>
    </defs>`;
    document.body.appendChild(svg);
  }

  // ── Saturação + filtro de cor combinados no <html> ─────────────────────
  function applyVisualFilters(prefs) {
    const sat = prefs.saturation ?? 100;
    const cf  = prefs.colorFilter !== 'none' ? FILTER_MAP[prefs.colorFilter] || '' : '';

    // Garante que os filtros SVG estejam no DOM antes de referenciá-los
    if (cf && cf.startsWith('url(')) ensureSVGFilters();

    let combined = '';
    if (sat !== 100) combined += `saturate(${sat}%) `;
    if (cf)          combined += cf;
    combined = combined.trim();

    document.documentElement.style.filter = combined || '';
  }

  // ── VLibras ────────────────────────────────────────────────────────────────
  let vlibrasLoaded  = false;
  let vlibrasReady   = false;  // true após Widget() terminar de inicializar
  let vlibrasVisible = false;  // intenção enquanto o widget ainda carrega

  function loadVLibras() {
    if (vlibrasLoaded) return;
    vlibrasLoaded = true;

    // Estrutura exigida pelo VLibras Widget
    const container = document.createElement('div');
    container.setAttribute('vw', '');
    container.classList.add('enabled');
    container.innerHTML =
      '<div vw-access-button class="active"></div>' +
      '<div vw-plugin-wrapper><div class="vw-plugin-top-wrapper"></div></div>';
    document.body.appendChild(container);

    const s = document.createElement('script');
    s.src = 'https://vlibras.gov.br/app/vlibras-plugin.js';
    s.onload = function () {
      try {
        new window.VLibras.Widget('https://vlibras.gov.br/app');
        vlibrasReady = true;
        // Aplica intenção pendente após widget estar pronto
        showVLibras(vlibrasVisible);
      } catch (e) {
        console.warn('VLibras:', e);
        vlibrasReady = true;
      }
    };
    s.onerror = function () {
      console.warn('VLibras: falha ao carregar o script do governo.');
      vlibrasReady = true;
    };
    document.head.appendChild(s);
  }

  function showVLibras(show) {
    vlibrasVisible = show;
    // Se o widget ainda não terminou de inicializar, apenas guarda a intenção
    if (!vlibrasReady) return;
    const vw = document.querySelector('[vw]');
    if (!vw) return;
    vw.style.visibility  = show ? 'visible' : 'hidden';
    vw.style.pointerEvents = show ? '' : 'none';
  }

  // ── Máscara de Leitura ─────────────────────────────────────────────────────
  let maskEl = null;
  function createMask() {
    if (maskEl) return;
    maskEl = document.createElement('div');
    maskEl.id = 'acc-reading-mask';
    document.body.appendChild(maskEl);
    document.addEventListener('mousemove', moveMask);
  }
  function removeMask() {
    if (maskEl) { maskEl.remove(); maskEl = null; }
    document.removeEventListener('mousemove', moveMask);
  }
  function moveMask(e) {
    if (maskEl) maskEl.style.setProperty('--y', e.clientY + 'px');
  }

  // ── Guia de Foco ──────────────────────────────────────────────────────────
  let focusLineEl = null;
  function createFocusLine() {
    if (focusLineEl) return;
    focusLineEl = document.createElement('div');
    focusLineEl.id = 'acc-focus-line';
    document.body.appendChild(focusLineEl);
    document.addEventListener('mousemove', moveFocusLine);
  }
  function removeFocusLine() {
    if (focusLineEl) { focusLineEl.remove(); focusLineEl = null; }
    document.removeEventListener('mousemove', moveFocusLine);
  }
  function moveFocusLine(e) {
    if (focusLineEl) focusLineEl.style.top = e.clientY + 'px';
  }

  // ── Aplicar preferências ao DOM ───────────────────────────────────────────
  function applyPrefs(prefs) {
    const body = document.body;
    const html = document.documentElement;

    body.classList.toggle('acc-font-print',    prefs.fontPrint);
    body.classList.toggle('acc-high-contrast', prefs.highContrast);
    body.classList.toggle('acc-screen-reader', prefs.screenReaderMode);
    body.classList.toggle('acc-no-anim',       prefs.noAnim);
    body.classList.toggle('acc-spacing',       prefs.spacing);
    body.classList.toggle('acc-underline-links', prefs.underlineLinks);
    body.classList.toggle('acc-big-cursor',    prefs.bigCursor);
    body.classList.toggle('acc-adhd',          prefs.adhdMode);
    body.classList.toggle('acc-text-contrast', prefs.textContrast);

    // Fonte
    html.style.fontSize = (1 + prefs.fontSize * 0.1) * 16 + 'px';

    // Filtros visuais — sempre no <html>, nunca no body
    applyVisualFilters(prefs);

    // Máscara / guia
    if (prefs.readingMask) createMask(); else removeMask();
    if (prefs.focusGuide) createFocusLine(); else removeFocusLine();

    // VLibras
    if (prefs.vlibrasActive) {
      if (!vlibrasLoaded) loadVLibras();
      else showVLibras(true);
    } else {
      showVLibras(false);
    }
  }

  // ── HTML do Painel ────────────────────────────────────────────────────────
  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = 'acc-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Painel de Acessibilidade');
    panel.innerHTML = `
      <div class="acc-header">
        <h2><span class="acc-header-icon" aria-hidden="true">♿</span>Acessibilidade</h2>
        <button class="acc-close-btn" id="acc-close-btn" aria-label="Fechar painel">
          <i class="fas fa-times" aria-hidden="true"></i>
        </button>
      </div>
      <div class="acc-body">

        <div class="acc-section">
          <div class="acc-section-label">Tipografia</div>
          <div class="acc-font-size-row" role="group" aria-label="Tamanho da fonte">
            <button class="acc-font-btn" id="acc-font-dec" aria-label="Diminuir fonte">A−</button>
            <span class="acc-font-label" id="acc-font-display" aria-live="polite">Padrão</span>
            <button class="acc-font-btn" id="acc-font-inc" aria-label="Aumentar fonte">A+</button>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🖨️</span>
              <div><div class="acc-toggle-text">Fonte Impressa</div><div class="acc-toggle-desc">Substitui serifa por Arial</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-font-print"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">↔️</span>
              <div><div class="acc-toggle-text">Espaçamento Aumentado</div><div class="acc-toggle-desc">Melhora legibilidade do texto</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-spacing"><span class="acc-switch-slider"></span></label>
          </div>
        </div>

        <div class="acc-section">
          <div class="acc-section-label">Visão</div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">⬛</span>
              <div><div class="acc-toggle-text">Alto Contraste</div><div class="acc-toggle-desc">Fundo preto, texto branco</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-high-contrast"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🔤</span>
              <div><div class="acc-toggle-text">Texto com Mais Contraste</div><div class="acc-toggle-desc">Escurece textos secundários</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-text-contrast"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🔗</span>
              <div><div class="acc-toggle-text">Sublinhar Links</div><div class="acc-toggle-desc">Torna links visualmente distintos</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-underline-links"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🖱️</span>
              <div><div class="acc-toggle-text">Cursor Grande</div><div class="acc-toggle-desc">Aumenta o ponteiro do mouse</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-big-cursor"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-slider-row">
            <div class="acc-toggle-info" style="margin-bottom:8px">
              <span class="acc-toggle-icon" aria-hidden="true">🎨</span>
              <div><div class="acc-toggle-text">Saturação de Cores</div><div class="acc-toggle-desc">Ajusta intensidade das cores</div></div>
            </div>
            <div class="acc-range-wrap">
              <span class="acc-range-label">0%</span>
              <input type="range" id="acc-saturation" min="0" max="200" step="10" value="100" aria-label="Saturação" class="acc-range">
              <span class="acc-range-label">200%</span>
            </div>
            <div class="acc-range-value" id="acc-saturation-val">100%</div>
          </div>
        </div>

        <div class="acc-section">
          <div class="acc-section-label">Filtro para Daltonismo</div>
          <div class="acc-color-grid" role="group" aria-label="Filtros de cor">
            <button class="acc-color-btn active" data-filter="none" aria-pressed="true">Sem filtro</button>
            <button class="acc-color-btn" data-filter="protanopia" aria-pressed="false">🔴 Protanopia</button>
            <button class="acc-color-btn" data-filter="deuteranopia" aria-pressed="false">🟢 Deuteranopia</button>
            <button class="acc-color-btn" data-filter="tritanopia" aria-pressed="false">🔵 Tritanopia</button>
            <button class="acc-color-btn" data-filter="achromatopsia" aria-pressed="false">⬜ Acromático</button>
          </div>
        </div>

        <div class="acc-section">
          <div class="acc-section-label">Leitura e Foco</div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">📖</span>
              <div><div class="acc-toggle-text">Máscara de Leitura</div><div class="acc-toggle-desc">Destaca a linha do cursor</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-reading-mask"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🎯</span>
              <div><div class="acc-toggle-text">Guia de Foco</div><div class="acc-toggle-desc">Linha horizontal segue o mouse</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-focus-guide"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🧠</span>
              <div><div class="acc-toggle-text">Modo TDAH/Dislexia</div><div class="acc-toggle-desc">Reduz distrações visuais</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-adhd"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🚫</span>
              <div><div class="acc-toggle-text">Sem Animações</div><div class="acc-toggle-desc">Remove movimentos distrativos</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-no-anim"><span class="acc-switch-slider"></span></label>
          </div>
        </div>

        <div class="acc-section">
          <div class="acc-section-label">Surdez / Libras</div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🤟</span>
              <div><div class="acc-toggle-text">VLibras</div><div class="acc-toggle-desc">Tradutor de Libras do governo</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-vlibras"><span class="acc-switch-slider"></span></label>
          </div>
        </div>

        <div class="acc-section">
          <div class="acc-section-label">Leitura em Voz Alta</div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">👁️</span>
              <div><div class="acc-toggle-text">Realçar Foco</div><div class="acc-toggle-desc">Destaca elemento com foco do teclado</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-screen-reader"><span class="acc-switch-slider"></span></label>
          </div>
          <div class="acc-toggle-row">
            <div class="acc-toggle-info">
              <span class="acc-toggle-icon" aria-hidden="true">🔊</span>
              <div><div class="acc-toggle-text">Narrar ao Passar</div><div class="acc-toggle-desc">Lê textos em voz alta ao passar o mouse</div></div>
            </div>
            <label class="acc-switch"><input type="checkbox" id="acc-tts"><span class="acc-switch-slider"></span></label>
          </div>
        </div>

        <button class="acc-reset-btn" id="acc-reset-btn" aria-label="Redefinir configurações de acessibilidade">
          ↺ Redefinir Configurações
        </button>
      </div>`;
    return panel;
  }

  // ── Botão flutuante ───────────────────────────────────────────────────────
  function buildToggleBtn() {
    const btn = document.createElement('button');
    btn.id = 'acc-toggle-btn';
    btn.setAttribute('aria-label', 'Abrir painel de acessibilidade');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'acc-panel');
    btn.title = 'Acessibilidade';
    btn.innerHTML = '<i class="fas fa-universal-access" aria-hidden="true"></i>';
    return btn;
  }

  // ── TTS ───────────────────────────────────────────────────────────────────
  let ttsTimeout = null;
  function speak(text) {
    if (!window.speechSynthesis || !text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.trim().substring(0, 300));
    u.lang = 'pt-BR'; u.rate = 0.95;
    window.speechSynthesis.speak(u);
  }
  function enableTTS()  { document.addEventListener('mouseover', handleTTSHover); }
  function disableTTS() { document.removeEventListener('mouseover', handleTTSHover); window.speechSynthesis && window.speechSynthesis.cancel(); }
  function handleTTSHover(e) {
    const el = e.target;
    if (!el || el.closest('#acc-panel') || el.closest('#acc-toggle-btn')) return;
    clearTimeout(ttsTimeout);
    ttsTimeout = setTimeout(() => {
      const t = el.getAttribute('aria-label') || el.getAttribute('alt') || el.innerText || '';
      if (t.trim()) speak(t);
    }, 600);
  }

  // ── Atualizar UI ──────────────────────────────────────────────────────────
  function updatePanelUI(prefs) {
    const q = id => document.getElementById(id);
    const chk = (id, v) => { const el = q(id); if (el) el.checked = v; };
    chk('acc-font-print',    prefs.fontPrint);
    chk('acc-high-contrast', prefs.highContrast);
    chk('acc-screen-reader', prefs.screenReaderMode);
    chk('acc-no-anim',       prefs.noAnim);
    chk('acc-spacing',       prefs.spacing);
    chk('acc-underline-links', prefs.underlineLinks);
    chk('acc-big-cursor',    prefs.bigCursor);
    chk('acc-tts',           prefs.ttsEnabled);
    chk('acc-reading-mask',  prefs.readingMask);
    chk('acc-focus-guide',   prefs.focusGuide);
    chk('acc-adhd',          prefs.adhdMode);
    chk('acc-text-contrast', prefs.textContrast);
    chk('acc-vlibras',       prefs.vlibrasActive);

    const satEl  = q('acc-saturation');
    const satVal = q('acc-saturation-val');
    if (satEl)  satEl.value = prefs.saturation ?? 100;
    if (satVal) satVal.textContent = (prefs.saturation ?? 100) + '%';

    const fd = q('acc-font-display');
    if (fd) {
      fd.textContent = prefs.fontSize === 0 ? 'Padrão'
        : (prefs.fontSize > 0 ? '+' : '') + (prefs.fontSize * 10) + '%';
    }

    document.querySelectorAll('.acc-color-btn').forEach(btn => {
      const active = btn.dataset.filter === prefs.colorFilter;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  // ── Init ──────────────────────────────────────────────────────────────────
  function init() {
    const prefs = loadPrefs();
    applyPrefs(prefs);

    const toggleBtn = buildToggleBtn();
    const panel     = buildPanel();
    document.body.appendChild(toggleBtn);
    document.body.appendChild(panel);
    updatePanelUI(prefs);

    if (prefs.ttsEnabled) enableTTS();
    if (prefs.vlibrasActive) loadVLibras();

    // ── Abrir/Fechar painel ──────────────────────────────────────────────
    function openPanel() {
      panel.setAttribute('aria-hidden', 'false');
      panel.classList.add('acc-open');
      toggleBtn.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => document.getElementById('acc-close-btn').focus());
    }
    let kbOpen = false;
    function closePanel(returnFocus) {
      panel.setAttribute('aria-hidden', 'true');
      panel.classList.remove('acc-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
      if (returnFocus || kbOpen) { toggleBtn.focus(); kbOpen = false; }
    }

    toggleBtn.addEventListener('click', () =>
      panel.classList.contains('acc-open') ? closePanel(true) : openPanel());
    toggleBtn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') kbOpen = true;
    });
    document.getElementById('acc-close-btn').addEventListener('click', () => closePanel(true));
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(true); });
    document.addEventListener('click', e => {
      if (panel.classList.contains('acc-open') && !panel.contains(e.target) && !toggleBtn.contains(e.target))
        closePanel(false);
    });

    // ── Helpers ──────────────────────────────────────────────────────────
    function onToggle(id, key) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        prefs[key] = el.checked;
        savePrefs(prefs);
        applyPrefs(prefs);
        updatePanelUI(prefs);
      });
    }

    onToggle('acc-font-print',     'fontPrint');
    onToggle('acc-high-contrast',  'highContrast');
    onToggle('acc-screen-reader',  'screenReaderMode');
    onToggle('acc-no-anim',        'noAnim');
    onToggle('acc-spacing',        'spacing');
    onToggle('acc-underline-links','underlineLinks');
    onToggle('acc-big-cursor',     'bigCursor');
    onToggle('acc-reading-mask',   'readingMask');
    onToggle('acc-focus-guide',    'focusGuide');
    onToggle('acc-adhd',           'adhdMode');
    onToggle('acc-text-contrast',  'textContrast');
    onToggle('acc-vlibras',        'vlibrasActive');

    // TTS
    document.getElementById('acc-tts').addEventListener('change', e => {
      prefs.ttsEnabled = e.target.checked;
      savePrefs(prefs);
      if (prefs.ttsEnabled) enableTTS(); else disableTTS();
    });

    // Fonte
    document.getElementById('acc-font-dec').addEventListener('click', () => {
      if (prefs.fontSize > -2) { prefs.fontSize--; savePrefs(prefs); applyPrefs(prefs); updatePanelUI(prefs); }
    });
    document.getElementById('acc-font-inc').addEventListener('click', () => {
      if (prefs.fontSize < 4) { prefs.fontSize++; savePrefs(prefs); applyPrefs(prefs); updatePanelUI(prefs); }
    });

    // Saturação
    document.getElementById('acc-saturation').addEventListener('input', e => {
      prefs.saturation = parseInt(e.target.value);
      document.getElementById('acc-saturation-val').textContent = prefs.saturation + '%';
      savePrefs(prefs);
      applyVisualFilters(prefs);
    });

    // Daltonismo
    document.querySelectorAll('.acc-color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        prefs.colorFilter = btn.dataset.filter;
        savePrefs(prefs);
        applyPrefs(prefs);
        updatePanelUI(prefs);
      });
    });

    // Reset
    document.getElementById('acc-reset-btn').addEventListener('click', () => {
      disableTTS();
      removeMask();
      removeFocusLine();
      showVLibras(false);
      Object.assign(prefs, defaults);
      savePrefs(prefs);
      document.documentElement.style.fontSize  = '';
      document.documentElement.style.filter    = '';
      applyPrefs(prefs);
      updatePanelUI(prefs);
    });

    // Aria-hidden inicial
    panel.setAttribute('aria-hidden', 'true');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
