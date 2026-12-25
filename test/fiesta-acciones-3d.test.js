const test = require('node:test');
const assert = require('node:assert/strict');
const { LIVE, SL } = require('./helpers/live-arnes.js');
const grupos = {
  ffa: 'abuela bolas bombillo bombita cerro chancla cola cotufas harina mecate perro tequeno toro vagon',
  '1v3': 'alcabala bono guaya patilla silbon',
  '2v2': 'cava chocones cuerda futbolito hallacas mudanza'
};
for (const [tipo, juegos] of Object.entries(grupos)) for (const juego of juegos.split(' ')) {
  test(juego + ' · la ayuda del botón se puede consultar sin modificar la partida', () => {
    require(SL + '/fiesta-juego-' + juego + '.js');
    const partida = LIVE.practice('f_' + juego, { tipo, seed: 35, lv: 2, cuenta: 0 });
    try {
      for (let i = 0; i < 180; i++) {
        partida.update(.05);
        if (i % 5) continue;
        const { g, c } = partida.sess;
        const antes = g.scores().slice();
        for (let p = 0; p < c.n; p++) {
          const info = g.estadoA(p);
          if (!info) continue;
          if (info.seg != null) assert.ok(Number.isFinite(info.seg) && info.total > 0);
          if (info.texto) assert.ok(typeof info.texto === 'string');
        }
        assert.deepEqual(g.scores(), antes);
      }
    } finally { partida.close(); }
  });
}

test('los 25 juegos terminan en los tres niveles con cuatro puestos y puntuaciones válidas', () => {
  for (const [tipo, juegos] of Object.entries(grupos)) for (const juego of juegos.split(' ')) {
    const id = 'f_' + juego;
    require(SL + '/fiesta-juego-' + juego + '.js');
    const def = LIVE.get(id);
    for (const lv of [1, 2, 3]) {
      const partida = LIVE.practice(id, { tipo, lv, dur: def.dur, seed: 70 + lv, cuenta: 3, rol: lv === 2 ? 'trio' : 'solo' });
      const caso = juego + ' nivel ' + lv;
      try {
        for (let k = 0; k < (def.dur + 6) * 30 && !partida.fin; k++) partida.update(1 / 30);
        assert.ok(partida.fin && partida.sess.verdict, caso);
        const { sc, pl } = partida.sess.verdict;
        assert.equal(sc.length, 4, caso);
        assert.equal(pl.length, 4, caso);
        assert.ok(sc.every(v => Number.isInteger(v) && v >= 0 && v <= def.limites.scoreMax), caso + ' ' + sc);
        assert.ok(pl.includes(1) && pl.every(v => Number.isInteger(v) && v >= 1 && v <= 4), caso);
      } finally { partida.close(); }
    }
  }
});

test('los 25 escenarios agrupan sus decorados y generan transformaciones válidas', () => {
  const T = require('../js/vendor/three.min.js');
  global.window = global;
  global.THREE = T;
  require(SL + '/fiesta-3d.js');
  const juegos = new Set(Object.values(grupos).join(' ').split(' '));
  assert.equal(juegos.size, 25);
  for (const juego of juegos) {
    const scene = new T.Scene();
    const animar = global.FIESTA.V3.ambientar(scene, juego);
    const matrices = () => scene.children.map(lote => lote.instanceMatrix.array.slice());
    const reposo = matrices();
    animar(.35, .9, [1, .2]);
    const gesto = matrices();
    assert.notDeepEqual(gesto, reposo, juego + ' tiene movimiento ambiental');
    animar(2.4);
    animar(.35, .9, [1, .2]);
    assert.deepEqual(matrices(), gesto, juego + ' no acumula deriva');
    assert.ok(scene.children.length > 0 && scene.children.length <= 5, juego);
    for (const lote of scene.children) {
      assert.ok(lote.isInstancedMesh && lote.count > 0, juego);
      assert.ok(lote.instanceMatrix.array.every(Number.isFinite), juego);
      assert.ok(lote.instanceColor.array.every(Number.isFinite), juego);
      lote.geometry.dispose();
    }
  }
});

test('los detalles reutilizan la geometría sin compartir la pose', () => {
  const T = require('../js/vendor/three.min.js');
  global.window = global;
  global.THREE = T;
  require(SL + '/fiesta-3d.js');
  const padre = new T.Group();
  const { detalle } = global.FIESTA.V3;
  const pieza = detalle(padre, 'prueba de molde', d => {
    d.caja(0xff0000, 0, 0, 0, 2, 1, .2, .4);
    d.oval(0x0000ff, 1, 0, 0, .5, .2, .3);
    d.tubo(0xffcc00, 0, 1, 0, .1, 2, .3);
    d.aro(0xffeeee, 0, 0, 1, 3, Math.PI / 2, 0, .1);
  });
  const copia = detalle(padre, 'prueba de molde', () => assert.fail('molde duplicado'));
  copia.position.x = 2;
  assert.equal(pieza.position.x, 0);
  assert.equal(copia.geometry, pieza.geometry);
  assert.equal(copia.material, pieza.material);
  assert.ok(pieza.material.vertexColors);
  const { attributes, index } = pieza.geometry;
  for (const attr of Object.values(attributes)) {
    assert.equal(attr.count, attributes.position.count);
    assert.ok(attr.array.every(Number.isFinite));
  }
  assert.ok(index.array.every(i => i < attributes.position.count));
  for (let i = 0; i < attributes.normal.count; i++) {
    assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(attributes.normal, i).length() - 1) < 1e-5);
  }
});
