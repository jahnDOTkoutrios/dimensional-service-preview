// Secondary pages share the global layout, navigation and font.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function add(parent, tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }

  function picture(parent, source, alt, className = '') {
    const img = add(parent, 'img', className);
    img.alt = alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = source;
    return img;
  }

  function label(parent, title) {
    if (!title) return;
    add(add(parent, 'h2', 'ds-label'), 'span', 'ds-chip', title);
  }

  function telephone(parent, number, prefix) {
    const dial = number.replace(/\(0\)/g, '').replace(/[^+\d]/g, '');
    add(add(parent, 'div', '', prefix), 'a', '', number).href = 'tel:' + dial;
  }

  function member(parent, section) {
    const card = add(parent, 'section', 'ds-person');
    if (section.image) picture(card, section.image, section.title);
    const info = add(card, 'div', 'ds-bio');
    const name = add(info, 'h3');
    const separate = add(name, 'span', 'ds-desktop');
    for (const word of (section.title || '').trim().split(/\s+/)) {
      add(separate, 'span', 'ds-chip', word);
      separate.append(' ');
    }
    add(name, 'span', 'ds-mobile ds-chip', section.title);
    const [email, phone, ...extra] = (section.text || '').split('\n');
    if (email) {
      const row = add(info, 'div', '', '(E)  ');
      add(row, 'a', '', email).href = 'mailto:' + email.trim().toLowerCase();
    }
    if (phone) telephone(info, phone, '(T)  ');
    extra.forEach(line => add(info, 'div', '', line));
  }

  function office(parent, data) {
    const details = add(parent, 'div', 'ds-details');
    const address = data.find(d => d.type === 'address');
    const contact = data.find(d => d.type === 'contact');
    if (address) {
      const left = add(details, 'div', 'ds-where');
      add(left, 'div', '', address.title);
      if (address.text) {
        const destination = address.text.trim().replace(/\n+/g, ', ').replace(/ CH-Schweiz$/, ', Schweiz');
        add(left, 'a', '', address.text).href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(destination);
      }
    }
    if (contact) {
      const right = add(details, 'div', 'ds-contact');
      const [phone, email, handle, ...extra] = (contact.text || '').split('\n');
      if (phone) telephone(right, phone, '(T) ');
      if (email) add(add(right, 'div', '', '(E) '), 'a', '', email).href = 'mailto:' + email.trim();
      if (handle) {
        const instagram = add(add(right, 'div', '', '(@) '), 'a', '', handle);
        instagram.href = 'https://www.instagram.com/' + encodeURIComponent(handle.trim().replace(/^@/, '')) + '/';
      }
      extra.forEach(line => add(right, 'div', '', line));
    }
  }

  function gallery(parent, slides) {
    if (!slides.length) return;
    const group = add(parent, 'div', 'ds-gallery');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Office');
    const frame = add(group, 'div', 'ds-frame');
    frame.setAttribute('aria-live', 'polite');
    const photos = slides.map((s, n) => {
      const img = picture(frame, s.image, s.title);
      img.draggable = false;
      img.hidden = n > 0;
      return img;
    });
    if (slides.length === 1) return;
    group.setAttribute('aria-roledescription', 'Bildergalerie');
    const controls = add(group, 'div', 'ds-pagination');
    const dots = slides.map((_, n) => {
      const dot = add(controls, 'button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Bild ' + (n + 1) + ' von ' + slides.length);
      dot.setAttribute('aria-pressed', String(n === 0));
      dot.onfocus = () => { photos[n].loading = 'eager'; };
      dot.onclick = () => move(n);
      return dot;
    });
    const wrap = index => (index + slides.length) % slides.length;
    let active = 0, start, width, previous;
    const translate = shift => 'translate3d(' + (shift * 100) + '%,0,0)';
    function move(index, offset = 0, restore = false) {
      const old = photos[active], next = photos[wrap(index)];
      if (next === old) return;
      let side = Math.sign(index - active);
      // A quick reversal continues from the two visible frames, even across
      // the last/first boundary, instead of snapping to an end position.
      if (!offset && !restore && previous === next && !old.hidden && !next.hidden) {
        const current = old.getBoundingClientRect(), neighbor = next.getBoundingClientRect();
        if (current.width && current.x !== neighbor.x) {
          side = Math.sign(neighbor.x - current.x);
          offset = (current.x - frame.getBoundingClientRect().x) / current.width;
        }
      }
      previous = restore ? next : old;
      if (!restore) active = wrap(index);
      dots.forEach((dot, n) => dot.setAttribute('aria-pressed', String(n === active)));
      for (const img of photos) {
        img.getAnimations?.().forEach(animation => animation.cancel());
        img.hidden = img !== old && img !== next;
        img.style.transform = '';
        img.setAttribute('aria-hidden', String(img !== photos[active]));
      }
      function animate(img, from, to) {
        img.style.transform = translate(to);
        if (reduced.matches || !img.animate) { img.hidden = to !== 0; return; }
        const transition = img.animate([{transform: translate(from)}, {transform: translate(to)}], {
          duration: restore ? 220 : 400 * (1 - Math.min(.6,Math.abs(offset))),
          easing: offset ? 'cubic-bezier(.22,.72,.2,1)' : 'cubic-bezier(.4,0,.2,1)'
        });
        transition.onfinish = () => { img.hidden = img !== photos[active]; };
      }
      animate(old, offset, restore ? 0 : -side);
      animate(next, offset + side, restore ? side : 0);
    }
    function warm() {
      width = frame.clientWidth;
      photos[wrap(active - 1)].loading = photos[wrap(active + 1)].loading = 'eager';
    }
    frame.onpointerenter = warm;
    frame.onpointermove = e => {
      if (!e.isPrimary) return;
      if (!start) {
        frame.classList.toggle('ds-next', e.offsetX > width / 2);
        return;
      }
      const shift = Math.max(-1, Math.min(1, (e.clientX - start.x) / width));
      if (reduced.matches || (!start.shift && Math.abs(shift * width) < 5)) return;
      if (!start.shift || Math.sign(start.shift) !== Math.sign(shift)) {
        const neighbor = photos[wrap(active - Math.sign(shift))];
        photos.forEach(img => {
          img.getAnimations?.().forEach(animation => animation.cancel());
          img.hidden = img !== photos[active] && img !== neighbor;
        });
      }
      start.shift = shift;
      photos[active].style.transform = translate(shift);
      photos[wrap(active - Math.sign(shift))].style.transform = translate(shift - Math.sign(shift));
    };
    frame.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      warm();
      start = {x: e.clientX, shift: 0};
      frame.setPointerCapture(e.pointerId);
    };
    frame.onpointercancel = frame.onlostpointercapture = () => {
      if (start?.shift) move(active - Math.sign(start.shift), start.shift, true);
      start = null;
    };
    frame.onpointerup = e => {
      if (!start || !e.isPrimary) return;
      const dx = start.x - e.clientX;
      const side = start.shift ? -Math.sign(start.shift) : Math.abs(dx) > 24 ? Math.sign(dx) : e.offsetX > width / 2 ? 1 : -1;
      move(active + side, start.shift, !!start.shift && Math.abs(dx) <= 24);
      start = null;
    };
    controls.onkeydown = e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      move(active + (e.key === 'ArrowRight' ? 1 : -1));
      dots[active].focus({preventScroll:true});
    };
  }

  // One preview, rendered only after a deliberate hover, focus or tap. The
  // pointer path updates one transform per frame, without layout measurements.
  function previewTerms(page) {
    const buttons = page.querySelectorAll('.ds-term');
    if (!buttons.length) return;
    const layer = add(page, 'div', 'ds-preview');
    layer.id = 'ds-preview';
    const img = add(layer, 'img');
    img.alt = '';
    img.decoding = 'async';
    let active, timer, frame, x, w, h, pointer, term;
    function hide() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      active?.setAttribute('aria-expanded', 'false');
      active = null;
      layer.classList.remove('ds-show');
    }
    function position() {
      frame = 0;
      const anchor = pointer ? term : active.getBoundingClientRect();
      if (anchor.bottom < 0 || anchor.top > innerHeight) return hide();
      const margin = pointer ? 0 : 12;
      const left = pointer ? (x + w > innerWidth ? x - w : x) : anchor.left + (anchor.width - w) / 2;
      const above = anchor.bottom + h + 2 * margin > innerHeight && anchor.top > innerHeight - anchor.bottom;
      const top = above ? anchor.top - margin - h : anchor.bottom + margin;
      const clamp = (n, max) => Math.round(Math.max(margin, Math.min(n, max - margin)));
      layer.style.transform = 'translate3d(' + clamp(left, innerWidth - w) + 'px,' + clamp(top, innerHeight - h) + 'px,0)';
    }
    function reveal() {
      if (!active || img.getAttribute('src') !== active.dataset.preview) return;
      w = img.offsetWidth;
      h = img.offsetHeight;
      // Anchor to the term's edge. Only the horizontal position follows the cursor.
      term = active.getBoundingClientRect();
      position();
      if (active) layer.classList.add('ds-show');
    }
    img.onload = reveal;
    img.onerror = () => { if (img.getAttribute('src') === active?.dataset.preview) hide(); };
    function show(button, e) {
      hide();
      active = button;
      pointer = !!e;
      x = e?.clientX;
      button.setAttribute('aria-expanded', 'true');
      // Skip incidental crossings between two lines of text.
      timer = setTimeout(() => {
        img.alt = button.textContent;
        if (img.complete && img.naturalWidth && img.getAttribute('src') === button.dataset.preview) reveal();
        else img.src = button.dataset.preview;
      }, pointer ? 50 : 0);
    }
    for (const button of buttons) {
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', layer.id);
      button.onpointerenter = e => { if (e.pointerType === 'mouse') show(button, e); };
      button.onpointermove = e => {
        if (active !== button || !pointer || reduced.matches) return;
        x = e.clientX;
        if (!frame && layer.classList.contains('ds-show')) frame = requestAnimationFrame(position);
      };
      button.onpointerleave = () => { if (active === button && pointer) hide(); };
      button.onfocus = () => { if (button.matches(':focus-visible')) show(button); };
      button.onblur = () => { if (active === button) hide(); };
      button.onclick = () => { if (active === button) hide(); else show(button); };
    }
    document.addEventListener('pointerdown', e => { if (active && !active.contains(e.target)) hide(); });
    document.addEventListener('keydown', e => { if (active && e.key === 'Escape') hide(); });
    window.addEventListener('resize', hide);
    window.addEventListener('ds:navigate', hide);
    window.addEventListener('scroll', () => {
      if (!active) return;
      if (pointer || !active.matches(':focus-visible')) hide();
      else if (!frame && layer.classList.contains('ds-show')) frame = requestAnimationFrame(position);
    }, {passive: true});
  }

  // Keep service text editable as plain paragraphs. Terms whose wording has
  // changed naturally lose the inline preview until their labels are updated.
  function illustrated(paragraph, text, previews) {
    let offset = 0;
    const terms = previews.filter(p => p.term && p.image).map(p => ({
      ...p, at: p.last ? text.lastIndexOf(p.term) : text.indexOf(p.term)
    })).sort((a, b) => a.at - b.at);
    for (const {at, term, image, plain} of terms) {
      if (at < offset) continue;
      paragraph.append(text.slice(offset, at));
      const keyword = add(paragraph, 'button', plain ? 'ds-term ds-plain' : 'ds-term', term);
      keyword.type = 'button';
      keyword.dataset.preview = image;
      offset = at + term.length;
    }
    paragraph.append(text.slice(offset));
  }

  // Defer MP4 requests until the corresponding section approaches the screen.
  // Offscreen or covered clips keep their place without continuing to decode.
  function watchVideos(page) {
    const clips = page.querySelectorAll('.ds-strip video');
    if (!clips.length) return;
    const visible = new Set();
    const blocked = () => !page.isConnected || document.hidden || document.querySelector('dialog[open],body.menu');
    function sync() {
      const covered = blocked();
      for (const clip of clips) {
        if (covered || !visible.has(clip)) {
          clip.muted = true;
          if (!clip.paused) clip.pause();
          continue;
        }
        if (!clip.src) clip.src = clip.dataset.src;
        if (clip.dataset.manual || reduced.matches || navigator.connection?.saveData) {
          if (!clip.poster && !navigator.connection?.saveData) clip.preload = 'metadata';
          clip.controls = true;
          continue;
        }
        if (clip.paused) clip.play().catch(error => {
          if (error.name !== 'AbortError') clip.controls = true;
        });
      }
    }
    const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      sync();
    });
    for (const clip of clips) {
      clip.onplay = () => { delete clip.dataset.manual; };
      clip.onpause = () => {
        if (visible.has(clip) && !blocked()) {
          clip.dataset.manual = 'true';
          clip.controls = true;
        }
      };
      clip.onclick = () => {
        if (clip.controls || clip.dataset.silent ||
            (clip.readyState >= 1 && clip.audioTracks?.length === 0) ||
            (clip.readyState >= 2 && clip.mozHasAudio === false)) return;
        for (const other of clips) if (other !== clip) other.muted = true;
        clip.muted = !clip.muted;
        if (clip.paused) clip.play().catch(() => { clip.controls = true; });
      };
      clip.onfocus = () => { if (clip.matches(':focus-visible')) clip.controls = true; };
      if (observer) observer.observe(clip);
      else visible.add(clip);
    }
    if (!observer) sync();
    const dialogs = new MutationObserver(sync);
    document.querySelectorAll('dialog').forEach(el => dialogs.observe(el, {attributeFilter: ['open']}));
    dialogs.observe(document.body, {attributeFilter: ['class']});
    window.addEventListener('ds:navigate', sync);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', () => {
      if (reduced.matches) for (const clip of clips) clip.pause();
      sync();
    });
  }

  function media(section, data) {
    if (!data.image && !data.video) return;
    const pair = data.image && data.video;
    const strip = add(section, 'div', 'ds-strip' + (pair ? ' ds-pair' : ''));
    if (data.image) picture(strip, data.image, data.title);
    if (data.video) {
      const meta = data.videoMeta?.src === data.video ? data.videoMeta : null;
      const poster = data.videoPoster || data.poster || meta?.poster;
      const ratio = meta?.width > 0 && meta.height > 0 ? meta.width + ' / ' + meta.height : '16 / 9';
      const clip = add(strip, 'video');
      clip.playsInline = clip.muted = clip.defaultMuted = clip.loop = true;
      clip.preload = 'none';
      if (poster) clip.poster = poster;
      if (meta?.hasAudio === false) {
        clip.dataset.silent = 'true';
        clip.style.cursor = 'auto';
      }
      clip.tabIndex = 0;
      clip.setAttribute('aria-label', data.title || 'Video');
      clip.style.aspectRatio = 'auto ' + (data.ratio || ratio);
      clip.dataset.src = data.video;
    }
  }

  function block(parent, data) {
    const linked = data.type === 'digital-link';
    const section = add(parent, 'section', 'ds-section' + (linked ? ' ds-linked' : ''));
    label(section, data.title);
    if (data.type === 'steps') {
      const ol = add(section, 'ol');
      for (const line of (data.text || '').split('\n').filter(Boolean)) add(ol, 'li', '', line);
    } else if (data.text) {
      for (const para of data.text.split(/\n\n+/)) {
        const p = add(section, 'p');
        if (data.previews) illustrated(p, para, data.previews);
        else p.textContent = para;
      }
    }
    if (linked) add(section, 'a', 'ds-cta', '→ ' + data.title).href = '?page=digital';
    media(section, data);
  }

  function about(page, data) {
    const seen = new Set();
    for (const item of data) {
      switch (item.type) {
        case 'intro':
          add(page, 'h1', 'ds-mobile-title', item.title);
          add(page, 'p', 'ds-intro', item.text);
          media(page, item);
          break;
        case 'team':
        case 'office':
          label(page, item.title);
          break;
        case 'member':
          if (seen.has('member')) break;
          seen.add('member');
          const people = add(page, 'div', 'ds-people');
          data.filter(s => s.type === 'member').forEach(s => member(people, s));
          break;
        case 'slide':
          if (seen.has('slide')) break;
          seen.add('slide');
          gallery(page, data.filter(s => s.type === 'slide' && s.image));
          break;
        case 'address':
        case 'contact':
          if (seen.has('details')) break;
          seen.add('details');
          office(page, data);
          break;
        default:
          block(page, item);
      }
    }
  }

  window.renderPage = (container, slug, site) => {
    const content = site.pages[slug] || [];
    const page = add(container, 'article', 'ds-info ds-' + slug);
    page.lang = 'de-CH';
    if (slug === 'about') about(page, content);
    else {
      if (slug === 'services') add(page, 'h1', 'ds-mobile-title', 'SERVICES');
      for (const item of content) {
        if (item.type === 'headline') add(page, 'h1', 'ds-headline', item.title);
        else block(page, item);
      }
    }
    previewTerms(page);
    watchVideos(page);
  };
})();
