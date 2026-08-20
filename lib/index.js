/**
 * dsh-updater — host half (permanent profile plugin).
 *
 * The browser half (`./client`) is picked up by dsh-client-modules through
 * the package's `dsh.client` declaration. This host half exposes loopback
 * HTTP routes that the browser half calls:
 *
 *   POST /api/dsh-updater/scan       { force? }          → full scan result
 *   POST /api/dsh-updater/progress   {}                  → active job snapshot
 *   POST /api/dsh-updater/update     { names? }          → start plugin update job
 *   POST /api/dsh-updater/updateDsh  {}                  → start DSH core update job
 *   POST /api/dsh-updater/cancel     {}                  → cancel active job
 *   POST /api/dsh-updater/ignore     { name, ignored }   → toggle ignore
 *   POST /api/dsh-updater/ignored    {}                  → ignored list
 *
 * Update commands run through the `dsh plugin --profile <p> <cmd>` CLI so the
 * official bundle reconciliation (dsh.profile.bundles) runs after pnpm.
 */

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'dsh-updater'

const INBOX_BUNDLES = new Set(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless'])

// ---------------------------------------------------------------------------
// profile resolution

function argvProfile() {
  const argv = process.argv
  const flag = argv.indexOf('--profile')
  if (flag !== -1 && flag + 1 < argv.length && !argv[flag + 1].startsWith('-')) return argv[flag + 1]
  return undefined
}

function profileDir(profile) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'profiles', profile)
}

// ---------------------------------------------------------------------------
// semver

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

function parseSemver(v) {
  if (v === null || v === undefined) return null
  const m = SEMVER.exec(String(v).trim())
  if (m === null) return null
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] === undefined ? [] : m[4].split('.') }
}

function compareVersions(a, b) {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (pa === null || pb === null) return null
  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i]
  }
  if (pa.pre.length === 0 || pb.pre.length === 0) return pb.pre.length - pa.pre.length
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    const x = pa.pre[i]
    const y = pb.pre[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny) return Number(x) - Number(y)
    if (nx !== ny) return nx ? -1 : 1
    return x < y ? -1 : 1
  }
  return 0
}

function isUpgrade(installed, latest) {
  if (installed === null || latest === null) return false
  const cmp = compareVersions(latest, installed)
  return cmp !== null && cmp > 0
}

// ---------------------------------------------------------------------------
// process execution

const CMD_METACHARS = /[\s"&|<>^()%!]/

function quoteCmdArg(arg) {
  if (!CMD_METACHARS.test(arg)) return arg
  return '"' + arg.replace(/"/g, '""') + '"'
}

function cmdCommandLine(argv) {
  return argv.map(quoteCmdArg).join(' ')
}

const isWin = platform() === 'win32'

/** Run one command with piped output; resolves {exitCode, timedOut, stdout, stderr, spawnError}. */
function runCommand(argv, opts = {}) {
  return new Promise((resolvePromise) => {
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const spawnArgv = isWin ? ['cmd.exe', '/d', '/s', '/c', cmdCommandLine(argv)] : argv
    const child = spawn(spawnArgv[0], spawnArgv.slice(1), {
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    })
    const timer = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0
      ? setTimeout(() => { timedOut = true; try { child.kill() } catch { /* noop */ } }, opts.timeoutMs)
      : null
    const settle = (exitCode, extra) => {
      if (timer) clearTimeout(timer)
      resolvePromise(Object.assign({ exitCode, timedOut, stdout, stderr }, extra))
    }
    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        const text = chunk.toString()
        stdout = (stdout + text).slice(-512 * 1024)
        if (typeof opts.onLine === 'function') {
          for (const ln of text.split('\n')) {
            const t = ln.trim()
            if (t !== '') { try { opts.onLine(t) } catch { /* noop */ } }
          }
        }
      })
    }
    if (child.stderr) child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-512 * 1024) })
    child.on('close', (code) => settle(code === null ? 1 : code, {}))
    child.on('error', (e) => settle(127, { spawnError: String(e && e.message || e) }))
  })
}

// ---------------------------------------------------------------------------
// network (global fetch — Node 18+, same OpenSSL stack as the harness)

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.json()
}

// ---------------------------------------------------------------------------
// version helpers

let dshCurrentCache = { at: 0, value: null }

/** npm 全局模块根目录（npm root -g 最后一行，规避 Windows 上 shim 前的噪声输出）。 */
let globalRootCache = null
function npmGlobalRoot() {
  if (globalRootCache !== null) return globalRootCache
  let root = null
  try {
    const out = spawnSync(isWin ? 'npm.cmd' : 'npm', ['root', '-g'], {
      encoding: 'utf8',
      shell: isWin,
      windowsHide: true,
    })
    const lines = String(out.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '')
    root = lines.length > 0 ? lines[lines.length - 1] : null
  } catch { /* keep null */ }
  // Windows 下 npm 全局目录默认是 %APPDATA%\npm\node_modules；spawnSync 拿不到时回退。
  if (root === null && isWin && process.env.APPDATA) root = join(process.env.APPDATA, 'npm', 'node_modules')
  globalRootCache = root
  return root
}

/**
 * 执行 dsh CLI 的 argv 前缀。
 *
 * Windows 下不能依赖 `dsh` 命令：npm 全局目录的 dsh.cmd shim 可能被写坏（缺少
 * node 前缀），导致 cmd 按 .js 文件关联用 Trae CN 编辑器打开 bin.js。这里显式
 * 用 node 执行全局安装的 bin.js，完全绕开 shim。其它平台直接走 PATH 里的 dsh。
 */
function dshCli() {
  if (isWin) {
    const root = npmGlobalRoot()
    if (root !== null) return ['node', join(root, '@deepseek-ai', 'dsh', 'lib', 'bin.js')]
  }
  return ['dsh']
}

function currentDshVersion() {
  if (dshCurrentCache.value !== null && Date.now() - dshCurrentCache.at < 10 * 60 * 1000) return dshCurrentCache.value
  let value = null
  try {
    const root = npmGlobalRoot()
    if (root !== null) {
      const manifest = JSON.parse(readFileSync(join(root, '@deepseek-ai', 'dsh', 'package.json'), 'utf8'))
      if (typeof manifest.version === 'string') value = manifest.version
    }
  } catch { /* keep null */ }
  dshCurrentCache = { at: Date.now(), value }
  return value
}

async function checkDsh() {
  let current = null
  let currentError = null
  try { current = currentDshVersion() } catch (e) { currentError = friendlyError(e) }
  let latest = null
  let latestError = null
  try {
    // 预发布版本（rc 等）通常挂在 next dist-tag 而不是 latest 上，只查 /latest
    // 会漏掉。两个都查，取版本号更高的作为检测目标。
    const [la, ne] = await Promise.all([
      fetchJson('https://registry.npmjs.org/@deepseek-ai%2Fdsh/latest'),
      fetchJson('https://registry.npmjs.org/@deepseek-ai%2Fdsh/next').catch(() => null),
    ])
    const candidates = [la && la.version, ne && ne.version].filter((v) => typeof v === 'string')
    for (const v of candidates) {
      if (latest === null || (compareVersions(v, latest) ?? 0) > 0) latest = v
    }
  } catch (e) { latestError = friendlyError(e) }
  return { current, latest, updateAvailable: isUpgrade(current, latest), currentError, latestError }
}

// ---------------------------------------------------------------------------
// errors

function friendlyError(e) {
  const m = String(e && e.message || e)
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ENETUNREACH|ECONNRESET|socket|network|proxy|certificate|TLS/i.test(m)) return '网络错误：' + m.slice(0, 140)
  if (/HTTP (4|5)\d\d/.test(m)) return '服务响应异常：' + m.slice(0, 140)
  return m.slice(0, 160)
}

function classifyPnpmError(stderr, exitCode, timedOut) {
  const s = String(stderr || '')
  const lastLine = () => (s.split('\n').filter(Boolean).pop() || '').slice(0, 120)
  if (timedOut) return '下载中断：更新超过 15 分钟，已终止'
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ENETUNREACH|ECONNRESET|network|proxy|certificate/i.test(s)) return '网络失败：无法连接注册源，请检查网络'
  if (/ERR_PNPM|Conflicting|conflict|EUNSUPPORTED|peer/i.test(s)) return '版本冲突：依赖解析失败（' + lastLine() + '）'
  if (/ENOENT|EPERM|EACCES/i.test(s)) return '文件/权限错误：' + lastLine()
  if (exitCode === 127) return '命令未找到：请确认 pnpm 已安装并在 PATH 中'
  if (exitCode !== 0) return '更新失败（退出码 ' + exitCode + '）：' + lastLine()
  return ''
}

// ---------------------------------------------------------------------------
// ignore list

const ignoreSet = new Set()
let ignoreLoaded = false

function ignoreFile(profile) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'data', 'plugin-updater-ignored.json')
}

function loadIgnores() {
  if (ignoreLoaded) return
  ignoreLoaded = true
  try {
    const file = ignoreFile()
    if (existsSync(file)) {
      const arr = JSON.parse(readFileSync(file, 'utf8'))
      if (Array.isArray(arr)) {
        for (const n of arr) { if (typeof n === 'string') ignoreSet.add(n) }
      }
    }
  } catch { /* noop */ }
}

function persistIgnores() {
  try {
    const file = ignoreFile()
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify([...ignoreSet], null, 2), 'utf8')
  } catch { /* memory only */ }
}

// ---------------------------------------------------------------------------
// scan

let scanCache = null

async function checkOne(name, spec, current, commits) {
  const specStr = String(spec)
  if (/^(link|file):/i.test(specStr)) {
    return { name, spec: specStr, kind: 'linked', current, latest: null, updateAvailable: false, status: 'ok', note: '本地链接' }
  }
  const gh = /^(?:github:)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:#.*)?$/.exec(specStr)
  if (specStr.startsWith('github:') && gh) {
    const repo = gh[1]
    try {
      const j = await fetchJson('https://api.github.com/repos/' + repo + '/commits/HEAD')
      const head = typeof j.sha === 'string' ? j.sha : null
      const lockCommit = commits.get(repo.toLowerCase()) || null
      return {
        name, spec: specStr, kind: 'github',
        current: lockCommit, latest: head,
        updateAvailable: lockCommit !== null && head !== null && lockCommit !== head,
        status: 'ok',
      }
    } catch (e) {
      return { name, spec: specStr, kind: 'github', current, latest: null, updateAvailable: false, status: 'error', error: friendlyError(e) }
    }
  }
  try {
    const j = await fetchJson('https://registry.npmjs.org/' + encodeURIComponent(name) + '/latest')
    const latest = typeof j.version === 'string' ? j.version : null
    return { name, spec: specStr, kind: 'npm', current, latest, updateAvailable: isUpgrade(current, latest), status: 'ok' }
  } catch (e) {
    return { name, spec: specStr, kind: 'npm', current, latest: null, updateAvailable: false, status: 'error', error: friendlyError(e) }
  }
}

async function scan(profile) {
  try {
    const manifest = JSON.parse(readFileSync(join(profile.dir, 'package.json'), 'utf8'))
    const deps = manifest.dependencies || {}
    const names = Object.keys(deps).filter((n) => !INBOX_BUNDLES.has(n))
    const commits = new Map()
    const lockPath = join(profile.dir, 'pnpm-lock.yaml')
    if (existsSync(lockPath)) {
      const lock = readFileSync(lockPath, 'utf8')
      for (const m of lock.matchAll(/codeload\.github\.com\/([^/\s]+\/[^/\s]+)\/tar\.gz\/([0-9a-f]{40})/g)) {
        commits.set(m[1].toLowerCase(), m[2])
      }
    }
    const installed = {}
    for (const name of names) {
      try {
        const pkgPath = join(profile.dir, 'node_modules', name, 'package.json')
        if (existsSync(pkgPath)) {
          const m = JSON.parse(readFileSync(pkgPath, 'utf8'))
          if (m && typeof m.version === 'string') installed[name] = m.version
        }
      } catch { /* noop */ }
    }
    const queue = names.slice()
    const results = new Array(names.length).fill(null)
    let cursor = 0
    async function worker() {
      while (cursor < queue.length) {
        const i = cursor++
        const name = queue[i]
        results[i] = await checkOne(name, deps[name], installed[name] || null, commits)
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, () => worker()))
    const plugins = names.map((name, i) => results[i])
    const dsh = await checkDsh()
    return {
      ok: true,
      profile: profile.name,
      profileDir: profile.dir,
      dsh,
      plugins,
      ignored: [...ignoreSet],
      scannedAt: Date.now(),
    }
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) }
  }
}

// ---------------------------------------------------------------------------
// update jobs

let activeJob = null
let lastJob = null
let jobSeq = 0

function jobSnapshot(job) {
  return {
    id: job.id,
    kind: job.kind,
    state: job.state,
    current: job.current,
    index: job.index,
    total: job.items.length,
    lastLine: job.lastLine,
    output: job.output.slice(-3000),
    results: job.results,
    cancelled: job.cancelled,
    startedAt: job.startedAt,
  }
}

function startUpdateJob(kind, items) {
  if (activeJob) return null
  const job = {
    id: 'upd-' + (++jobSeq),
    kind,
    items,
    index: 0,
    current: null,
    state: 'running',
    lastLine: '',
    output: '',
    startedAt: Date.now(),
    results: [],
    cancelled: false,
  }
  activeJob = job
  lastJob = null
  runJobLoop(job)
  return job
}

async function runPnpmUpdate(profile, name, kind, onLine) {
  const args = kind === 'github' ? ['update', name] : ['update', name, '--latest']
  const argv = [...dshCli(), 'plugin', '--profile', profile.name, ...args]
  return runCommand(argv, { cwd: profile.dir, env: { CI: 'true' }, onLine, timeoutMs: 15 * 60 * 1000 })
}

async function runDshUpdate(onLine, spec) {
  // 用检测到的精确版本安装（可能来自 next tag，@latest 会装成 latest tag 的旧版）
  const target = typeof spec === 'string' && spec !== '' ? '@deepseek-ai/dsh@' + spec : '@deepseek-ai/dsh@latest'
  const argv = ['npm', 'install', '-g', target]
  return runCommand(argv, { env: { CI: 'true' }, onLine, timeoutMs: 15 * 60 * 1000 })
}

async function runJobLoop(job) {
  const profile = resolveProfile()
  for (let i = 0; i < job.items.length; i++) {
    if (job.cancelled) { job.state = 'cancelled'; break }
    const item = job.items[i]
    job.index = i
    job.current = item.name
    job.lastLine = ''
    const onLine = (line) => {
      job.lastLine = String(line).slice(0, 200)
      job.output = (job.output + String(line) + '\n').slice(-8000)
    }
    let outcome
    try {
      outcome = item.dsh
        ? await runDshUpdate(onLine, item.spec)
        : await runPnpmUpdate(profile, item.name, item.kind, onLine)
    } catch (e) {
      job.results.push({ name: item.name, ok: false, error: String(e && e.message || e) })
      continue
    }
    if (job.cancelled) {
      job.results.push({ name: item.name, ok: false, cancelled: true, error: '已取消' })
      continue
    }
    const error = classifyPnpmError(outcome.stderr, outcome.exitCode, outcome.timedOut)
    job.results.push({
      name: item.name,
      ok: outcome.exitCode === 0 && !outcome.timedOut && !outcome.spawnError,
      exitCode: outcome.exitCode,
      timedOut: outcome.timedOut,
      error: error || (outcome.spawnError ? String(outcome.spawnError).slice(0, 160) : ''),
      stderr: String(outcome.stderr || '').trim().slice(-400),
    })
  }
  if (job.state === 'running') job.state = job.cancelled ? 'cancelled' : 'done'
  if (activeJob === job) activeJob = null
  lastJob = jobSnapshot(job)
}

function cancelJob() {
  if (!activeJob) return false
  activeJob.cancelled = true
  return true
}

function resolveProfile() {
  const name = argvProfile() || 'web'
  return { name, dir: profileDir(name) }
}

// ---------------------------------------------------------------------------
// HTTP plumbing

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch (error) { reject(error) }
    })
    req.on('error', reject)
  })
}

function writeJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function isLoopbackHost(req) {
  const host = String(req.headers.host || '')
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
}

// ---------------------------------------------------------------------------
// handlers

async function handlerScan(body) {
  loadIgnores()
  const force = !!(body && body.force)
  const profile = resolveProfile()
  if (!force && scanCache && Date.now() - scanCache.at < 60 * 1000) {
    return Object.assign({ ok: true, cached: true }, scanCache.data)
  }
  const result = await scan(profile)
  if (result.ok) scanCache = { at: Date.now(), data: result }
  return result
}

async function handlerProgress() {
  loadIgnores()
  if (activeJob) return { hasJob: true, job: jobSnapshot(activeJob) }
  return { hasJob: false, lastJob }
}

async function handlerUpdate(body) {
  loadIgnores()
  const names = body && Array.isArray(body.names) && body.names.length > 0 ? body.names : null
  const profile = resolveProfile()
  const res = await scan(profile)
  if (!res.ok) return { ok: false, error: res.error }
  let items
  if (names) {
    items = res.plugins.filter((p) => names.includes(p.name) && p.updateAvailable).map((p) => ({ name: p.name, kind: p.kind }))
  } else {
    items = res.plugins.filter((p) => p.updateAvailable && !ignoreSet.has(p.name)).map((p) => ({ name: p.name, kind: p.kind }))
  }
  if (items.length === 0) return { ok: false, error: names ? '所选插件没有可用的新版本' : '没有可更新的插件' }
  const job = startUpdateJob('plugins', items)
  if (!job) return { ok: false, error: '已有更新任务正在进行，请稍候' }
  return { ok: true, jobId: job.id, total: items.length }
}

async function handlerUpdateDsh() {
  loadIgnores()
  if (activeJob) return { ok: false, error: '已有更新任务正在进行，请稍候' }
  const dsh = await checkDsh()
  if (!dsh.updateAvailable || dsh.latest === null) return { ok: false, error: '当前已是最新版本，无需更新' }
  const job = startUpdateJob('dsh', [{ name: '@deepseek-ai/dsh', dsh: true, spec: dsh.latest }])
  if (!job) return { ok: false, error: '已有更新任务正在进行，请稍候' }
  return { ok: true, jobId: job.id, total: 1, target: dsh.latest }
}

function handlerCancel() {
  const cancelled = cancelJob()
  return { ok: true, cancelled }
}

function handlerIgnore(body) {
  const name = body && body.name
  if (typeof name !== 'string' || name === '') return { ok: false, error: '缺少插件名' }
  if (body.ignored) ignoreSet.add(name)
  else ignoreSet.delete(name)
  persistIgnores()
  return { ok: true, ignored: [...ignoreSet] }
}

function handlerIgnored() {
  loadIgnores()
  return { ok: true, ignored: [...ignoreSet] }
}

// ---------------------------------------------------------------------------
// plugin entry

export function apply(ctx, config) {
  // 用 ctx.inject 等待 webServer 服务就绪（fiber ACTIVE）后再注册路由。
  // 否则并发激活时序下 ctx.get('webServer') 可能返回 undefined，导致静默退出、
  // 路由永不注册（dshmarket 等参考实现均如此声明依赖）。
  ctx.inject(['webServer'], (hostCtx) => {
    const webServer = hostCtx.get('webServer')
    if (!webServer) return

    const mutations = new Set(['/api/dsh-updater/update', '/api/dsh-updater/updateDsh', '/api/dsh-updater/cancel', '/api/dsh-updater/ignore'])

    const disposers = []
    const route = (path, fn) => {
      const disposer = webServer.register({
        kind: 'exact',
        path,
        handler: async (req, res) => {
          try {
            if (req.method !== 'POST') { writeJson(res, 405, { ok: false, reason: 'method-not-allowed' }); return }
            if (mutations.has(path) && !isLoopbackHost(req)) { writeJson(res, 403, { ok: false, reason: 'forbidden' }); return }
            let body = {}
            try { body = await readJsonBody(req) } catch { writeJson(res, 400, { ok: false, reason: 'invalid-json' }); return }
            const result = await fn(body)
            writeJson(res, 200, result)
          } catch (e) {
            writeJson(res, 500, { ok: false, error: String(e && e.message || e) })
          }
        },
      })
      if (typeof disposer === 'function') disposers.push(disposer)
    }

    route('/api/dsh-updater/scan', handlerScan)
    route('/api/dsh-updater/progress', handlerProgress)
    route('/api/dsh-updater/update', handlerUpdate)
    route('/api/dsh-updater/updateDsh', handlerUpdateDsh)
    route('/api/dsh-updater/cancel', handlerCancel)
    route('/api/dsh-updater/ignore', handlerIgnore)
    route('/api/dsh-updater/ignored', handlerIgnored)

    // Cleanup on plugin stop. Route registrations are fiber-scoped, so this is
    // a belt-and-braces disposer; returning it lets the loader tear down.
    hostCtx.effect(() => () => { for (const d of disposers) { try { if (d) d() } catch { /* noop */ } } })
  })
}