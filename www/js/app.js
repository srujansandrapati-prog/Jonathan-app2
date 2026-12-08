import { db, STORES } from './core/db.js';
import { nativeBridge } from './core/native-bridge.js';
import { audioDock } from './core/audio-dock.js';
import { formatReadableDate, escapeHtml } from './core/ui.js';
import { initCompanion } from './ai/companion.js';

const TAB_META = {
  today: { title: 'Today', subtitle: () => formatReadableDate() },
  diary: { title: 'Diary', subtitle: () => '3D Journal & Prayer List' },
  word:  { title: 'Word',  subtitle: () => 'Mood Verses & Stories' },
  media: { title: 'Media', subtitle: () => 'Offline Audio, Photos & Video' },
  more:  { title: 'More',  subtitle: () => 'Companion Hub & Vault' }
};

let activeTab = 'today';
let currentUnmount = null;

async function renderTab(tabId) {
  if (!TAB_META[tabId]) tabId = 'today';
  activeTab = tabId;
  try {
    localStorage.setItem('jonathan_active_tab_v4', tabId);
  } catch (_) { /* ignore */ }

  if (typeof currentUnmount === 'function') {
    currentUnmount();
    currentUnmount = null;
  }

  document.getElementById('header-title').textContent = TAB_META[tabId].title;
  document.getElementById('header-subtitle').textContent = TAB_META[tabId].subtitle();

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  const main = document.getElementById('app-main');
  main.scrollTop = 0;

  try {
    const mod = await import(`./tabs/${tabId}.js`);
    if (typeof mod.mount === 'function') {
      currentUnmount = await mod.mount(main, { db, STORES, nativeBridge, audioDock, navigate: renderTab });
      return;
    }
  } catch (err) {
    console.error(`Error mounting tab "${tabId}":`, err);
    main.innerHTML = `
      <div class="card">
        <h2 class="card-title">Could not load ${escapeHtml(TAB_META[tabId].title)}</h2>
        <p style="color:var(--text-secondary); font-size:0.88rem; word-break:break-word;">${escapeHtml(err?.message || String(err))}</p>
      </div>
    `;
  }
}

async function bootstrap() {
  window.__jonathanBooted = true;

  // Bind navigation and header buttons first so UI is always responsive
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      nativeBridge.haptic('LIGHT');
      renderTab(btn.dataset.tab);
    });
  });

  document.getElementById('btn-global-search').addEventListener('click', () => {
    nativeBridge.haptic('LIGHT');
    window.dispatchEvent(new CustomEvent('jonathan:open-search'));
  });

  document.getElementById('btn-voice-companion').addEventListener('click', () => {
    nativeBridge.haptic('LIGHT');
    window.dispatchEvent(new CustomEvent('jonathan:open-voice'));
  });

  try {
    await db.seedDefaults();
  } catch (err) {
    console.error('DB seed error:', err);
  }

  try {
    initCompanion({ db, STORES, nativeBridge, audioDock, navigate: renderTab });
  } catch (err) {
    console.error('Companion init error:', err);
  }

  nativeBridge.onNativeAlarmTrigger((payload) => {
    window.dispatchEvent(new CustomEvent('jonathan:alarm-triggered', { detail: payload }));
  });

  let savedTab = 'today';
  try {
    savedTab = localStorage.getItem('jonathan_active_tab_v4') || 'today';
  } catch (_) { /* ignore */ }

  await renderTab(savedTab);
}

bootstrap().catch((err) => {
  const main = document.getElementById('app-main');
  if (main) {
    main.innerHTML = `<div class="card"><h2 class="card-title">Startup Error</h2><pre style="white-space:pre-wrap;font-size:0.8rem;">${escapeHtml(err?.stack || err?.message || String(err))}</pre></div>`;
  }
});
