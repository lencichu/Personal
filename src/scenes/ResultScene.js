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

    const crest = this.add.image(width / 2, height * 0.24, champ.crest).setDisplaySize(160, 202);
    this.tweens.add({ targets: crest, scale: crest.scale * 1.06, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });

    this.add
      .text(width / 2, height * 0.42, `¡GANA ${champ.name.toUpperCase()}!`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.5, `${players[0].name.toUpperCase()}  ${goals[0]} - ${goals[1]}  ${players[1].name.toUpperCase()}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    const playButton = this.add
      .text(width / 2, height * 0.64, 'REVANCHA', {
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
      sfx.tap();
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
      sfx.tap();
      this.scene.start('MenuScene');
    });
  }
}
