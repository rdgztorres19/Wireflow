const { spawn } = require('child_process');
const path = require('path');

const services = [
  { name: 'user-service', file: 'user-service.js', color: '\x1b[36m' },   // cyan
  { name: 'order-service', file: 'order-service.js', color: '\x1b[33m' }, // yellow
  { name: 'gateway', file: 'gateway.js', color: '\x1b[32m' },            // green
];

const procs = [];

console.log('\x1b[1m=== Wireflow Test Microservices ===\x1b[0m\n');

// Start services with 1s delay between each
let delay = 0;
for (const svc of services) {
  setTimeout(() => {
    const proc = spawn('node', [path.join(__dirname, svc.file)], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    proc.stdout.on('data', (data) => {
      process.stdout.write(`${svc.color}${data.toString()}\x1b[0m`);
    });
    proc.stderr.on('data', (data) => {
      process.stderr.write(`\x1b[31m[${svc.name}] ${data.toString()}\x1b[0m`);
    });
    proc.on('close', (code) => {
      console.log(`${svc.color}[${svc.name}] exited with code ${code}\x1b[0m`);
    });

    procs.push(proc);
  }, delay);
  delay += 1000;
}

// Start traffic generator after all services are up
setTimeout(() => {
  console.log('\n\x1b[35m[traffic] Starting traffic generator in 3 seconds...\x1b[0m\n');
  setTimeout(() => {
    const traffic = spawn('node', [path.join(__dirname, 'traffic-generator.js')], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    traffic.stdout.on('data', (data) => {
      process.stdout.write(`\x1b[35m${data.toString()}\x1b[0m`);
    });
    traffic.stderr.on('data', (data) => {
      process.stderr.write(`\x1b[31m[traffic] ${data.toString()}\x1b[0m`);
    });
    procs.push(traffic);
  }, 3000);
}, delay);

// Cleanup on exit
process.on('SIGINT', () => {
  console.log('\n\x1b[1mShutting down all services...\x1b[0m');
  for (const proc of procs) proc.kill();
  process.exit(0);
});

process.on('SIGTERM', () => {
  for (const proc of procs) proc.kill();
  process.exit(0);
});
