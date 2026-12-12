/* Local orthographic model viewer. Coordinates throughout are [plan X, elevation, plan Y]. */
(() => {
  'use strict';
  const LEVELS = ['B2', 'B1', '1F', '2F'];
  const DEFAULT_ELEVATIONS = { B2: -6.2, B1: -3.1, '1F': 0, '2F': 3.1 };
  const PALETTE = {
    wall: [223, 217, 198], whitewash: [240, 234, 216], planned: [214, 201, 174],
    slab: [186, 182, 155], core: [173, 176, 155], stair: [188, 176, 151],
    layout: [182, 161, 133], frame: [90, 98, 85], metal: [132, 143, 132],
    glass: [161, 197, 185], gravel: [170, 163, 135], stone: [163, 163, 141],
    paving: [209, 196, 168], yard: [191, 195, 159], gatecap: [96, 105, 92],
    gateblack: [80, 84, 74], gateleaf: [146, 103, 84], gatered: [160, 110, 88]
  };
  // The v20 export carries Blender's finish swatches, including in isolated units.
  const finishes = new Map([
    ['190,142,88',1], ['62,48,41',2], ['238,236,230',3], ['201,184,160',4],
    ['224,214,198',5], ['226,221,210',5], ['84,88,92',5], ['168,156,138',5],
    ['178,142,86',6], ['240,230,208',7], ['255,222,166',7], ['238,110,40',8],
    ['229,221,206',9], ['214,205,188',9], ['126,112,100',10]
  ]);
  function finishFor(mesh) {
    if(mesh.elevator || mesh.mat==='glass') return 0;
    if(mesh.name?.startsWith('设计·')) {
      if(/石材(背景)?纹理$/.test(mesh.name)) return -1;
      return finishes.get(mesh.tint?.join(',')) || 0;
    }
    return ['wall','whitewash','slab','stair','paving'].includes(mesh.mat) ? 9 : 0;
  }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const unit = a => { const m = Math.hypot(...a) || 1; return a.map(x => x/m); };
  const KEY_LIGHT = unit([-.5, 1, .62]);
  const freshBounds = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  function grow(b, p) {
    for (let i = 0; i < 3; i++) { if(p[i] < b[i]) b[i] = p[i]; if(p[i] > b[i+3]) b[i+3] = p[i]; }
  }
  function corners(b) {
    const a = [];
    for (const x of [b[0],b[3]]) for (const y of [b[1],b[4]]) for (const z of [b[2],b[5]]) a.push([x,y,z]);
    return a;
  }
  function nearAxis(p, q, axis, edge) {
    const t=(edge-p[axis])/(q[axis]-p[axis]);
    return p.map((v,i) => v+(q[i]-v)*t);
  }
  function cut(poly, axis, edge, sign) {
    const result=[];
    if(!poly.length) return result;
    let a=poly[poly.length-1], inside=(a[axis]-edge)*sign >= -0.00002;
    for(const b of poly) {
      const next=(b[axis]-edge)*sign >= -0.00002;
      if(next !== inside) result.push(nearAxis(a,b,axis,edge));
      if(next) result.push(b);
      a=b; inside=next;
    }
    return result;
  }
  function basis(angle, pitch) {
    const ca=Math.cos(angle), sa=Math.sin(angle), ce=Math.cos(pitch), se=Math.sin(pitch);
    return [[ca,0,-sa],[-se*sa,ce,-se*ca],[ce*sa,se,ce*ca]];
  }
  function projectedLimits(points, axes) {
    const b=freshBounds();
    for(const p of points) grow(b,axes.map(ax=>dot(p,ax)));
    return b;
  }
  function matrix(axes, sx, sy, sz, tx, ty, tz) {
    const [a,b,c]=axes;
    return new Float32Array([a[0]*sx,b[0]*sy,c[0]*sz,0, a[1]*sx,b[1]*sy,c[1]*sz,0,
      a[2]*sx,b[2]*sy,c[2]*sz,0, tx,ty,tz,1]);
  }

  // The read-only views use the same original geometry and the same clipped faces in both renderers.
  function buildGeometry(scene) {
    const fixedZ = Object.assign({},DEFAULT_ELEVATIONS);
    for(const f of window.STUDIO_DATA?.floors || []) if(Number.isFinite(f.z)) fixedZ[f.id]=f.z;
    const roomMap = new Map(scene.rooms.map(r=>[r.id,r]));
    const indexedMeshes = new Map();
    const units = new Map(scene.assets.map(asset=>[asset.id,asset]));
    const roomContains = asset => asset.sourceRoom===scene.room?.id || asset.extraRoomIds?.includes(scene.room?.id)
      || (asset.id==='lift' && scene.room?.name==='电梯');
    for(const asset of scene.assets) {
      if(scene.mode==='room' && !roomContains(asset)) continue;
      const floor=roomMap.get(asset.sourceRoom)?.floor;
      if(floor) for(const name of asset.sourceNames || []) indexedMeshes.set(floor+'|'+name,asset.id);
    }
    const lower = scene.mode==='room' && scene.room;
    const crop = lower && scene.room.bounds;
    const pack = {
      solids: [], glass: [], edges: [], fits: [], floors: {}, floorOffset: {},
      selection: null, boxes: {}, elevations: fixedZ, units
    };
    let activeBounds=freshBounds();
    const roomWindow = crop && (scene.room.viewBounds || [crop[0]-.12,crop[1]-.12,crop[2]+.12,crop[3]+.12]);
    for(const [i,floor] of LEVELS.entries()) {
      pack.floorOffset[floor] = scene.mode!=='house' ? [0,0,0] :
        scene.view==='plan' ? [0,-fixedZ[floor],(3-i)*8.8] : [0,i*2.85,0];
    }

    function add(mesh, points, options) {
      if (!points.length || !mesh.faces.length) return;
      const {floor, isLibrary=false, unitId} = options;
      const frame=freshBounds(); for(const point of points) grow(frame,point);
      const o=pack.floorOffset[floor] || [0,0,0];
      const s=scene.mode;
      if(s==='room' && scene.room?.name==='电梯' && scene.selectedId==='lift' &&
         !scene.showShaft && mesh.mat==='core' && mesh.name.startsWith('井壁')) return;
      // Owner toggles: furniture/fixtures and the designer layer, and proposed (拟建) work.
      if(scene.showLayout===false && mesh.mat==='layout' && !isLibrary && !(unitId && unitId===scene.selectedId)) return;
      if(scene.showPlanned===false && (mesh.mat==='planned' || mesh.planned) && !isLibrary) return;
      // A bordering door or window may be indexed by both adjacent rooms. Show the
      // whole original component at its true position within each room detail.
      const roomUnit=s==='room' && Boolean(unitId);
      const clipBounds = isLibrary || roomUnit ? null : roomWindow;
      if(clipBounds && (frame[3]<clipBounds[0] || frame[0]>clipBounds[2] || frame[5]<clipBounds[1] || frame[2]>clipBounds[3])) return;
      // In orbit keep glazing and its host masonry together, including heads and lintels.
      // 2F window walls stay whole everywhere; other floors' openings stay whole in floor
      // and room views. The overhead plan still sections these walls to show the layout.
      // A whole component cut by the room frame down to a thin strip belongs to the next
      // space; section it like the walls there so it never stands up as a full-height post.
      const sliver = Boolean(clipBounds) && [[0,0,2],[2,1,3]].some(([k,lo,hi]) => {
        const kept=Math.min(frame[k+3],clipBounds[hi])-Math.max(frame[k],clipBounds[lo]);
        return kept < .25*(frame[k+3]-frame[k]) && kept < .3;
      });
      const showWindowWall = (mesh.windowFacade===true || (mesh.windowFacade==='detail' && s!=='house') ||
        (mesh.windowFacade==='overview' && s!=='room')) &&
        scene.view!=='plan' && !sliver;
      const structural = !roomUnit && !isLibrary && mesh.mat!=='layout';
      let cap = Infinity;
      if (structural && !mesh.elevator && !showWindowWall) {
        if (s==='house' && mesh.mat!=='stair') {
          const front=(frame[2]+frame[5])*.5>3.85;
          cap=fixedZ[floor]+(front ? 1.35 : 2.10);
        } else if (s==='room' || s==='floor') cap=fixedZ[floor]+(s==='room'?1.16:1.38);
      }
      if(frame[1]>cap+.002) return;
      // Hardware threads, logos and fasteners are sub-pixel at building scale.
      if ((s==='house'||s==='floor') && mesh.elevator && !isLibrary) {
        const size=[frame[3]-frame[0],frame[4]-frame[1],frame[5]-frame[2]].sort((a,b)=>b-a);
        if (size[0]<.205 || (size[1]<.009 && size[0]<1.2)) return;
      }
      const strictCrop = clipBounds && (frame[0]<clipBounds[0] || frame[3]>clipBounds[2] || frame[2]<clipBounds[1] || frame[5]>clipBounds[3]);
      const verts = points.map(p=>[p[0]+o[0], Math.min(p[1],cap)+o[1], p[2]+o[2]]);
      const isGlass=mesh.mat==='glass';
      const fallback=PALETTE[mesh.mat] || PALETTE.wall;
      const usesTint=(isLibrary || mesh.elevator || mesh.mat==='layout') && mesh.tint;
      const rgb=(usesTint ? mesh.tint : fallback).map(Number);
      const clearPane=isGlass && Boolean(mesh.elevator);
      const whiteFrame=mesh.elevator && mesh.mat==='frame' && Math.min(...rgb)>210;
      const selected=unitId && scene.selectedId===unitId && !mesh.elevator;
      const finish=scene.view==='plan'?0:finishFor(mesh);
      if(finish===9 && mesh.name.endsWith('壁炉墙·护墙板')) {
        pack.hearth=[(frame[0]+frame[3])/2+o[0],frame[1]+o[1],frame[2]+o[2]];
      }
      const edges=new Map();
      const silhouette=finish>=0 && (!mesh.elevator || s==='asset') && verts.length<180 && !isGlass;
      const bbox=freshBounds();
      const target=isGlass?pack.glass:pack.solids;
      for(const face of mesh.faces) {
        // The exported v16 geometry is triangulated. Local library entries can also contain quads.
        for(let k=1;k<face.length-1;k++) {
          const ids=[face[0],face[k],face[k+1]];
          let poly=ids.map(i=>verts[i]);
          if(strictCrop) {
            poly=cut(poly,0,clipBounds[0],1); poly=cut(poly,0,clipBounds[2],-1);
            poly=cut(poly,2,clipBounds[1],1); poly=cut(poly,2,clipBounds[3],-1);
          }
          if(poly.length<3) continue;
          const raw=cross(sub(poly[1],poly[0]),sub(poly[2],poly[0]));
          if(Math.hypot(...raw)<1e-9) continue;
          const n=unit(raw);
          // Sun, warm sky and a darker downward-facing hemisphere mimic a matte architectural maquette.
          const shade=.785 + .207*Math.max(0,dot(n,KEY_LIGHT)) + .061*n[1] - .052*Math.max(0,-dot(n,KEY_LIGHT));
          const finishLight=whiteFrame ? .64+.36*shade : shade;
          const color=clearPane ? liftGlass.color : rgb.map((value,i)=>clamp(Math.round(value*finishLight+(selected?[0,7,0][i]:0)),0,255));
          for(let j=1;j<poly.length-1;j++) {
            const triangle=[poly[0],poly[j],poly[j+1]];
            for(const p of triangle) grow(bbox,p);
            target.push({p:triangle,c:color,finish,n,id:unitId,glassNormal:clearPane?n:null});
          }
          if(silhouette) {
            for(let j=0;j<poly.length;j++) {
              const a=poly[j],b=poly[(j+1)%poly.length];
              const keyPoint=p=>p.map(v=>Math.round(v*6000)).join(',');
              const left=keyPoint(a),right=keyPoint(b);
              const key=left<right?left+';'+right:right+';'+left;
              const old=edges.get(key);
              if(!old) edges.set(key,{a,b,n,draw:true});
              else if(Math.abs(dot(n,old.n))>.985) old.draw=false;
            }
          }
        }
      }
      if(!Number.isFinite(bbox[0])) return;
      for(const {a,b,draw} of edges.values()) if(draw && Math.hypot(...sub(a,b))>.012) pack.edges.push([a,b]);
      const fit=corners(bbox);pack.fits.push(...fit);
      if(floor) {
        if(!pack.floors[floor]) pack.floors[floor]=freshBounds();
        grow(pack.floors[floor],bbox.slice(0,3));grow(pack.floors[floor],bbox.slice(3));
      }
      grow(activeBounds,bbox.slice(0,3));grow(activeBounds,bbox.slice(3));
      if(unitId) {
        const b=pack.boxes[unitId] || (pack.boxes[unitId]=freshBounds());
        grow(b,bbox.slice(0,3));grow(b,bbox.slice(3));
      }
    }
    if(scene.mode==='asset') {
      for(const m of scene.asset?.meshes || []) add(m,m.verts,{isLibrary:true});
    } else {
      for(const mesh of scene.meshes) {
        if(scene.mode!=='house' && mesh.floor!==scene.floor) continue;
        const liftPart=mesh.elevator && units.has('lift') && (scene.mode!=='room' || scene.room?.name==='电梯');
        const unitId=liftPart?'lift':indexedMeshes.get(mesh.floor+'|'+mesh.name);
        add(mesh,mesh.verts,{floor:mesh.floor,unitId});
      }
    }
    if(!pack.fits.length) {
      const r=scene.room, b=crop || [0,0,3,3],h=r?fixedZ[r.floor]:0;
      activeBounds=[b[0],h,b[1],b[2],h+.5,b[3]];
      pack.fits=corners(activeBounds);
    }
    pack.bounds=activeBounds;
    pack.selection=pack.boxes[scene.selectedId];
    return pack;
  }

  function createGpu() {
    const target=document.createElement('canvas');
    const gl=target.getContext('webgl',{antialias:true,alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:false});
    if(!gl) return null;
    const shader=(type,source)=>{
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    function program(vertex,fragment) {
      const p=gl.createProgram();
      const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);
      gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
      gl.deleteShader(vs);gl.deleteShader(fs);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }
    const precision=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT).precision?'highp':'mediump';
    const shadowProgram=program(
      'attribute vec3 p; uniform mat4 m; void main(){gl_Position=m*vec4(p,1.);}',
      'precision '+precision+' float; void main(){float z=gl_FragCoord.z;gl_FragColor=vec4(floor(z*255.)/255.,fract(z*255.),0.,1.);}'
    );
    // World-space texture coordinates stay fixed while panning and orbiting.
    const mainProgram=program(`
      attribute vec3 p, col;
      attribute vec4 surface;
      uniform mat4 m, sun;
      varying vec3 c, uvw, pos;
      varying vec4 mat;
      void main(){
        gl_Position=m*vec4(p,1.);
        uvw=(sun*vec4(p,1.)).xyz*.5+.5;
        pos=p; mat=surface; c=col;
      }`,`
      precision ${precision} float;
      varying vec3 c, uvw, pos;
      varying vec4 mat;
      uniform sampler2D shadow;
      uniform float alpha, texel, line;
      uniform bool liftPane;
      uniform vec3 viewDir, hearth;
      ${liftGlass.shader}
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise2(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float cloud(vec2 q){
        return .55*noise2(q)+.27*noise2(q*2.3)+.13*noise2(q*5.7)+.05*noise2(q*14.);
      }
      vec3 finishColor(){
        float kind=mat.w;
        vec3 n=mat.xyz, a=abs(n);
        vec2 q=a.y>.7 ? pos.xz : (a.x>a.z ? pos.zy : pos.xy);
        float rim=1.-min(1.,abs(dot(n,viewDir)));
        float grain=hash(floor(q*680.))-.5;
        if(kind<.5) return c;
        if(kind<2.5){
          bool oak=kind<1.5;
          vec2 board=q/vec2(.18,1.35);
          board.y+=hash(vec2(floor(board.x),7.));
          float seed=hash(floor(board));
          float u=q.x+seed*.8+.038*noise2(q*vec2(4.,1.6));
          float fiber=cloud(vec2(u*91.,q.y*3.));
          float tone=.98+.33*(fiber-.5)+.045*grain;
          if(oak){
            vec2 edge=abs(fract(board)-.5)*vec2(.18,1.35);
            tone+=.15*(seed-.5)-.17*smoothstep(-.004,0.,max(edge.x-.09,edge.y-.675));
          }
          return c*tone*(oak?vec3(1.02,1.09,1.24):vec3(1.18,1.08,1.02))+.07*rim*rim;
        }
        if(kind<4.5){
          // Broken quartz veins on the feature slab, quieter veining on Carrara.
          float field=cloud(q*2.4+cloud(q*5.)*.65);
          float d=abs(field-.48+.085*sin(q.y*5.+q.x*3.));
          float vein=1.-smoothstep(.002,.019,d);
          float band=1.-smoothstep(.012,.095,d);
          vec3 base=c;
          if(kind>3.5){
            base=vec3(.93,.885,.82)*(clamp(c.r/.74,.84,1.06));
            base-=vec3(.28,.31,.32)*band*(.35+noise2(q*15.));
            base-=vec3(.27,.25,.23)*vein;
          }else base*=1.+.12*(field-.5)-.09*vein-.06*band;
          return base+.025*grain+.085*rim*rim;
        }
        if(kind<5.5) return c*(.99+.105*grain+.06*(noise2(q*48.)-.5))+.09*rim*rim;
        if(kind<6.5){
          vec3 r=reflect(-viewDir,n);
          float shine=pow(max(0.,1.-abs(r.y-.24)),10.);
          return c*(.76+.41*abs(r.y))+vec3(.55,.44,.28)*(shine+.45*rim);
        }
        if(kind<7.5) return vec3(1.,.945,.79);
        if(kind<8.5){
          float heat=cloud(q*vec2(21.,5.))+.42-(pos.y-hearth.y)*2.24-abs(pos.x-hearth.x)*.54;
          return mix(vec3(.068,.061,.061),vec3(1.,.41,.055),smoothstep(.17,.46,heat))
                 +vec3(.2,.53,.32)*smoothstep(.49,.81,heat);
        }
        if(kind<9.5) return c*vec3(1.036,1.035,1.06)*(.995+.034*grain+.047*(noise2(q*3.)-.5));
        vec2 tile=abs(fract(q/.6)-.5);
        return c*(.96+.11*noise2(q*8.)-.24*smoothstep(.491,.5,max(tile.x,tile.y)));
      }
      void main(){
        if(liftPane){gl_FragColor=liftReflection(dot(c,viewDir));return;}
        if(line>.5){gl_FragColor=vec4(.21,.19,.17,alpha);return;}
        float light=0.;
        for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
          vec2 s=texture2D(shadow,uvw.xy+vec2(float(i),float(j))*texel).rg;
          light+=step(uvw.z-.0023,s.r+s.g/255.);
        }
        vec3 color=finishColor();
        if(mat.w<6.5 || mat.w>8.5) color*=mix(vec3(.82,.815,.82),vec3(1.04,1.02,.99),light/9.);
        vec3 v=pos-hearth;
        vec3 lamp=vec3(abs(v.x)-1.44,(v.y-2.95)*.54,v.z+.09);
        vec3 fire=v-vec3(0.,.25,-.26);
        // Warm bounce from the double-height opening on the fireplace wall.
        if(mat.w>0.5 && (mat.w<6.5 || mat.w>8.5)){
          color*=1.+.19*exp(-.19*v.z*v.z-.044*v.x*v.x);
        }
        color+=vec3(.31,.193,.063)*exp(-6.*dot(lamp,lamp))
              +vec3(.32,.105,.02)*exp(-4.*dot(fire,fire));
        gl_FragColor=vec4(color,alpha);
      }`
    );
    const lookup=(p,n)=>Object.fromEntries(n.map(k=>[k,gl.getUniformLocation(p,k)]));
    const u=lookup(mainProgram,['m','sun','alpha','shadow','texel','line','liftPane','viewDir','hearth']);
    const s=lookup(shadowProgram,['m']);
    const mp=gl.getAttribLocation(mainProgram,'p'),mc=gl.getAttribLocation(mainProgram,'col'),sp=gl.getAttribLocation(shadowProgram,'p');
    const surface=gl.getAttribLocation(mainProgram,'surface');
    const solid=gl.createBuffer(), glass=gl.createBuffer(), clearGlass=gl.createBuffer(), line=gl.createBuffer();
    const shadow=gl.createTexture(), fbo=gl.createFramebuffer(), depth=gl.createRenderbuffer();
    const resolution=Math.min(1536,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    gl.bindTexture(gl.TEXTURE_2D,shadow);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,resolution,resolution,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    for(const [key,val] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,key,val);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadow,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,resolution,resolution);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('shadow framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    let solidCount=0,glassCount=0,clearCount=0,lineCount=0,sun;
    function upload(buffer,faces) {
      const values=new Float32Array(faces.length*30);
      let i=0;
      for(const t of faces) for(const p of t.p) {
        values[i++]=p[0];values[i++]=p[1];values[i++]=p[2];
        if(t.glassNormal){values.set(t.glassNormal,i);i+=3;}
        else {values[i++]=t.c[0]/255;values[i++]=t.c[1]/255;values[i++]=t.c[2]/255;}
        values.set(t.n,i);i+=3;values[i++]=t.finish;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
      return values.length/10;
    }
    function bind(buffer,loc,colors) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,3,gl.FLOAT,false,40,0);
      if(colors) { gl.enableVertexAttribArray(mc);gl.vertexAttribPointer(mc,3,gl.FLOAT,false,40,12);
        gl.enableVertexAttribArray(surface);gl.vertexAttribPointer(surface,4,gl.FLOAT,false,40,24); }
    }
    function geometry(pack) {
      gl.useProgram(mainProgram);
      gl.uniform3fv(u.hearth,pack.hearth || [80,80,80]);
      gl.disableVertexAttribArray(surface);
      // The old polygon decals remain available in plan and software fallback.
      solidCount=upload(solid,pack.solids.filter(t=>t.finish>=0));
      glassCount=upload(glass,pack.glass.filter(t=>!t.glassNormal));
      clearCount=upload(clearGlass,pack.glass.filter(t=>t.glassNormal));
      const lines=new Float32Array(pack.edges.length*20);let i=0;
      for(const edge of pack.edges) for(const p of edge) { lines.set(p,i);i+=10; }
      gl.bindBuffer(gl.ARRAY_BUFFER,line);gl.bufferData(gl.ARRAY_BUFFER,lines,gl.STATIC_DRAW);lineCount=lines.length/10;
      const axes=basis(Math.atan2(KEY_LIGHT[0],KEY_LIGHT[2]),Math.asin(KEY_LIGHT[1]));
      const b=projectedLimits(pack.fits,axes);
      const size=[0,1,2].map(i=>(b[i+3]-b[i])*.53+.1),mid=[0,1,2].map(i=>(b[i+3]+b[i])*.5);
      sun=matrix(axes,1/size[0],1/size[1],-1/size[2],-mid[0]/size[0],-mid[1]/size[1],mid[2]/size[2]);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,resolution,resolution);
      gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clearColor(1,1,1,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(shadowProgram);
      gl.uniformMatrix4fv(s.m,false,sun);
      if(mc!==sp) gl.disableVertexAttribArray(mc);
      bind(solid,sp,false);gl.drawArrays(gl.TRIANGLES,0,solidCount);gl.disableVertexAttribArray(sp);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    function draw(width,height,view,viewDir) {
      if(target.width!==width || target.height!==height){target.width=width;target.height=height;}
      gl.viewport(0,0,width,height);gl.clearColor(0,0,0,0);gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      gl.useProgram(mainProgram);gl.uniformMatrix4fv(u.m,false,view);gl.uniformMatrix4fv(u.sun,false,sun);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadow);
      gl.uniform1i(u.shadow,0);gl.uniform1f(u.texel,1.35/resolution);
      gl.uniform1i(u.liftPane,0);gl.uniform3fv(u.viewDir,viewDir);
      gl.disable(gl.BLEND);gl.uniform1f(u.line,0);gl.uniform1f(u.alpha,1);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
      bind(solid,mp,true);gl.drawArrays(gl.TRIANGLES,0,solidCount);gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);gl.uniform1f(u.alpha,.085);gl.uniform1f(u.line,1);
      bind(line,mp,true);gl.drawArrays(gl.LINES,0,lineCount);
      // The tint is uniform across panes, which makes this blend independent of submission order.
      gl.uniform1f(u.line,0);gl.uniform1f(u.alpha,.14);bind(glass,mp,true);gl.drawArrays(gl.TRIANGLES,0,glassCount);
      if(clearCount){
        gl.uniform1i(u.liftPane,1);
        gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
        bind(clearGlass,mp,true);gl.drawArrays(gl.TRIANGLES,0,clearCount);gl.disable(gl.CULL_FACE);
      }
      gl.depthMask(true);return target;
    }
    return {geometry,draw,lost:()=>gl.isContextLost(),dispose:()=>{
      [solid,glass,clearGlass,line].forEach(b=>gl.deleteBuffer(b));[mainProgram,shadowProgram].forEach(p=>gl.deleteProgram(p));
      gl.deleteTexture(shadow);gl.deleteRenderbuffer(depth);gl.deleteFramebuffer(fbo);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }};
  }

  // The depth-buffered fallback also works in offline browsers with WebGL switched off.
  function software(canvas,pack,camera,w,h,ratio) {
    const target=document.createElement('canvas');
    const d=Math.min(1.2,ratio);target.width=Math.round(w*d);target.height=Math.round(h*d);
    const ctx=target.getContext('2d'),img=ctx.createImageData(target.width,target.height);
    const width=img.width, height=img.height, depth=new Float32Array(width*height).fill(-Infinity);
    const pixel=new Uint32Array(img.data.buffer);const cache=new Map();
    function screen(p) {
      let q=cache.get(p); if(q) return q;
      q=camera.proj(p); q[0]*=d;q[1]*=d;cache.set(p,q);return q;
    }
    function triangle(face,glass) {
      const facing=face.glassNormal ? dot(face.glassNormal,camera.axes[2]) : 1;
      if(face.glassNormal && facing<=0) return;
      const alpha=face.glassNormal ? liftGlass.opacity(facing) : .16;
      const [a,b,c]=face.p.map(screen);
      const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      if(Math.abs(area)<.03) return;
      const left=clamp(Math.floor(Math.min(a[0],b[0],c[0])),0,width-1),right=clamp(Math.ceil(Math.max(a[0],b[0],c[0])),0,width-1);
      const top=clamp(Math.floor(Math.min(a[1],b[1],c[1])),0,height-1),bottom=clamp(Math.ceil(Math.max(a[1],b[1],c[1])),0,height-1);
      const by=b[1]-a[1],bx=b[0]-a[0],cy=c[1]-a[1],cx=c[0]-a[0];
      const color=face.c,rgba=(255<<24)|(color[2]<<16)|(color[1]<<8)|color[0];
      for(let y=top;y<=bottom;y++) {
        const dy=y+.5-a[1];
        let wb=((left+.5-a[0])*cy-dy*cx)/area,wc=(bx*dy-by*(left+.5-a[0]))/area;
        const stepB=cy/area,stepC=-by/area;
        for(let x=left;x<=right;x++,wb+=stepB,wc+=stepC) {
          if(wb<-.00004 || wc<-.00004 || wb+wc>1.00004) continue;
          const z=a[2]+wb*(b[2]-a[2])+wc*(c[2]-a[2]),i=y*width+x;
          if(z<depth[i]-.00001) continue;
          if(!glass) { depth[i]=z;pixel[i]=rgba; }
          else {
            const old=pixel[i],back=(old>>>24)/255*(1-alpha),out=alpha+back;
            const r=Math.round(((old&255)*back+color[0]*alpha)/out);
            const g=Math.round((((old>>>8)&255)*back+color[1]*alpha)/out);
            const b=Math.round((((old>>>16)&255)*back+color[2]*alpha)/out);
            pixel[i]=(Math.round(out*255)<<24)|(b<<16)|(g<<8)|r;
          }
        }
      }
    }
    for(const t of pack.solids) triangle(t,false);
    for(const edge of pack.edges) {
      const a=screen(edge[0]),b=screen(edge[1]);const count=Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])));
      if(!count || count>Math.max(width,height)*4) continue;
      for(let j=0;j<=count;j++) {
        const t=j/count,x=Math.round(a[0]+(b[0]-a[0])*t),y=Math.round(a[1]+(b[1]-a[1])*t);
        if(x<0||x>=width||y<0||y>=height) continue;
        const i=y*width+x,z=a[2]+(b[2]-a[2])*t;
        if(z<depth[i]-.022 || !pixel[i]) continue;
        const old=pixel[i], r=(old&255)*.83+58*.17,g=((old>>>8)&255)*.83+66*.17,bl=((old>>>16)&255)*.83+55*.17;
        pixel[i]=(255<<24)|(bl<<16)|(g<<8)|r;
      }
    }
    for(const t of pack.glass) triangle(t,true);
    ctx.putImageData(img,0,0); canvas.drawImage(target,0,0,w,h);
  }

  window.createStudioViewport=function(canvas,callbacks={}) {
    const ctx=canvas.getContext('2d',{alpha:true});
    let gpu=null;try{gpu=createGpu();}catch(e){ console.info('建筑视窗采用软件渲染',e.message); }
    let state=null, pack, frame=0, dead=false, angle=-.48,pitch=.55,fixedAngle=null, magnification=1,panX=0,panY=0;
    let currentCamera,labels=[],w=0,h=0,activeKey='',modelKey='',lastMeshes;
    let fade=1,fadeStart=0,autoHouseOrbit=false,autoFit=false;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointers=new Map(),listeners=[],zoomMin=.42,zoomMax=5;
    function listen(node,type,fn,opts){node.addEventListener(type,fn,opts);listeners.push(()=>node.removeEventListener(type,fn,opts));}
    if(!canvas.hasAttribute('tabindex')) canvas.tabIndex=0;
    if(!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label','三维模型，可拖动旋转，方向键调整视角，加减号缩放');
    canvas.style.touchAction='none';canvas.style.cursor='grab';
    function home() {
      autoHouseOrbit=state?.mode==='house' && state.view==='orbit';
      autoFit=(state?.mode==='floor' || state?.mode==='room') && state.view==='orbit';
      angle=state?.mode==='asset' ? (state.asset?.id==='lift' ? Math.PI-.16 : -.43) : -.47;
      pitch=state?.mode==='asset' ? (state.asset?.id==='lift' ? .14 : .48) : state?.mode==='house' ? .55 : .74;
      if(state?.mode==='room' && state.room?.name==='电梯' && state.selectedId==='lift'){angle=Math.PI-.39;pitch=.19;autoFit=false;}
      // Units and rooms whose face is hidden from the default side open at their own angle.
      fixedAngle=state?.view!=='plan' && !state?.selectedId ? (state?.mode==='asset' ? state.asset?.angle : state?.mode==='room' ? state.room?.angle : null) : null;
      if(fixedAngle!=null) angle=fixedAngle;
      if(state?.view==='plan'){ angle=0;pitch=Math.PI/2; }
      magnification=1;panX=0;panY=0;
    }
    function request(){ if(!dead && !frame) frame=requestAnimationFrame(paint); }
    function projection() {
      const houseOrbit=state.mode==='house' && state.view==='orbit';
      if(autoHouseOrbit) {
        // Looking along the long axis makes all four floors legible on a portrait screen.
        const portrait=clamp((1.35-w/h)/.75,0,1);
        angle=-.36-.66*portrait;pitch=.67-.045*portrait;
      }
      let reserve=state.mode==='house' && w>430?56:0;
      let side=Math.min(39, w*.052),head=clamp(h*.10,34,61),foot=clamp(h*.10,35,55);
      const fitted=autoFit && (state.mode==='floor' || state.mode==='room') && state.view==='orbit';
      if(fitted) {
        // Floors and rooms fill the stage like the house view: slim margins, with the
        // three-quarter angle turned (within a readable range) to suit the plan's shape.
        side=Math.min(14,w*.02);head=clamp(h*.075,26,44);foot=clamp(h*.085,30,46);
        let best=-Infinity,bestAngle=angle;
        const steepest=w/h<1 ? -1.14 : -.84;
        for(let a=-.24;a>=steepest && fixedAngle==null;a-=.03) {
          const l=projectedLimits(pack.fits,basis(a,pitch));
          const fit=Math.min((w-side*2)/((l[3]-l[0])||1),(h-head-foot)/((l[4]-l[1])||1))*(1-.05*Math.abs(a+.47));
          if(fit>best){best=fit;bestAngle=a;}
        }
        if(fixedAngle==null) angle=bestAngle;
      }
      const axes=basis(angle,pitch), limits=projectedLimits(pack.fits,axes);
      const sx=limits[3]-limits[0] || 1,sy=limits[4]-limits[1] || 1;
      if(houseOrbit) {
        // On landscape canvases controls sit in the corners, clear of the upper and lower floors.
        const wide=w>=650 && w/h>=1.35;
        side=9;reserve=w>=490?40:13;
        head=wide?20:55;foot=wide?25:50;
      }
      // Keep the model clear of the floor ladder: a vertical ladder takes a left column,
      // the phone's horizontal strip takes the foot.
      let left=0;
      const ladder=canvas.parentElement?.querySelector('.level-ladder');
      if(ladder && ladder.offsetParent && state.view!=='plan') {
        const lw=ladder.offsetWidth,lh=ladder.offsetHeight,inset=ladder.offsetLeft;
        if(lh>lw) left=Math.max(0,lw+inset+6-side); else foot=Math.max(foot,lh+(h-ladder.offsetTop-lh)+8);
      }
      const scale=Math.min((w-side*2-reserve-left)/sx,(h-head-foot)/sy)*magnification;
      const xCenter=(limits[0]+limits[3])/2,yCenter=(limits[1]+limits[4])/2,zCenter=(limits[2]+limits[5])/2;
      const cx=left+(w-reserve-left)/2+panX,cy=(h+head-foot)/2+panY;
      const x=2*scale/w,y=2*scale/h,z=-1/((limits[5]-limits[2])*.52+.4);
      const proj=point=>[cx+(dot(point,axes[0])-xCenter)*scale,cy-(dot(point,axes[1])-yCenter)*scale,dot(point,axes[2])];
      return {matrix:matrix(axes,x,y,z,cx*2/w-1-xCenter*x,1-cy*2/h-yCenter*y,-zCenter*z),proj,axes,scale,cx,cy,xCenter,yCenter};
    }
    function groundShadow(cam) {
      const b=pack.bounds;
      const p=cam.proj([(b[0]+b[3])/2,b[1]-.11,(b[2]+b[5])/2]);
      const long=Math.max(1,b[3]-b[0]),short=Math.max(.16,b[5]-b[2]);
      const a=cam.proj([b[0],b[1],b[2]]), end=cam.proj([b[3],b[1],b[2]]);
      const rad=Math.atan2(end[1]-a[1],end[0]-a[0]);
      ctx.save();ctx.translate(p[0]+4,p[1]+3);ctx.rotate(rad);
      ctx.scale(Math.max(25,long*cam.scale*.64),Math.max(8,Math.min(short*cam.scale*.83,h*.26)));
      const grad=ctx.createRadialGradient(0,0,.07,0,0,1);grad.addColorStop(0,'rgba(70,82,86,.21)');
      grad.addColorStop(.45,'rgba(78,92,95,.125)');grad.addColorStop(1,'rgba(87,102,106,0)');
      ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    function selectedFootprint(cam) {
      const b=pack.selection; if(!b) return;
      const roomMode=state.mode==='room', ox=.045, oy=.045;
      const points=[[b[0]-ox,b[1]+.018,b[2]-oy],[b[3]+ox,b[1]+.018,b[2]-oy],[b[3]+ox,b[1]+.018,b[5]+oy],[b[0]-ox,b[1]+.018,b[5]+oy]].map(cam.proj);
      ctx.save();ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
      ctx.setLineDash(roomMode?[4,3]:[]);ctx.strokeStyle='#4a5a5f';ctx.lineWidth=roomMode?1.5:1;ctx.stroke();ctx.setLineDash([]);
      for(const p of points) {ctx.fillStyle='#e5ebec';ctx.fillRect(p[0]-1.6,p[1]-1.6,3.2,3.2);ctx.strokeRect(p[0]-1.6,p[1]-1.6,3.2,3.2);}
      ctx.restore();
    }
    function annotate(cam) {
      labels=[];
      if(state.mode==='house') {
        if(!state.showLabels) return;
        ctx.save();ctx.font='600 11px "Avenir Next", Avenir, "Segoe UI", sans-serif';ctx.textBaseline='middle';
        for(const floor of LEVELS.slice().reverse()) {
          const b=pack.floors[floor];if(!b)continue;
          const centerZ=(b[2]+b[5])/2, anchor=cam.proj([b[3],b[1]+.08,centerZ]);
          const x=clamp(anchor[0]+(w>490?40:15),20,w-31),y=clamp(anchor[1]-3,18,h-20);
          ctx.strokeStyle='rgba(87,97,100,.52)';ctx.lineWidth=.8;
          ctx.beginPath();ctx.moveTo(anchor[0],anchor[1]);ctx.lineTo(x-5,y);ctx.stroke();
          ctx.fillStyle='#525e60';ctx.beginPath();ctx.arc(anchor[0],anchor[1],1.6,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='rgba(228,234,235,.86)';ctx.fillRect(x-1,y-7,23,14);
          ctx.fillStyle='#465255';ctx.fillText(floor,x+1,y);
          labels.push({x:x-5,y:y-10,w:35,h:20,floor});
        }
        ctx.restore();return;
      }
      const inRoom=state.mode==='room';
      if(!state.showLabels || (!inRoom && state.mode!=='floor')) return;
      const floor=state.floor;
      const candidates=inRoom ? Object.entries(pack.boxes).map(([id,b])=>{
        const item=pack.units.get(id);
        const p=cam.proj([(b[0]+b[3])/2,b[4],(b[2]+b[5])/2]);
        return {item,p};
      }) : state.rooms.filter(r=>r.floor===floor && !(state.showPlanned===false && r.planned)).map(item=>({
        item,p:cam.proj([item.x,pack.elevations[floor]+.22,item.y])
      }));
      candidates.sort((a,b)=>Number(b.item.id===state.selectedId)-Number(a.item.id===state.selectedId) || a.p[1]-b.p[1]);
      ctx.save();ctx.font=(w<400?'10':'11')+'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';ctx.textBaseline='middle';
      for(const {item,p} of candidates){
        const text=(item.code && w>460 ? item.code+'  ' : '')+item.name;
        const wLabel=ctx.measureText(text).width+12,hLabel=19,x=clamp(p[0]-wLabel/2,3,w-wLabel-3);
        const choices=[p[1]-14,p[1]-34,p[1]+9,p[1]-54,p[1]+29,p[1]+49];
        const y=choices.find(v=>v>5 && v<h-hLabel-5 && labels.every(r=>x+wLabel<r.x-2 || x>r.x+r.w+2 || v+hLabel<r.y-2 || v>r.y+r.h+2));
        if(y===undefined) continue;
        if(Math.abs(y+9-p[1])>15){ctx.strokeStyle='#7482858f';ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(x+wLabel/2,y+9);ctx.stroke();}
        const selected=inRoom && item.id===state.selectedId;
        ctx.fillStyle=selected?'#2e5a56':'rgba(240,244,244,.95)';ctx.strokeStyle=selected?'#264c48':'rgba(78,93,97,.4)';ctx.lineWidth=.7;
        ctx.beginPath();ctx.roundRect(x,y,wLabel,hLabel,3);ctx.fill();ctx.stroke();
        ctx.fillStyle=selected?'#f8f9f8':'#232a2e';ctx.fillText(text,x+6,y+hLabel/2);
        labels.push({x,y,w:wLabel,h:hLabel,id:item.id,unit:inRoom});
      }ctx.restore();
    }
    function paint(now) {
      frame=0; if(dead || !state || !pack) return;
      const rect=canvas.getBoundingClientRect();if(!rect.width || !rect.height) return;
      w=rect.width;h=rect.height;const d=clamp(window.devicePixelRatio || 1,1,1.8);
      const px=Math.max(1,Math.round(w*d)),py=Math.max(1,Math.round(h*d));
      if(canvas.width!==px || canvas.height!==py) {canvas.width=px;canvas.height=py;}
      ctx.setTransform(px/w,0,0,py/h,0,0);ctx.clearRect(0,0,w,h);
      currentCamera=projection();
      if(fadeStart) {fade=Math.min(1,.65+(now-fadeStart)/360);if(fade>=1) fadeStart=0;}
      ctx.save();ctx.globalAlpha=fade;groundShadow(currentCamera);
      if(gpu && !gpu.lost()) ctx.drawImage(gpu.draw(px,py,currentCamera.matrix,currentCamera.axes[2]),0,0,w,h);
      else software(ctx,pack,currentCamera,w,h,d);
      selectedFootprint(currentCamera);annotate(currentCamera);ctx.restore();
      if(fadeStart) request();
    }
    function zoom(factor){if(!Number.isFinite(factor)||factor<=0)return;magnification=clamp(magnification*factor,zoomMin,zoomMax);request();}
    function hit(x,y) {
      const label=labels.find(r=>x>=r.x-3&&x<=r.x+r.w+3&&y>=r.y-3&&y<=r.y+r.h+3);
      if(label) {
        if(label.id){if(label.unit) callbacks.onPickUnit?.(label.id);else callbacks.onPickRoom?.(label.id);return;}
        if(label.floor && callbacks.onPickFloor){callbacks.onPickFloor(label.floor);return;}
      }
      if(state.mode==='room' && currentCamera && callbacks.onPickUnit) {
        let depth=-Infinity, id=null;
        const projected=new Map();
        function screen(p){let q=projected.get(p);if(!q){q=currentCamera.proj(p);projected.set(p,q);}return q;}
        // A tagged pane is selectable through its transparent surface. Other clear panes
        // still allow picking the visible indexed object behind the glass.
        const pickable=pack.solids.concat(pack.glass.filter(tri=>tri.id));
        for(const tri of pickable) {
          const a=screen(tri.p[0]),b=screen(tri.p[1]),c=screen(tri.p[2]);
          if(x<Math.min(a[0],b[0],c[0]) || x>Math.max(a[0],b[0],c[0]) || y<Math.min(a[1],b[1],c[1]) || y>Math.max(a[1],b[1],c[1])) continue;
          const dx=x-a[0],dy=y-a[1],bx=b[0]-a[0],by=b[1]-a[1],cx=c[0]-a[0],cy=c[1]-a[1];
          const area=bx*cy-by*cx;if(Math.abs(area)<.001) continue;
          const u=(dx*cy-dy*cx)/area,v=(bx*dy-by*dx)/area;if(u<0||v<0||u+v>1) continue;
          const z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
          if(z>depth){depth=z;id=tri.id;}
        }
        if(id) callbacks.onPickUnit(id);
        return;
      }
      if(state.mode!=='floor'||!currentCamera) return;
      const cam=currentCamera, h=pack.elevations[state.floor],u=cam.xCenter+(x-cam.cx)/cam.scale,v=cam.yCenter-(y-cam.cy)/cam.scale;
      const g=cam.axes[0],t=cam.axes[1],det=g[0]*t[2]-g[2]*t[0];if(Math.abs(det)<.1) return;
      const vh=v-h*t[1],wx=(u*t[2]-g[2]*vh)/det,wz=(g[0]*vh-u*t[0])/det;
      const matches=state.rooms.filter(r=>r.floor===state.floor&&r.bounds&&wx>=r.bounds[0]&&wx<=r.bounds[2]&&wz>=r.bounds[1]&&wz<=r.bounds[3]);
      matches.sort((a,b)=>Math.hypot(a.x-wx,a.y-wz)-Math.hypot(b.x-wx,b.y-wz));
      if(matches.length) callbacks.onPickRoom?.(matches[0].id);
    }
    const point=e=>({x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,dragged:false});
    let pinchDistance=0;
    const distance=()=>{const [a,b]=pointers.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
    listen(canvas,'pointerdown',e=>{
      if(!state || e.button>2) return;
      canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,point(e));
      if(pointers.size===2){pinchDistance=distance();for(const a of pointers.values()) a.dragged=true;}
      canvas.style.cursor='grabbing';
    });
    listen(canvas,'pointermove',e=>{
      const a=pointers.get(e.pointerId);if(!a) return;
      const dx=e.clientX-a.x,dy=e.clientY-a.y;a.x=e.clientX;a.y=e.clientY;
      if(Math.hypot(a.x-a.sx,a.y-a.sy)>4) a.dragged=true;
      if(pointers.size===2) {const next=distance();if(pinchDistance>0 && next>0) zoom(next/pinchDistance);pinchDistance=next;return;}
      if(!a.dragged) return;
      if(state.view==='plan' || e.shiftKey || e.buttons===2 || e.buttons===4) {panX+=dx;panY+=dy;}
      else {autoHouseOrbit=false;autoFit=false;angle-=dx*.0067;pitch=clamp(pitch+dy*.005,.045,1.52);}
      request();
    });
    const end=e=>{
      const a=pointers.get(e.pointerId);if(!a)return;
      pointers.delete(e.pointerId);pinchDistance=0;
      if(e.type==='pointerup' && !a.dragged && e.button===0) {
        const b=canvas.getBoundingClientRect();hit(e.clientX-b.left,e.clientY-b.top);
      }
      if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor=pointers.size?'grabbing':'grab';
    };
    listen(canvas,'pointerup',end);listen(canvas,'pointercancel',end);listen(canvas,'lostpointercapture',end);
    listen(canvas,'contextmenu',e=>e.preventDefault());
    listen(canvas,'wheel',e=>{ e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-170,170)*.0018)); },{passive:false});
    listen(canvas,'keydown',e=>{
      if(e.key==='Home'){home();request();}
      else if(e.key==='+'||e.key==='=')zoom(1.2);
      else if(e.key==='-')zoom(1/1.2);
      else if(e.key.startsWith('Arrow')){
        const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;
        if(state?.view==='plan'){panX+=dx*15;panY-=dy*15;}else{autoHouseOrbit=false;autoFit=false;angle+=dx*.12;pitch=clamp(pitch+dy*.1,.05,1.52);} request();
      } else return;
      e.preventDefault();
    });
    const observer=new ResizeObserver(request);observer.observe(canvas);
    function setScene(next) {
      state={rooms:[],assets:[],meshes:[],showLabels:true,view:'orbit',...next};
      const key=[state.mode,state.mode==='room'?state.room?.id:'',state.mode==='asset'?state.asset?.id:'',state.mode==='floor'?state.floor:'',state.view].join('|');
      if(key!==activeKey){activeKey=key;home(); if(!reduced.matches){fadeStart=performance.now();fade=.65;}}
      const fp=key+'|'+(state.selectedId||'')+'|'+Boolean(state.showShaft)+'|'+(state.showLayout!==false)+'|'+(state.showPlanned!==false);
      if(fp!==modelKey || lastMeshes!==state.meshes) {
        modelKey=fp;lastMeshes=state.meshes;pack=buildGeometry(state);
        if(gpu && !gpu.lost()) gpu.geometry(pack);
      }
      request();
    }
    return {setScene,reset(){home();request();},zoom,dispose(){
      dead=true;observer.disconnect();listeners.forEach(f=>f());cancelAnimationFrame(frame);gpu?.dispose();pointers.clear();
    }};
  };
})();
