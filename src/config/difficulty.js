// Curva de dificultad del modo infinito.
// Cada "tier" son 3 goles. En el tier 0 el portero esta quieto (para que
// el primer contacto con el juego sea facil de leer); a partir del tier 1
// se mueve de lado a lado a velocidad constante, cada vez mas rapido.
// A partir del tier 2 aparece una barrera de dos defensores a 9,15 m de la
// pelota (por reglamento), que obliga a buscar los costados o a picarla.
// Las distancias y velocidades estan en metros reales: el tiro arranca en
// el punto penal (11 m) y se aleja 2 m por tier, hasta 25 m.
function getDifficulty(score) {
  const tier = Math.floor(score / 3);
  const distance = Math.min(25, 11 + tier * 2);
  const keeperMoves = tier >= 1;
  const keeperPatrolSpeed = keeperMoves ? Math.min(5, 1 + (tier - 1) * 0.18) : 0; // m/s
  const wallActive = tier >= 2;
  return { tier, distance, keeperMoves, keeperPatrolSpeed, wallActive };
}
