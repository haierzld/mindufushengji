# 闽都胜迹 · 福州八处文化漫游

福州八处历史文化胜迹的交互式静态站点，线上地址：https://aidertech.cn/fuzhou/

## 目录结构

- `mindufushengji/` — 可直接部署的静态站点，入口 `index.html`（31 KB）
  - `scenes/` — 8 个独立的三维沙盘页面，按需加载
  - `models/` — 8 个 `.glb` 模型（共约 251 MB），仅在打开对应场景时下载
  - `apps/` — 闽都日记、糖画记、油纸伞制作记、福州交互地图
  - `images/`、`audio/`、`fonts/` — 外置的静态资源
  - `css/`、`js/` — 公共样式与脚本（three.js、GLTFLoader 等只保留一份）
- `split_build.py` — 从原始单文件 HTML 拆分生成上述目录
- `deploy_fuzhou.py` — 增量部署到 `aidertech.cn/fuzhou`

原始 415 MB 单文件 `闽都胜迹完成版.html` 未纳入版本库（超过 GitHub 单文件限制）。

`yantai.glb`（61 MB）超过 GitHub API 单文件上限，仓库中拆成两个分块存于
`mindufushengji/models/_chunks/`。克隆后运行 `python restore_yantai.py` 还原完整模型。

## 本地预览

```bash
python -m http.server 8765 --directory mindufushengji
# 打开 http://127.0.0.1:8765/
```

## 说明

首页保持单页 SPA，三维沙盘、小游戏、日记等重资源全部拆成独立文件并按需加载；
加载页以当前景点的实景图片轮播作为背景，并显示模型下载进度。
