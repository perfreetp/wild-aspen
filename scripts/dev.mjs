// 一键并行启动 Node API(3001) 与 Vite 前端(5173)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

function run(name, cmd, args, cwd, color) {
  const child = spawn(cmd, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
    env: process.env,
  });
  const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
  child.stdout.on('data', (d) => process.stdout.write(prefix + d));
  child.stderr.on('data', (d) => process.stderr.write(prefix + d));
  child.on('exit', (code) => {
    console.log(`${prefix}进程退出 code=${code}`);
    shutdown(code ?? 0);
  });
  return child;
}

const children = [
  run('api ', isWin ? 'npm.cmd' : 'npm', ['run', 'server'], root, '36'),
  run('web ', isWin ? 'npm.cmd' : 'npm', ['run', 'web:dev'], root, '35'),
];

function shutdown(code) {
  for (const c of children) {
    if (!c.killed) c.kill();
  }
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
