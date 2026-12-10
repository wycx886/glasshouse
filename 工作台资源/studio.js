/* A read-only index of the house model. Unit selections live in the URL. */
(() => {
  'use strict';
  const data=window.STUDIO_DATA;
  const $=s=>document.querySelector(s);
  const all=s=>Array.from(document.querySelectorAll(s));
  const rooms=new Map(data.rooms.map(r=>[r.id,r]));
  const units=new Map(data.assets.map(a=>[a.id,a]));
  const floors=new Map(data.floors.map(f=>[f.id,f]));
  const floorOrder=['2F','1F','B1','B2'];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const glyph=(name='i-out')=>'<svg class="icon" aria-hidden="true"><use href="#'+name+'"/></svg>';
  const act=(op,label,kind='secondary-btn',key='')=>'<button type="button" class="'+kind+'" data-op="'+op+'" data-key="'+esc(key)+'">'+label+'</button>';
  const unitCategory=a=>a.category || (a.id==='lift'?'设备':'图示物品');
  const contextLabel=id=>{const r=rooms.get(id);return r?floors.get(r.floor).name+' · '+r.name:'';};
  const inRoom=r=>(r.units || data.assets.filter(a=>a.sourceRoom===r.id||(a.extraRoomIds||[]).includes(r.id)).map(a=>a.id)).map(id=>units.get(id)).filter(Boolean);
  const inFloor=id=>data.rooms.filter(r=>r.floor===id);
  const where=a=>[a.sourceRoom,...(a.extraRoomIds||[])].map(id=>rooms.get(id)).filter(Boolean);
  const note=(label,value)=>'<div class="detail-row"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
  const smallTitle=(label,n='')=>'<div class="panel-section-title"><h3>'+esc(label)+'</h3><span>'+esc(n)+'</span></div>';
  const panel=(over,title,description='')=>'<div class="inspector-head"><div class="section-kicker">'+esc(over)+'</div><h2 class="panel-title">'+esc(title)+'</h2>'+(description?'<p class="panel-sub">'+esc(description)+'</p>':'')+'</div>';
  const roomByCode=new Map(data.rooms.map(r=>[r.code,r]));
  const unitByCode=new Map(data.assets.map(a=>[a.code,a]));
  const ui={tab:'studio',mode:'house',floor:'1F',roomId:null,unitId:null,selectedId:null,view:'orbit',labels:true,layout:true,planned:true,showShaft:false,filter:'all',query:''};
  const em=s=>'<span class="unit-code">'+esc(s)+'</span>';
  const row=(op,id,name,meta,head='i-room')=>'<button type="button" class="item-row" data-op="'+op+'" data-key="'+esc(id)+'"><span class="row-symbol">'+glyph(head)+'</span><span class="row-text"><strong>'+esc(name)+'</strong><small>'+esc(meta)+'</small></span>'+glyph('i-arrow')+'</button>';
  function reference(o,isRoom,locationRoom){
    const locationText=isRoom?floors.get(o.floor).name:contextLabel(locationRoom?.id||o.sourceRoom);
    const text=[o.code,locationText,o.name].filter(Boolean).join(' · ');
    return '<div class="reference-box"><span>沟通编号 <code>'+esc(o.code)+'</code></span>'+act('copy','复制标记','text-btn',text)+'</div>';
  }
  const viewport=window.createStudioViewport($('#viewport'),{
    onPickRoom:id=>goRoom(id), onPickFloor:id=>go('floor/'+id),
    onPickUnit:id=>locate(id,ui.roomId)
  });
  const toast=$('#toast'),dialog=$('#dialog');
  function notify(text){clearTimeout(notify.timer);toast.hidden=false;toast.classList.add('is-visible');toast.textContent=text;notify.timer=setTimeout(()=>{toast.hidden=true;toast.textContent='';toast.classList.remove('is-visible');},2600);}
  async function copyRef(text){
    let ok=false;
    try{await navigator.clipboard.writeText(text);ok=true;}catch{}
    if(!ok){
      const helper=document.createElement('textarea');helper.value=text;helper.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(helper);helper.select();
      try{ok=document.execCommand('copy');}catch{}helper.remove();
    }
    if(ok){notify('已复制 '+text);return;}
    $('#dialog-body').innerHTML='<div class="dialog-head"><h2>沟通标记</h2>'+act('close-dialog','关闭','text-btn')+'</div><input id="copy-field" readonly aria-label="可复制的标记" value="'+esc(text)+'">';
    dialog.classList.remove('is-wide');dialog.setAttribute('aria-label','复制沟通标记');dialog.showModal();$('#copy-field').select();
  }
  function go(path){
    if(dialog.open)dialog.close();
    if(location.hash!=='#'+path)history.pushState(null,'','#'+path);
    readRoute();
  }
  const goRoom=id=>{const room=rooms.get(id);if(room)go('room/'+encodeURIComponent(room.code));};
  function locate(id,preferred){
    const a=units.get(id);if(!a)return;
    const locations=where(a);
    const region=locations.find(r=>r.id===preferred)||rooms.get(a.sourceRoom);
    if(region)go('room/'+encodeURIComponent(region.code)+'/'+encodeURIComponent(a.code));
    else go('unit/'+encodeURIComponent(a.code));
  }
  function readRoute(){
    const prevTab=ui.tab,prevScene=ui.mode+'|'+ui.roomId+'|'+ui.unitId;
    let parts=[];try{parts=location.hash.slice(1).split('/').map(decodeURIComponent);}catch{}
    const [area,token,selectedToken]=parts;
    const id=(area==='room'?roomByCode.get(token):unitByCode.get(token))?.id||token;
    const selection=unitByCode.get(selectedToken)?.id||selectedToken;
    Object.assign(ui,{tab:'studio',mode:'house',roomId:null,unitId:null,selectedId:null});
    if(area==='rooms'||area==='objects')ui.tab=area;
    else if(area==='floor'&&floors.has(id)){ui.mode='floor';ui.floor=id;}
    else if(area==='room'&&rooms.has(id)){const r=rooms.get(id);ui.mode='room';ui.roomId=id;ui.floor=r.floor;if(inRoom(r).some(o=>o.id===selection))ui.selectedId=selection;}
    else if((area==='object'||area==='unit')&&units.has(id)){ui.mode='asset';ui.unitId=id;ui.floor=rooms.get(units.get(id).sourceRoom)?.floor||'1F';}
    if(ui.tab!==prevTab){ui.filter='all';ui.query='';}
    if(ui.tab!==prevTab||(ui.tab==='studio'&&prevScene!==ui.mode+'|'+ui.roomId+'|'+ui.unitId))window.scrollTo({top:0,behavior:'instant'});
    render();
  }
  const fixedHeight=z=>(z>0?'+':'')+z.toFixed(2)+' m';
  function inspectFloor(){
    const f=floors.get(ui.floor),rs=inFloor(f.id);
    return panel('楼层 / '+f.id,f.name,'楼面 '+fixedHeight(f.z)+' · 总层高 '+f.height.toFixed(2)+' m')+
      smallTitle('空间索引',rs.length)+'<div class="item-list room-list">'+rs.map(r=>row('room',r.id,r.name,r.code+(r.planned?' · 拟建':''))).join('')+'</div>';
  }
  function inspectRoom(r){
    const list=inRoom(r);
    return panel(floors.get(r.floor).name+' / '+r.floor,r.name,(r.planned?'拟建 · ':'')+(r.description||''))+reference(r,true)+
      (r.plan_name?note('原图名称',r.plan_name):'')+
      (list.length?smallTitle('关联构件与物品',list.length)+'<div class="item-list">'+list.map(a=>row('locate',a.id,a.name,a.code+' · '+unitCategory(a),'i-object')).join('')+'</div>':'')+
      '<div class="panel-footer-tools">'+act('floor','返回'+esc(floors.get(r.floor).name),'text-btn',r.floor)+'</div>';
  }
  function inspectUnit(a,local){
    const r=local||rooms.get(a.sourceRoom);
    const locations=where(a);
    const size=a.size.map(v=>Number(v).toFixed(2));
    const dims=a.id==='lift'?note('厂家井道宽 × 深',size.slice(0,2).join(' × ')+' m'):note('模型宽 × 深 × 高',size.join(' × ')+' m');
    return panel(unitCategory(a)+' / '+(a.status||'模型标记'),a.name,a.description)+reference(a,false,r)+
      note('所在位置',a.id==='lift'?'B2 / B1 / 1F / 2F':contextLabel(a.sourceRoom))+dims+
      '<div class="action-row">'+(local?act('object','单独看此单元 '+glyph('i-out'),'secondary-btn',a.id):
        act('locate','在原位查看 '+glyph('i-out'),'secondary-btn',a.id))+'</div>'+
      (a.id==='lift'&&local?.name==='电梯'?'<button type="button" class="secondary-btn" data-op="shaft-context" aria-pressed="'+ui.showShaft+'">'+(ui.showShaft?'隐藏原井壁':'显示原井壁')+'</button>':'')+
      (a.hallImages?'<button type="button" class="text-btn" data-op="hall" data-key="0">'+glyph('i-photo')+'看一楼梯厅效果图</button>':'')+
      (a.preview?'<a class="text-btn" href="'+esc(a.preview)+'">电梯专项预览 '+glyph('i-out')+'</a>':'')+
      (a.alternatives||[]).map(([name,href])=>'<a class="text-btn" href="'+esc(href)+'">备选 · '+esc(name)+' '+glyph('i-out')+'</a>').join('')+
      (locations.length>1?smallTitle('关联空间')+'<div class="item-list">'+locations.map(space=>row('unit-location',space.id,contextLabel(space.id),space.code)).join('')+'</div>':'')+
      '<div class="panel-footer-tools">'+act('room','查看'+esc(r.name),'text-btn',r.id)+'</div>';
  }
  function unitCard(a){
    return '<article class="library-card"><button type="button" class="card-main" data-op="locate" data-key="'+esc(a.id)+'"><div class="card-media"><img src="'+esc(a.image)+'" alt="" loading="lazy"></div><div class="card-body"><span class="card-meta">'+esc(unitCategory(a))+' · '+em(a.code)+'</span><strong class="card-name">'+esc(a.name)+'</strong><span class="card-sub">'+esc(a.id==='lift'?'四层共用':contextLabel(a.sourceRoom))+'</span></div></button></article>';
  }
  function roomCard(r){
    return '<article class="library-card room-card"><button type="button" class="card-main" data-op="room" data-key="'+esc(r.id)+'"><div class="card-media"><img src="'+esc(r.image)+'" alt="" loading="lazy"><span class="room-floor-mark">'+esc(r.floor)+'</span></div><div class="card-body"><span class="card-meta">'+esc(floors.get(r.floor).name)+' · '+em(r.code)+'</span><strong class="card-name">'+esc(r.name)+'</strong>'+(r.planned?'<span class="card-sub">拟建</span>':'')+'</div></button></article>';
  }
  function renderModel(){
    const r=rooms.get(ui.roomId),a=units.get(ui.unitId),active=units.get(ui.selectedId),f=floors.get(ui.floor);
    const houseTitle=ui.view==='plan'?'整屋俯视剖面':'整屋轴测';
    $('#stage-title').textContent=ui.mode==='house'?houseTitle:ui.mode==='floor'?f.name:ui.mode==='room'?r.name:a.name;
    $('#stage-caption').textContent=ui.mode==='house'?'四层分解 · 一楼楼面 ±0.00 m':ui.mode==='floor'?f.id+' · 楼面 '+fixedHeight(f.z):ui.mode==='room'?(active?active.code+' · '+active.name+' · 原位':r.code+' · '+f.name):a.code+' · 单体查看';
    // Floors read like a building section: level marker, floor, finished-floor elevation.
    const level=z=>(z>0?'+':z<0?'−':'±')+Math.abs(z).toFixed(2);
    $('#floor-tabs').innerHTML=floorOrder.map(id=>{const fl=floors.get(id);return '<button type="button" data-op="floor" data-key="'+id+'" class="level'+(fl.z===0?' is-datum':'')+'" aria-pressed="'+(['floor','room'].includes(ui.mode)&&ui.floor===id)+'" aria-label="'+esc(fl.name+'，楼面 '+level(fl.z)+' 米')+'"><span class="level-mark" aria-hidden="true"></span><span class="level-id">'+id+'</span><span class="level-name">'+esc(fl.name)+'</span><span class="level-z">'+level(fl.z)+'</span></button>';}).join('');
    $('[data-action=all]').setAttribute('aria-pressed',String(ui.mode==='house'));
    const planButton=$('[data-action=plan]');
    const planLabel=ui.mode==='asset'?'俯视':'俯视剖面';
    planButton.querySelector('span').textContent=planLabel;
    planButton.title=ui.view==='plan'?'返回轴测':planLabel;
    planButton.setAttribute('aria-pressed',String(ui.view==='plan'));
    for(const key of ['layout','planned']){const b=$('[data-action='+key+']');b.setAttribute('aria-pressed',String(ui[key]));b.disabled=ui.mode==='asset';}
    const labelBtn=$('[data-action=labels]');labelBtn.setAttribute('aria-pressed',String(ui.labels));labelBtn.disabled=ui.mode==='asset';
    $('.model-stage').classList.toggle('lift-material-view',a?.id==='lift'||active?.id==='lift');
    viewport.setScene({mode:ui.mode,floor:ui.floor,room:r||null,asset:a||null,selectedId:ui.selectedId,rooms:data.rooms,assets:data.assets,meshes:data.meshes,showLabels:ui.labels,showShaft:ui.showShaft,showLayout:ui.layout,showPlanned:ui.planned,view:ui.view});
    const inspector=$('#inspector');
    inspector.hidden=ui.mode==='house';
    inspector.innerHTML=inspector.hidden?'':ui.mode==='floor'?inspectFloor():ui.mode==='asset'?inspectUnit(a,null):active?inspectUnit(active,r):inspectRoom(r);
  }
  function findText(o,isRoom){
    return [o.name,o.code,o.plan_name,o.id,isRoom?floors.get(o.floor)?.name:where(o).map(r=>contextLabel(r.id)).join(' '),isRoom?'空间':unitCategory(o)].filter(Boolean).join(' ').toLowerCase();
  }
  function matches(o,isRoom,s){const text=findText(o,isRoom);return s.toLowerCase().trim().split(/\s+/).every(term=>text.includes(term));}
  function renderLibrary(){
    const isRoom=ui.tab==='rooms',entries=isRoom?[...rooms.values()].sort((a,b)=>floorOrder.indexOf(a.floor)-floorOrder.indexOf(b.floor)):data.assets;
    const filters=isRoom?[['all','全部楼层'],...floorOrder.map(id=>[id,floors.get(id).name])]:[['all','全部'],...['设备','构件','图示物品'].filter(cat=>entries.some(a=>unitCategory(a)===cat)).map(c=>[c,c])];
    $('#lib-title').textContent=isRoom?'全部空间':'索引目录';
    const search=$('#lib-search');search.placeholder=isRoom?'搜索空间、楼层或编号':'搜索名称、位置或编号';search.setAttribute('aria-label',search.placeholder);if(search.value!==ui.query)search.value=ui.query;
    $('#library-filters').innerHTML=filters.map(([k,l])=>'<button type="button" class="filter-chip" data-op="filter" data-key="'+esc(k)+'" aria-pressed="'+(ui.filter===k)+'">'+esc(l)+'</button>').join('');
    const shown=entries.filter(o=>(ui.filter==='all'||ui.filter===(isRoom?o.floor:unitCategory(o)))&&matches(o,isRoom,ui.query));
    $('#library-grid').innerHTML=shown.length?shown.map(o=>isRoom?roomCard(o):unitCard(o)).join(''):'<div class="empty-state">没有找到匹配的单元。'+act('clear','清除筛选','text-btn')+'</div>';
    if($('#lib-count'))$('#lib-count').textContent=shown.length+' 项';
  }
  function render(){
    const studio=ui.tab==='studio',name=studio?'全屋模型':ui.tab==='rooms'?'空间索引':'构件与物品';
    $('#workspace').classList.toggle('house-overview',studio && ui.mode==='house');
    $('#workspace').classList.toggle('stage-fill',studio && ui.mode!=='house');
    $('#studio-page').hidden=!studio;$('#library-page').hidden=studio;
    all('[data-tab]').forEach(el=>{const active=el.dataset.tab===ui.tab;el.classList.toggle('is-active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
    $('#page-title').textContent=name;$('#context-path').textContent=studio?'全屋总览':name;
    if(studio)renderModel();else renderLibrary();
  }
  function searchAll(query){
    const groups=[['空间',data.rooms,true],['构件与物品',data.assets,false]];
    let count=0;
    const html=groups.map(([title,entries,isRoom])=>{
      const filtered=entries.filter(o=>matches(o,isRoom,query));count+=filtered.length;
      return filtered.length?smallTitle(title,filtered.length)+filtered.map(o=>row(isRoom?'room':'locate',o.id,o.name,o.code+' · '+(isRoom?floors.get(o.floor).name:contextLabel(o.sourceRoom)),isRoom?'i-room':'i-object')).join(''):'';
    }).join('');
    $('#search-results').innerHTML=count?html:'<p class="empty-state">没有找到相关名称或编号。</p>';
  }
  // Hall renders open in the page's own dialog, one tab per camera.
  function openHall(index){
    const shots=units.get('lift')?.hallImages||[];const shot=shots[index];if(!shot)return;
    $('#dialog-body').innerHTML='<div class="dialog-head"><h2>一楼梯厅效果图</h2>'+act('close-dialog','关闭','text-btn')+'</div>'+
      '<div class="hall-tabs" role="group" aria-label="切换效果图">'+shots.map(([label],i)=>'<button type="button" class="filter-chip" data-op="hall" data-key="'+i+'" aria-pressed="'+(i===index)+'">'+esc(label)+'</button>').join('')+'</div>'+
      '<figure class="hall-figure"><img src="'+esc(shot[1])+'" alt="'+esc('一楼梯厅 · '+shot[0])+'"><figcaption>'+esc(shot[2])+'</figcaption></figure>';
    dialog.classList.add('is-wide');dialog.setAttribute('aria-label','一楼梯厅效果图');if(!dialog.open)dialog.showModal();
  }
  function openFind(){
    dialog.classList.remove('is-wide');const body=$('#dialog-body');body.innerHTML='<div class="dialog-head"><h2>查找单元</h2>'+act('close-dialog','关闭','text-btn')+'</div><label class="search-box">'+glyph('i-search')+'<input type="search" id="finder" placeholder="输入名称、楼层或沟通编号" aria-label="查找名称或沟通编号"></label><div id="search-results" class="finder-results"></div>';dialog.setAttribute('aria-label','查找单元');dialog.showModal();searchAll('');$('#finder').focus();
  }
  document.addEventListener('click',e=>{
    const t=e.target.closest('button');if(!t)return;
    if(t.dataset.tab)return go(t.dataset.tab);
    const key=t.dataset.key;
    switch(t.dataset.op||t.dataset.action){
      case 'floor':return go('floor/'+key);
      case 'all':return go('studio');
      case 'room':return goRoom(key);
      case 'locate':return locate(key,ui.roomId);
      case 'object':return go('unit/'+encodeURIComponent(units.get(key).code));
      case 'unit-location':return locate(ui.unitId||ui.selectedId,key);
      case 'shaft-context':ui.showShaft=!ui.showShaft;return renderModel();
      case 'copy':return copyRef(key);
      case 'filter':ui.filter=key;return renderLibrary();
      case 'clear':ui.query='';ui.filter='all';return renderLibrary();
      case 'find':return openFind();
      case 'close-dialog':return dialog.close();
      case 'zoom-in':return viewport.zoom(1.2);
      case 'zoom-out':return viewport.zoom(1/1.2);
      case 'reset':return viewport.reset();
      case 'labels':ui.labels=!ui.labels;return renderModel();
      case 'plan':ui.view=ui.view==='plan'?'orbit':'plan';return renderModel();
      case 'layout':ui.layout=!ui.layout;notify(ui.layout?'已显示家具与设计方案布置':'已隐藏家具与设计方案布置');return renderModel();
      case 'planned':ui.planned=!ui.planned;notify(ui.planned?'已显示拟建部分':'已隐藏拟建部分');return renderModel();
      case 'hall':return openHall(Number(key)||0);
    }
  });
  document.addEventListener('input',e=>{if(e.target.id==='finder')searchAll(e.target.value);if(e.target.id==='lib-search'){ui.query=e.target.value;renderLibrary();}});
  window.addEventListener('hashchange',readRoute);readRoute();
})();
