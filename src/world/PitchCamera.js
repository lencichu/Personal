// Camara fija detras de la pelota con perspectiva real: todo lo que se
// dibuja en la cancha (pelota, sombra, arco, arquero, lineas) sale de
// proyectar su posicion en metros, asi el tamaño y la altura en pantalla
// son coherentes entre si en vez de escalas puestas a mano.
const CAMERA = {
  BACK: 1.7, // metros detras de la pelota
  HEIGHT: 1.1, // altura de los ojos
  TILT: 0.1, // radianes mirando hacia abajo
  FOCAL: 700, // pixeles; a 11 m el arco ocupa ~85% del ancho
  CENTER_Y: 330,
  NEAR: 0.2,
};

// La camara va detras de la pelota mirando al centro del arco: si la pelota
// esta corrida a un costado (tiro libre), la camara gira (yaw) con ella.
class PitchCamera {
  constructor(ballZ, screenWidth, ballX = 0) {
    this.cx = screenWidth / 2;
    this.cy = CAMERA.CENTER_Y;
    this.focal = CAMERA.FOCAL;
    const yaw = Math.atan2(ballX, ballZ);
    this.yawSin = Math.sin(yaw);
    this.yawCos = Math.cos(yaw);
    this.pos = {
      x: ballX + this.yawSin * CAMERA.BACK,
      y: CAMERA.HEIGHT,
      z: ballZ + this.yawCos * CAMERA.BACK,
    };
    this.sin = Math.sin(CAMERA.TILT);
    this.cos = Math.cos(CAMERA.TILT);
  }

  toCamera(x, y, z) {
    const vx = x - this.pos.x;
    const vy = y - this.pos.y;
    const vz = z - this.pos.z;
    const right = vx * this.yawCos - vz * this.yawSin;
    const ahead = -vx * this.yawSin - vz * this.yawCos; // horizontal, hacia donde mira
    return { right, up: vy * this.cos + ahead * this.sin, depth: -vy * this.sin + ahead * this.cos };
  }

  // scale: pixeles por metro a esa distancia. null si el punto queda detras de la camara.
  project(x, y, z) {
    return this.fromCamera(this.toCamera(x, y, z));
  }

  fromCamera(c) {
    if (c.depth <= CAMERA.NEAR) return null;
    const k = this.focal / c.depth;
    return { x: this.cx + c.right * k, y: this.cy - c.up * k, scale: k, depth: c.depth };
  }

  // Segmento recortado contra el plano cercano (lineas de la cancha que pasan
  // por debajo/detras de la camara). Devuelve dos puntos de pantalla o null.
  projectSegment(a, b) {
    let ca = this.toCamera(a.x, a.y, a.z);
    let cb = this.toCamera(b.x, b.y, b.z);
    const near = CAMERA.NEAR + 0.01;
    if (ca.depth < near && cb.depth < near) return null;
    const cut = (inside, outside) => {
      const t = (near - inside.depth) / (outside.depth - inside.depth);
      return {
        right: inside.right + (outside.right - inside.right) * t,
        up: inside.up + (outside.up - inside.up) * t,
        depth: near,
      };
    };
    if (ca.depth < near) ca = cut(cb, ca);
    else if (cb.depth < near) cb = cut(ca, cb);
    return [this.fromCamera(ca), this.fromCamera(cb)];
  }

  horizonY() {
    return this.cy - this.focal * Math.tan(CAMERA.TILT);
  }

  // Direccion en la cancha del rayo que pasa por (sx, sy) de pantalla.
  screenRay(sx, sy) {
    const r = (sx - this.cx) / this.focal;
    const u = -(sy - this.cy) / this.focal;
    const ahead = u * this.sin + this.cos;
    return {
      x: r * this.yawCos - ahead * this.yawSin,
      y: u * this.cos - this.sin,
      z: -r * this.yawSin - ahead * this.yawCos,
    };
  }

  // Punto del plano vertical a distancia z del arco (0 = linea de gol) que se
  // ve en (sx, sy).
  screenToPlaneZ(sx, sy, z) {
    const dir = this.screenRay(sx, sy);
    const t = (z - this.pos.z) / dir.z;
    return { x: this.pos.x + dir.x * t, y: this.pos.y + dir.y * t };
  }

  // z del punto a esa altura que se ve en (sx, sy); null si el rayo no baja.
  screenToGroundZ(sx, sy, height) {
    const dir = this.screenRay(sx, sy);
    if (dir.y >= -1e-6) return null;
    return this.pos.z + (dir.z * (height - this.pos.y)) / dir.y;
  }
}
