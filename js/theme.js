/**
 * MODO ESCURO — Escola SanCarlo
 * Aplica o tema salvo o mais cedo possível (via snippet inline no <head>,
 * antes deste arquivo) e cuida do botão de alternância + ícone + persistência.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'sancarlo_theme';

  function getCurrentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function updateIcons(theme) {
    document.querySelectorAll('.theme-toggle-btn i').forEach(icon => {
      icon.className = theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    });
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      btn.setAttribute('aria-label', theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro');
      btn.setAttribute('title', theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro');
    });
  }

  window.toggleTheme = function () {
    const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
    updateIcons(next);
  };

  document.addEventListener('DOMContentLoaded', () => updateIcons(getCurrentTheme()));
})();
