import {
  escapeHtml,
  todayISO,
  toast,
  openModal
} from '../core/ui.js';

let activeSubTab = localStorage.getItem('jonathan_diary_subtab_v4') || 'book';
let prayerFilter = 'active'; // 'active' | 'answered' | 'all'
let searchQuery = '';
let currentPageIdx = null;

export async function mount(container, ctx) {
  const render = async () => {
    const [diaryEntries, prayers] = await Promise.all([
      ctx.db.getAll(ctx.STORES.DIARY),
      ctx.db.getAll(ctx.STORES.PRAYERS)
    ]);

    // Chronological order (Page 1 = oldest, Last Page = newest)
    diaryEntries.sort((a, b) => {
      const cmp = (a.date || '').localeCompare(b.date || '');
      return cmp !== 0 ? cmp : (a.updatedAt || 0) - (b.updatedAt || 0);
    });

    prayers.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    container.innerHTML = `
      <div class="sub-tabs" role="tablist">
        <button class="sub-tab ${activeSubTab === 'book' ? 'active' : ''}" data-sub="book" type="button">3D Diary (${diaryEntries.length})</button>
        <button class="sub-tab ${activeSubTab === 'prayers' ? 'active' : ''}" data-sub="prayers" type="button">Prayer List (${prayers.filter((p) => p.status !== 'answered').length})</button>
      </div>
      <div id="diary-sub-view"></div>
    `;

    container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.sub;
        localStorage.setItem('jonathan_diary_subtab_v4', activeSubTab);
        render();
      });
    });

    const view = container.querySelector('#diary-sub-view');
    if (activeSubTab === 'book') {
      renderDiaryBook(view, diaryEntries);
    } else {
      renderPrayerList(view, prayers);
    }
  };

  // ---------- SUB-VIEW 1: 3D PAGE-TURNING DIARY ----------
  function renderDiaryBook(view, allEntries) {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allEntries.filter((e) =>
          (e.title || '').toLowerCase().includes(q) ||
          (e.content || '').toLowerCase().includes(q) ||
          (e.date || '').includes(q) ||
          (e.mood || '').toLowerCase().includes(q)
        )
      : allEntries;

    if (filtered.length === 0) {
      currentPageIdx = 0;
    } else if (currentPageIdx === null || currentPageIdx >= filtered.length) {
      currentPageIdx = filtered.length - 1; // Open to latest entry by default
    } else if (currentPageIdx < 0) {
      currentPageIdx = 0;
    }

    const entry = filtered[currentPageIdx] || null;

    view.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:12px;">
        <input id="diary-search" class="input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Search diary pages..." />
        <button id="btn-new-page" class="btn btn-primary" type="button" style="white-space:nowrap;">+ Write</button>
      </div>

      ${!entry ? `
        <div class="card empty-state">
          <div style="font-size:2rem; margin-bottom:8px;">📓</div>
          <p style="margin:0 0 12px;">${q ? 'No pages match your search.' : 'Your 3D offline diary is blank. Write your first page today.'}</p>
          <button id="btn-empty-write" class="btn btn-primary btn-sm" type="button">Write First Entry</button>
        </div>
      ` : `
        <div class="diary-stage">
          <article id="diary-book-page" class="diary-book">
            <div>
              <div class="diary-page-head">
                <div>
                  <div class="diary-date">${escapeHtml(entry.date || todayISO())}</div>
                  <h2 class="diary-title">${escapeHtml(entry.title || 'Untitled Page')}</h2>
                </div>
                <span class="badge">${escapeHtml(entry.mood || 'Reflective')}</span>
              </div>
              <div class="diary-lines">${escapeHtml(entry.content || '')}</div>
            </div>

            <div class="diary-page-foot">
              <span>Page ${currentPageIdx + 1} of ${filtered.length}</span>
              <div style="display:flex; gap:6px;">
                <button id="btn-diary-speak" class="btn btn-secondary btn-sm" type="button">🔊 Read</button>
                <button id="btn-diary-edit" class="btn btn-secondary btn-sm" type="button">Edit</button>
                <button id="btn-diary-del" class="btn btn-danger btn-sm" type="button">✕</button>
              </div>
            </div>
          </article>
        </div>

        <div class="diary-nav-bar">
          <button id="btn-page-prev" class="btn btn-secondary" type="button" ${currentPageIdx <= 0 ? 'disabled style="opacity:0.45;"' : ''}>← Prev Page</button>
          <span style="font-size:0.8rem; color:var(--text-muted); font-weight:600;">Swipe or tap to flip</span>
          <button id="btn-page-next" class="btn btn-secondary" type="button" ${currentPageIdx >= filtered.length - 1 ? 'disabled style="opacity:0.45;"' : ''}>Next Page →</button>
        </div>
      `}
    `;

    const searchInput = view.querySelector('#diary-search');
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      currentPageIdx = null;
      render();
      // Keep focus on search input
      const nextInput = container.querySelector('#diary-search');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });

    view.querySelector('#btn-new-page').addEventListener('click', () => openDiaryModal());
    view.querySelector('#btn-empty-write')?.addEventListener('click', () => openDiaryModal());

    if (!entry) return;

    const bookEl = view.querySelector('#diary-book-page');

    const flipPage = (dir) => {
      const target = currentPageIdx + dir;
      if (target < 0 || target >= filtered.length) return;
      ctx.nativeBridge.haptic('LIGHT');
      bookEl.classList.add(dir > 0 ? 'flip-next' : 'flip-prev');
      setTimeout(() => {
        currentPageIdx = target;
        render();
      }, 240);
    };

    view.querySelector('#btn-page-prev').addEventListener('click', () => flipPage(-1));
    view.querySelector('#btn-page-next').addEventListener('click', () => flipPage(1));

    // Touch swipe support for phone & tablet
    let touchStartX = 0;
    bookEl.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    bookEl.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].screenX - touchStartX;
      if (Math.abs(dx) > 55) {
        flipPage(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    view.querySelector('#btn-diary-speak').addEventListener('click', async () => {
      const lang = await ctx.db.getSetting('voice_lang', 'en-IN');
      toast('Reading diary page aloud...');
      ctx.nativeBridge.speak(`${entry.title || ''}. ${entry.content || ''}`, lang);
    });

    view.querySelector('#btn-diary-edit').addEventListener('click', () => openDiaryModal(entry));

    view.querySelector('#btn-diary-del').addEventListener('click', async () => {
      await ctx.db.remove(ctx.STORES.DIARY, entry.id);
      currentPageIdx = Math.max(0, currentPageIdx - 1);
      toast('Diary page deleted');
      render();
    });
  }

  function openDiaryModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Diary Page' : 'New Diary Page'}</h3>
        <button id="dm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="diary-form">
        <div class="form-row form-group">
          <div>
            <label class="form-label">Date</label>
            <input id="df-date" class="input" type="date" value="${escapeHtml(existing?.date || todayISO())}" required />
          </div>
          <div>
            <label class="form-label">Mood</label>
            <select id="df-mood" class="select">
              ${['Calm', 'Focused', 'Grateful', 'Reflective', 'Tired', 'Hopeful'].map((m) => `
                <option value="${m}" ${existing?.mood === m ? 'selected' : ''}>${m}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Page Title</label>
          <input id="df-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Afternoon study breakthrough" required />
        </div>
        <div class="form-group">
          <label class="form-label">Entry (English or తెలుగు)</label>
          <textarea id="df-content" class="textarea" rows="7" placeholder="Write freely — stored privately offline on your device..." required>${escapeHtml(existing?.content || '')}</textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Page</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#dm-close').addEventListener('click', close);
        sheet.querySelector('#diary-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await ctx.db.put(ctx.STORES.DIARY, {
            ...(existing || {}),
            date: sheet.querySelector('#df-date').value,
            mood: sheet.querySelector('#df-mood').value,
            title: sheet.querySelector('#df-title').value.trim(),
            content: sheet.querySelector('#df-content').value.trim()
          });
          if (!existing) currentPageIdx = null; // jump to newly added page
          close();
          toast('Diary page saved');
          render();
        });
      }
    });
  }

  // ---------- SUB-VIEW 2: PRAYER LIST ----------
  function renderPrayerList(view, prayers) {
    const filtered = prayers.filter((p) => {
      if (prayerFilter === 'active') return p.status !== 'answered';
      if (prayerFilter === 'answered') return p.status === 'answered';
      return true;
    });

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Prayer List</h2>
          <button id="btn-add-prayer" class="btn btn-primary btn-sm" type="button">+ Prayer</button>
        </div>

        <div class="chip-row">
          <button class="chip ${prayerFilter === 'active' ? 'active' : ''}" data-pf="active" type="button">Active (${prayers.filter((p) => p.status !== 'answered').length})</button>
          <button class="chip ${prayerFilter === 'answered' ? 'active' : ''}" data-pf="answered" type="button">Answered (${prayers.filter((p) => p.status === 'answered').length})</button>
          <button class="chip ${prayerFilter === 'all' ? 'active' : ''}" data-pf="all" type="button">All (${prayers.length})</button>
        </div>

        ${filtered.length === 0 ? `
          <div class="empty-state">No items in this view yet.</div>
        ` : `
          <div class="slot-list">
            ${filtered.map((p) => {
              const answered = p.status === 'answered';
              return `
                <div class="prayer-card ${answered ? 'is-answered' : ''}" data-pid="${escapeHtml(p.id)}">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <div>
                      <div style="font-weight:700; color:var(--navy-900);">${escapeHtml(p.title)}</div>
                      <div style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
                        ${escapeHtml(p.category || 'Personal')} · Added ${escapeHtml(p.date || '')}
                        ${answered && p.answeredDate ? ` · Answered ${escapeHtml(p.answeredDate)}` : ''}
                      </div>
                    </div>
                    <span class="badge ${answered ? 'badge--navy' : ''}">${answered ? 'Answered' : 'Praying'}</span>
                  </div>
                  ${p.notes ? `<div style="font-size:0.88rem; color:var(--text-secondary); white-space:pre-wrap;">${escapeHtml(p.notes)}</div>` : ''}
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button class="btn btn-secondary btn-sm" data-act="toggle" type="button">${answered ? 'Move to Active' : '✓ Mark Answered'}</button>
                    <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                    <button class="btn btn-danger btn-sm" data-act="delete" type="button">✕</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    view.querySelector('#btn-add-prayer').addEventListener('click', () => openPrayerModal());

    view.querySelectorAll('[data-pf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        prayerFilter = btn.dataset.pf;
        render();
      });
    });

    view.querySelectorAll('.prayer-card').forEach((card) => {
      const item = prayers.find((p) => p.id === card.dataset.pid);
      if (!item) return;

      card.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
        const nowAnswered = item.status !== 'answered';
        item.status = nowAnswered ? 'answered' : 'active';
        item.answeredDate = nowAnswered ? todayISO() : null;
        await ctx.db.put(ctx.STORES.PRAYERS, item);
        toast(nowAnswered ? 'Marked as answered!' : 'Moved back to active');
        render();
      });

      card.querySelector('[data-act="edit"]').addEventListener('click', () => openPrayerModal(item));

      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.PRAYERS, item.id);
        toast('Removed from prayer list');
        render();
      });
    });
  }

  function openPrayerModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Prayer Item' : 'Add Prayer Item'}</h3>
        <button id="pm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="prayer-form">
        <div class="form-group">
          <label class="form-label">Prayer Title</label>
          <input id="pf-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Focus and peace for upcoming exams" required />
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <select id="pf-cat" class="select">
            ${['Personal', 'Family', 'Friends', 'Studies', 'Gratitude', 'Guidance'].map((c) => `
              <option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>
            `).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Details / Gratitude Notes</label>
          <textarea id="pf-notes" class="textarea" rows="4" placeholder="Write details or thankfulness notes...">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Prayer</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#pm-close').addEventListener('click', close);
        sheet.querySelector('#prayer-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await ctx.db.put(ctx.STORES.PRAYERS, {
            ...(existing || {}),
            date: existing?.date || todayISO(),
            status: existing?.status || 'active',
            title: sheet.querySelector('#pf-title').value.trim(),
            category: sheet.querySelector('#pf-cat').value,
            notes: sheet.querySelector('#pf-notes').value.trim()
          });
          close();
          toast('Prayer item saved');
          render();
        });
      }
    });
  }

  await render();
  return () => {
    ctx.nativeBridge.stopSpeaking();
  };
}
