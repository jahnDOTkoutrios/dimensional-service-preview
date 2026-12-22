(() => {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const mount = $('#site'), search = $('#search'), detail = $('#detail');
  const params = new URLSearchParams(location.search);
  const mobile = matchMedia('(max-width:900px)');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const mode = ['small', 'index', 'videos'].includes(params.get('view')) ? params.get('view') : 'large';
  const info = ['about', 'services', 'digital'].includes(params.get('page')) ? params.get('page') : null;
  const section = info || 'projects';
  const titles = {about:'ABOUT', services:'SERVICES', digital:'DIGITAL', large:'DIMENSIONAL SERVICE™', small:'DIMENSIONAL SERVICE™ Overview', videos:'VIDEOS', index:'INDEX'};
  const baseTitle = 'DIMENSIONAL SERVICE™ · ' + titles[info || mode];
  let site, works, library, activeTags = [], grid;
  const add = (parent, tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    parent.append(el);
    return el;
  };
  const client = p => p.indexClient || p.credits[0]?.value || '';
  const videoFile = url => /\.(mp4|webm|mov|m4v)(?:$|[?&#])/i.test(url);
  const photoFile = url => /\.(?:avif|png|webp|jpe?g|gif)(?:$|[?&#])/i.test(url);
  const smallImage = (p, inVideos) => inVideos ? p.videoPoster || p.image : p.image || p.videoPoster;
  function image(parent, path, alt='', lazy=true) {
    if (!path) return;
    const img = add(parent,'img');
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.decoding = 'async';
    img.src = path;
    return img;
  }
  function menu(show) {
    document.body.classList.toggle('menu', show);
    $('.burger').setAttribute('aria-expanded', String(show));
  }
  $('.burger').onclick = () => menu(!document.body.classList.contains('menu'));
  mobile.addEventListener('change', () => menu(false));
  $('#nav [data-section="'+section+'"]')?.setAttribute('aria-current','page');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !detail.open && !search.open) menu(false);
  });
  let previousY=0;
  window.addEventListener('scroll',()=>{
    const y=Math.max(0,scrollY);
    if (Math.abs(y-previousY)<4 && y>5) return;
    $('#mast').classList.toggle('tucked',y>100 && y>previousY && !document.body.classList.contains('menu'));
    previousY=y;
  },{passive:true});
  function ticker() {
    for (let i=0;i<2;i++) {
      const row = add($('.ticker'),'span');
      if (i) row.setAttribute('aria-hidden','true');
      for (let n=0;n<5;n++) {
        image(row, 'assets/colors.svg','',false);
        row.append('DIMENSIONAL SERVICE™');
      }
    }
  }
  function projectLink(parent,p,cls) {
    const link = add(parent,'a',cls);
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.set('project',p.id);
    link.href = url.href;
    link.setAttribute('aria-label',p.title);
    link.onclick = event => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState({project:true},'',link.href);
      openDetail(p);
    };
    return link;
  }
  function animateOnHover(link, tile, p) {
    let motion;
    function start() {
      if (reduce.matches || !p.animation) return;
      if (!motion) {
        if (videoFile(p.animation)) {
          motion = add(tile,'video','motion');
          motion.muted = motion.loop = motion.playsInline = true;
          motion.src = p.animation;
          motion.onplaying = () => motion.classList.add('play');
          motion.onpause = () => motion.classList.remove('play');
        } else {
          motion = image(tile,p.animation,'',false);
          motion.classList.add('motion');
        }
      }
      if (motion.tagName === 'VIDEO') motion.play().catch(()=>{});
      else motion.classList.add('play');
    }
    function stop() {
      if (!motion) return;
      if (motion.tagName === 'VIDEO') motion.pause();
      motion.classList.remove('play');
    }
    link.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch') start()});
    link.addEventListener('pointerleave',stop);
    link.addEventListener('focus',()=>{if(link.matches(':focus-visible'))start()});
    link.addEventListener('blur',stop);
    if (touchWatcher) {
      link.toggleMotion = active => active ? start() : stop();
      touchWatcher.observe(link);
    }
  }
  const touchWatcher = 'IntersectionObserver' in window && matchMedia('(hover:none)').matches ?
    new IntersectionObserver(entries=>entries.forEach(e=>e.target.toggleMotion(e.isIntersecting)), {rootMargin:'-30% 0px -30% 0px'}) : null;
  function credits(el,items) {
    const list=add(el,'dl','credits');
    for (const c of items) {
      add(list,'dt','',c.label);
      add(list,'dd','',c.value);
    }
  }
  function card(parent,p,variant,index) {
    const link = projectLink(parent,p,'card');
    const tile=add(link,'div','visual');
    const isVideo=variant==='videos';
    const poster=image(tile,smallImage(p,isVideo),p.title,index>=(isVideo?2:variant==='small'?16:4));
    if (!isVideo) animateOnHover(link,tile,p);
    if (isVideo) {
      const year = p.videoYear || p.year;
      add(link,'div','video-caption',(p.videoTitle || p.title)+(year?' ('+year+')':''));
      credits(link,p.videoCredits || p.credits);
      if (!p.videoPoster) {
        tile.classList.add('play-mark');
        if (videoFile(p.video)) {
          const still=add(tile,'video');
          still.muted = still.playsInline = true;
          still.preload='metadata';
          still.src=p.video+'#t=0.15';
          still.onloadeddata=()=>{if(poster)poster.hidden=true};
        }
      }
    } else if (variant==='large') {
      const tags=add(link,'div','chips');
      for (const tag of p.tags) add(tags,'span','chip',tag);
      credits(link,p.credits);
      if (p.video && !photoFile(p.video)) add(link,'span','mobile-play');
    }
  }
  function renderGrid(animate=false) {
    touchWatcher?.disconnect();
    grid.replaceChildren();
    works.filter(p=>!activeTags.length||p.tags.some(t=>activeTags.includes(t)))
      .forEach((p,i)=>card(grid,p,mode,i));
    if (animate && !reduce.matches) grid.animate([{opacity:0},{opacity:1}],{duration:300,easing:'ease-out'});
  }
  function filters(toolbar) {
    const bar=add(toolbar,'div','filters');
    const clear=add(bar,'button','close');
    clear.setAttribute('aria-label','Clear filters');
    const buttons = new Map();
    function refresh(focus) {
      clear.hidden=!activeTags.length;
      for (const tag of [...activeTags, ...site.tags.filter(t=>!activeTags.includes(t))]) {
        const b=buttons.get(tag);
        b.setAttribute('aria-pressed',String(activeTags.includes(tag)));
        bar.append(b);
      }
      if (focus) focus.focus({preventScroll:true});
    }
    function update(next,focus) {
      activeTags=next;
      const url = new URL(location.href);
      url.searchParams.delete('tag');
      for (const t of activeTags) url.searchParams.append('tag',t);
      history.replaceState(history.state,'',url);
      for(const link of document.querySelectorAll('.views .large-link,.views .small-link')){
        const target=new URL(link.href);target.searchParams.delete('tag');
        activeTags.forEach(t=>target.searchParams.append('tag',t));link.href=target.href;
      }
      refresh(focus);
      renderGrid(true);
    }
    clear.onclick=()=>update([]);
    for (const tag of site.tags) {
      const b=add(bar,'button','',tag);
      buttons.set(tag,b);
      b.onclick=()=>update(activeTags.includes(tag)?activeTags.filter(t=>t!==tag):[...activeTags,tag], b);
    }
    refresh();
  }
  function listView() {
    const header=add(grid,'div','index-row index-line');
    const rows=add(grid,'div','rows');
    const preview=add(grid,'img','index-photo');
    preview.alt='';preview.hidden=true;
    let column=0, ascending=false;
    const columns=[p=>p.year,client,p=>p.title,p=>p.tags.join(' + ')];
    const buttons=['YEAR','CLIENT','PROJECT','TYPE'].map((label,i)=>{
      const b=add(header,'button','',label);
      b.onclick=()=>{ascending=column===i?!ascending:i!==0;column=i;sort()};
      return b;
    });
    function sort() {
      buttons.forEach((b,i)=>{
        b.classList.toggle('active',i===column);
        b.classList.toggle('ascending',ascending);
      });
      const extract=columns[column];
      rows.replaceChildren();
      const sorted=works.slice().sort((a,b)=>{
        const d=String(extract(a)||'').localeCompare(String(extract(b)||''),'de',{numeric:true});
        return d ? (ascending?d:-d) : (a.indexOrder??-1)-(b.indexOrder??-1);
      });
      for (const p of sorted) {
        const a=projectLink(rows,p,'index-row');
        columns.forEach((f,i)=>add(a,'span',i===3&&p.tags.length===1?'chip':'',f(p)));
        a.onpointerenter=e=>{
          if (e.pointerType==='touch'||!p.image) return;
          preview.src=p.image;
          preview.hidden=false;
        };
        a.onpointermove=e=>{
          preview.style.left=Math.min(e.clientX,innerWidth-preview.offsetWidth)+'px';
          preview.style.top=Math.max(0,e.clientY-preview.offsetHeight)+'px';
        };
        a.onpointerleave=()=>preview.hidden=true;
      }
    }
    sort();
  }
  function gallery() {
    const page=add(mount,'section','portfolio '+mode);
    const dots=add(page,'button','dots');
    dots.setAttribute('aria-label','Animate dots');
    for(let i=0;i<4;i++)add(dots,'i');
    dots.onclick=()=>{
      dots.classList.add('moving');
      dots.classList.toggle('open');
    };
    dots.ontransitionend=()=>dots.classList.remove('moving');
    if (mode==='large') {
      const by=add(page,'div','byline','A SERVICE BY  ');
      const atelier=add(by,'a','','¬ ATELIER LOMANN');
      atelier.href='https://atelier-lomann.ch/lomann';
    }
    const toolbar=add(page,'div','toolbar');
    grid=add(page,'div',mode==='index'?'directory':'grid');
    if (['large','small'].includes(mode)) filters(toolbar);
    const views=add(toolbar,'div','views');
    ['large','small','index','videos'].forEach((name,i)=>{
      const view=add(views,'a',name+'-link');
      const u=new URL('./',location.href);
      if (i) u.searchParams.set('view',name);
      if (i<2) activeTags.forEach(t=>u.searchParams.append('tag',t));
      view.href=u.href;
      if (name===mode) view.setAttribute('aria-current','page');
      image(view,'assets/view-'+i+'.svg',['Projects','Overview','Index','Videos'][i],false);
    });
    if(mode==='index') return listView();
    if(mode==='videos') {
      const films=library.filter(p=>p.inVideos).flatMap(p=>p.videoRepeat?
        [p,{...p,videoPoster:p.videoRepeat.poster,videoOrder:p.videoRepeat.order}]:[p]);
      films.sort((a,b)=>(a.videoOrder||0)-(b.videoOrder||0)).forEach((p,i)=>card(grid,p,mode,i));
    } else renderGrid();
  }
  function find() {
    const box=$('input',search),results=$('.results',search);
    const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const run=()=>{
      results.replaceChildren();
      const query=normalize(box.value.trim());
      if(!query)return;
      library.filter(p=>normalize([p.title,p.year,...p.tags,...p.credits.map(c=>c.value)].join(' ')).includes(query))
        .forEach((p,i)=>card(results,p,'search',i));
      if (!results.children.length) add(results,'p','','NO PROJECTS FOUND');
    };
    box.oninput=run;
    box.onkeydown=e=>{
      if (e.key==='Escape') { e.preventDefault();search.close() }
    };
    $('form',search).onsubmit=e=>e.preventDefault();
    for(const a of document.querySelectorAll('a[href="#search"]')) a.onclick=e=>{
      e.preventDefault();
      menu(false);search.showModal();box.focus();
    };
    $('.close',search).onclick=()=>search.close();
    search.onclose=()=>{box.value='';run()};
    if(location.hash==='#search') search.showModal();
  }
  const stage=$('.stage');
  const embedURL = src => {
    try {
      const u=new URL(src);
      if (/^(www\.|player\.)?vimeo\.com$/.test(u.hostname)) {
        const id=u.pathname.match(/\d+/)?.[0];
        if(id) return 'https://player.vimeo.com/video/'+id+'?autoplay=1&muted=1&loop=1';
      }
      if (/^(www\.|m\.)?(youtube\.com|youtu\.be)$/.test(u.hostname)) {
        const id=u.searchParams.get('v') || u.pathname.split('/').pop();
        if(/^[a-zA-Z0-9_-]+$/.test(id))return 'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&mute=1';
      }
    } catch {}
    return '';
  };
  function openDetail(p) {
    stage.replaceChildren();
    detail.setAttribute('aria-label',p.title);
    document.title='DIMENSIONAL SERVICE™ · '+p.title;
    if(!detail.open) detail.showModal();
    const src=p.video||p.animation||p.image,embed=embedURL(src);
    if(embed) {
      const frame=add(stage,'iframe');
      frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.title=p.title;frame.src=embed;
    } else if(photoFile(src)) {
      image(stage,src,p.title,false);
    } else if(src) {
      const film=add(stage,'div','film');
      const v=add(film,'video');
      const sound=add(film,'button','sound');
      sound.setAttribute('aria-label','Sound');
      sound.setAttribute('aria-pressed','false');
      sound.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M0 7h4l6-5v16l-6-5H0z"/><g stroke="currentColor" stroke-width="1.8" fill="none"><path class="off" d="M12 7l6 6m0-6l-6 6"/><path class="on" d="M12 6q4 4 0 8m3-11q7 7 0 14"/></g></svg>';
      sound.onclick=()=>{v.muted=!v.muted;sound.setAttribute('aria-pressed',String(!v.muted))};
      v.autoplay=v.loop=v.muted=v.playsInline=true;
      v.onclick=()=>v.paused?v.play().catch(()=>{v.controls=true}):v.pause();
      v.onerror=()=>{
        film.remove();if(p.image) image(stage,p.image,p.title,false);
        add(stage,'div','unavailable','Video unavailable');
      };
      v.src=src;
      v.play().catch(()=>{if(!v.error)v.controls=true});
    } else add(stage,'div','unavailable',p.title);
  }
  const sync=()=>{
    const id=new URL(location.href).searchParams.get('project');
    const p=library.find(p=>p.id===id);
    if(p)return openDetail(p);
    detail.close();stage.replaceChildren();document.title=baseTitle;
  };
  function back(e) {
    e.preventDefault();
    if(history.state?.project) return history.back();
    const url=new URL(location.href);
    url.searchParams.delete('project');history.replaceState(null,'',url);sync();
  }
  $('.back').onclick=back;
  $('.detail-menu').onclick=e=>{back(e);menu(true)};
  detail.oncancel=back;
  document.addEventListener('keydown',e=>{
    if(detail.open && e.code==='Space' && e.target.tagName!=='VIDEO'){
      e.preventDefault();$('video',stage)?.click();
    }
  });
  async function load() {
    const preview = document.documentElement.dataset.mode === 'preview';
    if(preview) {
      const draft=await window.DimensionalPreview?.load();
      if(draft) return draft;
    }
    const res=await fetch(preview?'content/site.json':'content/index.php', {cache:'no-store'});
    if(!res.ok) throw Error('Cannot read portfolio');
    return res.json();
  }
  async function boot() {
    site=await load();
    library=site.projects.filter(p=>p.inGrid!==false||p.inVideos);
    works=library.filter(p=>p.inGrid!==false);
    activeTags=[...new Set(params.getAll('tag').filter(t=>site.tags.includes(t)))];
    if(info) window.renderPage(mount,info,site);else gallery();
    ticker();find();sync();window.addEventListener('popstate',sync);
  }
  boot().catch(e=>{
    console.error(e);
    add(mount,'p','problem','Could not load the portfolio. ');
    add($('.problem'),'a','','Try again').href=location.href;
  });
})();
