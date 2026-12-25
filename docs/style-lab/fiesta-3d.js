// LA FIESTA · 3D low poly (FIESTA.V3): el kit con el que un minijuego en vivo se dibuja en 3D (three.js r128, js/vendor/three.min.js) en vez de 2D.
// Solo cambia CÓMO se ve: la simulación, la red y los puntajes del juego siguen iguales (el juego llama a esc.render() dentro de su draw()).
//
// Cómo se compone el cuadro: el WebGL va en un <canvas> propio DETRÁS del lienzo del motor (#c), a la resolución real de la pantalla. El juego
// deja transparente su zona en el lienzo pixelado del motor (esc.render() hace clearRect), el motor pinta encima lo 2D de siempre (textos,
// HUD, cuenta 3·2·1, tarjetas) y en postSNES llama a V3.cuadro(OUTX): si hubo 3D en este cuadro limpia OUTX y vuelca s2 sin trama (con
// transparencia), así el 3D se ve debajo. Sin cuadro 3D el canvas WebGL se esconde.
//
// API:
//   V3.listo()                           ¿hay three + WebGL y no se pidió ?plano=1?
//   V3.escena({fondo, niebla})           -> esc = {scene, camera, render(), proyectar(x,y,z) -> {x,y} lógicos del motor, encuadrar(ancho, alto, mira), sacudir(k), luces}
//   V3.toon(color, op)                   material de caricatura (3 tonos) · V3.borde(mesh, grosor) contorno de tinta (casco invertido)
//   V3.personaje(ch, colorCamisa)        -> pj = {g, mover(estado, dt, op)}  estados: quieto | corre | carga | celebra | mojado
//   V3.particulas(esc, max)              -> {soltar(x,y,z, n, op), update(dt)}  gotas, confeti, chispas (InstancedMesh)
//   V3.jugadores[p] / V3.registrar(p, pj, op)   cada PJ.crear(ch, {asiento: p}) se anota solo; con eso el kit levanta polvo al correr, frenar y caer,
//                                        y enfoca al ganador al final (V3.final, lo pone fiesta-carta.js). op.fijo: va montado o sujeto (sin polvo ni baile final)
//   esc.grupo(min)                       cámara de grupo: se cierra sobre los jugadores anotados hasta `min` (0..1) del encuadre; 1 = quieta
//   V3.prisa                             1 = música normal; más = más rápida (los últimos 10 s)
//   V3.musica(id) / V3.callar()          música procedural (WebAudio, con el volumen de OPCIONES: minicaos-opts-v1)
//   V3.pista(id, {bpm, acordes, mel})    registra la pista de un juego (desde el archivo del juego)
//   V3.sfx(k)                            'splash' 'pop' 'tic' 'whoosh' 'latido' 'silbido' 'resbalon' 'golpe' 'choque' 'salto' 'caida' 'ding'
//                                        'moneda' 'error' 'bocina' 'motor' 'chispa' 'tambor' 'trueno' 'viento' 'silbato' 'aplauso'
(function (root) {
'use strict';
const F = root.FIESTA = root.FIESTA || {};
if (F.V3) return;
const T = root.THREE;
if (!T) { const nada = () => {}; F.V3 = { listo: () => false, cuadro: () => false, musica: nada, pista: nada, callar: nada, sfx: nada, activo: false }; return; }
const q = (() => { try { return new URLSearchParams(location.search); } catch (e) { return null; } })();
let ok = !!T && !(q && q.get('plano') === '1');
let ren = null, glc = null, velo = null, pendiente = false, visto = false, ultimoCuadro = 0;

function iniciar() {
  if (ren || !ok) return !!ren;
  try {
    glc = document.createElement('canvas');
    glc.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:0;display:none';
    document.body.insertBefore(glc, document.body.firstChild);
    // Viñeta: oscurece apenas las esquinas para que la vista vaya al centro. CSS puro, no cuesta un pase de render.
    velo = document.createElement('div');
    velo.style.cssText = 'position:fixed;pointer-events:none;z-index:0;display:none;background:radial-gradient(ellipse at 50% 46%,rgba(18,10,48,0) 56%,rgba(18,10,48,.3) 100%)';
    glc.after(velo);
    const c = document.getElementById('c'); if (c) { c.style.position = 'relative'; c.style.zIndex = '1'; }
    ren = new T.WebGLRenderer({ canvas: glc, antialias: true, alpha: false, powerPreference: 'high-performance' });
    ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
    // r128 sin gestión de color: los hex se usan tal cual (salida lineal), así se ven como en el 2D y no lavados
  } catch (e) { ok = false; ren = null; if (glc) glc.remove(); return false; }
  return true;
}
function listo() { return ok && iniciar(); }

/* el canvas WebGL sigue al lienzo del motor (tamaño y posición en la página) */
function ajustar() {
  const c = document.getElementById('c'); if (!c || !ren) return null;
  const r = c.getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
  glc.style.left = r.left + 'px'; glc.style.top = r.top + 'px'; glc.style.width = r.width + 'px'; glc.style.height = r.height + 'px';
  for (const k of ['left', 'top', 'width', 'height']) velo.style[k] = glc.style[k];
  if (glc.width !== w || glc.height !== h) ren.setSize(w, h, false);
  return { w: w, h: h, cw: c.width, ch: c.height };
}

/* engine.js postSNES: ¿hubo 3D en este cuadro? Entonces OUTX se limpia y s2 va encima sin trama */
function cuadro(OUTX) {
  const hubo = pendiente; pendiente = false;
  if (glc) velo.style.display = glc.style.display = hubo ? 'block' : 'none';
  if (hubo) ultimoCuadro = performance.now(); else if (mus && performance.now() - ultimoCuadro > 300) callar();   // se cerró el minijuego: la música se va con él
  if (hubo && OUTX) { OUTX.save(); OUTX.setTransform(1, 0, 0, 1, 0, 0); OUTX.clearRect(0, 0, OUTX.canvas.width, OUTX.canvas.height); OUTX.restore(); }
  return hubo;
}

/* ───────────── materiales ───────────── */
let grad = null;
function gradiente() {
  if (grad) return grad;
  const d = new Uint8Array([68, 68, 68, 255, 122, 122, 122, 255, 173, 173, 173, 255, 222, 222, 222, 255, 255, 255, 255, 255]);
  grad = new T.DataTexture(d, 5, 1, T.RGBAFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.generateMipmaps = false; grad.needsUpdate = true;
  return grad;
}
const MATS = {};
function toon(col, op) {
  op = op || {};
  const k = col + '|' + op.emI + '|' + (op.em || '') + '|' + (op.op || 1) + '|' + (op.plano ? 1 : 0);
  if (MATS[k] && !op.nuevo) return MATS[k];
  const m = new T.MeshToonMaterial({ color: new T.Color(col), gradientMap: gradiente() });
  // Luz de contorno y reflejo satinado sobre las superficies curvas.
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
      vec3 vista = normalize(vViewPosition);
      float filo = pow(1.0 - clamp(dot(normal, vista), 0.0, 1.0), 3.0);
      float brillo = smoothstep(.925, .997, dot(normal, normalize(vec3(-.38,.54,.79))));
      outgoingLight *= mix(vec3(.84,.84,1.04),vec3(1.,.98,.93),smoothstep(-.7,.6,normal.y));
      outgoingLight += vec3(.24,.29,.34)*filo*smoothstep(-.4,.7,normal.y) + vec3(.12,.10,.08)*brillo;
      gl_FragColor = vec4(outgoingLight, diffuseColor.a);
    `);
  };
  if (op.em) { m.emissive = new T.Color(op.em); m.emissiveIntensity = op.emI || 1; }
  if (op.op != null && op.op < 1) { m.transparent = true; m.opacity = op.op; }
  if (op.nuevo) return m;
  return MATS[k] = m;
}
const TINTA = new T.MeshBasicMaterial({ color: 0x14101c, side: T.BackSide });
function borde(mesh, g) {
  const b = new T.Mesh(mesh.geometry, TINTA); b.scale.setScalar(1 + (g || .08)); b.castShadow = false; b.userData.borde = 1;
  mesh.add(b); return mesh;
}
function malla(geo, col, op) {
  op = op || {};
  const m = new T.Mesh(geo, op.mat || toon(col, op)); m.castShadow = op.sombra !== false; m.receiveShadow = !!op.recibe;
  if (op.borde !== false) borde(m, op.g);
  return m;
}

/* ───────────── escena ───────────── */
// Complementos rígidos en coordenadas del objeto. Una geometría con color por
// vértice por diseño, compartida entre copias de la misma escena.
const moldes = new Map();
const bases = {};
function detalle(padre, clave, construir) {
  let molde = moldes.get(clave);
  if (!molde) {
    const xyz=[], normales=[], colores=[], indices=[];
    const transform = new T.Object3D(), normal = new T.Matrix3(), v = new T.Vector3();
    function pieza(tipo,c,x,y,z,w,h,d,rz=0,ry=0,rx=0) {
      if (!bases[tipo]) bases[tipo] = {
        caja:()=>new T.BoxGeometry(), oval:()=>new T.SphereGeometry(.5,10,7),
        cilindro:()=>new T.CylinderGeometry(.5,.5,1,16), aro:()=>new T.TorusGeometry(.5,.045,5,24)
      }[tipo]();
      const geo=bases[tipo], a=geo.attributes, color=new T.Color(c), base=xyz.length/3;
      transform.position.set(x,y,z);
      transform.rotation.set(rx,ry,rz,'YXZ');
      transform.scale.set(w,h,d);
      transform.updateMatrix();
      normal.getNormalMatrix(transform.matrix);
      for(let i=0;i<a.position.count;i++) {
        v.fromBufferAttribute(a.position,i).applyMatrix4(transform.matrix);
        xyz.push(v.x,v.y,v.z);
        v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
        normales.push(v.x,v.y,v.z);
        colores.push(color.r,color.g,color.b);
      }
      for(const i of geo.index.array) indices.push(base+i);
    }
    const caja=(...args)=>pieza('caja',...args);
    const oval=(...args)=>pieza('oval',...args);
    const tubo=(c,x,y,z,d,h,rz=0,ry=0,rx=0)=>pieza('cilindro',c,x,y,z,d,h,d,rz,ry,rx);
    const aro=(c,x,y,z,d,rx=0,ry=0,grosor=d)=>pieza('aro',c,x,y,z,d,d,grosor,0,ry,rx);
    construir({caja,oval,tubo,aro});
    const geo=new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normales,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colores,3));
    const mat=toon('#ffffff',{nuevo:true});
    mat.vertexColors=true;
    molde=new T.Mesh(geo,mat);
    molde.name=clave;
    molde.receiveShadow=true;
    moldes.set(clave,molde);
  }
  const copia=molde.clone();
  padre.add(copia);
  return copia;
}

// Escenografía fuera de la zona de colisión. Un lote por forma, incluso en los
// recorridos largos. Las coordenadas de cada set están en metros del juego.
function ambientar(scene, juego, op = {}) {
  const lotes = {}, pose = new T.Object3D(), crema = 0xfff1cc, madera = 0x94452e;
  const colores = [0xff4761, 0xffbf22, 0x16bfb5, 0x5366d9];
  // Una transformación por conjunto articulado. Conservamos las matrices
  // de reposo para que la brisa no acumule errores ni dependa de los FPS.
  const grupos = [];
  let grupo = null;
  function mover(x,y,z,modo,fase) {
    grupo = { x,y,z,modo,fase, piezas: [] };
    grupos.push(grupo);
  }
  function pieza(tipo, c, x,y,z, w,h,d, rz=0, ry=0, rx=0) {
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(rx,ry,rz,'YXZ');
    pose.updateMatrix();
    const lista = lotes[tipo] || (lotes[tipo] = []);
    if (grupo) grupo.piezas.push([tipo,lista.length]);
    lista.push([pose.matrix.clone(), c]);
  }
  const caja = (...a) => pieza('bloque', ...a);
  const ovo = (...a) => pieza('oval', ...a);
  const tubo = (...a) => pieza('poste', ...a);
  function jardin(x,y,z,c) {
    tubo(0xc05b40,x,y+.45,z,1.35,.9,1.35);
    tubo(crema,x,y+.73,z,1.45,.14,1.45);
    tubo(0x513237,x,y+.91,z,1.21,.06,1.21);
    mover(x,y+.9,z,'hojas',x*.34+z*.2);
    for(let i=0;i<11;i++) {
      const a=i*2.4, r=i<6?.62:.34;
      ovo([0x12876a,0x52bc53,0x99ce36][i%3],x+r*Math.cos(a),y+(i<6?1.26:1.75),z+r*Math.sin(a),.53,1.89,.23,i<6?-1.07:-.42,-a);
    }
    for(let i=0;i<3;i++) {
      const px=x+.52*Math.cos(2.1*i), py=y+1.94+i*.26, pz=z+.52*Math.sin(i*2.1);
      for(let j=0;j<5;j++) {
        const a=j*1.257;
        ovo(c,px+.16*Math.cos(a),py+.1*Math.sin(a),pz-.13*Math.sin(a),.28,.29,.26);
      }
      ovo(0xffcd28,px,py+.1,pz+.1,.22,.21,.23);
    }
    grupo=null;
  }
  function toldo(x,z,c) {
    caja(madera,x,.66,z,3.8,1.32,1.75);
    for(let i=-4;i<=4;i++) {
      const px=x+i*.46, color=i%2?crema:c;
      caja(color,px,3.33,z,.465,.17,2.52,0,0,.24);
      ovo(color,px,2.98,z+1.19,.47,.58,.21);
      caja(color,px,.66,z+.89,.43,1.21,.055);
      for(let j=0;j<3;j++) ovo(colores[(i+4+j)%3],px,1.58,z+.44*j-.2,.41,.42,.41);
    }
    for(const s of [-1,1]) tubo(madera,x+s*1.78,1.79,z,.13,3.56,.13);
    caja(crema,x,1.33,z,4.4,.15,2.08);
  }
  function playa(x,z,c) {
    tubo(madera,x,1.55,z,.13,3.1,.13);
    for(let i=0;i<12;i++) pieza('tela',i%2?crema:c,x,2.83,z,2.07,1,2.07,0,i*Math.PI/6);
    ovo(0xffb624,x,3.35,z,.29,.32,.29);
    for(let j=-1;j<=1;j++) {
      caja(j?c:crema,x+j*.46,.055,z+2,.46,.08,3.38);
      for(const s of [-1,1]) caja(crema,x+j*.46,.103,z+2+s*1.39,.46,.025,.12);
    }
  }
  function farol(x,y,z) {
    tubo(0x263552,x,y+1.69,z,.16,3.38,.16);
    tubo(0x364669,x,y+.36,z,.48,.72,.48);
    for(const h of [3.1,4]) tubo(0x334067,x,y+h,z,.89,.17,.89);
    tubo(0xffda73,x,y+3.55,z,.69,.8,.69);
    pieza('techo',0x284161,x,y+4.32,z,1.17,.54,1.17);
    ovo(0xffb322,x,y+4.63,z,.22,.28,.22);
  }
  function estante(x,z,c) {
    for(const s of [-1,1]) caja(madera,x+1.32*s,1.8,z,.13,3.6,.89);
    for(let j=0;j<3;j++) {
      const y=.48+j*1.19;
      caja(0xda9155,x,y,z,2.88,.16,1);
      for(let i=-2;i<=2;i++) {
        const px=x+i*.49,h=.56+.12*((i+2+j)%3);
        tubo((i+j)%2?c:0xed9043,px,y+.08+h/2,z,.42,h,.42);
        tubo(crema,px,y+.08+h/2,z,.43,.24,.43);
        tubo(0x294058,px,y+.12+h,z,.38,.12,.38);
      }
    }
  }
  // Vecinos en la acera, con gorras, camisetas y manos que saludan.
  function vecino(x,y,z,i,color) {
    const piel=[0xf8b77d,0xb86540,0x854433,0xe29a68][i%4];
    const pelo=i%2?0x352338:0x532e29;
    const fase=x*1.65+z;
    for(const lado of [-1,1]) {
      tubo(0x263552,x+lado*.16,y+.29,z,.23,.48,.23);
      ovo(crema,x+lado*.16,y+.11,z+.06,.31,.23,.45);
    }
    mover(x,y+.45,z,'aficion',fase);
    ovo(color,x,y+.77,z,.82,.9,.61);
    tubo(crema,x,y+.75,z,.77,.13,.61);
    ovo(piel,x,y+1.43,z,.96,.96,.92);
    ovo(pelo,x,y+1.62,z-.09,1.02,.76,.98);
    for(const lado of [-1,1]) {
      ovo(piel,x+lado*.46,y+1.42,z,.17,.22,.19);
      ovo(0x291e34,x+lado*.17,y+1.45,z+.433,.084,.144,.073);
      ovo(piel,x+lado*.47,y+.98,z,.24,.63,.24,-lado*.85);
      ovo(piel,x+lado*.68,y+1.23,z,.27,.3,.28);
    }
    ovo(0x702d38,x,y+1.28,z+.435,.17,.12,.065);
    if(i%2) {
      ovo(color,x,y+1.84,z,1.04,.5,.99);
      ovo(crema,x,y+1.77,z+.41,.96,.085,.58);
      ovo(0xffc225,x,y+2.09,z,.14,.12,.14);
    } else for(let j=-2;j<=2;j++) ovo(pelo,x+j*.2,y+1.87-j*j*.05,z+.19,.4,.4,.46);
    grupo=null;
  }
  function feria(z,altura,r) {
    const n=24, paso=r*2/n;
    for(let i=0;i<n;i++) {
      const x=-r+(i+.5)*paso, y=altura+1.3*x*x/(r*r);
      caja(0x382846,x,y,z,paso+.03,.045,.045,Math.atan(2.6*x/(r*r)));
      mover(x,y,z,'bandera',x*.63);
      if(i%2===0) {
        tubo(0x41415c,x,y-.075,z,.11,.15,.11);
        ovo(0xffe083,x,y-.22,z,.23,.29,.23);
      } else {
        for(let j=0;j<5;j++) caja(colores[(i>>1)%4],x,y-.068-j*.125,z,.62-j*.113,.135,.04);
      }
      grupo=null;
    }
  }
  if(juego==='mecate') {
    feria(-6.3,3.54,10);
    for(const lado of [-1,1]) {
      jardin(lado*7.9,.26,-6.2,0xff4277);
      for(let j=0;j<3;j++) vecino(lado*(3.52+j*1.49),.26,-6.48,j+(lado>0?1:0),colores[(j+(lado>0?2:0))%4]);
    }
  }
  if(juego==='abuela') feria(-5.4,5.25,10);
  if(juego==='cava') {
    for(const lado of [-1,1]) {
      playa(15.3*lado,-6.5,lado>0?0xfd574e:0x1e90de);
      for(let j=0;j<3;j++) vecino(lado*(13.9+j*1.5),0,-5,j,lado>0?0xff6845:0x258cea);
    }
  }
  const tribunas={futbolito:11.2,chocones:12.45,bolas:13.6,toro:13.9,chancla:11.8,cotufas:12.3};
  if(tribunas[juego]) for(const lado of [-1,1]) {
    const z=-tribunas[juego],x=lado*8.6,c=lado>0?0xf64850:0x278dea;
    caja(0x613c42,x,.23,z,6.6,.46,1.42);
    caja(crema,x,.47,z,6.7,.1,1.54);
    for(let j=-1;j<=1;j++) vecino(x+j*1.88,.52,z,j+1+(lado>0?1:0),j?c:0xffae28);
    caja(c,x,.37,z+.78,6.42,.42,.12);
    for(let j=-3;j<=3;j++) caja(crema,x+j*.85,.37,z+.85,.26,.4,.035,-.48);
  }
  // Bodegones: cestas de cítricos y racimos en vez de una fila más de latas.
  function frutero(x,z) {
    tubo(0x9b5231,x,3.19,z,1.06,.39,.87);
    for(let j=0;j<3;j++) tubo(0xffc87a,x,3.05+j*.14,z,1.09,.046,.91);
    for(let j=0;j<7;j++) {
      const a=j*2.4,r=j<5?.31:.14;
      ovo(j%3?0xff8124:0x97ce31,x+Math.cos(a)*r,j<5?3.47:3.72,z+Math.sin(a)*r,.39,.4,.39);
    }
    for(const lado of [-1,1]) ovo(0x23845c,x+.23*lado,3.93,z,.2,.68,.18,-lado*.91);
  }
  // Motivos y separaciones laterales según el encuadre de cada cancha.
  const patios = {
    futbolito:[20,7,0xf54b37], bombita:[17.4,7,0xf93277], bolas:[16,9,0xff8844],
    chancla:[17,6,0xff5348], patilla:[14,6,0xff4063], toro:[22,8,0xffc225],
    cotufas:[15.7,7,0xfb3c53], alcabala:[14.8,6,0xff9827], cola:[14,5,0xff548c],
    hallacas:[11.9,6,0xba242e], abuela:[9.6,4,0xf34787], tequeno:[13,5,0xffae26],
    harina:[19.3,8,0x39baca], perro:[6.5,4,0x37b9ad], silbon:[17,7,0x735498]
  };
  for(const s of [-1,1]) {
    const p=patios[juego];
    if(p) {
      const [r,d,c]=p,x=s*r;
      jardin(x,0,d,c);
      jardin(x,0,-d,c);
      if(['perro','hallacas','abuela','tequeno','harina'].includes(juego)) { estante(x,-.7,c); frutero(x-.7,-.7); frutero(x+.7,-.7); }
      else if(['futbolito','bombita','toro','cotufas','cola'].includes(juego)) toldo(x+s*1.55,-d*.48,s>0?c:0x14acbe);
      else farol(x,0,-d*.39);
    }
    if(juego==='chocones') {
      playa(s*22.6,-5,s>0?0xff5b51:0x13bebe);
      jardin(s*21,0,3,0xff4860);
      playa(s*22,7,s>0?0x287ce5:0xffae25);
      toldo(s*14,-14,0x08b5b3);
    }
    if(juego==='cerro') for(let j=0;j<9;j++) {
      const x=s*(11.6+Math.sin(j)), y=j*6.4;
      // Salientes irregulares con bromelias y roca a la vista.
      const ancho=3.3+.6*Math.sin(x);
      ovo(0x684039,x+s*.68,y-3.1,-5.7,ancho+1.6,9.3,4.6);
      ovo(0x714840,x,y-1.6,-4,ancho,3.4,4);
      ovo(0x9b6552,x+s*.47,y-.7,-4,ancho+.55,1.8,4.6);
      ovo(0x6ab541,x,y,-4,ancho+.8,.7,4.3);
      mover(x,y,-4,'hojas',x);
      for(let k=-2;k<=2;k++) ovo(k%2?0x1b8255:0x42ae56,x+k*.29,y+.92,-4,.56,2.1,.35,-k*.56);
      for(let k=0;k<3;k++) ovo(k===2?0xffae25:0xe94345,x,y+1.35+k*.29,-3.82,.51-k*.1,.6,.49);
      grupo=null;
    }
    if(juego==='vagon') for(let i=-3;i<=3;i++) {
      if(i%2) {
        mover(s*17.82,3.54,i*1.66,'bandera',i*.5);
        tubo(0x536985,s*17.82,3.24,i*1.66,.08,.6,.08);
        caja(0xffaa24,s*17.82,2.9,i*1.66,.12,.12,.55);
        grupo=null;
      }
      caja(0x203551,s*17.82,1.83,i*1.66,.35,3.66,1.5);
      caja(i%2?0xffac20:crema,s*17.82,3.69,i*1.66,.38,.09,1.51);
    }
    if(juego==='mudanza') for(let i=0;i<8;i++) {
      const y=op.altura ? op.altura(-i*8) : i*8*.45;
      caja(0xb55a45,s*16,y/2-.15,-i*8,2,y+.3,2);
      jardin(s*16,y,-i*8,colores[i%4]);
    }
    if(juego==='bombillo'||juego==='bono') for(let i=0;i<6;i++) {
      const x=s*(6+12*i);
      farol(x,0,-14);
      jardin(x+1.7,0,-14,0xff5478);
    }
  }
  if (juego==='guaya') {
    // Seguir el relieve real bajo el teleférico.
    for(let i=-6;i<=9;i++) {
      const x=i*7, z=-16-4*Math.cos(i), y=op.suelo ? op.suelo(x,z) : -9;
      const alto=3.5+1.3*Math.sin(i*3.4);
      tubo(madera,x,y+alto*.45,z,.47,alto+1,.47);
      mover(x,y+alto*.72,z,'hojas',i*1.7);
      for(let j=0;j<3;j++) ovo([0x196752,0x20815c,0x46a754][j],x+j*.47,y+alto+j*.53,z,4.2-j*.68,2.4,3.8-j*.6);
      grupo=null;
    }
  }
  if(juego==='cuerda') {
    for(let i=0;i<34;i++) {
      const fila=i%2, x=-24+(i>>1)*2.9+fila*1.3+((i*13)%5)*.12;
      if(Math.abs(x-8)<1.5||Math.abs(x+9.5)<1.5||Math.abs(x+19)<1.5||Math.abs(x-13.5)<2||Math.abs(x+13.5)<1.2) continue;
      vecino(x,0,-6.6-fila*1.5,i,i%3 ? (x<0?0x278dea:0xf64850) : crema);
    }
  }
  if(['cuerda','cava'].includes(juego)) {
    const largo=4;
    for(let i=-3;i<=largo;i++) {
      const x=i*8,z=-18-4*Math.cos(i),y=-1.6;
      ovo(0xe4ac67,x,y,z,10,2.6,6);
      for(let j=-1;j<=1;j++) ovo(j?0x218c80:0x176f70,x+2*j,y+.7,z,5,j?3:6,4);
      tubo(madera,x+3,y+2.6,z,.24,5.2,.24,-.17);
      mover(x+3.43,y+5,z,'hojas',i);
      for(let k=0;k<8;k++) ovo(k%2?0x6bb73e:0x2a9353,x+3.43+Math.cos(k*.785),y+5,z+Math.sin(k*.785),3.1,.42,.78,.26,-k*.785);
      grupo=null;
    }
  }
  const formas = {
    bloque:()=>new T.BoxGeometry(), oval:()=>new T.SphereGeometry(.5,8,6),
    poste:()=>new T.CylinderGeometry(.5,.46,1,10), techo:()=>new T.ConeGeometry(.5,1,8),
    tela:()=>new T.ConeGeometry(1,1,3,1,true,0,Math.PI/6)
  };
  const meshes={};
  for(const [tipo,lista] of Object.entries(lotes)) {
    const mesh=new T.InstancedMesh(formas[tipo](),toon('#ffffff'),lista.length);
    mesh.name='Isla · '+juego+' · '+tipo;
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    lista.forEach(([m,c],i)=>{ mesh.setMatrixAt(i,m); mesh.setColorAt(i,new T.Color(c)); });
    meshes[tipo]=mesh;
    if (op.giro) mesh.rotation.y=op.giro;
    scene.add(mesh);
  }
  const cambio=new T.Matrix4(), local=new T.Matrix4(), resultado=new T.Matrix4();
  const activos=new Set();
  for(const g of grupos) for(const [tipo] of g.piezas) activos.add(meshes[tipo]);
  let ultimo=-1;
  return function animar(t, impulso=0, animo=null) {
    if(!grupos.length || Math.floor(t*30)===ultimo) return;
    ultimo=Math.floor(t*30);
    for(const g of grupos) {
      const {x,y,z,modo,fase}=g;
      const brisa=Math.sin(t*2.2+fase)+.32*Math.sin(t*4.6+fase*1.5);
      let dy=0;
      if(modo==='aficion') {
        const salto=Math.max(0,Math.sin(t*5+fase));
        const aliento=animo ? animo[x<0?0:1] : impulso;
        dy=(.065+aliento*.18)*salto;
        cambio.makeRotationZ(.092*Math.sin(t*3+fase));
      } else if(modo==='bandera') cambio.makeRotationX(.19+.25*brisa);
      else cambio.makeRotationZ(.057*brisa);
      cambio.setPosition(x,y+dy,z);
      local.makeTranslation(-x,-y,-z);
      cambio.multiply(local);
      for(const [tipo,i] of g.piezas) {
        resultado.multiplyMatrices(cambio,lotes[tipo][i][0]);
        meshes[tipo].setMatrixAt(i,resultado);
      }
    }
    for(const mesh of activos) mesh.instanceMatrix.needsUpdate=true;
  };
}

/* ───────────── vida de los jugadores: polvo, aterrizajes y toma final ───────────── */
const jugadores = [];
function registrar(p, pj, op) {
  const J = { pj: pj, fijo: !!(op && op.fijo), x: null, y: 0, z: 0, v: 0, vy: 0, paso: 0, gana: false };
  // En la toma final el ganador lo anima el kit: lo que pida el juego se ignora para que las dos animaciones no se peleen.
  for (const k of ['anim', 'uno', 'cara', 'rumbo', 'mirar', 'mirarA', 'impacto', 'volar', 'update']) {
    const f = pj[k]; if (typeof f !== 'function') continue;
    pj[k] = function () { return J.gana && !J.kit ? pj : f.apply(pj, arguments); };
  }
  jugadores[p] = J;
  return pj;
}
const POLVO = 90;
function crearPolvo(scene) {
  const m = new T.InstancedMesh(ICO(.5, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false }), POLVO);
  m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.name = 'Polvo'; scene.add(m);
  const l = [], o = new T.Object3D();
  return {
    soltar: (x, y, z, vx, vz, r) => { if (l.length < POLVO) l.push({ x, y, z, vx, vz, r, t: 0, vida: .34 + Math.random() * .2 }); },
    update: (dt) => {
      let n = 0;
      for (let i = l.length - 1; i >= 0; i--) {
        const p = l[i]; p.t += dt; if (p.t >= p.vida) { l.splice(i, 1); continue; }
        const roce = Math.pow(.04, dt); p.vx *= roce; p.vz *= roce;
        p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * .9;
      }
      for (const p of l) {                                        // crece de golpe y se deshace
        const u = p.t / p.vida, e = p.r * (u < .3 ? .4 + 2 * u : 1.43 * (1 - u));
        o.position.set(p.x, p.y, p.z); o.scale.setScalar(Math.max(.001, e)); o.updateMatrix(); m.setMatrixAt(n++, o.matrix);
      }
      m.count = n; m.instanceMatrix.needsUpdate = true;
    }
  };
}

function escena(op) {
  op = op || {};
  if (!listo()) return null;
  moldes.clear();
  jugadores.length = 0;
  const scene = new T.Scene();
  const ambiente = op.juego && ambientar(scene, op.juego, op);
  let tiempo = 0;
  if (op.fondo) scene.background = op.fondo instanceof T.Texture ? op.fondo : new T.Color(op.fondo);
  if (op.niebla) scene.fog = new T.Fog(op.niebla[0], op.niebla[1], op.niebla[2]);
  const fovBase = op.fov || 34;
  const camera = new T.PerspectiveCamera(fovBase, 16 / 9, .5, 400);
  const hemi = new T.HemisphereLight(0xffffff, 0x8a7a6a, .85), sol = new T.DirectionalLight(0xffffff, .9);
  sol.position.set(-12, 26, 14); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); const sc = sol.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80;
  sol.shadow.bias = -0.0006; sol.shadow.normalBias = .02;
  scene.add(hemi, sol, sol.target);
  const suave = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let mira = new T.Vector3(), base = new T.Vector3(), shake = 0, enc = null, aspecto = 16 / 9;
  const v = new T.Vector3();
  const etiquetas = [];
  const polvo = crearPolvo(scene), foco = new T.Vector3(), camF = new T.Vector3();
  let fovReal = camera.fov, relojF = 0;
  /* cámara de grupo: parte del encuadre del juego y se cierra sobre los jugadores cuando están juntos, sin salirse nunca del encuadre original */
  const grupo = { min: 1, z: 1, x: 0, f: 0 }, baseG = new T.Vector3(), miraG = new T.Vector3();
  function camaraGrupo(dt) {
    baseG.copy(base); miraG.copy(mira);
    if (suave || grupo.min >= 1 || !enc) return;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, hay = 0;
    for (const J of jugadores) {
      if (!J) continue;
      let ver = true; for (let a = J.pj.g; a; a = a.parent) if (a.visible === false) { ver = false; break; }
      if (!ver) continue;
      J.pj.g.getWorldPosition(v); hay++;
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
    }
    let z = 1, x = 0, f = 0;
    if (hay && !F.V3.entrada) {
      const si = Math.sin(enc.i), h = Math.max(enc.h, enc.w / aspecto), w = h * aspecto;          // lo que de verdad se ve en el plano de la mira
      z = Math.max(grupo.min, Math.min(1, Math.max((x1 - x0 + 9) / w, ((z1 - z0) * si + 8) / h)));
      const mx = (1 - z) * w / 2, mf = (1 - z) * h / 2 / Math.max(.35, si);
      x = Math.max(-mx, Math.min(mx, (x0 + x1) / 2 - mira.x)); f = Math.max(-mf, Math.min(mf, (z0 + z1) / 2 - mira.z));
    }
    const k = Math.min(1, dt * 1.7);
    grupo.z += (z - grupo.z) * k; grupo.x += (x - grupo.x) * k; grupo.f += (f - grupo.f) * k;
    miraG.x += grupo.x; miraG.z += grupo.f; baseG.sub(mira).multiplyScalar(grupo.z).add(miraG);
  }
  /* huellas de los jugadores: se leen de su posición, así ningún juego tiene que pedirlas */
  function huellas(dt) {
    for (const J of jugadores) {
      if (!J || J.fijo) continue;
      J.pj.g.getWorldPosition(v);
      let ver = true; for (let a = J.pj.g; a; a = a.parent) if (a.visible === false) { ver = false; break; }
      if (J.x === null || !ver) { J.x = v.x; J.y = v.y; J.z = v.z; J.v = J.vy = 0; continue; }
      const dx = v.x - J.x, dy = v.y - J.y, dz = v.z - J.z, vel = Math.hypot(dx, dz) / dt, vy = dy / dt;
      J.x = v.x; J.y = v.y; J.z = v.z;
      if (vel > 40 || Math.abs(vy) > 60) { J.v = J.vy = 0; continue; }          // lo reubicaron: no corrió
      const ux = dx / (vel * dt || 1), uz = dz / (vel * dt || 1), pisa = Math.abs(vy) < 1;
      if (pisa && vel > 3.2) {
        J.paso -= vel * dt;
        if (J.paso <= 0) { J.paso = 1.5; polvo.soltar(v.x - ux * .3, v.y + .14, v.z - uz * .3, -ux * 1.6, -uz * 1.6, .34 + vel * .018); }
      }
      if (pisa && J.v > 6 && vel < J.v * .35) for (let k = -1; k <= 1; k++) polvo.soltar(v.x + J.ux * .5, v.y + .14, v.z + J.uz * .5, J.ux * 3 + k * J.uz * 2, J.uz * 3 - k * J.ux * 2, .5);   // frenazo
      if (J.vy < -5 && vy > -1) for (let k = 0; k < 7; k++) polvo.soltar(v.x, v.y + .12, v.z, Math.cos(k * .9) * 4, Math.sin(k * .9) * 4, .5);   // cayó de un salto
      J.v = J.v * .6 + vel * .4; J.vy = vy; if (vel > .5) { J.ux = ux; J.uz = uz; }
    }
    polvo.update(dt);
  }
  /* toma final: la cámara baja y se acerca a quien ganó, que baila mirando al público */
  function tomaFinal(f, dt) {
    const seVe = (J) => { for (let a = J.pj.g; a; a = a.parent) if (a.visible === false) return false; return true; };
    const g = f.ganan.map(p => jugadores[p]).filter(J => J && seVe(J));
    if (!g.length) return;
    // los demás no se quedan congelados: bajan la cabeza donde estén
    if (f.t > .5) for (const J of jugadores) if (J && !J.fijo && g.indexOf(J) < 0 && seVe(J)) { J.gana = J.kit = true; J.pj.anim('triste').cara('triste').update(dt); J.kit = false; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; foco.set(0, 0, 0);
    for (const J of g) {
      J.pj.g.getWorldPosition(v); foco.addScaledVector(v, 1 / g.length);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
      if (!J.fijo && f.t > .5) {
        J.gana = J.kit = true;
        J.pj.anim(jugadores.indexOf(J) % 2 ? 'victoria' : 'campeon').cara('feliz').rumbo(Math.atan2(baseG.x - v.x, baseG.z - v.z) - (J.pj.g.parent && J.pj.g.parent !== scene ? J.pj.g.parent.rotation.y : 0)).update(dt);
        J.kit = false;
      }
    }
    if (Math.max(x1 - x0, z1 - z0) > 9) {               // ganadores muy separados: un plano que los junte no enseña a nadie; va al primero
      g[0].pj.g.getWorldPosition(foco); x0 = x1 = foco.x; z0 = z1 = foco.z;
    }
    if (suave || esc.toma === false) return;            // esc.toma = false: hay un techo o un cartel que taparía al ganador
    const u = Math.max(0, Math.min(1, (f.t - .55) / .9)), k = u * u * (3 - 2 * u); if (!k) return;
    const ancho = Math.min(16, Math.max(x1 - x0, z1 - z0)), d = 11 + ancho * .9;
    foco.y += 1.7;
    camF.copy(baseG).sub(miraG); const plano = Math.hypot(camF.x, camF.z) || 1, giro = Math.atan2(camF.x, camF.z) + .22 * Math.sin(f.t * .5);
    const inc = Math.min(.42, Math.atan2(camF.y, plano));
    camF.set(Math.sin(giro) * Math.cos(inc), Math.sin(inc), Math.cos(giro) * Math.cos(inc)).multiplyScalar(d * 34 / camera.fov).add(foco);
    camera.position.lerp(camF, k); v.copy(miraG).lerp(foco, k); camera.lookAt(v); return true;
  }
  const esc = {
    scene: scene, camera: camera, luces: { hemi: hemi, sol: sol },
    /* encuadre: que quepa un rectángulo de ancho x alto (mundo) centrado en `mira`, mirando con `inclinacion` rad hacia abajo */
    encuadrar: function (ancho, alto, m, incl) { enc = { w: ancho, h: alto, m: m || new T.Vector3(), i: incl || .86 }; aplicar(); },
    grupo: function (min) { grupo.min = min; },
    sacudir: function (k) { if (!suave) shake = Math.max(shake, k); },
    proyectar: function (x, y, z) {
      v.set(x, y, z).project(camera);
      const f = typeof gameLeft === 'function' ? gameLeft() : 0, gw = typeof GAME_VIEW === 'object' ? GAME_VIEW.width : 800;   // globales léxicos de engine.js
      return { x: f + (v.x + 1) / 2 * gw, y: (1 - v.y) / 2 * 600 };
    },
    // Cada etiqueta se coloca cerca de sus pies, sin tapar las ya dibujadas ni el marcador.
    aviso: function (cx, y, mensaje, color, restante) {
      const tam = Math.min(20, (GAME_VIEW.width - 80) / Math.max(1, mensaje.length));
      const ancho = Math.min(GAME_VIEW.width - 26, Math.ceil(tw(mensaje, tam)) + 44);
      const x = cx - ancho / 2;
      ctx.save();
      ctx.globalAlpha = Math.min(1, restante * 6);
      rr(x, y - 17, ancho, 34, 13, '#141933', 2);
      rr(x + 7, y - 10, 5, 20, 2, color, 0);
      rr(x + ancho - 12, y - 10, 5, 20, 2, color, 0);
      txt(mensaje, cx, y + 1, tam, '#fffdf2', 0, true);
      ctx.restore();
    },
    etiqueta: function (pt, nombre, mio, carga, color, puntos) {
      const texto = (mio ? 'TÚ' : nombre) + (puntos == null ? '' : ' · ' + puntos);
      const w = Math.max(36, Math.ceil(tw(texto, 13)) + (color ? 22 : 14));
      const left = gameLeft(), right = left + GAME_VIEW.width;
      const x = Math.max(left + w / 2, Math.min(right - w / 2, pt.x));
      const y0 = Math.max(78, Math.min(580, pt.y));
      let y = y0;
      for (let i = 0; i <= etiquetas.length * 2; i++) {
        const cy = y0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 24;
        if (cy < 78 || cy > 580) continue;
        if (!etiquetas.some(e => Math.abs(e.x - x) < (e.w + w) / 2 && Math.abs(e.y - cy) < 23)) { y = cy; break; }
      }
      etiquetas.push({ x, y, w });
      if (mio) {
        rr(x - w/2, y - 10, w, 20, 8, '#ffe14d', 2);
        txt(texto, x, y, 13, '#141029', 0, true);
        if (carga != null && carga < 1) {
          rr(x - 16, y + 7, 32, 5, 2, '#141029', 0);
          if (carga > .06) rr(x - 15, y + 8, 30 * carga, 3, 1, '#56ffcb', 0);
        }
      } else if (nombre) {
        ctx.save(); ctx.globalAlpha = .83;
        rr(x-w/2, y-10, w, 20, 8, '#182037', 0);
        ctx.restore();
        if (color) rr(x-w/2+4, y-6, 4, 12, 2, color, 0);
        txt(texto, x+(color ? 3 : 0), y, 13, '#fffdf2', 0, true);
      }
    },
    render: function (dt) {
      etiquetas.length = 0;
      const a = ajustar(); if (!a) return false;
      const asp = a.w / a.h; if (Math.abs(asp - aspecto) > 1e-3) { aspecto = asp; aplicar(); }
      shake = Math.max(0, shake - (dt == null ? 1 / 60 : dt) * 2.6);
      const t = performance.now() / 1000;
      tiempo += Math.min(.1, Math.max(0, dt == null ? 1/60 : dt));
      if (!suave && ambiente) ambiente(tiempo, Math.min(1,shake), esc.animo);
      const real = Math.min(.05, Math.max(0, t - relojF)); relojF = t;
      if (dt > 0 || dt == null) huellas(dt == null ? 1 / 60 : dt);
      // Golpe de cámara: la fuerza va al cuadrado (los toques chicos casi no molestan) y suma giro y acercamiento.
      const golpe = shake * (.4 + .6 * Math.min(1, shake)), lejos = Math.max(.6, base.distanceTo(mira) / 34);
      camaraGrupo(dt == null ? 1 / 60 : dt);
      camera.position.copy(baseG).add(v.set(Math.sin(t * 61) * golpe * .34 * lejos, Math.cos(t * 53) * golpe * .3 * lejos, 0));
      const fov = fovBase * (1 - .045 * Math.min(1, golpe));
      if (Math.abs(fov - fovReal) > .01) { camera.fov = fovReal = fov; camera.updateProjectionMatrix(); }
      // Travelling de entrada durante la cuenta. Termina antes del primer input.
      if (!suave && F.V3.entrada > 0) {
        const u = Math.max(0,(F.V3.entrada-.12)/.88);
        const curva = u*u*(3-2*u);
        camera.position.sub(mira).multiplyScalar(1+.2*curva).add(mira);
        camera.position.x += base.distanceTo(mira)*.13*curva;
      }
      camera.up.set(suave ? 0 : Math.sin(t * 47) * golpe * .022, 1, 0);
      if (!F.V3.final) for (const J of jugadores) if (J) J.gana = false;
      if (!(F.V3.final && tomaFinal(F.V3.final, real))) camera.lookAt(miraG);
      ren.render(scene, camera);
      pendiente = true; visto = true; F.V3.encima = true;
      if (typeof ctx !== 'undefined' && ctx && typeof gameLeft === 'function') {   // la zona del juego en el lienzo pixelado queda transparente
        ctx.save(); ctx.clearRect(gameLeft() - 2, -2, GAME_VIEW.width + 4, 604); ctx.restore();
        // En la toma del ganador sobran los letreros del juego: se recorta todo lo que dibuje encima (carta.js envuelve el dibujo en save/restore).
        if (F.V3.final && F.V3.final.t > .7) { ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip(); }
      }
      return true;
    }
  };
  function aplicar() {
    if (!enc) return;
    camera.aspect = aspecto; camera.updateProjectionMatrix();
    const vf = fovBase * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspecto);
    const dW = enc.w / 2 / Math.tan(hf / 2), dH = enc.h / 2 / Math.tan(vf / 2), d = Math.max(dW, dH) * 1.02;
    mira.copy(enc.m); base.set(enc.m.x, enc.m.y + Math.sin(enc.i) * d, enc.m.z + Math.cos(enc.i) * d);
  }
  return esc;
}

/* ───────────── personajes low poly ───────────── */
// look por id (los mismos colores que fiesta-personajes.js: piel, camisa, pelo, pantalón, zapatos) + adornos 3D
const LOOK = {
  tu: { piel: '#e8b48a', pelo: 'rizos', peloC: '#2a1a14', pant: '#3a5a9a', zap: '#f4f4f4', extra: ['audifonos'] },
  mama: { piel: '#b07a58', pelo: 'mono', peloC: '#3a2418', pant: '#2a4aa8', zap: '#2a2a38', extra: ['aretes'] },
  abuela: { piel: '#f0c8a0', pelo: 'mono', peloC: '#d9d5df', pant: '#f5a0c0', zap: '#f5a0c0', extra: ['lentes', 'aretes'], baja: .92 },
  tio: { piel: '#c98a5a', pelo: 'liso', peloC: '#15110e', pant: '#2a2a34', zap: '#5a3a22', extra: ['bigote'], gordo: 1.2 },
  pana: { piel: '#d8a070', pelo: 'rizos', peloC: '#3a2418', pant: '#2a2a34', zap: '#e8553d', extra: ['gorra'], gorraC: '#ff8a3d', baja: .95 },
  prima: { piel: '#c98a68', pelo: 'rolos', peloC: '#4a2a1a', pant: '#c98a68', zap: '#ff8fc0', extra: ['panuelo', 'aretes'] },
  cobrador: { piel: '#c0845a', pelo: 'liso', peloC: '#1a1410', pant: '#2a3f8a', zap: '#6a4020', extra: ['casco'] },
  portu: { piel: '#e0a878', pelo: 'liso', peloC: '#1a1410', pant: '#3a3a44', zap: '#5a3a22', extra: ['bigote'], gordo: 1.15 }
};
const CAMISA = { tu: '#3fb0ff', mama: '#2fc4c9', abuela: '#f27fb0', tio: '#f2d23a', pana: '#8fd13f', prima: '#8a4fd0', cobrador: '#d94a3a', portu: '#e8d8a8' };
const G = {};   // geometrías compartidas (low poly: pocas caras, sombreado plano)
function geo(k, f) { return G[k] || (G[k] = f()); }
const ESF = (r, a, b) => geo('e' + r + a + b, () => new T.SphereGeometry(r, a, b));
const ICO = (r, d) => geo('i' + r + d, () => new T.IcosahedronGeometry(r, d));

function personaje(ch, camisa) {
  const L = LOOK[ch] || { piel: '#d8a070', pelo: 'liso', peloC: '#2a1a14', pant: '#3a3a44', zap: '#2a2a2a', extra: [] };
  const cam = camisa || CAMISA[ch] || '#ffd23f', gordo = L.gordo || 1, alto = L.baja || 1;
  const g = new T.Group(), cuerpo = new T.Group(); g.add(cuerpo);
  const plano = { plano: 1 };
  // piernas (pivote en la cadera)
  const pierna = (sx) => {
    const p = new T.Group(); p.position.set(sx * .2, .72, 0);
    const m = malla(geo('pierna', () => { const c = new T.CylinderGeometry(.13, .11, .58, 6); c.translate(0, -.29, 0); return c; }), L.pant);
    const z = malla(geo('zapato', () => { const c = new T.BoxGeometry(.24, .16, .36); c.translate(0, -.62, .06); return c; }), L.zap);
    p.add(m, z); cuerpo.add(p); return p;
  };
  const pI = pierna(-1), pD = pierna(1);
  // torso: un barril de 7 lados (más ancho si es gordo)
  const torso = malla(geo('torso' + gordo, () => { const c = new T.CylinderGeometry(.34 * gordo, .4 * gordo, .78, 7); c.translate(0, 1.1, 0); return c; }), cam);
  cuerpo.add(torso);
  // brazos (pivote en el hombro)
  const brazo = (sx) => {
    const b = new T.Group(); b.position.set(sx * (.42 * gordo + .04), 1.4, 0);
    const m = malla(geo('brazo', () => { const c = new T.CylinderGeometry(.1, .09, .55, 6); c.translate(0, -.27, 0); return c; }), cam);
    const mano = malla(ESF(.12, 6, 4), L.piel); mano.position.y = -.6;
    b.add(m, mano); cuerpo.add(b); return b;
  };
  const bI = brazo(-1), bD = brazo(1);
  // cabeza grande (chibi): icosaedro facetado
  const cab = new T.Group(); cab.position.y = 1.95; cuerpo.add(cab);
  const craneo = malla(ICO(.55, 1), L.piel, plano); craneo.scale.set(1, .95, .95); cab.add(craneo);
  const negro = toon('#14101c'), blanco = toon('#fffdf2');
  const ojo = (sx) => {
    const o = new T.Mesh(ESF(.1, 8, 6), blanco); o.position.set(sx * .2, .04, .47); o.scale.set(1, 1.25, .5);
    const n = new T.Mesh(ESF(.06, 6, 5), negro); n.position.set(0, -.01, .07); o.add(n); cab.add(o); return o;
  };
  const oI = ojo(-1), oD = ojo(1);
  const boca = new T.Mesh(geo('boca', () => new T.BoxGeometry(.2, .05, .05)), toon('#7a2430')); boca.position.set(0, -.22, .5); cab.add(boca);
  const nariz = new T.Mesh(ICO(.07, 0), toon(L.piel)); nariz.position.set(0, -.07, .54); cab.add(nariz);
  for (const sx of [-1, 1]) { const ca = new T.Mesh(ESF(.08, 6, 4), toon('#ff8fa0', { op: .7 })); ca.position.set(sx * .32, -.14, .43); ca.scale.set(1, .6, .4); cab.add(ca); }
  // pelo
  const peloM = toon(L.peloC);
  if (L.pelo === 'rizos') {
    for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2, r = .5; const m = malla(ICO(.2, 0), L.peloC); m.position.set(Math.cos(a) * r * .8, .38 + Math.sin(i * 2.3) * .05, Math.sin(a) * r * .7 - .08); cab.add(m); }
    const top = malla(ICO(.36, 0), L.peloC); top.position.set(0, .48, -.05); cab.add(top);
  } else if (L.pelo === 'mono') {
    const casq = malla(geo('casq', () => new T.SphereGeometry(.58, 8, 5, 0, Math.PI * 2, 0, Math.PI * .5)), L.peloC); casq.position.y = .02; casq.rotation.x = -.25; cab.add(casq);
    const mo = malla(ICO(.24, 0), L.peloC); mo.position.set(0, .5, -.38); cab.add(mo);
  } else if (L.pelo === 'rolos') {
    const casq = malla(geo('casq', () => new T.SphereGeometry(.58, 8, 5, 0, Math.PI * 2, 0, Math.PI * .5)), L.peloC); casq.rotation.x = -.2; cab.add(casq);
    for (let i = 0; i < 4; i++) { const r = malla(geo('rolo', () => new T.CylinderGeometry(.09, .09, .32, 6)), ['#ff8fc0', '#8fd8ff', '#ffe14d', '#b49cff'][i]); r.rotation.z = Math.PI / 2; r.position.set(-.24 + i * .16, .5, .05 - (i % 2) * .2); cab.add(r); }
  } else {
    const casq = malla(geo('casqL', () => new T.SphereGeometry(.585, 8, 5, 0, Math.PI * 2, 0, Math.PI * .42)), L.peloC); casq.rotation.x = -.35; cab.add(casq);
  }
  for (const x of L.extra) {
    if (x === 'audifonos') {
      const arco = malla(geo('arco', () => new T.TorusGeometry(.6, .05, 4, 12, Math.PI)), '#2a2a34'); arco.position.y = .05; cab.add(arco);
      for (const sx of [-1, 1]) { const cp = malla(geo('copa', () => new T.CylinderGeometry(.16, .16, .12, 8)), '#ffd23f'); cp.rotation.z = Math.PI / 2; cp.position.set(sx * .58, .02, 0); cab.add(cp); }
    } else if (x === 'gorra' || x === 'casco') {
      const col = x === 'gorra' ? L.gorraC : '#3a7fd0';
      const c = malla(geo('gorra', () => new T.SphereGeometry(.6, 8, 4, 0, Math.PI * 2, 0, Math.PI * .45)), col); c.position.y = .06; cab.add(c);
      const v = malla(geo('visera', () => new T.BoxGeometry(.5, .05, .32)), col); v.position.set(0, .2, x === 'gorra' ? -.62 : .62); cab.add(v);
    } else if (x === 'lentes') {
      for (const sx of [-1, 1]) { const l = new T.Mesh(geo('lente', () => new T.TorusGeometry(.13, .025, 4, 10)), negro); l.position.set(sx * .2, .05, .55); cab.add(l); }
    } else if (x === 'bigote') {
      const b = malla(geo('bigote', () => new T.BoxGeometry(.34, .08, .08)), L.peloC === '#d9d5df' ? '#d9d5df' : '#1a1410'); b.position.set(0, -.15, .53); cab.add(b);
    } else if (x === 'aretes') {
      for (const sx of [-1, 1]) { const a = new T.Mesh(geo('arete', () => new T.TorusGeometry(.06, .02, 4, 8)), toon('#ffd23f')); a.position.set(sx * .56, -.2, .05); a.rotation.y = Math.PI / 2; cab.add(a); }
    } else if (x === 'panuelo') {
      const p = malla(geo('panuelo', () => new T.TorusGeometry(.5, .07, 4, 12)), '#ff6fa8'); p.rotation.x = Math.PI / 2 - .3; p.position.y = .3; cab.add(p);
    }
  }
  cuerpo.scale.setScalar(alto);
  g.traverse((o) => { if (o.isMesh && !o.userData.borde) o.castShadow = true; });

  // animación: todo es función de (estado, fase); fase avanza con la velocidad
  let fase = Math.random() * 6, parp = 2 + Math.random() * 3, mojo = 0, tCel = 0, rumbo = 0;
  const pj = {
    g: g, cab: cab, manos: [bI, bD],
    /* estado: quieto | corre | carga | celebra | mojado ; op = {vel (0..1), rumbo (rad, hacia donde mira), tiembla} */
    mover: function (estado, dt, op) {
      op = op || {};
      const vel = op.vel || 0, t = performance.now() / 1000;
      fase += dt * (4 + 9 * vel);
      if (op.rumbo != null) { let d = op.rumbo - rumbo; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; rumbo += d * Math.min(1, dt * 12); }
      g.rotation.y = rumbo;
      const sw = Math.sin(fase) * Math.min(1, vel * 1.4), bote = Math.abs(Math.sin(fase)) * .12 * Math.min(1, vel * 1.5);
      pI.rotation.x = sw * .9; pD.rotation.x = -sw * .9;
      cuerpo.position.y = bote; cuerpo.rotation.x = vel * .18; cuerpo.rotation.z = 0;
      let aI = -sw * .8, aD = sw * .8, zI = .12, zD = -.12;
      if (estado === 'carga') { aI = aD = -2.9 + Math.sin(t * 9) * .06; zI = .35; zD = -.35; }
      else if (estado === 'celebra') { tCel += dt; aI = aD = -2.7 + Math.sin(t * 14) * .3; zI = .6; zD = -.6; cuerpo.position.y = Math.abs(Math.sin(t * 7)) * .5; }
      else if (estado === 'mojado') { aI = aD = .15; zI = .25; zD = -.25; cuerpo.rotation.x = .25; cuerpo.position.y = 0; pI.rotation.x = pD.rotation.x = 0; }
      if (op.tiembla) { cuerpo.rotation.z = Math.sin(t * 60) * .06; }
      bI.rotation.x += (aI - bI.rotation.x) * Math.min(1, dt * 14); bD.rotation.x += (aD - bD.rotation.x) * Math.min(1, dt * 14);
      bI.rotation.z += (zI - bI.rotation.z) * Math.min(1, dt * 14); bD.rotation.z += (zD - bD.rotation.z) * Math.min(1, dt * 14);
      cab.rotation.x = estado === 'mojado' ? .35 : estado === 'carga' ? -.25 : 0;
      cab.rotation.z = estado === 'quieto' ? Math.sin(t * 1.6) * .05 : 0;
      // ojos: parpadeo; susto (grandes) con la bombita; mojado (cerrados a medias)
      parp -= dt; const cierra = parp < .1; if (parp < 0) parp = 2 + Math.random() * 3;
      const oy = estado === 'mojado' ? .35 : cierra ? .12 : op.tiembla ? 1.5 : 1.25;
      oI.scale.y = oD.scale.y = oy;
      boca.scale.set(estado === 'celebra' || op.tiembla ? 1.3 : 1, estado === 'celebra' ? 3.5 : op.tiembla ? 3 : 1, 1);
      // mojado: la ropa se oscurece un poco (un solo material por pj: la camisa)
      const m = estado === 'mojado' ? 1 : 0; if (m !== mojo) { mojo = m; torso.material = toon(m ? oscurecer(cam, .65) : cam); }
    }
  };
  return pj;
}
function oscurecer(c, k) { const o = new T.Color(c); o.multiplyScalar(k); return '#' + o.getHexString(); }

/* ───────────── partículas (InstancedMesh) ───────────── */
function particulas(esc, max) {
  max = max || 400;
  const geos = { gota: ICO(.15, 0), confeti: geo('conf', () => new T.PlaneGeometry(.2, .13)), chispa: geo('chis', () => new T.OctahedronGeometry(.13, 0)) };
  const sis = {};
  for (const k in geos) {
    const m = new T.InstancedMesh(geos[k], new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, transparent: k === 'gota', opacity: k === 'gota' ? .9 : 1 }), max);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false;
    m.setColorAt(0, new T.Color()); m.count = 0; esc.scene.add(m);   // el búfer de color se crea con el count de ese momento: antes de bajarlo a 0
    sis[k] = { m: m, l: [] };
  }
  const o = new T.Object3D(), col = new T.Color();
  return {
    /* op = {k:'gota'|'confeti'|'chispa', cols:[...], vel, arriba, g, vida, esc} */
    soltar: function (x, y, z, n, op) {
      op = op || {}; const s = sis[op.k || 'gota'], cols = op.cols || ['#3fa9ff'];
      for (let i = 0; i < n && s.l.length < max; i++) {
        const a = Math.random() * Math.PI * 2, v = (op.vel || 5) * (.35 + Math.random() * .65);
        s.l.push({ x: x, y: y, z: z, vx: Math.cos(a) * v, vy: (op.arriba || 4) * (.5 + Math.random()), vz: Math.sin(a) * v, g: op.g == null ? 14 : op.g,
          t: 0, vida: (op.vida || 1) * (.6 + Math.random() * .6), r: Math.random() * 6, vr: (Math.random() - .5) * 12, s: (op.esc || 1) * (.6 + Math.random() * .8), c: cols[i % cols.length], suelo: op.suelo !== false });
      }
    },
    update: function (dt) {
      for (const k in sis) {
        const s = sis[k], l = s.l;
        for (let i = l.length - 1; i >= 0; i--) {
          const p = l[i]; p.t += dt;
          if (p.t > p.vida) { l.splice(i, 1); continue; }
          // Subpasos cortos y amortiguación por segundo, incluso a 30 Hz.
          for (let restante = dt; restante > 1e-8; restante -= 1 / 60) {
            const h = Math.min(restante, 1 / 60);
            p.vy -= p.g * h;
            if (k === 'confeti') {
              const drag = Math.pow(.985, h * 60);
              p.vx *= drag; p.vz *= drag; p.vy = Math.max(p.vy, -2.2);
              p.vx += Math.cos(p.r) * 3 * h;
            }
            p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h; p.r += p.vr * h;
            if (p.suelo && p.y < .03) {
              p.y = .03;
              p.vy = k === 'chispa' && p.vy < -1.5 ? -p.vy * .36 : 0;
              const roce = Math.pow(.8, h * 60);
              p.vx *= roce; p.vz *= roce;
            }
          }
        }
        for (let i = 0; i < l.length; i++) {
          const p = l[i], f = 1 - Math.max(0, (p.t - p.vida * .7) / (p.vida * .3));
          o.position.set(p.x, p.y, p.z); o.rotation.set(p.r, p.r * .7, p.r * .3); o.scale.setScalar(p.s * f); o.updateMatrix();
          s.m.setMatrixAt(i, o.matrix); s.m.setColorAt(i, col.set(p.c));
        }
        s.m.count = l.length; s.m.instanceMatrix.needsUpdate = true; if (s.m.instanceColor) s.m.instanceColor.needsUpdate = true;
      }
    }
  };
}

/* ───────────── audio ───────────── */
function volumen() { try { const o = JSON.parse(localStorage.getItem('minicaos-opts-v1')); return o || {}; } catch (e) { return {}; } }
function ac() { try { return typeof A === 'function' ? A() : (F.V3._ac || (F.V3._ac = new (root.AudioContext || root.webkitAudioContext)())); } catch (e) { return null; } }
let ruidoB = null;
function ruido(a) {
  if (ruidoB) return ruidoB;
  ruidoB = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = ruidoB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return ruidoB;
}
function sfx(k) {
  const a = ac(); if (!a) return; const vs = volumen().sfx; const V = vs >= 0 && vs <= 1 ? vs : 1; if (!V) return;
  const t = a.currentTime, out = a.createGain(); out.gain.value = V; out.connect(a.destination);
  const golpe = (f0, f1, dur, vol, tipo, q2) => {
    const s = a.createBufferSource(); s.buffer = ruido(a); const fl = a.createBiquadFilter(); fl.type = tipo || 'bandpass'; fl.Q.value = q2 || 1.2;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gg = a.createGain(); gg.gain.setValueAtTime(vol, t); gg.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(fl).connect(gg).connect(out); s.start(t); s.stop(t + dur + .02);
  };
  const tono = (f0, f1, dur, vol, tipo) => {
    const o = a.createOscillator(), gg = a.createGain(); o.type = tipo || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    gg.gain.setValueAtTime(vol, t); gg.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(gg).connect(out); o.start(t); o.stop(t + dur + .02);
  };
  if (k === 'splash') { tono(500, 90, .12, .35, 'sine'); golpe(3000, 300, .55, .5, 'bandpass', .8); golpe(900, 200, .35, .35, 'lowpass', 1); }
  else if (k === 'pop') { tono(700, 1300, .09, .18, 'triangle'); golpe(2500, 1500, .06, .15); }
  else if (k === 'tic') { tono(1600, 1500, .04, .12, 'square'); }
  else if (k === 'whoosh') { golpe(500, 2400, .22, .18, 'bandpass', 2); }
  else if (k === 'latido') { tono(90, 50, .14, .5, 'sine'); }
  else if (k === 'silbido') { tono(1500, 520, .7, .06, 'sine'); }                                  // algo que cae
  else if (k === 'resbalon') { tono(900, 1700, .1, .08, 'triangle'); golpe(1800, 900, .14, .12, 'bandpass', 3); }
  else if (k === 'golpe') { tono(160, 60, .16, .45, 'sine'); golpe(1200, 200, .12, .3, 'lowpass', 1); }   // golpe seco / caer al piso
  else if (k === 'choque') { tono(120, 50, .2, .5, 'square'); golpe(2500, 300, .3, .45, 'bandpass', .7); }  // choque fuerte (carros, cuerpos)
  else if (k === 'salto') { tono(300, 700, .16, .14, 'triangle'); }
  else if (k === 'caida') { tono(700, 160, .45, .12, 'triangle'); }
  else if (k === 'ding') { tono(1320, 1310, .35, .14, 'sine'); tono(1980, 1970, .25, .06, 'sine'); }      // acierto / punto
  else if (k === 'moneda') { tono(990, 990, .07, .12, 'square'); setTimeout(function () { sfx2(a, out, 1320); }, 70); }
  else if (k === 'error') { tono(180, 150, .3, .16, 'square'); }
  else if (k === 'bocina') { tono(420, 410, .35, .14, 'sawtooth'); tono(530, 520, .35, .1, 'sawtooth'); }
  else if (k === 'motor') { tono(70, 140, .5, .22, 'sawtooth'); golpe(400, 900, .5, .12, 'lowpass', 2); }
  else if (k === 'chispa') { golpe(6000, 3000, .25, .2, 'highpass', 1); }                                  // chisporroteo, aceite, electricidad
  else if (k === 'tambor') { tono(110, 55, .25, .5, 'sine'); golpe(800, 300, .08, .2, 'bandpass', 1); }
  else if (k === 'trueno') { golpe(300, 60, 1.2, .5, 'lowpass', .7); }
  else if (k === 'viento') { golpe(400, 1200, .9, .12, 'bandpass', 4); }
  else if (k === 'silbato') { tono(2400, 2350, .3, .1, 'square'); }
  else if (k === 'aplauso') { for (let i = 0; i < 6; i++) setTimeout(function () { const t2 = a.currentTime, s = a.createBufferSource(); s.buffer = ruido(a); const gg = a.createGain(); gg.gain.setValueAtTime(.12, t2); gg.gain.exponentialRampToValueAtTime(.001, t2 + .06); s.connect(gg).connect(out); s.start(t2); s.stop(t2 + .08); }, i * 70 + Math.random() * 40); }
}
function sfx2(a, out, f) { const t = a.currentTime, o = a.createOscillator(), gg = a.createGain(); o.type = 'square'; o.frequency.value = f; gg.gain.setValueAtTime(.12, t); gg.gain.exponentialRampToValueAtTime(.001, t + .15); o.connect(gg).connect(out); o.start(t); o.stop(t + .17); }

/* música: secuenciador pequeño (bajo + cuatro rasgueado + tambora + charrasca + melodía) por pistas en `PISTAS` */
const PISTAS = {
  // carnaval: calipso de El Callao / merengue rápido; I–IV–V–I en Re
  carnaval: { bpm: 132, acordes: [[50, 54, 57], [55, 59, 62], [57, 61, 64], [50, 54, 57]],
    mel: [74, 0, 76, 78, 0, 76, 74, 0, 71, 0, 74, 76, 0, 74, 71, 69, 71, 0, 74, 0, 76, 74, 71, 0, 73, 0, 76, 0, 74, 0, 0, 0] },
  // balcon (f_patilla): comparsa más rápida y pícara; I–vi–IV–V en Sol
  balcon: { bpm: 146, acordes: [[55, 59, 62], [52, 55, 59], [48, 52, 55], [50, 54, 57]],
    mel: [79, 0, 79, 81, 83, 0, 81, 79, 76, 0, 76, 79, 0, 76, 74, 0, 72, 0, 76, 79, 0, 81, 79, 76, 74, 0, 78, 0, 81, 0, 0, 0] }
};
/* cada juego registra su pista desde su propio archivo: V3.pista('cola', {bpm, acordes:[[midi…]×4], mel:[midi|0 ×32]}) */
function pista(id, def) { if (id && def && def.bpm && def.acordes && def.mel && !PISTAS[id]) PISTAS[id] = def; }
let mus = null;
function musica(id) {
  const P = PISTAS[id]; const a = ac(); if (!P || !a) return;
  if (mus && mus.id === id) return; callar();
  const vm = volumen().music, V = (vm >= 0 && vm <= 1 ? vm : .8) * .5; if (!V) return;
  const out = a.createGain(); out.gain.value = V; out.connect(a.destination);
  const paso = 60 / P.bpm / 4; let n = 0, prox = a.currentTime + .08;
  const nota = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const osc = (f, t, dur, vol, tipo, ataque) => {
    const o = a.createOscillator(), g = a.createGain(); o.type = tipo; o.frequency.value = f;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + (ataque || .005)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
  };
  const perc = (t, f, dur, vol, tipo) => {
    const s = a.createBufferSource(); s.buffer = ruido(a); const fl = a.createBiquadFilter(); fl.type = tipo; fl.frequency.value = f;
    const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(fl).connect(g).connect(out); s.start(t); s.stop(t + dur + .02);
  };
  const tick = () => {
    while (prox < a.currentTime + .25) {
      const s = n % 16, comp = Math.floor(n / 16) % P.acordes.length, ac2 = P.acordes[comp], t = prox;
      if (s % 4 === 0) { osc(55 * Math.pow(2, (ac2[0] - 33) / 12) / 2, t, .22, .5, 'sine'); }                         // tambora: golpe grave
      if (s === 6 || s === 14) osc(nota(ac2[0] - 12), t, .16, .35, 'triangle');                                       // bajo a contratiempo
      if (s === 10) osc(nota(ac2[2] - 12), t, .14, .3, 'triangle');
      perc(t, 7000, s % 2 ? .03 : .05, s % 4 === 2 ? .12 : .06, 'highpass');                                        // charrasca
      if (s === 4 || s === 12) perc(t, 1800, .09, .18, 'bandpass');                                                  // palmada
      if (s === 2 || s === 5 || s === 8 || s === 11 || s === 14) for (let k = 0; k < 3; k++) osc(nota(ac2[k]), t + k * .012, .18, .07, 'square', .004);   // cuatro rasgueado
      const m = P.mel[n % P.mel.length]; if (m && Math.floor(n / P.mel.length) % 2 === 0 || m && s % 2 === 0) osc(nota(m), t, paso * 1.8, .09, 'triangle', .01);
      n++; prox += paso / (F.V3.prisa || 1);
    }
  };
  tick();
  mus = { id: id, out: out, iv: setInterval(tick, 60) };
}
function callar() {
  if (!mus) return; const a = ac(); clearInterval(mus.iv);
  try { mus.out.gain.setTargetAtTime(0, a.currentTime, .15); const o = mus.out; setTimeout(() => o.disconnect(), 800); } catch (e) {}
  mus = null;
}

/* ───────────── utilidades de escena ───────────── */
function texturaCanvas(w, h, pinta, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; pinta(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
// Una sola capa de pintura por pista. La geometría respeta sus límites reales.
function pintura(scene, ancho, fondo, altura, carrera) {
  const mapa = texturaCanvas(1024, 512, (g, w, h) => {
    const azul = '#057cb7', rojo = '#e03b46', blanco = '#fff5db';
    g.translate(w/2,h/2);
    for (const lado of [-1,1]) {
      g.save();
      g.scale(lado,1);
      const color = lado === 1 ? rojo : azul;
      const tinte = g.createLinearGradient(0,0,w/2,0);
      tinte.addColorStop(0, color+'00');
      tinte.addColorStop(1, color+'99');
      g.fillStyle = tinte;
      g.fillRect(0,-256,512,512);
      if (carrera) {
        for (let i=0;i<32;i++) for (let j=0;j<2;j++) {
          g.fillStyle = (i+j)%2 ? '#202641' : blanco;
          g.fillRect(i*16,224+16*j,16,16);
          g.fillRect(i*16,-240-16*j,16,16);
        }
        g.fillStyle = color;
        g.fillRect(0,-224,512,7); g.fillRect(0,217,512,7);
        g.strokeStyle = blanco; g.lineWidth = 9;
        for (let i=0;i<3;i++) {
          const x=464-i*34;
          g.beginPath(); g.moveTo(x,-46); g.lineTo(x-23,0); g.lineTo(x,46); g.stroke();
        }
      } else {
        g.fillStyle = color;
        g.fillRect(0,-255,512,10); g.fillRect(0,245,512,10);
        g.fillRect(435,-96,77,192);
        g.strokeStyle = blanco; g.lineWidth = 4;
        for (const z of [-256,256]) {
          g.beginPath(); g.arc(512,z,52,0,Math.PI*2); g.stroke();
        }
      }
      g.restore();
    }
    g.scale(1,ancho*h/(fondo*w));
    g.fillStyle = carrera ? '#243451' : '#26305488';
    g.beginPath(); g.arc(0,0,carrera ? 86 : 56,0,Math.PI*2); g.fill();
    g.lineWidth = 5; g.strokeStyle = '#ffcb47'; g.stroke();
    if (carrera) {
      g.fillStyle = '#ffca28'; g.beginPath();
      g.moveTo(8,-66); g.lineTo(-42,10); g.lineTo(-6,10);
      g.lineTo(-14,66); g.lineTo(42,-12); g.lineTo(5,-12); g.closePath(); g.fill();
    }
  });
  const piso = new T.Mesh(new T.PlaneGeometry(ancho,fondo),
    new T.MeshBasicMaterial({map:mapa,transparent:true,depthWrite:false}));
  piso.position.y = altura;
  piso.rotation.x = -Math.PI/2;
  scene.add(piso);
}

function cielo(arriba, abajo) {
  return texturaCanvas(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, arriba); g.addColorStop(1, abajo); x.fillStyle = g; x.fillRect(0, 0, w, h); });
}

F.V3 = { jugadores, registrar, final: null, encima: false, prisa: 1, detalle, pintura, ambientar, listo: listo, escena: escena, cuadro: cuadro, toon: toon, borde: borde, malla: malla, personaje: personaje, particulas: particulas,
  musica: musica, pista: pista, callar: callar, sfx: sfx, texturaCanvas: texturaCanvas, cielo: cielo, oscurecer: oscurecer, LOOK: LOOK, CAMISA: CAMISA,
  get activo() { return visto; } };
})(typeof window !== 'undefined' ? window : this);
