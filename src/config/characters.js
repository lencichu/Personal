// Jugadores seleccionables. Cada uno tiene su escudo, su arquero y su defensor
// (cargados en BootScene). El orden es el de la pantalla de seleccion. Es solo
// cosmetico: no cambia la jugabilidad.
const CHARACTERS = [
  // colors: los de su escudo; la hinchada del estadio se viste con ellos.
  // panel: fondo de vallas y pancartas, si el primario oscurecido no sirve.
  { id: 'enzo', name: 'Enzo', keeperImage: 'keeper-enzo.png', colors: { primary: 0x6b2fa3, secondary: 0xffffff } },
  { id: 'antonio', name: 'Antonio', keeperImage: 'keeper-antonio.png', colors: { primary: 0xd32f2f, secondary: 0x151515 } },
  { id: 'ja', name: 'JA', keeperImage: 'keeper.png', colors: { primary: 0x5fb3e8, secondary: 0xffffff } },
  { id: 'angela', name: 'Angela', keeperImage: 'keeper-angela.png', colors: { primary: 0xffffff, secondary: 0x1b2a5c, panel: 0x1b2a5c } },
].map((c) => ({ ...c, crest: `crest_${c.id}` }));
const DEFAULT_CHARACTER_INDEX = 0;
