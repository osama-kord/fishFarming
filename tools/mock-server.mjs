// سيرفر محلي بيقدّم البيلد ويرد على الـAPI من باك-أب مزرعة الديمو.
// الغرض: مسح الشاشات كلها بدون ما نلمس السايت الحي.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

const ROOT = '/downloads/fishfarm/deploy/root'
const DUMP = JSON.parse(readFileSync('/downloads/fishfarm/frontend/harness-data.json', 'utf8'))
const DATA = DUMP.data || DUMP

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}

const routes = {
  'bootstrap': DATA.bootstrap,
  'me': DATA.me,
  'payments': DATA.payments,
  'handovers': DATA.handovers,
  'receivables': DATA.receivables,
  'payables': DATA.payables,
  'feed': DATA.feed,
  'water': DATA.water,
  'workers': DATA.workers,
  'machines': DATA.machines,
  'incidents': DATA.incidents,
  'dryings': DATA.dryings,
  'harvests': DATA.harvests,
  'grades': DATA.grades,
  'power': DATA.power,
  'partner': DATA.partner,
  'water-turns': DATA['water-turns'],
  'users': DATA.users,
}

createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  if (url.startsWith('/api/')) {
    const key = url.slice(5).replace(/\/$/, '').split('/')[0]
    const body = key in routes ? routes[key] : {}
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body ?? {}))
    return
  }
  let file = join(ROOT, url === '/' ? 'index.html' : url)
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(ROOT, 'index.html')
  try {
    const buf = readFileSync(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' })
    res.end(buf)
  } catch (e) {
    res.writeHead(404); res.end('not found')
  }
}).listen(5300, '127.0.0.1', () => console.log('mock api + spa on 5300'))
