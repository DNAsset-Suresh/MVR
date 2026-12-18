import { spawn } from 'child_process';

console.log('\n🚀 [InspireUp Platform] Launching full-stack development environment...\n');

// 1. Start Server on port 5000
const server = spawn('npm', ['--prefix', 'backend', 'run', 'dev'], {
  stdio: 'inherit',
  shell: true,
});

// 2. Start Client on port 5173
const client = spawn('npm', ['--prefix', 'frontend', 'run', 'dev'], {
  stdio: 'inherit',
  shell: true,
});

const handleExit = () => {
  console.log('\n🛑 Shutting down server and client...');
  try {
    server.kill();
  } catch {}
  try {
    client.kill();
  } catch {}
  process.exit();
};

process.on('SIGINT', handleExit);
process.on('SIGTERM', handleExit);
