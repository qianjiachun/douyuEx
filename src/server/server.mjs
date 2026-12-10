import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { isIP, SocketAddress } from "node:net";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { Sender, WebSocketServer, WebSocket } from "ws";

import createVenue from "./venue.cjs";
const venue = createVenue();
const capacity = venue.capacity;
const clientsPerArena = Number(process.env.ARENA_CAPACITY || 10000);
if (!Number.isInteger(clientsPerArena) || clientsPerArena < 1 || clientsPerArena > 10000) {
    throw new Error("ARENA_CAPACITY must be between 1 and 10000");
}
const rooms = new Map();
const maxConnectionsPerIp = 30;
const connectionsPerIp = new Map();
const trustLocalProxy = process.env.ARENA_TRUST_PROXY === "1";
let slowConnections=0;
if(process.send){
    const lag=monitorEventLoopDelay({resolution:10});lag.enable();
    let cpu=process.cpuUsage(),last=performance.now();
    process.on("message",msg=>{
        if(msg!=="metrics")return;
        const now=performance.now(),used=process.cpuUsage(cpu);
        process.send({rss:process.memoryUsage().rss,cpu:(used.system+used.user)/(10*(now-last)),lag:lag.percentile(95)/1e6,slowConnections});
        lag.reset();cpu=process.cpuUsage();last=now;
    });
}
const resumes = new Map();
const validSeat = id => Number.isInteger(id) && id >= 0 && id < capacity;
const actions = new Set(venue.reactions);
const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function createHall(room) {
    const hall = { room, people: new Map(), members: new Set(), sockets: new Set(), dirty: new Map(), events: [], membershipChanged: false, lastWave: 0, lastMachineOh: -1 };
    hall.seq = 0;
    rooms.set(room, hall);
    return hall;
}

function release(person) {
    clearTimeout(person.expiry);
    const hall = person.hall;
    if (person.seat !== null) {
        hall.people.delete(person.seat);
        hall.dirty.set(person.seat, null);
        hall.snapshot = null;
    }
    hall.members.delete(person);
    resumes.delete(person.token);
    if (!hall.members.size) {
        rooms.delete(hall.room);
    }
}

function snapshot(socket, person) {
    const hall = person.hall;
    // Older v3 viewers validate every seat in a snapshot against their catalog.
    hall.snapshot ??= new Map();
    const limit=socket.data.seatCapacity;
    if (!hall.snapshot.has(limit)) {
        const seats=[];
        for(const [id,occupant] of hall.people)if(id<limit)seats.push([id,occupant.profile]);
        hall.snapshot.set(limit,JSON.stringify(seats));
    }
    const header = JSON.stringify({type:"snapshot",version:3,room:hall.room,seq:hall.seq,
        seat:person.seat,seatCapacity:limit,token:person.token,count:hall.sockets.size,now:Date.now(),reactions:venue.reactions,
        events:[...(hall.wave && Date.now()-hall.wave[2]<7200 ? [hall.wave] : []),
            ...(hall.light && Date.now()-hall.light.start<6000 ? [...hall.light.events.values()] : [])]});
    const packet=header.slice(0,-1)+',"seats":'+hall.snapshot.get(limit)+'}';
    if(socket.bufferedAmount+Buffer.byteLength(packet)>2*1024*1024){
        slowConnections++;socket.terminate();return;
    }
    socket.send(packet);
}
function join(socket, data) {
    if (data.version !== 3) return socket.close(1002, "arena v3 required");
    const room = socket.data.room;
    socket.data.seatCapacity = Number.isInteger(data.seatCapacity) && data.seatCapacity >= capacity ? capacity : venue.legacyCapacity;
    let person = resumes.get(data.resume);
    if (person && (person.hall.room !== room || person.socket)) person = null;
    if(person && person.seat>=socket.data.seatCapacity){release(person);person=null;}
    if (!person) {
        const hall = rooms.get(room) || createHall(room);
        if (hall.members.size >= clientsPerArena) return socket.close(4001, "room full");
        person = { hall, seat: null, profile: venue.seatProfile(data.profile), token: randomUUID(), lastAction: 0 };
        hall.members.add(person);
        resumes.set(person.token, person);
    }
    clearTimeout(socket.data.handshake);
    clearTimeout(person.expiry);
    person.socket = socket;
    socket.data.person = person;
    const hall = person.hall;
    hall.sockets.add(socket);
    hall.membershipChanged = true;
    snapshot(socket, person);
}

const server = createServer((req, res) => {
    const healthy = req.url === "/arena/health";
    res.writeHead(healthy ? 200 : 404, { "Content-Type": "text/plain" });
    res.end(healthy ? "ok" : "Not found");
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });

function normalizeIp(address) {
    const family = isIP(address);
    if (family === 4) return address;
    if (family !== 6) return undefined;
    const ipv6 = new SocketAddress({ address, family: "ipv6" }).address;
    if (ipv6.startsWith("::ffff:") && isIP(ipv6.slice(7)) === 4) return ipv6.slice(7);
    return ipv6;
}

function clientIp(req) {
    const peerIp = normalizeIp(req.socket.remoteAddress);
    if (trustLocalProxy && (peerIp === "127.0.0.1" || peerIp === "::1")) {
        const forwarded = req.headers["x-real-ip"];
        if (typeof forwarded === "string" && !forwarded.includes("%")) {
            return normalizeIp(forwarded.trim()) || peerIp;
        }
    }
    return peerIp;
}

function rejectUpgrade(stream, status) {
    stream.once("error", () => stream.destroy());
    stream.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

server.on("upgrade", (req, stream, head) => {
    let url;
    try { url = new URL(req.url, "http://localhost"); } catch { return stream.destroy(); }
    const room = url.searchParams.get("room");
    const origin = req.headers.origin;
    if (url.pathname !== "/arena/ws" || !/^\d{1,14}$/.test(room || "") ||
        (origin && origin !== "https://www.douyu.com" && !localOrigin.test(origin))) {
        return rejectUpgrade(stream, "403 Forbidden");
    }
    const ip = clientIp(req);
    if (!ip) return stream.destroy();
    const connectionCount = connectionsPerIp.get(ip) || 0;
    if (connectionCount >= maxConnectionsPerIp) {
        return rejectUpgrade(stream, "429 Too Many Requests");
    }
    sockets.handleUpgrade(req, stream, head, socket => {
        connectionsPerIp.set(ip, connectionCount + 1);
        socket.data = { room: String(Number(room)), stream, person: null, window: 0, requests: 0, alive: true };
        socket.data.handshake = setTimeout(() => socket.close(1008, "join timeout"), 6000);
        socket.on("error", () => socket.terminate());
        socket.on("pong", () => { socket.data.alive = true; });
        socket.on("message", raw => handleMessage(socket, raw));
        socket.once("close", () => {
            const remaining = connectionsPerIp.get(ip) - 1;
            if (remaining === 0) connectionsPerIp.delete(ip);
            else connectionsPerIp.set(ip, remaining);
            handleClose(socket);
        });
    });
});
function handleMessage(socket, raw) {
    const now = Date.now();
    const state = socket.data;
    if (now - state.window > 1000) { state.window = now; state.requests = 0; }
    if (++state.requests > 16) return socket.close(1008, "rate");
    let data;
    try { data = JSON.parse(raw); } catch { return socket.close(1003, "json"); }
    if (!data || typeof data !== "object") return socket.close(1003, "message");
    const person = state.person;
    if (!person) {
        if (data.type === "join") join(socket, data);
        else socket.close(1008, "join first");
        return;
    }
    const hall = person.hall;
    if(data.type === "sync") {
        if(now-(state.lastSync || 0)>2000){state.lastSync=now;snapshot(socket,person);}
        else if(!state.syncTimer)state.syncTimer=setTimeout(()=>{
            state.syncTimer=null;
            if(socket.readyState===WebSocket.OPEN)snapshot(socket,person);
        },2000);
        return;
    }
    if (data.type === "ping" && Number.isFinite(data.at)){
        socket.send(JSON.stringify({type:"pong",at:data.at,now}));return;
    }
    if (data.type === "leave") { state.left = true; handleClose(socket); return socket.close(1000); }
    if (data.type === "profile") {
        person.profile = venue.seatProfile(data.profile);
        if (person.seat !== null) hall.dirty.set(person.seat, person.profile);
        if (person.seat !== null) hall.snapshot = null;
        return;
    }
    if (data.type === "claim" && validSeat(data.seat) && data.seat<state.seatCapacity) {
        if (data.seat !== person.seat && hall.people.has(data.seat)) {
            return socket.send(JSON.stringify({type:"occupied",seat:data.seat,profile:hall.people.get(data.seat).profile}));
        }
        if (person.seat !== null) {
            hall.people.delete(person.seat);
            hall.dirty.set(person.seat, null);
        }
        person.seat = data.seat;
        hall.people.set(person.seat, person);
        hall.dirty.set(person.seat, person.profile);
        hall.snapshot = null;
        socket.send(JSON.stringify({ type: "seat", seat: person.seat }));
    } else if (data.type === "react" && person.seat !== null && actions.has(data.kind) && now - person.lastAction >= venue.reactionIntervalMs) {
        if (data.kind === "wave") {
            if (now - hall.lastWave < 7200) return;
            hall.lastWave = now;
        }
        const event=[person.seat,data.kind,now];
        if(data.kind==="flag"){
            if(!person.profile.teamBadgeId)return;
            event.push(person.profile.teamBadgeId);
        }
        // A JSON patch can contain a shout and a subsequent outfit or seat change.
        if(data.kind==="lightwave" || data.kind==="lightjoin"){
            const active=hall.light && now-hall.light.start<6000;
            if(data.kind==="lightwave"){
                if(active)return;
                hall.light={start:now,events:new Map()};
            }else if(!active || hall.light.events.has(person.seat))return;
            hall.light.events.set(person.seat,event);
        }
        if(data.kind==="oh")event.push(venue.ohVoice(person.profile));
        if(data.kind==="machineoh"){
            const sample=hall.lastMachineOh<0?Math.floor(Math.random()*3):
                (hall.lastMachineOh+1+Math.floor(Math.random()*2))%3;
            hall.lastMachineOh=sample;
            event.push(sample);
        }
        if(data.kind==="wave"){event.push(hall.direction===1?-1:1);hall.direction=event[3];hall.wave=event;}
        person.lastAction=now;
        hall.events.push(event);
    }
}
function handleClose(socket) {
    clearTimeout(socket.data.handshake);clearTimeout(socket.data.syncTimer);
    const person = socket.data.person;
    if (!person) return;
    socket.data.person = null;
    person.socket = null;
    person.hall.sockets.delete(socket);
    person.hall.membershipChanged = true;
    if (socket.data.left) release(person);
    else person.expiry = setTimeout(() => release(person), 60000);
}
setInterval(() => {
    for (const socket of sockets.clients) {
        if (!socket.data.alive) { socket.terminate(); continue; }
        socket.data.alive = false;
        socket.ping();
    }
}, 30000).unref();

setInterval(() => {
    for (const hall of rooms.values()) {
        if (!hall.dirty.size && !hall.events.length && !hall.membershipChanged) continue;
        const seq=++hall.seq, count=hall.sockets.size, now=Date.now();
        const binary=hall.events.length>0 && !hall.dirty.size && !hall.events.some(event=>event[1]==="flag"||event[1]==="machineoh");
        const msg=binary ? Buffer.from(venue.encodeReactions(seq,count,hall.events,now)) :
            Buffer.from(JSON.stringify({type:"patch",seq,count,now,seats:[...hall.dirty],events:hall.events}));
        const frame=Buffer.concat(Sender.frame(msg,{fin:true,opcode:binary?2:1,mask:false}));
        for (const socket of hall.sockets) {
            if (socket.readyState !== WebSocket.OPEN) continue;
            if (socket.bufferedAmount + frame.length > 2 * 1024 * 1024) { slowConnections++; socket.terminate(); }
            else socket.data.stream.write(frame);
        }
        hall.dirty.clear();
        hall.events.length = 0;
        hall.membershipChanged = false;
    }
}, 100);
const host = process.env.ARENA_HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8787);
server.listen(port, host, () => console.log("DouyuEx Arena listening at http://" + host + ":" + server.address().port));

