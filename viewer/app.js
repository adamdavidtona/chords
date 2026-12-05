{
  const $ = (id) => document.getElementById(id);
  const SAMPLE_TITLE = 'Amazing Grace';
  const SAMPLE = [
    'Verse 1:',
    'G              G7          C        G',
    'Amazing grace, how sweet the sound',
    '                         D',
    'That saved a wretch like me',
    'G             G7        C        G',
    'I once was lost, but now am found',
    '         Em     D       G',
    'Was blind, but now I see',
    '',
    'Verse 2:',
    'G                 G7            C         G',
    '\'Twas grace that taught my heart to fear',
    '                         D',
    'And grace my fears relieved',
    'G              G7          C          G',
    'How precious did that grace appear',
    '        Em      D      G',
    'The hour I first believed'
  ].join('\n');

  const ls = {
    get(k, d) { try { const v = localStorage.getItem('halfstep.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('halfstep.' + k, JSON.stringify(v)); } catch (e) { } }
  };
  // Opened files are kept on this device so the song is still there next time
  const idb = {
    db: null,
    async open() {
      if (this.db) return this.db;
      this.db = await new Promise((ok, bad) => {
        const r = indexedDB.open('halfstep', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
      });
      return this.db;
    },
    async put(k, v) { try { const db = await this.open(); await new Promise((ok, bad) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => bad(t.error); }); } catch (e) { console.warn(e); } },
    async get(k) { try { const db = await this.open(); return await new Promise((ok) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); } catch (e) { return null; } }
  };

  const st = {
    doc: null, page: 0, view: null,
    offsets: {}, dirs: {},
    pref: ls.get('pref', 'auto'),
    zoom: ls.get('zoom', 1),
    textFs: ls.get('textFs', 0)
  };
  const saveState = () => { ls.set('state', { page: st.page, offsets: st.offsets, dirs: st.dirs }); ls.set('pref', st.pref); ls.set('zoom', st.zoom); ls.set('textFs', st.textFs); };
  const off = () => st.offsets[st.page] || 0;
  const spelling = () => st.pref === 'auto' ? ((st.dirs[st.page] || 1) > 0 ? 'sharp' : 'flat') : st.pref;

  let toastT;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3000);
  }
  function progress(text, frac) {
    $('progModal').classList.add('open');
    $('progText').textContent = text;
    $('progBar').style.width = Math.round((frac || 0) * 100) + '%';
  }
  const done = () => $('progModal').classList.remove('open');

  // ----- drawing -----
  let renderSeq = 0;
  async function showPage(flash) {
    const doc = st.doc; if (!doc) return;
    const seq = ++renderSeq;
    const stage = $('stage');
    const holder = document.createElement('div');
    holder.className = 'pagebox';
    holder.style.cssText = 'position:absolute;left:0;right:0;top:0;visibility:hidden';
    stage.appendChild(holder);
    let view;
    try {
      window.HS_TEXT_FS = st.textFs || 0;
      view = await doc.render(st.page, holder, doc.kind === 'text' ? 1 : st.zoom, progress);
    } catch (e) {
      console.error(e); holder.remove(); done();
      toast(e && e.message ? e.message : 'This page could not be shown.');
      return;
    }
    done();
    if (seq !== renderSeq) { holder.remove(); return; }
    Array.from(stage.children).forEach((c) => { if (c !== holder) c.remove(); });
    holder.style.cssText = '';
    st.view = view;
    applyChords(flash);
    updateChrome();
  }
  function applyChords(flash) {
    if (!st.view) return;
    st.view.apply(off(), spelling());
    if (flash) { const b = $('stage').firstElementChild; if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); } }
    updateKey();
  }
  function updateKey() {
    const v = st.view, n = off();
    const first = v && v.tokens.find((t) => CT.keyLabel(t, 0, 'sharp'));
    $('keyName').textContent = first ? CT.keyLabel(first, n, spelling()) : '–';
    $('keyOff').textContent = n === 0 ? (first ? 'Original key' : 'No chords here') : (n > 0 ? '+' : '−') + Math.abs(n) + ' · tap to reset';
  }
  function updateChrome() {
    const d = st.doc;
    $('title').textContent = d.title || 'Untitled song';
    $('sampleNote').hidden = !(d.kind === 'text' && d.text === SAMPLE);
    const many = d.pages > 1;
    $('pager').hidden = !many;
    $('pgNum').value = st.page + 1; $('pgNum').max = d.pages;
    $('pgTotal').textContent = d.pages;
    $('prev').disabled = st.page === 0; $('next').disabled = st.page >= d.pages - 1;
    const v = st.view;
    $('meta').textContent = v ? (v.tokens.length ? v.tokens.length + ' chord' + (v.tokens.length === 1 ? '' : 's') + (many ? ' on this page' : '') : (many ? 'No chords found on this page' : 'No chords found')) : '';
    $('editBtn').hidden = d.kind !== 'text';
    $('fit').setAttribute('aria-pressed', String(d.kind === 'text' ? !st.textFs : st.zoom === 1));
  }

  async function setDoc(doc, keepState) {
    st.doc = doc;
    if (!keepState) { st.page = 0; st.offsets = {}; st.dirs = {}; }
    st.page = Math.min(st.page, doc.pages - 1);
    saveState();
    window.scrollTo({ top: 0 });
    await showPage();
  }

  // ----- actions -----
  function step(d) {
    if (!st.view) return;
    let n = off() + d;
    if (n > 11) n -= 12;
    if (n < -11) n += 12;
    st.offsets[st.page] = n; st.dirs[st.page] = d;
    saveState(); applyChords(true);
  }
  function goPage(p) {
    if (!st.doc) return;
    p = Math.max(0, Math.min(st.doc.pages - 1, p));
    if (p === st.page) { $('pgNum').value = p + 1; return; }
    st.page = p; saveState();
    window.scrollTo({ top: 0 });
    showPage();
  }

  async function openFiles(files) {
    if (!files || !files.length) return;
    files = Array.from(files);
    progress('Opening ' + files[0].name, 0.02);
    try {
      const doc = await Docs.open(files, progress);
      await setDoc(doc);
      const n = st.view ? st.view.tokens.length : 0;
      toast((doc.pages > 1 ? doc.pages + ' pages. ' : '') + (n ? 'The arrows change the page you are looking at.' : 'No chords found on this page.'));
      idb.put('files', files);
      ls.set('kind', 'file');
    } catch (e) {
      console.error(e); done();
      toast(e && e.message ? e.message : 'That file could not be read.');
    } finally { $('file').value = ''; }
  }
  $('file').addEventListener('change', (e) => openFiles(e.target.files));
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop'); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drop'); openFiles(e.dataTransfer.files); });

  // ----- edit / paste (text songs) -----
  let editMode = 'edit';
  function openEdit(mode) {
    editMode = mode;
    $('editH').textContent = mode === 'paste' ? 'Paste a song' : 'Edit song';
    $('editTitle').value = mode === 'paste' ? '' : st.doc.title;
    $('editText').value = mode === 'paste' ? '' : st.doc.text;
    $('editModal').classList.add('open');
    setTimeout(() => $('editText').focus(), 50);
  }
  const closeEdit = () => $('editModal').classList.remove('open');
  $('pasteBtn').addEventListener('click', () => openEdit('paste'));
  $('editBtn').addEventListener('click', () => openEdit('edit'));
  $('editCancel').addEventListener('click', closeEdit);
  $('editModal').addEventListener('click', (e) => { if (e.target === $('editModal')) closeEdit(); });
  $('editSave').addEventListener('click', async () => {
    const text = $('editText').value.replace(/\r\n?/g, '\n').replace(/\t/g, '        ');
    if (!text.trim()) { toast('There is no text to save.'); return; }
    const title = $('editTitle').value.trim() || (editMode === 'paste' ? 'Pasted song' : st.doc.title);
    closeEdit();
    ls.set('kind', 'text'); ls.set('text', { title, text });
    await setDoc(Docs.openText(text, title), editMode !== 'paste');
  });

  // ----- controls -----
  $('up').addEventListener('click', () => step(1));
  $('down').addEventListener('click', () => step(-1));
  $('reset').addEventListener('click', () => { st.offsets[st.page] = 0; saveState(); applyChords(true); });
  $('prev').addEventListener('click', () => goPage(st.page - 1));
  $('next').addEventListener('click', () => goPage(st.page + 1));
  $('pgNum').addEventListener('change', () => goPage((parseInt($('pgNum').value, 10) || 1) - 1));
  $('pgNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('pgNum').blur(); } });
  const markPref = () => document.querySelectorAll('[data-pref]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.pref === st.pref)));
  document.querySelectorAll('[data-pref]').forEach((b) => b.addEventListener('click', () => { st.pref = b.dataset.pref; saveState(); markPref(); applyChords(); }));
  markPref();
  function zoomBy(f) {
    if (!st.doc) return;
    if (st.doc.kind === 'text') {
      const pre = document.querySelector('.textsong');
      const cur = pre ? parseFloat(getComputedStyle(pre).fontSize) : 16;
      st.textFs = f === 0 ? 0 : Math.max(10, Math.min(40, Math.round(cur + (f > 1 ? 1 : -1))));
    } else {
      st.zoom = f === 0 ? 1 : Math.max(0.5, Math.min(3, Math.round(st.zoom * f * 100) / 100));
    }
    saveState(); showPage();
  }
  $('smaller').addEventListener('click', () => zoomBy(1 / 1.25));
  $('bigger').addEventListener('click', () => zoomBy(1.25));
  $('fit').addEventListener('click', () => zoomBy(0));
  $('copy').addEventListener('click', async () => {
    const v = st.view; if (!v) return;
    const text = v.getText ? v.getText() : CT.transposeText(v.text || '', off(), spelling());
    try { await navigator.clipboard.writeText(text); toast('Copied this page\'s text with the new chords.'); }
    catch (e) { toast('Copying is not allowed here.'); }
  });
  document.addEventListener('keydown', (e) => {
    if ($('editModal').classList.contains('open')) { if (e.key === 'Escape') closeEdit(); return; }
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowUp' || e.key === '+') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowDown' || e.key === '-') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goPage(st.page + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goPage(st.page - 1); }
  });
  // Swipe left / right to change page
  let tx = null, ty = 0;
  $('stage').addEventListener('touchstart', (e) => { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } else tx = null; }, { passive: true });
  $('stage').addEventListener('touchend', (e) => {
    if (tx === null || !st.doc || st.doc.pages < 2 || st.zoom > 1) return;
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    tx = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) goPage(st.page + (dx < 0 ? 1 : -1));
  }, { passive: true });
  let lastW = 0, rT;
  const ro = new ResizeObserver(() => {
    const w = $('stage').clientWidth;
    if (!st.doc || Math.abs(w - lastW) < 20) return;
    lastW = w; clearTimeout(rT); rT = setTimeout(() => showPage(), 200);
  });
  ro.observe($('stage'));

  // ----- start: reopen the last song -----
  (async () => {
    lastW = $('stage').clientWidth;
    const saved = ls.get('state', null);
    const kind = ls.get('kind', null);
    try {
      if (kind === 'file') {
        const files = await idb.get('files');
        if (files && files.length) {
          const doc = await Docs.open(files, progress);
          if (saved) { st.page = saved.page || 0; st.offsets = saved.offsets || {}; st.dirs = saved.dirs || {}; }
          await setDoc(doc, true);
          return;
        }
      } else if (kind === 'text') {
        const t = ls.get('text', null);
        if (t) {
          if (saved) { st.offsets = saved.offsets || {}; st.dirs = saved.dirs || {}; }
          await setDoc(Docs.openText(t.text, t.title), true);
          return;
        }
      }
    } catch (e) { console.warn(e); done(); }
    await setDoc(Docs.openText(SAMPLE, SAMPLE_TITLE));
  })();
}
