import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {WebSocket} from "ws";
import createVenue from "./venue.cjs";

const wire=createVenue();
const connectionsPerIp = 30;
function decode(raw,binary){
    return binary ? wire.decodeReactions(new DataView(raw.buffer,raw.byteOffset,raw.byteLength)) : JSON.parse(raw);
}
test("seat catalog matches the tier plan",()=>{
    const v=createVenue(), ids=new Set();
    for (const [tier,start,end] of [[0,101,120],[1,201,238],[2,301,324]]) {
        const blocks=v.blocks.filter(b=>b.tier===tier);
        assert.deepEqual([...new Set(blocks.map(b=>b.section))].sort((a,b)=>a-b),Array.from({length:end-start+1},(_,i)=>start+i));
    }
    for(const b of v.blocks)for(let i=b.first;i<b.first+b.count;i++){
        assert.equal(v.blockAt(i),b);const p=v.seat(i);
        assert(Number.isFinite(p.x+p.y+p.z));ids.add(i);
    }
    const boxes=v.blocks.filter(b=>b.tier===3);
    assert.deepEqual(boxes.map(b=>b.section),Array.from({length:38},(_,i)=>"S"+String(i+1).padStart(2,"0")));
    assert.equal(boxes[0].first,11274);assert.equal(boxes[12].first,11418);
    assert.equal(v.legacyCapacity,11418);assert.equal(v.capacity,11730);
    for(const b of boxes){assert.equal(b.count,12);assert.equal(b.shape.rows,2);}
    assert.deepEqual(Object.values(v.palette).map(colors=>colors.length),[10,12,24,24]);
    assert.equal(v.profile({jersey:4}).gender,0);
    assert.equal(v.ohVoice(v.profile({gender:0,shirtNumber:8})),0);
    assert.equal(v.ohVoice(v.profile({gender:1,shirtNumber:8})),1);
    assert.equal(v.ohVoice(v.profile({gender:1,shirtNumber:9})),2);
    assert(v.reactions.includes("machineoh"));
    assert(v.reactions.includes("flag"));
    assert.equal(v.seatProfile({teamBadgeId:412}).teamBadgeId,412);
    for(const teamBadgeId of [0,-1,2.5,Infinity,Number.MAX_SAFE_INTEGER+1,"412",null]){
        assert.equal(v.seatProfile({teamBadgeId}).teamBadgeId,undefined);
    }
    assert.equal(ids.size,v.capacity);assert.equal(v.blockAt(v.capacity),null);
});
test("spectating, contention, profile, switch, resume, release and fan-out",{timeout:110000},async t=>{
    const proc = spawn(process.execPath, [fileURLToPath(new URL("server.mjs", import.meta.url))], {
        env: { ...process.env, PORT: "0", ARENA_HOST: "127.0.0.1", ARENA_TRUST_PROXY: "1" },
        stdio: ["ignore", "pipe", "inherit"]
    });
    const clients=[];t.after(()=>{for(const c of clients)c.ws.terminate();proc.kill();});
    const [line]=await once(proc.stdout,"data"), port=String(line).trim().split(":").at(-1);
    assert.equal(await (await fetch("http://127.0.0.1:"+port+"/arena/health")).text(),"ok");
    async function open(room, resume, seatCapacity, ip) {
        const options = ip ? { headers: { "X-Real-IP": ip } } : undefined;
        const ws = new WebSocket("ws://127.0.0.1:" + port + "/arena/ws?room=" + room, options);
        const c={ws,messages:[],send:m=>ws.send(JSON.stringify(m))};
        clients.push(c);
        c.wait=async filter=>{
            const stop=Date.now()+6000;
            while(Date.now()<stop){
                const i=c.messages.findIndex(filter);if(i>=0)return c.messages.splice(i,1)[0];
                await new Promise(r=>setTimeout(r,12));
            }
            throw Error("message timeout");
        };
        ws.on("message",(s,binary)=>c.messages.push(decode(s,binary)));
        await once(ws,"open");c.send({type:"join",version:3,profile:{name:"申城",jersey:4,shirtNumber:67},resume,seatCapacity});
        c.snapshot=await c.wait(m=>m.type==="snapshot");return c;
    }
    const a=await open(6657),b=await open(6657),other=await open(6658);
    assert.equal(a.snapshot.seat,null);assert.deepEqual(b.snapshot.seats,[]);
    a.send({type:"claim",seat:125});await a.wait(m=>m.type==="seat");
    b.send({type:"claim",seat:125});await b.wait(m=>m.type==="occupied");
    const patch=await b.wait(m=>m.seats?.some(([id,p])=>id===125&&p?.name==="申城"));
    assert.equal(patch.seats[0][1].jersey,4);
    assert.equal(patch.seats[0][1].shirtNumber,67);
    b.send({type:"claim",seat:126});await b.wait(m=>m.type==="seat");
    b.send({type:"claim",seat:125});await b.wait(m=>m.type==="occupied");
    a.send({type:"profile",profile:{name:"主场",hat:1,shirtNumber:8,gender:1}});await b.wait(m=>m.seats?.some(([id,p])=>id===125&&p?.hat===1&&p.shirtNumber===8&&p.gender===1));
    assert.deepEqual(a.snapshot.reactions,wire.reactions);
    const stamped=wire.reactions.filter(kind=>kind!=="flag").map((kind,id)=>[id,kind,1000]);
    assert.deepEqual(wire.decodeReactions(new DataView(wire.encodeReactions(4,2,stamped,1111))).events.map(e=>e.slice(0,3)),stamped);
    a.send({type:"react",kind:"oh"});b.send({type:"react",kind:"house"});
    for(const receiver of [a,b]){
        const heard=new Set();
        while(heard.size<2){
            const batch=await receiver.wait(m=>m.events?.length);
            for(const [id,kind] of batch.events)heard.add(id+":"+kind);
        }
        assert.deepEqual(heard,new Set(["125:oh","126:house"]));
    }
    b.send({type:"react",kind:"tomato"});
    await new Promise(resolve=>setTimeout(resolve,wire.reactionIntervalMs+20));
    assert.ok(!a.messages.some(m=>m.events?.some(([id,kind])=>id===126&&kind==="tomato")));
    a.send({type:"react",kind:"wave"});
    await b.wait(m=>m.events?.some(([id,k])=>id===125&&k==="wave"));
    assert(!other.messages.some(m=>m.seats?.length||m.events?.length));
    other.send({type:"claim",seat:125});
    await other.wait(m=>m.type==="seat" && m.seat===125);
    b.send({type:"sync"});
    const sync=await b.wait(m=>m.type==="snapshot");
    assert.equal(sync.room,"6657");assert(sync.seq>0);
    assert(sync.seats.some(([id,p])=>id===125&&p.name==="主场"&&p.shirtNumber===8&&p.gender===1));
    await new Promise(resolve=>setTimeout(resolve,wire.reactionIntervalMs+20));
    a.send({type:"react",kind:"lightwave"});
    await b.wait(m=>m.events?.some(([id,k])=>id===125&&k==="lightwave"));
    b.send({type:"react",kind:"lightjoin"});
    await a.wait(m=>m.events?.some(([id,k])=>id===126&&k==="lightjoin"));
    await new Promise(resolve=>setTimeout(resolve,wire.reactionIntervalMs+20));
    a.send({type:"react",kind:"machineoh"});
    const firstMachine=await b.wait(m=>m.events?.some(([id,k])=>id===125&&k==="machineoh"));
    const firstSample=firstMachine.events.find(([id,k])=>id===125&&k==="machineoh")[3];
    assert(Number.isInteger(firstSample)&&firstSample>=0&&firstSample<3);
    await new Promise(resolve=>setTimeout(resolve,wire.reactionIntervalMs+20));
    b.send({type:"react",kind:"machineoh"});
    const secondMachine=await a.wait(m=>m.events?.some(([id,k])=>id===126&&k==="machineoh"));
    const secondSample=secondMachine.events.find(([id,k])=>id===126&&k==="machineoh")[3];
    assert.notEqual(secondSample,firstSample);
    const observer=await open(6657);
    assert.deepEqual(observer.snapshot.events.filter(e=>e[1].startsWith("light")).map(e=>e.slice(0,2)),[[125,"lightwave"],[126,"lightjoin"]]);
    observer.ws.close();
    const gone=once(a.ws,"close");a.ws.terminate();await gone;
    const wrongRoom=await open(6658,a.snapshot.token);
    assert.equal(wrongRoom.snapshot.seat,null);assert.notEqual(wrongRoom.snapshot.token,a.snapshot.token);
    const resumed=await open(6657,a.snapshot.token);assert.equal(resumed.snapshot.seat,125);
    resumed.send({type:"claim",seat:127});await resumed.wait(m=>m.type==="seat");
    await b.wait(m=>m.seats?.some(([id,p])=>id===125&&p===null)&&m.seats.some(([id,p])=>id===127&&p));
    resumed.send({type:"leave"});await b.wait(m=>m.seats?.some(([id,p])=>id===127&&p===null));
    const suite=wire.capacity-1, originalSuite=wire.legacyCapacity-1;
    const current=await open(8080,null,wire.capacity);
    assert.equal(current.snapshot.seatCapacity,wire.capacity);
    current.send({type:"claim",seat:suite});await current.wait(m=>m.type==="seat"&&m.seat===suite);
    const legacy=await open(8080);
    assert.equal(legacy.snapshot.seatCapacity,wire.legacyCapacity);
    assert.deepEqual(legacy.snapshot.seats,[]);
    legacy.send({type:"claim",seat:suite-1});
    legacy.send({type:"sync"});assert.equal((await legacy.wait(m=>m.type==="snapshot")).seat,null);
    legacy.send({type:"claim",seat:originalSuite});await legacy.wait(m=>m.type==="seat"&&m.seat===originalSuite);
    current.send({type:"sync"});const shared=await current.wait(m=>m.type==="snapshot");
    assert.deepEqual(shared.seats.map(([id])=>id).sort((x,y)=>x-y),[originalSuite,suite]);
    const load=Number(process.env.ARENA_TEST_CLIENTS||0);
    if(load){
        const crowd=[];
        while(crowd.length<load){
            const start=crowd.length;
            const group = await Promise.all(Array.from({ length: Math.min(32, load - start) }, (_, index) => {
                const ip = "2001:db8::" + (Math.floor((start + index) / connectionsPerIp) + 1).toString(16);
                return open(9000, undefined, undefined, ip);
            }));
            await Promise.all(group.map(async(c,i)=>{c.send({type:"claim",seat:start+i});await c.wait(m=>m.type==="seat");}));
            crowd.push(...group);
        }
        const start=Date.now();crowd[0].send({type:"react",kind:"clap"});
        await Promise.all(crowd.map(c=>c.wait(m=>m.events?.some(([id,k])=>id===0&&k==="clap"))));
        console.log(load+" seated clients received clap in "+(Date.now()-start)+" ms");
    }
});

test("team flags are private to their room and retain the action-time team", {timeout:10000}, async t=>{
    const proc=spawn(process.execPath,[fileURLToPath(new URL("server.mjs",import.meta.url))],{
        env:{...process.env,PORT:"0",ARENA_HOST:"127.0.0.1"},stdio:["ignore","pipe","inherit"]
    });
    const sockets=[];t.after(()=>{for(const socket of sockets)socket.terminate();proc.kill();});
    const [line]=await once(proc.stdout,"data"),port=String(line).trim().split(":").at(-1);
    async function open(room,teamBadgeId){
        const ws=new WebSocket("ws://127.0.0.1:"+port+"/arena/ws?room="+room),packets=[];
        sockets.push(ws);
        ws.on("message",(raw,binary)=>packets.push({packet:decode(raw,binary),binary}));
        await once(ws,"open");
        const send=data=>ws.send(JSON.stringify(data));
        async function wait(predicate){
            for(let i=0;i<400;i++){
                const index=packets.findIndex(predicate);
                if(index>=0)return packets.splice(index,1)[0];
                await delay(10);
            }
            assert.fail("Expected a venue packet");
        }
        send({type:"join",version:3,profile:{teamBadgeId}});
        const snapshot=await wait(({packet})=>packet.type==="snapshot");
        return {send,wait,packets,snapshot:snapshot.packet};
    }
    const sender=await open(6979222,412),viewer=await open(6979222),outside=await open(601514);
    assert(sender.snapshot.reactions.includes("flag"));
    sender.send({type:"claim",seat:42});
    await sender.wait(({packet})=>packet.type==="seat"&&packet.seat===42);
    const joinPatch=await viewer.wait(({packet})=>packet.seats?.some(([id,look])=>id===42&&look?.teamBadgeId===412));
    assert.equal(joinPatch.packet.seats.find(([id])=>id===42)[1].teamBadgeId,412);
    sender.send({type:"react",kind:"flag",teamBadgeId:424});
    for(const receiver of [sender,viewer]){
        const {packet,binary}=await receiver.wait(({packet})=>packet.events?.some(event=>event[1]==="flag"));
        assert.equal(binary,false);
        assert.deepEqual(packet.events.map(([seat,kind,,team])=>[seat,kind,team]),[[42,"flag",412]]);
    }
    assert(!outside.packets.some(({packet})=>packet.events?.some(event=>event[1]==="flag")));
    await delay(wire.reactionIntervalMs+20);
    sender.send({type:"react",kind:"flag"});
    sender.send({type:"profile",profile:{teamBadgeId:424}});
    const update=await viewer.wait(({packet})=>packet.events?.some(event=>event[1]==="flag")&&
        packet.seats?.some(([id,look])=>id===42&&look?.teamBadgeId===424));
    assert.equal(update.packet.events[0][3],412);
    sender.send({type:"leave"});
    await viewer.wait(({packet})=>packet.seats?.some(([id,look])=>id===42&&look===null));
});

test("per-IP WebSocket limits span rooms and release on close", { timeout: 12000 }, async t => {
    async function startServer(t, trustProxy) {
        const proc = spawn(process.execPath, [fileURLToPath(new URL("server.mjs", import.meta.url))], {
            env: { ...process.env, PORT: "0", ARENA_HOST: "127.0.0.1", ARENA_TRUST_PROXY: trustProxy ? "1" : "0" },
            stdio: ["ignore", "pipe", "inherit"]
        });
        const sockets = [];
        t.after(() => {
            for (const ws of sockets) ws.terminate();
            proc.kill();
        });
        const [line] = await once(proc.stdout, "data");
        const port = String(line).trim().split(":").at(-1);
        return (room, ip) => new Promise((resolve, reject) => {
            const options = ip ? { headers: { "X-Real-IP": ip } } : undefined;
            const ws = new WebSocket("ws://127.0.0.1:" + port + "/arena/ws?room=" + room, options);
            sockets.push(ws);
            ws.once("error", reject);
            ws.once("open", () => resolve({ status: 101, ws }));
            ws.once("unexpected-response", (_request, response) => {
                response.resume();
                resolve({ status: response.statusCode });
                ws.terminate();
            });
        });
    }

    await t.test("trusted proxy separates clients and normalizes addresses", async t => {
        const dial = await startServer(t, true);
        const ip = "198.51.100.10";
        const active = await Promise.all(Array.from({ length: connectionsPerIp }, () => dial(6657, ip)));
        for (const connection of active) assert.equal(connection.status, 101);
        assert.equal((await dial(6658, "::ffff:c633:640a")).status, 429);
        assert.equal((await dial(6658, "198.51.100.11")).status, 101);

        const gracefulClose = once(active[0].ws, "close");
        active[0].ws.close();
        await gracefulClose;
        assert.equal((await dial(6658, ip)).status, 101);

        const abruptClose = once(active[1].ws, "close");
        active[1].ws.terminate();
        await abruptClose;
        let replacement = await dial(6658, ip);
        for (let retry = 0; replacement.status === 429 && retry < 20; retry++) {
            await delay(10);
            replacement = await dial(6658, ip);
        }
        assert.equal(replacement.status, 101);
        assert.equal((await dial(6657, ip)).status, 429);

        const direct = await Promise.all(Array.from({ length: connectionsPerIp }, () => dial(6657)));
        for (const connection of direct) assert.equal(connection.status, 101);
        assert.equal((await dial(6657, "192.0.2.3, 192.0.2.4")).status, 429);
    });

    await t.test("direct connections use the peer IP despite forwarding headers", async t => {
        const dial = await startServer(t, false);
        const active = await Promise.all(Array.from({ length: connectionsPerIp }, (_, index) => dial(6657, "192.0.2." + (index + 1))));
        for (const connection of active) assert.equal(connection.status, 101);
        assert.equal((await dial(6658, "192.0.2." + (connectionsPerIp + 1))).status, 429);
    });
});


test("reserved capacity for spectators and seats expires after sixty seconds",{timeout:85000},async t=>{
    const proc=spawn(process.execPath,[fileURLToPath(new URL("server.mjs",import.meta.url))],
        {env:{...process.env,PORT:"0",ARENA_CAPACITY:"2"},stdio:["ignore","pipe","inherit"]});
    const sockets=[];
    t.after(()=>{for(const ws of sockets)ws.terminate();proc.kill();});
    const [line]=await once(proc.stdout,"data"),port=String(line).trim().split(":").at(-1);
    async function dial(resume){
        const ws=new WebSocket("ws://127.0.0.1:"+port+"/arena/ws?room=6657");sockets.push(ws);
        await once(ws,"open");
        const result=new Promise(resolve=>{
            ws.once("message",raw=>resolve(JSON.parse(raw)));
            ws.once("close",code=>resolve({code}));
        });
        ws.send(JSON.stringify({type:"join",version:3,resume}));
        return {ws,...await result};
    }
    const seated=await dial(),spectator=await dial();
    const confirmed=once(seated.ws,"message");
    seated.ws.send(JSON.stringify({type:"claim",seat:7}));
    await confirmed;
    const closed=Promise.all([seated,spectator].map(c=>once(c.ws,"close")));
    seated.ws.terminate();spectator.ws.terminate();await closed;
    assert.equal((await dial()).code,4001);
    const back=await dial(spectator.token);
    assert.equal(back.token,spectator.token);
    const left=once(back.ws,"close");back.ws.send('{"type":"leave"}');await left;
    const replacement=await dial();assert.equal(replacement.type,"snapshot");
    assert(replacement.seats.some(([id])=>id===7));
    await new Promise(resolve=>setTimeout(resolve,60500));
    const after=await dial(seated.token);assert.notEqual(after.token,seated.token);
    assert.equal(after.seat,null);assert.equal(after.seats.length,0);
});
