# Redis 浏览器 / Redis browser

A left-sidebar Redis browser for DeepSeek Harness. Save any number of named
Redis connections, pick one from the connection list, switch logical databases,
scan keys by pattern, and **view and edit** their values. The Host half also
registers model tools (`redis_connections`, `redis_scan`, `redis_get`,
`redis_command`) so an agent can read and change the connections the user
shared with it.

## Install

1. `git clone https://github.com/xiangyaoan/dsh-redis-browser.git` (or the Gitee
   mirror `https://gitee.com/xiangyaoan/dsh-redis-browser.git`); the folder is
   the package.
2. In DeepSeek Harness open **Plugins**, choose **Add plugin**, and pick that folder.
3. Refresh the page; **Redis 浏览器** appears in the left sidebar.

The package declares one dependency (`ioredis`) and ships a `pnpm-lock.yaml`;
installing the folder lets the plugin manager run `pnpm install`. It requires
DeepSeek Harness `^0.3.0-rc.3` (`engines.dsh`) and the Harness credential
store.

## Usage

1. The page opens on the **connection list**: each row shows the alias, host,
   port and last database. Click a row to connect; **编辑** edits it; **删除**
   removes it; **新增连接** opens the form.
2. In the form give the connection a **名称**, then host, port, optional
   username (Redis ACL user), password and default database number (0). **测试连接**
   runs `PING` and shows the Redis version; **保存并连接** saves and connects.
3. After connecting, the left pane has a logical-database selector (0..N-1 from
   `CONFIG GET databases`, falling back to 16), a key pattern box (`*`, `user:*`)
   and the key list filled by `SCAN` (with type tags and **加载更多**). **新建 Key**
   creates a string, hash, list, set or sorted-set key.
4. Pick a key to open the value editor:
   - **string**: textarea + 保存
   - **hash**: edit / save / delete each field, add a field
   - **list**: edit or remove a row by index, push a value to the left or right
   - **set**: add / remove members
   - **zset**: edit a member's score, add / remove members
   - **stream**: read-only entries (add with `redis_command` XADD)
5. The key header has **刷新**, **删除 Key** (confirms first), and a TTL row to
   set an expiry in seconds or **移除过期时间** (PERSIST).
6. **连接列表** returns to the connection list.

Mutations take effect immediately on the connected Redis. Strings are saved with
`SET` while keeping an existing TTL; large values are shown truncated.

## Model tools

| Tool | What it does |
|:--|:--|
| `redis_connections` | Lists shared connections: id, alias, host, port, username, db and last database (never the password). |
| `redis_scan` | `SCAN` with pattern / cursor / count / type and returns keys with their types and the next cursor. |
| `redis_get` | Reads one key: type, TTL ms, size and bounded value per type. |
| `redis_command` | Runs one Redis command with arguments on the connection and returns the reply. By default the connection is read-only and only read commands (GET, HGETALL, LRANGE, SCAN, TTL, …) run; SET, HSET, DEL, EXPIRE and other data-changing commands are refused until the connection is marked **允许 AI 工具写入此连接** in the page. |

Each connection has its own **允许 AI 工具使用此连接** tick. Every page request
carries the ticked connections as a catalog; the Host mirrors it to one
owner-readable file `$DSH_HOME/redis-browser/connections.json`. Unticking or
deleting a connection and touching the page again removes it from that file.

With exactly one shared connection the tools act on it without an argument. With
several, they require the `connection` argument (id, alias, host or logical
database number); an omitted or ambiguous argument returns the candidates so the
agent asks the user which connection to use instead of guessing.

`redis_command` refuses commands that manage the connection or server itself
(SUBSCRIBE/PSUBSCRIBE, MONITOR, SELECT, CONFIG, MULTI/EXEC, SHUTDOWN, CLUSTER,
ACL and similar). On a read-only connection it runs a closed set of read
commands and refuses everything else, so a command it does not know fails
closed. Once the connection is marked writable, data-changing commands are
allowed and immediate, including DEL, FLUSHDB/FLUSHALL and SCRIPT/EVAL; the
Redis ACL is the real boundary.

## Secrets

Connection passwords are not written to `connections.json` or the browser's
local storage. Each shared connection's password is kept as a DSH credential
record (`ctx.credentials`, keyed `dsh-redis-browser/<connection-id>`) in the
Harness credential store; the catalog file holds only host, port, user and
database. A catalog an earlier version left with plaintext passwords is
migrated into the store on first load. The page keeps the password in memory
for the current visit only.

## Limitations

- The page edits one key at a time; values larger than the read budget are shown
  truncated, and saving a truncated string is disabled so the truncated text is
  never written back.
- Editing structured values is per field/item, not transactional; there is no
  optimistic locking, so concurrent writers can overwrite each other.
- Streams are read-only in the page. Other exotic types (e.g. RedisJSON,
  modules) are shown as read-only/unavailable in the page but work through
  `redis_command`.
- TLS connections are not exposed; use it on trusted networks or a Redis ACL
  account with the needed permissions.
- The shared catalog is replaced by the latest page request, so two open pages
  that share different connections overwrite each other's list until the
  surviving page sends another request.
- The Harness credential store is a file under `$DSH_HOME` readable by your OS
  user; an agent tool process running as that user can read it. That is the
  same boundary every DSH credential has.
