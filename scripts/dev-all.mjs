// 一键启动：Python SQLite 模拟接口 (8787) + Vite 前端 (5173)
// 用法：npm run dev:all
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'

const children = []

function prefixStream(stream, tag, color) {
  stream.on('data', (buf) => {
    const lines = buf.toString().split(/\r?\n/).filter(Boolean)
    for (const line of lines) {
      console.log(`${color}[${tag}]\x1b[0m ${line}`)
    }
  })
}

function start(name, cmd, args, tag, color) {
  const child = spawn(cmd, args, {
    cwd: root,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  })
  children.push(child)
  prefixStream(child.stdout, tag, color)
  prefixStream(child.stderr, tag, '\x1b[31m')
  child.on('exit', (code) => {
    console.log(`[dev-all] ${tag} exited with code ${code}`)
    shutdown(code ?? 0)
  })
}

function shutdown(code) {
  for (const c of children) {
    try { c.kill() } catch { /* ignore */ }
    if (isWin) {
      // Windows 下 shell 启动的进程树需要 taskkill
      try { spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* ignore */ }
    }
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

console.log('[dev-all] 启动后端 API：python server/server.py --no-open')
start('api', isWin ? 'python' : 'python3', ['server/server.py', '--no-open'], 'API', '\x1b[36m')

setTimeout(() => {
  console.log('[dev-all] 启动前端 Vite：npm run dev')
  start('web', isWin ? 'npm.cmd' : 'npm', ['run', 'dev'], 'WEB', '\x1b[35m')
}, 1500)
