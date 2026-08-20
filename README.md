# dsh-updater

DeepSeek Harness (DSH) 插件更新管理（WingetUI 风格）。自动检测 DSH 本体与全部已安装插件的新版本，一键批量更新，支持忽略管理、异步进度与完整错误处理。

> 永久安装版：以 profile 插件形式安装，重启 DSH 后依然存在，与 dshmarket 等插件一致。

## 功能特性

- **插件更新管理**：自动识别已安装插件、检测新版本、汇总待更新列表、一键批量更新
- **DSH 本体更新检测**：当前版本 vs registry 最新版本，有新版显示警示横幅 + 更新按钮
- **忽略更新**：任意插件可忽略/取消忽略，持久化到 `~/.dsh/data/plugin-updater-ignored.json`
- **错误分类**：网络失败 / 版本冲突 / 下载中断（15 分钟超时）/ 权限 / 命令缺失
- **WingetUI 风格 UI**：标签页 + 状态胶囊 + 进度条 + 异步轮询
- **支持 github: 依赖**：github 类插件按 commit 检测更新（GitHub API）

## 安装

以 web profile 为例（其他 profile 同理）：

1. 将本包放入 `~/.dsh/profiles/web/node_modules/dsh-updater`（可用 junction 链接到源码目录便于迭代）
2. 编辑 `~/.dsh/profiles/web/package.json`：
   - `dependencies` 增加 `"dsh-updater": "file:..\\dsh-updater"`
   - `dsh.profile.bundles` 数组追加 `"dsh-updater"`
3. 重启 `dsh web`，设置页侧边出现「更新管理」

## 使用

- 设置 → 更新管理
- 点击「检查更新」扫描全部插件与 DSH 本体版本
- 点击「全部更新」批量更新，或对单个插件点「更新」
- 每行可「忽略」，在「已忽略」标签中可「取消忽略」
- DSH 有新版时顶部横幅提示，点击「更新 DSH」执行全局更新（完成后需重启 DSH）

## HTTP API

全部为 `POST /api/dsh-updater/*`，JSON body，仅本机 loopback 可访问变更类接口：

| 路由 | 说明 |
|---|---|
| `/scan` `{force?}` | 全量扫描（插件列表 + DSH 版本） |
| `/progress` `{}` | 进行中任务快照 |
| `/update` `{names?}` | 启动插件更新任务（缺省 = 全部未忽略的待更新插件） |
| `/updateDsh` `{}` | 启动 DSH 本体更新 |
| `/cancel` `{}` | 取消任务 |
| `/ignore` `{name, ignored}` | 忽略/取消忽略 |
| `/ignored` `{}` | 已忽略列表 |

## 项目结构

```
dsh-updater/
├── package.json        # 包声明：main、exports["./client"]、dsh.bundle.patch、dsh.client
├── cordis.patch.yml    # 插入 dsh-updater 加载项
└── lib/
    ├── index.js        # 宿主（Node ESM）：7 个 HTTP 路由 + 更新任务调度
    └── client.js       # 浏览器端（CJS，无需构建）：WingetUI 风格 UI
```

## License

MIT
