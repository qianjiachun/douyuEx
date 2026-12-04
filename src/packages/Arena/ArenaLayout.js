const Arena_createCatalog = __DOUYUEX_VENUE_FACTORY__;
let arenaCatalog;
function Arena_catalog() { return arenaCatalog || (arenaCatalog = Arena_createCatalog()); }
function Arena_seatLabel(id) {
    const {block,row,col} = Arena_catalog().seat(id);
    return Arena_blockLabel(block) + " · " + (row+1) + " 排 " + (col+1) + " 座";
}
function Arena_blockLabel(block) {
    return block.tier === 3 ? "模拟包厢 " + block.section : block.section + " 区" + block.part;
}
function Arena_route() {
    return location.pathname.replace(/\/+$/, "") + "|" + (new URLSearchParams(location.search).get("rid") || "");
}
const Arena_initialRoute = Arena_route();
async function Arena_resolveRoom(signal, fresh) {
    const numeric = value => /^[1-9]\d{0,13}$/.test(value) ? String(value) : "";
    if (!fresh && Arena_route() === Arena_initialRoute) {
        const page = typeof unsafeWindow === "undefined" ? window : unsafeWindow;
        const canonical=document.querySelector('link[rel="canonical"]')?.href;
        const known = numeric(page.$ROOM?.room_id) || numeric(typeof rid === "undefined" ? "" : rid)
            || (canonical && numeric(new URL(canonical,location.href).pathname.split("/").pop()));
        if (known) return known;
    }
    const response = await fetch(location.href, {signal, credentials:"same-origin"});
    if (!response.ok) throw Error("room unavailable");
    const html = await response.text();
    const result = html.match(/\$ROOM\.room_id\s*=\s*["']?(\d+)/) || html.match(/\broomID\s*:\s*["']?(\d+)/);
    const canonical = !result && new DOMParser().parseFromString(html,"text/html").querySelector('link[rel="canonical"]')?.href;
    return numeric(result?.[1]) || (canonical && numeric(new URL(canonical,location.href).pathname.split("/").pop())) || "";
}
// Keep the framework-owned player, widgets and chat mounted in their original parents.
function Arena_nativeNodes() {
    const video = document.querySelector("#js-player-video-case, .layout-Player-videoEntity");
    const aside = document.querySelector("#js-player-asideMain, .layout-Player-asideMain");
    const controls = document.querySelector("#js-player-controlbar, .right-17e251, .right-e7ea5d");
    if (!video || !aside || !controls) return null;
    let screen = video;
    while (screen && !screen.contains(controls)) screen = screen.parentElement;
    if (!screen || screen.contains(aside)) return null;
    let stage = screen.parentElement;
    while (stage && !stage.contains(aside)) stage = stage.parentElement;
    return stage && stage !== document.documentElement ? { stage, screen, aside } : null;
}

function Arena_mountNative(nodes) {
    const marks = [];
    function mark(node, name) {
        node.setAttribute("data-" + name, "");
        marks.push([node, name]);
    }
    mark(nodes.stage, "ex-arena-stage");
    mark(nodes.screen, "ex-arena-screen");
    mark(nodes.aside, "ex-arena-chat");
    for (const leaf of [nodes.screen, nodes.aside]) {
        for (let node = leaf; node !== nodes.stage; node = node.parentElement) {
            if (node !== leaf && !node.hasAttribute("data-ex-arena-branch")) mark(node, "ex-arena-branch");
        }
    }
    for (let node = nodes.stage.parentElement; node; node = node.parentElement) mark(node, "ex-arena-ancestor");
    return () => {
        nodes.screen.style.removeProperty("--ex-arena-projection");
        nodes.screen.style.removeProperty("--ex-arena-screen-visible");
        for(const key of ["x","y","width","height"])nodes.screen.style.removeProperty("--arena-track-"+key);
        for (const [node, name] of marks) node.removeAttribute("data-" + name);
    };
}

// Douyu measures the projected rectangle when it creates a scrolling animation.
// Keep its clock and styles, but travel across the video's local coordinate space.
function Arena_bindDanmakuTrack(track) {
    const originals=new WeakMap();
    function align(animation) {
        const effect=animation.effect;
        if (!effect?.target?.hasAttribute("data-comment-uuid") || originals.has(effect)) return;
        const frames=effect.getKeyframes();
        if (frames.length!==2) return;
        const start=/^translateX\(([\d.]+px)\)$/.exec(frames[0].transform);
        const end=/^translateX\((-[\d.]+px)\)$/.exec(frames[1].transform);
        if (!start || !end) return;
        originals.set(effect,frames);
        effect.setKeyframes([
            {...frames[0],transform:`translateX(var(--arena-track-width, ${start[1]}))`},
            {...frames[1],transform:`translateX(var(--arena-track-end, ${end[1]}))`}
        ]);
    }
    function sync() {
        for (const animation of track.getAnimations({subtree:true})) align(animation);
    }
    const added=new Set();
    let frame=0;
    const observer=new MutationObserver(records=>{
        for (const record of records) {
            for (const node of record.addedNodes) {
                if (node.nodeType===1) added.add(node);
            }
        }
        if (!frame && added.size) frame=requestAnimationFrame(()=>{
            frame=0;
            for (const node of added) {
                if (node.parentElement===track) node.getAnimations().forEach(align);
            }
            added.clear();
        });
    });
    track.setAttribute("data-ex-arena-track","");
    observer.observe(track,{childList:true});
    return {sync,close() {
        observer.disconnect();
        cancelAnimationFrame(frame);
        track.removeAttribute("data-ex-arena-track");
        for (const animation of track.getAnimations({subtree:true})) {
            const frames=originals.get(animation.effect);
            if (frames) animation.effect.setKeyframes(frames);
        }
    }};
}


