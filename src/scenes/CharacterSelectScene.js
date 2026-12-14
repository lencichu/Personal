// Seleccion de jugador: tres escudos en fila, Enzo en el centro. El elegido
// crece y queda al frente; los otros se achican y oscurecen un poco. Tocar
// un escudo lo elige; tocar el ya elegido (o JUGAR) empieza el partido.
const SELECT = {
  SLOT_Y: 0.42,
  SIDE_OFFSET: 140,
  SIZE: 190, // alto del escudo en reposo, en pixeles
  SELECTED_SCALE: 1.2,
  IDLE_SCALE: 0.8,
  IDLE_ALPHA: 0.6,
  TWEEN_MS: 220,
};

class CharacterSelectScene extends Phaser.Scene {
  constructor() {
    super('CharacterSelectScene');
  }

  create() {
    const { width, height } = this.scale;
    const sfx = this.registry.get('sfx');

    this.add.rectangle(width / 2, height / 2, width, height, 0x0d3d15);

    this.add
      .text(width / 2, height * 0.14, 'ELIGE TU JUGADOR', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);

    const current = this.registry.get('selectedCharacter');
    const found = CHARACTERS.findIndex((c) => current && c.id === current.id);
    this.selectedIndex = found >= 0 ? found : DEFAULT_CHARACTER_INDEX;

    const slotY = height * SELECT.SLOT_Y;
    this.crests = CHARACTERS.map((character, i) => {
      const x = width / 2 + (i - DEFAULT_CHARACTER_INDEX) * SELECT.SIDE_OFFSET;
      const crest = this.add.image(x, slotY, character.crest).setInteractive({ useHandCursor: true });
      crest.baseScale = SELECT.SIZE / crest.height;
      crest.on('pointerdown', () => {
        if (i === this.selectedIndex) {
          this.startGame();
          return;
        }
        sfx.tap();
        this.select(i, true);
      });
      return crest;
    });

    this.nameText = this.add
      .text(width / 2, slotY + SELECT.SIZE * 0.5 * SELECT.SELECTED_SCALE + 40, '', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    const playButton = this.add
      .text(width / 2, height * 0.74, '¡A JUGAR!', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#0d3d15',
        backgroundColor: '#ffe066',
        padding: { x: 34, y: 14 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    playButton.on('pointerdown', () => this.startGame());

    const backButton = this.add
      .text(width / 2, height * 0.9, 'VOLVER', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '16px',
        color: '#dfffe0',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    backButton.on('pointerdown', () => {
      sfx.tap();
      this.scene.start('MenuScene');
    });

    this.select(this.selectedIndex, false);
  }

  select(index, animate) {
    this.selectedIndex = index;
    this.registry.set('selectedCharacter', CHARACTERS[index]);
    this.nameText.setText(CHARACTERS[index].name.toUpperCase());

    this.crests.forEach((crest, i) => {
      const chosen = i === index;
      const target = {
        scale: crest.baseScale * (chosen ? SELECT.SELECTED_SCALE : SELECT.IDLE_SCALE),
        alpha: chosen ? 1 : SELECT.IDLE_ALPHA,
      };
      crest.setDepth(chosen ? 2 : 1);
      this.tweens.killTweensOf(crest);
      if (animate) {
        this.tweens.add({ targets: crest, ...target, duration: SELECT.TWEEN_MS, ease: 'Back.easeOut' });
      } else {
        crest.setScale(target.scale).setAlpha(target.alpha);
      }
    });
  }

  startGame() {
    this.registry.get('sfx').tap();
    this.scene.start('GameScene');
  }
}
