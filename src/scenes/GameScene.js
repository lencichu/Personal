// Escena del partido. La fisica del tiro vive en src/physics/ShotPhysics.js
// (metros, gravedad, aire, efecto Magnus, rebotes) y la proyeccion a
// pantalla en src/world/PitchCamera.js; aca se junta todo: gesto -> tiro,
// eventos de la fisica -> resultado, y dibujo de cada cuadro.

const FIELD_WIDTH = 480;
const FIELD_HEIGHT = 800;
const CENTER_X = FIELD_WIDTH / 2;

const KEEPER = {
  Z: 0.5, // un paso delante de la linea
  HALF_WIDTH: 0.5,
  HALF_DEPTH: 0.2,
  HEIGHT: 1.9,
  // keeper_<id> (400x620): la figura ocupa ~87% del alto y los pies quedan
  // al 96%, asi que la imagen entera "mide" 1.9 / 0.87 m.
  TEXTURE_METERS: 1.9 / 0.87,
  FEET_ORIGIN_Y: 0.96,
};

const WALL = {
  MAX: 4,
  SPACING: 0.6, // m entre defensores
  AIM_X: 1.6, // la barrera se arma sobre la linea pelota -> este punto del lado del palo cercano
  HALF_WIDTH: 0.3,
  HALF_DEPTH: 0.2,
  HEIGHT: 1.85,
  // defender-*.png: misma proporcion que el arquero (figura al 87% del alto).
  TEXTURE_METERS: 1.85 / 0.87,
};

// Gesto -> tiro: la pelota hace la curva que mas se parece al trazo (ver ShotPhysics.js).
const SHOT = {
  MIN_DRAG: 30, // px de juego hacia arriba para que cuente como tiro
  MIN_POINT_SPACING: 4,
  DRAW_TIME: 1.5, // s para dibujar, desde que el dedo empieza a moverse
  TIMEOUT: 5, // s: si nada lo resolvio antes, el tiro quedo corto
  STOPPED_SPEED: 0.4,
  BEND_BONUS: 0.08, // curva (fraccion del largo) desde la que el gol cuenta como "con efecto"
  BEND_TO_SPIN: 100, // rad/s de giro que conserva la pelota al dejar la linea
  MAX_SPIN: 20,
};

// Puntos extra del modo 1 jugador: +1 por escuadra y +1 por gol con efecto.
const TOP_CORNER = { MIN_X: 2.6, MIN_Y: 1.6 };

const RESET_DELAY_MS = 1500;
const COMBO_RESET_DELAY_MS = 2000;
const START_LIVES = 3;
// Cada 3 goles seguidos y cada diana dan una vida, sin tope. En el marcador
// caben 5 balones; las demas se suman al lado ("+2").
const LIFE_SLOTS = 5;

// Diana del modo 1 jugador: cuelga en el arco cada EVERY tiros. Vale si la
// pelota la toca directa (sin pegar antes en el palo ni en nadie).
const TARGET = {
  EVERY: 5,
  RADIUS: 0.45, // m
  MIN_X: 1.5, // lejos del centro, donde suele estar el arquero
  MAX_X: 3.05,
  MIN_Y: 0.6,
  MAX_Y: 1.85,
};
const HIGH_SCORE_KEY = 'flickKickFamily_highScore';

// Orden de dibujo: lo mas cercano a la camara (z mayor) va arriba.
const depthForZ = (z) => 100 + z * 10;
const DEPTH = { BACKDROP: 0, AIM: 900, HUD: 1000, OVERLAY: 2000 };

// navigator.vibrate no existe en todos los navegadores (iOS Safari, por
// ejemplo, no lo soporta nunca); el chequeo evita que reviente ahi.
function vibrate(msOrPattern) {
  if (navigator.vibrate) {
    navigator.vibrate(msOrPattern);
  }
}

const MISS_LABELS = {
  saved: '¡PARADA!',
  wide: 'FUERA',
  stopped: 'CORTO',
  blocked: '¡BLOQUEADO!',
  crossbar: '¡POR ARRIBA!',
};

// Modo 2 jugadores: tanda de penales. Se turnan para tirar; el que no tira
// es el arquero (con su cara). 5 tiros cada uno y, si empatan, muerte subita.
const DUEL_ROUNDS = 5;

// En la tanda el arquero no patrulla: espera quieto en el centro y, al
// patear, adivina un lado y se tira (o a veces se queda), asi no se sabe
// antes adonde va. Cada ronda se tira un poco mas rapido.
function duelDifficulty(round) {
  return {
    tier: 1,
    distance: 11,
    maxSide: 0,
    keeperMoves: false,
    keeperPatrolSpeed: 0,
    diveChance: 1,
    diveSpeed: Math.min(7.5, 5.5 + round * 0.3), // m/s
    wallActive: false,
    wallSize: 0,
  };
}

const DIVE = {
  REACH: 2.1, // metros que se desplaza hacia el palo
  DELAY: 0.08, // reaccion despues del toque, en segundos
  STAY_CHANCE: 0.2,
  ANGLE: 25, // grados que se inclina el cuerpo al volar
  EXTRA_WIDTH: 0.3, // los brazos estirados agrandan la zona que tapa
  LEAN: 0.4, // y la corren hacia el lado del salto
  CROUCH: 0, // con los brazos estirados sigue tapando arriba
};

// Indice del ganador, o null si la tanda sigue.
function duelWinner(duel) {
  const [a, b] = duel.goals;
  const ta = duel.results[0].length;
  const tb = duel.results[1].length;
  const R = DUEL_ROUNDS;
  if (ta <= R && tb <= R) {
    if (a + (R - ta) < b) return 1;
    if (b + (R - tb) < a) return 0;
  }
  if (ta === tb && ta >= R && a !== b) return a > b ? 0 : 1;
  return null;
}

function keeperTexture(character) {
  return `keeper_${character.id}`;
}

class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  init() {
    this.score = 0; // puntos (con los extra)
    this.goals = 0; // goles: marcan el nivel
    this.lives = START_LIVES;
    // La escena se reutiliza entre partidas: olvidar los textos ya destruidos.
    this.distText = null;
    this.pendingLives = 0; // ganadas cuyo balon todavia va volando al marcador
    this.shots = 0;
    this.target = null;
    this.streak = 0;
    this.highScore = parseInt(localStorage.getItem(HIGH_SCORE_KEY) || '0', 10);
    this.difficulty = getDifficulty(0);

    this.ballMoving = false;
    this.shotResolved = false;
    this.shotTime = 0;
    this.canShoot = true;
    this.dragging = false;
    this.dragPoints = [];
    this.ballRotation = 0;
    this.paused = false;

    this.keeperX = 0;
    this.keeperDirection = 1;

    this.duel = null;
    const players = this.registry.get('players');
    if (this.registry.get('gameMode') === 2 && players && players.length === 2) {
      this.duel = { players, goals: [0, 0], results: [[], []], turn: 0 };
      this.difficulty = duelDifficulty(0);
    }
  }

  create() {
    this.sfx = this.registry.get('sfx');

    const character = this.duel
      ? this.duel.players[0]
      : this.registry.get('selectedCharacter') || CHARACTERS[DEFAULT_CHARACTER_INDEX];
    this.stadium = new Stadium(this, character, DEPTH.BACKDROP);
    // Cesped y lineas van debajo del estadio: con la camara girada (tiro libre
    // desde un costado) lo que quede detras de la tribuna no se ve.
    this.backdrop = this.add.graphics().setDepth(DEPTH.BACKDROP - 2);
    this.pitchLines = this.add.graphics().setDepth(DEPTH.BACKDROP - 1);
    this.netGraphics = this.add.graphics().setDepth(depthForZ(-PITCH.NET_DEPTH));
    this.frameGraphics = this.add.graphics().setDepth(depthForZ(0));
    this.targetGraphics = this.createTargetGraphics().setDepth(depthForZ(0) - 1);

    const keeperKey = keeperTexture(this.duel ? this.duel.players[1] : CHARACTERS[0]);
    this.keeperSprite = this.add.image(0, 0, keeperKey).setOrigin(0.5, KEEPER.FEET_ORIGIN_Y);
    this.wallSprites = Array.from({ length: WALL.MAX }, () =>
      this.add.image(0, 0, `defender_${CHARACTERS[0].id}`).setOrigin(0.5, KEEPER.FEET_ORIGIN_Y).setVisible(false),
    );

    // Tamaño fijo y se escala: cambiarle el tamaño a una elipse cada cuadro la descentra.
    this.ballShadow = this.add.ellipse(0, 0, 100, 30, 0x000000, 0.35);
    this.ballSprite = this.add.image(0, 0, 'ball');

    this.placeBallForShot();

    this.createHud();
    this.createPauseOverlay();
    this.createInput();
  }

  // ---------- Cancha (depende de donde esta la pelota) ----------

  drawBackdrop() {
    const cam = this.camera3d;
    const g = this.backdrop;
    g.clear();

    // Estadio (tribunas, hinchada, valla) en src/world/Stadium.js.
    // La tribuna se dibuja de frente a la camara (como un telon de fondo), a la
    // misma distancia que si el tiro fuera desde el centro.
    const standBottom = this.stadium.layout(new PitchCamera(this.distance, FIELD_WIDTH), FIELD_WIDTH);
    const STAND_Z = STADIUM.Z;

    // Cesped con franjas de corte cada 4 m: dan la sensacion de profundidad.
    g.fillStyle(0x1e7a34, 1);
    g.fillRect(0, standBottom, FIELD_WIDTH, FIELD_HEIGHT - standBottom);
    const STRIPE = 4;
    for (let z = STAND_Z, i = 0; z < cam.pos.z; z += STRIPE, i++) {
      if (i % 2) continue;
      this.fillGroundQuad(g, z, Math.min(z + STRIPE, cam.pos.z), 0x23893b);
    }

    // Lineas: de gol, area chica, area grande y punto penal.
    const lines = this.pitchLines;
    lines.clear();
    const white = (a, b) => this.drawGroundLine(lines, a, b);
    white({ x: -30, z: 0 }, { x: 30, z: 0 });
    for (const [halfW, depth] of [[9.16, 5.5], [20.16, 16.5]]) {
      white({ x: -halfW, z: 0 }, { x: -halfW, z: depth });
      white({ x: halfW, z: 0 }, { x: halfW, z: depth });
      white({ x: -halfW, z: depth }, { x: halfW, z: depth });
    }
    const spot = cam.project(0, 0, 11);
    const spotFar = cam.project(0, 0, 11 - 0.11);
    const spotNear = cam.project(0, 0, 11 + 0.11);
    if (spot && spotFar && spotNear) {
      lines.fillStyle(0xffffff, 0.3);
      lines.fillEllipse(spot.x, spot.y, 0.22 * spot.scale, spotNear.y - spotFar.y);
    }
  }

  fillGroundQuad(g, z0, z1, color) {
    const cam = this.camera3d;
    const near = cam.projectSegment({ x: -60, y: 0, z: z1 }, { x: 60, y: 0, z: z1 });
    const far = cam.projectSegment({ x: -60, y: 0, z: z0 }, { x: 60, y: 0, z: z0 });
    if (!near || !far) return;
    g.fillStyle(color, 1);
    g.fillPoints([far[0], far[1], near[1], near[0]], true);
  }

  drawGroundLine(g, a, b) {
    // En tramos cortos para que el grosor acompañe la perspectiva.
    const pieces = 12;
    for (let i = 0; i < pieces; i++) {
      const t0 = i / pieces;
      const t1 = (i + 1) / pieces;
      const seg = this.camera3d.projectSegment(
        { x: a.x + (b.x - a.x) * t0, y: 0, z: a.z + (b.z - a.z) * t0 },
        { x: a.x + (b.x - a.x) * t1, y: 0, z: a.z + (b.z - a.z) * t1 },
      );
      if (!seg) continue;
      g.lineStyle(Math.max(1, 0.12 * (seg[0].scale + seg[1].scale) / 2), 0xffffff, 0.75);
      g.lineBetween(seg[0].x, seg[0].y, seg[1].x, seg[1].y);
    }
  }

  drawGoal() {
    const cam = this.camera3d;
    const W = PITCH.GOAL_HALF_WIDTH;
    const H = PITCH.CROSSBAR;
    const D = -PITCH.NET_DEPTH;

    const net = this.netGraphics;
    net.clear();
    net.lineStyle(1, 0xffffff, 0.35);
    const line = (a, b) => {
      const p = cam.project(a[0], a[1], a[2]);
      const q = cam.project(b[0], b[1], b[2]);
      if (p && q) net.lineBetween(p.x, p.y, q.x, q.y);
    };
    const MESH = 0.3;
    for (let x = -W; x <= W + 1e-6; x += MESH) {
      line([x, 0, D], [x, H, D]); // fondo
      line([x, H, D], [x, H, 0]); // techo
    }
    for (let y = 0; y <= H + 1e-6; y += MESH) {
      line([-W, y, D], [W, y, D]);
      line([-W, y, D], [-W, y, 0]); // laterales
      line([W, y, D], [W, y, 0]);
    }
    for (let z = D; z <= 0; z += MESH) {
      line([-W, 0, z], [-W, H, z]);
      line([W, 0, z], [W, H, z]);
      line([-W, H, z], [W, H, z]);
    }

    const frame = this.frameGraphics;
    frame.clear();
    frame.fillStyle(0xffffff, 1);
    const thick = PITCH.POST_RADIUS * 2;
    for (const side of [-1, 1]) {
      const bottom = cam.project(side * W, 0, 0);
      const top = cam.project(side * W, H + PITCH.POST_RADIUS, 0);
      const w = thick * bottom.scale;
      frame.fillRect(bottom.x - w / 2, top.y, w, bottom.y - top.y);
    }
    const left = cam.project(-W - PITCH.POST_RADIUS, H, 0);
    const right = cam.project(W + PITCH.POST_RADIUS, H, 0);
    const barH = thick * left.scale;
    frame.fillRect(left.x, left.y - barH / 2, right.x - left.x, barH);
  }

  // ---------- Arquero y barrera ----------

  diveProgress() {
    return this.dive && this.dive.dir ? Math.min(1, Math.abs(this.keeperX - this.dive.startX) / DIVE.REACH) : 0;
  }

  updateKeeper(dt) {
    if (this.dive && this.dive.dir) {
      this.dive.time += dt;
      if (this.dive.time > DIVE.DELAY) {
        const { startX } = this.dive;
        const limit = PITCH.GOAL_HALF_WIDTH - KEEPER.HALF_WIDTH;
        this.keeperX = Phaser.Math.Clamp(
          this.keeperX + this.dive.dir * this.difficulty.diveSpeed * dt,
          Math.max(-limit, startX - DIVE.REACH),
          Math.min(limit, startX + DIVE.REACH),
        );
      }
    }
    this.keeperSprite.setAngle(this.dive ? this.dive.dir * DIVE.ANGLE * this.diveProgress() : 0);
    if (this.keeperMode === 'patrol') {
      const limit = PITCH.GOAL_HALF_WIDTH - KEEPER.HALF_WIDTH;
      this.keeperX += this.keeperDirection * this.difficulty.keeperPatrolSpeed * dt;
      if (this.keeperX > limit) {
        this.keeperX = limit;
        this.keeperDirection = -1;
      } else if (this.keeperX < -limit) {
        this.keeperX = -limit;
        this.keeperDirection = 1;
      }
    }
    const feet = this.camera3d.project(this.keeperX, 0, KEEPER.Z);
    const height = KEEPER.TEXTURE_METERS * feet.scale;
    this.keeperSprite
      .setPosition(feet.x, feet.y)
      .setDisplaySize((height * this.keeperSprite.width) / this.keeperSprite.height, height)
      .setDepth(depthForZ(KEEPER.Z));

    this.wallSprites.forEach((sprite, i) => {
      const member = this.wallMembers[i];
      const p = member && this.camera3d.project(member.x, 0, member.z);
      sprite.setVisible(!!p);
      if (!p) return;
      sprite
        .setPosition(p.x, p.y)
        .setScale((WALL.TEXTURE_METERS * p.scale) / sprite.height)
        .setDepth(depthForZ(member.z));
    });
  }

  bodies() {
    const list = [
      {
        id: 'keeper',
        x: this.keeperX + (this.dive ? this.dive.dir : 0) * DIVE.LEAN * this.diveProgress(),
        z: KEEPER.Z,
        halfWidth: KEEPER.HALF_WIDTH + DIVE.EXTRA_WIDTH * this.diveProgress(),
        halfDepth: KEEPER.HALF_DEPTH,
        height: KEEPER.HEIGHT - DIVE.CROUCH * this.diveProgress(),
      },
    ];
    this.wallMembers.forEach(({ x, z }) =>
      list.push({ id: 'wall', x, z, halfWidth: WALL.HALF_WIDTH, halfDepth: WALL.HALF_DEPTH, height: WALL.HEIGHT }),
    );
    return list;
  }

  // ---------- Balon ----------

  // Prepara el siguiente tiro: donde sale la pelota, la barrera, que va a
  // hacer el arquero y la camara detras de la pelota mirando al arco.
  placeBallForShot() {
    const d = this.difficulty;
    const side = d.maxSide > 0 ? Phaser.Math.FloatBetween(-d.maxSide, d.maxSide) : 0;
    this.ball = createBall(side, d.distance);
    this.distance = Math.hypot(side, d.distance);
    this.camera3d = new PitchCamera(d.distance, FIELD_WIDTH, side);
    this.pickFaces();
    this.setupWall();
    this.setupKeeper();
    this.drawBackdrop();
    this.drawGoal();
    this.placeTarget();
    this.ballMoving = false;
    this.ballRotation = 0;
    this.syncBallVisual();
    if (this.distText) this.updateHud();
  }

  // Se dibuja con 100 px de radio y se escala a su tamaño en el arco.
  createTargetGraphics() {
    const g = this.add.graphics().setVisible(false);
    [[100, 0xffffff], [84, 0xe02b2b], [62, 0xffffff], [42, 0xe02b2b], [20, 0xffe066]].forEach(([r, color]) =>
      g.fillStyle(color, 1).fillCircle(0, 0, r),
    );
    return g;
  }

  placeTarget() {
    this.tweens.killTweensOf(this.targetGraphics);
    this.target = null;
    this.targetGraphics.setVisible(false);
    if (this.duel || (this.shots + 1) % TARGET.EVERY !== 0) return;
    // Al azar, pero sin que la tape la barrera vista desde la pelota.
    let spot;
    for (let i = 0; i < 40; i++) {
      spot = {
        x: Phaser.Math.FloatBetween(TARGET.MIN_X, TARGET.MAX_X) * (Math.random() < 0.5 ? -1 : 1),
        y: Phaser.Math.FloatBetween(TARGET.MIN_Y, TARGET.MAX_Y),
      };
      if (!this.hiddenByWall(spot)) break;
    }
    this.target = spot;
    const p = this.camera3d.project(spot.x, spot.y, 0);
    const scale = (TARGET.RADIUS * p.scale) / 100;
    this.targetGraphics.setVisible(true).setAlpha(1).setPosition(p.x, p.y).setScale(scale);
    this.tweens.add({ targets: this.targetGraphics, scale: scale * 1.1, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  hiddenByWall({ x, y }) {
    const t = this.camera3d.project(x, y, 0);
    const r = TARGET.RADIUS * t.scale;
    return this.wallMembers.some((m) => {
      const feet = this.camera3d.project(m.x, 0, m.z);
      const top = this.camera3d.project(m.x, WALL.HEIGHT, m.z);
      return Math.abs(t.x - feet.x) < WALL.HALF_WIDTH * feet.scale + r && t.y + r > top.y;
    });
  }

  hitTarget() {
    const line = this.lastLine;
    return (
      !!this.target &&
      !this.shotDeflected &&
      Math.hypot(line.x - this.target.x, line.y - this.target.y) <= TARGET.RADIUS + PITCH.BALL_RADIUS
    );
  }

  // Caras al azar en cada tiro: la barrera toma del principio de la lista y el
  // arquero la ultima, asi solo coinciden si la barrera usa todas. En el modo
  // 2 jugadores el arquero es el rival (ver el cambio de turno).
  pickFaces() {
    const faces = Phaser.Utils.Array.Shuffle([...CHARACTERS]);
    this.wallSprites.forEach((sprite, i) => sprite.setTexture(`defender_${faces[i % faces.length].id}`));
    if (!this.duel) this.keeperSprite.setTexture(keeperTexture(faces[faces.length - 1]));
  }

  // Barrera sobre la linea de la pelota al palo cercano, a 9,15 m.
  setupWall() {
    const d = this.difficulty;
    const b = this.ball;
    this.wallMembers = [];
    this.wallSide = b.x > 0.5 ? 1 : b.x < -0.5 ? -1 : Math.random() < 0.5 ? -1 : 1;
    if (!d.wallActive) return;
    const dx = this.wallSide * WALL.AIM_X - b.x;
    const dz = -b.z;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const cx = b.x + ux * PITCH.WALL_DISTANCE;
    const cz = b.z + uz * PITCH.WALL_DISTANCE;
    if (cz < 1.5) return;
    for (let i = 0; i < d.wallSize; i++) {
      const offset = (i - (d.wallSize - 1) / 2) * WALL.SPACING;
      this.wallMembers.push({ x: cx - uz * offset, z: cz + ux * offset });
    }
  }

  // Patrulla de palo a palo, o espera quieto y adivina un lado al patear.
  // Con barrera se para del lado del palo lejano (el cercano lo tapa la barrera).
  setupKeeper() {
    const d = this.difficulty;
    this.keeperMode = Math.random() < d.diveChance ? 'dive' : d.keeperMoves ? 'patrol' : 'still';
    this.keeperX = this.wallMembers.length ? -this.wallSide * 0.8 : 0;
    this.keeperDirection = Math.random() < 0.5 ? -1 : 1;
    this.dive = null;
  }

  syncBallVisual() {
    const b = this.ball;
    const center = this.camera3d.project(b.x, b.y, b.z);
    const ground = this.camera3d.project(b.x, 0, b.z);
    if (!center || !ground) {
      this.ballSprite.setVisible(false);
      this.ballShadow.setVisible(false);
      return;
    }
    const size = PITCH.BALL_RADIUS * 2 * center.scale;
    this.ballSprite
      .setVisible(true)
      .setPosition(center.x, center.y)
      .setDisplaySize(size, size)
      .setRotation(this.ballRotation)
      .setDepth(depthForZ(b.z));

    // La sombra queda en el piso: se separa de la pelota cuanto mas alto va,
    // y se achica y aclara con la altura.
    const lift = Math.max(0, b.y - PITCH.BALL_RADIUS);
    const fade = Phaser.Math.Clamp(1 - lift / 3, 0.25, 1);
    const shadowW = PITCH.BALL_RADIUS * 2.4 * ground.scale * (0.6 + 0.4 * fade);
    this.ballShadow
      .setVisible(true)
      .setPosition(ground.x, ground.y)
      .setScale(shadowW / 100)
      .setAlpha(0.35 * fade)
      .setDepth(depthForZ(b.z) - 0.5);
  }

  // ---------- HUD ----------

  createHud() {
    this.hudItems = [];
    if (this.duel) this.createDuelHud();
    else this.createSoloHud();

    this.distText = this.add.text(16, FIELD_HEIGHT - 8, '', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#2b1d0e',
      backgroundColor: '#f2e6c9',
      padding: { x: 10, y: 6 },
    })
      .setOrigin(0, 1);

    this.pauseButton = this.add
      .text(FIELD_WIDTH - 46, FIELD_HEIGHT - 40, 'II', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#2b1d0e',
        backgroundColor: '#f2e6c9',
        padding: { x: 12, y: 6 },
      })
      .setInteractive({ useHandCursor: true });
    this.pauseButton.on('pointerdown', () => this.togglePause());

    this.aimGraphics = this.add.graphics().setDepth(DEPTH.AIM);
    this.fx = new GameFx(this, DEPTH.HUD + 2, CENTER_X, 400);

    [...this.hudItems, this.distText, this.pauseButton].forEach((o) =>
      o.setDepth(DEPTH.HUD),
    );

    this.updateHud();
  }

  createSoloHud() {
    const hud = this.hudItems;
    // Retrato + nombre del jugador elegido en CharacterSelectScene. Es solo
    // cosmetico (no afecta la jugabilidad), va arriba al centro donde hay
    // espacio libre entre el marcador y las vidas.
    const character = this.registry.get('selectedCharacter');
    if (character) {
      hud.push(this.add.image(CENTER_X, 30, character.crest).setDisplaySize(40, 50));
      hud.push(
        this.add
          .text(CENTER_X, 64, character.name, {
            fontFamily: 'Arial, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#ffffff',
          })
          .setOrigin(0.5),
      );
    }

    hud.push(
      this.add.text(16, 16, 'PUNTUACION', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffffff',
      }),
    );

    this.scoreText = this.add.text(16, 36, '0', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#ffffff',
      backgroundColor: '#00000055',
      padding: { x: 10, y: 4 },
    });

    hud.push(
      this.add.text(16, 78, 'MAXIMA PUNTUACION', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
      }),
    );

    this.highScoreText = this.add.text(16, 94, String(this.highScore), {
      fontFamily: 'Arial, sans-serif',
      fontSize: '18px',
      color: '#ffffff',
    });

    hud.push(
      this.add
        .text(FIELD_WIDTH - 16, 16, 'VIDAS', {
          fontFamily: 'Arial, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(1, 0),
    );

    // De derecha a izquierda, las 5 casillas posibles.
    this.lifeIcons = [];
    for (let i = 0; i < LIFE_SLOTS; i++) {
      this.lifeIcons.push(this.add.image(FIELD_WIDTH - 24 - i * 28, 44, 'ball').setScale(0.0875));
    }

    this.extraLivesText = this.add
      .text(FIELD_WIDTH - 24 - LIFE_SLOTS * 28 + 10, 44, '', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(1, 0.5);

    hud.push(this.scoreText, this.highScoreText, this.extraLivesText, ...this.lifeIcons);
  }

  // Marcador de la tanda: escudo y goles de cada uno a los costados, con
  // los ultimos 5 tiros (verde gol, rojo fallo), y al centro quien tira.
  createDuelHud() {
    const hud = this.hudItems;
    const style = (size, color = '#ffffff') => ({
      fontFamily: 'Arial, sans-serif',
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
    });
    this.duelSides = this.duel.players.map((player, i) => {
      const left = i === 0;
      const cx = left ? 34 : FIELD_WIDTH - 34;
      const crest = this.add.image(cx, 36, player.crest).setDisplaySize(40, 50);
      const goals = this.add
        .text(left ? 62 : FIELD_WIDTH - 62, 18, '0', { ...style(30), backgroundColor: '#00000055', padding: { x: 9, y: 2 } })
        .setOrigin(left ? 0 : 1, 0);
      const name = this.add.text(cx, 64, player.name.toUpperCase(), style(11)).setOrigin(0.5, 0);
      hud.push(crest, goals, name);
      return { crest, goals, left };
    });
    this.duelMarks = this.add.graphics();
    this.shooterCrest = this.add.image(CENTER_X, 34, this.duel.players[0].crest);
    this.shooterLabel = this.add.text(CENTER_X, 64, '', style(13, '#ffe066')).setOrigin(0.5, 0);
    hud.push(this.duelMarks, this.shooterCrest, this.shooterLabel);
  }

  updateDuelHud() {
    const d = this.duel;
    const shooter = d.players[d.turn];
    this.shooterCrest.setTexture(shooter.crest).setDisplaySize(44, 55);
    const suddenDeath = d.results[0].length >= DUEL_ROUNDS && d.results[1].length >= DUEL_ROUNDS;
    this.shooterLabel.setText(`${suddenDeath ? 'MUERTE SUBITA · ' : ''}TIRA ${shooter.name.toUpperCase()}`);
    const g = this.duelMarks;
    g.clear();
    this.duelSides.forEach((side, i) => {
      side.goals.setText(String(d.goals[i]));
      side.crest.setAlpha(i === d.turn ? 1 : 0.55);
      const results = d.results[i];
      const shown = results.length > DUEL_ROUNDS ? results.slice(-DUEL_ROUNDS) : results;
      for (let k = 0; k < DUEL_ROUNDS; k++) {
        const x = side.left ? 22 + k * 15 : FIELD_WIDTH - 22 - k * 15;
        const y = 92;
        if (k < shown.length) {
          g.fillStyle(shown[k] ? 0x4cd964 : 0xff4d4d, 1);
          g.fillCircle(x, y, 5.5);
        } else {
          g.lineStyle(1.5, 0xffffff, 0.6);
          g.strokeCircle(x, y, 5);
        }
      }
    });
  }

  updateHud() {
    const dist = `${Math.round(this.distance)} M`;
    this.distText.setText(this.duel ? `DIST.\n${dist}` : `NIVEL ${this.difficulty.tier + 1}\n${dist}`);
    if (this.duel) {
      this.updateDuelHud();
      return;
    }
    this.scoreText.setText(String(this.score));
    this.highScoreText.setText(String(this.highScore));
    // Siempre se ven las 5 casillas: encendidas las vidas que tienes y
    // apagadas las que se pueden ganar (o se han perdido).
    const shown = this.lives - this.pendingLives;
    this.extraLivesText.setText(shown > LIFE_SLOTS ? `+${shown - LIFE_SLOTS}` : '');
    this.lifeIcons.forEach((icon, i) => {
      const on = i < shown;
      icon.setTint(on ? 0xffffff : 0x1a1a1a);
      icon.setAlpha(on ? 1 : 0.35);
    });
  }

  createPauseOverlay() {
    this.pauseOverlay = this.add.container(0, 0).setDepth(DEPTH.OVERLAY).setVisible(false);
    // El fondo tapa el juego y se traga los toques; solo los botones hacen algo.
    const bg = this.add.rectangle(CENTER_X, FIELD_HEIGHT / 2, FIELD_WIDTH, FIELD_HEIGHT, 0x000000, 0.65).setInteractive();
    const title = this.add
      .text(CENTER_X, FIELD_HEIGHT * 0.34, 'PAUSA', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const button = (y, text, colors, onTap) => {
      const b = this.add
        .text(CENTER_X, y, text, {
          fontFamily: 'Arial, sans-serif',
          fontSize: '24px',
          fontStyle: 'bold',
          padding: { x: 20, y: 12 },
          fixedWidth: 260,
          align: 'center',
          ...colors,
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      b.on('pointerdown', onTap);
      return b;
    };
    const resume = button(FIELD_HEIGHT * 0.47, 'CONTINUAR', { color: '#0d3d15', backgroundColor: '#ffe066' }, () =>
      this.togglePause(),
    );
    const exit = button(FIELD_HEIGHT * 0.58, 'SALIR AL MENU', { color: '#ffffff', backgroundColor: '#1d5a2b' }, () => {
      this.sfx.tap();
      this.scene.start('MenuScene');
    });
    this.pauseOverlay.add([bg, title, resume, exit]);
  }

  togglePause() {
    this.sfx.tap();
    this.paused = !this.paused;
    this.pauseOverlay.setVisible(this.paused);
  }

  // ---------- Gesto ----------

  createInput() {
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
  }

  onPointerDown(pointer) {
    if (!this.canShoot || this.paused) return;
    this.dragging = true;
    this.drawTime = 0;
    this.dragPoints = [{ x: pointer.x, y: pointer.y }];
  }

  onPointerMove(pointer) {
    if (!this.dragging) return;
    this.addDragPoint(pointer);
  }

  onPointerUp(pointer) {
    if (!this.dragging) return;
    this.addDragPoint(pointer);
    this.releaseShot();
  }

  // Cada cuadro mientras se dibuja. Al acabarse el tiempo sale lo dibujado.
  updateDrawing(dt) {
    if (!this.dragging) return;
    if (this.dragPoints.length > 1) this.drawTime += dt;
    if (this.drawTime >= SHOT.DRAW_TIME) {
      this.releaseShot();
      return;
    }
    this.drawShotLine(this.shotLine());
    this.drawTimer(1 - this.drawTime / SHOT.DRAW_TIME);
  }

  releaseShot() {
    this.dragging = false;
    const shot = this.shotLine();
    this.drawShotLine(shot);
    // La linea se desvanece mientras la pelota la recorre.
    this.tweens.add({ targets: this.aimGraphics, alpha: 0, duration: 700 });
    if (shot) this.shoot(shot.line);
  }

  addDragPoint(pointer) {
    const last = this.dragPoints[this.dragPoints.length - 1];
    if (Phaser.Math.Distance.Between(last.x, last.y, pointer.x, pointer.y) >= SHOT.MIN_POINT_SPACING) {
      this.dragPoints.push({ x: pointer.x, y: pointer.y });
    }
  }

  // Linea que seguiria la pelota con el trazo actual, o null si es muy corto.
  shotLine() {
    const points = this.dragPoints;
    if (points[0].y - points[points.length - 1].y < SHOT.MIN_DRAG) return null;
    return buildScreenLine(this.camera3d, this.ball, points);
  }

  // Aro alrededor de la pelota que se vacia; al final se pone rojo.
  drawTimer(left) {
    const p = this.camera3d.project(this.ball.x, this.ball.y, this.ball.z);
    const g = this.aimGraphics;
    const from = -Math.PI / 2;
    g.lineStyle(7, 0x000000, 0.3).strokeCircle(p.x, p.y, 46);
    g.lineStyle(7, left > 0.35 ? 0xffe066 : 0xff5a4d, 1);
    g.beginPath();
    g.arc(p.x, p.y, 46, from, from + Math.PI * 2 * left);
    g.strokePath();
  }

  // Lo dibujado va marcado; lo que se completa solo hasta el arco, tenue.
  drawShotLine(shot) {
    const g = this.aimGraphics;
    this.tweens.killTweensOf(g);
    g.clear().setAlpha(1);
    if (!shot) return;
    const stroke = (points, width, color, alpha) => {
      g.lineStyle(width, color, alpha);
      g.beginPath();
      g.moveTo(points[0].x, points[0].y);
      for (const p of points.slice(1)) g.lineTo(p.x, p.y);
      g.strokePath();
    };
    stroke(shot.trace, 8, 0xffe066, 0.25);
    stroke(shot.trace, 4, 0xffe066, 0.95);
    const drawn = shot.trace.length;
    if (shot.line.length > drawn) stroke(shot.line.slice(drawn - 1), 3, 0xffffff, 0.45);
  }

  // ---------- Tiro ----------

  shoot(line) {
    const b = this.ball;
    b.path = buildShotPath(this.camera3d, b, line);
    this.shotBend = b.path.bend;
    b.curl = Phaser.Math.Clamp(-this.shotBend * SHOT.BEND_TO_SPIN, -SHOT.MAX_SPIN, SHOT.MAX_SPIN);
    this.lastLine = null;
    this.shotDeflected = false;
    this.shots += 1;
    if (this.keeperMode === 'dive') {
      const r = Math.random();
      const dir = r < DIVE.STAY_CHANCE ? 0 : r < (1 + DIVE.STAY_CHANCE) / 2 ? -1 : 1;
      this.dive = { dir, time: 0, startX: this.keeperX };
    }

    this.ballMoving = true;
    this.shotResolved = false;
    this.shotTime = 0;
    this.canShoot = false;

    this.sfx.kick();
    vibrate(15);
  }

  handleBallEvents(events) {
    for (const e of events) {
      if (e.type === 'woodwork') {
        this.shotDeflected = true;
        if (e.speed > 2) this.sfx.kick();
      }
      if (this.shotResolved) continue;
      if (e.type === 'body') {
        this.resolveShot(e.id === 'keeper' ? 'saved' : 'blocked');
      } else if (e.type === 'line') {
        this.lastLine = { x: e.x, y: e.y };
        if (Math.abs(e.x) < PITCH.GOAL_HALF_WIDTH && e.y < PITCH.CROSSBAR) this.resolveShot('goal');
        else if (Math.abs(e.x) < PITCH.GOAL_HALF_WIDTH) this.resolveShot('crossbar');
        else this.resolveShot('wide');
      }
    }
  }

  resolveShot(outcome) {
    if (this.shotResolved) return;
    this.shotResolved = true;
    if (this.duel) {
      this.resolveDuelShot(outcome);
      return;
    }

    let comboTriggered = false;

    if (outcome === 'goal') {
      this.stadium.cheer();
      const bonus = [];
      const line = this.lastLine;
      if (line && Math.abs(line.x) > TOP_CORNER.MIN_X && line.y > TOP_CORNER.MIN_Y) bonus.push('ESCUADRA');
      if (Math.abs(this.shotBend || 0) >= SHOT.BEND_BONUS) bonus.push('EFECTO');
      const points = 1 + bonus.length;
      const target = this.hitTarget();
      if (target) {
        this.gainLife(this.streak % 3 === 2 ? 500 : 0); // si coincide con la racha, una detras de otra
        this.fx.burst(this.targetGraphics);
      }
      this.goals += 1;
      this.score += points;
      this.streak += 1;
      if (this.score > this.highScore) {
        this.highScore = this.score;
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      }

      if (this.streak > 0 && this.streak % 3 === 0) {
        comboTriggered = true;
        this.gainLife();
        this.fx.celebrate(`¡${this.streak} SEGUIDOS!${target ? '\n¡Y DIANA!' : ''}`);
        this.sfx.combo();
        vibrate([40, 30, 60]);
      } else {
        const title = target ? '¡DIANA! +1 VIDA' : bonus.length ? `¡GOL! +${points}` : '¡GOL!';
        this.showMessage(bonus.length ? `${title}\n${bonus.join(' + ')}` : title, '#ffe066');
        if (target) this.sfx.combo();
        else this.sfx.goal();
        vibrate([30, 40, 30]);
      }
    } else {
      this.streak = 0;
      this.lives -= 1;
      this.showMessage(MISS_LABELS[outcome] || 'FALLO', '#ff6b6b');
      if (this.lives >= 0) this.fx.lifeLost(this.lifeIcons[Math.min(this.lives, LIFE_SLOTS - 1)]);
      this.sfx.miss();
      vibrate(25);
    }

    this.updateHud();
    // La pelota sigue con su fisica (rebota en el arquero, cae en la red...)
    // hasta que se prepara el siguiente tiro.
    this.time.delayedCall(comboTriggered || this.pendingLives ? COMBO_RESET_DELAY_MS : RESET_DELAY_MS, () => this.afterShot());
  }

  resolveDuelShot(outcome) {
    const d = this.duel;
    const shooter = d.players[d.turn].name.toUpperCase();
    const keeper = d.players[1 - d.turn].name.toUpperCase();
    const scored = outcome === 'goal';
    d.results[d.turn].push(scored);
    if (scored) {
      d.goals[d.turn] += 1;
      this.stadium.cheer();
      this.showMessage(`¡GOL DE\n${shooter}!`, '#ffe066');
      this.sfx.goal();
      vibrate([30, 40, 30]);
    } else {
      this.showMessage(outcome === 'saved' ? `¡PARADA DE\n${keeper}!` : MISS_LABELS[outcome] || 'FALLO', '#ff6b6b');
      this.sfx.miss();
      vibrate(25);
    }
    this.updateHud();
    this.time.delayedCall(RESET_DELAY_MS + 300, () => this.afterDuelShot());
  }

  afterDuelShot() {
    const d = this.duel;
    const winner = duelWinner(d);
    if (winner !== null) {
      this.scene.start('ResultScene', { duel: { players: d.players, goals: d.goals, winner } });
      return;
    }
    // Cambio de roles: el que atajaba ahora tira, y su hinchada pasa al frente.
    d.turn = 1 - d.turn;
    this.difficulty = duelDifficulty(d.results[1].length);
    this.keeperSprite.setTexture(keeperTexture(d.players[1 - d.turn]));
    this.stadium.setTeam(d.players[d.turn]);
    this.placeBallForShot();
    this.showMessage(`TIRA\n${d.players[d.turn].name.toUpperCase()}`, '#ffffff');
    this.canShoot = true;
  }

  showMessage(text, color) {
    this.fx.banner(text, color);
  }

  // Vida extra: un balon vuela hasta su casilla, que no se enciende (ni sube
  // la cuenta) hasta que llega.
  gainLife(delay = 0) {
    this.lives += 1;
    this.pendingLives += 1;
    const slot = this.lifeIcons[Math.min(this.lives, LIFE_SLOTS) - 1];
    this.time.delayedCall(delay, () =>
      this.fx.lifeGained(slot, () => {
        this.pendingLives -= 1;
        this.updateHud();
      }),
    );
  }

  afterShot() {
    if (this.lives <= 0) {
      this.scene.start('ResultScene', {
        score: this.score,
        goals: this.goals,
        highScore: this.highScore,
        isNewRecord: this.score >= this.highScore && this.score > 0,
      });
      return;
    }

    const next = getDifficulty(this.goals);
    const levelUp = next.tier > this.difficulty.tier;
    this.difficulty = next;
    this.placeBallForShot();
    const notice = [];
    if (levelUp) notice.push(`NIVEL ${next.tier + 1}`);
    if (this.target) notice.push('¡DIANA = +1 VIDA!');
    if (notice.length) this.showMessage(notice.join('\n'), '#7fdcff');
    this.canShoot = true;
  }

  // ---------- Bucle principal ----------

  update(time, delta) {
    if (this.paused) return;
    const dt = Math.min(delta, 50) / 1000;

    this.stadium.update(dt);
    this.updateKeeper(dt);
    this.updateDrawing(delta / 1000);

    if (this.ballMoving) {
      this.shotTime += dt;
      this.handleBallEvents(stepBall(this.ball, dt, this.bodies()));

      const b = this.ball;
      const speed = ballSpeed(b);
      if (!this.shotResolved) {
        const resting = speed < SHOT.STOPPED_SPEED && b.y <= PITCH.BALL_RADIUS + 0.01;
        if (resting || this.shotTime > SHOT.TIMEOUT) this.resolveShot('stopped');
      }

      // Gira con la velocidad real; al volver hacia la cancha (una tapada)
      // gira al reves.
      const spinDir = (b.curl < 0 ? -1 : 1) * (b.vz <= 0 ? 1 : -1);
      this.ballRotation += spinDir * speed * 0.9 * dt;
    }

    this.syncBallVisual();
  }
}
