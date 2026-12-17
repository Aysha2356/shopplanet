/* Safety gate for blockers and pop-up displays. Needs data.js + navmesh.js.
   Runs in the admin page (live feedback while drawing) and inside server.js (the real gate: an invalid state is refused with HTTP 422).
   Idea: a change may be published only if the walkable map still works after it. */
const MINGAP = 8,
  MAXSIDE = 110,
  MAXPOP = 3; // MINGAP px = 8 x 0.14 m = about 1.1 m clearance kept around a stall (planning value; confirm against the mall's safety rules)
const popIn = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const isPop = (b) => !!b[7];
function popupFront(b) {
  // a walkable point just outside the stall, on the side nearest the main entrance (shoppers are routed here)
  const cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2,
    g = MINGAP + 4,
    c = [
      [cx, b[1] - g],
      [cx, b[3] + g],
      [b[0] - g, cy],
      [b[2] + g, cy],
    ].filter(
      (p) =>
        ZONES.some((z) => p[0] >= z[1] && p[0] <= z[3] && p[1] >= z[2] && p[1] <= z[4]) &&
        !OBS.some((o) => p[0] >= o[0] && p[0] <= o[2] && p[1] >= o[1] && p[1] <= o[3]),
    );
  c.sort(
    (p, q) =>
      Math.hypot(p[0] - START[0], p[1] - START[1]) - Math.hypot(q[0] - START[0], q[1] - START[1]),
  );
  return c[0] ? c[0].map(Math.round) : null;
}
function reachable() {
  const r = new Set();
  STORES.forEach((s) => {
    try {
      if (findPath(START, s.lab)) r.add(s.id);
    } catch (e) {}
  });
  return r;
}
/* list = blocker entries (any date: the worst case is that all are on at once). Returns {ok, errors[]} */
function validateBlockers(list) {
  const errors = [],
    add = (m) => errors.indexOf(m) < 0 && errors.push(m);
  const saved = MESHLV;
  try {
    for (let l = 0; l < LEVELS; l++) {
      const on = list.filter((b) => b[4] === undefined || b[4] < 0 || b[4] === l);
      if (!on.length) continue;
      const where = ' on Level ' + (l + 1);
      const pops = on.filter(isPop);
      if (pops.length > MAXPOP) add('At most ' + MAXPOP + ' pop-up displays per level' + where);
      pops.forEach((b) => {
        const w = b[2] - b[0],
          h = b[3] - b[1],
          nm = '"' + b[7] + '"';
        if (![b[0], b[1], b[2], b[3]].every(Number.isFinite) || w < 10 || h < 10)
          add(nm + ': stall is too small (min 10 px)');
        else if (w > MAXSIDE || h > MAXSIDE)
          add(nm + ': stall is too large (max ' + MAXSIDE + ' px a side)');
        if (!ZONES.some((z) => popIn(b, [z[1], z[2], z[3], z[4]])))
          add(nm + ': must be placed on a hallway' + where);
        const inf = [b[0] - MINGAP, b[1] - MINGAP, b[2] + MINGAP, b[3] + MINGAP];
        STORES.forEach((s) => {
          if (popIn(b, s.r)) add(nm + ': overlaps ' + s.name);
          s.doors.forEach((d) => {
            const H = d.s == 'E' || d.s == 'W',
              k = 10,
              pr = {
                E: [s.r[2] + k, d.p],
                W: [s.r[0] - k, d.p],
                N: [d.p, s.r[1] - k],
                S: [d.p, s.r[3] + k],
              }[d.s];
            if (pr[0] >= inf[0] && pr[0] <= inf[2] && pr[1] >= inf[1] && pr[1] <= inf[3])
              add(
                nm +
                  ': blocks the door of ' +
                  s.name +
                  (/exit/i.test(s.name) ? ' (emergency exit!)' : ''),
              );
          });
        });
        if (!popupFront(b)) add(nm + ': no walkable point beside the stall' + where);
      });
      // reachability: everything that could be reached from the entrance before must still be reachable with the stalls (plus clearance) in place
      MESHLV = l;
      FORCEBLK = [];
      buildNav();
      const base = reachable();
      // (1) the real map shoppers get (stall exactly as drawn)  (2) the same map with MINGAP clearance around each stall.
      // Both are checked because adding clearance can change how mesh cells and door links form, so one result does not imply the other.
      for (const grow of [0, MINGAP]) {
        FORCEBLK = on.map((b) =>
          isPop(b) ? [b[0] - grow, b[1] - grow, b[2] + grow, b[3] + grow] : b.slice(0, 4),
        );
        buildNav();
        const now = reachable();
        STORES.forEach((s) => {
          if (base.has(s.id) && !now.has(s.id))
            add('Cuts off ' + s.name + ' from the main entrance' + where);
        });
      }
    }
  } finally {
    FORCEBLK = null;
    MESHLV = saved;
    buildNav();
  }
  return { ok: !errors.length, errors };
}
