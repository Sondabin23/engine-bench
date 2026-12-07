import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function surfaceTexture(brushed) {
  const bitmap = document.createElement('canvas');
  bitmap.width = bitmap.height = 128;
  const ctx = bitmap.getContext('2d');
  const data = ctx.createImageData(128, 128);
  let seed = 9157;
  const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24) / 255;
  for (let y = 0; y < 128; y++) {
    const line = noise();
    for (let x = 0; x < 128; x++) {
      const offset = (y * 128 + x) * 4;
      const level = 120 + ((brushed ? line * .7 + noise() * .3 : noise()) - .5) * 85;
      data.data.set([level, level, level, 255], offset);
    }
  }
  ctx.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(bitmap);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createEngine() {
  const root = new THREE.Group();
  const engine = root;
  const exterior = new THREE.Group();
  const cutaway = new THREE.Group();
  const turbo = new THREE.Group();
  const mains = new THREE.Group();
  engine.add(exterior, cutaway, turbo, mains);
  const brushed = surfaceTexture(true), castTexture = surfaceTexture(false);
  const material = (color, metalness, roughness, extras = {}) =>
    new THREE.MeshStandardMaterial({color, metalness, roughness, ...extras});
  const cast = material(0x70808d, .76, .49, {bumpMap:castTexture, bumpScale:.015});
  const edge = material(0xdce4e9, .86, .23, {bumpMap:brushed, bumpScale:.004});
  const steel = material(0xa2adba, .90, .30, {bumpMap:brushed, bumpScale:.006});
  const iron = material(0x3c454f, .78, .41, {bumpMap:castTexture, bumpScale:.009});
  const lining = material(0x414d57, .78, .40, {side:THREE.DoubleSide, bumpMap:brushed, bumpScale:.008});
  const dark = material(0x222932, .13, .63, {bumpMap:castTexture, bumpScale:.009});
  const rubber = material(0x1a232b, .07, .75);
  const bronze = material(0x9e7752, .86, .37);
  const porcelain = material(0xdfded4, .13, .3);
  const hot = new THREE.MeshBasicMaterial({color:0xff833a, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending});
  const geometryCache = new Map();
  const geometric = (key, factory) => {
    if (!geometryCache.has(key)) geometryCache.set(key, factory());
    return geometryCache.get(key);
  };
  function add(parent, geometry, mat, x=0,y=0,z=0) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function box(parent, mat, x,y,z, w,h,d, round=.025) {
    const geometry = geometric(`b/${w}/${h}/${d}/${round}`, () => new RoundedBoxGeometry(w,h,d,2,round));
    return add(parent,geometry,mat,x,y,z);
  }
  function cylinder(parent, mat, x,y,z, r,h, axis='y', sides=32, r2=r, start=0, arc=Math.PI*2, hollow=false) {
    const geometry = geometric(`c/${r}/${h}/${sides}/${r2}/${start}/${arc}/${hollow}`,
      () => new THREE.CylinderGeometry(r,r2,h,sides,1,hollow,start,arc));
    const piece = add(parent,geometry,mat,x,y,z);
    if (axis==='x') piece.rotation.z = Math.PI/2;
    if (axis==='z') piece.rotation.x = Math.PI/2;
    return piece;
  }
  function ring(parent, mat, x,y,z,r,thickness,axis='y') {
    const piece = add(parent,geometric(`r/${r}/${thickness}`, () => new THREE.TorusGeometry(r,thickness,10,42)),mat,x,y,z);
    if (axis==='y') piece.rotation.x = -Math.PI/2;
    if (axis==='x') piece.rotation.y = Math.PI/2;
    return piece;
  }
  function pipe(parent,mat,points,r) {
    const curve = new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
    return add(parent,new THREE.TubeGeometry(curve,24,r,12),mat);
  }
  function batch(parent) {
    const batches = new Map();
    for (const mesh of parent.children.filter(child=>child.isMesh && !child.material.transparent)) {
      if (!batches.has(mesh.material)) batches.set(mesh.material, []);
      batches.get(mesh.material).push(mesh);
    }
    for (const [mat, meshes] of batches) {
      if (meshes.length<2) continue;
      const shapes = meshes.map(mesh=>{
        mesh.updateMatrix();
        const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        return shape.applyMatrix4(mesh.matrix);
      });
      const combined = mergeGeometries(shapes);
      shapes.forEach(shape=>shape.dispose());
      if (!combined) continue;
      parent.remove(...meshes);
      add(parent,combined,mat);
    }
  }
  const bolt = (parent,x,y,z,axis='z',r=.057) => cylinder(parent,steel,x,y,z,r,.052,axis,6);
  const seats = [-1.65,-.55,.55,1.65];
  const offices = [-2.2,-1.1,0,1.1,2.2];

  // Cast bedplate, rear wall, cam cover, and the front half of the casing.
  box(engine,iron,0,-1.54,-.03,4.54,.23,1.63,.08);
  box(engine,dark,0,-1.69,-.01,4.24,.22,1.45,.09);
  box(engine,cast,0,-.24,-.53,4.46,1.87,.18,.07);
  box(engine,iron,0,-.67,-.44,4.54,.17,.33,.035);
  box(engine,cast,0,1.12,0,4.54,.32,1.43,.075);
  box(engine,steel,0,.97,0,4.5,.057,1.39,.018);
  box(engine,dark,0,1.42,-.06,4.30,.36,1.20,.13);
  box(engine,iron,0,1.61,-.08,4.05,.08,1.00,.03);
  box(engine,dark,-.12,1.67,-.13,3.04,.063,.65,.035);
  for (const z of [-.43,-.29,-.14,.02,.18,.33]) box(engine,iron,-.14,1.71,z,3.0,.055,.052,.018);
  cylinder(engine,dark,1.63,1.70,-.24,.155,.14);
  cylinder(engine,iron,1.63,1.78,-.24,.13,.035,'y',32);
  box(engine,steel,0,1.34,.51,3.83,.063,.13,.022);
  for (const x of offices) {
    box(engine,cast,x,-.22,-.28,.13,1.88,.42,.036);
    box(engine,iron,x,-1.18,-.11,.112,.72,.78,.052);
    box(engine,cast,x,-1.64,.66,.098,.19,.2,.026);
    for (const y of [1.12,-1.52]) {
      bolt(engine,x,y,.73);
      bolt(engine,x,y,-.73);
    }
  }
  box(exterior,cast,0,.26,.64,4.46,1.48,.30,.081);
  box(exterior,iron,0,-.86,.60,4.48,.94,.33,.115);
  box(exterior,iron,0,-1.20,.786,4.23,.10,.10,.02);
  for (const x of offices) {
    box(exterior,iron,x,-.02,.82,.095,1.53,.19,.038);
    bolt(exterior,x,-.59,.84);
  }
  box(exterior,dark,0,.74,1.14,4.12,.29,.44,.12);
  for (const x of seats) {
    box(exterior,cast,x,-.07,.82,.54,.29,.15,.047);
    bolt(exterior,x-.20,-.08,.908);
    bolt(exterior,x+.21,-.08,.908);
    pipe(exterior,dark,[[x,.73,1.16],[x,.58,1.48],[x,.20,1.53],[x+.05,-.07,1.25],[x+.05,-.07,.85]],.125);
    ring(exterior,steel,x,.58,1.48,.128,.017);
    box(exterior,iron,x,-.55,.80,.68,.084,.12,.024);
    box(exterior,cast,x,-.71,.80,.61,.071,.105,.020);
    box(exterior,iron,x,-.88,.80,.73,.084,.105,.023);
  }
  cylinder(exterior,iron,2.16,.71,1.08,.205,.22,'x');
  ring(exterior,cast,2.3,.71,1.08,.163,.035,'x');

  // Main crank journals, pulley, flywheel and exposed timing wheels.
  cylinder(mains,iron,0,-1.01,0,.125,5.36,'x');
  for (const x of offices) {
    cylinder(mains,steel,x,-1.01,0,.184,.20,'x');
    cylinder(mains,bronze,x,-1.01,0,.188,.038,'x');
  }
  const flywheel = new THREE.Group();
  flywheel.position.set(2.43,-1.01,0);
  mains.add(flywheel);
  cylinder(flywheel,iron,0,0,0,.57,.145,'x',56);
  cylinder(flywheel,steel,.076,0,0,.54,.034,'x',56);
  ring(flywheel,iron,.10,0,0,.504,.050,'x');
  cylinder(flywheel,cast,.105,0,0,.239,.075,'x');
  for (let i=0;i<32;i++) {
    const a=i*Math.PI/16;
    box(flywheel,iron,-.015,Math.cos(a)*.555,Math.sin(a)*.555,.12,.08,.052,.012).rotation.x=a;
    if (i%4===0) {
      cylinder(flywheel,iron,.105,Math.cos(a)*.376,Math.sin(a)*.376,.059,.025,'x',18);
      bolt(flywheel,.153,Math.cos(a)*.198,Math.sin(a)*.198,'x',.036);
    }
  }
  const pulley = new THREE.Group();
  pulley.position.set(-2.42,-1.01,0);
  mains.add(pulley);
  cylinder(pulley,iron,0,0,0,.36,.22,'x');
  for(let i=0;i<4;i++) ring(pulley,rubber,-.109+i*.066,0,0,.352,.021,'x');
  bolt(pulley,-.15,0,0,'x',.11);
  for (const z of [-.31,.31]) {
    cylinder(engine,iron,-2.32,1.03,z,.22,.12,'x',38);
    ring(engine,steel,-2.388,1.03,z,.187,.031,'x');
    bolt(engine,-2.43,1.03,z,'x',.071);
  }

  const bores = seats.map((x,i)=>{
    const mid = .39, height = 1.17, start = .90, arc = 2*Math.PI-2*start;
    cylinder(cutaway,lining,x,mid,0,.48,height,'y',40,.48,start,arc,true);
    cylinder(cutaway,cast,x,mid,0,.544,height,'y',40,.544,start,arc,true);
    cylinder(cutaway,edge,x,.973,0,.533,.043,'y',38,.533,start,arc,true);
    for (const sign of [-1,1]) {
      const face = box(cutaway,edge,x+sign*.403,mid,.317,.071,height,.026,.005);
      face.rotation.y = sign*(Math.PI/2-start);
    }
    for (const z of [-.25,.25]) {
      const valve = cylinder(cutaway,steel,x-.12,.893,z,.106,.044);
      valve.rotation.z = .16;
      cylinder(cutaway,steel,x-.12,1.02,z,.024,.24).rotation.z=.16;
      cylinder(cutaway,porcelain,x+.14,.949,z*.2,.059,.20,'y',16);
    }
    const piston = new THREE.Group(), crank = new THREE.Group(), rod = new THREE.Group();
    const fire = hot.clone();
    engine.add(piston,crank,rod);
    piston.position.x=x; crank.position.set(x,-1.01,0);
    cylinder(piston,steel,0,.102,0,.426,.322);
    cylinder(piston,edge,0,.273,0,.419,.047,'y',44,.429);
    cylinder(piston,cast,0,-.102,0,.393,.095,'y',36,.352);
    for (const iy of [.160,.203,.242]) {
      ring(piston,iron,0,iy,0,.422,.013);
      ring(piston,edge,0,iy-.017,0,.421,.006);
    }
    for (const sx of [-1,1]) {
      cylinder(piston,iron,sx*.112,.302,-.09,.072,.007);
      cylinder(piston,iron,sx*.112,.302,.09,.072,.007);
    }
    cylinder(piston,steel,0,-.048,0,.099,.787,'z');
    cylinder(piston,iron,0,-.048,.402,.073,.011,'z');
    for (const dx of [-.20,.20]) {
      const weight=box(crank,iron,dx,-.069,0,.157,.77,.36,.12);
      weight.rotation.x=.15;
      cylinder(crank,steel,dx,-.269,.008,.242,.118,'x');
    }
    cylinder(crank,edge,0,.317,0,.135,.48,'x');
    cylinder(crank,iron,0,.317,0,.174,.17,'x');
    box(rod,cast,0,0,0,.120,.99,.090,.028);
    box(rod,iron,0,-.022,.047,.064,.68,.018,.008);
    box(rod,edge,0,-.028,-.052,.09,.71,.019,.008);
    cylinder(rod,steel,0,-.581,0,.177,.169,'x');
    cylinder(rod,iron,0,-.581,.0,.132,.172,'x');
    cylinder(rod,steel,0,.581,0,.108,.141,'z');
    bolt(rod,0,-.67,.092,'z',.043);
    bolt(rod,0,-.50,.092,'z',.038);
    const flash=add(cutaway,geometric('flash',()=>new THREE.SphereGeometry(1,22,14)),fire,x,.90,.065);
    flash.scale.set(.38,.085,.38);
    return {piston,crank,rod,flash,fire,x,i};
  });

  for (const x of seats) {
    pipe(engine,iron,[[x,.91,-.58],[x,.74,-.91],[x,.25,-1.01],[x*.58,-.08,-1.12]],.105);
    ring(engine,bronze,x,.79,-.77,.12,.025,'z');
  }
  pipe(engine,iron,[[-1.33,-.19,-1.03],[-.53,-.17,-1.13],[.53,-.17,-1.13],[1.63,-.15,-1.05]],.14);
  cylinder(turbo,bronze,2.06,.10,.83,.322,.38,'z',48);
  ring(turbo,iron,2.06,.10,1.027,.253,.072,'z');
  cylinder(turbo,iron,2.06,.10,1.068,.190,.03,'z');
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9;
    const fin=box(turbo,edge,2.06+Math.cos(a)*.111,.10+Math.sin(a)*.111,1.101,.12,.033,.038,.013);
    fin.rotation.z=a+.45;
  }
  bolt(turbo,2.06,.10,1.14,'z',.064);
  pipe(turbo,steel,[[2.24,.31,.89],[2.60,.41,.93],[2.65,.77,.86],[2.28,.93,.75]],.112);
  turbo.visible=false;
  exterior.visible=false;
  for (const component of [engine,exterior,cutaway,turbo,mains,flywheel,pulley,
    ...bores.flatMap(part=>[part.piston,part.crank,part.rod])]) batch(component);

  const from=new THREE.Vector3(), to=new THREE.Vector3(), normal=new THREE.Vector3(0,1,0), rodDirection=new THREE.Vector3();
  function pose(angle,running) {
    flywheel.rotation.x=pulley.rotation.x=angle;
    for(const {piston,crank,rod,flash,fire,x,i} of bores) {
      const phi=angle+(i===1||i===2?Math.PI:0);
      const wristDepth=-.317*Math.sin(phi);
      const crankHeight=-1.01+.317*Math.cos(phi);
      const wristHeight=crankHeight+Math.sqrt(1.162**2-wristDepth**2);
      crank.rotation.x=phi;
      piston.position.y=wristHeight+.048;
      from.set(x,crankHeight,wristDepth);
      to.set(x,wristHeight,0);
      rod.position.copy(from).lerp(to,.5);
      rod.quaternion.setFromUnitVectors(normal,rodDirection.subVectors(to,from).normalize());
      const cycle=((angle-Math.PI*[0,3,1,2][i])%(4*Math.PI)+4*Math.PI)%(4*Math.PI);
      flash.visible=running&&cycle<.82;
      fire.opacity=flash.visible?.54*(1-cycle/.82):0;
      flash.position.y=Math.min(.86,wristHeight+.39);
    }
  }
  return {root,exterior,cutaway,turbo,pose};
}

function mount(canvas) {
  let renderer;
  try {
    const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
    if (!context) return null;
    renderer=new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  } catch {
    return null;
  }
  renderer.setClearColor(0x000000,0);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.4));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.06;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(36,1,.1,45);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;
  controls.enableDamping=true;
  controls.dampingFactor=.105;
  controls.rotateSpeed=.67;
  controls.zoomSpeed=.83;
  controls.minPolarAngle=.32;
  controls.maxPolarAngle=1.84;
  const target=new THREE.Vector3(.015,.045,.03);
  const initialDirection=new THREE.Vector3(2.42,1.85,8.9).normalize();

  const env = new RoomEnvironment();
  const pmrem=new THREE.PMREMGenerator(renderer);
  const illumination=pmrem.fromScene(env,.035);
  scene.environment=illumination.texture;
  scene.environmentIntensity=.89;
  env.dispose();
  pmrem.dispose();
  const light=(color,amount,x,y,z)=>{
    const lamp=new THREE.DirectionalLight(color,amount);
    lamp.position.set(x,y,z); scene.add(lamp);
  };
  light(0xffe1c8,2.45,-3.8,5.4,5.5);
  light(0xc8dcff,2.08,4.1,4.1,-3.5);
  light(0xd3eaff,.72,2.8,-.2,4.0);

  const shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=128;
  const context=shadowCanvas.getContext('2d');
  const fade=context.createRadialGradient(64,64,8,64,64,63);
  fade.addColorStop(0,'rgba(0,0,0,.83)');
  fade.addColorStop(.45,'rgba(0,0,0,.42)');
  fade.addColorStop(1,'rgba(0,0,0,0)');
  context.fillStyle=fade;context.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(7.2,3.8),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(shadowCanvas), transparent:true, depthWrite:false,
  }));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=-1.79;scene.add(shadow);

  const engine=createEngine();
  scene.add(engine.root);
  let width=0,height=0,dirty=true,lastAngle=NaN,lastRunning=null,lastTurbo=null,lastView=null,lost=false;
  controls.addEventListener('change',()=>{dirty=true;});
  function reset() {
    const distance=Math.max(7.6, 9.55 / Math.max(.65,camera.aspect));
    controls.minDistance=distance*.64;
    controls.maxDistance=distance*1.85;
    controls.target.copy(target);
    camera.position.copy(initialDirection).multiplyScalar(distance).add(target);
    controls.update();
    dirty=true;
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;dirty=true;});
  return {
    reset,
    draw(angle, running, turbo, view) {
      if (lost) return false;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if (!w||!h) return true;
      if(w!==width||h!==height){
        width=w;height=h;camera.aspect=w/h;camera.updateProjectionMatrix();
        renderer.setSize(w,h,false);reset();
      }
      if(lastAngle!==angle||lastRunning!==running||lastTurbo!==turbo||lastView!==view) {
        engine.turbo.visible=turbo;
        engine.exterior.visible=view==='exterior';
        engine.cutaway.visible=view!=='exterior';
        engine.pose(angle,running);
        lastAngle=angle;lastRunning=running;lastTurbo=turbo;lastView=view;dirty=true;
      }
      controls.update();
      if (dirty) {renderer.render(scene,camera);dirty=false;}
      return true;
    }
  };
}

globalThis.EngineModel = { mount };
