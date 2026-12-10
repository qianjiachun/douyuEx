const ArenaDefaultEndpoint = "wss://ws.douyuex.com/arena/ws";
class ArenaConnection {
    constructor(endpoint, room, handlers) {
        this.handlers = handlers;
        this.room = room;
        this.delay = 1000;
        this.url = new URL(endpoint);
        this.url.searchParams.set("room", room);
    }
    open() {
        const h = this.handlers;
        h.status("正在连接看台");
        try { this.socket = new WebSocket(this.url); } catch { this.disconnected(); return; }
        const ws = this.socket;
        this.deadline=setTimeout(()=>{
            if(this.established)ws.close();
            else h.local();
        },3000);
        ws.binaryType="arraybuffer";
        ws.onopen = () => this.send({type:"join", version:3, seatCapacity:Arena_catalog().capacity, profile:h.profile(), resume:this.token});
        ws.onmessage = e => {
            if (!h.valid()) return;
            let data;
            try { data = typeof e.data==="string" ? JSON.parse(e.data) : Arena_catalog().decodeReactions(new DataView(e.data)); }
            catch { ws.close(1002,"invalid frame"); return; }
            if(data?.type==="pong"){
                const rtt=Date.now()-data.at;
                if(rtt>=0 && rtt<(this.bestRtt??Infinity)){this.bestRtt=rtt;this.offset=data.now-(data.at+rtt/2);}
                return;
            }
            if (!data) return;
            const catalog = Arena_catalog();
            if (data.type === "occupied") {
                if(catalog.blockAt(data.seat) && data.profile) h.change(data.seat,catalog.seatProfile(data.profile));
                h.rejected(data.seat);h.refresh();return;
            }
            if (data.type === "seat" && catalog.blockAt(data.seat)) return h.seated(data.seat);
            if (data.type !== "snapshot" && data.type !== "patch") return;
            if (!Array.isArray(data.seats) || data.seats.length > catalog.capacity) return;
            if (data.type === "snapshot") {
                if (data.version !== 3 || String(data.room) !== this.room) { ws.close(1000,"version"); h.status("请更新同场服务器"); return; }
                if(!Number.isInteger(data.seq)||!Number.isFinite(data.now)||!Number.isInteger(data.count)||
                    !data.token||!data.seats.every(row=>Array.isArray(row)&&catalog.blockAt(row[0])&&row[1]))return;
                clearTimeout(this.deadline);clearTimeout(this.reconnectExpiry);this.reconnectExpiry=null;this.established=true;
                this.seq = data.seq;this.bestRtt=Infinity;this.offset=data.now-Date.now();
                clearInterval(this.clockTimer);
                const ping=()=>this.send({type:"ping",at:Date.now()});ping();
                this.clockTimer=setInterval(ping,15000);
                this.syncing = false;
                this.token = data.token;
                this.ready = true;
                this.seatCapacity=Number.isInteger(data.seatCapacity)?Math.min(data.seatCapacity,catalog.capacity):catalog.legacyCapacity;
                this.reactions = new Set(Array.isArray(data.reactions) ? data.reactions : ["clap","scarf","wave"]);
                this.delay = 1000;
                h.reset();
            } else {
                if (!this.ready || this.syncing || data.seq <= this.seq) return;
                if (data.seq !== this.seq + 1) {
                    this.syncing = true;
                    this.send({type:"sync"});
                    return;
                }
                this.seq = data.seq;
            }
            for (const [id, profile] of data.seats) {
                if (catalog.blockAt(id)) h.change(id, profile ? catalog.seatProfile(profile) : null);
            }
            if (data.type === "snapshot") {
                h.resumed(catalog.blockAt(data.seat) ? data.seat : null);
                this.send({type:"profile", profile:h.profile()});
            }
            if (Array.isArray(data.events)) for (const [id,kind,time,detail] of data.events) {
                if (catalog.blockAt(id) && catalog.reactions.includes(kind) && Number.isFinite(time))
                    h.effect(id,kind,Math.max(0,Date.now()+this.offset-time),detail,time);
            }
            h.status("同场 " + data.count + " 人");
            if(data.type==="snapshot")h.refresh();else if(data.seats.length)h.refresh(data.seats.map(row=>row[0]));
        };
        ws.onclose = e => {
            this.ready = false;clearInterval(this.clockTimer);clearTimeout(this.deadline);
            if (e.code === 4001) { clearTimeout(this.reconnectExpiry);h.status("本馆已满"); h.full(); return; }
            this.disconnected();
        };
        ws.onerror = () => ws.close();
    }
    disconnected() {
        if (this.closed) return;
        if (!this.established) return this.handlers.local();
        this.ready = false;
        this.reconnectExpiry??=setTimeout(()=>this.handlers.local(),60000);
        this.handlers.offline();
        this.handlers.status("同场断开 · 正在重连");
        this.timer = setTimeout(() => this.open(), this.delay);
        this.delay = Math.min(this.delay*2, 15000);
    }
    send(data) {
        if ((data.type!=="leave" && !this.handlers.valid()) || this.socket?.readyState !== WebSocket.OPEN) return false;
        this.socket.send(JSON.stringify(data));
        return true;
    }
    close() {
        this.closed = true;
        clearTimeout(this.timer);clearTimeout(this.reconnectExpiry);clearTimeout(this.deadline);clearInterval(this.clockTimer);
        this.send({type:"leave"});
        if (this.socket) {
            this.socket.onmessage = this.socket.onclose = this.socket.onerror = this.socket.onopen = null;
            this.socket.close();
        }
    }
}
