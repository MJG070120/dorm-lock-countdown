# 寝室锁门倒计时

一个纯静态的寝室锁门倒计时网页，以**北京时间（UTC+8）**为准，支持设置每日锁门时间并精确显示到毫秒。

## 功能

- 页面标题：**寝室锁门倒计时**
- 副标题实时显示：**曾昭羲同学请于 HH:MM:SS.mmm 内回寝。**
- 按北京时间计算，不受访问者设备所在时区影响；顶部显示当前北京时间。
- 可设置每日锁门时间（24 小时制），也可点选 `22:30 / 23:00 / 23:30 / 00:00` 快捷时间。
- 设置自动保存到浏览器 `localStorage`，并同步到地址栏 `?time=HH:MM`，可直接复制链接分享。
- 剩余时间不超过 10 分钟时，倒计时及相关提示变为红色。
- 倒计时归零后显示：**曾昭羲你别回来了。**
- 点“试一下 · 1 分钟后”可立即体验最后十分钟红色状态和到点提示。
- 倒计时结束后可点“重新计时”，或修改锁门时间重新开始；刷新页面会倒计时到下一次锁门时间。
- 响应式布局，支持桌面端与手机；无外部运行时依赖，字体内置。

## 本地预览

直接双击 `index.html`，或在该目录启动任意静态服务器：

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

然后访问 `http://127.0.0.1:4173/`。

## 自定义

- 默认锁门时间：修改 `assets/js/app.js` 顶部的 `DEFAULT_LOCK_TIME`（当前为 `'23:30'`）。
- URL 示例：`?time=23:59`。URL 中的合法时间优先级高于浏览器上次保存的时间。
- 时间计算核心在 `assets/js/time-core.js`，所有北京时间计算均使用固定 UTC+8 偏移，不依赖设备本地时区。

## 文件

```text
index.html
assets/css/style.css
assets/js/time-core.js
assets/js/app.js
assets/fonts/*.woff2
assets/favicon.svg
.nojekyll
```

## 部署

这是 GitHub Pages 静态站点，发布目录为本目录（仓库根目录）。更新后重新提交到默认分支即可触发 Pages 重建。

## 字体许可

中文衬线字 `Noto Serif SC` 与数字/英文字 `Barlow Condensed` 均来自 SIL Open Font License 1.1 项目；站点内仅包含页面所需字符的子集。对应版权与许可见 `assets/fonts/LICENSES.md`。
