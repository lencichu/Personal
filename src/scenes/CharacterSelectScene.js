// Seleccion de jugador: arriba se elige 1 o 2 jugadores; abajo, tres escudos
// en fila con Enzo en el centro. Los elegidos crecen y quedan al frente; los
// otros se achican y oscurecen.
// - 1 jugador: tocar un escudo lo elige; tocarlo otra vez (o el boton) juega.
// - 2 jugadores: se eligen dos (J1 tira primero); tocar uno elegido lo quita.
const SELECT = {
  SLOT_Y: 0.44,
  SIDE_OFFSET: 140,
  SIZE: 190, // alto del escudo en reposo, en pixeles
  SELECTED_SCALE: 1.2,
  IDLE_SCALE: 0.8,
  IDLE_ALPHA: 0.55,
  TWEEN_MS: 220,
};

const MODE_STYLE = {
  on: { color: '#0d3d15', backgroundColor: '#ffe066' },
  off: { color: '#ffffff', backgroundColor: 'rgba(0, 0, 0, 0.72)' },
};

class CharacterSelectScene extends Phaser.Scene {
  constructor() {
    super('CharacterSelectScene');
  }

  create() {
    const { width, height } = this.scale;
    this.sfx = this.registry.get('sfx');

    this.pitch = new TopDownPitch(this);

    this.add
      .text(width / 2, height * 0.1, 'ELIGE TU JUGADOR', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0d3d15',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    // Selector de modo.
    this.mode = this.registry.get('gameMode') === 2 ? 2 : 1;
    this.modeButtons = [1, 2].map((mode, i) => {
      const button = this.add
        .text(width / 2 + (i === 0 ? -92 : 92), height * 0.18, mode === 1 ? '1 JUGADOR' : '2 JUGADORES', {
          fontFamily: 'Arial, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          padding: { x: 14, y: 10 },
          fixedWidth: 170,
          align: 'center',
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => {
        if (this.mode === mode) return;
        this.sfx.tap();
        this.mode = mode;
        this.refresh(true);
      });
      return button;
    });

    const indexOf = (c) => (c ? CHARACTERS.findIndex((x) => x.id === c.id) : -1);
    const single = indexOf(this.registry.get('selectedCharacter'));
    this.selectedIndex = single >= 0 ? single : DEFAULT_CHARACTER_INDEX;
    const pair = (this.registry.get('players') || []).map(indexOf).filter((i) => i >= 0);
    this.picked = pair.length === 2 && pair[0] !== pair[1] ? pair : [DEFAULT_CHARACTER_INDEX, 0];

    const slotY = height * SELECT.SLOT_Y;
    this.crests = CHARACTERS.map((character, i) => {
      const x = width / 2 + (i - DEFAULT_CHARACTER_INDEX) * SELECT.SIDE_OFFSET;
      const crest = this.add.image(x, slotY, character.crest).setInteractive({ useHandCursor: true });
      crest.baseScale = SELECT.SIZE / crest.height;
      crest.badge = this.add
        .text(x, slotY - (SELECT.SIZE * SELECT.SELECTED_SCALE) / 2 - 6, '', {
          fontFamily: 'Arial, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#0d3d15',
          backgroundColor: '#ffe066',
          padding: { x: 8, y: 3 },
        })
        .setOrigin(0.5, 1)
        .setDepth(3);
      crest.on('pointerdown', () => this.onCrest(i));
      return crest;
    });

    this.nameText = this.add
      .text(width / 2, slotY + (SELECT.SIZE * SELECT.SELECTED_SCALE) / 2 + 34, '', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0d3d15',
        strokeThickness: 5,
      })
      .setOrigin(0.5);

    this.playButton = this.add
      .text(width / 2, height * 0.76, '¡A JUGAR!', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#0d3d15',
        backgroundColor: '#ffe066',
        padding: { x: 34, y: 14 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    this.playButton.on('pointerdown', () => this.startGame());

    const backButton = this.add
      .text(width / 2, height * 0.9, 'VOLVER', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    backButton.on('pointerdown', () => {
      this.sfx.tap();
      this.scene.start('MenuScene');
    });

    this.refresh(false);
  }

  onCrest(i) {
    if (this.mode === 1) {
      if (i === this.selectedIndex) {
        this.startGame();
        return;
      }
      this.selectedIndex = i;
    } else {
      const at = this.picked.indexOf(i);
      if (at >= 0) this.picked.splice(at, 1);
      else if (this.picked.length < 2) this.picked.push(i);
      else this.picked[1] = i;
    }
    this.sfx.tap();
    this.refresh(true);
  }

  ready() {
    return this.mode === 1 || this.picked.length === 2;
  }

  refresh(animate) {
    this.modeButtons.forEach((button, i) => {
      const style = MODE_STYLE[i + 1 === this.mode ? 'on' : 'off'];
      button.setColor(style.color).setBackgroundColor(style.backgroundColor);
    });

    const chosen = this.mode === 1 ? [this.selectedIndex] : this.picked;
    this.crests.forEach((crest, i) => {
      const on = chosen.includes(i);
      const target = {
        scale: crest.baseScale * (on ? SELECT.SELECTED_SCALE : SELECT.IDLE_SCALE),
        alpha: on ? 1 : SELECT.IDLE_ALPHA,
      };
      crest.setDepth(on ? 2 : 1);
      this.tweens.killTweensOf(crest);
      if (animate) this.tweens.add({ targets: crest, ...target, duration: SELECT.TWEEN_MS, ease: 'Back.easeOut' });
      else crest.setScale(target.scale).setAlpha(target.alpha);

      const slot = this.mode === 2 ? this.picked.indexOf(i) : -1;
      crest.badge.setText(slot >= 0 ? `J${slot + 1}` : '').setVisible(slot >= 0);
    });

    // Las fichas del campo de fondo se visten con los elegidos.
    const home = this.mode === 1 ? this.selectedIndex : this.picked[0];
    const away = this.mode === 1 || this.picked.length < 2 ? (home + 1) % CHARACTERS.length : this.picked[1];
    if (home != null) this.pitch.setTeams(CHARACTERS[home], CHARACTERS[away]);

    const name = (i) => CHARACTERS[i].name.toUpperCase();
    if (this.mode === 1) this.nameText.setText(name(this.selectedIndex));
    else if (this.picked.length === 2) this.nameText.setText(`${name(this.picked[0])}  vs  ${name(this.picked[1])}`);
    else this.nameText.setText('ELIGE 2 JUGADORES');
    this.playButton.setAlpha(this.ready() ? 1 : 0.4);
  }

  update(time, delta) {
    this.pitch.update(Math.min(delta, 50) / 1000);
  }

  startGame() {
    if (!this.ready()) return;
    this.sfx.tap();
    this.registry.set('gameMode', this.mode);
    if (this.mode === 1) this.registry.set('selectedCharacter', CHARACTERS[this.selectedIndex]);
    else this.registry.set('players', this.picked.map((i) => CHARACTERS[i]));
    this.scene.start('GameScene');
  }
}
