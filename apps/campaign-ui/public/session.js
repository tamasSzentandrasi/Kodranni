(function () {
  const FOOTINGS = [
    { id: 'severeA', a: 6, b: 12 },
    { id: 'slightA', a: 6, b: 8 },
    { id: 'equal', a: 8, b: 8 },
    { id: 'slightB', a: 8, b: 6 },
    { id: 'severeB', a: 12, b: 6 },
  ];
  const MARKS = { small: '1 mark a step', skirmish: '2 marks a step', battle: '3 marks a step' };
  let sceneTimer = 0;

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function deskOn() {
    return document.documentElement.getAttribute('data-desk') === '1';
  }

  function note(text) {
    const el = document.querySelector('[data-session-note]');
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || '';
  }

  function lighten(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    function mix(channel, toward) {
      return Math.round(channel + (toward - channel) * 0.28);
    }
    const r = mix((n >> 16) & 255, 0xf4);
    const g = mix((n >> 8) & 255, 0xef);
    const b = mix(n & 255, 0xe6);
    return '#' + [r, g, b].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }

  function fills(dyeA, dyeB) {
    if (String(dyeA).toLowerCase() === String(dyeB).toLowerCase()) return { a: dyeA, b: lighten(dyeB) };
    return { a: dyeA, b: dyeB };
  }

  function markerWords(sideA, sideB, position, length) {
    if (position <= 0) return sideA + ' has collapsed.';
    if (position >= length) return sideB + ' has collapsed.';
    return 'The marker stands at ' + position + ' of ' + length + '.';
  }

  function barHtml(tide) {
    const length = tide.length || 0;
    const at = length > 0 ? (tide.position / length) * 100 : 0;
    const fill = fills(tide.dyeA, tide.dyeB);
    const marker = tide.marker || markerWords(tide.sideA, tide.sideB, tide.position, length);
    return (
      '<div class="kod-tide" style="--tide-at: ' + at.toFixed(1) + '%; --tide-a: ' + esc(fill.a) + '; --tide-b: ' + esc(fill.b) + '" aria-label="' + esc(marker) + '">' +
      '<div class="kod-tide__labels">' +
      '<span class="kod-tide__label kod-tide__label--a">' + esc(tide.sideA) + ' · 0</span>' +
      '<span class="kod-tide__label kod-tide__label--mid">' + esc(tide.position) + ' of ' + esc(length) + '</span>' +
      '<span class="kod-tide__label kod-tide__label--b">' + esc(length) + ' · ' + esc(tide.sideB) + '</span>' +
      '</div>' +
      '<div class="kod-tide__rail"><div class="kod-tide__track">' +
      '<div class="kod-tide__fill kod-tide__fill--a"></div>' +
      '<div class="kod-tide__fill kod-tide__fill--b"></div>' +
      '</div><div class="kod-tide__marker" aria-hidden="true">' +
      '<span class="kod-tide__marker-head"></span><span class="kod-tide__marker-stem"></span><span class="kod-tide__marker-foot"></span>' +
      '</div></div><p class="kod-tide__readout">' + esc(marker) + '</p></div>'
    );
  }

  // Keep in step with OMEN_NET in packages/hall-render/src/session.ts.
  const NET = [
    null,
    [1, 0, 'up'],
    [0.5, 1, 'up'],
    [1, 1, 'down'],
    [1.5, 1, 'up'],
    [0, 2, 'up'],
    [0.5, 2, 'down'],
    [1, 2, 'up'],
    [1.5, 2, 'down'],
    [2, 2, 'up'],
    [0.5, 3, 'up'],
    [1, 3, 'down'],
    [1.5, 3, 'up'],
    [0.5, 4, 'down'],
    [1, 4, 'up'],
    [1.5, 4, 'down'],
    [0.5, 5, 'up'],
    [1, 5, 'down'],
    [1.5, 5, 'up'],
    [0.5, 6, 'down'],
    [1, 6, 'up'],
  ];

  function dieHtml(die) {
    const cells = (die || []).map(function (face) {
      const seat = NET[face.face] || NET[1];
      let cls = 'omen-face';
      if (face.tone) cls += ' omen-face--' + face.tone;
      if (face.fixed) cls += ' is-locked';
      const line = face.effect ? '<span class="omen-face__line">' + esc(face.effect) + '</span>' : '';
      const title = face.effect ? ' title="' + esc(face.effect) + '"' : '';
      return '<li class="' + cls + '" data-face="' + esc(face.face) + '" data-tone="' + esc(face.tone || '') + '" data-point="' + seat[2] + '" style="--x:' + seat[0] + ';--y:' + seat[1] + '"' + title + '><span class="omen-face__n">' + esc(face.face) + '</span>' + line + '</li>';
    }).join('');
    return '<ol class="omen-die">' + cells + '</ol>';
  }

  function paint(reading) {
    if (!reading || deskOn()) return;
    const scene = document.querySelector('[data-session-scene]');
    const tide = document.querySelector('[data-session-tide]');
    if (scene && reading.die) scene.innerHTML = dieHtml(reading.die);
    if (tide) tide.innerHTML = reading.tide ? barHtml(reading.tide) : '<p data-session-tide-empty>No Tide is open.</p>';
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          note(data.error || 'Could not save');
          return null;
        }
        note('');
        if (data.reading) paint(data.reading);
        return data;
      });
    }).catch(function () {
      note('Could not save');
      return null;
    });
  }

  function restAward(kind, food, water) {
    let n = kind === 'short' ? 1 : 2;
    if (food) n += 1;
    if (!food || !water) n -= 1;
    return Math.max(0, n);
  }

  function paintAwards(band) {
    const food = band.querySelector('[data-ample="food"]');
    const water = band.querySelector('[data-ample="water"]');
    const ampleFood = food instanceof HTMLInputElement && food.checked;
    const ampleWater = water instanceof HTMLInputElement && water.checked;
    const shortBtn = band.querySelector('[data-rest-kind="short"]');
    const longBtn = band.querySelector('[data-rest-kind="long"]');
    if (shortBtn) shortBtn.textContent = 'Short rest +' + restAward('short', ampleFood, ampleWater);
    if (longBtn) longBtn.textContent = 'Long rest +' + restAward('long', ampleFood, ampleWater);
  }

  function readFaces() {
    return Array.from(document.querySelectorAll('.omen-die [data-face]')).map(function (li) {
      if (li.classList.contains('is-locked')) return null;
      let text = '';
      const line = li.querySelector('.omen-face__line');
      text = line ? line.textContent.trim() : '';
      if (!text) return null;
      let tone = li.getAttribute('data-tone') || 'mixed';
      if (tone !== 'positive' && tone !== 'negative' && tone !== 'mixed') tone = 'mixed';
      return {
        face: Number(li.getAttribute('data-face')),
        effect: text,
        tone: tone,
        hidden: li.getAttribute('data-whisper') === '1',
      };
    }).filter(Boolean);
  }

  function scheduleScene() {
    window.clearTimeout(sceneTimer);
    sceneTimer = window.setTimeout(function () {
      void post('/api/desk/table', { op: 'scene', faces: readFaces() });
    }, 160);
  }

  function setTone(li, tone) {
    li.setAttribute('data-tone', tone);
    li.classList.remove('omen-face--positive', 'omen-face--negative', 'omen-face--mixed');
    if (tone) li.classList.add('omen-face--' + tone);
    const box = lectern();
    const root = box && box.getAttribute('data-face') === li.getAttribute('data-face') ? box : li;
    root.querySelectorAll('[data-tone-pick]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-tone-pick') === tone ? 'true' : 'false');
    });
  }

  function syncLine(li, text) {
    const hit = li.querySelector('.omen-face__hit');
    if (!hit) return;
    let line = hit.querySelector('.omen-face__line');
    if (!text) {
      if (line) line.remove();
      return;
    }
    if (!line) {
      line = document.createElement('span');
      line.className = 'omen-face__line';
      hit.appendChild(line);
    }
    line.textContent = text;
  }

  function syncVeil(li, on) {
    const hit = li.querySelector('.omen-face__hit');
    if (!hit) return;
    let veil = hit.querySelector('.omen-face__veil');
    if (on && !veil) {
      veil = document.createElement('span');
      veil.className = 'omen-face__veil';
      veil.textContent = 'Whisper';
      hit.appendChild(veil);
    }
    if (!on && veil) veil.remove();
  }

  function lectern() {
    return document.querySelector('[data-omen-lectern]');
  }

  function selectedFace() {
    return document.querySelector('.omen-face.is-selected');
  }

  function restLectern() {
    const box = lectern();
    if (!box || selectedFace()) return;
    box.removeAttribute('data-face');
    const idle = box.querySelector('.omen-lectern__idle');
    const work = box.querySelector('.omen-lectern__work');
    if (idle) idle.hidden = false;
    if (work) work.hidden = true;
  }

  function closeFace(li, keep) {
    if (!li) return;
    const box = lectern();
    if (box && box.getAttribute('data-face') === li.getAttribute('data-face')) {
      const area = box.querySelector('[data-omen-line]');
      const text = area instanceof HTMLTextAreaElement ? area.value.trim() : '';
      syncLine(li, text);
      if (!text) {
        setTone(li, '');
        li.removeAttribute('data-tone');
        li.removeAttribute('data-whisper');
        li.classList.remove('is-whisper');
        syncVeil(li, false);
      }
    }
    li.classList.remove('is-selected');
    if (!keep) restLectern();
  }

  function openFace(li) {
    if (li.classList.contains('is-selected')) {
      closeFace(li);
      scheduleScene();
      return;
    }
    const previous = selectedFace();
    if (previous) closeFace(previous, true);
    const box = lectern();
    if (!box) return;
    const hit = li.querySelector('.omen-face__hit');
    const line = hit ? hit.querySelector('.omen-face__line') : null;
    const area = box.querySelector('[data-omen-line]');
    const whisper = box.querySelector('[data-omen-whisper]');
    const numeral = box.querySelector('[data-omen-n]');
    if (!(area instanceof HTMLTextAreaElement) || !(whisper instanceof HTMLInputElement)) return;
    area.value = line ? line.textContent : '';
    box.setAttribute('data-face', li.getAttribute('data-face') || '');
    const tone = li.getAttribute('data-tone') || 'mixed';
    if (!li.getAttribute('data-tone')) setTone(li, 'mixed');
    else setTone(li, tone);
    whisper.checked = li.getAttribute('data-whisper') === '1';
    if (numeral) numeral.textContent = li.getAttribute('data-face') || '';
    const idle = box.querySelector('.omen-lectern__idle');
    const work = box.querySelector('.omen-lectern__work');
    if (idle) idle.hidden = true;
    if (work) work.hidden = false;
    li.classList.add('is-selected');
    area.focus({ preventScroll: true });
  }

  function readGroups() {
    return Array.from(document.querySelectorAll('[data-rest-group]')).map(function (band) {
      const name = band.querySelector('[data-group-name]');
      return {
        id: band.getAttribute('data-group-id'),
        name: name instanceof HTMLInputElement && name.value.trim() ? name.value.trim() : 'Group',
        members: Array.from(band.querySelectorAll('[data-rest-people] [data-rest-person]')).map(function (row) {
          return row.getAttribute('data-slug');
        }),
      };
    });
  }

  function saveGroups() {
    return post('/api/desk/table', { op: 'groups', groups: readGroups() });
  }

  function ensureOut(row) {
    if (row.querySelector('[data-rest-out]')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rest-out';
    btn.setAttribute('data-rest-out', '');
    btn.setAttribute('aria-label', 'Remove ' + (row.getAttribute('data-name') || 'them') + ' from this group');
    btn.textContent = '×';
    row.appendChild(btn);
  }

  function playersHome() {
    return document.querySelector('[data-rest-band="players"] [data-rest-people]');
  }

  function leapHome() {
    return document.querySelector('[data-leap-band="players"] [data-leap-people]');
  }

  function readLeapGroups() {
    return Array.from(document.querySelectorAll('[data-leap-group]')).map(function (group) {
      const name = group.querySelector('[data-leap-name]');
      return {
        id: group.getAttribute('data-group-id'),
        name: name instanceof HTMLInputElement ? name.value.trim() : '',
        members: Array.from(group.querySelectorAll('[data-leap-people] [data-leap-person]')).map(function (row) {
          return row.getAttribute('data-slug');
        }),
      };
    });
  }

  function saveLeapGroups() {
    return post('/api/desk/table', { op: 'leapGroups', groups: readLeapGroups() });
  }

  function fillLeapAdds() {
    document.querySelectorAll('[data-leap-group]').forEach(function (group) {
      const select = group.querySelector('[data-leap-add]');
      if (!(select instanceof HTMLSelectElement)) return;
      const here = {};
      group.querySelectorAll('[data-leap-people] [data-leap-person]').forEach(function (row) {
        here[row.getAttribute('data-slug')] = true;
      });
      let html = '<option value="">Someone</option>';
      document.querySelectorAll('[data-leap-band="players"] [data-leap-person]').forEach(function (row) {
        const slug = row.getAttribute('data-slug');
        if (!slug || here[slug]) return;
        html += '<option value="' + esc(slug) + '">' + esc(row.getAttribute('data-name')) + '</option>';
      });
      document.querySelectorAll('[data-leap-pool] [data-leap-person]').forEach(function (row) {
        const slug = row.getAttribute('data-slug');
        if (!slug) return;
        html += '<option value="' + esc(slug) + '">' + esc(row.getAttribute('data-name')) + '</option>';
      });
      select.innerHTML = html;
    });
  }

  function dropOut(row) {
    const btn = row.querySelector('[data-rest-out]');
    if (btn) btn.remove();
  }

  function fillAdds() {
    document.querySelectorAll('[data-rest-group]').forEach(function (group) {
      const select = group.querySelector('[data-rest-add]');
      if (!(select instanceof HTMLSelectElement)) return;
      const here = {};
      group.querySelectorAll('[data-rest-people] [data-rest-person]').forEach(function (row) {
        here[row.getAttribute('data-slug')] = true;
      });
      let html = '<option value="">Someone</option>';
      document.querySelectorAll('[data-rest-person][data-kind="pc"]').forEach(function (row) {
        const slug = row.getAttribute('data-slug');
        if (!slug || here[slug]) return;
        html += '<option value="' + esc(slug) + '">' + esc(row.getAttribute('data-name')) + '</option>';
      });
      document.querySelectorAll('[data-npc-pool] [data-rest-person]').forEach(function (row) {
        const slug = row.getAttribute('data-slug');
        if (!slug) return;
        html += '<option value="' + esc(slug) + '">' + esc(row.getAttribute('data-name')) + '</option>';
      });
      select.innerHTML = html;
    });
  }

  function paintInbox(rows) {
    const body = document.querySelector('[data-inbox-body]');
    if (!body || !Array.isArray(rows)) return;
    const key = rows
      .map(function (row) {
        return String(row.slug) + '\n' + String(row.name) + '\n' + String(row.sentBy);
      })
      .join('\n---\n');
    if (body.getAttribute('data-inbox-key') === key) return;
    body.setAttribute('data-inbox-key', key);
    if (rows.length === 0) {
      body.innerHTML = '<p data-inbox-empty>No one is waiting.</p>';
      return;
    }
    let html = '<div class="inbox-cards">';
    rows.forEach(function (row) {
      html +=
        '<article class="inbox-card" data-inbox-row data-slug="' + esc(row.slug) + '">' +
        '<h3>' + esc(row.name) + '</h3>' +
        '<p class="inbox-card__from">Sent by ' + esc(row.sentBy) + '</p>' +
        '<p class="inbox-card__actions">' +
        '<a href="/characters/' + esc(row.slug) + '/">Open</a>' +
        '<button type="button" class="session-quiet" data-review="approve">Approve</button>' +
        '<button type="button" class="session-quiet" data-review="request_changes">Send back</button>' +
        '</p></article>';
    });
    html += '</div>';
    body.innerHTML = html;
  }

  function paintBadge(count) {
    const n = Number(count) || 0;
    document.querySelectorAll('[data-inbox-count], [data-inbox-badge]').forEach(function (badge) {
      badge.hidden = n < 1;
      badge.textContent = n > 0 ? String(n) : '';
    });
    const link = document.querySelector('a[href="/session/"]');
    if (link && n > 0 && !link.querySelector('[data-inbox-badge]')) {
      const span = document.createElement('span');
      span.className = 'tab-count';
      span.setAttribute('data-inbox-badge', '');
      span.textContent = String(n);
      link.appendChild(span);
    }
  }

  function paintWhispers(rows) {
    const host = document.querySelector('[data-omen-whispers]');
    const list = document.querySelector('[data-whisper-list]');
    if (!host || !list) return;
    const items = rows || [];
    host.hidden = items.length === 0;
    list.innerHTML = items.map(function (row) {
      return '<li>Face ' + esc(row.face) + '. ' + esc(row.effect) + '</li>';
    }).join('');
  }

  function footingWords(stop, sideA, sideB) {
    const id = (FOOTINGS[stop] || FOOTINGS[2]).id;
    if (id === 'slightA') return (sideA || 'Side A') + ' at a slight disadvantage';
    if (id === 'severeA') return (sideA || 'Side A') + ' at a severe disadvantage';
    if (id === 'slightB') return (sideB || 'Side B') + ' at a slight disadvantage';
    if (id === 'severeB') return (sideB || 'Side B') + ' at a severe disadvantage';
    return 'Equal footing';
  }

  function tideSize() {
    const pressed = document.querySelector('[data-tide-size][aria-pressed="true"]');
    return pressed ? pressed.getAttribute('data-tide-size') : 'skirmish';
  }

  function tideHex(side) {
    const pressed = document.querySelector('[data-tide-dye="' + side + '"][aria-pressed="true"]');
    return pressed ? pressed.getAttribute('data-hex') : side === 'a' ? '#a01818' : '#3a5c6c';
  }

  function paintTide() {
    const host = document.querySelector('[data-tide-preview]');
    const studio = document.querySelector('[data-session-tide-open]');
    if (!host || !studio || studio.getAttribute('data-tide-locked') === '1') return;
    const sideA = document.querySelector('[data-tide-a]');
    const sideB = document.querySelector('[data-tide-b]');
    const range = document.querySelector('[data-tide-footing]');
    const nameA = sideA instanceof HTMLInputElement && sideA.value.trim() ? sideA.value.trim() : 'Side A';
    const nameB = sideB instanceof HTMLInputElement && sideB.value.trim() ? sideB.value.trim() : 'Side B';
    const stop = range instanceof HTMLInputElement ? Number(range.value) : 2;
    const weights = FOOTINGS[stop] || FOOTINGS[2];
    const length = weights.a + weights.b - 1;
    const dyeA = tideHex('a');
    const dyeB = tideHex('b');
    studio.style.setProperty('--tide-a', dyeA);
    studio.style.setProperty('--tide-b', dyeB);
    host.innerHTML = barHtml({
      sideA: nameA,
      sideB: nameB,
      position: weights.a,
      length: length,
      dyeA: dyeA,
      dyeB: dyeB,
    });
    const label = document.querySelector('[data-tide-footing-label]');
    if (label) {
      label.textContent = footingWords(stop, sideA instanceof HTMLInputElement ? sideA.value.trim() : '', sideB instanceof HTMLInputElement ? sideB.value.trim() : '');
    }
    const scale = document.querySelector('[data-tide-scale]');
    if (scale) scale.textContent = MARKS[tideSize()] || MARKS.skirmish;
    const open = document.querySelector('[data-tide-open]');
    if (open instanceof HTMLButtonElement) {
      const ready = sideA instanceof HTMLInputElement && sideB instanceof HTMLInputElement && sideA.value.trim() && sideB.value.trim();
      open.disabled = !ready;
    }
  }

  function lockTide(tide, note) {
    const studio = document.querySelector('[data-session-tide-open]');
    if (!studio) return;
    studio.setAttribute('data-tide-locked', '1');
    studio.querySelectorAll('input, button').forEach(function (el) {
      if (el.hasAttribute('data-tide-open')) {
        el.remove();
        return;
      }
      if (el.hasAttribute('data-tide-close')) return;
      if (el instanceof HTMLInputElement || el instanceof HTMLButtonElement) {
        if (el instanceof HTMLInputElement && (el.type === 'text' || el.type === '')) el.readOnly = true;
        else el.disabled = true;
      }
    });
    if (tide && tide.dyeA) studio.style.setProperty('--tide-a', tide.dyeA);
    if (tide && tide.dyeB) studio.style.setProperty('--tide-b', tide.dyeB);
    const preview = document.querySelector('[data-tide-preview]');
    if (preview && tide) preview.innerHTML = barHtml(tide);
    let actions = studio.querySelector('.tide-studio__actions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'tide-studio__actions';
      studio.appendChild(actions);
    }
    if (!studio.querySelector('[data-tide-close]')) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'session-quiet';
      close.setAttribute('data-tide-close', '');
      close.textContent = 'Close the Tide';
      actions.appendChild(close);
    }
    if (!studio.querySelector('[data-tide-rule]')) {
      const rule = document.createElement('p');
      rule.className = 'tide-studio__note';
      rule.setAttribute('data-tide-rule', '');
      rule.textContent = 'One Tide at a time. Close it to post the next.';
      actions.appendChild(rule);
    }
    if (note) {
      let status = studio.querySelector('[data-tide-post-note]');
      if (!status) {
        status = document.createElement('p');
        status.className = 'tide-studio__note';
        status.setAttribute('data-tide-post-note', '');
        actions.appendChild(status);
      }
      status.textContent = note;
    }
  }

  function personRow(person) {
    const row = document.createElement('article');
    row.className = 'rest-soul';
    row.setAttribute('data-rest-person', '');
    row.setAttribute('data-slug', person.slug);
    row.setAttribute('data-kind', person.kind || 'pc');
    row.setAttribute('data-name', person.name);
    row.setAttribute('data-max', String(person.exertionMax));
    row.innerHTML =
      '<h3 class="rest-soul__name"><a href="/characters/' + esc(person.slug) + '/">' + esc(person.name) + '</a></h3>' +
      '<div class="rest-exertion"><span class="rest-exertion__k">Exertion</span><span class="stepper">' +
      '<button type="button" data-step="-1" data-exertion aria-label="Less exertion for ' + esc(person.name) + '">‹</button>' +
      '<b class="stepper__n" data-exertion-read>' + esc(person.exertion) + ' / ' + esc(person.exertionMax) + '</b>' +
      '<button type="button" data-step="1" data-exertion aria-label="More exertion for ' + esc(person.name) + '">›</button>' +
      '</span></div>' +
      '<div class="rest-soul__wells">' +
      '<span class="rest-supply rest-supply--food"><span class="rest-supply__label">Food</span><span class="stepper">' +
      '<button type="button" data-step="-1" data-supply="food" aria-label="Less food for ' + esc(person.name) + '">‹</button>' +
      '<span class="stepper__n" data-supply-value="food">' + esc(person.foodDays) + '</span>' +
      '<button type="button" data-step="1" data-supply="food" aria-label="More food for ' + esc(person.name) + '">›</button>' +
      '</span></span>' +
      '<span class="rest-supply rest-supply--water"><span class="rest-supply__label">Water</span><span class="stepper">' +
      '<button type="button" data-step="-1" data-supply="water" aria-label="Less water for ' + esc(person.name) + '">‹</button>' +
      '<span class="stepper__n" data-supply-value="water">' + esc(person.waterDays) + '</span>' +
      '<button type="button" data-step="1" data-supply="water" aria-label="More water for ' + esc(person.name) + '">›</button>' +
      '</span></span></div>';
    return row;
  }

  function exertionShown(row) {
    const read = row.querySelector('[data-exertion-read]');
    if (!read) return null;
    const n = Number(String(read.textContent).split('/')[0]);
    return Number.isFinite(n) ? n : null;
  }

  function applyPeople(people, highlightGain) {
    (people || []).forEach(function (person) {
      const row = document.querySelector('[data-rest-person][data-slug="' + CSS.escape(person.slug) + '"]');
      if (!row) return;
      const before = exertionShown(row);
      row.setAttribute('data-max', String(person.exertionMax));
      const read = row.querySelector('[data-exertion-read]');
      if (read) read.textContent = person.exertion + ' / ' + person.exertionMax;
      if (highlightGain && before != null && Number(person.exertion) > before) {
        row.classList.remove('rest-soul--returned');
        void row.offsetWidth;
        row.classList.add('rest-soul--returned');
      }
      const food = row.querySelector('[data-supply-value="food"]');
      const water = row.querySelector('[data-supply-value="water"]');
      if (food) food.textContent = String(person.foodDays);
      if (water) water.textContent = String(person.waterDays);
    });
  }

  function syncRoster(people) {
    if (!Array.isArray(people)) return;
    const known = {};
    people.forEach(function (person) { known[person.slug] = person; });
    let removedFromGroup = false;
    document.querySelectorAll('[data-rest-person]').forEach(function (row) {
      const slug = row.getAttribute('data-slug');
      if (!slug || known[slug]) return;
      if (row.closest('[data-rest-group]')) removedFromGroup = true;
      row.remove();
    });
    people.forEach(function (person) {
      if (document.querySelector('[data-rest-person][data-slug="' + CSS.escape(person.slug) + '"]')) return;
      const row = personRow(person);
      if (person.kind === 'pc') {
        const home = playersHome();
        if (home) home.appendChild(row);
      } else {
        const pool = document.querySelector('[data-npc-pool]');
        if (pool) pool.appendChild(row);
      }
    });
    applyPeople(people);
    fillAdds();
    if (removedFromGroup) void saveGroups();
  }

  const board = document.querySelector('[data-session-poll]');
  if (board) {
    window.setInterval(function () {
      fetch('/api/session', { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) { if (data && !data.between) paint(data); })
        .catch(function () {});
    }, 4000);
  }

  if (deskOn()) {
    try {
      const heldTideNote = sessionStorage.getItem('kod-tide-note') || '';
      if (heldTideNote) {
        sessionStorage.removeItem('kod-tide-note');
        note(heldTideNote);
      }
    } catch (err) { /* private mode */ }
    document.querySelectorAll('[data-rest-band]').forEach(paintAwards);
    fillAdds();
    paintTide();
    window.setInterval(function () {
      fetch('/api/desk/table', { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          if (!data) return;
          paintWhispers(data.whispers);
          paintBadge(data.pending);
          paintInbox(data.inbox);
          const studio = document.querySelector('[data-session-tide-open]');
          const preview = document.querySelector('[data-tide-preview]');
          if (data.tide && studio && studio.getAttribute('data-tide-locked') === '1' && preview) {
            preview.innerHTML = barHtml(data.tide);
          }
          syncRoster(data.people);
        })
        .catch(function () {});
    }, 4000);
  }

  function setApprovals(open) {
    const slide = document.querySelector('[data-slide="approvals"]');
    if (!slide) return;
    slide.setAttribute('data-open', open ? 'true' : 'false');
    const tab = slide.querySelector('[data-slide-toggle]');
    if (tab) tab.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function clickChat(t) {
    const chatBtn = t.closest('[data-chat-platform]');
    if (chatBtn instanceof HTMLButtonElement) {
      const platform = chatBtn.getAttribute('data-chat-platform');
      const chatOp = chatBtn.getAttribute('data-chat-op');
      chatBtn.disabled = true;
      void post('/api/desk/chat', { platform: platform, op: chatOp }).then(function (data) {
        chatBtn.disabled = false;
        if (!data) return;
        location.reload();
      });
      return true;
    }
    return false;
  }

  function clickApprovals(t) {
    if (t.closest('[data-slide-toggle="approvals"]')) {
      const slide = document.querySelector('[data-slide="approvals"]');
      setApprovals(!(slide && slide.getAttribute('data-open') === 'true'));
      return true;
    }
    return false;
  }

  function clickOutsideApprovals(t) {
    if (deskOn() && !t.closest('.session-approvals')) setApprovals(false);
  }

  function clickOutsideFace(t) {
    if (deskOn() && selectedFace() && !t.closest('[data-omen-lectern]') && !t.closest('[data-omen-open]')) {
      document.querySelectorAll('.omen-face.is-selected').forEach(function (open) { closeFace(open); });
      scheduleScene();
    }
  }

  function clickOmenFace(t) {
    if (t.closest('[data-omen-open]')) {
      const li = t.closest('.omen-face');
      if (li && !li.classList.contains('is-locked')) openFace(li);
      return true;
    }
    return false;
  }

  function clickTone(t) {
    const tonePick = t.getAttribute('data-tone-pick');
    if (tonePick) {
      const face = selectedFace();
      if (face) {
        setTone(face, tonePick);
        scheduleScene();
      }
      return true;
    }
    return false;
  }

  function clickWhisperClear(t) {
    if (t.hasAttribute('data-whisper-clear')) {
      void post('/api/desk/table', { op: 'whisperClear' }).then(function (data) {
        if (data) paintWhispers([]);
      });
      return true;
    }
    return false;
  }

  function clickReview(t) {
    const review = t.getAttribute('data-review');
    if (review) {
      const card = t.closest('[data-inbox-row]');
      if (!card) return true;
      void post('/api/desk/table', { op: 'review', slug: card.getAttribute('data-slug'), decision: review }).then(function (data) {
        if (!data) return;
        card.remove();
        const inbox = document.querySelector('[data-session-inbox]');
        const host = (inbox && inbox.querySelector('[data-inbox-body]')) || inbox;
        const left = document.querySelectorAll('[data-inbox-row]').length;
        paintBadge(left);
        if (host && left === 0 && !host.querySelector('[data-inbox-empty]')) {
          const empty = document.createElement('p');
          empty.setAttribute('data-inbox-empty', '');
          empty.textContent = 'No one is waiting.';
          const cards = host.querySelector('.inbox-cards');
          if (cards) cards.replaceWith(empty);
          host.setAttribute('data-inbox-key', '');
        }
        if (data.person && !document.querySelector('[data-rest-person][data-slug="' + CSS.escape(data.person.slug) + '"]')) {
          const arrived = personRow(data.person);
          if (data.person.kind === 'pc') {
            const home = playersHome();
            if (home) home.appendChild(arrived);
          } else {
            const pool = document.querySelector('[data-npc-pool]');
            if (pool) pool.appendChild(arrived);
          }
          fillAdds();
        }
      });
      return true;
    }
    return false;
  }

  function clickStep(t) {
    if (t.hasAttribute('data-step')) {
      const row = t.closest('[data-rest-person]');
      if (!row) return true;
      if (t.hasAttribute('data-exertion')) {
        const read = row.querySelector('[data-exertion-read]');
        const max = Number(row.getAttribute('data-max'));
        const current = read ? Number(String(read.textContent).split('/')[0]) : 0;
        const nextEx = current + Number(t.getAttribute('data-step'));
        if (!Number.isFinite(nextEx) || nextEx < 0 || nextEx > max) return true;
        if (read) read.textContent = nextEx + ' / ' + max;
        void post('/api/desk/table', {
          op: 'exertion',
          characterSlug: row.getAttribute('data-slug'),
          current: nextEx,
        }).then(function (data) {
          if (!data) {
            if (read) read.textContent = current + ' / ' + max;
            return;
          }
          if (data.person) applyPeople([data.person]);
        });
        return true;
      }
      const kind = t.getAttribute('data-supply');
      const node = row.querySelector('[data-supply-value="' + kind + '"]');
      if (!node) return true;
      const next = Number(node.textContent) + Number(t.getAttribute('data-step'));
      if (next < 0 || next > 99) return true;
      const prev = node.textContent;
      node.textContent = String(next);
      const body = { op: 'supplies', characterSlug: row.getAttribute('data-slug') };
      body[kind === 'food' ? 'foodDays' : 'waterDays'] = next;
      void post('/api/desk/table', body).then(function (data) {
        if (!data) {
          node.textContent = prev;
          return;
        }
        if (data.person) applyPeople([data.person]);
      });
      return true;
    }
    return false;
  }

  function clickGroupExertion(t) {
    const bump = t.getAttribute('data-group-exertion');
    if (bump) {
      const company = t.closest('[data-rest-band]');
      if (!company) return true;
      const members = Array.from(company.querySelectorAll('[data-rest-people] [data-rest-person]'));
      if (!members.length) {
        note('No one is in this rest.');
        return true;
      }
      const delta = Number(bump);
      const before = members.map(function (member) {
        const shown = member.querySelector('[data-exertion-read]');
        return shown ? shown.textContent : '';
      });
      members.forEach(function (member) {
        const shown = member.querySelector('[data-exertion-read]');
        const cap = Number(member.getAttribute('data-max'));
        const now = shown ? Number(String(shown.textContent).split('/')[0]) : 0;
        const stepped = Math.max(0, Math.min(cap, now + delta));
        if (shown) shown.textContent = stepped + ' / ' + cap;
      });
      void post('/api/desk/table', {
        op: 'exertion',
        slugs: members.map(function (member) { return member.getAttribute('data-slug'); }),
        delta: delta,
      }).then(function (data) {
        if (!data) {
          members.forEach(function (member, index) {
            const shown = member.querySelector('[data-exertion-read]');
            if (shown) shown.textContent = before[index];
          });
          return;
        }
        if (data.people) applyPeople(data.people);
      });
      return true;
    }
    return false;
  }

  function clickRest(t) {
    const restKind = t.getAttribute('data-rest-kind');
    if (restKind) {
      const band = t.closest('[data-rest-band]');
      if (!band) return true;
      const slugs = Array.from(band.querySelectorAll('[data-rest-people] [data-rest-person]')).map(function (person) {
        return person.getAttribute('data-slug');
      });
      if (!slugs.length) {
        note('No one is in this rest.');
        return true;
      }
      const foodBox = band.querySelector('[data-ample="food"]');
      const waterBox = band.querySelector('[data-ample="water"]');
      void post('/api/desk/table', {
        op: 'rest',
        slugs: slugs,
        kind: restKind,
        ampleFood: foodBox instanceof HTMLInputElement && foodBox.checked,
        ampleWater: waterBox instanceof HTMLInputElement && waterBox.checked,
      }).then(function (data) {
        if (data && data.people) applyPeople(data.people, true);
      });
      return true;
    }
    return false;
  }

  function clickRestOut(t) {
    if (t.hasAttribute('data-rest-out')) {
      const member = t.closest('[data-rest-person]');
      if (!member) return true;
      dropOut(member);
      if (member.getAttribute('data-kind') === 'pc') {
        const home = playersHome();
        if (home) home.appendChild(member);
      } else {
        const pool = document.querySelector('[data-npc-pool]');
        if (pool) pool.appendChild(member);
      }
      fillAdds();
      void saveGroups();
      return true;
    }
    return false;
  }

  function clickDissolveGroup(t) {
    if (t.hasAttribute('data-group-dissolve')) {
      const group = t.closest('[data-rest-group]');
      if (!group) return true;
      group.querySelectorAll('[data-rest-people] [data-rest-person]').forEach(function (member) {
        dropOut(member);
        const dest = member.getAttribute('data-kind') === 'pc'
          ? playersHome()
          : document.querySelector('[data-npc-pool]');
        if (dest) dest.appendChild(member);
      });
      group.remove();
      fillAdds();
      void saveGroups();
      return true;
    }
    return false;
  }

  function clickNewGroup(t) {
    if (t.hasAttribute('data-group-new')) {
      const host = document.querySelector('[data-rest-groups]');
      if (!host) return true;
      const id = 'g' + Math.random().toString(36).slice(2, 8);
      const bandEl = document.createElement('section');
      bandEl.className = 'rest-company';
      bandEl.setAttribute('data-rest-band', '');
      bandEl.setAttribute('data-rest-group', '');
      bandEl.setAttribute('data-group-id', id);
      bandEl.innerHTML =
        '<header class="rest-company__bar">' +
        '<input class="rest-band__name" data-group-name value="Group" maxlength="40" aria-label="Group name">' +
        '<span class="rest-nudge">' +
        '<button type="button" data-group-exertion="-1" aria-label="Lower exertion for everyone here">‹</button>' +
        '<span class="rest-nudge__k">Exertion</span>' +
        '<button type="button" data-group-exertion="1" aria-label="Raise exertion for everyone here">›</button>' +
        '</span>' +
        '<button type="button" class="session-quiet" data-rest-kind="short">Short rest +0</button>' +
        '<button type="button" class="session-quiet" data-rest-kind="long">Long rest +1</button>' +
        '<label class="rest-ample"><input type="checkbox" data-ample="food"> Ample food</label>' +
        '<label class="rest-ample"><input type="checkbox" data-ample="water"> Ample water</label>' +
        '<button type="button" class="rest-out" data-group-dissolve aria-label="Dissolve Group">×</button>' +
        '</header><div class="rest-company__people" data-rest-people></div>' +
        '<label class="rest-add">Add <select class="rest-add__pick" data-rest-add aria-label="Add someone to this group"><option value="">Someone</option></select></label>';
      host.appendChild(bandEl);
      paintAwards(bandEl);
      fillAdds();
      const nameInput = bandEl.querySelector('[data-group-name]');
      if (nameInput instanceof HTMLInputElement) nameInput.focus();
      void saveGroups();
      return true;
    }
    return false;
  }

  function clickTideDye(t) {
    if (t.hasAttribute('data-tide-dye')) {
      const side = t.getAttribute('data-tide-dye');
      document.querySelectorAll('[data-tide-dye="' + side + '"]').forEach(function (swatch) {
        swatch.setAttribute('aria-pressed', swatch === t ? 'true' : 'false');
      });
      paintTide();
      return true;
    }
    return false;
  }

  function clickTideSize(t) {
    const size = t.getAttribute('data-tide-size');
    if (size) {
      document.querySelectorAll('[data-tide-size]').forEach(function (chip) {
        chip.setAttribute('aria-pressed', chip === t ? 'true' : 'false');
      });
      paintTide();
      return true;
    }
    return false;
  }

  function clickTideClose(t) {
    if (t.hasAttribute('data-tide-close')) {
      if (t instanceof HTMLButtonElement && t.disabled) return true;
      if (t instanceof HTMLButtonElement) t.disabled = true;
      void post('/api/desk/table', { op: 'tideClose' }).then(function (data) {
        if (!data) {
          if (t instanceof HTMLButtonElement) t.disabled = false;
          return;
        }
        if (data.postError) {
          try { sessionStorage.setItem('kod-tide-note', data.postError); } catch (err) { /* private mode */ }
        }
        location.reload();
      });
      return true;
    }
    return false;
  }

  function clickLeap(t) {
    if (t.hasAttribute('data-leap-kind')) {
      const leapBand = t.closest('[data-leap-band]');
      const leapMode = t.getAttribute('data-leap-kind');
      const leapSlugs = leapBand
        ? Array.from(leapBand.querySelectorAll('[data-leap-people] [data-leap-person]')).map(function (row) {
            return row.getAttribute('data-slug');
          })
        : [];
      const leapNote = document.querySelector('[data-session-leap] [data-leap-note]');
      if (!leapSlugs.length) {
        if (leapNote) leapNote.textContent = 'No one is in this leap.';
        return true;
      }
      void post('/api/desk/table', { op: 'leapBand', mode: leapMode, slugs: leapSlugs }).then(function (data) {
        let text = data && data.posted
          ? 'Posted to the play channel.'
          : ((data && (data.postError || data.error)) || 'The throw waits for the table.');
        if (data && data.simulated && data.simulated.length) text += ' Someone without a player was simulated.';
        if (leapNote) leapNote.textContent = text;
        if (data && data.simulated && data.simulated.length) location.reload();
      });
      return true;
    }
    return false;
  }

  function clickLeapOut(t) {
    if (t.hasAttribute('data-leap-out')) {
      const leapMember = t.closest('[data-leap-person]');
      if (!leapMember) return true;
      t.remove();
      if (leapMember.getAttribute('data-kind') === 'pc') {
        const leapPlayers = leapHome();
        if (leapPlayers) leapPlayers.appendChild(leapMember);
      } else {
        const leapPool = document.querySelector('[data-leap-pool]');
        if (leapPool) leapPool.appendChild(leapMember);
      }
      fillLeapAdds();
      void saveLeapGroups();
      return true;
    }
    return false;
  }

  function clickDissolveLeap(t) {
    if (t.hasAttribute('data-leap-dissolve')) {
      const leapGroup = t.closest('[data-leap-group]');
      if (!leapGroup) return true;
      leapGroup.querySelectorAll('[data-leap-people] [data-leap-person]').forEach(function (member) {
        const mark = member.querySelector('[data-leap-out]');
        if (mark) mark.remove();
        const dest = member.getAttribute('data-kind') === 'pc' ? leapHome() : document.querySelector('[data-leap-pool]');
        if (dest) dest.appendChild(member);
      });
      leapGroup.remove();
      fillLeapAdds();
      void saveLeapGroups();
      return true;
    }
    return false;
  }

  function clickNewLeap(t) {
    if (t.hasAttribute('data-leap-new')) {
      const leapHost = document.querySelector('[data-leap-groups]');
      if (!leapHost) return true;
      const leapId = 'g' + Math.random().toString(36).slice(2, 8);
      const leapEl = document.createElement('section');
      leapEl.className = 'rest-company';
      leapEl.setAttribute('data-leap-band', '');
      leapEl.setAttribute('data-leap-group', '');
      leapEl.setAttribute('data-group-id', leapId);
      leapEl.innerHTML =
        '<header class="rest-company__bar">' +
        '<input class="rest-band__name" data-leap-name value="Group" maxlength="40" aria-label="Leap group name">' +
        '<button type="button" class="session-quiet" data-leap-kind="standard">Standard</button>' +
        '<button type="button" class="session-quiet" data-leap-kind="short">Short</button>' +
        '<button type="button" class="rest-out" data-leap-dissolve aria-label="Dissolve Group">×</button>' +
        '</header><div class="rest-company__people" data-leap-people></div>' +
        '<label class="rest-add">Add <select class="rest-add__pick" data-leap-add aria-label="Add someone to this leap"><option value="">Someone</option></select></label>';
      leapHost.appendChild(leapEl);
      fillLeapAdds();
      const leapName = leapEl.querySelector('[data-leap-name]');
      if (leapName instanceof HTMLInputElement) leapName.focus();
      void saveLeapGroups();
      return true;
    }
    return false;
  }

  function clickLeapNotice(t) {
    if (t.hasAttribute('data-leap-confirm') || t.hasAttribute('data-leap-dismiss')) {
      const leapSlug = t.getAttribute('data-leap-confirm') || t.getAttribute('data-leap-dismiss');
      void post('/api/desk/edit', {
        op: t.hasAttribute('data-leap-confirm') ? 'degrade-confirm' : 'degrade-dismiss',
        slug: leapSlug,
      }).then(function (data) {
        if (data && data.ok) location.reload();
      });
      return true;
    }
    return false;
  }

  function clickStabilisePost(t) {
    if (t.hasAttribute('data-stab-post')) {
      const stabRow = t.closest('[data-stab-row]');
      const healerEl = stabRow ? stabRow.querySelector('[data-stab-healer]') : null;
      const stabNote = stabRow ? stabRow.querySelector('[data-stab-note]') : null;
      const healer = healerEl instanceof HTMLSelectElement ? healerEl.value : '';
      if (!healer) {
        if (stabNote) stabNote.textContent = 'Someone else has to roll.';
        return true;
      }
      void post('/api/desk/table', {
        op: 'stabilisePost',
        patient: t.getAttribute('data-stab-post'),
        healer: healer,
      }).then(function (data) {
        if (stabNote) {
          stabNote.textContent = data && data.posted
            ? 'Posted to the play channel.'
            : ((data && (data.postError || data.error)) || 'The roll waits for the table.');
        }
      });
      return true;
    }
    return false;
  }

  function clickStabiliseRecord(t) {
    if (t.hasAttribute('data-stab-record')) {
      const recordRow = t.closest('[data-stab-row]');
      const traitName = recordRow ? recordRow.querySelector('[data-stab-name]') : null;
      const traitNote = recordRow ? recordRow.querySelector('[data-stab-note-field]') : null;
      void post('/api/desk/edit', {
        op: 'stabilise',
        slug: t.getAttribute('data-stab-record'),
        traitName: traitName instanceof HTMLInputElement ? traitName.value : '',
        traitNote: traitNote instanceof HTMLInputElement ? traitNote.value : '',
      }).then(function (data) {
        if (data && data.ok) location.reload();
      });
      return true;
    }
    return false;
  }

  function clickTideOpen(t) {
    if (t.hasAttribute('data-tide-open')) {
      if (t instanceof HTMLButtonElement && t.disabled) return true;
      if (t instanceof HTMLButtonElement) t.disabled = true;
      const sideA = document.querySelector('[data-tide-a]');
      const sideB = document.querySelector('[data-tide-b]');
      const range = document.querySelector('[data-tide-footing]');
      const stop = range instanceof HTMLInputElement ? Number(range.value) : 2;
      void post('/api/desk/table', {
        op: 'tideOpen',
        post: true,
        size: tideSize(),
        footing: (FOOTINGS[stop] || FOOTINGS[2]).id,
        sideA: sideA instanceof HTMLInputElement ? sideA.value : '',
        sideB: sideB instanceof HTMLInputElement ? sideB.value : '',
        dyeA: tideHex('a'),
        dyeB: tideHex('b'),
      }).then(function (data) {
        if (!data || !data.reading) {
          if (t instanceof HTMLButtonElement) t.disabled = false;
          return;
        }
        const postedNote = data.posted
          ? 'Posted to the play channel.'
          : (data.postError || 'The Tide is open on this table. It posts to the play channel when the table is live.');
        lockTide(data.reading.tide, postedNote);
      });
      return true;
    }
    return false;
  }

  function clickOmenPost(t) {
    if (t.hasAttribute('data-omen-post')) {
      if (t instanceof HTMLButtonElement) t.disabled = true;
      void post('/api/desk/table', { op: 'scenePost' }).then(function (data) {
        const note = document.querySelector('[data-omen-post-note]');
        const text = data && data.posted
          ? 'Posted to the play channel.'
          : ((data && data.postError) || 'The omens are on this table. They post to the play channel when the table is live.');
        if (note) note.textContent = text;
        if (t instanceof HTMLButtonElement) t.disabled = false;
      });
      return true;
    }
    return false;
  }

  function onSessionClick(ev) {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (clickChat(t)) return;
    if (clickApprovals(t)) return;
    clickOutsideApprovals(t);
    clickOutsideFace(t);
    if (clickOmenFace(t)) return;
    if (clickTone(t)) return;
    if (clickWhisperClear(t)) return;
    if (clickReview(t)) return;
    if (clickStep(t)) return;
    if (clickGroupExertion(t)) return;
    if (clickRest(t)) return;
    if (clickRestOut(t)) return;
    if (clickDissolveGroup(t)) return;
    if (clickNewGroup(t)) return;
    if (clickTideDye(t)) return;
    if (clickTideSize(t)) return;
    if (clickTideClose(t)) return;
    if (clickLeap(t)) return;
    if (clickLeapOut(t)) return;
    if (clickDissolveLeap(t)) return;
    if (clickNewLeap(t)) return;
    if (clickLeapNotice(t)) return;
    if (clickStabilisePost(t)) return;
    if (clickStabiliseRecord(t)) return;
    if (clickTideOpen(t)) return;
    if (clickOmenPost(t)) return;
  }

  document.addEventListener('click', onSessionClick);

  function onSessionInput(ev) {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (t.hasAttribute('data-omen-line')) {
      const li = selectedFace();
      if (li && t instanceof HTMLTextAreaElement) syncLine(li, t.value.trim());
      scheduleScene();
      return;
    }
    if (t.hasAttribute('data-omen-whisper') && t instanceof HTMLInputElement) {
      const face = selectedFace();
      if (!face) return;
      if (t.checked) face.setAttribute('data-whisper', '1');
      else face.removeAttribute('data-whisper');
      face.classList.toggle('is-whisper', t.checked);
      syncVeil(face, t.checked);
      scheduleScene();
      return;
    }
    if (t.hasAttribute('data-ample')) {
      const band = t.closest('[data-rest-band]');
      if (band) paintAwards(band);
      return;
    }
    if (t.hasAttribute('data-tide-a') || t.hasAttribute('data-tide-b') || t.hasAttribute('data-tide-footing')) {
      paintTide();
    }
  }

  document.addEventListener('input', onSessionInput);

  function onSessionChange(ev) {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (t.hasAttribute('data-rest-add') && t instanceof HTMLSelectElement) {
      const slug = t.value;
      t.value = '';
      if (!slug) return;
      const group = t.closest('[data-rest-group]');
      const row = document.querySelector('[data-rest-person][data-slug="' + CSS.escape(slug) + '"]');
      const people = group && group.querySelector('[data-rest-people]');
      if (!group || !row || !people) return;
      ensureOut(row);
      people.appendChild(row);
      fillAdds();
      void saveGroups();
      return;
    }
    if (t.hasAttribute('data-group-name')) void saveGroups();
    if (t.hasAttribute('data-leap-add') && t instanceof HTMLSelectElement) {
      const leapSlug = t.value;
      t.value = '';
      if (!leapSlug) return;
      const leapGroup = t.closest('[data-leap-group]');
      const leapRow = document.querySelector('[data-leap-person][data-slug="' + CSS.escape(leapSlug) + '"]');
      const leapPeople = leapGroup && leapGroup.querySelector('[data-leap-people]');
      if (!leapGroup || !leapRow || !leapPeople) return;
      if (!leapRow.querySelector('[data-leap-out]')) {
        const leapOut = document.createElement('button');
        leapOut.type = 'button';
        leapOut.className = 'rest-out';
        leapOut.setAttribute('data-leap-out', '');
        leapOut.setAttribute('aria-label', 'Remove ' + (leapRow.getAttribute('data-name') || 'them') + ' from this leap');
        leapOut.textContent = '×';
        leapRow.appendChild(leapOut);
      }
      leapPeople.appendChild(leapRow);
      fillLeapAdds();
      void saveLeapGroups();
      return;
    }
    if (t.hasAttribute('data-leap-name')) void saveLeapGroups();
    if (t.hasAttribute('data-discord-guild') || t.hasAttribute('data-discord-channel') || t.hasAttribute('data-discord-role')) {
      if (!(t instanceof HTMLInputElement) || t.value.trim() === t.defaultValue.trim()) return;
      const guild = document.querySelector('[data-discord-guild]');
      const channel = document.querySelector('[data-discord-channel]');
      const role = document.querySelector('[data-discord-role]');
      void post('/api/desk/discord', {
        guildId: guild instanceof HTMLInputElement ? guild.value.trim() : '',
        channelId: channel instanceof HTMLInputElement ? channel.value.trim() : '',
        roleId: role instanceof HTMLInputElement ? role.value.trim() : '',
      }).then(function (data) {
        if (!data) return;
        [guild, channel, role].forEach(function (field) {
          if (field instanceof HTMLInputElement) field.defaultValue = field.value.trim();
        });
      });
      return;
    }
    if (t.hasAttribute('data-fluxer-guild') || t.hasAttribute('data-fluxer-channel') || t.hasAttribute('data-fluxer-role')) {
      if (!(t instanceof HTMLInputElement) || t.value.trim() === t.defaultValue.trim()) return;
      const fluxGuild = document.querySelector('[data-fluxer-guild]');
      const fluxChannel = document.querySelector('[data-fluxer-channel]');
      const fluxRole = document.querySelector('[data-fluxer-role]');
      void post('/api/desk/fluxer', {
        guildId: fluxGuild instanceof HTMLInputElement ? fluxGuild.value.trim() : '',
        channelId: fluxChannel instanceof HTMLInputElement ? fluxChannel.value.trim() : '',
        roleId: fluxRole instanceof HTMLInputElement ? fluxRole.value.trim() : '',
      }).then(function (data) {
        if (!data) return;
        [fluxGuild, fluxChannel, fluxRole].forEach(function (field) {
          if (field instanceof HTMLInputElement) field.defaultValue = field.value.trim();
        });
      });
    }
  }

  document.addEventListener('change', onSessionChange);

  fillLeapAdds();

  function onSessionKey(ev) {
    if (ev.key !== 'Escape') return;
    document.querySelectorAll('.omen-face.is-selected').forEach(function (open) { closeFace(open); });
    setApprovals(false);
    scheduleScene();
  }

  document.addEventListener('keydown', onSessionKey);
})();
