// 本地一键开发：同时启动 Express+SQLite API（:3001）与 Vite 开发服务器（:5173，/api 代理）
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const npm = isWin ? 'npm.cmd' : 'npm'

function tagged(name, color, child) {
  const tag = `\x1b[${color}m[${name}]\x1b[0m`
  const pipe = (stream) => {
    stream.on('data', (buf) => {
      for (const line of buf.toString().split(/\r?\n/)) {
        if (line.trim()) process.stdout.write(`${tag} ${line}\n`)
      }
    })
  }
  pipe(child.stdout)
  pipe(child.stderr)
}

const server = spawn('node', ['server/src/server.js'], { cwd: root, env: process.env })
tagged('api ', '36', server)
server.on('exit', (code) => { console.log(`[dev] API 进程退出 code=${code}`); web.kill() })

const web = spawn(npm, ['--prefix', 'web', 'run', 'dev'], { cwd: root, shell: isWin })
tagged('web ', '33', web)
web.on('exit', (code) => { console.log(`[dev] Web 进程退出 code=${code}`); server.kill() })

const shutdown = () => { try { server.kill() } catch { /* */ } try { web.kill() } catch { /* */ } process.exit(0) }
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log('[dev]  API  : http://127.0.0.1:3001 （Express + SQLite，模拟延迟+分页）')
console.log('[dev]  Web : http://127.0.0.1:5173 （Vite，/api 已代理）')
console.log('[dev]  生产构建预览：npm run build && npm start → http://127.0.0.1:3001')
