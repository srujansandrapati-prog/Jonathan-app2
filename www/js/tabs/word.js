import {
  escapeHtml,
  todayISO,
  toast,
  openModal
} from '../core/ui.js';

const MOODS = ['all', 'calm', 'focused', 'grateful', 'tired', 'anxious'];

// Original offline starter reflections & parables (you can add any custom EN/Telugu verses via + Add)
const STARTER_WORD_ITEMS = [
  {
    id: 'seed_v_1',
    type: 'verse',
    mood: 'calm',
    lang: 'en-IN',
    reference: 'Psalm 23:1–3 (Reflection)',
    title: 'Guided Beside Still Waters',
    body: 'When you walk with a steady Shepherd, you lack nothing essential. Pause for a breath, let your restless thoughts quiet down, and let your soul be restored before your next step.'
  },
  {
    id: 'seed_v_2',
    type: 'verse',
    mood: 'anxious',
    lang: 'en-IN',
    reference: 'Philippians 4:6–7 (Reflection)',
    title: 'Peace Beyond Worry',
    body: 'Trade anxious loops for quiet prayer and gratitude. Bring each burden honestly into the light, and allow a calm peace to guard both your heart and your mind.'
  },
  {
    id: 'seed_v_3',
    type: 'verse',
    mood: 'focused',
    lang: 'en-IN',
    reference: 'Joshua 1:9 (Reflection)',
    title: 'Strong and Courageous',
    body: 'Stand firm and keep your courage steady. Do not be intimidated by the size of the syllabus or the road ahead—walk forward knowing you are not walking alone.'
  },
  {
    id: 'seed_v_4',
    type: 'verse',
    mood: 'tired',
    lang: 'en-IN',
    reference: 'Matthew 11:28 (Reflection)',
    title: 'Rest for the Weary',
    body: 'Even strong runners need genuine rest. Set down the heavy pressure for a moment, breathe deeply, and let your strength renew without guilt.'
  },
  {
    id: 'seed_v_5',
    type: 'verse',
    mood: 'grateful',
    lang: 'en-IN',
    reference: 'Psalm 118:24 (Reflection)',
    title: 'The Gift of Today',
    body: 'Today itself is a fresh gift. Notice one small blessing right in front of you and step into the hours ahead with gladness.'
  },
  {
    id: 'seed_v_6',
    type: 'verse',
    mood: 'calm',
    lang: 'te-IN',
    reference: 'కీర్తన 23 (ఆలోచన)',
    title: 'ప్రశాంతమైన నడిపింపు',
    body: 'భయం లేకుండా ప్రశాంతంగా అడుగు వేయండి. కష్టమైన దారులలో కూడా మనకు సరైన దిశ మరియు మనశ్శాంతి లభిస్తాయి.'
  },
  {
    id: 'seed_s_1',
    type: 'story',
    mood: 'focused',
    lang: 'en-IN',
    reference: 'Original Parable · Patience',
    title: 'The Quiet Years of the Bamboo',
    body: 'A young farmer planted a bamboo seed and watered it every morning. For four straight seasons nothing broke the surface, while neighbors harvested corn and beans. The farmer almost gave up, until an elder reminded him that unseen roots were spreading wide underground. In the fifth spring, the shoot pierced the soil and rose taller than every tree around it in weeks. Daily discipline rarely looks dramatic while roots are forming—yet those quiet hours hold up everything that comes next.'
  },
  {
    id: 'seed_s_2',
    type: 'story',
    mood: 'anxious',
    lang: 'en-IN',
    reference: 'Original Parable · Clarity',
    title: 'The Lantern in the Fog',
    body: 'A traveler stood frozen at the edge of a mountain trail blanketed in thick mist. "How can I reach the summit when I cannot see the road?" he asked a guide. The guide handed him a small oil lantern that lit only ten paces ahead. "Walk those ten paces," the guide smiled. "When you arrive, the lantern will light the next ten." You do not need the whole year figured out tonight—only the single block right in front of you.'
  },
  {
    id: 'seed_s_3',
    type: 'story',
    mood: 'tired',
    lang: 'en-IN',
    reference: 'Original Parable · Renewal',
    title: 'The Woodcutter’s Pause',
    body: 'Two woodcutters entered a forest at dawn. The first swung nonstop without resting, determined to finish early, yet by afternoon each strike felt heavier and slower. The second sat quietly for ten minutes every hour. At sunset, the second woodcutter had stacked twice as much timber. Asked how, he replied, "While I was sitting, I was sharpening my axe." Honest rest is not lost time—it is what keeps your mind sharp.'
  }
];

let activeSubTab = localStorage.getItem('jonathan_word_subtab_v4') || 'verse';
let activeMood = 'all';
let speakingId = null;

export async function mount(container, ctx) {
  // Seed starter readings once
  const seeded = await ctx.db.getSetting('word_seeded_v4', false);
  if (!seeded) {
    for (const item of STARTER_WORD_ITEMS) {
      await ctx.db.put(ctx.STORES.WORD, item);
    }
    await ctx.db.setSetting('word_seeded_v4', true);
  }

  const render = async () => {
    const [items, todayCheckins] = await Promise.all([
      ctx.db.getAll(ctx.STORES.WORD),
      ctx.db.getByIndex(ctx.STORES.CHECKINS, 'date', todayISO())
    ]);

    const latestCheckin = todayCheckins.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;

    const filtered = items
      .filter((x) => x.type === activeSubTab)
      .filter((x) => activeMood === 'all' || x.mood === activeMood)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    container.innerHTML = `
      <div class="sub-tabs" role="tablist">
        <button class="sub-tab ${activeSubTab === 'verse' ? 'active' : ''}" data-sub="verse" type="button">Verses (${items.filter((x) => x.type === 'verse').length})</button>
        <button class="sub-tab ${activeSubTab === 'story' ? 'active' : ''}" data-sub="story" type="button">Stories (${items.filter((x) => x.type === 'story').length})</button>
      </div>

      <div class="card" style="padding:12px 14px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px;">
          <span style="font-size:0.82rem; font-weight:700; color:var(--navy-700);">Filter by Mood</span>
          <div style="display:flex; gap:6px;">
            ${latestCheckin ? `<button id="btn-match-checkin" class="btn btn-secondary btn-sm" type="button">Match Check-In (${escapeHtml(latestCheckin.mood)})</button>` : ''}
            <button id="btn-add-word" class="btn btn-primary btn-sm" type="button">+ Add</button>
          </div>
        </div>
        <div class="chip-row" style="margin-bottom:0;">
          ${MOODS.map((m) => `
            <button class="chip ${activeMood === m ? 'active' : ''}" data-mood="${m}" type="button">
              ${m === 'all' ? 'All' : m.charAt(0).toUpperCase() + m.slice(1)}
            </button>
          `).join('')}
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="card empty-state">
          No ${activeSubTab === 'verse' ? 'verses' : 'stories'} found for this mood. Tap <strong>+ Add</strong> to save your own.
        </div>
      ` : filtered.map((item) => `
        <article class="word-card" data-wid="${escapeHtml(item.id)}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div>
              <div class="word-card__ref">${escapeHtml(item.reference || (item.type === 'verse' ? 'Scripture' : 'Story'))}</div>
              <h3 class="word-card__title">${escapeHtml(item.title)}</h3>
            </div>
            <div style="display:flex; gap:4px; flex-shrink:0;">
              <span class="badge">${escapeHtml(item.mood || 'calm')}</span>
              <span class="badge badge--navy">${item.lang === 'te-IN' ? 'తెలుగు' : 'EN'}</span>
            </div>
          </div>
          <p class="word-card__body">${escapeHtml(item.body)}</p>
          <div style="display:flex; gap:6px; margin-top:12px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" data-act="speak" type="button">
              ${speakingId === item.id ? '⏹ Stop Audio' : '🔊 Read Aloud'}
            </button>
            <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
            <button class="btn btn-danger btn-sm" data-act="delete" type="button">✕</button>
          </div>
        </article>
      `).join('')}
    `;

    container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.sub;
        localStorage.setItem('jonathan_word_subtab_v4', activeSubTab);
        render();
      });
    });

    container.querySelectorAll('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMood = btn.dataset.mood;
        render();
      });
    });

    container.querySelector('#btn-match-checkin')?.addEventListener('click', () => {
      if (latestCheckin?.mood) {
        activeMood = latestCheckin.mood;
        toast(`Filtered for "${latestCheckin.mood}"`);
        render();
      }
    });

    container.querySelector('#btn-add-word').addEventListener('click', () => openWordModal());

    container.querySelectorAll('.word-card').forEach((card) => {
      const item = items.find((x) => x.id === card.dataset.wid);
      if (!item) return;

      card.querySelector('[data-act="speak"]').addEventListener('click', async () => {
        if (speakingId === item.id) {
          await ctx.nativeBridge.stopSpeaking();
          speakingId = null;
          render();
          return;
        }
        speakingId = item.id;
        render();
        const fallbackLang = await ctx.db.getSetting('voice_lang', 'en-IN');
        await ctx.nativeBridge.speak(`${item.title}. ${item.body}`, item.lang || fallbackLang);
        if (speakingId === item.id) {
          speakingId = null;
          render();
        }
      });

      card.querySelector('[data-act="edit"]').addEventListener('click', () => openWordModal(item));

      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.WORD, item.id);
        toast('Item deleted');
        render();
      });
    });
  };

  function openWordModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Reading' : 'Add Verse or Story'}</h3>
        <button id="wm-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="word-form">
        <div class="form-row form-group">
          <div>
            <label class="form-label">Type</label>
            <select id="wf-type" class="select">
              <option value="verse" ${(existing?.type || activeSubTab) === 'verse' ? 'selected' : ''}>Verse</option>
              <option value="story" ${(existing?.type || activeSubTab) === 'story' ? 'selected' : ''}>Story</option>
            </select>
          </div>
          <div>
            <label class="form-label">Mood Tag</label>
            <select id="wf-mood" class="select">
              ${MOODS.filter((m) => m !== 'all').map((m) => `
                <option value="${m}" ${existing?.mood === m ? 'selected' : ''}>${m.charAt(0).toUpperCase() + m.slice(1)}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-row form-group">
          <div>
            <label class="form-label">Reference / Author</label>
            <input id="wf-ref" class="input" type="text" value="${escapeHtml(existing?.reference || '')}" placeholder="e.g., Psalm 91:1" />
          </div>
          <div>
            <label class="form-label">Read-Aloud Language</label>
            <select id="wf-lang" class="select">
              <option value="en-IN" ${existing?.lang !== 'te-IN' ? 'selected' : ''}>English (en-IN)</option>
              <option value="te-IN" ${existing?.lang === 'te-IN' ? 'selected' : ''}>తెలుగు (te-IN)</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Title</label>
          <input id="wf-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="Short heading" required />
        </div>
        <div class="form-group">
          <label class="form-label">Text</label>
          <textarea id="wf-body" class="textarea" rows="5" placeholder="Paste or type your verse or story..." required>${escapeHtml(existing?.body || '')}</textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save to Word Library</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#wm-close').addEventListener('click', close);
        sheet.querySelector('#word-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const type = sheet.querySelector('#wf-type').value;
          await ctx.db.put(ctx.STORES.WORD, {
            ...(existing || {}),
            type,
            mood: sheet.querySelector('#wf-mood').value,
            reference: sheet.querySelector('#wf-ref').value.trim(),
            lang: sheet.querySelector('#wf-lang').value,
            title: sheet.querySelector('#wf-title').value.trim(),
            body: sheet.querySelector('#wf-body').value.trim()
          });
          activeSubTab = type;
          localStorage.setItem('jonathan_word_subtab_v4', activeSubTab);
          close();
          toast('Saved to Word library');
          render();
        });
      }
    });
  }

  await render();
  return () => {
    speakingId = null;
    ctx.nativeBridge.stopSpeaking();
  };
}
