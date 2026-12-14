// Fondo animado de la seleccion de jugador: un campo visto desde arriba con
// dos equipos de fichas que se pasan el balon y de vez en cuando tiran a
// puerta (a veces para el portero). Los equipos se visten con los colores de
// los jugadores elegidos (setTeams).
const MINI_PITCH = {
  MARGIN_X: 26,
  MARGIN_Y: 34,
  STRIPES: 10,
  GRASS: [0x2f8a3c, 0x287a34],
  LINE: 0xffffff,
  LINE_ALPHA: 0.6,
  DIM_ALPHA: 0.3, // velo oscuro para que los escudos destaquen
  TOKEN_RADIUS: 10,
  BALL_SIZE: 18,
  PASS_SPEED: 380, // px/s
  SHOT_SPEED: 650,
  WAIT_MS: [900, 2400], // pausa con el balon antes de pasar/tirar
  SHOT_CHANCE: 0.25,
  STEAL_CHANCE: 0.25, // pase que acaba en el rival
  SAVE_CHANCE: 0.4,
  CHASE: 0.25, // cuanto se acercan las fichas al balon
};

class TopDownPitch {
  constructor(scene, depth = -10) {
    this.scene = scene;
    const { width, height } = scene.scale;
    this.left = MINI_PITCH.MARGIN_X;
    this.right = width - MINI_PITCH.MARGIN_X;
    this.top = MINI_PITCH.MARGIN_Y;
    this.bottom = height - MINI_PITCH.MARGIN_Y;
    this.cx = width / 2;
    this.cy = height / 2;

    this.field = scene.add.graphics().setDepth(depth);
    this.drawField(width, height);
    this.nets = [this.top, this.bottom].map((y, i) => this.drawGoal(y, i === 0 ? -1 : 1, depth));

    // Velo sobre la hierba (no sobre fichas y balon, que asi se ven bien).
    scene.add.rectangle(width / 2, height / 2, width, height, 0x000000, MINI_PITCH.DIM_ALPHA).setDepth(depth + 0.5);
    this.tokenLayer = scene.add.graphics().setDepth(depth + 1);
    this.shadow = scene.add.ellipse(this.cx, this.cy, 14, 7, 0x000000, 0.35).setDepth(depth + 2);
    this.ball = scene.add.image(this.cx, this.cy, 'ball').setDepth(depth + 3);
    this.ball.setScale(MINI_PITCH.BALL_SIZE / this.ball.height);
    this.ballBase = this.ball.scale;

    // Equipo 0 defiende la porteria de abajo y ataca hacia arriba; el 1 al reves.
    const w = this.right - this.left;
    const h = this.bottom - this.top;
    const spot = (fx, fy) => ({ x: this.left + w * fx, y: this.top + h * fy });
    const formation = [
      [spot(0.5, 0.97), spot(0.5, 0.68), spot(0.22, 0.56), spot(0.78, 0.56)],
      [spot(0.5, 0.03), spot(0.5, 0.32), spot(0.22, 0.44), spot(0.78, 0.44)],
    ];
    this.tokens = [];
    formation.forEach((spots, team) =>
      spots.forEach((home, i) =>
        this.tokens.push({ team, keeper: i === 0, home, x: home.x, y: home.y, phase: Math.random() * 6.28 })
      )
    );
    this.colors = [
      { primary: 0x6b2fa3, secondary: 0xffffff },
      { primary: 0xd32f2f, secondary: 0x151515 },
    ];

    this.holder = this.tokens[1];
    this.flight = null;
    this.time = 0;
    this.placeBallAtHolder();
    this.scheduleNext();
  }

  setTeams(a, b) {
    this.colors = [a.colors, b.colors];
  }

  drawField(width, height) {
    const g = this.field;
    g.fillStyle(0x1f6b2c, 1).fillRect(0, 0, width, height);
    const band = (this.bottom - this.top) / MINI_PITCH.STRIPES;
    for (let i = 0; i < MINI_PITCH.STRIPES; i += 1) {
      g.fillStyle(MINI_PITCH.GRASS[i % 2], 1).fillRect(this.left - 14, this.top + i * band, this.right - this.left + 28, band);
    }

    g.lineStyle(3, MINI_PITCH.LINE, MINI_PITCH.LINE_ALPHA);
    g.strokeRect(this.left, this.top, this.right - this.left, this.bottom - this.top);
    g.lineBetween(this.left, this.cy, this.right, this.cy);
    g.strokeCircle(this.cx, this.cy, 62);
    g.fillStyle(MINI_PITCH.LINE, MINI_PITCH.LINE_ALPHA).fillCircle(this.cx, this.cy, 4);

    const boxW = 250;
    const boxH = 104;
    const smallW = 116;
    const smallH = 38;
    [
      [this.top, 1],
      [this.bottom, -1],
    ].forEach(([y, dir]) => {
      const y0 = dir > 0 ? y : y - boxH;
      g.strokeRect(this.cx - boxW / 2, y0, boxW, boxH);
      g.strokeRect(this.cx - smallW / 2, dir > 0 ? y : y - smallH, smallW, smallH);
      const spotY = y + dir * 72;
      g.fillCircle(this.cx, spotY, 3.5);
      // Medialuna: la parte del circulo del punto de penalti fuera del area.
      const start = dir > 0 ? 0.2 * Math.PI : 1.2 * Math.PI;
      g.beginPath();
      g.arc(this.cx, spotY, 50, start, start + 0.6 * Math.PI);
      g.strokePath();
    });

    const r = 12;
    [
      [this.left, this.top, 0],
      [this.right, this.top, 0.5],
      [this.right, this.bottom, 1],
      [this.left, this.bottom, 1.5],
    ].forEach(([x, y, a]) => {
      g.beginPath();
      g.arc(x, y, r, a * Math.PI, (a + 0.5) * Math.PI);
      g.strokePath();
    });
  }

  drawGoal(lineY, dir, depth) {
    const g = this.scene.add.graphics().setDepth(depth);
    const half = 38;
    const deep = 18;
    const y0 = dir < 0 ? lineY - deep : lineY;
    g.fillStyle(0xffffff, 0.12).fillRect(this.cx - half, y0, half * 2, deep);
    g.lineStyle(1, 0xffffff, 0.35);
    for (let x = this.cx - half; x <= this.cx + half; x += 7) g.lineBetween(x, y0, x, y0 + deep);
    for (let y = y0; y <= y0 + deep; y += 6) g.lineBetween(this.cx - half, y, this.cx + half, y);
    g.lineStyle(4, 0xffffff, 0.9).strokeRect(this.cx - half, y0, half * 2, deep);
    g.half = half;
    g.lineY = lineY;
    g.dir = dir;
    return g;
  }

  placeBallAtHolder() {
    const t = this.holder;
    const ahead = t.team === 0 ? -1 : 1;
    this.ball.setPosition(t.x, t.y + ahead * (MINI_PITCH.TOKEN_RADIUS + 6));
  }

  scheduleNext() {
    const [lo, hi] = MINI_PITCH.WAIT_MS;
    this.scene.time.delayedCall(Phaser.Math.Between(lo, hi), () => this.act());
  }

  act() {
    const from = this.holder;
    if (!from || this.flight) return;
    const attackingHalf = from.team === 0 ? from.y < this.cy + 60 : from.y > this.cy - 60;
    if (!from.keeper && attackingHalf && Math.random() < MINI_PITCH.SHOT_CHANCE) {
      this.shoot(from);
      return;
    }
    const team = Math.random() < MINI_PITCH.STEAL_CHANCE ? 1 - from.team : from.team;
    const options = this.tokens.filter((t) => t !== from && t.team === team && !(t.keeper && team !== from.team));
    const to = Phaser.Utils.Array.GetRandom(options);
    to.receive = { x: to.x, y: to.y }; // se queda esperando el pase
    this.kick(to.x, to.y, MINI_PITCH.PASS_SPEED, to.keeper ? 0 : 10, () => {
      to.receive = null;
      this.holder = to;
    });
    this.holder = null;
  }

  shoot(from) {
    const net = this.nets[from.team === 0 ? 0 : 1];
    const keeper = this.tokens.find((t) => t.keeper && t.team !== from.team);
    const targetX = this.cx + Phaser.Math.FloatBetween(-net.half + 6, net.half - 6);
    this.holder = null;
    if (Math.random() < MINI_PITCH.SAVE_CHANCE) {
      keeper.diveX = targetX;
      this.kick(targetX, keeper.home.y, MINI_PITCH.SHOT_SPEED, 6, () => {
        keeper.diveX = null;
        this.holder = keeper;
      });
      return;
    }
    const goalY = net.lineY + net.dir * 10;
    this.kick(targetX, goalY, MINI_PITCH.SHOT_SPEED, 14, () => this.goal(net, from.team));
  }

  goal(net, scorer) {
    this.scene.tweens.add({ targets: net, alpha: 0.4, duration: 90, yoyo: true, repeat: 3 });
    this.scene.tweens.add({
      targets: [this.ball, this.shadow],
      alpha: 0,
      delay: 700,
      duration: 300,
      onComplete: () => {
        // Saca de centro el equipo que ha encajado.
        this.holder = this.tokens.find((t) => t.team !== scorer && !t.keeper);
        this.holder.x = this.cx;
        this.holder.y = this.cy + (this.holder.team === 0 ? MINI_PITCH.TOKEN_RADIUS + 4 : -MINI_PITCH.TOKEN_RADIUS - 4);
        this.placeBallAtHolder();
        this.scene.tweens.add({ targets: [this.ball, this.shadow], alpha: 1, duration: 300 });
        this.scheduleNext();
      },
    });
  }

  // Vuelo del balon: avanza en linea recta y "sube" (crece y separa su sombra)
  // segun la altura indicada.
  kick(x, y, speed, lift, onArrive) {
    const sx = this.ball.x;
    const sy = this.ball.y;
    const duration = Math.max(250, (Phaser.Math.Distance.Between(sx, sy, x, y) / speed) * 1000);
    const spin = (Math.random() < 0.5 ? -1 : 1) * (duration / 1000) * 12;
    this.flight = { t: 0 };
    this.scene.tweens.add({
      targets: this.flight,
      t: 1,
      duration,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        const t = this.flight.t;
        const height = Math.sin(t * Math.PI) * lift;
        this.ball.setPosition(sx + (x - sx) * t, sy + (y - sy) * t - height);
        this.ball.setScale(this.ballBase * (1 + height / 40));
        this.ball.rotation = spin * t;
        this.shadow.setPosition(sx + (x - sx) * t, sy + (y - sy) * t + 5);
      },
      onComplete: () => {
        this.flight = null;
        onArrive();
        if (this.holder) this.scheduleNext();
      },
    });
  }

  update(dt) {
    this.time += dt;
    const bx = this.ball.x;
    const by = this.ball.y;
    this.tokens.forEach((t) => {
      let tx;
      let ty;
      if (t.keeper) {
        const want = t.diveX != null ? t.diveX : this.cx + (bx - this.cx) * 0.15;
        tx = Phaser.Math.Clamp(want, this.cx - 34, this.cx + 34);
        ty = t.home.y;
      } else if (t === this.holder) {
        tx = t.x;
        ty = t.y;
      } else if (t.receive) {
        tx = t.receive.x;
        ty = t.receive.y;
      } else {
        tx = t.home.x + (bx - t.home.x) * MINI_PITCH.CHASE + Math.sin(this.time * 0.9 + t.phase) * 14;
        ty = t.home.y + (by - t.home.y) * MINI_PITCH.CHASE + Math.cos(this.time * 0.7 + t.phase) * 10;
      }
      const rate = t.keeper && t.diveX != null ? 10 : 2.2;
      const k = 1 - Math.exp(-rate * dt);
      t.x += (tx - t.x) * k;
      t.y += (ty - t.y) * k;
    });
    if (this.holder && !this.flight) {
      this.placeBallAtHolder();
      this.shadow.setPosition(this.ball.x, this.ball.y + 5);
    }
    this.drawTokens();
  }

  drawTokens() {
    const g = this.tokenLayer.clear();
    const r = MINI_PITCH.TOKEN_RADIUS;
    this.tokens.forEach((t) => {
      const c = this.colors[t.team];
      g.fillStyle(0x000000, 0.3).fillCircle(t.x + 2, t.y + 3, r);
      g.fillStyle(t.keeper ? 0xffd23f : c.primary, 1).fillCircle(t.x, t.y, r);
      g.lineStyle(3, t.keeper ? c.primary : c.secondary, 1).strokeCircle(t.x, t.y, r);
    });
  }
}
