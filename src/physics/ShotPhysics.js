// Fisica 3D del tiro, en metros y segundos (no depende de Phaser).
// Ejes: el origen es el centro de la linea de gol, a ras del piso.
//   x: lateral (+ a la derecha, visto desde quien patea)
//   y: altura
//   z: distancia hacia quien patea (el arco esta en z=0, la pelota sale de z=distancia)

const PITCH = {
  GOAL_HALF_WIDTH: 3.66,
  CROSSBAR: 2.44,
  POST_RADIUS: 0.06,
  NET_DEPTH: 2.0,
  BALL_RADIUS: 0.11,
  WALL_DISTANCE: 9.15, // la barrera se para a 9,15 m de la pelota, como en el reglamento
};

const PHYSICS = {
  GRAVITY: 9.81,
  // a = -DRAG * |v| * v. Con 0.012 un tiro a 28 m/s pierde ~15% de velocidad en 11 m.
  DRAG: 0.012,
  // a = MAGNUS * (giro x v). Exagerado respecto a una pelota real para que la
  // curva se note en 11 m; calibrado con scripts de simulacion.
  MAGNUS: 0.024,
  SPIN_DECAY: 0.5,
  BOUNCE: 0.55, // fraccion de velocidad vertical que conserva al picar
  BOUNCE_GRIP: 0.82, // fraccion de velocidad horizontal que conserva al picar
  ROLL_DECEL: 1.8,
  POST_BOUNCE: 0.5,
  // La red frena casi todo lo que le llega: la pelota "muere" ahi y cae.
  NET_KEEP_NORMAL: 0.02,
  NET_KEEP_TANGENT: 0.35,
  // Dentro del arco la red tirada en el piso frena mucho mas que el cesped,
  // asi la pelota no vuelve rodando a cruzar la linea.
  NET_FLOOR_ROLL_DECEL: 8,
  BODY_BOUNCE: 0.2,
  STEP: 1 / 240,
};

function createBall(x, z) {
  return {
    x, y: PITCH.BALL_RADIUS, z,
    vx: 0, vy: 0, vz: 0,
    // Giro sobre el eje vertical, en rad/s. Positivo = la pelota dobla hacia +x.
    curl: 0,
    inGoal: false,
  };
}

// yaw: angulo horizontal (+ hacia +x). pitch: angulo de elevacion sobre el piso.
function launchBall(ball, speed, yaw, pitch, curl) {
  ball.vx = speed * Math.cos(pitch) * Math.sin(yaw);
  ball.vy = speed * Math.sin(pitch);
  ball.vz = -speed * Math.cos(pitch) * Math.cos(yaw);
  ball.curl = curl;
}

function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy, ball.vz);
}

// Aceleraciones de vuelo: gravedad, arrastre del aire y Magnus (curva).
function applyFlightForces(ball, dt) {
  const speed = ballSpeed(ball);
  const drag = PHYSICS.DRAG * speed;
  ball.vx += (-drag * ball.vx - PHYSICS.MAGNUS * ball.curl * ball.vz) * dt;
  ball.vy += (-drag * ball.vy - PHYSICS.GRAVITY) * dt;
  ball.vz += (-drag * ball.vz + PHYSICS.MAGNUS * ball.curl * ball.vx) * dt;
  ball.curl *= Math.exp(-PHYSICS.SPIN_DECAY * dt);
}

function collideGround(ball, events) {
  const r = PITCH.BALL_RADIUS;
  if (ball.y > r) return;
  ball.y = r;
  if (ball.vy < -0.6) {
    events.push({ type: 'bounce', speed: -ball.vy });
    ball.vy = -ball.vy * PHYSICS.BOUNCE;
    ball.vx *= PHYSICS.BOUNCE_GRIP;
    ball.vz *= PHYSICS.BOUNCE_GRIP;
    ball.curl *= 0.6;
  } else {
    // Rodando: friccion de cesped en vez de rebotes cada vez mas chicos.
    ball.vy = 0;
    const flat = Math.hypot(ball.vx, ball.vz);
    if (flat > 0) {
      const decel = ball.inGoal ? PHYSICS.NET_FLOOR_ROLL_DECEL : PHYSICS.ROLL_DECEL;
      const keep = Math.max(0, flat - decel * PHYSICS.STEP) / flat;
      ball.vx *= keep;
      ball.vz *= keep;
    }
  }
}

// Rebote contra un cilindro (palo o travesano). axis: eje del cilindro.
function bounceOffBar(ball, nx, ny, nz, dist, events) {
  const reach = PITCH.BALL_RADIUS + PITCH.POST_RADIUS;
  if (dist >= reach || dist === 0) return;
  nx /= dist; ny /= dist; nz /= dist;
  const into = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  if (into >= 0) return;
  ball.x += nx * (reach - dist);
  ball.y += ny * (reach - dist);
  ball.z += nz * (reach - dist);
  const push = (1 + PHYSICS.POST_BOUNCE) * into;
  ball.vx -= push * nx;
  ball.vy -= push * ny;
  ball.vz -= push * nz;
  events.push({ type: 'woodwork', speed: -into });
}

function collideFrame(ball, events) {
  const w = PITCH.GOAL_HALF_WIDTH;
  const h = PITCH.CROSSBAR;
  for (const side of [-1, 1]) {
    if (ball.y < h + PITCH.POST_RADIUS) {
      const dx = ball.x - side * w;
      const dz = ball.z;
      bounceOffBar(ball, dx, 0, dz, Math.hypot(dx, dz), events);
    }
  }
  if (Math.abs(ball.x) < w) {
    const dy = ball.y - h;
    const dz = ball.z;
    bounceOffBar(ball, 0, dy, dz, Math.hypot(dy, dz), events);
  }
}

// Dentro del arco la red es una caja: fondo, laterales y techo.
function collideNet(ball, events) {
  if (!ball.inGoal) return;
  const r = PITCH.BALL_RADIUS;
  const w = PITCH.GOAL_HALF_WIDTH - r;
  const back = -PITCH.NET_DEPTH + r;
  const top = PITCH.CROSSBAR - r;
  let hit = false;
  const soften = (normal, tangents) => {
    hit = true;
    ball[normal] *= -PHYSICS.NET_KEEP_NORMAL;
    for (const t of tangents) ball[t] *= PHYSICS.NET_KEEP_TANGENT;
  };
  if (ball.z < back) { ball.z = back; soften('vz', ['vx', 'vy']); }
  if (ball.x > w) { ball.x = w; soften('vx', ['vz', 'vy']); }
  if (ball.x < -w) { ball.x = -w; soften('vx', ['vz', 'vy']); }
  if (ball.y > top) { ball.y = top; soften('vy', ['vx', 'vz']); }
  if (hit) {
    ball.curl = 0;
    events.push({ type: 'net' });
  }
}

// Cuerpos (arquero, barrera): cajas parados en el piso. box: {id, x, z, halfWidth, halfDepth, height}
function collideBodies(ball, bodies, events) {
  const r = PITCH.BALL_RADIUS;
  for (const body of bodies) {
    if (ball.y - r > body.height) continue;
    if (Math.abs(ball.x - body.x) > body.halfWidth + r) continue;
    if (Math.abs(ball.z - body.z) > body.halfDepth + r) continue;
    if (ball.vz >= 0) continue;
    // Tapada: la pelota vuelve hacia la cancha con menos fuerza y algo de
    // desvio lateral segun donde pego (mas al costado, mas sale de lado).
    const offset = (ball.x - body.x) / (body.halfWidth + r);
    ball.z = body.z + body.halfDepth + r;
    ball.vz = -ball.vz * PHYSICS.BODY_BOUNCE;
    ball.vx = ball.vx * 0.3 + offset * 3;
    ball.vy = Math.abs(ball.vy) * 0.4 + 1.2;
    ball.curl = 0;
    events.push({ type: 'body', id: body.id });
  }
}

// Avanza dt segundos en pasos fijos. Devuelve los eventos ocurridos (pique,
// palo, red, cuerpo, cruce de la linea de gol con la posicion del cruce).
function stepBall(ball, dt, bodies) {
  const events = [];
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(PHYSICS.STEP, left);
    left -= h;
    applyFlightForces(ball, h);
    const prevZ = ball.z;
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;
    if (prevZ > 0 && ball.z <= 0) {
      const t = prevZ / (prevZ - ball.z);
      const lineX = ball.x - ball.vx * h * (1 - t);
      const lineY = ball.y - ball.vy * h * (1 - t);
      events.push({ type: 'line', x: lineX, y: lineY });
      ball.inGoal = Math.abs(lineX) < PITCH.GOAL_HALF_WIDTH && lineY < PITCH.CROSSBAR;
    }
    collideFrame(ball, events);
    collideNet(ball, events);
    collideBodies(ball, bodies, events);
    collideGround(ball, events);
  }
  return events;
}

// Vuelo sin obstaculos ni piso: a que altura cruza la linea de gol. Sirve
// para elegir la elevacion del tiro; la curva no cambia la altura, asi que
// se ignora aca.
function heightAtGoalLine(x, z, speed, yaw, pitch) {
  const ball = createBall(x, z);
  launchBall(ball, speed, yaw, pitch, 0);
  for (let t = 0; t < 4; t += PHYSICS.STEP) {
    applyFlightForces(ball, PHYSICS.STEP);
    const prevZ = ball.z;
    ball.x += ball.vx * PHYSICS.STEP;
    ball.y += ball.vy * PHYSICS.STEP;
    ball.z += ball.vz * PHYSICS.STEP;
    if (ball.z <= 0) {
      const f = prevZ / (prevZ - ball.z);
      return ball.y - ball.vy * PHYSICS.STEP * (1 - f);
    }
    if (ball.vz >= 0) break;
  }
  return -Infinity;
}

// Elevacion (trayectoria baja, la natural de un remate) para que la pelota
// cruce la linea a targetY. Un remate suave necesita mas elevacion para
// llegar a la misma altura: de ahi sale el globo por encima de la barrera.
const PITCH_MIN = -0.05;
const PITCH_MAX = 0.75; // ~43 grados

function solveLaunchPitch(x, z, speed, yaw, targetY) {
  let best = PITCH_MIN;
  let bestY = -Infinity;
  for (let p = PITCH_MIN; p <= PITCH_MAX; p += 0.025) {
    const y = heightAtGoalLine(x, z, speed, yaw, p);
    if (y > bestY) { best = p; bestY = y; }
  }
  // Ni siquiera llega al arco: sale alta para que se vea quedarse corta.
  if (bestY === -Infinity) return 0.6;
  // No llega a esa altura con esta velocidad: sale con el angulo de mas alcance.
  if (bestY < targetY) return best;
  let lo = PITCH_MIN;
  let hi = best;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (heightAtGoalLine(x, z, speed, yaw, mid) < targetY) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
