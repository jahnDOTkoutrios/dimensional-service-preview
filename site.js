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
  function highlightPage(){
    const section=info==='digital'?'services':info||'projects';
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

  // Use the real grid positions so filtering, phone layouts and unequal
  // captions keep the same left-to-right rhythm as the original portfolio.
  const arrivals='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    const rows=new Map();
    for(const {target,isIntersecting,boundingClientRect:box} of entries){
      if(!isIntersecting)continue;
      arrivals.unobserve(target);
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
        if(!canPlay(link)||link.stoppedByUser||!link.closest('.portfolio.large, .portfolio.videos'))continue;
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
    if(film&&tile.closest('.portfolio'))autoObserver?.observe(tile);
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
    if(variant!=='search')arrivals?.observe(wrap);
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
      el.shift=animate(el,frames,ms);
    }
  }
  const matchesServices=(p,tags)=>!tags.length||p.tags.some(t=>tags.includes(t));
  const matchesTags=p=>matchesServices(p,activeTags);
  const toggled=(tags,tag)=>tags.includes(tag)?tags.filter(t=>t!==tag):[...tags,tag];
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
    const bar=add(toolbar,'div','filters');
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Filter by service');
    const buttons = new Map();
    function update(next,focus) {
      const url=new URL(location.href);
      url.searchParams.delete('tag');
      for(const tag of next)url.searchParams.append('tag',tag);
      history.replaceState(history.state,'',url);
      syncGrid(url.searchParams,focus);
    }
    for(const tag of site.tags){
      const b=add(bar,'button','',tag);
      buttons.set(tag,b);
      b.onclick=()=>update(toggled(activeTags,tag),b);
    }
    const clear=add(bar,'button','close');
    clear.setAttribute('aria-label','Clear filters');
    const status=add(toolbar,'span','visually-hidden');
    status.setAttribute('role','status');
    const reset=()=>update([],buttons.get(activeTags[0]));
    clear.onclick=reset;
    bar.onkeydown=e=>{
      if(e.key==='Escape'&&activeTags.length){e.preventDefault();reset()}
    };
    refreshFilters=focus=>{
      const items=mode==='videos'?library.filter(p=>p.inVideos):works;
      const wasHidden=clear.hidden;
      clear.hidden=!activeTags.length;
      if(wasHidden&&!clear.hidden)animate(clear,[{opacity:0},{opacity:1}],160);
      for(const [tag,b] of buttons)b.setAttribute('aria-pressed',String(activeTags.includes(tag)));
      const count=items.filter(matchesTags).length;
      status.textContent=count+(count===1?' project':' projects')+(activeTags.length?' · '+activeTags.join(' or '):'');
      focus?.focus({preventScroll:true});
    };
    refreshFilters();
  }
  let column=0,ascending=false;
  function listView() {
    const header=add(grid,'div','index-row index-line');
    const rows=add(grid,'div','rows');
    const preview=add(grid,'img','index-photo');
    preview.alt='';preview.hidden=true;
    let frame, x, row;
    const links=new Map();
    const track=e=>{
      x=e.clientX;row=e.currentTarget;
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        if(preview.hidden||!row.isConnected)return;
        const w=preview.offsetWidth,h=preview.offsetHeight;
        const {top:y,bottom}=row.getBoundingClientRect();
        const left=Math.max(0,x+w>innerWidth?x-w:x);
        const top=Math.max(0,bottom+h>innerHeight?y-h:bottom);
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
      preview.hidden=true;
      buttons.forEach((b,i)=>{
        b.classList.toggle('active',i===column);
        b.classList.toggle('ascending',ascending);
        b.setAttribute('aria-pressed',String(i===column));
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
        a.onpointerenter=e=>{
          if (e.pointerType==='touch'||!p.image){preview.hidden=true;return}
          setPoster(preview,p.image,'index');
          if(preview.hidden)animate(preview,[{opacity:0},{opacity:1}],135);
          preview.hidden=false;track(e);
        };
        a.onpointermove=track;
        a.onpointerleave=e=>{if(!e.relatedTarget?.closest?.('a.index-row'))preview.hidden=true};
      }
      if(old.size)settle(rows.children,old);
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
    const tools=capture(document.querySelectorAll('.filters,.views'));
    const old=same&&next!=='index'?capture(grid.children):null;
    if(!same||next!=='index'){
      for(const el of grid.querySelectorAll('.work,.visual,.index-row')){
        el.shift?.cancel();
        el.arrival?.cancel();
      }
    }
    if(!reuse){
      for(const el of grid.querySelectorAll('.card'))forget(el);
      cards.clear();refreshIndex=null;grid.replaceChildren();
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
    const normalize=s=>String(s||'').toLowerCase().normalize('NFKD')
      .replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const index=library.map(p=>{
      const title=normalize(p.title),company=normalize(client(p));
      const credits=[...p.credits,...(p.videoCredits||[])].map(c=>({...c,key:normalize(c.value)}));
      const text=[title,company,normalize([p.videoTitle,p.year,p.videoYear,...p.tags].join(' ')),
        ...credits.map(c=>c.key)].join(' ');
      return {p,title,company,credits,text};
    });
    const links=new Map();
    let selectedTags=[],leaving=false;
    function discard(p,link){
      forget(link);
      link.parentElement.remove();
      links.delete(p);
    }
    const run=()=>{
      const query=normalize(box.value),words=query?query.split(' '):[];
      const matches=index.filter(({p,text})=>matchesServices(p,selectedTags)&&words.every(word=>text.includes(word)));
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
          add(link,'span','result-title',p.title);
          add(link,'span','result-credit');
          if(i<8)animate(link,[{opacity:0,translate:'0 8px'},{opacity:1,translate:'none'}],205,i*12);
        }
        const row=link.parentElement;
        if(row!==results.children[i])results.insertBefore(row,results.children[i]);
        const credit=credits.find(c=>words.some(w=>!title.includes(w)&&!company.includes(w)&&c.key.includes(w)));
        const caption=credit?credit.value:company!==title?client(p):'';
        $('.result-credit',link).textContent=[caption,p.year||p.videoYear].filter(Boolean).join(' · ');
      });
    };
    function reset(){
      selectedTags=[];box.value='';
      box.focus({preventScroll:true});
      run();
    }
    for(const label of site.tags){
      const b=add(tags,'button','',label);
      b.onclick=()=>{selectedTags=toggled(selectedTags,label);run()};
    }
    clear.onclick=$('button',empty).onclick=reset;
    const close=()=>{
      if(leaving||!search.open)return;
      leaving=true;
      const fade=animate(search,[{opacity:1},{opacity:0}],150);
      if(fade)fade.finished.then(()=>{if(leaving)search.close()},()=>{});
      else search.close();
    };
    const show=()=>{
      if(search.open||detail.open)return;
      menu(false);
      leaving=false;
      selectedTags=info?[]:[...activeTags];
      search.showModal();syncPreviews();
      box.focus({preventScroll:true});
      run();
      animate(search,[{opacity:0},{opacity:1}],180);
      animate($('form',search),[{translate:'0 -10px'},{translate:'none'}],245);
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
      e.preventDefault();show();
    };
    $('.close',search).onclick=close;
    search.oncancel=e=>{e.preventDefault();close()};
    search.onclose=()=>{
      if(search.open)return;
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
  function filmCover(film,p){
    const tile=origin && $('.visual',origin);
    const frame=tile && ($('.motion.play',tile)||$('img',tile));
    if(frame?.tagName==='VIDEO'&&frame.videoWidth&&frame.videoHeight){
      const canvas=add(film,'canvas','film-cover');
      canvas.width=frame.videoWidth;canvas.height=frame.videoHeight;
      try{canvas.getContext('2d').drawImage(frame,0,0);return canvas}
      catch{canvas.remove()}
    }
    const poster=frame?.currentSrc||frame?.src||p.image||p.videoPoster;
    const cover=image(film,poster,'',false);
    if(cover)cover.className='film-cover';
    return cover;
  }
  function fly(reverse=false){
    const media=stage.firstElementChild,thumb=origin && $('.visual',origin);
    if(!media||!thumb?.isConnected||reduce.matches||!media.animate)return;
    const a=thumb.getBoundingClientRect(), b=media.getBoundingClientRect();
    if(!inFrame(a)||!b.width||!b.height||!a.width||!a.height)return;
    const dx=a.left+a.width/2-b.left-b.width/2,dy=a.top+a.height/2-b.top-b.height/2;
    const compact={translate:dx+'px '+dy+'px',width:a.width+'px',height:a.height+'px',
      borderRadius:getComputedStyle(thumb).borderRadius};
    const full={translate:'0px 0px',width:b.width+'px',height:b.height+'px',borderRadius:'15px'};
    const frames=[compact,full];
    if(reverse)frames.reverse();
    media.classList.add('travelling');
    const flight=media.animate(frames,{
      duration:reverse?385:475,easing:'cubic-bezier(.22,.78,.19,1)',fill:reverse?'forwards':'backwards'
    });
    if(!reverse)flight.onfinish=()=>media.classList.remove('travelling');
    return flight;
  }
  function openDetail(p,link) {
    generation++;closing=false;
    origin=link || [...document.querySelectorAll('.card')].find(el=>el.dataset.id===p.id);
    origin?.closest('.work')?.arrival?.finish();
    detail.getAnimations?.({subtree:true}).forEach(a=>a.cancel());
    const floating=$('.index-photo');
    if(floating)floating.hidden=true;
    $('video',stage)?.pause();
    stage.replaceChildren();
    detail.setAttribute('aria-label',p.title);
    document.title='DIMENSIONAL SERVICE™ · '+p.title;
    window.updateMetadata?.(site);
    if(!detail.open)detail.showModal();
    stage.focus({preventScroll:true});
    ($('.project-title',detail)||add(detail,'h1','visually-hidden project-title')).textContent=p.title;
    const src=p.video||p.animation||p.image,embed=embedURL(src);
    if(embed) {
      const frame=add(stage,'iframe');
      frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.title=p.title;frame.src=embed;
    } else if(photoFile(src)) {
      image(stage,src,p.title,false);
    } else if(src) {
      const film=add(stage,'div','film');
      // The original AP film uses a landscape crop of its 4:3 master on desktop.
      if(p.id==='ap'&&/(?:^|\/)(?:ap_compressed|9e215de725666dfb)\.mp4(?:$|[?#])/.test(src))film.classList.add('ap-master');
      const v=add(film,'video');
      const cover=filmCover(film,p);
      v.setAttribute('aria-label',p.title);
      v.onloadedmetadata=()=>{
        if(v.videoWidth&&v.videoHeight)film.style.setProperty('--native-ratio',v.videoWidth/v.videoHeight);
      };
      const sound=add(film,'button','sound');
      sound.setAttribute('aria-label','Sound');
      sound.setAttribute('aria-pressed','false');
      sound.title='Unmute';
      sound.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M0 7h4l6-5v16l-6-5H0z"/><g stroke="currentColor" stroke-width="1.8" fill="none"><path class="off" d="M12 7l6 6m0-6l-6 6"/><path class="on" d="M12 6q4 4 0 8m3-11q7 7 0 14"/></g></svg>';
      v.autoplay=v.loop=v.muted=v.defaultMuted=v.playsInline=true;
      const play=()=>v.play().catch(err=>{
        if(!stage.contains(film)||closing||err?.name==='AbortError')return;
        v.controls=true;sound.hidden=true;cover?.remove();
      });
      v.onplaying=()=>{
        if(!closing&&stage.contains(film))film.classList.add('playing');
      };
      sound.onclick=v.onclick=()=>{
        if(v.controls||closing)return;
        v.muted=!v.muted;
        sound.setAttribute('aria-pressed',String(!v.muted));
        sound.title=v.muted?'Unmute':'Mute';
        if(v.paused)play();
      };
      v.onerror=()=>{
        if(!stage.contains(film)||closing)return;
        film.remove();if(p.image) image(stage,p.image,p.title,false);
        add(stage,'div','unavailable','Video unavailable');
      };
      v.src=src;play();
    } else add(stage,'div','unavailable',p.title);
    syncPreviews();
    const flight=fly();
    animate(stage,[{backgroundColor:'rgba(255,255,255,0)'},{backgroundColor:'white'}],flight?330:170);
    if(!flight)animate(stage.firstElementChild,[{opacity:0},{opacity:1}],210);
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
    const film=$('.film',stage);
    // Returning to the still should end on exactly the thumbnail under it.
    const cover=$('.film-cover',stage),still=origin && $('.visual img',origin);
    if(film&&cover&&still){
      if(cover.tagName==='CANVAS'&&still.src){
        const end=image(film,still.currentSrc||still.src,'',false);
        end.className='film-cover';cover.remove();
      }else cover.src=still.currentSrc||still.src;
      film.classList.add('returning');
    }
    const media=stage.firstElementChild;
    const opening=media?.getAnimations?.().find(a=>a.playState==='running');
    let flight;
    if(opening&&origin?.isConnected){
      opening.reverse();opening.onfinish=null;flight=opening;
    }else flight=fly(true);
    const fade=animate(stage,[{backgroundColor:'white'},{backgroundColor:'rgba(255,255,255,0)'}],flight?325:140);
    if(fade)fade.effect?.updateTiming({fill:'both'});
    if(!flight)animate(media,[{opacity:1},{opacity:0}],150);
    const done=flight||fade;
    animate($('.back'),[{opacity:1},{opacity:0}],125);
    if(done)done.finished.then(finish,finish);
    else finish();
  }
  // Keep the collection and visited sections alive. Returning to Projects
  // reuses its images, filters and keyboard target, without another fetch.
  const sections=new Map(), positions=new Map();
  let transition, currentStep=history.state?.step||0;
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
    transition?.skipTransition();
    if(reduce.matches||!document.startViewTransition){
      update();
      animate(mount,[{opacity:.4,translate:'0 '+(reverse?-10:10)+'px'},{opacity:1,translate:'none'}],240);
      return;
    }
    const root=document.documentElement;
    root.classList.toggle('returning',reverse);
    const activeTransition=document.startViewTransition(()=>{
      if(transition===activeTransition)update();
    });
    transition=activeTransition;
    activeTransition.finished.then(()=>{
      if(transition!==activeTransition)return;
      root.classList.remove('returning');
      transition=null;
    },()=>location.reload());
  }
  function routes(){
    history.scrollRestoration='manual';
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
      if(pageOf(query)===info){
        menu(false);syncGrid(query);
        window.scrollTo({top:0,behavior:reduce.matches?'instant':'smooth'});
      }else changeSection(query,false,0);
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
      const film=$('video',stage);
      if(film)film.paused?film.play().catch(()=>{film.controls=true}):film.pause();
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
  }
  if($('.server-content')&&!$('#seo-routes'))return;
  boot().catch(e=>{
    console.error(e);
    if($('.server-content',mount))return;
    add(mount,'p','problem','Could not load the portfolio. ');
    add($('.problem'),'a','','Try again').href=location.href;
  });
})();
