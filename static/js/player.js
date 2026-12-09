(function () {
  'use strict';

  var PREF_KEY = 'recording-player:subtitles';
  var NAMES_KEY = 'recording-player:speaker-names';

  var MIN_TURN_WORDS = 120;
  var MIN_PARAGRAPH_WORDS = 40;
  var PAUSE_S = 1.0;
  var SOFT_MAX_WORDS = 150;
  var HARD_MAX_WORDS = 250;
  var SENTENCE_END = /[.?!]["')\]]*$/;

  var player = document.getElementById('player');
  if (!player) return;

  var $ = function (id) { return document.getElementById(id); };
  var video = $('video');
  var toggle = $('toggle');
  var track = null;
  var trackEl = null;
  var vttText = null;
  var namesToggle = $('names');
  var namesOn = readNamesPref();

  function readPref() {
    try { return localStorage.getItem(PREF_KEY) !== 'off'; } catch (e) { return true; }
  }

  function writePref(on) {
    try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch (e) { return; }
  }

  function readNamesPref() {
    try { return localStorage.getItem(NAMES_KEY) !== 'off'; } catch (e) { return true; }
  }

  function writeNamesPref(on) {
    try { localStorage.setItem(NAMES_KEY, on ? 'on' : 'off'); } catch (e) { return; }
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function basename(url) {
    return decodeURIComponent(url.split('?')[0].split('/').pop());
  }

  function extOf(name) {
    var i = name.lastIndexOf('.');
    return i > 0 ? name.slice(i + 1).toLowerCase() : '';
  }

  function clock(sec) {
    var s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' : '') + (h && m < 10 ? '0' : '') + m + ':' + ('0' + s % 60).slice(-2);
  }

  function found(r) {
    return r.ok && !/text\/html/i.test(r.headers.get('Content-Type') || '');
  }

  function get(url, as) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!found(r)) throw new Error(r.status);
      return as === 'json' ? r.json() : r.text();
    });
  }

  function exists(url) {
    return fetch(url, { method: 'HEAD', cache: 'no-cache' })
      .then(found, function () { return false; });
  }

  var ORDER = ['video', 'slides', 'subtitles', 'text', 'data'];
  var LABELS = { video: 'Video', slides: 'Slides', subtitles: 'Subtitles', text: 'Transcript', data: 'Transcript data' };

  function addDownload(kind, url) {
    var list = $('files');
    var a = el('a', 'file');
    a.href = url;
    var name = basename(url);
    if (/^https?:/.test(url) && url.indexOf(location.origin) !== 0) {
      a.target = '_blank';
      a.rel = 'noopener';
    } else {
      a.download = name;
    }
    a.title = name;
    a.appendChild(el('span', null, LABELS[kind]));
    var ext = extOf(name);
    if (ext) a.appendChild(el('span', 'ext', '.' + ext));
    var li = el('li');
    li.dataset.rank = ORDER.indexOf(kind);
    li.appendChild(a);
    var after = Array.prototype.filter.call(list.children, function (c) {
      return Number(c.dataset.rank) > Number(li.dataset.rank);
    })[0];
    list.insertBefore(li, after || null);
    $('downloads').hidden = false;
  }

  function srtToVtt(srt) {
    var body = srt
      .replace(/^﻿/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    return 'WEBVTT\n\n' + body;
  }

  // The transcript worker starts every cue's text with "Speaker: " (or
  // "Speaker?: " for a guess); without names, drop it.
  function withoutNames(vtt) {
    return vtt.replace(/\r\n?/g, '\n').replace(/(-->[^\n]*\n)[^\n]*?: /g, '$1');
  }

  function syncNames() {
    namesToggle.setAttribute('aria-pressed', namesOn ? 'true' : 'false');
    $('names-label').textContent = namesOn ? 'Names on' : 'Names off';
  }

  // (Re)builds the <track> from vttText, keeping subtitles on or off as they were.
  function installTrack() {
    var reloading = !!trackEl;
    var on = reloading ? track.mode === 'showing' : readPref();
    if (reloading) {
      URL.revokeObjectURL(trackEl.src);
      trackEl.remove();
    }
    var t = document.createElement('track');
    t.kind = 'subtitles';
    t.label = 'Transcript';
    t.src = URL.createObjectURL(new Blob([namesOn ? vttText : withoutNames(vttText)], { type: 'text/vtt' }));
    video.appendChild(t);
    trackEl = t;
    track = t.track;
    if (!reloading) video.textTracks.addEventListener('change', syncToggle);
    setSubtitles(on);
  }

  function syncToggle() {
    var on = !!track && track.mode === 'showing';
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    $('toggle-label').textContent = on ? 'Subtitles on' : 'Subtitles off';
  }

  function setSubtitles(on) {
    if (track) track.mode = on ? 'showing' : 'hidden';
    syncToggle();
  }

  function loadSubtitles(url) {
    return get(url).then(function (text) {
      if (text.indexOf('-->') === -1) throw new Error('not subtitles');
      vttText = /^﻿?WEBVTT/.test(text) ? text : srtToVtt(text);
      installTrack();
      syncNames();
      namesToggle.hidden = false;
      $('bar').hidden = false;
      addDownload('subtitles', url);
    });
  }

  toggle.addEventListener('click', function () {
    var on = !(track && track.mode === 'showing');
    writePref(on);
    setSubtitles(on);
  });

  namesToggle.addEventListener('click', function () {
    namesOn = !namesOn;
    writeNamesPref(namesOn);
    syncNames();
    if (vttText !== null) installTrack();
  });

  function breaks(words) {
    if (words.length <= MIN_TURN_WORDS) return [0];
    var out = [0];
    for (var k = 1; k < words.length; k++) {
      var n = k - out[out.length - 1];
      var prev = words[k - 1];
      var end = SENTENCE_END.test(prev.word);
      var pause = words[k].start - prev.end;
      if ((end && ((n >= MIN_PARAGRAPH_WORDS && pause >= PAUSE_S) || n >= SOFT_MAX_WORDS)) ||
          n >= HARD_MAX_WORDS) {
        out.push(k);
      }
    }
    if (out.length > 1 && words.length - out[out.length - 1] < MIN_PARAGRAPH_WORDS / 2) out.pop();
    return out;
  }

  function paragraphs(t) {
    var whole = [{ start: t.start, text: t.text }];
    var words = t.words || [];
    var tokens = t.text.split(/\s+/).filter(Boolean);
    if (tokens.length !== words.length) return whole;
    var starts = breaks(words);
    if (starts.length < 2) return whole;
    return starts.map(function (k, j) {
      var next = j + 1 < starts.length ? starts[j + 1] : tokens.length;
      return { start: k === 0 ? t.start : words[k].start, text: tokens.slice(k, next).join(' ') };
    });
  }

  function paraRow(li, start) {
    var row = el('div', 'para');
    row.dataset.start = start;
    var b = el('button', 'ts', clock(start));
    b.type = 'button';
    b.title = 'Play from here';
    b.addEventListener('click', function () {
      video.currentTime = start;
      if (video.paused) video.play();
    });
    row.appendChild(b);
    var body = el('div', 'body');
    row.appendChild(body);
    li.appendChild(row);
    return body;
  }

  function renderTurn(t) {
    var li = el('li', 'turn');
    var guess = t.confidence === 'low';
    var paras = paragraphs(t);
    paras.forEach(function (q, k) {
      var p = el('div');
      if (k === 0) p.appendChild(el('span', 'who', t.speaker + (guess ? '?' : '')));
      p.appendChild(document.createTextNode(q.text));
      if (t.edited && k === paras.length - 1) p.appendChild(el('span', 'tag', 'edited'));
      paraRow(li, q.start).appendChild(p);
    });
    return li;
  }

  var rows = [];
  var currentRow = null;
  function highlight() {
    var t = video.currentTime, lo = 0, hi = rows.length - 1, hit = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (Number(rows[mid].dataset.start) <= t) { hit = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    var row = hit >= 0 ? rows[hit] : null;
    if (row === currentRow) return;
    if (currentRow) currentRow.classList.remove('current');
    currentRow = row;
    if (row) row.classList.add('current');
  }

  function loadTranscript(url) {
    return get(url, 'json').then(function (doc) {
      if (!doc || !Array.isArray(doc.turns) || !doc.turns.length) throw new Error('no turns');
      var list = $('turns');
      doc.turns.forEach(function (t) { list.appendChild(renderTurn(t)); });
      rows = list.querySelectorAll('.para');
      var edited = doc.turns.some(function (t) { return t.edited; });
      $('provenance').textContent = edited ? 'Machine transcript, corrected by hand' : 'Machine transcript';
      $('transcript').hidden = false;
      video.addEventListener('timeupdate', highlight);
      video.addEventListener('seeked', highlight);
      highlight();
      addDownload('data', url);
    });
  }

  function ignore() {}

  var d = player.dataset;
  addDownload('video', d.video);
  (d.slides ? JSON.parse(d.slides) : []).forEach(function (url) { addDownload('slides', url); });
  if (d.subtitles) loadSubtitles(d.subtitles).catch(ignore);
  if (d.transcript) loadTranscript(d.transcript).catch(ignore);
  if (d.transcriptText) {
    exists(d.transcriptText).then(function (ok) { if (ok) addDownload('text', d.transcriptText); });
  }
})();
