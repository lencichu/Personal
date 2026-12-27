// Pantalla de inicio: el escudo arriba, la camiseta se funde con un degradado
// oscuro y debajo van el record, el boton JUGAR y las instrucciones en pasos.
const MENU = {
  CREST_TOP: 40, // donde queda el borde de arriba del escudo, en pixeles
  CREST_TOP_IN_IMAGE: 300, // borde de arriba del escudo dentro de title-enzo.png
  FADE_FROM: 0.62, // el degradado empieza aqui (fraccion del alto)...
  FADE_TO: 0.74, // ...y aqui ya es color solido
  BG: 0x0b2410,
  PLAY_Y: 0.78,
  STEPS_Y: 0.89,
  STEPS: [
    'Dibuja el tiro: ¡tienes 1,5 segundos!',
    'Una curva da efecto, el zigzag no vale',
    'Rodea la barrera y busca la escuadra',
  ],
};

class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }

  create() {
    const { width, height } = this.scale;
    const sfx = this.registry.get('sfx');

    this.add.rectangle(width / 2, height / 2, width, height, MENU.BG);

    // La imagen ocupa todo el ancho y se sube para que el escudo quede arriba.
    const bg = this.add.image(width / 2, 0, 'title_enzo').setOrigin(0.5, 0);
    const scale = width / bg.width;
    bg.setScale(scale).setY(MENU.CREST_TOP - MENU.CREST_TOP_IN_IMAGE * scale);

    // Degradado de transparente a color solido, y solido hasta abajo.
    const fadeTop = height * MENU.FADE_FROM;
    const fadeBottom = height * MENU.FADE_TO;
    const fade = this.add.graphics();
    fade.fillGradientStyle(MENU.BG, MENU.BG, MENU.BG, MENU.BG, 0, 0, 1, 1);
    fade.fillRect(0, fadeTop, width, fadeBottom - fadeTop);
    fade.fillStyle(MENU.BG, 1).fillRect(0, fadeBottom - 1, width, height - fadeBottom + 1);

    const highScore = parseInt(localStorage.getItem('flickKickFamily_highScore') || '0', 10);
    this.add
      .text(width / 2, height * 0.7, `RÉCORD: ${highScore}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffe066',
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        padding: { x: 14, y: 5 },
      })
      .setOrigin(0.5);

    this.createPlayButton(width / 2, height * MENU.PLAY_Y, () => {
      sfx.tap();
      this.scene.start('CharacterSelectScene');
    });

    this.createSteps(width / 2, height * MENU.STEPS_Y, width - 48);
  }

  // Boton redondeado amarillo que late suavemente.
  createPlayButton(x, y, onPress) {
    const w = 240;
    const h = 66;
    const button = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2 + 3, -h / 2 + 6, w, h, h / 2);
    g.fillStyle(0xffd23f, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.fillStyle(0xffe680, 1).fillRoundedRect(-w / 2 + 14, -h / 2 + 5, w - 28, h / 2 - 8, (h / 2 - 8) / 2);
    g.lineStyle(3, 0x0d3d15, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    const label = this.add
      .text(-12, 1, 'JUGAR', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#0d3d15',
      })
      .setOrigin(0.5);
    const arrow = this.add.triangle(74, 1, 0, 0, 0, 26, 20, 13, 0x0d3d15);
    button.add([g, label, arrow]);
    button.setSize(w, h).setInteractive({ useHandCursor: true });
    button.on('pointerdown', onPress);
    this.tweens.add({ targets: button, scale: 1.05, yoyo: true, repeat: -1, duration: 650, ease: 'Sine.easeInOut' });
    return button;
  }

  // Instrucciones como tres pasos numerados dentro de una tarjeta.
  createSteps(x, y, w) {
    const lineH = 26;
    const h = MENU.STEPS.length * lineH + 18;
    const card = this.add.graphics();
    card.fillStyle(0x000000, 0.35).fillRoundedRect(x - w / 2, y - h / 2, w, h, 14);
    card.lineStyle(1, 0xffffff, 0.15).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 14);
    const left = x - w / 2 + 24;
    MENU.STEPS.forEach((step, i) => {
      const ly = y - h / 2 + 9 + lineH * i + lineH / 2;
      this.add.circle(left, ly, 10, 0xffd23f);
      this.add
        .text(left, ly, String(i + 1), { fontFamily: 'Arial, sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#0d3d15' })
        .setOrigin(0.5);
      this.add
        .text(left + 22, ly, step, { fontFamily: 'Arial, sans-serif', fontSize: '15px', color: '#ffffff' })
        .setOrigin(0, 0.5);
    });
  }
}
