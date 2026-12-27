// Estadio detras del arco: techo con focos, dos bandejas de hinchada vestida
// con los colores del jugador elegido, banderas que flamean, pancartas y una
// valla LED. Todo vive en un plano vertical a STADIUM.Z metros y se ubica en
// pantalla con la misma PitchCamera que la cancha.
const STADIUM = {
  Z: -20,
  // Alturas en metros sobre el cesped.
  BOARD: [0, 1],
  LOWER: [1.15, 4.3],
  BALCONY: [4.3, 4.9],
  UPPER: [4.9, 7.4],
  ROOF: [7.4, 8.6],
  FAN_METERS: 0.55, // ancho de un hincha en el plano de la tribuna
  FLAGS_X: [-8, -3.2, 2.6, 7.4],
  BANNERS_X: [-9.5, -5.5, 5.5, 9.5],
  LIGHTS_SPACING: 3,
  SKY_TOP: 0x07101f,
  SKY_BOTTOM: 0x1d3a66,
};

const CROWD_TILE = { FAN_W: 8, ROW_H: 16, FANS: 12, ROWS: 2 };
const SKIN_TONES = ['#f1c7a3', '#e0ac85', '#c68863', '#8d5a3b', '#f6d5bd'];

function hexColor(n) {
  return '#' + n.toString(16).padStart(6, '0');
}

function shade(n, k) {
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return (r << 16) | (g << 8) | b;
}

class Stadium {
  constructor(scene, character, depth) {
    this.scene = scene;
    this.team = character;
    this.colors = character.colors;
    this.time = 0;
    this.cheerTime = 0;

    this.crowdKey = this.makeCrowdTexture();
    this.ledKey = this.makeLedTexture();

    this.back = scene.add.graphics().setDepth(depth);
    this.upper = scene.add.tileSprite(0, 0, 10, 10, this.crowdKey).setOrigin(0, 0).setDepth(depth + 0.1);
    this.lower = scene.add.tileSprite(0, 0, 10, 10, this.crowdKey).setOrigin(0, 0).setDepth(depth + 0.1);
    this.board = scene.add.tileSprite(0, 0, 10, 10, this.ledKey).setOrigin(0, 0).setDepth(depth + 0.1);
    this.front = scene.add.graphics().setDepth(depth + 0.2);
    this.flags = scene.add.graphics().setDepth(depth + 0.3);
    this.bannerText = scene.add
      .text(0, 0, '', { fontFamily: 'Arial Black, Arial, sans-serif', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(depth + 0.25);
    this.lower.tilePositionX = 37;
    this.updateBannerText();
  }

  updateBannerText() {
    this.bannerText.setText(`¡VAMOS ${this.team.name.toUpperCase()}!`);
    this.bannerText.setColor(hexColor(this.colors.secondary === 0xffffff ? 0xffffff : 0xffe066));
  }

  // Cambia la hinchada al equipo de otro jugador (modo 2 jugadores).
  setTeam(character) {
    if (character.id === this.team.id) return;
    this.team = character;
    this.colors = character.colors;
    this.crowdKey = this.makeCrowdTexture();
    this.ledKey = this.makeLedTexture();
    this.upper.setTexture(this.crowdKey);
    this.lower.setTexture(this.crowdKey);
    this.board.setTexture(this.ledKey);
    this.updateBannerText();
    if (this.cam) this.layout(this.cam, this.width);
  }

  // Hinchas en dos filas: torso con la camiseta del equipo (o la segunda
  // camiseta), cabeza, y algunos con brazos arriba o bufanda.
  makeCrowdTexture() {
    const key = `crowd_${this.team.id}`;
    const textures = this.scene.textures;
    if (textures.exists(key)) return key;
    const { FAN_W, ROW_H, FANS, ROWS } = CROWD_TILE;
    const tex = textures.createCanvas(key, FAN_W * FANS, ROW_H * ROWS);
    const ctx = tex.getContext();
    ctx.fillStyle = '#14171e';
    ctx.fillRect(0, 0, tex.width, tex.height);
    const primary = hexColor(this.colors.primary);
    const secondary = hexColor(this.colors.secondary);
    const others = ['#ffffff', '#20242c', primary];
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let row = 0; row < ROWS; row++) {
      const y0 = row * ROW_H;
      ctx.fillStyle = '#1f232c'; // respaldo de los asientos
      ctx.fillRect(0, y0 + ROW_H - 3, tex.width, 3);
      for (let i = 0; i < FANS; i++) {
        const x = i * FAN_W + (row % 2 ? FAN_W / 2 : 0);
        const r = rand();
        const shirt = r < 0.75 ? primary : r < 0.93 ? secondary : others[Math.floor(rand() * others.length)];
        const skin = SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)];
        const dy = Math.floor(rand() * 2);
        const draw = (ox) => {
          ctx.fillStyle = shirt;
          ctx.fillRect(ox + 1, y0 + 7 + dy, FAN_W - 2, ROW_H - 9 - dy);
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.arc(ox + FAN_W / 2, y0 + 5 + dy, 2.6, 0, Math.PI * 2);
          ctx.fill();
          const pose = rand();
          if (pose < 0.3) {
            ctx.fillRect(ox, y0 + 1 + dy, 1.5, 6); // brazos arriba
            ctx.fillRect(ox + FAN_W - 1.5, y0 + 1 + dy, 1.5, 6);
          } else if (pose < 0.45) {
            ctx.fillStyle = secondary === shirt ? primary : secondary; // bufanda
            ctx.fillRect(ox - 1, y0 + 1 + dy, FAN_W + 2, 2);
          }
        };
        draw(x);
        if (x + FAN_W > tex.width) draw(x - tex.width); // continuidad al repetir
      }
    }
    tex.refresh();
    return key;
  }

  makeLedTexture() {
    const key = `led_${this.team.id}`;
    const textures = this.scene.textures;
    if (textures.exists(key)) return key;
    const label = `ENZO FÚTBOL TOTAL   ★   ${this.team.name.toUpperCase()}   ★   `;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = 'bold 13px Arial, sans-serif';
    const w = Math.ceil(probe.measureText(label).width);
    const tex = textures.createCanvas(key, w, 20);
    const ctx = tex.getContext();
    ctx.fillStyle = hexColor(this.colors.panel || shade(this.colors.primary, 0.55));
    ctx.fillRect(0, 0, w, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let x = 0; x < w; x += 3) ctx.fillRect(x, 0, 1, 20); // puntos del LED
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 10.5);
    tex.refresh();
    return key;
  }

  y(height) {
    return this.cam.project(0, height, STADIUM.Z).y;
  }

  x(worldX) {
    return this.cam.project(worldX, 0, STADIUM.Z).x;
  }

  // Ubica todo para la camara actual (cambia con la distancia del tiro).
  // Devuelve la y de pantalla donde la tribuna toca el cesped.
  layout(cam, width) {
    this.cam = cam;
    this.width = width;
    const scale = cam.project(0, 0, STADIUM.Z).scale;
    this.scale = scale;
    const S = STADIUM;
    const roofTop = this.y(S.ROOF[1]);
    const upperTop = this.y(S.UPPER[1]);
    const balconyTop = this.y(S.BALCONY[1]);
    const lowerTop = this.y(S.LOWER[1]);
    const boardTop = this.y(S.BOARD[1]);
    const ground = this.y(0);

    const g = this.back;
    g.clear();
    // Cielo de noche, en bandas para que funcione igual en Canvas y WebGL.
    const BANDS = 16;
    const skyBottom = roofTop + 2;
    for (let i = 0; i < BANDS; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.IntegerToColor(S.SKY_TOP),
        Phaser.Display.Color.IntegerToColor(S.SKY_BOTTOM),
        BANDS - 1,
        i,
      );
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      g.fillRect(0, (skyBottom * i) / BANDS, width, skyBottom / BANDS + 1);
    }
    // Techo: estructura oscura con cerchas.
    g.fillStyle(0x22262e, 1);
    g.fillRect(0, roofTop, width, upperTop - roofTop);
    g.lineStyle(Math.max(1, 0.08 * scale), 0x343a46, 1);
    for (let x = -24; x <= 24; x += 2) {
      g.lineBetween(this.x(x), roofTop, this.x(x + 1), upperTop);
      g.lineBetween(this.x(x + 1), upperTop, this.x(x + 2), roofTop);
    }
    g.fillStyle(0x3b4250, 1);
    g.fillRect(0, upperTop - Math.max(2, 0.12 * scale), width, Math.max(2, 0.12 * scale));
    // Escalones de cemento detras de cada bandeja.
    g.fillStyle(0x14171e, 1);
    g.fillRect(0, upperTop, width, ground - upperTop);

    const fanScale = (S.FAN_METERS * scale) / CROWD_TILE.FAN_W;
    for (const [sprite, top, bottom] of [
      [this.upper, upperTop, balconyTop],
      [this.lower, lowerTop, boardTop - Math.max(1, 0.1 * scale)],
    ]) {
      sprite.setPosition(0, top).setSize(width, bottom - top);
      sprite.setTileScale(fanScale, fanScale);
    }
    this.board.setPosition(0, boardTop).setSize(width, ground - boardTop);
    const ledScale = (ground - boardTop) / 20;
    this.board.setTileScale(ledScale, ledScale);

    const f = this.front;
    f.clear();
    // La bandeja de arriba queda en la sombra del techo.
    f.fillStyle(0x000000, 0.3);
    f.fillRect(0, upperTop, width, balconyTop - upperTop);
    f.fillStyle(0x000000, 0.35);
    f.fillRect(0, upperTop, width, Math.max(2, 0.5 * scale));
    // Baranda entre bandejas, del color del equipo.
    f.fillStyle(this.colors.panel || shade(this.colors.primary, 0.6), 1);
    f.fillRect(0, balconyTop, width, lowerTop - balconyTop);
    f.fillStyle(0xffffff, 0.25);
    f.fillRect(0, balconyTop, width, Math.max(1, 0.06 * scale));
    // Pancartas colgadas de la baranda.
    for (const bx of S.BANNERS_X) {
      const left = this.x(bx - 0.9);
      const right = this.x(bx + 0.9);
      const bottom = this.y(S.BALCONY[0] - 1.1);
      const third = (right - left) / 3;
      f.fillStyle(this.colors.primary, 1);
      f.fillRect(left, lowerTop, right - left, bottom - lowerTop);
      f.fillStyle(this.colors.secondary, 1);
      f.fillRect(left + third, lowerTop, third, bottom - lowerTop);
    }
    // Pancarta central con el nombre.
    const cLeft = this.x(-3.6);
    const cRight = this.x(3.6);
    const cBottom = this.y(S.BALCONY[0] - 0.9);
    f.fillStyle(this.colors.panel || this.colors.primary, 1);
    f.fillRect(cLeft, lowerTop, cRight - cLeft, cBottom - lowerTop);
    f.lineStyle(Math.max(1, 0.06 * scale), this.colors.secondary, 1);
    f.strokeRect(cLeft, lowerTop, cRight - cLeft, cBottom - lowerTop);
    this.bannerText.setPosition(width / 2, (lowerTop + cBottom) / 2);
    this.bannerText.setFontSize(Math.max(8, Math.round(0.55 * scale)));
    // Focos en el borde del techo, con su halo.
    for (let x = -24; x <= 24; x += S.LIGHTS_SPACING) {
      const lx = this.x(x);
      const ly = this.y(S.ROOF[0] + 0.35);
      f.fillStyle(0xfff3c4, 0.12);
      f.fillCircle(lx, ly, 1.0 * scale);
      f.fillStyle(0xfff3c4, 0.25);
      f.fillCircle(lx, ly, 0.6 * scale);
      f.fillStyle(0xfffbe8, 1);
      f.fillRect(lx - 0.3 * scale, ly - 0.12 * scale, 0.6 * scale, 0.24 * scale);
    }
    // Marco de la valla LED.
    f.fillStyle(0x0b0d12, 1);
    f.fillRect(0, boardTop - Math.max(1, 0.1 * scale), width, Math.max(1, 0.1 * scale));

    this.drawFlags();
    return ground;
  }

  drawFlags() {
    const g = this.flags;
    g.clear();
    if (!this.cam) return;
    const s = this.scale;
    const speed = this.cheerTime > 0 ? 9 : 4;
    for (const [i, fx] of STADIUM.FLAGS_X.entries()) {
      const baseX = this.x(fx);
      const poleTop = this.y(3.0);
      const poleBottom = this.y(1.4);
      g.lineStyle(Math.max(1, 0.05 * s), 0xcfd3da, 1);
      g.lineBetween(baseX, poleBottom, baseX, poleTop);
      const W = 1.3 * s;
      const H = 0.8 * s;
      const SEG = 6;
      const top = [];
      const mid = [];
      const bottom = [];
      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG;
        const wave = Math.sin(this.time * speed + i * 1.7 - t * 3.5) * 0.12 * s * t;
        const px = baseX + (i % 2 ? -1 : 1) * W * t;
        top.push({ x: px, y: poleTop + wave });
        mid.push({ x: px, y: poleTop + H / 2 + wave });
        bottom.push({ x: px, y: poleTop + H + wave });
      }
      g.fillStyle(this.colors.primary, 1);
      g.fillPoints([...top, ...mid.slice().reverse()], true);
      g.fillStyle(this.colors.secondary, 1);
      g.fillPoints([...mid, ...bottom.slice().reverse()], true);
    }
  }

  cheer() {
    this.cheerTime = 2.2;
  }

  update(dt) {
    this.time += dt;
    this.cheerTime = Math.max(0, this.cheerTime - dt);
    const cheering = this.cheerTime > 0;
    const amp = cheering ? 3 : 0.6;
    const freq = cheering ? 16 : 3;
    this.lower.tilePositionY = Math.sin(this.time * freq) * amp;
    this.upper.tilePositionY = Math.sin(this.time * freq + 1.3) * amp;
    this.board.tilePositionX += 30 * dt;
    this.drawFlags();
  }
}
