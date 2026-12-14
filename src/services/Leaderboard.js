// Clasificacion de 1 jugador (top 10).
//
// Hay dos sitios donde guardarla y se usa el mejor disponible:
// - Compartida: la base de datos del sitio donde esta publicado el juego.
//   Ahora mismo es la de Claude (claude.use('db')): todos los que abren el
//   enlace ven la misma tabla. Para publicar en otro sitio basta con escribir
//   otro "adaptador" con connect/subscribe/add (p. ej. Firebase o Supabase).
// - Local: localStorage de este dispositivo. Siempre se guarda aqui tambien,
//   como copia, y es lo que se usa si no hay base de datos compartida.
const Leaderboard = {
  KEY: 'enzoFutbolTotal_leaderboard',
  NAME_KEY: 'enzoFutbolTotal_lastName',
  COLLECTION: 'scores',
  SIZE: 10,
  CONNECT_TIMEOUT_MS: 10000,

  remote: null, // coleccion compartida, si hay
  rows: null, // ultimo top 10 conocido (compartido o local)
  listeners: [],
  unsubscribe: null,

  // Se llama al arrancar; no bloquea nada: si la base de datos llega, la
  // tabla pasa a ser la compartida.
  connect() {
    if (this.connecting) return this.connecting;
    const use = window.claude && typeof window.claude.use === 'function' ? window.claude.use('db') : null;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), this.CONNECT_TIMEOUT_MS));
    this.connecting = Promise.race([Promise.resolve(use).catch(() => null), timeout]).then((db) => {
      if (!db) return false;
      this.remote = db.collection(this.COLLECTION);
      this.unsubscribe = this.remote
        .orderBy('score', 'desc')
        .limit(50)
        .onSnapshot(
          (snap) => {
            const rows = snap.docs.map((d) => this.clean(d.data())).filter(Boolean);
            // Una lista vacia sacada de la cache no significa que no haya nada.
            if (!rows.length && snap.metadata && snap.metadata.fromCache) return;
            this.setRows(rows);
          },
          () => {
            this.remote = null;
            this.setRows(this.loadLocal());
          }
        );
      return true;
    });
    return this.connecting;
  },

  isShared() {
    return Boolean(this.remote);
  },

  // Datos ajenos: se validan y recortan antes de mostrarlos.
  clean(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const score = Math.max(0, Math.floor(Number(raw.score) || 0));
    const name = this.cleanName(raw.name);
    if (!score || !name) return null;
    return {
      name,
      character: typeof raw.character === 'string' ? raw.character : '',
      score,
      goals: Math.max(0, Math.floor(Number(raw.goals) || 0)),
      date: Number(raw.date) || 0,
    };
  },

  sorted(rows) {
    // Mas puntos primero; a igualdad, mas goles y luego el mas antiguo.
    return [...rows].sort((a, b) => b.score - a.score || b.goals - a.goals || a.date - b.date);
  },

  top() {
    if (!this.rows) this.rows = this.loadLocal();
    return this.rows;
  },

  setRows(rows) {
    this.rows = this.sorted(rows).slice(0, this.SIZE);
    this.listeners.forEach((fn) => fn(this.rows));
  },

  // Avisa ahora con lo que haya y cada vez que cambie la tabla.
  subscribe(fn) {
    this.listeners.push(fn);
    fn(this.top());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  },

  qualifies(score) {
    if (score <= 0) return false;
    const rows = this.top();
    return rows.length < this.SIZE || score > rows[rows.length - 1].score;
  },

  // Guarda en local siempre y en la tabla compartida si se puede.
  // Resuelve 'shared' o 'local'.
  async add(entry) {
    const row = this.clean(entry);
    if (!row) return 'local';
    this.saveLocal(row);
    try {
      localStorage.setItem(this.NAME_KEY, row.name);
    } catch (e) {
      // sin almacenamiento
    }
    if (this.remote) {
      try {
        await this.remote.add(row);
        return 'shared';
      } catch (e) {
        // Sin permiso para escribir (o sin conexion): se queda en local.
      }
    } else {
      this.setRows(this.loadLocal());
    }
    return 'local';
  },

  loadLocal() {
    try {
      const rows = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      return Array.isArray(rows) ? this.sorted(rows.map((r) => this.clean(r)).filter(Boolean)).slice(0, this.SIZE) : [];
    } catch (e) {
      return [];
    }
  },

  saveLocal(row) {
    try {
      const rows = this.sorted([...this.loadLocal(), row]).slice(0, this.SIZE);
      localStorage.setItem(this.KEY, JSON.stringify(rows));
    } catch (e) {
      // Sin almacenamiento (modo privado): vale solo para esta vez.
    }
  },

  cleanName(name) {
    return String(name || '').trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 12);
  },

  lastName() {
    try {
      return localStorage.getItem(this.NAME_KEY) || '';
    } catch (e) {
      return '';
    }
  },
};
