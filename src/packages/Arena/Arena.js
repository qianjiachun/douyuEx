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
    const path=Arena_route();
    const pendingEntry={close(){entryStatus.remove();arenaSession=null;}};
    arenaSession=pendingEntry;
    requestAnimationFrame(()=>setTimeout(()=>{
        if(arenaSession!==pendingEntry)return;
        if(!nodes.screen.isConnected||path!==Arena_route()){pendingEntry.close();return;}
        Arena_startSession(fresh,nodes,entryStatus,entryHost);
    },0));
}

function Arena_startSession(fresh,nodes,entryStatus,entryHost){
    let restore=()=>{}, mounted=false, arrivalAnimation;
    const events=new AbortController(),options={signal:events.signal};
    const scroll=[scrollX,scrollY],previousFocus=document.activeElement;
    const layer=document.createElement("div"),ui=document.createElement("div");
    layer.className="ex-arena-ui";
    layer.innerHTML='<div class="ex-arena-field" tabindex="0" aria-label="拖动环顾，滚轮缩放"></div>';
    ui.className="ex-arena-ui ex-arena-controls";
    ui.innerHTML=`
      <header class="ex-arena-bar"><div class="ex-arena-brand"><strong>上海东方体育中心</strong><span class="ex-arena-room">正在识别房间</span><span class="ex-arena-seat"></span><span class="ex-arena-status" role="status">准备入场</span><div class="ex-arena-mode" role="group" aria-label="观赛模式"><button data-action="online" aria-pressed="true" disabled>在线模式</button><button data-action="offline" aria-pressed="false" disabled>离线模式</button></div></div>
      <div class="ex-arena-group"><button data-action="avatar">我的形象</button><button data-action="team" aria-haspopup="dialog" hidden>我的主队</button><button data-action="distribution" aria-haspopup="dialog" hidden>主队分布</button><button data-action="full">全屏</button><button data-action="exit">退出现场</button></div></header>
      <footer class="ex-arena-dock"><div class="ex-arena-group"><button data-action="chat" aria-expanded="false">弹幕</button><button data-action="overlay" disabled>大屏飘屏</button><button data-action="audience-sound" aria-label="观众声音"></button></div>
      <div class="ex-arena-group ex-arena-play"><button data-action="seats" class="ex-arena-primary">选座</button><button data-action="claim" class="ex-arena-primary" hidden>确认落座</button><button data-action="back" hidden>返回选座</button>
      <button data-action="fly" hidden>自由镜头</button><button data-action="view" hidden>第一人称</button><button data-action="focus">聚焦画面</button></div>
      <div class="ex-arena-group ex-arena-reactions" hidden><button data-action="interact" aria-controls="ex-arena-reaction-panel" aria-expanded="false">互动</button>
      <div id="ex-arena-reaction-panel" role="group" aria-label="看台互动" hidden><span data-when="seated" hidden><button data-action="clap">鼓掌</button><button data-action="scarf">举围巾</button><button data-action="wave">发起人浪</button>
      <button data-action="lightwave" hidden>发起灯浪</button><button data-action="oh" title="喊一声哦（二声）">哦</button><button data-action="machineoh" title="随机播放一段男声哦，连续播放不重复">玩机器哦</button><button data-action="chorus" hidden>一起哦</button></span>
      <div id="ex-arena-throw-panel" role="group" aria-label="投向舞台">
      <button data-action="throw" data-kind="egg">🥚 鸡蛋</button><button data-action="throw" data-kind="house">🏠 房子</button><button data-action="throw" data-kind="tomato">🍅 番茄</button>
      <button data-action="throw" data-kind="rose">🌹 鲜花</button><button data-action="throw" data-kind="poop">💩 狗屎</button><button data-action="throw" data-kind="trophy">🏆 奖杯</button>
      <button data-action="group-throw" hidden>一起丢 🥚 鸡蛋</button><button data-action="dense-throw" hidden title="离线时让最多 96 名模拟观众同时投掷当前道具">密集一起丢（96）</button></div></div></div></footer>
      <div class="ex-arena-flight ex-arena-group" hidden aria-label="自由镜头"><span>拖动环顾 · WASD 移动 · 空格升 / C 降</span><button data-place="stage">舞台侧面</button><button data-place="overview">全馆俯瞰</button><button data-place="exterior">场馆外观</button><button data-place="self">看看自己</button><button data-action="fly-back" class="ex-arena-primary">回到原位</button></div>
      <section class="ex-arena-modal ex-arena-full" role="alertdialog" aria-label="本馆已满" hidden><h2>本馆已满</h2><p>当前直播间的场馆名额已用完。</p><button data-action="retry">重试入馆</button><button data-action="local">进入本地看台</button><button data-action="exit">继续观看直播</button></section><div class="ex-arena-notice" role="status"></div><div class="ex-arena-shade" hidden></div>
      <section class="ex-arena-modal ex-arena-editor" role="dialog" aria-labelledby="ex-arena-avatar-title" hidden>
      <div class="ex-arena-title"><h2 id="ex-arena-avatar-title">我的形象</h2><details class="ex-arena-files"><summary>本地文件</summary><div><button data-action="portrait">下载形象图</button><button data-action="export-look">导出搭配</button><button data-action="import-look">导入搭配</button></div></details><input type="file" accept=".json,application/json" hidden><button data-action="cancel-avatar">关闭</button></div>
      <div class="ex-arena-editor-body"><div class="ex-arena-studio"><div class="ex-arena-mannequin"></div><div class="ex-arena-studio-tools"><button data-action="turn">转身</button><button data-action="cheer">预览应援</button></div></div>
      <div class="ex-arena-wardrobe"><nav class="ex-arena-tabs" aria-label="形象分类"><button data-tab="look">外观</button><button data-tab="kit">服装</button><button data-tab="gear">配饰</button></nav><div class="ex-arena-presets"><button data-preset="0">海港青</button><button data-preset="1">落日橙</button><button data-preset="2">午夜紫</button></div><div class="ex-arena-options"></div><label class="ex-arena-name">衣服背名<input name="shirtname" maxlength="24" placeholder="输入背名" autocomplete="off"></label></div></div>
      <div class="ex-arena-end"><div><button data-action="random">随机形象</button> <button data-action="undo" disabled>撤销上一步</button></div><button data-action="continue" class="ex-arena-primary">保存形象</button></div></section>
      <section class="ex-arena-modal ex-arena-picker" role="dialog" aria-label="选择看台" hidden></section>
      <section class="ex-arena-modal ex-arena-teams" role="dialog" aria-modal="true" aria-labelledby="ex-arena-team-title" hidden>
      <div class="ex-arena-title"><h2 id="ex-arena-team-title">我的主队</h2><button data-action="team-close" aria-label="关闭主队选择">关闭</button></div>
      <div class="ex-arena-team-options" role="group" aria-label="队伍"></div>
      <div class="ex-arena-team-actions"><p role="status"></p><button data-action="team-retry" hidden>重新读取</button><button data-action="team-confirm" class="ex-arena-primary" disabled>同步到斗鱼</button></div></section>
      <section class="ex-arena-modal ex-arena-distribution" role="dialog" aria-modal="true" aria-labelledby="ex-arena-distribution-title" hidden>
      <div class="ex-arena-title"><h2 id="ex-arena-distribution-title">主队分布</h2><button data-action="distribution-close" aria-label="关闭主队分布">关闭</button></div>
      <p>当前房间已落座观众</p><p class="ex-arena-teams-empty">暂无主队数据</p><ol class="ex-arena-team-ranks"></ol></section>
      <section class="ex-arena-chatbox" hidden><div class="ex-arena-title"><h3>直播间弹幕</h3><small class="ex-arena-chat-state" role="status"></small><button type="button" data-action="chat">收起</button></div><div role="log" aria-live="off"></div><form class="ex-arena-compose"><input aria-label="弹幕内容" placeholder="发一条弹幕" autocomplete="off"><button type="submit">发送</button></form><div class="ex-arena-feedback" role="status"></div></section>`;
    layer.classList.add("ex-arena-arrival");
    layer.inert=true;
    entryHost.append(layer);
    const field=layer.firstElementChild,find=s=>ui.querySelector(s),btn=a=>find('[data-action="'+a+'"]');
    const editor=find(".ex-arena-editor"),picker=find(".ex-arena-picker"),chatbox=find(".ex-arena-chatbox");
    const seatStatus=entryStatus.cloneNode(true);
    seatStatus.classList.add("ex-arena-seating");seatStatus.hidden=true;ui.append(seatStatus);
    const cat=Arena_catalog(),people=new Map(), roomPath=Arena_route();
    const voices=new ArenaVoices(GM_getValue("ExArenaAudienceSound",true)),throwPanel=find("#ex-arena-throw-panel");
    function showAudienceSound(){
        const button=btn("audience-sound");
        button.setAttribute("aria-pressed",String(voices.enabled));
        button.textContent=voices.enabled?"观众声音：开":"观众声音：关";
    }
    showAudienceSound();
    const reactions=find(".ex-arena-reactions"),reactionPanel=find("#ex-arena-reaction-panel");
    const validRoom=()=>!!room && !closed && nodes.stage.isConnected && nodes.aside.isConnected && Arena_route()===roomPath;
    const account=()=>String(typeof getUID==="function" && getUID() || "guest");
    let user=account(), room="",custom=false,profile,draft,scene,dressing,chat,map,link,local,track,trackBinding,trackSize;
    let editorParent=null,nativeTrackWidth;
    let seat=null,candidate=null,first=false,focus=false,pending=false;
    let noticeTimer,guard,closed=false,mapFrame=0,toolbarTimer,editingName=false,nickname="";
    let reactionReadyAt=0,cooldownTimer,lightEnd=0,lightTimer,joinedLight=false,claimTimer;
    let tab="look",history=[],throwKind="egg";
    const earlyLights=new Map();
    const teamDialog=find(".ex-arena-teams"),distributionDialog=find(".ex-arena-distribution");
    const teams=new ArenaTeams(teamDialog,(rid,uid)=>validRoom()&&room===rid&&account()===uid,()=>{
        updateTeamControls();applyProfile();
    });
    let distributionKey="",distributionRows=[];
    teams.assetChanged=team=>{
        if(distributionRows.slice(0,4).some(row=>row.team===team))scene?.teamDistribution(distributionRows);
    };
    const groups={look:["gender","skin","hair","dye"],kit:["jersey"],gear:["hat","glasses","scarf"]};
    const presets=[{jersey:1,scarf:13,hair:0,hat:0,glasses:1,dye:0},{jersey:7,scarf:8,hair:2,hat:0,glasses:0,dye:1},{jersey:18,scarf:5,hair:3,hat:2,glasses:2,dye:3}];
    function startReactionCooldown(button,now){
        reactionReadyAt=now+cat.reactionIntervalMs;
        clearTimeout(cooldownTimer);
        reactionPanel.querySelector("[data-cooldown]")?.removeAttribute("data-cooldown");
        reactionPanel.setAttribute("aria-disabled","true");
        function tick(){
            const remaining=reactionReadyAt-performance.now();
            if(remaining<=0){
                button.removeAttribute("data-cooldown");
                reactionPanel.removeAttribute("aria-disabled");
                reactionPanel.style.removeProperty("--arena-cooldown");
                return;
            }
            const tenths=Math.ceil(remaining/100);
            button.dataset.cooldown=(tenths/10).toFixed(1)+"s";
            reactionPanel.style.setProperty("--arena-cooldown",String(remaining/cat.reactionIntervalMs));
            cooldownTimer=setTimeout(tick,Math.ceil(remaining-(tenths-1)*100));
        }
        tick();
    }
    function updateLight(){
        const active=performance.now()<lightEnd,el=btn("lightwave");
        el.hidden=!local && !(link?.ready && link.reactions?.has("lightwave"));
        el.disabled=active&&joinedLight;el.textContent=active?(joinedLight?"正在应援":"加入应援"):"发起灯浪";
        btn("interact").classList.toggle("ex-arena-invite",active && !joinedLight && seat!==null && !el.hidden);
    }
    function resetLight(){earlyLights.clear();clearTimeout(lightTimer);lightEnd=0;joinedLight=false;updateLight();}
    function returnCamera(){scene?.endFlight();view();field.focus({preventScroll:true});}
    function showReactions(open){
        reactionPanel.hidden=!open;
        btn("interact").setAttribute("aria-expanded",String(open));
    }
    function seatProfile(){return teams.badge?{...profile,teamBadgeId:teams.badge}:profile;}
    function canRaiseFlag(){return !!teams.team&&(!!local||!!link?.reactions?.has("flag"));}
    function updateTeamControls(){
        btn("team").hidden=btn("distribution").hidden=!teams.teams.size;
        btn("team").textContent=teams.team?"我的主队 · "+teams.team.name:"我的主队";
        btn("scarf").textContent=canRaiseFlag()?"举队旗":"举围巾";
        btn("cheer").textContent=teams.team?"预览举队旗":"预览应援";
    }
    function refreshDistribution(){
        if(!teams.teams.size){
            distributionKey="";distributionRows=[];scene?.teamDistribution(null);return;
        }
        const rows=teams.distribution(people,seat,!!local);
        const key="teams/"+rows.map(({team,count})=>team.id+":"+count).join(",");
        if(key===distributionKey)return;
        distributionKey=key;distributionRows=rows;
        scene?.teamDistribution(rows);
        if(!distributionDialog.hidden)renderDistribution();
    }
    function renderDistribution(){
        const ranks=distributionDialog.querySelector("ol");
        const totalAudience=distributionRows.reduce((sum,row)=>sum+row.count,0);
        find(".ex-arena-teams-empty").hidden=!!distributionRows.length;
        ranks.replaceChildren(...distributionRows.map(({team,count})=>{
            const row=document.createElement("li"),logo=document.createElement("span"),label=document.createElement("div");
            const name=document.createElement("span"),bar=document.createElement("span"),total=document.createElement("strong");
            const image=document.createElement("img");
            logo.className="ex-arena-team-logo";logo.setAttribute("aria-hidden","true");
            image.alt="";image.loading="lazy";Arena_teamImage(image,team);logo.append(image);
            name.textContent=team.name;total.textContent=count.toLocaleString()+" 人";
            bar.className="ex-arena-team-bar";bar.setAttribute("aria-hidden","true");
            label.append(name,bar);
            row.style.setProperty("--team-color","#"+team.color.toString(16).padStart(6,"0"));
            row.style.setProperty("--team-share",100*count/totalAudience+"%");
            row.append(logo,label,total);return row;
        }));
    }
    function openDistribution(){
        if(!teams.teams.size)return;
        renderDistribution();modal(distributionDialog);btn("distribution-close").focus({preventScroll:true});
    }
    function closeTeamDialog(panel){
        modal(null);btn(panel===teamDialog?"team":"distribution").focus({preventScroll:true});
    }
    function applyProfile(){
        const current=seatProfile();
        if(seat!==null)people.set(seat,current);
        if(validRoom()&&link?.ready)link.send({type:"profile",profile:current});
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
        const appearance=hasAppearance?look:{...randomLook(),name:look?.name};
        profile=cat.profile({...appearance,shirtNumber:appearance.shirtNumber??Arena_randomShirtNumber()});
        custom=!!saved?.custom;
        if(profile.shirtNumber!==look?.shirtNumber||profile.gender!==look?.gender)GM_setValue(key,{profile,custom});
        nickname="";editingName=false;
        const observed=user;
        const setName=name=>{
            if(!name||closed||user!==observed||account()!==observed)return;
            nickname=cat.profile({name}).name;
            if(custom)return;
            profile={...profile,name:nickname};applyProfile();
            if(!editor.hidden&&!editingName){draft.name=nickname;editor.querySelector("[name=shirtname]").value=nickname;updateDraft();}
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
        for(const panel of [editor,picker,teamDialog,distributionDialog,find(".ex-arena-full")])panel.hidden=panel!==el;
        find(".ex-arena-shade").hidden=!el;
        if(el){chat?.open(false);btn("chat").setAttribute("aria-expanded","false");}
        if(el)showReactions(false);
    }
    function mountPlayer() {
        const nativeTrack=nodes.screen.querySelector(".danmu-fbb2a3");
        const video=nodes.screen.querySelector("video");
        nativeTrackWidth=nativeTrack?.clientWidth || video?.clientWidth || nodes.screen.clientWidth || 1280;
        const nativeHeight=nativeTrack?.clientHeight || video?.clientHeight || nodes.screen.clientHeight || 720;
        // Lay out comments at room size, then project the whole player onto the 1280×720 plane.
        nodes.screen.style.setProperty("--arena-player-width",nativeTrackWidth+"px");
        nodes.screen.style.setProperty("--arena-player-height",nativeHeight+"px");
        nodes.screen.style.setProperty("--arena-plane-scale",`scale(${1280/nativeTrackWidth},${720/nativeHeight})`);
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
        if(!layer.animate){mount();return;}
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
        // A reconnect can reassign the seat while its occupant is flying.
        if(scene?.mode==="fly" && scene.flightHome.seat!==seat)scene.endFlight();
        const preview=candidate!==null, seated=seat!==null,flying=scene?.mode==="fly";
        btn("fly").hidden=!scene||preview||flying;
        find(".ex-arena-flight").hidden=!flying;
        find("[data-place=self]").disabled=!seated;
        updateLight();
        updateTeamControls();
        btn("claim").hidden=btn("back").hidden=!preview;
        const previewOnly=preview&&!local&&link?.ready&&candidate>=link.seatCapacity;
        btn("claim").disabled=pending||previewOnly;
        btn("claim").textContent=previewOnly?"仅可预览":pending?"正在确认…":"确认落座";
        btn("seats").hidden=preview||flying;btn("seats").textContent=seated?"换座":"选座";
        btn("view").hidden=!seated||preview||focus||flying;btn("view").textContent=first?"第三人称":"第一人称";
        find('[data-when="seated"]').hidden=!seated||preview;
        reactions.hidden=preview||(!seated&&!local);
        if(reactions.hidden)showReactions(false);
        btn("chorus").hidden=!local;
        btn("group-throw").hidden=!local||!seated;
        btn("dense-throw").hidden=!local;
        throwPanel.setAttribute("aria-label",local&&!seated?"一起投向舞台":"投向舞台");
        for(const el of reactionPanel.querySelectorAll('[data-action="oh"],[data-action="machineoh"],[data-kind]')){
            const kind=el.dataset.kind??el.dataset.action??"oh";
            el.disabled=!local && !link?.reactions?.has(kind);
            el.title=el.disabled?"此互动需要新版同场服务器":el.dataset.kind?el.textContent+" · "+throwPanel.getAttribute("aria-label"):
                el.dataset.action==="machineoh"?"随机播放一段男声哦，连续播放不重复":"喊一声哦（二声）";
        }
        btn("focus").hidden=preview||flying;btn("focus").textContent=focus?"返回看台":"聚焦画面";
        find(".ex-arena-seat").textContent=preview?Arena_seatLabel(candidate):seated?Arena_seatLabel(seat):"全馆鸟瞰";
        const focused=focus&&!flying;
        const focusChanged=nodes.stage.classList.contains("ex-arena-focus")!==focused;
        nodes.stage.classList.toggle("ex-arena-focus",focused);
        if(mounted && focusChanged)syncOverlay();
        if(!flying)scene?.view(preview?"preview":focus?"focus":seated?(first?"first":"seat"):"overview",preview?candidate:seat);
        syncListener();
        fallback();
    }
    function syncListener() {
        if(!seatStatus.hidden && !pending && !scene?.transition)seatStatus.hidden=true;
        const id=scene?.mode==="fly"?null:candidate??seat,camera=scene?.camera;
        const position=id!==null?(scene?.location(id)??cat.seat(id)):camera?.position;
        if(position)voices.listen(position,id,camera?.matrixWorld.elements);
    }
    function refresh(ids){
        scene?.changed(ids);
        refreshDistribution();
        if(!picker.hidden&&!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;map.refresh();});
    }
    function seats(block=null) {
        if(pending)return;
        map??=new ArenaSeatPicker(picker,people,()=>seat,(id,preview)=>{if(!preview)return claim(id);candidate=id;focus=false;modal(null);view();},
            ()=>local?cat.capacity:link?.seatCapacity??cat.legacyCapacity);
        candidate=null;focus=false;view();modal(picker);map.open(block);
        picker.querySelector("button")?.focus({preventScroll:true});
    }
    function seated(id) {
        clearTimeout(claimTimer);
        if(seat!==null&&seat!==id)people.delete(seat);
        seat=id;candidate=null;pending=false;people.set(id,seatProfile());first=false;focus=false;
        seatStatus.firstElementChild.textContent="正在入座 · "+Arena_seatLabel(id);
        modal(null);view();refresh();field.focus({preventScroll:true});
    }
    function claim(id){
        if(!validRoom()||pending)return message(room?"座位正在确认":"正在识别直播间，请稍候");
        if(!local){
            if(link?.ready && id>=link.seatCapacity)return message("此包厢可在离线模式落座，在线落座需要新版同场服务器");
            if(!link?.ready||!link.send({type:"claim",seat:id}))return message("正在连接看台，请稍候");
        }
        pending=true;btn("claim").disabled=true;modal(null);
        seatStatus.firstElementChild.textContent=(local?"正在入座 · ":"正在确认座位 · ")+Arena_seatLabel(id);
        seatStatus.hidden=false;
        if(local){
            const crowd=local;
            requestAnimationFrame(()=>setTimeout(()=>{
                if(closed||!pending||local!==crowd)return;
                crowd.yieldSeat(id);seated(id);
            },0));
        }else{
            // Resume from the authoritative seat snapshot if the reply is lost.
            claimTimer=setTimeout(()=>{if(pending)link?.socket?.close();},8000);
        }
    }
    function clearClaim(){
        clearTimeout(claimTimer);pending=false;seatStatus.hidden=true;
    }
    function rejected(id){
        clearClaim();candidate=null;
        if(picker.hidden)seats(id==null?null:cat.blockAt(id));else map.refresh();message("这个座位刚被选走了，请在图上重新选择");
    }
    function showMode(mode){
        for(const action of ["online","offline"]){
            btn(action).disabled=false;
            btn(action).setAttribute("aria-pressed",String(action===mode));
        }
    }
    function effect(id,kind,age,detail,eventTime){
        if(kind==="flag"){
            const team=teams.teams.get(detail);
            if(team&&age<1900)scene?.effect(id,kind,age,team,eventTime);
            return;
        }
        if(!scene && (kind==="lightwave"||kind==="lightjoin")){
            if(kind==="lightwave")earlyLights.clear();
            earlyLights.set(id,{kind,at:performance.now()-age});
        }
        if(kind==="lightwave" && age<6000){
            clearTimeout(lightTimer);lightEnd=performance.now()+6000-age;joinedLight=id===seat;
            lightTimer=setTimeout(resetLight,Math.max(0,6000-age));updateLight();
        }else if(kind==="lightjoin" && id===seat){joinedLight=true;updateLight();}
        if(kind==="oh")voices.play(id,age,detail??cat.ohVoice(id===seat?profile:people.get(id)));
        else if(kind==="machineoh")voices.playMachineOh(id,age,eventTime,detail);
        else return scene?.effect(id,kind,age,detail,eventTime);
    }
    function enterLocal(){
        if(!validRoom())return;
        link?.close();link=null;clearClaim();
        if(!local){
            voices.stop();resetLight();
            scene?.resetEffects();people.clear();
            if(seat!==null)people.set(seat,seatProfile());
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
        link?.close();clearClaim();showMode(local?"offline":"online");
        link=new ArenaConnection(ArenaDefaultEndpoint,room,{
            valid:validRoom,profile:seatProfile,local:enterLocal,full:()=>{clearClaim();modal(find(".ex-arena-full"));},status:t=>find(".ex-arena-status").textContent=t,
            change:(id,p)=>{if(p)people.set(id,p);else people.delete(id);},
            reset:()=>{voices.stop();resetLight();local?.close();local=null;people.clear();scene?.resetEffects();showMode("online");view();},refresh,seated,rejected,
            resumed:id=>{
                clearClaim();
                if(id!==null){pending=false;candidate=null;seat=id;people.set(id,seatProfile());view();}
                else if(seat!==null){
                    const prior=seat;seat=null;pending=false;
                    if(prior<link.seatCapacity){candidate=prior;claim(prior);}
                    else{candidate=null;message("当前同场服务器未开放此包厢，请重新选座");}
                    view();
                }else pending=false;
            },
            offline:()=>{clearClaim();view();},
            effect
        });
        link.open();
    }
    const labels={gender:["性别","男","女"],skin:["肤色","暖杏","浅杏","小麦","蜜棕","棕褐","深棕","瓷白","浅金","赤棕","深褐"],hair:["发型","短碎发","长直发","高马尾","卷发"],
        dye:["发色","炭黑","栗棕","金色","银灰","灰蓝","墨黑","赤铜","亚麻","青灰","紫灰","玫瑰","雪白"],jersey:["衣服","朱红","湖蓝","金黄","靛蓝","米白","墨黑"],
        glasses:["眼镜","无","细框眼镜","墨镜"],hat:["头饰","无","棒球帽","针织帽"],scarf:["应援围巾","珊瑚","青绿","金黄","蓝色","米白"]};
    for(const k of ["jersey","scarf"]){
        const names=["墨灰","酒红","橘红","杏黄","柠黄","橄榄","松绿","翠绿","薄荷","水蓝","海蓝","藏蓝","雾蓝","紫罗兰","丁香","玫红","樱粉","灰褐","炭黑"];
        labels[k].push(...names.slice(labels[k].length-6));
    }
    function randomLook(){
        const look={shirtNumber:Arena_randomShirtNumber()};
        for(const [key,choices] of Object.entries(labels)){
            // The first entry is the group label, followed by the selectable options.
            look[key]=Math.floor(Math.random()*(choices.length-1));
        }
        return look;
    }
    function selectTab(next){
        tab=next;
        for(const b of editor.querySelectorAll("[data-tab]"))b.setAttribute("aria-pressed",b.dataset.tab===tab);
        for(const row of editor.querySelectorAll("fieldset"))row.hidden=!groups[tab].includes(row.dataset.group);
        find(".ex-arena-name").hidden=tab!=="kit";find(".ex-arena-presets").hidden=tab!=="look";
        dressing?.frameLook(tab==="kit"?"jersey":tab==="gear"?"hat":"full");
    }
    function rememberDraft(){
        history.push({draft:{...draft},editingName});if(history.length>30)history.shift();
        btn("undo").disabled=false;
    }
    function updateDraft(){
        dressing?.set(draft);
        for(const el of editor.querySelectorAll("[data-look]"))el.setAttribute("aria-pressed",Number(el.dataset.index)===draft[el.dataset.look]);
    }
    function edit(){
        if(!editor.querySelector("fieldset"))buildWardrobe();
        if(!editor.hidden)return;
        editorParent=[picker,find(".ex-arena-full")].find(panel=>!panel.hidden)||null;
        editingName=false;history=[];btn("undo").disabled=true;draft={...profile};modal(editor);
        editor.querySelector('[name=shirtname]').value=draft.name;
        try {dressing=new ArenaDressingRoom(find(".ex-arena-mannequin"));}catch(e){message("当前设备无法显示 3D 形象预览");}
        find(".ex-arena-files").open=false;btn("portrait").disabled=!dressing;
        updateDraft();selectTab("look");btn("continue").focus({preventScroll:true});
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
    async function importLook(file){
        const previous=draft;
        try{
            if(!file || file.size>16384)throw Error();
            const saved=JSON.parse(await file.text());
            if(closed||draft!==previous||editor.hidden)return;
            if(saved.format!=="douyuex-arena-look"||saved.version!==1||!saved.profile)throw Error();
            const look=cat.profile(saved.profile);
            if(!Object.keys(look).every(key=>look[key]===saved.profile[key]))throw Error();
            rememberDraft();draft=look;editingName=true;
            if(!saved.custom)draft.name="";
            editor.querySelector("[name=shirtname]").value=draft.name;
            updateDraft();selectTab("look");message("已试穿导入的搭配");
        }catch{if(!closed && !editor.hidden)message("无法读取搭配，请选择从场馆导出的 JSON 文件");}
    }
    function close(changing=false){
        if(closed)return;closed=true;arenaSession=null;events.abort();arrivalAnimation?.cancel();
        clearClaim();
        clearInterval(guard);clearTimeout(noticeTimer);clearTimeout(toolbarTimer);cancelAnimationFrame(mapFrame);
        clearTimeout(cooldownTimer);
        clearTimeout(lightTimer);link?.close();local?.close();voices.close();trackBinding?.close();chat?.close(changing);dressing?.close();scene?.dispose();teams.close();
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
    function nativeOverlaySwitch(bar){
        const wrap=bar?.querySelector('[class*="showdanmuWrap-"]');
        const hide=wrap?.querySelector(":scope > i"),show=wrap?.nextElementSibling;
        // Douyu keeps both icons mounted. The show icon is a sibling of the settings wrapper.
        if(hide && show?.matches('i[class*="icon-"]')){
            const on=!Array.from(wrap.classList).some(name=>name.startsWith("removed-"));
            return {control:on?hide:show,on};
        }
        const control=hide??bar?.querySelector('[data-testid="danmu-switch"],[class*="showdanmu-"],[class*="showDanmu-"],[class*="hidedanmu-"],[title*="关闭弹幕"],[title*="开启弹幕"],[title*="打开弹幕"],[aria-label*="关闭弹幕"],[aria-label*="开启弹幕"],[aria-label*="打开弹幕"]');
        const pressed=control?.getAttribute("aria-pressed");
        const label=control?.title||control?.getAttribute("aria-label")||control?.textContent||"";
        return {control,on:pressed!=null?pressed==="true":/关闭弹幕/.test(label)?true:/开启弹幕|打开弹幕/.test(label)?false:undefined};
    }
    function syncOverlay(toggle=false){
        const bar=nodes.screen.querySelector("#js-player-controlbar");
        let {control,on}=nativeOverlaySwitch(bar);
        if(toggle && control){
            control.click();
            ({control,on}=nativeOverlaySwitch(bar));
        }
        const layer=nodes.screen.querySelector('.danmu-fbb2a3')||nodes.screen.querySelector('[data-comment-uuid]')?.parentElement;
        const video=nodes.screen.querySelector("video");
        voices.bindVideo(video);
        scene?.bindVideo(video);
        const projectedTrack=nodes.stage.classList.contains("ex-arena-focus")?null:layer;
        if(mounted && projectedTrack!==track){
            trackBinding?.close();track=projectedTrack;trackSize=null;
            trackBinding=track && Arena_bindDanmakuTrack(track,nativeTrackWidth);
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
        if(on==null && layer)on=layer.getClientRects().length>0 && getComputedStyle(layer).visibility!=="hidden";
        const button=btn("overlay");button.disabled=!control;
        if(on!=null)button.setAttribute("aria-pressed",String(on));else button.removeAttribute("aria-pressed");
        button.title=control?"同步斗鱼弹幕开关":"跟随斗鱼原生弹幕设置";
    }
    function toggleChat() {
        chat.open(chatbox.hidden);btn("chat").setAttribute("aria-expanded",!chatbox.hidden);
        if(chatbox.hidden)field.focus({preventScroll:true});
    }
    function buildWardrobe(){
        for(const [key,[label,...values]] of Object.entries(labels)){
            const row=document.createElement("fieldset"),legend=document.createElement("legend");row.dataset.group=key;legend.textContent=label;row.append(legend);
            values.forEach((name,i)=>{
                const el=document.createElement("button");el.type="button";el.title=name;el.setAttribute("aria-label",label+" "+name);el.dataset.look=key;el.dataset.index=i;
                if(cat.palette[key]){el.className="ex-arena-swatch";el.style.setProperty("--swatch","#"+cat.palette[key][i].toString(16).padStart(6,"0"));}
                else {
                    el.textContent=name;
                    if(["hair","hat","glasses"].includes(key)){
                        const icon=document.createElement("i"),index=({hair:0,hat:4,glasses:7})[key]+i;
                        icon.className="ex-arena-look-icon";icon.style.backgroundPosition=(index*100/9)+"% center";el.prepend(icon);
                    }
                }
                row.append(el);
            });find(".ex-arena-options").append(row);
        }
        editor.style.setProperty("--look-atlas","url(data:image/webp;base64,__DOUYUEX_LOOK_ATLAS__)");
    }
    arenaSession={close};
    try{
        Arena_stopRocket();fallback();voices.unlock();
        chat=new ArenaChat(chatbox,nodes.aside,validRoom);
        function dismissOutside(event){
            if(!reactionPanel.hidden && !reactions.contains(event.target))showReactions(false);
        }
        document.addEventListener("pointerdown",dismissOutside,{capture:true,...options});
        document.addEventListener("focusin",dismissOutside,options);
        const lookFile=editor.querySelector('[type="file"]');
        lookFile.addEventListener("change",()=>{const file=lookFile.files[0];lookFile.value="";if(file)importLook(file);},options);
        editor.querySelector("[name=shirtname]").addEventListener("focus",()=>dressing?.frameLook("name"),options);
        editor.querySelector("[name=shirtname]").addEventListener("input",e=>{rememberDraft();editingName=true;draft.name=cat.profile({name:e.target.value}).name;dressing?.set(draft);},options);
        ui.addEventListener("click",e=>{
            const target=e.target.closest("button");if(!target)return;
            voices.unlock();
            if(target.dataset.tab)return selectTab(target.dataset.tab);
            if(target.dataset.team)return teams.select(Number(target.dataset.team));
            if(target.dataset.place){scene?.flyTo(target.dataset.place);field.focus();return;}
            if(target.dataset.preset!==undefined){rememberDraft();Object.assign(draft,presets[Number(target.dataset.preset)]);updateDraft();dressing?.frameLook("full");return;}
            if(target.dataset.look){
                const key=target.dataset.look,index=Number(target.dataset.index);
                if(draft[key]!==index){rememberDraft();draft[key]=index;updateDraft();}
                dressing?.frameLook(key);return;
            }
            switch(target.dataset.action){
                case "exit":return close();
                case "retry":modal(null);if(room)connect();else resolve();return;
                case "local":case "offline":
                    return enterLocal();
                case "online":
                    if(!link?.ready)connect();
                    return;
                case "avatar":return edit();
                case "team":
                    if(!teams.teams.size)return;
                    teams.selected=teams.badge;teams.render();modal(teamDialog);
                    (teamDialog.querySelector('[aria-pressed="true"]:enabled')??btn("team-close")).focus({preventScroll:true});
                    return;
                case "team-close":return closeTeamDialog(teamDialog);
                case "team-confirm":return teams.save();
                case "team-retry":return teams.readStatus();
                case "distribution":return openDistribution();
                case "distribution-close":return closeTeamDialog(distributionDialog);
                case "portrait":
                    find(".ex-arena-files").open=false;
                    dressing.draw();
                    dressing.renderer.domElement.toBlob(blob=>blob?openDownloadDialog(blob,"场馆形象.png"):message("形象图片生成失败"));
                    return;
                case "export-look":{
                    find(".ex-arena-files").open=false;
                    const saved={format:"douyuex-arena-look",version:1,profile:cat.profile(draft),custom:editingName?!!draft.name:custom};
                    return openDownloadDialog(new Blob([JSON.stringify(saved,null,2)],{type:"application/json"}),"场馆搭配.json");
                }
                case "import-look":find(".ex-arena-files").open=false;return lookFile.click();
                case "turn":if(dressing){dressing.angle+=Math.PI;dressing.draw();}return;
                case "cheer":return dressing?.cheer(teams.team?teams.texture(teams.team):null);
                case "undo":{const last=history.pop();if(last){draft=last.draft;editingName=last.editingName;editor.querySelector("[name=shirtname]").value=draft.name;updateDraft();}btn("undo").disabled=!history.length;return;}
                case "random":rememberDraft();Object.assign(draft,randomLook());return updateDraft();
                case "continue":return accept();
                case "full":(document.fullscreenElement===nodes.stage?document.exitFullscreen():nodes.stage.requestFullscreen()).catch(()=>message("浏览器未能切换全屏"));return;
                case "chat":return toggleChat();
                case "overlay":return syncOverlay(true);
                case "audience-sound":
                    voices.setEnabled(!voices.enabled);
                    GM_setValue("ExArenaAudienceSound",voices.enabled);
                    return showAudienceSound();
                case "fly":if(scene){scene.startFlight();view();field.focus();}return;
                case "fly-back":return returnCamera();
                case "focus":focus=!focus;view();toolsVisible();return;
                case "view":first=!first;return view();
                case "seats":return seats(cat.blockAt(seat));
                case "back":if(candidate!==null)return seats(cat.blockAt(candidate));return;
                case "claim":
                    if(candidate!==null)claim(candidate);return;
                case "cancel-avatar":return cancelEditor();
                case "dismiss":modal(null);field.focus();return;
                case "interact":showReactions(reactionPanel.hidden);return;
                case "lightwave":case "clap":case "scarf":case "wave":case "oh":case "machineoh":case "chorus":case "throw":case "group-throw":case "dense-throw":{
                    const now=performance.now();
                    if(now<reactionReadyAt)return;
                    let action=target.dataset.action;
                    if(action==="throw"){
                        throwKind=target.dataset.kind;
                        btn("group-throw").textContent="一起丢 "+target.textContent;
                        if(local&&seat===null)action="group-throw";
                    }
                    if(!validRoom()||candidate!==null||(seat===null && !(local&&(action==="group-throw"||action==="dense-throw"))))return;
                    let kind=action==="chorus"?"oh":action;
                    if(action==="scarf"&&canRaiseFlag())kind="flag";
                    if(action==="throw"||action==="group-throw"||action==="dense-throw")kind=throwKind;
                    if(action==="lightwave"&&now<lightEnd)kind="lightjoin";
                    if(!cat.reactions.includes(kind))return;
                    if(!local){
                        if(action==="chorus"||action==="group-throw"||action==="dense-throw")return;
                        if(!link?.ready||!link.send({type:"react",kind}))return message("正在重连看台");
                        startReactionCooldown(target,now);
                        return;
                    }
                    startReactionCooldown(target,now);
                    if(kind==="lightwave")return local.lightwave(seat);
                    if(kind==="wave")return local.wave(seat);
                    if(action==="chorus"){
                        const eventTime=Date.now(),nearby=local.nearbyVoices(seat);
                        voices.play(seat,0,cat.ohVoice(profile));
                        for(let index=0;index<nearby.length;index++){
                            const voice=nearby[index];
                            if(index%3===0)voices.playMachineOh(voice.id,0,eventTime,undefined,voice);
                            else voices.play(voice.id,0,cat.ohVoice(people.get(voice.id)),voice);
                        }
                        if(!nearby.length)voices.playMachineOh(seat,0,eventTime);
                        return;
                    }
                    if(action==="dense-throw"){
                        if(!scene)return message("当前设备未加载 3D 场景，无法进行投掷测试");
                        const launched=local.denseThrow(kind);
                        if(!launched)message("上一波道具还在飞行，请落地后再测试");
                        else if(launched<96)message("已发起 "+launched+" 次密集投掷");
                        return;
                    }
                    if(seat!==null)effect(seat,kind,0,kind==="flag"?teams.badge:undefined);
                    if(action==="group-throw")local.groupThrow(kind);
                    return;
                }
            }
        },options);
        document.addEventListener("keydown",e=>{
            if(e.isComposing||e.keyCode===229||(!mounted && e.key!=="Escape"))return;
            const teamModal=!teamDialog.hidden?teamDialog:!distributionDialog.hidden?distributionDialog:null;
            if(teamModal&&e.key==="Tab"){
                const buttons=Array.from(teamModal.querySelectorAll("button:enabled:not([hidden])"));
                const edge=e.shiftKey?buttons.at(-1):buttons[0];
                if(!teamModal.contains(document.activeElement)||document.activeElement===(e.shiftKey?buttons[0]:buttons.at(-1))){
                    e.preventDefault();edge?.focus();
                }
                return;
            }
            if(e.key==="Escape"){
                e.preventDefault();e.stopImmediatePropagation();
                if(teamModal)closeTeamDialog(teamModal);
                else if(!reactionPanel.hidden){showReactions(false);btn("interact").focus();}
                else if(!chatbox.hidden)toggleChat();else if(!editor.hidden)cancelEditor();
                else if(!picker.hidden)modal(null);
                else if(candidate!==null)seats(cat.blockAt(candidate));
                else if(scene?.mode==="fly")returnCamera();
                else if(focus){focus=false;view();}else close();
            } else if(!teamModal && e.key==="Enter" && validRoom() && chatbox.hidden && editor.hidden && picker.hidden && !e.target.closest("input,textarea,button,[contenteditable=true]")){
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
            if(user!==account()){
                user=account();modal(null);teams.load(room,user);loadProfile();applyProfile();
            }
            syncOverlay();
        }
        async function resolve(){
            try{room=await Arena_resolveRoom(events.signal,fresh);}catch{}
            if(closed||Arena_route()!==roomPath)return;
            if(!room){find(".ex-arena-room").textContent="房间号未确定";message("暂未取得真实房间号");return;}
            find(".ex-arena-room").textContent="房间 "+room;
            chat.subscribe(room);
            connect();
            teams.load(room,user);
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
                scene.openDistribution=openDistribution;
                scene.flagTexture=team=>teams.texture(team);
                scene.teamLogo=team=>teams.logo(team);
                scene.teamDistribution(teams.teams.size?distributionRows:null);
                scene.onCameraMove=syncListener;
                if(lightEnd>performance.now())for(const [id,event] of earlyLights)scene.effect(id,event.kind,performance.now()-event.at);
                earlyLights.clear();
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
