// dsh-updater — browser half (client plugin bundle).
//
// Loaded by dsh-client-modules at /plugins/dsh-updater/client.js and
// executed through the vendored cordis Loader's lazy-CJS module table
// (window.__ModuleLoader__.load). The factory body is plain CJS with
// require() resolved against the shell's module table — the same shape the
// shipped ui-* packages' tsdown bundles emit.
//
// UI: a "更新管理" settings section (WingetUI-like list with status chips,
// progress bars, ignore management) plus a compact summary card on the run
// card. All host communication goes through the loopback HTTP routes the
// host half registers under /api/dsh-updater/*.

window.__ModuleLoader__.load({
  id: 'dsh-updater',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })
    var React = require('react')

    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect

    // ---------------- host RPC over loopback HTTP ----------------
    function api(method, args) {
      return fetch('/api/dsh-updater/' + method, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(args || {}),
      }).then(function (r) { return r.json() })
    }

    // ---------------- styles ----------------
    var CSS = [
      '.du-page{font-size:13px;color:var(--dsw-alias-label-primary,#1c1c1e);display:flex;flex-direction:column;gap:10px;padding:4px 2px 16px;max-width:760px}',
      '.du-header{display:flex;flex-direction:column;gap:8px}',
      '.du-title-row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}',
      '.du-title{font-size:16px;font-weight:700}',
      '.du-sub{font-size:12px;color:var(--dsw-alias-label-secondary,#6e6e73)}',
      '.du-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12))}',
      '.du-banner-warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#e6a23c) 14%,transparent);border-color:var(--dsw-alias-state-warn-primary,#e6a23c)}',
      '.du-banner-ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2e9e5b) 10%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2e9e5b) 45%,transparent)}',
      '.du-banner-err{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d64545) 10%,transparent);border-color:var(--dsw-alias-state-error-primary,#d64545);color:var(--dsw-alias-state-error-primary,#d64545)}',
      '.du-banner-title{font-weight:600}',
      '.du-banner-sub{font-size:12px;color:var(--dsw-alias-label-secondary,#6e6e73)}',
      '.du-banner-text{display:flex;flex-direction:column;gap:2px}',
      '.du-toast{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-radius:8px;font-size:12.5px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff)}',
      '.du-toast-ok{border-color:var(--dsw-alias-state-success-primary,#2e9e5b);color:var(--dsw-alias-state-success-primary,#2e9e5b)}',
      '.du-toast-err{border-color:var(--dsw-alias-state-error-primary,#d64545);color:var(--dsw-alias-state-error-primary,#d64545)}',
      '.du-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.du-toolbar-spacer{flex:1}',
      '.du-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.2));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1c1c1e);border-radius:6px;padding:5px 12px;font-size:12.5px;cursor:pointer;transition:filter .15s}',
      '.du-btn:hover:not(:disabled){filter:brightness(1.06)}',
      '.du-btn:disabled{opacity:.45;cursor:not-allowed}',
      '.du-btn-primary{background:var(--dsw-alias-brand-primary,#4f6ef2);border-color:transparent;color:#fff}',
      '.du-btn-danger{border-color:var(--dsw-alias-state-error-primary,#d64545);color:var(--dsw-alias-state-error-primary,#d64545)}',
      '.du-tabs{display:flex;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));padding-bottom:2px;flex-wrap:wrap}',
      '.du-tab{appearance:none;background:transparent;border:none;color:var(--dsw-alias-label-secondary,#6e6e73);padding:5px 10px;font-size:12.5px;cursor:pointer;border-bottom:2px solid transparent}',
      '.du-tab:hover{color:var(--dsw-alias-label-primary,#1c1c1e)}',
      '.du-tab-active{color:var(--dsw-alias-brand-primary,#4f6ef2);border-bottom-color:var(--dsw-alias-brand-primary,#4f6ef2);font-weight:600}',
      '.du-job{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff)}',
      '.du-job-title{font-size:12.5px;font-weight:600}',
      '.du-job-line{font-size:11.5px;color:var(--dsw-alias-label-secondary,#6e6e73);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:ui-monospace,Consolas,monospace}',
      '.du-bar{height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2,#e9e9eb);overflow:hidden}',
      '.du-bar-fill{height:100%;background:var(--dsw-alias-brand-primary,#4f6ef2);transition:width .3s}',
      '.du-list{display:flex;flex-direction:column;gap:6px}',
      '.du-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-1,#fff)}',
      '.du-row-main{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.du-row-name{font-weight:600;word-break:break-all}',
      '.du-row-vers{font-size:12px;color:var(--dsw-alias-label-secondary,#6e6e73);font-family:ui-monospace,Consolas,monospace}',
      '.du-row-note{font-size:11.5px;color:var(--dsw-alias-state-error-primary,#d64545);word-break:break-word}',
      '.du-row-side{display:flex;align-items:center;gap:8px;flex-shrink:0}',
      '.du-chip{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}',
      '.du-chip-pending{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4f6ef2) 14%,transparent);color:var(--dsw-alias-brand-primary,#4f6ef2)}',
      '.du-chip-updating{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#e6a23c) 16%,transparent);color:var(--dsw-alias-state-warn-primary,#c47d18)}',
      '.du-chip-updated,.du-chip-uptodate{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2e9e5b) 12%,transparent);color:var(--dsw-alias-state-success-primary,#2e9e5b)}',
      '.du-chip-ignored{background:var(--dsw-alias-bg-layer-2,#e9e9eb);color:var(--dsw-alias-label-secondary,#6e6e73)}',
      '.du-chip-error,.du-chip-failed{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d64545) 12%,transparent);color:var(--dsw-alias-state-error-primary,#d64545)}',
      '.du-empty{padding:28px 12px;text-align:center;color:var(--dsw-alias-label-secondary,#6e6e73);border:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.15));border-radius:8px}',
      '.du-smallbar{width:110px;height:5px;border-radius:3px;background:var(--dsw-alias-bg-layer-2,#e9e9eb);overflow:hidden}',
      '.du-smallbar-fill{height:100%;background:var(--dsw-alias-state-warn-primary,#e6a23c)}',
    ].join('\n')

    // ---------------- helpers ----------------
    function fmtTime(ts) {
      if (!ts) return ''
      try { return new Date(ts).toLocaleTimeString() } catch { return '' }
    }
    function shortHash(x) { return x ? String(x).slice(0, 8) : '?' }
    function isIgnored(data, name) { return Array.isArray(data && data.ignored) && data.ignored.indexOf(name) !== -1 }

    function Btn(props) {
      var cls = 'du-btn' + (props.primary ? ' du-btn-primary' : '') + (props.danger ? ' du-btn-danger' : '')
      return h('button', { className: cls, onClick: props.onClick, disabled: !!props.disabled }, props.children)
    }
    function Chip(props) { return h('span', { className: 'du-chip du-chip-' + props.kind }, props.children) }
    function Bar(props) {
      var v = Math.max(0, Math.min(1, Number(props.value) || 0))
      return h('div', { className: 'du-bar' }, h('div', { className: 'du-bar-fill', style: { width: Math.round(v * 100) + '%' } }))
    }
    function SmallBar(props) {
      var v = Math.max(0, Math.min(1, Number(props.value) || 0))
      return h('div', { className: 'du-smallbar' }, h('div', { className: 'du-smallbar-fill', style: { width: Math.round(v * 100) + '%' } }))
    }

    function statusOf(p, ignored, job, results) {
      if (ignored) return { key: 'ignored', text: '已忽略' }
      if (job && job.state === 'running' && job.current === p.name) return { key: 'updating', text: '更新中' }
      var r = results && results[p.name]
      if (r && r.ok) return { key: 'updated', text: '已更新' }
      if (r && !r.ok) return { key: 'failed', text: '更新失败' }
      if (p.updateAvailable) return { key: 'pending', text: '待更新' }
      if (p.status === 'error') return { key: 'error', text: '检查失败' }
      return { key: 'uptodate', text: '已是最新' }
    }

    function UpdaterPage() {
      var state = useState(null)
      var data = state[0]; var setData = state[1]
      var lstate = useState(true)
      var loading = lstate[0]; var setLoading = lstate[1]
      var estate = useState(null)
      var error = estate[0]; var setError = estate[1]
      var fstate = useState('pending')
      var filter = fstate[0]; var setFilter = fstate[1]
      var jstate = useState(null)
      var job = jstate[0]; var setJob = jstate[1]
      var rstate = useState({})
      var results = rstate[0]; var setResults = rstate[1]
      var tstate = useState(null)
      var toast = tstate[0]; var setToast = tstate[1]

      function refresh(force) {
        setLoading(true)
        setError(null)
        api('scan', { force: !!force }).then(function (res) {
          if (res && res.ok) { setData(res); setLoading(false) }
          else { setError((res && res.error) || '扫描失败'); setLoading(false) }
        }).catch(function (e) {
          setError(String(e && e.message || e))
          setLoading(false)
        })
      }

      useEffect(function () { refresh(false) }, [])

      var jobActive = job !== null && job.state === 'running'
      useEffect(function () {
        if (!jobActive) return undefined
        var timer = setInterval(function () {
          api('progress', {}).then(function (res) {
            if (res && res.hasJob && res.job && res.job.state === 'running') {
              setJob(res.job)
            } else {
              var finalJob = (res && res.job) || (res && res.lastJob) || null
              if (finalJob) {
                var map = {}
                for (var i = 0; i < (finalJob.results || []).length; i++) {
                  var it = finalJob.results[i]
                  map[it.name] = it
                }
                setResults(map)
                var failed = (finalJob.results || []).filter(function (x) { return !x.ok })
                setToast({
                  kind: failed.length > 0 ? 'err' : 'ok',
                  text: finalJob.kind === 'dsh'
                    ? (failed.length > 0 ? 'DSH 更新失败，请查看输出' : 'DSH 更新完成，重启后生效')
                    : (failed.length > 0 ? '有 ' + failed.length + ' 个插件更新失败' : finalJob.results.length + ' 个插件更新完成'),
                })
              }
              setJob(null)
              refresh(true)
            }
          }).catch(function () { /* host gone */ })
        }, 700)
        return function () { clearInterval(timer) }
      }, [jobActive])

      useEffect(function () {
        if (!toast) return undefined
        var timer = setTimeout(function () { setToast(null) }, 6000)
        return function () { clearTimeout(timer) }
      }, [toast])

      function scanNow() { setResults({}); refresh(true) }
      function startUpdate(names) {
        setToast(null)
        api('update', { names: names }).then(function (res) {
          if (res && res.ok) setJob({ state: 'running', kind: 'plugins', current: null, index: 0, total: res.total || names.length })
          else setToast({ kind: 'err', text: (res && res.error) || '启动更新失败' })
        }).catch(function (e) { setToast({ kind: 'err', text: String(e && e.message || e) }) })
      }
      function updateAll() {
        if (!data) return
        var names = data.plugins.filter(function (p) { return p.updateAvailable && !isIgnored(data, p.name) }).map(function (p) { return p.name })
        if (names.length === 0) { setToast({ kind: 'info', text: '没有可更新的插件' }); return }
        startUpdate(names)
      }
      function updateDsh() {
        setToast(null)
        api('updateDsh', {}).then(function (res) {
          if (res && res.ok) setJob({ state: 'running', kind: 'dsh', current: '@deepseek-ai/dsh', index: 0, total: 1 })
          else setToast({ kind: 'err', text: (res && res.error) || '启动 DSH 更新失败' })
        }).catch(function (e) { setToast({ kind: 'err', text: String(e && e.message || e) }) })
      }
      function toggleIgnore(name) {
        if (!data) return
        var willIgnore = !isIgnored(data, name)
        api('ignore', { name: name, ignored: willIgnore }).then(function (res) {
          if (res && res.ok) setData(Object.assign({}, data, { ignored: res.ignored }))
        }).catch(function (e) { setToast({ kind: 'err', text: String(e && e.message || e) }) })
      }
      function cancelJob() {
        api('cancel', {}).then(function (res) { if (!(res && res.cancelled)) setJob(null) }).catch(function () { setJob(null) })
      }

      var ignoredSet = new Set(Array.isArray(data && data.ignored) ? data.ignored : [])
      var pendingCount = 0; var ignoredCount = ignoredSet.size; var updatedCount = 0; var errorCount = 0
      if (data) {
        for (var pi = 0; pi < data.plugins.length; pi++) {
          var p = data.plugins[pi]
          var st = statusOf(p, ignoredSet.has(p.name), job, results)
          if (st.key === 'pending' || st.key === 'updating' || st.key === 'failed') pendingCount++
          if (st.key === 'updated' || st.key === 'uptodate') updatedCount++
          if (st.key === 'error') errorCount++
        }
      }
      var visible = data ? data.plugins.filter(function (p) {
        var st = statusOf(p, ignoredSet.has(p.name), job, results)
        if (filter === 'pending') return st.key === 'pending' || st.key === 'updating' || st.key === 'failed'
        if (filter === 'ignored') return st.key === 'ignored'
        if (filter === 'updated') return st.key === 'updated' || st.key === 'uptodate'
        if (filter === 'errors') return st.key === 'error' || st.key === 'failed'
        return true
      }) : []

      var dshBanner = null
      if (data && data.dsh) {
        var d = data.dsh
        if (d.updateAvailable) {
          dshBanner = h('div', { className: 'du-banner du-banner-warn' }, [
            h('div', { className: 'du-banner-text' }, [
              h('div', { className: 'du-banner-title' }, 'DSH 本体有新版本'),
              h('div', { className: 'du-banner-sub' }, '当前 ' + (d.current || '?') + '  →  最新 ' + (d.latest || '?')),
            ]),
            h(Btn, { primary: true, onClick: updateDsh, disabled: jobActive }, '更新 DSH'),
          ])
        } else if (d.latestError || d.currentError) {
          dshBanner = h('div', { className: 'du-banner du-banner-err' }, 'DSH 版本检查失败：' + (d.latestError || d.currentError))
        } else {
          dshBanner = h('div', { className: 'du-banner du-banner-ok' }, [
            h('div', { className: 'du-banner-text' }, [
              h('div', { className: 'du-banner-title' }, 'DSH 已是最新版本'),
              h('div', { className: 'du-banner-sub' }, '当前版本 ' + (d.current || '?')),
            ]),
          ])
        }
      }

      var toastEl = null
      if (toast) {
        toastEl = h('div', { className: 'du-toast du-toast-' + (toast.kind === 'err' ? 'err' : 'ok') }, [
          h('span', null, toast.text),
          h('button', { className: 'du-btn', onClick: function () { setToast(null) } }, '×'),
        ])
      }

      var jobEl = null
      if (jobActive) {
        var progress = job.total > 0 ? (job.index + (job.current ? 0.15 : 0)) / job.total : 0
        jobEl = h('div', { className: 'du-job' }, [
          h('div', { className: 'du-job-title' }, '正在更新 ' + (job.kind === 'dsh' ? 'DSH 本体' : (job.current || '…')) + '  ·  ' + (job.index + 1) + ' / ' + job.total),
          h(Bar, { value: progress }),
          job.lastLine ? h('div', { className: 'du-job-line' }, job.lastLine) : null,
        ])
      }

      var tabs = [
        ['pending', '待更新', pendingCount],
        ['all', '全部', data ? data.plugins.length : 0],
        ['updated', '已更新', updatedCount],
        ['ignored', '已忽略', ignoredCount],
        ['errors', '失败', errorCount],
      ]

      return h('div', { className: 'du-page' }, [
        h('div', { className: 'du-header' }, [
          h('div', { className: 'du-title-row' }, [
            h('span', { className: 'du-title' }, '插件更新管理'),
            h('span', { className: 'du-sub' }, data ? ('profile ' + data.profile + ' · 上次检查 ' + fmtTime(data.scannedAt)) : (loading ? '正在检查更新…' : '')),
          ]),
          dshBanner,
        ]),
        toastEl,
        error && !data ? h('div', { className: 'du-toast du-toast-err' }, String(error)) : null,
        h('div', { className: 'du-toolbar' }, [
          h(Btn, { onClick: scanNow, disabled: loading || jobActive }, loading ? '检查中…' : '检查更新'),
          h(Btn, { primary: true, onClick: updateAll, disabled: pendingCount === 0 || jobActive }, '全部更新' + (pendingCount > 0 ? ' (' + pendingCount + ')' : '')),
          h(Btn, { onClick: function () { setFilter(filter === 'ignored' ? 'pending' : 'ignored') } }, ignoredCount > 0 ? '已忽略 (' + ignoredCount + ')' : '已忽略'),
          h('span', { className: 'du-toolbar-spacer' }),
          jobActive ? h(Btn, { danger: true, onClick: cancelJob }, '取消') : null,
        ]),
        jobEl,
        h('div', { className: 'du-tabs' }, tabs.map(function (t) {
          return h('button', {
            key: t[0],
            className: 'du-tab' + (filter === t[0] ? ' du-tab-active' : ''),
            onClick: function () { setFilter(t[0]) },
          }, t[1] + (t[2] > 0 ? ' (' + t[2] + ')' : ''))
        })),
        visible.length === 0
          ? h('div', { className: 'du-empty' }, '没有符合条件的插件')
          : h('div', { className: 'du-list' }, visible.map(function (p) {
            var st = statusOf(p, ignoredSet.has(p.name), job, results)
            var r = results[p.name]
            var versText = p.kind === 'github'
              ? (p.current ? shortHash(p.current) : '?') + ' → ' + (p.latest ? shortHash(p.latest) : '?') + '  (git commit)'
              : (p.current || '?') + ' → ' + (p.latest || '—')
            var noteText = st.key === 'failed' && r
              ? (r.error || (r.stderr ? r.stderr.slice(0, 200) : '更新失败'))
              : (st.key === 'error' ? (p.error || '检查失败') : '')
            var actions = []
            if (st.key === 'pending') {
              actions.push(h(Btn, { onClick: function () { startUpdate([p.name]) }, disabled: jobActive }, '更新'))
              actions.push(h(Btn, { onClick: function () { toggleIgnore(p.name) } }, '忽略'))
            } else if (st.key === 'updating') {
              actions.push(h(SmallBar, { value: 0.35 }))
            } else if (st.key === 'ignored') {
              actions.push(h(Btn, { onClick: function () { toggleIgnore(p.name) } }, '取消忽略'))
            } else if (st.key === 'failed') {
              actions.push(h(Btn, { onClick: function () { startUpdate([p.name]) }, disabled: jobActive }, '重试'))
              actions.push(h(Btn, { onClick: function () { toggleIgnore(p.name) } }, '忽略'))
            } else if (st.key === 'error') {
              actions.push(h(Btn, { onClick: function () { toggleIgnore(p.name) } }, '忽略'))
            }
            return h('div', { key: p.name, className: 'du-row' }, [
              h('div', { className: 'du-row-main' }, [
                h('div', { className: 'du-row-name' }, p.name),
                h('div', { className: 'du-row-vers' }, versText),
                noteText ? h('div', { className: 'du-row-note' }, noteText) : null,
              ]),
              h('div', { className: 'du-row-side' }, [h(Chip, { kind: st.key }, st.text)].concat(actions)),
            ])
          })),
      ])
    }

    // ---------------- plugin entry ----------------
    exports.name = 'dsh-updater'
    exports.apply = function apply(ctx) {
      var slots = ctx.get('slots')
      if (!slots) return

      var styleTag = document.createElement('style')
      styleTag.dataset.dshUpdater = '1'
      styleTag.textContent = CSS
      document.head.append(styleTag)

      ctx.effect(function () {
        return slots.inject('settings.section', function () {
          return slots.register(
            { name: 'settings.section', id: 'updater', order: 45, label: function () { return '更新管理' } },
            function () { return h(UpdaterPage) },
          )
        })
      }, 'dsh-updater: settings section')

      // Keep the style tag's lifetime tied to the plugin (slot disposers are
      // already fiber-scoped; this covers the style element explicitly).
      ctx.effect(function () {
        return function () { try { styleTag.remove() } catch { /* noop */ } }
      }, 'dsh-updater: styles')
    }

    return module.exports
  },
})