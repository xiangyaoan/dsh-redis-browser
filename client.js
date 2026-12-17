/**
 * Browser half of the Redis browser.
 *
 * Registers the left-sidebar entry and the standalone main-area page. The page
 * keeps named Redis connections in this browser's local storage, lists and
 * edits keys on the connected Redis, and asks the package's Host half for every
 * Redis operation. Every registration rides this plugin's fiber effect.
 */

window.__ModuleLoader__.load({
  id: '@xiangyaoan/dsh-redis-browser',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Registry key of this plugin's global panel; the sidebar entry shares it. */
    const PANEL_ID = 'redis-browser'
    /** Locale namespace owned by this plugin. */
    const NS = 'view.redis-browser'
    /** Host endpoint registered by this package's Host half. */
    const API_PATH = '/dsh-plugin-redis-browser/api'
    /** Local-storage key of the saved connection list. */
    const STORAGE_KEY = 'dsh.redis-browser.connections.v1'

    const EN = {
      panel: 'Redis browser',
      title: 'Redis browser',
      subtitle: 'Browse Redis keys and view or edit their values.',
      setupSubtitle: 'Give the connection a name and enter host, port and credentials. This page can view and modify Redis data.',
      formName: 'Name',
      formNamePlaceholder: 'e.g. SIT cache',
      formHost: 'Host',
      formPort: 'Port',
      formUsername: 'Username (optional)',
      formPassword: 'Password',
      formDb: 'Default DB',
      connect: 'Connect',
      connecting: 'Connecting…',
      saveAndConnect: 'Save and connect',
      cancel: 'Cancel',
      test: 'Test connection',
      testing: 'Testing…',
      testOk: 'Connection works',
      formNote: 'Connection settings, including the password in plain text, are kept in this browser\'s local storage on this machine.',
      formShare: 'Let AI tools use this connection',
      formShareNote: 'Saving also keeps a copy of this connection for the agent\'s Redis tools, so they can read and change this data source. Clearing the box removes that copy when you visit this page again.',
      formWritable: 'Allow AI tools to write to this connection',
      formWritableNote: 'Off by default: redis_command only runs read commands. Turn on to let the agent run SET, HSET, DEL, EXPIRE and other data-changing commands, which take effect immediately.',
      formMissingHost: 'Enter a host.',
      formInvalidPort: 'Enter a port between 1 and 65535.',
      formMissingDb: 'Enter a non-negative integer for the default DB.',
      edit: 'Edit',
      connections: 'Connections',
      listSubtitle: 'Choose a saved Redis connection to open, or add a new one.',
      addConnection: 'Add connection',
      delete: 'Delete',
      deleteConfirm: 'Delete this connection profile?',
      noConnections: 'No saved connections yet.',
      sharedTag: 'AI',
      databaseSwitchLabel: 'Logical database',
      keysLabel: 'Keys',
      searchPlaceholder: 'Match pattern, e.g. user:*',
      searchLabel: 'Match pattern',
      searchAction: 'Search',
      keysLoading: 'Scanning keys…',
      keysFailed: 'Key scan failed.',
      keysEmpty: 'No key matches this pattern.',
      loadMore: 'Load more',
      loading: 'Loading…',
      newKey: 'New key',
      createKey: 'Key',
      createField: 'Field',
      createValue: 'Value',
      createMember: 'Member',
      createScore: 'Score',
      createButton: 'Create',
      createCancel: 'Cancel',
      createFailed: 'Could not create the key.',
      refresh: 'Refresh',
      retry: 'Retry',
      keyEmptyTitle: 'Choose a key',
      keyEmptyBody: 'Pick a key on the left to view and edit its value.',
      detailLoading: 'Reading the key…',
      detailFailed: 'Could not read the key.',
      keyGone: 'This key no longer exists.',
      keyErrorTitle: 'Redis operation failed',
      keyTypeLabel: 'Type',
      sizeLabel: 'Size',
      deleteKey: 'Delete key',
      deleteKeyConfirm: 'Delete this key?',
      ttlLabel: 'TTL',
      ttlPlaceholder: 'Seconds',
      ttlSet: 'Set TTL',
      ttlPersist: 'Persist',
      ttlNone: 'No expiry',
      ttlValue: 'seconds left',
      save: 'Save',
      remove: 'Remove',
      add: 'Add',
      field: 'Field',
      value: 'Value',
      member: 'Member',
      score: 'Score',
      index: 'Index',
      pushLeft: 'Push left',
      pushRight: 'Push right',
      truncatedNote: 'Only part of the value is shown.',
      typeUnsupported: 'This Redis type cannot be edited in the page; use redis_command.',
      streamReadOnly: 'Stream entries are read-only here; add entries with redis_command (XADD).',
      lengthLabel: 'Length',
      errorAuth: 'The page is not authenticated against this Harness. Reload the page and try again.',
      errorTitle: 'Request failed',
    }

    const ZH = {
      panel: 'Redis 浏览器',
      title: 'Redis 浏览器',
      subtitle: '浏览 Redis 键并查看、修改它们的值。',
      setupSubtitle: '给连接起个名字，填好主机、端口和凭据。本页面可以查看并修改 Redis 数据。',
      formName: '名称',
      formNamePlaceholder: '例如：SIT 缓存',
      formHost: '主机',
      formPort: '端口',
      formUsername: '用户名（可选）',
      formPassword: '密码',
      formDb: '默认库编号',
      connect: '连接',
      connecting: '正在连接…',
      saveAndConnect: '保存并连接',
      cancel: '取消',
      test: '测试连接',
      testing: '正在测试…',
      testOk: '连接成功',
      formNote: '连接信息（含明文密码）保存在本机浏览器的本地存储中。',
      formShare: '允许 AI 工具使用此连接',
      formShareNote: '勾选后，本机会另存一份该连接给 agent 的 Redis 工具，让它可以读取和修改这个数据源；取消勾选后，下次打开页面时会删除这份副本。',
      formWritable: '允许 AI 工具写入此连接',
      formWritableNote: '默认关闭：redis_command 只能执行读取类命令。开启后 agent 可以执行 SET、HSET、DEL、EXPIRE 等会修改数据的命令，会立即生效。',
      formMissingHost: '请填写主机。',
      formInvalidPort: '请填写 1 到 65535 之间的端口。',
      formMissingDb: '默认库编号必须是非负整数。',
      edit: '编辑',
      connections: '连接列表',
      listSubtitle: '选择一个已保存的 Redis 连接进入，或新增一个连接。',
      addConnection: '新增连接',
      delete: '删除',
      deleteConfirm: '删除这个连接配置？',
      noConnections: '还没有保存过连接。',
      sharedTag: 'AI',
      databaseSwitchLabel: '逻辑库',
      keysLabel: '键',
      searchPlaceholder: '匹配模式，如 user:*',
      searchLabel: '匹配模式',
      searchAction: '搜索',
      keysLoading: '正在扫描键…',
      keysFailed: '键扫描失败。',
      keysEmpty: '没有匹配该模式的键。',
      loadMore: '加载更多',
      loading: '加载中…',
      newKey: '新建 Key',
      createKey: '键名',
      createField: '字段',
      createValue: '值',
      createMember: '成员',
      createScore: '分数',
      createButton: '创建',
      createCancel: '取消',
      createFailed: '创建 Key 失败。',
      refresh: '刷新',
      retry: '重试',
      keyEmptyTitle: '选择一个 Key',
      keyEmptyBody: '在左侧选择一个 Key，查看并修改它的值。',
      detailLoading: '正在读取 Key…',
      detailFailed: 'Key 读取失败。',
      keyGone: '这个 Key 已经不存在了。',
      keyErrorTitle: 'Redis 操作失败',
      keyTypeLabel: '类型',
      sizeLabel: '数量',
      deleteKey: '删除 Key',
      deleteKeyConfirm: '删除这个 Key？',
      ttlLabel: 'TTL',
      ttlPlaceholder: '秒',
      ttlSet: '设置 TTL',
      ttlPersist: '移除过期时间',
      ttlNone: '永不过期',
      ttlValue: '秒后过期',
      save: '保存',
      remove: '删除',
      add: '添加',
      field: '字段',
      value: '值',
      member: '成员',
      score: '分数',
      index: '序号',
      pushLeft: '左侧插入',
      pushRight: '右侧插入',
      truncatedNote: '只显示了值的一部分。',
      typeUnsupported: '该 Redis 类型暂不支持在页面编辑，可用 redis_command 操作。',
      streamReadOnly: 'Stream 条目在此只读；新增条目请用 redis_command（XADD）。',
      lengthLabel: '长度',
      errorAuth: '页面未通过本机 Harness 认证，请刷新页面后重试。',
      errorTitle: '请求失败',
    }

    /** One stylesheet, rendered inside the page tree so unmounting removes it. */
    const STYLES = `
.dbx-page {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary, #1f2328);
  background: var(--dsw-alias-bg-base, #ffffff);
  font-size: 14px;
  line-height: 1.6;
}
.dbx-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  flex: none;
  padding: 28px 32px 18px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25));
}
html[data-platform='darwin'] .dbx-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.dbx-head-text { min-width: 0; }
.dbx-head h1 { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.dbx-sub { margin: 4px 0 0; color: var(--dsw-alias-label-secondary, #57606a); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.dbx-actions { display: flex; flex: none; align-items: center; gap: 8px; }
.dbx-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.4));
  border-radius: 8px; background: transparent; color: inherit;
  font: inherit; font-size: 13px; line-height: 20px; white-space: nowrap; cursor: pointer;
}
@media (hover: hover) { .dbx-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)); } }
.dbx-btn:disabled { opacity: 0.55; cursor: default; }
.dbx-btn-primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary, #2f6fed);
  color: var(--dsw-alias-bg-base, #ffffff);
}
@media (hover: hover) { .dbx-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary, #2f6fed); filter: brightness(1.06); } }
.dbx-btn-danger { color: var(--dsw-alias-state-error-primary); }
.dbx-btn-small { height: 26px; padding: 0 8px; font-size: 12px; border-radius: 6px; }
.dbx-page :focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: 2px; }
.dbx-form-wrap { flex: 1; min-height: 0; overflow: auto; padding: 32px; display: flex; justify-content: center; align-items: flex-start; }
.dbx-form { display: flex; flex-direction: column; gap: 16px; width: 100%; max-width: 460px; }
.dbx-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dbx-field > label { color: var(--dsw-alias-label-secondary, #57606a); font-size: 13px; line-height: 20px; }
.dbx-inline { display: flex; gap: 12px; }
.dbx-inline > .dbx-field:first-child { flex: 1 1 auto; }
.dbx-inline > .dbx-field:last-child { flex: 0 0 128px; }
.dbx-input, .dbx-select, .dbx-textarea {
  box-sizing: border-box; width: 100%; padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.4));
  border-radius: 8px; background: transparent; color: inherit;
  font: inherit; font-size: 14px;
}
.dbx-input, .dbx-select { height: 34px; }
.dbx-select { background: var(--dsw-alias-bg-base, #ffffff); font-size: 13px; }
.dbx-input:focus, .dbx-select:focus, .dbx-textarea:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #2f6fed); }
.dbx-textarea {
  min-height: 200px; padding: 8px 10px; resize: vertical; line-height: 1.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace; font-size: 12.5px;
}
.dbx-input-small { width: 120px; height: 28px; font-size: 13px; }
.dbx-check { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 20px; cursor: pointer; }
.dbx-check > input { flex: none; margin: 3px 0 0; }
.dbx-note { margin: 0; color: var(--dsw-alias-label-secondary, #57606a); font-size: 12px; line-height: 18px; }
.dbx-ok { color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dbx-bad { color: var(--dsw-alias-state-error-primary, #c62828); }
.dbx-form-actions { display: flex; align-items: center; gap: 12px; padding-top: 4px; }
/* Home layout, identical to the SSH terminal: a 46px head bar with the add
 button at the top right, a full-width list, and one card per connection. */
.dbx-home { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; }
.dbx-home-head { display: flex; flex: 0 0 auto; align-items: center; justify-content: flex-end; height: 40px; padding: 0 16px; }
.dbx-home-head h2 { margin: 0; font-size: 15px; font-weight: 600; line-height: 22px; }
.dbx-home-head .dbx-spacer { flex: 1 1 auto; }
.dbx-home-sub { margin: 0; padding: 12px 16px 0; }
.dbx-conn-list { list-style: none; margin: 0; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; overflow: auto; flex: 1 1 auto; min-height: 0; }
.dbx-conn-item {
  display: flex; align-items: center; gap: 10px; padding: 9px 11px;
  border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1); cursor: pointer;
}
@media (hover: hover) { .dbx-conn-item:hover { border-color: var(--dsw-alias-border-selected); } }
.dbx-conn-main { flex: 1 1 auto; min-width: 0; }
.dbx-conn-name { font-size: 13px; line-height: 20px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.dbx-conn-sub { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.dbx-conn-item .dbx-btn { height: 30px; padding: 0 12px; font-size: 12.5px; }
.dbx-conn-tag {
  display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 999px;
  font-size: 11px; line-height: 16px; white-space: nowrap;
  background: var(--dsw-alias-state-business-tertiary); color: var(--dsw-alias-state-business-primary);
}
.dbx-alert {
  display: flex; flex-direction: column; gap: 4px;
  padding: 10px 14px; border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.1));
  color: var(--dsw-alias-state-error-primary, #c62828);
  font-size: 13px; line-height: 20px; overflow-wrap: anywhere;
}
.dbx-alert strong { font-weight: 500; }
.dbx-alert .dbx-btn { align-self: flex-start; margin-top: 4px; color: inherit; }
.dbx-body { display: flex; flex: 1; min-height: 0; }
.dbx-tables {
  display: flex; flex: 0 0 280px; flex-direction: column; min-width: 0; min-height: 0;
  border-right: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25));
}
.dbx-tables-head { display: flex; flex-direction: column; gap: 8px; padding: 16px 16px 12px; }
.dbx-tables-title { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: var(--dsw-alias-label-secondary, #57606a); font-size: 12px; line-height: 18px; }
.dbx-select-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.dbx-select-field > span { color: var(--dsw-alias-label-secondary, #57606a); font-size: 12px; line-height: 18px; }
.dbx-select-field .dbx-select { height: 30px; padding: 0 6px; }
.dbx-search-row { display: flex; gap: 6px; align-items: center; }
.dbx-search-row > .dbx-input { flex: 1; min-width: 0; height: 30px; font-size: 13px; }
.dbx-link {
  padding: 0; border: 0; background: transparent;
  color: var(--dsw-alias-brand-primary, #2f6fed);
  font: inherit; font-size: 12px; line-height: 18px; white-space: nowrap; cursor: pointer;
}
.dbx-link:disabled { color: var(--dsw-alias-label-secondary, #57606a); opacity: 0.55; cursor: default; }
.dbx-list { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 0 8px 16px; list-style: none; }
.dbx-row-button {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 7px 8px; border: 0; border-radius: 8px; background: transparent;
  color: inherit; font: inherit; font-size: 13px; line-height: 20px; text-align: left; cursor: pointer;
}
@media (hover: hover) { .dbx-row-button:hover { background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)); } }
.dbx-row-button[aria-current='true'] { background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)); font-weight: 500; }
.dbx-row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbx-tag {
  flex: none; padding: 0 6px; border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.16));
  color: var(--dsw-alias-label-secondary, #57606a);
  font-size: 11px; line-height: 18px; white-space: nowrap;
}
.dbx-detail { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.dbx-detail-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; flex: none; padding: 16px 24px 0; }
.dbx-detail-head h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; overflow-wrap: anywhere; }
.dbx-detail-meta { display: flex; flex-wrap: wrap; gap: 12px; padding: 6px 24px 0; color: var(--dsw-alias-label-secondary, #57606a); font-size: 12px; }
.dbx-key-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 24px 0; }
.dbx-key-label { color: var(--dsw-alias-label-secondary, #57606a); font-size: 12px; }
.dbx-scroll { flex: 1; min-height: 0; overflow: auto; padding: 14px 24px 32px; }
.dbx-grid { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 20px; }
.dbx-grid th, .dbx-grid td {
  padding: 6px 8px; text-align: left; vertical-align: middle;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25));
}
.dbx-grid th { color: var(--dsw-alias-label-secondary, #57606a); font-weight: 500; white-space: nowrap; }
.dbx-grid tr:last-child td { border-bottom: 0; }
.dbx-grid .dbx-input { height: 28px; font-size: 13px; }
.dbx-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace; font-size: 12.5px; overflow-wrap: anywhere; }
.dbx-empty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 48px 24px; text-align: center; color: var(--dsw-alias-label-secondary, #57606a); }
.dbx-empty h3 { margin: 0; color: var(--dsw-alias-label-primary, #1f2328); font-size: 14px; line-height: 22px; font-weight: 500; }
.dbx-empty p { margin: 0; max-width: 34em; font-size: 13px; line-height: 20px; }
.dbx-muted { margin: 0; color: var(--dsw-alias-label-secondary, #57606a); font-size: 13px; line-height: 20px; }
.dbx-pane-note { padding: 0 16px 16px; }
.dbx-row-form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.dbx-row-form > .dbx-input { flex: 1 1 120px; min-width: 80px; height: 28px; font-size: 13px; }
.dbx-create { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25)); border-radius: 8px; }
.dbx-create .dbx-input, .dbx-create .dbx-select { height: 28px; font-size: 13px; }
.dbx-actions { display: flex; gap: 6px; align-items: center; }
@media (max-width: 860px) {
  .dbx-tables { flex-basis: 230px; }
  .dbx-head { padding: 24px 20px 14px; }
  .dbx-scroll, .dbx-detail-head, .dbx-key-row { padding-left: 16px; padding-right: 16px; }
}
`

    /** Read a stored text or numeric field. */
    function textField(value) {
      if (typeof value === 'string') return value
      if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      return ''
    }

    /** Form values one new connection starts from. */
    function defaultProfile() {
      return { host: '127.0.0.1', port: '6379', username: '', password: '', db: '0', lastDatabase: '' }
    }

    /** Generate one stable id for a new saved connection. */
    function newId() {
      return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    }

    function newDraft() {
      return { id: null, ...defaultProfile(), name: '', share: true, writable: false }
    }

    /** Read one stored connection into a complete profile. */
    function normalizeProfile(value) {
      if (typeof value !== 'object' || value === null) return null
      const base = defaultProfile()
      return {
        id: typeof value.id === 'string' && value.id !== '' ? value.id : newId(),
        name: textField(value.name),
        share: value.share !== false,
        writable: value.writable === true,
        host: textField(value.host) || base.host,
        port: textField(value.port) || base.port,
        username: textField(value.username),
        password: textField(value.password),
        db: textField(value.db) || base.db,
        lastDatabase: textField(value.lastDatabase),
      }
    }

    function readStored() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw !== null) {
          const value = JSON.parse(raw)
          const connections = []
          if (Array.isArray(value.connections)) {
            for (const item of value.connections) {
              const profile = normalizeProfile(item)
              if (profile !== null) connections.push(profile)
            }
          }
          return { connections, lastId: typeof value.lastId === 'string' ? value.lastId : '' }
        }
      } catch {
        // A malformed record starts with an empty list.
      }
      return { connections: [], lastId: '' }
    }

    /**
     * The shared catalog sent to the Host with each request.
     *
     * `password` is included only while the page holds one (after the user
     * typed it, before a reload). An entry without it keeps the stored
     * password; `password: null` clears it. Omitting it on reload is what
     * stops the Host from mistaking "not in memory" for "removed".
     */
    function sharedCatalog(connections) {
      const entries = []
      for (const profile of connections) {
        if (profile.share !== true) continue
        const host = String(profile.host ?? '').trim()
        const port = Number(String(profile.port ?? '').trim())
        const db = Number(String(profile.db ?? '0').trim())
        if (host === '' || !Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(db) || db < 0) continue
        const entry = {
          id: profile.id,
          name: String(profile.name ?? ''),
          host,
          port,
          username: String(profile.username ?? ''),
          db,
          database: String(profile.lastDatabase === '' ? db : profile.lastDatabase),
          writable: profile.writable === true,
        }
        const password = String(profile.password ?? '')
        if (password !== '') entry.password = password
        entries.push(entry)
      }
      return entries
    }

    /** Send one operation to the Host half and unwrap its answer. */
    async function callHost(payload, signal) {
      const response = await fetch(API_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'same-origin',
        signal,
      })
      if (response.status === 401 || response.status === 403) {
        const error = new Error('unauthenticated')
        error.code = 'UNAUTHENTICATED'
        throw error
      }
      let data = null
      const text = await response.text()
      if (text.length > 0) {
        try {
          data = JSON.parse(text)
        } catch {
          data = null
        }
      }
      if (!response.ok) {
        throw new Error((data && data.error && data.error.message) || `HTTP ${response.status}`)
      }
      if (data === null || data.ok !== true) {
        throw new Error((data && data.error && data.error.message) || `HTTP ${response.status}`)
      }
      return data
    }

    /** Turn one failure into the sentence the page shows. */
    function describeFailure(error, t) {
      if (error && error.code === 'UNAUTHENTICATED') return t('errorAuth')
      if (error instanceof Error && error.message.length > 0) return error.message
      return String(error)
    }

    function asArray(value) {
      return Array.isArray(value) ? value : []
    }

    /** Sidebar glyph: a stacked Redis-style mark drawn in the inherited ink. */
    function RedisIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 18
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size,
        'aria-hidden': true, focusable: 'false',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'block' },
      },
      h('path', { d: 'M4 8c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z' }),
      h('path', { d: 'M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8' }),
      h('path', { d: 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }))
    }

    function Tag(props) {
      return h('span', { className: 'dbx-tag' }, props.children)
    }

    function Alert(props) {
      return h('div', { className: 'dbx-alert', role: 'alert' },
        h('strong', null, props.title),
        h('span', null, props.message),
        props.onRetry === undefined
          ? null
          : h('button', { type: 'button', className: 'dbx-btn', onClick: props.onRetry }, props.retryLabel))
    }

    function FormField(props) {
      return h('div', { className: 'dbx-field' },
        h('label', { htmlFor: props.id }, props.label),
        h('input', {
          id: props.id,
          className: 'dbx-input',
          type: props.type,
          value: props.value,
          disabled: props.disabled,
          placeholder: props.placeholder,
          spellCheck: false,
          autoComplete: props.autoComplete,
          inputMode: props.inputMode,
          onChange: (event) => { props.onChange(event.target.value) },
        }))
    }

    /** The connection form shown while no connection is established. */
    function ConnectionForm(props) {
      const { t, draft, busy, error, onChange, onSubmit, onCancel, testing, testResult, onTest } = props
      return h('div', { className: 'dbx-form-wrap' },
        h('form', { className: 'dbx-form', onSubmit: (event) => { onSubmit(event) } },
          h('p', { className: 'dbx-muted' }, t('setupSubtitle')),
          error === null ? null : h(Alert, { title: t('errorTitle'), message: error }),
          h(FormField, {
            id: 'rbx-name', label: t('formName'), type: 'text', value: draft.name,
            placeholder: t('formNamePlaceholder'), disabled: busy, autoComplete: 'off',
            onChange: (value) => { onChange('name', value) },
          }),
          h('div', { className: 'dbx-inline' },
            h(FormField, {
              id: 'rbx-host', label: t('formHost'), type: 'text', value: draft.host,
              disabled: busy, autoComplete: 'off', onChange: (value) => { onChange('host', value) },
            }),
            h(FormField, {
              id: 'rbx-port', label: t('formPort'), type: 'text', value: draft.port,
              disabled: busy, autoComplete: 'off', inputMode: 'numeric',
              onChange: (value) => { onChange('port', value) },
            })),
          h(FormField, {
            id: 'rbx-username', label: t('formUsername'), type: 'text', value: draft.username,
            disabled: busy, autoComplete: 'username', onChange: (value) => { onChange('username', value) },
          }),
          h(FormField, {
            id: 'rbx-password', label: t('formPassword'), type: 'password', value: draft.password,
            disabled: busy, autoComplete: 'current-password', onChange: (value) => { onChange('password', value) },
          }),
          h(FormField, {
            id: 'rbx-db', label: t('formDb'), type: 'text', value: draft.db,
            disabled: busy, autoComplete: 'off', inputMode: 'numeric', onChange: (value) => { onChange('db', value) },
          }),
          h('label', { className: 'dbx-check' },
            h('input', {
              type: 'checkbox',
              checked: draft.share !== false,
              disabled: busy,
              onChange: (event) => { onChange('share', event.target.checked) },
            }),
            h('span', null, t('formShare'))),
          h('p', { className: 'dbx-note' }, t('formShareNote')),
          h('label', { className: 'dbx-check' },
            h('input', {
              type: 'checkbox',
              checked: draft.writable === true,
              disabled: busy || draft.share === false,
              onChange: (event) => { onChange('writable', event.target.checked) },
            }),
            h('span', null, t('formWritable'))),
          h('p', { className: 'dbx-note' }, t('formWritableNote')),
          h('p', { className: 'dbx-note' }, t('formNote')),
          testResult === null
            ? null
            : h('p', { className: `dbx-note ${testResult.ok ? 'dbx-ok' : 'dbx-bad'}` }, testResult.text),
          h('div', { className: 'dbx-form-actions' },
            h('button', {
              type: 'button',
              className: 'dbx-btn',
              disabled: busy || testing,
              onClick: () => { void onTest() },
            }, testing ? t('testing') : t('test')),
            h('button', {
              type: 'submit',
              className: 'dbx-btn dbx-btn-primary',
              disabled: busy || testing,
            }, busy ? t('connecting') : t('saveAndConnect')),
            h('button', {
              type: 'button',
              className: 'dbx-btn',
              disabled: busy || testing,
              onClick: onCancel,
            }, t('cancel')))))
    }

    /** Inline form that creates a new key in the selected logical database. */
    function CreateKeyForm(props) {
      const { t, onCreate, onCancel, error } = props
      const [name, setName] = React.useState('')
      const [type, setType] = React.useState('string')
      const [field, setField] = React.useState('')
      const [value, setValue] = React.useState('')
      const [member, setMember] = React.useState('')
      const [score, setScore] = React.useState('0')
      const submit = (event) => {
        if (event !== undefined) event.preventDefault()
        if (name.trim() === '') return
        const spec = { key: name.trim(), type }
        if (type === 'hash') { spec.field = field; spec.value = value }
        else if (type === 'zset') { spec.member = member; spec.score = Number(score) }
        else if (type === 'set') { spec.member = member }
        else { spec.value = value }
        void onCreate(spec)
      }
      return h('form', { className: 'dbx-create', onSubmit: submit },
        error === null ? null : h(Alert, { title: t('createFailed'), message: error }),
        h('input', { className: 'dbx-input', placeholder: t('createKey'), value: name, 'aria-label': t('createKey'), onChange: (event) => { setName(event.target.value) } }),
        h('select', { className: 'dbx-select', value: type, 'aria-label': t('keyTypeLabel'), onChange: (event) => { setType(event.target.value) } },
          ['string', 'hash', 'list', 'set', 'zset'].map((item) => h('option', { key: item, value: item }, item))),
        type === 'hash'
          ? h(React.Fragment, null,
            h('input', { className: 'dbx-input', placeholder: t('createField'), value: field, onChange: (event) => { setField(event.target.value) } }),
            h('input', { className: 'dbx-input', placeholder: t('createValue'), value: value, onChange: (event) => { setValue(event.target.value) } }))
          : type === 'zset'
            ? h(React.Fragment, null,
              h('input', { className: 'dbx-input', placeholder: t('createMember'), value: member, onChange: (event) => { setMember(event.target.value) } }),
              h('input', { className: 'dbx-input', placeholder: t('createScore'), value: score, onChange: (event) => { setScore(event.target.value) } }))
            : type === 'set'
              ? h('input', { className: 'dbx-input', placeholder: t('createMember'), value: member, onChange: (event) => { setMember(event.target.value) } })
              : h('input', { className: 'dbx-input', placeholder: t('createValue'), value: value, onChange: (event) => { setValue(event.target.value) } }),
        h('div', { className: 'dbx-actions' },
          h('button', { type: 'submit', className: 'dbx-btn dbx-btn-small dbx-btn-primary' }, t('createButton')),
          h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: onCancel }, t('createCancel'))))
    }

    /**
     * The value editor of the selected key. Remounted content resets drafts when
     * the key detail is reloaded after a mutation.
     */
    function KeyPanel(props) {
      const { t, detail, onMutate } = props
      const [edits, setEdits] = React.useState({})
      const [ttlInput, setTtlInput] = React.useState('')
      const [newField, setNewField] = React.useState('')
      const [newFieldValue, setNewFieldValue] = React.useState('')
      const [newMember, setNewMember] = React.useState('')
      const [newScore, setNewScore] = React.useState('0')
      const [newItem, setNewItem] = React.useState('')

      React.useEffect(() => {
        setEdits({})
        setTtlInput('')
        setNewField('')
        setNewFieldValue('')
        setNewMember('')
        setNewScore('0')
        setNewItem('')
      }, [detail])

      const type = detail.type
      const value = detail.value !== null && typeof detail.value === 'object' ? detail.value : {}
      const setEdit = (id, text) => setEdits((current) => ({ ...current, [id]: text }))
      const editOf = (id, fallback) => (edits[id] !== undefined ? edits[id] : fallback)
      const ttlSeconds = detail.ttlMs > 0 ? Math.round(detail.ttlMs / 1000) : null
      const ttlText = detail.ttlMs < 0 ? t('ttlNone') : `${ttlSeconds} ${t('ttlValue')}`

      const headerRow = h('div', { className: 'dbx-key-row' },
        h('span', { className: 'dbx-key-label' }, t('ttlLabel')),
        h('span', null, ttlText),
        h('input', {
          className: 'dbx-input dbx-input-small', type: 'text', inputMode: 'numeric',
          placeholder: t('ttlPlaceholder'), value: ttlInput,
          'aria-label': t('ttlPlaceholder'),
          onChange: (event) => { setTtlInput(event.target.value) },
        }),
        h('button', {
          type: 'button', className: 'dbx-btn dbx-btn-small',
          disabled: ttlInput.trim() === '',
          onClick: () => { void onMutate('expire', { ttlSeconds: Number(ttlInput.trim()) }) },
        }, t('ttlSet')),
        detail.ttlMs >= 0
          ? h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('persist', {}) } }, t('ttlPersist'))
          : null)

      const truncated = value.truncated === true ? h('p', { className: 'dbx-muted' }, t('truncatedNote')) : null

      if (type === 'string') {
        const text = editOf('text', typeof value.text === 'string' ? value.text : '')
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            h('textarea', { className: 'dbx-textarea', value: text, spellCheck: false, onChange: (event) => { setEdit('text', event.target.value) } }),
            value.truncated === true ? truncated : null,
            value.length !== undefined ? h('p', { className: 'dbx-muted' }, `${t('lengthLabel')}: ${value.length}`) : null,
            h('div', { className: 'dbx-form-actions' },
              h('button', {
                type: 'button', className: 'dbx-btn dbx-btn-primary',
                disabled: value.truncated === true,
                onClick: () => { void onMutate('setString', { value: text }) },
              }, t('save')))))
      }

      if (type === 'hash') {
        const items = asArray(value.items)
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            truncated,
            h('table', { className: 'dbx-grid' },
              h('thead', null, h('tr', null, h('th', null, t('field')), h('th', null, t('value')), h('th', null, ''))),
              h('tbody', null, items.map((row) => h('tr', { key: row.field },
                h('td', null, h('span', { className: 'dbx-mono' }, row.field)),
                h('td', null, h('input', { className: 'dbx-input', value: editOf(`f:${row.field}`, row.value), onChange: (event) => { setEdit(`f:${row.field}`, event.target.value) } })),
                h('td', null, h('div', { className: 'dbx-actions' },
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('hashSet', { field: row.field, value: editOf(`f:${row.field}`, row.value) }) } }, t('save')),
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('hashDel', { field: row.field }) } }, t('remove')))))))),
            h('div', { className: 'dbx-row-form' },
              h('input', { className: 'dbx-input', placeholder: t('createField'), value: newField, onChange: (event) => { setNewField(event.target.value) } }),
              h('input', { className: 'dbx-input', placeholder: t('createValue'), value: newFieldValue, onChange: (event) => { setNewFieldValue(event.target.value) } }),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', disabled: newField.trim() === '', onClick: () => { void onMutate('hashSet', { field: newField, value: newFieldValue }) } }, t('add')))))
      }

      if (type === 'list') {
        const items = asArray(value.items)
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            truncated,
            h('table', { className: 'dbx-grid' },
              h('thead', null, h('tr', null, h('th', null, t('index')), h('th', null, t('value')), h('th', null, ''))),
              h('tbody', null, items.map((item, index) => h('tr', { key: index },
                h('td', null, h('span', { className: 'dbx-mono' }, String(index))),
                h('td', null, h('input', { className: 'dbx-input', value: editOf(`i:${index}`, item), onChange: (event) => { setEdit(`i:${index}`, event.target.value) } })),
                h('td', null, h('div', { className: 'dbx-actions' },
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('listSet', { index, value: editOf(`i:${index}`, item) }) } }, t('save')),
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('listRemove', { index }) } }, t('remove')))))))),
            h('div', { className: 'dbx-row-form' },
              h('input', { className: 'dbx-input', placeholder: t('value'), value: newItem, onChange: (event) => { setNewItem(event.target.value) } }),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('listPush', { value: newItem, side: 'left' }) } }, t('pushLeft')),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('listPush', { value: newItem, side: 'right' }) } }, t('pushRight')))))
      }

      if (type === 'set') {
        const items = asArray(value.items)
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            truncated,
            h('table', { className: 'dbx-grid' },
              h('thead', null, h('tr', null, h('th', null, t('member')), h('th', null, ''))),
              h('tbody', null, items.map((member) => h('tr', { key: member },
                h('td', null, h('span', { className: 'dbx-mono' }, member)),
                h('td', null, h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('setRemove', { member }) } }, t('remove'))))))),
            h('div', { className: 'dbx-row-form' },
              h('input', { className: 'dbx-input', placeholder: t('createMember'), value: newMember, onChange: (event) => { setNewMember(event.target.value) } }),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', disabled: newMember === '', onClick: () => { void onMutate('setAdd', { member: newMember }) } }, t('add')))))
      }

      if (type === 'zset') {
        const items = asArray(value.items)
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            truncated,
            h('table', { className: 'dbx-grid' },
              h('thead', null, h('tr', null, h('th', null, t('member')), h('th', null, t('score')), h('th', null, ''))),
              h('tbody', null, items.map((row) => h('tr', { key: row.member },
                h('td', null, h('span', { className: 'dbx-mono' }, row.member)),
                h('td', null, h('input', { className: 'dbx-input', value: editOf(`z:${row.member}`, String(row.score)), onChange: (event) => { setEdit(`z:${row.member}`, event.target.value) } })),
                h('td', null, h('div', { className: 'dbx-actions' },
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('zsetAdd', { member: row.member, score: Number(editOf(`z:${row.member}`, String(row.score))) }) } }, t('save')),
                  h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', onClick: () => { void onMutate('zsetRemove', { member: row.member }) } }, t('remove')))))))),
            h('div', { className: 'dbx-row-form' },
              h('input', { className: 'dbx-input', placeholder: t('createMember'), value: newMember, onChange: (event) => { setNewMember(event.target.value) } }),
              h('input', { className: 'dbx-input dbx-input-small', placeholder: t('createScore'), value: newScore, onChange: (event) => { setNewScore(event.target.value) } }),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-small', disabled: newMember === '', onClick: () => { void onMutate('zsetAdd', { member: newMember, score: Number(newScore) }) } }, t('add')))))
      }

      if (type === 'stream') {
        const items = asArray(value.items)
        const rows = items.map((entry) => {
          const text = asArray(entry.fields).map((pair) => `${pair[0]}=${pair[1]}`).join('  ')
          return h('tr', { key: entry.id },
            h('td', null, h('span', { className: 'dbx-mono' }, entry.id)),
            h('td', null, h('span', { className: 'dbx-mono' }, text)))
        })
        return h('div', null,
          headerRow,
          h('div', { className: 'dbx-scroll' },
            h('p', { className: 'dbx-muted' }, t('streamReadOnly')),
            truncated,
            h('table', { className: 'dbx-grid' },
              h('thead', null, h('tr', null, h('th', null, 'ID'), h('th', null, t('field')))),
              h('tbody', null, rows))))
      }

      return h('div', null,
        headerRow,
        h('div', { className: 'dbx-scroll' }, h('p', { className: 'dbx-muted' }, t('typeUnsupported'))))
    }

    /**
     * The Redis browser page: connection list, key list and key value editor.
     */
    function StructurePage(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const onMountChange = props.onMountChange
      const [saved, setSaved] = React.useState(() => readStored())
      const savedRef = React.useRef(saved)
      savedRef.current = saved
      const [screen, setScreen] = React.useState(saved.connections.length === 0 ? 'form' : 'list')
      const [draft, setDraft] = React.useState(() => (saved.connections.length === 0 ? newDraft() : null))
      const [listError, setListError] = React.useState(null)
      const [session, setSession] = React.useState(null)
      const [connecting, setConnecting] = React.useState(false)
      const [connectError, setConnectError] = React.useState(null)
      const [testing, setTesting] = React.useState(false)
      const [testResult, setTestResult] = React.useState(null)
      const [databases, setDatabases] = React.useState(null)
      const [databasesState, setDatabasesState] = React.useState('idle')
      const [databasesError, setDatabasesError] = React.useState(null)
      const [database, setDatabase] = React.useState('')
      const [patternInput, setPatternInput] = React.useState('')
      const [pattern, setPattern] = React.useState('')
      const [keys, setKeys] = React.useState(null)
      const [keysState, setKeysState] = React.useState('idle')
      const [keysError, setKeysError] = React.useState(null)
      const [scanCursor, setScanCursor] = React.useState('0')
      const [loadingMore, setLoadingMore] = React.useState(false)
      const [selected, setSelected] = React.useState(null)
      const [detail, setDetail] = React.useState(null)
      const [detailState, setDetailState] = React.useState('idle')
      const [detailError, setDetailError] = React.useState(null)
      const [actionError, setActionError] = React.useState(null)
      const [creating, setCreating] = React.useState(false)
      const [createError, setCreateError] = React.useState(null)
      const patternRef = React.useRef(pattern)
      patternRef.current = pattern
      const listAbort = React.useRef(null)
      const detailAbort = React.useRef(null)
      const detailRequest = React.useRef(0)

      React.useEffect(() => {
        try {
          // Passwords stay in memory and in the Host's credential store; the
          // browser's local storage keeps only the non-secret profile fields.
          const persisted = {
            ...saved,
            connections: saved.connections.map((profile) => ({ ...profile, password: '' })),
          }
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted))
        } catch {
          // A full or blocked local storage must not break the page.
        }
      }, [saved])

      // Push the current shared set to the Host whenever it changes, so a
      // deleted or unshared connection stops being visible to the tools at once.
      React.useEffect(() => {
        void callHost({ action: 'catalog', catalog: sharedCatalog(saved.connections) }).catch(() => {})
      }, [saved])

      React.useEffect(() => {
        if (typeof onMountChange === 'function') onMountChange(1)
        return () => {
          if (typeof onMountChange === 'function') onMountChange(-1)
          if (listAbort.current !== null) listAbort.current.abort()
          if (detailAbort.current !== null) detailAbort.current.abort()
        }
      }, [onMountChange])

      const changeDraft = React.useCallback((key, value) => {
        setDraft((current) => (current === null ? current : { ...current, [key]: value }))
        setConnectError(null)
        setTestResult(null)
      }, [])

      const rememberDatabase = React.useCallback((id, name) => {
        const previous = savedRef.current
        const nextSaved = {
          ...previous,
          lastId: id,
          connections: previous.connections.map((profile) => (profile.id === id ? { ...profile, lastDatabase: name } : profile)),
        }
        savedRef.current = nextSaved
        setSaved(nextSaved)
      }, [])

      /** Send one operation with the page's current shared catalog. */
      const post = React.useCallback(
        (payload, signal) => callHost({ ...payload, catalog: sharedCatalog(savedRef.current.connections) }, signal),
        [],
      )

      /** Validate one profile; returns the connection object or an error sentence. */
      const buildConnection = React.useCallback((profile) => {
        const host = String(profile.host ?? '').trim()
        const port = Number(String(profile.port ?? '').trim())
        const db = Number(String(profile.db ?? '').trim())
        if (host === '') return { error: t('formMissingHost') }
        if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: t('formInvalidPort') }
        if (!Number.isInteger(db) || db < 0) return { error: t('formMissingDb') }
        return {
          connection: {
            id: typeof profile.id === 'string' ? profile.id : '',
            host, port,
            username: String(profile.username ?? '').trim(),
            password: String(profile.password ?? ''),
            db,
          },
        }
      }, [t])

      /** Scan one page of keys for a logical database. */
      const scanKeysPage = React.useCallback(async (target, databaseName, patternValue, cursorValue, append) => {
        if (target === null) return
        if (listAbort.current !== null) listAbort.current.abort()
        const controller = new AbortController()
        listAbort.current = controller
        if (append) setLoadingMore(true)
        else {
          setKeysState('loading')
          setKeys(null)
          setScanCursor('0')
        }
        setKeysError(null)
        try {
          const payload = await post({
            action: 'scan', connection: target, database: databaseName,
            pattern: patternValue, cursor: cursorValue, count: 200,
          }, controller.signal)
          if (controller.signal.aborted) return
          const items = asArray(payload.keys)
          setKeys((current) => (append && Array.isArray(current) ? [...current, ...items] : items))
          setScanCursor(String(payload.cursor ?? '0'))
          setKeysState('ready')
        } catch (error) {
          if (controller.signal.aborted) return
          setKeysState('error')
          setKeysError(describeFailure(error, t))
        } finally {
          if (append) setLoadingMore(false)
        }
      }, [post, t])

      /** Switch to a logical database and load its first page of keys. */
      const loadDatabase = React.useCallback(async (target, databaseName) => {
        if (target === null) return
        setDatabase(databaseName)
        rememberDatabase(target.id, databaseName)
        setSelected(null)
        setDetail(null)
        setDetailState('idle')
        setDetailError(null)
        setActionError(null)
        setCreating(false)
        setCreateError(null)
        await scanKeysPage(target, databaseName, patternRef.current, '0', false)
      }, [rememberDatabase, scanKeysPage])

      /** Open one shared profile. */
      const connectProfile = React.useCallback(async (profile, fail) => {
        setListError(null)
        setConnectError(null)
        setTestResult(null)
        const built = buildConnection(profile)
        if (built.error !== undefined) { fail(built.error); return }
        const next = { ...built.connection, displayName: profile.name || '' }
        if (listAbort.current !== null) listAbort.current.abort()
        if (detailAbort.current !== null) detailAbort.current.abort()
        setConnecting(true)
        setDatabases(null)
        setDatabasesState('loading')
        setDatabasesError(null)
        setDatabase('')
        setKeys(null)
        setKeysState('idle')
        setKeysError(null)
        setSelected(null)
        setDetail(null)
        setDetailState('idle')
        setDetailError(null)
        setActionError(null)
        try {
          const payload = await post({ action: 'databases', connection: next })
          const list = asArray(payload.databases)
          setDatabases(list)
          setDatabasesState('ready')
          setSession(next)
          const remembered = profile.lastDatabase !== '' ? profile.lastDatabase : String(next.db)
          const preferred = list.find((entry) => entry.name === remembered)
            ?? list.find((entry) => entry.name === String(next.db))
          const first = preferred !== undefined ? preferred : list[0]
          if (first !== undefined) await loadDatabase(next, first.name)
          else {
            setKeys([])
            setKeysState('ready')
          }
        } catch (error) {
          const message = describeFailure(error, t)
          setDatabasesState('error')
          setDatabasesError(message)
          fail(message)
        } finally {
          setConnecting(false)
        }
      }, [buildConnection, loadDatabase, post, t])

      /** Save the draft (new or edited) and connect it. */
      const submitForm = React.useCallback(async (event) => {
        if (event !== undefined) event.preventDefault()
        setConnectError(null)
        setTestResult(null)
        if (draft === null) return
        const built = buildConnection(draft)
        if (built.error !== undefined) { setConnectError(built.error); return }
        const id = draft.id === null ? newId() : draft.id
        const name = String(draft.name ?? '').trim() || `Redis ${built.connection.host}:${built.connection.port}`
        const profile = { ...draft, id, name }
        const previous = savedRef.current
        const exists = previous.connections.some((item) => item.id === id)
        const nextSaved = {
          ...previous,
          lastId: id,
          connections: exists
            ? previous.connections.map((item) => (item.id === id ? profile : item))
            : [...previous.connections, profile],
        }
        savedRef.current = nextSaved
        setSaved(nextSaved)
        setDraft(null)
        setScreen('list')
        await connectProfile(profile, setListError)
      }, [buildConnection, connectProfile, draft, t])

      const startNew = React.useCallback(() => {
        setDraft(newDraft())
        setConnectError(null)
        setTestResult(null)
        setScreen('form')
      }, [])

      const startEdit = React.useCallback((profile) => {
        setDraft({ ...profile })
        setConnectError(null)
        setTestResult(null)
        setScreen('form')
      }, [])

      const cancelForm = React.useCallback(() => {
        setConnectError(null)
        setTestResult(null)
        if (savedRef.current.connections.length === 0) {
          setDraft(newDraft())
          return
        }
        setDraft(null)
        setScreen('list')
      }, [])

      const removeProfile = React.useCallback((id) => {
        if (!window.confirm(t('deleteConfirm'))) return
        const previous = savedRef.current
        const nextSaved = { ...previous, connections: previous.connections.filter((item) => item.id !== id) }
        savedRef.current = nextSaved
        setSaved(nextSaved)
        setListError(null)
      }, [t])

      /** Probe the draft's Redis without leaving the form. */
      const testConnection = React.useCallback(async () => {
        setConnectError(null)
        setTestResult(null)
        if (draft === null) return
        const built = buildConnection(draft)
        if (built.error !== undefined) { setConnectError(built.error); return }
        setTesting(true)
        try {
          const payload = await post({ action: 'ping', connection: built.connection })
          const server = payload.server !== null && typeof payload.server === 'object' ? payload.server : {}
          const details = [server.version, server.user].filter((part) => typeof part === 'string' && part !== '')
          setTestResult({ ok: true, text: details.length === 0 ? t('testOk') : `${t('testOk')} · ${details.join(' · ')}` })
        } catch (error) {
          setTestResult({ ok: false, text: describeFailure(error, t) })
        } finally {
          setTesting(false)
        }
      }, [buildConnection, draft, post, t])

      const switchDatabase = React.useCallback((name) => {
        if (session === null || name === database) return
        void loadDatabase(session, name)
      }, [database, loadDatabase, session])

      const reloadKeys = React.useCallback(() => {
        if (session === null || database === '') return
        void scanKeysPage(session, database, pattern, '0', false)
      }, [database, pattern, scanKeysPage, session])

      const applyPattern = React.useCallback(() => {
        const next = patternInput.trim()
        setPattern(next)
        if (session !== null && database !== '') void scanKeysPage(session, database, next, '0', false)
      }, [database, patternInput, scanKeysPage, session])

      /** Read one key's detail. */
      const openKey = React.useCallback(async (name) => {
        if (session === null) return
        if (detailAbort.current !== null) detailAbort.current.abort()
        const controller = new AbortController()
        detailAbort.current = controller
        const request = detailRequest.current + 1
        detailRequest.current = request
        setSelected(name)
        setDetail(null)
        setDetailState('loading')
        setDetailError(null)
        setActionError(null)
        try {
          const payload = await post({ action: 'get', connection: session, database, key: name }, controller.signal)
          if (controller.signal.aborted || detailRequest.current !== request) return
          setDetail({
            key: payload.key,
            exists: payload.exists,
            type: payload.type,
            ttlMs: payload.ttlMs,
            size: payload.size,
            value: payload.value,
          })
          setDetailState('ready')
        } catch (error) {
          if (controller.signal.aborted || detailRequest.current !== request) return
          setDetailState('error')
          setDetailError(describeFailure(error, t))
        }
      }, [database, post, session, t])

      /** Run one data mutation on the selected key, then re-read it. */
      const mutate = React.useCallback(async (action, payload) => {
        if (session === null || selected === null) return
        setActionError(null)
        try {
          await post({ action, connection: session, database, key: selected, ...payload })
          await openKey(selected)
        } catch (error) {
          setActionError(describeFailure(error, t))
        }
      }, [database, openKey, post, selected, session, t])

      const deleteCurrentKey = React.useCallback(async () => {
        if (session === null || selected === null) return
        if (!window.confirm(t('deleteKeyConfirm'))) return
        setActionError(null)
        try {
          await post({ action: 'del', connection: session, database, key: selected })
          setSelected(null)
          setDetail(null)
          setDetailState('idle')
          setDetailError(null)
          await scanKeysPage(session, database, pattern, '0', false)
        } catch (error) {
          setActionError(describeFailure(error, t))
        }
      }, [database, pattern, scanKeysPage, selected, session, t])

      /** Create a new key in the current logical database. */
      const createKey = React.useCallback(async (spec) => {
        if (session === null) return
        setCreateError(null)
        try {
          await post({ action: 'create', connection: session, database, ...spec })
          setCreating(false)
          await scanKeysPage(session, database, pattern, '0', false)
          await openKey(spec.key)
        } catch (error) {
          setCreateError(describeFailure(error, t))
        }
      }, [database, openKey, pattern, post, scanKeysPage, session])

      const switchConnection = React.useCallback(() => {
        if (listAbort.current !== null) listAbort.current.abort()
        if (detailAbort.current !== null) detailAbort.current.abort()
        setSession(null)
        setDatabases(null)
        setDatabasesState('idle')
        setDatabasesError(null)
        setDatabase('')
        setKeys(null)
        setKeysState('idle')
        setKeysError(null)
        setScanCursor('0')
        setSelected(null)
        setDetail(null)
        setDetailState('idle')
        setDetailError(null)
        setActionError(null)
        setConnectError(null)
        setTestResult(null)
        setListError(null)
        setCreating(false)
        setCreateError(null)
        if (savedRef.current.connections.length === 0) {
          setDraft(newDraft())
          setScreen('form')
        } else {
          setDraft(null)
          setScreen('list')
        }
      }, [])

      const connected = session !== null
      const summary = connected
        ? `${session.displayName === '' ? '' : `${session.displayName} · `}Redis · ${session.host}:${session.port} · db ${database}`
        : t('subtitle')

      const keysPane = h('aside', { className: 'dbx-tables', 'aria-label': t('keysLabel') },
        h('div', { className: 'dbx-tables-head' },
          h('div', { className: 'dbx-select-field' },
            h('span', null, t('databaseSwitchLabel')),
            h('select', {
              className: 'dbx-select',
              value: database,
              'aria-label': t('databaseSwitchLabel'),
              disabled: databasesState === 'loading' || asArray(databases).length === 0,
              onChange: (event) => { switchDatabase(event.target.value) },
            }, asArray(databases).map((entry) => h('option', { key: entry.name, value: entry.name }, entry.name)))),
          h('div', { className: 'dbx-tables-title' },
            h('span', null, t('keysLabel')),
            h('span', null, Array.isArray(keys) ? `${keys.length}${scanCursor !== '0' ? '+' : ''}` : ''),
            h('button', { type: 'button', className: 'dbx-link', disabled: keysState === 'loading', onClick: reloadKeys }, t('refresh'))),
          h('div', { className: 'dbx-search-row' },
            h('input', {
              className: 'dbx-input', type: 'search', value: patternInput,
              placeholder: t('searchPlaceholder'), 'aria-label': t('searchLabel'),
              onChange: (event) => { setPatternInput(event.target.value) },
              onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); applyPattern() } },
            }),
            h('button', { type: 'button', className: 'dbx-link', onClick: applyPattern }, t('searchAction'))),
          creating
            ? h(CreateKeyForm, {
              t,
              error: createError,
              onCreate: createKey,
              onCancel: () => { setCreating(false); setCreateError(null) },
            })
            : h('div', { className: 'dbx-tables-title' },
              h('span', null, ''),
              h('button', { type: 'button', className: 'dbx-link', onClick: () => { setCreating(true); setCreateError(null) } }, `+ ${t('newKey')}`))),
        h('ul', { className: 'dbx-list' }, asArray(keys).map((entry) => h('li', { key: entry.key },
          h('button', {
            type: 'button',
            className: 'dbx-row-button',
            'aria-current': selected === entry.key ? 'true' : 'false',
            title: entry.key,
            onClick: () => { void openKey(entry.key) },
          },
          h('span', { className: 'dbx-row-name' }, entry.key),
          h(Tag, null, entry.type))))),
        keysState === 'loading' && !Array.isArray(keys)
          ? h('p', { className: 'dbx-muted dbx-pane-note' }, t('keysLoading'))
          : null,
        keysState === 'error'
          ? h('div', { className: 'dbx-pane-note' },
            h(Alert, { title: t('keysFailed'), message: keysError, retryLabel: t('retry'), onRetry: reloadKeys }))
          : null,
        keysState === 'ready' && asArray(keys).length === 0
          ? h('p', { className: 'dbx-muted dbx-pane-note' }, t('keysEmpty'))
          : null,
        Array.isArray(keys) && scanCursor !== '0'
          ? h('div', { className: 'dbx-pane-note' },
            h('button', {
              type: 'button', className: 'dbx-link', disabled: loadingMore,
              onClick: () => { void scanKeysPage(session, database, pattern, scanCursor, true) },
            }, loadingMore ? t('loading') : t('loadMore')))
          : null,
        databasesState === 'error'
          ? h('div', { className: 'dbx-pane-note' },
            h(Alert, {
              title: t('errorTitle'), message: databasesError, retryLabel: t('retry'),
              onRetry: () => { if (session !== null) void connectProfile(savedRef.current.connections.find((item) => item.id === session.id) ?? { ...session, name: session.displayName }, setListError) },
            }))
          : null)

      const detailPane = h('section', { className: 'dbx-detail' },
        selected === null
          ? h('div', { className: 'dbx-empty' },
            h('h3', null, t('keyEmptyTitle')),
            h('p', null, t('keyEmptyBody')))
          : h(React.Fragment, null,
            h('div', { className: 'dbx-detail-head' },
              h('h2', null, selected),
              detail !== null ? h(Tag, null, detail.type) : null,
              h('span', { className: 'dbx-actions' },
                h('button', { type: 'button', className: 'dbx-btn', disabled: detailState === 'loading', onClick: () => { void openKey(selected) } }, t('refresh')),
                h('button', { type: 'button', className: 'dbx-btn', onClick: () => { void deleteCurrentKey() } }, t('deleteKey')))),
            detail !== null
              ? h('div', { className: 'dbx-detail-meta' },
                h('span', null, `${t('keyTypeLabel')}: ${detail.type}`),
                h('span', null, `${t('sizeLabel')}: ${detail.size}`))
              : null,
            actionError !== null
              ? h('div', { className: 'dbx-key-row' }, h(Alert, { title: t('keyErrorTitle'), message: actionError }))
              : null,
            detailState === 'loading'
              ? h('div', { className: 'dbx-scroll' }, h('p', { className: 'dbx-muted' }, t('detailLoading')))
              : null,
            detailState === 'error'
              ? h('div', { className: 'dbx-scroll' },
                h(Alert, { title: t('detailFailed'), message: detailError, retryLabel: t('retry'), onRetry: () => { void openKey(selected) } }))
              : null,
            detailState === 'ready' && detail !== null && detail.exists === false
              ? h('div', { className: 'dbx-scroll' }, h('p', { className: 'dbx-muted' }, t('keyGone')))
              : null,
            detailState === 'ready' && detail !== null && detail.exists !== false
              ? h(KeyPanel, { t, detail, onMutate: mutate })
              : null))

      const connectionsScreen = h('div', { className: 'dbx-home' },
        // The panel already draws its own title and subtitle above this, so the
        // head bar here only carries the add button at the top right.
        h('div', { className: 'dbx-home-head' },
          h('button', { type: 'button', className: 'dbx-btn dbx-btn-primary', disabled: connecting, onClick: startNew }, t('addConnection'))),
        h('div', null,
          h('p', { className: 'dbx-muted dbx-home-sub' }, t('listSubtitle')),
          listError === null ? null : h(Alert, { title: t('errorTitle'), message: listError }),
          saved.connections.length === 0
            ? h('p', { className: 'dbx-muted' }, t('noConnections'))
            : h('ul', { className: 'dbx-conn-list' }, saved.connections.map((profile) => h('li', {
              key: profile.id,
              className: 'dbx-conn-item',
              onClick: () => { if (!connecting) void connectProfile(profile, setListError) },
            },
              h('div', { className: 'dbx-conn-main' },
                h('div', { className: 'dbx-conn-name' }, profile.name || `Redis ${profile.host}:${profile.port}`),
                h('div', { className: 'dbx-conn-sub' },
                  `Redis · ${profile.host}:${profile.port} · db ${profile.lastDatabase === '' ? profile.db : profile.lastDatabase}`)),
              profile.share !== false ? h('span', { className: 'dbx-conn-tag', title: t('sharedTag') }, 'AI') : null,
              h('button', { type: 'button', className: 'dbx-btn', disabled: connecting, onClick: (e) => { e.stopPropagation(); startEdit(profile) } }, t('edit')),
              h('button', { type: 'button', className: 'dbx-btn dbx-btn-danger', disabled: connecting, onClick: (e) => { e.stopPropagation(); removeProfile(profile.id) } }, t('delete'))))),
          ))

      return h('section', { className: 'dbx-page', 'aria-label': t('title') },
        h('style', null, STYLES),
        h('header', { className: 'dbx-head' },
          h('div', { className: 'dbx-head-text' },
            h('h1', null, t('title')),
            h('p', { className: 'dbx-sub' }, summary)),
          h('div', { className: 'dbx-actions' },
            connected
              ? h('button', {
                type: 'button',
                className: 'dbx-btn',
                disabled: keysState === 'loading' || database === '',
                onClick: reloadKeys,
              }, t('refresh'))
              : null,
            connected
              ? h('button', { type: 'button', className: 'dbx-btn', onClick: switchConnection }, t('connections'))
              : null)),
        connected
          ? h('div', { className: 'dbx-body' }, keysPane, detailPane)
          : screen === 'form' && draft !== null
            ? h(ConnectionForm, {
              t,
              draft,
              busy: connecting,
              error: connectError,
              onChange: changeDraft,
              onSubmit: submitForm,
              onCancel: cancelForm,
              testing,
              testResult,
              onTest: testConnection,
            })
            : connectionsScreen)
    }

    return {
      inject: ['slots', 'locale'],
      /**
       * Register this plugin's dictionaries, its sidebar entry and the page it opens.
       * @param {import('@deepseek-ai/cordis').Context} ctx - client root context.
       */
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'redis-browser: dictionaries')
        const translate = ctx.locale.bind(NS)
        /** Mounted page instances; the teardown leaves the page only while one is shown. */
        let mounted = 0
        const onMountChange = (delta) => { mounted = Math.max(0, mounted + delta) }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ onMountChange }),
        }, StructurePage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 31,
          locale: NS,
          label: () => translate('panel'),
        }, RedisIcon))

        // Registered last so it is disposed first: the page is still mounted
        // when this runs, which tells it that this plugin owns the selection.
        ctx.effect(() => () => {
          const shown = mounted > 0
          mounted = 0
          if (!shown) return
          // Leave the page only while this plugin's own panel is selected, so
          // unloading never resets another selected panel.
          try {
            ctx.get('layout')?.selectPanel?.(null)
          } catch {
            // A layout already tearing down keeps its own selection.
          }
        }, 'redis-browser: page teardown')
      },
    }
  },
})
