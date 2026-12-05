/* Chord detection, transposition and layout. Pure functions, no DOM. */
(function (root) {
  'use strict';
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var SOL_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  var SOL_FLAT = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  var LETTER_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SOL_IDX = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };

  var NOTE = '(?:([A-G])|(Do|DO|do|Re|RE|re|Mi|MI|mi|Fa|FA|fa|Sol|SOL|sol|La|LA|la|Si|SI|si))([#b♯♭]?)';
  var SUFFIX = '((?:maj|Maj|MAJ|min|m|M|dim|aug|sus|add|no|alt|°|º|ø|Δ|\\+|-|\\d+|[#b♯♭]\\d+|\\(|\\)|,)*)';
  var CHORD_RE = new RegExp('^' + NOTE + SUFFIX + '(?:/' + NOTE + ')?$');
  var NEUTRAL_RE = /^(\|+:?|:?\|+|-+|\/+|x\d+|\d+x|\(x\d+\)|\(\d+x\)|N\.?C\.?|%|\.{2,}|\(|\)|\*+|~)$/i;
  var LABEL_RE = /^\s*([A-Za-zÀ-ſ][A-Za-zÀ-ſ .]{0,20}\d?)\s*:/;

  function stripParens(t) {
    var m = /^([\(\[]*)(.*?)([\)\]]*[.,]?)$/.exec(t);
    return { pre: m[1], core: m[2], post: m[3] };
  }

  function parseChord(core) {
    var m = CHORD_RE.exec(core);
    if (!m) return null;
    // Solfege without anything else must be in title case or upper case; reject "do" "la" in lower case unless they carry a suffix
    if (m[2] && m[2] === m[2].toLowerCase() && !m[4]) return null;
    return m;
  }
  function isChordToken(tok) {
    var p = stripParens(tok);
    if (!p.core) return false;
    return !!parseChord(p.core);
  }

  // Is this line a chord line?
  function isChordLine(line) {
    var s = line.replace(LABEL_RE, ' ');
    var toks = s.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    var chords = 0, other = 0, solOnly = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (NEUTRAL_RE.test(t)) continue;
      var p = stripParens(t);
      if (!p.core && (p.pre || p.post)) continue;
      // tokens like "C-G" or "C/G-D" joined by dashes
      var parts = p.core.split(/-(?=[A-GDRMFSL])/);
      var ok = parts.every(function (x) { return !!parseChord(x); });
      if (ok) { chords++; if (/^(Do|Re|Mi|Fa|Sol|La|Si)$/i.test(p.core)) solOnly++; } else other++;
    }
    if (!chords) return false;
    // Lines made only of bare solfege words ("Si", "La") could be lyrics: need at least 2 or a suffixed one
    if (solOnly === chords && chords === 1 && other === 0 && toks.length === 1) return true;
    return chords / (chords + other) >= 0.75;
  }

  function nameFor(idx, sol, pref, upper, lower) {
    idx = ((idx % 12) + 12) % 12;
    var n = sol ? (pref === 'flat' ? SOL_FLAT : SOL_SHARP)[idx] : (pref === 'flat' ? FLAT : SHARP)[idx];
    if (sol && upper) n = n.replace(/^(Do|Re|Mi|Fa|Sol|La|Si)/, function (x) { return x.toUpperCase(); });
    return n;
  }
  function noteIdx(letter, sol, acc) {
    var i = letter ? LETTER_IDX[letter] : SOL_IDX[sol.toLowerCase()];
    if (acc === '#' || acc === '♯') i++;
    if (acc === 'b' || acc === '♭') i--;
    return i;
  }

  function transposeChord(core, n, pref) {
    var parts = core.split(/-(?=[A-GDRMFSL])/);
    if (parts.length > 1) return parts.map(function (p) { return transposeChord(p, n, pref); }).join('-');
    var m = parseChord(core);
    if (!m) return core;
    var sol = !!m[2];
    var upper = sol && m[2] === m[2].toUpperCase();
    var out = nameFor(noteIdx(m[1], m[2], m[3]) + n, sol, pref, upper);
    out += m[4] || '';
    if (m[5] || m[6]) {
      var bsol = !!m[6];
      out += '/' + nameFor(noteIdx(m[5], m[6], m[7]) + n, bsol, pref, bsol && m[6] === m[6].toUpperCase());
    }
    return out;
  }

  function transposeToken(tok, n, pref) {
    if (NEUTRAL_RE.test(tok)) return tok;
    var p = stripParens(tok);
    if (!p.core) return tok;
    var parts = p.core.split(/-(?=[A-GDRMFSL])/);
    if (!parts.every(function (x) { return !!parseChord(x); })) return tok;
    return p.pre + transposeChord(p.core, n, pref) + p.post;
  }

  // Rebuild a chord line, keeping each token at its column (never moving left), pushing right on collisions.
  function placeTokens(tokens) {
    var out = '', cursor = 0;
    tokens.forEach(function (t, i) {
      var pos = Math.max(t.col, i ? cursor + 1 : 0);
      while (out.length < pos) out += ' ';
      out += t.text;
      cursor = out.length;
    });
    return out;
  }

  function tokensOf(line) {
    var toks = [], re = /\S+/g, m;
    var lab = LABEL_RE.exec(line);
    var start = 0;
    if (lab) { toks.push({ col: line.indexOf(lab[0].trim()[0]), text: lab[0].trim() }); start = lab[0].length; }
    re.lastIndex = start;
    while ((m = re.exec(line))) toks.push({ col: m.index, text: m[0] });
    return toks;
  }

  function transposeLine(line, n, pref) {
    if (!n || !isChordLine(line)) return line;
    var toks = tokensOf(line).map(function (t, i) {
      return { col: t.col, text: (i === 0 && /:$/.test(t.text)) ? t.text : transposeToken(t.text, n, pref) };
    });
    return placeTokens(toks);
  }

  function transposeText(text, n, pref) {
    return text.split('\n').map(function (l) { return transposeLine(l, n, pref); }).join('\n');
  }

  function firstChord(text) {
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (!isChordLine(lines[i])) continue;
      var toks = tokensOf(lines[i]);
      for (var j = 0; j < toks.length; j++) {
        var p = stripParens(toks[j].text);
        var m = parseChord(p.core.split('-')[0]);
        if (m) return { m: m, core: p.core };
      }
    }
    return null;
  }
  // Key label like "G" or "Em" (root + minor flag) after shifting n.
  function keyLabel(text, n, pref) {
    var f = firstChord(text);
    if (!f) return '';
    var m = f.m, sol = !!m[2];
    var minor = /^(m(?!aj)|min|-)/.test(m[4] || '');
    return nameFor(noteIdx(m[1], m[2], m[3]) + n, sol, pref, sol && m[2] === m[2].toUpperCase()) + (minor ? 'm' : '');
  }

  /* ---------- Layout from positioned text ----------
     lines: [{ text, xs: [x of each char], end: x after last char }]
     Chord lines are re-spaced so each chord sits over the lyric character that was under it in the source. */
  function layout(lines, charW, minX) {
    var out = [];
    function pad(l) {
      if (!l.text.length) return 0;
      return Math.max(0, Math.round((l.xs[0] - minX) / charW));
    }
    function colFromLyric(Y, X) {
      var p = pad(Y), xs = Y.xs, n = xs.length;
      if (!n) return Math.max(0, Math.round((X - minX) / charW));
      if (X >= Y.end) return p + n + Math.round((X - Y.end) / charW);
      if (X <= xs[0]) return Math.max(0, p - Math.round((xs[0] - X) / charW));
      var best = 0;
      for (var i = 0; i < n; i++) { if (xs[i] <= X + charW * 0.35) best = i; else break; }
      return p + best;
    }
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i];
      if (!L.text.trim()) { out.push(''); continue; }
      if (!isChordLine(L.text)) {
        out.push(' '.repeat(pad(L)) + L.text.replace(/\s+$/, ''));
        continue;
      }
      var Y = lines[i + 1] && lines[i + 1].text.trim() && !isChordLine(lines[i + 1].text) ? lines[i + 1] : null;
      var toks = tokensOf(L.text).map(function (t) {
        var X = L.xs[t.col];
        var col = Y ? colFromLyric(Y, X) : Math.max(0, Math.round((X - minX) / charW));
        return { col: col, text: t.text };
      });
      out.push(placeTokens(toks));
    }
    // trim leading/trailing blank lines, squeeze 3+ blanks
    return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
  }

  var api = {
    isChordLine: isChordLine, isChordToken: isChordToken, transposeText: transposeText,
    transposeLine: transposeLine, transposeChord: transposeChord, transposeToken: transposeToken, tokensOf: tokensOf, keyLabel: keyLabel, layout: layout
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CT = api;
})(this);
