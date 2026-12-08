import { db, STORES } from './core/db.js';
import { nativeBridge } from './core/native-bridge.js';
import { audioDock } from './core/audio-dock.js';
import { formatReadableDate, toast, escapeHtml } from './core/ui.js';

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
  localStorage.setItem('jonathan_active_tab_v4', tabId);

  // Clean up previous tab listeners/timers
  if (typeof currentUnmount === 'function') {
    currentUnmount();
    currentUnmount = null;
  }

  // Update header & nav state
  document.getElementById('header-title').textContent = TAB_META[tabId].title;
  document.getElementById('header-subtitle').textContent = TAB_META[tabId].subtitle();

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  const main = document.getElementById('app-main');
  main.scrollTop = 0;

  // Try loading the dedicated tab module (added in Phases 2–4)
  try {
    const mod = await import(`./tabs/${tabId}.js`);
    if (typeof mod.mount === 'function') {
      currentUnmount = await mod.mount(main, { db, STORES, nativeBridge, audioDock, navigate: renderTab });
      return;
    }
  } catch (err) {
    // Module not created yet — render Phase 1 verification screen
    if (!String(err).includes('Failed to fetch') && !String(err).includes('module')) {
      console.error(`Error mounting tab "${tabId}":`, err);
    }
  }

  await renderPhase1ShellCard(main, tabId);
}

async function renderPhase1ShellCard(container, tabId) {
  const lang = await db.getSetting('voice_lang', 'en-IN');
  const userName = await db.getSetting('user_name', 'Srujan');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Jonathan v4 Shell Ready</h2>
        <span class="badge">Phase 1 Active</span>
      </div>
      <p style="margin:0 0 14px; color:var(--text-secondary); font-size:0.9rem;">
        Welcome back, <strong>${escapeHtml(userName)}</strong>. The <strong>${escapeHtml(TAB_META[tabId].title)}</strong>
        module slot is wired to IndexedDB, the Native Bridge, and the Persistent Audio Dock.
      </p>
      <div class="status-grid">
        <div class="stat-tile">
          <div class="stat-tile__label">Runtime</div>
          <div class="stat-tile__val">${escapeHtml(nativeBridge.platform().toUpperCase())}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile__label">Voice Language</div>
          <div class="stat-tile__val">${escapeHtml(lang)}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile__label">IndexedDB Stores</div>
          <div class="stat-tile__val">${Object.keys(STORES).length} Ready</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile__label">Audio Dock</div>
          <div class="stat-tile__val">${audioDock.getState().track ? 'Loaded' : 'Standby'}</div>
        </div>
      </div>
      <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
        <button id="p1-test-tts" class="btn btn-primary btn-sm" type="button">Test Voice Output</button>
        <button id="p1-test-dock" class="btn btn-secondary btn-sm" type="button">Test Audio Dock</button>
      </div>
    </div>
  `;

  container.querySelector('#p1-test-tts').addEventListener('click', async () => {
    toast('Speaking via Native Bridge...');
    await nativeBridge.speak('Hello Srujan, Jonathan phase one is online and ready.', lang);
  });

  container.querySelector('#p1-test-dock').addEventListener('click', () => {
    // Generates a tiny silent/tone WAV blob locally to verify offline Audio Dock playback
    const blob = createChimeWavBlob();
    audioDock.loadQueue([{ id: 'test-chime', title: 'Jonathan Offline Chime', artist: 'Phase 1 Test', blob }], 0, true);
    toast('Audio Dock active — switch tabs to verify persistence.');
  });
}

function createChimeWavBlob() {
  const sampleRate = 22050;
  const duration = 2.0;
  const length = sampleRate * duration;
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => [...s].forEach((c, i) => view.setUint8(off + i, c.charCodeAt(0)));

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length * 2, true);

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-2.2 * t);
    const sample = Math.sin(2 * Math.PI * 523.25 * t) * 0.35 * env;
    view.setInt16(44 + i * 2, sample * 32767, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function bootstrap() {
  await db.seedDefaults();

  // Wire bottom navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      nativeBridge.haptic('LIGHT');
      renderTab(btn.dataset.tab);
    });
  });

  // Global Header Buttons (wired fully in Phase 5)
  document.getElementById('btn-global-search').addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('jonathan:open-search'));
    toast('Semantic Search activates in Phase 5');
  });

  document.getElementById('btn-voice-companion').addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('jonathan:open-voice'));
    toast('Bilingual Voice Companion activates in Phase 5');
  });

  // Listen for native Android lock-screen alarm / slot intents
  nativeBridge.onNativeAlarmTrigger((payload) => {
    window.dispatchEvent(new CustomEvent('jonathan:alarm-triggered', { detail: payload }));
  });

    const savedTab = localStorage.getItem('jonathan_active_tab_v4') || 'today';
  await renderTab(savedTab);

}

bootstrap();
