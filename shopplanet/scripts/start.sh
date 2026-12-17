#!/bin/sh
# Start the ShopPlanet server from the repository root.
cd "$(dirname "$0")/.." && echo "Shopper map: http://localhost:3000   Staff dashboard: http://localhost:3000/admin.html" && node server/server.js
