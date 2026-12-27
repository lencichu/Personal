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
    path: null, // recorrido dibujado que esta siguiendo (ver buildShotPath)
    inGoal: false,
  };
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
    const prevZ = ball.z;
    if (ball.path) {
      followPath(ball, h);
    } else {
      applyFlightForces(ball, h);
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;
      ball.z += ball.vz * h;
    }
    if (prevZ > 0 && ball.z <= 0) {
      const t = prevZ / (prevZ - ball.z);
      const lineX = ball.x - ball.vx * h * (1 - t);
      const lineY = ball.y - ball.vy * h * (1 - t);
      events.push({ type: 'line', x: lineX, y: lineY });
      ball.inGoal = Math.abs(lineX) < PITCH.GOAL_HALF_WIDTH && lineY < PITCH.CROSSBAR;
    }
    const before = events.length;
    collideFrame(ball, events);
    collideNet(ball, events);
    collideBodies(ball, bodies, events);
    // Un choque la saca de la linea dibujada: desde ahi manda la fisica.
    if (events.length > before) ball.path = null;
    if (!ball.path) collideGround(ball, events);
  }
  return events;
}

// ---------- Tiro dibujado con el dedo ----------
//
// La pelota no copia el trazo: hace la curva simple (un solo efecto, como una
// pelota de verdad) que mas se le parece, asi un zigzag sale casi recto. Esa
// curva se recorre tal cual en pantalla: cada punto de pantalla se convierte en
// un punto de la cancha eligiendo a que distancia (z) esta la pelota cuando
// pasa por ahi. Con una recta sale un vuelo recto en 3D; con una curva, la
// pelota se ve pasar por la curva. Siempre termina en la linea de gol, asi que
// la potencia es automatica: solo depende de la distancia.
const SHOT_PATH = {
  SAMPLES: 240,
  MAX_BEND: 0.22, // cuanto puede apartarse de la recta (fraccion de su largo)
  GRAB_RADIUS: 90, // px: si el dedo empieza asi de cerca, se apunta donde se suelta el dedo
  LOW_HEIGHT: 0.35, // m: altura de llegada si el trazo no alcanza el arco
  TIME_BASE: 0.4, // s de vuelo = base + por metro
  TIME_PER_METER: 0.03,
  // Reparto del tiempo entre avanzar en la cancha y avanzar por la linea. Con 0
  // (velocidad constante) media linea se recorre en un parpadeo por la perspectiva.
  SCREEN_PACE: 0.35,
  MIN_END_SPEED: 12, // m/s hacia el arco al llegar
  MAX_END_SPEED: 32,
};

// Puntos a la misma distancia entre si a lo largo del trazo.
function resamplePolyline(points, count) {
  const at = [0];
  for (let i = 1; i < points.length; i++) {
    at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = at[at.length - 1];
  const out = [];
  for (let k = 0, i = 1; k <= count; k++) {
    const d = (total * k) / count;
    while (i < points.length - 1 && at[i] < d) i++;
    const f = at[i] > at[i - 1] ? (d - at[i - 1]) / (at[i] - at[i - 1]) : 0;
    out.push({
      x: points[i - 1].x + (points[i].x - points[i - 1].x) * f,
      y: points[i - 1].y + (points[i].y - points[i - 1].y) * f,
    });
  }
  return out;
}

// Curva simple (Bezier cuadratica) que mas se parece al trazo, con su mismo
// principio y final y el efecto limitado.
function fitSimpleCurve(pts) {
  const n = pts.length - 1;
  const a = pts[0];
  const b = pts[n];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const curve = (c) =>
    pts.map((_, i) => {
      const t = i / n;
      const k = 1 - t;
      return { x: k * k * a.x + 2 * k * t * c.x + t * t * b.x, y: k * k * a.y + 2 * k * t * c.y + t * t * b.y };
    });
  let c = null;
  let at = pts.map((_, i) => i / n); // t de la curva que le toca a cada punto
  for (let pass = 0; pass < 6; pass++) {
    let sw = 0;
    let sx = 0;
    let sy = 0;
    pts.forEach((p, i) => {
      const t = at[i];
      const w = 2 * t * (1 - t);
      sw += w * w;
      sx += w * (p.x - (1 - t) ** 2 * a.x - t * t * b.x);
      sy += w * (p.y - (1 - t) ** 2 * a.y - t * t * b.y);
    });
    // Control en ejes de la recta: along a lo largo, side de costado.
    const cx = sx / sw - a.x;
    const cy = sy / sw - a.y;
    const max = SHOT_PATH.MAX_BEND * 2; // la curva se aparta la mitad que su control
    const along = Math.min(0.85, Math.max(0.15, (cx * dx + cy * dy) / len2));
    const side = Math.min(max, Math.max(-max, (cy * dx - cx * dy) / len2));
    c = { x: a.x + along * dx - side * dy, y: a.y + along * dy + side * dx };
    // Reasignar cada punto segun su fraccion de largo sobre la curva nueva.
    const line = curve(c);
    const cum = [0];
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
    let k = 1;
    at = pts.map((_, i) => {
      const d = (cum[n] * i) / n;
      while (k < n && cum[k] < d) k++;
      return (k - 1 + (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1)) / n;
    });
  }
  return curve(c);
}

// Trazo del dedo -> linea de pantalla que va a seguir la pelota: sale de la
// pelota, termina donde se solto el dedo y, si eso queda antes del arco, sigue
// en la misma direccion hasta el. trace: el trazo (para dibujarlo).
function buildScreenLine(cam, ball, finger) {
  const start = cam.project(ball.x, ball.y, ball.z);
  const raw = resamplePolyline(finger, SHOT_PATH.SAMPLES);
  const n = raw.length - 1;
  const ox = start.x - raw[0].x;
  const oy = start.y - raw[0].y;
  const near = Math.hypot(ox, oy) <= SHOT_PATH.GRAB_RADIUS;
  const trace = raw.map((p, i) => {
    const keep = near ? 1 - i / n : 1;
    return { x: p.x + ox * keep, y: p.y + oy * keep };
  });
  const line = fitSimpleCurve(trace);

  const end = line[n];
  if (cam.screenToPlaneZ(end.x, end.y, 0).y < SHOT_PATH.LOW_HEIGHT) {
    const back = line[Math.floor(n * 0.75)];
    let dx = end.x - back.x;
    let dy = end.y - back.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    if (dy > -0.35) { dx = 0; dy = -1; } // el trazo termina de lado o bajando
    let lo = 0;
    let hi = 3000;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (cam.screenToPlaneZ(end.x + dx * mid, end.y + dy * mid, 0).y < SHOT_PATH.LOW_HEIGHT) lo = mid;
      else hi = mid;
    }
    line.push({ x: end.x + dx * hi, y: end.y + dy * hi });
  }
  return { line, trace };
}

// Linea de pantalla -> recorrido en la cancha: puntos {t, x, y, z} hasta z=0.
// bend: cuanto se aparta la linea de la recta (fraccion de su largo, + derecha).
function buildShotPath(cam, ball, line) {
  const pts = resamplePolyline(line, SHOT_PATH.SAMPLES);
  const n = pts.length - 1;
  const r = PITCH.BALL_RADIUS;
  const end = cam.screenToPlaneZ(pts[n].x, pts[n].y, 0);
  const d0 = cam.toCamera(ball.x, ball.y, ball.z).depth;
  const d1 = cam.toCamera(end.x, end.y, 0).depth;
  // En perspectiva, lo avanzado en pantalla (q) va con 1/profundidad; f es lo
  // avanzado en la cancha (0 = pelota quieta, 1 = linea de gol).
  const toPitch = (q) => (1 / (1 / d0 + q * (1 / d1 - 1 / d0)) - d0) / (d1 - d0);
  const toScreen = (f) => (1 / (d0 + f * (d1 - d0)) - 1 / d0) / (1 / d1 - 1 / d0);

  // Un punto dibujado sobre el cesped no puede estar mas lejos que ese cesped:
  // de atras para adelante, lo mas avanzada que puede ir la pelota en cada uno.
  const limit = new Array(n + 1).fill(1);
  for (let i = n - 1; i >= 0; i--) {
    const z = cam.screenToGroundZ(pts[i].x, pts[i].y, r);
    const own = z === null || z <= 0 ? 1 : toScreen(Math.max(0, 1 - z / ball.z));
    limit[i] = Math.min(limit[i + 1], own);
  }

  const dist = Math.hypot(end.x - ball.x, ball.z);
  const duration = SHOT_PATH.TIME_BASE + SHOT_PATH.TIME_PER_METER * dist;
  const cx = pts[n].x - pts[0].x;
  const cy = pts[n].y - pts[0].y;
  const chord = Math.hypot(cx, cy) || 1;
  let bend = 0;
  const points = pts.map((p, i) => {
    const off = ((p.x - pts[0].x) * -cy + (p.y - pts[0].y) * cx) / (chord * chord);
    if (Math.abs(off) > Math.abs(bend)) bend = off;
    const u = i / n;
    const f = i === n ? 1 : toPitch(Math.min(u, limit[i]));
    const z = ball.z * (1 - f);
    const w = cam.screenToPlaneZ(p.x, p.y, z);
    const t = duration * ((1 - SHOT_PATH.SCREEN_PACE) * f + SHOT_PATH.SCREEN_PACE * u);
    return { t, x: w.x, y: Math.max(r, w.y), z };
  });
  return { points, duration, bend, time: 0, index: 1 };
}

function followPath(ball, dt) {
  const path = ball.path;
  const pts = path.points;
  path.time += dt;
  while (path.index < pts.length - 1 && pts[path.index].t < path.time) path.index++;
  const a = pts[path.index - 1];
  const b = pts[path.index];
  const f = Math.min(1, (path.time - a.t) / Math.max(1e-6, b.t - a.t));
  ball.x = a.x + (b.x - a.x) * f;
  ball.y = a.y + (b.y - a.y) * f;
  ball.z = a.z + (b.z - a.z) * f;

  // Velocidad para cuando choque o llegue: la media del ultimo tramo.
  let k = path.index - 1;
  while (k > 0 && b.t - pts[k].t < 0.06) k--;
  const span = Math.max(1e-3, b.t - pts[k].t);
  ball.vx = (b.x - pts[k].x) / span;
  ball.vy = (b.y - pts[k].y) / span;
  ball.vz = Math.min(-SHOT_PATH.MIN_END_SPEED, (b.z - pts[k].z) / span);
  const tooFast = ballSpeed(ball) / SHOT_PATH.MAX_END_SPEED;
  if (tooFast > 1) { ball.vx /= tooFast; ball.vy /= tooFast; ball.vz /= tooFast; }

  if (path.time >= path.duration) {
    ball.path = null; // cruzo la linea: sigue la fisica
    ball.z = -1e-3;
  }
}
