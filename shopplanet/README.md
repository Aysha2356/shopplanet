# ShopPlanet

A browser-based **3D indoor store navigation** prototype. Shoppers open it from a QR code, search for a
product or shop, and get a route across floors in 2D or 3D, in English or Tamil. Staff use a dashboard to
add, move and remove products and to place temporary **pop-up stalls**, which are checked by an automatic
safety gate before they go live.

Built by Team **CODE FELLAS**, Erode Sengunthar Engineering College (course 23MEY06 / 23CSY06, mentor
Dr. G. Sivakumar).

> **Status: prototype.** It runs on demo data for one demo store. There is no staff login yet and it has not
> been tested in a real store. See [Limitations](#limitations).

## Features

- **Routing:** A\* over a navigation mesh of walkable polygons, funnel smoothing, multi-level routes through
  the lift, and a multi-stop trip planner.
- **2D and 3D views:** SVG floor plan and a Three.js "planet" of stacked floors with racks and product labels.
- **Staff dashboard** (`admin.html`): product table with add, edit, move, remove, undo, search, filters, CSV
  import/export and an activity log.
- **Pop-up displays:** draw a stall on the map, draft it, and publish it for a date range. It appears for
  shoppers and expires by itself.
- **Safety gate:** a stall is refused if it is too big, overlaps a shop, blocks a door or emergency exit, or
  cuts any shop off from the entrance. The same check runs in the dashboard and on the server (HTTP 422).
- **Smart re-planning:** when a stall is added off the current route the route is kept, otherwise it is
  re-planned (case 1 of Dynamically Pruned A\*, van Toll and Geraerts, IROS 2015).
- **Live sync:** staff changes reach every open phone over Server-Sent Events. An inventory webhook can move
  a product to another rack.
- **Route visualizer** (`visualizer.html`): animates A\*, Dijkstra and Greedy search on a fine grid.
- **Works offline:** Three.js is bundled. Without the server the app falls back to local mode.

## Quick start

Requires Node.js 18 or newer. There is nothing to install to run it.

```bash
node server/server.js        # or: npm start
```

| Page             | URL                                   |
| ---------------- | ------------------------------------- |
| Shopper map      | http://localhost:3000                 |
| Staff dashboard  | http://localhost:3000/admin.html      |
| Route visualizer | http://localhost:3000/visualizer.html |

On Windows you can double-click `scripts/start.bat`. To try it on a phone, join the same Wi-Fi and open
`http://<your-computer-IP>:3000`.

Try the inventory webhook:

```bash
curl -X POST localhost:3000/api/webhooks/ims -H 'Content-Type: application/json' \
  -d '{"event":"MOVE","sku":"EAN-89430206831","rack":"RACK-L1-S1"}'
```

## Deploy to Vercel (static front end)

`vercel.json` publishes the `public/` folder as a static site. Import the repository in Vercel, keep the
defaults (no build command), and deploy.

Vercel serves only the front end here, so the deployed site runs in **local mode**: staff changes stay in that
browser and sync only between its tabs. The live server, the server-side safety gate and the webhook need
`server/server.js`, which must run on a host that supports a long-running Node process (for example Render,
Railway or a VPS).

## Project structure

```
public/                 front end (served as static files)
  index.html            shopper map
  admin.html            staff dashboard
  visualizer.html       route visualizer
  css/                  main.css, ux.css, extras.css, crowd.css, hud.css (dark theme)
  js/                   browser scripts (plain globals, load order matters, see docs/ARCHITECTURE.md)
  assets/               floor-plan image and embedded copies
server/server.js        zero-dependency Node server: static files, state API, SSE, webhook, safety gate
data/                   db.json is created here at run time (git-ignored); sample CSV for import
docs/                   ARCHITECTURE.md, API.md, DATA-MODEL.md
tests/                  node:test suites (safety gate, API, script-name clashes)
scripts/                start.sh, start.bat
```

## Development

```bash
npm install          # only needed for Prettier
npm test             # 12 tests, no browser needed
npm run format       # format all code with Prettier
```

The browser scripts are classic scripts that share one global scope, so two files must never declare the same
top-level function name. `tests/globals.test.js` checks this.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together
- [docs/API.md](docs/API.md): server endpoints
- [docs/DATA-MODEL.md](docs/DATA-MODEL.md): what is stored and how changes reach the screen

## Limitations

- No staff login: anyone who can open the dashboard can edit.
- One shared store; simultaneous edits are last-write-wins.
- Storage is a single JSON file, not a database (`data/db.json`).
- Webhooks are applied by a connected phone, not by the server itself.
- Clearance around stalls (about 1.1 m) is a planning value; confirm it against the venue's safety rules.
- DPA\* cases 2 to 4 and D\* Lite are not implemented.
- Product data and analytics are demo data. Nothing has been validated with real shoppers yet.

## Licence

MIT, see [LICENSE](LICENSE). Third-party notices are in [THIRD_PARTY.md](THIRD_PARTY.md).
