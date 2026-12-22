// Secondary pages share the global layout, navigation and font.
(() => {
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
    if (phone) add(add(info, 'div', '', '(T)  '), 'span', '', phone);
    extra.forEach(line => add(info, 'div', '', line));
  }

  function office(parent, data) {
    const details = add(parent, 'div', 'ds-details');
    const address = data.find(d => d.type === 'address');
    const contact = data.find(d => d.type === 'contact');
    if (address) {
      const left = add(details, 'div', 'ds-where');
      add(left, 'div', '', address.title);
      const link = add(left, 'a');
      if (/^https?:\/\//i.test(address.map)) link.href = address.map;
      add(link, 'span', 'ds-desktop', address.text);
      add(link, 'span', 'ds-mobile', address.mobileText || address.text);
    }
    if (contact) {
      const right = add(details, 'div', 'ds-contact');
      const [phone, email, handle, ...extra] = (contact.text || '').split('\n');
      if (phone) add(right, 'div', '', '(T) ' + phone);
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
    const photos = slides.map((s, n) => {
      const img = picture(frame, s.image, s.title);
      img.draggable = false;
      img.hidden = n > 0;
      return img;
    });
    if (slides.length === 1) return;
    const controls = add(group, 'div', 'ds-pagination');
    const dots = slides.map((_, n) => {
      const dot = add(controls, 'button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Go to slide ' + (n + 1));
      dot.setAttribute('aria-pressed', String(n === 0));
      dot.onclick = () => move(n);
      return dot;
    });
    let active = 0;
    function move(index) {
      const next = (index + slides.length) % slides.length;
      if (next === active) return;
      const side = index > active ? 1 : -1;
      const old = photos[active];
      const image = photos[next];
      active = next;
      dots.forEach((dot, n) => dot.setAttribute('aria-pressed', String(n === next)));
      photos.forEach(photo => {
        photo.getAnimations().forEach(animation => animation.cancel());
        photo.hidden = photo !== old && photo !== image;
      });
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320;
      const motion = (el, a, b) => el.animate(
        [{transform:'translateX(' + a + '%)'}, {transform:'translateX(' + b + '%)'}],
        {duration, easing:'ease'}
      );
      motion(old, 0, -100 * side).onfinish = () => { old.hidden = old !== photos[active]; };
      motion(image, 100 * side, 0);
    }
    let start;
    const right = e => e.clientX > frame.getBoundingClientRect().left + frame.clientWidth / 2;
    frame.onpointermove = e => frame.classList.toggle('ds-next', right(e));
    frame.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      start = e.clientX;
      frame.setPointerCapture(e.pointerId);
    };
    frame.onpointercancel = () => { start = undefined; };
    frame.onpointerup = e => {
      if (start === undefined || !e.isPrimary) return;
      const dx = start - e.clientX;
      start = undefined;
      move(active + (Math.abs(dx) > 24 ? Math.sign(dx) : right(e) ? 1 : -1));
    };
    controls.onkeydown = e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      move(active + (e.key === 'ArrowRight' ? 1 : -1));
      dots[active].focus({preventScroll:true});
    };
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
      const keyword = add(paragraph, 'span', plain ? 'ds-term ds-plain' : 'ds-term', term);
      keyword.tabIndex = 0;
      const img = picture(keyword, image, '', 'ds-hover');
      function position(x, y) {
        const height = img.offsetHeight;
        const width = img.offsetWidth || height * 0.8;
        const top = y + height + 14 > innerHeight ? y - height - 14 : y + 14;
        img.style.top = Math.max(0, top) + 'px';
        img.style.left = Math.max(0, x + width > innerWidth ? x - width : x) + 'px';
      }
      keyword.onpointerenter = keyword.onpointermove = e => position(e.clientX, e.clientY);
      keyword.onfocus = () => {
        const r = keyword.getBoundingClientRect();
        position(r.x + r.width / 2, r.y + r.height / 2);
      };
      offset = at + term.length;
    }
    paragraph.append(text.slice(offset));
  }

  function media(section, data) {
    if (!data.image && !data.video) return;
    const pair = data.image && data.video;
    const strip = add(section, 'div', 'ds-strip' + (pair ? ' ds-pair' : ''));
    if (data.image) picture(strip, data.image, data.title);
    if (data.video) {
      const clip = add(strip, 'video');
      clip.playsInline = clip.autoplay = clip.muted = clip.loop = true;
      clip.preload = 'none';
      clip.setAttribute('aria-label', data.title || 'Video');
      clip.style.aspectRatio = 'auto ' + (data.ratio || '16 / 9');
      clip.src = data.video;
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
    if (slug === 'about') return about(page, content);
    if (slug === 'services') add(page, 'h1', 'ds-mobile-title', 'SERVICES');
    for (const item of content) {
      if (item.type === 'headline') add(page, 'h1', 'ds-headline', item.title);
      else block(page, item);
    }
  };
})();
