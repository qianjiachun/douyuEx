const ArenaEntryGuideSeenKey = "ExSave_ArenaEntryGuideSeen";
const ArenaEntryGuideVersion = 3;
const ArenaMenuIcon = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    '<path d="M2 14 3.8 24Q16 33 28.2 24L30 14" fill="#258394" stroke="#183348" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<ellipse cx="16" cy="14" rx="14" ry="6" fill="#abf2ed" stroke="#183348" stroke-width="2.2"/>' +
    '<ellipse cx="16" cy="14.4" rx="9.8" ry="3.3" fill="#193a4f"/>' +
    '<path d="m7 20 1 4m7.9-2.3v4m8-5.7-1 4" stroke="#a4ede5" stroke-width="2.1"/>' +
    '<path d="M12 2.1v3m8-3v3" stroke="#477080" stroke-width="2"/>' +
    '<rect x="9" y="4.1" width="14" height="9.8" rx="2" fill="#ff9953" stroke="#183348" stroke-width="2"/>' +
    '<path d="m15 6.3 4 2.6-4 2.6z" fill="#39271d"/></svg>'
);

// Warm geometry only after intent on an entry control. A short-lived result can
// be consumed by the matching room without opening a socket or a WebGL context.
let arenaWarmEntry;
function Arena_releaseWarmEntry() {
    const task=arenaWarmEntry;
    if (!task) return;
    arenaWarmEntry=null;
    clearTimeout(task.expiry);
    task.controller.abort();
    task.promise.then(prepared=>{if(prepared)Arena_disposeObject(prepared.world);});
}
function Arena_bindEntryIntent(button) {
    let timer;
    function schedule() {
        clearTimeout(timer);
        timer=setTimeout(()=>{
            if (arenaSession || !button.isConnected || document.hidden) return;
            const route=Arena_route();
            if (arenaWarmEntry?.route===route) return;
            Arena_releaseWarmEntry();
            const room=location.pathname.match(/^\/(\d+)\/?$/)?.[1];
            if (!room) return;
            const controller=new AbortController();
            const task={route,room,controller};
            task.promise=ArenaScene.prepare(room,controller.signal).catch(()=>null);
            task.expiry=setTimeout(Arena_releaseWarmEntry,12000);
            arenaWarmEntry=task;
        },80);
    }
    for(const event of ["pointerenter","focus"])button.addEventListener(event,schedule);
    for(const event of ["pointerleave","blur","click"])button.addEventListener(event,()=>clearTimeout(timer));
}
async function Arena_prepareEntry(room,signal) {
    const task=arenaWarmEntry;
    if (!task || task.route!==Arena_route() || task.room!==room) {
        Arena_releaseWarmEntry();
        return ArenaScene.prepare(room,signal);
    }
    arenaWarmEntry=null;
    clearTimeout(task.expiry);
    const abort=()=>task.controller.abort();
    signal.addEventListener("abort",abort,{once:true});
    try {
        const prepared=await task.promise;
        if (prepared || signal.aborted) return prepared;
        return ArenaScene.prepare(room,signal);
    } finally {signal.removeEventListener("abort",abort);}
}

function Arena_openFromToolbar() {
    if (document.getElementById("ex-arena-entry-guide")?.open) return;
    hideExPanel();
    VideoToolbarMenu_close();
    Arena_enter();
}

function Arena_addToolbarButton() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ex-panel__icon ex-panel__arena";
    button.title = "场馆模式";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = `<img src="${ArenaMenuIcon}" width="32" height="32" alt="">`;
    Arena_bindEntryIntent(button);
    button.addEventListener("click", Arena_openFromToolbar);
    document.querySelector(".ex-panel__wrap").prepend(button);
}

function Arena_addMenuItem(root) {
    const menu = root?.querySelector(".vtoolbar-menu__dropdown");
    if (!menu || menu.querySelector("#vtoolbar-menu-arena")) return;
    const item = document.createElement("button");
    item.type = "button";
    item.id = "vtoolbar-menu-arena";
    item.className = "vtoolbar-menu__item";
    item.setAttribute("role","menuitem");
    item.innerHTML = `<span class="vtoolbar-menu__item-icon"><img src="${ArenaMenuIcon}" width="20" height="20" alt=""></span><span class="vtoolbar-menu__item-label">场馆模式</span>`;
    Arena_bindEntryIntent(item);
    item.addEventListener("click", e => {
        e.stopPropagation();
        Arena_openFromToolbar();
    });
    menu.prepend(item);
    Arena_showEntryGuide(root);
}

function Arena_hasSeenEntryGuide() {
    const legacyKey = "ExArenaEntryGuideSeen";
    const legacy = GM_getValue(legacyKey, null);
    let version = Number(legacy) || 0;
    try {
        const saved = localStorage.getItem(ArenaEntryGuideSeenKey);
        if (saved !== null) version = Number(saved);
        if (legacy !== null) {
            if (saved === null) localStorage.setItem(ArenaEntryGuideSeenKey, String(version));
            GM_deleteValue(legacyKey);
        }
    } catch (error) {
        console.warn("[DouyuEx] 无法读取或迁移场馆引导记录", error);
    }
    return version >= ArenaEntryGuideVersion;
}

function Arena_showEntryGuide(root) {
    if (!root.isConnected || arenaSession || document.getElementById("ex-arena-entry-guide") || Arena_hasSeenEntryGuide()) return;
    if (document.hidden) {
        document.addEventListener("visibilitychange", () => Arena_showEntryGuide(root), {once:true});
        return;
    }

    const guide = document.createElement("dialog");
    guide.id = "ex-arena-entry-guide";
    guide.setAttribute("aria-labelledby", "ex-arena-guide-title");
    guide.setAttribute("closedby", "none");
    guide.innerHTML = `
        <header><h2 id="ex-arena-guide-title">场馆模式 v2</h2><button type="button" aria-label="关闭场馆模式引导" autofocus>×</button></header>
        <div class="ex-arena-guide-content">
            <div class="ex-arena-guide-views">
                <figure><img width="624" height="351" src="data:image/webp;base64,__DOUYUEX_GUIDE_DRESS__" alt="试衣间里的坐席人物与换装选项"><figcaption><strong>穿上你的队服</strong><p>打开「我的形象」，试穿后保存。</p></figcaption></figure>
                <figure><img width="624" height="351" src="data:image/webp;base64,__DOUYUEX_GUIDE_OVERVIEW_WEBP__" alt="自由镜头从侧面看两队比赛席">
                    <figcaption><strong>飞到比赛台旁</strong><p>打开「自由镜头」，从舞台侧面看十位选手，随时回到原位。</p></figcaption></figure>
                <figure><img width="624" height="351" src="data:image/webp;base64,__DOUYUEX_GUIDE_STANDS_WEBP__" alt="坐席前方的灯浪沿看台传播">
                    <figcaption><strong>点亮你的看台</strong><p>落座后打开「互动」，发起灯浪或加入应援。</p></figcaption></figure>
            </div>
            <div class="ex-arena-guide-actions">
                <p class="ex-arena-guide-path">播放器工具栏<span><img width="18" height="18" src="data:image/svg+xml,${encodeURIComponent(PokeballIcon_svg)}" alt="">精灵球菜单</span><b aria-hidden="true">›</b><span><img width="20" height="20" src="${ArenaMenuIcon}" alt="">场馆模式</span></p>
                <button type="button" class="ex-arena-guide-enter">进入场馆</button>
            </div>
        </div>`;
    (document.fullscreenElement || document.body).append(guide);
    guide.addEventListener("cancel", event => event.preventDefault());
    guide.addEventListener("click", event => event.stopPropagation());
    guide.addEventListener("keydown", event => {
        event.stopPropagation();
        if (event.key === "Escape") event.preventDefault();
    });
    function dismiss(restoreToolbarFocus = true) {
        try {
            localStorage.setItem(ArenaEntryGuideSeenKey, String(ArenaEntryGuideVersion));
        } catch (error) {
            console.warn("[DouyuEx] 无法保存场馆引导记录", error);
        }
        guide.close();
        guide.remove();
        if (restoreToolbarFocus) root.querySelector(".vtoolbar-menu__trigger")?.focus({preventScroll:true});
    }
    guide.querySelector("header button").addEventListener("click", event => dismiss(event.detail === 0));
    Arena_bindEntryIntent(guide.querySelector(".ex-arena-guide-enter"));
    guide.querySelector(".ex-arena-guide-enter").addEventListener("click", () => {
        dismiss();
        Arena_openFromToolbar();
    });
    guide.showModal();
}

let arenaRocketTimer;
function Arena_stopRocket() {
    clearTimeout(arenaRocketTimer);
    document.querySelector(".ex_giftAnimation_exist")?.remove();
}

function Arena_playRocket() {
    if (arenaSession || document.querySelector(".ex_giftAnimation_exist")) return;
    const host = document.querySelector(".ex_giftAnimation");
    if (!host) return;
    const image = document.createElement("img");
    image.className = "ex_giftAnimation_exist";
    image.alt = "";
    image.onload = () => { if (image.isConnected) arenaRocketTimer = setTimeout(Arena_stopRocket, 3900); };
    image.onerror = () => image.remove();
    host.appendChild(image);
    image.src = "data:image/webp;base64,__DOUYUEX_SUPER_ROCKET_WEBP__";
}
