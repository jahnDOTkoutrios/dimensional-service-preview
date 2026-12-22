(() => {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const mount = $('#site'), search = $('#search'), detail = $('#detail');
  const params = new URLSearchParams(location.search);
  const mobile = matchMedia('(max-width:900px)');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const views = ['large','small','index','videos'];
  const modeOf = query => views.includes(query.get('view')) ? query.get('view') : 'large';
  const isGrid = view => view==='large'||view==='small';
  let mode = modeOf(params);
  const info = ['about', 'services', 'digital'].includes(params.get('page')) ? params.get('page') : null;
  const section = info === 'digital' ? 'services' : info || 'projects';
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
    search: '(max-width:900px) 43vw, (max-width:1200px) 46vw, 23vw',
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
    document.body.classList.toggle('menu', show);
    if(show) $('#mast').classList.remove('tucked');
    mount.inert=show;
    $('footer').inert=show;
    syncPreviews();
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
    link.dataset.id=p.id;
    link.onclick = event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      history.pushState({project:true},'',link.href);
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

  // A tap on the separate preview control starts a single silent loop.
  // Scrolling away, opening a project or changing views stops that preview.
  const warmed=new Set(), active=new Set();
  const touch=matchMedia('(hover:none) and (pointer:coarse)');
  const controls=matchMedia('(max-width:900px), (any-pointer:coarse)');
  let selected;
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
    if(tile)watcher?.unobserve(tile);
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
        stop();
      }else{
        selected?.stopMotion();
        selected=link;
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
    link.onpointerenter=e=>{if(e.pointerType!=='touch'&&!e.buttons&&!selected)start()};
    link.onpointerleave=link.onpointercancel=e=>{
      if(e.pointerType!=='touch'&&selected!==link&&e.relatedTarget!==toggle)stop();
    };
    toggle.onpointerleave=e=>{
      if(e.pointerType!=='touch'&&selected!==link&&!link.contains(e.relatedTarget))stop();
    };
    link.onfocus=()=>{if(document.documentElement.classList.contains('using-keys'))start()};
    link.onblur=()=>{if(selected!==link&&!touch.matches)stop()};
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
    if(!isVideo)animateOnHover(link,tile,p);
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
      el.shift=animate(el,frames,ms);
    }
  }
  const matchesTags=p=>!activeTags.length||p.tags.some(t=>activeTags.includes(t));
  const cards=new Map();
  let refreshFilters;
  function renderGrid(old) {
    const wanted=works.filter(matchesTags);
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
        const large=!!$('.credits',el);
        if(large!==(mode==='large')){
          if(large)el.querySelectorAll('.credits,.chips').forEach(c=>c.remove());
          else details(el,p);
          for(const img of el.querySelectorAll('.visual img[srcset]'))img.sizes=sizes[mode];
        }
      }
    });
    if(old){
      settle(grid.querySelectorAll('.visual'),old,true);
      for(const el of grid.querySelectorAll('.credits,.chips')){
        if(inFrame(el.getBoundingClientRect()))animate(el,[{opacity:0},{opacity:1}],170,85);
      }
    }
  }
  function filters(toolbar) {
    const bar=add(toolbar,'div','filters');
    const clear=add(bar,'button','close');
    clear.setAttribute('aria-label','Clear filters');
    const buttons = new Map();
    function refresh(focus) {
      bar.hidden=!isGrid(mode)&&!activeTags.length;
      clear.hidden=!activeTags.length;
      for (const tag of [...activeTags, ...site.tags.filter(t=>!activeTags.includes(t))]) {
        const b=buttons.get(tag);
        b.setAttribute('aria-pressed',String(activeTags.includes(tag)));
        bar.append(b);
      }
      if(focus)focus.focus({preventScroll:true});
    }
    refreshFilters=refresh;
    function update(next,focus) {
      const buttonsBefore=capture(bar.querySelectorAll('button:not([hidden])'));
      const url = new URL(location.href);
      url.searchParams.delete('tag');
      for (const t of next) url.searchParams.append('tag',t);
      history.replaceState(history.state,'',url);
      syncGrid(url.searchParams,focus);
      settle(bar.querySelectorAll('button:not([hidden])'),buttonsBefore);
    }
    clear.onclick=()=>update([]);
    for (const tag of site.tags) {
      const b=add(bar,'button','',tag);
      buttons.set(tag,b);
      b.onclick=()=>update(activeTags.includes(tag)?activeTags.filter(t=>t!==tag):[...activeTags,tag], b);
    }
    refresh();
  }
  let column=0,ascending=false;
  function listView() {
    const header=add(grid,'div','index-row index-line');
    const rows=add(grid,'div','rows');
    const preview=add(grid,'img','index-photo');
    preview.alt='';preview.hidden=true;
    let frame, x, y;
    const links=new Map();
    const track=e=>{
      x=e.clientX;y=e.clientY;
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const w=preview.offsetWidth,h=preview.offsetHeight;
        const left=Math.max(0,Math.min(x,innerWidth-w));
        const top=Math.max(0,Math.min(y-h-12,innerHeight-h));
        preview.style.transform='translate3d('+left+'px,'+top+'px,0)';
      });
    };
    rows.onpointerleave=()=>preview.hidden=true;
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
      const old=capture(rows.children);
      const sorted=works.filter(matchesTags).sort((a,b)=>{
        const d=String(extract(a)||'').localeCompare(String(extract(b)||''),'de',{numeric:true});
        return d ? (ascending?d:-d) : (a.indexOrder??-1)-(b.indexOrder??-1);
      });
      for (const p of sorted) {
        if(links.has(p)){rows.append(links.get(p));continue}
        const a=projectLink(rows,p,'index-row');
        links.set(p,a);
        columns.forEach((f,i)=>add(a,'span',i===3&&p.tags.length===1?'chip':'',f(p)));
        a.onpointerenter=e=>{
          if (e.pointerType==='touch'||!p.image) return;
          setPoster(preview,p.image,'index');
          if(preview.hidden)animate(preview,[{opacity:0},{opacity:1}],135);
          preview.hidden=false;track(e);
        };
        a.onpointermove=track;
        a.onpointerleave=e=>{if(!e.relatedTarget?.closest?.('a.index-row'))preview.hidden=true};
      }
      if(old.size)settle(rows.children,old);
    }
    sort();
  }
  function gallery() {
    const page=add(mount,'section','portfolio '+mode);
    const dots=add(page,'button','dots');
    dots.setAttribute('aria-label','Animate dots');
    const circles=Array.from({length:4},()=>add(dots,'i'));
    dots.setAttribute('aria-pressed','false');
    dots.onclick=()=>{
      const previous=capture(circles);
      const spread=dots.classList.toggle('open');
      dots.setAttribute('aria-pressed',String(spread));
      for(const [i,c] of circles.entries()){
        if(!previous.has(c))continue;
        c.shift?.cancel();
        const dx=previous.get(c).x-c.getBoundingClientRect().x;
        c.shift=animate(c,[{transform:'translate('+dx+'px,-50%)'},
          {transform:'translate('+(-dx*.025)+'px,-50%)',offset:.74},
          {transform:'translate(0,-50%)'}],650,(spread?i:3-i)*28);
      }
    };
    dots.onpointerenter=e=>{
      if(e.pointerType==='touch')return;
      circles.forEach((c,i)=>{if(c.shift?.playState!=='running')
        animate(c,[{scale:1},{scale:1.13,offset:.4},{scale:1}],300,i*42)});
    };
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
        history.pushState(null,'',view.href);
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
  }
  function renderCollection(){
    grid.className=mode==='index'?'directory':'grid';
    if(mode==='index')listView();
    else if(mode==='videos'){
      const films=library.filter(p=>p.inVideos&&matchesTags(p)).flatMap(p=>p.videoRepeat?
        [p,{...p,videoPoster:p.videoRepeat.poster,videoOrder:p.videoRepeat.order}]:[p]);
      films.sort((a,b)=>(a.videoOrder||0)-(b.videoOrder||0)).forEach((p,i)=>card(grid,p,mode,i));
      if(!films.length)add(grid,'p','no-films','NO VIDEOS WITH THESE TAGS');
    }else renderGrid();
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
      el.shift=animate(el,[start,end],index?250:345,delay);
    }
  }
  function syncGrid(query,focus){
    if(!refreshFilters)return;
    const next=modeOf(query);
    const tags=[...new Set(query.getAll('tag').filter(t=>site.tags.includes(t)))];
    if(mode===next&&activeTags.join()===tags.join())return;
    selected?.stopMotion();selected=null;
    const before=mode, reuse=isGrid(before)&&isGrid(next);
    const tools=capture(document.querySelectorAll('.filters,.views'));
    const old=reuse&&before===next?capture(grid.querySelectorAll('.visual')):null;
    for(const el of grid.querySelectorAll('.work,.visual,.index-row'))el.shift?.cancel();
    if(!reuse){
      for(const el of grid.querySelectorAll('.card'))forget(el);
      cards.clear();grid.replaceChildren();
    }
    mode=next;activeTags=tags;
    document.title=baseTitle();
    $('.portfolio').classList.replace(before,next);
    syncLinks();
    refreshFilters(focus);
    if(reuse)renderGrid(old);
    else renderCollection();
    if(before!==next){
      settle(tools.keys(),tools);
      if(next==='large')animate($('.byline'),[{opacity:0},{opacity:1}],220,55);
    }
    if(!old)revealCollection(before);
  }
  function find() {
    const box=$('input',search),results=$('.results',search);
    const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const run=()=>{
      for(const el of results.querySelectorAll('.card'))forget(el);
      results.replaceChildren();
      const query=normalize(box.value.trim());
      if(!query)return;
      library.filter(p=>normalize([p.title,p.year,...p.tags,...p.credits.map(c=>c.value)].join(' ')).includes(query))
        .forEach((p,i)=>card(results,p,'search',i));
      if (!results.children.length) add(results,'p','','NO PROJECTS FOUND');
    };
    const show=()=>{
      menu(false);
      search.showModal();syncPreviews();
      box.focus({preventScroll:true});
      animate(search,[{opacity:0},{opacity:1}],165);
      animate($('form',search),[{transform:'translateY(-12px)'},{transform:'none'}],225);
    };
    box.oninput=run;
    box.onkeydown=e=>{
      if (e.key==='Escape') { e.preventDefault();search.close() }
    };
    $('form',search).onsubmit=e=>e.preventDefault();
    for(const a of document.querySelectorAll('a[href="#search"]')) a.onclick=e=>{
      e.preventDefault();
      show();
    };
    $('.close',search).onclick=()=>search.close();
    search.onclose=()=>{box.value='';run();syncPreviews()};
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
  // Move a clipped window onto the film, keeping its pixels at their natural ratio.
  // The movie never stretches when it transitions from a portrait cover.
  let origin, closing=false, generation=0;
  function fly(reverse=false){
    const media=stage.firstElementChild,thumb=origin && $('.visual',origin);
    if(!media||!thumb?.isConnected||reduce.matches)return;
    const a=thumb.getBoundingClientRect(), b=media.getBoundingClientRect();
    if(!inFrame(a)||!b.width||!b.height||!a.width)return;
    const dx=a.left+a.width/2-b.left-b.width/2,dy=a.top+a.height/2-b.top-b.height/2;
    const h=Math.max(0,(b.height-a.height)*.5);
    const w=Math.max(0,(b.width-a.width)*.5);
    const keyframes=[
      {transform:'translate('+dx+'px,'+dy+'px)',clipPath:'inset('+h+'px '+w+'px round 15px)'},
      {transform:'none',clipPath:'inset(0px 0px round 15px)'}
    ];
    if(reverse)keyframes.reverse();
    return animate(media,keyframes,reverse?260:400);
  }
  function openDetail(p,link) {
    generation++;closing=false;
    origin=link || [...document.querySelectorAll('.card')].find(el=>el.dataset.id===p.id);
    detail.getAnimations?.().forEach(a=>a.cancel());
    const floating=$('.index-photo');
    if(floating)floating.hidden=true;
    stage.replaceChildren();
    detail.setAttribute('aria-label',p.title);
    document.title='DIMENSIONAL SERVICE™ · '+p.title;
    if(!detail.open)detail.showModal();
    stage.focus({preventScroll:true});
    syncPreviews();
    const src=p.video||p.animation||p.image,embed=embedURL(src);
    if(embed) {
      const frame=add(stage,'iframe');
      frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.title=p.title;frame.src=embed;
    } else if(photoFile(src)) {
      image(stage,src,p.title,false);
    } else if(src) {
      const film=add(stage,'div','film');
      const v=add(film,'video');
      const still=origin?.querySelector('.visual img');
      if(still?.currentSrc)v.poster=still.currentSrc;
      v.setAttribute('aria-label',p.title);
      v.onloadedmetadata=()=>{v.style.aspectRatio='auto '+v.videoWidth+' / '+v.videoHeight};
      const sound=add(film,'button','sound');
      sound.setAttribute('aria-label','Sound');
      sound.setAttribute('aria-pressed','false');
      sound.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M0 7h4l6-5v16l-6-5H0z"/><g stroke="currentColor" stroke-width="1.8" fill="none"><path class="off" d="M12 7l6 6m0-6l-6 6"/><path class="on" d="M12 6q4 4 0 8m3-11q7 7 0 14"/></g></svg>';
      sound.onclick=()=>{v.muted=!v.muted;sound.setAttribute('aria-pressed',String(!v.muted))};
      v.autoplay=v.loop=v.muted=v.playsInline=true;
      v.onclick=()=>v.paused?v.play().catch(()=>{v.controls=true}):v.pause();
      v.onerror=()=>{
        if(!stage.contains(film))return;
        film.remove();if(p.image) image(stage,p.image,p.title,false);
        add(stage,'div','unavailable','Video unavailable');
      };
      v.src=src;
      v.play().catch(()=>{if(!v.error)v.controls=true});
    } else add(stage,'div','unavailable',p.title);
    const flight=fly();
    animate(detail,[{opacity:0},{opacity:1}],flight?185:135);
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
      if(origin?.matches(':hover')&&!touch.matches)origin.startMotion?.(0);
    };
    $('video',stage)?.pause();
    const flight=fly(true);
    const fade=animate(detail,[{opacity:1},{opacity:0}],flight?170:110,flight?90:0);
    if(fade)fade.finished.then(finish,()=>{});
    else finish();
  }
  const sync=()=>{
    const query=new URL(location.href).searchParams;
    syncGrid(query);
    const id=query.get('project');
    const p=library.find(p=>p.id===id);
    if(p)return openDetail(p);
    closeDetail();document.title=baseTitle();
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
    ticker();
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>{
        $('.ticker').style.animationPlayState=entries[0].isIntersecting?'running':'paused';
      });
      observer.observe($('footer'));
    }
    find();sync();window.addEventListener('popstate',sync);
  }
  boot().catch(e=>{
    console.error(e);
    add(mount,'p','problem','Could not load the portfolio. ');
    add($('.problem'),'a','','Try again').href=location.href;
  });
})();
