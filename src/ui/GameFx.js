// Efectos de los mensajes del partido, dibujados con codigo (sin imagenes):
// - banner(): cartel con forma de cinta que entra con rebote y sale de lado.
//   Dorado para goles, rojo para fallos (con temblor), oscuro para avisos.
// - celebrate(): racha de goles seguidos, con rayos girando y confeti.
// - lifeGained(): un balon brillante vuela desde el centro a su casilla de vida.
// - lifeLost(): el balon de la casilla se cae girando y se apaga.
const FX_STYLE = {
  gold: { panel: 0xffc83d, light: 0xffe58a, border: 0x7a3b00, text: '#4a2400' },
  red: { panel: 0xd7263d, light: 0xf2647a, border: 0x4a0010, text: '#ffffff' },
  dark: { panel: 0x0b2410, light: 0x1f4d2a, border: 0xffffff, text: null },
};

class GameFx {
  constructor(scene, depth, cx, cy) {
    this.scene = scene;
    this.depth = depth;
    this.cx = cx;
    this.cy = cy;
    this.current = null;
    if (!scene.textures.exists('fx_confetti')) {
      const g = scene.make.graphics({ add: false });
      g.fillStyle(0xffffff, 1).fillRect(0, 0, 9, 5);
      g.generateTexture('fx_confetti', 9, 5);
      g.clear().fillStyle(0xffffff, 1).fillCircle(8, 8, 8);
      g.generateTexture('fx_dot', 16, 16);
      g.destroy();
    }
  }

  styleFor(color) {
    if (color === '#ffe066') return FX_STYLE.gold;
    if (color === '#ff6b6b') return FX_STYLE.red;
    return { ...FX_STYLE.dark, text: color };
  }

  // Cartel con el texto. Sustituye al anterior si todavia se ve.
  banner(text, color, { hold = 750, y = this.cy, big = false } = {}) {
    const scene = this.scene;
    const style = this.styleFor(color);
    if (this.current) this.current.destroy();

    const label = scene.add
      .text(0, 0, text, {
        fontFamily: 'Arial, sans-serif',
        fontSize: big ? '40px' : '32px',
        fontStyle: 'bold',
        color: style.text,
        align: 'center',
      })
      .setOrigin(0.5);
    const w = Math.max(200, label.width + 70);
    const h = label.height + 26;
    const g = scene.add.graphics();
    // Cinta: colas en V a los lados, sombra, cuerpo, brillo arriba y borde.
    const tail = (dir) => {
      const x0 = (dir * w) / 2 - dir * 14;
      const x1 = x0 + dir * 40;
      g.fillStyle(Phaser.Display.Color.ValueToColor(style.panel).darken(30).color, 1);
      g.fillPoints(
        [
          { x: x0, y: -h / 2 + 10 },
          { x: x1, y: -h / 2 + 10 },
          { x: x1 - dir * 14, y: 8 },
          { x: x1, y: h / 2 + 8 },
          { x: x0, y: h / 2 + 8 },
        ],
        true
      );
    };
    tail(-1);
    tail(1);
    g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2 + 4, -h / 2 + 6, w, h, 14);
    g.fillStyle(style.panel, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.fillStyle(style.light, 1).fillRoundedRect(-w / 2 + 8, -h / 2 + 5, w - 16, h * 0.32, 8);
    g.lineStyle(3, style.border, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);

    const box = scene.add.container(this.cx, y, [g, label]).setDepth(this.depth);
    box.setScale(0.2, 0.2).setAngle(style === FX_STYLE.red ? -4 : 0);
    label.setScale(1.3);
    this.current = box;

    scene.tweens.add({ targets: box, scaleX: 1, scaleY: 1, duration: 300, ease: 'Back.Out' });
    scene.tweens.add({ targets: label, scale: 1, duration: 380, ease: 'Back.Out', delay: 80 });
    if (style === FX_STYLE.red) {
      // Temblor de "¡no!" y un pelin de camara.
      scene.tweens.add({ targets: box, x: this.cx + 9, duration: 45, yoyo: true, repeat: 4, delay: 260 });
      scene.cameras.main.shake(180, 0.006);
    }
    scene.tweens.add({
      targets: box,
      x: this.cx + 420,
      alpha: 0,
      delay: 300 + hold,
      duration: 320,
      ease: 'Cubic.In',
      onComplete: () => {
        if (this.current === box) this.current = null;
        box.destroy();
      },
    });
    return box;
  }

  // Racha: rayos dorados girando detras del cartel y confeti desde el centro.
  celebrate(text) {
    const scene = this.scene;
    const rays = scene.add.graphics({ x: this.cx, y: this.cy }).setDepth(this.depth - 1);
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      rays.fillStyle(i % 2 ? 0xffe066 : 0xffffff, 0.35);
      rays.fillTriangle(0, 0, Math.cos(a) * 260, Math.sin(a) * 260, Math.cos(a + 0.17) * 260, Math.sin(a + 0.17) * 260);
    }
    rays.setScale(0).setAlpha(1);
    scene.tweens.add({ targets: rays, scale: 1, duration: 400, ease: 'Back.Out' });
    scene.tweens.add({ targets: rays, angle: 90, duration: 1800 });
    scene.tweens.add({
      targets: rays,
      alpha: 0,
      delay: 1200,
      duration: 500,
      onComplete: () => rays.destroy(),
    });

    const burst = scene.add.particles(this.cx, this.cy, 'fx_confetti', {
      speed: { min: 180, max: 420 },
      angle: { min: 0, max: 360 },
      gravityY: 380,
      lifespan: 1600,
      rotate: { min: 0, max: 360 },
      scaleY: { onUpdate: (p, key, t) => Math.cos(t * 24 + p.x * 0.05) },
      alpha: { start: 1, end: 0, ease: 'Cubic.In' },
      tint: [0xffd23f, 0xffffff, 0xff5c8a, 0x4fc3f7, 0x7ee081],
      emitting: false,
    });
    burst.setDepth(this.depth + 1);
    burst.explode(60);
    scene.time.delayedCall(1800, () => burst.destroy());

    this.banner(text, '#ffe066', { hold: 1000, big: true });
  }

  // La diana acertada: crece, se apaga y suelta confeti desde su sitio.
  burst(target) {
    const scene = this.scene;
    scene.tweens.killTweensOf(target);
    scene.tweens.add({ targets: target, scale: target.scaleX * 2, alpha: 0, duration: 420, ease: 'Cubic.Out' });
    this.ring(target.x, target.y, 0xffe066);
    const bits = scene.add.particles(target.x, target.y, 'fx_confetti', {
      speed: { min: 80, max: 240 },
      angle: { min: 0, max: 360 },
      gravityY: 300,
      lifespan: 900,
      rotate: { min: 0, max: 360 },
      alpha: { start: 1, end: 0 },
      tint: [0xe02b2b, 0xffffff, 0xffe066],
      emitting: false,
    });
    bits.setDepth(this.depth - 1);
    bits.explode(30);
    scene.time.delayedCall(1000, () => bits.destroy());
  }

  // Un balon con halo aparece en el centro, crece y vuela en curva hasta
  // la casilla; al llegar llama a onArrive (que enciende la casilla) y hace
  // un anillo de brillo y un "+1".
  lifeGained(slot, onArrive) {
    const scene = this.scene;
    const glow = scene.add.image(this.cx, this.cy + 70, 'fx_dot').setTint(0xffe066).setAlpha(0.7).setDepth(this.depth + 2);
    const ball = scene.add.image(this.cx, this.cy + 70, 'ball').setDepth(this.depth + 3);
    const size = slot.displayHeight || 22;
    const endScale = slot.scaleX;
    ball.setScale(0);
    glow.setScale(0);
    scene.tweens.add({ targets: ball, scale: endScale * 2.6, duration: 300, ease: 'Back.Out' });
    scene.tweens.add({ targets: glow, scale: (size * 3.2) / 16, duration: 300, ease: 'Back.Out' });

    const path = { t: 0 };
    const sx = this.cx;
    const sy = this.cy + 70;
    const ex = slot.x;
    const ey = slot.y;
    const cx = (sx + ex) / 2 - 90;
    const cy = Math.min(sy, ey) - 60;
    scene.tweens.add({
      targets: path,
      t: 1,
      delay: 650,
      duration: 650,
      ease: 'Sine.InOut',
      onUpdate: () => {
        const t = path.t;
        const u = 1 - t;
        const x = u * u * sx + 2 * u * t * cx + t * t * ex;
        const y = u * u * sy + 2 * u * t * cy + t * t * ey;
        ball.setPosition(x, y).setScale(endScale * (2.6 - 1.6 * t)).setAngle(t * 540);
        glow.setPosition(x, y).setScale(((size * (3.2 - 1.8 * t)) / 16));
        if (Math.random() < 0.6) this.spark(x, y, 0xffe066);
      },
      onComplete: () => {
        ball.destroy();
        glow.destroy();
        onArrive();
        this.ring(ex, ey, 0xffe066);
        scene.tweens.add({ targets: slot, scale: endScale * 1.7, yoyo: true, duration: 160, ease: 'Quad.Out' });
        this.floatText(ex - 6, ey + 26, '+1', '#ffe066');
      },
    });
  }

  // La vida perdida: una copia del balon de la casilla cae girando, roja.
  lifeLost(slot) {
    const scene = this.scene;
    const ball = scene.add.image(slot.x, slot.y, 'ball').setScale(slot.scaleX).setDepth(this.depth + 3);
    ball.setTint(0xff4d4d);
    this.ring(slot.x, slot.y, 0xff4d4d);
    this.floatText(slot.x - 6, slot.y + 26, '-1', '#ff6b6b');
    scene.tweens.add({
      targets: ball,
      y: slot.y + 140,
      x: slot.x - 30,
      angle: -260,
      alpha: 0,
      scale: slot.scaleX * 0.6,
      duration: 900,
      ease: 'Quad.In',
      onComplete: () => ball.destroy(),
    });
  }

  ring(x, y, color) {
    const ring = this.scene.add.circle(x, y, 10).setStrokeStyle(3, color, 1).setDepth(this.depth + 2);
    this.scene.tweens.add({
      targets: ring,
      scale: 3,
      alpha: 0,
      duration: 450,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    });
  }

  spark(x, y, color) {
    const dot = this.scene.add
      .image(x + Phaser.Math.Between(-6, 6), y + Phaser.Math.Between(-6, 6), 'fx_dot')
      .setTint(color)
      .setScale(0.35)
      .setDepth(this.depth + 1);
    this.scene.tweens.add({ targets: dot, scale: 0, alpha: 0, duration: 380, onComplete: () => dot.destroy() });
  }

  floatText(x, y, text, color) {
    const t = this.scene.add
      .text(x, y, text, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(this.depth + 3);
    this.scene.tweens.add({
      targets: t,
      y: y + 22,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.Out',
      onComplete: () => t.destroy(),
    });
  }
}
