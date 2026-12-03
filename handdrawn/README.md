# Cindy 手绘版

`handdrawn` 分支以 Cindy 官方 `v0.1.157-beta`（`7a1321d6831f`）为基线。桌面源码仍在 `apps/desktop`，Git 的 `upstream` 指向官方仓库 `https://github.com/makecindy/cindy.git`。

- `windows-handdrawn/` 保存本机手绘版独立启动器以及 Windows 构建和更新脚本。配套的 `signature/` 有手写字标、蜜桃头像和图标、波浪交互、开关与消息导航样式。
- `handdrawn-installer/` 保存一键安装器源码、随安装器分发的默认主题与运行脚本。安装器和本机启动器的目录结构不同，入口分别是 `Launcher.cs` 和 `windows-handdrawn/Peach.cs`。
- `peach-update-portable.patch` 是这套安装方式已有的更新补丁。维护时以分支源码为准，准备新安装包前需核对补丁和默认主题是否包含待发布的改动。

## Windows 构建所需文件

更新脚本沿用原有目录约定。运行前让 `handdrawn/client-source` 指向已准备好依赖和构建工具的 Cindy 工作树。`Peach-Update.ps1` 会从该工作树的 `.git/build-bin` 取 Node 和 pnpm。脚本生成的候选版本位于 `handdrawn/peach-releases/`。

安装器的 `stage-seed.py` 从同一工作树和本机已安装的官方 Cindy 提取种子程序。构建安装器时还需准备 `payload/toolchain/`、编译 `payload/base/CindyHanddrawn.exe`、把更新补丁复制为 `payload/base/peach.patch`，再将 `payload/` 的内容压缩为 `handdrawn.7z`。运行 `Build-Setup.ps1` 生成安装器。构建需要本机 7-Zip 和 .NET Framework C# 编译器。安装包、生成目录和本机用户配置留在 Git 之外。


## 同一账号的本机任务和聊天记录

普通版和手绘版各自登录同一个账号后，手绘版优先打开普通版已有的该账号数据库，并从普通版读取会话附件。账号未匹配或普通版尚未创建该账号数据库时，使用手绘版自己的资料。此前独立保存的记录可在完全退出手绘版后，从「Cindy 手绘版（旧资料）」打开。

要从已有的 0.1.157 安装素材重建同步版，在准备好该版本的 payload 和 handdrawn.7z 后，使用 windows-handdrawn/build-main.cjs 为同版本源码编译主进程，再运行 handdrawn-installer/Build-AccountSyncSetup.ps1 -CompiledMain <编译输出的 build 目录>。脚本会编译启动器，并把新版主进程及同步模块装入安装包。后续版本的主进程在更新时由安装包自带的构建脚本编译。
