# TODO — dsh-redis-browser

改进清单。勾选项已完成；未勾选项按优先级排列，欢迎提 PR。

## 安全

- [x] 添加 `LICENSE`（MIT）并在 `package.json` 声明 `license`
- [x] 声明 `engines.dsh` 版本范围
- [x] 统一 `.gitignore`
- [x] 连接密码改用 DSH `ctx.credentials` 记录存储，`connections.json` 和页面 `localStorage` 不再保存明文密码（旧数据首次加载时自动迁移）
- [x] `redis_command` 默认只读模式：只允许一组封闭的读取类命令；页面上勾选「允许 AI 工具写入此连接」后才放开写操作
- [ ] `redis_command` 命令过滤从黑名单改为白名单

## 健壮性

- [ ] TLS 连接支持
- [ ] Sentinel / Cluster 支持

## 工程质量

- [x] 包名从 `@dsh-local/redis-browser` 改为 `@xiangyaoan/dsh-redis-browser`，同步 `cordis.patch.yml`，本地目录改名为 `dsh-redis-browser`，profile 链接与 bundle 列表已更新
- [ ] `redis.js` 单元测试
- [x] GitHub Actions：`node --check` + `isReadOnlyCommand` 守卫测试（`.github/workflows/ci.yml`，需 token 带 `workflow` scope 才能推送）
- [x] README 安装步骤改为 `git clone` 后 Add plugin

## 功能

- [ ] Stream 类型可写（当前只读）
- [ ] 大值分页读取（当前截断）
