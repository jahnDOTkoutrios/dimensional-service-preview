(() => {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const mount = $('#site'), search = $('#search'), detail = $('#detail');
  const params = new URLSearchParams(location.search);
  history.scrollRestoration='manual';
  const mobile = matchMedia('(max-width:900px)');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const views = ['large','small','index','videos'];
  const modeOf = query => views.includes(query.get('view')) ? query.get('view') : 'large';
  const isGrid = view => view==='large'||view==='small';
  let mode = modeOf(params);
  const pageOf = query => ['about','services','digital'].includes(query.get('page')) ? query.get('page') : null;
  let info = pageOf(params);
  const atelierURL = document.documentElement.dataset.mode === 'preview'
    ? 'https://jahndotkoutrios.github.io/atelier-lomann-preview/' : 'https://atelier-lomann.ch/lomann/';
  $('.mobile-atelier').href=atelierURL;
  const titles = {about:'ABOUT', services:'SERVICES', digital:'DIGITAL', large:'DIMENSIONAL SERVICE™', small:'OVERVIEW', videos:'VIDEOS', index:'INDEX'};
  const baseTitle = () => info || mode !== 'large' ? 'DIMENSIONAL SERVICE™ · ' + titles[info || mode] : 'DIMENSIONAL SERVICE™';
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
  const sizes = {
    large: '(width < 620px) 90vw, (max-width:900px) 44vw, (max-width:1200px) 46.56vw, 23.28vw',
    small: '(width < 620px) 20.14vw, (max-width:900px) 13.5vw, (max-width:1200px) 17.66vw, 10.32vw',
    videos: '(width < 620px) 90vw, (max-width:900px) 44vw, 47.52vw',
    search: '(width < 620px) 44vw, (max-width:900px) 29vw, (max-width:1200px) 31vw, 23vw',
    index: 'min(320px,37vw)'
  };
  const ease='cubic-bezier(.2,.78,.2,1)';
  const plainClick = e => !(e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);
  const inFrame = r => r.bottom >= -60 && r.top <= innerHeight + 60;
  const animate = (el, frames, ms=270, delay=0) =>
    (!reduce.matches && el?.animate) ? el.animate(frames,{duration:ms,delay,easing:ease,fill:'backwards'}) : null;

  function setPoster(img,path,variant) {
    const sources=variant && window.posterSrcset?.(path);
    if(sources) {
      img.sizes=sizes[variant];
      img.srcset=sources;
    } else img.removeAttribute('srcset');
    img.src=path;
  }
  function image(parent, path, alt='', lazy=true, variant) {
    if (!path) return;
    const img = add(parent,'img');
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.decoding = 'async';
    if(variant && !lazy) img.fetchPriority='high';
    setPoster(img,path,variant);
    return img;
  }

  // Keep keyboard focus easy to find without highlighting a dialog's auto-focus target.
  document.addEventListener('pointerdown',()=>document.documentElement.classList.remove('using-keys'),true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Tab'||e.key.startsWith('Arrow'))document.documentElement.classList.add('using-keys');
  },true);
  function menu(show) {
    const nav=$('#nav');
    if(!show&&mobile.matches&&nav.contains(document.activeElement))$('.burger').focus({preventScroll:true});
    nav.inert=mobile.matches&&!show;
    document.body.classList.toggle('menu', show);
    if(show) $('#mast').classList.remove('tucked');
    mount.inert=show;
    $('footer').inert=show;
    syncPreviews();
    $('.burger').setAttribute('aria-expanded', String(show));
  }
  $('.burger').onclick = () => menu(!document.body.classList.contains('menu'));
  mobile.addEventListener('change', () => menu(false));
  function highlightPage(page=info){
    const section=page==='digital'?'services':page||'projects';
    for(const link of document.querySelectorAll('#nav [data-section]')){
      if(link.dataset.section===section)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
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
    link.dataset.id=p.id;
    link.onclick = event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      visit(link.href,{project:true});
      openDetail(p,link);
    };
    updateHref(link);
    return link;
  }
  function updateHref(link) {
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.set('project',link.dataset.id);
    link.href=url.href;
  }

  // An observer can run after the browser has painted the first frame.
  // Give the initial reveal, a view change or the scroll observer sole ownership.
  function revealTile(el){
    if(!el.classList.contains('awaiting'))return;
    arrivals.unobserve(el);
    el.classList.remove('awaiting');
  }

  // Use the real grid positions so filtering, phone layouts and unequal
  // captions keep the same left-to-right rhythm as the original portfolio.
  const arrivals='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    const rows=new Map();
    for(const {target,isIntersecting,boundingClientRect:box} of entries){
      if(!isIntersecting||!target.classList.contains('awaiting'))continue;
      revealTile(target);
      if(reduce.matches||!target.animate||!target.isConnected||target.shift||box.top<0)continue;
      const row=Math.round(box.top),column=rows.get(row)||0;
      rows.set(row,column+1);
      const distance=Math.min(90,box.height*.36);
      target.arrival=target.animate([
        {opacity:0,translate:'0 '+distance+'px'}, {opacity:1,translate:'0 0'}
      ],{duration:500,delay:Math.min(column*100,300),fill:'backwards',easing:'cubic-bezier(.165,.84,.44,1)'});
    }
  }):null;
  // Keep only one automatic touch preview in the reading area. Explicit
  // play/stop always wins and data-saving visitors can opt in by hand.
  const warmed=new Set(), active=new Set();
  const touch=matchMedia('(hover:none) and (pointer:coarse)');
  const controls=matchMedia('(max-width:900px), (any-pointer:coarse)');
  let selected,automatic;
  const autoClips=new Set();
  const autoObserver='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const link=target.parentElement;
      if(isIntersecting&&link.isConnected)autoClips.add(link);
      else {autoClips.delete(link);delete link.stoppedByUser}
    }
    syncPreviews();
  },{rootMargin:'-30% 0px -30% 0px'}):null;
  const watcher='IntersectionObserver' in window ?
    new IntersectionObserver(entries=>{
      for(const e of entries){
        if(e.isIntersecting)continue;
        const link=e.target.parentElement;
        if(selected===link)selected=null;
        link?.stopMotion?.();
      }
    }):null;
  function canPlay(el){
    return !document.hidden&&!detail.open&&!document.body.classList.contains('menu')
      &&el.isConnected&&search.open===search.contains(el)
      &&(selected===el||(!selected&&!reduce.matches));
  }
  function syncPreviews(){
    let next;
    if(touch.matches&&!selected&&!reduce.matches&&!navigator.connection?.saveData){
      let distance=Infinity;
      for(const link of autoClips){
        if(!canPlay(link)||link.stoppedByUser||!link.closest('.portfolio.large'))continue;
        const r=$('.visual',link).getBoundingClientRect();
        const d=Math.abs(r.top+r.height/2-innerHeight/2);
        if(r.width&&d<distance){next=link;distance=d}
      }
    }
    if(automatic&&automatic!==next&&automatic!==selected)automatic.stopMotion();
    automatic=next;
    if(next)next.startMotion(110);
    for(const el of active)if(!canPlay(el)){
      el.stopMotion();
      if(selected===el)selected=null;
    }
  }
  document.addEventListener('visibilitychange',syncPreviews);
  reduce.addEventListener('change',syncPreviews);
  controls.addEventListener('change',()=>{
    selected?.stopMotion();selected=null;
  });
  function forget(el){
    if(selected===el)selected=null;
    const tile=$('.visual',el);
    autoClips.delete(el);
    if(automatic===el)automatic=null;
    arrivals?.unobserve(el.parentElement);
    if(tile){watcher?.unobserve(tile);autoObserver?.unobserve(tile)}
    el.releaseMotion?.();
    el.coverObserver?.disconnect();
  }
  function animateOnHover(link,tile,p){
    if(!p.animation)return;
    const film=videoFile(p.animation);
    const toggle=add(link.parentElement,'button','preview-toggle');
    let motion,timer,attempt=0;
    function indicate(playing){
      toggle.dataset.playing=String(playing);
      toggle.setAttribute('aria-label',(film?(playing?'Stop preview':'Play preview'):(playing?'Show first photo':'Show second photo'))+', '+p.title);
    }
    toggle.type='button';
    indicate(false);
    toggle.onclick=()=>{
      if(active.has(link)){
        if(selected===link)selected=null;
        link.stoppedByUser=true;stop();
      }else{
        selected?.stopMotion();
        delete link.stoppedByUser;selected=link;
        start(0); // Keep play() within the user gesture on iOS.
      }
      syncPreviews();
    };
    function start(delay=32) {
      if(active.has(link)||!canPlay(link))return;
      active.add(link);
      clearTimeout(timer);
      const token=++attempt;
      function play(){
        if(!canPlay(link))return stop();
        if(!motion){
          motion=add(tile,film?'video':'img','motion');
          const reveal=()=>{
            if(active.has(link)&&(!film||!motion.paused)){
              motion.classList.add('play');indicate(true);
            }
          };
          if(film){
            motion.muted=motion.defaultMuted=motion.loop=motion.playsInline=true;
            motion.onplaying=reveal;
            motion.onpause=()=>{if(motion?.paused&&active.has(link))failed()};
            motion.disablePictureInPicture=true;
            motion.src=p.animation;
          }else{
            motion.alt='';motion.onload=reveal;
            setPoster(motion,p.animation,tile.closest('.results')?'search':mode);
          }
          motion.onerror=()=>{failed();release()};
        }
        warmed.delete(link);warmed.add(link);
        for(const cached of warmed){
          if(warmed.size<=5)break;
          if(!active.has(cached))cached.releaseMotion();
        }
        if(film)motion.play().catch(()=>{if(attempt===token)failed()});
        else if(motion.complete&&motion.naturalWidth){motion.classList.add('play');indicate(true)}
      }
      if(motion||!delay)play();
      else timer=setTimeout(play,delay);
    }
    function failed(){
      if(selected===link)selected=null;
      stop();
    }
    function stop(){
      ++attempt;clearTimeout(timer);
      active.delete(link);
      motion?.classList.remove('play');
      motion?.pause?.();indicate(false);
    }
    function release(){
      stop(); warmed.delete(link);
      if(!motion)return;
      motion.onplaying=motion.onpause=motion.onload=motion.onerror=null;
      motion.removeAttribute('srcset');motion.removeAttribute('src');motion.load?.();motion.remove();motion=null;
    }
    link.startMotion=start;link.stopMotion=stop;link.releaseMotion=release;
    // Keep the credits clickable, but play only while the pointer is on the image.
    const enter=e=>{
      if(e.pointerType!=='touch'&&!e.buttons&&!selected)start();
    };
    tile.onpointerenter=enter;
    tile.onpointerleave=link.onpointerleave=link.onpointercancel=e=>{
      if(e.pointerType!=='touch'&&selected!==link&&e.relatedTarget!==toggle)stop();
    };
    toggle.onpointerleave=e=>{
      if(e.pointerType!=='touch'&&selected!==link&&!tile.contains(e.relatedTarget))stop();
    };
    link.onfocus=()=>{if(document.documentElement.classList.contains('using-keys'))start()};
    link.onblur=()=>{if(selected!==link&&!touch.matches)stop()};
    if(film&&tile.closest('.portfolio:not(.videos)'))autoObserver?.observe(tile);
    watcher?.observe(tile);
  }
  function credits(el,items) {
    const list=add(el,'dl','credits');
    for (const c of items) {
      add(list,'dt','',c.label);
      add(list,'dd','',c.value);
    }
  }
  function card(parent,p,variant,index) {
    const wrap=add(parent,'article','work');
    const link = projectLink(wrap,p,'card');
    const tile=add(link,'div','visual');
    const isVideo=variant==='videos';
    const count=innerWidth<620?(variant==='small'?8:isVideo||variant==='search'?2:1):
      innerWidth<=1200?(variant==='small'?12:2):(variant==='small'?16:isVideo?2:4);
    const poster=image(tile,smallImage(p,isVideo),p.title,index>=count,variant);
    if(variant!=='search'&&arrivals&&!reduce.matches){
      wrap.classList.add('awaiting');
      arrivals.observe(wrap);
    }
    // A slow network should not make a late poster pop over its placeholder.
    if(poster&&!poster.complete&&!reduce.matches)poster.addEventListener('load',()=>{
      if(wrap.isConnected&&!wrap.classList.contains('awaiting')&&!poster.hidden)
        animate(poster,[{opacity:0},{opacity:1}],190);
    },{once:true});
    animateOnHover(link,tile,p);
    if (isVideo) {
      const year = p.videoYear || p.year;
      add(link,'div','video-caption',(p.videoTitle || p.title)+(year?' ('+year+')':''));
      credits(link,p.videoCredits || p.credits);
      if (!p.videoPoster) {
        tile.classList.add('play-mark');
        if (videoFile(p.video)) {
          const still=add(tile,'video');
          still.muted = still.playsInline = true;
          still.preload='none';
          still.src=p.video+'#t=0.15';
          still.onloadeddata=()=>{if(poster)poster.hidden=true};
          if('IntersectionObserver' in window){
            const onScreen=new IntersectionObserver(entries=>{
              if(entries.some(e=>e.isIntersecting)){
                onScreen.disconnect();still.preload='metadata';still.load();
              }
            });
            link.coverObserver=onScreen;onScreen.observe(tile);
          }else still.preload='metadata';
        }
      }
    } else if (variant==='large') details(link,p);
    return link;
  }
  function details(link,p){
    const tags=add(link,'div','chips');
    for(const tag of p.tags)add(tags,'span','chip',tag);
    credits(link,p.credits);
  }

  // Measure only transient positions. Keeping the actual cards retains decoded stills
  // and avoids a white flash between different views of the same project.
  function capture(elements){
    const boxes=new Map();
    if(reduce.matches)return boxes;
    for(const el of elements){
      const r=el.getBoundingClientRect();
      if(inFrame(r))boxes.set(el,r);
    }
    return boxes;
  }
  function settle(elements,old,resize=false){
    if(reduce.matches)return;
    // The captured positions include any unfinished transition. Measure the
    // new layout only after removing all old transforms, even on a quick tap.
    const targets=Array.from(elements),moves=[];
    for(const el of targets)el.shift?.cancel();
    for(const el of targets){
      const b=el.getBoundingClientRect(),a=old.get(el);
      if(!inFrame(b))continue;
      if(!a||!a.width||!b.width){
        moves.push([el,[{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],220]);
      }else{
        const x=a.x-b.x,y=a.y-b.y;
        if(resize&&Math.abs(a.width-b.width)>1){
          // Reframe the new tile with a mask. The photo stays at its final size.
          moves.push([el,[{opacity:0,transform:'translateY('+Math.sign(y)*20+'px)',clipPath:'inset(0 0 30% 0 round 12px)'},
            {opacity:1,transform:'none',clipPath:'inset(0 0 0 0 round 12px)'}],340]);
        }else if(Math.abs(x)+Math.abs(y)>.1)
          moves.push([el,[{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}],330]);
      }
    }
    for(const [el,frames,ms] of moves){
      revealTile(el);
      el.shift=animate(el,frames,ms);
    }
  }
  const matchesServices=(p,tags)=>!tags.length||p.tags.some(t=>tags.includes(t));
  const matchesTags=p=>matchesServices(p,activeTags);
  const toggled=(tags,tag)=>tags.includes(tag)?tags.filter(t=>t!==tag):[...tags,tag];
  function filterButton(parent,label,select){
    const b=add(parent,'button','',label);
    b.onpointerleave=()=>b.classList.remove('released');
    b.onclick=()=>{
      // Keep deselection visible until the mouse exits the black hover state.
      b.classList.toggle('released',b.getAttribute('aria-pressed')==='true'&&b.matches(':hover'));
      select();
    };
    return b;
  }
  const cards=new Map();
  let refreshFilters,refreshIndex,filmEntries;
  function renderGrid(old) {
    $('.no-films',grid)?.remove();
    const wanted=(mode==='videos'?filmEntries:works).filter(matchesTags);
    const keep=new Set(wanted);
    for(const [p,el] of cards){
      if(!keep.has(p)){forget(el);el.parentElement.remove();cards.delete(p)}
    }
    wanted.forEach((p,i)=>{
      let el=cards.get(p);
      if(!el){
        el=card(grid,p,mode,i);cards.set(p,el);
        const before=grid.children[i];
        if(before!==el.parentElement)grid.insertBefore(el.parentElement,before);
      }else{
        updateHref(el);
        if(mode==='videos')return;
        const large=!!$('.credits',el);
        if(large!==(mode==='large')){
          if(large)el.querySelectorAll('.credits,.chips').forEach(c=>c.remove());
          else details(el,p);
          for(const img of el.querySelectorAll('.visual img[srcset]'))img.sizes=sizes[mode];
        }
      }
    });
    // Move the poster, labels and credits as one. Unchanged cards stay still.
    if(old)settle(grid.children,old);
    if(!wanted.length)add(grid,'p','no-films',mode==='videos'?'NO VIDEOS WITH THESE TAGS':'NO PROJECTS WITH THESE TAGS');
  }
  function filters(toolbar) {
    const disclose=add(toolbar,'button','show-filters','FILTER');
    disclose.setAttribute('aria-controls','service-filters');
    const bar=add(toolbar,'div','filters');
    bar.id='service-filters';
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Filter by service');
    const buttons = new Map();
    // Leave the index and film posters unobstructed until filtering is requested.
    const compact=()=>mode==='index'||mode==='videos';
    let expanded=false;
    disclose.onclick=()=>{
      expanded=true;
      refreshFilters(buttons.values().next().value);
      animate(bar,[{opacity:0},{opacity:1}],135);
    };
    function update(next,focus) {
      const url=new URL(location.href);
      url.searchParams.delete('tag');
      for(const tag of next)url.searchParams.append('tag',tag);
      history.replaceState(history.state,'',url);
      syncGrid(url.searchParams,focus);
    }
    for(const tag of site.tags){
      const b=filterButton(bar,tag,()=>update(toggled(activeTags,tag),b));
      buttons.set(tag,b);
    }
    const clear=add(bar,'button','close');
    clear.setAttribute('aria-label','Clear filters');
    const status=add(toolbar,'span','visually-hidden');
    status.setAttribute('role','status');
    const reset=()=>{
      expanded=false;
      if(activeTags.length)update([],compact()?disclose:buttons.get(activeTags[0]));
      else refreshFilters(disclose);
    };
    clear.onclick=reset;
    bar.onkeydown=e=>{
      if(e.key==='Escape'&&(activeTags.length||compact())){e.preventDefault();reset()}
    };
    refreshFilters=focus=>{
      const items=mode==='videos'?library.filter(p=>p.inVideos):works;
      expanded=compact()&&(expanded||activeTags.length>0);
      bar.hidden=compact()&&!expanded;
      disclose.hidden=!bar.hidden;
      disclose.setAttribute('aria-expanded',String(!bar.hidden));
      const wasHidden=clear.hidden;
      clear.hidden=!activeTags.length&&!expanded;
      clear.setAttribute('aria-label',activeTags.length?'Clear filters':'Close filters');
      if(wasHidden&&!clear.hidden)animate(clear,[{opacity:0},{opacity:1}],160);
      for(const [tag,b] of buttons)b.setAttribute('aria-pressed',String(activeTags.includes(tag)));
      const count=items.filter(matchesTags).length;
      status.textContent=count+(count===1?' project':' projects')+(activeTags.length?' · '+activeTags.join(' or '):'');
      focus?.focus({preventScroll:true});
    };
    refreshFilters();
  }
  let column=0,ascending=false,dismissIndex;
  function listView() {
    const header=add(grid,'div','index-row index-line');
    const rows=add(grid,'div','rows');
    let preview=add(grid,'img','index-photo');
    preview.alt='';preview.hidden=true;
    let frame,x,row;
    const links=new Map();
    const position=()=>{
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        if(!row?.isConnected||detail.open||search.open||mobile.matches||!preview.naturalWidth)return;
        const {top,bottom}=row.getBoundingClientRect();
        const below=innerHeight-bottom;
        const h=Math.min(400,innerWidth*.4625,Math.max(top,below));
        const w=h*.8;
        const left=Math.max(0,Math.min(x,document.documentElement.clientWidth-w));
        const y=below>=h?bottom:top-h;
        preview.style.width=w+'px';
        preview.style.transform='translate3d('+left+'px,'+y+'px,0)';
        if(preview.hidden){
          preview.hidden=false;
          animate(preview,[{opacity:0},{opacity:1}],105);
        }
      });
    };
    const hide=()=>{row=null;preview.hidden=true};
    dismissIndex=hide;
    rows.onpointerleave=rows.onpointercancel=hide;
    function show(e,p){
      if(e.pointerType==='touch'||mobile.matches||detail.open||search.open||!p.image)return hide();
      x=e.clientX;
      if(row===e.currentTarget){position();return}
      row=e.currentTarget;
      // Never move a previous project's image to a new row while its poster loads.
      const next=new Image();
      next.alt='';next.className='index-photo';next.hidden=true;
      next.onload=()=>{if(preview===next&&row)position()};
      preview.replaceWith(next);preview=next;
      setPoster(next,p.image,'index');
    }
    const columns=[p=>p.year,client,p=>p.title,p=>p.tags.join(' + ')];
    const buttons=['YEAR','CLIENT','PROJECT','TYPE'].map((label,i)=>{
      const b=add(header,'button','',label);
      b.onclick=()=>{ascending=column===i?!ascending:i!==0;column=i;sort()};
      return b;
    });
    function sort() {
      hide();
      buttons.forEach((b,i)=>{
        b.classList.toggle('active',i===column);
        b.classList.toggle('ascending',ascending);
        b.setAttribute('aria-pressed',String(i===column));
        b.setAttribute('aria-label',b.textContent+(i===column?(ascending?', ascending':', descending'):''));
      });
      const extract=columns[column];
      const old=capture(rows.children);
      const sorted=works.filter(matchesTags).sort((a,b)=>{
        const d=String(extract(a)||'').localeCompare(String(extract(b)||''),'de',{numeric:true});
        return d ? (ascending?d:-d) : (a.indexOrder??-1)-(b.indexOrder??-1);
      });
      const keep=new Set(sorted);
      for(const [project,link] of links)if(!keep.has(project))link.remove();
      for (const [position,p] of sorted.entries()) {
        if(links.has(p)){
          const link=links.get(p);
          updateHref(link);
          if(link!==rows.children[position])rows.insertBefore(link,rows.children[position]||null);
          continue;
        }
        const a=projectLink(rows,p,'index-row');
        if(a!==rows.children[position])rows.insertBefore(a,rows.children[position]);
        links.set(p,a);
        columns.forEach((f,i)=>add(a,'span',i===3&&p.tags.length?'chip':'',f(p)));
        a.onpointerenter=a.onpointermove=e=>show(e,p);
        a.onpointerleave=hide;
      }
      let empty=$('.no-films',grid);
      if(!sorted.length&&!empty)add(grid,'p','no-films','NO PROJECTS WITH THESE TAGS');
      if(sorted.length)empty?.remove();
      // Thin transparent rows become unreadable if they slide through one another.
      if(old.size)for(const el of rows.children){
        el.shift?.cancel();
        const rect=el.getBoundingClientRect(), previous=old.get(el);
        if(inFrame(rect)&&(!previous||Math.abs(rect.top-previous.top)>.5))
          el.shift=animate(el,[{opacity:.2},{opacity:1}],160);
      }
    }
    refreshIndex=sort;
    sort();
  }
  function gallery() {
    const page=add(mount,'section','portfolio '+mode);
    const dots=add(page,'div','dots');
    dots.setAttribute('aria-hidden','true');
    for(let i=0;i<4;i++)add(dots,'i');
    add(page,'h1','visually-hidden','Dimensional Service™ · Projects');
    const by=add(page,'div','byline','A SERVICE BY  ');
    const atelier=add(by,'a','','¬ ATELIER LOMANN');
    atelier.href=atelierURL;
    atelier.target='_blank';atelier.rel='noopener';
    const toolbar=add(page,'div','toolbar');
    grid=add(page,'div','grid');
    filters(toolbar);
    const switcher=add(toolbar,'div','views');
    views.forEach((name,i)=>{
      const view=add(switcher,'a',name+'-link');
      view.onclick=e=>{
        if(!plainClick(e))return;
        e.preventDefault();
        if(mode===name)return;
        visit(view.href);
        syncGrid(new URL(view.href).searchParams);
      };
      image(view,'assets/view-'+i+'.svg',['Projects','Overview','Index','Videos'][i],false);
    });
    syncLinks();
    renderCollection();
  }
  function syncLinks(){
    views.forEach(name=>{
      const view=$('.views .'+name+'-link');
      const url=new URL('./',location.href);
      if(name!=='large')url.searchParams.set('view',name);
      activeTags.forEach(t=>url.searchParams.append('tag',t));
      view.href=url.href;
      if(name===mode)view.setAttribute('aria-current','page');
      else view.removeAttribute('aria-current');
    });
    // The logo always goes home. Projects returns to the current view and filters.
    $('#nav [data-section=projects]').href=$('.views [aria-current]').href;
  }
  function renderCollection(){
    grid.className=mode==='index'?'directory':'grid';
    if(mode==='index')listView();
    else renderGrid();
  }

  // Carry the toolbar through each change, then reveal the incoming rows in
  // reading order. Reverse the direction when the user moves back in the set.
  function revealCollection(before){
    if(reduce.matches)return;
    const dir=views.indexOf(mode)>views.indexOf(before)?1:-1;
    const index=mode==='index';
    const visible=capture(grid.querySelectorAll(index?'.index-row':'.work'));
    let n=0;
    for(const [el,r] of visible){
      const delay=index?Math.min(n++*8,115):Math.min(n++*15,100);
      const delta=index?18:Math.min(30,r.height*.14);
      const start={opacity:0,transform:'translate'+(index?'X':'Y')+'('+dir*delta+'px)'};
      const end={opacity:1,transform:'none'};
      if(!index){
        start.clipPath=dir>0?'inset(0 0 16% 0)':'inset(16% 0 0 0)';
        end.clipPath='inset(0 0 0 0)';
      }
      revealTile(el);
      el.arrival?.cancel();
      el.shift=animate(el,[start,end],index?250:345,delay);
    }
  }
  function syncGrid(query,focus){
    if(!refreshFilters)return;
    const next=modeOf(query);
    const tags=[...new Set(query.getAll('tag').filter(t=>site.tags.includes(t)))];
    if(mode===next&&activeTags.join()===tags.join())return;
    selected?.stopMotion();selected=null;
    const before=mode, same=before===next;
    const reuse=same||(isGrid(before)&&isGrid(next));
    const tools=capture(document.querySelectorAll('.filters:not([hidden]),.views'));
    const old=same&&next!=='index'?capture(grid.children):null;
    if(!same||next!=='index'){
      for(const el of grid.querySelectorAll('.work,.visual,.index-row')){
        el.shift?.cancel();
        el.arrival?.cancel();
      }
    }
    if(!reuse){
      for(const el of grid.querySelectorAll('.card'))forget(el);
      cards.clear();dismissIndex?.();dismissIndex=refreshIndex=null;grid.replaceChildren();
    }
    mode=next;activeTags=tags;
    document.title=baseTitle();
    $('.portfolio').classList.replace(before,next);
    syncLinks();
    refreshFilters(focus);
    window.updateMetadata?.(site);
    if(same&&next==='index')refreshIndex();
    else if(reuse)renderGrid(old);
    else renderCollection();
    if(before!==next){
      settle(tools.keys(),tools);
      if(next==='large')animate($('.byline'),[{opacity:0},{opacity:1}],220,55);
    }
    if(!same)revealCollection(before);
    syncPreviews();
  }
  function find() {
    const box=$('input',search),results=$('.results',search);
    const clear=$('.clear-search',search),empty=$('.search-empty',search);
    const tags=$('.search-tags',search),status=$('[role=status]',search);
    const expand=add(empty,'button','expand-search');
    expand.hidden=true;
    const normalize=s=>String(s||'').toLowerCase().normalize('NFKD')
      .replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const index=library.map(p=>{
      const title=normalize(p.title),company=normalize(client(p));
      const credits=[...p.credits,...(p.videoCredits||[])].map(c=>({...c,key:normalize(c.value),role:normalize(c.label)}));
      const text=[title,company,normalize([p.videoTitle,p.year,p.videoYear,...p.tags].join(' ')),
        ...credits.map(c=>c.key)].join(' ');
      return {p,title,company,credits,text};
    });
    const links=new Map();
    let selectedTags=[],leaving=false,opener;
    // The phone keyboard can cover half the layout viewport while 100dvh stays unchanged.
    const viewport=window.visualViewport;
    function fitKeyboard(){
      if(!viewport||viewport.scale!==1||!search.open)return;
      search.style.setProperty('--search-height',viewport.height+'px');
      search.style.setProperty('--search-top',viewport.offsetTop+'px');
    }
    function discard(p,link){
      link.parentElement.arrival?.cancel();
      link.parentElement.shift?.cancel();
      forget(link);
      link.parentElement.remove();
      links.delete(p);
    }
    const run=()=>{
      const query=normalize(box.value),words=query?query.split(' '):[];
      const found=index.filter(({text,credits})=>words.every(word=>text.includes(word)||credits.some(c=>c.role===word)));
      const matches=found.filter(({p})=>matchesServices(p,selectedTags));
      // Keep editorial order within each group, with exact names ahead of mentions.
      const rank=({title,company})=>title===query?0:company===query?1:
        title.startsWith(query)?2:company.startsWith(query)?3:
        words.every(word=>title.includes(word)||company.includes(word))?4:5;
      if(query)matches.sort((a,b)=>rank(a)-rank(b));
      clear.hidden=!box.value&&!selectedTags.length;
      for(const b of tags.children)b.setAttribute('aria-pressed',String(selectedTags.includes(b.textContent)));
      const count=matches.length;
      status.textContent=String(count);
      add(status,'span','',count===1?' PROJECT':' PROJECTS');
      // Keep the query intact when a service filter is the only reason for an empty view.
      expand.hidden=!!count||!found.length||!query;
      if(!expand.hidden)expand.textContent='CLEAR FILTERS ('+found.length+')';
      $('p',empty).textContent=expand.hidden?'NO PROJECTS FOUND':'NO MATCHING PROJECTS IN THIS SELECTION';
      const entering=!links.size||results.scrollTop>0;
      const old=entering?null:capture(results.children);
      empty.hidden=!!count;
      results.hidden=!count;
      results.scrollTop=0;
      const keep=new Set(matches.map(entry=>entry.p));
      for(const [p,link] of links)if(!keep.has(p))discard(p,link);
      matches.forEach(({p,title,company,credits},i)=>{
        let link=links.get(p);
        if(!link){
          link=card(results,p,'search',i);
          links.set(p,link);
          const img=$('.visual img',link);
          if(img)img.alt='';
          const line=add(link,'span','result-line');
          add(line,'span','result-title',p.title);
          if(p.year||p.videoYear)add(line,'span','result-year',p.year||p.videoYear);
          add(link,'span','result-credit');
        }
        const row=link.parentElement;
        row.arrival?.cancel();
        row.arrival=null;
        if(row!==results.children[i])results.insertBefore(row,results.children[i]);
        const credit=credits.find(c=>words.some(w=>!title.includes(w)&&!company.includes(w)&&c.key.includes(w)))||
          credits.find(c=>words.includes(c.role));
        const caption=credit?[credit.label,credit.value].filter(Boolean).join(' · '):company!==title?client(p):'';
        const label=$('.result-credit',link);
        if(label.textContent!==caption)label.textContent=caption;
        if(entering){
          row.shift?.cancel();
          if(i<8)row.arrival=animate(row,[{opacity:0,translate:'0 22px'},{opacity:1,translate:'none'}],345,40+i*31);
        }
      });
      if(old)settle(results.children,old);
    };
    function reset(){
      selectedTags=[];box.value='';
      box.focus({preventScroll:true});
      run();
    }
    for(const label of site.tags)
      filterButton(tags,label,()=>{selectedTags=toggled(selectedTags,label);run()});
    clear.onclick=$('button',empty).onclick=reset;
    expand.onclick=()=>{
      selectedTags=[];
      box.focus({preventScroll:true});
      run();
    };
    const close=()=>{
      if(leaving||!search.open)return;
      leaving=true;
      const fade=animate(search,[{opacity:getComputedStyle(search).opacity},{opacity:0}],170);
      animate(results,[{translate:'none'},{translate:'0 12px'}],180);
      if(fade)fade.finished.then(()=>{if(leaving)search.close()},()=>{});
      else search.close();
    };
    const show=trigger=>{
      if(search.open||detail.open)return;
      opener=trigger?.classList.contains('mobile-search')?$('.burger'):trigger;
      dismissIndex?.();
      menu(false);
      leaving=false;
      selectedTags=info?[]:[...activeTags];
      search.showModal();syncPreviews();
      box.focus({preventScroll:true});
      fitKeyboard();
      viewport?.addEventListener('resize',fitKeyboard);
      viewport?.addEventListener('scroll',fitKeyboard);
      run();
      animate(search,[{opacity:0},{opacity:1}],180);
      animate($('form',search),[{translate:'0 -10px'},{translate:'none'}],270);
      animate($('.search-tools',search),[{opacity:0,translate:'0 8px'},{opacity:1,translate:'none'}],265,35);
    };
    box.oninput=run;
    $('form',search).onsubmit=e=>{
      e.preventDefault();
      if(!leaving)$('.card',results)?.click();
    };
    search.onkeydown=e=>{
      if(e.isComposing||detail.open)return;
      if(e.key==='Escape'){e.preventDefault();close();return}
      if(!e.key.startsWith('Arrow')||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return;
      if(e.target===box&&e.key!=='ArrowDown')return;
      if(e.target!==box&&!e.target.matches('.card'))return;
      const list=[...results.querySelectorAll('.card')];
      if(!list.length)return;
      e.preventDefault();
      const cols=getComputedStyle(results).gridTemplateColumns.split(' ').length;
      const step={ArrowDown:cols,ArrowUp:-cols,ArrowRight:1,ArrowLeft:-1}[e.key];
      const next=e.target===box?0:list.indexOf(e.target)+step;
      const target=next<0?box:list[Math.min(next,list.length-1)];
      target.focus({preventScroll:true});
      if(target!==box)target.scrollIntoView?.({block:'nearest'});
    };
    document.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||detail.open)return;
      const shortcut=(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k';
      const slash=e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.target.isContentEditable&&
        !e.target.matches?.('input,textarea,select');
      if(!shortcut&&!slash)return;
      e.preventDefault();
      if(search.open){box.focus();box.select()}else show();
    });
    for(const a of document.querySelectorAll('a[href="#search"]'))a.onclick=e=>{
      if(!plainClick(e))return;
      e.preventDefault();show(a);
    };
    $('.close',search).onclick=close;
    search.oncancel=e=>{e.preventDefault();close()};
    search.onclose=()=>{
      if(search.open)return;
      viewport?.removeEventListener('resize',fitKeyboard);
      viewport?.removeEventListener('scroll',fitKeyboard);
      if(leaving&&opener?.isConnected)opener.focus({preventScroll:true});
      opener=null;
      leaving=false;box.value='';selectedTags=[];
      for(const [p,link] of links)discard(p,link);
      if(location.hash==='#search')history.replaceState(history.state,'',location.pathname+location.search);
      syncPreviews();
    };
    window.addEventListener('ds:navigate',()=>{if(search.open)search.close()});
    if(location.hash==='#search')show();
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
  // Animate the crop, not the aspect ratio of the pixels. The outgoing
  // frame stays above the incoming film until the decoder has a frame.
  let origin, closing=false, generation=0;
  // The archive uses different names in the static preview and the local PHP
  // package. Size non-16:9 films before playback starts. A replacement upload
  // should use its own metadata even when the project keeps the same ID.
  const archiveFilms=new Map();
  function registerFilm(name,hash,ratio,options={}){
    const format={ratio,...options};
    archiveFilms.set(name,format);
    archiveFilms.set(hash,format);
  }
  registerFilm('ap_compressed','9e215de725666dfb',16/9,{crop:true});
  registerFilm('hq_local_auge','fe5de6d1deba06a7',4/5,{silent:true});
  registerFilm('compressed_Brack_weihnachten','60658cf70d381abd',1280/592);
  registerFilm('compressed_travel_is_what_you_make_of_it_-_swiss_-dc-1080p','80cb6ae4036af2dc',1550/1080);
  registerFilm('compressed_fmh_-_directors_cut-1080p','efb72523c745ac2c',1548/1080);
  registerFilm('211022_IWC_offline_ceratanium_v14','965764526c2f2221',1920/806);
  registerFilm('220831_jobs_ch_SoMe_SALARY_9x16_D_17s_v04','c924e8a678bcd406',9/16);
  registerFilm('220831_jobs_ch_SoMe_FLEXWORK_9x16_D_17s_v04','13e36ed29e362cd8',9/16);
  registerFilm('220831_jobs_ch_SoMe_POSITIVE-DISTRACTION_9x16_D_17s_v04_1-1','242abeaf89383cc2',9/16);
  registerFilm('220831_jobs_ch_SoMe_FAIRNESS_9x16_D_17s_v04B-ARBEITEN','c8f65ecd5dde38e3',9/16);
  registerFilm('Sequence-01_1','c209f6cffc6e0671',9/16);
  function archiveFormat(src){
    const key=src.match(/^(?:media\/films\/|https:\/\/dimensional-service\.ch\/wp-content\/uploads\/\d{4}\/\d{2}\/)([^/?#]+)\.mp4(?:$|[?#])/);
    return key&&archiveFilms.get(key[1]);
  }
  function filmCover(film,p){
    const tile=origin && $('.visual',origin);
    const frame=tile && ($('.motion.play',tile)||$('video:not(.motion)',tile)||$('img',tile));
    if(frame?.tagName==='VIDEO'&&frame.readyState>=2&&frame.videoWidth&&frame.videoHeight){
      const canvas=add(film,'canvas','film-cover');
      canvas.width=frame.videoWidth;canvas.height=frame.videoHeight;
      try{canvas.getContext('2d').drawImage(frame,0,0);return canvas}
      catch{canvas.remove()}
    }
    const poster=(frame?.tagName==='IMG'&&(frame.currentSrc||frame.src))||smallImage(p,mode==='videos');
    const cover=image(film,poster,'',false);
    if(cover)cover.className='film-cover';
    return cover;
  }
  function fly(reverse=false,resizeFrom){
    const media=stage.firstElementChild,thumb=origin && $('.visual',origin);
    if(!media||reduce.matches||!media.animate||(!resizeFrom&&!thumb?.isConnected))return;
    const a=resizeFrom||thumb.getBoundingClientRect(), b=media.getBoundingClientRect();
    if(!inFrame(a)||!b.width||!b.height||!a.width||!a.height)return;
    // Metadata can arrive mid-flight. Keep the visible crop as the next
    // starting frame, then measure the newly sized destination in the grid.
    media.flight?.cancel();
    const target=media.getBoundingClientRect();
    const frame=(box,borderRadius)=>({
      translate:(box.left+box.width/2-target.left-target.width/2)+'px '+
        (box.top+box.height/2-target.top-target.height/2)+'px',
      width:box.width+'px',height:box.height+'px',borderRadius
    });
    const frames=[frame(a,resizeFrom?'15px':getComputedStyle(thumb).borderRadius),frame(reverse?b:target,'15px')];
    if(reverse)frames.reverse();
    media.classList.add('travelling');
    const flight=media.flight=media.animate(frames,{
      duration:resizeFrom?260:reverse?385:475,easing:'cubic-bezier(.22,.78,.19,1)',fill:reverse?'forwards':'backwards'
    });
    if(!reverse)flight.onfinish=()=>{
      if(media.flight===flight){media.classList.remove('travelling');media.flight=null}
    };
    return flight;
  }
  function playFilm(v){
    v.play().catch(err=>{
      if(!stage.contains(v)||closing||err?.name==='AbortError')return;
      v.controls=true;
      $('.sound',stage).hidden=true;
      $('.film-cover',v.parentElement)?.remove();
    });
  }
  // Native cursors are painted outside the page, so a cursor URL cannot
  // multiply against the film. Keep the artwork in its own video layer.
  function muteCursor(film,v,sound){
    const mark=add(film,'span','mute-cursor');
    mark.setAttribute('aria-hidden','true');
    mark.innerHTML='<svg viewBox="0 0 96 98"><path fill="currentColor" d="M15 32v32h21l26 25V8L36 32z"/><path fill="none" d="M4 4l88 90M92 4L4 94" stroke="currentColor" stroke-width="1.3"/></svg>';
    v.onpointerenter=v.onpointermove=e=>{
      if(e.pointerType!=='mouse'||controls.matches||reduce.matches||sound.hidden||closing)return;
      mark.style.translate=e.offsetX+'px '+e.offsetY+'px';
      film.classList.add('tracking');
    };
    v.onpointercancel=v.onpointerleave=()=>film.classList.remove('tracking');
  }
  function filmNotes(p){
    // The original Videos listing has its own titles, years and a few
    // production credits. Preserve the edition that opened this player.
    const videos=mode==='videos'&&!origin?.closest('#search');
    const title=(videos&&p.videoTitle)||p.title;
    const year=(videos&&p.videoYear)||p.year;
    const rows=(videos&&p.videoCredits?.length?p.videoCredits:p.credits)||[];
    const notes=add(stage,'div','film-notes');
    add(notes,'h1','project-title',title+(year?' ('+year+')':''));
    if(rows.length)credits(notes,rows);
    // The small button needs a stable contrast even on a black video frame.
    const sound=$('.sound',stage);
    if(sound)notes.append(sound);
    return notes;
  }
  function openDetail(p,link) {
    generation++;closing=false;
    origin=link || [...document.querySelectorAll('.card')].find(el=>el.dataset.id===p.id);
    origin?.closest('.work')?.arrival?.finish();
    detail.getAnimations?.({subtree:true}).forEach(a=>a.cancel());
    dismissIndex?.();
    $('video',stage)?.pause();
    stage.replaceChildren();
    stage.scrollTop=0;
    stage.style.removeProperty('--native-ratio');
    detail.setAttribute('aria-label',p.title);
    document.title='DIMENSIONAL SERVICE™ · '+p.title;
    window.updateMetadata?.(site);
    if(!detail.open)detail.showModal();
    stage.focus({preventScroll:true});
    const src=p.video||p.animation||p.image,embed=embedURL(src);
    if(embed) {
      const frame=add(stage,'iframe');
      frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.title=p.title;frame.src=embed;
    } else if(photoFile(src)) {
      image(stage,src,p.title,false);
    } else if(src) {
      const film=add(stage,'div','film');
      const format=archiveFormat(src);
      // Ignore metadata left over from a different upload after a replacement.
      const meta=p.video&&p.videoMeta?.src===p.video?p.videoMeta:null;
      const measured=meta?.width>0&&meta.height>0?meta.width/meta.height:0;
      let ratio=format?.ratio||(Number.isFinite(measured)&&measured>0?measured:16/9);
      const setRatio=value=>{
        film.style.setProperty('--native-ratio',value);
        stage.style.setProperty('--native-ratio',value);
      };
      setRatio(ratio);
      const v=add(film,'video');
      filmCover(film,p);
      v.setAttribute('aria-label',p.title);
      const sound=add(film,'button','sound');
      sound.setAttribute('aria-label','Sound');
      sound.innerHTML='<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M0 6v6h4l5 5V1L4 6H0Z"/><g stroke="currentColor" stroke-width="2" fill="none"><path class="off" d="M17.3 5.7l-6.6 6.6 M10.7 5.7l6.6 6.6"/><path class="on" d="M11 5.5q3.5 3.5 0 7 M13.7 2.7q6.3 6.3 0 12.6"/></g></svg>';
      v.autoplay=v.loop=v.muted=v.defaultMuted=v.playsInline=true;
      const silent=!p.video||meta?.hasAudio===false||format?.silent||src.startsWith('assets/loops/');
      if(!silent)muteCursor(film,v,sound);
      const syncSound=()=>{
        sound.hidden=!!silent||v.controls||
          (v.readyState>=1&&v.audioTracks?.length===0)||(v.readyState>=2&&v.mozHasAudio===false);
        const audible=!v.muted&&v.volume>0;
        sound.setAttribute('aria-pressed',String(audible));
        sound.title=audible?'Mute':'Unmute';
      };
      v.onvolumechange=v.onloadeddata=syncSound;
      v.audioTracks?.addEventListener?.('addtrack',syncSound);
      v.audioTracks?.addEventListener?.('removetrack',syncSound);
      syncSound();
      v.onloadedmetadata=v.onresize=()=>{
        if(!stage.contains(film)||closing)return;
        syncSound();
        if(format?.crop||!v.videoWidth||!v.videoHeight)return;
        const next=v.videoWidth/v.videoHeight;
        if(next===ratio)return;
        const from=film.getBoundingClientRect();
        setRatio(ratio=next);
        fly(false,from);
      };
      v.onplaying=()=>{
        if(closing||!stage.contains(film)){v.pause();return}
        syncSound();film.classList.add('playing');
      };
      sound.onclick=v.onclick=e=>{
        if(e.detail>1||sound.hidden||v.controls||closing||!stage.contains(film))return;
        v.muted=!v.muted&&v.volume>0;
        if(!v.volume)v.volume=1;
        syncSound();
        if(v.paused)playFilm(v);
      };
      v.onerror=()=>{
        if(!stage.contains(film)||closing)return;
        sound.remove();
        const fallback=image(stage,smallImage(p,mode==='videos'),p.title,false);
        const notice=add(stage,'div','unavailable','Video unavailable');
        film.replaceWith(fallback||notice);
      };
      v.src=src;playFilm(v);
    } else add(stage,'div','unavailable',p.title);
    const notes=src&&!photoFile(src)?filmNotes(p):null;
    if(!notes)add(stage,'h1','visually-hidden project-title',p.title);
    syncPreviews();
    const initial=document.documentElement.classList.contains('starting');
    const flight=!initial&&fly();
    if(!initial)animate(stage,[{backgroundColor:'rgba(255,255,255,0)'},{backgroundColor:'white'}],flight?330:170);
    if(!flight)animate(stage.firstElementChild,[{opacity:0},{opacity:1}],210);
    if(notes)Array.from(notes.children).forEach((line,i)=>{
      animate(line,[{translate:'0 9px',opacity:0},{translate:'0 0',opacity:1}],260,(flight?210:60)+i*40);
    });
    animate($('.back'),[{translate:'10px 0',opacity:0},{translate:'0 0',opacity:1}],230,flight?95:0);
  }
  function closeDetail(){
    if(!detail.open||closing)return;
    closing=true;
    const token=++generation;
    const finish=()=>{
      if(token!==generation)return;
      detail.close();
      stage.replaceChildren();
      syncPreviews();closing=false;
      if(origin?.isConnected&&$('.visual',origin)?.matches(':hover')&&!touch.matches)origin.startMotion?.(0);
    };
    $('video',stage)?.pause();
    if(reduce.matches)return finish();
    // Reverse from the visible state, even on immediate Back. Hold shorter
    // fades until the thumbnail lands so the arrow and credits never blink.
    const leave=(node,to,ms)=>{
      const style=getComputedStyle(node);
      const from=Object.fromEntries(Object.keys(to).map(prop=>[prop,style[prop]]));
      node.getAnimations?.().forEach(a=>a.cancel());
      const out=animate(node,[from,to],ms);
      out?.effect?.updateTiming({fill:'both'});
      return out;
    };
    const film=$('.film',stage);
    film?.classList.add('returning');
    const notes=$('.film-notes',stage);
    if(notes)for(const line of notes.children)leave(line,{opacity:0,translate:'0 6px'},120);
    // Returning to the still should end on exactly the thumbnail under it.
    const cover=$('.film-cover',stage),still=origin && $('.visual img',origin);
    if(film&&cover&&still&&!still.hidden){
      if(cover.tagName==='CANVAS'&&still.src){
        const end=image(film,still.currentSrc||still.src,'',false);
        end.className='film-cover';
        // The canvas holds the playing tile. Dissolve into the still without
        // exposing a newly inserted cover at full opacity for a frame.
        animate(end,[{opacity:0},{opacity:1}],200,65);
      }else cover.src=still.currentSrc||still.src;
    }
    const media=stage.firstElementChild;
    const flight=fly(true);
    const fade=leave(stage,{backgroundColor:'rgba(255,255,255,0)'},flight?325:150);
    if(!flight)leave(media,{opacity:0},150);
    const done=flight||fade;
    leave($('.back'),{opacity:0},125);
    if(done)done.finished.then(finish,finish);
    else finish();
  }
  // Keep the collection and visited sections alive. Returning to Projects
  // reuses its images, filters and keyboard target, without another fetch.
  const sections=new Map(), positions=new Map();
  let projectsY=0;
  let transition, arrival, currentStep=history.state?.step||0;
  function visit(url,extra={}){
    positions.set(currentStep,scrollY);
    history.replaceState({...history.state,step:currentStep,y:scrollY},'');
    history.pushState({...extra,step:++currentStep},'',url);
    positions.delete(currentStep);
  }
  function showSection(){
    const key=info||'projects';
    const cached=sections.get(key);
    mount.replaceChildren();
    if(cached)mount.append(cached);
    else{
      if(info)window.renderPage(mount,info,site);
      else gallery();
      sections.set(key,mount.firstElementChild);
    }
    highlightPage();
  }
  function changeSection(query,reverse,top){
    const next=pageOf(query);
    if(!info&&next)projectsY=scrollY;
    const update=()=>{
      menu(false);
      if(detail.open){
        generation++;closing=false;
        $('video',stage)?.pause();detail.close();stage.replaceChildren();
      }
      info=next;
      showSection();
      window.dispatchEvent(new Event('ds:navigate'));
      if(!info)syncGrid(query);
      syncPreviews();
      document.title=baseTitle();
      window.updateMetadata?.(site);
      previousY=top;
      window.scrollTo({top,behavior:'instant'});
      $('#mast').classList.remove('tucked');
      mount.focus({preventScroll:true});
      const project=library.find(p=>p.id===query.get('project'));
      if(project)openDetail(project);
    };
    // A document snapshot can intercept the next click on the masthead.
    // Keep it live and animate only the content below it.
    const fromMenu=mobile.matches&&document.body.classList.contains('menu');
    const opacity=transition||arrival?getComputedStyle(mount).opacity:'1';
    transition?.cancel();
    arrival?.cancel();
    transition=arrival=null;
    highlightPage(next);
    const enter=()=>{
      transition=null;
      update();
      arrival=animate(mount,[{opacity:0,translate:'0 '+(reverse?-10:10)+'px'},{opacity:1,translate:'none'}],230);
      arrival?.finished.then(()=>{arrival=null},()=>{});
    };
    // On phones the full-screen menu already fades over the destination.
    if(fromMenu||detail.open||next===info||reduce.matches||!mount.animate){
      update();
      return;
    }
    mount.inert=true;
    const exit=transition=animate(mount,[{opacity},{opacity:0}],90);
    const finish=()=>{if(transition===exit)enter()};
    exit.finished.then(finish,finish);
  }
  function routes(){
    for(const event of ['scroll','resize','blur','ds:navigate'])
      window.addEventListener(event,()=>dismissIndex?.(),{passive:true});
    document.addEventListener('click',e=>{
      if(e.defaultPrevented||!plainClick(e))return;
      const a=e.target.closest('a.logo,a[data-section],a.ds-cta');
      if(!a||a.origin!==location.origin||a.pathname!==location.pathname||a.target)return;
      e.preventDefault();
      if(a.search===location.search){
        menu(false);
        window.scrollTo({top:0,behavior:reduce.matches?'instant':'smooth'});
        return;
      }
      visit(a.href);
      const query=new URL(a.href).searchParams;
      if(pageOf(query)===info&&!transition){
        menu(false);if(!info)syncGrid(query);
        window.scrollTo({top:0,behavior:reduce.matches?'instant':'smooth'});
      }else changeSection(query,false,a.dataset.section==='projects'?projectsY:0);
    });
    window.addEventListener('popstate',e=>{
      positions.set(currentStep,scrollY);
      const previous=currentStep;
      currentStep=e.state?.step||0;
      const top=positions.get(currentStep)??e.state?.y??0;
      const query=new URLSearchParams(location.search);
      if(pageOf(query)!==info||transition){
        changeSection(query,currentStep<previous,top);
        return;
      }
      sync();
      if(!detail.open&&top!==scrollY)window.scrollTo({top,behavior:'instant'});
    });
  }
  const sync=()=>{
    const query=new URL(location.href).searchParams;
    if(!info)syncGrid(query);
    const id=query.get('project');
    const p=library.find(p=>p.id===id);
    if(p)return openDetail(p);
    closeDetail();document.title=baseTitle();window.updateMetadata?.(site);
  };
  function back(e) {
    e.preventDefault();
    if(closing)return;
    if(history.state?.project) return history.back();
    const url=new URL(location.href);
    url.searchParams.delete('project');history.replaceState(null,'',url);sync();
  }
  $('.back').onclick=back;
  $('.detail-menu').onclick=e=>{
    if(search.open)search.close();
    detail.addEventListener('close',()=>{menu(true);$('.burger').focus({preventScroll:true})},{once:true});
    back(e);
  };
  detail.oncancel=back;
  document.addEventListener('keydown',e=>{
    if(detail.open && e.code==='Space' && !e.target.matches('video,button,a')){
      e.preventDefault();
      if(e.repeat||closing)return;
      const film=$('video',stage);
      if(film)film.paused?playFilm(film):film.pause();
    }
  });
  async function load() {
    const preview = document.documentElement.dataset.mode === 'preview';
    if(preview) {
      const draft=await window.DimensionalPreview?.load();
      if(draft) return draft;
    }else{
      const snapshot=$('#portfolio-data');
      if(snapshot)return JSON.parse(snapshot.textContent);
    }
    const res=await fetch(preview?'content/site.json':'content/index.php', {cache:'no-store'});
    if(!res.ok) throw Error('Cannot read portfolio');
    return res.json();
  }
  function introduce(){
    const restoring=history.state?.y>0;
    // Read the final layout before revealing anything. Only the visible rows
    // take part, so a long portfolio never delays the first screen.
    const stagger=document.documentElement.classList.contains('starting')&&
      !reduce.matches&&mount.animate&&!restoring&&!detail.open;
    const elements=mount.querySelectorAll('.ds-info > *, .work, .index-row, .no-films');
    const visible=new Map();
    for(const el of elements){
      const box=el.getBoundingClientRect();
      if(!box.height||box.bottom<=0)continue;
      if(box.top>=innerHeight)break;
      visible.set(el,box);
    }
    for(const el of visible.keys())revealTile(el);
    if(!stagger)return;
    animate($('#mast'),[{opacity:0},{opacity:1}],285);
    const fade=(el,dy,ms,delay)=>animate(el,
      [{opacity:0,translate:'0 '+dy+'px'},{opacity:1,translate:'0 0'}],ms,delay);
    // Keep the four dots together. Don't put the header, toolbar or tiles
    // inside a moving wrapper that could shift their hit targets.
    animate($('.dots'),[{opacity:0},{opacity:1}],290,40);
    fade($('.byline'),12,370,75);
    fade($('.toolbar'),14,380,110);
    const index=mode==='index'&&!info, compact=mode==='small'&&!info;
    const step=index?17:compact?32:78;
    let n=0;
    for(const [el,box] of visible){
      const dy=Math.min(index?9:info?22:compact?24:52,box.height*.22);
      el.arrival=fade(el,dy,index?315:505,(info?55:150)+Math.min(n++*step,340));
    }
  }
  async function boot() {
    // Start fetching the gallery and the typeface together. Bound the font
    // wait so a slow connection can still show usable content.
    const font=document.fonts?.load('300 16px Lomann').catch(()=>{});
    [site]=await Promise.all([load(),font&&Promise.race([font,new Promise(done=>setTimeout(done,180))])]);
    library=site.projects.filter(p=>p.inGrid!==false||p.inVideos);
    works=library.filter(p=>p.inGrid!==false);
    // Give repeat film listings stable identities so filters can move playing cards in place.
    filmEntries=library.filter(p=>p.inVideos).flatMap(p=>p.videoRepeat?
      [p,{...p,videoPoster:p.videoRepeat.poster,videoOrder:p.videoRepeat.order}]:[p]);
    filmEntries.sort((a,b)=>(a.videoOrder||0)-(b.videoOrder||0));
    activeTags=[...new Set(params.getAll('tag').filter(t=>site.tags.includes(t)))];
    mount.tabIndex=-1;showSection();
    ticker();
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>{
        $('.ticker').style.animationPlayState=entries[0].isIntersecting?'running':'paused';
      });
      observer.observe($('footer'));
    }
    find();sync();routes();
    if(history.state?.y)window.scrollTo({top:history.state.y,behavior:'instant'});
    introduce();
  }
  const ready=()=>document.documentElement.classList.remove('starting');
  if($('.server-content')&&!$('#seo-routes'))return ready();
  boot().catch(e=>{
    console.error(e);
    if($('.server-content',mount))return;
    add(mount,'p','problem','Could not load the portfolio. ');
    add($('.problem'),'a','','Try again').href=location.href;
  }).finally(ready);
})();
