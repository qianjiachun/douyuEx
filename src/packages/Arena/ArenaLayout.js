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
        for(const key of ["player-width","player-height","plane-scale"])nodes.screen.style.removeProperty("--arena-"+key);
        for(const key of ["x","y","width","height"])nodes.screen.style.removeProperty("--arena-track-"+key);
        for (const [node, name] of marks) node.removeAttribute("data-" + name);
    };
}

// The native scheduler observes this element but reads its *projected* bounding
// rectangle. Resize its own lanes using the same logical pixels as the comments.
function Arena_commentEngine(track) {
    const pageTrack=track.wrappedJSObject || (typeof unsafeWindow!=="undefined"
        && unsafeWindow.document.querySelector("[data-ex-arena-track]")) || track;
    const key=Object.keys(pageTrack).find(k=>k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
    for(let fiber=pageTrack[key];fiber;fiber=fiber.return){
        const owner=fiber.stateNode;
        if(owner?.cmdiv===pageTrack && typeof owner.cm?.resize==="function")return owner.cm;
    }
}

// Douyu measures the projected rectangle when it creates a scrolling animation.
// Map that movement onto the arena screen while preserving a room-width crossing.
function Arena_bindDanmakuTrack(track,nativeWidth) {
    const originals=new WeakMap(),routes=new WeakMap();
    const screen=track.closest("[data-ex-arena-screen]");
    const higher=screen?.querySelector("#comment-higher-container");
    const menus=screen?.querySelector("#comment-dzjy-container");
    let pointed,hoverX=0,placed;
    function point(event){
        const item=event.target.closest("[data-comment-uuid]");
        if(!item)return;
        pointed=item;hoverX=event.offsetX;
        for(let el=event.target;el!==item && item.contains(el);el=el.offsetParent){
            if(!el.offsetParent)break;
            hoverX+=el.offsetLeft;
        }
    }
    // Compare layout coordinates before the screen's perspective transform.
    function origin(el){
        let x=0,y=0;
        for(;el && el!==screen;el=el.offsetParent){
            x+=el.offsetLeft+el.clientLeft-el.scrollLeft;
            y+=el.offsetTop+el.clientTop-el.scrollTop;
        }
        return {x,y};
    }
    function placeMenu(){
        const menu=menus?.querySelector(':scope > [class^="btnscontainer-"]');
        if(!menu || !higher || !menu.offsetParent)return;
        const item=higher.contains(pointed)?pointed:higher.querySelector("[data-comment-uuid]");
        if(!item)return;
        const box=origin(higher),parent=origin(menu.offsetParent),itemPos=origin(item);
        const transform=getComputedStyle(item).transform;
        const shift=transform==="none"?{m41:0,m42:0}:new DOMMatrixReadOnly(transform);
        const x=itemPos.x+shift.m41,y=itemPos.y+shift.m42;
        const width=menu.offsetWidth,height=menu.offsetHeight;
        const tip=x+Math.min(item.offsetWidth,Math.max(0,pointed===item?hoverX:item.offsetWidth/2));
        const left=Math.max(box.x,Math.min(box.x+higher.clientWidth-width,tip-width/2));
        const below=y+item.offsetHeight;
        const above=below+height>box.y+higher.clientHeight && y-height>=box.y;
        menu.style.setProperty("--arena-menu-left",left-parent.x+"px");
        menu.style.setProperty("--arena-menu-top",(above?y-height:below)-parent.y+"px");
        menu.setAttribute("data-ex-arena-menu","");placed=menu;
    }
    function align(animation) {
        const effect=animation.effect,node=effect?.target;
        if (!node?.hasAttribute("data-comment-uuid") || originals.has(effect))return;
        const frames=effect.getKeyframes();
        if (frames.length!==2) return;
        const start=/^translateX\((-?[\d.]+)px\)$/.exec(frames[0].transform);
        const end=/^translateX\((-[\d.]+)px\)$/.exec(frames[1].transform);
        if (!start || !end) return;
        const x=Number(start[1]),exit=Number(end[1]);
        let route=routes.get(node);
        if(!route || route.uuid!==node.dataset.commentUuid){
            if(x<=0)return;
            route={uuid:node.dataset.commentUuid,entry:x,exit,width:node.offsetWidth};
            routes.set(node,route);
        }
        // Douyu recreates the animation on mouseout, starting at its paused X.
        // Map that native position to the same fraction of the local track.
        const remaining=Math.max(0,Math.min(1,(x-route.exit)/(route.entry-route.exit)));
        const localStart=`calc(var(--arena-track-width, ${route.entry}px) * ${remaining} - ${route.width*(1-remaining)}px)`;
        const rate=animation.playbackRate;
        originals.set(effect,{frames,rate});
        effect.setKeyframes([
            {...frames[0],transform:`translateX(${localStart})`},
            {...frames[1],transform:`translateX(-${route.width}px)`}
        ]);
        // A resumed animation covers only the remaining part of the same route.
        // Its distance scales by the same ratio as a full crossing.
        if(nativeWidth>0 && route.entry!==nativeWidth){
            animation.updatePlaybackRate(rate*(route.entry-route.exit)/(nativeWidth-route.exit));
        }
    }
    function sync() {
        for (const animation of track.getAnimations({subtree:true})) align(animation);
        if(higher?.childElementCount)for(const animation of higher.getAnimations({subtree:true}))align(animation);
        if(menus?.childElementCount)placeMenu();
    }
    const observer=new MutationObserver(records=>{
        for (const record of records) {
            for (const node of record.addedNodes) {
                if (node.nodeType===1 && node.hasAttribute("data-comment-uuid"))node.getAnimations().forEach(align);
            }
        }
        if(menus?.childElementCount)placeMenu();
    });
    track.setAttribute("data-ex-arena-track","");
    const engine=Arena_commentEngine(track);
    function sizeLanes(){
        const width=track.clientWidth,height=track.clientHeight;
        if(width && height)engine?.resize(width,height);
    }
    // Douyu writes the renderer's inline size on each native resize, including
    // its debounced measurement after entering the arena or leaving focus.
    const sizeObserver=new MutationObserver(sizeLanes);
    sizeObserver.observe(track,{attributes:true,attributeFilter:["style"]});
    const layoutObserver=new ResizeObserver(sizeLanes);
    layoutObserver.observe(track);
    observer.observe(track,{childList:true});
    if(higher)observer.observe(higher,{childList:true});
    if(menus)observer.observe(menus,{childList:true});
    track.addEventListener("mouseover",point,true);
    higher?.addEventListener("mouseover",point,true);
    return {sync,close() {
        sizeObserver.disconnect();
        layoutObserver.disconnect();
        observer.disconnect();
        track.removeEventListener("mouseover",point,true);
        higher?.removeEventListener("mouseover",point,true);
        if(placed){
            placed.removeAttribute("data-ex-arena-menu");
            placed.style.removeProperty("--arena-menu-left");placed.style.removeProperty("--arena-menu-top");
        }
        track.removeAttribute("data-ex-arena-track");
        for (const animation of [...track.getAnimations({subtree:true}),...(higher?.getAnimations({subtree:true})??[])]) {
            const saved=originals.get(animation.effect);
            if(saved){
                animation.effect.setKeyframes(saved.frames);
                animation.updatePlaybackRate(saved.rate);
            }
        }
    }};
}


