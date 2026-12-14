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
  // keeper_photo (400x620): la figura ocupa ~87% del alto y los pies quedan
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
  TINT: 0xe05a5a,
};

// Gesto -> tiro. Velocidades en m/s.
const SHOT = {
  MIN_DRAG: 30, // px de juego hacia arriba para que cuente como tiro
  MAX_DRAG: 260,
  SPEED_MIN: 15,
  SPEED_MAX: 30,
  // Velocidad del dedo (px de juego por ms) en el tramo final del gesto. Un
  // arrastre lento da un toque suave (globo); un flick rapido, un remate.
  FLICK_WINDOW_MS: 100,
  FLICK_SLOW: 0.4,
  FLICK_FAST: 2.8,
  // A que altura cruza la linea: la marca donde se suelta el dedo sobre el arco.
  AIM_MIN_HEIGHT: 0.4,
  AIM_MAX_HEIGHT: 6,
  AIM_MAX_SIDE: 10,
  MAX_CURL: 38, // rad/s de giro con la curva maxima del dedo
  CURVE_ANGLE_REF: Phaser.Math.DegToRad(40),
  MIN_POINT_SPACING: 4,
  TIMEOUT: 5, // s: si nada lo resolvio antes, el tiro quedo corto
  STOPPED_SPEED: 0.4,
  CURL_BONUS: 12, // giro desde el que el gol cuenta como "con efecto"
};

// Puntos extra del modo 1 jugador: +1 por escuadra y +1 por gol con efecto.
const TOP_CORNER = { MIN_X: 2.6, MIN_Y: 1.6 };

const RESET_DELAY_MS = 1500;
const COMBO_RESET_DELAY_MS = 2000;
const START_LIVES = 3;
const MAX_LIVES = 5; // cada 3 goles seguidos se recupera una vida, hasta 5
const HIGH_SCORE_KEY = 'flickKickFamily_highScore';

// Orden de dibujo: lo mas cercano a la camara (z mayor) va arriba.
const depthForZ = (z) => 100 + z * 10;
const DEPTH = { BACKDROP: 0, AIM: 900, HUD: 1000, OVERLAY: 2000 };

// Hora del toque segun el propio evento, no la de cuando lo procesamos: si
// varios movimientos se procesan en el mismo cuadro, con performance.now()
// parecerian instantaneos y la velocidad del flick saldria mal.
function eventTime(pointer) {
  return pointer.event && pointer.event.timeStamp ? pointer.event.timeStamp : performance.now();
}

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

    const keeperKey = this.duel ? keeperTexture(this.duel.players[1]) : 'keeper_photo';
    this.keeperSprite = this.add.image(0, 0, keeperKey).setOrigin(0.5, KEEPER.FEET_ORIGIN_Y);
    this.wallSprites = Array.from({ length: WALL.MAX }, () =>
      this.add.image(0, 0, 'defender_placeholder').setOrigin(0.5, 1).setTint(WALL.TINT).setVisible(false),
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
        .setDisplaySize(WALL.HALF_WIDTH * 2.4 * p.scale, WALL.HEIGHT * p.scale)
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
    this.setupWall();
    this.setupKeeper();
    this.drawBackdrop();
    this.drawGoal();
    this.ballMoving = false;
    this.ballRotation = 0;
    this.syncBallVisual();
    if (this.distText) this.updateHud();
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

    this.distText = this.add.text(16, FIELD_HEIGHT - 34, '', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#2b1d0e',
      backgroundColor: '#f2e6c9',
      padding: { x: 10, y: 6 },
    });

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

    this.messageText = this.add
      .text(CENTER_X, 400, '', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.aimGraphics = this.add.graphics().setDepth(DEPTH.AIM);
    this.comboGraphics = this.add.graphics();

    [...this.hudItems, this.distText, this.pauseButton].forEach((o) =>
      o.setDepth(DEPTH.HUD),
    );
    this.comboGraphics.setDepth(DEPTH.HUD + 1);
    this.messageText.setDepth(DEPTH.HUD + 2);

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

    // De derecha a izquierda; se ven 3 casilleros, o mas si hay vidas extra.
    this.lifeIcons = [];
    for (let i = 0; i < MAX_LIVES; i++) {
      this.lifeIcons.push(this.add.image(FIELD_WIDTH - 24 - i * 28, 44, 'ball').setScale(0.0875));
    }

    hud.push(this.scoreText, this.highScoreText, ...this.lifeIcons);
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
    const slots = Math.max(START_LIVES, this.lives);
    this.lifeIcons.forEach((icon, i) => {
      icon.setVisible(i < slots);
      const lost = i >= this.lives;
      icon.setTint(lost ? 0x666666 : 0xffffff);
      icon.setAlpha(lost ? 0.4 : 1);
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
    this.dragStart = { x: pointer.x, y: pointer.y };
    this.dragPoints = [{ x: pointer.x, y: pointer.y, t: eventTime(pointer) }];
  }

  onPointerMove(pointer) {
    if (!this.dragging) return;

    const last = this.dragPoints[this.dragPoints.length - 1];
    if (Phaser.Math.Distance.Between(last.x, last.y, pointer.x, pointer.y) >= SHOT.MIN_POINT_SPACING) {
      this.dragPoints.push({ x: pointer.x, y: pointer.y, t: eventTime(pointer) });
    }

    const up = this.dragStart.y - pointer.y;
    const curveNorm = this.computeCurveNorm(this.dragPoints);
    const ballOnScreen = this.camera3d.project(this.ball.x, this.ball.y, this.ball.z);

    this.aimGraphics.clear();
    if (up > 10 && ballOnScreen) {
      const ready = up >= SHOT.MIN_DRAG;
      // Amarillo = tiro recto, celeste/naranja = curva hacia un lado u otro.
      const curveColor = curveNorm > 0.08 ? 0x4fc3f7 : curveNorm < -0.08 ? 0xff8a65 : 0xffe066;
      const color = ready ? curveColor : 0x888888;

      this.aimGraphics.lineStyle(4, color, 0.9);
      this.aimGraphics.beginPath();
      this.aimGraphics.moveTo(ballOnScreen.x, ballOnScreen.y);
      for (const p of this.dragPoints) {
        this.aimGraphics.lineTo(ballOnScreen.x + (p.x - this.dragStart.x), ballOnScreen.y + (p.y - this.dragStart.y));
      }
      this.aimGraphics.strokePath();
    }
  }

  onPointerUp(pointer) {
    if (!this.dragging) return;
    this.dragging = false;
    this.aimGraphics.clear();

    const points = this.dragPoints;
    this.dragPoints = [];
    const end = { x: pointer.x, y: pointer.y };
    const up = this.dragStart.y - end.y;
    if (up < SHOT.MIN_DRAG) return;

    const length = Phaser.Math.Distance.Between(this.dragStart.x, this.dragStart.y, end.x, end.y);
    const lengthNorm = Phaser.Math.Clamp((length - SHOT.MIN_DRAG) / (SHOT.MAX_DRAG - SHOT.MIN_DRAG), 0, 1);
    const flickNorm = Phaser.Math.Clamp(
      (this.computeFlickSpeed(points) - SHOT.FLICK_SLOW) / (SHOT.FLICK_FAST - SHOT.FLICK_SLOW),
      0,
      1,
    );
    const power = Phaser.Math.Clamp(lengthNorm * 0.3 + flickNorm * 0.7, 0, 1);
    const aim = this.aimFromSwipe(this.dragStart, end);

    this.shoot({
      speed: Phaser.Math.Linear(SHOT.SPEED_MIN, SHOT.SPEED_MAX, power),
      aimX: aim.x,
      aimY: aim.y,
      curl: this.computeCurveNorm(points) * SHOT.MAX_CURL,
    });
  }

  // El dedo apunta: la direccion del trazo, prolongada desde la pelota hasta
  // la linea de gol en pantalla, da a que lado va; el punto donde se suelta
  // el dedo, sobre el arco, da a que altura cruza (si se suelta antes de
  // llegar al arco, va baja; si se suelta por encima del travesaño, se va).
  aimFromSwipe(start, end) {
    const cam = this.camera3d;
    const ball = cam.project(this.ball.x, this.ball.y, this.ball.z);
    // Donde la direccion del gesto, saliendo de la pelota, corta la linea de
    // gol en pantalla (con la camara girada la linea queda inclinada).
    const a = cam.project(-SHOT.AIM_MAX_SIDE, 0, 0);
    const c = cam.project(SHOT.AIM_MAX_SIDE, 0, 0);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const ex = c.x - a.x;
    const ey = c.y - a.y;
    const den = dx * ey - dy * ex;
    const s = den === 0 ? 0 : ((a.x - ball.x) * ey - (a.y - ball.y) * ex) / den;
    const side = cam.screenToGoalPlane(ball.x + dx * s, ball.y + dy * s).x;
    const height = cam.screenToGoalPlane(end.x, end.y).y;
    return {
      x: Phaser.Math.Clamp(side, -SHOT.AIM_MAX_SIDE, SHOT.AIM_MAX_SIDE),
      y: Phaser.Math.Clamp(height, SHOT.AIM_MIN_HEIGHT, SHOT.AIM_MAX_HEIGHT),
    };
  }

  // Velocidad del tramo final del gesto (los ultimos FLICK_WINDOW_MS antes
  // de soltar), en px/ms.
  computeFlickSpeed(points) {
    if (!points || points.length < 2) return 0;

    const last = points[points.length - 1];
    let ref = points[0];
    for (let i = points.length - 1; i >= 0; i--) {
      ref = points[i];
      if (last.t - points[i].t >= SHOT.FLICK_WINDOW_MS) break;
    }

    const dt = last.t - ref.t;
    if (dt < 8) return 0;

    const dist = Phaser.Math.Distance.Between(ref.x, ref.y, last.x, last.y);
    return dist / dt;
  }

  // Compara hacia donde apunta la primera mitad del gesto contra la segunda
  // mitad: el angulo firmado entre esas dos direcciones es cuanto "giro" el
  // dedo. Girar hacia la derecha da curva a la derecha, sin importar de que
  // lado de la linea recta inicio-fin haya quedado el trazo (una curva
  // natural, que se va cerrando hacia un lado sin volver al centro, cae del
  // lado contrario de esa linea recta, por eso comparar contra ella daba el
  // efecto invertido).
  computeCurveNorm(points) {
    if (!points || points.length < 3) return 0;

    const first = points[0];
    const mid = points[Math.floor(points.length / 2)];
    const last = points[points.length - 1];

    const dir1x = mid.x - first.x;
    const dir1y = mid.y - first.y;
    const dir2x = last.x - mid.x;
    const dir2y = last.y - mid.y;

    const len1 = Math.hypot(dir1x, dir1y);
    const len2 = Math.hypot(dir2x, dir2y);
    if (len1 < 1 || len2 < 1) return 0;

    const cross = dir1x * dir2y - dir1y * dir2x;
    const dot = dir1x * dir2x + dir1y * dir2y;
    const turnAngle = Math.atan2(cross, dot);

    return Phaser.Math.Clamp(turnAngle / SHOT.CURVE_ANGLE_REF, -1, 1);
  }

  // ---------- Tiro ----------

  // aimX/aimY: punto del plano de la linea de gol (m) por donde cruzaria sin
  // efecto. La elevacion se calcula para pasar por ahi: un toque suave sale
  // mas levantado (y puede pasar por encima de la barrera), un remate fuerte
  // sale mas tendido.
  shoot({ speed, aimX, aimY, curl }) {
    const b = this.ball;
    const yaw = Math.atan2(aimX - b.x, b.z);
    const pitch = solveLaunchPitch(b.x, b.z, speed, yaw, aimY);
    launchBall(b, speed, yaw, pitch, curl);
    this.shotCurl = curl;
    this.lastLine = null;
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
      if (e.type === 'woodwork' && e.speed > 2) this.sfx.kick();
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
      if (Math.abs(this.shotCurl || 0) >= SHOT.CURL_BONUS) bonus.push('EFECTO');
      const points = 1 + bonus.length;
      this.goals += 1;
      this.score += points;
      this.streak += 1;
      if (this.score > this.highScore) {
        this.highScore = this.score;
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      }

      if (this.streak > 0 && this.streak % 3 === 0) {
        comboTriggered = true;
        const extraLife = this.lives < MAX_LIVES;
        if (extraLife) this.lives += 1;
        this.showComboCelebration(this.streak, extraLife);
        this.sfx.combo();
        vibrate([40, 30, 60]);
      } else {
        this.showMessage(bonus.length ? `¡GOL! +${points}\n${bonus.join(' + ')}` : '¡GOL!', '#ffe066');
        this.sfx.goal();
        vibrate([30, 40, 30]);
      }
    } else {
      this.streak = 0;
      this.lives -= 1;
      this.showMessage(MISS_LABELS[outcome] || 'FALLO', '#ff6b6b');
      this.sfx.miss();
      vibrate(25);
    }

    this.updateHud();
    // La pelota sigue con su fisica (rebota en el arquero, cae en la red...)
    // hasta que se prepara el siguiente tiro.
    this.time.delayedCall(comboTriggered ? COMBO_RESET_DELAY_MS : RESET_DELAY_MS, () => this.afterShot());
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
    this.messageText.setText(text);
    this.messageText.setColor(color);
    this.messageText.setAlign('center');
    this.messageText.setAlpha(1);
    this.messageText.setScale(0.7);
    this.tweens.add({
      targets: this.messageText,
      scale: 1,
      alpha: { from: 1, to: 0 },
      duration: 1100,
      ease: 'Cubic.Out',
    });
  }

  // Estrella de celebracion dibujada a mano (sin assets), para la racha de
  // goles seguidos: un poligono con puntas alternando radio largo/corto.
  drawStarburst(graphics, cx, cy, spikes, outerRadius, innerRadius, color) {
    graphics.clear();
    graphics.fillStyle(color, 1);
    graphics.beginPath();
    const total = spikes * 2;
    for (let i = 0; i < total; i++) {
      const r = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (Math.PI * i) / spikes - Math.PI / 2;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) graphics.moveTo(x, y);
      else graphics.lineTo(x, y);
    }
    graphics.closePath();
    graphics.fillPath();
  }

  showComboCelebration(streakCount, extraLife) {
    const cx = CENTER_X;
    const cy = 400;

    // Se dibuja centrado en el origen local y se posiciona el objeto en
    // (cx, cy), para que el tween de escala haga "pop" desde su propio
    // centro en vez de estirarse desde la esquina del mundo.
    this.drawStarburst(this.comboGraphics, 0, 0, 10, extraLife ? 115 : 95, extraLife ? 80 : 60, 0xffce33);
    this.comboGraphics.setPosition(cx, cy).setAlpha(1);
    this.comboGraphics.setScale(0.5);

    this.messageText.setText(`¡${streakCount}\nSEGUIDOS!${extraLife ? '\n+1 VIDA' : ''}`);
    this.messageText.setColor('#7a3b00');
    this.messageText.setAlign('center');
    this.messageText.setAlpha(1);
    this.messageText.setScale(0.5);

    this.tweens.add({
      targets: [this.comboGraphics, this.messageText],
      scale: 1,
      duration: 280,
      ease: 'Back.Out',
    });
    this.tweens.add({
      targets: [this.comboGraphics, this.messageText],
      alpha: { from: 1, to: 0 },
      delay: 900,
      duration: 500,
      ease: 'Cubic.Out',
      onComplete: () => this.comboGraphics.clear(),
    });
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
    if (levelUp) this.showMessage(`NIVEL ${next.tier + 1}`, '#7fdcff');
    this.canShoot = true;
  }

  // ---------- Bucle principal ----------

  update(time, delta) {
    if (this.paused) return;
    const dt = Math.min(delta, 50) / 1000;

    this.stadium.update(dt);
    this.updateKeeper(dt);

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
