// Emby view. It runs in a sandboxed frame and reaches Dashledge only through
// window.Dashledge. The connector emits {connected, at, server, sections, rates}; artwork
// comes as image paths the manifest allows, loaded with Dashledge.image.
(() => {
  const D=window.Dashledge;
  const wall=document.querySelector('#wall'), expanded=document.querySelector('#expanded');
  const back=document.querySelector('#back'), status=document.querySelector('#status');
  let sample, selected, signature, rememberedLeft=0;
  const el=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
  const section=k=>sample?.sections?.[k];
  const value=k=>section(k)?.value;
  // Artwork: the connector checks each path against the manifest's images; this checks
  // again, so the view never asks for a route the manifest doesn't allow. Kept a day.
  const ART=/^(Items|Users)\/[A-Za-z0-9-]{1,64}\/Images\/(Primary|Backdrop\/0)\?MaxWidth=\d{2,4}&Quality=84&Format=jpg(&Tag=[A-Za-z0-9]{1,64})?$/;
  const art=path=>typeof path==='string'&&ART.test(path)?path:null;
  // Kept until the start of the day after tomorrow (UTC), so the keep changes once a day, not every draw.
  const keepUntil=()=>(Math.floor(Date.now()/86400000)+2)*86400000;
  const load=path=>D?D.image(path,{keepUntil:keepUntil()}):Promise.reject(Error('No Dashledge'));
  // A box's --still backdrop, set once the image is in; a later draw with the same path keeps it.
  function still(node,...paths){
    const path=paths.map(art).find(Boolean)||'';
    if(node.dataset.still===path)return;
    node.dataset.still=path;node.style.removeProperty('--emby-still');
    if(path)load(path).then(url=>{if(node.dataset.still===path)node.style.setProperty('--emby-still','url("'+url+'")');},()=>{node.dataset.still='';});
  }
  const sessionId=s=>s.id || [s.user,s.device,s.client].join('/');
  const label=s=>s.series || s.title;
  const join=items=>items.filter(Boolean).join('  ·  ');
  function clock(ticks){
    const sec=Math.max(0,Math.floor(ticks/1e7));
    return (sec>=3600?Math.floor(sec/3600)+':':'')+String(Math.floor(sec/60)%60).padStart(sec>=3600?2:1,'0')+':'+String(sec%60).padStart(2,'0');
  }
  function picture(path,text,cls){
    const box=el('div','',cls);
    box.append(el('span',text));
    if(art(path)){
      const img=new Image(); img.alt='';
      load(path).then(url=>{img.src=url;box.append(img);},()=>{});
    }
    return box;
  }
  // The placement's "Show who's watching" setting: off keeps Emby user names, pictures and
  // the activity log (which names users) off a shared screen; the device names the session.
  const showUsers=()=>D?.settings.values.users!==false;
  const viewer=s=>showUsers()?s.user:s.device||s.client||'A player';
  function identity(s){
    const wrap=el('div','','identity'), copy=el('div'), who=viewer(s);
    copy.append(el('b',who),el('small',join(showUsers()?[s.client,s.device!==s.client && s.device]:[s.client!==who&&s.client])));
    wrap.append(picture(showUsers()?s.avatar:null,Array.from(who||'?')[0].toUpperCase(),'avatar'),copy);
    return wrap;
  }
  function progress(s){
    if(!(s.duration>0 && Number.isFinite(s.position))) return el('div');
    const pos=Math.min(s.duration,Math.max(0,s.position)), pct=pos/s.duration;
    const box=el('div','','timeline'),line=el('div','','track'),fill=el('i');
    fill.style.width=pct*100+'%'; line.append(fill);
    box.append(line,el('small',clock(pos)+' / '+clock(s.duration)));
    return box;
  }
  function hero(s,live){
    const box=el('article','','hero');
    if(!s){
      const text=el('div','','details');
      text.append(el('small','NOW PLAYING','eyebrow'),el('h1',section('sessions')?.error || (value('sessions')?'The screen is yours.':'Connecting to Emby…')),el('p',value('sessions')?'No active streams on '+serverName()+'.':'Waiting for the first reading.'));
      box.append(text);return box;
    }
    still(box,s.backdrop,s.poster);
    const details=el('div','','details');
    details.append(el('small',live?(s.paused?'Ⅱ   PAUSED':'▶   NOW PLAYING'):'RECENTLY ADDED','eyebrow'),el('h1',label(s)));
    const episode=s.series?join([s.season!=null && s.episode!=null?'S'+s.season+' E'+s.episode:'',s.title]):'';
    const meta=join([episode || s.type,s.year,s.rating]);
    if(meta) details.append(el('p',meta,'meta'));
    if(live){
      details.append(identity(s),progress(s));
      const format=join([s.method?.replace(/([a-z])([A-Z])/g,'$1 $2'),s.bitrate>0?(s.bitrate/1e6).toFixed(1)+' Mbps':'']);
      if(format)details.append(el('small',format,'format'));
    }else details.append(el('small',value('sessions')&&!section('sessions').error?'No active streams':'Session data unavailable','format'));
    box.append(picture(s.poster,(label(s)||'').slice(0,1),'poster'),details); return box;
  }
  const method=s=>s.method?.replace(/([a-z])([A-Z])/g,'$1 $2');
  function posterCard(s){
    const card=el('article','','card');
    card.dataset.id=sessionId(s);
    const hit=el('button','','poster-hit');
    hit.type='button';hit.dataset.id=sessionId(s);
    hit.setAttribute('aria-label','Playback details for '+viewer(s)+' watching '+label(s));
    still(card,s.backdrop);
    const copy=el('div','','card-copy'), state=el('small',s.paused?'Ⅱ  PAUSED':'▶  PLAYING','eyebrow');
    const feature=el('div','','film'), playback=el('div','','playback');
    copy.append(state,el('h2',label(s)),el('small',s.series?s.title:join([s.year,s.type]),'subtitle'));
    feature.append(picture(s.poster,(label(s)||'?')[0],'sleeve'),copy);
    playback.append(identity(s),progress(s));
    card.dataset.paused=String(!!s.paused);
    card.append(feature,playback,hit);
    card.onclick=()=>{rememberedLeft=wall.scrollLeft;selected=sessionId(s);draw(true);resetDetailTimer();back.focus({preventScroll:true});};
    return card;
  }
  function details(s){
    document.querySelector('#feature').replaceChildren(hero(s,true));
    const tracks=document.querySelector('#tracks');
    const rows=[
      ['Device',s.device,join([s.client,s.clientVersion])],
      ['Stream',join([s.container?.toUpperCase(),s.bitrate>0 && (s.bitrate/1e6).toLocaleString(undefined,{maximumFractionDigits:1})+' Mbps']),method(s)],
      ['Video',s.video,s.videoMode],['Audio',s.audio,s.audioMode]
    ];
    const top=tracks.dataset.item===String(s.itemId||s.title)?tracks.scrollTop:0;
    tracks.dataset.item=String(s.itemId||s.title);
    const story=el('section','','story');
    const badges=el('div','','scores');
    if(Number.isFinite(s.critic))badges.append(el('b','Critics '+s.critic+'%'));
    if(Number.isFinite(s.community))badges.append(el('b','★ '+s.community.toFixed(1)+' / 10'));
    if(s.genres?.length)badges.append(el('small',s.genres.slice(0,3).join(' · ')));
    if(badges.childNodes.length)story.append(badges);
    if(s.overview)story.append(el('p',s.overview));
    tracks.replaceChildren(...(story.childNodes.length?[story]:[]),...rows.filter(([,text,note])=>text||note).map(([name,text,note])=>{
      const row=el('div'); row.append(el('small',name,'key'),el('strong',text||note));
      if(text&&note)row.append(el('small',note,'route'));return row;
    }));
    tracks.scrollTop=top;
  }
  function close(){
    const id=selected; selected=undefined; draw(true);
    [...wall.querySelectorAll('.card')].find(c=>c.dataset.id===id)?.querySelector('.poster-hit')?.focus({preventScroll:true});
  }
  let advanceTimer, detailTimer, touchingWall=false;
  const arrows=document.querySelector('#wall-controls');
  // The carousel glides one card per step with its own eased animation, and loops: at
  // either end it moves the far card around first, so the next one always slides in from
  // the side it is heading to instead of rewinding past every card.
  const glideMs=700;
  let glide, firstId;
  const cardsOf=()=>[...wall.children].filter(node=>node.classList.contains('card'));
  function stopGlide(){
    if(!glide)return;
    cancelAnimationFrame(glide.frame);glide=undefined;
    wall.classList.remove('gliding');
  }
  function stepWall(direction){
    if(glide){const to=glide.to;stopGlide();wall.scrollLeft=to;}
    const cards=cardsOf();
    if(cards.length<2)return;
    const stride=cards[1].offsetLeft-cards[0].offsetLeft, max=wall.scrollWidth-wall.clientWidth;
    if(!(stride>0) || max<1)return;
    let from=wall.scrollLeft, index=Math.round(from/stride);
    wall.classList.add('gliding');
    if(direction>0 && (index+1)*stride>max+1){
      wall.append(cards[0]);index-=1;from-=stride;wall.scrollLeft=from;
    }else if(direction<0 && index<=0){
      wall.prepend(cards.at(-1));index+=1;from+=stride;wall.scrollLeft=from;
    }
    firstId=wall.firstElementChild?.dataset.id;
    const to=Math.max(0,Math.min(max,(index+direction)*stride));
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      wall.scrollLeft=to;wall.classList.remove('gliding');return;
    }
    const start=performance.now(), current={to};
    const frame=now=>{
      if(glide!==current)return;
      const t=Math.min(1,(now-start)/glideMs), eased=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
      wall.scrollLeft=from+(to-from)*eased;
      if(t<1)current.frame=requestAnimationFrame(frame);else stopGlide();
    };
    glide=current;current.frame=requestAnimationFrame(frame);
  }
  for(const button of arrows.querySelectorAll('button')){
    button.onclick=()=>{
      clearTimeout(advanceTimer);advanceTimer=undefined;
      stepWall(Number(button.dataset.step));syncAdvance();
    };
  }
  function syncAdvance(){
    arrows.hidden=wall.hidden||!wall.classList.contains('carousel');
    if(wall.hidden || !wall.classList.contains('carousel') || document.hidden || dialog.open || touchingWall){
      clearTimeout(advanceTimer);advanceTimer=undefined;return;
    }
    if(advanceTimer!==undefined)return;
    advanceTimer=setTimeout(()=>{
      advanceTimer=undefined;
      stepWall(1);
      syncAdvance();
    },5000);
  }
  function resetDetailTimer(){
    clearTimeout(detailTimer);
    if(selected && !document.hidden && !dialog.open)detailTimer=setTimeout(close,15000);
  }
  for(const event of ['wheel','keydown','touchstart'])wall.addEventListener(event,stopGlide,{passive:true});
  wall.addEventListener('pointerdown',()=>{stopGlide();touchingWall=true;syncAdvance();});
  function releaseWall(){if(touchingWall){touchingWall=false;syncAdvance();}}
  window.addEventListener('pointerup',releaseWall);
  window.addEventListener('pointercancel',releaseWall);
  for(const event of ['pointerdown','pointerup','touchmove','wheel','keydown','click']){
    expanded.addEventListener(event,resetDetailTimer,{passive:true});
  }
  document.addEventListener('visibilitychange',()=>{syncAdvance();resetDetailTimer();});
  back.onclick=close;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selected&&!dialog.open)close();});
  const update=document.querySelector('#update'), dialog=document.querySelector('#release');
  const notes=document.querySelector('#notes'), dismiss=document.querySelector('#dismiss');
  let displayed;
  // Links read as text: the frame opens no pages.
  const noteTags=new Set('p div span h1 h2 h3 h4 h5 h6 ul ol li strong b em i del s blockquote pre code br hr table thead tbody tr th td'.split(' '));
  function renderRelease(raw){
    const parsed=document.createElement('template');
    parsed.innerHTML=marked.parse(raw.replace(/^\uFEFF/,''),{gfm:true});
    function append(parent,node){
      if(node.nodeType===Node.TEXT_NODE){parent.append(node.textContent);return;}
      const tag=node.localName;
      if(!tag || ['script','style','template','svg','math','iframe','object'].includes(tag))return;
      if(tag==='img'){parent.append(node.getAttribute('alt')||'');return;}
      if(tag==='input' && node.getAttribute('type')==='checkbox'){parent.append(node.hasAttribute('checked')?'☑ ':'☐ ');return;}
      let dest=parent;
      if(noteTags.has(tag)||tag==='a'){
        dest=document.createElement(tag==='a'?'span':tag);
        if(tag==='ol' && /^-?\d+$/.test(node.getAttribute('start')))dest.start=Number(node.getAttribute('start'));
        parent.append(dest);
      }
      for(const child of node.childNodes)append(dest,child);
    }
    const result=document.createDocumentFragment();
    for(const node of parsed.content.childNodes)append(result,node);
    return result;
  }
  function renderNotes(){
    const info=value('info')||{}, release=info.release||{};
    document.querySelector('#release-title').textContent=release.version?'Version '+release.version:'Update available';
    const raw=release.notes?.trim()||'Release notes are unavailable for this update.';
    const key=JSON.stringify([release.version,raw]);
    if(key===displayed)return;
    try{notes.replaceChildren(renderRelease(raw));}catch{notes.textContent=raw;}
    displayed=key;notes.scrollTop=0;
  }
  update.onclick=()=>{renderNotes();dialog.showModal();syncAdvance();resetDetailTimer();dismiss.focus();};
  dismiss.onclick=()=>dialog.close();
  dialog.onclose=()=>{syncAdvance();resetDetailTimer();if(!update.hidden)update.focus({preventScroll:true});};
  const additions=document.querySelector('#additions'),strip=additions.querySelector('.ticker-track');
  let tickerKey;
  function ticker(recent){
    const titles=recent.map(r=>r.title).filter(Boolean);
    const key=JSON.stringify(titles);
    if(key===tickerKey)return;
    tickerKey=key; additions.hidden=!titles.length;
    const group=el('span','','ticker-group');
    for(const title of titles)group.append(el('span',title));
    strip.replaceChildren(group);
    if(titles.length>1){
      const duplicate=group.cloneNode(true);duplicate.setAttribute('aria-hidden','true');strip.append(duplicate);
    }
    strip.style.setProperty('--emby-crawl',Math.max(28,titles.join('').length*.62)+'s');
  }
  const weekly=document.querySelector('#weekly');
  let weeklyId, weeklyStamp, rotateAt=0;
  function showWeekly(advance=false){
    const {entries=[],source}=value('weekly')||{};
    weekly.hidden=!entries.length || !['Server history','Emby viewers'].includes(source);
    if(weekly.hidden)return;
    let index=Math.max(0,entries.findIndex(e=>e.id===weeklyId));
    if(advance)index=(index+1)%entries.length;
    const entry=entries[index];
    weeklyId=entry.id;
    const minutes=Math.floor(entry.seconds/60);
    const duration=minutes>=60?Math.floor(minutes/60)+'h '+minutes%60+'m':minutes?minutes+' min':'<1 min';
    const measure=source==='Emby viewers'?entry.viewers+' '+(entry.viewers===1?'viewer':'viewers'):duration+' watched';
    const stamp=JSON.stringify([entry.id,entry.title,entry.poster,measure,index,entries.length,source]);
    if(stamp===weeklyStamp)return;
    weeklyStamp=stamp;
    weekly.setAttribute('aria-label','Most watched, rank '+(index+1)+': '+entry.title+(entries.length>1?'. Tap for next title.':''));
    const copy=el('div','','rank-copy');
    copy.append(el('small',source==='Emby viewers'?'MOST VIEWERS · 7 DAYS':'MOST WATCHED · 7 DAYS'),el('strong',entry.title),el('small',measure+' · Emby'));
    const rank=el('span','#'+(index+1),'rank');
    weekly.replaceChildren(picture(entry.poster,'♫','week-art'),copy,rank);
  }
  weekly.onclick=()=>{showWeekly(true);rotateAt=Date.now()+15000;};
  function renderRail(info,playing){
    const active=playing.filter(s=>!s.paused), trans=active.filter(s=>/transcod/i.test(s.method));
    const total=active.reduce((n,s)=>n+(s.bitrate||0),0);
    const known=active.filter(s=>s.bitrate>0).length;
    document.querySelector('#rate').textContent=!value('sessions')||(!known&&active.length)?'—':
      (total/1e6).toLocaleString(undefined,{maximumFractionDigits:1})+(known<active.length?'+':'')+' Mbps';
    const modes=new Map();
    const labels={DirectPlay:'direct play',DirectStream:'direct stream',Remux:'remux',Transcode:'transcode'};
    for(const session of playing){
      const name=labels[session.method] || 'unclassified';
      modes.set(name,(modes.get(name)||0)+1);
    }
    const counts=[...modes].map(([name,count])=>count+' '+name);
    if(active.length<playing.length) counts.push((playing.length-active.length)+' paused');
    document.querySelector('#mix').textContent=join(counts);
    const rates=sample?.rates||[], max=Math.max(1,...rates.map(r=>r.value)),end=rates.at(-1)?.at;
    let path='', previous=0;
    for(const r of rates){
      if(!r.known){previous=0;continue;}
      path+=(previous&&r.at-previous<20000?'L':'M')+(180*(1-(end-r.at)/300000)).toFixed(1)+' '+(21-20*r.value/max).toFixed(1)+' ';
      previous=r.at;
    }
    document.querySelector('#trend path').setAttribute('d',path);
    const task=value('tasks')?.[0],event=showUsers()?value('event')?.[0]:undefined;
    const work=document.querySelector('#work');
    work.replaceChildren(el('small',task?'Running task':trans.length?'Transcoding':event?'Last event':'Server activity'),
      el('b',task?join([task.name,Number.isFinite(task.progress)&&Math.round(task.progress)+'%']):trans.length?label(trans[0]):event?.name||'No recent activity'));
    update.hidden=!info.HasUpdateAvailable;
    update.textContent=info.release?.version?'Update · '+info.release.version+' ›':'Update available ›';
    if(dialog.open){if(update.hidden)dialog.close();else renderNotes();}
  }
  // The connection's name, else the name Emby reports, else the address's host.
  function serverName(){return D?.displayName(value('info')?.ServerName)||value('info')?.ServerName||'your server'}
  // Every draw ends by painting the backdrops again; each one repaints only when its size moved.
  function draw(force=false){render(force);paintBackdrops();}
  function render(force){
    const stale=sample && Date.now()-sample.at>25000;
    const next=[selected,sample?.at,stale,stopped].join('|');
    if(!force && signature===next)return;
    signature=next;
    const sessions=value('sessions')||[], playing=sessions.filter(s=>s.title), idle=sessions.filter(s=>!s.title);
    const info=value('info')||{}, counts=value('counts')||{};
    renderRail(info,playing);showWeekly();ticker(value('recent')||[]);
    const current=playing.find(s=>sessionId(s)===selected);
    const errors=Object.entries(sample?.sections||{}).filter(([,s])=>s.error);
    const read=Object.values(sample?.sections||{}).some(s=>'value' in s);
    status.textContent=!sample||(!read&&!errors.length)?'Connecting':errors.length?errors[0][0]+' · '+errors[0][1].error:stale?'Last reading':'Live';
    status.dataset.live=String(read&&!stale&&!errors.length);
    retryButton.hidden=!errors.length;
    if(gate(errors,read)){retryButton.hidden=true;return;}
    document.querySelector('#summary').textContent=playing.length?playing.length+' '+(playing.length===1?'stream':'streams'):'';
    document.querySelector('#host').textContent=join([serverName(),info.Version,info.HasPendingRestart&&'Restart pending']);
    document.title='Emby · '+serverName();
    document.querySelector('#viewers').textContent=idle.length&&showUsers()?'Recently connected  ·  '+[...new Set(idle.map(s=>s.user))].join(', '):'';
    document.querySelector('#library').textContent=join(Object.entries({MovieCount:'movies',SeriesCount:'series',EpisodeCount:'episodes',SongCount:'tracks'}).filter(([key])=>counts[key]>0).map(([key,name])=>counts[key].toLocaleString()+' '+name));
    if(current){
      expanded.hidden=false;wall.hidden=true;syncAdvance();details(current);return;
    }
    const restoring=wall.hidden;
    selected=undefined;expanded.hidden=true;wall.hidden=false;
    clearTimeout(detailTimer);
    const focusId=document.activeElement?.dataset.id;
    wall.classList.toggle('idle',!playing.length);
    measure(playing.length);
    if(playing.length){
      const old=new Map([...wall.querySelectorAll('.card')].map(card=>[card.dataset.id,card]));
      for(const node of [...wall.children])if(!node.classList.contains('card'))node.remove();
      // Keep the carousel's loop position: the card that leads the wall stays first.
      const lead=layout?.carousel?Math.max(0,playing.findIndex(s=>sessionId(s)===firstId)):0;
      if(!lead)firstId=undefined;
      [...playing.slice(lead),...playing.slice(0,lead)].forEach((s,index)=>{
        const id=sessionId(s), card=old.get(id), stamp=JSON.stringify([s,showUsers()]);
        let next=card;
        if(!card || card.sessionStamp!==stamp){
          next=posterCard(s);next.sessionStamp=stamp;
          if(card){
            card.dataset.paused=next.dataset.paused;still(card,s.backdrop);
            card.replaceChildren(...Array.from(next.children));card.sessionStamp=stamp;next=card;
          }
        }
        if(wall.children[index]!==next)wall.insertBefore(next,wall.children[index]||null);
        old.delete(id);
      });
      for(const card of old.values())card.remove();
    }else wall.replaceChildren(hero(value('recent')?.[0],false));
    if(restoring)wall.scrollLeft=rememberedLeft;
    syncAdvance();
    if(focusId)[...wall.children].find(c=>c.dataset.id===focusId)?.querySelector('.poster-hit')?.focus({preventScroll:true});
  }
  // The SDK sets --px-scale; the composition follows the frame's reference-canvas size
  // and how many cards are playing.
  const root=document.documentElement, M=globalThis.embyModel;
  let shown=0, layout;
  function measure(count=shown){
    shown=count;
    const scale=Number.parseFloat(getComputedStyle(root).getPropertyValue('--px-scale'))||1;
    const next=M.layoutFor(innerWidth/scale,innerHeight/scale,count);
    if(layout && next.mode===layout.mode && next.columns===layout.columns && next.carousel===layout.carousel)return false;
    layout=next;
    root.dataset.layout=next.mode;
    wall.style.setProperty('--emby-sessions',next.columns);
    wall.classList.toggle('carousel',next.carousel);
    return true;
  }
  // ---- Backdrops ----
  // The page glow sits behind the breathing status dot and the endlessly scrolling ticker; the
  // card scrim and the playback bar slide with the carousel and sit under the playing label's
  // glow; the rail and the week's ranking sit under the ranking's entrance. Inside Dashledge a
  // CSS gradient there is painted again with everything that moves over it, slowly enough to
  // stall the view, so these gradients are painted here once into pictures the stylesheet lays
  // under them (--emby-art-*), from the --emby-* stops the stylesheet declares. The ticker's edge
  // fades are pictures of the page at the fade's place, laid over the ticker's still frame, not a
  // mask on the moving strip. Each picture is painted again only when its size, its place or the
  // colours change.
  let palette;
  const painted={};
  function rgba(token){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const ctx=canvas.getContext('2d');
    if(!ctx)return null;
    ctx.fillStyle=getComputedStyle(root).getPropertyValue(token).trim()||'transparent';
    ctx.fillRect(0,0,1,1);
    const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
    return {r,g,b,a:a/255};
  }
  const tone=({r,g,b,a},alpha=a)=>'rgba('+r+','+g+','+b+','+alpha+')';
  function colours(){
    if(palette)return palette;
    const names=['page','glow','scrim','playback-from','playback-to','rail-from','rail-to','weekly-from','weekly-to','sleeve-from','sleeve-to'];
    const read=names.map(name=>rgba('--emby-'+name));
    if(read.some(c=>!c))return null;
    palette=Object.fromEntries(names.map((name,i)=>[name,read[i]]));
    palette.key=read.map(c=>tone(c)).join(' ');
    return palette;
  }
  // CSS's `radial-gradient(ellipse at X Y, colour, transparent STOP)`: farthest-corner, with the
  // aspect ratio closest-side would give.
  function ellipse(ctx,w,h,fx,fy,colour,stop){
    const cx=fx*w, cy=fy*h;
    const sideX=Math.min(Math.abs(cx),Math.abs(w-cx)), sideY=Math.min(Math.abs(cy),Math.abs(h-cy));
    const k=sideX>0&&sideY>0?sideX/sideY:1;
    let far=-1, radius=0;
    for(const [x,y] of [[0,0],[w,0],[0,h],[w,h]]){
      const d=Math.hypot(x-cx,y-cy);
      if(d>far){far=d;radius=Math.hypot((x-cx)/k,y-cy);}
    }
    ctx.save();ctx.translate(cx,cy);ctx.scale(k,1);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,radius);
    gradient.addColorStop(0,tone(colour));gradient.addColorStop(stop,tone(colour,0));
    ctx.fillStyle=gradient;ctx.fillRect(-cx/k,-cy,w/k,h);
    ctx.restore();
  }
  // CSS's `linear-gradient(DEGdeg, …)`.
  function linear(ctx,w,h,degrees,stops){
    const angle=degrees*Math.PI/180, dx=Math.sin(angle), dy=-Math.cos(angle);
    const half=(Math.abs(w*dx)+Math.abs(h*dy))/2;
    const gradient=ctx.createLinearGradient(w/2-dx*half,h/2-dy*half,w/2+dx*half,h/2+dy*half);
    for(const [at,colour,alpha] of stops)gradient.addColorStop(at,tone(colour,alpha));
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
  }
  // The page as the old widget drew it: radial-gradient(ellipse at 4% -30%, glow, transparent 60%)
  // over the page colour, for a page pw × ph, from its point (x, y) on.
  function page(ctx,c,scale,pw,ph,x=0,y=0){
    ctx.save();ctx.scale(scale,scale);ctx.translate(-x,-y);
    ctx.fillStyle=tone(c.page);ctx.fillRect(0,0,pw,ph);
    ellipse(ctx,pw,ph,.04,-.3,c.glow,.6);
    ctx.restore();
  }
  // A picture width × height CSS pixels, at most 640 pixels across: a smooth gradient loses nothing
  // at a lower resolution; the browser stretches it back. Returns its URL, or nothing when the
  // same picture is already up.
  function backdrop(name,width,height,key,paint,most=640){
    if(!(width>0 && height>0))return;
    const shrink=Math.min(1,most/Math.max(width,height));
    const w=Math.max(1,Math.round(width*shrink)), h=Math.max(1,Math.round(height*shrink));
    const stamp=w+'x'+h+'|'+key;
    if(painted[name]===stamp)return;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    paint(ctx,w,h,w/width);
    painted[name]=stamp;
    return 'url('+canvas.toDataURL('image/png')+')';
  }
  const rectOf=node=>node&&node.getClientRects().length?node.getBoundingClientRect():null;
  function paintBackdrops(){
    const c=colours();
    if(!c)return;
    let url;
    const body=rectOf(document.body), card=rectOf(wall.querySelector('.card')), bar=rectOf(wall.querySelector('.card .playback'));
    const rail=rectOf(document.querySelector('#rail')), rank=rectOf(weekly), frame=document.querySelector('.ticker-frame');
    if(body&&(url=backdrop('page',body.width,body.height,c.key,(ctx,w,h,scale)=>page(ctx,c,scale,body.width,body.height))))root.style.setProperty('--emby-art-page',url);
    if(card&&(url=backdrop('scrim',card.width,card.height,c.key,(ctx,w,h)=>linear(ctx,w,h,95,[[0,c.scrim,.19],[.49,c.scrim,.62],[1,c.scrim,.88]]))))root.style.setProperty('--emby-art-scrim',url);
    if(bar&&(url=backdrop('playback',bar.width,bar.height,c.key,(ctx,w,h)=>linear(ctx,w,h,90,[[0,c['playback-from']],[1,c['playback-to']]]))))root.style.setProperty('--emby-art-playback',url);
    if(rail&&(url=backdrop('rail',rail.width,rail.height,c.key,(ctx,w,h)=>linear(ctx,w,h,160,[[0,c['rail-from']],[1,c['rail-to']]]))))root.style.setProperty('--emby-art-rail',url);
    if(rank&&(url=backdrop('weekly',rank.width,rank.height,c.key,(ctx,w,h)=>linear(ctx,w,h,110,[[0,c['weekly-from']],[1,c['weekly-to']]]))))root.style.setProperty('--emby-art-weekly',url);
    // Every avatar is a circle, so one square picture serves them all.
    if((url=backdrop('avatar',64,64,c.key,(ctx,w,h)=>linear(ctx,w,h,150,[[0,c['sleeve-from']],[1,c['sleeve-to']]]))))root.style.setProperty('--emby-art-avatar',url);
    const edge=rectOf(frame);
    if(!body || !edge)return;
    const em=Number.parseFloat(getComputedStyle(frame).fontSize)||16;
    const fade=(name,x,width,opaqueAt)=>{
      const y=edge.top-body.top, key=c.key+'|'+[x,y,width,edge.height,body.width,body.height].map(Math.round).join(',');
      return backdrop(name,width,edge.height,key,(ctx,w,h,scale)=>{
        page(ctx,c,scale,body.width,body.height,x,y);
        ctx.globalCompositeOperation='destination-in';
        linear(ctx,w,h,90,[[0,c.page,opaqueAt?0:1],[1,c.page,opaqueAt?1:0]]);
      },64);
    };
    if((url=fade('fade-start',edge.left-body.left,.5*em,0)))root.style.setProperty('--emby-art-fade-start',url);
    if((url=fade('fade-end',edge.right-body.left-.7*em,.7*em,1)))root.style.setProperty('--emby-art-fade-end',url);
  }
  let resizeTimer;
  new ResizeObserver(()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{if(measure()){stopGlide();syncAdvance();}paintBackdrops();},60);
  }).observe(root);
  // Whole-widget states: no server chosen, or nothing read yet because Emby refused the key
  // or didn't answer. With data on screen, failures show in the header with Retry instead.
  const gateBox=document.querySelector('#gate'), layoutBox=document.querySelector('#layout'), footerBox=document.querySelector('footer');
  const retryButton=document.querySelector('#retry');
  let stopped='';
  function gate(errors,read){
    let text='', fix=false, retry=true;
    if(sample&&!sample.connected){text='Choose an Emby server for this widget.';fix=true;retry=false;}
    else if(stopped)text=stopped;
    else if(!read&&errors.length){
      const auth=errors.find(([,s])=>s.kind==='auth');
      text=auth?'Emby refused the API key. Check it in the connection, or make a new one under Advanced → API Keys.':
        errors.some(([,s])=>s.kind==='format')?'The address answered, but not as Emby. Check that it ends in /emby/.':
        'Emby didn’t answer at '+serverName()+'. Check that the server is on and the address is right.';
      fix=!!auth||errors.some(([,s])=>s.kind==='format');
    }
    gateBox.hidden=!text;layoutBox.hidden=!!text;footerBox.hidden=!!text;
    if(!text)return false;
    gateBox.className=sample&&!sample.connected?'dl-empty':'dl-error';
    document.querySelector('#gate-text').textContent=text;
    document.querySelector('#gate-retry').hidden=!retry;
    const fixButton=document.querySelector('#gate-fix');
    fixButton.hidden=!fix;fixButton.textContent=sample&&!sample.connected?'Choose a server':'Check connection';
    return true;
  }
  async function retryNow(){
    stopped='';
    try{await D.command('refresh',{});}catch(error){stopped=String(error?.message||error);}
    draw(true);
  }
  retryButton.onclick=retryNow;
  document.querySelector('#gate-retry').onclick=retryNow;
  document.querySelector('#gate-fix').onclick=()=>D?.settings.open();
  D?.onData(reply=>{
    if(reply?.error&&!reply.data){stopped=String(reply.error);draw(true);return;}
    if(reply?.data){stopped='';sample=reply.data;draw();}
  });
  D?.subscribe(()=>{palette=undefined;if(sample)draw(true);else paintBackdrops();});
  // Every 5 seconds: rotate the week's ranking and notice when readings stop coming.
  function refresh(){
    if(document.hidden)return;
    if(!dialog.open && !selected && Date.now()>=rotateAt && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      showWeekly(rotateAt!==0);rotateAt=Date.now()+10000;
    }
    draw();
  }
  refresh();setInterval(refresh,5000);document.addEventListener('visibilitychange',refresh);
})();
