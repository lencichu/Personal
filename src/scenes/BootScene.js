class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    this.load.image('title_enzo', 'assets/familia/title-enzo.png');
    this.load.image('ball', 'assets/familia/ball.png');
    this.load.image('keeper_photo', 'assets/familia/keeper.png');
    // Por jugador: escudo, arquero (modo 2 jugadores) y defensor de la barrera.
    CHARACTERS.forEach((c) => {
      this.load.image(c.crest, `assets/familia/crest-${c.id}-sm.png`);
      this.load.image(`keeper_${c.id}`, `assets/familia/${c.keeperImage}`);
      this.load.image(`defender_${c.id}`, `assets/familia/defender-${c.id}.png`);
    });
  }

  create() {
    Leaderboard.connect(); // la tabla compartida, si el sitio la ofrece
    this.registry.set('sfx', new SoundManager());
    this.registry.set('selectedCharacter', CHARACTERS[DEFAULT_CHARACTER_INDEX]);
    this.registry.set('gameMode', 1);
    this.registry.set('players', [CHARACTERS[0], CHARACTERS[1]]);
    this.scene.start('MenuScene');
  }
}
