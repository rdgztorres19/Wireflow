#!/bin/bash
# Start all Wireflow test microservices + traffic generator
cd "$(dirname "$0")"

echo "=== Wireflow Test Microservices ==="
echo ""
echo "Installing dependencies..."
npm install --silent

echo ""
echo "Starting services:"
echo "  - Gateway:       http://localhost:9089"
echo "  - User Service:  http://localhost:9090"
echo "  - Order Service: http://localhost:9091"
echo "  - Traffic Generator: automatic"
echo ""
echo "Traffic pattern: low (2min) -> ramp (2min) -> high (3min) -> burst+errors (1min) -> repeat"
echo "Press Ctrl+C to stop all"
echo ""

node start-all.js
