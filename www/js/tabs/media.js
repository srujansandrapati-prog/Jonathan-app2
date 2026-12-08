import {
  escapeHtml,
  toast,
  openModal
} from '../core/ui.js';

let activeSubTab = localStorage.getItem('jonathan_media_subtab_v4') || 'audio';

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function mount(container, ctx) {
  let previewUrls = [];

  const revokePreviewUrls = () => {
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    previewUrls = [];
  };

  const trackUrl = (blob) => {
    const url = URL.createObjectURL(blob);
    previewUrls.push(url);
    return url;
  };

  const render = async () => {
    revokePreviewUrls();
    const allMedia = await ctx.db.getAll(ctx.STORES.MEDIA);
    allMedia.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const audioList = allMedia.filter((m) => m.type === 'audio');
    const photoList = allMedia.filter((m) => m.type === 'photo');
    const videoList = allMedia.filter((m) => m.type === 'video');
    const dockState = ctx.audioDock.getState();

    const acceptMap = {
      audio: 'audio/*',
      photo: 'image/*',
      video: 'video/*'
    };

    const labelMap = {
      audio: 'Import Songs / Study Music',
      photo: 'Import Photos',
      video: 'Import Videos'
    };

    container.innerHTML = `
      <div class="sub-tabs" role="tablist">
        <button class="sub-tab ${activeSubTab === 'audio' ? 'active' : ''}" data-sub="audio" type="button">Audio (${audioList.length})</button>
        <button class="sub-tab ${activeSubTab === 'photo' ? 'active' : ''}" data-sub="photo" type="button">Photos (${photoList.length})</button>
        <button class="sub-tab ${activeSubTab === 'video' ? 'active' : ''}" data-sub="video" type="button">Videos (${videoList.length})</button>
      </div>

      <div class="media-upload-box">
        <input id="media-file-input" type="file" accept="${acceptMap[activeSubTab]}" multiple class="hidden" />
        <div style="font-weight:700; color:var(--navy-900); margin-bottom:4px;">${labelMap[activeSubTab]}</div>
        <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:10px;">
          Stored privately offline inside IndexedDB on your device
        </div>
        <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
          <button id="btn-pick-media" class="btn btn-primary btn-sm" type="button">+ Choose Files</button>
          ${activeSubTab === 'audio' && audioList.length > 0 ? `<button id="btn-play-all-audio" class="btn btn-navy btn-sm" type="button">▶ Play All in Dock</button>` : ''}
        </div>
      </div>

      <div id="media-list-wrap"></div>
    `;

    container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.sub;
        localStorage.setItem('jonathan_media_subtab_v4', activeSubTab);
        render();
      });
    });

    const fileInput = container.querySelector('#media-file-input');
    container.querySelector('#btn-pick-media').addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      toast(`Saving ${files.length} file${files.length > 1 ? 's' : ''} offline...`);

      for (const file of files) {
        await ctx.db.put(ctx.STORES.MEDIA, {
          type: activeSubTab,
          title: file.name.replace(/\.[^/.]+$/, ''),
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
          blob: file
        });
      }
      fileInput.value = '';
      toast('Saved to Offline Media Vault');
      render();
    });

    container.querySelector('#btn-play-all-audio')?.addEventListener('click', () => {
      ctx.audioDock.loadQueue(audioList, 0, true);
      toast(`Playing ${audioList.length} track(s) in Audio Dock`);
      render();
    });

    const wrap = container.querySelector('#media-list-wrap');

    // ---------- AUDIO LIST ----------
    if (activeSubTab === 'audio') {
      if (!audioList.length) {
        wrap.innerHTML = `<div class="card empty-state">No audio tracks yet. Import MP3/WAV/M4A files to play them continuously across all tabs and inside Focus Mode.</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="slot-list">
          ${audioList.map((track, idx) => {
            const isCurrent = dockState.track?.id === track.id;
            return `
              <div class="media-row ${isCurrent ? 'is-playing' : ''}" data-mid="${escapeHtml(track.id)}" data-idx="${idx}">
                <div style="min-width:0; flex:1;">
                  <div style="font-weight:700; font-size:0.92rem; color:var(--navy-900); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${isCurrent && dockState.playing ? '♪ ' : ''}${escapeHtml(track.title)}
                  </div>
                  <div style="font-size:0.75rem; color:var(--text-muted);">${formatBytes(track.size)}</div>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                  <button class="btn btn-primary btn-sm" data-act="play" type="button">
                    ${isCurrent && dockState.playing ? 'Pause' : 'Play'}
                  </button>
                  <button class="btn btn-danger btn-sm" data-act="del" type="button">✕</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      wrap.querySelectorAll('.media-row').forEach((row) => {
        const idx = Number(row.dataset.idx);
        const item = audioList[idx];

        row.querySelector('[data-act="play"]').addEventListener('click', () => {
          const st = ctx.audioDock.getState();
          if (st.track?.id === item.id) {
            ctx.audioDock.toggle();
          } else {
            ctx.audioDock.loadQueue(audioList, idx, true);
          }
        });

        row.querySelector('[data-act="del"]').addEventListener('click', async () => {
          await ctx.db.remove(ctx.STORES.MEDIA, item.id);
          toast('Track removed');
          render();
        });
      });
      return;
    }

    // ---------- PHOTOS GRID ----------
    if (activeSubTab === 'photo') {
      if (!photoList.length) {
        wrap.innerHTML = `<div class="card empty-state">No photos saved yet. Import inspiring wallpapers, handwritten notes, or memories.</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="photo-grid">
          ${photoList.map((p) => {
            const url = p.blob ? trackUrl(p.blob) : '';
            return `
              <div class="photo-tile" data-pid="${escapeHtml(p.id)}">
                ${url ? `<img src="${url}" alt="${escapeHtml(p.title)}" loading="lazy" />` : ''}
                <div class="photo-tile__cap">${escapeHtml(p.title)}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      wrap.querySelectorAll('.photo-tile').forEach((tile) => {
        const item = photoList.find((p) => p.id === tile.dataset.pid);
        if (!item) return;

        tile.addEventListener('click', () => {
          const modalUrl = item.blob ? URL.createObjectURL(item.blob) : '';
          openModal(`
            <div class="card-header">
              <h3 class="card-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.title)}</h3>
              <button id="ph-close" class="btn btn-secondary btn-sm" type="button">✕</button>
            </div>
            ${modalUrl ? `<img src="${modalUrl}" alt="${escapeHtml(item.title)}" style="width:100%; max-height:60dvh; object-fit:contain; border-radius:10px; background:#0F1F3D;" />` : ''}
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
              <span style="font-size:0.78rem; color:var(--text-muted);">${formatBytes(item.size)}</span>
              <button id="ph-del" class="btn btn-danger btn-sm" type="button">Delete Photo</button>
            </div>
          `, {
            onMount(sheet, close) {
              const finish = () => {
                if (modalUrl) URL.revokeObjectURL(modalUrl);
                close();
              };
              sheet.querySelector('#ph-close').addEventListener('click', finish);
              sheet.querySelector('#ph-del').addEventListener('click', async () => {
                await ctx.db.remove(ctx.STORES.MEDIA, item.id);
                finish();
                toast('Photo deleted');
                render();
              });
            }
          });
        });
      });
      return;
    }

    // ---------- VIDEOS LIST ----------
    if (!videoList.length) {
      wrap.innerHTML = `<div class="card empty-state">No videos saved yet. Import short clips or lectures for offline viewing.</div>`;
      return;
    }

    wrap.innerHTML = `
      <div class="slot-list">
        ${videoList.map((v) => `
          <div class="media-row" data-vid="${escapeHtml(v.id)}">
            <div style="min-width:0; flex:1;">
              <div style="font-weight:700; font-size:0.92rem; color:var(--navy-900); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">🎬 ${escapeHtml(v.title)}</div>
              <div style="font-size:0.75rem; color:var(--text-muted);">${formatBytes(v.size)}</div>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button class="btn btn-primary btn-sm" data-act="watch" type="button">Watch</button>
              <button class="btn btn-danger btn-sm" data-act="del" type="button">✕</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    wrap.querySelectorAll('.media-row').forEach((row) => {
      const item = videoList.find((v) => v.id === row.dataset.vid);
      if (!item) return;

      row.querySelector('[data-act="watch"]').addEventListener('click', () => {
        const vUrl = item.blob ? URL.createObjectURL(item.blob) : '';
        openModal(`
          <div class="card-header">
            <h3 class="card-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.title)}</h3>
            <button id="vd-close" class="btn btn-secondary btn-sm" type="button">✕</button>
          </div>
          ${vUrl ? `<video src="${vUrl}" controls autoplay playsinline style="width:100%; max-height:60dvh; border-radius:10px; background:#000;"></video>` : ''}
        `, {
          onMount(sheet, close) {
            sheet.querySelector('#vd-close').addEventListener('click', () => {
              if (vUrl) URL.revokeObjectURL(vUrl);
              close();
            });
          }
        });
      });

      row.querySelector('[data-act="del"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.MEDIA, item.id);
        toast('Video deleted');
        render();
      });
    });
  };

  const unsubDock = ctx.audioDock.subscribe(() => {
    if (activeSubTab === 'audio') render();
  });

  await render();

  return () => {
    unsubDock();
    revokePreviewUrls();
  };
}
