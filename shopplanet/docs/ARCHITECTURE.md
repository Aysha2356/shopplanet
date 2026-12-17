# Architecture

```
Browser (public/)                          Server (server/server.js)
  index.html, admin.html  --- PUT/GET --->   /api/state  -> safety gate -> data/db.json
  live.js  <------ SSE ------------------    /api/events
  editor.js (commit, refreshAll)             /api/webhooks/ims (inventory moves)
  navmesh.js / routing.js (A*, lift)
  safety.js  <- also loaded by the server in a vm sandbox
```

## Script load order (public/index.html)

The scripts are plain globals, so the order matters:
`data` > `navmesh` > `state` > `api` > `map2d` > `routing` > `search` > `panel` > `ui-flow` > `events` >
`planet3d` > `controls` > `dashboard` > `editor` > `ux` > `crowd` > `live` > `boot`.

## Key modules

| File          | Role                                                                             |
| ------------- | -------------------------------------------------------------------------------- |
| `data.js`     | zones, obstacles, shops, demo products, dated placements                         |
| `navmesh.js`  | walkable polygons = zones - obstacles - active blockers + shops; A\*; funnel     |
| `routing.js`  | per-level legs joined at the lift; greedy trip ordering                          |
| `safety.js`   | `validateBlockers()`: size, hallway, shop overlap, doors and exits, reachability |
| `editor.js`   | staff mode, `commit()`, `refreshAll()`, keep-or-replan of the current route      |
| `live.js`     | server sync, SSE, webhook handling, local-mode fallback                          |
| `planet3d.js` | Three.js scene, racks, route line                                                |
| `map2d.js`    | SVG floor plan and route                                                         |

## Safety gate

`validateBlockers(list)` checks every level. Per stall: size limits, on a hallway, no shop overlap, no
blocked door or exit. Then reachability: every shop reachable from the entrance before must still be reachable
with the stalls in place, on both the exact mesh and the mesh grown by 8 px (about 1.1 m). Both are checked
because adding clearance can change how mesh cells link, so one result does not imply the other.

## Re-planning

When blockers change and the target is unchanged, the old route is kept if the only change is an added
obstacle that does not touch the route (Liang-Barsky segment test `segHitsRect`). Otherwise A\* runs again.
