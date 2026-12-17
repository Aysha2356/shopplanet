# Data model

ShopPlanet has no database server. State is one JSON object that the Node server keeps in memory and writes to
`data/db.json` (atomic temp-file rename) after every accepted change.

## Layers

1. **Base data** (`public/js/data.js`, shipped with the code): walkable zones (`ZONES`), fixed obstacles
   (`OBS`), shop rectangles and doors (`STORES`) and the demo catalogue (`RAW`).
2. **Shared state** (`db.state`, changes at run time):

| Key       | Meaning                                                       |
| --------- | ------------------------------------------------------------- |
| `v`       | map version, increases on every change                        |
| `ovr`     | staff edits to shops and products, keyed `"level:slot"`       |
| `blk`     | blockers and pop-up stalls `[x1,y1,x2,y2,level,from,to,name]` |
| `log`     | last 30 change messages                                       |
| `unv`     | products shoppers flagged as "not here"                       |
| `prep`    | products waiting for re-verification                          |
| `reports` | shopper reports                                               |
| `drafts`  | unpublished pop-up drafts                                     |

A product is `{n, p, b, o, from, to, ts, at, pop}`: name, price, badge (`t`rending, `b`est seller,
`o`ffer), offer percent, optional live dates, last-confirmed time, and pop-up marker. A product is live only
between `from` and `to`; this is decided in the browser from today's date.

The server file also holds `rev` (save counter), `hooks` (webhook queue and history), `seq` and `trace`.

## How a change reaches the screen

1. A staff action calls `commit()` (`public/js/editor.js`): version +1, log line, saved in browser storage and
   broadcast to other tabs.
2. `public/js/live.js` sends the whole state with `PUT /api/state`. The server runs the safety gate, saves,
   increments `rev` and pushes the state to every phone over SSE.
3. Each phone calls `apply()` then `refreshAll()`: the navigation mesh is rebuilt if a blocker changed, the 2D
   and 3D views are redrawn, and the current route is kept or re-planned.

Known weaknesses: whole-state replacement (last write wins), product SKU derived from the product name,
expiry evaluated in the browser, no authentication.
