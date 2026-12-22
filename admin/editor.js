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
    $('nav').hidden = more.hidden = true;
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
    dialog.innerHTML = '<form method="dialog"><h2>Sign in again</h2><p>Your edits are still here. Sign in to continue.</p>' +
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
    $('nav').hidden = more.hidden = false;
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
      message(demo ? 'Saved to this browser. View site to preview.' : verb);
    } catch (error) {
      message(error.status === 409 ? 'Someone else saved first. Reload before editing the latest copy.' : error.message, 8500);
    } finally { busy = false; main.inert = false; }
  }

  document.addEventListener('click', event => {
    if (!event.target.closest('summary')) more.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') more.open = false;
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

  const demoNote = () => demo ? '<p class="demo-copy">Changes are saved in this browser only. Select View site to see your edits.</p>' : '';
  const saveLabel = () => demo ? 'Save preview' : 'Publish';
  const client = project => project.credits?.find(c => c.label.toUpperCase() === 'CLIENT')?.value;
  const pages = () => Object.keys(site.pages || {});
  const pageName = key => key.charAt(0).toUpperCase() + key.slice(1).replaceAll('-', ' ');

  function showList(restore = false) {
    changed = false;
    $('#preview').href = '../';
    document.title = pageName(tab) + ' · Dimensional Service™';
    for (const button of $$('nav button')) {
      if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    if (tab === 'pages') {
      main.innerHTML = '<div class="toolbar"><h1>Pages<span class="count">' + pages().length + '</span></h1></div>' +
        demoNote() + '<section>' + pages().map(key => '<button class="page" data-key="' + esc(key) + '">' +
          esc(pageName(key)) + icon('arrow') + '</button>').join('') + '</section>';
      for (const button of $$('.page', main)) button.onclick = () => editPage(button.dataset.key);
    } else projects();
    window.scrollTo(0, restore ? listY : 0);
  }
  function projects() {
    main.innerHTML = '<div class="toolbar"><h1>Projects<span class="count"></span></h1>' +
      '<div class="tools"><label class="search">' + icon('search') +
      '<input type="search" placeholder="Search projects" aria-label="Search projects" value="' + esc(search) + '"></label>' +
      '<button id="add" class="button primary">' + icon('plus') + 'New project</button></div></div>' +
      demoNote() + '<div class="actions" hidden><p>Order changed</p><div class="buttons">' +
      '<button id="cancel" class="button">Cancel</button><button id="order" class="button active">' + saveLabel() +
      '</button></div></div><div class="row columns" aria-hidden="true"><span></span><span class="order">No.</span>' +
      '<span>Preview</span><span>Project</span><span class="tags">Services</span><span></span></div><div id="rows"></div>';
    const rows = $('#rows');
    const query = $('input[type="search"]');
    const ordered = [...site.projects];
    const position = i => String(i + 1).padStart(2, '0');
    $('#add').onclick = async () => { if (await mayLeave()) editProject(-1); };
    query.oninput = () => { search = query.value; render(); };
    $('#order').onclick = () => { listY = scrollY; save({...site, projects:ordered}, 'Order published'); };
    $('#cancel').onclick = () => { listY = scrollY; showList(true); };

    function render() {
      const term = search.trim().toLowerCase();
      rows.innerHTML = ordered.map((project, index) => {
        const {title, tags, year, credits} = project;
        const details = [client(project), year, project.inGrid === false && (project.inVideos ? 'Videos only' : 'Hidden')].filter(v => v && v !== title).join(' · ');
        const haystack = [title, ...tags, year, ...credits.map(c => c.value)].join(' ').toLowerCase();
        if (term && !haystack.includes(term)) return '';
        return '<div class="row" data-index="' + index + '">' +
          '<button class="handle" aria-label="Reorder ' + esc(title) + '" title="Drag to reorder, or press ↑ or ↓" ' +
          (term ? 'disabled' : '') + '>' + icon('handle') + '</button>' +
          '<span class="order">' + position(index) + '</span>' +
          '<span class="thumb"><img alt="" loading="lazy" decoding="async"></span>' +
          '<button class="row-title">' + esc(title) + (details ? '<small>' + esc(details) + '</small>' : '') + '</button>' +
          '<span class="tags">' + tags.map(tag => '<span>' + swatch(tag) + esc(tag) + '</span>').join('') + '</span>' +
          icon('arrow') + '</div>';
      }).join('');
      $('.count').textContent = rows.children.length;
      if (!rows.children.length) rows.innerHTML = '<p class="empty subtle">' + (term ? 'No matching projects.' : 'Add your first project to get started.') + '</p>';
      for (const row of $$('.row', rows)) {
        const index = Number(row.dataset.index);
        const project = ordered[index];
        const image = $('img', row);
        const thumb = project.image || project.videoPoster;
        if (thumb) source(thumb).then(url => { image.src = url; }).catch(() => image.hidden = true);
        image.onerror = () => image.hidden = true;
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
      $('.actions', main).hidden = !changed;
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
  async function sendFile(file, progress) {
    if (file.size > (session?.maxFileBytes ?? maxSize)) throw new Error('Choose a file smaller than 1 GiB.');
    if (demo) return preview.upload(file);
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

  function asset(container, data, key, label, {wide = false, motion = false} = {}) {
    const node = document.createElement('div');
    node.className = 'asset' + (wide ? ' wide' : '');
    const extensions = '.jpg,.jpeg,.png,.gif,.webp,.avif' + (motion ? ',.mp4,.m4v,.webm,.mov' : '');
    node.innerHTML = '<div class="asset-label">' + esc(label) + '<button type="button" class="replace">Replace</button></div>' +
      '<input type="file" accept="' + extensions + '" aria-label="Upload ' + esc(label) + '" hidden>' +
      '<div class="asset-frame"></div><div class="asset-tools"><button type="button" class="link">Use link</button>' +
      '<button type="button" class="remove">Remove</button></div><div class="url" hidden>' +
      '<input aria-label="' + esc(label) + ' link" placeholder="https://…" autocomplete="off"></div>' +
      '<div class="upload" role="status" hidden></div>';
    container.append(node);
    const drop = $('.asset-frame', node), picker = $('[type=file]', node);
    const replace = $('.replace', node), remove = $('.remove', node);
    const address = $('.url input', node), link = $('.link', node), progress = $('.upload', node);
    const problem = () => { drop.innerHTML = '<span>Preview unavailable</span>'; };
    async function render() {
      const value = data[key];
      replace.hidden = remove.hidden = !value;
      link.textContent = value && !preview.isLocal(value) ? 'Edit link' : 'Use link';
      address.value = preview.isLocal(value) ? '' : value || '';
      address.setCustomValidity('');
      drop.replaceChildren();
      if (!value) {
        drop.innerHTML = '<button type="button">' + icon('plus') + 'Upload or drop</button>';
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
          if (key === 'animation') media.muted = media.loop = media.autoplay = true;
          else media.controls = true;
        } else {
          media = document.createElement('img');
          media.alt = label;
          media.loading = 'lazy';
        }
        media.onerror = () => { if (drop.contains(media)) problem(); };
        media.src = player || url;
        drop.replaceChildren(media);
      } catch { problem(); }
    }
    function update(value) {
      if (key === 'video' && value !== data[key]) delete data.ratio;
      data[key] = value;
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
        const hosted = value && embed(url.href);
        if (hosted && (key !== 'video' || !data.id && !data.credits)) {
          return address.setCustomValidity('Use a direct file link here. Vimeo and YouTube links work for project videos.');
        }
        address.setCustomValidity('');
      } catch { address.setCustomValidity('Use a web link or a site path.'); }
    };
    address.onchange = () => { if (address.reportValidity()) update(address.value.trim()); };
    replace.onclick = () => picker.click();
    remove.onclick = () => update('');
    picker.onchange = () => receive(picker.files[0]);
    drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = event => {
      event.preventDefault();
      drop.classList.remove('over');
      receive(event.dataTransfer.files[0]);
    };
    async function receive(file) {
      if (!file || node.inert) return;
      picker.value = '';
      if (!extensions.split(',').includes('.' + file.name.split('.').pop().toLowerCase())) {
        return message(motion ? 'Choose a JPG, PNG, GIF, WebP, AVIF, MP4, WebM or MOV file.' : 'Choose a JPG, PNG, GIF, WebP or AVIF image.');
      }
      uploading++;
      refreshPublish();
      node.inert = true;
      progress.hidden = false;
      progress.textContent = 'Uploading…';
      try {
        const path = await sendFile(file, n => { progress.textContent = 'Uploading ' + n + '%'; });
        update(path);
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
  }

  function editor(body, submit) {
    listY = scrollY;
    window.scrollTo(0, 0);
    main.innerHTML = '<form id="edit"><div class="actions"><button type="button" class="back">' +
      icon('back') + pageName(tab) + '</button><div class="buttons">' +
      '<button type="submit" id="publish" class="button active" disabled>' + saveLabel() + '</button></div></div>' +
      body + '</form>';
    const form = $('#edit');
    form.addEventListener('input', dirty);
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
    while (site.projects.some(p => p.id === id)) id = base + '-' + n++;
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
      (fresh ? '' : '<button type="button" class="danger" id="delete">Delete project</button>'),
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
    asset(container, item, 'image', 'Static thumbnail');
    asset(container, item, 'animation', 'Animated thumbnail', {motion:true});
    asset(container, item, 'video', 'Project video or photo', {wide:true, motion:true});
    const posters = $('#optional-poster .asset-grid');
    asset(posters, item, 'videoPoster', 'Poster image', {wide:true});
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
      $('#delete').onclick = async () => {
        if (busy || uploading || !await confirmAction('Delete project?', '“' + site.projects[index].title + '” will be removed from ' +
          (demo ? 'this browser’s preview.' : 'the published site.'), 'Delete project')) return;
        save({...site, projects:site.projects.filter((_, i) => i !== index)}, 'Project deleted');
      };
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
        for (const name of 'mobileText' in section ? ['text','mobileText'] : ['text']) {
          const caption = type === 'steps' ? 'Steps, one per line' :
            type === 'address' ? (name === 'text' ? 'Desktop address' : 'Mobile address') : 'Text';
          const label = document.createElement('label');
          label.className = 'field';
          label.innerHTML = '<span>' + caption + '</span><textarea rows="' + (type === 'address' ? 2 : 6) + '"></textarea>';
          const area = $('textarea', label);
          area.value = section[name] || '';
          area.oninput = () => section[name] = area.value;
          left.append(label);
        }
      }
      if ('map' in section) {
        left.insertAdjacentHTML('beforeend', field('Map link', 'map', section.map, 'type="url"'));
        $('[name=map]', left).oninput = event => section.map = event.target.value;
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
    const raw = JSON.stringify(site, (_, value) => {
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
  $('#export').onclick = async () => {
    if (changed || busy || uploading) return message('Save your changes before exporting.');
    try { await exportContent(); }
    catch (error) { message(error.message, 8000); }
  };
  boot();
})();
