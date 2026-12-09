{
  const APP_VERSION = '33';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  /* ---------- keys ---------- */
  const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SOL_SH = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  const SOL_FL = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  const LET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SOL = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
  const mod = (n) => ((n % 12) + 12) % 12;
  function parseKey(k) {
    k = (k || '').trim();
    let m = /^(do|re|mi|fa|sol|la|si)([#b♯♭]?)(m(?!aj)|min|-)?/i.exec(k);
    let idx, sol = false, minor;
    if (m) { idx = SOL[m[1].toLowerCase()]; sol = true; }
    else { m = /^([A-Ga-g])([#b♯♭]?)(m(?!aj)|min|-)?/.exec(k); if (!m) return null; idx = LET[m[1].toUpperCase()]; }
    if (m[2] === '#' || m[2] === '♯') idx++;
    if (m[2] === 'b' || m[2] === '♭') idx--;
    minor = !!m[3];
    return { idx: mod(idx), minor, sol, spell: /[b♭]/.test(m[2]) ? 'flat' : /[#♯]/.test(m[2]) ? 'sharp' : null };
  }
  // Flats for flat key signatures (F, Bb, Eb, Ab, Db, Gb and their relative minors), sharps otherwise
  const sigSpell = (idx, minor) => [5, 10, 3, 8, 1, 6].includes(mod(minor ? idx + 3 : idx)) ? 'flat' : 'sharp';
  const keyName = (idx, minor, spell, sol) => (sol ? (spell === 'flat' ? SOL_FL : SOL_SH) : (spell === 'flat' ? FL : SH))[mod(idx)] + (minor ? 'm' : '');
  const bestName = (idx, minor, sol) => keyName(idx, minor, sigSpell(idx, minor), sol);

  /* ---------- small UI helpers ---------- */
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
  function modal(build) {
    const host = $('modalHost');
    const wrap = el('div', 'modal'); const box = el('div', 'box');
    wrap.appendChild(box); host.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    build(box, close);
    return close;
  }
  function confirmBox(title, text, okLabel) {
    return new Promise((res) => {
      modal((box, close) => {
        box.appendChild(el('h3', '', title));
        box.appendChild(el('p', 'note', text));
        const acts = el('div', 'acts');
        const no = el('button', 'btn', 'Cancel'); const yes = el('button', 'btn go', okLabel || 'OK');
        no.onclick = () => { close(); res(false); }; yes.onclick = () => { close(); res(true); };
        acts.append(no, yes); box.appendChild(acts);
      });
    });
  }
  // Key grid. opts: {title, minor, sol, current, original, allowOriginal}
  function pickKey(opts) {
    return new Promise((res) => {
      modal((box, close) => {
        box.appendChild(el('h3', '', opts.title || 'Choose a key'));
        if (opts.help) box.appendChild(el('p', 'note', opts.help));
        let minor = !!opts.minor;
        if (opts.modeToggle) {
          const mt = el('div', 'chips');
          const mj = el('button', 'chip', 'Mayor (major)'), mn = el('button', 'chip', 'Menor (minor)');
          const paint = () => { mj.setAttribute('aria-pressed', String(!minor)); mn.setAttribute('aria-pressed', String(minor)); draw(); };
          mj.onclick = () => { minor = false; paint(); }; mn.onclick = () => { minor = true; paint(); };
          mt.append(mj, mn); box.appendChild(mt);
          setTimeout(paint, 0);
        }
        const grid = el('div', 'keys');
        const draw = () => {
          grid.textContent = '';
          for (let i = 0; i < 12; i++) {
            const b = el('button', '', bestName(i, minor, opts.sol));
            if (i === opts.current && (!opts.modeToggle || minor === !!opts.minor)) b.classList.add('cur');
            if (i === opts.original) b.classList.add('orig');
            b.onclick = () => { close(); res({ idx: i, minor }); };
            grid.appendChild(b);
          }
        };
        draw();
        box.appendChild(grid);
        const acts = el('div', 'acts');
        if (opts.allowOriginal) { const o = el('button', 'btn', 'Back to original key'); o.onclick = () => { close(); res({ original: true }); }; acts.appendChild(o); }
        const c = el('button', 'btn', 'Cancel'); c.onclick = () => { close(); res(null); };
        acts.appendChild(c); box.appendChild(acts);
      });
    });
  }

  /* ---------- storage: shared database, or this device when it is not available ---------- */
  const S = {
    mode: 'local', admin: true, db: null, songs: [], sets: [], mySets: [], listeners: [],
    emit() { this.listeners.forEach((f) => f()); },
    song(id) { return this.songs.find((s) => s.id === id); },
    set(id) { return this.sets.find((s) => s.id === id) || this.mySets.find((s) => s.id === id); },
    allSets() { return this.sets.concat(this.mySets); },
    canEditSet(st) { return !!st && (st.local || this.admin || (this.mode === 'fb' && st.owner === this.uid)); },
    unsubs: [], uid: null, profile: null, fb: null,
    async initFb() {
      this.mode = 'fb'; this.admin = false;
      let fb;
      try { fb = this.fb = await import('./fb.js'); fb.init(window.HS_FIREBASE_CONFIG); }
      catch (e) { console.error(e); showBanner('The app could not connect. Check your internet connection and reload.'); return; }
      fb.onAuth((u) => {
        this.unsubs.forEach((f) => f()); this.unsubs = [];
        this.songs = []; this.sets = []; this.profile = null; this.started = false;
        this.uid = u ? u.uid : null; this.email = u ? u.email : '';
        this.admin = false; applyAdmin(); this.emit();
        if (!u) { Auth.show(); return; }
        Auth.hide();
        this.unsubs.push(fb.myProfile(u.uid, (p, cached) => {
          if (!p && cached) return; // wait for the server before saying there is no access
          this.profile = p;
          if (!p) { Auth.noAccess(); return; }
          Auth.hide();
          this.admin = p.role === 'admin'; applyAdmin(); this.emit();
          if (this.started) return;
          this.started = true;
          const timer = setTimeout(() => showBanner('Songs can\'t be reached right now. Showing what is saved on this device.'), 10000);
          // (re)subscribe with a few retries: right after an account is created the server may not know it yet
          const watch = (start, tries) => {
            let un = start((e) => { console.warn(e); if (tries > 0 && this.uid === u.uid) setTimeout(() => { const i = this.unsubs.indexOf(un); if (i >= 0) this.unsubs.splice(i, 1); watch(start, tries - 1); }, 1500); });
            this.unsubs.push(un);
          };
          watch((onErr) => fb.watchSongs((rows, cached) => { if (!cached) { clearTimeout(timer); hideBanner(); } this.songs = rows; this.emit(); }, onErr), 5);
          watch((onErr) => fb.watchSets(u.uid, (rows) => { this.sets = rows; this.emit(); }, onErr), 5);
        }, (e) => { console.warn(e); Auth.noAccess(); }));
      });
    },
    async init() {
      if (window.HS_FIREBASE_CONFIG) return this.initFb();
      try { this.mySets = JSON.parse(localStorage.getItem('hs.mysets') || '[]').map((x) => Object.assign(x, { local: true })); } catch (e) { }
      let db = null, user = null;
      try {
        if (window.claude && window.claude.use) {
          [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        }
      } catch (e) { console.warn(e); }
      if (db) {
        this.mode = 'db'; this.db = db;
        try { const ce = user ? await user.canEdit() : null; this.admin = ce === null || ce === undefined ? true : !!ce; } catch (e) { this.admin = true; }
        let gotSongs = false;
        const timer = setTimeout(() => { if (!gotSongs) showBanner('The song database can\'t be reached yet. Check your connection.'); }, 10000);
        db.collection('songs').onSnapshot((snap) => {
          if (!snap.metadata.fromCache) { gotSongs = true; clearTimeout(timer); hideBanner(); }
          this.songs = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
          this.emit();
        }, (e) => { clearTimeout(timer); console.warn(e); showBanner('The song database is not available right now.'); });
        db.collection('setlists').onSnapshot((snap) => {
          this.sets = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
          this.emit();
        }, (e) => console.warn(e));
      } else {
        this.mode = 'local';
        try { this.songs = JSON.parse(localStorage.getItem('hs.songs') || '[]'); this.sets = JSON.parse(localStorage.getItem('hs.sets') || '[]'); } catch (e) { }
        showBanner('Sign in to Claude to use the shared song database. For now, songs are saved on this device only.');
        this.emit();
      }
    },
    persistLocal() { try { localStorage.setItem('hs.songs', JSON.stringify(this.songs)); localStorage.setItem('hs.sets', JSON.stringify(this.sets)); } catch (e) { toast('This device is out of space.'); } },
    async write(col, id, data, opts) {
      data = Object.assign({}, data, { updatedAt: new Date().toISOString() });
      if (this.mode === 'fb') {
        if (col === 'setlists') {
          const ex = id && this.set(id);
          data.owner = ex ? ex.owner : this.uid;
          data.ownerName = ex ? (ex.ownerName || '') : ((this.profile && this.profile.name) || '');
          data.shared = opts && 'shared' in opts ? !!opts.shared : ex ? !!ex.shared : this.admin;
        }
        try { return await this.fb.write(col, id, data); } catch (e) { this.fail(e); throw e; }
      }
      if (col === 'setlists' && this.mode === 'db' && ((opts && opts.local) || (id && this.mySets.some((x) => x.id === id)))) {
        if (!id) id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        const i = this.mySets.findIndex((x) => x.id === id);
        const row = Object.assign({ id, local: true }, data);
        if (i >= 0) this.mySets[i] = row; else this.mySets.push(row);
        try { localStorage.setItem('hs.mysets', JSON.stringify(this.mySets)); } catch (e) { toast('This device is out of space.'); }
        this.emit();
        return id;
      }
      if (this.mode === 'db') {
        try {
          const ref = id ? this.db.collection(col).doc(id) : this.db.collection(col).doc();
          await ref.set(data);
          return ref.id;
        } catch (e) { this.fail(e); throw e; }
      }
      const arr = col === 'songs' ? this.songs : this.sets;
      if (!id) id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const i = arr.findIndex((x) => x.id === id);
      const row = Object.assign({ id }, data);
      if (i >= 0) arr[i] = row; else arr.push(row);
      this.persistLocal(); this.emit();
      return id;
    },
    // write many existing documents: rows = [{id, data}]
    async writeMany(col, rows) {
      const now = new Date().toISOString();
      rows = rows.map((r) => ({ id: r.id, data: Object.assign({}, r.data, { updatedAt: now }) }));
      if (this.mode === 'fb') { try { await this.fb.setMany(col, rows); } catch (e) { this.fail(e); throw e; } return; }
      for (const r of rows) await this.write(col, r.id, r.data);
    },
    async remove(col, id) {
      const mi = col === 'setlists' ? this.mySets.findIndex((x) => x.id === id) : -1;
      if (this.mode === 'fb') { try { await this.fb.remove(col, id); } catch (e) { this.fail(e); throw e; } return; }
      if (mi >= 0) { this.mySets.splice(mi, 1); try { localStorage.setItem('hs.mysets', JSON.stringify(this.mySets)); } catch (e) { } this.emit(); return; }
      if (this.mode === 'db') { try { await this.db.collection(col).doc(id).delete(); } catch (e) { this.fail(e); throw e; } return; }
      const arr = col === 'songs' ? this.songs : this.sets;
      const i = arr.findIndex((x) => x.id === id); if (i >= 0) arr.splice(i, 1);
      this.persistLocal(); this.emit();
    },
    fail(e) {
      console.warn(e);
      if (e && e.code === 'permission-denied') { toast('You don\'t have permission to change that.'); return; }
      if (e && e.code === 'invalid_argument') { this.admin = false; applyAdmin(); toast('Only an admin can change songs and setlists.'); }
      else if (e && e.code === 'quota_exceeded') toast('The song database is full.');
      else toast('That change could not be saved. Try again.');
    }
  };
  const songData = (s) => ({ title: s.title, origKey: s.origKey, key: s.key || '', spell: s.spell || '', font: s.font || 'calibri', text: s.text, tags: Array.isArray(s.tags) ? s.tags : [], link: s.link || '', lyrics: typeof s.lyrics === 'string' ? s.lyrics : '', fmt: Array.isArray(s.fmt) ? s.fmt : [], lyricsFmt: Array.isArray(s.lyricsFmt) ? s.lyricsFmt : [] });
  const setData = (s) => ({ name: s.name, mode: s.mode || 'chords', items: s.items.map((i) => ({ id: i.id, key: i.key || '', spell: i.spell || '' })) });

  function showBanner(t) { $('banner').textContent = t; $('banner').hidden = false; }
  function hideBanner() { $('banner').hidden = true; }

  /* ---------- modes: Chords, or Song Leader (lyrics only). Same songs, separate setlists. ---------- */
  const APP = { mode: localStorage.getItem('hs.mode') === 'leader' ? 'leader' : 'chords' };
  const leader = () => APP.mode === 'leader';
  const setMode = (st) => st.mode || 'chords';
  function applyMode() {
    document.body.classList.toggle('leader', leader());
    $('modeChords').setAttribute('aria-pressed', String(!leader())); $('modeLeader').setAttribute('aria-pressed', String(leader()));
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = leader() ? '#0d1b3a' : '#6b1530';
    document.title = leader() ? 'Song Leader' : 'Half Step songs';
    $('brandName').textContent = leader() ? 'Song Leader' : 'Half Step';
  }
  function switchMode(m) {
    if (APP.mode === m) return;
    APP.mode = m; try { localStorage.setItem('hs.mode', m); } catch (e) { }
    if (lib.selecting) $('selDone').onclick();
    applyMode(); renderSongs(); renderSets(); renderPickTags(); $('pkList').textContent = ''; $('pkActs').hidden = true; $('pkInfo').textContent = '';
  }
  $('modeChords').onclick = () => switchMode('chords');
  $('modeLeader').onclick = () => switchMode('leader');

  /* ---------- tags and language ---------- */
  const TAGS = [['alabanza', 'Alabanza', 'Tipo'], ['adoracion', 'Adoración', 'Tipo'], ['himno', 'Himno', 'Tipo'], ['instrumental', 'Instrumental', 'Tipo'],
    ['corito', 'Corito', 'Ritmo'], ['balada', 'Balada', 'Ritmo'], ['vals', 'Vals', 'Ritmo'], ['ranchera', 'Ranchera', 'Ritmo'], ['corrido', 'Corrido', 'Ritmo'], ['huapango', 'Huapango', 'Ritmo'],
    ['cumbia', 'Cumbia', 'Ritmo'], ['merengue', 'Merengue', 'Ritmo'], ['salsa', 'Salsa', 'Ritmo'], ['bolero', 'Bolero', 'Ritmo'], ['marcha', 'Marcha', 'Ritmo'],
    ['country', 'Country', 'Ritmo'], ['gospel', 'Gospel', 'Ritmo'], ['swing', 'Swing', 'Ritmo'], ['pop', 'Pop', 'Ritmo'], ['rock', 'Rock', 'Ritmo']];
  // Mayor / Menor come from each song's original key automatically (no need to tag them)
  const AUTO = [['mayor', 'Mayor', 'Tonalidad (automática)'], ['menor', 'Menor', 'Tonalidad (automática)']];
  const tagName = (t) => (TAGS.concat(AUTO).find((x) => x[0] === t) || [t, t])[1];
  const modeTag = (s) => { const p = parseKey(s && s.origKey); return p ? (p.minor ? 'menor' : 'mayor') : ''; };
  const allTagsOf = (s) => tagsOf(s).concat(modeTag(s) ? [modeTag(s)] : []);
  const tagsOf = (s) => (Array.isArray(s && s.tags) ? s.tags : []);
  function chipGroup(host, selected, onChange, withAuto) {
    host.textContent = ''; host.style.alignItems = 'center';
    let grp = '';
    (withAuto ? TAGS.concat(AUTO) : TAGS).forEach(([id, name, g]) => {
      if (g !== grp) { grp = g; const h = el('div', 'taggrp', g); host.appendChild(h); }
      const b = el('button', 'chip', name); b.type = 'button'; b.setAttribute('aria-pressed', String(selected.has(id)));
      b.onclick = () => { selected.has(id) ? selected.delete(id) : selected.add(id); b.setAttribute('aria-pressed', String(selected.has(id))); if (onChange) onChange(); };
      host.appendChild(b);
    });
  }
  // Rough guess of the language of a song, for the switch button label
  function langOf(s) {
    const t = ' ' + (s.title + ' ' + lyricsOnly(s.text)).toLowerCase().replace(/[^a-záéíóúñü¿¡' ]+/g, ' ') + ' ';
    if (/[ñ¿¡áéíóú]/.test(t)) return 'ES';
    const es = (t.match(/ (que|el|la|los|las|mi|tu|de|y|en|con|por|es|señor|dios) /g) || []).length;
    const en = (t.match(/ (the|and|my|you|your|of|in|is|lord|god|to|i|me|will) /g) || []).length;
    return es > en ? 'ES' : 'EN';
  }
  const lyricsOnly = (text) => (text || '').split('\n').filter((l) => !CT.isChordLine(l)).join('\n');
  // Lyrics for Song Leader mode: chord lines removed, and the extra spaces that only lined up chords taken out
  function autoLyrics(text) {
    const out = [];
    lyricsOnly(text).split('\n').forEach((l) => {
      const t = l.replace(/[ \t\u00a0]{2,}/g, ' ').trim();
      if (!t && (!out.length || !out[out.length - 1])) return; // no leading or doubled blank lines
      out.push(t);
    });
    while (out.length && !out[out.length - 1]) out.pop();
    return out.join('\n');
  }
  const leaderFmt = (s) => (s && typeof s.lyrics === 'string' && s.lyrics.trim() && Array.isArray(s.lyricsFmt) ? s.lyricsFmt : []);
  const leaderText = (s) => (s && typeof s.lyrics === 'string' && s.lyrics.trim() ? s.lyrics : autoLyrics(s && s.text));
  // Pick one song from the library (for linking)
  function pickSong(title, exclude) {
    return new Promise((res) => {
      modal((box, close) => {
        box.appendChild(el('h3', '', title));
        const q = el('input', 'search'); q.type = 'search'; q.placeholder = 'Search songs'; box.appendChild(q);
        const ul = el('ul', 'list'); ul.style.maxHeight = '55vh'; ul.style.overflow = 'auto'; box.appendChild(ul);
        const draw = () => {
          ul.textContent = ''; const s0 = q.value.trim().toLowerCase();
          S.songs.filter((s) => s.id !== exclude && (!s0 || (s.title || '').toLowerCase().includes(s0) || (s.text || '').toLowerCase().includes(s0)))
            .sort((a, b) => (a.title || '').localeCompare(b.title || '')).slice(0, 200).forEach((s) => {
              const li = el('li'); const m = el('button', 'main'); m.appendChild(el('span', 't', s.title));
              const other = s.link && S.song(s.link);
              m.appendChild(el('span', 's', firstLyric(s.text).slice(0, 60) + (other ? ' · linked to ' + other.title : '')));
              m.onclick = () => { close(); res(s); }; li.appendChild(m); ul.appendChild(li);
            });
          if (!ul.children.length) ul.appendChild(el('li', 'empty', 'No songs found.'));
        };
        q.addEventListener('input', draw); draw(); setTimeout(() => q.focus(), 50);
        const a = el('div', 'acts'); const c = el('button', 'btn', 'Cancel'); c.onclick = () => { close(); res(null); }; a.appendChild(c); box.appendChild(a);
      });
    });
  }
  // Language versions keep the same tags: copy tags from each written row to its linked song
  function withPartners(rows) {
    const out = rows.slice();
    rows.forEach((r) => {
      const me = S.song(r.id); const pid = r.data.link !== undefined ? r.data.link : me && me.link; const p = pid && S.song(pid);
      if (!p || out.some((x) => x.id === p.id)) return;
      if (JSON.stringify(tagsOf(p)) === JSON.stringify(r.data.tags || [])) return;
      out.push({ id: p.id, data: Object.assign(songData(p), { tags: r.data.tags || [] }) });
    });
    return out;
  }
  // Link two songs as language versions of each other (b = null to unlink a). Old partners are unlinked.
  async function linkSongs(a, b) {
    const rows = [];
    const put = (s, link) => { const r = rows.find((x) => x.id === s.id); if (r) r.data.link = link; else rows.push({ id: s.id, data: Object.assign(songData(s), { link }) }); };
    if (a.link && S.song(a.link)) put(S.song(a.link), '');
    if (b && b.link && S.song(b.link)) put(S.song(b.link), '');
    put(a, b ? b.id : '');
    if (b) {
      put(b, a.id);
      const both = TAGS.map((x) => x[0]).filter((t) => tagsOf(a).includes(t) || tagsOf(b).includes(t)); // language versions share the same tags
      rows.find((x) => x.id === a.id).data.tags = both; rows.find((x) => x.id === b.id).data.tags = both;
    }
    await S.writeMany('songs', rows);
  }

  /* ---------- song renderer: chords locked to their original spot ---------- */
  const LABEL = /^\s*(intro|verse|verso|estrofa|coro|chorus|pre-?coro|pre-?chorus|puente|bridge|final|outro|interludio|interlude|tag|ending|instrumental|refr[aá]n)\b[^\n]{0,24}$/i;
  // Formatting runs: [{s, e, b, i, u, c}] = character offsets in the song text and the style for them
  function styleEl(x, st) {
    if (st.b) x.classList.add('fb'); if (st.i) x.style.fontStyle = 'italic';
    if (st.u) x.style.textDecoration = 'underline'; if (st.c) x.style.color = st.c;
  }
  function fmtText(host, line, off, runs) {
    const segs = runs.filter((r) => r.e > off && r.s < off + line.length);
    if (!segs.length) { host.textContent = line; return; }
    const cuts = new Set([0, line.length]);
    segs.forEach((r) => { cuts.add(Math.max(0, r.s - off)); cuts.add(Math.min(line.length, r.e - off)); });
    const pts = [...cuts].sort((a, b) => a - b);
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1]; if (a === b) continue;
      const st = {}; segs.forEach((r) => { if (r.s <= off + a && r.e >= off + b) Object.assign(st, r.b ? { b: 1 } : {}, r.i ? { i: 1 } : {}, r.u ? { u: 1 } : {}, r.c ? { c: r.c } : {}); });
      if (Object.keys(st).length) { const sp = el('span', null, line.slice(a, b)); styleEl(sp, st); host.appendChild(sp); }
      else host.appendChild(document.createTextNode(line.slice(a, b)));
    }
  }
  // Keep chords over the same letters when some lyrics are bold (bold letters are wider)
  function alignChords(pre, toBase, fromBase) {
    const pairs = [...pre.querySelectorAll('.cl')].filter((c) => c._ly && c._ly.textContent);
    if (!pairs.length) return;
    const chars = (ly) => { const out = []; const w = document.createTreeWalker(ly, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) for (let i = 0; i < t.length; i++) out.push([t, i]); return out; };
    const rect = (c) => { const r = document.createRange(); r.setStart(c[0], c[1]); r.setEnd(c[0], c[1] + 1); return r.getBoundingClientRect(); };
    pairs.forEach((c) => c.querySelectorAll('.ch').forEach((ch) => { ch.style.transform = ''; }));
    toBase();
    const marks = pairs.map((c) => { const cs = chars(c._ly); return [...c.querySelectorAll('.ch')].map((ch) => {
      const x = ch.getBoundingClientRect().left;
      for (let i = 0; i < cs.length; i++) { const b = rect(cs[i]); if (x < b.right || i === cs.length - 1) return { ch, cs, i, f: b.width ? Math.max(0, Math.min(1.5, (x - b.left) / b.width)) : 0, past: x >= b.right ? x - b.right : 0 }; }
      return null; }); });
    fromBase();
    const fs = parseFloat(getComputedStyle(pre).fontSize) || 16;
    marks.forEach((ms) => ms.forEach((m) => { if (!m) return; const b = rect(m.cs[m.i]); const tx = m.past ? b.right + m.past : b.left + m.f * b.width; const d = tx - m.ch.getBoundingClientRect().left; if (Math.abs(d) > 0.3) m.ch.style.transform = 'translateX(' + (d / fs).toFixed(3) + 'em)'; }));
  }
  function renderSong(pre, text, n, spell, font, plain, fmt) {
    pre.className = 'song f-' + (font || 'calibri') + (plain ? ' lyr' : '');
    pre.textContent = '';
    const runs = Array.isArray(fmt) ? fmt : [];
    const frag = document.createDocumentFragment();
    const chs = []; let prevEl = null; let off = 0;
    (text || '').split('\n').forEach((line, i) => {
      if (i) { if (!plain) frag.appendChild(document.createTextNode('\n')); off += 1; }
      const lo = off; off += line.length;
      if (plain) { // lyrics only: one block per line so each line can be aligned
        const isLab = LABEL.test(line) && !/[,.]\s*\S+\s+\S+\s+\S+/.test(line);
        const ln = el('span', (isLab ? 'lab' : 'ly') + ' ln');
        if (line) fmtText(ln, line, lo, runs); else ln.textContent = ' ';
        const r = runs.find((x) => x.a && x.e > lo && x.s < lo + line.length); ln.style.textAlign = r && r.a === 'l' ? 'left' : r && r.a === 'r' ? 'right' : 'center';
        frag.appendChild(ln); return;
      }
      if (!plain && CT.isChordLine(line)) {
        const cl = el('span', 'cl');
        const re = /\S+|\s+/g; let m;
        while ((m = re.exec(line))) {
          const tok = m[0];
          if (/\S/.test(tok) && CT.isChordToken(tok)) {
            const c = el('span', 'ch', tok); c.dataset.o = tok; cl.appendChild(c); chs.push(c);
            const r = runs.find((x) => x.s <= lo + m.index && x.e > lo + m.index); if (r) { if (r.c) c.style.color = r.c; if (r.u) c.style.textDecoration = 'underline'; }
          }
          else cl.appendChild(document.createTextNode(tok));
        }
        frag.appendChild(cl); prevEl = cl;
      } else if (LABEL.test(line) && !/[,.]\s*\S+\s+\S+\s+\S+/.test(line)) {
        const lb = el('span', 'lab'); fmtText(lb, line, lo, runs); prevEl = frag.appendChild(lb);
      } else { const ly = el('span', 'ly'); fmtText(ly, line, lo, runs); if (prevEl && prevEl.className === 'cl') prevEl._ly = ly; prevEl = frag.appendChild(ly); }
    });
    pre.appendChild(frag);
    // lock each chord to the width of the original chord name (in em, so it scales with the text size)
    const fs = parseFloat(getComputedStyle(pre).fontSize) || 16;
    const ws = chs.map((c) => c.getBoundingClientRect().width);
    chs.forEach((c, k) => { c.style.width = (ws[k] / fs) + 'em'; if (n) c.textContent = CT.transposeToken(c.dataset.o, n, spell); });
    if (runs.some((r) => r.b) && pre.isConnected) alignChords(pre, () => pre.classList.add('nob'), () => pre.classList.remove('nob'));
    return chs;
  }
  function fitSong(pre, zoom, max) {
    pre.style.fontSize = '20px';
    const cw = pre.clientWidth, sw = pre.scrollWidth;
    let fs = sw > cw ? 20 * cw / sw : Math.min(max || 22, 20 * cw / sw);
    fs = Math.max(10, Math.min(40, fs * (zoom || 1)));
    pre.style.fontSize = fs.toFixed(2) + 'px';
  }

  /* ---------- Songs page ---------- */
  const lib = { sel: new Set(), selecting: false };
  function filtered() {
    const q = $('q').value.trim().toLowerCase();
    const list = S.songs.slice().sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
    if (!q) return list;
    return list.filter((s) => (s.title || '').toLowerCase().includes(q) || (s.text || '').toLowerCase().includes(q) || tagsOf(s).some((t) => tagName(t).toLowerCase().includes(q)));
  }
  const firstLyric = (t) => ((t || '').split('\n').find((l) => l.trim() && !/^\s*\d+[.)]?\s*$/.test(l) && !CT.isChordLine(l) && !LABEL.test(l)) || '').trim();
  const curKeyOf = (s) => s.key || s.origKey || '';
  function renderSongs() {
    const list = filtered();
    const ul = $('songList'); ul.textContent = '';
    $('count').textContent = S.songs.length ? (list.length === S.songs.length ? S.songs.length + ' song' + (S.songs.length === 1 ? '' : 's') : list.length + ' of ' + S.songs.length + ' songs') : '';
    if (!list.length) {
      const li = el('li'); li.appendChild(el('div', 'empty', S.songs.length ? 'No songs match that search.' : (S.admin ? 'No songs yet. Tap + New song and paste one in.' : 'No songs yet.')));
      li.style.justifyContent = 'center'; ul.appendChild(li); return;
    }
    list.forEach((s, i) => {
      const li = el('li');
      if (lib.selecting) {
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = lib.sel.has(s.id); cb.setAttribute('aria-label', 'Select ' + (s.title || 'song'));
        cb.onchange = () => { cb.checked ? lib.sel.add(s.id) : lib.sel.delete(s.id); li.classList.toggle('on', cb.checked); updateSelbar(); };
        li.appendChild(cb); if (cb.checked) li.classList.add('on');
      }
      const main = el('button', 'main');
      const tt = el('span', 't', s.title || 'Untitled');
      tagsOf(s).concat(modeTag(s) === 'menor' ? ['menor'] : []).forEach((t) => tt.appendChild(el('span', 'tagl', tagName(t))));
      const lk = s.link && S.song(s.link);
      if (lk) { const x = el('span', 'tagl', '⇄ ' + langOf(lk)); x.title = 'Linked with ' + lk.title; tt.appendChild(x); }
      main.appendChild(tt);
      main.appendChild(el('span', 's', (leader() ? '' : 'Original ' + (s.origKey || '?') + (firstLyric(s.text) ? ' · ' : '')) + firstLyric(s.text).slice(0, 60)));
      main.onclick = () => {
        if (lib.selecting) { const cb = li.querySelector('input'); cb.checked = !cb.checked; cb.onchange(); return; }
        openPlayer(list.map((x) => ({ id: x.id })), i, { kind: 'song' });
      };
      li.appendChild(main);
      li.addEventListener('contextmenu', (e) => { e.preventDefault(); songMenu(s.id, e.clientX, e.clientY); });
      let lp = 0, lx = 0, ly = 0;
      li.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) return; lx = e.touches[0].clientX; ly = e.touches[0].clientY; lp = setTimeout(() => { lp = 0; li._lp = true; songMenu(s.id, lx, ly); }, 550); }, { passive: true });
      li.addEventListener('touchmove', (e) => { if (lp && (Math.abs(e.touches[0].clientX - lx) > 10 || Math.abs(e.touches[0].clientY - ly) > 10)) { clearTimeout(lp); lp = 0; } }, { passive: true });
      li.addEventListener('touchend', (e) => { if (lp) { clearTimeout(lp); lp = 0; } if (li._lp) { li._lp = false; e.preventDefault(); } });
      if (leader()) { ul.appendChild(li); return; }
      const kb = el('span', 'keyb', curKeyOf(s)); kb.style.display = 'inline-flex'; kb.style.alignItems = 'center'; kb.style.justifyContent = 'center';
      kb.title = s.key && s.key !== s.origKey ? 'Set to ' + s.key + ' (original ' + s.origKey + ')' : 'Original key';
      li.appendChild(kb);
      ul.appendChild(li);
    });
  }
  // Right-click (or long-press) a song: turn on selecting, tick it, and show the selection actions in a menu
  function songMenu(id, x, y) {
    if (!lib.selecting) { lib.selecting = true; lib.sel.clear(); $('selBtn').textContent = 'Cancel'; }
    lib.sel.add(id); renderSongs(); updateSelbar();
    const old = document.querySelector('.ctxmenu'); if (old) old.remove();
    const m = el('div', 'ctxmenu'); m.setAttribute('role', 'menu');
    m.appendChild(el('div', 'ctxh', lib.sel.size + ' selected'));
    [...$('selbar').querySelectorAll('button')].filter((b) => !b.hidden && b.id !== 'selDone' && getComputedStyle(b).display !== 'none').forEach((b) => {
      const it = el('button', 'ctxi' + (b.classList.contains('danger') ? ' danger' : ''), b.textContent); it.setAttribute('role', 'menuitem'); it.disabled = b.disabled;
      it.onclick = () => { m.remove(); b.click(); }; m.appendChild(it);
    });
    const done = el('button', 'ctxi', 'Clear selection'); done.onclick = () => { m.remove(); $('selDone').onclick(); }; m.appendChild(done);
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  }
  function updateSelbar() {
    $('selbar').hidden = !lib.selecting;
    $('selCount').textContent = lib.sel.size + ' selected';
    ['selKey', 'selOrig', 'selAdd', 'selDel', 'selTags'].forEach((id) => { $(id).disabled = !lib.sel.size; });
    $('selLink').disabled = !(lib.sel.size === 1 || lib.sel.size === 2);
    $('selLink').title = lib.sel.size > 2 ? 'Select one song, or the two songs to link' : 'Link as language versions';
  }
  $('q').addEventListener('input', renderSongs);
  $('selBtn').onclick = () => { lib.selecting = !lib.selecting; lib.sel.clear(); $('selBtn').textContent = lib.selecting ? 'Cancel' : 'Select'; renderSongs(); updateSelbar(); };
  $('selDone').onclick = () => { lib.selecting = false; lib.sel.clear(); $('selBtn').textContent = 'Select'; renderSongs(); updateSelbar(); };

  // Set one key for many songs
  async function setKeyFor(rows, apply) {
    const r = await pickKey({ title: 'Set key for ' + rows.length + ' song' + (rows.length === 1 ? '' : 's'), help: 'Each song is moved to this key from its original key. Minor songs go to the minor of the same note.', minor: false, sol: false, allowOriginal: true });
    if (!r) return;
    for (const row of rows) await apply(row, r);
    toast(r.original ? 'Back to original keys.' : 'Done. ' + rows.length + ' song' + (rows.length === 1 ? ' is' : 's are') + ' now in ' + bestName(r.idx, false, false) + '.');
  }
  function keyFields(song, r) {
    if (r.original) return { key: '', spell: '' };
    const o = parseKey(song.origKey) || { minor: false, sol: false };
    const spell = sigSpell(r.idx, o.minor);
    return { key: keyName(r.idx, o.minor, spell, o.sol), spell };
  }
  $('selKey').onclick = async () => {
    const rows = [...lib.sel].map((id) => S.song(id)).filter(Boolean);
    const r = await pickKey({ title: 'Set key for ' + rows.length + ' song' + (rows.length === 1 ? '' : 's'), help: 'Each song is moved to this key from its original key. Minor songs go to the minor of the same note.', minor: false, sol: false, allowOriginal: true });
    if (!r) return;
    await S.writeMany('songs', rows.map((s) => ({ id: s.id, data: Object.assign(songData(s), keyFields(s, r)) })));
    toast(r.original ? 'Back to original keys.' : 'Done. ' + rows.length + ' song' + (rows.length === 1 ? ' is' : 's are') + ' now in ' + bestName(r.idx, false, false) + '.');
  };
  $('selTags').onclick = () => {
    const rows = [...lib.sel].map((id) => S.song(id)).filter(Boolean);
    // each tag: 'all' (every selected song has it), 'some', or 'none'. Tap to switch; 'some' is left alone unless tapped.
    const state = {};
    TAGS.forEach(([id]) => { const n = rows.filter((s) => tagsOf(s).includes(id)).length; state[id] = n === 0 ? 'none' : n === rows.length ? 'all' : 'some'; });
    const start = Object.assign({}, state);
    modal((box, close) => {
      box.appendChild(el('h3', '', 'Tags for ' + (rows.length === 1 ? rows[0].title : rows.length + ' songs')));
      box.appendChild(el('p', 'note', rows.length === 1 ? 'Highlighted tags are on this song. Tap to add or remove.' : 'Highlighted tags are on all selected songs; dashed ones are on some of them. Tap to add to all or remove from all.'));
      const host = el('div', 'chips'); host.style.alignItems = 'center'; box.appendChild(host);
      let grp = '';
      TAGS.forEach(([id, name, g]) => {
        if (g !== grp) { grp = g; host.appendChild(el('div', 'taggrp', g)); }
        const b = el('button', 'chip', name); b.type = 'button';
        const paint = () => { b.setAttribute('aria-pressed', String(state[id] === 'all')); b.classList.toggle('some', state[id] === 'some'); };
        b.onclick = () => { state[id] = state[id] === 'all' ? 'none' : 'all'; paint(); };
        paint(); host.appendChild(b);
      });
      const acts = el('div', 'acts');
      const c = el('button', 'btn', 'Cancel'); c.onclick = close;
      const ok = el('button', 'btn go', 'Save');
      ok.onclick = async () => {
        close();
        const changed = TAGS.map((x) => x[0]).filter((t) => state[t] !== start[t]);
        if (!changed.length) return;
        await S.writeMany('songs', withPartners(rows.map((s) => {
          const t = new Set(tagsOf(s));
          changed.forEach((x) => (state[x] === 'all' ? t.add(x) : t.delete(x)));
          return { id: s.id, data: Object.assign(songData(s), { tags: TAGS.map((x) => x[0]).filter((x) => t.has(x)) }) };
        })));
        toast('Tags saved for ' + rows.length + ' song' + (rows.length === 1 ? '.' : 's.'));
      };
      acts.append(c, ok); box.appendChild(acts);
    });
  };
  // Fix the original key (major or minor) of the selected songs
  $('selOrig').onclick = async () => {
    const rows = [...lib.sel].map((id) => S.song(id)).filter(Boolean); if (!rows.length) return;
    const p0 = parseKey(rows[0].origKey) || { idx: 0, minor: false };
    const r = await pickKey({ title: 'Original key' + (rows.length === 1 ? ' of ' + rows[0].title : ' for ' + rows.length + ' songs'), help: 'Use this when the original key is wrong, for example Em that should be G. Songs set to play in another key go back to the original.', minor: p0.minor, current: p0.idx, modeToggle: true });
    if (!r) return;
    const origKey = bestName(r.idx, r.minor, false);
    await S.writeMany('songs', rows.map((s) => ({ id: s.id, data: Object.assign(songData(s), { origKey, key: '', spell: '' }) })));
    toast('Original key set to ' + origKey + '.');
  };
  // Link + : two selected songs are linked to each other; with one selected, pick its other language version
  $('selLink').onclick = async () => {
    const rows = [...lib.sel].map((id) => S.song(id)).filter(Boolean);
    let a = rows[0], b = rows[1];
    if (!a) return;
    if (!b) { b = await pickSong('Other language version of ' + a.title, a.id); if (!b) return; }
    else if (!(await confirmBox('Link these two songs?', a.title + ' and ' + b.title + ' become language versions of each other. Inside either song, a button switches to the other.', 'Link'))) return;
    await linkSongs(a, b);
    toast('Linked ' + a.title + ' with ' + b.title + '.');
    $('selDone').onclick();
  };
  $('selDel').onclick = async () => {
    const n = lib.sel.size;
    if (!(await confirmBox('Delete ' + n + ' song' + (n === 1 ? '' : 's') + '?', 'They are removed from the database and from every setlist. This can\'t be undone.', 'Delete'))) return;
    for (const id of [...lib.sel]) await S.remove('songs', id);
    for (const st of S.allSets()) { const items = st.items.filter((i) => !lib.sel.has(i.id)); if (items.length !== st.items.length) await S.write('setlists', st.id, setData(Object.assign({}, st, { items }))); }
    lib.sel.clear(); updateSelbar(); renderSongs();
  };
  $('selAdd').onclick = () => {
    const ids = [...lib.sel];
    modal((box, close) => {
      box.appendChild(el('h3', '', 'Add ' + ids.length + ' song' + (ids.length === 1 ? '' : 's') + ' to…'));
      const ul = el('ul', 'list');
      const add = async (st) => {
        close();
        const items = (st ? st.items.slice() : []).concat(ids.filter((id) => !st || !st.items.some((i) => i.id === id)).map((id) => ({ id })));
        const name = st ? st.name : 'New setlist';
        const id = await S.write('setlists', st ? st.id : null, setData({ name, items, mode: st ? setMode(st) : APP.mode }), { local: !st && !S.admin });
        toast('Added to ' + name + '.');
        if (!st) openSetEditor(id);
      };
      S.allSets().filter((st) => S.canEditSet(st) && setMode(st) === APP.mode).forEach((st) => { const li = el('li'); const b = el('button', 'main'); b.appendChild(el('span', 't', st.name || 'Setlist')); b.appendChild(el('span', 's', st.items.length + ' songs')); b.onclick = () => add(st); li.appendChild(b); ul.appendChild(li); });
      const li = el('li'); const b = el('button', 'main'); b.appendChild(el('span', 't', '+ New setlist')); b.onclick = () => add(null); li.appendChild(b); ul.appendChild(li);
      box.appendChild(ul);
      const c = el('button', 'btn', 'Cancel'); c.onclick = close; const a = el('div', 'acts'); a.appendChild(c); box.appendChild(a);
    });
  };

  /* ---------- editor ---------- */
  const ed = { id: null, keyTouched: false, tags: new Set(), link: '' };
  function drawEdLink() {
    const o = ed.link && S.song(ed.link);
    $('edLink').textContent = o ? o.title : 'Choose song…';
    $('edUnlink').hidden = !o;
  }
  $('edLink').onclick = async () => { const s = await pickSong('Other language version', ed.id); if (s) { ed.link = s.id; drawEdLink(); } };
  $('edUnlink').onclick = () => { ed.link = ''; drawEdLink(); };
  (function fillKeys() {
    const sel = $('edKey');
    sel.appendChild(new Option('Choose…', ''));
    const g1 = document.createElement('optgroup'); g1.label = 'Major';
    const g2 = document.createElement('optgroup'); g2.label = 'Minor';
    ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'].forEach((k) => { g1.appendChild(new Option(k, k)); g2.appendChild(new Option(k + 'm', k + 'm')); });
    sel.append(g1, g2);
  })();
  function openEditor(id) {
    const s = id ? S.song(id) : null;
    ed.id = id || null; ed.keyTouched = !!s;
    ed.lyr = !!(s && leader()); ed.lyrReset = false; // in Song Leader mode, the pencil edits that mode's own lyrics only
    document.querySelectorAll('.edChordOnly').forEach((x) => { x.hidden = ed.lyr; });
    document.querySelectorAll('.edLyrOnly').forEach((x) => { x.hidden = !ed.lyr; });
    $('edH').textContent = ed.lyr ? 'Edit Song Leader lyrics' : s ? 'Edit song' : 'New song';
    $('edTitle').value = s ? s.title : '';
    $('edText').value = s ? (ed.lyr ? leaderText(s) : s.text) : '';
    $('edTextLabel').firstChild.textContent = ed.lyr ? 'Lyrics (Song Leader mode only)' : 'Paste the song';
    edFmtInit(s ? (ed.lyr ? leaderFmt(s) : s.fmt) : []);
    $('edFont').value = s ? (s.font || 'calibri') : (localStorage.getItem('hs.font') || 'calibri');
    const k = s ? s.origKey : '';
    if (k && ![...$('edKey').options].some((o) => o.value === k)) $('edKey').appendChild(new Option(k, k));
    $('edKey').value = k;
    $('edDel').hidden = !s;
    ed.tags = new Set(tagsOf(s)); chipGroup($('edTags'), ed.tags);
    ed.link = (s && s.link && S.song(s.link)) ? s.link : ''; drawEdLink();
    $('vEdit').hidden = false;
    edPreview();
    setTimeout(() => (s ? $('edText') : $('edTitle')).focus(), 50);
  }
  // per-character formatting while editing; saved as runs
  const runsToChars = (runs, len) => { const a = new Array(len).fill(null); (runs || []).forEach((r) => { for (let i = Math.max(0, r.s); i < Math.min(len, r.e); i++) a[i] = Object.assign({}, a[i] || {}, r.b ? { b: 1 } : {}, r.i ? { i: 1 } : {}, r.u ? { u: 1 } : {}, r.c ? { c: r.c } : {}, r.a ? { a: r.a } : {}); }); return a; };
  const key = (o) => (o ? (o.b ? 'b' : '') + (o.i ? 'i' : '') + (o.u ? 'u' : '') + (o.c || '') + (o.a ? '|' + o.a : '') : '');
  const charsToRuns = (a) => { const out = []; let i = 0; while (i < a.length) { if (!key(a[i])) { i++; continue; } let j = i; while (j < a.length && key(a[j]) === key(a[i])) j++; out.push(Object.assign({ s: i, e: j }, a[i])); i = j; } return out; };
  function edFmtInit(runs) { ed.text0 = $('edText').value; ed.chars = runsToChars(runs, ed.text0.length); }
  function edFmtSync() { // keep formatting attached to the right letters after typing or pasting
    const t = $('edText').value, o = ed.text0 || ''; if (t === o) return;
    let p = 0; while (p < t.length && p < o.length && t[p] === o[p]) p++;
    let q = 0; while (q < t.length - p && q < o.length - p && t[t.length - 1 - q] === o[o.length - 1 - q]) q++;
    ed.chars = ed.chars.slice(0, p).concat(new Array(t.length - p - q).fill(null), ed.chars.slice(o.length - q));
    ed.text0 = t;
  }
  function edFmt(op, val) {
    const ta = $('edText'); edFmtSync();
    const a = ta.selectionStart, b = ta.selectionEnd;
    if (op === 'a') { // align whole lines touched by the cursor or selection
      const v = ta.value; const ls = v.lastIndexOf('\n', a - 1) + 1; let le = v.indexOf('\n', b > a && v[b - 1] === '\n' ? b - 1 : b); if (le < 0) le = v.length;
      if (ls === le) { toast('Put the cursor on a line with words first.'); return; }
      for (let i = ls; i < le; i++) { const c = Object.assign({}, ed.chars[i] || {}); if (val && val !== 'c') c.a = val; else delete c.a; ed.chars[i] = key(c) ? c : null; }
      ta.focus(); ta.setSelectionRange(a, b); edPreview(); return;
    }
    if (op !== 'clearall' && a === b) { toast('Select some text first, then tap the button.'); return; }
    const rng = op === 'clearall' ? [0, ed.chars.length] : [a, b];
    const has = (k) => { for (let i = rng[0]; i < rng[1]; i++) { if (/\s/.test(ta.value[i])) continue; if (!(ed.chars[i] && ed.chars[i][k])) return false; } return true; };
    const on = op === 'b' || op === 'i' || op === 'u' ? !has(op) : true;
    for (let i = rng[0]; i < rng[1]; i++) {
      const c = Object.assign({}, ed.chars[i] || {});
      if (op === 'clear' || op === 'clearall') { ed.chars[i] = null; continue; }
      if (op === 'c') { if (val) c.c = val; else delete c.c; } else if (on) c[op] = 1; else delete c[op];
      ed.chars[i] = key(c) ? c : null;
    }
    ta.focus(); ta.setSelectionRange(a, b); edPreview();
  }
  { const ta = $('edText'); let sel = [0, 0]; const keep = () => { sel = [ta.selectionStart, ta.selectionEnd]; };
    ['select', 'keyup', 'mouseup', 'touchend', 'input'].forEach((ev) => ta.addEventListener(ev, keep));
    $('edColor').addEventListener('input', (e) => { ta.setSelectionRange(sel[0], sel[1]); edFmt('c', e.target.value); });
    $('edColor').addEventListener('change', () => { ta.focus(); ta.setSelectionRange(sel[0], sel[1]); }); }
  document.querySelectorAll('#edBar [data-f]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => edFmt(b.dataset.f, b.dataset.v); });
  function edPreview() {
    $('edText').className = 'paste f-' + $('edFont').value;
    const pre = $('edPrev');
    renderSong(pre, $('edText').value.replace(/\r\n?/g, '\n').replace(/ /g, ' '), 0, 'sharp', $('edFont').value, ed.lyr, (edFmtSync(), charsToRuns(ed.chars || [])));
    fitSong(pre, 1);
    if (!ed.keyTouched && !ed.lyr) {
      const first = CT.keyLabel($('edText').value, 0, 'sharp');
      if (first) { const p = parseKey(first); const name = keyName(p.idx, p.minor, p.spell || sigSpell(p.idx, p.minor), false); if ([...$('edKey').options].some((o) => o.value === name)) $('edKey').value = name; }
    }
  }
  let prevT;
  $('edText').addEventListener('input', () => { clearTimeout(prevT); prevT = setTimeout(edPreview, 150); });
  $('edFont').addEventListener('change', () => { localStorage.setItem('hs.font', $('edFont').value); edPreview(); });
  $('edKey').addEventListener('change', () => { ed.keyTouched = true; });
  $('edBack').onclick = () => { $('vEdit').hidden = true; };
  $('edLyrReset').onclick = () => { const s = S.song(ed.id); if (!s) return; $('edText').value = autoLyrics(s.text); ed.lyrReset = true; edFmtInit([]); edPreview(); toast('Back to the automatic lyrics. Tap Save to keep it.'); };
  $('edSave').onclick = async () => {
    const title = $('edTitle').value.trim();
    if (ed.lyr) {
      const old = S.song(ed.id); if (!old) return;
      if (!title) { toast('Give the song a title.'); $('edTitle').focus(); return; }
      let lyrics = $('edText').value.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
      edFmtSync(); const lfmt = charsToRuns(ed.chars);
      if (!lfmt.length && (ed.lyrReset || lyrics.trim() === autoLyrics(old.text).trim())) lyrics = ''; // same as automatic: keep following the chords version
      ed.lyrReset = false;
      const data = Object.assign(songData(old), { title, lyrics, lyricsFmt: lyrics ? lfmt : [], tags: TAGS.map((x) => x[0]).filter((x) => ed.tags.has(x)) });
      $('edSave').disabled = true;
      try {
        await S.write('songs', ed.id, data);
        if ((old.link || '') === ed.link) { const extra = withPartners([{ id: ed.id, data }]).slice(1); if (extra.length) await S.writeMany('songs', extra); }
        if ((old.link || '') !== ed.link) await linkSongs(Object.assign({}, old, data, { id: ed.id }), ed.link ? S.song(ed.link) : null);
        $('vEdit').hidden = true; toast('Saved. The chords version is unchanged.');
      } catch (e) { } finally { $('edSave').disabled = false; }
      return;
    }
    const text = $('edText').value.replace(/\r\n?/g, '\n').replace(/ /g, ' ');
    const origKey = $('edKey').value;
    if (!title) { toast('Give the song a title.'); $('edTitle').focus(); return; }
    if (!text.trim()) { toast('Paste the song first.'); $('edText').focus(); return; }
    if (!origKey) { toast('Choose the song\'s original key.'); $('edKey').focus(); return; }
    const old = ed.id ? S.song(ed.id) : null;
    edFmtSync();
    const data = { title, origKey, text, fmt: charsToRuns(ed.chars), lyrics: old ? old.lyrics || '' : '', lyricsFmt: old ? old.lyricsFmt || [] : [], font: $('edFont').value, key: old ? old.key || '' : '', spell: old ? old.spell || '' : '', tags: TAGS.map((x) => x[0]).filter((x) => ed.tags.has(x)), link: old ? old.link || '' : '' };
    if (old && old.origKey !== origKey) { data.key = ''; data.spell = ''; }
    $('edSave').disabled = true;
    try {
      const id = await S.write('songs', ed.id, data);
      const me = S.song(id) || Object.assign({ id }, data);
      if ((me.link || '') === ed.link) { const extra = withPartners([{ id, data: Object.assign({}, data, { link: ed.link }) }]).slice(1); if (extra.length) await S.writeMany('songs', extra); }
      if ((me.link || '') !== ed.link) await linkSongs(Object.assign({}, me, data, { id }), ed.link ? S.song(ed.link) : null);
      $('vEdit').hidden = true;
      toast('Saved.');
      if (player.open) { const e = player.list[player.idx]; if (e && e.id === id) showSong(true); }
    } catch (e) { } finally { $('edSave').disabled = false; }
  };
  $('edDel').onclick = async () => {
    if (!(await confirmBox('Delete this song?', 'It is removed from the database and from every setlist. This can\'t be undone.', 'Delete'))) return;
    const id = ed.id;
    const partner = S.songs.find((x) => x.link === id);
    await S.remove('songs', id);
    if (partner) await S.write('songs', partner.id, Object.assign(songData(partner), { link: '' }));
    for (const st of S.allSets()) if (st.items.some((i) => i.id === id)) await S.write('setlists', st.id, setData(Object.assign({}, st, { items: st.items.filter((i) => i.id !== id) })));
    $('vEdit').hidden = true;
    if (player.open) closePlayer();
  };
  $('newBtn').onclick = () => openEditor(null);

  /* ---------- backup: download every song (and setlist) as one file; Import can read it back ---------- */
  $('bakBtn').onclick = () => {
    const songs = S.songs.slice().sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }))
      .map((s) => ({ title: s.title || '', origKey: s.origKey || '', key: s.key || '', spell: s.spell || '', font: s.font || '', tags: tagsOf(s), lyrics: s.lyrics || '', fmt: s.fmt || [], lyricsFmt: s.lyricsFmt || [], linkTitle: (S.song(s.link) || {}).title || '', text: s.text || '' }));
    const byId = new Map(S.songs.map((s) => [s.id, s.title]));
    const setlists = S.allSets().map((st) => ({ name: st.name || '', mode: setMode(st), shared: !!st.shared, owner: st.ownerName || '', songs: (st.items || []).map((i) => ({ title: byId.get(i.id) || '(deleted song)', key: i.key || '' })) }));
    const data = { app: 'Half Step', exportedAt: new Date().toISOString(), count: songs.length, songs, setlists };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'songs-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Backup of ' + songs.length + ' songs downloaded.');
  };

  /* ---------- import many songs from a file (admin) ---------- */
  $('impBtn').onclick = () => { $('impFile').value = ''; $('impFile').click(); };
  $('impFile').onchange = async () => {
    const f = $('impFile').files[0]; if (!f) return;
    let rows;
    try { rows = JSON.parse(await f.text()); if (!Array.isArray(rows)) rows = rows.songs; } catch (e) { rows = null; }
    if (!Array.isArray(rows)) { toast('That file isn\'t a song import file.'); return; }
    rows = rows.filter((r) => r && typeof r.title === 'string' && typeof r.text === 'string' && r.title.trim() && r.text.trim())
      .map((r) => ({ title: r.title.trim(), origKey: parseKey(r.origKey || '') ? r.origKey.trim() : 'C', text: r.text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' '), font: r.font || 'arial', key: r.key || '', spell: r.spell || '', tags: Array.isArray(r.tags) ? r.tags.filter((t) => TAGS.some((x) => x[0] === t)) : [], link: '', lyrics: typeof r.lyrics === 'string' ? r.lyrics : '', fmt: Array.isArray(r.fmt) ? r.fmt : [], lyricsFmt: Array.isArray(r.lyricsFmt) ? r.lyricsFmt : [], linkTitle: r.linkTitle || '' }));
    if (!rows.length) { toast('No songs found in that file.'); return; }
    const have = new Set(S.songs.map((s) => (s.title || '').trim().toLowerCase()));
    const fresh = rows.filter((r) => !have.has(r.title.toLowerCase()));
    const skip = rows.length - fresh.length;
    if (!fresh.length) { toast('All ' + rows.length + ' songs are already in the library.'); return; }
    const msg = (skip ? skip + ' song' + (skip === 1 ? ' has' : 's have') + ' a title that is already in the library and will be skipped. ' : '') + 'You can edit or delete any song afterwards.';
    if (!(await confirmBox('Import ' + fresh.length + ' song' + (fresh.length === 1 ? '' : 's') + '?', msg, 'Import'))) return;
    $('impBtn').disabled = true;
    try {
      const now = new Date().toISOString();
      const strip = (r) => { const o = Object.assign({}, r); delete o.linkTitle; return o; };
      if (S.mode === 'fb') await S.fb.writeMany('songs', fresh.map((r) => Object.assign({ updatedAt: now }, strip(r))), (n) => toast('Importing… ' + n + ' of ' + fresh.length));
      else for (let i = 0; i < fresh.length; i++) { await S.write('songs', null, strip(fresh[i])); if (i % 20 === 19) toast('Importing… ' + (i + 1) + ' of ' + fresh.length); }
      // restore language links saved in a backup (by title)
      const pairs = fresh.filter((r) => r.linkTitle);
      if (pairs.length) {
        await new Promise((r) => setTimeout(r, 800));
        const byT = (t) => S.songs.find((s) => (s.title || '').trim().toLowerCase() === t.trim().toLowerCase());
        const rows = []; const seen = new Set();
        pairs.forEach((r) => { const a = byT(r.title), b = byT(r.linkTitle); if (a && b && !seen.has(a.id) && !seen.has(b.id)) { seen.add(a.id); seen.add(b.id); rows.push({ id: a.id, data: Object.assign(songData(a), { link: b.id }) }, { id: b.id, data: Object.assign(songData(b), { link: a.id }) }); } });
        if (rows.length) await S.writeMany('songs', rows);
      }
      toast('Imported ' + fresh.length + ' song' + (fresh.length === 1 ? '' : 's') + '.');
    } catch (e) { toast('The import stopped: ' + (e && e.message ? e.message : e)); }
    finally { $('impBtn').disabled = false; }
  };

  /* ---------- player (one song, or a setlist) ---------- */
  const player = { open: false, list: [], idx: 0, ctx: null, to: 0, spell: 'sharp', zoom: parseFloat(localStorage.getItem('hs.zoom') || '1') || 1 };
  function baseKey(entry, song) {
    const o = parseKey(song.origKey) || { idx: 0, minor: false, sol: false };
    const kStr = (entry && entry.key) || song.key || song.origKey;
    const k = parseKey(kStr) || o;
    const spell = (entry && entry.key ? entry.spell : song.key ? song.spell : null) || k.spell || sigSpell(k.idx, o.minor);
    return { o, idx: k.idx, spell };
  }
  function openPlayer(list, idx, ctx) {
    player.open = true; player.list = list; player.idx = idx; player.ctx = ctx;
    $('vPlay').hidden = false; $('vPlay').classList.remove('bare');
    $('plStrip').hidden = ctx.kind !== 'set';
    showSong(true); keepAwake(true);
  }
  // Keep the screen on while a song is open (phones would otherwise dim and lock mid-song)
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      else if (!on && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && player.open) keepAwake(true); });
  function closePlayer() {
    player.open = false; $('vPlay').hidden = true; $('vPlay').classList.remove('bare', 'ctl'); keepAwake(false);
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => { });
  }
  function curSong() { const e = player.list[player.idx]; return e ? S.song(e.id) : null; }
  function showSong(reset, flash) {
    const e = player.list[player.idx];
    const s = curSong();
    if (!s) {
      $('plH').textContent = player.ctx.kind === 'set' ? (player.ctx.name || 'Setlist') : '';
      $('plTitle').textContent = 'This song is no longer in the database';
      $('plSub').textContent = ''; $('plSong').textContent = '';
      return renderStrip();
    }
    const b = baseKey(e, s);
    if (reset) { player.to = b.idx; player.spell = b.spell; }
    const n = mod(player.to - b.o.idx);
    $('plH').textContent = player.ctx.kind === 'set' ? (player.ctx.name || 'Setlist') + ' · ' + (player.idx + 1) + ' of ' + player.list.length : s.title;
    $('plTitle').textContent = s.title;
    $('plSub').textContent = leader() ? '' : 'Original key ' + s.origKey + (n ? ' · now in ' + keyName(player.to, b.o.minor, player.spell, b.o.sol) : '');
    const other = s.link && S.song(s.link);
    $('plLang').hidden = !(other || S.admin);
    $('plLang').textContent = other ? langOf(s) + ' → ' + langOf(other) : '+ Link';
    $('plLang').title = other ? 'Switch to ' + other.title : 'Link this song with its other language version';
    const pre = $('plSong');
    const bi = !!(other && player.bi);
    $('plBi').hidden = !other; $('plBi').textContent = bi ? 'One song' : 'Side by side';
    $('plCols').classList.toggle('bi', bi); $('plCol2').hidden = !bi; $('plT1').hidden = !bi;
    $('plTitle').hidden = bi; $('plSub').hidden = leader() || bi;
    if (leader()) renderSong(pre, leaderText(s), 0, 'sharp', s.font, true, leaderFmt(s)); else renderSong(pre, s.text, n, player.spell, s.font, false, s.fmt);
    const maxFs = $('vPlay').classList.contains('bare') ? (leader() ? 44 : 34) : (leader() ? 28 : 22);
    fitSong(pre, player.zoom, maxFs);
    if (bi) {
      // the other language version, in the same key as this one
      const p2 = $('plSong2'); const ok = parseKey(other.origKey);
      const n2 = ok ? mod(player.to - ok.idx) : 0;
      $('plT1').textContent = s.title; $('plT2').textContent = other.title;
      if (leader()) renderSong(p2, leaderText(other), 0, 'sharp', other.font, true, leaderFmt(other)); else renderSong(p2, other.text, n2, player.spell, other.font, false, other.fmt);
      fitSong(p2, player.zoom, maxFs);
      let fsn = Math.min(parseFloat(pre.style.fontSize), parseFloat(p2.style.fontSize));
      if (leader()) fsn = Math.max(11, Math.min(fsn, pre.clientWidth / 14) * player.zoom); // lyrics wrap in narrow columns
      const fs = fsn + 'px';
      pre.style.fontSize = fs; p2.style.fontSize = fs;
    }
    if (reset) $('plBody').scrollTop = 0;
    if (flash) { const sh = $('plSheet'); sh.classList.remove('flash'); void sh.offsetWidth; sh.classList.add('flash'); }
    $('plKeyName').textContent = keyName(player.to, b.o.minor, player.spell, b.o.sol);
    $('plKeyOff').textContent = player.to === b.o.idx ? 'Original key' : (player.to === b.idx ? (player.ctx.kind === 'set' ? 'Setlist key' : 'Saved key') : 'Tap for keys');
    $('plPrev').disabled = player.idx === 0; $('plNext').disabled = player.idx >= player.list.length - 1;
    const canSave = player.ctx.kind === 'set' ? S.canEditSet(S.set(player.ctx.id)) : S.admin;
    $('plSaveKey').hidden = leader() || !(canSave && (player.to !== b.idx));
    $('plSaveKey').textContent = player.ctx.kind === 'set' ? 'Save key for this setlist' : 'Save as this song\'s key';
    $('plEdit').hidden = !S.admin;
    renderStrip();
  }
  function renderStrip() {
    if (player.ctx.kind !== 'set') return;
    const strip = $('plStrip'); strip.textContent = '';
    player.list.forEach((e, i) => {
      const s = S.song(e.id);
      const b = el('button', '', (i + 1) + '. ' + (s ? s.title : 'Missing song'));
      b.setAttribute('aria-current', String(i === player.idx));
      b.onclick = () => { player.idx = i; showSong(true); };
      strip.appendChild(b);
      if (i === player.idx) setTimeout(() => b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }), 0);
    });
  }
  function step(d) { if (!curSong() || leader()) return; player.to = mod(player.to + d); player.spell = d > 0 ? 'sharp' : 'flat'; showSong(false, true); }
  function go(d) { const i = player.idx + d; if (i < 0 || i >= player.list.length) return; player.idx = i; showSong(true); }
  $('plUp').onclick = () => step(1);
  $('plDown').onclick = () => step(-1);
  $('plPrev').onclick = () => go(-1);
  $('plNext').onclick = () => go(1);
  $('plBack').onclick = closePlayer;
  player.bi = localStorage.getItem('hs.bi') === '1';
  $('plBi').onclick = () => { player.bi = !player.bi; localStorage.setItem('hs.bi', player.bi ? '1' : '0'); showSong(false); };
  // Tap a chord to see how to play it
  $('plSheet').addEventListener('click', (e) => {
    const ch = e.target.closest && e.target.closest('.ch'); if (!ch || leader()) return;
    e.stopPropagation(); chordBox(ch.textContent.trim());
  });
  $('plLang').onclick = async (e) => {
    e.stopPropagation();
    const s = curSong(); if (!s) return;
    let other = s.link && S.song(s.link);
    if (!other) {
      if (!S.admin) return;
      const pick = await pickSong('Other language version of ' + s.title, s.id); if (!pick) return;
      await linkSongs(s, pick); toast('Linked with ' + pick.title + '.'); return;
    }
    player.list[player.idx] = { id: other.id }; // view the other version here (setlist keys are per song, so use its own key)
    showSong(true, true);
  };
  $('plEdit').onclick = () => { const s = curSong(); if (s) openEditor(s.id); };
  $('plKey').onclick = async () => {
    const s = curSong(); if (!s) return;
    const b = baseKey(player.list[player.idx], s);
    const r = await pickKey({ title: 'Play ' + s.title + ' in', minor: b.o.minor, sol: b.o.sol, current: player.to, original: b.o.idx, allowOriginal: true });
    if (!r) return;
    if (r.original) { player.to = b.o.idx; player.spell = parseKey(s.origKey).spell || sigSpell(b.o.idx, b.o.minor); }
    else { player.to = r.idx; player.spell = sigSpell(r.idx, b.o.minor); }
    showSong(false, true);
  };
  $('plSaveKey').onclick = async () => {
    const s = curSong(); if (!s) return;
    const b = baseKey(player.list[player.idx], s);
    const isOrig = player.to === b.o.idx;
    const key = isOrig ? '' : keyName(player.to, b.o.minor, player.spell, b.o.sol);
    const spell = isOrig ? '' : player.spell;
    if (player.ctx.kind === 'set') {
      const st = S.set(player.ctx.id); if (!st) return;
      const items = st.items.map((it, i) => i === player.idx ? { id: it.id, key, spell } : it);
      await S.write('setlists', st.id, setData(Object.assign({}, st, { items })));
      player.list[player.idx] = { id: s.id, key, spell };
    } else {
      await S.write('songs', s.id, Object.assign(songData(s), { key, spell }));
    }
    toast('Key saved.');
    $('plSaveKey').hidden = true;
  };
  const setZoom = (z) => { player.zoom = z; localStorage.setItem('hs.zoom', String(z)); showSong(false); };
  $('plSmaller').onclick = () => setZoom(Math.max(0.5, +(player.zoom / 1.15).toFixed(2)));
  $('plBigger').onclick = () => setZoom(Math.min(3, +(player.zoom * 1.15).toFixed(2)));
  $('plFit').onclick = () => setZoom(1);
  // Full screen: only the song shows. One tap shows the controls, another tap hides them.
  function setBare(on) {
    const v = $('vPlay');
    v.classList.toggle('bare', on); v.classList.remove('ctl');
    $('plFull').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    const de = document.documentElement;
    if (on && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen().catch(() => { });
    if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => { });
    if (on) toast('Tap the song to show or hide the controls.');
    if (player.open) showSong(false);
  }
  $('plFull').onclick = () => setBare(!$('vPlay').classList.contains('bare'));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && $('vPlay').classList.contains('bare')) setBare(false); });
  $('plBody').addEventListener('click', () => { if ($('vPlay').classList.contains('bare')) $('vPlay').classList.toggle('ctl'); });
  let tx = null, ty = 0;
  $('plBody').addEventListener('touchstart', (e) => { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } else tx = null; }, { passive: true });
  $('plBody').addEventListener('touchend', (e) => {
    if (tx === null) return;
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
    const pre = $('plSong'); if (pre.scrollWidth > pre.clientWidth + 4) return; // song is wider than the screen: let it scroll
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (!player.open || !$('vEdit').hidden || $('modalHost').children.length) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    // Foot pedals send Page Down / Page Up or the arrow keys: scroll the song, and at the end go to the next song
    if (e.key === 'PageDown' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); turn(1); }
    else if (e.key === 'PageUp' || e.key === 'ArrowUp') { e.preventDefault(); turn(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); step(1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); step(-1); }
    else if (e.key === 'Escape') { if ($('vPlay').classList.contains('bare')) setBare(false); else closePlayer(); }
  });
  function turn(d) {
    const b = $('plBody'); const max = b.scrollHeight - b.clientHeight;
    if (d > 0 && b.scrollTop < max - 4) b.scrollBy({ top: b.clientHeight * 0.8, behavior: 'smooth' });
    else if (d < 0 && b.scrollTop > 4) b.scrollBy({ top: -b.clientHeight * 0.8, behavior: 'smooth' });
    else if (player.list.length > 1) { go(d); if (d < 0) setTimeout(() => { b.scrollTop = 0; }, 0); }
  }
  // Chord diagrams: guitar or piano, 5 ways to play each chord
  const GUITAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 2.5l2 2-3.2 3.2-.9-.1-4.3 4.3c.6 1.6.3 3.3-.9 4.4-.8.8-1.9 1.1-3 1.1-.2 1.3-.8 2.5-1.8 3.4-2 2-4.9 2.2-6.2.9s-1.1-4.2.9-6.2c.9-.9 2.1-1.5 3.4-1.8 0-1.1.3-2.2 1.1-3 1.1-1.2 2.8-1.5 4.4-.9l4.3-4.3-.1-.9z" fill="currentColor"/><circle cx="8.3" cy="15.7" r="1.4" fill="var(--btn)"/></svg>';
  const PIANO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.3 5v15M12 5v15M16.7 5v15" stroke="currentColor" stroke-width="1.6"/><rect x="5.6" y="5" width="3.4" height="8" fill="currentColor"/><rect x="10.3" y="5" width="3.4" height="8" fill="currentColor"/><rect x="15" y="5" width="3.4" height="8" fill="currentColor"/></svg>';
  function chordBox(token) {
    const parts = token.split(/-(?=[A-G]|Do|Re|Mi|Fa|Sol|La|Si)/).filter((x) => CD.parse(x));
    if (!parts.length) { toast('No diagram for ' + token + '.'); return; }
    let part = 0, v = 0, inst = localStorage.getItem('hs.inst') === 'piano' ? 'piano' : 'guitar';
    modal((box, close) => {
      box.classList.add('cdbox');
      const draw = () => {
        box.textContent = '';
        const c = CD.parse(parts[part]);
        const head = el('div', 'cdhead');
        const h = el('h3'); h.appendChild(el('span', 'cdname', c.name)); h.appendChild(document.createTextNode(' ')); h.appendChild(el('span', 'cdkind', CD.noteName(c.root, c.flat) + ' ' + c.label + (c.bass !== null && c.bass !== c.root ? ', ' + CD.noteName(c.bass, c.flat) + ' in the bass' : '')));
        const sw = el('button', 'cdinst'); sw.type = 'button';
        sw.innerHTML = (inst === 'guitar' ? PIANO_ICON : GUITAR_ICON) + '<span>' + (inst === 'guitar' ? 'Piano' : 'Guitar') + '</span>';
        sw.title = 'Switch to ' + (inst === 'guitar' ? 'piano' : 'guitar');
        sw.onclick = () => { inst = inst === 'guitar' ? 'piano' : 'guitar'; localStorage.setItem('hs.inst', inst); v = 0; draw(); };
        head.append(h, sw); box.appendChild(head);
        if (parts.length > 1) {
          const row = el('div', 'cdparts');
          parts.forEach((p, i) => { const b = el('button', 'chip', p); b.type = 'button'; b.setAttribute('aria-pressed', String(i === part)); b.onclick = () => { part = i; v = 0; draw(); }; row.appendChild(b); });
          box.appendChild(row);
        }
        const g = inst === 'guitar' ? CD.guitar(c) : null; const pv = inst === 'piano' ? CD.piano(c) : null;
        const list = g || pv.voicings; if (v >= list.length) v = 0;
        const svg = (x) => (g ? CD.guitarSVG(x, c) : CD.pianoSVG(x, c));
        const main = el('div', 'cdmain'); main.innerHTML = svg(list[v]); box.appendChild(main);
        const lowF = (f) => { const p = f.filter((x) => x > 0); return p.length ? Math.min(...p) : 0; };
        box.appendChild(el('p', 'cdcap', g ? 'Way ' + (v + 1) + ' of ' + list.length + (lowF(list[v]) > 1 && Math.max(...list[v]) > 4 ? ' · starts at fret ' + lowF(list[v]) : ' · near the top of the neck') : pv.labels[v]));
        const vars = el('div', 'cdvars');
        list.forEach((x, i) => { const b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(i === v)); b.setAttribute('aria-label', 'Way ' + (i + 1)); b.innerHTML = svg(x) + '<span>' + (i + 1) + '</span>'; b.onclick = () => { v = i; draw(); }; vars.appendChild(b); });
        box.appendChild(vars);
        const acts = el('div', 'acts'); const ok = el('button', 'btn go', 'Close'); ok.onclick = close; acts.appendChild(ok); box.appendChild(acts);
      };
      draw();
    });
  }
  let rsT; window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (player.open) showSong(false); if (!$('vEdit').hidden) edPreview(); }, 150); });

  /* ---------- Perform: setlists ---------- */
  function renderSets() {
    const ul = $('setList'); ul.textContent = '';
    const sets = S.allSets().filter((st) => setMode(st) === APP.mode).slice().sort((a, b) => (a.local === b.local ? 0 : a.local ? 1 : -1) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    if (!sets.length) { const li = el('li'); li.style.justifyContent = 'center'; li.appendChild(el('div', 'empty', (leader() ? 'No Song Leader setlists yet. ' : 'No setlists yet. ') + 'Tap + New setlist, or select songs on the Songs page and add them.')); ul.appendChild(li); return; }
    sets.forEach((st) => {
      const li = el('li');
      const main = el('button', 'main');
      main.appendChild(el('span', 't', st.name || 'Setlist'));
      const titles = st.items.map((i) => (S.song(i.id) || {}).title).filter(Boolean);
      main.appendChild(el('span', 's', (st.local && S.mode === 'db' ? 'My setlist (this device) · ' : S.mode === 'fb' ? (st.shared ? 'Shared with the team · ' : 'Only you · ') : '') + st.items.length + ' song' + (st.items.length === 1 ? '' : 's') + (titles.length ? ' · ' + titles.slice(0, 3).join(', ') + (titles.length > 3 ? '…' : '') : '')));
      main.onclick = () => openSetEditor(st.id);
      const play = el('button', 'btn go', '▶ Play'); play.disabled = !st.items.length;
      play.onclick = () => playSet(st.id, 0);
      li.append(main, play); ul.appendChild(li);
    });
  }
  function playSet(id, idx) {
    const st = S.set(id); if (!st || !st.items.length) return;
    openPlayer(st.items.map((i) => ({ id: i.id, key: i.key, spell: i.spell })), idx, { kind: 'set', id, name: st.name });
  }
  $('newSet').onclick = async () => { const id = await S.write('setlists', null, { name: S.admin ? 'New setlist' : 'My setlist', mode: APP.mode, items: [] }, { local: !S.admin }); openSetEditor(id); };

  const se = { id: null, selecting: false, sel: new Set() };
  function openSetEditor(id) { se.id = id; se.selecting = false; se.sel.clear(); $('vSet').hidden = false; renderSetEditor(); }
  function renderSetEditor() {
    if ($('vSet').hidden || se.dragging) return;
    const st = S.set(se.id);
    if (!st) { $('vSet').hidden = true; return; }
    $('setH').textContent = st.name || 'Setlist';
    if (document.activeElement !== $('setName')) $('setName').value = st.name || '';
    const canE = S.canEditSet(st);
    $('setName').disabled = !canE;
    $('setSharedRow').hidden = !(S.mode === 'fb' && canE);
    $('setShared').checked = !!st.shared;
    $('setCount').textContent = st.items.length + ' song' + (st.items.length === 1 ? '' : 's');
    $('setPlay').disabled = !st.items.length;
    ['setSel', 'setAdd', 'setDel'].forEach((x) => { $(x).hidden = !canE; });
    $('setSel').textContent = se.selecting ? 'Cancel' : 'Select';
    $('setSelbar').hidden = !se.selecting;
    $('setSelCount').textContent = se.sel.size + ' selected';
    $('setSelKey').disabled = $('setSelRemove').disabled = !se.sel.size;
    const ul = $('setItems'); ul.textContent = '';
    if (!st.items.length) { const li = el('li'); li.style.justifyContent = 'center'; li.appendChild(el('div', 'empty', 'No songs yet. Tap + Add songs.')); ul.appendChild(li); return; }
    st.items.forEach((it, i) => {
      const s = S.song(it.id);
      const li = el('li'); li.dataset.i = i;
      if (canE) {
        const h = el('button', 'icon grip'); h.type = 'button'; h.setAttribute('aria-label', 'Drag to reorder ' + (s ? s.title : 'song'));
        h.innerHTML = '<svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></g></svg>';
        h.onpointerdown = (e) => dragItem(e, h, li, st);
        li.appendChild(h);
      }
      if (se.selecting) {
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = se.sel.has(i); cb.setAttribute('aria-label', 'Select ' + (s ? s.title : 'song'));
        cb.onchange = () => { cb.checked ? se.sel.add(i) : se.sel.delete(i); renderSetEditor(); };
        li.appendChild(cb); if (cb.checked) li.classList.add('on');
      }
      const main = el('button', 'main');
      main.appendChild(el('span', 't', (i + 1) + '. ' + (s ? s.title : 'Missing song')));
      main.appendChild(el('span', 's', s ? (leader() ? firstLyric(s.text).slice(0, 60) : 'Original ' + s.origKey) : 'This song was deleted'));
      main.onclick = () => playSet(st.id, i);
      li.appendChild(main);
      if (s && !leader()) {
        const b = baseKey(it, s);
        const kb = el('button', 'keyb', keyName(b.idx, b.o.minor, b.spell, b.o.sol));
        kb.setAttribute('aria-label', 'Key for ' + s.title);
        kb.disabled = !canE;
        kb.onclick = async () => {
          const r = await pickKey({ title: s.title + ' in this setlist', minor: b.o.minor, sol: b.o.sol, current: b.idx, original: b.o.idx, allowOriginal: true });
          if (!r) return;
          const f = keyFields(s, r);
          await saveItems(st, st.items.map((x, j) => j === i ? { id: x.id, key: f.key, spell: f.spell } : x));
        };
        li.appendChild(kb);
      }
      if (canE && !se.selecting) {
        const up = el('button', 'icon'); up.innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'; up.setAttribute('aria-label', 'Move up'); up.disabled = i === 0;
        const dn = el('button', 'icon'); dn.innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'; dn.setAttribute('aria-label', 'Move down'); dn.disabled = i === st.items.length - 1;
        const move = (d) => { const items = st.items.slice(); const [x] = items.splice(i, 1); items.splice(i + d, 0, x); saveItems(st, items); };
        up.onclick = () => move(-1); dn.onclick = () => move(1);
        li.append(up, dn);
      }
      ul.appendChild(li);
    });
  }
  // drag a setlist row by its grip to a new place (mouse, pen or finger)
  function dragItem(e, h, li, st) {
    if (e.button > 0) return;
    e.preventDefault();
    const ul = li.parentNode, box = $('vSet').querySelector('.vbody');
    try { h.setPointerCapture(e.pointerId); } catch (x) { }
    const grab = e.clientY - li.getBoundingClientRect().top;
    let y = e.clientY, timer = 0;
    li.classList.add('dragging'); se.dragging = true;
    const place = () => {
      li.style.transform = '';
      let prev = li.previousElementSibling, next = li.nextElementSibling;
      while (prev && y < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { ul.insertBefore(prev, li.nextElementSibling); prev = li.previousElementSibling; }
      while (next && y > next.getBoundingClientRect().top + next.offsetHeight / 2) { ul.insertBefore(next, li); next = li.nextElementSibling; }
      li.style.transform = 'translateY(' + (y - grab - li.getBoundingClientRect().top) + 'px)';
    };
    const scroll = () => {
      const r = box.getBoundingClientRect(); const edge = 70;
      const d = y < r.top + edge ? -(r.top + edge - y) : y > r.bottom - edge ? y - (r.bottom - edge) : 0;
      if (d) { box.scrollTop += Math.max(-18, Math.min(18, d / 3)); place(); }
      timer = requestAnimationFrame(scroll);
    };
    timer = requestAnimationFrame(scroll);
    const move = (ev) => { y = ev.clientY; place(); };
    const up = () => {
      cancelAnimationFrame(timer);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      li.classList.remove('dragging'); li.style.transform = ''; se.dragging = false;
      const order = [...ul.children].map((x) => +x.dataset.i);
      if (order.some((v, k) => v !== k)) { se.sel.clear(); saveItems(st, order.map((k) => st.items[k])); } else renderSetEditor();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  async function saveItems(st, items) { await S.write('setlists', st.id, setData(Object.assign({}, st, { items }))); }
  $('setBack').onclick = () => { $('vSet').hidden = true; };
  $('setPlay').onclick = () => playSet(se.id, 0);
  // PDF: one song per page, each in its setlist key, through the browser's print / Save as PDF. Styles are chosen first.
  const PDF_DEF = { chordColor: '#b0123f', chordBold: true, lyricColor: '#111111', lyricBold: false, labelColor: '#4f0f23', titleColor: '#111111', size: 1, keyLine: true, spacing: 1.4 };
  const pdfStyle = () => { try { return Object.assign({}, PDF_DEF, leader() ? { labelColor: '#0d1b3a' } : {}, JSON.parse(localStorage.getItem('hs.pdf.' + APP.mode) || '{}')); } catch (e) { return Object.assign({}, PDF_DEF); } };
  function applyPdfVars(node, st) {
    node.style.setProperty('--pc', st.chordColor); node.style.setProperty('--pcw', st.chordBold ? '700' : '400');
    node.style.setProperty('--pl', st.lyricColor); node.style.setProperty('--plw', st.lyricBold ? '700' : '400');
    node.style.setProperty('--pb', st.labelColor); node.style.setProperty('--pt', st.titleColor); node.style.setProperty('--plh', String(st.spacing));
  }
  // Bold lyrics or regular chords change letter widths: move each chord so it stays over the same letter as in the normal look
  function realign(pre, st) {
    const host = pre.closest('.pstyle'); if (!host) return;
    if (st.chordBold && !st.lyricBold && !pre.querySelector('.fb')) return;
    const saved = [host.style.getPropertyValue('--pcw'), host.style.getPropertyValue('--plw')];
    alignChords(pre, () => { host.style.setProperty('--pcw', '700'); host.style.setProperty('--plw', '400'); pre.classList.add('nob'); },
      () => { host.style.setProperty('--pcw', saved[0]); host.style.setProperty('--plw', saved[1]); pre.classList.remove('nob'); });
  }
  function printPage(s, it, st) {
    const b = baseKey(it, s); const n = mod(b.idx - b.o.idx);
    const pg = el('div', 'pp');
    pg.appendChild(el('h2', null, s.title));
    if (!leader() && st.keyLine) pg.appendChild(el('div', 'pk', 'Key ' + keyName(b.idx, b.o.minor, b.spell, b.o.sol) + (n ? ' (original ' + s.origKey + ')' : '')));
    const pre = el('pre'); pg.appendChild(pre);
    return { pg, pre, render: () => { if (leader()) renderSong(pre, leaderText(s), 0, 'sharp', s.font, true, leaderFmt(s)); else renderSong(pre, s.text, n, b.spell, s.font, false, s.fmt); } };
  }
  function buildPrint(stl, st) {
    let area = $('printArea'); if (area) area.remove();
    area = el('div', 'pstyle'); area.id = 'printArea'; applyPdfVars(area, st);
    const meas = el('div', 'pstyle'); meas.id = 'printMeasure'; applyPdfVars(meas, st); document.body.appendChild(meas);
    const W = 710, H = 900; // printable area in CSS px (Letter or A4 with 12mm margins)
    stl.items.forEach((it) => {
      const s = S.song(it.id); if (!s) return;
      const pp = printPage(s, it, st); meas.appendChild(pp.pg); pp.pre.style.fontSize = '16px'; pp.render();
      const w = pp.pre.scrollWidth, h = pp.pre.scrollHeight;
      const fs = Math.max(8, Math.min((leader() ? 24 : 20) * st.size, 16 * W / w, 16 * (H - 60) / h));
      pp.pre.style.fontSize = fs.toFixed(2) + 'px'; pp.render(); realign(pp.pre, st);
      area.appendChild(pp.pg);
    });
    meas.remove();
    return area;
  }
  function doPrint(stl, st) {
    const area = buildPrint(stl, st);
    document.body.appendChild(area);
    const prevTitle = document.title; document.title = (stl.name || 'Setlist').replace(/[\\/:*?"<>|]/g, '-');
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); document.title = prevTitle; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }
  $('setPdf').onclick = () => {
    const stl = S.set(se.id); if (!stl || !stl.items.length) { toast('Add songs first.'); return; }
    const st = pdfStyle();
    const first = stl.items.map((it) => ({ it, s: S.song(it.id) })).find((x) => x.s);
    modal((box, close) => {
      box.style.width = 'min(760px,100%)';
      box.appendChild(el('h3', '', 'PDF style'));
      const grid = el('div', 'pdfopts');
      const color = (label, key, swatches) => {
        const w = el('div', 'popt'); w.appendChild(el('b', '', label));
        const row = el('div', 'sw');
        swatches.forEach((c) => { const b = el('button', 'swb'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', label + ' ' + c); b.setAttribute('aria-pressed', String(st[key].toLowerCase() === c)); b.onclick = () => { st[key] = c; row.querySelectorAll('.swb').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pick.value = c; draw(); }; row.appendChild(b); });
        const pick = el('input'); pick.type = 'color'; pick.value = st[key]; pick.setAttribute('aria-label', label + ' custom color'); pick.oninput = () => { st[key] = pick.value; row.querySelectorAll('.swb').forEach((x) => x.setAttribute('aria-pressed', 'false')); draw(); };
        row.appendChild(pick); w.appendChild(row); grid.appendChild(w);
      };
      const toggle = (label, key) => { const l = el('label', 'ptog'); const c = el('input'); c.type = 'checkbox'; c.checked = !!st[key]; c.onchange = () => { st[key] = c.checked; draw(); }; l.append(c, document.createTextNode(' ' + label)); return l; };
      const sel = (label, key, opts) => { const l = el('label', 'popt'); l.appendChild(el('b', '', label)); const x = el('select'); opts.forEach(([v, t]) => x.appendChild(new Option(t, String(v)))); x.value = String(st[key]); x.onchange = () => { st[key] = parseFloat(x.value); draw(); }; l.appendChild(x); return l; };
      if (!leader()) color('Chords', 'chordColor', ['#b0123f', '#000000', '#1f4fbf', '#0d1b3a', '#1d7a3a', '#b8860b']);
      color('Lyrics', 'lyricColor', ['#111111', '#333333', '#0d1b3a', '#4f0f23', '#1f4fbf']);
      color('Labels (CORO, CHORUS)', 'labelColor', ['#4f0f23', '#b0123f', '#0d1b3a', '#000000', '#1d7a3a']);
      color('Titles', 'titleColor', ['#111111', '#b0123f', '#0d1b3a', '#4f0f23', '#1f4fbf']);
      const t = el('div', 'popt'); t.appendChild(el('b', '', 'Bold'));
      const tr = el('div', 'sw'); if (!leader()) tr.appendChild(toggle('Chords', 'chordBold')); tr.appendChild(toggle('Lyrics', 'lyricBold')); if (!leader()) tr.appendChild(toggle('Show key under title', 'keyLine'));
      t.appendChild(tr); grid.appendChild(t);
      const r2 = el('div', 'sw'); r2.style.gap = '12px';
      r2.appendChild(sel('Text size', 'size', [[0.8, 'Smaller'], [1, 'Normal'], [1.2, 'Larger'], [1.4, 'Largest']]));
      r2.appendChild(sel('Line spacing', 'spacing', [[1.2, 'Tight'], [1.4, 'Normal'], [1.7, 'Relaxed']]));
      grid.appendChild(r2);
      box.appendChild(grid);
      box.appendChild(el('b', '', 'Preview'));
      const prev = el('div', 'pdfprev'); box.appendChild(prev);
      function draw() {
        prev.textContent = '';
        if (!first) return;
        const holder = el('div', 'pstyle'); applyPdfVars(holder, st); prev.appendChild(holder);
        const pp = printPage(first.s, first.it, st); holder.appendChild(pp.pg); pp.pre.style.fontSize = (15 * st.size).toFixed(1) + 'px'; pp.render(); realign(pp.pre, st);
      }
      const acts = el('div', 'acts');
      const rs = el('button', 'btn', 'Reset'); rs.onclick = () => { Object.assign(st, PDF_DEF, leader() ? { labelColor: '#0d1b3a' } : {}); localStorage.removeItem('hs.pdf.' + APP.mode); close(); $('setPdf').onclick(); };
      const c = el('button', 'btn', 'Cancel'); c.onclick = close;
      const go = el('button', 'btn go', 'Create PDF'); go.onclick = () => { try { localStorage.setItem('hs.pdf.' + APP.mode, JSON.stringify(st)); } catch (e) { } close(); doPrint(stl, st); };
      acts.append(rs, c, go); box.appendChild(acts);
      draw();
    });
  };
  $('setName').addEventListener('change', async () => { const st = S.set(se.id); const name = $('setName').value.trim() || 'Setlist'; if (st && name !== st.name) await S.write('setlists', st.id, setData(Object.assign({}, st, { name }))); });
  $('setShared').addEventListener('change', async () => { const st = S.set(se.id); if (st) await S.write('setlists', st.id, setData(st), { shared: $('setShared').checked }); });
  $('setSel').onclick = () => { se.selecting = !se.selecting; se.sel.clear(); renderSetEditor(); };
  $('setSelDone').onclick = () => { se.selecting = false; se.sel.clear(); renderSetEditor(); };
  $('setSelRemove').onclick = async () => { const st = S.set(se.id); await saveItems(st, st.items.filter((x, i) => !se.sel.has(i))); se.sel.clear(); renderSetEditor(); };
  $('setSelKey').onclick = async () => {
    const st = S.set(se.id);
    const idxs = [...se.sel];
    const r = await pickKey({ title: 'Set key for ' + idxs.length + ' song' + (idxs.length === 1 ? '' : 's'), help: 'Only changes the key in this setlist. Minor songs go to the minor of the same note.', minor: false, sol: false, allowOriginal: true });
    if (!r) return;
    const items = st.items.map((x, i) => { if (!se.sel.has(i)) return x; const s = S.song(x.id); if (!s) return x; const f = keyFields(s, r); return { id: x.id, key: f.key, spell: f.spell }; });
    await saveItems(st, items);
    toast(r.original ? 'Back to original keys.' : 'Done. Now in ' + bestName(r.idx, false, false) + '.');
  };
  $('setDel').onclick = async () => {
    const st = S.set(se.id);
    if (!(await confirmBox('Delete this setlist?', 'The songs stay in the library.', 'Delete'))) return;
    await S.remove('setlists', st.id); $('vSet').hidden = true;
  };
  $('setAdd').onclick = () => {
    const st = S.set(se.id);
    const pick = new Set();
    modal((box, close) => {
      box.appendChild(el('h3', '', 'Add songs'));
      const q = el('input', 'search'); q.type = 'search'; q.placeholder = 'Search songs'; box.appendChild(q);
      const ul = el('ul', 'list'); ul.style.maxHeight = '50vh'; ul.style.overflow = 'auto'; box.appendChild(ul);
      const draw = () => {
        ul.textContent = '';
        const s0 = q.value.trim().toLowerCase();
        S.songs.slice().sort((a, b) => (a.title || '').localeCompare(b.title || '')).filter((s) => !s0 || (s.title || '').toLowerCase().includes(s0) || (s.text || '').toLowerCase().includes(s0)).forEach((s) => {
          const li = el('li'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = pick.has(s.id);
          const already = st.items.some((i) => i.id === s.id);
          cb.onchange = () => { cb.checked ? pick.add(s.id) : pick.delete(s.id); go.textContent = 'Add ' + pick.size; li.classList.toggle('on', cb.checked); };
          const m = el('button', 'main'); m.appendChild(el('span', 't', s.title)); m.appendChild(el('span', 's', (leader() ? firstLyric(s.text).slice(0, 50) : 'Original ' + s.origKey) + (already ? ' · already in this setlist' : '')));
          m.onclick = () => { cb.checked = !cb.checked; cb.onchange(); };
          li.append(cb, m); ul.appendChild(li);
        });
        if (!ul.children.length) ul.appendChild(el('li', 'empty', 'No songs found.'));
      };
      q.addEventListener('input', draw);
      const acts = el('div', 'acts');
      const c = el('button', 'btn', 'Cancel'); c.onclick = close;
      const go = el('button', 'btn go', 'Add 0');
      go.onclick = async () => { close(); if (!pick.size) return; const cur = S.set(se.id); await saveItems(cur, cur.items.concat([...pick].map((id) => ({ id })))); };
      acts.append(c, go); box.appendChild(acts);
      draw();
    });
  };

  // Dark mode: only when the person turns it on (never follows the phone setting)
  function setTheme(dark) {
    if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('hs.theme', dark ? 'dark' : 'light'); } catch (e) {}
    $('themeBtn').setAttribute('aria-label', dark ? 'Light mode' : 'Dark mode'); $('themeBtn').title = dark ? 'Light mode' : 'Dark mode';
  }
  $('themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme !== 'dark');
  setTheme(document.documentElement.dataset.theme === 'dark');

  /* ---------- Pick: random songs by tags (and original key) ---------- */
  const pk = { tags: new Set(), result: [] };
  function renderPickTags() { chipGroup($('pkTags'), pk.tags, null, true); }
  (function fillPickKeys() {
    const sel = $('pkKey'); sel.append(new Option('Any key', ''), new Option('Any major key', 'M'), new Option('Any minor key', 'm'));
    const g1 = document.createElement('optgroup'); g1.label = 'Major'; const g2 = document.createElement('optgroup'); g2.label = 'Minor';
    for (let i = 0; i < 12; i++) { g1.appendChild(new Option(bestName(i, false, false), i + ':M')); g2.appendChild(new Option(bestName(i, true, false), i + ':m')); }
    sel.append(g1, g2);
  })();
  function pickPool() {
    const kv = $('pkKey').value;
    return S.songs.filter((s) => {
      const t = allTagsOf(s); if ([...pk.tags].some((x) => !t.includes(x))) return false;
      if (kv) { const p = parseKey(s.origKey); if (!p) return false; if (kv === 'M' || kv === 'm') { if (p.minor !== (kv === 'm')) return false; return true; } const [i, q] = kv.split(':'); if (p.idx !== +i || p.minor !== (q === 'm')) return false; }
      return true;
    });
  }
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function doPick() {
    const pool = pickPool(); const n = Math.max(1, Math.min(50, parseInt($('pkN').value, 10) || 7));
    pk.result = shuffle(pool).slice(0, n).map((s) => s.id);
    $('pkInfo').textContent = pool.length ? pool.length + ' song' + (pool.length === 1 ? '' : 's') + ' match' + (pool.length === 1 ? 'es' : '') + '. ' + (pool.length < n ? 'Only ' + pool.length + ' could be picked.' : 'Picked ' + pk.result.length + ' at random.') : 'No songs match. Try fewer tags or another key.';
    drawPick();
  }
  function drawPick() {
    const ul = $('pkList'); ul.textContent = '';
    $('pkActs').hidden = !pk.result.length;
    pk.result.forEach((id, i) => {
      const s = S.song(id); if (!s) return;
      const li = el('li'); const m = el('button', 'main');
      const tt = el('span', 't', (i + 1) + '. ' + s.title); tagsOf(s).forEach((t) => tt.appendChild(el('span', 'tagl', tagName(t)))); m.appendChild(tt);
      m.appendChild(el('span', 's', (leader() ? '' : 'Original ' + s.origKey + ' · ') + firstLyric(s.text).slice(0, 50)));
      m.onclick = () => openPlayer(pk.result.map((x) => ({ id: x })), i, { kind: 'song' });
      const sw = el('button', 'btn', 'Swap'); sw.title = 'Replace with another random song';
      sw.onclick = () => { const rest = pickPool().filter((x) => !pk.result.includes(x.id)); if (!rest.length) { toast('No other songs match.'); return; } pk.result[i] = rest[Math.floor(Math.random() * rest.length)].id; drawPick(); };
      li.append(m, sw); ul.appendChild(li);
    });
  }
  $('pkGo').onclick = doPick; $('pkAgain').onclick = doPick;
  $('pkPlay').onclick = () => { if (pk.result.length) openPlayer(pk.result.map((x) => ({ id: x })), 0, { kind: 'song' }); };
  $('pkSave').onclick = async () => {
    if (!pk.result.length) return;
    const tags = [...pk.tags].map(tagName).join(' + ');
    const d = new Date(); const name = (tags || 'Picked') + ' · ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const id = await S.write('setlists', null, setData({ name, mode: APP.mode, items: pk.result.map((x) => ({ id: x })) }), { local: !S.admin });
    tab('perform'); openSetEditor(id); toast('Saved to Perform as "' + name + '".');
  };

  /* ---------- logins and team (website version) ---------- */
  const randPw = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; let o = ''; const a = new Uint32Array(10); crypto.getRandomValues(a); a.forEach((n) => { o += c[n % c.length]; }); return o; };
  const authMsg = (e) => {
    const c = (e && e.code) || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'That email and password don\'t match.';
    if (/too-many-requests/.test(c)) return 'Too many tries. Wait a minute and try again.';
    if (/email-already-in-use/.test(c)) return 'That email already has an account.';
    if (/weak-password/.test(c)) return 'Use a password of at least 6 characters.';
    if (/network/.test(c)) return 'No internet connection.';
    if (/permission-denied/.test(c)) return 'You don\'t have permission to do that.';
    return 'Something went wrong. Try again.';
  };
  const Auth = {
    async show(mode) {
      $('vLogin').hidden = false; $('loginErr').textContent = '';
      $('loginNoAccess').hidden = true; $('loginForm').hidden = false;
      const first = mode === 'setup' || (mode === undefined && S.fb && !(await S.fb.hasOwner()));
      $('loginH').textContent = first ? 'Set up the admin account' : 'Sign in';
      $('loginHelp').textContent = first ? 'This is the first account, so it becomes the admin. You can add your team after.' : 'Use the email and password your admin gave you.';
      $('loginNameRow').hidden = !first; $('loginGo').textContent = first ? 'Create admin account' : 'Sign in';
      $('loginForgot').hidden = first;
      $('loginForm').dataset.mode = first ? 'setup' : 'signin';
    },
    hide() { $('vLogin').hidden = true; },
    noAccess() {
      $('vLogin').hidden = false; $('loginForm').hidden = true; $('loginNoAccess').hidden = false;
      $('loginH').textContent = 'No access yet';
      $('loginHelp').textContent = 'You are signed in as ' + (S.email || '') + ', but this account has not been added to the team. Ask your admin to add you.';
    }
  };
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('loginEmail').value, pw = $('loginPw').value;
    $('loginErr').textContent = ''; $('loginGo').disabled = true;
    try {
      if ($('loginForm').dataset.mode === 'setup') {
        const name = $('loginName').value.trim();
        if (!name) { $('loginErr').textContent = 'Enter your name.'; return; }
        await S.fb.createOwner(name, email, pw);
      } else await S.fb.signIn(email, pw);
      $('loginPw').value = '';
    } catch (err) { console.warn(err); $('loginErr').textContent = authMsg(err); }
    finally { $('loginGo').disabled = false; }
  });
  $('loginForgot').onclick = async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { $('loginErr').textContent = 'Type your email first, then tap Forgot password.'; return; }
    try { await S.fb.resetPassword(email); $('loginErr').textContent = 'If that email has an account, a reset link is on its way.'; } catch (err) { $('loginErr').textContent = authMsg(err); }
  };
  $('loginOut').onclick = () => S.fb.signOut();

  $('acctBtn').onclick = () => modal((box, close) => {
    const p = S.profile || {};
    box.appendChild(el('h3', '', p.name || 'Account'));
    box.appendChild(el('p', 'note', (S.email || '') + ' · ' + (S.admin ? 'Admin' : 'Member') + ' · App version ' + APP_VERSION));
    const acts = el('div', 'acts'); acts.style.justifyContent = 'flex-start';
    if (S.admin) { const t = el('button', 'btn go', 'Team'); t.onclick = () => { close(); openTeam(); }; acts.appendChild(t); }
    const cp = el('button', 'btn', 'Change password'); cp.onclick = () => { close(); changePw(); };
    const so = el('button', 'btn', 'Sign out'); so.onclick = () => { close(); S.fb.signOut(); };
    const c = el('button', 'btn', 'Close'); c.onclick = close;
    acts.append(cp, so, c); box.appendChild(acts);
  });
  function field(label, type, value) { const l = el('label'); l.style.cssText = 'display:grid;gap:4px;font-weight:600;font-size:14px'; l.appendChild(document.createTextNode(label)); const i = el('input'); i.type = type; i.value = value || ''; i.style.cssText = 'min-height:46px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);font-size:16px;font-weight:400'; l.appendChild(i); return [l, i]; }
  function changePw() {
    modal((box, close) => {
      box.appendChild(el('h3', '', 'Change password'));
      const [l1, oldI] = field('Current password', 'password'); const [l2, newI] = field('New password (6+ characters)', 'password');
      const err = el('p', 'note'); box.append(l1, l2, err);
      const acts = el('div', 'acts'); const c = el('button', 'btn', 'Cancel'); c.onclick = close;
      const ok = el('button', 'btn go', 'Save'); ok.onclick = async () => { ok.disabled = true; try { await S.fb.changePassword(oldI.value, newI.value); close(); toast('Password changed.'); } catch (e) { err.textContent = authMsg(e); } finally { ok.disabled = false; } };
      acts.append(c, ok); box.appendChild(acts);
    });
  }
  function openTeam() {
    let unsub = null;
    const closeM = modal((box, close) => {
      box.appendChild(el('h3', '', 'Team'));
      box.appendChild(el('p', 'note', 'Admins can add and edit songs and shared setlists. Members can open songs, transpose, and make their own setlists.'));
      const ul = el('ul', 'list'); box.appendChild(ul);
      unsub = S.fb.watchUsers((users) => {
        ul.textContent = '';
        users.sort((a, b) => (a.name || '').localeCompare(b.name || '')).forEach((u) => {
          const li = el('li'); const m = el('div', 'main'); m.appendChild(el('span', 't', u.name || u.email)); m.appendChild(el('span', 's', u.email || '')); li.appendChild(m);
          if (u.id === S.uid) { li.appendChild(el('span', 'note', 'You · Admin')); }
          else {
            const sel = el('select'); sel.style.cssText = 'min-height:40px;border-radius:10px;border:1px solid var(--line);background:var(--btn);padding:0 8px';
            sel.append(new Option('Member', 'member'), new Option('Admin', 'admin')); sel.value = u.role === 'admin' ? 'admin' : 'member';
            sel.onchange = async () => { try { await S.fb.setRole(u.id, sel.value); toast((u.name || 'They') + ' is now ' + (sel.value === 'admin' ? 'an admin.' : 'a member.')); } catch (e) { toast(authMsg(e)); } };
            const rm = el('button', 'btn danger', 'Remove'); rm.onclick = async () => { if (await confirmBox('Remove ' + (u.name || u.email) + '?', 'They lose access right away. Their own setlists stay saved.', 'Remove')) { try { await S.fb.removeUser(u.id); } catch (e) { toast(authMsg(e)); } } };
            li.append(sel, rm);
          }
          ul.appendChild(li);
        });
      }, (e) => { console.warn(e); });
      box.appendChild(el('h3', '', 'Add a person'));
      const [l1, nameI] = field('Name', 'text'); const [l2, emailI] = field('Email', 'email'); const [l3, pwI] = field('Temporary password', 'text', randPw());
      const roleL = el('label'); roleL.style.cssText = 'display:grid;gap:4px;font-weight:600;font-size:14px'; roleL.appendChild(document.createTextNode('Role'));
      const roleS = el('select'); roleS.style.cssText = 'min-height:46px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);font-size:16px'; roleS.append(new Option('Member', 'member'), new Option('Admin', 'admin')); roleL.appendChild(roleS);
      const err = el('p', 'note'); box.append(l1, l2, l3, roleL, err);
      const acts = el('div', 'acts'); const c = el('button', 'btn', 'Close'); c.onclick = close;
      const add = el('button', 'btn go', 'Add person');
      add.onclick = async () => {
        if (!nameI.value.trim() || !emailI.value.trim()) { err.textContent = 'Enter a name and an email.'; return; }
        add.disabled = true; err.textContent = '';
        try {
          await S.fb.createUser(nameI.value, emailI.value, pwI.value, roleS.value);
          const msg = 'Half Step: ' + location.href.split('#')[0] + '\nEmail: ' + emailI.value.trim() + '\nPassword: ' + pwI.value;
          err.textContent = 'Added. Send them this:\n' + msg; err.style.whiteSpace = 'pre-wrap';
          try { await navigator.clipboard.writeText(msg); err.textContent += '\n(Copied.)'; } catch (e) { }
          nameI.value = ''; emailI.value = ''; pwI.value = randPw();
        } catch (e) { console.warn(e); err.textContent = authMsg(e); }
        finally { add.disabled = false; }
      };
      acts.append(c, add); box.appendChild(acts);
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(document.querySelector('#modalHost .modal')) && unsub) { unsub(); unsub = null; obs.disconnect(); } });
    obs.observe($('modalHost'), { childList: true });
    return closeM;
  }

  /* ---------- tabs, admin, start ---------- */
  function tab(which) {
    $('tabSongs').setAttribute('aria-selected', String(which === 'songs'));
    $('tabPerform').setAttribute('aria-selected', String(which === 'perform'));
    $('tabPick').setAttribute('aria-selected', String(which === 'pick'));
    $('pSongs').hidden = which !== 'songs'; $('pPerform').hidden = which !== 'perform'; $('pPick').hidden = which !== 'pick';
    if (which !== 'songs' && lib.selecting) $('selDone').onclick();
    try { localStorage.setItem('hs.tab', which); } catch (e) { }
  }
  $('tabSongs').onclick = () => tab('songs');
  $('tabPerform').onclick = () => tab('perform');
  $('tabPick').onclick = () => tab('pick');
  function applyAdmin() {
    $('newBtn').hidden = !S.admin; $('impBtn').hidden = !S.admin; $('bakBtn').hidden = !S.admin; $('newSet').hidden = S.mode === 'fb' && !S.profile; $('selBtn').hidden = S.mode === 'fb' && !S.profile;
    $('acctBtn').hidden = S.mode !== 'fb' || !S.uid;
    $('selKey').hidden = !S.admin; $('selDel').hidden = !S.admin; $('selTags').hidden = !S.admin; $('selLink').hidden = !S.admin; $('selOrig').hidden = !S.admin;
    if (player.open) showSong(false);
    renderSetEditor();
  }
  S.listeners.push(() => {
    renderSongs(); renderSets(); renderSetEditor();
    if (player.open && player.ctx.kind === 'set') { const st = S.set(player.ctx.id); if (st) player.ctx.name = st.name; }
    if (player.open) showSong(false);
  });
  // sticky top: keep the mode switch and the songs search bar under the header while scrolling
  const stickTops = () => { const r = document.documentElement.style; r.setProperty('--hh', document.querySelector('header.top').offsetHeight + 'px'); r.setProperty('--mh', $('mbw').offsetHeight + 'px'); };
  window.addEventListener('resize', stickTops); stickTops();
  applyMode(); renderPickTags();
  tab(['perform', 'pick'].includes(localStorage.getItem('hs.tab')) ? localStorage.getItem('hs.tab') : 'songs');
  renderSongs(); renderSets();
  S.init().then(applyAdmin);
}
