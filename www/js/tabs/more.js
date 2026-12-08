import {
  escapeHtml,
  todayISO,
  toast,
  openModal
} from '../core/ui.js';

let activeSubTab = localStorage.getItem('jonathan_more_subtab_v4') || 'goals';
let goalFilter = 'active'; // 'active' | 'completed' | 'all'
let memoryQuery = '';
let memoryCategory = 'All';
let vaultQuery = '';
let vaultTag = 'All';

const MEMORY_CATEGORIES = ['All', 'Profile', 'Study', 'Preferences', 'People', 'Routine', 'Other'];
const DEFAULT_VAULT_TAGS = ['Formulas', 'Electrical', 'Notes', 'Cheat Sheets', 'General'];

function formatBytes(bytes = 0) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function calcGoalProgress(goal) {
  if (Array.isArray(goal.milestones) && goal.milestones.length > 0) {
    const done = goal.milestones.filter((m) => m.done).length;
    return Math.round((done / goal.milestones.length) * 100);
  }
  return Math.max(0, Math.min(100, Number(goal.progress) || 0));
}

export async function mount(container, ctx) {
  let activeUrls = [];

  const revokeAllUrls = () => {
    activeUrls.forEach((u) => URL.revokeObjectURL(u));
    activeUrls = [];
  };

  const render = async () => {
    revokeAllUrls();

    const [goals, memories, vaultItems] = await Promise.all([
      ctx.db.getAll(ctx.STORES.GOALS),
      ctx.db.getAll(ctx.STORES.MEMORIES),
      ctx.db.getAll(ctx.STORES.VAULT)
    ]);

    goals.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    memories.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    vaultItems.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    container.innerHTML = `
      <div class="sub-tabs" role="tablist">
        <button class="sub-tab ${activeSubTab === 'goals' ? 'active' : ''}" data-sub="goals" type="button">Goals (${goals.length})</button>
        <button class="sub-tab ${activeSubTab === 'memories' ? 'active' : ''}" data-sub="memories" type="button">Memories (${memories.length})</button>
        <button class="sub-tab ${activeSubTab === 'vault' ? 'active' : ''}" data-sub="vault" type="button">Vault (${vaultItems.length})</button>
        <button class="sub-tab ${activeSubTab === 'settings' ? 'active' : ''}" data-sub="settings" type="button">Settings</button>
      </div>
      <div id="more-sub-view"></div>
    `;

    container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.sub;
        localStorage.setItem('jonathan_more_subtab_v4', activeSubTab);
        render();
      });
    });

    const view = container.querySelector('#more-sub-view');
    if (activeSubTab === 'goals') {
      renderGoalsView(view, goals);
    } else if (activeSubTab === 'memories') {
      renderMemoriesView(view, memories);
    } else if (activeSubTab === 'vault') {
      renderVaultView(view, vaultItems);
    } else {
      await renderSettingsView(view);
    }
  };

  // ================= SUB-VIEW 1: GOALS TRACKER =================
  function renderGoalsView(view, goals) {
    const activeCount = goals.filter((g) => g.status !== 'completed').length;
    const completedCount = goals.filter((g) => g.status === 'completed').length;

    const filtered = goals.filter((g) => {
      if (goalFilter === 'active') return g.status !== 'completed';
      if (goalFilter === 'completed') return g.status === 'completed';
      return true;
    });

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Goals Tracker</h2>
          <button id="btn-add-goal" class="btn btn-primary btn-sm" type="button">+ Goal</button>
        </div>

        <div class="chip-row">
          <button class="chip ${goalFilter === 'active' ? 'active' : ''}" data-gf="active" type="button">Active (${activeCount})</button>
          <button class="chip ${goalFilter === 'completed' ? 'active' : ''}" data-gf="completed" type="button">Completed (${completedCount})</button>
          <button class="chip ${goalFilter === 'all' ? 'active' : ''}" data-gf="all" type="button">All (${goals.length})</button>
        </div>

        ${filtered.length === 0 ? `
          <div class="empty-state">
            No goals here yet. Track exam milestones, syllabus targets, or daily workout streaks.
          </div>
        ` : `
          <div class="slot-list">
            ${filtered.map((g) => {
              const pct = calcGoalProgress(g);
              const isDone = g.status === 'completed' || pct >= 100;
              const hasMilestones = Array.isArray(g.milestones) && g.milestones.length > 0;
              return `
                <article class="goal-card ${isDone ? 'is-complete' : ''}" data-gid="${escapeHtml(g.id)}">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <div>
                      <div style="font-weight:800; font-size:0.98rem; color:var(--navy-900);">${escapeHtml(g.title)}</div>
                      <div style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
                        ${escapeHtml(g.category || 'Study')}${g.targetDate ? ` · Target: ${escapeHtml(g.targetDate)}` : ''}
                      </div>
                    </div>
                    <span class="badge ${isDone ? '' : 'badge--navy'}">${isDone ? 'Completed' : 'In Progress'}</span>
                  </div>

                  <div class="goal-progress-row">
                    <div class="goal-bar-track">
                      <div class="goal-bar-fill" style="width:${pct}%;"></div>
                    </div>
                    <div class="goal-pct">${pct}%</div>
                  </div>

                  ${hasMilestones ? `
                    <div class="milestone-list">
                      ${g.milestones.map((m, idx) => `
                        <label class="milestone-item ${m.done ? 'is-done' : ''}">
                          <input type="checkbox" data-ms-idx="${idx}" ${m.done ? 'checked' : ''} />
                          <span>${escapeHtml(m.text)}</span>
                        </label>
                      `).join('')}
                    </div>
                  ` : ''}

                  ${g.notes ? `<div style="font-size:0.84rem; color:var(--text-secondary); white-space:pre-wrap;">${escapeHtml(g.notes)}</div>` : ''}

                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${!hasMilestones && !isDone ? `<button class="btn btn-primary btn-sm" data-act="bump" type="button">+10%</button>` : ''}
                    <button class="btn btn-secondary btn-sm" data-act="toggle-done" type="button">${isDone ? 'Reopen' : '✓ Complete'}</button>
                    <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                    <button class="btn btn-danger btn-sm" data-act="del" type="button">✕</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    view.querySelector('#btn-add-goal').addEventListener('click', () => openGoalModal());

    view.querySelectorAll('[data-gf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        goalFilter = btn.dataset.gf;
        render();
      });
    });

    view.querySelectorAll('.goal-card').forEach((card) => {
      const goal = goals.find((g) => g.id === card.dataset.gid);
      if (!goal) return;

      card.querySelectorAll('[data-ms-idx]').forEach((cb) => {
        cb.addEventListener('change', async () => {
          const idx = Number(cb.dataset.msIdx);
          if (goal.milestones?.[idx]) {
            goal.milestones[idx].done = cb.checked;
            const pct = calcGoalProgress(goal);
            goal.progress = pct;
            goal.status = pct >= 100 ? 'completed' : 'active';
            await ctx.db.put(ctx.STORES.GOALS, goal);
            ctx.nativeBridge.haptic('LIGHT');
            render();
          }
        });
      });

      card.querySelector('[data-act="bump"]')?.addEventListener('click', async () => {
        const next = Math.min(100, (Number(goal.progress) || 0) + 10);
        goal.progress = next;
        if (next >= 100) goal.status = 'completed';
        await ctx.db.put(ctx.STORES.GOALS, goal);
        ctx.nativeBridge.haptic('LIGHT');
        render();
      });

      card.querySelector('[data-act="toggle-done"]').addEventListener('click', async () => {
        const nowDone = goal.status !== 'completed';
        goal.status = nowDone ? 'completed' : 'active';
        if (nowDone) goal.progress = 100;
        else if ((goal.progress || 0) >= 100) goal.progress = 50;
        if (Array.isArray(goal.milestones) && goal.milestones.length && nowDone) {
          goal.milestones.forEach((m) => { m.done = true; });
        }
        await ctx.db.put(ctx.STORES.GOALS, goal);
        toast(nowDone ? 'Goal marked complete!' : 'Goal reopened');
        render();
      });

      card.querySelector('[data-act="edit"]').addEventListener('click', () => openGoalModal(goal));

      card.querySelector('[data-act="del"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.GOALS, goal.id);
        toast('Goal deleted');
        render();
      });
    });
  }

  function openGoalModal(existing = null) {
    const msText = (existing?.milestones || []).map((m) => m.text).join('\n');

    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Goal' : 'New Goal'}</h3>
        <button id="gm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="goal-form">
        <div class="form-group">
          <label class="form-label">Goal Title</label>
          <input id="gf-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Complete Electrical Machines PYQs" required />
        </div>
        <div class="form-row form-group">
          <div>
            <label class="form-label">Category</label>
            <select id="gf-cat" class="select">
              ${['Study', 'Exams', 'Fitness', 'Personal', 'Projects'].map((c) => `
                <option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>
              `).join('')}
            </select>
          </div>
          <div>
            <label class="form-label">Target Date</label>
            <input id="gf-date" class="input" type="date" value="${escapeHtml(existing?.targetDate || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Manual Progress: <span id="gf-pct-val">${existing?.progress || 0}%</span></label>
          <input id="gf-pct" type="range" min="0" max="100" step="5" value="${existing?.progress || 0}" style="width:100%;" />
        </div>
        <div class="form-group">
          <label class="form-label">Milestones (Optional — one per line)</label>
          <textarea id="gf-ms" class="textarea" rows="4" placeholder="Transformers&#10;DC Machines&#10;Induction Motors&#10;Synchronous Machines">${escapeHtml(msText)}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Notes</label>
          <textarea id="gf-notes" class="textarea" rows="2" placeholder="Why this matters or strategy...">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Goal</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#gm-close').addEventListener('click', close);
        const slider = sheet.querySelector('#gf-pct');
        const pctVal = sheet.querySelector('#gf-pct-val');
        slider.addEventListener('input', () => { pctVal.textContent = `${slider.value}%`; });

        sheet.querySelector('#goal-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const prevMap = new Map((existing?.milestones || []).map((m) => [m.text, m.done]));
          const milestones = sheet.querySelector('#gf-ms').value
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map((text) => ({ text, done: Boolean(prevMap.get(text)) }));

          let progress = Number(slider.value) || 0;
          if (milestones.length > 0) {
            progress = Math.round((milestones.filter((m) => m.done).length / milestones.length) * 100);
          }

          await ctx.db.put(ctx.STORES.GOALS, {
            ...(existing || {}),
            title: sheet.querySelector('#gf-title').value.trim(),
            category: sheet.querySelector('#gf-cat').value,
            targetDate: sheet.querySelector('#gf-date').value,
            progress,
            milestones,
            notes: sheet.querySelector('#gf-notes').value.trim(),
            status: progress >= 100 ? 'completed' : 'active'
          });

          close();
          toast('Goal saved');
          render();
        });
      }
    });
  }

  // ================= SUB-VIEW 2: LOCAL MEMORY MANAGER =================
  function renderMemoriesView(view, memories) {
    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Local Memory Manager</h2>
          <button id="btn-add-mem" class="btn btn-primary btn-sm" type="button">+ Memory</button>
        </div>
        <p style="margin:0 0 10px; font-size:0.82rem; color:var(--text-muted);">
          Private facts stored only on your device so Jonathan's offline brain can recall them anytime.
        </p>
        <input id="mem-search" class="input" type="search" value="${escapeHtml(memoryQuery)}" placeholder="Search memories..." style="margin-bottom:10px;" />
        <div class="chip-row" id="mem-cats">
          ${MEMORY_CATEGORIES.map((c) => `
            <button class="chip ${memoryCategory === c ? 'active' : ''}" data-cat="${c}" type="button">${c}</button>
          `).join('')}
        </div>
        <div id="mem-list-wrap"></div>
      </div>
    `;

    const paintList = () => {
      const q = memoryQuery.trim().toLowerCase();
      const filtered = memories.filter((m) => {
        const catOk = memoryCategory === 'All' || (m.category || 'Other') === memoryCategory;
        const textOk = !q ||
          (m.key || '').toLowerCase().includes(q) ||
          (m.fact || '').toLowerCase().includes(q) ||
          (m.category || '').toLowerCase().includes(q);
        return catOk && textOk;
      });

      const listWrap = view.querySelector('#mem-list-wrap');
      if (!filtered.length) {
        listWrap.innerHTML = `<div class="empty-state">No memories match. Tap <strong>+ Memory</strong> to save personal details, reminders, or quick facts.</div>`;
        return;
      }

      listWrap.innerHTML = `
        <div class="slot-list">
          ${filtered.map((m) => `
            <div class="memory-card" data-mid="${escapeHtml(m.id)}">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div class="memory-key">${escapeHtml(m.key)}</div>
                <span class="badge badge--navy">${escapeHtml(m.category || 'Other')}</span>
              </div>
              <div class="memory-fact">${escapeHtml(m.fact)}</div>
              <div style="display:flex; gap:6px; margin-top:4px;">
                <button class="btn btn-secondary btn-sm" data-act="speak" type="button">🔊</button>
                <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                <button class="btn btn-danger btn-sm" data-act="del" type="button">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      `;

      listWrap.querySelectorAll('.memory-card').forEach((card) => {
        const mem = memories.find((x) => x.id === card.dataset.mid);
        if (!mem) return;

        card.querySelector('[data-act="speak"]').addEventListener('click', async () => {
          const lang = await ctx.db.getSetting('voice_lang', 'en-IN');
          ctx.nativeBridge.speak(`${mem.key}. ${mem.fact}`, lang);
        });
        card.querySelector('[data-act="edit"]').addEventListener('click', () => openMemoryModal(mem));
        card.querySelector('[data-act="del"]').addEventListener('click', async () => {
          await ctx.db.remove(ctx.STORES.MEMORIES, mem.id);
          toast('Memory deleted');
          render();
        });
      });
    };

    paintList();

    view.querySelector('#btn-add-mem').addEventListener('click', () => openMemoryModal());
    view.querySelector('#mem-search').addEventListener('input', (e) => {
      memoryQuery = e.target.value;
      paintList();
    });
    view.querySelectorAll('#mem-cats .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        memoryCategory = btn.dataset.cat;
        view.querySelectorAll('#mem-cats .chip').forEach((b) => b.classList.toggle('active', b === btn));
        paintList();
      });
    });
  }

  function openMemoryModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Memory' : 'Add Local Memory'}</h3>
        <button id="mm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="memory-form">
        <div class="form-group">
          <label class="form-label">Category</label>
          <select id="mf-cat" class="select">
            ${MEMORY_CATEGORIES.filter((c) => c !== 'All').map((c) => `
              <option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>
            `).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Topic / Label</label>
          <input id="mf-key" class="input" type="text" value="${escapeHtml(existing?.key || '')}" placeholder="e.g., Exam Roll Number or Best Study Time" required />
        </div>
        <div class="form-group">
          <label class="form-label">Fact / Detail</label>
          <textarea id="mf-fact" class="textarea" rows="4" placeholder="Write the detail you want Jonathan to remember..." required>${escapeHtml(existing?.fact || '')}</textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Memory</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#mm-close').addEventListener('click', close);
        sheet.querySelector('#memory-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await ctx.db.put(ctx.STORES.MEMORIES, {
            ...(existing || {}),
            category: sheet.querySelector('#mf-cat').value,
            key: sheet.querySelector('#mf-key').value.trim(),
            fact: sheet.querySelector('#mf-fact').value.trim()
          });
          close();
          toast('Memory saved offline');
          render();
        });
      }
    });
  }

  // ================= SUB-VIEW 3: KNOWLEDGE & FORMULA VAULT =================
  function renderVaultView(view, vaultItems) {
    const customTags = vaultItems.map((v) => v.tag).filter(Boolean);
    const allTags = ['All', ...Array.from(new Set([...DEFAULT_VAULT_TAGS, ...customTags]))];

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Knowledge &amp; Formula Vault</h2>
          <button id="btn-add-vault" class="btn btn-primary btn-sm" type="button">+ Note / File</button>
        </div>
        <p style="margin:0 0 10px; font-size:0.82rem; color:var(--text-muted);">
          Store formulas, quick notes, and upload PDF/image sheets for 100% offline access.
        </p>
        <input id="vault-search" class="input" type="search" value="${escapeHtml(vaultQuery)}" placeholder="Search formulas, notes, or filenames..." style="margin-bottom:10px;" />
        <div class="chip-row" id="vault-tags">
          ${allTags.map((t) => `
            <button class="chip ${vaultTag === t ? 'active' : ''}" data-tag="${escapeHtml(t)}" type="button">${escapeHtml(t)}</button>
          `).join('')}
        </div>
        <div id="vault-list-wrap"></div>
      </div>
    `;

    const paintList = () => {
      const q = vaultQuery.trim().toLowerCase();
      const filtered = vaultItems.filter((v) => {
        const tagOk = vaultTag === 'All' || (v.tag || 'General') === vaultTag;
        const textOk = !q ||
          (v.title || '').toLowerCase().includes(q) ||
          (v.content || '').toLowerCase().includes(q) ||
          (v.fileName || '').toLowerCase().includes(q) ||
          (v.tag || '').toLowerCase().includes(q);
        return tagOk && textOk;
      });

      const listWrap = view.querySelector('#vault-list-wrap');
      if (!filtered.length) {
        listWrap.innerHTML = `<div class="empty-state">Vault is empty for this filter. Tap <strong>+ Note / File</strong> to upload a formula sheet PDF, image, or text note.</div>`;
        return;
      }

      listWrap.innerHTML = `
        <div class="slot-list">
          ${filtered.map((v) => `
            <article class="vault-card" data-vid="${escapeHtml(v.id)}">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div style="font-weight:800; color:var(--navy-900); font-size:0.96rem;">${escapeHtml(v.title)}</div>
                <span class="badge">${escapeHtml(v.tag || 'General')}</span>
              </div>
              ${v.content ? `<div class="vault-snippet">${escapeHtml(v.content)}</div>` : ''}
              ${v.fileName ? `
                <div>
                  <span class="file-pill">
                    📎 <span>${escapeHtml(v.fileName)}</span> ${v.fileSize ? `(${formatBytes(v.fileSize)})` : ''}
                  </span>
                </div>
              ` : ''}
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
                <button class="btn btn-primary btn-sm" data-act="open" type="button">Open</button>
                <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                <button class="btn btn-danger btn-sm" data-act="del" type="button">✕</button>
              </div>
            </article>
          `).join('')}
        </div>
      `;

      listWrap.querySelectorAll('.vault-card').forEach((card) => {
        const item = vaultItems.find((x) => x.id === card.dataset.vid);
        if (!item) return;

        card.querySelector('[data-act="open"]').addEventListener('click', () => openVaultViewer(item));
        card.querySelector('[data-act="edit"]').addEventListener('click', () => openVaultModal(item));
        card.querySelector('[data-act="del"]').addEventListener('click', async () => {
          await ctx.db.remove(ctx.STORES.VAULT, item.id);
          toast('Vault item deleted');
          render();
        });
      });
    };

    paintList();

    view.querySelector('#btn-add-vault').addEventListener('click', () => openVaultModal());
    view.querySelector('#vault-search').addEventListener('input', (e) => {
      vaultQuery = e.target.value;
      paintList();
    });
    view.querySelectorAll('#vault-tags .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        vaultTag = btn.dataset.tag;
        view.querySelectorAll('#vault-tags .chip').forEach((b) => b.classList.toggle('active', b === btn));
        paintList();
      });
    });
  }

  function openVaultViewer(item) {
    let fileUrl = null;
    if (item.fileBlob instanceof Blob) {
      fileUrl = URL.createObjectURL(item.fileBlob);
      activeUrls.push(fileUrl);
    }

    const isImage = (item.fileType || '').startsWith('image/');
    const isPdf = (item.fileType || '').includes('pdf') || (item.fileName || '').toLowerCase().endsWith('.pdf');

    openModal(`
      <div class="card-header">
        <div>
          <span class="badge" style="margin-bottom:4px;">${escapeHtml(item.tag || 'General')}</span>
          <h3 class="card-title">${escapeHtml(item.title)}</h3>
        </div>
        <button id="vv-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>

      ${item.content ? `
        <div style="background:var(--bg-page); border:1px solid var(--border); border-radius:10px; padding:12px; font-size:0.9rem; white-space:pre-wrap; margin-bottom:12px; color:var(--navy-900); line-height:1.6;">
          ${escapeHtml(item.content)}
        </div>
      ` : ''}

      ${fileUrl ? `
        <div style="margin-bottom:12px;">
          ${isImage ? `
            <img src="${fileUrl}" alt="${escapeHtml(item.fileName || item.title)}" style="width:100%; max-height:55dvh; object-fit:contain; border-radius:10px; border:1px solid var(--border); background:#0F1F3D;" />
          ` : `
            <div class="file-pill" style="width:100%; justify-content:space-between; padding:10px 12px;">
              <span>${isPdf ? '📄' : '📎'} ${escapeHtml(item.fileName || 'Attached File')}</span>
              <span style="color:var(--text-muted);">${formatBytes(item.fileSize)}</span>
            </div>
          `}
          <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
            <a href="${fileUrl}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="text-decoration:none;">Open File</a>
            <a href="${fileUrl}" download="${escapeHtml(item.fileName || 'vault-file')}" class="btn btn-secondary btn-sm" style="text-decoration:none;">Download</a>
          </div>
        </div>
      ` : ''}

      <div style="display:flex; gap:8px; justify-content:flex-end;">
        ${item.content ? `<button id="vv-speak" class="btn btn-secondary btn-sm" type="button">🔊 Read Notes</button>` : ''}
        <button id="vv-done" class="btn btn-navy btn-sm" type="button">Close</button>
      </div>
    `, {
      onMount(sheet, close) {
        const finish = () => {
          if (fileUrl) {
            URL.revokeObjectURL(fileUrl);
            activeUrls = activeUrls.filter((u) => u !== fileUrl);
          }
          close();
        };
        sheet.querySelector('#vv-close').addEventListener('click', finish);
        sheet.querySelector('#vv-done').addEventListener('click', finish);
        sheet.querySelector('#vv-speak')?.addEventListener('click', async () => {
          const lang = await ctx.db.getSetting('voice_lang', 'en-IN');
          ctx.nativeBridge.speak(`${item.title}. ${item.content}`, lang);
        });
      }
    });
  }

  function openVaultModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Vault Entry' : 'Add to Knowledge Vault'}</h3>
        <button id="vm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="vault-form">
        <div class="form-group">
          <label class="form-label">Title</label>
          <input id="vf-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Power Systems Per-Unit Formulas" required />
        </div>
        <div class="form-group">
          <label class="form-label">Subject / Tag</label>
          <input id="vf-tag" class="input" list="vault-tag-suggestions" type="text" value="${escapeHtml(existing?.tag || 'Formulas')}" placeholder="Formulas, Electrical, Control Systems..." />
          <datalist id="vault-tag-suggestions">
            ${DEFAULT_VAULT_TAGS.map((t) => `<option value="${t}"></option>`).join('')}
          </datalist>
        </div>
        <div class="form-group">
          <label class="form-label">Notes / Formulas Text</label>
          <textarea id="vf-content" class="textarea" rows="5" placeholder="Type formulas, key points, or summary text (searchable offline)...">${escapeHtml(existing?.content || '')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Attach File (PDF, Image, Formula Sheet — Optional)</label>
          <input id="vf-file" class="input" type="file" accept=".pdf,image/*,.txt,.md,.doc,.docx" />
          ${existing?.fileName ? `
            <div style="font-size:0.76rem; color:var(--text-muted); margin-top:5px;">
              Current file: <strong>${escapeHtml(existing.fileName)}</strong> (${formatBytes(existing.fileSize)}). Choose a new file to replace it.
            </div>
          ` : ''}
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save to Vault</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#vm-close').addEventListener('click', close);
        sheet.querySelector('#vault-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fileInput = sheet.querySelector('#vf-file');
          const pickedFile = fileInput.files?.[0] || null;

          const record = {
            ...(existing || {}),
            title: sheet.querySelector('#vf-title').value.trim(),
            tag: sheet.querySelector('#vf-tag').value.trim() || 'General',
            content: sheet.querySelector('#vf-content').value.trim()
          };

          if (pickedFile) {
            record.fileBlob = pickedFile;
            record.fileName = pickedFile.name;
            record.fileType = pickedFile.type;
            record.fileSize = pickedFile.size;
          }

          await ctx.db.put(ctx.STORES.VAULT, record);
          close();
          toast('Saved to Knowledge Vault');
          render();
        });
      }
    });
  }

  // ================= SUB-VIEW 4: SETTINGS & BACKUP =================
  async function renderSettingsView(view) {
    const [
      userName,
      voiceLang,
      alarmDifficulty,
      counts
    ] = await Promise.all([
      ctx.db.getSetting('user_name', 'Srujan'),
      ctx.db.getSetting('voice_lang', 'en-IN'),
      ctx.db.getSetting('alarm_difficulty', 'medium'),
      Promise.all([
        ctx.db.getAll(ctx.STORES.SLOTS),
        ctx.db.getAll(ctx.STORES.TASKS),
        ctx.db.getAll(ctx.STORES.DIARY),
        ctx.db.getAll(ctx.STORES.PRAYERS),
        ctx.db.getAll(ctx.STORES.WORD),
        ctx.db.getAll(ctx.STORES.MEDIA),
        ctx.db.getAll(ctx.STORES.GOALS),
        ctx.db.getAll(ctx.STORES.MEMORIES),
        ctx.db.getAll(ctx.STORES.VAULT)
      ])
    ]);

    const statLabels = [
      ['Slots', counts[0].length],
      ['Tasks', counts[1].length],
      ['Diary', counts[2].length],
      ['Prayers', counts[3].length],
      ['Word', counts[4].length],
      ['Media', counts[5].length],
      ['Goals', counts[6].length],
      ['Memories', counts[7].length],
      ['Vault', counts[8].length]
    ];

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Preferences</h2>
          <span class="badge">${escapeHtml(ctx.nativeBridge.platform().toUpperCase())}</span>
        </div>

        <div class="setting-row">
          <div style="flex:1;">
            <div class="setting-info__title">Your Name</div>
            <div class="setting-info__desc">Used by Jonathan in greetings and voice replies</div>
          </div>
          <div style="display:flex; gap:6px; max-width:190px;">
            <input id="set-name" class="input" type="text" value="${escapeHtml(userName)}" style="padding:7px 10px;" />
            <button id="btn-save-name" class="btn btn-primary btn-sm" type="button">Save</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-info__title">Voice Language</div>
            <div class="setting-info__desc">Default speech input &amp; read-aloud language</div>
          </div>
          <select id="set-lang" class="select" style="width:auto; min-width:130px;">
            <option value="en-IN" ${voiceLang === 'en-IN' ? 'selected' : ''}>English (en-IN)</option>
            <option value="te-IN" ${voiceLang === 'te-IN' ? 'selected' : ''}>తెలుగు (te-IN)</option>
          </select>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-info__title">Default Alarm Difficulty</div>
            <div class="setting-info__desc">Used for Math &amp; Shake wake-up challenges</div>
          </div>
          <select id="set-diff" class="select" style="width:auto; min-width:130px;">
            <option value="easy" ${alarmDifficulty === 'easy' ? 'selected' : ''}>Easy</option>
            <option value="medium" ${alarmDifficulty === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="hard" ${alarmDifficulty === 'hard' ? 'selected' : ''}>Hard</option>
          </select>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Offline Backup &amp; Restore</h2>
          <span class="badge badge--navy">100% Local</span>
        </div>
        <p style="margin:0 0 12px; font-size:0.84rem; color:var(--text-secondary);">
          Export all schedules, tasks, diary pages, prayers, verses, goals, memories, and vault notes as a single JSON file. (Large binary audio/PDF files stay on-device to keep backups fast.)
        </p>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="btn-export-json" class="btn btn-primary" type="button" style="flex:1;">⬇ Export Backup JSON</button>
          <button id="btn-import-json" class="btn btn-secondary" type="button" style="flex:1;">⬆ Import Backup JSON</button>
          <input id="import-file-input" type="file" accept="application/json,.json" class="hidden" />
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Offline Database Summary</h2>
        </div>
        <div class="db-counts-grid">
          ${statLabels.map(([lbl, cnt]) => `
            <div class="stat-tile" style="text-align:center;">
              <div class="stat-tile__val">${cnt}</div>
              <div class="stat-tile__label">${lbl}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    view.querySelector('#btn-save-name').addEventListener('click', async () => {
      const val = view.querySelector('#set-name').value.trim() || 'Srujan';
      await ctx.db.setSetting('user_name', val);
      toast(`Saved name: ${val}`);
    });

    view.querySelector('#set-lang').addEventListener('change', async (e) => {
      await ctx.db.setSetting('voice_lang', e.target.value);
      toast(`Voice language set to ${e.target.value}`);
    });

    view.querySelector('#set-diff').addEventListener('change', async (e) => {
      await ctx.db.setSetting('alarm_difficulty', e.target.value);
      toast(`Default alarm difficulty: ${e.target.value}`);
    });

    view.querySelector('#btn-export-json').addEventListener('click', async () => {
      try {
        const data = await ctx.db.exportJSON({ includeBlobs: false });
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `jonathan-backup-${todayISO()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('Backup JSON downloaded');
      } catch (err) {
        toast(`Export failed: ${err.message}`);
      }
    });

    const importInput = view.querySelector('#import-file-input');
    view.querySelector('#btn-import-json').addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        await ctx.db.importJSON(parsed);
        toast('Backup restored successfully!');
        render();
      } catch (err) {
        toast(`Import failed: ${err.message}`);
      } finally {
        importInput.value = '';
      }
    });
  }

  await render();
  return () => {
    revokeAllUrls();
    ctx.nativeBridge.stopSpeaking();
  };
}
