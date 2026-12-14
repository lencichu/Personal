class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    this.load.image('title_enzo', 'assets/familia/title-enzo.png');
    this.load.image('ball', 'assets/familia/ball.png');
    this.load.image('keeper_photo', 'assets/familia/keeper.png');
    this.load.image('crest_enzo', 'assets/familia/crest-enzo-sm.png');
    this.load.image('crest_antonio', 'assets/familia/crest-antonio-sm.png');
    this.load.image('crest_ja', 'assets/familia/crest-ja-sm.png');
    // Un arquero por jugador (para el modo 2 jugadores): el mismo cuerpo con su cara.
    CHARACTERS.forEach((c) => this.load.image(`keeper_${c.id}`, `assets/familia/${c.keeperImage}`));
  }

  create() {
    Leaderboard.connect(); // la tabla compartida, si el sitio la ofrece
    this.generatePlaceholderTextures();
    this.registry.set('sfx', new SoundManager());
    this.registry.set('selectedCharacter', CHARACTERS[DEFAULT_CHARACTER_INDEX]);
    this.registry.set('gameMode', 1);
    this.registry.set('players', [CHARACTERS[DEFAULT_CHARACTER_INDEX], CHARACTERS[0]]);
    this.scene.start('MenuScene');
  }

  generatePlaceholderTextures() {
    const g = this.add.graphics();

    // Defensor de la barrera: placeholder hasta tener la foto de un familiar
    // (el arquero ya usa 'keeper_photo', cargada en preload()).
    g.clear();
    g.fillStyle(0x3355aa, 1);
    g.fillRoundedRect(4, 20, 32, 40, 8);
    g.fillStyle(0xffd8a8, 1);
    g.fillCircle(20, 14, 14);
    g.generateTexture('defender_placeholder', 40, 62);

    g.destroy();
  }
}
