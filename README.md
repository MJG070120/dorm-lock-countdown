# 寝室锁门倒计时

一个纯静态的寝室锁门倒计时网页，以**北京时间（UTC+8）**为准，精确显示到毫秒。

- 页面标题：**寝室锁门倒计时**
- 副标题实时显示：**曾昭羲同学请于 HH:MM:SS.mmm 内回寝。**
- 最后 **10 分钟**倒计时变红；归零后显示：**曾昭羲你别回来了。**
- **锁门时间由管理员统一设置，普通访客只读。** 访客可以打开页面查看倒计时，但页面上没有修改锁门时间的控件。
- 管理员在页脚点击“管理员入口”，通过 GitHub 仓库写权限验证后才会看到设置面板；保存后配置写入仓库的 `config.json`，其他访客的页面每 30 秒自动同步。
- 响应式布局，桌面端和手机均可使用；无外部运行时依赖，字体内置。

## 权限如何生效

GitHub Pages 只能托管静态文件，不能安全地保存服务端密码。因此本站使用 **GitHub 仓库写权限**作为管理员边界：

1. 所有访客读取仓库里的共享配置 `config.json`，只看到只读的“每日锁门时间”和倒计时。
2. 管理员输入一个**有本仓库写入权限的 GitHub 令牌**后，页面才会显示设置面板。保存动作通过 GitHub REST API 提交到 `main` 分支的 `config.json`；没有写权限的令牌会被 GitHub 拒绝，页面在验证阶段也会检查 `permissions.push`。
3. 令牌只保存在当前标签页的 `sessionStorage`（关闭标签页自动清除，点击“退出管理”也会立即清除），不会写入仓库；页面通过 CSP 限制脚本和连接来源。
4. 访客改自己的浏览器本地状态只会影响自己的页面，不能改动其他访客或仓库里的共享锁门时间。

> 请只在信任的设备上输入管理员令牌，使用较短有效期。更推荐创建 **Fine-grained token**：Repository access 只选 `MJG070120/dorm-lock-countdown`，Repository permissions 中仅给 **Contents: Read and write**。如果令牌权限过大或不再使用，请及时到 GitHub 设置中撤销。

## 使用方式

### 普通访客

直接打开页面查看倒计时即可，不需要登录，也没有设置入口。

### 管理员设置

1. 打开网站，点击页脚“管理员入口”。
2. 输入管理员令牌并验证。
3. 选择新的小时/分钟（或点快捷时间 / “填入 1 分钟后”），点击“**保存并同步**”。
4. 保存成功后，本页立即生效，其他已打开的访客页面会在最多约 30 秒内自动拉取最新设置。

令牌验证时会读取仓库中的 `config.json`，因此第一次发布必须包含这个文件。

### 不用页面设置时

也可以直接在 GitHub 网页编辑 `config.json`：

```json
{
  "lockTime": "23:30",
  "updatedAt": null,
  "updatedBy": null
}
```

只改 `lockTime` 即可（24 小时制 `HH:MM`，北京时间）。**访客首次打开页面时会直接读取 GitHub Contents API 的最新配置**，因此管理员保存后新打开的访客无需刷新、也不用等 Pages 重新构建；之后页面定时刷新状态时读取同源 `config.json`，失败时回退 GitHub raw 地址和兜底默认值。GitHub 未登录 API 每个 IP 每小时有 60 次额度，超出时会自动回退到 Pages 配置（等构建完成后同样是最新值）。

## 本地预览

双击 `index.html`，或在该目录启动静态服务器：

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

然后访问 `http://127.0.0.1:4173/`。本地通过 `file://` 直接打开时，读取 GitHub 配置可能受浏览器跨域策略影响，此时会回退到本地 `config.json`；管理员保存仍需要能访问 `api.github.com`。

## 文件

```text
index.html
config.json
assets/css/style.css
assets/js/time-core.js
assets/js/app.js
assets/fonts/*.woff2
assets/favicon.svg
.nojekyll
```

- `DEFAULT_LOCK_TIME` 在 `assets/js/app.js` 顶部（仅作为远端配置未加载时的兜底值，默认 `23:30`）。
- 管理员仓库坐标也在 `assets/js/app.js` 顶部的 `SITE` 常量中；如果 fork 到别的账号/仓库，需要相应修改。
- 时间计算核心在 `assets/js/time-core.js`，固定使用 UTC+8 换算，不依赖访问设备的本地时区。
- URL 中的旧 `?time=` 参数不会覆盖共享锁门时间。

## 部署

这是 GitHub Pages 静态站点，发布目录为仓库根目录。提交更新到默认分支后 Pages 会自动重建；`config.json` 可直接由管理员页面写入。

## 字体许可

中文衬线字 `Noto Serif SC` 与数字/英文字 `Barlow Condensed` 均来自 SIL Open Font License 1.1 项目；站点内仅包含页面所需字符的子集。对应版权与许可见 `assets/fonts/LICENSES.md`。
