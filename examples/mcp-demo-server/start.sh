#!/bin/bash
cd "$(dirname "$0")"

echo "=== Wireflow MCP Demo Server ==="
echo ""
echo "Installing dependencies..."
npm install --silent

echo ""
node server.js
