class ResultScene extends Phaser.Scene {
  constructor() {
    super('ResultScene');
  }

  init(data) {
    this.result = data;
  }

  create() {
    const { width, height } = this.scale;
    if (this.result.duel) {
      this.createDuelResult(this.result.duel);
      return;
    }
    const { score, goals, highScore, isNewRecord } = this.result;

    this.add.rectangle(width / 2, height / 2, width, height, 0x0d3d15);

    const character = this.registry.get('selectedCharacter');
    if (character) {
      this.add.image(width / 2, height * 0.12, character.crest).setDisplaySize(100, 126);
    }

    this.add
      .text(width / 2, height * 0.24, 'FIN DE LA PARTIDA', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ff8a8a',
        align: 'center',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.36, `Puntos: ${score}  (${goals || 0} goles)`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.43, `Maxima puntuacion: ${highScore}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '18px',
        color: '#dfffe0',
      })
      .setOrigin(0.5);

    if (isNewRecord) {
      this.add
        .text(width / 2, height * 0.5, '¡NUEVO RECORD!', {
          fontFamily: 'Arial, sans-serif',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ffe066',
        })
        .setOrigin(0.5);
    }

    const playButton = this.add
      .text(width / 2, height * 0.64, 'JUGAR DE NUEVO', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#0d3d15',
        backgroundColor: '#ffffff',
        padding: { x: 28, y: 14 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    playButton.on('pointerdown', () => {
      this.registry.get('sfx').tap();
      this.scene.start('GameScene');
    });

    const menuButton = this.add
      .text(width / 2, height * 0.75, 'MENU', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '18px',
        color: '#dfffe0',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    menuButton.on('pointerdown', () => {
      this.registry.get('sfx').tap();
      this.scene.start('MenuScene');
    });
  }

  createDuelResult({ players, goals, winner }) {
    const { width, height } = this.scale;
    const sfx = this.registry.get('sfx');
    this.add.rectangle(width / 2, height / 2, width, height, 0x0d3d15);
    const champ = players[winner];
    const glow = Phaser.Display.Color.IntegerToColor(champ.colors.primary);

    // Rayos de luz girando detras de la copa.
    const rays = this.add.graphics({ x: width / 2, y: height * 0.2 });
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      rays.fillStyle(i % 2 ? 0xffe066 : glow.color, 0.16);
      rays.fillTriangle(0, 0, Math.cos(a) * 420, Math.sin(a) * 420, Math.cos(a + 0.2) * 420, Math.sin(a + 0.2) * 420);
    }
    this.tweens.add({ targets: rays, angle: 360, duration: 24000, repeat: -1 });

    // La copa entra creciendo y luego flota.
    makeTrophyTexture(this);
    const trophy = this.add.image(width / 2, height * 0.2, 'trophy').setScale(0);
    const trophyScale = 220 / trophy.height;
    this.tweens.add({
      targets: trophy,
      scale: trophyScale,
      duration: 700,
      ease: 'Back.easeOut',
      onComplete: () =>
        this.tweens.add({ targets: trophy, y: trophy.y - 8, yoyo: true, repeat: -1, duration: 1100, ease: 'Sine.easeInOut' }),
    });
    this.time.addEvent({ delay: 900, loop: true, callback: () => this.sparkle(trophy) });

    const crest = this.add.image(width / 2, height * 0.45, champ.crest).setDisplaySize(124, 156);
    this.tweens.add({ targets: crest, scale: crest.scale * 1.06, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });

    this.add
      .text(width / 2, height * 0.6, `¡GANA ${champ.name.toUpperCase()}!`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0d3d15',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.665, `${players[0].name.toUpperCase()}  ${goals[0]} - ${goals[1]}  ${players[1].name.toUpperCase()}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0d3d15',
        strokeThickness: 5,
      })
      .setOrigin(0.5);

    this.launchConfetti(champ);
    sfx.combo();

    const playButton = this.add
      .text(width / 2, height * 0.77, 'REVANCHA', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#0d3d15',
        backgroundColor: '#ffffff',
        padding: { x: 28, y: 14 },
      })
      .setOrigin(0.5)
      .setDepth(5)
      .setInteractive({ useHandCursor: true });
    playButton.on('pointerdown', () => {
      sfx.tap();
      this.scene.start('GameScene');
    });

    const menuButton = this.add
      .text(width / 2, height * 0.87, 'MENU', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        padding: { x: 16, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(5)
      .setInteractive({ useHandCursor: true });
    menuButton.on('pointerdown', () => {
      sfx.tap();
      this.scene.start('MenuScene');
    });
  }

  // Confeti: un estallido inicial y luego lluvia continua, con los colores
  // del campeon mezclados con dorado y blanco.
  launchConfetti(champ) {
    const { width } = this.scale;
    if (!this.textures.exists('confetti')) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xffffff, 1).fillRect(0, 0, 10, 6);
      g.generateTexture('confetti', 10, 6);
      g.destroy();
    }
    const tint = [champ.colors.primary, champ.colors.secondary, 0xffd23f, 0xffffff, 0x4fc3f7, 0xff5c8a, 0x7ee081];
    const flutter = { onUpdate: (p, key, t) => Math.cos(t * 28 + p.x * 0.05) };
    const config = {
      x: { min: 0, max: width },
      y: -12,
      lifespan: 6000,
      speedY: { min: 90, max: 190 },
      speedX: { min: -50, max: 50 },
      gravityY: 25,
      rotate: { min: 0, max: 360 },
      scaleY: flutter,
      tint,
      frequency: 45,
      quantity: 2,
    };
    this.add.particles(0, 0, 'confetti', config).setDepth(4);

    // Estallido desde los dos lados de abajo hacia el centro.
    [0, width].forEach((x) => {
      const burst = this.add.particles(x, this.scale.height * 0.62, 'confetti', {
        lifespan: 3500,
        speed: { min: 260, max: 520 },
        angle: x === 0 ? { min: -80, max: -45 } : { min: -135, max: -100 },
        gravityY: 260,
        rotate: { min: 0, max: 360 },
        scaleY: flutter,
        tint,
        emitting: false,
      });
      burst.setDepth(4);
      burst.explode(70);
    });
  }

  sparkle(trophy) {
    const x = trophy.x + Phaser.Math.Between(-60, 60);
    const y = trophy.y + Phaser.Math.Between(-100, 40);
    const star = this.add.star(x, y, 4, 3, 13, 0xffffff).setScale(0).setDepth(3);
    this.tweens.add({ targets: star, scale: 1, angle: 90, yoyo: true, duration: 260, onComplete: () => star.destroy() });
  }
}

// Copa dorada al estilo de la del Mundial: base con dos anillos verdes,
// dos figuras en espiral que suben y sostienen un globo terraqueo.
function makeTrophyTexture(scene) {
  if (scene.textures.exists('trophy')) return;
  const W = 200;
  const H = 300;
  const tex = scene.textures.createCanvas('trophy', W, H);
  const ctx = tex.getContext();
  const cx = W / 2;
  const gold = (x0, x1) => {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, '#8a5a0b');
    g.addColorStop(0.3, '#f7d55a');
    g.addColorStop(0.5, '#fff3b0');
    g.addColorStop(0.7, '#e9b32c');
    g.addColorStop(1, '#7a4c06');
    return g;
  };

  // Base.
  ctx.beginPath();
  ctx.moveTo(cx - 62, 296);
  ctx.lineTo(cx + 62, 296);
  ctx.lineTo(cx + 50, 244);
  ctx.lineTo(cx - 50, 244);
  ctx.closePath();
  ctx.fillStyle = gold(cx - 62, cx + 62);
  ctx.fill();
  ctx.save();
  ctx.clip();
  [254, 274].forEach((y) => {
    const g = ctx.createLinearGradient(cx - 62, 0, cx + 62, 0);
    g.addColorStop(0, '#0b3d1e');
    g.addColorStop(0.5, '#2fa35a');
    g.addColorStop(1, '#0b3d1e');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, 11);
  });
  ctx.restore();

  // Cuerpo: se estrecha y luego se abre en dos "brazos" hacia el globo.
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 48, 246);
    ctx.bezierCurveTo(cx - 44, 214, cx - 20, 206, cx - 22, 184);
    ctx.bezierCurveTo(cx - 26, 160, cx - 62, 140, cx - 46, 96);
    ctx.lineTo(cx + 46, 96);
    ctx.bezierCurveTo(cx + 62, 140, cx + 26, 160, cx + 22, 184);
    ctx.bezierCurveTo(cx + 20, 206, cx + 44, 214, cx + 48, 246);
    ctx.closePath();
  };
  body();
  ctx.fillStyle = gold(cx - 60, cx + 60);
  ctx.fill();
  ctx.save();
  body();
  ctx.clip();
  // Figuras en espiral.
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(110, 66, 4, 0.75)';
  [
    [cx - 44, 242, cx + 50, 120],
    [cx + 44, 242, cx - 50, 120],
  ].forEach(([x0, y0, x1, y1]) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x0 + (x1 - x0) * 0.9, y0 - 40, x0 + (x1 - x0) * 0.1, y1 + 50, x1, y1);
    ctx.stroke();
  });
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 250, 210, 0.7)';
  ctx.beginPath();
  ctx.moveTo(cx - 30, 236);
  ctx.bezierCurveTo(cx + 30, 200, cx - 34, 160, cx + 30, 112);
  ctx.stroke();
  ctx.restore();

  // Globo.
  const gy = 60;
  const r = 48;
  const ball = ctx.createRadialGradient(cx - 16, gy - 18, 6, cx, gy, r);
  ball.addColorStop(0, '#fff7c8');
  ball.addColorStop(0.45, '#f3c53f');
  ball.addColorStop(1, '#8a5a0b');
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(cx, gy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, gy, r, 0, Math.PI * 2);
  ctx.clip();
  // Continentes (manchas) y meridianos.
  ctx.fillStyle = 'rgba(120, 76, 6, 0.55)';
  [
    [cx - 22, gy - 14, 16, 11, 0.4],
    [cx - 12, gy + 18, 9, 16, 0.2],
    [cx + 18, gy - 10, 18, 9, -0.3],
    [cx + 24, gy + 20, 9, 7, 0],
  ].forEach(([x, y, rx, ry, rot]) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.strokeStyle = 'rgba(110, 66, 4, 0.45)';
  ctx.lineWidth = 1.5;
  [0.35, 0.7].forEach((k) => {
    ctx.beginPath();
    ctx.ellipse(cx, gy, r * k, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  });
  [-0.45, 0, 0.45].forEach((k) => {
    ctx.beginPath();
    ctx.ellipse(cx, gy + r * k, r * Math.sqrt(1 - k * k), r * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
  ctx.strokeStyle = 'rgba(110, 66, 4, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, gy, r, 0, Math.PI * 2);
  ctx.stroke();
  tex.refresh();
}
