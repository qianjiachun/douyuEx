let arenaSession=null;

function Arena_enter(fresh=false) {
    if(arenaSession)return;
    const nodes=Arena_nativeNodes();
    if(!nodes)return showMessage("现场需要已加载的斗鱼播放器和弹幕侧栏","info");
    if(document.pictureInPictureElement||window.documentPictureInPicture?.window)return showMessage("请先关闭画中画，再打开场馆模式","info");
    const entryStatus=document.createElement("div");
    entryStatus.className="ex-arena-entering";
    entryStatus.setAttribute("role","status");
    entryStatus.innerHTML="<span>正在进入场馆…</span>";
    const entryHost=document.fullscreenElement || document.body;
    entryHost.append(entryStatus);
    let restore=()=>{}, mounted=false, arrivalAnimation;
    const events=new AbortController(),options={signal:events.signal};
    const scroll=[scrollX,scrollY],previousFocus=document.activeElement;
    const layer=document.createElement("div"),ui=document.createElement("div");
    layer.className="ex-arena-ui";
    layer.innerHTML='<div class="ex-arena-field" tabindex="0" aria-label="拖动环顾，滚轮缩放"></div>';
    ui.className="ex-arena-ui ex-arena-controls";
    ui.innerHTML=`
      <header class="ex-arena-bar"><div class="ex-arena-brand"><strong>上海东方体育中心</strong><span class="ex-arena-room">正在识别房间</span><span class="ex-arena-seat"></span><span class="ex-arena-status" role="status">准备入场</span><div class="ex-arena-mode" role="group" aria-label="观赛模式"><button data-action="online" aria-pressed="true" disabled>在线模式</button><button data-action="offline" aria-pressed="false" disabled>离线模式</button></div></div>
      <div class="ex-arena-group"><button data-action="avatar">我的形象</button><button data-action="full">全屏</button><button data-action="exit">退出现场</button></div></header>
      <footer class="ex-arena-dock"><div class="ex-arena-group"><button data-action="chat" aria-expanded="false">弹幕</button><button data-action="overlay" disabled>大屏飘屏</button></div>
      <div class="ex-arena-group ex-arena-play"><button data-action="seats" class="ex-arena-primary">选座</button><button data-action="claim" class="ex-arena-primary" hidden>确认落座</button><button data-action="back" hidden>返回选座</button>
      <button data-action="view" hidden>第一人称</button><button data-action="focus">聚焦画面</button></div>
      <div class="ex-arena-group" data-when="seated" hidden><button data-action="clap">鼓掌</button><button data-action="scarf">举围巾</button><button data-action="wave">发起人浪</button></div></footer>
      <section class="ex-arena-modal ex-arena-full" role="alertdialog" aria-label="本馆已满" hidden><h2>本馆已满</h2><p>当前直播间的场馆名额已用完。</p><button data-action="retry">重试入馆</button><button data-action="local">进入本地看台</button><button data-action="exit">继续观看直播</button></section><div class="ex-arena-notice" role="status"></div><div class="ex-arena-shade" hidden></div>
      <section class="ex-arena-modal ex-arena-editor" role="dialog" aria-labelledby="ex-arena-avatar-title" hidden>
      <div class="ex-arena-title"><h2 id="ex-arena-avatar-title">我的形象</h2><button data-action="cancel-avatar">关闭</button></div>
      <div class="ex-arena-editor-body"><div class="ex-arena-studio"><div class="ex-arena-mannequin"></div><div class="ex-arena-studio-tools"><button data-action="turn">转身</button><button data-action="cheer">预览应援</button></div></div>
      <div class="ex-arena-wardrobe"><div class="ex-arena-options"></div><label class="ex-arena-name">衣服背名<input name="shirtname" maxlength="24" placeholder="输入背名" autocomplete="off"></label></div></div>
      <div class="ex-arena-end"><button data-action="random">随机形象</button><button data-action="continue" class="ex-arena-primary">保存形象</button></div></section>
      <section class="ex-arena-modal ex-arena-picker" role="dialog" aria-label="选择看台" hidden></section>
      <section class="ex-arena-chatbox" hidden><div class="ex-arena-title"><h3>直播间弹幕</h3><small class="ex-arena-chat-state" role="status"></small><button type="button" data-action="chat">收起</button></div><div role="log" aria-live="off"></div><form class="ex-arena-compose"><input aria-label="弹幕内容" placeholder="发一条弹幕" autocomplete="off"><button type="submit">发送</button></form><div class="ex-arena-feedback" role="status"></div></section>`;
    layer.classList.add("ex-arena-arrival");
    layer.inert=true;
    entryHost.append(layer);
    const field=layer.firstElementChild,find=s=>ui.querySelector(s),btn=a=>find('[data-action="'+a+'"]');
    const editor=find(".ex-arena-editor"),picker=find(".ex-arena-picker"),chatbox=find(".ex-arena-chatbox");
    const cat=Arena_catalog(),people=new Map(), roomPath=Arena_route();
    const validRoom=()=>!!room && !closed && nodes.stage.isConnected && nodes.aside.isConnected && Arena_route()===roomPath;
    const account=()=>String(typeof getUID==="function" && getUID() || "guest");
    let user=account(), room="",custom=false,profile,draft,scene,dressing,chat,map,link,local,track,trackBinding,trackSize;
    let editorParent=null;
    let seat=null,candidate=null,first=false,focus=false,pending=false;
    let noticeTimer,guard,closed=false,mapFrame=0,toolbarTimer,editingName=false,nickname="";
    function applyProfile(){
        if(seat!==null)people.set(seat,profile);
        if(validRoom()&&link?.ready)link.send({type:"profile",profile});
        refresh();
    }
    function loadProfile(){
        const key="ExArenaProfile:"+user;
        let saved=GM_getValue(key,null);
        if(!saved && !GM_getValue("ExArenaProfileMigrated",false)){
            const old=GM_getValue("ExArenaProfile",null);
            if(old){saved={profile:old,custom:!!old.name};GM_setValue(key,saved);GM_setValue("ExArenaProfileMigrated",true);}
        }
        const look=saved?.profile;
        const hasAppearance=Object.keys(labels).some(key=>Number.isInteger(look?.[key]));
        profile=cat.profile(hasAppearance?look:{...randomLook(),name:look?.name});custom=!!saved?.custom;
        nickname="";editingName=false;
        const observed=user;
        const setName=name=>{
            if(!name||closed||user!==observed||account()!==observed)return;
            nickname=cat.profile({name}).name;
            if(custom)return;
            profile={...profile,name:nickname};applyProfile();
            if(!editor.hidden&&!editingName){draft.name=nickname;editor.querySelector("input").value=nickname;updateDraft();}
        };
        if(user==="guest")return;
        const node=document.querySelector(".HeaderAvatar-name,.UserInfo-name,.uname_con,[class*=UserInfo] [class*=nickname]");
        const name=node?.title||node?.textContent.trim();
        if(name)setName(name);else if(typeof getUserName==="function")getUserName().then(setName).catch(()=>{});
    }
    function message(text) {
        find(".ex-arena-notice").textContent=text;clearTimeout(noticeTimer);
        noticeTimer=setTimeout(()=>find(".ex-arena-notice").textContent="",3500);
    }
    function modal(el) {
        if(el!==editor && !editor.hidden){dressing?.close();dressing=null;draft=null;editingName=false;}
        for(const panel of [editor,picker,find(".ex-arena-full")])panel.hidden=panel!==el;
        find(".ex-arena-shade").hidden=!el;
        if(el){chat?.open(false);btn("chat").setAttribute("aria-expanded","false");}
    }
    function mountPlayer() {
        const restoreNative=Arena_mountNative(nodes);
        const activity=new AbortController();
        const opts={signal:activity.signal,passive:true,capture:true};
        for(const type of ["pointerenter","pointermove","pointerdown"])
            nodes.screen.addEventListener(type,toolsVisible,{...opts,capture:type!=="pointerenter"});
        nodes.screen.addEventListener("pointerleave",hideTools,{signal:activity.signal});
        restore=()=>{activity.abort();hideTools();restoreNative();};
        nodes.stage.append(layer,ui);
        scene?.bind(nodes.stage);
    }
    function mount() {
        if(closed || mounted)return;
        if(!nodes.stage.isConnected || Arena_route()!==roomPath){close(true);Arena_waitForPlayer();return;}
        mountPlayer();
        layer.classList.remove("ex-arena-arrival");
        layer.inert=false;
        mounted=true;
        entryStatus.remove();
        arrivalAnimation?.cancel();
        field.focus({preventScroll:true});
        syncOverlay();
    }
    function reveal() {
        if(closed)return;
        if(window.matchMedia("(prefers-reduced-motion: reduce)").matches || !layer.animate){mount();return;}
        // Dissolve the finished overview over the still-playing room. Change
        // the native layout only once the overlay completely covers it.
        arrivalAnimation=layer.animate([{opacity:0},{opacity:1}],{duration:190,easing:"ease-out",fill:"forwards"});
        arrivalAnimation.finished.then(mount,()=>{});
    }
    function fallback() {
        if(scene || !mounted)return;
        const k=Math.max(.08,Math.min((field.clientWidth-30)/1280,(field.clientHeight-138)/720));
        nodes.screen.style.setProperty("--ex-arena-projection","translate("+((field.clientWidth-1280*k)/2)+"px,"+((field.clientHeight-720*k)/2)+"px) scale("+k+")");
        nodes.screen.style.setProperty("--ex-arena-screen-visible","visible");
    }
    function view() {
        const preview=candidate!==null, seated=seat!==null;
        btn("claim").hidden=btn("back").hidden=!preview;
        btn("claim").disabled=pending; btn("claim").textContent=pending?"正在确认…":"确认落座";
        btn("seats").hidden=preview;btn("seats").textContent=seated?"换座":"选座";
        btn("view").hidden=!seated||preview||focus;btn("view").textContent=first?"第三人称":"第一人称";
        find('[data-when="seated"]').hidden=!seated||preview;
        btn("focus").hidden=preview;btn("focus").textContent=focus?"返回看台":"聚焦画面";
        find(".ex-arena-seat").textContent=preview?Arena_seatLabel(candidate):seated?Arena_seatLabel(seat):"全馆鸟瞰";
        nodes.stage.classList.toggle("ex-arena-focus",focus);
        scene?.view(preview?"preview":focus?"focus":seated?(first?"first":"seat"):"overview",preview?candidate:seat);
        fallback();
    }
    function refresh(ids){
        scene?.changed(ids);
        if(!picker.hidden&&!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;map.refresh();});
    }
    function seats(block=null) {
        if(pending)return;
        map??=new ArenaSeatPicker(picker,people,()=>seat,(id,preview)=>{if(!preview)return claim(id);candidate=id;focus=false;modal(null);view();});
        candidate=null;focus=false;view();modal(picker);map.open(block);
        picker.querySelector("button")?.focus({preventScroll:true});
    }
    function seated(id) {
        if(seat!==null&&seat!==id)people.delete(seat);
        seat=id;candidate=null;pending=false;people.set(id,profile);first=false;focus=false;
        modal(null);view();refresh();field.focus({preventScroll:true});
    }
    function claim(id){
        if(!validRoom()||pending)return message(room?"座位正在确认":"正在识别直播间，请稍候");
        if(local){local.yieldSeat(id);return seated(id);}
        if(!link?.ready||!link.send({type:"claim",seat:id}))return message("正在连接看台，请稍候");
        pending=true;btn("claim").disabled=true;
    }
    function rejected(){
        pending=false;const id=candidate;candidate=null;
        if(picker.hidden)seats(id==null?null:cat.blockAt(id));else map.refresh();message("这个座位刚被选走了，请在图上重新选择");
    }
    function showMode(mode){
        for(const action of ["online","offline"]){
            btn(action).disabled=false;
            btn(action).setAttribute("aria-pressed",String(action===mode));
        }
    }
    const effect=(...args)=>scene?.effect(...args);
    function enterLocal(){
        if(!validRoom())return;
        link?.close();link=null;pending=false;
        if(!local){
            scene?.resetEffects();people.clear();
            if(seat!==null)people.set(seat,profile);
            local=new ArenaLocalCrowd(people,()=>seat,effect);
            refresh();map?.refresh();
        }
        find(".ex-arena-status").textContent=local.count.toLocaleString()+" 名模拟观众";
        showMode("offline");
        if(!find(".ex-arena-full").hidden)modal(null);
        view();
    }
    function connect() {
        if(!validRoom())return;
        link?.close();pending=false;showMode(local?"offline":"online");
        link=new ArenaConnection(ArenaDefaultEndpoint,room,{
            valid:validRoom,profile:()=>profile,local:enterLocal,full:()=>modal(find(".ex-arena-full")),status:t=>find(".ex-arena-status").textContent=t,
            change:(id,p)=>{if(p)people.set(id,p);else people.delete(id);},
            reset:()=>{local?.close();local=null;people.clear();scene?.resetEffects();showMode("online");},refresh,seated,rejected,
            resumed:id=>{
                if(id!==null){pending=false;candidate=null;seat=id;people.set(id,profile);view();}
                else if(seat!==null){const prior=seat;seat=null;candidate=prior;pending=false;claim(prior);view();}else pending=false;
            },
            offline:()=>{pending=false;view();},
            effect
        });
        link.open();
    }
    const labels={skin:["肤色","暖杏","浅杏","小麦","蜜棕","棕褐","深棕","瓷白","浅金","赤棕","深褐"],hair:["发型","短发","长发","发髻","卷发"],
        dye:["发色","炭黑","栗棕","金色","银灰","灰蓝","墨黑","赤铜","亚麻","青灰","紫灰","玫瑰","雪白"],jersey:["衣服","朱红","湖蓝","金黄","靛蓝","米白","墨黑"],
        hat:["头饰","无","棒球帽","针织帽"],scarf:["应援围巾","珊瑚","青绿","金黄","蓝色","米白"]};
    for(const k of ["jersey","scarf"]){
        const names=["墨灰","酒红","橘红","杏黄","柠黄","橄榄","松绿","翠绿","薄荷","水蓝","海蓝","藏蓝","雾蓝","紫罗兰","丁香","玫红","樱粉","灰褐","炭黑"];
        labels[k].push(...names.slice(labels[k].length-6));
    }
    function randomLook(){
        const look={};
        for(const [key,choices] of Object.entries(labels)){
            // The first entry is the group label, followed by the selectable options.
            look[key]=Math.floor(Math.random()*(choices.length-1));
        }
        return look;
    }
    function updateDraft(){
        dressing?.set(draft);
        for(const el of editor.querySelectorAll("[data-look]"))el.setAttribute("aria-pressed",Number(el.dataset.index)===draft[el.dataset.look]);
    }
    function edit(){
        if(!editor.hidden)return;
        editorParent=[picker,find(".ex-arena-full")].find(panel=>!panel.hidden)||null;
        editingName=false;draft={...profile};modal(editor);
        editor.querySelector('[name=shirtname]').value=draft.name;
        try {dressing=new ArenaDressingRoom(find(".ex-arena-mannequin"));}catch(e){message("当前设备无法显示 3D 形象预览");}
        updateDraft();btn("continue").focus({preventScroll:true});
    }
    function cancelEditor(){
        modal(editorParent);btn("avatar").focus({preventScroll:true});
    }
    function accept(){
        if(editingName)custom=!!draft.name;
        if(!custom)draft.name=nickname;
        profile=cat.profile(draft);GM_setValue("ExArenaProfile:"+user,{profile,custom});
        modal(editorParent);applyProfile();btn("avatar").focus({preventScroll:true});
    }
    function close(changing=false){
        if(closed)return;closed=true;arenaSession=null;events.abort();arrivalAnimation?.cancel();
        clearInterval(guard);clearTimeout(noticeTimer);clearTimeout(toolbarTimer);cancelAnimationFrame(mapFrame);
        link?.close();local?.close();trackBinding?.close();chat?.close(changing);dressing?.close();scene?.dispose();
        if(document.fullscreenElement===nodes.stage)document.exitFullscreen().catch(()=>{});
        entryStatus.remove();layer.remove();ui.remove();nodes.stage.classList.remove("ex-arena-focus","ex-arena-tools");restore();
        if(!changing){window.scrollTo(...scroll);if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
    }
    function toolsVisible(){
        nodes.stage.classList.add("ex-arena-tools");clearTimeout(toolbarTimer);
        toolbarTimer=setTimeout(hideTools,2000);
    }
    function hideTools(){
        clearTimeout(toolbarTimer);
        nodes.stage.classList.remove("ex-arena-tools");
    }
    function syncOverlay(toggle=false){
        const bar=nodes.screen.querySelector("#js-player-controlbar");
        const control=bar?.querySelector('[class^="showdanmuWrap"] > i,[data-testid="danmu-switch"],[class*="showdanmu-"],[class*="showDanmu-"],[title*="关闭弹幕"],[title*="开启弹幕"],[aria-label*="关闭弹幕"],[aria-label*="开启弹幕"]');
        if(toggle && control)control.click();
        const layer=nodes.screen.querySelector('.danmu-fbb2a3')||nodes.screen.querySelector('[data-comment-uuid]')?.parentElement;
        const video=nodes.screen.querySelector("video");
        scene?.bindVideo(video);
        if(mounted && layer!==track){
            trackBinding?.close();track=layer;trackSize=null;
            trackBinding=track && Arena_bindDanmakuTrack(track);
        }
        if(track && video){
            const vw=video.clientWidth||1280,vh=video.clientHeight||720;
            const ratio=video.videoWidth/video.videoHeight || vw/vh;
            const width=Math.min(vw,vh*ratio),height=width/ratio;
            const key=[vw,vh,width,height].join(",");
            if(key!==trackSize){
                trackSize=key;
                for(const [k,v] of Object.entries({x:(vw-width)/2,y:(vh-height)/2,width,height}))
                    nodes.screen.style.setProperty("--arena-track-"+k,v+"px");
            }
            trackBinding.sync();
        }
        const label=(control?.title||control?.getAttribute("aria-label")||control?.textContent||"").trim();
        const pressed=control?.getAttribute("aria-pressed");
        const on=pressed!==null && pressed!==undefined?pressed==="true":/关闭弹幕/.test(label)?true:/开启弹幕|打开弹幕/.test(label)?false:layer ? layer.getClientRects().length>0 && getComputedStyle(layer).visibility!=="hidden" : undefined;
        const button=btn("overlay");button.disabled=!control;
        if(on!=null)button.setAttribute("aria-pressed",String(on));else button.removeAttribute("aria-pressed");
        button.title=control?"同步斗鱼弹幕开关":"跟随斗鱼原生弹幕设置";
    }
    function toggleChat() {
        chat.open(chatbox.hidden);btn("chat").setAttribute("aria-expanded",!chatbox.hidden);
        if(chatbox.hidden)field.focus({preventScroll:true});
    }
    arenaSession={close};
    try{
        Arena_stopRocket();fallback();
        chat=new ArenaChat(chatbox,nodes.aside,validRoom);
        for(const [key,[label,...values]] of Object.entries(labels)){
            const row=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent=label;row.append(legend);
            values.forEach((name,i)=>{
                const el=document.createElement("button");el.type="button";el.title=name;el.setAttribute("aria-label",label+" "+name);el.dataset.look=key;el.dataset.index=i;
                if(cat.palette[key]){el.className="ex-arena-swatch";el.style.setProperty("--swatch","#"+cat.palette[key][i].toString(16).padStart(6,"0"));}
                else el.textContent=name;
                row.append(el);
            });find(".ex-arena-options").append(row);
        }
        editor.querySelector("[name=shirtname]").addEventListener("input",e=>{editingName=true;draft.name=cat.profile({name:e.target.value}).name;dressing?.set(draft);},options);
        ui.addEventListener("click",e=>{
            const target=e.target.closest("button");if(!target)return;
            if(target.dataset.look){draft[target.dataset.look]=Number(target.dataset.index);updateDraft();return;}
            switch(target.dataset.action){
                case "exit":return close();
                case "retry":modal(null);if(room)connect();else resolve();return;
                case "local":case "offline":
                    return enterLocal();
                case "online":
                    if(!link?.ready)connect();
                    return;
                case "avatar":return edit();
                case "turn":if(dressing){dressing.angle+=Math.PI;dressing.draw();}return;
                case "cheer":return dressing?.cheer();
                case "random":Object.assign(draft,randomLook());return updateDraft();
                case "continue":return accept();
                case "full":(document.fullscreenElement===nodes.stage?document.exitFullscreen():nodes.stage.requestFullscreen()).catch(()=>message("浏览器未能切换全屏"));return;
                case "chat":return toggleChat();
                case "overlay":return syncOverlay(true);
                case "focus":focus=!focus;view();toolsVisible();return;
                case "view":first=!first;return view();
                case "seats":return seats(cat.blockAt(seat));
                case "back":if(candidate!==null)return seats(cat.blockAt(candidate));return;
                case "claim":
                    if(candidate!==null)claim(candidate);return;
                case "cancel-avatar":return cancelEditor();
                case "dismiss":modal(null);field.focus();return;
                case "clap":case "scarf":case "wave":
                    if(!validRoom()||seat===null)return;
                    if(local){if(target.dataset.action==="wave")local.wave(seat);else effect(seat,target.dataset.action,0);}
                    else if(!link?.ready||!link.send({type:"react",kind:target.dataset.action}))message("正在重连看台");
            }
        },options);
        document.addEventListener("keydown",e=>{
            if(e.isComposing||e.keyCode===229||(!mounted && e.key!=="Escape"))return;
            if(e.key==="Escape"){
                e.preventDefault();e.stopImmediatePropagation();
                if(!chatbox.hidden)toggleChat();else if(!editor.hidden)cancelEditor();
                else if(!picker.hidden)modal(null);
                else if(candidate!==null)seats(cat.blockAt(candidate));
                else if(focus){focus=false;view();}else close();
            } else if(e.key==="Enter" && validRoom() && chatbox.hidden && editor.hidden && picker.hidden && !e.target.closest("input,textarea,button,[contenteditable=true]")){
                e.preventDefault();e.stopImmediatePropagation();toggleChat();
            }
        },{capture:true,...options});
        window.addEventListener("resize",fallback,options);window.addEventListener("pagehide",()=>close(),options);
        function checkRoute(){
            if(closed)return;
            if(Arena_route()!==roomPath){
                close(true);Arena_waitForPlayer();return;
            }
            const next=Arena_nativeNodes();
            if(next && (next.stage!==nodes.stage || next.screen!==nodes.screen || next.aside!==nodes.aside)){
                restore();nodes.stage.classList.remove("ex-arena-focus","ex-arena-tools");
                Object.assign(nodes,next);
                if(mounted)mountPlayer();
                chat.aside=nodes.aside;
                if(scene){scene.screen=nodes.screen;scene.invalidate();}
                view();
            }
            if(user!==account()){user=account();modal(null);dressing?.close();dressing=null;loadProfile();applyProfile();}
            syncOverlay();
        }
        async function resolve(){
            try{room=await Arena_resolveRoom(events.signal,fresh);}catch{}
            if(closed||Arena_route()!==roomPath)return;
            if(!room){find(".ex-arena-room").textContent="房间号未确定";message("暂未取得真实房间号");return;}
            find(".ex-arena-room").textContent="房间 "+room;
            chat.subscribe(room);
            connect();
        }
        window.navigation?.addEventListener("currententrychange",checkRoute,options);
        window.addEventListener("popstate",checkRoute,options);
        guard=setInterval(checkRoute,350);
        loadProfile();view();resolve();
        // Keep the original live room in place until the overview has rendered.
        field.setAttribute("aria-busy","true");
        requestAnimationFrame(()=>setTimeout(async ()=>{
            if(closed)return;
            if(document.fullscreenElement&&!document.fullscreenElement.contains(nodes.stage)){
                try{await document.exitFullscreen();}
                catch{if(!closed){close();showMessage("请先退出播放器全屏","info");}return;}
                if(closed)return;
                document.body.append(entryStatus,layer);
            }
            try{
                const prepared=await Arena_prepareEntry(room,events.signal);
                if(!prepared)return;
                if(closed){Arena_disposeObject(prepared.world);return;}
                scene=new ArenaScene(field,nodes.screen,people,block=>seats(block),prepared);
                scene.onFirstFrame=reveal;
            }catch(error){
                if(closed)return;
                mount();
                console.warn("[DouyuEx] 场馆渲染",error);message("3D 场馆暂不可用，已切换到大屏观赛");
            }
            field.removeAttribute("aria-busy");view();refresh();syncOverlay();
        },0));
    } catch(error){close();console.error("[DouyuEx] 场馆模式",error);showMessage("场馆模式启动失败，已恢复直播间","error");}
}

function Arena_waitForPlayer(){
    const route=Arena_route(),start=Date.now();
    const timer=setInterval(()=>{
        if(arenaSession || Arena_route()!==route || Date.now()-start>20000){clearInterval(timer);return;}
        if(Arena_nativeNodes()){clearInterval(timer);Arena_enter(true);}
    },100);
}
