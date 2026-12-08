import {
  escapeHtml,
  todayISO,
  toast,
  openModal
} from '../core/ui.js';

let activeSubTab = localStorage.getItem('jonathan_diary_subtab_v4') || 'book';
let prayerFilter = 'active';
let searchQuery = '';
let currentSpreadIdx = null;
let isFlipping = false;

function buildPageInnerHtml(entry, pageNum, totalPages, side) {
  if (!entry) {
    return `
      <div class="book-blank-page">
        <div style="font-size:1.5rem; opacity:0.6;">✍️</div>
        <div style="font-size:0.82rem;">Blank ${side} page</div>
        <button class="btn btn-secondary btn-sm" data-blank-write type="button">+ Write Page</button>
      </div>
      <div class="diary-page-foot">
        <span>${pageNum ? `Page ${pageNum}` : ''}</span>
      </div>
    `;
  }

  return `
    <div style="flex:1; display:flex; flex-direction:column; min-height:0;">
      <div class="diary-page-head">
        <div style="min-width:0;">
          <div class="diary-date">${escapeHtml(entry.date || todayISO())}</div>
          <h2 class="diary-title">${escapeHtml(entry.title || 'Untitled Page')}</h2>
        </div>
        <span class="badge" style="flex-shrink:0;">${escapeHtml(entry.mood || 'Calm')}</span>
      </div>
      <div class="diary-lines">${escapeHtml(entry.content || '')}</div>
    </div>

    <div class="diary-page-foot">
      <span>Page ${pageNum} of ${totalPages}</span>
      <div style="display:flex; gap:4px;">
        <button class="btn btn-secondary btn-sm" data-page-act="speak" data-entry-id="${escapeHtml(entry.id)}" type="button" style="padding:4px 8px;">🔊</button>
        <button class="btn btn-secondary btn-sm" data-page-act="edit" data-entry-id="${escapeHtml(entry.id)}" type="button" style="padding:4px 8px;">Edit</button>
        <button class="btn btn-danger btn-sm" data-page-act="del" data-entry-id="${escapeHtml(entry.id)}" type="button" style="padding:4px 8px;">✕</button>
      </div>
    </div>
  `;
}

export async function mount(container, ctx) {
  const render = async () => {
    const [diaryEntries, prayers] = await Promise.all([
      ctx.db.getAll(ctx.STORES.DIARY),
      ctx.db.getAll(ctx.STORES.PRAYERS)
    ]);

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

  // ---------- SUB-VIEW 1: OPEN 2-PAGE 3D BOOK ----------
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

    const totalSpreads = Math.max(1, Math.ceil(filtered.length / 2));

    if (currentSpreadIdx === null || currentSpreadIdx >= totalSpreads) {
      currentSpreadIdx = totalSpreads - 1;
    }
    if (currentSpreadIdx < 0) currentSpreadIdx = 0;

    const leftIdx = currentSpreadIdx * 2;
    const rightIdx = leftIdx + 1;
    const leftEntry = filtered[leftIdx] || null;
    const rightEntry = filtered[rightIdx] || null;

    view.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:12px;">
        <input id="diary-search" class="input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Search diary pages..." />
        <button id="btn-new-page" class="btn btn-primary" type="button" style="white-space:nowrap;">+ Write</button>
      </div>

      ${filtered.length === 0 ? `
        <div class="card empty-state">
          <div style="font-size:2rem; margin-bottom:8px;">📖</div>
          <p style="margin:0 0 12px;">${q ? 'No pages match your search.' : 'Your open-book diary is blank. Write your first page today.'}</p>
          <button id="btn-empty-write" class="btn btn-primary btn-sm" type="button">Write First Entry</button>
        </div>
      ` : `
        <div class="book-cover">
          <div id="open-book" class="open-book">
            <section id="book-left" class="book-page book-page--left">
              ${buildPageInnerHtml(leftEntry, leftIdx + 1, filtered.length, 'left')}
            </section>
            <section id="book-right" class="book-page book-page--right">
              ${buildPageInnerHtml(rightEntry, rightEntry ? rightIdx + 1 : '', filtered.length, 'right')}
            </section>
            <div class="book-spine" aria-hidden="true"></div>
          </div>
        </div>

        <div class="diary-nav-bar">
          <button id="btn-page-prev" class="btn btn-secondary" type="button" ${currentSpreadIdx <= 0 ? 'disabled style="opacity:0.45;"' : ''}>← Prev Spread</button>
          <span style="font-size:0.8rem; color:var(--text-muted); font-weight:600;">
            Spread ${currentSpreadIdx + 1} / ${totalSpreads}
          </span>
          <button id="btn-page-next" class="btn btn-secondary" type="button" ${currentSpreadIdx >= totalSpreads - 1 ? 'disabled style="opacity:0.45;"' : ''}>Next Spread →</button>
        </div>
      `}
    `;

    const searchInput = view.querySelector('#diary-search');
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      currentSpreadIdx = null;
      render();
      const nextInput = container.querySelector('#diary-search');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });

    view.querySelector('#btn-new-page').addEventListener('click', () => openDiaryModal());
    view.querySelector('#btn-empty-write')?.addEventListener('click', () => openDiaryModal());

    if (filtered.length === 0) return;

    const bookEl = view.querySelector('#open-book');
    const leftEl = view.querySelector('#book-left');
    const rightEl = view.querySelector('#book-right');

    // Bind page buttons (Speak / Edit / Delete / Write on blank page)
    bookEl.addEventListener('click', async (e) => {
      if (e.target.closest('[data-blank-write]')) {
        openDiaryModal();
        return;
      }
      const btn = e.target.closest('[data-page-act]');
      if (!btn) return;
      const entry = filtered.find((x) => x.id === btn.dataset.entryId);
      if (!entry) return;
      const act = btn.dataset.pageAct;

      if (act === 'speak') {
        const lang = await ctx.db.getSetting('voice_lang', 'en-IN');
        toast('Reading page aloud...');
        ctx.nativeBridge.speak(`${entry.title || ''}. ${entry.content || ''}`, lang);
      } else if (act === 'edit') {
        openDiaryModal(entry);
      } else if (act === 'del') {
        await ctx.db.remove(ctx.STORES.DIARY, entry.id);
        toast('Diary page deleted');
        render();
      }
    });

    // True 180-degree double-sided page turn over center spine
    const flipSpread = (dir) => {
      if (isFlipping) return;
      const targetSpread = currentSpreadIdx + dir;
      if (targetSpread < 0 || targetSpread >= totalSpreads) return;

      isFlipping = true;
      ctx.nativeBridge.haptic('LIGHT');

      const nextLeftIdx = targetSpread * 2;
      const nextRightIdx = nextLeftIdx + 1;
      const nextLeftEntry = filtered[nextLeftIdx] || null;
      const nextRightEntry = filtered[nextRightIdx] || null;

      const leaf = document.createElement('div');

      if (dir > 0) {
        // Flip right page from 0deg -> -180deg onto the left side
        leaf.className = 'book-leaf book-leaf--next';
        leaf.innerHTML = `
          <div class="leaf-face book-page book-page--right">
            ${buildPageInnerHtml(rightEntry, rightEntry ? rightIdx + 1 : '', filtered.length, 'right')}
          </div>
          <div class="leaf-face leaf-face--back book-page book-page--left">
            ${buildPageInnerHtml(nextLeftEntry, nextLeftIdx + 1, filtered.length, 'left')}
          </div>
        `;
        // Reveal upcoming right page underneath while leaf turns
        rightEl.innerHTML = buildPageInnerHtml(nextRightEntry, nextRightEntry ? nextRightIdx + 1 : '', filtered.length, 'right');
      } else {
        // Flip left page from 0deg -> +180deg onto the right side
        leaf.className = 'book-leaf book-leaf--prev';
        leaf.innerHTML = `
          <div class="leaf-face book-page book-page--left">
            ${buildPageInnerHtml(leftEntry, leftIdx + 1, filtered.length, 'left')}
          </div>
          <div class="leaf-face leaf-face--back book-page book-page--right">
            ${buildPageInnerHtml(nextRightEntry, nextRightEntry ? nextRightIdx + 1 : '', filtered.length, 'right')}
          </div>
        `;
        // Reveal previous left page underneath while leaf turns
        leftEl.innerHTML = buildPageInnerHtml(nextLeftEntry, nextLeftIdx + 1, filtered.length, 'left');
      }

      bookEl.appendChild(leaf);
      void leaf.offsetWidth; // force layout before triggering CSS transition
      leaf.classList.add('is-turning');

      setTimeout(() => {
        currentSpreadIdx = targetSpread;
        isFlipping = false;
        render();
      }, 700);
    };

    view.querySelector('#btn-page-prev').addEventListener('click', () => flipSpread(-1));
    view.querySelector('#btn-page-next').addEventListener('click', () => flipSpread(1));

    // Horizontal swipe to turn pages
    let touchStartX = 0;
    let touchStartY = 0;
    bookEl.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    bookEl.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].screenX - touchStartX;
      const dy = e.changedTouches[0].screenY - touchStartY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        flipSpread(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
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
          if (!existing) currentSpreadIdx = null;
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
