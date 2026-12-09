/* Chord diagrams: guitar shapes (5 CAGED-style variations) and piano voicings (5 variations). Pure functions + SVG strings. */
(function (root) {
  'use strict';
  var LET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SOL = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var TUNING = [4, 9, 2, 7, 11, 4]; // E A D G B e

  // intervals of each chord type, in semitones from the root
  var TONES = {
    maj: [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9],
    m7b5: [0, 3, 6, 10], aug: [0, 4, 8], sus4: [0, 5, 7], sus2: [0, 2, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 9: [0, 4, 7, 10, 14],
    add9: [0, 4, 7, 14], '7sus4': [0, 5, 7, 10], 5: [0, 7], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], mmaj7: [0, 3, 7, 11]
  };
  var NAMES = { maj: 'major', m: 'minor', 7: 'dominant 7th', maj7: 'major 7th', m7: 'minor 7th', dim: 'diminished', dim7: 'diminished 7th', m7b5: 'half-diminished', aug: 'augmented', sus4: 'suspended 4th', sus2: 'suspended 2nd', 6: 'major 6th', m6: 'minor 6th', 9: 'dominant 9th', add9: 'add 9', '7sus4': '7th suspended 4th', 5: 'power chord', m9: 'minor 9th', maj9: 'major 9th', mmaj7: 'minor major 7th' };

  // Guitar shapes written in open position: [frets E A D G B e] (-1 = don't play), and the root note of that open shape.
  // Each one is slid up the neck to reach any root: the C, A, G, E and D shapes.
  var S = function (root, frets) { return { r: LET[root], f: frets }; };
  var SHAPES = {
    maj: [S('E', [0, 2, 2, 1, 0, 0]), S('A', [-1, 0, 2, 2, 2, 0]), S('C', [-1, 3, 2, 0, 1, 0]), S('D', [-1, -1, 0, 2, 3, 2]), S('G', [3, 2, 0, 0, 0, 3])],
    m: [S('E', [0, 2, 2, 0, 0, 0]), S('A', [-1, 0, 2, 2, 1, 0]), S('D', [-1, -1, 0, 2, 3, 1]), S('C', [-1, 3, 1, 0, 1, 3]), S('G', [3, 1, 0, 0, 3, 3])],
    7: [S('E', [0, 2, 0, 1, 0, 0]), S('A', [-1, 0, 2, 0, 2, 0]), S('D', [-1, -1, 0, 2, 1, 2]), S('C', [-1, 3, 2, 3, 1, 0]), S('G', [3, 2, 0, 0, 0, 1])],
    m7: [S('E', [0, 2, 0, 0, 0, 0]), S('A', [-1, 0, 2, 0, 1, 0]), S('D', [-1, -1, 0, 2, 1, 1]), S('C', [-1, 3, 1, 3, 1, -1]), S('G', [3, 1, 3, 3, 3, 3])],
    maj7: [S('E', [0, 2, 1, 1, 0, 0]), S('A', [-1, 0, 2, 1, 2, 0]), S('D', [-1, -1, 0, 2, 2, 2]), S('C', [-1, 3, 2, 0, 0, 0]), S('G', [3, 2, 0, 0, 0, 2])],
    dim: [S('A', [-1, 0, 1, 2, 1, -1]), S('E', [0, 1, 2, 0, -1, -1]), S('D', [-1, -1, 0, 1, 3, 1]), S('C', [-1, 3, 4, 5, 4, -1]), S('G', [3, 4, 5, 3, -1, -1])],
    dim7: [S('A', [-1, 0, 1, 2, 1, 2]), S('E', [0, 1, 2, 0, 2, 0]), S('D', [-1, -1, 0, 1, 0, 1]), S('C', [-1, 3, 4, 2, 4, 2]), S('G', [3, -1, 2, 3, 2, -1])],
    m7b5: [S('A', [-1, 0, 1, 0, 1, -1]), S('E', [0, 1, 0, 0, 3, 0]), S('D', [-1, -1, 0, 1, 1, 1]), S('C', [-1, 3, 4, 3, 4, -1]), S('G', [3, -1, 3, 3, 2, -1])],
    aug: [S('E', [0, 3, 2, 1, 1, 0]), S('A', [-1, 0, 3, 2, 2, 1]), S('D', [-1, -1, 0, 3, 3, 2]), S('C', [-1, 3, 2, 1, 1, 0]), S('G', [3, 2, 1, 0, 0, 3])],
    sus4: [S('E', [0, 2, 2, 2, 0, 0]), S('A', [-1, 0, 2, 2, 3, 0]), S('D', [-1, -1, 0, 2, 3, 3]), S('C', [-1, 3, 3, 0, 1, 1]), S('G', [3, 3, 0, 0, 1, 3])],
    sus2: [S('E', [0, 2, 4, 4, 0, 0]), S('A', [-1, 0, 2, 2, 0, 0]), S('D', [-1, -1, 0, 2, 3, 0]), S('C', [-1, 3, 0, 0, 3, 3]), S('G', [3, 0, 0, 2, 3, 3])],
    6: [S('E', [0, 2, 2, 1, 2, 0]), S('A', [-1, 0, 2, 2, 2, 2]), S('D', [-1, -1, 0, 2, 0, 2]), S('C', [-1, 3, 2, 2, 1, 0]), S('G', [3, 2, 0, 0, 0, 0])],
    m6: [S('E', [0, 2, 2, 0, 2, 0]), S('A', [-1, 0, 2, 2, 1, 2]), S('D', [-1, -1, 0, 2, 0, 1]), S('C', [-1, 3, 1, 2, 1, 3]), S('G', [3, 1, 0, 0, 3, 0])],
    9: [S('E', [0, 2, 0, 1, 0, 2]), S('A', [-1, 0, 2, 4, 2, 3]), S('G', [3, 2, 3, 2, 3, -1]), S('C', [-1, 3, 2, 3, 3, 3]), S('G', [3, -1, 3, 2, 0, 1])],
    add9: [S('E', [0, 2, 2, 1, 0, 2]), S('A', [-1, 0, 2, 4, 2, 0]), S('G', [3, -1, 0, 2, 0, 3]), S('C', [-1, 3, 2, 0, 3, 0]), S('G', [3, 2, 0, 2, 0, 3])],
    '7sus4': [S('E', [0, 2, 0, 2, 0, 0]), S('A', [-1, 0, 2, 0, 3, 0]), S('D', [-1, -1, 0, 2, 1, 3]), S('C', [-1, 3, 3, 3, 1, 1]), S('G', [3, 3, 0, 0, 1, 1])],
    5: [S('E', [0, 2, 2, -1, -1, -1]), S('A', [-1, 0, 2, 2, -1, -1]), S('D', [-1, -1, 0, 2, 3, -1]), S('C', [-1, 3, 5, 5, -1, -1]), S('G', [3, 5, 5, -1, -1, -1])]
  };
  var GUITAR_FALLBACK = { m9: 'm7', maj9: 'maj7', mmaj7: 'm' };

  function qualityOf(suf) {
    var s = (suf || '').replace(/[()]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b');
    var map = [
      [/^$|^M$|^maj$|^Maj$/, 'maj'], [/^(m|min|-)$/, 'm'], [/^7$/, '7'], [/^(maj7|Maj7|M7|Δ7?|7M|ma7)$/, 'maj7'],
      [/^(m7|min7|-7)$/, 'm7'], [/^(dim|°|º|o)$/, 'dim'], [/^(dim7|°7|º7|o7)$/, 'dim7'], [/^(m7b5|ø7?|-7b5|min7b5)$/, 'm7b5'],
      [/^(aug|\+|\+5|#5|aug5)$/, 'aug'], [/^(sus4?|4)$/, 'sus4'], [/^(sus2|2sus)$/, 'sus2'], [/^6$/, '6'], [/^(m6|min6|-6)$/, 'm6'],
      [/^(9|7\/9)$/, '9'], [/^(add9|add2|2|9add)$/, 'add9'], [/^(7sus4?|7sus)$/, '7sus4'], [/^5$/, '5'], [/^(m9|min9|-9)$/, 'm9'],
      [/^(maj9|M9|Δ9)$/, 'maj9'], [/^(mmaj7|mMaj7|m\/maj7|mM7|minmaj7)$/, 'mmaj7'],
      [/^(11|13|7b9|7#9|7b5|7#5|7#11|9sus4)$/, '7'], [/^(m11|m13|m7b9)$/, 'm7'], [/^(maj11|maj13|maj7#11)$/, 'maj7'], [/^(madd9|madd2|m2)$/, 'm'], [/^(6\/9|69)$/, '6']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(s)) return map[i][1];
    if (/^m/.test(s) && !/^maj/.test(s)) return /7/.test(s) ? 'm7' : 'm';
    if (/7/.test(s)) return '7';
    return 'maj';
  }
  function noteOf(letter, acc) {
    var i = LET[letter] !== undefined ? LET[letter] : SOL[(letter || '').toLowerCase()];
    if (i === undefined) return null;
    if (acc === '#' || acc === '♯') i += 1; else if (acc === 'b' || acc === '♭') i -= 1;
    return (i + 12) % 12;
  }
  var RE = /^([A-G]|Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI)([#b♯♭]?)(.*?)(?:\/([A-G]|Do|Re|Mi|Fa|Sol|La|Si)([#b♯♭]?))?$/;
  function parse(name) {
    var t = String(name || '').replace(/^[\(\[]+|[\)\],.]+$/g, '').trim();
    var m = RE.exec(t); if (!m) return null;
    var r = noteOf(m[1].length > 1 ? m[1].toLowerCase() : m[1], m[2]); if (r === null) return null;
    var q = qualityOf(m[3]);
    var bass = m[4] ? noteOf(m[4].length > 1 ? m[4].toLowerCase() : m[4], m[5]) : null;
    var flat = m[2] === 'b' || m[2] === '♭' || (m[4] && (m[5] === 'b' || m[5] === '♭'));
    return { name: t, root: r, q: q, bass: bass, flat: !!flat, tones: TONES[q].map(function (x) { return (r + x) % 12; }), label: NAMES[q] };
  }
  var nn = function (i, flat) { return (flat ? FLAT : SHARP)[(i % 12 + 12) % 12]; };

  // Guitar: slide each shape to the root, then sort from the bottom of the neck up
  function guitar(c) {
    var q = SHAPES[c.q] ? c.q : (GUITAR_FALLBACK[c.q] || 'maj');
    var out = SHAPES[q].map(function (sh) {
      var s = (c.root - sh.r + 12) % 12;
      var f = sh.f.map(function (x) { return x < 0 ? -1 : x + s; });
      if (Math.max.apply(null, f) > 15) f = f.map(function (x) { return x < 0 ? -1 : x - 12; });
      if (Math.min.apply(null, f.filter(function (x) { return x >= 0; })) < 0) f = sh.f.map(function (x) { return x < 0 ? -1 : x + s; });
      return f;
    });
    if (c.bass !== null && c.bass !== c.root) out = out.map(function (f) { return slash(f, c.bass); });
    var seen = {}, uniq = [];
    out.forEach(function (f) { var k = f.join(','); if (!seen[k]) { seen[k] = 1; uniq.push(f); } });
    // repeated shapes: add the same shape 12 frets higher (or lower) so there are always 5 to choose from
    for (var i = 0; uniq.length < 5 && i < out.length; i++) {
      var up = out[i].map(function (x) { return x < 0 ? -1 : x + 12; });
      if (Math.max.apply(null, up) > 20) up = out[i].map(function (x) { return x < 0 ? -1 : x - 12; });
      var k = up.join(','); if (!seen[k] && up.every(function (x) { return x >= -1; }) && up.filter(function (x) { return x === -1; }).length === out[i].filter(function (x) { return x === -1; }).length) { seen[k] = 1; uniq.push(up); }
    }
    uniq.sort(function (a, b) { return lowFret(a) - lowFret(b); });
    return uniq;
  }
  // put the bass note of a slash chord on the low E or A string when it is within reach; otherwise leave the shape as it is
  function slash(f, bass) {
    var lo = lowFret(f), hi = Math.max.apply(null, f);
    for (var s = 0; s < 2; s++) {
      var fr = (bass - TUNING[s] + 12) % 12;
      var cands = [fr, fr + 12].filter(function (x) { return x === 0 ? lo <= 4 : (x >= lo - 2 && x <= Math.max(hi, lo + 3) && Math.max(hi, x) - Math.min(lo || x, x) <= 4); });
      if (cands.length) { var g = f.slice(); g[s] = cands[0]; for (var k = 0; k < s; k++) g[k] = -1; return g; }
    }
    return f;
  }
  function lowFret(f) { var p = f.filter(function (x) { return x > 0; }); return p.length ? Math.min.apply(null, p) : 0; }

  // Piano: root position, the inversions, an open (spread) voicing and a two-hand voicing
  function piano(c) {
    var iv = TONES[c.q];
    var base = 60 + c.root - (c.root > 6 ? 12 : 0); // near middle C
    var stack = iv.map(function (x) { return base + x; });
    var out = [], labels = [];
    var names = ['Root position', '1st inversion', '2nd inversion', '3rd inversion'];
    for (var k = 0; k < Math.min(stack.length, 4); k++) {
      var v = stack.slice(k).concat(stack.slice(0, k).map(function (x) { return x + 12; }));
      while (v[0] > base + 7) v = v.map(function (x) { return x - 12; });
      out.push(v); labels.push(names[k]);
    }
    if (out.length < 4 && iv.length >= 3) { out.push([base, base + iv[2], base + iv[1] + 12]); labels.push('Open (spread)'); }
    else if (out.length < 4) { out.push(stack.map(function (x) { return x + 12; })); labels.push('Higher'); }
    out.push([base - 12].concat(stack)); labels.push('Both hands (left hand plays the root)');
    out = out.slice(0, 5); labels = labels.slice(0, 5);
    if (c.bass !== null && c.bass !== c.root) {
      out = out.map(function (v, i) {
        if (i === out.length - 1) v = v.slice(1);
        var lo = Math.min.apply(null, v), b = lo - ((lo - c.bass) % 12 + 12) % 12; if (b === lo) b -= 12;
        return [b].concat(v);
      });
      labels[labels.length - 1] = 'Both hands (left hand plays ' + nn(c.bass, c.flat) + ')';
    }
    return { voicings: out, labels: labels };
  }

  // ---------- SVG drawing ----------
  function guitarSVG(f, c) {
    var played = f.filter(function (x) { return x > 0; });
    var hi = played.length ? Math.max.apply(null, played) : 0, lo = played.length ? Math.min.apply(null, played) : 0;
    var start = hi <= 4 ? 1 : lo; // first fret drawn
    var W = 150, H = 190, x0 = 24, y0 = 34, sw = 20, fh = 28, n = 5;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="gd" role="img" aria-label="Guitar chord ' + esc(c.name) + '">';
    s += start === 1 ? '<rect x="' + x0 + '" y="' + (y0 - 4) + '" width="' + (sw * 5) + '" height="5" fill="currentColor"/>' : '<text x="' + (x0 - 6) + '" y="' + (y0 + fh * 0.65) + '" font-size="13" text-anchor="end" fill="currentColor">' + start + 'fr</text>';
    for (var i = 0; i <= n; i++) s += '<line x1="' + x0 + '" y1="' + (y0 + i * fh) + '" x2="' + (x0 + sw * 5) + '" y2="' + (y0 + i * fh) + '" stroke="currentColor" stroke-width="1.2" opacity=".6"/>';
    for (var k = 0; k < 6; k++) s += '<line x1="' + (x0 + k * sw) + '" y1="' + y0 + '" x2="' + (x0 + k * sw) + '" y2="' + (y0 + n * fh) + '" stroke="currentColor" stroke-width="1.2" opacity=".6"/>';
    // barre: lowest fret pressed on several strings, from the first to the last string at that fret
    if (lo > 0) {
      var at = []; f.forEach(function (x, k) { if (x === lo) at.push(k); });
      var cover = at.length >= 2 && f.slice(at[0], at[at.length - 1] + 1).every(function (x) { return x >= lo; });
      if (cover && at[at.length - 1] - at[0] >= 2) { var y = y0 + (lo - start + 0.5) * fh; s += '<rect x="' + (x0 + at[0] * sw - 7) + '" y="' + (y - 7) + '" width="' + ((at[at.length - 1] - at[0]) * sw + 14) + '" height="14" rx="7" class="dot"/>'; }
    }
    f.forEach(function (x, k) {
      var cx = x0 + k * sw;
      if (x < 0) s += '<text x="' + cx + '" y="' + (y0 - 12) + '" font-size="13" text-anchor="middle" fill="currentColor" opacity=".7">×</text>';
      else if (x === 0) s += '<circle cx="' + cx + '" cy="' + (y0 - 16) + '" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/>';
      else { var cy = y0 + (x - start + 0.5) * fh; var note = (TUNING[k] + x) % 12; s += '<circle cx="' + cx + '" cy="' + cy + '" r="8" class="dot' + (note === c.root ? ' root' : '') + '"/>'; }
      if (x >= 0) s += '<text x="' + cx + '" y="' + (y0 + n * fh + 16) + '" font-size="10" text-anchor="middle" fill="currentColor" opacity=".75">' + nn(TUNING[k] + x, c.flat) + '</text>';
    });
    return s + '</svg>';
  }
  function pianoSVG(v, c) {
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    var from = lo - ((lo % 12) + 12) % 12; // C at or below
    var to = hi + (11 - ((hi % 12) + 12) % 12);
    if (to - from < 23) to = from + 23;
    var whites = []; for (var m = from; m <= to; m++) if ([1, 3, 6, 8, 10].indexOf(((m % 12) + 12) % 12) < 0) whites.push(m);
    var ww = 22, W = whites.length * ww, H = 120, bh = 72, bw = 14;
    var on = {}; v.forEach(function (x) { on[x] = 1; });
    var s = '<svg viewBox="0 0 ' + (W + 2) + ' ' + (H + 2) + '" class="pd" role="img" aria-label="Piano chord ' + esc(c.name) + '">';
    whites.forEach(function (m, i) {
      s += '<rect x="' + (1 + i * ww) + '" y="1" width="' + ww + '" height="' + H + '" class="wk' + (on[m] ? ' on' + ((m % 12 + 12) % 12 === c.root ? ' root' : '') : '') + '" rx="3"/>';
      if (on[m]) s += '<text x="' + (1 + i * ww + ww / 2) + '" y="' + (H - 9) + '" font-size="10" text-anchor="middle" class="kl">' + nn(m, c.flat) + '</text>';
    });
    whites.forEach(function (m, i) {
      var b = m + 1; if ([1, 3, 6, 8, 10].indexOf(((b % 12) + 12) % 12) < 0 || b > to) return;
      var x = 1 + (i + 1) * ww - bw / 2;
      s += '<rect x="' + x + '" y="1" width="' + bw + '" height="' + bh + '" class="bk' + (on[b] ? ' on' + ((b % 12 + 12) % 12 === c.root ? ' root' : '') : '') + '" rx="2"/>';
      if (on[b]) s += '<text x="' + (x + bw / 2) + '" y="' + (bh - 8) + '" font-size="8.5" text-anchor="middle" class="kl kb">' + nn(b, c.flat) + '</text>';
    });
    return s + '</svg>';
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }

  var api = { parse: parse, guitar: guitar, piano: piano, guitarSVG: guitarSVG, pianoSVG: pianoSVG, TONES: TONES, SHAPES: SHAPES, TUNING: TUNING, noteName: nn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CD = api;
})(this);
