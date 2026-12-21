<p align="center">
  <img src="./rainbow_stool_icon.png" width="180" alt="3D Rainbow Plastic Stool" />
</p>

<h1 align="center">🪑 Rainbow Plastic Stool Pet · 3D 炫彩大排档塑料凳桌宠</h1>

<p align="center">
  一个用 <b>Blender + Electron + Three.js</b> 搓出来的 3D 透明悬浮大排档塑料凳桌面物理沙盒。<br/>
  支持独立把玩，也支持通过官方 Hooks 联动 <b>Google Antigravity</b>（干活时自动失重浮空 + 极速 RGB 跑马灯）。
</p>

---

## ✨ 核心特性

- **🪑 双原创 3D 造型预设**：内置 Blender 代码程序化建模的 **高挑经典大排档款** 与 **矮胖方墩 Q 萌款**（带圆角倒角、抠手指圆孔、外撇防滑脚垫），支持像素级射线检测与**镂空区域鼠标穿透**。
- **🔒 叠叠乐 & 国产马德堡半球**：
  - 同款塑料凳支持真实嵌套叠叠乐，且有概率触发**真空吸死（国产马德堡半球）**！
  - 吸死后需要**高速狂甩鼠标**或**暴力连点**蓄力，「**啵——！**」一声才能拔开（也可以在右键菜单摆烂重开）。
- **🧲 独立分裂 & 坠落自动吸附**：
  - 拆开/拔出的塑料凳不会消失，而是原地分裂成一个**独立的桌面实体**抛物线弹飞落地；
  - 拎起同款凳子从头顶落下会自动「咔嗒！」吸附合体，保留混搭皮肤记忆；
  - 异款塑料凳互砸会站不稳「哐当！」滑落弹开，还原真实物理。
- **🌍 桌面重力 & 🪐 反重力浮空彩蛋**：
  - 开启重力后，甩飞会撞墙反弹并「哐哐」弹落到任务栏；
  - 联动 Antigravity 时，AI 一开始干活全员**自动失重浮空 + 极速炫彩流动 / 狂喜蹦跶**，干完活「啪」掉回任务栏。
- **🎨 6 套塑料皮肤盲盒**：炫彩原味彩虹 / 大排档经典大红 / 塑料宝蓝 / 夜市荧光绿 / 透明果冻彩虹 / 赛博霓虹线框。
- **📦 自由导入任意 3D 模型**：右键导入任意本地 `.glb` / `.gltf` 模型（自动归一化、套材质、可作为迷你摆件稳坐塑料凳座面）。
- **🧭 三轴自由旋转 & 🔊 空心塑料合成音效**：右键支持进入自由旋转模式（X/Y/Z）与一键姿势（歪头 / 躺平 / 四脚朝天）；Web Audio API 零外部素材实时合成空心塑料「咚 / 咔嗒 / 咯吱 / 啵 / 哐」音效。
- **💀 上限自由可编辑**：菜单内可直接切 `6 / 12 / 24 / 无上限`，也可打开 `prefs.json` 改成任意数字（如果你想在桌面养一百万把塑料凳的话）。

<p align="center">
  <img src="./clay_compare_both.png" width="520" alt="Tall and Chubby Clay Models" />
</p>

---

## 🚀 快速开始（独立把玩）

需要本机已安装 [Node.js](https://nodejs.org/)（建议 v20+）：

```bash
git clone https://github.com/qiyiguo-QwQ/antigravity-rainbow-stool.git
cd antigravity-rainbow-stool/app
npm install
npm start
```

> Windows 国内用户如遇 Electron 二进制下载慢，可先设置镜像再安装：
> ```powershell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> npm install
> ```

安装完成后，Windows 用户以后可直接双击根目录的 `启动彩虹塑料凳桌宠.bat` 或 `启动彩虹塑料凳桌宠.vbs` 无黑框启动。
根目录还附带了一张烘焙好的多尺寸 Windows 图标 `rainbow_stool.ico`，方便给桌面快捷方式换图标。

---

## 🔗 联动 Antigravity（可选）

如果你使用 Google Antigravity，可以将本仓库中的官方 Hooks 插件复制到你的全局插件目录（完全不修改 `app.asar`，不怕客户端更新）：

1. 将 `antigravity-plugin/rainbow-stool-pet/` 整个文件夹复制到：
   - Windows: `%USERPROFILE%\.gemini\config\plugins\rainbow-stool-pet\`
   - macOS / Linux: `~/.gemini/config/plugins/rainbow-stool-pet/`
2. 如果你的项目不在默认的 `~/.gemini/antigravity/scratch/plastic-stool-pet/`，可在 `notify_state.cjs` 中将 `stateFile` 路径或环境变量 `STOOL_PET_STATE_FILE` 指向你实际的 `state.json`。
3. 重启 Antigravity 或新建对话即可自动生效！

---

## 🖱️ 交互说明

| 操作 | 效果 |
| :--- | :--- |
| **左键拖拽** | 移动塑料凳，松手猛甩触发物理惯性撞墙 / 重力坠落 |
| **左键轻点 / 双击** | 轻拍塑料凳发声 / 双击原地 360° 炫彩转体起跳（吸死状态下为暴力拔开） |
| **右键菜单** | 叠叠乐、马德堡半球、生成独立凳子、换造型、导入 `.glb`、换皮肤、旋转姿势、重力开关、上限设置 |
| **`Shift + 左键 / 滚轮`** | 快捷自由旋转 X / Y / Z 轴 |

---

## 📄 License

[MIT](./LICENSE)
