#!/bin/sh
# Bundles src/ into a single classic script (app.js) so index.html runs from file://
TOOLS="$TEMP/harbor-tools"
NODE_PATH="$TOOLS/node_modules" node "$TOOLS/node_modules/esbuild/bin/esbuild" src/main.js --bundle --format=iife --target=es2020 --outfile=app.js --log-level=warning
