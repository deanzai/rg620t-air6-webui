# RG620T 5G CPE 管理控制台

面向采用移远 RG620T 模组的 5G CPE，提供蜂窝网络监测、频段与小区锁定、短信、语音和 AT 调试。网页通过 OpenWrt 的 ubus/rpcd 读取设备状态；可用功能取决于目标固件提供的基带、无线和音频接口。

## 界面预览

下表截图可点击查看原图。短信中心使用本地模拟收件箱，其余为实机截图。

| 网络状态 · 信号质量与吞吐 | 锁频锁小区 · 配置与实际驻留 |
| --- | --- |
| [![网络状态页的驻留网络、信号质量与吞吐趋势](docs/screenshots/network.png)](docs/screenshots/network.png) | [![锁频锁小区页的当前配置与频段选择](docs/screenshots/cell-lock.png)](docs/screenshots/cell-lock.png) |
| **语音通话 · IMS 与拨号键盘** | **短信中心 · 删除确认（模拟数据）** |
| [![语音通话页的 IMS 注册、通话控制与拨号键盘](docs/screenshots/voice.png)](docs/screenshots/voice.png) | [![模拟短信收件箱中的删除确认框](docs/screenshots/sms-demo.png)](docs/screenshots/sms-demo.png) |
| **设备信息 · 系统与无线射频** | **工程工具 · 蜂窝与 Wi-Fi 策略** |
| [![设备信息页的系统负载、固件与无线射频](docs/screenshots/device.png)](docs/screenshots/device.png) | [![工程工具页的 SA、NSA、自动拨号及主 Wi-Fi 设置](docs/screenshots/engineering.png)](docs/screenshots/engineering.png) |

手机操作示例（模拟数据）：[锁为主小区或只锁频点](docs/screenshots/cell-lock-options-demo.png) · [独立 SIM 卡信息](docs/screenshots/sim-identity-demo.png)。

## 设备适配与源码入口

仓库中的后端已在 **D-Link DWR-BE7200G** 上验证。移植到其他 RG620T 机型时，先核对[板型检查](backend/cellular/root/usr/libexec/rpcd/dlink-cellular)、无线接口映射和厂商运行库；使用网页通话还需适配音频路由。`dlink-cellular` 是现有 ubus 接口名。

页面在 `webui/src/pages/device/`，对应的 RPC 和原生助手在 `backend/cellular/`。本仓库提供源码，不是可直接刷入设备的固件。

| 组件 | 对应版本 | 入口 |
|---|---|---|
| Semi WebUI | rg620-semi-webui，基于 3.0.3-r6 | `webui/src/App.tsx`、`webui/src/services/deviceUbus.ts` |
| 蜂窝管理 / LuCI | luci-app-dlink-cellular，基于 1.0.0-r20 | `backend/cellular/src/`、`backend/cellular/root/`（rpcd、ACL、服务、LuCI 页面） |
| 网页通话 | t830-webvoice 0.1.0-r1 | `backend/webvoice/gateway/`（Go/WebRTC）、`backend/webvoice/native/`（设备侧收发音）、`backend/audio-common/` |

## 先构建网页

本次验证使用 Node.js 22 和 npm 10。在已安装 Node.js 的机器上：

```sh
cd webui
npm ci
npm run typecheck
npm run lint:tokens
npm run build -- --mode dlink
```

`dist/` 的内容对应设备的 `/www/rg620/`；浏览器入口是 `https://<设备地址>/rg620/`。控制台使用同源 `/ubus` 和 rpcd 登录，不使用旧版 AT WebSocket 服务。只启动本地 Vite 不会连接到路由器的登录服务。源码保留了旧版前端的未路由页面和演示数据；**不要用 `npm run deploy` 或 `sync:www` 部署本控制台**，这两个旧命令针对另一机型的 `/5700/` 目录。

## 从网页跟到基带

- **信号、锁频/锁小区、短信**：界面经 `deviceUbus.ts` 调用 `dlink-cellular`。对应 rpcd 方法、ACL 和调用的 shell / C 程序都在 `backend/cellular/`。
- **来电提醒和按键**：`webui/src/modules/alerts/IncomingAlerts.tsx` 处理跨页面来电和新短信；弹窗的接听／拒接会在后端再核对通话。通话中的 DTMF 由 `backend/cellular/src/dtmf.c` 通过 MIPC 发送。
- **浏览器语音**：设备声明支持网页音频时，在语音页拨号，或在语音页／来电提醒接听，确认是这通电话接通后会尝试连接音频。无法核对通话时用手动连接；断开音频不会挂断电话。需要连接设备局域网、使用受浏览器信任的 HTTPS 并允许麦克风。若浏览器拦截声音，点「播放通话声音」。音频由 `dlink-webvoice` 的 WebRTC 网关传输，`rx.c` 和 `tx.c` 负责设备侧收发。
- **来电声音**：打开控制台后先点一次页面，让浏览器允许播放；来电会响铃，支持振动的浏览器也会振动。网页关闭或在后台时不保证提醒。

手机端短信中心先显示会话列表，点开后只显示对话和回复框；桌面继续并排显示。收到推送、提醒轮询发现新短信或切回前台时，短信页会重新读取；批量选择和发送、删除期间先保留当前操作。

短信删除需要网页与后端一起更新：后端包含删除助手、rpcd 方法和写权限，网页在确认设备支持后才展示单条／批量删除。长短信按整组提交，在同一把基带锁下先核对所有现存分片再删除；若基带中途拒绝，页面报告未完全删除并把剩余分片保留在同一条。删除前会重新核对存储索引里的原短信，避免错删已复用索引中的新短信。旧后端仍可收发短信，不显示删除入口。

## 工程工具与驻留状态

打开 **工程工具**（`/rg620/#/engineering`）：

- **AT 调试**支持单行自定义 AT 和可见命令名的快捷查询。预设走只读 `at_query`；其他命令须确认后走独立写权限 `at_send`，不自动重发。命令名由基带解释，参数大小写保留。
- **SIM 卡与设备温度**分卡展示。通过 HTTPS 可以设置开机 PIN 保护，或在卡要求 PIN/PUK 时解锁。温度卡按传感器分别列出系统与基带读数。
- **蜂窝 4×4 MIMO**分别控制 5G NR 和 LTE 的许可状态。只在对应 getter 返回明确状态时允许修改，写入后读回，不主动重启射频。网络状态按主/辅载波显示实际上下行层数、MCS、调制和 PUSCH 读数。
- **接入策略**可分别设置 SA / NSA 许可、漫游限制与开机自动拨号。
- **Wi-Fi 功率档**沿用 MT7990 原厂百分比档，分别保存 2.4 GHz 与 5 GHz 的 `txpower`。主 AP 启用、广播名称、客户端隔离及 WMM 同样按频段保存。页面不重载无线；下次正常重载后应用。“驱动报告功率”来自设备信息页，不等于配置百分比或实测 EIRP。开启应用前保留有线/独立管理路径。
- **在线扫小区**需明确开始，支持按制式与范围扫描、取消；只有基带返回终态才显示已结束。取消可能有部分结果，可带入频点/PCI，仍需在锁小区页主动提交。扫描期间同一把基带锁保护短信与射频命令，现有蜂窝连接可能波动。
- **网络事件抓取**按 30 秒、2 分钟或 5 分钟订阅基带通知（QuecOpen SYSLOG 开发指导 2.4 节）：驻网变化、RRC 连接状态、服务小区、接入拒绝（EMM/5GMM/ESM 原因码、尝试次数与 PLMN）、信号，以及 NR/LTE 每秒的 MAC 层吞吐、BLER 与调度计数。开始、每 5 秒和结束时读取 RACH、RRC 建链、切换与 SCG 失败计数，按本轮增量显示；基带忙时跳过该次读取，不等锁。只读，记录只保存在路由器内存，开始新一轮会替换上一轮，可导出 JSON。拨号诊断卡有入口，LuCI 诊断页读同一份记录。
- **锁小区**：选一个小区，可锁定它的制式、频点和 PCI；选择「只锁频点」则允许在同一频点的不同小区间切换。在辅载波卡片点「设为主小区」只会打开确认框，不会强制基站分配辅载波。
- **立即重新驻留**：配套后端支持时默认勾选；这会短暂重启射频并中断蜂窝数据。要保留连接，请取消勾选，让规则等到下次重选。重选后页面用实际主载波核对目标，不把「写入成功」当作「已经驻留」。旧后端仍可按频点和 PCI 锁定，但不提供只锁频点或立即重选。
- **小区白名单**：选择多个完整的频点和 PCI 后提交。基带没有白名单读取接口；页面分开显示本次设备启动以来的最近提交记录和实际主小区是否在名单内。
- **载波与拨号**：单载波不写成聚合；NSA 的两种制式分别计载波。拨号与接口页显示当前 APN 和会话 5QI/QCI，并可按需读取 CEER、IMS 和接入计数。

首页「信号质量与驻留参数」显示当前主小区的定时提前量 TA。它是基带原始值，不是距离（米）；未收到有效读数时显示“未上报”。

首页「服务载波」显示基带上报的最佳 SSB 与波束 RSRP，展开可看各 Rx 接收链。邻区的 RSRQ 与 SINR 取自每个小区自己的测量，不使用主小区数值代填。

### SDK 扩展：身份、选网、APN 与补充业务

`backend/cellular/src/dlink-sdk.c`（Quectel `ql_dm` / `ql_nw` / `ql_sim` / `ql_sms`）与 `dlink-cellular-services`（AT 与 UCI）补上 QuecOpen SDK 文档中尚未接入的接口。`access` 报告 `sdk` / `services`，旧后端上相应入口自动隐藏。

- **设备信息**实时读取 IMEI、模组软件版本、基带版本、模组状态及 SIM 的 ICCID、IMSI、本机号码，号码类默认打码。内存优先按总量减可用量计算；旧固件只上报空闲量时，页面标为「非空闲内存」，其中包含缓存。
- **网络状态**补充基带运营商名、网络授时（NITZ，本固件时区单位为分钟）、语音域注册、服务域、EN-DC 与 5G TDD 帧结构，一分钟读一次。
- **锁频锁小区**新增网络模式（`ql_nw_set_nwmode`：21 = 3G/4G/5G，19 = 4G/5G，15 = 仅 SA，3 = 仅 LTE）、飞行模式、运营商搜索（后台进程持锁，最长 240 秒）、手动注册与恢复自动选网。
- **拨号与接口**可修改 `network.wan` 的 APN、IP 类型、认证与账号；密码只经 stdin 传递、读取时不返回，保存后可选立即重拨。
- **短信中心**工具栏提供短信中心号码读写与单次 USSD 查询；非 UTF-8 回复按 UCS2 解码。
- **语音通话**提供呼叫等待与四类呼叫转移（`AT+CCFC` / `AT+CCWA`）。5G SA/VoNR 下没有 CS 注册，需运营商 XCAP（Ut）；基带返回 `+CME ERROR: 30` 时页面显示「不可用」并说明原因。
- **工程工具**温度卡显示 `AT+QTEMP` 的降频等级。

所有写操作先核对调用时读到的旧值（`expected` / `revision`），写入后读回；任一不一致即报错，不会覆盖别处的修改。验证入口：`tests/sdk-native.sh`（fake SDK，macOS/Linux）、`tests/services-host.sh`（宿主 jshn、假 UCI 与基带）。

### 推送借用现有 HTTPS

设备的 `dlink-cellular-events` procd 服务为有订阅的浏览器共享采样：`POST /cgi-bin/rg620-events` 用请求体传当前会话并核对 rpcd 对相应接口的读权限。流只传网络快照和短信变更信号，正文仍走原短信接口。每个设备保留一个短时流槽，其他标签和不具推送能力的旧后端自动走轮询。来电继续使用原有提醒路径。事件流由设备端采样触发，不依赖尚未证实能上报的基带回调。

批准部署时与前端一同安装 `out/cellular/`、刷新 rpcd ACL，并启动/启用 `dlink-cellular-events`。uhttpd 已有 CGI 路径和并发配置，无需另开端口。若经现有公网 Caddy 访问，保留现有认证，仅按需为 `/cgi-bin/rg620-events` 加一条精确路径；不改代理时仍可使用轮询。不要把会话 ID 放在 URL。

## 构建设备后端

原生部分需要匹配的 MT6990/T830 AArch64-musl 工具链、Quectel 开发头和运行库、MediaTek 语音头及对应机型的语音运行环境。通用 OpenWrt SDK 或仅有本仓库源码 不足以构建全部 C 程序。浏览代码、构建前端和 Go 网关不需要这些厂商文件。

在 Linux 编译机配置以下环境变量，均为已有 SDK 的绝对路径：

| 变量 | 指向 |
|---|---|
| `CC`、`STAGING_DIR` | 目标编译器 `aarch64-openwrt-linux-musl-gcc`、对应 OpenWrt 目标 staging 目录 |
| `VENDOR_INC` | 移远目标 include 根，内含 `mipc/msg/`、`mipc/common/` 和 `alsa/` |
| `RIL_INC`、`RIL_LIB` | `ql_nw.h` 与 `ql_sms.h` 所在目录；含 `libqlril.so`、`libmipc_msg.so`、`libasound.so.2` 和匹配 libc 的库目录 |
| `AT_INC` | 包含 `quectel_atcid_sender.h` 的 SDK 目录，默认 `VENDOR_INC`；`RIL_LIB` 还须包含 `libql_at.so` |
| `JSON_C_CFLAGS`、`JSON_C_LIBS` | 目标 json-c 的编译与链接参数；非默认搜索路径时分别指定 `-I…` 和 `-L… -ljson-c` |
| `SPEECH_OS` | `libspeech_drv/audio_big_sw/os`，内含 `include/speech_drv.h` 和 `system/audio-base.h` |
| `SPEECH_ROOT` | 匹配的语音运行环境根，含 `lib/`、`usr/lib/libspeech_drv.so` 和 `usr/lib/libaudioparamparser.so` |

从本包根目录执行，`out` 须为尚不存在的目录：

```sh
./tools/build-native.sh out
(
  cd backend/webvoice/gateway
  go test ./...
  CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -o ../../../out/webvoice/usr/sbin/dlink-webvoice .
)
```

Go 版本要求见 `backend/webvoice/gateway/go.mod`（1.26）。`out/cellular/` 和 `out/webvoice/` 是供打包的文件树，脚本不会连接或更改路由器。默认 Go 测试覆盖编解码与通话状态保护；若开发机装有 Chromium 和 playwright-core，可设置 `CHROMIUM_PATH`（浏览器路径）、`PW_CORE`（模块路径）与 `WEBVOICE_BROWSER_TEST=1`，再跑 `go test -count=1 ./...` 测试模拟双向语音。

设备运行还需要与原固件匹配的 `t830-quectel-runtime`；网页通话依赖 `t830-speech-runtime 0.1.0-r3`、对应内核音频支持和设备混音路由。厂商库、内核、基带、校准数据和设备证书均未附带，不能把本包直接刷入路由器。

## 许可与构建核对

蜂窝管理包附带的 MIT 文本在 `backend/cellular/root/usr/share/licenses/luci-app-dlink-cellular/LICENSE`。前端保留了 MT5700M/Semi 项目来源；其依赖见 `webui/package-lock.json`，Go 依赖见 `go.mod` 和 `go.sum`。本快照没有为前端或整包新增开源许可证，蜂窝子包的 MIT 声明不代表厂商 SDK 或整个工程的授权。

工程工具的验证入口见 `tests/engineering-*.sh` 和 `webui/tests/engineering-browser.cjs`，使用隔离的 OpenWrt、厂商 API 测试替身和合成数据，不需要连接路由器。其中 `engineering-sse-openwrt.sh` 用真实 rpcd/uhttpd 检查鉴权和流式响应；`engineering-scan-native.sh` 用测试回调验证扫描终态；`trace-native.sh`（需 `RIL_INC`）用测试回调验证事件抓取的通道、吞吐采样与计数增量。交叉构建、浏览器验证和实机操作分别验收。
