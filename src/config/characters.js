// Jugadores seleccionables. Cada uno tiene su escudo (cargado en BootScene).
// El orden es el de la pantalla de seleccion: el del medio es el elegido
// por defecto. Es solo cosmetico: no cambia la jugabilidad.
const CHARACTERS = [
  // colors: los de su escudo; la hinchada del estadio se viste con ellos.
  // keeperImage: su arquero (el mismo cuerpo con su cara; el original ya es JA).
  { id: 'antonio', name: 'Antonio', crest: 'crest_antonio', keeperImage: 'keeper-antonio.png', colors: { primary: 0xd32f2f, secondary: 0x151515 } },
  { id: 'enzo', name: 'Enzo', crest: 'crest_enzo', keeperImage: 'keeper-enzo.png', colors: { primary: 0x6b2fa3, secondary: 0xffffff } },
  { id: 'ja', name: 'JA', crest: 'crest_ja', keeperImage: 'keeper.png', colors: { primary: 0x5fb3e8, secondary: 0xffffff } },
];
const DEFAULT_CHARACTER_INDEX = 1;
