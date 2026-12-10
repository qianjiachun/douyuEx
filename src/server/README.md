# 斗鱼观赛场馆同步服务

## 1. 安装并启动 Node 项目

解压发布包，把整个 `server/` 目录上传到宝塔，例如 `/www/wwwroot/douyuex-arena/server`，包括隐藏文件 `.npmrc`。在宝塔的软件商店安装 Node.js 版本管理器，选择 Node.js 22 LTS。在服务器终端执行

```sh
cd /www/wwwroot/douyuex-arena/server
npm i
```

在宝塔「网站 → Node 项目 → 添加 Node 项目」中选择上面的目录和同一 Node 版本，启动选项选 `start`（终端等效命令为 `npm run start`），端口填 `8787`，使用一个进程。启动后执行 `curl -fsS http://127.0.0.1:8787/arena/health`，应返回 `ok`。8787 供本机 Nginx 使用。

## 2. 配置域名和 WebSocket 反向代理

将 `ws.douyuex.com` 的 DNS 指向这台服务器，在宝塔中绑定该子域名，配置覆盖 `ws.douyuex.com` 的 HTTPS 证书并放行公网 443。打开该站点「设置 → 配置文件」，在提供 HTTPS 的 `server { ... }` 块内添加以下两个 location，然后保存、检查配置并重载 Nginx。

```nginx
location = /arena/ws {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 90s;
    proxy_send_timeout 90s;
}

location = /arena/health {
    proxy_pass http://127.0.0.1:8787;
}
```

宝塔的 `start` 启动脚本会自动设置 `ARENA_TRUST_PROXY=1`，让场馆服务使用本机 Nginx 写入的 `X-Real-IP`。重载 Nginx 后，在宝塔重启 Node 项目。用于直连时，可运行 `node server.mjs`，默认按 TCP 对端 IP 计数。

## 3. 确认公网连接

执行 `curl -fsS https://ws.douyuex.com/arena/health`，应返回 `ok`。再安装配套的 `douyuex.user.js`，打开斗鱼播放器的精灵球菜单，选择第一项「场馆模式」。左上角应显示「在线模式」及「同场 … 人」。浏览器开发者工具的 Network → WS 可看到 `/arena/ws?room=…` 返回 HTTP 101，首个服务端数据帧为 `snapshot`。用两个窗口进同一直播间，即可验证同一座位的占用状态。

如果本机返回 `ok` 而公网返回 404，检查这两段 location 所在的 HTTPS 站点以及 Nginx 是否已重载。502 时检查 Node 项目的日志、监听端口和运行状态。如果域名前有 CDN，需对 `/arena/ws` 开启 WebSocket 转发。

每次进场都先尝试 `wss://ws.douyuex.com/arena/ws`。首次连接失败或 3 秒内未收到有效快照时进入离线模式。观众可在本次入场期间手动切换模式。已建立过的连接意外断开时会尝试重连，持续 60 秒仍未恢复则切到离线。

## 容量与重启

同一个客户端 IP 在所有直播间合计最多维持 30 个场馆 WebSocket。握手成功即占用名额，包括尚未发送加入消息的连接。第 31 个连接在握手时收到 HTTP 429。连接关闭时立即释放该 IP 的名额。

每个数字直播间只有一个场馆。默认上限为 10,000 人，浏览地图和意外断线后的 60 秒均占用名额。已满时返回 WebSocket 关闭码 4001，新观众可重试、进入本地看台或返回直播。主动退出立即释放名额和座位。每间房独立维护座位、增量序号和重连凭证。界面在线数只计当前在线连接。

服务默认绑定本机，支持通过 `PORT`、`ARENA_HOST` 配置监听地址。`ARENA_CAPACITY` 可将单房上限调低到 1 至 10,000 之间。当前使用一个 Node 进程保存状态。重启后客户端会重新加入并尝试原座。

协议版本为 v3。座位目录在构建时嵌入前端。普通席和 S01 至 S12 沿用原座位编号，新增 S13 至 S38 形成环场包厢层。包厢编号和每间两排六座为模拟布局。新版客户端和服务器通过加入消息及快照中的 `seatCapacity` 协商可选座位范围。在线落座新增包厢需要同时更新客户端和服务器，离线可选全部包厢。加入时取得座位快照，占座变更按序发送。举队旗动作携带发起时的队牌 ID，以 JSON 帧发送。直播和弹幕由斗鱼直达浏览器。

更新已有服务时，上传新版 `server/` 并重启宝塔中的 Node 项目。同场观众使用新版脚本即可看到彼此的男女形象和球衣号码，听到对应音色的「哦」，也能看到从观众座位投向舞台的道具。场馆 v2 增加眼镜与为时六秒的看台灯浪，发起和参与事件按房间同步。客户端根据快照的 `reactions` 启用灯浪；断线恢复时会收到仍在进行的灯浪。

上线主队功能时，先更新场馆服务，再发布新版用户脚本。有斗鱼战队配置的房间支持在场馆选择官方主队，已落座观众可举队旗并计入主队分布。客户端根据快照的 `reactions` 是否含 `flag` 启用在线举旗。

在线「玩机器哦」由服务端在三段音频中选一段，排除房间上一次的选段。选段编号随 JSON 动作帧广播，更新服务端和用户脚本后，同场观众会收到相同的选段。

运行 `npm test` 验证目录、抢座、换座、重连与房间隔离。运行 `npm run benchmark` 在回环地址启动独立服务，依次建立 1,000、5,000 和 10,000 个真实 WebSocket 连接，默认运行 30 分钟。输出的带宽是应用层有效载荷，CPU 百分比按单核计。生产机器的出口还需要容纳 TCP、WebSocket 和 TLS 开销。
