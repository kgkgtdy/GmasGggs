/* The Oldest View (Reverchon mall) - web module.
   Part 1: floor plan loader + Julien's behaviour as engine-independent logic.
   Every number below comes from the original mod's IL (Giant / Giant_mm / Giant_angry / Giant_enraged).
   The engine side (reading player/NPC positions, moving objects) is supplied through an `engine` object. */
(function () {
  const R = (window.Reverchon = window.Reverchon || {});
  const log = (...a) => console.log("[OldestView]", ...a);

  // ---------- floor plan ----------
  // cell.type is a bit mask of WALLS present (1=N 2=E 4=S 8=W; 0 = open interior); room 0 = the main hall.
  R.loadPlan = async function (url) {
    const cells = await (await fetch(url || "mall_layout.json")).json();
    const grid = new Map();
    cells.forEach((c) => grid.set(c.x + "," + c.z, c));
    R.plan = { cells, grid, bounds: bounds(cells) };
    log("mall plan loaded: " + cells.length + " hall cells");
    return R.plan;
  };
  function bounds(cells) {
    let b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    cells.forEach((c) => { b.x0 = Math.min(b.x0, c.x); b.x1 = Math.max(b.x1, c.x); b.z0 = Math.min(b.z0, c.z); b.z1 = Math.max(b.z1, c.z); });
    return b;
  }
  R.cellAt = (x, z) => R.plan && R.plan.grid.get(x + "," + z);
  R.wallsOf = (c) => ({ north: !!(c.type & 1), east: !!(c.type & 2), south: !!(c.type & 4), west: !!(c.type & 8) });

  // ---------- Julien ----------
  // States: "statue" (frozen while watched), "angry" (wanders, charges on sound/sight), "enraged" (faster, ends the game on touch).
  const TUNING = {
    angry:   { wander: [5, 15], hear: [10, 30], sightMax: 50, throwMul: 5,  bang: 20 },
    enraged: { wander: [5, 28], hear: [20, 35], sightMax: 75, throwMul: 10, bang: 25 },
  };
  R.TUNING = TUNING;

  R.Julien = class {
    constructor(engine) {
      this.e = engine; this.state = "statue"; this.angry = false; this.IMSOMAD = 0;
      this.timeStatue = 0; this.statueYes = 0; this.slide = false; this.speed = 0; this.maxSpeed = 10;
      this.target = null; this.bangCool = 0; this.notMoving = 0;
    }
    setState(s) {
      this.state = s; this.timeStatue = 0; this.statueYes = 0; this.slide = false;
      if (s === "statue") { this.angry = false; this.speed = 0; this.target = null; this.e.teleportRandom && this.e.teleportRandom(); }
      else { const t = TUNING[s]; this.angry = true; this.speed = t.wander[0]; this.maxSpeed = t.wander[1]; this.target = null; }
    }
    // dt in seconds; world = { playerInSight, visible (is Julien on screen), playerPos }
    update(dt, world) {
      this.IMSOMAD = Math.min(5, Math.max(0, this.IMSOMAD + (this.angry ? dt : -dt)));
      if (this.state === "statue") return this._statue(dt, world);
      return this._rage(dt, world);
    }
    _statue(dt, w) {
      this.target = null;
      if (w.visible && w.playerInSight) this.timeStatue += dt;
      if (this.timeStatue >= 12 && !w.playerInSight) {          // [CHECK in play-test] 12s / 8s timers
        this.statueYes += dt;
        if (this.statueYes >= 8 && w.playerInSight && !w.visible) {
          this.target = w.playerPos; this.speed = 15; this.maxSpeed = 25; this.slide = true;
        }
      } else if (this.slide) { this.slide = false; this.speed = 0; this.skid = true; }   // skid to a stop
      return this;
    }
    _rage(dt, w) {
      const t = TUNING[this.state];
      if (w.heard && !w.playerInSight) { this.speed = t.hear[0]; this.maxSpeed = t.hear[1]; this.target = w.heard; }
      if (w.playerInSight) { this.maxSpeed = t.sightMax; this.target = w.playerPos; }
      this.bangCool -= dt;
      if (this.state === "enraged" && w.touchingPlayer) this.e.quitGame && this.e.quitGame();   // as in the original mod
      if (this.state === "angry") { // stuck for 5 s -> re-wander
        this.notMoving = w.speedNow < 1 ? this.notMoving + dt : 0;
        if (this.notMoving >= 5) { this.notMoving = 0; this.target = null; this.e.snapToHallCell && this.e.snapToHallCell(9); }
      }
      return this;
    }
  };
  log("mall module loaded");
})();
