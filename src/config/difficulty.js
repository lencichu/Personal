// Curva de dificultad del modo 1 jugador. Cada nivel son 3 goles.
// - Nivel 1: penal (11 m), arquero quieto.
// - Desde el nivel 2: tiro libre. La pelota se aleja 2 m por nivel (hasta
//   25 m) y sale de un punto al azar, cada vez mas corrido a un costado.
//   El arquero patrulla de palo a palo, cada vez mas rapido.
// - Desde el nivel 3: barrera a 9,15 m de la pelota (por reglamento) que tapa
//   el palo cercano; de 2 defensores, luego 3 (nivel 5) y 4 (nivel 7).
// - Desde el nivel 4: algunos tiros el arquero espera quieto y adivina un
//   lado al patear (como en la tanda de 2 jugadores), cada vez mas seguido.
// Las distancias y velocidades estan en metros reales.
function getDifficulty(goals) {
  const tier = Math.floor(goals / 3);
  const distance = Math.min(25, 11 + tier * 2);
  const maxSide = tier === 0 ? 0 : Math.min(9, tier * 1.5); // m a cada lado del centro
  const keeperMoves = tier >= 1;
  const keeperPatrolSpeed = keeperMoves ? Math.min(4.5, 1.2 + (tier - 1) * 0.35) : 0; // m/s
  const diveChance = tier >= 3 ? Math.min(0.6, 0.3 + (tier - 3) * 0.05) : 0;
  const diveSpeed = Math.min(7, 5 + tier * 0.2); // m/s
  const wallActive = tier >= 2;
  const wallSize = tier >= 6 ? 4 : tier >= 4 ? 3 : 2;
  return { tier, distance, maxSide, keeperMoves, keeperPatrolSpeed, diveChance, diveSpeed, wallActive, wallSize };
}
