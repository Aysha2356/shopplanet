# Server API

Base URL `http://localhost:3000`. All bodies are JSON. Implemented in `server/server.js`.

| Method and path          | Purpose                                             | Responses                                                                    |
| ------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /api/health`        | Liveness, revision, number of connected devices     | 200 `{ok, rev, clients}`                                                     |
| `GET /api/state`         | Current shared state                                | 200 `{rev, state}` (`state` is null at first)                                |
| `PUT /api/state`         | Replace the shared state. Body `{from, state}`      | 200 `{rev}`; 400 no numeric `state.v`; 422 safety gate refused (`details[]`) |
| `GET /api/events`        | Server-Sent Events stream (`?cid=<client id>`)      | events: `hello`, `state`, `clients`, `webhook`, `hooks`                      |
| `POST /api/webhooks/ims` | Inventory webhook `{event:"MOVE", sku, rack}`       | 202 `{id, status, delivered}`; 400 bad payload                               |
| `POST /api/webhooks/ack` | A phone reports `{id, result:"moved"\|"not-found"}` | 200 `{ok}`                                                                   |
| `GET /api/webhooks`      | Webhook history (latest 50)                         | 200 array                                                                    |
| `POST /api/trace`        | Add a line to the API log `{m, u}`                  | 200 `{ok}`                                                                   |

Formats: `sku` matches `^EAN-89\d{9}$`, `rack` matches `^RACK-L\d-S\d+$` (level, then shop slot).

There is no authentication yet.
