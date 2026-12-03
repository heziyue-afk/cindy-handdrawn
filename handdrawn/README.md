# Cindy 手绘版

Windows 手绘版为 Cindy 加上纸感对话框、手写签名和铅笔笔迹，支持浅色与深色主题。[下载全部宣传素材（ZIP）](https://raw.githubusercontent.com/heziyue-afk/cindy-handdrawn/handdrawn/handdrawn/media/cindy-handdrawn-media.zip)

## Windows 安装

1. [下载手绘版 0.1.157 r2 修复安装包（Windows x64）](https://github.com/heziyue-afk/cindy-handdrawn/releases/download/handdrawn-v0.1.157-r2/Cindy-Handdrawn-0.1.157-r2-Setup-x64.exe)，双击运行。
2. 从桌面打开「Cindy 手绘版」。如果普通版已有任务，在手绘版登录相同的账号即可查看本机的任务和聊天记录。
3. 需要查看旧手绘版独立保存的资料时，完全退出手绘版，再打开「Cindy 手绘版（旧资料）」。

## Mac 外观预览

使用支持 v2 主题包的 Cindy 桌面客户端。[下载「蜜桃留白 · 手记」主题包](https://github.com/heziyue-afk/cindy-handdrawn/releases/download/handdrawn-v0.1.157/Cindy-Handdrawn-Theme.cindy)，在 Finder 中用 Cindy 打开，按提示导入，再选择该主题。切换回原主题即可恢复原有外观。

这个包提供浅色和深色配色、壁纸及品牌图片，沿用当前 Cindy 的账号、会话和更新渠道。已核对 macOS 的文件导入入口，并通过两种配色的包格式校验；Mac 实际渲染尚未验证。签名开屏、波浪框选和独立启动器属于定制客户端功能，当前发布的独立安装包仅支持 Windows x64。

## 实机开屏

以下画面录自 Windows 手绘版 0.1.157。头像出现后，签名逐笔写出，再过渡到登录页。

| 浅色开屏 | 深色开屏 |
| --- | --- |
| ![浅色开屏至登录页的实机动图](media/live/startup-light.gif) | ![深色开屏至登录页的实机动图](media/live/startup-dark.gif) |
| [开屏原图](media/live/splash-light.png) · [登录页原图](media/live/login-light.png) | [开屏原图](media/live/splash-dark.png) · [登录页原图](media/live/login-dark.png) |

## 客户端界面

实机截图取自独立的空白资料。点击图片可查看原始尺寸。

| 新建对话 | 自动化模板 |
| --- | --- |
| [![带有蜜桃壁纸和手绘输入框的新建对话页](media/live/home.png)](media/live/home.png) | [![展示定时任务模板的自动化页](media/live/automation.png)](media/live/automation.png) |

## 宣传封面与交互动图

![Cindy 手绘版宣传封面](media/press/cover.png)

| 签名落笔 | 菜单悬停与选中 |
| --- | --- |
| ![Cindy 签名逐笔出现](media/press/signature.gif) | ![悬停时画出下划线，选中时沿菜单边缘框选](media/press/pencil-interactions.gif) |

下方用虚构的「周末散步手记」展示同一段对话在两种主题下的阅读效果。

| 浅色对话 | 深色对话 |
| --- | --- |
| ![浅色主题下的散步手记对话示例](media/press/chat-light.png) | ![深色主题下的散步手记对话示例](media/press/chat-dark.png) |

## 分支与源码

`handdrawn` 分支以 Cindy 官方 `v0.1.157-beta`（`7a1321d6831f`）为基线。桌面源码仍在 `apps/desktop`，Git 的 `upstream` 指向官方仓库 `https://github.com/makecindy/cindy.git`。

- `windows-handdrawn/` 保存本机手绘版独立启动器以及 Windows 构建和更新脚本。配套的 `signature/` 有手写字标、蜜桃头像和图标、波浪交互、开关与消息导航样式。
- `handdrawn-installer/` 保存一键安装器源码、随安装器分发的默认主题与运行脚本。安装器和本机启动器的目录结构不同，入口分别是 `Launcher.cs` 和 `windows-handdrawn/Peach.cs`。
- `peach-update-portable.patch` 是这套安装方式已有的更新补丁。维护时以分支源码为准，准备新安装包前需核对补丁和默认主题是否包含待发布的改动。

## Windows 构建所需文件

更新脚本沿用原有目录约定。运行前让 `handdrawn/client-source` 指向已准备好依赖和构建工具的 Cindy 工作树。`Peach-Update.ps1` 会从该工作树的 `.git/build-bin` 取 Node 和 pnpm。脚本生成的候选版本位于 `handdrawn/peach-releases/`。

安装器的 `stage-seed.py` 从同一工作树和本机已安装的官方 Cindy 提取种子程序。构建安装器时还需准备 `payload/toolchain/`、编译 `payload/base/CindyHanddrawn.exe`、把更新补丁复制为 `payload/base/peach.patch`，再将 `payload/` 的内容压缩为 `handdrawn.7z`。运行 `Build-Setup.ps1` 生成安装器。构建需要本机 7-Zip 和 .NET Framework C# 编译器。安装包、生成目录和本机用户配置留在 Git 之外。


## 同一账号的本机任务和聊天记录

普通版和手绘版各自登录同一个账号后，手绘版优先打开普通版已有的该账号数据库，并从普通版读取会话附件。账号未匹配或普通版尚未创建该账号数据库时，使用手绘版自己的资料。此前独立保存的记录可在完全退出手绘版后，从「Cindy 手绘版（旧资料）」打开。

要从已有的 0.1.157 安装素材重建同步版，在准备好该版本的 payload 和 handdrawn.7z 后，使用 windows-handdrawn/build-main.cjs 为同版本源码编译主进程，再运行 handdrawn-installer/Build-AccountSyncSetup.ps1 -PreparedRepository <0.1.157 checkout> -CompiledMain <编译输出的 build 目录>。脚本会编译启动器，并把新版主进程及同步模块装入安装包。后续版本的主进程在更新时由安装包自带的构建脚本编译。
