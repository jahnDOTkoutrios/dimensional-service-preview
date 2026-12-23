(() => {
  'use strict';

  const preview = window.DimensionalPreview;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const main = $('main');
  const more = $('#more-actions');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[char]);
  const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
  const clone = value => structuredClone(value);
  const defaultCredits = ['CLIENT', 'PRODUCTION', 'DIRECTOR', 'DOP'];
  const color = tag => ({CUSTOM:'#f27334', SCENOGRAPHY:'#bf7cf6', FUNDUS:'#5fc0f6', STUDIO:'#161616'})[tag] || '#161616';
  const swatch = tag => '<i class="swatch" style="background:' + color(tag) + '"></i>';
  const maxSize = 1024 ** 3;

  let session, site, demo = false, lastDraft, tab = 'projects', search = '', listY = 0;
  let busy = false, changed = false, uploading = 0, noticeTimer;

  const message = (text, duration = 4500) => {
    const region = $('#notice');
    clearTimeout(noticeTimer);
    region.textContent = text;
    region.hidden = !text;
    if (text && duration) noticeTimer = setTimeout(() => { region.hidden = true; }, duration);
  };
  function confirmAction(title, body, action) {
    const dialog = $('#confirm');
    $('h2', dialog).textContent = title;
    $('p', dialog).textContent = body;
    $('.primary', dialog).textContent = action;
    dialog.returnValue = 'no';
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close',
      () => resolve(dialog.returnValue === 'yes'), {once: true}));
  }
  async function mayLeave() {
    if (busy || uploading) { message('Please wait until the upload or save has finished.'); return false; }
    if (!changed) return true;
    return confirmAction('Discard changes?', 'Your edits have not been saved.', 'Discard');
  }
  window.addEventListener('beforeunload', event => {
    if (!changed && !busy && !uploading) return;
    event.preventDefault();
    event.returnValue = '';
  });

  async function request(action, data) {
    const init = {cache:'no-store', headers:{'Accept':'application/json'}};
    if (data !== undefined) {
      init.method = 'POST';
      init.headers['X-CSRF-Token'] = session.csrf;
      if (data instanceof FormData) init.body = data;
      else {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(data);
      }
    }
    const response = await fetch('api.php?action=' + action, init);
    const json = await response.json().catch(() => null);
    if (!response.ok || !json || json.error) {
      throw Object.assign(new Error(json?.error || 'Could not reach the editor. Please try again.'), {status:response.status});
    }
    return json;
  }

  function locked(msg) {
    main.innerHTML = '<section class="signin"><h2>Editor unavailable</h2><p class="subtle">' + esc(msg) +
      '</p><button class="button primary">Try again</button></section>';
    $('button', main).onclick = () => location.reload();
  }

  async function boot() {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    try {
      const marker = await fetch('demo.json', {cache:'no-store'}).then(r => r.ok ? r.json() : null).catch(() => null);
      demo = marker?.demo === true;
      if (!demo) {
        session = await request('status').catch(error => {
          if (!local) throw error;
          return null;
        });
        if (session?.configured) return session.authenticated ? openEditor(session.site) : login();
        if (!local) return locked('The editor needs a password before it can be used. Ask the site administrator to complete setup.');
        demo = true;
      }
      lastDraft = preview.read();
      if (lastDraft) return openEditor(JSON.parse(lastDraft));
      const response = await fetch('../content/site.json', {cache:'no-store'});
      if (!response.ok) throw new Error('Unable to load the project list.');
      openEditor(await response.json());
    } catch (error) { locked(error.message); }
  }
  function login() {
    site = null;
    changed = false;
    $('nav').hidden = more.hidden = $('#backup').hidden = true;
    main.innerHTML = '<form class="signin"><h1>Sign in</h1>' +
      '<label class="field"><span>Password</span><input type="password" required autocomplete="current-password" autofocus></label>' +
      '<p class="error" role="alert" hidden></p><button class="button primary">Sign in</button></form>';
    $('input', main).focus();
    $('form', main).onsubmit = async event => {
      event.preventDefault();
      const button = $('button', main);
      button.disabled = true;
      try {
        session = await request('login', {password:$('input', main).value});
        openEditor(session.site);
      } catch (error) {
        if (error.status === 401 || error.status === 403) session = await request('status').catch(() => session);
        $('.error', main).textContent = error.message;
        $('.error', main).hidden = false;
        button.disabled = false;
        $('input', main).select();
      }
    };
  }
  async function reauthenticate() {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<form method="dialog"><h2>Sign in again</h2><p>Your edits are still here.</p>' +
      '<label class="field"><span>Password</span><input type="password" required autocomplete="current-password"></label>' +
      '<div class="buttons"><button class="button primary" value="yes">Sign in</button><button value="no" formnovalidate class="button">Cancel</button></div></form>';
    document.body.append(dialog);
    dialog.showModal();
    await new Promise(resolve => dialog.onclose = resolve);
    const password = $('input', dialog).value;
    dialog.remove();
    if (dialog.returnValue !== 'yes') throw new Error('Your changes are still unsaved.');
    const oldVersion = session.version;
    session = {...await request('status'), version:oldVersion};
    session = {...await request('login', {password}), version:oldVersion};
  }
  async function post(action, data) {
    try { return await request(action, data); }
    catch (error) {
      if (![401,403].includes(error.status)) throw error;
      await reauthenticate();
      return request(action, data);
    }
  }
  function openEditor(content) {
    if (!content || !Array.isArray(content.projects)) throw new Error('This copy of the project list is unreadable.');
    site = content;
    $('nav').hidden = more.hidden = $('#backup').hidden = false;
    $('#demo-badge').hidden = $('#reset').hidden = !demo;
    $('#logout').hidden = demo;
    showList();
  }
  async function save(next, verb = 'Saved') {
    if (busy || uploading) return;
    busy = true;
    main.inert = true;
    message('Saving…', 0);
    try {
      if (demo) {
        if (preview.read() !== lastDraft) throw new Error('Another tab saved changes. Reload to use the latest copy.');
        preview.save(next);
        lastDraft = preview.read();
      } else {
        const response = await post('save', {version:session.version, site:next});
        session.version = response.version;
      }
      site = next;
      showList(true);
      message(demo ? 'Preview saved in this browser.' : verb);
    } catch (error) {
      message(error.status === 409 ? 'Someone else saved first. Reload before editing the latest copy.' : error.message, 8500);
    } finally { busy = false; main.inert = false; }
  }

  document.addEventListener('click', event => {
    if (!event.target.closest('summary')) more.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if (more.open) more.open = false;
      else if (!busy && !uploading && event.target.type !== 'search') {
        const cancel = $('#select[aria-pressed=true]');
        if (cancel) { cancel.click(); cancel.focus(); }
      }
    }
  });
  $('#logout').onclick = async () => {
    if (!await mayLeave()) return;
    try { session = await request('logout', {}); login(); }
    catch (error) { message(error.message); }
  };
  $('#reset').onclick = async () => {
    if (busy || uploading || !await confirmAction('Reset local preview?', 'This removes all changes and uploaded files from this browser, including unsaved edits.', 'Reset')) return;
    try { await preview.reset(); changed = false; location.reload(); }
    catch (error) { message(error.message); }
  };
  for (const button of $$('nav button')) button.onclick = async () => {
    if (!await mayLeave()) return;
    tab = button.dataset.tab;
    search = '';
    showList();
  };
  $('.brand').onclick = event => {
    if (!site) return;
    event.preventDefault();
    $('[data-tab="projects"]').click();
  };

  const saveLabel = () => demo ? 'Save preview' : 'Publish';
  const client = project => project.credits?.find(c => c.label.toUpperCase() === 'CLIENT')?.value;
  const pages = () => Object.keys(site.pages || {});
  const pageName = key => key.charAt(0).toUpperCase() + key.slice(1).replaceAll('-', ' ');

  function showList(restore = false) {
    changed = false;
    $('#preview').href = '../';
    document.title = pageName(tab) + ' · Dimensional Service™';
    for (const button of $$('nav button')) {
      if (button.dataset.tab === (tab === 'trash' ? 'projects' : tab)) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    if (tab === 'media') mediaLibrary(main);
    else if (tab === 'pages') {
      main.innerHTML = '<div class="toolbar"><h1>Pages<span class="count">' + pages().length + '</span></h1></div>' +
        '<section>' + pages().map(key => '<button class="page" data-key="' + esc(key) + '">' +
          esc(pageName(key)) + icon('arrow') + '</button>').join('') + '</section>';
      for (const button of $$('.page', main)) button.onclick = () => editPage(button.dataset.key);
    } else projects();
    window.scrollTo(0, restore ? listY : 0);
  }
  // Reconstruct the full order first so separate and partial restores keep their slots.
  async function moveProjects(ids, restoring) {
    if (!ids.size || busy || uploading) return;
    const entries = site.trash || [];
    const full = [...site.projects];
    for (const entry of [...entries].sort((a, b) => a.index - b.index)) {
      full.splice(entry.index, 0, entry.project);
    }
    const count = ids.size;
    const subject = count === 1 ? '“' + full.find(p => ids.has(p.id)).title + '”' : count + ' projects';
    const title = restoring ? 'Restore ' + subject + '?' : 'Move ' + subject + ' to Trash?';
    const detail = restoring ? 'Previous visibility settings will apply.' :
      (changed ? 'Unsaved edits will be discarded. ' : '') + 'You can restore from Trash. Media files will be kept.';
    if (!await confirmAction(title, detail, restoring ? 'Restore' : 'Move to Trash')) return;
    const deletedAt = new Date().toISOString();
    let trash;
    if (restoring) {
      trash = entries.filter(entry => !ids.has(entry.project.id));
    } else {
      const moved = [];
      full.forEach((project, index) => {
        if (ids.has(project.id)) moved.push({project, index, deletedAt,
          beforeId:full[index - 1]?.id ?? null, afterId:full[index + 1]?.id ?? null});
      });
      trash = [...moved, ...entries];
    }
    const excluded = new Set(trash.map(entry => entry.project.id));
    const projects = full.filter(project => !excluded.has(project.id));
    listY = scrollY;
    await save({...site, projects, trash}, (count === 1 ? 'Project' : count + ' projects') +
      (restoring ? ' restored' : ' moved to Trash'));
  }

  function projects() {
    const restoring = tab === 'trash';
    const trash = site.trash || [];
    const ordered = restoring ? trash.map(entry => entry.project) : [...site.projects];
    let selecting = restoring, anchor = null;
    const selected = new Set();
    main.innerHTML = '<div class="toolbar projects-toolbar"><div class="list-heading"><h1>' +
      (restoring ? 'Trash' : 'Projects') + '<span class="count"></span></h1>' +
      '<button id="switch-list">' + (restoring ? icon('back') + 'Projects' :
        icon('trash') + 'Trash' + (trash.length ? ' (' + trash.length + ')' : '')) + '</button></div>' +
      '<div class="tools"><label class="search">' + icon('search') +
      '<input type="search" placeholder="Search" aria-label="Search projects" value="' + esc(search) + '"></label>' +
      (restoring ? '' : '<button id="select" class="button" aria-pressed="false">Select</button>' +
        '<button id="add" class="button primary" aria-label="New project">' + icon('plus') + '<span>New project</span></button>') +
      '</div></div>' +
      '<div class="actions order-bar" hidden><p>Order changed</p><div class="buttons">' +
      '<button id="cancel" class="button">Cancel</button><button id="order" class="button active">' + saveLabel() +
      '</button></div></div>' +
      '<div class="actions bulk" hidden><label><input type="checkbox" id="select-all" aria-label="Select all visible projects">All</label>' +
      '<span role="status" id="selected-count"></span><button class="button" id="move-projects" disabled>' +
      (restoring ? 'Restore' : 'Move to Trash') + '</button></div>' +
      '<div class="row columns" aria-hidden="true"><span></span><span class="order">No.</span>' +
      '<span>Preview</span><span>Project</span><span class="tags">Services</span><span></span></div><div id="rows"></div>';
    const rows = $('#rows'), query = $('input[type="search"]');
    const all = $('#select-all'), select = $('#select'), action = $('#move-projects');
    action.classList.toggle('discard', !restoring);
    $('#switch-list').onclick = async () => {
      if (!await mayLeave()) return;
      tab = restoring ? 'projects' : 'trash';
      search = '';
      showList();
    };
    function syncSelection() {
      const visible = $$('.row', rows);
      $('.bulk').hidden = !selecting || !visible.length;
      if (select) {
        select.disabled = changed || !ordered.length;
        select.textContent = selecting ? 'Cancel' : 'Select';
        select.setAttribute('aria-pressed', String(selecting));
        $('#add').hidden = selecting;
      }
      if (!selecting) return;
      all.checked = !!visible.length && selected.size === visible.length;
      all.indeterminate = selected.size > 0 && !all.checked;
      action.disabled = !selected.size;
      $('#selected-count').textContent = selected.size + ' selected';
      for (const row of visible) {
        const checked = selected.has(ordered[Number(row.dataset.index)].id);
        $('.pick', row).checked = checked;
        row.classList.toggle('selected', checked);
      }
    }
    function setSelected(row, value, range) {
      const visible = $$('.row', rows);
      const start = range && anchor ? visible.indexOf(anchor) : visible.indexOf(row);
      const end = visible.indexOf(row);
      for (const item of visible.slice(Math.min(start, end), Math.max(start, end) + 1)) {
        const id = ordered[Number(item.dataset.index)].id;
        if (value) selected.add(id);
        else selected.delete(id);
      }
      anchor = row;
      syncSelection();
    }
    if (select) select.onclick = () => {
      selecting = !selecting;
      render();
    };
    all.onchange = () => {
      anchor = null;
      selected.clear();
      if (all.checked) for (const row of $$('.row', rows)) selected.add(ordered[Number(row.dataset.index)].id);
      syncSelection();
    };
    action.onclick = () => moveProjects(new Set(selected), restoring);
    const position = i => String(i + 1).padStart(2, '0');
    if (!restoring) $('#add').onclick = async () => { if (await mayLeave()) editProject(-1); };
    query.oninput = () => { search = query.value; render(); };
    $('#order').onclick = () => { listY = scrollY; save({...site, projects:ordered}, 'Order published'); };
    $('#cancel').onclick = () => { listY = scrollY; showList(true); };

    function render() {
      // Selection is scoped to the visible search results.
      selected.clear();
      anchor = null;
      const term = search.trim().toLowerCase();
      rows.innerHTML = ordered.map((project, index) => {
        const {title, tags, year, credits} = project;
        const details = [client(project), year, project.inGrid === false && (project.inVideos ? 'Videos only' : 'Hidden')].filter(v => v && v !== title).join(' · ');
        const haystack = [title, ...tags, year, ...credits.map(c => c.value)].join(' ').toLowerCase();
        if (term && !haystack.includes(term)) return '';
        return '<div class="row" data-index="' + index + '">' +
          (selecting ? '<input class="pick" type="checkbox" aria-label="Select ' + esc(title) + '">' :
            '<button class="handle" aria-label="Reorder ' + esc(title) + '" title="Drag to reorder, or press ↑ or ↓" ' +
            (term ? 'disabled' : '') + '>' + icon('handle') + '</button>') +
          '<span class="order">' + position(index) + '</span>' +
          '<span class="thumb"><img alt="" loading="lazy" decoding="async"></span>' +
          (selecting ? '<span class="row-title">' : '<button class="row-title">') + esc(title) +
          (details ? '<small>' + esc(details) + '</small>' : '') + (selecting ? '</span>' : '</button>') +
          '<span class="tags">' + tags.map(tag => '<span>' + swatch(tag) + esc(tag) + '</span>').join('') + '</span>' +
          (selecting ? '' : icon('arrow')) + '</div>';
      }).join('');
      $('.count').textContent = rows.children.length;
      syncSelection();
      if (!rows.children.length) rows.innerHTML = '<p class="empty subtle">' + (term ? 'No matching projects.' : restoring ? 'Trash is empty.' : 'No projects yet.') + '</p>';
      for (const row of $$('.row', rows)) {
        const index = Number(row.dataset.index);
        const project = ordered[index];
        const image = $('img', row);
        const thumb = (project.image || project.videoPoster || '').replace(/^assets\/posters\/([0-9a-f]{16})\.jpg$/, 'assets/responsive/$1-224.webp');
        if (thumb) source(thumb).then(url => { image.src = url; }).catch(() => image.hidden = true);
        image.onerror = () => image.hidden = true;
        if (selecting) {
          row.onclick = event => setSelected(row, !selected.has(project.id), event.shiftKey);
          continue;
        }
        if (project.animation) hoverPreview(row, project.animation);
        $('.row-title', row).onclick = async () => {
          if (await mayLeave()) editProject(site.projects.indexOf(project));
        };
        const handle = $('.handle', row);
        handle.onpointerdown = event => drag(event, row, index);
        handle.onkeydown = event => {
          if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          const to = index + (event.key === 'ArrowUp' ? -1 : 1);
          if (move(index, to)) $('.handle', rows.children[to]).focus();
        };
      }
    }
    // Match the portfolio hover without starting every loop while scrolling.
    function hoverPreview(row, path) {
      let timer, loop;
      row.onpointerenter = event => {
        if (event.pointerType !== 'mouse' || event.buttons || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        timer = setTimeout(async () => {
          const url = await source(path).catch(() => null);
          if (!url || !row.isConnected || !row.matches(':hover')) return;
          loop = document.createElement(isMovie(url) ? 'video' : 'img');
          if (loop.tagName === 'VIDEO') loop.playsInline = loop.muted = loop.loop = loop.autoplay = true;
          else loop.alt = '';
          loop.onerror = () => loop?.remove();
          loop.src = url;
          $('.thumb', row).append(loop);
        }, 180);
      };
      row.onpointerleave = () => {
        clearTimeout(timer);
        loop?.remove();
        loop = null;
      };
    }
    function move(from, to) {
      if (to === from || to < 0 || to >= ordered.length) return false;
      ordered.splice(to, 0, ordered.splice(from, 1)[0]);
      changed = ordered.some((project, i) => project !== site.projects[i]);
      $('.order-bar', main).hidden = !changed;
      render();
      return true;
    }
    function drag(event, row, index) {
      if (event.button !== 0 || !event.isPrimary) return;
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      row.classList.add('dragging');
      let target = index, indicator, frame, y = event.clientY;
      function update() {
        indicator?.classList.remove('before', 'after');
        indicator = document.elementFromPoint(row.getBoundingClientRect().left + 15, y)?.closest('#rows .row');
        if (indicator) {
          const box = indicator.getBoundingClientRect();
          const after = y > box.top + box.height / 2;
          target = Number(indicator.dataset.index) + Number(after);
          if (target > index) target--;
          if (target !== index) indicator.classList.add(after ? 'after' : 'before');
        } else target = index;
        const amount = y < 70 ? -12 : y > innerHeight - 70 ? 12 : 0;
        if (amount) window.scrollBy(0, amount);
        frame = requestAnimationFrame(update);
      }
      function stop() {
        cancelAnimationFrame(frame);
        row.classList.remove('dragging');
        indicator?.classList.remove('before', 'after');
        handle.onpointermove = handle.onpointercancel = handle.onpointerup = null;
      }
      handle.onpointermove = e => { y = e.clientY; };
      handle.onpointerup = () => { stop(); move(index, target); };
      handle.onpointercancel = stop;
      update();
    }
    render();
  }

  // Keep media paths relative to the site folder so FTP installs can move.
  const isMovie = url => /\.(mp4|m4v|mov|webm)(?:[?#]|$)/i.test(url);
  async function source(value) {
    if (preview.isLocal(value)) return preview.resolve(value);
    const url = new URL(value, preview.root);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use a web link or a site path.');
    return url.href;
  }
  function embed(link) {
    const url = new URL(link);
    const host = url.hostname.replace(/^(www\.|m\.)/, '');
    if (['player.vimeo.com', 'vimeo.com'].includes(host)) {
      const match = url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?/i);
      if (match) {
        const hash = match[2] || url.searchParams.get('h');
        return 'https://player.vimeo.com/video/' + match[1] + (hash ? '?h=' + encodeURIComponent(hash) : '');
      }
    }
    if (['youtu.be','youtube.com','youtube-nocookie.com'].includes(host)) {
      const video = url.searchParams.get('v') || url.pathname.split('/').pop();
      if (/^[\w-]{11}$/.test(video)) return 'https://www.youtube-nocookie.com/embed/' + video;
    }
    return null;
  }
  const mediaMeta = new Map();
  function remember(url, meta) {
    if (meta) mediaMeta.set(url, {...meta, src:url});
  }
  function bindVideo(data, value) {
    const meta = mediaMeta.get(value);
    delete data.ratio;
    delete data.videoMeta;
    if (meta) {
      data.videoMeta = {...meta};
      data.ratio = meta.width / meta.height;
    }
  }
  function uploadSummary(size, file, meta) {
    const format = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MiB' : Math.ceil(bytes / 1024) + ' KiB';
    const result = size > file.size * 1.05 ? format(size) + ' → ' + format(file.size) : format(file.size);
    return result + (meta ? meta.loop ? ' · Silent loop' : meta.hasAudio ? ' · Sound kept' : ' · Silent film' : '');
  }
  async function sendFile(file, report, role = 'film') {
    if (file.size > (session?.maxFileBytes ?? maxSize)) throw new Error('Choose a file smaller than 1 GiB.');
    if (!demo && !session.maxUploadBytes) throw new Error('Uploads are disabled on this server.');
    if (!window.PortfolioMedia) throw new Error('Reload the editor before uploading files.');
    const prepared = await window.PortfolioMedia.prepare(file, role, report);
    const {meta, poster} = prepared;
    report('Uploading…');
    if (poster) meta.poster = await storeFile(poster, () => {});
    const url = await storeFile(prepared.file, n => report('Uploading · ' + n + '%'), meta);
    remember(url, meta);
    return {url, name:prepared.file.name, meta, summary:uploadSummary(file.size, prepared.file, meta)};
  }
  async function storeFile(file, progress, meta) {
    if (!file.size) throw new Error('Choose a non-empty media file.');
    if (file.size > (session?.maxFileBytes ?? maxSize)) throw new Error('Choose a file smaller than 1 GiB.');
    if (demo) return preview.upload(file, meta);
    const bytes = session.maxUploadBytes;
    if (!bytes) throw new Error('Uploads are disabled on this server.');
    const total = Math.ceil(file.size / bytes);
    const id = crypto.randomUUID().replaceAll('-', '');
    for (let i = 0; i < total; i++) {
      const data = new FormData();
      data.append('file', file.slice(i * bytes, (i + 1) * bytes), file.name);
      data.append('uploadId', id);
      data.append('total', total);
      data.append('index', i);
      if (meta && i === total - 1) data.append('videoMeta', JSON.stringify(meta));
      const result = await post('upload', data);
      if (result.url) return result.url;
      if (result.next !== i + 1) throw new Error('Upload interrupted. Please try again.');
      progress(Math.round(result.next / total * 100));
    }
    throw new Error('Choose a non-empty media file.');
  }
  function dirty() {
    changed = true;
    refreshPublish();
  }
  function refreshPublish() {
    const submit = $('#publish');
    if (submit) submit.disabled = uploading > 0 || !changed;
  }

  const thumbnail = url => url.replace(/^assets\/posters\/([0-9a-f]{16})\.jpg$/, 'assets/responsive/$1-224.webp');
  const imageTypes = '.jpg,.jpeg,.png,.webp,.gif,.avif';
  const videoTypes = '.mp4,.m4v,.webm,.mov';
  const mediaTypes = imageTypes + ',' + videoTypes;
  const accepts = (file, extensions) => extensions.split(',').includes('.' + file.name.split('.').pop().toLowerCase());
  function filename(url) {
    const name = url.split(/[?#]/)[0].split('/').pop() || url;
    try { return decodeURIComponent(name); } catch { return name; }
  }

  // Index original URLs, not generated thumbnails or temporary object URLs.
  // Multiple roles and projects can share the same file.
  function catalog(uploads) {
    const items = new Map();
    function add(url, owner, role, poster, name) {
      if (!url || typeof url !== 'string') return;
      if (!items.has(url)) {
        const hosted = /^https?:\/\//i.test(url) && embed(url);
        items.set(url, {url, name:name || filename(url), video:!!hosted || isMovie(url), hosted, uses:[]});
      }
      const item = items.get(url);
      if (owner) item.uses.push({owner, role});
      if (poster && poster !== url) item.poster ||= poster;
    }
    for (const file of uploads) {
      remember(file.url, file.meta);
      add(file.url, '', '', file.meta?.poster, file.name);
    }
    // Keep original media selectable and show which files a restore would use.
    const archived = (site.trash || []).map(({project}) => ({...project, title:project.title + ' · Trash'}));
    for (const p of [...site.projects, ...archived]) {
      add(p.image, p.title, 'Thumbnail');
      add(p.animation, p.title, 'Hover', p.image);
      add(p.video, p.title, 'Project', p.videoPoster || p.image);
      add(p.videoPoster, p.title, 'Video poster');
      add(p.videoRepeat?.poster, p.title, 'Second poster');
    }
    for (const [page, sections] of Object.entries(site.pages)) {
      sections.forEach((section, i) => {
        const title = pageName(page) + ' · ' + (section.title || 'Section ' + (i + 1));
        add(section.image, title, 'Image');
        add(section.video, title, 'Video', section.image);
        section.previews?.forEach(entry => add(entry.image, title, 'Hover · ' + entry.term));
      });
    }
    for (const item of items.values()) {
      const meta = mediaMeta.get(item.url);
      item.kind = !item.video ? 'Image' : !meta ? 'Video' : meta.loop ? 'Silent loop' :
        meta.hasAudio ? 'Film with sound' : 'Silent film';
      if (meta) item.kind += ' · ' + (meta.duration < 1 ? '<1' : Math.round(meta.duration)) + ' s';
    }
    return [...items.values()];
  }

  function mediaDialog(kind) {
    const dialog = document.createElement('dialog');
    dialog.className = kind;
    dialog.setAttribute('aria-labelledby', kind + '-title');
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    return dialog;
  }

  async function inspectMedia(item) {
    const dialog = mediaDialog('inspect');
    dialog.innerHTML = '<div class="inspect-head"><h2 id="inspect-title">' + esc(item.name) + '</h2>' +
      '<button class="dismiss" aria-label="Close preview">' + icon('close') + '</button></div>' +
      '<div class="asset-frame"></div><div class="usage">' +
      (item.uses.length ? item.uses.map(use => '<div>' + esc(use.owner) + '<small>' + esc(use.role) + '</small></div>').join('')
        : 'Unused · Choose this file from the library in a project or page.') + '</div>';
    $('.dismiss', dialog).onclick = () => dialog.close();
    dialog.showModal();
    const frame = $('.asset-frame', dialog);
    const fail = () => { frame.textContent = 'Preview unavailable'; };
    try {
      const url = await source(item.url);
      if (!dialog.isConnected) return;
      const media = document.createElement(item.hosted ? 'iframe' : item.video ? 'video' : 'img');
      media.title = item.name;
      if (item.video) media.controls = media.playsInline = true;
      else media.alt = item.name;
      media.onerror = fail;
      media.src = item.hosted || url;
      frame.append(media);
    } catch { fail(); }
  }

  function chooseMedia(label, options) {
    if (busy || uploading) return;
    const dialog = mediaDialog('picker');
    mediaLibrary(dialog, {label, ...options});
    dialog.showModal();
  }

  async function mediaLibrary(host, {label, role = 'film', accept = mediaTypes, multiple = false, use, allowEmbed = false} = {}) {
    const picking = !!use;
    const root = document.createElement('section');
    root.className = 'library';
    host.replaceChildren(root);
    const kinds = accept === mediaTypes ? [['all','All'],['image','Images'],['video','Videos']] :
      [accept === imageTypes ? ['image','Images'] : ['video','Videos']];
    const title = picking ? label : 'Media';
    root.innerHTML =
      '<div class="toolbar"><h1 id="picker-title">' + esc(title) + '<span class="count"></span></h1>' +
        '<div class="tools"><label class="search">' + icon('search') +
        '<input type="search" placeholder="Search" aria-label="Search media"></label>' +
        '<input type="file" class="library-files" accept="' + accept + '" multiple hidden>' +
        '<button class="button primary library-upload">' + icon('upload') + 'Upload</button></div>' +
        (picking ? '<button class="dismiss" aria-label="Cancel">' + icon('close') + '</button>' : '') +
      '</div>' +
      '<div class="library-filters">' +
        [...kinds,['uploads','Uploads'],['unused','Unused']].map(([key,text]) =>
          '<button type="button" data-filter="' + key + '">' + text + '</button>').join('') +
        '</div>' +
      '<div class="library-status" role="status">Loading media…</div>' +
      '<div class="library-scroll"><div class="library-grid"></div><button class="button show-more" hidden>Show more</button></div>' +
      (picking ? '<div class="selection"><span aria-live="polite"></span><button class="button active attach" disabled>' +
        (multiple ? 'Add to gallery' : 'Use file') + '</button></div>' : '');
    const input = $('.library-files', root), uploadButton = $('.library-upload', root);
    const query = $('input[type=search]', root), grid = $('.library-grid', root);
    const status = $('.library-status', root), moreFiles = $('.show-more', root);
    const selected = new Set();
    let filter = kinds[0][0], files = [], items = [], limit = 48, sending = false;
    const close = () => { if (!sending) host.close(); };
    if (picking) {
      $('.dismiss', root).onclick = close;
      host.oncancel = e => { if (sending) e.preventDefault(); };
      $('.attach', root).onclick = () => {
        if (!selected.size || sending) return;
        close();
        use([...selected]);
      };
    }
    function syncSelection() {
      if (!picking) return;
      const paths = [...selected];
      $('.selection span', root).textContent = multiple ? paths.length + ' selected' :
        (paths.length ? items.find(item => item.url === paths[0])?.name : 'Select one file');
      $('.attach', root).disabled = !paths.length || sending;
      for (const button of $$('.media-tile', grid)) {
        const index = paths.indexOf(button.dataset.url);
        button.setAttribute('aria-pressed', String(index >= 0));
        $('.marker', button).textContent = index < 0 ? '' : index + 1;
      }
    }
    function render() {
      const terms = query.value.trim().toLowerCase().split(/\s+/);
      const matches = items.filter(item => {
        if (picking && item.hosted && !allowEmbed) return false;
        if (accept === imageTypes && item.video || accept === videoTypes && !item.video) return false;
        if (filter === 'image' && item.video || filter === 'video' && !item.video) return false;
        if (filter === 'uploads' && !item.uploaded || filter === 'unused' && item.uses.length) return false;
        const text = [item.name, item.url, item.kind, ...item.uses.flatMap(u => [u.owner,u.role])].join(' ').toLowerCase();
        return terms.every(term => text.includes(term));
      });
      for (const button of $$('[data-filter]', root)) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
      $('.count', root).textContent = matches.length;
      grid.replaceChildren();
      if (!matches.length) grid.innerHTML = '<p class="empty subtle">No matching files.</p>';
      for (const item of matches.slice(0, limit)) {
        const tile = document.createElement('button');
        const first = item.uses[0];
        const name = first && !item.uploaded ? first.owner : item.name;
        const detail = first ? first.role + (item.uses.length > 1 ? ' +' + (item.uses.length - 1) : '') : 'Unused';
        tile.className = 'media-tile';
        tile.dataset.url = item.url;
        tile.title = item.name + ' · ' + item.kind;
        tile.innerHTML = '<span class="media-thumb">' + (item.video ? '<span class="play">' + icon('play') + '</span>' : '') +
          '<span class="marker"></span></span><span class="media-name">' + esc(name) + '</span>' +
          '<small>' + esc(item.kind) + ' · ' + esc(detail) + '</small>';
        tile.onclick = () => {
          if (!picking) return inspectMedia(item);
          if (selected.has(item.url)) selected.delete(item.url);
          else {
            if (!multiple) selected.clear();
            selected.add(item.url);
          }
          syncSelection();
        };
        grid.append(tile);
        // Poster images stand in for films. Never preload a grid of video files.
        const thumb = item.video ? item.poster : item.url;
        if (!thumb) continue;
        const frame = $('.media-thumb', tile);
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        img.decoding = 'async';
        img.onerror = () => img.remove();
        frame.prepend(img);
        source(thumbnail(thumb)).then(url => { if (tile.isConnected) img.src = url; }).catch(() => img.remove());
      }
      moreFiles.hidden = matches.length <= limit;
      syncSelection();
    }
    function refresh() {
      items = catalog(files);
      const uploads = new Set(files.map(file => file.url));
      items.forEach(item => { item.uploaded = uploads.has(item.url); });
      render();
    }
    function reset() {
      limit = 48;
      $('.library-scroll', root).scrollTop = 0;
      render();
    }
    query.oninput = reset;
    moreFiles.onclick = () => { limit += 48; render(); };
    for (const button of $$('[data-filter]', root)) button.onclick = () => {
      filter = button.dataset.filter;
      reset();
    };
    async function receive(batch) {
      const incoming = [...batch];
      input.value = '';
      if (sending || uploading || !incoming.length) return;
      uploading++;
      sending = uploadButton.disabled = true;
      refreshPublish();
      syncSelection();
      const failed = [], added = [];
      try {
        for (const [i, file] of incoming.entries()) {
          const text = (i + 1) + ' of ' + incoming.length;
          status.textContent = text;
          if (!accepts(file, accept)) {
            failed.push(file.name + ' · Unsupported format');
            continue;
          }
          try {
            added.push(await sendFile(file, step => { status.textContent = text + ' · ' + step; }, role));
          } catch (error) { failed.push(file.name + ' · ' + error.message); }
        }
      } finally {
        sending = uploadButton.disabled = false;
        uploading--;
        refreshPublish();
      }
      if (added.length) {
        const posters = added.filter(item => item.meta?.poster).map(item =>
          ({url:item.meta.poster, name:item.name.replace(/\.mp4$/i, '-poster.') + item.meta.poster.split('.').pop()}));
        files.unshift(...added, ...posters);
        if (picking && !multiple) selected.clear();
        if (picking) for (const file of multiple ? added : added.slice(0,1)) selected.add(file.url);
        filter = kinds[0][0];
        query.value = '';
        limit = 48;
        $('.library-scroll', root).scrollTop = 0;
      }
      status.textContent = failed.length ? failed.join(' · ') : added.length === 1 ? '1 file uploaded · ' + added[0].summary : added.length + ' files uploaded';
      refresh();
    }
    uploadButton.onclick = () => input.click();
    input.onchange = () => receive(input.files);
    root.ondragover = event => {
      event.preventDefault();
      if (event.dataTransfer.types.includes('Files')) root.classList.add('over');
    };
    root.ondragleave = event => { if (!root.contains(event.relatedTarget)) root.classList.remove('over'); };
    root.ondrop = event => {
      event.preventDefault();
      root.classList.remove('over');
      receive(event.dataTransfer.files);
    };
    uploadButton.disabled = true;
    try {
      const listed = demo ? await preview.uploads() : (await post('media', {})).items;
      if (!root.isConnected) return;
      files.push(...listed);
      status.textContent = '';
    } catch (error) {
      status.textContent = 'Could not list uploads. ' + error.message;
    }
    uploadButton.disabled = false;
    if (root.isConnected) refresh();
  }

  function asset(container, data, key, label, {wide = false, motion = false, onUpdate} = {}) {
    const node = document.createElement('div');
    node.className = 'asset' + (wide ? ' wide' : '');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', label);
    const videoOnly = key === 'video' && !data.credits;
    const role = key === 'animation' ? 'loop' : key === 'image' && data.credits ? 'cover' : 'film';
    const extensions = videoOnly ? videoTypes : motion ? mediaTypes : imageTypes;
    const type = extensions === imageTypes ? 'image' : extensions === videoTypes ? 'video' : 'image or video';
    node.innerHTML = '<div class="asset-label">' + esc(label) +
      (role === 'loop' ? ' · 6 s max, silent' : '') + '</div>' +
      '<input type="file" accept="' + extensions + '" aria-label="Upload ' + esc(label) + '" hidden>' +
      '<div class="asset-stage"><div class="asset-frame"></div>' +
      '<div class="asset-actions">' +
      '<button type="button" class="replace">' + icon('upload') + 'Upload new</button>' +
      '<button type="button" class="remove">' + icon('close') + 'Remove</button></div></div>' +
      '<div class="asset-tools"><button type="button" class="browse">' + icon('library') + 'Library</button>' +
      '<button type="button" class="link">Use link</button></div>' +
      '<div class="url" hidden><input aria-label="' + esc(label) + ' link" placeholder="https://…" autocomplete="off"></div>' +
      '<div class="upload" role="status" hidden></div>';
    container.append(node);
    const drop = $('.asset-frame', node), picker = $('[type=file]', node);
    const stage = $('.asset-stage', node), actions = $('.asset-actions', stage);
    const replace = $('.replace', actions), remove = $('.remove', actions);
    const address = $('.url input', node), link = $('.link', node), progress = $('.upload', node);
    const problem = () => { drop.innerHTML = '<span>Preview unavailable</span>'; };
    async function render() {
      const value = data[key];
      actions.hidden = !value;
      link.textContent = value && !preview.isLocal(value) ? 'Edit link' : 'Use link';
      address.value = preview.isLocal(value) ? '' : value || '';
      address.setCustomValidity('');
      drop.replaceChildren();
      if (!value) {
        drop.innerHTML = '<button type="button" aria-label="Upload ' + type + '" title="Upload or drop ' + type + '">' + icon('upload') + 'Upload</button>';
        $('button', drop).onclick = () => picker.click();
        return;
      }
      try {
        const url = await source(value);
        if (value !== data[key]) return;
        const player = motion && embed(url);
        let media;
        if (player) {
          media = document.createElement('iframe');
          media.loading = 'lazy';
          media.title = label;
          media.allowFullscreen = true;
        } else if (motion && isMovie(url)) {
          media = document.createElement('video');
          media.playsInline = true;
          media.preload = 'metadata';
          if (data.videoMeta?.src === value && data.videoMeta.poster) {
            media.poster = await source(data.videoMeta.poster);
            if (value !== data[key]) return;
            media.preload = 'none';
          }
          if (key === 'animation' && !matchMedia('(prefers-reduced-motion: reduce)').matches) media.muted = media.loop = media.autoplay = true;
          else media.controls = true;
        } else {
          media = document.createElement('img');
          media.alt = label;
          media.loading = 'lazy';
        }
        media.onerror = () => { if (drop.contains(media)) problem(); };
        media.src = player || url;
        drop.replaceChildren(media);
      } catch { if (value === data[key]) problem(); }
    }
    function update(value) {
      if (key === 'video' && value !== data[key]) {
        const auto = data.credits && (!data.videoPoster || data.videoPoster === data.videoMeta?.poster);
        bindVideo(data, value);
        if (auto) data.videoPoster = data.videoMeta?.poster || '';
      }
      data[key] = value;
      onUpdate?.();
      dirty();
      render();
    }
    link.onclick = () => {
      if (!address.checkValidity()) { address.reportValidity(); return; }
      address.parentNode.hidden = !address.parentNode.hidden;
      if (!address.parentNode.hidden) address.select();
    };
    address.oninput = () => {
      const value = address.value.trim();
      try {
        const url = new URL(value, preview.root);
        if (value && !['https:', 'http:'].includes(url.protocol)) throw new Error();
        if (value && ((!motion && isMovie(value)) || (videoOnly && !isMovie(value)))) {
          return address.setCustomValidity(videoOnly ? 'Use a direct video link.' : 'Use an image link.');
        }
        const hosted = value && embed(url.href);
        if (hosted && (key !== 'video' || !data.id && !data.credits)) {
          return address.setCustomValidity('Use a direct file link here. Vimeo and YouTube links work for project videos.');
        }
        address.setCustomValidity('');
      } catch { address.setCustomValidity('Use a web link or a site path.'); }
    };
    address.onchange = () => { if (address.reportValidity()) update(address.value.trim()); };
    address.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (address.reportValidity()) address.blur();
      }
    };
    $('.browse', node).onclick = () => chooseMedia(label, {
      accept:extensions, role,
      allowEmbed:key === 'video' && !videoOnly,
      use:([path]) => {
        // A film reused as a hover asset needs its own short, silent file.
        if (role === 'loop' && isMovie(path) && !mediaMeta.get(path)?.loop &&
            (preview.isLocal(path) || /^media\/uploads\/[\w-]+\.\w+$/i.test(path))) {
          return receive(null, path);
        }
        update(path);
        address.parentNode.hidden = true;
      }
    });
    replace.onclick = () => picker.click();
    remove.onclick = async () => {
      if (uploading || !await confirmAction('Remove ' + label.toLowerCase() + '?',
        'Other uses of this file stay unchanged.', 'Remove')) return;
      update('');
      address.parentNode.hidden = true;
      $('button', drop).focus();
    };
    picker.onchange = () => receive(picker.files[0]);
    stage.ondragover = event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      stage.classList.add('over');
    };
    stage.ondragleave = event => {
      if (!stage.contains(event.relatedTarget)) stage.classList.remove('over');
    };
    stage.ondrop = event => {
      event.preventDefault();
      stage.classList.remove('over');
      receive(event.dataTransfer.files[0]);
    };
    async function receive(file, existing) {
      if ((!file && !existing) || node.inert) return;
      picker.value = '';
      if (file && !accepts(file, extensions)) {
        if (extensions === videoTypes) return message('Choose an MP4, M4V, WebM or MOV video.');
        return message(motion ? 'Choose a JPG, PNG, GIF, WebP, AVIF, MP4, WebM or MOV file.' : 'Choose a JPG, PNG, GIF, WebP or AVIF image.');
      }
      uploading++;
      refreshPublish();
      node.inert = true;
      progress.hidden = false;
      progress.textContent = 'Preparing…';
      try {
        if (existing) {
          let blob;
          if (preview.isLocal(existing)) {
            blob = await preview.file(existing);
          } else {
            const response = await fetch(await source(existing), {mode:'same-origin'});
            if (response.ok) blob = await response.blob();
          }
          if (!blob) throw new Error('Could not read this film. Try uploading the original file.');
          file = new File([blob], filename(existing), {type:blob.type});
        }
        const uploaded = await sendFile(file, step => { progress.textContent = step; }, role);
        update(uploaded.url);
        message(uploaded.summary);
        address.parentNode.hidden = true;
      } catch (error) { message(error.message, 8000); }
      finally {
        node.inert = false;
        progress.hidden = true;
        uploading--;
        refreshPublish();
      }
    }
    render();
    return render;
  }

  function editor(body, submit) {
    listY = scrollY;
    window.scrollTo(0, 0);
    main.innerHTML = '<form id="edit"><div class="actions"><button type="button" class="back">' +
      icon('back') + pageName(tab) + '</button><div class="buttons">' +
      '<button type="submit" id="publish" class="button active" disabled>' + saveLabel() + '</button></div></div>' +
      body + '</form>';
    const form = $('#edit');
    form.addEventListener('input', event => { if (event.target.type !== 'file') dirty(); });
    form.onsubmit = event => {
      event.preventDefault();
      if (changed && !busy && !uploading) submit(new FormData(form));
    };
    $('.back', form).onclick = async () => { if (await mayLeave()) showList(true); };
    return form;
  }
  const field = (label, name, value, attrs = '') => '<label class="field"><span>' + esc(label) +
    '</span><input name="' + esc(name) + '" value="' + esc(value) + '" ' + attrs + '></label>';
  function uniqueId(title) {
    const base = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    let id = base, n = 2;
    while (site.projects.some(p => p.id === id) || site.trash?.some(entry => entry.project.id === id)) id = base + '-' + n++;
    return id;
  }
  function editProject(index) {
    const fresh = index === -1;
    const item = fresh ? {
      title:'', image:'', animation:'', video:'', videoPoster:'', tags:[],
      credits:defaultCredits.map(label => ({label, value:''})),
      year:String(new Date().getFullYear()), inVideos:true
    } : clone(site.projects[index]);
    const count = site.projects.length + Number(fresh);
    document.title = (fresh ? 'New project' : item.title) + ' · Dimensional Service™';
    const form = editor(
      '<input name="title" class="title" aria-label="Project title" placeholder="Project title" required pattern=".*\\S.*" value="' + esc(item.title) + '">' +
      '<div class="form-grid"><div>' +
      '<p class="caption" id="services">Services</p><div class="choices" role="group" aria-labelledby="services">' +
      site.tags.map(tag => '<label><input type="checkbox" name="tag" value="' + esc(tag) + '"' + (item.tags.includes(tag) ? ' checked' : '') +
        '><span>' + swatch(tag) + esc(tag) + '</span></label>').join('') + '</div>' +
      '<div class="two">' + field('Year', 'year', item.year, 'inputmode="numeric"') +
      field('Position', 'position', fresh ? 1 : index + 1, 'type="number" min="1" max="' + count + '" required') + '</div>' +
      '<div class="block"><p class="caption">Credits</p><div id="credits"></div>' +
      '<button type="button" class="text-add" id="add-credit">' + icon('plus') + 'Add credit</button></div>' +
      '<div class="visibility"><label class="check"><input type="checkbox" name="inGrid"' + (item.inGrid !== false ? ' checked' : '') + '>Show in grid</label>' +
      '<label class="check"><input type="checkbox" name="inVideos"' + (item.inVideos ? ' checked' : '') + '>Show in Videos</label></div>' +
      '<div id="optional-poster"><details><summary>Video options</summary>' +
      field('Video order', 'videoOrder', item.videoOrder, 'type="number" min="0" placeholder="First"') +
      '<div class="asset-grid"></div></details></div></div>' +
      '<div class="asset-grid" id="media"></div></div>' +
      (fresh ? '' : '<button type="button" class="danger" id="delete">Move to Trash</button>'),
      fields => {
        const title = fields.get('title').trim();
        const tags = fields.getAll('tag');
        const credits = $$('.credit', form).map(row => ({
          ...item.credits[Number(row.dataset.original)],
          label:$('.role', row).value.trim(), value:$('.value', row).value.trim()
        })).filter(c => c.value);
        if (credits.some(c => !c.label)) return message('Enter a role for each credit.');
        const next = {...item, title, id:item.id || uniqueId(title), year:fields.get('year').trim(),
          tags:[...item.tags.filter(tag => tags.includes(tag)), ...tags.filter(tag => !item.tags.includes(tag))],
          credits, inGrid:fields.has('inGrid'), inVideos:fields.has('inVideos')};
        // Keep the original site's variants until the corresponding field changes.
        if (title !== item.title) delete next.videoTitle;
        if (next.year !== item.year) delete next.videoYear;
        if (client(next) !== client(item)) delete next.indexClient;
        if (JSON.stringify(credits) !== JSON.stringify(item.credits)) delete next.videoCredits;
        if (!item.videoRepeat?.poster) delete next.videoRepeat;
        if (fields.get('videoOrder')) next.videoOrder = Number(fields.get('videoOrder'));
        else delete next.videoOrder;
        const projects = [...site.projects];
        if (!fresh) projects.splice(index, 1);
        projects.splice(Number(fields.get('position')) - 1, 0, next);
        search = '';
        if (fresh) listY = 0;
        save({...site, projects}, 'Project published');
      });
    const container = $('#media');
    asset(container, item, 'image', 'Cover image');
    asset(container, item, 'animation', 'Hover image or loop', {motion:true});
    asset(container, item, 'video', 'Project video or photo', {wide:true, motion:true, onUpdate:() => renderPoster()});
    const posters = $('#optional-poster .asset-grid');
    const renderPoster = asset(posters, item, 'videoPoster', 'Poster image', {wide:true});
    if (item.videoRepeat) {
      asset(posters, item.videoRepeat, 'poster', 'Second entry in Videos', {wide:true});
      posters.insertAdjacentHTML('afterend', '<p class="hint">Remove the second poster to list the film only once.</p>');
    }
    function addCredit(credit, original = -1) {
      const row = document.createElement('div');
      row.className = 'credit';
      row.dataset.original = original;
      row.innerHTML = '<input class="role" aria-label="Credit role" placeholder="Role" value="' + esc(credit.label) + '">' +
        '<input class="value" aria-label="Credit name" placeholder="Name" value="' + esc(credit.value) + '">' +
        '<button type="button" aria-label="Remove credit">' + icon('close') + '</button>';
      $('button', row).onclick = () => { row.remove(); dirty(); };
      $('#credits').append(row);
      if (original < 0) { dirty(); $('input', row).focus(); }
    }
    item.credits.forEach(addCredit);
    $('#add-credit').onclick = () => addCredit({label:'',value:''});
    if (fresh) $('.title').focus();
    else {
      $('#preview').href = '../?project=' + encodeURIComponent(item.id);
      $('#delete').onclick = () => moveProjects(new Set([site.projects[index].id]), false);
    }
  }

  function editPage(key) {
    const sections = clone(site.pages[key]);
    const actions = {normal:'Add section'};
    if (key === 'about') Object.assign(actions, {member:'Add team member', slide:'Add office photo'});
    document.title = pageName(key) + ' · Dimensional Service™';
    $('#preview').href = '../?page=' + encodeURIComponent(key);
    const form = editor('<h1 class="form-heading">' + esc(pageName(key)) + '</h1><section id="sections"></section>' +
      '<div class="add-actions">' + Object.entries(actions).map(([type, text]) =>
        '<button type="button" class="text-add" data-kind="' + type + '">' + icon('plus') + text + '</button>'
      ).join('') + '</div>',
      () => save({...site, pages:{...site.pages, [key]:sections}}, 'Page published'));
    const blocks = $('#sections');

    function addSection(section, index) {
      const {type} = section;
      const block = document.createElement('div');
      block.className = 'form-grid page-section';
      blocks.insertBefore(block, blocks.children[index] || null);
      const left = document.createElement('div'), right = document.createElement('div');
      right.className = 'asset-grid';
      block.append(left, right);
      const label = {member:'Name',slide:'Photo description',intro:'Heading on mobile'}[type] || 'Heading';
      const heading = ['team','office','headline'].includes(type);
      const hasMedia = !type || ['member','slide'].includes(type) || 'image' in section || 'video' in section;
      if (!hasMedia) right.remove();
      if (type !== 'contact') left.innerHTML = field(label, 'heading', section.title);
      if (type === 'member' || type === 'contact') {
        const names = type === 'member' ? ['Email','Phone'] : ['Phone','Email','Instagram username'];
        const values = section.text.split('\n');
        names.forEach((name, i) => left.insertAdjacentHTML('beforeend', field(name, 'contact', values[i])));
        for (const input of $$('[name=contact]', left)) {
          input.oninput = () => section.text = $$('[name=contact]', left).map(node => node.value).join('\n');
        }
      } else if (!heading && type !== 'slide') {
        const caption = type === 'steps' ? 'Steps, one per line' :
          type === 'address' ? 'Address · also used for Google Maps' : 'Text';
        const label = document.createElement('label');
        label.className = 'field';
        label.innerHTML = '<span>' + caption + '</span><textarea rows="' + (type === 'address' ? 2 : 6) + '"></textarea>';
        const area = $('textarea', label);
        area.value = section.text || '';
        area.oninput = () => section.text = area.value;
        left.append(label);
        if (type === 'address') {
          delete section.mobileText;
          delete section.map;
        }
      }
      if ($('[name=heading]', left)) $('[name=heading]', left).oninput = event => section.title = event.target.value;
      if (Array.isArray(section.previews)) {
        const details = document.createElement('details');
        details.className = 'hover-images';
        details.innerHTML = '<summary>Hover images</summary><div class="preview-grid"></div>' +
          '<button type="button" class="text-add">' + icon('plus') + 'Add hover image</button>';
        right.append(details);
        function addPreview(entry) {
          const group = document.createElement('div');
          group.innerHTML = field('Word in text', 'term', entry.term, 'required');
          $('input', group).oninput = event => entry.term = event.target.value;
          asset(group, entry, 'image', 'Image');
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'remove-section';
          remove.textContent = 'Remove word';
          remove.onclick = () => {
            if (uploading) return;
            section.previews.splice(section.previews.indexOf(entry), 1);
            group.remove();
            dirty();
          };
          group.append(remove);
          $('.preview-grid', details).append(group);
        }
        section.previews.forEach(addPreview);
        $('.text-add', details).onclick = () => {
          const entry = {term:'',image:''};
          section.previews.push(entry);
          addPreview(entry);
          $('.preview-grid > div:last-child input', details).focus();
          dirty();
        };
      }
      if (hasMedia && (!section.previews || 'image' in section)) {
        asset(right, section, 'image', type === 'member' ? 'Portrait' : 'Image', {wide:true});
      }
      if ('video' in section) asset(right, section, 'video', 'Video', {wide:true, motion:true});
      const remove = document.createElement('button');
      remove.className = 'remove-section';
      remove.type = 'button';
      remove.textContent = 'Remove section';
      left.append(remove);
      remove.onclick = async () => {
        if (uploading || !await confirmAction('Remove section?', 'This change takes effect when you save.', 'Remove')) return;
        sections.splice(sections.indexOf(section), 1);
        block.remove();
        dirty();
      };
      return block;
    }
    sections.forEach(addSection);
    for (const button of $$('[data-kind]', form)) button.onclick = () => {
      const kind = button.dataset.kind;
      const section = {title:'', image:''};
      let index = sections.length;
      if (kind === 'normal') {
        section.text = '';
        if (key === 'digital') section.video = '';
        if (key === 'services') {
          const linkIndex = sections.findIndex(s => s.type === 'digital-link');
          if (linkIndex >= 0) index = linkIndex;
          section.previews = [];
        }
      } else {
        section.type = kind;
        if (kind === 'member') section.text = '';
        const previous = sections.findLastIndex(s => s.type === kind || s.type === (kind === 'slide' ? 'office' : 'team'));
        if (previous >= 0) index = previous + 1;
      }
      sections.splice(index, 0, section);
      const block = addSection(section, index);
      dirty();
      block.scrollIntoView({block:'center'});
      $('input', block).focus({preventScroll:true});
    };
  }

  // A demo upload has no remote URL. Include its bytes beside the portable
  // site.json so a browser-only export never contains broken IndexedDB links.
  async function exportContent() {
    const files = new Map();
    const {trash, ...active} = site;
    const raw = JSON.stringify(active, (_, value) => {
      if (!preview.isLocal(value)) return value;
      const path = 'media/uploads/' + value.slice(4).split('/')[0] + '.' + value.split('.').pop().toLowerCase();
      files.set(value, path);
      return path;
    }, 2);
    const json = new Blob([raw + '\n'], {type:'application/json'});
    if (!files.size) return download(json, 'site.json');
    message('Preparing export…', 0);
    const entries = [['content/site.json', json]];
    for (const [id, path] of files) {
      const file = await preview.file(id);
      if (!file) throw new Error('A local file is missing. Replace it before exporting.');
      entries.push([path, file]);
    }
    download(await zip(entries), 'dimensional-content.zip');
    message('Export ready');
  }
  async function zip(entries) {
    // ZIP32, store only. Read in chunks so films never need to fit in memory.
    const table = Uint32Array.from({length:256}, (_, c) => {
      for (let i = 0; i < 8; i++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      return c;
    });
    const u16 = n => Uint8Array.of(n, n >>> 8);
    const u32 = n => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24);
    let offset = 0;
    const output = [], directory = [];
    for (const [name, file] of entries) {
      if (file.size + offset > 0xffffffff - 1048576) throw new Error('This export exceeds the 4 GB ZIP limit.');
      let crc = -1;
      const reader = file.stream().getReader();
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        for (const byte of value) crc = (crc >>> 8) ^ table[(byte ^ crc) & 255];
      }
      const path = new TextEncoder().encode(name);
      const info = [u16(20), u16(2048), u16(0), u16(0), u16(33), u32(~crc), u32(file.size),
        u32(file.size), u16(path.length), u16(0)];
      output.push(u32(0x04034b50), ...info, path, file);
      directory.push(u32(0x02014b50), u16(20), ...info, u16(0), u16(0), u16(0), u32(0), u32(offset), path);
      offset += 30 + path.length + file.size;
    }
    const center = new Blob(directory);
    return new Blob([...output, center, u32(0x06054b50), u32(0), u16(entries.length), u16(entries.length),
      u32(center.size), u32(offset), u16(0)], {type:'application/zip'});
  }
  function download(file, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  // Let the browser stream the attachment to disk without buffering full films in JS.
  function downloadArchive(token) {
    const form = document.createElement('form');
    form.method = 'post';
    form.action = 'api.php?action=download';
    form.hidden = true;
    for (const [name, value] of Object.entries({token, csrf:session.csrf})) {
      const field = document.createElement('input');
      field.type = 'hidden';
      field.name = name;
      field.value = value;
      form.append(field);
    }
    document.body.append(form);
    try { form.submit(); } finally { form.remove(); }
  }
  $('#backup').onclick = async () => {
    if (!site || busy || uploading || changed) return message('Finish saving before downloading a backup.');
    const button = $('#backup');
    busy = button.disabled = main.inert = true;
    button.setAttribute('aria-busy', 'true');
    message('Preparing backup…', 0);
    try {
      if (demo) {
        if (preview.read() !== lastDraft) throw new Error('Preview changed in another tab. Reload before downloading.');
        const file = await window.previewBackup(site, preview, zip, text => message(text, 0));
        download(file, 'dimensional-service-preview-' + new Date().toISOString().slice(0, 10) + '.zip');
        message('Preview backup ready. External videos stay linked.', 6500);
      } else {
        const result = await post('backup', {version:session.version});
        if (!result.token || !result.bytes) throw new Error('No backup was received.');
        downloadArchive(result.token);
        message('Backup ready · ' + Math.ceil(result.bytes / 1048576) + ' MB');
      }
    } catch (error) {
      message(error.status === 409 ? 'Content changed. Reload before downloading a backup.' : error.message, 8500);
    } finally {
      busy = button.disabled = main.inert = false;
      button.removeAttribute('aria-busy');
    }
  };
  $('#export').onclick = async () => {
    if (changed || busy || uploading) return message('Save your changes before exporting.');
    try { await exportContent(); }
    catch (error) { message(error.message, 8000); }
  };
  boot();
})();
