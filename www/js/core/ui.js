export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatReadableDate(date = new Date()) {
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function toast(message, duration = 2600) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

export function openModal(htmlContent, { onMount } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-sheet">${htmlContent}</div>`;
  root.classList.remove('hidden');

  const onBackdropClick = (e) => {
    if (e.target === root) closeModal();
  };
  root.onclick = onBackdropClick;

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.modal-sheet'), closeModal);
  }
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.innerHTML = '';
  root.onclick = null;
}

export function openFullscreen(htmlContent, { onMount } = {}) {
  const overlay = document.getElementById('fullscreen-overlay');
  overlay.innerHTML = htmlContent;
  overlay.classList.remove('hidden');
  if (typeof onMount === 'function') {
    onMount(overlay, closeFullscreen);
  }
}

export function closeFullscreen() {
  const overlay = document.getElementById('fullscreen-overlay');
  overlay.classList.add('hidden');
  overlay.innerHTML = '';
}
